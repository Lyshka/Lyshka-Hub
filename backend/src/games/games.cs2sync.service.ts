import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import QRCode from 'qrcode';
import { EAuthTokenPlatformType, LoginSession } from 'steam-session';
import { Markup } from 'telegraf';
import { BotService } from '../bot/bot.service';
import { PrismaService } from '../prisma/prisma.service';
import { renewTokenIfNeeded, runGcSession, type GcStats } from './games.cs2gc';
import { decryptToken, encryptToken } from './games.cs2token';

const LOGIN_TIMEOUT_MS = 180_000;
/** Защита от повторных заходов, если жать «Синхронизировать» подряд. */
const MANUAL_COOLDOWN_MS = 5 * 60_000;

type LoginState = {
  state: 'waiting' | 'scanned' | 'syncing' | 'completed' | 'failed';
  message: string;
  qrDataUrl: string | null;
  challengeUrl: string | null;
};

type PendingLogin = LoginState & {
  profileId: string;
  session: LoginSession;
};

@Injectable()
export class Cs2SyncService {
  private readonly logins = new Map<number, PendingLogin>();
  /** Заходы в Steam идут строго по одному. */
  private queue: Promise<unknown> = Promise.resolve();
  private cronRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly botService: BotService,
  ) {}

  private secret() {
    const secret = this.configService.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
    if (!secret) {
      throw new Error('TELEGRAM_BOT_TOKEN не задан');
    }
    return secret;
  }

  async startLogin(userId: number, profileId: string): Promise<LoginState> {
    const profile = await this.prisma.steamProfile.findFirst({
      where: { id: profileId, userId: BigInt(userId) },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Аккаунт не найден');
    }

    this.logins.get(userId)?.session.cancelLoginAttempt();
    this.logins.delete(userId);

    const session = new LoginSession(EAuthTokenPlatformType.SteamClient, {
      machineId: true,
      machineFriendlyName: 'Lyshka Hub',
    });
    session.loginTimeout = LOGIN_TIMEOUT_MS;
    const login: PendingLogin = {
      profileId,
      session,
      state: 'waiting',
      message: 'Отсканируй код в приложении Steam',
      qrDataUrl: null,
      challengeUrl: null,
    };
    const fail = (message: string) => {
      login.state = 'failed';
      login.message = message;
      login.qrDataUrl = null;
      login.challengeUrl = null;
    };

    session.on('error', () => fail('Steam не подтвердил вход'));
    session.on('timeout', () => fail('Время QR-кода истекло'));
    session.on('remoteInteraction', () => {
      login.state = 'scanned';
      login.message = 'Подтверди вход в приложении Steam';
    });
    session.on('authenticated', () => {
      this.completeLogin(userId, login).catch((err: unknown) => {
        console.warn(`Подключение CS2: ${String(err)}`);
        fail('Не удалось сохранить вход, попробуй ещё раз');
      });
    });

    this.logins.set(userId, login);
    try {
      const started = await session.startWithQR();
      if (!started.qrChallengeUrl) {
        throw new Error('no challenge');
      }
      login.qrDataUrl = await QRCode.toDataURL(started.qrChallengeUrl, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 480,
      });
      login.challengeUrl = started.qrChallengeUrl;
    } catch {
      session.cancelLoginAttempt();
      if (this.logins.get(userId) === login) {
        this.logins.delete(userId);
      }
      throw new BadRequestException(
        'Steam не ответил, попробуй ещё раз через минуту',
      );
    }
    return this.publicState(login);
  }

  loginStatus(userId: number, profileId: string): LoginState {
    const login = this.logins.get(userId);
    if (!login || login.profileId !== profileId) {
      return {
        state: 'failed',
        message: 'Подключение прервано, начни заново',
        qrDataUrl: null,
        challengeUrl: null,
      };
    }
    return this.publicState(login);
  }

  async disconnect(userId: number, profileId: string) {
    const result = await this.prisma.steamProfile.updateMany({
      where: { id: profileId, userId: BigInt(userId) },
      data: { cs2TokenEnc: null, cs2LinkLostAt: null },
    });
    if (result.count === 0) {
      throw new NotFoundException('Аккаунт не найден');
    }
    return { ok: true };
  }

  /** Фоновое обновление после ручной синхронизации. */
  requestSync(userId: number) {
    this.enqueue(() => this.syncUser(BigInt(userId), MANUAL_COOLDOWN_MS)).catch(
      (err: unknown) => console.warn(`Синхронизация CS2: ${String(err)}`),
    );
  }

  @Cron('7 * * * *')
  async hourlySync() {
    if (this.cronRunning) {
      return;
    }
    this.cronRunning = true;
    try {
      const owners = await this.prisma.steamProfile.findMany({
        where: { cs2TokenEnc: { not: null } },
        distinct: ['userId'],
        select: { userId: true },
      });
      for (const { userId } of owners) {
        try {
          await this.enqueue(() => this.syncUser(userId));
        } catch (err) {
          console.warn(`Синхронизация CS2: ${String(err)}`);
        }
      }
    } finally {
      this.cronRunning = false;
    }
  }

  private publicState(login: PendingLogin): LoginState {
    const { state, message, qrDataUrl, challengeUrl } = login;
    return { state, message, qrDataUrl, challengeUrl };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async completeLogin(userId: number, login: PendingLogin) {
    if (this.logins.get(userId) !== login) {
      return;
    }
    const steamId = login.session.steamID.getSteamID64();
    // В приложении Steam мог быть выбран другой аккаунт: подключаем тот,
    // которым реально вошли, если он есть в списке.
    const profile = await this.prisma.steamProfile.findUnique({
      where: { userId_steamId: { userId: BigInt(userId), steamId } },
      select: { id: true, personaName: true },
    });
    login.qrDataUrl = null;
    login.challengeUrl = null;
    if (!profile) {
      login.state = 'failed';
      login.message =
        'Вход выполнен аккаунтом, которого нет в списке. Переключи аккаунт в приложении Steam';
      return;
    }

    await this.prisma.steamProfile.update({
      where: { id: profile.id },
      data: {
        cs2TokenEnc: encryptToken(login.session.refreshToken, this.secret()),
        cs2LinkLostAt: null,
      },
    });
    login.state = 'syncing';
    login.message = 'Получаем рейтинг из CS2';

    const synced = await this.enqueue(() =>
      this.syncUser(BigInt(userId), 0, profile.id),
    ).catch(() => false);
    const name = profile.personaName || steamId;
    login.state = 'completed';
    login.message = synced
      ? `${name}: автообновление включено`
      : `${name} подключён. Рейтинг появится при следующем обновлении, в течение часа`;
  }

  /**
   * Каждый подключённый аккаунт запрашивает свой профиль, а заодно пробует
   * получить рейтинг тех, кто ещё не подключён.
   */
  private async syncUser(
    userId: bigint,
    cooldownMs = 0,
    onlyProfileId?: string,
  ) {
    const profiles = await this.prisma.steamProfile.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        steamId: true,
        personaName: true,
        cs2TokenEnc: true,
        cs2AutoSyncedAt: true,
      },
    });
    const unlinked = new Map(
      profiles
        .filter((profile) => !profile.cs2TokenEnc)
        .map((profile) => [profile.steamId, profile.id]),
    );
    let synced = false;

    for (const profile of profiles) {
      if (
        !profile.cs2TokenEnc ||
        (onlyProfileId && profile.id !== onlyProfileId) ||
        (cooldownMs > 0 &&
          profile.cs2AutoSyncedAt &&
          Date.now() - profile.cs2AutoSyncedAt.getTime() < cooldownMs)
      ) {
        continue;
      }
      let refreshToken = decryptToken(profile.cs2TokenEnc, this.secret());
      if (!refreshToken) {
        await this.markLinkLost(userId, profile, profile.cs2TokenEnc);
        continue;
      }

      let storedToken = profile.cs2TokenEnc;
      const renewed = await renewTokenIfNeeded(refreshToken);
      if (renewed) {
        const renewedEnc = encryptToken(renewed, this.secret());
        // Старый токен уже не действует. Если аккаунт успели отключить,
        // новый не сохраняем.
        const saved = await this.prisma.steamProfile.updateMany({
          where: { id: profile.id, cs2TokenEnc: storedToken },
          data: { cs2TokenEnc: renewedEnc },
        });
        if (saved.count === 0) {
          continue;
        }
        storedToken = renewedEnc;
        refreshToken = renewed;
      }

      const result = await runGcSession({
        refreshToken,
        steamId: profile.steamId,
        foreignIds: [...unlinked.keys()],
      });

      if (result.outcome === 'dead-token') {
        await this.markLinkLost(userId, profile, storedToken);
        continue;
      }
      if (result.own) {
        await this.saveOwn(profile.id, result.own);
        synced = true;
      }
      for (const [steamId, stats] of result.foreign) {
        const foreignId = unlinked.get(steamId);
        // Пустой чужой ответ не значит «нет рейтинга»: Valve мог его скрыть.
        if (foreignId && stats.premier != null) {
          await this.saveForeign(foreignId, stats);
          unlinked.delete(steamId);
        }
      }
      console.log(
        `CS2 ${profile.steamId}: ${result.outcome}, ` +
          `чужих ответов ${result.foreign.size}, без рейтинга осталось ${unlinked.size}`,
      );
    }
    return synced;
  }

  private async saveOwn(profileId: string, stats: GcStats) {
    const now = new Date();
    await this.prisma.steamProfile.updateMany({
      where: { id: profileId },
      data: {
        cs2PremierRating: stats.premier,
        cs2WingmanRank: stats.wingman,
        ...(stats.level != null ? { cs2ProfileRank: stats.level } : {}),
        ...(stats.xp != null ? { cs2ProfileXp: stats.xp } : {}),
        cs2StatsSyncedAt: now,
        cs2ExactSyncedAt: now,
        cs2AutoSyncedAt: now,
      },
    });
  }

  private async saveForeign(profileId: string, stats: GcStats) {
    const now = new Date();
    await this.prisma.steamProfile.updateMany({
      where: { id: profileId },
      data: {
        cs2PremierRating: stats.premier,
        ...(stats.wingman != null ? { cs2WingmanRank: stats.wingman } : {}),
        ...(stats.level != null ? { cs2ProfileRank: stats.level } : {}),
        ...(stats.xp != null ? { cs2ProfileXp: stats.xp } : {}),
        cs2StatsSyncedAt: now,
        cs2ExactSyncedAt: now,
        cs2AutoSyncedAt: now,
      },
    });
  }

  private async markLinkLost(
    userId: bigint,
    profile: { id: string; steamId: string; personaName: string },
    storedToken: string,
  ) {
    // Если за это время аккаунт подключили заново, новый токен не трогаем.
    const cleared = await this.prisma.steamProfile.updateMany({
      where: { id: profile.id, cs2TokenEnc: storedToken },
      data: { cs2TokenEnc: null, cs2LinkLostAt: new Date() },
    });
    if (cleared.count === 0) {
      return;
    }
    const url = this.botService.getWebAppUrl('games');
    try {
      await this.botService.sendMessage(
        Number(userId),
        `CS2: Steam завершил вход аккаунта ${profile.personaName || profile.steamId}. ` +
          'Подключи его заново, чтобы рейтинг обновлялся сам.',
        url
          ? Markup.inlineKeyboard([Markup.button.webApp('Открыть Игры', url)])
          : undefined,
      );
    } catch {
      // бот заблокирован: состояние видно в приложении
    }
  }
}
