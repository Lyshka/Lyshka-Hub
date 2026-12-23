import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { Markup } from 'telegraf';
import { BotService } from '../bot/bot.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Cs2AgentSubmitDto } from './games.dto';

function hashKey(key: string) {
  return createHash('sha256').update(key).digest('hex');
}

/**
 * Приём данных CS2 с домашнего ПК. Steam блокирует вход с сервера из другой
 * страны, поэтому входит ПК, а сюда приходят только готовые цифры.
 */
@Injectable()
export class Cs2AgentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly botService: BotService,
  ) {}

  /** Новый ключ отключает ПК, подключённый раньше. */
  async issueKey(userId: number) {
    const key = randomBytes(32).toString('base64url');
    const data = { keyHash: hashKey(key), lastSeenAt: null };
    await this.prisma.cs2Agent.upsert({
      where: { userId: BigInt(userId) },
      create: { userId: BigInt(userId), ...data },
      update: data,
    });
    return { key };
  }

  async status(userId: number) {
    const agent = await this.prisma.cs2Agent.findUnique({
      where: { userId: BigInt(userId) },
      select: { lastSeenAt: true },
    });
    return { lastSeenAt: agent?.lastSeenAt?.toISOString() ?? null };
  }

  private async authenticate(key: string) {
    const agent = await this.prisma.cs2Agent.findUnique({
      where: { keyHash: hashKey(key) },
      select: { userId: true },
    });
    if (!agent) {
      throw new UnauthorizedException('Код подключения больше не действует');
    }
    await this.prisma.cs2Agent.updateMany({
      where: { userId: agent.userId },
      data: { lastSeenAt: new Date() },
    });
    return agent.userId;
  }

  async profiles(key: string) {
    const userId = await this.authenticate(key);
    const profiles = await this.prisma.steamProfile.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { steamId: true, personaName: true },
    });
    return {
      profiles: profiles.map((profile) => ({
        steamId: profile.steamId,
        name: profile.personaName || profile.steamId,
      })),
    };
  }

  async submit(dto: Cs2AgentSubmitDto) {
    const userId = await this.authenticate(dto.key);
    const now = new Date();
    const profiles = await this.prisma.steamProfile.findMany({
      where: { userId },
      select: {
        id: true,
        steamId: true,
        personaName: true,
        cs2LinkLostAt: true,
      },
    });
    const results = new Map(dto.results.map((item) => [item.steamId, item]));
    const newlyLost: string[] = [];

    for (const profile of profiles) {
      const linked = dto.linked.includes(profile.steamId);
      const lost = !linked && dto.lost.includes(profile.steamId);
      const item = results.get(profile.steamId);
      // Пустой чужой ответ не значит «нет рейтинга»: Valve мог его скрыть.
      const usable = item && (item.own || item.premier != null);
      if (lost && !profile.cs2LinkLostAt) {
        newlyLost.push(profile.personaName || profile.steamId);
      }

      await this.prisma.steamProfile.updateMany({
        where: { id: profile.id },
        data: {
          cs2AutoLinked: linked,
          cs2LinkLostAt: lost ? (profile.cs2LinkLostAt ?? now) : null,
          ...(usable
            ? {
                cs2PremierRating: item.premier ?? null,
                ...(item.own || item.wingman != null
                  ? { cs2WingmanRank: item.wingman ?? null }
                  : {}),
                ...(item.level != null ? { cs2ProfileRank: item.level } : {}),
                ...(item.xp != null ? { cs2ProfileXp: item.xp } : {}),
                cs2StatsSyncedAt: now,
                cs2ExactSyncedAt: now,
                cs2AutoSyncedAt: now,
                cs2LeetifyState: null,
              }
            : {}),
        },
      });
    }

    if (newlyLost.length > 0) {
      await this.notifyLost(userId, newlyLost);
    }
    return { ok: true };
  }

  private async notifyLost(userId: bigint, names: string[]) {
    const url = this.botService.getWebAppUrl('games');
    try {
      await this.botService.sendMessage(
        Number(userId),
        `CS2: Steam завершил вход: ${names.join(', ')}. ` +
          'Подключи заново на домашнем ПК, чтобы рейтинг обновлялся сам.',
        url
          ? Markup.inlineKeyboard([Markup.button.webApp('Открыть Игры', url)])
          : undefined,
      );
    } catch {
      // бот заблокирован: состояние видно в приложении
    }
  }
}
