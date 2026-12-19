import { useState } from 'react';
import { api, type Medication } from '../api/client';
import { useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingCards,
  Notice,
  SectionHeader,
  Skeleton,
  Switch,
  pluralRu,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';
import { formatDose, formatInterval, formatNumber } from '../lib/format';
import type { MedsData } from './MedsApp';

function isSameLocalDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatLastTaken(value: string | null) {
  if (!value) {
    return 'ещё не принимался';
  }
  const date = new Date(value);
  const now = new Date();
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (isSameLocalDay(date, now)) {
    return `сегодня в ${time}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameLocalDay(date, yesterday)) {
    return `вчера в ${time}`;
  }
  return `${date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })} в ${time}`;
}

function formatNextDue(med: Medication) {
  if (med.isDue || med.daysUntilDue <= 0) {
    return 'сегодня';
  }
  if (med.daysUntilDue === 1) {
    return 'завтра';
  }
  return `через ${med.daysUntilDue} ${pluralRu(med.daysUntilDue, 'день', 'дня', 'дней')}`;
}

function takenToday(med: Medication) {
  return med.lastTakenAt ? isSameLocalDay(new Date(med.lastTakenAt), new Date()) : false;
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const size = 92;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total === 0 ? 1 : done / total;
  const complete = total > 0 && done >= total;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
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
          stroke={complete ? 'var(--app-success)' : 'var(--accent)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          style={{ transition: 'stroke-dashoffset 0.8s var(--ease-spring), stroke 0.3s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {complete ? (
          <span className="check-draw" style={{ color: 'var(--app-success)' }}>
            <Icon name="check" size={34} strokeWidth={2.6} />
          </span>
        ) : (
          <>
            <span className="font-display tabular text-[1.6rem] leading-none font-semibold">
              {done}
              <span className="text-base" style={{ color: 'var(--app-hint)' }}>
                /{total}
              </span>
            </span>
            <span className="mt-1 text-[10px] font-bold tracking-wider uppercase" style={{ color: 'var(--app-hint)' }}>
              принято
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export function HomeScreen({ meds, onAddFirst }: { meds: MedsData; onAddFirst: () => void }) {
  const { initData, haptic, user } = useTelegram();
  const { toast } = useFeedback();
  const { data, error, reload, setData } = meds;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [muteBusy, setMuteBusy] = useState(false);

  async function takeOne(med: Medication) {
    setBusyId(med.id);
    haptic('medium');
    try {
      const result = await api.take(initData, med.id);
      setData((prev) => ({
        ...prev,
        medications: result.medications,
        dueCount: result.medications.filter((m) => m.isDue).length,
      }));
      toast({
        text: `${med.name} — приём отмечен`,
        tone: 'success',
        action: {
          label: 'Отменить',
          onClick: () => {
            void api
              .deleteIntake(initData, result.intake.id)
              .then(() => reload())
              .then(() => toast('Отметка отменена'))
              .catch((err: Error) => toast({ text: err.message, tone: 'danger' }));
          },
        },
      });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Не удалось отметить', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleMute(next: boolean) {
    setMuteBusy(true);
    try {
      const result = next ? await api.muteToday(initData) : await api.unmute(initData);
      setData((prev) => ({
        ...prev,
        settings: prev.settings
          ? {
              ...prev.settings,
              notificationsMutedUntil: result.notificationsMutedUntil,
              mutedToday: result.mutedToday,
            }
          : prev.settings,
      }));
      toast(next ? 'Напоминания выключены до полуночи' : 'Напоминания снова включены');
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
    } finally {
      setMuteBusy(false);
    }
  }

  if (error && !data) {
    return (
      <Notice tone="danger">
        {error}
        <div className="mt-3">
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => void reload()}>
            Повторить
          </Button>
        </div>
      </Notice>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-[148px] rounded-[28px]" />
        <LoadingCards count={2} height={120} />
      </div>
    );
  }

  const active = data.medications.filter((m) => m.active);
  const due = active.filter((m) => m.isDue);
  const later = active.filter((m) => !m.isDue);
  const doneToday = active.filter((m) => !m.isDue && takenToday(m)).length;
  const todayTotal = doneToday + due.length;
  const mutedToday = Boolean(data.settings?.mutedToday);
  const today = new Date().toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const reminder = data.settings
    ? `${String(data.settings.reminderHour).padStart(2, '0')}:${String(data.settings.reminderMinute).padStart(2, '0')}`
    : '12:00';

  if (active.length === 0) {
    return (
      <EmptyState
        icon="pill"
        title={data.medications.length > 0 ? 'Все препараты на паузе' : 'Пока пусто'}
        text={
          data.medications.length > 0
            ? 'Возобнови нужный препарат во вкладке «Препараты», и он появится здесь.'
            : 'Добавь препарат с дозировкой и интервалом — я напомню, когда пора принять.'
        }
        action={
          <Button icon={data.medications.length > 0 ? 'sliders' : 'plus'} onClick={onAddFirst}>
            {data.medications.length > 0 ? 'К препаратам' : 'Добавить препарат'}
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-5">
        <div
          className="pointer-events-none absolute -top-16 -right-12 h-44 w-44 rounded-full blur-3xl"
          style={{ background: 'color-mix(in srgb, var(--accent) 28%, transparent)' }}
        />
        <div className="relative flex items-center gap-5">
          <ProgressRing done={doneToday} total={todayTotal} />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold capitalize" style={{ color: 'var(--app-hint)' }}>
              {today}
            </p>
            <h2 className="font-display mt-1 text-[1.35rem] leading-tight font-semibold">
              {due.length > 0
                ? `Осталось принять: ${due.length}`
                : todayTotal > 0
                  ? 'На сегодня всё!'
                  : `Привет, ${user?.firstName ?? 'друг'}`}
            </h2>
            <p className="mt-1 text-[13px] leading-snug" style={{ color: 'var(--app-hint)' }}>
              {due.length > 0
                ? 'Отметь приём, как только выпьешь'
                : todayTotal > 0
                  ? 'Отличная работа, так держать'
                  : 'Сегодня приёмов по расписанию нет'}
            </p>
          </div>
        </div>
        <div
          className="relative mt-5 flex items-center gap-3 rounded-[18px] px-3.5 py-3"
          style={{ background: 'var(--fill-soft)' }}
        >
          <span style={{ color: mutedToday ? 'var(--app-warning)' : 'var(--accent)' }}>
            <Icon name={mutedToday ? 'bell-off' : 'bell'} size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Не беспокоить сегодня</p>
            <p className="text-xs" style={{ color: 'var(--app-hint)' }}>
              {mutedToday ? 'Напоминания выключены до 00:00' : `Напоминания с ${reminder}`}
            </p>
          </div>
          <Switch
            checked={mutedToday}
            disabled={muteBusy}
            onChange={(value) => void toggleMute(value)}
            label="Не беспокоить сегодня"
          />
        </div>
      </Card>

      {due.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="К приёму" count={due.length} />
          <div className="stagger space-y-3">
            {due.map((med) => (
              <DueCard
                key={med.id}
                med={med}
                busy={busyId === med.id}
                onTake={() => void takeOne(med)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {later.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Дальше по графику" />
          <Card padded={false} className="stagger overflow-hidden">
            {later.map((med, index) => (
              <LaterRow
                key={med.id}
                med={med}
                first={index === 0}
                busy={busyId === med.id}
                onTake={() => void takeOne(med)}
              />
            ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}

function DueCard({
  med,
  busy,
  onTake,
}: {
  med: Medication;
  busy: boolean;
  onTake: () => void;
}) {
  return (
    <Card as="article" className="p-4">
      <div className="flex items-start gap-3.5">
        <span
          className="pulse-ring flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
          style={{
            background: 'linear-gradient(145deg, color-mix(in srgb, var(--accent) 22%, transparent), color-mix(in srgb, var(--accent) 8%, transparent))',
            color: 'var(--accent)',
          }}
        >
          <Icon name="pill" size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg leading-tight font-semibold">{med.name}</h3>
          <p className="tabular mt-1 text-sm" style={{ color: 'var(--app-hint)' }}>
            {formatDose(med)}
            {med.tabletsCount !== 1 ? ` · ${formatNumber(med.totalMg)} мг` : ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge>{formatInterval(med.intervalDays)}</Badge>
            <Badge tone="neutral">
              <Icon name="clock" size={12} strokeWidth={2.4} />
              {formatLastTaken(med.lastTakenAt)}
            </Badge>
          </div>
        </div>
      </div>
      {med.instructions ? (
        <p
          className="mt-3 flex gap-2 rounded-2xl px-3 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap"
          style={{ background: 'var(--fill-soft)', color: 'var(--app-hint)' }}
        >
          <Icon name="info" size={16} className="mt-0.5" />
          <span>{med.instructions}</span>
        </p>
      ) : null}
      <Button
        className="mt-3.5"
        size="lg"
        block
        icon="check"
        loading={busy}
        haptic={false}
        onClick={onTake}
      >
        Принял
      </Button>
    </Card>
  );
}

function LaterRow({
  med,
  first,
  busy,
  onTake,
}: {
  med: Medication;
  first: boolean;
  busy: boolean;
  onTake: () => void;
}) {
  const done = takenToday(med);
  return (
    <div
      className="flex items-center gap-3 px-4 py-3.5"
      style={first ? undefined : { borderTop: '1px solid var(--app-border)' }}
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px]"
        style={{
          background: done
            ? 'color-mix(in srgb, var(--app-success) 14%, transparent)'
            : 'var(--fill-soft)',
          color: done ? 'var(--app-success)' : 'var(--app-hint)',
        }}
      >
        <Icon name={done ? 'check' : 'pill'} size={20} strokeWidth={done ? 2.4 : 1.9} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{med.name}</p>
        <p className="tabular truncate text-[13px]" style={{ color: 'var(--app-hint)' }}>
          {done ? `принято ${formatLastTaken(med.lastTakenAt)}` : formatDose(med)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Badge tone={done ? 'success' : 'accent'}>{formatNextDue(med)}</Badge>
        <button
          type="button"
          disabled={busy}
          onClick={onTake}
          className="pressable text-[12px] font-semibold disabled:opacity-50"
          style={{ color: 'var(--app-hint)' }}
        >
          {busy ? 'Отмечаю…' : 'Принять досрочно'}
        </button>
      </div>
    </div>
  );
}
