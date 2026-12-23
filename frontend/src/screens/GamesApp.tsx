import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  api,
  type GamesOverview,
  type InventoryItem,
  type InventoryOverview,
  type SteamGame,
  type SteamProfile,
} from '../api/client';
import { AppIcon, appAccent } from '../components/AppIcon';
import { Sheet, useFeedback } from '../components/feedback';
import { Icon, type IconName } from '../components/Icon';
import { Shell, type ShellTab } from '../components/Shell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  IconTile,
  LoadingCards,
  Notice,
  PageHeader,
  SectionHeader,
  Segmented,
  Skeleton,
  Spinner,
  TextField,
  pluralRu,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type GamesAppProps = {
  onBack: () => void;
};

type Tab = 'accounts' | 'games' | 'skins';
type GamesSubTab = 'owned' | 'missing';

/* ───────────────────────── Formatting ───────────────────────── */

function formatSync(value: string | null | undefined) {
  if (!value) {
    return 'ещё не синхронизировали';
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatUsd(value: number | null | undefined) {
  if (value == null) {
    return '—';
  }
  return `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatHours(value: number | null | undefined) {
  if (value == null) {
    return '—';
  }
  return `${value.toLocaleString('ru-RU', {
    maximumFractionDigits: 1,
  })} ч`;
}

function errorText(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** CS2 Premier tier colours (small chips only). */
function premierColor(rating: number) {
  if (rating >= 30000) return '#e4ae39';
  if (rating >= 25000) return '#eb4b4b';
  if (rating >= 20000) return '#d32ce6';
  if (rating >= 15000) return '#8847ff';
  if (rating >= 10000) return '#4b69ff';
  if (rating >= 5000) return '#5e98d9';
  return '#8b98aa';
}

/** Glass-looking surface without backdrop blur — for long lists. */
const liteSurface: CSSProperties = {
  background: 'var(--glass-bg)',
  boxShadow: 'inset 0 0 0 1px var(--glass-border), var(--glass-shadow)',
};

const insetBlock: CSSProperties = { background: 'var(--fill-soft)' };

const hint: CSSProperties = { color: 'var(--app-hint)' };

/* ───────────────────────── Small pieces ───────────────────────── */

function GamesHeaderIcon() {
  const accent = appAccent('games', '#1b2838');
  return (
    <span
      className="relative flex h-[52px] w-[52px] items-center justify-center rounded-[17px] text-white"
      style={{
        background: `linear-gradient(145deg, ${accent.from} 0%, ${accent.to} 100%)`,
        boxShadow: `0 10px 22px ${accent.glow}, inset 0 1px 0 rgba(255,255,255,0.35)`,
      }}
    >
      <span className="pointer-events-none absolute inset-0 rounded-[17px] bg-gradient-to-b from-white/25 to-transparent opacity-80" />
      <AppIcon slug="games" className="relative h-7 w-7" />
    </span>
  );
}

function SteamGlyph({ className, fill = 'currentColor' }: { className?: string; fill?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill={fill}>
      <path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.962 20.307 6.59 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714 1.001 1.28 1.28 1.274.629 2.816.004 3.447-1.271.306-.617.314-1.318.047-1.942-.267-.625-.748-1.122-1.36-1.403-.612-.282-1.308-.295-1.942-.047l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.01L7.54 18.21zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.289-.005c0-1.252 1.02-2.274 2.274-2.274 1.251 0 2.274 1.022 2.274 2.274 0 1.251-1.023 2.274-2.274 2.274-1.254 0-2.274-1.023-2.274-2.274z" />
    </svg>
  );
}

function ProgressBar({ value, color = 'var(--accent)' }: { value: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--fill-medium)' }}>
      <div
        className="h-full rounded-full transition-[width] duration-700"
        style={{ width: `${pct}%`, background: color, transitionTimingFunction: 'var(--ease-spring)' }}
      />
    </div>
  );
}

function ProgressRing({
  progress,
  color,
  size = 78,
  stroke = 6,
  children,
}: {
  progress: number;
  color: string;
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, progress));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--fill-medium)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          style={{ transition: 'stroke-dashoffset 700ms var(--ease-spring), stroke 300ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

function StatTile({
  label,
  value,
  color,
}: {
  label: string;
  value: ReactNode;
  color?: string;
}) {
  return (
    <div className="rounded-[18px] px-3 py-3" style={insetBlock}>
      <p className="text-[11px] font-semibold tracking-[0.06em] uppercase" style={hint}>
        {label}
      </p>
      <p
        className="font-display tabular mt-1.5 truncate text-[1.35rem] leading-none font-semibold"
        style={{ color: color ?? 'var(--app-text)' }}
      >
        {value}
      </p>
    </div>
  );
}

function Divider({ inset = 14 }: { inset?: number }) {
  return (
    <div
      className="h-px"
      style={{ marginLeft: inset, marginRight: inset, background: 'var(--fill-medium)' }}
    />
  );
}

function Chip({
  active,
  onClick,
  dot,
  children,
}: {
  active: boolean;
  onClick: () => void;
  dot?: string;
  children: ReactNode;
}) {
  const { haptic } = useTelegram();
  return (
    <button
      type="button"
      onClick={() => {
        haptic('selection');
        onClick();
      }}
      className="pressable inline-flex h-9 max-w-full shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold"
      style={
        active
          ? { background: 'var(--accent)', color: 'var(--accent-contrast)' }
          : { background: 'var(--fill-medium)', color: 'var(--app-text)' }
      }
    >
      {dot ? (
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: dot, boxShadow: active ? '0 0 0 1.5px rgba(255,255,255,0.7)' : 'none' }}
        />
      ) : null}
      <span className="truncate">{children}</span>
    </button>
  );
}

/* ───────────────────────── Secrets ───────────────────────── */

function SecretField({
  icon,
  value,
  onChange,
  placeholder,
  inputMode = 'text',
}: {
  icon: IconName;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  inputMode?: 'text' | 'email';
}) {
  const [visible, setVisible] = useState(false);

  return (
    <span className="app-input flex h-12 items-center gap-2 rounded-2xl pr-1.5 pl-3.5">
      <Icon name={icon} size={18} style={hint} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        type={visible ? 'text' : 'password'}
        inputMode={inputMode}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:opacity-60"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? 'Скрыть' : 'Показать'}
        className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
        style={hint}
      >
        <Icon name={visible ? 'eye-off' : 'eye'} size={18} />
      </button>
    </span>
  );
}

function SecretRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const [visible, setVisible] = useState(false);
  const hasValue = Boolean(value.trim());

  return (
    <div className="flex min-h-12 items-center gap-3 py-1.5 pr-1.5 pl-3.5">
      <Icon name={icon} size={17} style={hint} />
      <span className="w-12 shrink-0 text-[13px]" style={hint}>
        {label}
      </span>
      <span
        className={`min-w-0 flex-1 truncate text-[14px] font-medium ${
          hasValue && !visible ? 'tracking-[0.14em]' : ''
        }`}
        style={{ color: hasValue ? 'var(--app-text)' : 'var(--app-hint)' }}
      >
        {hasValue ? (visible ? value : '••••••••') : '—'}
      </span>
      {hasValue ? (
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? `Скрыть ${label.toLowerCase()}` : `Показать ${label.toLowerCase()}`}
          className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={hint}
        >
          <Icon name={visible ? 'eye-off' : 'eye'} size={17} />
        </button>
      ) : null}
    </div>
  );
}

function AccountFields({
  email,
  login,
  onEmailChange,
  onLoginChange,
}: {
  email: string;
  login: string;
  onEmailChange: (value: string) => void;
  onLoginChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2.5">
      <SecretField
        icon="user"
        value={login}
        onChange={onLoginChange}
        placeholder="Логин Steam (необязательно)"
      />
      <SecretField
        icon="mail"
        value={email}
        onChange={onEmailChange}
        placeholder="Почта аккаунта (необязательно)"
        inputMode="email"
      />
      <p className="px-1 text-xs leading-relaxed" style={hint}>
        Необязательно — для своих заметок.
      </p>
    </div>
  );
}

/* ───────────────────────── Avatar & links ───────────────────────── */

function AccountAvatar({
  profile,
  size = 'md',
  ring,
}: {
  profile: SteamProfile;
  size?: 'sm' | 'md' | 'lg';
  ring?: boolean;
}) {
  const [broken, setBroken] = useState(!profile.avatarUrl);
  const px = size === 'sm' ? 36 : size === 'lg' ? 52 : 44;
  const accent = appAccent('games', '#1b2838');
  const ringStyle: CSSProperties = ring
    ? { boxShadow: '0 0 0 2px var(--glass-strong), 0 0 0 4px var(--accent)' }
    : { boxShadow: 'inset 0 0 0 1px var(--glass-edge)' };

  return broken ? (
    <div
      className="font-display flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: px,
        height: px,
        fontSize: px * 0.4,
        background: `linear-gradient(145deg, ${accent.from}, ${accent.to})`,
        ...ringStyle,
      }}
    >
      {(profile.personaName || 'S').slice(0, 1).toUpperCase()}
    </div>
  ) : (
    <img
      src={profile.avatarUrl}
      alt=""
      className="shrink-0 rounded-full object-cover"
      style={{ width: px, height: px, ...ringStyle }}
      onError={() => setBroken(true)}
    />
  );
}

function ProfileLinkButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Открыть профиль Steam"
      className="btn btn-sm btn-icon btn-tinted shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <Icon name="external" size={16} strokeWidth={2.1} />
    </a>
  );
}

function ProfileStrip({
  profile,
  meta,
  extra,
}: {
  profile: SteamProfile;
  meta: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <Card padded={false} className="flex items-center gap-3 px-3.5 py-3">
      <AccountAvatar profile={profile} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{profile.personaName}</p>
        <p className="mt-0.5 truncate text-[12.5px]" style={hint}>
          {meta}
        </p>
      </div>
      {extra}
      <ProfileLinkButton href={profile.profileUrl} />
    </Card>
  );
}

/* ───────────────────────── CS2 ───────────────────────── */

function Cs2Stats({ profile }: { profile: SteamProfile }) {
  const xp = profile.cs2ProfileXp;
  const rating = profile.cs2PremierRating;
  const tier = rating != null ? premierColor(rating) : null;

  return (
    <div className="mt-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-[18px] px-3 py-2.5" style={insetBlock}>
          <p className="text-[11px] font-semibold tracking-[0.06em] uppercase" style={hint}>
            Уровень
          </p>
          <p className="font-display tabular mt-1 text-lg leading-tight font-semibold">
            {profile.cs2ProfileRank ?? '—'}
          </p>
          {xp != null ? (
            <div className="mt-1.5">
              <ProgressBar value={xp / 5000} />
              <p className="tabular mt-1 truncate text-[10.5px]" style={hint}>
                {xp.toLocaleString('ru-RU')} / 5 000 XP
              </p>
            </div>
          ) : null}
        </div>
        <div className="rounded-[18px] px-3 py-2.5" style={insetBlock}>
          <p className="text-[11px] font-semibold tracking-[0.06em] uppercase" style={hint}>
            Premier
          </p>
          {rating != null && tier ? (
            <span
              className="font-display tabular mt-1.5 inline-flex rounded-lg px-2 py-0.5 text-[15px] font-semibold"
              style={{
                background: `color-mix(in srgb, ${tier} 18%, transparent)`,
                color: `color-mix(in srgb, ${tier} 78%, var(--app-text))`,
                boxShadow: `inset 3px 0 0 ${tier}`,
              }}
            >
              {rating.toLocaleString('ru-RU')}
            </span>
          ) : (
            <p className="font-display mt-1 text-lg leading-tight font-semibold">—</p>
          )}
        </div>
        <div className="rounded-[18px] px-3 py-2.5" style={insetBlock}>
          <p className="text-[11px] font-semibold tracking-[0.06em] uppercase" style={hint}>
            В CS2
          </p>
          <p className="font-display tabular mt-1 truncate text-lg leading-tight font-semibold">
            {formatHours(profile.cs2Hours)}
          </p>
        </div>
      </div>
      <p className="mt-2 flex items-center gap-1 px-1 text-[11.5px]" style={hint}>
        <Icon name="clock" size={12} />
        Обновлено · {formatSync(profile.cs2StatsSyncedAt)}
        {profile.cs2LeetifyState === 'ok' ? (
          <a
            href={`https://leetify.com/app/profile/${profile.steamId}`}
            target="_blank"
            rel="noreferrer"
            className="ml-auto font-bold underline"
          >
            View on Leetify
          </a>
        ) : null}
      </p>
      {profile.cs2LeetifyState === 'missing' ? (
        <p className="mt-1.5 px-1 text-[12px] leading-snug" style={hint}>
          Рейтинг появится, когда ты войдёшь этим аккаунтом на{' '}
          <a
            href="https://leetify.com/"
            target="_blank"
            rel="noreferrer"
            className="font-bold underline"
          >
            leetify.com
          </a>
        </p>
      ) : profile.cs2LeetifyState === 'pending' ? (
        <p className="mt-1.5 px-1 text-[12px] leading-snug" style={hint}>
          Аккаунт есть в Leetify, но рейтинга там пока нет
        </p>
      ) : null}
    </div>
  );
}

