export type AppUser = {
  id: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
  photoUrl?: string;
  isPremium?: boolean;
  isAdmin?: boolean;
};

export type PlatformApp = {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  sortOrder: number;
  isSystem: boolean;
};

export type AuthResponse = {
  user: AppUser;
  apps: PlatformApp[];
  isAdmin: boolean;
  mode: 'telegram' | 'dev';
};

export type Medication = {
  id: string;
  name: string;
  tabletsCount: number;
  mgPerTablet: number;
  totalMg: number;
  intervalDays: number;
  instructions: string;
  active: boolean;
  nextDueAt: string;
  lastTakenAt: string | null;
  sortOrder: number;
  isDue: boolean;
  daysUntilDue: number;
};

export type Intake = {
  id: string;
  medicationId: string | null;
  medicationName: string;
  medicationRemoved: boolean;
  takenAt: string;
  tabletsCount: number;
  mgPerTablet: number;
  totalMg: number;
  note: string | null;
  deletedAt: string | null;
  isDeleted: boolean;
};

export type Overview = {
  ownerUserId: number;
  medications: Medication[];
  dueCount: number;
  settings: {
    reminderHour: number;
    reminderMinute: number;
    timezone: string;
    defaultInterval: number;
    notificationsMutedUntil: string | null;
    mutedToday: boolean;
  } | null;
  recentIntakes: Intake[];
};

export type HistoryFilter = {
  from?: string;
  to?: string;
  medicationId?: string;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
};

export type AdminUser = {
  id: number;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  createdAt: string;
  isAdmin: boolean;
  grants: { appId: string; slug: string; name: string }[];
};

export type AdminSearch = {
  users: AdminUser[];
};

export type AdminOverview = {
  apps: PlatformApp[];
  users: AdminUser[];
};

export type RatesQuote = {
  buy: number;
  sell: number;
  date: string | null;
  time: string | null;
  previousBuy: number | null;
  previousSell: number | null;
  previousDate: string | null;
  previousTime: string | null;
  buyDelta: number | null;
  sellDelta: number | null;
};

export type RatesWatch = {
  id: string;
  key: string;
  title: string;
  currency: 'USD' | 'EUR' | null;
  side: 'buy' | 'sell' | null;
  enabled: boolean;
  threshold: number | null;
  value: number | null;
  mutedToday: boolean;
};

export type RatesOverview = {
  rates: {
    usd: RatesQuote | null;
    eur: RatesQuote | null;
  };
  watches: RatesWatch[];
  commissionRate: number;
};

export type RatesCalcResult =
  | {
      ok: true;
      amountUsd: number;
      visa: {
        rate: number;
        source: 'visa' | 'fallback';
        asOf: string | null;
      };
      eurAmount: number;
      priorbank: {
        eurBuy: number;
        date: string | null;
        time: string | null;
      };
      bynAmount: number;
      commissionRate: number;
      commission: number;
      total: number;
    }
  | {
      ok: false;
      error: string;
    };

export type GiftStatus = 'idea' | 'bought' | 'given';

export type GiftIdea = {
  id: string;
  personId: string;
  title: string;
  url: string;
  price: number | null;
  note: string;
  status: GiftStatus;
  givenAt: string | null;
  archived: boolean;
  createdAt: string;
};

export type GiftPerson = {
  id: string;
  name: string;
  relation: string;
  emoji: string;
  occasion: string;
  dateMonth: number | null;
  dateDay: number | null;
  budget: number | null;
  note: string;
  nextDate: string | null;
  daysUntil: number | null;
  spent: number;
  ready: boolean;
  gifted: boolean;
  ideas: GiftIdea[];
  history: GiftIdea[];
};

export type GiftOwner = {
  id: number;
  name: string;
  username: string | null;
  peopleCount: number;
  isSelf: boolean;
};

export type GiftsOverview = {
  ownerUserId: number;
  ownerName: string;
  readOnly: boolean;
  people: GiftPerson[];
  owners: GiftOwner[] | null;
};

export type GiftPersonInput = {
  id?: string;
  name: string;
  relation: string;
  emoji: string;
  occasion: string;
  dateMonth: number | null;
  dateDay: number | null;
  budget: number | null;
  note: string;
};

export type GiftIdeaInput = {
  id?: string;
  personId: string;
  title: string;
  url: string;
  price: number | null;
  note: string;
};

export type DebtCurrency = 'BYN' | 'USD' | 'EUR';

/** lent — я дал, repaid — мне вернули, borrowed — я взял, returned — я вернул. */
export type DebtKind = 'lent' | 'repaid' | 'borrowed' | 'returned';

export type DebtEntry = {
  id: string;
  personId: string;
  kind: DebtKind;
  amount: number;
  currency: DebtCurrency;
  note: string;
  createdAt: string;
};

