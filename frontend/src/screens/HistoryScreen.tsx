import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Intake } from '../api/client';
import { CustomDateField } from '../components/CustomDateField';
import { Sheet, useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingCards,
  Notice,
  Segmented,
  pluralRu,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';
import { formatNumber } from '../lib/format';
import type { MedsData } from './MedsApp';

type Mode = 'active' | 'trash';

function formatTime(value: string) {
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(
    new Date(value),
  );
}

function dayKey(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shiftDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dayKey(date);
}

function formatDayTitle(key: string) {
  if (key === dayKey(new Date())) {
    return 'Сегодня';
  }
  if (key === shiftDays(-1)) {
    return 'Вчера';
  }
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${key}T12:00:00`));
}

function formatShortDate(value: string) {
  const [y, m, d] = value.split('-');
  return `${d}.${m}${y === String(new Date().getFullYear()) ? '' : `.${y.slice(2)}`}`;
}

function periodLabel(from: string, to: string) {
  if (!from && !to) {
    return 'За всё время';
  }
  if (from && to) {
    return from === to ? formatShortDate(from) : `${formatShortDate(from)} – ${formatShortDate(to)}`;
  }
  return from ? `с ${formatShortDate(from)}` : `по ${formatShortDate(to)}`;
}

const presets = [
  { label: 'Сегодня', from: () => shiftDays(0), to: () => shiftDays(0) },
  { label: '7 дней', from: () => shiftDays(-6), to: () => shiftDays(0) },
  { label: '30 дней', from: () => shiftDays(-29), to: () => shiftDays(0) },
  { label: 'Всё время', from: () => '', to: () => '' },
];

function Chip({
  active,
  children,
  onClick,
  icon,
}: {
  active?: boolean;
  children: ReactNode;
  onClick: () => void;
  icon?: 'calendar' | 'chevron-down';
}) {
  const { haptic } = useTelegram();
  return (
    <button
      type="button"
      onClick={() => {
        haptic('selection');
        onClick();
      }}
      className="pressable inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold"
      style={
        active
          ? { background: 'var(--accent)', color: 'var(--accent-contrast)' }
          : {
              background: 'var(--glass-bg)',
              color: 'var(--app-text)',
              boxShadow: 'inset 0 0 0 1px var(--glass-border)',
              backdropFilter: 'blur(16px)',
            }
      }
    >
      {icon === 'calendar' ? <Icon name="calendar" size={15} strokeWidth={2.2} /> : null}
      {children}
      {icon === 'chevron-down' ? <Icon name="chevron-down" size={14} strokeWidth={2.4} /> : null}
    </button>
  );
}

export function HistoryScreen({ meds }: { meds: MedsData }) {
  const { initData } = useTelegram();
  const { toast, confirm } = useFeedback();
  const [items, setItems] = useState<Intake[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [medicationId, setMedicationId] = useState('');
  const [mode, setMode] = useState<Mode>('active');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');

  const medications = meds.data?.medications ?? [];

  const groupedDays = useMemo(() => {
    const map = new Map<string, Intake[]>();
    for (const item of items) {
      const key = dayKey(item.takenAt);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, dayItems]) => ({
      key,
      title: formatDayTitle(key),
      totalMg: dayItems.reduce((sum, item) => sum + item.totalMg, 0),
      items: dayItems.sort((a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime()),
    }));
  }, [items]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.history(initData, {
        from: from || undefined,
        to: to || undefined,
        medicationId: medicationId || undefined,
        onlyDeleted: mode === 'trash' || undefined,
      });
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, [initData, from, to, medicationId, mode]);

  useEffect(() => {
    void load();
  }, [load]);

  async function removeOne(item: Intake) {
    setBusyId(item.id);
    try {
      await api.deleteIntake(initData, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      void meds.reload();
      toast({
        text: 'Запись перемещена в корзину',
        action: {
          label: 'Вернуть',
          onClick: () => {
            void api
              .restoreIntake(initData, item.id)
              .then(() => Promise.all([load(), meds.reload()]))
              .catch((err: Error) => toast({ text: err.message, tone: 'danger' }));
          },
        },
      });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка удаления', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  async function restoreOne(item: Intake) {
    setBusyId(item.id);
    try {
      await api.restoreIntake(initData, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      void meds.reload();
      toast({ text: 'Запись восстановлена', tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка восстановления', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  async function clearPeriod() {
    const ok = await confirm({
      title: 'Удалить записи за период?',
      text: `${periodLabel(from, to)}: ${items.length} ${pluralRu(items.length, 'запись', 'записи', 'записей')}. Их можно будет вернуть из корзины.`,
      confirmLabel: 'В корзину',
      danger: true,
    });
    if (!ok) {
      return;
    }
    setBusyId('bulk');
    try {
      const result = await api.clearHistory(initData, { from: from || undefined, to: to || undefined });
      toast({ text: `В корзину: ${result.deleted}`, tone: 'success' });
      await Promise.all([load(), meds.reload()]);
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка очистки', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  async function purgeDeleted() {
    const ok = await confirm({
      title: 'Очистить корзину?',
      text: 'Все записи из корзины удалятся навсегда. Это действие нельзя отменить.',
      confirmLabel: 'Удалить навсегда',
      danger: true,
    });
    if (!ok) {
      return;
    }
    setBusyId('bulk');
    try {
      const result = await api.purgeDeleted(initData);
      setItems([]);
      toast({ text: `Удалено навсегда: ${result.deleted}`, tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка очистки', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  const hasPeriod = Boolean(from || to);

  return (
    <div className="space-y-4">
      <Segmented
        options={[
          { id: 'active', label: 'Приёмы' },
          { id: 'trash', label: 'Корзина' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip
          active={hasPeriod}
          icon="calendar"
          onClick={() => {
            setDraftFrom(from);
            setDraftTo(to);
            setPeriodOpen(true);
          }}
        >
          {periodLabel(from, to)}
        </Chip>
        <Chip active={!medicationId} onClick={() => setMedicationId('')}>
          Все препараты
        </Chip>
        {medications.map((med) => (
          <Chip
            key={med.id}
            active={medicationId === med.id}
            onClick={() => setMedicationId(medicationId === med.id ? '' : med.id)}
          >
            {med.name}
          </Chip>
        ))}
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      {loading && items.length === 0 ? <LoadingCards count={3} height={120} /> : null}

      {!loading && !error && items.length === 0 ? (
        <EmptyState
          icon={mode === 'trash' ? 'trash' : 'history'}
          title={mode === 'trash' ? 'Корзина пуста' : 'Записей нет'}
          text={
            mode === 'trash'
              ? 'Сюда попадают удалённые приёмы — их можно вернуть.'
              : hasPeriod || medicationId
                ? 'Попробуй изменить период или препарат.'
                : 'Отмечай приёмы на вкладке «Сегодня» — они появятся здесь.'
          }
        />
      ) : null}

      {items.length > 0 ? (
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-[13px] font-semibold" style={{ color: 'var(--app-hint)' }}>
            {items.length} {pluralRu(items.length, 'запись', 'записи', 'записей')}
            {loading ? ' · обновляю…' : ''}
          </p>
          {mode === 'trash' ? (
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              loading={busyId === 'bulk'}
              onClick={() => void purgeDeleted()}
            >
              Очистить корзину
            </Button>
          ) : hasPeriod ? (
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              loading={busyId === 'bulk'}
              onClick={() => void clearPeriod()}
            >
              Удалить за период
            </Button>
          ) : null}
        </div>
      ) : null}

      {groupedDays.length > 0 ? (
        <div className="stagger space-y-4">
          {groupedDays.map((group) => (
            <Card key={group.key} padded={false} className="overflow-hidden">
              <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
                <h2 className="font-display text-[15px] font-semibold first-letter:uppercase">
                  {group.title}
                </h2>
                <span className="tabular text-xs font-semibold" style={{ color: 'var(--app-hint)' }}>
                  {group.items.length} {pluralRu(group.items.length, 'приём', 'приёма', 'приёмов')}
                </span>
              </div>
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 px-4 py-3"
                  style={{ borderTop: '1px solid var(--app-border)' }}
                >
                  <span
                    className="tabular flex h-10 w-14 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {formatTime(item.takenAt)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-[15px] font-semibold">
                      <span className="truncate">{item.medicationName}</span>
                      {item.medicationRemoved ? <Badge tone="neutral">удалён</Badge> : null}
                    </p>
                    <p className="tabular truncate text-[13px]" style={{ color: 'var(--app-hint)' }}>
                      {formatNumber(item.tabletsCount)} шт × {formatNumber(item.mgPerTablet)} мг ·{' '}
                      {formatNumber(item.totalMg)} мг
                    </p>
                  </div>
                  {mode === 'trash' ? (
                    <Button
                      size="sm"
                      variant="tinted"
                      icon="undo"
                      loading={busyId === item.id}
                      onClick={() => void restoreOne(item)}
                    >
                      Вернуть
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      iconOnly
                      icon="trash"
                      loading={busyId === item.id}
                      onClick={() => void removeOne(item)}
                      aria-label="Удалить запись"
                      style={{ color: 'var(--app-hint)' }}
                    />
                  )}
                </div>
              ))}
            </Card>
          ))}
        </div>
      ) : null}

      <Sheet open={periodOpen} onClose={() => setPeriodOpen(false)} title="Период">
        <div className="space-y-4 pb-1">
          <div className="grid grid-cols-2 gap-2">
            {presets.map((preset) => {
              const active = draftFrom === preset.from() && draftTo === preset.to();
              return (
                <Button
                  key={preset.label}
                  variant={active ? 'tinted' : 'secondary'}
                  haptic="selection"
                  onClick={() => {
                    setDraftFrom(preset.from());
                    setDraftTo(preset.to());
                  }}
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <CustomDateField label="С" value={draftFrom} onChange={setDraftFrom} />
            <CustomDateField label="По" value={draftTo} onChange={setDraftTo} />
          </div>
          <Button
            size="lg"
            block
            icon="check"
            onClick={() => {
              setFrom(draftFrom);
              setTo(draftTo);
              setPeriodOpen(false);
            }}
          >
            Показать
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