function Cs2AgentCard({ initData, onChanged }: { initData: string; onChanged: () => void }) {
  const { haptic } = useTelegram();
  const { toast, confirm } = useFeedback();
  /** undefined: ещё не загрузили. */
  const [lastSeenAt, setLastSeenAt] = useState<string | null | undefined>(undefined);
  const [code, setCode] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const waiting = open && !lastSeenAt;

  useEffect(() => {
    let alive = true;
    const check = () => {
      api
        .gamesCs2AgentStatus(initData)
        .then((next) => {
          if (!alive) {
            return;
          }
          setLastSeenAt(next.lastSeenAt);
          if (waiting && next.lastSeenAt) {
            haptic('success');
            onChanged();
          }
        })
        .catch(() => undefined); // сеть моргнула: спросим ещё раз
    };
    check();
    const timer = waiting ? window.setInterval(check, 3000) : undefined;
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [haptic, initData, onChanged, waiting]);

  async function start() {
    if (lastSeenAt) {
      const ok = await confirm({
        title: 'Получить новый код?',
        text: 'Старый код перестанет действовать. На ПК нужно будет вставить новый, аккаунты Steam останутся подключёнными.',
        confirmLabel: 'Новый код',
      });
      if (!ok) {
        return;
      }
    }
    setPending(true);
    try {
      const { key } = await api.gamesCs2AgentKey(initData);
      setCode(`${window.location.origin}#${key}`);
      setLastSeenAt(null);
      setOpen(true);
    } catch (err) {
      toast({ text: errorText(err, 'Не удалось получить код'), tone: 'danger' });
    } finally {
      setPending(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code ?? '');
      toast({ text: 'Код скопирован', tone: 'success' });
    } catch {
      toast({ text: 'Выдели код и скопируй вручную', tone: 'danger' });
    }
  }

  if (lastSeenAt === undefined) {
    return null;
  }

  return (
    <Card>
      <div className="flex items-center gap-3">
        <IconTile
          icon={lastSeenAt ? 'check' : 'monitor'}
          tone={lastSeenAt ? 'success' : 'accent'}
          size={40}
        />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">Автообновление рейтинга CS2</p>
          <p className="mt-0.5 text-[12.5px] leading-snug" style={hint}>
            {lastSeenAt
              ? `ПК был на связи ${formatSync(lastSeenAt)}`
              : 'Рейтинг присылает твой ПК, пока он включён'}
          </p>
        </div>
        <Button
          variant={lastSeenAt ? 'ghost' : 'tinted'}
          size="sm"
          loading={pending}
          onClick={() => void start()}
        >
          {lastSeenAt ? 'Новый код' : 'Подключить ПК'}
        </Button>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Подключить ПК">
        {lastSeenAt ? (
          <div className="space-y-3">
            <Notice tone="success">
              ПК подключён. Осталось подключить аккаунты Steam на открытой там странице.
            </Notice>
            <Button variant="secondary" block onClick={() => setOpen(false)}>
              Готово
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <ol className="list-decimal space-y-1.5 pl-5 text-[14px] leading-snug">
              <li>На ПК запусти start-cs2-connector.cmd из папки проекта.</li>
              <li>Вставь этот код на открывшейся странице.</li>
              <li>Подключи там аккаунты Steam по QR-коду, каждый один раз.</li>
            </ol>
            <p
              className="rounded-xl px-3 py-2.5 font-mono text-[12px] leading-relaxed break-all select-all"
              style={{ background: 'var(--fill-medium)' }}
            >
              {code}
            </p>
            <Button variant="primary" block icon="copy" onClick={() => void copyCode()}>
              Скопировать код
            </Button>
            <p className="text-center text-[12px] leading-snug" style={hint}>
              Код открывает только отправку рейтинга. Не показывай его другим.
            </p>
          </div>
        )}
      </Sheet>
    </Card>
  );
}

/* ───────────────────────── Weekly drop ───────────────────────── */

function WeeklyDropPanel({
  drop,
  profiles,
  busy,
  onToggle,
}: {
  drop: GamesOverview['weeklyDrop'];
  profiles: SteamProfile[];
  busy: boolean;
  onToggle: (profileId: string, done: boolean) => void;
}) {
  const pending = profiles.filter((profile) => !profile.weeklyDropDone);
  const allDone = drop.pending === 0;
  const color = allDone ? 'var(--app-success)' : 'var(--app-warning)';

  return (
    <Card>
      <div className="flex items-center gap-4">
        <ProgressRing progress={drop.total > 0 ? drop.done / drop.total : 0} color={color}>
          {allDone ? (
            <span style={{ color }}>
              <Icon name="check" size={26} strokeWidth={2.6} />
            </span>
          ) : (
            <>
              <span className="font-display tabular text-[1.05rem] leading-none font-semibold">
                {drop.pending}
                <span className="text-[11px] font-medium" style={hint}>
                  /{drop.total}
                </span>
              </span>
              <span className="mt-1 text-[8px] font-bold tracking-[0.04em] uppercase" style={hint}>
                осталось
              </span>
            </>
          )}
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[1.05rem] leading-tight font-semibold">
            Еженедельный дроп CS2
          </p>
          <p className="mt-1 text-[12.5px] leading-snug" style={hint}>
            Сыграй и забери дроп · сброс каждую среду
          </p>
          <div className="mt-2">
            <Badge tone={allDone ? 'success' : 'warning'}>
              <Icon name={allDone ? 'check' : 'clock'} size={12} strokeWidth={2.4} />
              {allDone ? 'Все аккаунты отмечены' : `Сброс: ${drop.nextResetLabel}`}
            </Badge>
          </div>
        </div>
      </div>

      {pending.length > 0 ? (
        <div className="mt-4 overflow-hidden rounded-[18px]" style={insetBlock}>
          {pending.map((profile, index) => (
            <div key={profile.id}>
              {index > 0 ? <Divider inset={58} /> : null}
              <div className="flex items-center gap-3 py-2.5 pr-2.5 pl-3">
                <AccountAvatar profile={profile} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">{profile.personaName}</p>
                  <p className="truncate text-[12px]" style={hint}>
                    Нужно сыграть
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="tinted"
                  icon="check"
                  disabled={busy}
                  haptic={false}
                  onClick={() => onToggle(profile.id, true)}
                >
                  Забрал
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

/* ───────────────────────── Accounts ───────────────────────── */

function OverviewCard({ stats }: { stats: GamesOverview['stats'] }) {
  const share = stats.total > 0 ? stats.owned / stats.total : 0;
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold" style={hint}>
            Инвентарь CS2
          </p>
          <p className="font-display tabular mt-1.5 truncate text-[2rem] leading-none font-semibold">
            {formatUsd(stats.inventoryValueUsd)}
          </p>
          <p className="tabular mt-1.5 text-[13px]" style={hint}>
            {stats.inventoryCount}{' '}
            {pluralRu(stats.inventoryCount, 'скин', 'скина', 'скинов')}
          </p>
        </div>
        <IconTile icon="wallet" size={44} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <StatTile label="Всего" value={stats.total} />
        <StatTile label="Есть" value={stats.owned} color="var(--app-success)" />
        <StatTile label="Нет" value={stats.missing} color="var(--app-danger)" />
      </div>
      {stats.total > 0 ? (
        <div className="mt-3 px-0.5">
          <ProgressBar value={share} color="var(--app-success)" />
          <p className="tabular mt-1.5 text-[11.5px]" style={hint}>
            В библиотеке {stats.owned} из {stats.total} · {Math.round(share * 100)}%
          </p>
        </div>
      ) : null}
    </Card>
  );
}

function AddAccountCard({
  first,
  value,
  email,
  login,
  busy,
  linking,
  onValueChange,
  onEmailChange,
  onLoginChange,
  onSubmit,
  onCancel,
}: {
  first: boolean;
  value: string;
  email: string;
  login: string;
  busy: boolean;
  linking: boolean;
  onValueChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onLoginChange: (value: string) => void;
  onSubmit: () => void;
  onCancel?: () => void;
}) {
  const accent = appAccent('games', '#1b2838');
  return (
    <Card className="animate-pop">
      {first ? (
        <div className="flex flex-col items-center px-2 pt-2 text-center">
          <span
            className="flex h-16 w-16 items-center justify-center rounded-[22px] text-white"
            style={{
              background: `linear-gradient(145deg, ${accent.from}, ${accent.to})`,
              boxShadow: `0 14px 28px ${accent.glow}`,
            }}
          >
            <SteamGlyph className="h-9 w-9" />
          </span>
          <p className="font-display mt-4 text-xl font-semibold">Привязка Steam</p>
          <p className="mt-1.5 max-w-[17rem] text-sm leading-relaxed" style={hint}>
            Вставь ссылку на профиль, Steam ID или ник — подтянем библиотеку, вишлист и скины CS2.
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <IconTile icon="plus" size={40} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[1.05rem] font-semibold">Новый Steam аккаунт</p>
            <p className="mt-0.5 text-[13px]" style={hint}>
              Вставь ссылку на профиль, Steam ID или ник.
            </p>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-2.5">
        <TextField
          icon="link"
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          placeholder="https://steamcommunity.com/id/ник"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !busy) {
              onSubmit();
            }
          }}
        />
        <AccountFields
          email={email}
          login={login}
          onEmailChange={onEmailChange}
          onLoginChange={onLoginChange}
        />
      </div>

      <div className="mt-4 flex gap-2">
        <Button
          size="lg"
          block
          icon="plus"
          haptic={false}
          loading={linking}
          disabled={busy}
          onClick={onSubmit}
          className="flex-1"
        >
          {linking ? 'Синхронизируем…' : 'Добавить'}
        </Button>
        {onCancel ? (
          <Button size="lg" variant="secondary" disabled={busy} onClick={onCancel}>
            Отмена
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function AccountCard({
  profile,
  busy,
  onSelect,
  onDelete,
  onUpdate,
  onToggleDrop,
}: {
  profile: SteamProfile;
  busy: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onUpdate: (meta: { accountEmail?: string; accountLogin?: string }) => void;
  onToggleDrop: (done: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(profile.accountEmail);
  const [login, setLogin] = useState(profile.accountLogin);

  useEffect(() => {
    setEmail(profile.accountEmail);
    setLogin(profile.accountLogin);
  }, [profile.accountEmail, profile.accountLogin]);

  const dropDone = profile.weeklyDropDone;
  const dropColor = dropDone ? 'var(--app-success)' : 'var(--app-warning)';

  return (
    <Card
      as="article"
      style={
        profile.active
          ? {
              boxShadow:
                'inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 60%, transparent), var(--glass-shadow)',
            }
          : undefined
      }
    >
      {/* Header */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy || profile.active}
          onClick={onSelect}
          className="pressable flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left disabled:opacity-100"
        >
          <AccountAvatar profile={profile} size="lg" ring={profile.active} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-[16px] font-semibold">{profile.personaName}</p>
              {profile.active ? <Badge className="shrink-0">Выбран</Badge> : null}
            </div>
            <p className="mt-1 flex items-center gap-1 truncate text-[12.5px]" style={hint}>
              {profile.active ? (
                <>
                  <Icon name="refresh" size={12} />
                  {formatSync(profile.lastSyncAt)}
                </>
              ) : (
                <>Нажми, чтобы выбрать · {formatSync(profile.lastSyncAt)}</>
              )}
            </p>
          </div>
        </button>
        <ProfileLinkButton href={profile.profileUrl} />
      </div>

      <Cs2Stats profile={profile} />
      {profile.cs2LinkLost ? (
        <div className="mt-3">
          <Notice tone="warning">Steam завершил вход. Подключи аккаунт заново на ПК.</Notice>
        </div>
      ) : null}

      {/* Weekly drop */}
      <button
        type="button"
        disabled={busy}
        onClick={() => onToggleDrop(!dropDone)}
        className="pressable mt-3 flex w-full items-center gap-3 rounded-[18px] px-3.5 py-3 text-left disabled:opacity-50"
        style={{ background: `color-mix(in srgb, ${dropColor} 12%, transparent)` }}
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
          style={
            dropDone
              ? { background: dropColor, color: '#fff' }
              : {
                  color: dropColor,
                  boxShadow: `inset 0 0 0 1.75px color-mix(in srgb, ${dropColor} 60%, transparent)`,
                }
          }
        >
          <Icon name={dropDone ? 'check' : 'gift'} size={16} strokeWidth={2.3} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">
            {dropDone ? 'Дроп забран' : 'Нужно сыграть за дроп'}
          </p>
          <p className="text-[12px]" style={hint}>
            {dropDone ? 'Нажми, если отметил по ошибке' : 'Отметь после матча и получения дропа'}
          </p>
        </div>
      </button>

      {/* Library & inventory */}
      <div className="mt-3 overflow-hidden rounded-[18px]" style={insetBlock}>
        <div className="grid grid-cols-3">
          {[
            { label: 'Всего', value: profile.stats.total, color: 'var(--app-text)' },
            { label: 'Есть', value: profile.stats.owned, color: 'var(--app-success)' },
            { label: 'Нет', value: profile.stats.missing, color: 'var(--app-danger)' },
          ].map((cell, index) => (
            <div
              key={cell.label}
              className="px-2 py-2.5 text-center"
              style={index > 0 ? { boxShadow: 'inset 1px 0 0 var(--fill-medium)' } : undefined}
            >
              <p className="font-display tabular text-[17px] leading-tight font-semibold" style={{ color: cell.color }}>
                {cell.value}
              </p>
              <p className="mt-0.5 text-[10.5px] font-semibold tracking-[0.06em] uppercase" style={hint}>
                {cell.label}
              </p>
            </div>
          ))}
        </div>
        <Divider inset={0} />
        <div className="flex items-center gap-2.5 px-3.5 py-2.5">
          <Icon
            name={profile.inventoryHidden ? 'eye-off' : 'package'}
            size={17}
            style={{ color: profile.inventoryHidden ? 'var(--app-danger)' : 'var(--app-hint)' }}
          />
          {profile.inventoryHidden ? (
            <p className="flex-1 text-[13px] font-semibold" style={{ color: 'var(--app-danger)' }}>
              Инвентарь скрыт
            </p>
          ) : (
            <>
              <p className="tabular flex-1 text-[13px]" style={hint}>
                CS2 · {profile.stats.inventoryCount} шт.
              </p>
              <p className="font-display tabular text-[15px] font-semibold">
                {formatUsd(profile.stats.inventoryValueUsd)}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Credentials */}
      {editing ? (
        <div className="animate-in mt-3 space-y-2.5">
          <AccountFields
            email={email}
            login={login}
            onEmailChange={setEmail}
            onLoginChange={setLogin}
          />
          <div className="flex gap-2">
            <Button
              className="flex-1"
              icon="check"
              disabled={busy}
              haptic={false}
              onClick={() => {
                onUpdate({ accountEmail: email.trim(), accountLogin: login.trim() });
                setEditing(false);
              }}
            >
              Сохранить
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setEmail(profile.accountEmail);
                setLogin(profile.accountLogin);
                setEditing(false);
              }}
            >
              Отмена
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 overflow-hidden rounded-[18px]" style={insetBlock}>
          <SecretRow icon="key" label="Логин" value={profile.accountLogin} />
          <Divider inset={44} />
          <SecretRow icon="mail" label="Почта" value={profile.accountEmail} />
        </div>
      )}

      {!editing ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon="edit"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            Изменить данные
          </Button>
          <Button size="sm" variant="danger" icon="trash" disabled={busy} onClick={onDelete}>
            Удалить
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/* ───────────────────────── Games ───────────────────────── */

function SteamCover({ src }: { src?: string }) {
  const [broken, setBroken] = useState(!src);
  const accent = appAccent('games', '#1b2838');

  return (
    <div
      className="relative h-[54px] w-[116px] shrink-0 overflow-hidden rounded-[15px]"
      style={{ background: `linear-gradient(145deg, ${accent.to}, #2a475e)` }}
    >
      {!broken && src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <SteamGlyph className="h-7 w-7" fill="#c7d5e0" />
        </div>
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[15px]"
        style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)' }}
      />
    </div>
  );
}

function GameCard({ game, variant }: { game: SteamGame; variant: GamesSubTab }) {
  return (
    <a
      href={game.storeUrl}
      target="_blank"
      rel="noreferrer"
      className="pressable flex items-center gap-3 rounded-[22px] p-2 pr-3"
      style={liteSurface}
    >
      <SteamCover src={game.imageUrl || undefined} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[14px] leading-snug font-semibold">{game.name}</p>
        <div className="mt-1.5">
          <Badge tone={variant === 'owned' ? 'success' : 'warning'}>
            {variant === 'owned' ? 'В библиотеке' : 'В вишлисте'}
          </Badge>
        </div>
      </div>
      <Icon name="chevron-right" size={18} style={hint} />
    </a>
  );
}

/* ───────────────────────── Inventory ───────────────────────── */

function itemTotal(item: InventoryItem) {
  return item.totalUsd ?? (item.priceUsd != null ? item.priceUsd * item.amount : null);
}

function uniqueSorted(values: string[]) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
}

function rarityAccent(rarity: string) {
  const value = rarity.toLowerCase();
  if (value.includes('контрабанд') || value.includes('contraband')) {
    return '#e4ae39';
  }
  if (
    value.includes('тайное') ||
    value.includes('extraordin') ||
    value.includes('covert') ||
    value.includes('нож')
  ) {
    return '#eb4b4b';
  }
  if (value.includes('засекрет') || value.includes('classified')) {
    return '#d32ce6';
  }
  if (value.includes('запрещ') || value.includes('restricted')) {
    return '#8847ff';
  }
  if (value.includes('армейск') || value.includes('mil-spec')) {
    return '#4b69ff';
  }
  if (value.includes('промышл') || value.includes('industrial')) {
    return '#5e98d9';
  }
  return '#66c0f4';
}

type InvSort = 'price_desc' | 'price_asc' | 'name';
type InvGroup = 'none' | 'type' | 'rarity' | 'exterior';
type InvPriceFilter = 'all' | 'priced' | 'unpriced';

const sortOptions: { id: InvSort; label: string }[] = [
  { id: 'price_desc', label: 'Дороже' },
  { id: 'price_asc', label: 'Дешевле' },
  { id: 'name', label: 'По имени' },
];

const groupOptions: { id: InvGroup; label: string }[] = [
  { id: 'type', label: 'Тип' },
  { id: 'rarity', label: 'Редкость' },
  { id: 'exterior', label: 'Износ' },
  { id: 'none', label: 'Нет' },
];

const priceOptions: { id: InvPriceFilter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'priced', label: 'С ценой' },
  { id: 'unpriced', label: 'Без цены' },
];

const sortLabels: Record<InvSort, string> = {
  price_desc: 'Сначала дороже',
  price_asc: 'Сначала дешевле',
  name: 'По названию',
};

const groupLabels: Record<InvGroup, string> = {
  type: 'По типу',
  rarity: 'По редкости',
  exterior: 'По износу',
  none: 'Без групп',
};

function ChipGroup({
  label,
  values,
  value,
  onChange,
  dots,
}: {
  label: string;
  values: string[];
  value: string;
  onChange: (value: string) => void;
  dots?: boolean;
}) {
  if (values.length === 0) {
    return null;
  }
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex flex-wrap gap-1.5">
        <Chip active={value === 'all'} onClick={() => onChange('all')}>
          Все
        </Chip>
        {values.map((option) => (
          <Chip
            key={option}
            active={value === option}
            dot={dots ? rarityAccent(option) : undefined}
            onClick={() => onChange(option)}
          >
            {option}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function InventorySkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-[112px] rounded-[26px]" />
      <Skeleton className="h-12" />
      <div className="grid grid-cols-3 gap-2.5">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton
            key={index}
            className="aspect-[3/4] rounded-[22px]"
            style={{ opacity: 1 - Math.floor(index / 3) * 0.3 }}
          />
        ))}
      </div>
    </div>
  );
}

function InventoryPanel({ items }: { items: InventoryItem[] }) {
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<InventoryItem | null>(null);
  const [typeFilter, setTypeFilter] = useState('all');
  const [rarityFilter, setRarityFilter] = useState('all');
  const [exteriorFilter, setExteriorFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState<InvPriceFilter>('all');
  const [sort, setSort] = useState<InvSort>('price_desc');
  const [groupBy, setGroupBy] = useState<InvGroup>('type');

  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const closeItem = useCallback(() => setSelected(null), []);

  const types = useMemo(
    () => uniqueSorted(items.map((item) => item.typeLabel || 'Другое')),
    [items],
  );
  const rarities = useMemo(() => uniqueSorted(items.map((item) => item.rarity)), [items]);
  const exteriors = useMemo(() => uniqueSorted(items.map((item) => item.exterior)), [items]);

  const activeChips: { key: string; label: string; clear: () => void }[] = [];
  if (sort !== 'price_desc') {
    activeChips.push({ key: 'sort', label: sortLabels[sort], clear: () => setSort('price_desc') });
  }
  if (groupBy !== 'type') {
    activeChips.push({ key: 'group', label: groupLabels[groupBy], clear: () => setGroupBy('type') });
  }
  if (priceFilter !== 'all') {
    activeChips.push({
      key: 'price',
      label: priceFilter === 'priced' ? 'С ценой' : 'Без цены',
      clear: () => setPriceFilter('all'),
    });
  }
  if (typeFilter !== 'all') {
    activeChips.push({ key: 'type', label: typeFilter, clear: () => setTypeFilter('all') });
  }
  if (rarityFilter !== 'all') {
    activeChips.push({ key: 'rarity', label: rarityFilter, clear: () => setRarityFilter('all') });
  }
  if (exteriorFilter !== 'all') {
    activeChips.push({
      key: 'exterior',
      label: exteriorFilter,
      clear: () => setExteriorFilter('all'),
    });
  }
  const activeFilterCount = activeChips.length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const next = items.filter((item) => {
      if (q) {
        const hay = `${item.name} ${item.marketHashName}`.toLowerCase();
        if (!hay.includes(q)) {
          return false;
        }
      }
      if (typeFilter !== 'all' && (item.typeLabel || 'Другое') !== typeFilter) {
        return false;
      }
      if (rarityFilter !== 'all' && item.rarity !== rarityFilter) {
        return false;
      }
      if (exteriorFilter !== 'all' && item.exterior !== exteriorFilter) {
        return false;
      }
      const priced = itemTotal(item) != null;
      if (priceFilter === 'priced' && !priced) {
        return false;
      }
      if (priceFilter === 'unpriced' && priced) {
        return false;
      }
      return true;
    });

    next.sort((a, b) => {
      const aPrice = itemTotal(a);
      const bPrice = itemTotal(b);
      if (sort === 'name') {
        return a.name.localeCompare(b.name, 'ru');
      }
      if (aPrice == null && bPrice == null) {
        return a.name.localeCompare(b.name, 'ru');
      }
      if (aPrice == null) {
        return 1;
      }
      if (bPrice == null) {
        return -1;
      }
      return sort === 'price_asc' ? aPrice - bPrice : bPrice - aPrice;
    });

    return next;
  }, [items, query, typeFilter, rarityFilter, exteriorFilter, priceFilter, sort]);

  const groups = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'all', title: '', items: filtered }];
    }
    const map = new Map<string, InventoryItem[]>();
    for (const item of filtered) {
      const key =
        groupBy === 'type'
          ? item.typeLabel || 'Другое'
          : groupBy === 'rarity'
            ? item.rarity || 'Без редкости'
            : item.exterior || 'Без износа';
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'ru'))
      .map(([key, groupItems]) => ({ key, title: key, items: groupItems }));
  }, [filtered, groupBy]);

  const visibleTotal = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (const item of filtered) {
      count += item.amount;
      const price = itemTotal(item);
      if (price != null) {
        sum += price;
      }
    }
    return { count, sum: Math.round(sum * 100) / 100 };
  }, [filtered]);

  function resetFilters() {
    setTypeFilter('all');
    setRarityFilter('all');
    setExteriorFilter('all');
    setPriceFilter('all');
    setSort('price_desc');
    setGroupBy('type');
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon="package"
        title="Инвентарь пуст"
        text="Инвентарь CS2 пуст или ещё не загрузился"
      />
    );
  }

  const narrowed = activeFilterCount > 0 || Boolean(query.trim());

  return (
    <div className="space-y-4">
      {/* Summary */}
      <Card className="relative overflow-hidden">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full"
          style={{
            background:
              'radial-gradient(circle, color-mix(in srgb, var(--accent) 26%, transparent), transparent 70%)',
          }}
        />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold" style={hint}>
              {narrowed ? 'Сумма в фильтре' : 'Стоимость инвентаря'}
            </p>
            <p className="font-display tabular mt-1.5 truncate text-[2rem] leading-none font-semibold">
              {formatUsd(visibleTotal.sum)}
            </p>
            <p className="tabular mt-1.5 text-[13px]" style={hint}>
              {visibleTotal.count}{' '}
              {pluralRu(visibleTotal.count, 'предмет', 'предмета', 'предметов')}
              {narrowed ? ' в фильтре' : ''}
            </p>
          </div>
          <IconTile icon="package" size={44} />
        </div>
      </Card>

      {/* Search + filters */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <TextField
            className="min-w-0 flex-1"
            icon="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Найти скин…"
            enterKeyHint="search"
            suffix={
              query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Очистить поиск"
                  className="pressable -mr-1 flex h-7 w-7 items-center justify-center rounded-full"
                  style={{ background: 'var(--fill-medium)' }}
                >
                  <Icon name="x" size={14} strokeWidth={2.4} />
                </button>
              ) : null
            }
          />
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-label="Фильтры"
            className="glass pressable relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
            style={{ color: activeFilterCount > 0 ? 'var(--accent)' : 'var(--app-text)' }}
          >
            <Icon name="sliders" size={20} />
            {activeFilterCount > 0 ? (
              <span
                className="tabular absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10.5px] font-bold"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: '0 0 0 2px var(--app-bg)',
                }}
              >
                {activeFilterCount}
              </span>
            ) : null}
          </button>
        </div>

        {activeFilterCount > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="pressable inline-flex h-8 shrink-0 items-center gap-1 rounded-full pr-2 pl-3 text-[12.5px] font-semibold"
                style={{
                  background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                  color: 'var(--accent)',
                }}
              >
                {chip.label}
                <Icon name="x" size={13} strokeWidth={2.4} />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="pressable inline-flex h-8 shrink-0 items-center rounded-full px-3 text-[12.5px] font-semibold"
              style={{ background: 'var(--fill-medium)', color: 'var(--app-hint)' }}
            >
              Сбросить
            </button>
          </div>
        ) : null}
      </div>

      {/* Items */}
      {filtered.length === 0 ? (
        <EmptyState
          icon="search"
          title="Ничего не найдено"
          text="Ничего не найдено по фильтрам — попробуй изменить запрос."
          action={
            <Button
              variant="tinted"
              size="sm"
              icon="undo"
              onClick={() => {
                setQuery('');
                resetFilters();
              }}
            >
              Сбросить всё
            </Button>
          }
        />
      ) : (
        groups.map((group) => {
          const groupCount = group.items.reduce((sum, item) => sum + item.amount, 0);
          const groupSum = group.items.reduce((sum, item) => sum + (itemTotal(item) ?? 0), 0);
          return (
            <section key={group.key} className="space-y-2.5">
              {group.title ? (
                <div className="flex items-center justify-between gap-3 px-1 pt-1">
                  <h3 className="font-display flex min-w-0 items-center gap-2 text-[15px] font-semibold">
                    {groupBy === 'rarity' ? (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: rarityAccent(group.title) }}
                      />
                    ) : null}
                    <span className="truncate">{group.title}</span>
                  </h3>
                  <span className="tabular shrink-0 text-[12px] font-semibold" style={hint}>
                    {groupCount} шт. · {formatUsd(Math.round(groupSum * 100) / 100)}
                  </span>
                </div>
              ) : null}
              <div
                className="grid gap-2.5"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))' }}
              >
                {group.items.map((item) => (
                  <InventoryCard key={item.id} item={item} onOpen={() => setSelected(item)} />
                ))}
              </div>
            </section>
          );
        })
      )}

      {/* Filters sheet */}
      <Sheet open={filtersOpen} onClose={closeFilters} title="Фильтры">
        <div className="space-y-5 pb-1">
          <div>
            <FieldLabel>Сортировка</FieldLabel>
            <Segmented options={sortOptions} value={sort} onChange={setSort} />
          </div>
          <div>
            <FieldLabel>Группировка</FieldLabel>
            <Segmented options={groupOptions} value={groupBy} onChange={setGroupBy} />
          </div>
          <div>
            <FieldLabel>Цена</FieldLabel>
            <Segmented options={priceOptions} value={priceFilter} onChange={setPriceFilter} />
          </div>
          <ChipGroup label="Тип" values={types} value={typeFilter} onChange={setTypeFilter} />
          <ChipGroup
            label="Редкость"
            values={rarities}
            value={rarityFilter}
            onChange={setRarityFilter}
            dots
          />
          <ChipGroup
            label="Износ"
            values={exteriors}
            value={exteriorFilter}
            onChange={setExteriorFilter}
          />
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              size="lg"
              variant="secondary"
              disabled={activeFilterCount === 0}
              onClick={resetFilters}
            >
              Сбросить
            </Button>
            <Button size="lg" onClick={closeFilters}>
              Показать · {filtered.length}
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Item details */}
      <Sheet open={Boolean(selected)} onClose={closeItem}>
        {selected ? <ItemDetails key={selected.id} item={selected} /> : null}
      </Sheet>
    </div>
  );
}

