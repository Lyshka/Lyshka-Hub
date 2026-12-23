import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { sleep } from './games.steam';

/** Лимит Leetify: 60 запросов в минуту на ключ. */
const REQUEST_GAP_MS = 1_200;
/** Данные с домашнего ПК точнее: пока они свежие, Leetify не спрашиваем. */
const AGENT_FRESH_MS = 24 * 60 * 60_000;

/**
 * ok: рейтинг получен из Leetify; pending: аккаунт там есть, рейтинга нет;
 * missing: аккаунт не зарегистрирован или скрыт.
 */
export type LeetifyState = 'ok' | 'pending' | 'missing';

type LeetifyAnswer =
  | { kind: 'profile'; premier: number | null; wingman: number | null }
  | { kind: 'missing' }
  | { kind: 'skip' }
  /** Ключ не принят или исчерпан лимит: дальше спрашивать бесполезно. */
  | { kind: 'stop' };

function rank(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null;
}

@Injectable()
export class LeetifyService {
  /** Запросы идут строго по одному, чтобы не превысить лимит. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  private apiKey() {
    return this.configService.get<string>('LEETIFY_API_KEY')?.trim() ?? '';
  }

  @Cron('7 * * * *')
  async hourlySync() {
    await this.sync();
  }

  /** Рейтинг всех аккаунтов или только аккаунтов одного пользователя. */
  sync(userId?: number): Promise<void> {
    if (!this.apiKey()) {
      return Promise.resolve();
    }
    const run = this.queue.then(() => this.run(userId));
    this.queue = run.catch((err: unknown) =>
      console.error(`Leetify: ${String(err)}`),
    );
    return this.queue as Promise<void>;
  }

  private async run(userId?: number) {
    const profiles = await this.prisma.steamProfile.findMany({
      where: userId == null ? {} : { userId: BigInt(userId) },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        steamId: true,
        cs2LeetifyState: true,
        cs2AutoSyncedAt: true,
      },
    });
    const answers = new Map<string, LeetifyAnswer>();

    for (const profile of profiles) {
      if (
        profile.cs2AutoSyncedAt &&
        Date.now() - profile.cs2AutoSyncedAt.getTime() < AGENT_FRESH_MS
      ) {
        continue;
      }
      let answer = answers.get(profile.steamId);
      if (!answer) {
        if (answers.size > 0) {
          await sleep(REQUEST_GAP_MS);
        }
        answer = await this.request(profile.steamId);
        answers.set(profile.steamId, answer);
      }
      if (answer.kind === 'stop') {
        return;
      }
      if (answer.kind !== 'skip') {
        await this.save(profile, answer);
      }
    }
  }

  private async request(steamId: string): Promise<LeetifyAnswer> {
    try {
      const response = await fetch(
        `https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=${encodeURIComponent(steamId)}`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'LyshkaHub/1.0',
            _leetify_key: this.apiKey(),
          },
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (response.status === 404) {
        return { kind: 'missing' };
      }
      if (response.status === 401 || response.status === 429) {
        console.error(
          response.status === 401
            ? 'Leetify: ключ LEETIFY_API_KEY не принят'
            : 'Leetify: превышен лимит запросов',
        );
        return { kind: 'stop' };
      }
      if (!response.ok) {
        console.error(`Leetify: ответ ${response.status}`);
        return { kind: 'skip' };
      }
      const data = (await response.json()) as {
        ranks?: { premier?: unknown; wingman?: unknown } | null;
      };
      if (!data.ranks) {
        return { kind: 'missing' };
      }
      return {
        kind: 'profile',
        premier: rank(data.ranks.premier),
        wingman: rank(data.ranks.wingman),
      };
    } catch (err) {
      console.error(`Leetify: ${String(err)}`);
      return { kind: 'skip' };
    }
  }

  private async save(
    profile: { id: string; cs2LeetifyState: string | null },
    answer: Extract<LeetifyAnswer, { kind: 'profile' | 'missing' }>,
  ) {
    const premier = answer.kind === 'profile' ? answer.premier : null;
    const state: LeetifyState =
      answer.kind === 'missing' ? 'missing' : premier ? 'ok' : 'pending';
    // Цифру из другого источника пустым ответом не затираем.
    const replaceRating = premier != null || profile.cs2LeetifyState === 'ok';

    await this.prisma.steamProfile.updateMany({
      where: { id: profile.id },
      data: {
        cs2LeetifyState: state,
        ...(replaceRating
          ? {
              cs2PremierRating: premier,
              cs2WingmanRank:
                answer.kind === 'profile' ? answer.wingman : null,
              cs2StatsSyncedAt: new Date(),
            }
          : {}),
      },
    });
  }
}
