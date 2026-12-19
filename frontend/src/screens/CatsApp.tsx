import { useCallback, useEffect, useState } from 'react';
import { api, type CatFeed, type CatPost } from '../api/client';
import { AppIconTile } from '../components/AppIcon';
import { DayRangeFilter } from '../components/DayRangeFilter';
import { Sheet, useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { Shell, type ShellTab } from '../components/Shell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Notice,
  PageHeader,
  SectionHeader,
  Skeleton,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type CatsAppProps = {
  onBack: () => void;
};

type Tab = 'home' | 'history';

const catsTabs: ShellTab<Tab>[] = [
  { id: 'home', label: 'Сегодня', icon: 'heart' },
  { id: 'history', label: 'Галерея', icon: 'image' },
];

function formatDate(value: string, withYear = true) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

function formatTime(hour: number, minute: number) {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function CatImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={`relative overflow-hidden ${className ?? ''}`}>
      {!loaded ? <Skeleton className="absolute inset-0 rounded-none" /> : null}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        className="h-full w-full object-cover transition-opacity duration-500"
        style={{ opacity: loaded ? 1 : 0 }}
      />
    </div>
  );
}

export function CatsApp({ onBack }: CatsAppProps) {
  const { initData, isAdmin } = useTelegram();
  const { toast } = useFeedback();
  const [feed, setFeed] = useState<CatFeed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [appliedFrom, setAppliedFrom] = useState('');
  const [appliedTo, setAppliedTo] = useState('');
  const [timeValue, setTimeValue] = useState('06:00');
  const [timeBusy, setTimeBusy] = useState(false);
  const [opened, setOpened] = useState<CatPost | null>(null);

  const loadFeed = useCallback(
    async (filters?: { from?: string; to?: string }) => {
      setError(null);
      const data = await api.catsFeed(initData, filters);
      setFeed(data);
      setTimeValue(formatTime(data.settings.reminderHour, data.settings.reminderMinute));
      return data;
    },
    [initData],
  );

  useEffect(() => {
    let alive = true;
    loadFeed().catch((err: Error) => {
      if (alive) {
        setError(err.message);
      }
    });
    return () => {
      alive = false;
    };
  }, [loadFeed]);

  useEffect(() => {
    if (tab !== 'history') {
      return;
    }
    let alive = true;
    loadFeed({
      from: appliedFrom || undefined,
      to: appliedTo || undefined,
    }).catch((err: Error) => {
      if (alive) {
        setError(err.message);
      }
    });
    return () => {
      alive = false;
    };
  }, [tab, appliedFrom, appliedTo, loadFeed]);

  async function saveTime() {
    const [hourPart, minutePart] = timeValue.split(':');
    const hour = Number(hourPart);
    const minute = Number(minutePart);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
      toast({ text: 'Некорректное время', tone: 'danger' });
      return;
    }

    setTimeBusy(true);
    try {
      const settings = await api.catsTime(initData, { hour, minute });
      setFeed((prev) => (prev ? { ...prev, settings } : prev));
      setTimeValue(formatTime(settings.reminderHour, settings.reminderMinute));
      toast({ text: `Котик придёт в ${formatTime(settings.reminderHour, settings.reminderMinute)}`, tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка сохранения', tone: 'danger' });
    } finally {
      setTimeBusy(false);
    }
  }

  const header = (
    <PageHeader
      onBack={onBack}
      icon={<AppIconTile slug="cats" />}
      eyebrow="Котик дня"
      title="Котики"
      subtitle={
        feed
          ? `Каждый день в ${formatTime(feed.settings.reminderHour, feed.settings.reminderMinute)}`
          : undefined
      }
    />
  );

  if (error && !feed) {
    return (
      <div className="mx-auto max-w-md">
        {header}
        <div className="px-4 pt-5">
          <Notice tone="danger">{error}</Notice>
        </div>
      </div>
    );
  }

  if (!feed) {
    return (
      <div className="mx-auto max-w-md">
        {header}
        <div className="px-4 pt-5">
          <Skeleton className="aspect-[4/5] w-full rounded-[32px]" />
        </div>
      </div>
    );
  }

  const savedTime = formatTime(feed.settings.reminderHour, feed.settings.reminderMinute);
  const historyItems = feed.history.filter((item) => item.id !== feed.today.id);

  return (
    <div className="relative mx-auto w-full max-w-md">
      {header}

      <Shell tab={tab} onTabChange={setTab} tabs={catsTabs}>
        {tab === 'home' ? (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => setOpened(feed.today)}
              className="pressable block w-full overflow-hidden rounded-[32px] text-left"
              style={{ boxShadow: '0 28px 60px -24px rgba(194, 65, 12, 0.45)' }}
            >
              <div className="relative aspect-[4/5]">
                <CatImage src={feed.today.imageUrl} alt="Котик дня" className="absolute inset-0" />
                <div className="absolute top-4 left-4">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold tracking-wider text-white uppercase"
                    style={{ background: 'rgba(0,0,0,0.32)', backdropFilter: 'blur(14px)' }}
                  >
                    <Icon name="sparkle" size={13} strokeWidth={2.2} />
                    {formatDate(feed.today.deliveryDate, false)}
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-5 pt-28 pb-5">
                  <p className="font-display text-[1.3rem] leading-snug font-semibold text-white">
                    {feed.today.text}
                  </p>
                </div>
              </div>
            </button>

            <section className="space-y-3">
              <SectionHeader title="Уведомление" />
              <Card>
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px]"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Icon name="bell" size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">Когда присылать котика</p>
                    <p className="text-[13px]" style={{ color: 'var(--app-hint)' }}>
                      {isAdmin
                        ? 'Админ может менять время без ограничений'
                        : feed.settings.canChangeTime
                          ? 'Можно изменить один раз в день'
                          : 'Сегодня уже меняли — снова после 00:00'}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-end gap-2">
                  <label className="min-w-0 flex-1">
                    <FieldLabel>Время</FieldLabel>
                    <input
                      type="time"
                      value={timeValue}
                      disabled={!feed.settings.canChangeTime || timeBusy}
                      onChange={(e) => setTimeValue(e.target.value)}
                      className="field-input tabular h-12 rounded-2xl px-3.5 text-[15px] font-semibold"
                    />
                  </label>
                  <Button
                    className="h-12"
                    disabled={!feed.settings.canChangeTime || timeValue === savedTime}
                    loading={timeBusy}
                    onClick={() => void saveTime()}
                  >
                    Сохранить
                  </Button>
                </div>
              </Card>
            </section>
          </div>
        ) : null}

        {tab === 'history' ? (
          <div className="space-y-4">
            <DayRangeFilter
              from={from}
              to={to}
              onFromChange={setFrom}
              onToChange={setTo}
              onApply={() => {
                setAppliedFrom(from);
                setAppliedTo(to);
              }}
              onReset={() => {
                setFrom('');
                setTo('');
                setAppliedFrom('');
                setAppliedTo('');
              }}
            />

            {historyItems.length === 0 ? (
              <EmptyState
                icon="image"
                title="Здесь пока пусто"
                text="Каждый день сюда добавляется новый котик."
              />
            ) : (
              <div className="stagger grid grid-cols-2 gap-3">
                {historyItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOpened(item)}
                    className="pressable glass overflow-hidden rounded-[22px] text-left"
                  >
                    <CatImage src={item.imageUrl} alt="" className="aspect-square" />
                    <div className="px-3 pt-2 pb-3">
                      <p className="text-[11px] font-bold" style={{ color: 'var(--accent)' }}>
                        {formatDate(item.deliveryDate, false)}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug">{item.text}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Shell>

      <Sheet open={opened !== null} onClose={() => setOpened(null)}>
        {opened ? (
          <div className="space-y-4 pb-1">
            <CatImage src={opened.imageUrl} alt="Котик" className="max-h-[60dvh] w-full rounded-[24px]" />
            <div className="px-1">
              <Badge>{formatDate(opened.deliveryDate)}</Badge>
              <p className="font-display mt-3 text-lg leading-snug font-semibold">{opened.text}</p>
            </div>
            <Button size="lg" variant="secondary" block onClick={() => setOpened(null)}>
              Закрыть
            </Button>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
