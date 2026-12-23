import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { createHash, randomBytes } from 'crypto';
import { Markup } from 'telegraf';
import { AppsService } from '../apps/apps.service';
import { BotService } from '../bot/bot.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  fetchBulkMarketPricesUsd,
  fetchCs2Inventory,
  fetchGamesMeta,
  fetchMarketPriceUsd,
  fetchOwnedGames,
  fetchPlayerSummary,
  fetchWishlist,
  parseSteamInput,
  resolveSteamId,
  sleep,
} from './games.steam';
import { fetchCs2AccountStats } from './games.cs2stats';

function nextWednesdayLabel(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const weekday = get('weekday');
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const current = weekdayMap[weekday] ?? 0;
  const daysUntil = current === 3 ? 7 : (3 - current + 7) % 7;
  const next = new Date(Date.UTC(year, month - 1, day + daysUntil));
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(next);
}

function serializeProfile(
  profile: {
    id: string;
    steamId: string;
    vanityUrl: string | null;
    personaName: string;
    avatarUrl: string;
    accountEmail?: string;
    accountLogin?: string;
    weeklyDropDone?: boolean;
    weeklyDropDoneAt?: Date | null;
    cs2Hours?: number | null;
    cs2PremierRating?: number | null;
    cs2ProfileRank?: number | null;
    cs2ProfileXp?: number | null;
    cs2WingmanRank?: number | null;
    cs2StatsSyncedAt?: Date | null;
    cs2ExactSyncedAt?: Date | null;
    cs2AutoLinked?: boolean;
    cs2LeetifyState?: string | null;
    cs2LinkLostAt?: Date | null;
    cs2AutoSyncedAt?: Date | null;
    active: boolean;
    lastSyncAt: Date | null;
    lastInventorySyncAt?: Date | null;
    inventoryHidden?: boolean;
  },
  stats?: {
    total: number;
    owned: number;
    missing: number;
    inventoryValueUsd: number;
    inventoryCount: number;
  },
) {
  return {
    id: profile.id,
    steamId: profile.steamId,
    vanityUrl: profile.vanityUrl,
    personaName: profile.personaName || profile.steamId,
    avatarUrl: profile.avatarUrl,
    accountEmail: profile.accountEmail ?? '',
    accountLogin: profile.accountLogin ?? '',
    weeklyDropDone: Boolean(profile.weeklyDropDone),
    weeklyDropDoneAt: profile.weeklyDropDoneAt?.toISOString() ?? null,
    cs2Hours: profile.cs2Hours ?? null,
    cs2PremierRating: profile.cs2PremierRating ?? null,
    cs2ProfileRank: profile.cs2ProfileRank ?? null,
    cs2ProfileXp: profile.cs2ProfileXp ?? null,
    cs2WingmanRank: profile.cs2WingmanRank ?? null,
    cs2StatsSyncedAt: profile.cs2StatsSyncedAt?.toISOString() ?? null,
    cs2ExactSyncedAt: profile.cs2ExactSyncedAt?.toISOString() ?? null,
    cs2AutoLinked: Boolean(profile.cs2AutoLinked),
    cs2LeetifyState: profile.cs2LeetifyState ?? null,
    cs2LinkLost: Boolean(profile.cs2LinkLostAt),
    cs2AutoSyncedAt: profile.cs2AutoSyncedAt?.toISOString() ?? null,
    active: profile.active,
    profileUrl: profile.vanityUrl
      ? `https://steamcommunity.com/id/${profile.vanityUrl}`
      : `https://steamcommunity.com/profiles/${profile.steamId}`,
    lastSyncAt: profile.lastSyncAt?.toISOString() ?? null,
    lastInventorySyncAt: profile.lastInventorySyncAt?.toISOString() ?? null,
    inventoryHidden: Boolean(profile.inventoryHidden),
    stats: stats ?? {
      total: 0,
      owned: 0,
      missing: 0,
      inventoryValueUsd: 0,
      inventoryCount: 0,
    },
  };
}

