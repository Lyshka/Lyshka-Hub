import { useCallback, useEffect, useState } from 'react';
import type { PlatformApp } from './api/client';
import {
  AppBackground,
  type AppBackgroundVariant,
} from './components/AppBackground';
import { AppIcon, appAccent } from './components/AppIcon';
import { FeedbackProvider } from './components/feedback';
import { Icon } from './components/Icon';
import { Card, Spinner } from './components/ui';
import { AdminScreen } from './screens/AdminScreen';
import { CatsApp } from './screens/CatsApp';
import { DebtsApp } from './screens/DebtsApp';
import { GamesApp } from './screens/GamesApp';
import { GiftsApp } from './screens/GiftsApp';
import { LauncherScreen } from './screens/LauncherScreen';
import { MedsApp } from './screens/MedsApp';
import { RatesApp } from './screens/RatesApp';
import { ShoppingApp } from './screens/ShoppingApp';
import { TelegramProvider, useBackButton, useTelegram } from './telegram/TelegramProvider';

const KNOWN_APPS: AppBackgroundVariant[] = ['meds', 'cats', 'games', 'rates', 'gifts', 'debts', 'shopping', 'admin'];

function backgroundVariant(app: PlatformApp | null): AppBackgroundVariant {
  if (app && (KNOWN_APPS as string[]).includes(app.slug)) {
    return app.slug as AppBackgroundVariant;
  }
  return 'launcher';
}

function Splash() {
  const accent = appAccent('meds', '#0d9488');
  return (
    <div className="relative z-[1] flex min-h-[100dvh] flex-col items-center justify-center gap-5">
      <div
        className="animate-pop flex h-[76px] w-[76px] items-center justify-center rounded-[26px] text-white"
        style={{
          background: `linear-gradient(145deg, ${accent.from}, #4f46e5)`,
          boxShadow: `0 18px 40px ${accent.glow}`,
        }}
      >
        <Icon name="sparkle" size={36} strokeWidth={1.8} />
      </div>
      <div className="flex items-center gap-2.5 text-sm font-semibold" style={{ color: 'var(--app-hint)' }}>
        <Spinner size={16} />
        Lyshka Hub
      </div>
    </div>
  );
}

function AppContent() {
  const { ready, error, user, apps, startAppSlug } = useTelegram();
  const [activeApp, setActiveApp] = useState<PlatformApp | null>(null);
  const [deepLinkHandled, setDeepLinkHandled] = useState(false);
  const variant = backgroundVariant(activeApp);
  const goHome = useCallback(() => setActiveApp(null), []);

  useBackButton(activeApp ? goHome : null);

  useEffect(() => {
    if (variant === 'launcher') {
      delete document.body.dataset.app;
    } else {
      document.body.dataset.app = variant;
    }
    window.scrollTo({ top: 0 });
  }, [variant]);

  useEffect(() => {
    if (!ready || !user || deepLinkHandled || !startAppSlug) {
      return;
    }
    const target = apps.find((app) => app.slug === startAppSlug) ?? null;
    if (target) {
      setActiveApp(target);
    }
    setDeepLinkHandled(true);
  }, [ready, user, apps, startAppSlug, deepLinkHandled]);

  if (!ready) {
    return (
      <>
        <AppBackground variant="launcher" />
        <Splash />
      </>
    );
  }

  if (error || !user) {
    return (
      <>
        <AppBackground variant="launcher" />
        <div className="relative z-[1] mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center px-5">
          <Card className="animate-pop px-6 py-8 text-center">
            <div
              className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-[22px]"
              style={{
                background: 'color-mix(in srgb, var(--app-danger) 12%, transparent)',
                color: 'var(--app-danger)',
              }}
            >
              <Icon name="shield" size={30} />
            </div>
            <h1 className="font-display text-2xl font-semibold">Нет доступа</h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--app-hint)' }}>
              Открой Lyshka Hub через кнопку бота в Telegram.
            </p>
            <p
              className="mt-5 rounded-2xl px-4 py-3 text-left text-[13px] leading-relaxed"
              style={{ background: 'var(--fill-soft)', color: 'var(--app-hint)' }}
            >
              {error ?? 'Нет данных пользователя'}
            </p>
          </Card>
        </div>
      </>
    );
  }

  let screen = <LauncherScreen onOpen={setActiveApp} />;

  if (activeApp?.slug === 'admin') {
    screen = <AdminScreen onBack={goHome} />;
  } else if (activeApp?.slug === 'meds') {
    screen = <MedsApp onBack={goHome} />;
  } else if (activeApp?.slug === 'cats') {
    screen = <CatsApp onBack={goHome} />;
  } else if (activeApp?.slug === 'games') {
    screen = <GamesApp onBack={goHome} />;
  } else if (activeApp?.slug === 'rates') {
    screen = <RatesApp onBack={goHome} />;
  } else if (activeApp?.slug === 'gifts') {
    screen = <GiftsApp onBack={goHome} />;
  } else if (activeApp?.slug === 'debts') {
    screen = <DebtsApp onBack={goHome} />;
  } else if (activeApp?.slug === 'shopping') {
    screen = <ShoppingApp onBack={goHome} />;
  } else if (activeApp) {
    screen = (
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <div
          className="flex h-16 w-16 items-center justify-center rounded-[22px] text-white"
          style={{ background: activeApp.color }}
        >
          <AppIcon slug={activeApp.slug} className="h-9 w-9" />
        </div>
        <p className="font-display text-xl font-semibold">{activeApp.name}</p>
        <p className="text-sm" style={{ color: 'var(--app-hint)' }}>
          Скоро здесь что-то появится.
        </p>
        <button
          type="button"
          onClick={goHome}
          className="btn btn-md btn-secondary"
        >
          К приложениям
        </button>
      </div>
    );
  }

  return (
    <>
      <AppBackground variant={variant} />
      <div key={activeApp?.id ?? 'launcher'} className="animate-fade relative z-[1]">
        {screen}
      </div>
    </>
  );
}

export default function App() {
  return (
    <TelegramProvider>
      <FeedbackProvider>
        <AppContent />
      </FeedbackProvider>
    </TelegramProvider>
  );
}