/** amount > 0 — должны мне, amount < 0 — должен я. */
export type DebtBalance = { currency: DebtCurrency; amount: number };

export type DebtPerson = {
  id: string;
  name: string;
  note: string;
  dueDate: string | null;
  daysUntilDue: number | null;
  balances: DebtBalance[];
  lastActivityAt: string;
  entries: DebtEntry[];
};

export type DebtsOverview = {
  totals: { currency: DebtCurrency; owedToMe: number; iOwe: number }[];
  people: DebtPerson[];
};

export type DebtEntryInput = {
  personId?: string;
  name?: string;
  kind: DebtKind;
  amount: number;
  currency: DebtCurrency;
  note: string;
  dueDate?: string | null;
};

export type DebtPersonInput = { name: string; note: string; dueDate: string | null };

/** Важность покупки: от неё зависят срок и частота напоминаний. */
export type ShoppingPriority = 'urgent' | 'soon' | 'normal' | 'someday';

export type ShoppingPriorityInfo = {
  id: ShoppingPriority;
  label: string;
  dueText: string;
  remindText: string;
};

export type ShoppingItem = {
  id: string;
  title: string;
  priority: ShoppingPriority;
  dueDate: string | null;
  daysUntilDue: number | null;
  nextRemindAt: string;
  boughtAt: string | null;
};

export type ShoppingOverview = {
  priorities: ShoppingPriorityInfo[];
  items: ShoppingItem[];
  bought: ShoppingItem[];
};

export type ShoppingItemInput = { title: string; priority: ShoppingPriority };

export type ShoppingAddInput = { titles: string[]; priority: ShoppingPriority };

const API_BASE = import.meta.env.VITE_API_URL ?? '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const isFormData =
    typeof FormData !== 'undefined' && init?.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    cache: 'no-store',
    ...init,
    headers,
  });

  if (!response.ok) {
    const raw = await response.text();
    let message: string | string[] | undefined;
    try {
      message = (JSON.parse(raw) as { message?: string | string[] }).message;
    } catch {
      // nginx и туннель отвечают HTML-страницей: её пользователю не показываем
    }
    throw new Error(
      (Array.isArray(message) ? message.join(', ') : message) ||
        (response.status >= 502
          ? `Сервер не ответил вовремя (${response.status}), попробуй ещё раз`
          : `Ошибка ${response.status}`),
    );
  }

  return response.json() as Promise<T>;
}

export function mediaUrl(path: string) {
  if (!path) {
    return '';
  }
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  return `${API_BASE}${path}`;
}

export type CatPost = {
  id: string;
  deliveryDate: string;
  imageUrl: string;
  text: string;
  createdAt: string;
};

export type CatsSettings = {
  reminderHour: number;
  reminderMinute: number;
  timezone: string;
  canChangeTime: boolean;
};

export type CatFeed = {
  today: CatPost;
  history: CatPost[];
  settings: CatsSettings;
};

export type SteamGame = {
  id: string;
  appId: string;
  name: string;
  imageUrl: string;
  owned: boolean;
  priority: number;
  addedAt: string | null;
  storeUrl: string;
  updatedAt: string;
};

export type SteamProfile = {
  id: string;
  steamId: string;
  vanityUrl: string | null;
  personaName: string;
  avatarUrl: string;
  accountEmail: string;
  accountLogin: string;
  weeklyDropDone: boolean;
  weeklyDropDoneAt: string | null;
  cs2Hours: number | null;
  cs2PremierRating: number | null;
  cs2ProfileRank: number | null;
  cs2ProfileXp: number | null;
  cs2WingmanRank: number | null;
  cs2StatsSyncedAt: string | null;
  cs2ExactSyncedAt: string | null;
  cs2AutoLinked: boolean;
  cs2LeetifyState: 'ok' | 'pending' | 'missing' | null;
  cs2LinkLost: boolean;
  cs2AutoSyncedAt: string | null;
  active: boolean;
  profileUrl: string;
  lastSyncAt: string | null;
  lastInventorySyncAt: string | null;
  inventoryHidden: boolean;
  stats: {
    total: number;
    owned: number;
    missing: number;
    inventoryValueUsd: number;
    inventoryCount: number;
  };
};

export type GamesOverview = {
  steamConfigured: boolean;
  leetifyConfigured: boolean;
  profiles: SteamProfile[];
  profile: SteamProfile | null;
  stats: {
    total: number;
    owned: number;
    missing: number;
    inventoryValueUsd: number;
    inventoryCount: number;
  };
  weeklyDrop: {
    total: number;
    done: number;
    pending: number;
    nextResetLabel: string;
  };
  owned: SteamGame[];
  missing: SteamGame[];
};