function serializeGame(row: {
  id: string;
  appId: string;
  name: string;
  imageUrl: string;
  owned: boolean;
  priority: number;
  addedAt: Date | null;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    appId: row.appId,
    name: row.name,
    imageUrl: row.imageUrl,
    owned: row.owned,
    priority: row.priority,
    addedAt: row.addedAt?.toISOString() ?? null,
    storeUrl: `https://store.steampowered.com/app/${row.appId}`,
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class GamesService {
  private readonly dropNotified = new Map<string, number>();
  /** Пользователи, у которых сейчас идёт полное обновление. */
  private readonly syncing = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly botService: BotService,
    private readonly appsService: AppsService,
  ) {}

  private steamApiKey() {
    return this.configService.get<string>('STEAM_API_KEY')?.trim() ?? '';
  }

  private cs2SpaceApiKey() {
    return this.configService.get<string>('CS2_SPACE_API_KEY')?.trim() ?? '';
  }

  private cs2Number(
    value: number | undefined,
    min: number,
    max: number,
    nullable = false,
  ) {
    if (value == null && nullable) {
      return null;
    }
    if (
      value == null ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    ) {
      return null;
    }
    return value;
  }

  private normalizeAccountFields(data?: {
    accountEmail?: string;
    accountLogin?: string;
  }) {
    return {
      accountEmail: (data?.accountEmail ?? '').trim().slice(0, 200),
      accountLogin: (data?.accountLogin ?? '').trim().slice(0, 64),
    };
  }

  private async setActiveProfile(userId: number, profileId: string) {
    const uid = BigInt(userId);
    await this.prisma.steamProfile.updateMany({
      where: { userId: uid },
      data: { active: false },
    });
    await this.prisma.steamProfile.updateMany({
      where: { id: profileId, userId: uid },
      data: { active: true },
    });
  }

  async overview(userId: number) {
    try {
      const uid = BigInt(userId);
      const profiles = await this.prisma.steamProfile.findMany({
        where: { userId: uid },
        orderBy: { createdAt: 'asc' },
      });

      const active = profiles.find((p) => p.active) ?? profiles[0] ?? null;

      if (active && !active.active) {
        await this.setActiveProfile(userId, active.id);
        active.active = true;
      }

      const allGames = await this.prisma.steamWishlistGame.findMany({
        where: { userId: uid },
        select: { steamProfileId: true, owned: true },
      });

      const statsByProfile = new Map<
        string,
        {
          total: number;
          owned: number;
          missing: number;
          inventoryValueUsd: number;
          inventoryCount: number;
        }
      >();
      for (const profile of profiles) {
        statsByProfile.set(profile.id, {
          total: 0,
          owned: 0,
          missing: 0,
          inventoryValueUsd: 0,
          inventoryCount: 0,
        });
      }
      for (const game of allGames) {
        const stats = statsByProfile.get(game.steamProfileId);
        if (!stats) {
          continue;
        }
        stats.total += 1;
        if (game.owned) {
          stats.owned += 1;
        } else {
          stats.missing += 1;
        }
      }

      const inventoryRows = await this.prisma.steamInventoryItem.findMany({
        where: { steamProfileId: { in: profiles.map((p) => p.id) } },
        select: {
          steamProfileId: true,
          amount: true,
          priceUsd: true,
        },
      });
      for (const row of inventoryRows) {
        const stats = statsByProfile.get(row.steamProfileId);
        if (!stats) {
          continue;
        }
        stats.inventoryCount += row.amount;
        if (row.priceUsd != null) {
          stats.inventoryValueUsd += row.priceUsd * row.amount;
        }
      }
      for (const stats of statsByProfile.values()) {
        stats.inventoryValueUsd =
          Math.round(stats.inventoryValueUsd * 100) / 100;
      }

      const aggregate = {
        total: 0,
        owned: 0,
        missing: 0,
        inventoryValueUsd: 0,
        inventoryCount: 0,
      };
      for (const stats of statsByProfile.values()) {
        aggregate.total += stats.total;
        aggregate.owned += stats.owned;
        aggregate.missing += stats.missing;
        aggregate.inventoryValueUsd += stats.inventoryValueUsd;
        aggregate.inventoryCount += stats.inventoryCount;
      }
      aggregate.inventoryValueUsd =
        Math.round(aggregate.inventoryValueUsd * 100) / 100;

      const games = active
        ? await this.prisma.steamWishlistGame.findMany({
            where: { steamProfileId: active.id },
            orderBy: [{ owned: 'asc' }, { priority: 'asc' }, { name: 'asc' }],
          })
        : [];

      const owned = games.filter((g) => g.owned);
      const missing = games.filter((g) => !g.owned);
      const dropDone = profiles.filter((p) => p.weeklyDropDone).length;
      const dropPending = profiles.length - dropDone;

      return {
        steamConfigured: Boolean(this.steamApiKey()),
        leetifyConfigured: Boolean(
          this.configService.get<string>('LEETIFY_API_KEY')?.trim(),
        ),
        profiles: profiles.map((profile) =>
          serializeProfile(profile, statsByProfile.get(profile.id)),
        ),
        profile: active
          ? serializeProfile(active, statsByProfile.get(active.id))
          : null,
        stats: aggregate,
        weeklyDrop: {
          total: profiles.length,
          done: dropDone,
          pending: dropPending,
          nextResetLabel: nextWednesdayLabel(),
        },
        owned: owned.map(serializeGame),
        missing: missing.map(serializeGame),
      };
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  async linkProfile(
    userId: number,
    steamInput: string,
    meta?: {
      accountEmail?: string;
      accountLogin?: string;
    },
  ) {
    try {
      const apiKey = this.steamApiKey();
      const parsed = parseSteamInput(steamInput);
      const steamId = await resolveSteamId(steamInput, apiKey);
      const vanityUrl = parsed.vanity ?? null;
      const summary = await fetchPlayerSummary(steamId, apiKey);
      const uid = BigInt(userId);
      const fields = this.normalizeAccountFields(meta);

      const existing = await this.prisma.steamProfile.findUnique({
        where: {
          userId_steamId: {
            userId: uid,
            steamId,
          },
        },
      });
      if (existing) {
        throw new BadRequestException('Этот Steam аккаунт уже добавлен');
      }

      const profile = await this.prisma.steamProfile.create({
        data: {
          userId: uid,
          steamId,
          vanityUrl: vanityUrl || summary.vanityLogin || null,
          personaName: summary.personaName,
          avatarUrl: summary.avatarUrl,
          accountEmail: fields.accountEmail,
          accountLogin: fields.accountLogin,
          active: false,
        },
      });

      await this.setActiveProfile(userId, profile.id);
      try {
        await this.syncProfile(userId, profile.id, true);
      } catch {
        try {
          await this.syncProfile(userId, profile.id, false);
        } catch {
          //
        }
      }
      return this.overview(userId);
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  async updateProfile(
    userId: number,
    profileId: string,
    meta?: {
      accountEmail?: string;
      accountLogin?: string;
    },
  ) {
    try {
      const profile = await this.prisma.steamProfile.findFirst({
        where: { id: profileId, userId: BigInt(userId) },
      });
      if (!profile) {
        throw new NotFoundException('Аккаунт не найден');
      }
      const fields = this.normalizeAccountFields(meta);
      await this.prisma.steamProfile.update({
        where: { id: profileId },
        data: fields,
      });
      return this.overview(userId);
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  async startCs2LocalUpdate(userId: number, profileId: string) {
    const profile = await this.prisma.steamProfile.findFirst({
      where: { id: profileId, userId: BigInt(userId) },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Аккаунт не найден');
    }

    const now = new Date();
    const code = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const secretHash = createHash('sha256').update(code).digest('hex');

    await this.prisma.$transaction([
      this.prisma.cs2ConnectorChallenge.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: now } },
            { userId: BigInt(userId), steamProfileId: profile.id },
          ],
        },
      }),
      this.prisma.cs2ConnectorChallenge.create({
        data: {
          secretHash,
          userId: BigInt(userId),
          steamProfileId: profile.id,
          expiresAt,
        },
      }),
    ]);

    return { code, expiresAt: expiresAt.toISOString() };
  }

  async cs2LocalUpdateStatus(userId: number, profileId: string) {
    const profile = await this.prisma.steamProfile.findFirst({
      where: { id: profileId, userId: BigInt(userId) },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Аккаунт не найден');
    }

    const challenge = await this.prisma.cs2ConnectorChallenge.findFirst({
      where: { userId: BigInt(userId), steamProfileId: profile.id },
      orderBy: { createdAt: 'desc' },
      select: { expiresAt: true, usedAt: true },
    });
    if (!challenge) {
      return { state: 'idle' as const, expiresAt: null };
    }
    if (challenge.usedAt) {
      return {
        state: 'completed' as const,
        expiresAt: challenge.expiresAt.toISOString(),
      };
    }
    if (challenge.expiresAt.getTime() <= Date.now()) {
      return {
        state: 'expired' as const,
        expiresAt: challenge.expiresAt.toISOString(),
      };
    }
    return {
      state: 'waiting' as const,
      expiresAt: challenge.expiresAt.toISOString(),
    };
  }

  async submitCs2LocalUpdate(data: {
    code: string;
    steamId: string;
    cs2ProfileRank: number;
    cs2ProfileXp: number;
    cs2PremierRating?: number;
    cs2WingmanRank?: number;
  }) {
    const now = new Date();
    const secretHash = createHash('sha256')
      .update(data.code)
      .digest('hex');
    const cs2ProfileRank = this.cs2Number(data.cs2ProfileRank, 1, 40);
    const cs2ProfileXp = this.cs2Number(data.cs2ProfileXp, 0, 4999);
    const cs2PremierRating = this.cs2Number(
      data.cs2PremierRating,
      1000,
      100000,
      true,
    );
    const cs2WingmanRank = this.cs2Number(data.cs2WingmanRank, 1, 18, true);

    if (cs2ProfileRank == null || cs2ProfileXp == null) {
      throw new BadRequestException('Некорректные данные CS2');
    }

    await this.prisma.$transaction(async (tx) => {
      const challenge = await tx.cs2ConnectorChallenge.findFirst({
        where: {
          secretHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        select: {
          id: true,
          steamProfileId: true,
          steamProfile: { select: { steamId: true } },
        },
      });
      if (!challenge || challenge.steamProfile.steamId !== data.steamId) {
        throw new BadRequestException('Код подключения недействителен');
      }

      const used = await tx.cs2ConnectorChallenge.updateMany({
        where: { id: challenge.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (used.count !== 1) {
        throw new BadRequestException('Код подключения уже использован');
      }

      await tx.steamProfile.update({
        where: { id: challenge.steamProfileId },
        data: {
          cs2ProfileRank,
          cs2ProfileXp,
          cs2PremierRating,
          cs2WingmanRank,
          cs2StatsSyncedAt: now,
          cs2ExactSyncedAt: now,
        },
      });
    });

    return { ok: true };
  }

  async setWeeklyDrop(userId: number, profileId: string, done: boolean) {
    try {
      const profile = await this.prisma.steamProfile.findFirst({
        where: { id: profileId, userId: BigInt(userId) },
      });
      if (!profile) {
        throw new NotFoundException('Аккаунт не найден');
      }
      await this.prisma.steamProfile.update({
        where: { id: profileId },
        data: {
          weeklyDropDone: done,
          weeklyDropDoneAt: done ? new Date() : null,
        },
      });
      return this.overview(userId);
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  /**
   * Полное обновление идёт минуты, а nginx обрывает запрос через 60 секунд,
   * поэтому работаем в фоне, а экран спрашивает syncStatus.
   */
  startSyncAll(
    userId: number,
    isAdmin: boolean,
    syncRating: () => Promise<void>,
  ) {
    if (!isAdmin) {
      throw new ForbiddenException('Синхронизация доступна только админу');
    }
    if (!this.syncing.has(userId)) {
      this.syncing.add(userId);
      void (async () => {
        try {
          await syncRating();
          await this.syncAll(userId);
        } catch (err) {
          console.error(`Обновление игр: ${String(err)}`);
        } finally {
          this.syncing.delete(userId);
        }
      })();
    }
    return this.syncStatus(userId);
  }

  syncStatus(userId: number) {
    return { running: this.syncing.has(userId) };
  }

  private async syncAll(userId: number) {
    try {
      const profiles = await this.prisma.steamProfile.findMany({
        where: { userId: BigInt(userId) },
        orderBy: { createdAt: 'asc' },
      });

      for (const profile of profiles) {
        try {
          await this.syncProfile(userId, profile.id, false);
        } catch {
          //
        }
      }
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  async selectProfile(userId: number, profileId: string) {
    try {
      const profile = await this.prisma.steamProfile.findFirst({
        where: { id: profileId, userId: BigInt(userId) },
      });
      if (!profile) {
        throw new NotFoundException('Аккаунт не найден');
      }
      await this.setActiveProfile(userId, profileId);
      return this.overview(userId);
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  async deleteProfile(userId: number, profileId: string) {
    try {
      const uid = BigInt(userId);
      const profile = await this.prisma.steamProfile.findFirst({
        where: { id: profileId, userId: uid },
      });
      if (!profile) {
        throw new NotFoundException('Аккаунт не найден');
      }

      await this.prisma.steamProfile.delete({ where: { id: profileId } });

      if (profile.active) {
        const next = await this.prisma.steamProfile.findFirst({
          where: { userId: uid },
          orderBy: { createdAt: 'asc' },
        });
        if (next) {
          await this.setActiveProfile(userId, next.id);
        }
      }

      return this.overview(userId);
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  async syncProfile(
    userId: number,
    profileId: string,
    required = false,
  ) {
    const apiKey = this.steamApiKey();
    const profile = await this.prisma.steamProfile.findFirst({
      where: { id: profileId, userId: BigInt(userId) },
    });
    if (!profile) {
      throw new NotFoundException('Аккаунт не найден');
    }

    const summary = await fetchPlayerSummary(profile.steamId, apiKey);

    let wishlist: Awaited<ReturnType<typeof fetchWishlist>>;
    try {
      wishlist = await fetchWishlist(profile.steamId);
    } catch (err) {
      if (required) {
        throw err;
      }
      wishlist = new Map();
    }

    let ownedGames: Awaited<ReturnType<typeof fetchOwnedGames>>;
    try {
      ownedGames = await fetchOwnedGames(profile.steamId, apiKey);
    } catch {
      ownedGames = new Map();
    }

    const wishlistIds = [...wishlist.keys()];
    const ownedIds = [...ownedGames.keys()];
    const keepIds = [...new Set([...wishlistIds, ...ownedIds])];
    const missingIds = wishlistIds.filter((id) => !ownedGames.has(id));
    const meta = await fetchGamesMeta(missingIds);
    const now = new Date();
    const uid = BigInt(userId);

    for (const appId of missingIds) {
      const entry = wishlist.get(appId);
      const details = meta.get(appId);
      await this.prisma.steamWishlistGame.upsert({
        where: {
          steamProfileId_appId: {
            steamProfileId: profile.id,
            appId,
          },
        },
        create: {
          userId: uid,
          steamProfileId: profile.id,
          appId,
          name: details?.name ?? `Игра ${appId}`,
          imageUrl: details?.imageUrl ?? '',
          owned: false,
          priority: entry?.priority ?? 0,
          addedAt: entry?.added ? new Date(entry.added * 1000) : null,
          updatedAt: now,
        },
        update: {
          name: details?.name ?? `Игра ${appId}`,
          imageUrl: details?.imageUrl ?? '',
          owned: false,
          priority: entry?.priority ?? 0,
          addedAt: entry?.added ? new Date(entry.added * 1000) : null,
          updatedAt: now,
        },
      });
    }

    for (const [appId, game] of ownedGames) {
      await this.prisma.steamWishlistGame.upsert({
        where: {
          steamProfileId_appId: {
            steamProfileId: profile.id,
            appId,
          },
        },
        create: {
          userId: uid,
          steamProfileId: profile.id,
          appId,
          name: game.name,
          imageUrl: game.imageUrl,
          owned: true,
          priority: 0,
          addedAt: null,
          updatedAt: now,
        },
        update: {
          name: game.name,
          imageUrl: game.imageUrl,
          owned: true,
          priority: 0,
          updatedAt: now,
        },
      });
    }

    if (keepIds.length === 0) {
      await this.prisma.steamWishlistGame.deleteMany({
        where: { steamProfileId: profile.id },
      });
    } else {
      await this.prisma.steamWishlistGame.deleteMany({
        where: {
          steamProfileId: profile.id,
          appId: { notIn: keepIds },
        },
      });
    }

    await this.prisma.steamProfile.update({
      where: { id: profile.id },
      data: {
        lastSyncAt: now,
        personaName: summary.personaName,
        avatarUrl: summary.avatarUrl,
        ...(summary.vanityLogin
          ? {
              vanityUrl: profile.vanityUrl || summary.vanityLogin,
              accountLogin: profile.accountLogin || summary.vanityLogin,
            }
          : {}),
      },
    });

    try {
      await this.syncCs2Stats(profile.id, profile.steamId);
    } catch {
      //
    }

    try {
      await this.syncInventory(profile.id, profile.steamId);
    } catch {
      //
    }
  }

  private async syncCs2Stats(
    profileId: string,
    steamId: string,
  ) {
    const stats = await fetchCs2AccountStats(steamId, this.steamApiKey(), {
      cs2SpaceApiKey: this.cs2SpaceApiKey(),
    });
    const current = await this.prisma.steamProfile.findUnique({
      where: { id: profileId },
      select: { cs2ExactSyncedAt: true },
    });

    if (current?.cs2ExactSyncedAt) {
      if (stats.cs2Hours != null) {
        await this.prisma.steamProfile.update({
          where: { id: profileId },
          data: { cs2Hours: stats.cs2Hours },
        });
      }
      return;
    }

    await this.prisma.steamProfile.update({
      where: { id: profileId },
      data: {
        cs2Hours: stats.cs2Hours,
        // Пустой ответ не должен стирать рейтинг, полученный из Leetify.
        ...(stats.cs2PremierRating != null
          ? { cs2PremierRating: stats.cs2PremierRating }
          : {}),
        ...(stats.cs2WingmanRank != null
          ? { cs2WingmanRank: stats.cs2WingmanRank }
          : {}),
        cs2StatsSyncedAt: new Date(),
      },
    });
  }

  async syncInventory(profileId: string, steamId: string) {
    const result = await fetchCs2Inventory(steamId);
    const now = new Date();

    if (result.hidden) {
      await this.prisma.steamInventoryItem.deleteMany({
        where: { steamProfileId: profileId },
      });
      await this.prisma.steamProfile.update({
        where: { id: profileId },
        data: {
          inventoryHidden: true,
          lastInventorySyncAt: now,
        },
      });
      return;
    }

    const names = [
      ...new Set(
        result.items
          .filter((item) => item.marketHashName)
          .map((item) => item.marketHashName),
      ),
    ];

    const priceMap = new Map<string, number | null>();
    const staleBefore = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const cached = await this.prisma.steamMarketPrice.findMany({
      where: { marketHashName: { in: names } },
    });
    for (const row of cached) {
      if (row.updatedAt >= staleBefore && row.priceUsd != null) {
        priceMap.set(row.marketHashName, row.priceUsd);
      }
    }

    const bulk = await fetchBulkMarketPricesUsd();
    for (const name of names) {
      if (priceMap.has(name)) {
        continue;
      }
      const bulkPrice = bulk.get(name);
      if (bulkPrice != null) {
        priceMap.set(name, bulkPrice);
        await this.prisma.steamMarketPrice.upsert({
          where: { marketHashName: name },
          create: {
            marketHashName: name,
            priceUsd: bulkPrice,
            updatedAt: now,
          },
          update: {
            priceUsd: bulkPrice,
            updatedAt: now,
          },
        });
      }
    }

    const missing = names.filter((name) => !priceMap.has(name));
    for (const name of missing.slice(0, 40)) {
      const price = await fetchMarketPriceUsd(name);
      priceMap.set(name, price);
      await this.prisma.steamMarketPrice.upsert({
        where: { marketHashName: name },
        create: {
          marketHashName: name,
          priceUsd: price,
          updatedAt: now,
        },
        update: {
          priceUsd: price,
          updatedAt: now,
        },
      });
      await sleep(250);
    }

    const keepAssetIds: string[] = [];
    for (const item of result.items) {
      keepAssetIds.push(item.assetId);
      const priceUsd = item.marketHashName
        ? (priceMap.get(item.marketHashName) ?? null)
        : null;

      await this.prisma.steamInventoryItem.upsert({
        where: {
          steamProfileId_assetId: {
            steamProfileId: profileId,
            assetId: item.assetId,
          },
        },
        create: {
          steamProfileId: profileId,
          assetId: item.assetId,
          classId: item.classId,
          instanceId: item.instanceId,
          name: item.name,
          marketHashName: item.marketHashName,
          iconUrl: item.iconUrl,
          amount: item.amount,
          marketable: item.marketable,
          typeLabel: item.typeLabel,
          rarity: item.rarity,
          exterior: item.exterior,
          priceUsd,
          updatedAt: now,
        },
        update: {
          classId: item.classId,
          instanceId: item.instanceId,
          name: item.name,
          marketHashName: item.marketHashName,
          iconUrl: item.iconUrl,
          amount: item.amount,
          marketable: item.marketable,
          typeLabel: item.typeLabel,
          rarity: item.rarity,
          exterior: item.exterior,
          priceUsd,
          updatedAt: now,
        },
      });
    }

    if (keepAssetIds.length === 0) {
      await this.prisma.steamInventoryItem.deleteMany({
        where: { steamProfileId: profileId },
      });
    } else {
      await this.prisma.steamInventoryItem.deleteMany({
        where: {
          steamProfileId: profileId,
          assetId: { notIn: keepAssetIds },
        },
      });
    }

    await this.prisma.steamProfile.update({
      where: { id: profileId },
      data: {
        inventoryHidden: false,
        lastInventorySyncAt: now,
      },
    });
  }

  async repriceMissingItems(profileId: string) {
    const rows = await this.prisma.steamInventoryItem.findMany({
      where: {
        steamProfileId: profileId,
        priceUsd: null,
        marketHashName: { not: '' },
      },
      select: { id: true, marketHashName: true },
    });
    if (rows.length === 0) {
      return;
    }

    const bulk = await fetchBulkMarketPricesUsd();
    const now = new Date();
    for (const row of rows) {
      const price = bulk.get(row.marketHashName);
      if (price == null) {
        continue;
      }
      await this.prisma.steamInventoryItem.update({
        where: { id: row.id },
        data: { priceUsd: price, updatedAt: now },
      });
      await this.prisma.steamMarketPrice.upsert({
        where: { marketHashName: row.marketHashName },
        create: {
          marketHashName: row.marketHashName,
          priceUsd: price,
          updatedAt: now,
        },
        update: {
          priceUsd: price,
          updatedAt: now,
        },
      });
    }
  }

  async getInventory(userId: number) {
    try {
      const uid = BigInt(userId);
      const profile = await this.prisma.steamProfile.findFirst({
        where: { userId: uid, active: true },
      });
      const active =
        profile ??
        (await this.prisma.steamProfile.findFirst({
          where: { userId: uid },
          orderBy: { createdAt: 'asc' },
        }));

      if (!active) {
        return {
          profile: null,
          hidden: false,
          totalValueUsd: 0,
          itemsCount: 0,
          items: [],
        };
      }

      const stale =
        !active.lastInventorySyncAt ||
        Date.now() - active.lastInventorySyncAt.getTime() >
          12 * 60 * 60 * 1000;

      const needsMeta =
        (await this.prisma.steamInventoryItem.count({
          where: {
            steamProfileId: active.id,
            marketHashName: { not: '' },
            typeLabel: '',
          },
        })) > 0;

      if (stale || needsMeta) {
        try {
          await this.syncInventory(active.id, active.steamId);
        } catch {
          //
        }
      }

      try {
        await this.repriceMissingItems(active.id);
      } catch {
        //
      }

      const fresh = await this.prisma.steamProfile.findUnique({
        where: { id: active.id },
      });
      const items = await this.prisma.steamInventoryItem.findMany({
        where: { steamProfileId: active.id },
      });

      items.sort((a, b) => {
        const aPrice = a.priceUsd;
        const bPrice = b.priceUsd;
        const aHas = aPrice != null;
        const bHas = bPrice != null;
        if (aHas !== bHas) {
          return aHas ? -1 : 1;
        }
        if (aHas && bHas) {
          const aTotal = aPrice * a.amount;
          const bTotal = bPrice * b.amount;
          if (bTotal !== aTotal) {
            return bTotal - aTotal;
          }
        }
        return a.name.localeCompare(b.name, 'ru');
      });

      let totalValueUsd = 0;
      for (const item of items) {
        if (item.priceUsd != null) {
          totalValueUsd += item.priceUsd * item.amount;
        }
      }
      totalValueUsd = Math.round(totalValueUsd * 100) / 100;
      const itemsCount = items.reduce((sum, i) => sum + i.amount, 0);

      return {
        profile: fresh
          ? serializeProfile(fresh, {
              total: 0,
              owned: 0,
              missing: 0,
              inventoryValueUsd: totalValueUsd,
              inventoryCount: itemsCount,
            })
          : null,
        hidden: Boolean(fresh?.inventoryHidden),
        totalValueUsd,
        itemsCount,
        items: items.map((item) => ({
          id: item.id,
          name: item.name,
          marketHashName: item.marketHashName,
          iconUrl: item.iconUrl,
          amount: item.amount,
          marketable: item.marketable,
          typeLabel: item.typeLabel || 'Другое',
          rarity: item.rarity || '',
          exterior: item.exterior || '',
          priceUsd: item.priceUsd,
          totalUsd:
            item.priceUsd != null
              ? Math.round(item.priceUsd * item.amount * 100) / 100
              : null,
        })),
      };
    } catch (err) {
      this.rethrowDbError(err);
    }
  }

  @Cron('15 6 * * *', { timeZone: 'Europe/Moscow' })
  async dailySyncAll() {
    const profiles = await this.prisma.steamProfile.findMany({
      select: { id: true, userId: true },
    });
    for (const profile of profiles) {
      try {
        await this.syncProfile(Number(profile.userId), profile.id);
      } catch {
        continue;
      }
    }
  }

  @Cron('0 0 * * 3', { timeZone: 'Europe/Moscow' })
  async resetWeeklyDrops() {
    await this.prisma.steamProfile.updateMany({
      where: { weeklyDropDone: true },
      data: {
        weeklyDropDone: false,
        weeklyDropDoneAt: null,
      },
    });
  }

  @Cron('*/15 * * * *')
  async notifyWeeklyDrops() {
    const local = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Moscow',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (type: string) =>
      local.find((part) => part.type === type)?.value ?? '';
    const hour = Number(get('hour'));
    const minute = Number(get('minute'));
    const dayKey = `${get('year')}-${get('month')}-${get('day')}`;
    const slots = [
      { key: 'noon', hour: 12, minute: 0 },
      { key: 'evening', hour: 20, minute: 0 },
    ];
    const activeSlot = slots.find(
      (slot) =>
        hour > slot.hour ||
        (hour === slot.hour && minute >= slot.minute && minute < slot.minute + 15),
    );
    if (!activeSlot) {
      return;
    }

    const pending = await this.prisma.steamProfile.findMany({
      where: { weeklyDropDone: false },
      orderBy: { createdAt: 'asc' },
      select: {
        userId: true,
        personaName: true,
      },
    });
    if (pending.length === 0) {
      return;
    }

    const subscribers = new Set(
      await this.appsService.listSubscriberIds('games'),
    );
    const byUser = new Map<string, string[]>();
    for (const row of pending) {
      const userId = Number(row.userId);
      if (!subscribers.has(userId)) {
        continue;
      }
      const key = String(userId);
      const list = byUser.get(key) ?? [];
      list.push(row.personaName || 'Steam');
      byUser.set(key, list);
    }

    const webAppUrl = this.botService.getWebAppUrl('games');
    const now = Date.now();

    for (const [userId, names] of byUser) {
      const notifyKey = `${userId}:${dayKey}:${activeSlot.key}`;
      if (this.dropNotified.has(notifyKey)) {
        continue;
      }
      const shown = names.slice(0, 8);
      const rest = names.length - shown.length;
      const lines = shown.map((name) => `• ${name}`);
      if (rest > 0) {
        lines.push(`• и ещё ${rest}`);
      }
      const text = [
        'CS2: не забудь сыграть и забрать еженедельный дроп',
        '',
        `Осталось аккаунтов: ${names.length}`,
        '',
        ...lines,
        '',
        `Сброс каждую среду · следующий ${nextWednesdayLabel()}`,
      ].join('\n');
      const extra = webAppUrl
        ? Markup.inlineKeyboard([
            Markup.button.webApp('Открыть Игры', webAppUrl),
          ])
        : undefined;
      try {
        await this.botService.sendMessage(Number(userId), text, extra);
        this.dropNotified.set(notifyKey, now);
      } catch {
        continue;
      }
    }
  }

  private rethrowDbError(err: unknown): never {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: string }).code)
        : '';
    const message =
      err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: string }).message)
        : '';
    if (
      code === 'P2021' ||
      message.includes('SteamProfile') ||
      message.includes('SteamWishlistGame') ||
      message.includes('SteamInventoryItem')
    ) {
      throw new BadRequestException(
        'Таблицы игр не созданы. Перезапусти backend — миграция должна примениться автоматически.',
      );
    }
    throw err;
  }
}