function ItemImage({
  item,
  accent,
  className,
}: {
  item: InventoryItem;
  accent: string;
  className: string;
}) {
  const [broken, setBroken] = useState(!item.iconUrl);
  return !broken && item.iconUrl ? (
    <img
      src={item.iconUrl}
      alt=""
      loading="lazy"
      className={`${className} object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.3)]`}
      onError={() => setBroken(true)}
    />
  ) : (
    <span style={{ color: accent }}>
      <Icon name="package" size={30} />
    </span>
  );
}

function InventoryCard({ item, onOpen }: { item: InventoryItem; onOpen: () => void }) {
  const { haptic } = useTelegram();
  const price = item.totalUsd ?? item.priceUsd;
  const accent = rarityAccent(item.rarity);

  return (
    <button
      type="button"
      onClick={() => {
        haptic('light');
        onOpen();
      }}
      className="pressable relative flex flex-col overflow-hidden rounded-[22px] text-left"
      style={{
        ...liteSurface,
        background: `radial-gradient(120% 70% at 50% 18%, color-mix(in srgb, ${accent} 26%, transparent), transparent 70%), var(--glass-bg)`,
      }}
    >
      <div className="relative flex aspect-[4/3] items-center justify-center px-2.5 pt-2.5">
        <ItemImage item={item} accent={accent} className="h-full w-full" />
        {item.amount > 1 ? (
          <span
            className="tabular absolute top-2 right-2 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
            style={{
              background: 'var(--glass-strong)',
              color: 'var(--app-text)',
              boxShadow: 'inset 0 0 0 1px var(--glass-edge)',
            }}
          >
            ×{item.amount}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col px-2.5 pt-1.5 pb-3">
        <p className="line-clamp-2 min-h-[2.15rem] text-[11.5px] leading-tight font-semibold">
          {item.name}
        </p>
        <p className="mt-0.5 min-h-[0.9rem] truncate text-[10.5px]" style={hint}>
          {item.exterior}
        </p>
        <p
          className="tabular mt-1 text-[13px] font-bold"
          style={{ color: price != null ? 'var(--app-text)' : 'var(--app-hint)' }}
        >
          {formatUsd(price)}
        </p>
      </div>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: accent }} />
    </button>
  );
}