export type InventoryItem = {
  id: string;
  name: string;
  marketHashName: string;
  iconUrl: string;
  amount: number;
  marketable: boolean;
  typeLabel: string;
  rarity: string;
  exterior: string;
  priceUsd: number | null;
  totalUsd: number | null;
};

export type InventoryOverview = {
  profile: SteamProfile | null;
  hidden: boolean;
  totalValueUsd: number;
  itemsCount: number;
  items: InventoryItem[];
};

export const api = {
  auth: (initData: string) =>
    request<AuthResponse>('/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  adminOverview: (initData: string) =>
    request<AdminOverview>('/api/admin/overview', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  adminSearch: (initData: string, query: string) =>
    request<AdminSearch>('/api/admin/search', {
      method: 'POST',
      body: JSON.stringify({ initData, query }),
    }),
  adminAvatars: (initData: string, userIds: number[]) =>
    request<{ avatars: Record<string, string | null> }>('/api/admin/avatars', {
      method: 'POST',
      body: JSON.stringify({ initData, userIds }),
    }),
  setGrant: (
    initData: string,
    data: { userId: number; appSlug: string; enabled: boolean },
  ) =>
    request<AdminOverview>('/api/admin/grants', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  catsFeed: (
    initData: string,
    filters?: { from?: string; to?: string },
  ) =>
    request<CatFeed>('/api/cats/feed', {
      method: 'POST',
      body: JSON.stringify({ initData, ...filters }),
    }),
  catsTime: (initData: string, data: { hour: number; minute: number }) =>
    request<CatsSettings>('/api/cats/time', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  gamesOverview: (initData: string) =>
    request<GamesOverview>('/api/games/overview', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  gamesLink: (
    initData: string,
    steamInput: string,
    meta?: {
      accountEmail?: string;
      accountLogin?: string;
    },
  ) =>
    request<GamesOverview>('/api/games/link', {
      method: 'POST',
      body: JSON.stringify({ initData, steamInput, ...meta }),
    }),
  gamesUpdateProfile: (
    initData: string,
    data: {
      profileId: string;
      accountEmail?: string;
      accountLogin?: string;
    },
  ) =>
    request<GamesOverview>('/api/games/update', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  gamesCs2AgentKey: (initData: string) =>
    request<{ key: string }>('/api/games/cs2-agent/key', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  gamesCs2AgentStatus: (initData: string) =>
    request<{ lastSeenAt: string | null }>('/api/games/cs2-agent/status', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  gamesWeeklyDrop: (initData: string, profileId: string, done: boolean) =>
    request<GamesOverview>('/api/games/weekly-drop', {
      method: 'POST',
      body: JSON.stringify({ initData, profileId, done }),
    }),
  gamesSelect: (initData: string, profileId: string) =>
    request<GamesOverview>('/api/games/select', {
      method: 'POST',
      body: JSON.stringify({ initData, profileId }),
    }),
  gamesDelete: (initData: string, profileId: string) =>
    request<GamesOverview>('/api/games/delete', {
      method: 'POST',
      body: JSON.stringify({ initData, profileId }),
    }),
  gamesSync: (initData: string) =>
    request<{ running: boolean }>('/api/games/sync', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  gamesSyncStatus: (initData: string) =>
    request<{ running: boolean }>('/api/games/sync-status', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  gamesInventory: (initData: string) =>
    request<InventoryOverview>('/api/games/inventory', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  overview: (initData: string) =>
    request<Overview>('/api/meds/overview', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  muteToday: (initData: string) =>
    request<{ notificationsMutedUntil: string | null; mutedToday: boolean }>(
      '/api/meds/mute-today',
      {
        method: 'POST',
        body: JSON.stringify({ initData }),
      },
    ),
  unmute: (initData: string) =>
    request<{ notificationsMutedUntil: string | null; mutedToday: boolean }>(
      '/api/meds/unmute',
      {
        method: 'POST',
        body: JSON.stringify({ initData }),
      },
    ),
  take: (initData: string, id: string) =>
    request<{ intake: Intake; medications: Medication[] }>(
      `/api/meds/${id}/take`,
      {
        method: 'POST',
        body: JSON.stringify({ initData }),
      },
    ),
  history: (initData: string, filter?: HistoryFilter) =>
    request<Intake[]>('/api/meds/history', {
      method: 'POST',
      body: JSON.stringify({ initData, ...filter }),
    }),
  deleteIntake: (initData: string, id: string) =>
    request<Intake>(`/api/meds/history/${id}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  restoreIntake: (initData: string, id: string) =>
    request<Intake>(`/api/meds/history/${id}/restore`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  clearHistory: (initData: string, filter: { from?: string; to?: string }) =>
    request<{ ok: boolean; deleted: number }>('/api/meds/history/clear', {
      method: 'POST',
      body: JSON.stringify({ initData, ...filter }),
    }),
  purgeDeleted: (initData: string) =>
    request<{ ok: boolean; deleted: number }>('/api/meds/history/purge-deleted', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  createMed: (
    initData: string,
    data: {
      name: string;
      tabletsCount: number;
      mgPerTablet: number;
      intervalDays?: number;
      instructions?: string;
    },
  ) =>
    request<Medication>('/api/meds', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  deleteMed: (initData: string, id: string) =>
    request<{ ok: boolean; id: string }>(`/api/meds/${id}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  updateMed: (
    initData: string,
    id: string,
    data: Partial<{
      name: string;
      tabletsCount: number;
      mgPerTablet: number;
      intervalDays: number;
      instructions: string;
      active: boolean;
    }>,
  ) =>
    request<Medication>(`/api/meds/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ initData, ...data }),
    }),
  updateSettings: (
    initData: string,
    data: Partial<{
      reminderHour: number;
      reminderMinute: number;
      defaultInterval: number;
    }>,
  ) =>
    request<Overview['settings']>('/api/meds/settings', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  ratesOverview: (initData: string) =>
    request<RatesOverview>('/api/rates/overview', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  ratesWatch: (
    initData: string,
    data: {
      key: string;
      enabled?: boolean;
      threshold?: number | null;
    },
  ) =>
    request<{ rates: RatesOverview['rates']; watch: RatesWatch }>(
      '/api/rates/watch',
      {
        method: 'POST',
        body: JSON.stringify({ initData, ...data }),
      },
    ),
  ratesCalc: (initData: string, amountUsd: number) =>
    request<RatesCalcResult>('/api/rates/calc', {
      method: 'POST',
      body: JSON.stringify({ initData, amountUsd }),
    }),
  debtsOverview: (initData: string) =>
    request<DebtsOverview>('/api/debts/overview', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  debtsAddEntry: (initData: string, data: DebtEntryInput) =>
    request<DebtsOverview>('/api/debts/entries/add', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  debtsDeleteEntry: (initData: string, id: string) =>
    request<DebtsOverview>(`/api/debts/entries/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  debtsSavePerson: (initData: string, id: string, data: DebtPersonInput) =>
    request<DebtsOverview>(`/api/debts/people/${encodeURIComponent(id)}/save`, {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  debtsSettle: (initData: string, id: string) =>
    request<DebtsOverview>(`/api/debts/people/${encodeURIComponent(id)}/settle`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  debtsDeletePerson: (initData: string, id: string) =>
    request<DebtsOverview>(`/api/debts/people/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  shoppingOverview: (initData: string) =>
    request<ShoppingOverview>('/api/shopping/overview', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  shoppingAddItems: (initData: string, data: ShoppingAddInput) =>
    request<ShoppingOverview>('/api/shopping/items/add', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  shoppingSaveItem: (initData: string, id: string, data: ShoppingItemInput) =>
    request<ShoppingOverview>(`/api/shopping/items/${encodeURIComponent(id)}/save`, {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  shoppingSetBought: (initData: string, id: string, bought: boolean) =>
    request<ShoppingOverview>(`/api/shopping/items/${encodeURIComponent(id)}/bought`, {
      method: 'POST',
      body: JSON.stringify({ initData, bought }),
    }),
  shoppingDeleteItem: (initData: string, id: string) =>
    request<ShoppingOverview>(`/api/shopping/items/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  shoppingClearBought: (initData: string) =>
    request<ShoppingOverview>('/api/shopping/bought/clear', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  giftsOverview: (initData: string, ownerId?: number) =>
    request<GiftsOverview>('/api/gifts/overview', {
      method: 'POST',
      body: JSON.stringify({ initData, ownerId }),
    }),
  giftsSavePerson: (initData: string, data: GiftPersonInput) =>
    request<GiftsOverview>('/api/gifts/people/save', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  giftsDeletePerson: (initData: string, id: string) =>
    request<GiftsOverview>(`/api/gifts/people/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  giftsMarkGifted: (initData: string, personId: string) =>
    request<GiftsOverview>(`/api/gifts/people/${encodeURIComponent(personId)}/gifted`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
  giftsSaveIdea: (initData: string, data: GiftIdeaInput) =>
    request<GiftsOverview>('/api/gifts/ideas/save', {
      method: 'POST',
      body: JSON.stringify({ initData, ...data }),
    }),
  giftsSetStatus: (initData: string, id: string, status: GiftStatus) =>
    request<GiftsOverview>(`/api/gifts/ideas/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify({ initData, status }),
    }),
  giftsDeleteIdea: (initData: string, id: string) =>
    request<GiftsOverview>(`/api/gifts/ideas/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),
};
