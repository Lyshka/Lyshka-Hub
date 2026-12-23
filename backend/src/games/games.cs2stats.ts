type Cs2AccountStats = {
  cs2Hours: number | null;
  cs2PremierRating: number | null;
  cs2ProfileRank: number | null;
  cs2ProfileXp: number | null;
  cs2WingmanRank: number | null;
};

type Cs2PartialStats = Partial<Cs2AccountStats>;

function roundHours(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return null;
  }
  return Math.round(value * 10) / 10;
}

function positiveInt(value: unknown) {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num);
}

function pickPositiveInt(...values: unknown[]) {
  for (const value of values) {
    const next = positiveInt(value);
    if (next != null && next > 0) {
      return next;
    }
  }
  return null;
}

function pickNumber(...values: Array<number | null | undefined>) {
  for (const value of values) {
    if (value != null && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function mergeStats(...sources: Cs2PartialStats[]): Cs2AccountStats {
  return {
    cs2Hours: pickNumber(...sources.map((item) => item.cs2Hours)) ?? null,
    cs2PremierRating:
      pickPositiveInt(...sources.map((item) => item.cs2PremierRating)) ?? null,
    cs2ProfileRank:
      pickPositiveInt(...sources.map((item) => item.cs2ProfileRank)) ?? null,
    cs2ProfileXp:
      pickPositiveInt(...sources.map((item) => item.cs2ProfileXp)) ?? null,
    cs2WingmanRank:
      pickPositiveInt(...sources.map((item) => item.cs2WingmanRank)) ?? null,
  };
}

async function fetchCs2PlaytimeHours(steamId: string, apiKey: string) {
  if (!apiKey) {
    return null;
  }
  try {
    const params = new URLSearchParams({
      key: apiKey,
      steamid: steamId,
      include_appinfo: '0',
      include_played_free_games: '1',
      'appids_filter[0]': '730',
      format: 'json',
    });
    const response = await fetch(
      `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${params.toString()}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'LyshkaHub/1.0',
        },
      },
    );
    if (!response.ok) {
      return null;
    }
    const data = (await response.json()) as {
      response?: {
        games?: { appid?: number; playtime_forever?: number }[];
      };
    };
    const game = data.response?.games?.find((item) => item.appid === 730);
    if (!game) {
      return null;
    }
    return roundHours((game.playtime_forever ?? 0) / 60);
  } catch {
    return null;
  }
}

function gcProfileFromRawXp(rawXp: unknown, rawLevel?: unknown) {
  const xp = positiveInt(rawXp);
  const level = positiveInt(rawLevel);
  if (xp != null && xp > 327680000) {
    const delta = xp - 327680000;
    return {
      cs2ProfileRank: Math.floor(delta / 5000) + 1,
      cs2ProfileXp: delta % 5000,
    };
  }
  if (level != null && level > 0) {
    return {
      cs2ProfileRank: level,
      cs2ProfileXp: null,
    };
  }
  return { cs2ProfileRank: null, cs2ProfileXp: null };
}

function readNested(source: unknown, path: string[]) {
  let current: unknown = source;
  for (const key of path) {
    if (!current || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

async function fetchCs2SpaceStats(steamId: string, apiKey: string) {
  if (!apiKey) {
    return {};
  }
  try {
    const response = await fetch(
      `https://cs2.space/api/profile/${encodeURIComponent(steamId)}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'LyshkaHub/1.0',
          'x-api-key': apiKey,
        },
      },
    );
    if (!response.ok) {
      return {};
    }
    const data = (await response.json()) as Record<string, unknown>;
    const gcXp = readNested(data, ['steam', 'cs2Stats', 'player_cur_xp']);
    const gcLevel = readNested(data, ['steam', 'cs2Stats', 'player_level']);
    const gcProfile = gcProfileFromRawXp(gcXp, gcLevel);

    return {
      cs2PremierRating: pickPositiveInt(
        readNested(data, ['leetify', 'ranks', 'premier']),
        readNested(data, ['leetify', 'premier']),
        readNested(data, ['steam', 'premierRating']),
        readNested(data, ['steam', 'cs2', 'premier']),
        readNested(data, ['premier']),
      ),
      cs2ProfileRank: pickPositiveInt(
        gcProfile.cs2ProfileRank,
        readNested(data, ['leetify', 'ranks', 'renown']),
        readNested(data, ['steam', 'cs2Stats', 'player_level']),
      ),
      cs2ProfileXp: pickPositiveInt(
        gcProfile.cs2ProfileXp,
        readNested(data, ['steam', 'cs2Stats', 'player_cur_xp']),
      ),
      cs2WingmanRank: positiveInt(
        readNested(data, ['leetify', 'ranks', 'wingman']),
      ),
    } satisfies Cs2PartialStats;
  } catch {
    return {};
  }
}

async function fetchCs2AccountStats(
  steamId: string,
  apiKey: string,
  options?: {
    cs2SpaceApiKey?: string;
  },
): Promise<Cs2AccountStats> {
  const [playtimeHours, cs2Space] = await Promise.all([
    fetchCs2PlaytimeHours(steamId, apiKey),
    fetchCs2SpaceStats(steamId, options?.cs2SpaceApiKey ?? ''),
  ]);

  return mergeStats(
    cs2Space,
    {
      cs2Hours: playtimeHours,
    },
  );
}

export { fetchCs2AccountStats, type Cs2AccountStats };
