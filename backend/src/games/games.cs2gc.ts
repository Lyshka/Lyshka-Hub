import NodeCS2 from 'node-cs2';
import { EAuthTokenPlatformType, LoginSession } from 'steam-session';
import SteamUser from 'steam-user';

const CS2_APP_ID = 730;
const CS2_XP_BASE = 327680000;
const CS2_XP_LEVEL_SIZE = 5000;
const SESSION_TIMEOUT_MS = 60_000;
/** Steam сообщает о чужой игровой сессии сразу после входа отдельным событием. */
const BLOCKED_CHECK_MS = 2_000;
/** Чужие профили могут не отвечать: не держим CS2 запущенной дольше нужного. */
const MAX_FOREIGN_TIMEOUTS = 2;
/** Продлеваем токен заранее, он живёт около 200 дней. */
const RENEW_BEFORE_MS = 30 * 24 * 60 * 60 * 1000;

/** Ответы Steam, после которых токен бесполезен и нужен новый вход. */
const DEAD_TOKEN_RESULTS = new Set<number>([
  5, // InvalidPassword
  15, // AccessDenied
  26, // Revoked
  27, // Expired
  121, // InvalidSignature
]);

type GcRanking = {
  rank_id?: number | null;
  rank_type_id?: number | null;
};

export type GcProfile = {
  player_level?: number | null;
  player_cur_xp?: number | null;
  ranking?: unknown;
  rankings?: unknown;
};

export type GcStats = {
  premier: number | null;
  wingman: number | null;
  level: number | null;
  xp: number | null;
};

export type GcSessionResult = {
  outcome: 'ok' | 'busy' | 'dead-token' | 'failed';
  own: GcStats | null;
  foreign: Map<string, GcStats>;
};

function positiveInteger(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export function parseGcProfile(profile: GcProfile): GcStats {
  const rankings = [
    ...(Array.isArray(profile.rankings) ? profile.rankings : []),
    ...(profile.ranking ? [profile.ranking] : []),
  ] as GcRanking[];
  const rank = (type: number) =>
    positiveInteger(
      rankings.find((item) => item.rank_type_id === type && item.rank_id)
        ?.rank_id,
    );
  const rawXp = positiveInteger(profile.player_cur_xp);

  return {
    premier: rank(11),
    wingman: rank(7),
    level: positiveInteger(profile.player_level),
    xp:
      rawXp != null && rawXp >= CS2_XP_BASE
        ? (rawXp - CS2_XP_BASE) % CS2_XP_LEVEL_SIZE
        : null,
  };
}

/** Срок действия из JWT, null для нечитаемого токена. */
export function tokenExpiresAt(token: string) {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
    ) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Новый токен, если старый скоро истечёт и Steam согласился его продлить. */
export async function renewTokenIfNeeded(token: string) {
  const expiresAt = tokenExpiresAt(token);
  if (expiresAt == null || expiresAt - Date.now() > RENEW_BEFORE_MS) {
    return null;
  }
  try {
    const session = new LoginSession(EAuthTokenPlatformType.SteamClient);
    session.on('error', () => undefined);
    session.refreshToken = token;
    return (await session.renewRefreshToken()) ? session.refreshToken : null;
  } catch {
    return null; // попробуем через час, старый токен ещё действует
  }
}

export function isDeadTokenResult(eresult: unknown) {
  return typeof eresult === 'number' && DEAD_TOKEN_RESULTS.has(eresult);
}

/**
 * Один короткий заход в CS2: свой профиль и, если просят, профили других
 * аккаунтов. Если на аккаунте сейчас играют, сессию не трогаем.
 */
export function runGcSession(options: {
  refreshToken: string;
  steamId: string;
  foreignIds: string[];
}): Promise<GcSessionResult> {
  // steam-user бросает ошибку разбора вне нашего try и уронил бы процесс.
  const expiresAt = tokenExpiresAt(options.refreshToken);
  if (expiresAt == null || expiresAt <= Date.now()) {
    return Promise.resolve({
      outcome: 'dead-token',
      own: null,
      foreign: new Map(),
    });
  }
  return new Promise((resolve) => {
    const steam = new SteamUser({
      dataDirectory: null,
      autoRelogin: false,
    });
    // Веб-сессия не нужна, а её сбой внутри steam-user стал бы необработанным.
    (steam as unknown as { webLogOn: () => void }).webLogOn = () => undefined;
    const cs2 = new NodeCS2(steam);
    const foreign = new Map<string, GcStats>();
    let own: GcStats | null = null;
    let settled = false;
    let blockedTimer: NodeJS.Timeout | undefined;

    const finish = (outcome: GcSessionResult['outcome']) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(sessionTimer);
      clearTimeout(blockedTimer);
      try {
        steam.gamesPlayed([]);
      } catch {
        // уже отключены
      }
      try {
        steam.logOff();
      } catch {
        // уже отключены
      }
      resolve({ outcome: own ? 'ok' : outcome, own, foreign });
    };
    const sessionTimer = setTimeout(
      () => finish('failed'),
      SESSION_TIMEOUT_MS,
    );

    // Слушатели через on: поздний error без слушателя уронил бы весь процесс.
    steam.on('error', (err) => {
      const eresult = (err as { eresult?: number }).eresult;
      finish(isDeadTokenResult(eresult) ? 'dead-token' : 'failed');
    });
    cs2.on('error', () => finish('failed'));
    steam.on('disconnected', () => finish('failed'));

    // Без слушателя библиотека спросила бы код Steam Guard в консоли.
    steam.on('steamGuard', () => finish('dead-token'));
    steam.on('playingState', (blocked) => {
      if (blocked) {
        finish('busy');
      }
    });
    steam.once('loggedOn', () => {
      blockedTimer = setTimeout(() => {
        if (!settled) {
          steam.gamesPlayed([CS2_APP_ID]);
        }
      }, BLOCKED_CHECK_MS);
    });
    cs2.once('connectedToGC', () => {
      void (async () => {
        try {
          own = parseGcProfile(
            (await cs2.requestPlayersProfile(options.steamId)) as GcProfile,
          );
        } catch {
          finish('failed');
          return;
        }
        let timeouts = 0;
        for (const steamId of options.foreignIds) {
          if (settled || timeouts >= MAX_FOREIGN_TIMEOUTS) {
            break;
          }
          try {
            const profile = await cs2.requestPlayersProfile(steamId);
            foreign.set(steamId, parseGcProfile(profile as GcProfile));
          } catch {
            timeouts += 1;
          }
        }
        finish('ok');
      })();
    });

    try {
      steam.logOn({
        refreshToken: options.refreshToken,
        machineName: 'Lyshka Hub',
      });
    } catch {
      finish('dead-token');
    }
  });
}
