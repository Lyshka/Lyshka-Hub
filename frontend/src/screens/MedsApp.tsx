import { useCallback, useEffect, useState } from 'react';
import { api, type Overview } from '../api/client';
import { AppIconTile } from '../components/AppIcon';
import { Shell, type ShellTab } from '../components/Shell';
import { PageHeader } from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';
import { HistoryScreen } from './HistoryScreen';
import { HomeScreen } from './HomeScreen';
import { SettingsScreen } from './SettingsScreen';

type Tab = 'home' | 'history' | 'settings';

type MedsAppProps = {
  onBack: () => void;
};

export type MedsData = {
  data: Overview | null;
  error: string | null;
  reload: () => Promise<void>;
  setData: (update: (prev: Overview) => Overview) => void;
};

function useMedsData(): MedsData {
  const { initData, user } = useTelegram();
  const [data, setRaw] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const overview = await api.overview(initData);
      if (user?.id != null && overview.ownerUserId !== user.id) {
        setError('Ошибка сессии: данные другого пользователя');
        setRaw(null);
        return;
      }
      setRaw(overview);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить данные');
    }
  }, [initData, user?.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setData = useCallback((update: (prev: Overview) => Overview) => {
    setRaw((prev) => (prev ? update(prev) : prev));
  }, []);

  return { data, error, reload, setData };
}

export function MedsApp({ onBack }: MedsAppProps) {
  const [tab, setTab] = useState<Tab>('home');
  const [createRequest, setCreateRequest] = useState(0);
  const meds = useMedsData();
  const due = meds.data?.medications.filter((m) => m.active && m.isDue).length ?? 0;

  const tabs: ShellTab<Tab>[] = [
    { id: 'home', label: 'Сегодня', icon: 'pill', badge: due || undefined },
    { id: 'history', label: 'История', icon: 'history' },
    { id: 'settings', label: 'Препараты', icon: 'sliders' },
  ];

  return (
    <div className="mx-auto w-full max-w-md">
      <PageHeader
        onBack={onBack}
        icon={<AppIconTile slug="meds" />}
        eyebrow="Lyshka Hub"
        title="Таблетки"
      />
      <Shell tab={tab} onTabChange={setTab} tabs={tabs}>
        {tab === 'home' ? (
          <HomeScreen
            meds={meds}
            onAddFirst={() => {
              setTab('settings');
              setCreateRequest((n) => n + 1);
            }}
          />
        ) : null}
        {tab === 'history' ? <HistoryScreen meds={meds} /> : null}
        {tab === 'settings' ? <SettingsScreen meds={meds} createRequest={createRequest} /> : null}
      </Shell>
    </div>
  );
}
