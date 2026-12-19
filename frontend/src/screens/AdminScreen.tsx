import { useEffect, useRef, useState } from 'react';
import {
  api,
  type AdminOverview,
  type AdminUser,
  type PlatformApp,
} from '../api/client';
import { AppIconTile } from '../components/AppIcon';
import { useFeedback } from '../components/feedback';
import { Shell, type ShellTab } from '../components/Shell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingCards,
  Notice,
  PageHeader,
  SectionHeader,
  Switch,
  TextField,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type AdminScreenProps = {
  onBack: () => void;
};

type AdminTab = 'search' | 'access';

const adminTabs: ShellTab<AdminTab>[] = [
  { id: 'access', label: 'С доступом', icon: 'users' },
  { id: 'search', label: 'Поиск', icon: 'search' },
];

function initials(user: AdminUser) {
  const source = user.firstName || user.username || String(user.id);
  const parts = source.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

const avatarHues = [168, 199, 262, 24, 330, 142, 45];

export function AdminScreen({ onBack }: AdminScreenProps) {
  const { initData, refreshSession } = useTelegram();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('access');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AdminUser[]>([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [avatars, setAvatars] = useState<Record<string, string | null>>({});
  const requestedAvatars = useRef(new Set<number>());

  useEffect(() => {
    const ids = [...(data?.users ?? []), ...searchResults]
      .map((u) => u.id)
      .filter((id) => !requestedAvatars.current.has(id));
    if (ids.length === 0) {
      return;
    }
    ids.forEach((id) => requestedAvatars.current.add(id));
    api
      .adminAvatars(initData, ids)
      .then((res) => setAvatars((prev) => ({ ...prev, ...res.avatars })))
      .catch(() => undefined);
  }, [data, searchResults, initData]);

  const grantableApps = (data?.apps ?? []).filter((a) => !a.isSystem);

  useEffect(() => {
    let alive = true;
    api
      .adminOverview(initData)
      .then((res) => {
        if (alive) {
          setData(res);
        }
      })
      .catch((err: Error) => {
        if (alive) {
          setLoadError(err.message);
        }
      });
    return () => {
      alive = false;
    };
  }, [initData]);

  async function refreshSearch(query: string) {
    if (!query.trim()) {
      setSearchResults([]);
      setSearched(false);
      return [];
    }
    const result = await api.adminSearch(initData, query.trim());
    setSearchResults(result.users);
    setSearched(true);
    return result.users;
  }

  async function searchUsers() {
    const query = searchQuery.trim();
    if (!query) {
      toast({ text: 'Введи ID или @ник', tone: 'danger' });
      return;
    }
    setSearching(true);
    try {
      await refreshSearch(query);
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка поиска', tone: 'danger' });
    } finally {
      setSearching(false);
    }
  }

  async function toggleGrant(user: AdminUser, app: PlatformApp, enabled: boolean) {
    const name = user.firstName ?? (user.username ? `@${user.username}` : `ID ${user.id}`);
    const ok = await confirm({
      title: enabled ? `Выдать доступ к «${app.name}»?` : `Снять доступ к «${app.name}»?`,
      text: enabled
        ? `${name} увидит приложение в своём списке.`
        : `${name} больше не сможет открыть приложение и получать его уведомления.`,
      confirmLabel: enabled ? 'Выдать доступ' : 'Снять доступ',
      danger: !enabled,
      icon: enabled ? 'shield' : 'x',
    });
    if (!ok) {
      return;
    }
    const key = `${user.id}:${app.slug}`;
    setBusyKey(key);
    try {
      const next = await api.setGrant(initData, {
        userId: user.id,
        appSlug: app.slug,
        enabled,
      });
      setData(next);
      await refreshSession();
      if (searchQuery.trim() && searched) {
        await refreshSearch(searchQuery);
      }
      toast({ text: enabled ? 'Доступ выдан' : 'Доступ снят', tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
    } finally {
      setBusyKey(null);
    }
  }

  const users = data?.users ?? [];

  return (
    <div className="mx-auto w-full max-w-md">
      <PageHeader
        onBack={onBack}
        icon={<AppIconTile slug="admin" />}
        eyebrow="Управление"
        title="Админка"
        subtitle="Пользователи и доступы"
      />

      <Shell tab={tab} onTabChange={setTab} tabs={adminTabs}>
        {loadError ? <Notice tone="danger" className="mb-4">{loadError}</Notice> : null}

        {tab === 'access' ? (
          !data && !loadError ? (
            <LoadingCards count={3} height={180} />
          ) : users.length === 0 ? (
            <EmptyState
              icon="users"
              title="Пока никого"
              text="Найди пользователя во вкладке «Поиск» и выдай доступ к приложениям."
              action={
                <Button icon="search" onClick={() => setTab('search')}>
                  Найти пользователя
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              <SectionHeader title="Пользователи" count={users.length} />
              <div className="stagger space-y-3">
                {users.map((user) => (
                  <UserGrantsCard
                    key={user.id}
                    user={user}
                    grantableApps={grantableApps}
                    busyKey={busyKey}
                    avatar={avatars[String(user.id)] ?? null}
                    onToggle={(app, enabled) => void toggleGrant(user, app, enabled)}
                  />
                ))}
              </div>
            </div>
          )
        ) : null}

        {tab === 'search' ? (
          <div className="space-y-4">
            <Card className="space-y-3">
              <TextField
                icon="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void searchUsers();
                  }
                }}
                placeholder="ID или @username"
                hint="Можно искать по части ID: «80» найдёт 802429313"
              />
              <Button block icon="search" loading={searching} onClick={() => void searchUsers()}>
                Найти
              </Button>
            </Card>

            {searched && searchResults.length === 0 ? (
              <EmptyState
                icon="user"
                title="Никого не найдено"
                text="Пользователь должен сначала написать боту /start."
              />
            ) : null}

            {searchResults.length > 0 ? (
              <div className="stagger space-y-3">
                {searchResults.map((user) => (
                  <UserGrantsCard
                    key={`search-${user.id}`}
                    user={user}
                    grantableApps={grantableApps}
                    busyKey={busyKey}
                    avatar={avatars[String(user.id)] ?? null}
                    onToggle={(app, enabled) => void toggleGrant(user, app, enabled)}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Shell>
    </div>
  );
}

function UserGrantsCard({
  user,
  grantableApps,
  busyKey,
  avatar,
  onToggle,
}: {
  user: AdminUser;
  avatar: string | null;
  grantableApps: PlatformApp[];
  busyKey: string | null;
  onToggle: (app: PlatformApp, enabled: boolean) => void;
}) {
  const grantSlugs = new Set(user.grants.map((g) => g.slug));
  const hue = avatarHues[Math.abs(user.id) % avatarHues.length];
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Без имени';

  return (
    <Card as="article" padded={false} className="overflow-hidden">
      <div className="flex items-center gap-3 p-4">
        {avatar ? (
          <img
            src={avatar}
            alt=""
            className="animate-fade h-12 w-12 shrink-0 rounded-full object-cover"
            style={{ boxShadow: '0 0 0 2px var(--glass-border)' }}
          />
        ) : (
        <span
          className="font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-semibold text-white"
          style={{
            background: `linear-gradient(145deg, hsl(${hue} 70% 55%), hsl(${hue + 25} 65% 40%))`,
          }}
        >
          {initials(user)}
        </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="font-display truncate text-[1.05rem] font-semibold">{fullName}</h3>
          <p className="tabular truncate text-[13px]" style={{ color: 'var(--app-hint)' }}>
            {user.username ? `@${user.username} · ` : ''}ID {user.id}
          </p>
        </div>
        {user.isAdmin ? <Badge>админ</Badge> : <Badge tone="neutral">{user.grants.length} прил.</Badge>}
      </div>

      {user.isAdmin ? (
        <p
          className="px-4 pt-3 pb-4 text-[13px]"
          style={{ color: 'var(--app-hint)', borderTop: '1px solid var(--app-border)' }}
        >
          У администратора есть доступ ко всем приложениям.
        </p>
      ) : (
        grantableApps.map((app) => {
          const on = grantSlugs.has(app.slug);
          const busy = busyKey === `${user.id}:${app.slug}`;
          return (
            <div
              key={app.id}
              className="flex items-center gap-3 px-4 py-2.5"
              style={{ borderTop: '1px solid var(--app-border)' }}
            >
              <AppIconTile slug={app.slug} color={app.color} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{app.name}</p>
                <p
                  className="text-xs font-medium"
                  style={{ color: on ? 'var(--app-success)' : 'var(--app-hint)' }}
                >
                  {busy ? 'Сохраняю…' : on ? 'Доступ открыт' : 'Нет доступа'}
                </p>
              </div>
              <Switch
                checked={on}
                disabled={busyKey !== null}
                onChange={(value) => onToggle(app, value)}
                label={`Доступ к ${app.name}`}
              />
            </div>
          );
        })
      )}
    </Card>
  );
}