function ItemDetails({ item }: { item: InventoryItem }) {
  const accent = rarityAccent(item.rarity);
  const total = itemTotal(item);
  const marketUrl =
    item.marketable && item.marketHashName
      ? `https://steamcommunity.com/market/listings/730/${encodeURIComponent(item.marketHashName)}`
      : null;

  const rows: { label: string; value: string; strong?: boolean }[] = [
    { label: 'Цена за шт.', value: formatUsd(item.priceUsd) },
    { label: 'Количество', value: `× ${item.amount}` },
    { label: 'Итого', value: formatUsd(total), strong: true },
  ];

  return (
    <div className="pb-1">
      <div
        className="relative flex h-44 items-center justify-center overflow-hidden rounded-[24px]"
        style={{
          background: `radial-gradient(70% 80% at 50% 50%, color-mix(in srgb, ${accent} 34%, transparent), transparent 75%), var(--fill-soft)`,
        }}
      >
        <ItemImage item={item} accent={accent} className="h-36 w-full max-w-[16rem]" />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-1" style={{ background: accent }} />
      </div>

      <h2 className="font-display mt-4 text-center text-xl leading-tight font-semibold">
        {item.name}
      </h2>
      <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
        {item.rarity ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] leading-none font-bold"
            style={{
              background: `color-mix(in srgb, ${accent} 16%, transparent)`,
              color: `color-mix(in srgb, ${accent} 78%, var(--app-text))`,
            }}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
            {item.rarity}
          </span>
        ) : null}
        {item.exterior ? <Badge tone="neutral">{item.exterior}</Badge> : null}
        {item.typeLabel ? <Badge tone="neutral">{item.typeLabel}</Badge> : null}
      </div>

      <div className="mt-5 overflow-hidden rounded-[18px]" style={insetBlock}>
        {rows.map((row, index) => (
          <div key={row.label}>
            {index > 0 ? <Divider /> : null}
            <div className="flex items-center justify-between gap-3 px-3.5 py-3">
              <span className="text-[14px]" style={hint}>
                {row.label}
              </span>
              <span
                className={`tabular ${row.strong ? 'font-display text-[17px] font-semibold' : 'text-[14px] font-semibold'}`}
              >
                {row.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      {marketUrl ? (
        <a
          href={marketUrl}
          target="_blank"
          rel="noreferrer"
          className="btn btn-lg btn-tinted mt-4 w-full"
        >
          <Icon name="external" size={18} strokeWidth={2.1} />
          Торговая площадка Steam
        </a>
      ) : null}
    </div>
  );
}

/* ───────────────────────── App ───────────────────────── */

export function GamesApp({ onBack }: GamesAppProps) {
  const { initData, haptic, isAdmin } = useTelegram();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<GamesOverview | null>(null);
  const [inventory, setInventory] = useState<InventoryOverview | null>(null);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('accounts');
  const [gamesSubTab, setGamesSubTab] = useState<GamesSubTab>('owned');
  const [steamInput, setSteamInput] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [accountLogin, setAccountLogin] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<'link' | 'sync' | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const overview = await api.gamesOverview(initData);
    setData(overview);
    setAdding(overview.profiles.length === 0);
    return overview;
  }, [initData]);

  const loadInventory = useCallback(async () => {
    setInventoryLoading(true);
    try {
      const next = await api.gamesInventory(initData);
      setInventory(next);
      setError(null);
    } catch (err) {
      setError(errorText(err, 'Ошибка инвентаря'));
    } finally {
      setInventoryLoading(false);
    }
  }, [initData]);

  const reload = useCallback(() => {
    load().catch((err: Error) => setError(err.message));
  }, [load]);

  useEffect(() => {
    let alive = true;
    load().catch((err: Error) => {
      if (alive) {
        setError(err.message);
      }
    });
    return () => {
      alive = false;
    };
  }, [load]);

  useEffect(() => {
    if (tab !== 'skins') {
      return;
    }
    void loadInventory();
  }, [tab, loadInventory, data?.profile?.id]);

  const tabs = useMemo<ShellTab<Tab>[]>(
    () => [
      {
        id: 'accounts',
        label: 'Аккаунты',
        icon: 'users',
        badge: data?.weeklyDrop.pending || undefined,
      },
      { id: 'games', label: 'Игры', icon: 'gamepad' },
      { id: 'skins', label: 'Скины', icon: 'package' },
    ],
    [data?.weeklyDrop.pending],
  );

  function resetForm() {
    setSteamInput('');
    setAccountEmail('');
    setAccountLogin('');
  }

  async function linkSteam() {
    if (!steamInput.trim()) {
      toast({ text: 'Вставь ссылку или ник Steam', tone: 'danger' });
      return;
    }
    setBusy(true);
    setBusyAction('link');
    haptic('medium');
    try {
      const overview = await api.gamesLink(initData, steamInput.trim(), {
        accountEmail: accountEmail.trim() || undefined,
        accountLogin: accountLogin.trim() || undefined,
      });
      setData(overview);
      setInventory(null);
      resetForm();
      setAdding(false);
      toast({
        text: `Синхронизировано: есть ${overview.stats.owned}, нет ${overview.stats.missing}`,
        tone: 'success',
      });
    } catch (err) {
      try {
        const overview = await api.gamesOverview(initData);
        setData(overview);
        setAdding(overview.profiles.length === 0);
        if (overview.profiles.length > 0) {
          setSteamInput('');
        }
      } catch {
        //
      }
      toast({ text: errorText(err, 'Ошибка привязки'), tone: 'danger' });
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function updateAccount(
    profileId: string,
    meta: { accountEmail?: string; accountLogin?: string },
  ) {
    setBusy(true);
    haptic('light');
    try {
      const overview = await api.gamesUpdateProfile(initData, { profileId, ...meta });
      setData(overview);
      toast({ text: 'Данные аккаунта сохранены', tone: 'success' });
    } catch (err) {
      toast({ text: errorText(err, 'Ошибка сохранения'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function toggleWeeklyDrop(profileId: string, done: boolean) {
    setBusy(true);
    haptic(done ? 'medium' : 'light');
    try {
      const overview = await api.gamesWeeklyDrop(initData, profileId, done);
      setData(overview);
      toast(
        done
          ? {
              text: 'Дроп отмечен',
              tone: 'success',
              action: { label: 'Отменить', onClick: () => void toggleWeeklyDrop(profileId, false) },
            }
          : { text: 'Дроп снова в списке' },
      );
    } catch (err) {
      toast({ text: errorText(err, 'Ошибка'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function selectAccount(profileId: string) {
    setBusy(true);
    haptic('light');
    try {
      const overview = await api.gamesSelect(initData, profileId);
      setData(overview);
      setInventory(null);
      if (tab === 'skins') {
        void loadInventory();
      }
    } catch (err) {
      toast({ text: errorText(err, 'Ошибка выбора'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount(profile: SteamProfile) {
    const ok = await confirm({
      title: 'Удалить аккаунт?',
      text: `«${profile.personaName}» пропадёт из списка вместе с его играми и скинами в хабе. Сам аккаунт Steam не изменится.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (!ok) {
      return;
    }
    setBusy(true);
    haptic('heavy');
    try {
      const overview = await api.gamesDelete(initData, profile.id);
      setData(overview);
      setInventory(null);
      setAdding(overview.profiles.length === 0);
      toast({ text: 'Аккаунт удалён', tone: 'success' });
    } catch (err) {
      toast({ text: errorText(err, 'Ошибка удаления'), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function syncAll() {
    setBusy(true);
    setBusyAction('sync');
    haptic('medium');
    try {
      let { running } = await api.gamesSync(initData);
      let failures = 0;
      while (running) {
        await new Promise((resolve) => window.setTimeout(resolve, 3000));
        try {
          running = (await api.gamesSyncStatus(initData)).running;
          failures = 0;
        } catch (err) {
          // сеть моргнула: обновление на сервере при этом продолжается
          failures += 1;
          if (failures >= 5) {
            throw err;
          }
        }
      }
      const overview = await api.gamesOverview(initData);
      setData(overview);
      setInventory(null);
      if (tab === 'skins') {
        await loadInventory();
      }
      toast({
        text: `Готово: игр ${overview.stats.owned}/${overview.stats.total}, скинов ${overview.stats.inventoryCount}`,
        tone: 'success',
      });
    } catch (err) {
      toast({ text: errorText(err, 'Ошибка синхронизации'), tone: 'danger' });
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  const hasAccounts = Boolean(data && data.profiles.length > 0);

  const header = (
    <PageHeader
      title="Игры"
      subtitle="Steam, библиотека и скины CS2"
      onBack={onBack}
      icon={<GamesHeaderIcon />}
      right={
        isAdmin && hasAccounts ? (
          <Button
            variant="glass"
            size="sm"
            icon="refresh"
            loading={busyAction === 'sync'}
            disabled={busy}
            haptic={false}
            onClick={() => void syncAll()}
            aria-label="Синхронизировать всё"
          >
            {busyAction === 'sync' ? 'Обновляем…' : 'Обновить всё'}
          </Button>
        ) : undefined
      }
    />
  );

  if (error && !data) {
    return (
      <div className="relative mx-auto w-full max-w-md">
        {header}
        <div className="px-4 pt-6">
          <EmptyState
            icon="alert"
            title="Не удалось загрузить"
            text={error}
            action={
              <Button variant="tinted" icon="refresh" onClick={reload}>
                Повторить
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="relative mx-auto w-full max-w-md">
        {header}
        <div className="space-y-3 px-4 pt-5">
          <Skeleton className="h-[168px] rounded-[26px]" />
          <LoadingCards count={3} height={120} />
        </div>
      </div>
    );
  }

  const list = gamesSubTab === 'owned' ? data.owned : data.missing;
  const goToAccounts = (
    <Button variant="tinted" size="sm" icon="users" onClick={() => setTab('accounts')}>
      К аккаунтам
    </Button>
  );

  return (
    <div className="relative mx-auto w-full max-w-md">
      {header}

      <Shell tab={tab} onTabChange={setTab} tabs={tabs}>
        {tab === 'accounts' ? (
          <div className="stagger space-y-4">
            {!data.steamConfigured ? (
              <Notice tone="danger">
                На сервере не задан STEAM_API_KEY. Админ должен добавить ключ в .env и
                перезапустить backend.
              </Notice>
            ) : null}

            {hasAccounts ? <OverviewCard stats={data.stats} /> : null}

            {hasAccounts ? (
              <WeeklyDropPanel
                drop={data.weeklyDrop}
                profiles={data.profiles}
                busy={busy}
                onToggle={(id, done) => void toggleWeeklyDrop(id, done)}
              />
            ) : null}

            {hasAccounts && !data.leetifyConfigured ? <Cs2AgentCard initData={initData} onChanged={reload} /> : null}

            {hasAccounts ? (
              <section className="space-y-3">
                <SectionHeader
                  title="Аккаунты Steam"
                  count={data.profiles.length}
                  action={
                    !adding ? (
                      <Button
                        size="sm"
                        variant="tinted"
                        icon="plus"
                        disabled={busy}
                        onClick={() => setAdding(true)}
                      >
                        Добавить
                      </Button>
                    ) : null
                  }
                />
                {data.profiles.map((profile) => (
                  <AccountCard
                    key={profile.id}
                    profile={profile}
                    busy={busy}
                    onSelect={() => void selectAccount(profile.id)}
                    onDelete={() => void deleteAccount(profile)}
                    onUpdate={(meta) => void updateAccount(profile.id, meta)}
                    onToggleDrop={(done) => void toggleWeeklyDrop(profile.id, done)}
                  />
                ))}
                {data.profiles.some((profile) => profile.cs2LeetifyState === 'ok') ? (
                  <a
                    href="https://leetify.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="mx-auto block w-fit"
                  >
                    <img
                      src="/leetify-light.png"
                      alt="Data provided by Leetify"
                      width={135}
                      className="leetify-light"
                    />
                    <img
                      src="/leetify-dark.png"
                      alt="Data provided by Leetify"
                      width={135}
                      className="leetify-dark"
                    />
                  </a>
                ) : null}
              </section>
            ) : null}

            {adding || !hasAccounts ? (
              <AddAccountCard
                first={!hasAccounts}
                value={steamInput}
                email={accountEmail}
                login={accountLogin}
                busy={busy}
                linking={busyAction === 'link'}
                onValueChange={setSteamInput}
                onEmailChange={setAccountEmail}
                onLoginChange={setAccountLogin}
                onSubmit={() => void linkSteam()}
                onCancel={
                  hasAccounts
                    ? () => {
                        setAdding(false);
                        resetForm();
                      }
                    : undefined
                }
              />
            ) : null}

            {data.profile ? (
              <p className="flex items-center justify-center gap-1.5 text-xs" style={hint}>
                <Icon name="clock" size={13} />
                Автообновление раз в день · {formatSync(data.profile.lastSyncAt)}
              </p>
            ) : null}
          </div>
        ) : null}

        {tab === 'games' ? (
          <div className="space-y-4">
            {!data.profile ? (
              <EmptyState
                icon="gamepad"
                title="Нет аккаунта"
                text="Сначала добавь Steam аккаунт на вкладке «Аккаунты»"
                action={goToAccounts}
              />
            ) : (
              <>
                <ProfileStrip
                  profile={data.profile}
                  meta={`${data.owned.length} в библиотеке · ${data.missing.length} в вишлисте`}
                />
                <Segmented<GamesSubTab>
                  options={[
                    { id: 'owned', label: `Библиотека · ${data.owned.length}` },
                    { id: 'missing', label: `Вишлист · ${data.missing.length}` },
                  ]}
                  value={gamesSubTab}
                  onChange={setGamesSubTab}
                />
                {list.length === 0 ? (
                  <EmptyState
                    icon={gamesSubTab === 'owned' ? 'gamepad' : 'heart'}
                    title={gamesSubTab === 'owned' ? 'Библиотека пуста' : 'Вишлист пуст'}
                    text={
                      gamesSubTab === 'owned'
                        ? 'В библиотеке пока пусто или список игр скрыт в Steam'
                        : 'Добавь игры в список желаемого в Steam — они появятся здесь'
                    }
                  />
                ) : (
                  <div key={gamesSubTab} className="stagger space-y-2.5">
                    {list.map((game) => (
                      <GameCard key={game.id} game={game} variant={gamesSubTab} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}

        {tab === 'skins' ? (
          <div className="space-y-4">
            {!data.profile ? (
              <EmptyState
                icon="package"
                title="Нет аккаунта"
                text="Сначала добавь Steam аккаунт на вкладке «Аккаунты»"
                action={goToAccounts}
              />
            ) : (
              <>
                <ProfileStrip
                  profile={data.profile}
                  meta={`CS2 · ${formatSync(inventory?.profile?.lastInventorySyncAt)}`}
                  extra={
                    inventoryLoading && inventory ? (
                      <Spinner size={16} className="shrink-0" />
                    ) : null
                  }
                />
                {inventoryLoading && !inventory ? (
                  <InventorySkeleton />
                ) : inventory?.hidden ? (
                  <EmptyState
                    icon="eye-off"
                    title="Инвентарь скрыт"
                    text="Инвентарь скрыт в настройках Steam. Сделай профиль и инвентарь CS2 публичными, затем открой вкладку снова."
                    action={
                      <Button
                        variant="tinted"
                        size="sm"
                        icon="refresh"
                        loading={inventoryLoading}
                        onClick={() => void loadInventory()}
                      >
                        Проверить снова
                      </Button>
                    }
                  />
                ) : !inventory && error ? (
                  <EmptyState
                    icon="alert"
                    title="Не удалось загрузить инвентарь"
                    text={error}
                    action={
                      <Button
                        variant="tinted"
                        size="sm"
                        icon="refresh"
                        onClick={() => void loadInventory()}
                      >
                        Повторить
                      </Button>
                    }
                  />
                ) : (
                  <InventoryPanel items={inventory?.items ?? []} />
                )}
              </>
            )}
          </div>
        ) : null}
      </Shell>
    </div>
  );
}
