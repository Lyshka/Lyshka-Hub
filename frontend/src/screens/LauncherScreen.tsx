import type { PlatformApp } from '../api/client';
import { AppIcon, appAccent } from '../components/AppIcon';
import { Icon } from '../components/Icon';
import { EmptyState } from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type LauncherScreenProps = {
  onOpen: (app: PlatformApp) => void;
};

const fallbackDescriptions: Record<string, string> = {
  meds: 'Приёмы и напоминания',
  cats: 'Котик каждый день',
  games: 'Steam и CS2',
  rates: 'Курсы и калькулятор',
  gifts: 'Кому и что подарить',
  debts: 'Кто кому должен',
  shopping: 'Что и когда купить',
  admin: 'Доступы и пользователи',
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 5) {
    return 'Доброй ночи';
  }
  if (hour < 12) {
    return 'Доброе утро';
  }
  if (hour < 18) {
    return 'Добрый день';
  }
  return 'Добрый вечер';
}

export function LauncherScreen({ onOpen }: LauncherScreenProps) {
  const { user, apps, haptic } = useTelegram();
  const today = new Date().toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-5 pt-8 pb-12">
      <header className="animate-in mb-8 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div
            className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold tracking-[0.16em] uppercase"
            style={{ color: 'var(--accent)' }}
          >
            <Icon name="sparkle" size={13} strokeWidth={2.2} />
            Lyshka Hub
          </div>
          <h1 className="font-display mt-5 text-[2.2rem] leading-[1.05] font-semibold">
            {greeting()},
            <br />
            <span
              style={{
                background: 'linear-gradient(120deg, var(--accent), #6366f1)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
              }}
            >
              {user?.firstName ?? 'друг'}
            </span>
          </h1>
          <p className="mt-2 text-[15px] first-letter:uppercase" style={{ color: 'var(--app-hint)' }}>
            {today}
          </p>
        </div>
        {user?.photoUrl ? (
          <img
            src={user.photoUrl}
            alt=""
            className="mt-1 h-12 w-12 shrink-0 rounded-full object-cover"
            style={{ boxShadow: '0 0 0 3px var(--glass-border), 0 8px 20px -8px rgba(0,0,0,0.3)' }}
          />
        ) : null}
      </header>

      <div className="flex-1">
        {apps.length === 0 ? (
          <EmptyState
            icon="shield"
            title="Пока нет приложений"
            text="Администратор выдаст доступ позже — они сразу появятся здесь."
          />
        ) : (
          <>
            <p
              className="mb-3 px-1 text-[12px] font-bold tracking-[0.14em] uppercase"
              style={{ color: 'var(--app-hint)' }}
            >
              Приложения · {apps.length}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {apps.map((app, index) => {
                const accent = appAccent(app.slug, app.color);
                const description = app.description || fallbackDescriptions[app.slug] || '';
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      haptic('medium');
                      onOpen(app);
                    }}
                    className="launcher-tile pressable glass group relative flex flex-col items-start overflow-hidden rounded-[26px] p-4 text-left"
                    style={{ animationDelay: `${index * 55}ms` }}
                  >
                    <span
                      className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-60 blur-2xl"
                      style={{ background: accent.glow }}
                    />
                    <span
                      className="launcher-icon relative flex h-[54px] w-[54px] items-center justify-center rounded-[18px] text-white"
                      style={{
                        background: `linear-gradient(145deg, ${accent.from} 0%, ${accent.to} 100%)`,
                        boxShadow: `0 10px 22px -6px ${accent.glow}, inset 0 1px 0 rgba(255,255,255,0.35)`,
                      }}
                    >
                      <span className="pointer-events-none absolute inset-0 rounded-[18px] bg-gradient-to-b from-white/25 to-transparent" />
                      <AppIcon slug={app.slug} className="relative h-7 w-7" />
                    </span>
                    <span className="font-display relative mt-4 text-[1.05rem] leading-tight font-semibold">
                      {app.name}
                    </span>
                    {description ? (
                      <span
                        className="relative mt-1 line-clamp-2 text-[12.5px] leading-snug"
                        style={{ color: 'var(--app-hint)' }}
                      >
                        {description}
                      </span>
                    ) : null}
                    <span
                      className="absolute top-4 right-4 opacity-40 transition group-active:translate-x-0.5"
                      style={{ color: 'var(--app-hint)' }}
                    >
                      <Icon name="chevron-right" size={18} strokeWidth={2.2} />
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      <p className="mt-10 text-center text-[11px] font-medium" style={{ color: 'var(--app-hint)', opacity: 0.7 }}>
        Lyshka Hub · Telegram Mini App
      </p>
    </div>
  );
}
