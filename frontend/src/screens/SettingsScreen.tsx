import { useEffect, useState } from 'react';
import { api, type Medication } from '../api/client';
import { Sheet, useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  LoadingCards,
  SectionHeader,
  Stepper,
  TextArea,
  TextField,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';
import { formatDose, formatInterval, formatNumber } from '../lib/format';
import type { MedsData } from './MedsApp';

type FormState = {
  name: string;
  tabletsCount: string;
  mgPerTablet: string;
  intervalDays: string;
  instructions: string;
};

const emptyForm: FormState = {
  name: '',
  tabletsCount: '1',
  mgPerTablet: '',
  intervalDays: '1',
  instructions: '',
};

type EditorState = { mode: 'create' } | { mode: 'edit'; med: Medication } | null;

function parseNumber(value: string) {
  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) ? parsed : NaN;
}

function validate(form: FormState): string | null {
  if (!form.name.trim()) {
    return 'Укажи название препарата';
  }
  const tablets = parseNumber(form.tabletsCount);
  if (!(tablets >= 0.1)) {
    return 'Количество таблеток должно быть больше нуля';
  }
  const mg = parseNumber(form.mgPerTablet);
  if (!(mg >= 0.1)) {
    return 'Укажи дозировку одной таблетки в мг';
  }
  const days = parseNumber(form.intervalDays);
  if (!Number.isInteger(days) || days < 1 || days > 60) {
    return 'Интервал — целое число от 1 до 60 дней';
  }
  return null;
}

export function SettingsScreen({ meds, createRequest }: { meds: MedsData; createRequest: number }) {
  const { initData } = useTelegram();
  const { toast, confirm } = useFeedback();
  const { data, setData, reload } = meds;
  const [editor, setEditor] = useState<EditorState>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (createRequest > 0) {
      setForm(emptyForm);
      setEditor({ mode: 'create' });
    }
  }, [createRequest]);

  function replaceMed(updated: Medication) {
    setData((prev) => ({
      ...prev,
      medications: prev.medications.map((m) => (m.id === updated.id ? updated : m)),
    }));
  }

  function openCreate() {
    setForm({ ...emptyForm, intervalDays: String(data?.settings?.defaultInterval ?? 1) });
    setEditor({ mode: 'create' });
  }

  function openEdit(med: Medication) {
    setForm({
      name: med.name,
      tabletsCount: String(med.tabletsCount),
      mgPerTablet: String(med.mgPerTablet),
      intervalDays: String(med.intervalDays),
      instructions: med.instructions ?? '',
    });
    setEditor({ mode: 'edit', med });
  }

  async function save() {
    const problem = validate(form);
    if (problem) {
      toast({ text: problem, tone: 'danger' });
      return;
    }
    const payload = {
      name: form.name.trim(),
      tabletsCount: parseNumber(form.tabletsCount),
      mgPerTablet: parseNumber(form.mgPerTablet),
      intervalDays: parseNumber(form.intervalDays),
      instructions: form.instructions.trim(),
    };
    setBusy('save');
    try {
      if (editor?.mode === 'create') {
        const created = await api.createMed(initData, payload);
        setData((prev) => ({ ...prev, medications: [...prev.medications, created] }));
        toast({ text: `${created.name} добавлен`, tone: 'success' });
      } else if (editor?.mode === 'edit') {
        const updated = await api.updateMed(initData, editor.med.id, payload);
        replaceMed(updated);
        toast({ text: 'Изменения сохранены', tone: 'success' });
      }
      setEditor(null);
      void reload();
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка сохранения', tone: 'danger' });
    } finally {
      setBusy(null);
    }
  }

  async function toggleActive(med: Medication) {
    setBusy(`active:${med.id}`);
    try {
      const updated = await api.updateMed(initData, med.id, { active: !med.active });
      replaceMed(updated);
      if (editor?.mode === 'edit' && editor.med.id === med.id) {
        setEditor({ mode: 'edit', med: updated });
      }
      toast(updated.active ? `${med.name}: напоминания возобновлены` : `${med.name} на паузе`);
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
    } finally {
      setBusy(null);
    }
  }

  async function remove(med: Medication) {
    const ok = await confirm({
      title: `Удалить «${med.name}»?`,
      text: 'Препарат пропадёт из списка и напоминаний. История приёмов сохранится.',
      confirmLabel: 'Удалить препарат',
      danger: true,
    });
    if (!ok) {
      return;
    }
    setBusy(`delete:${med.id}`);
    try {
      await api.deleteMed(initData, med.id);
      setData((prev) => {
        const medications = prev.medications.filter((m) => m.id !== med.id);
        return { ...prev, medications, dueCount: medications.filter((m) => m.isDue).length };
      });
      setEditor(null);
      toast({ text: `${med.name} удалён`, tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка удаления', tone: 'danger' });
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return <LoadingCards count={3} height={92} />;
  }

  const active = data.medications.filter((m) => m.active);
  const paused = data.medications.filter((m) => !m.active);

  return (
    <div className="space-y-6">
      <Button size="lg" block icon="plus" onClick={openCreate}>
        Добавить препарат
      </Button>

      {data.medications.length === 0 ? (
        <EmptyState
          icon="pill"
          title="Препаратов пока нет"
          text="Укажи название, сколько таблеток и через сколько дней принимать."
        />
      ) : null}

      {active.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="Активные" count={active.length} />
          <div className="stagger space-y-3">
            {active.map((med) => (
              <MedRow
                key={med.id}
                med={med}
                onEdit={() => openEdit(med)}
                onDelete={() => void remove(med)}
                deleting={busy === `delete:${med.id}`}
              />
            ))}
          </div>
        </section>
      ) : null}

      {paused.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader title="На паузе" count={paused.length} />
          <div className="stagger space-y-3">
            {paused.map((med) => (
              <MedRow
                key={med.id}
                med={med}
                onEdit={() => openEdit(med)}
                onDelete={() => void remove(med)}
                onResume={() => void toggleActive(med)}
                deleting={busy === `delete:${med.id}`}
              />
            ))}
          </div>
        </section>
      ) : null}

      <ReminderCard meds={meds} />

      <Sheet
        open={editor !== null}
        onClose={() => setEditor(null)}
        title={editor?.mode === 'edit' ? 'Редактирование' : 'Новый препарат'}
      >
        <div className="space-y-4 pb-1">
          <TextField
            label="Название"
            value={form.name}
            placeholder="Например, Витамин D"
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Stepper
              label="Таблеток за приём"
              value={form.tabletsCount}
              onChange={(v) => setForm((f) => ({ ...f, tabletsCount: v }))}
              min={0.5}
              step={0.5}
              suffix="шт"
            />
            <Stepper
              label="Принимать раз в"
              value={form.intervalDays}
              onChange={(v) => setForm((f) => ({ ...f, intervalDays: v }))}
              min={1}
              max={60}
              suffix="дн"
            />
          </div>
          <TextField
            label="Дозировка одной таблетки"
            value={form.mgPerTablet}
            inputMode="decimal"
            placeholder="250"
            suffix="мг"
            onChange={(e) => setForm((f) => ({ ...f, mgPerTablet: e.target.value }))}
            hint={
              parseNumber(form.tabletsCount) > 0 && parseNumber(form.mgPerTablet) > 0
                ? `За приём: ${formatNumber(parseNumber(form.tabletsCount) * parseNumber(form.mgPerTablet))} мг`
                : undefined
            }
          />
          <TextArea
            label="Как принимать"
            value={form.instructions}
            placeholder="После еды, запивать водой…"
            onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
          />
          <Button size="lg" block icon="check" loading={busy === 'save'} onClick={() => void save()}>
            {editor?.mode === 'edit' ? 'Сохранить' : 'Добавить'}
          </Button>

          {editor?.mode === 'edit' ? (
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                icon={editor.med.active ? 'pause' : 'play'}
                loading={busy === `active:${editor.med.id}`}
                onClick={() => void toggleActive(editor.med)}
              >
                {editor.med.active ? 'Пауза' : 'Возобновить'}
              </Button>
              <Button
                variant="danger"
                icon="trash"
                loading={busy === `delete:${editor.med.id}`}
                onClick={() => void remove(editor.med)}
              >
                Удалить
              </Button>
            </div>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}

function MedRow({
  med,
  onEdit,
  onDelete,
  onResume,
  deleting,
}: {
  med: Medication;
  onEdit: () => void;
  onDelete: () => void;
  onResume?: () => void;
  deleting: boolean;
}) {
  return (
    <Card as="article" className="p-0" padded={false}>
      <div className="flex items-center gap-3 p-4" style={{ opacity: med.active ? 1 : 0.75 }}>
        <button
          type="button"
          onClick={onEdit}
          className="pressable flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px]"
            style={{
              background: med.active
                ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                : 'var(--fill-medium)',
              color: med.active ? 'var(--accent)' : 'var(--app-hint)',
            }}
          >
            <Icon name={med.active ? 'pill' : 'pause'} size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="font-display truncate text-[1.05rem] font-semibold">{med.name}</span>
              {!med.active ? <Badge tone="warning">пауза</Badge> : null}
            </span>
            <span className="tabular mt-0.5 block truncate text-[13px]" style={{ color: 'var(--app-hint)' }}>
              {formatDose(med)} · {formatInterval(med.intervalDays)}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {onResume ? (
            <Button size="sm" variant="tinted" iconOnly icon="play" onClick={onResume} aria-label="Возобновить" />
          ) : (
            <Button size="sm" variant="secondary" iconOnly icon="edit" onClick={onEdit} aria-label="Изменить" />
          )}
          <Button
            size="sm"
            variant="danger"
            iconOnly
            icon="trash"
            loading={deleting}
            onClick={onDelete}
            aria-label="Удалить"
          />
        </div>
      </div>
      {med.instructions ? (
        <div
          className="flex items-start gap-2.5 px-4 py-3 text-[13px] leading-relaxed"
          style={{ borderTop: '1px solid var(--app-border)', color: 'var(--app-hint)' }}
        >
          <Icon name="info" size={16} className="mt-[3px]" />
          <span className="line-clamp-3 whitespace-pre-wrap">{med.instructions}</span>
        </div>
      ) : null}
    </Card>
  );
}

function ReminderCard({ meds }: { meds: MedsData }) {
  const { initData } = useTelegram();
  const { toast } = useFeedback();
  const settings = meds.data?.settings;
  const current = settings
    ? `${String(settings.reminderHour).padStart(2, '0')}:${String(settings.reminderMinute).padStart(2, '0')}`
    : '12:00';
  const [time, setTime] = useState(current);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTime(current);
  }, [current]);

  async function save() {
    const [h, m] = time.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) {
      toast({ text: 'Некорректное время', tone: 'danger' });
      return;
    }
    if (h < 12) {
      toast({ text: 'Напоминания можно ставить не раньше 12:00', tone: 'danger' });
      setTime(current);
      return;
    }
    setBusy(true);
    try {
      const next = await api.updateSettings(initData, { reminderHour: h, reminderMinute: m });
      meds.setData((prev) => ({ ...prev, settings: next }));
      toast({ text: `Напомню в ${time}`, tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3">
      <SectionHeader title="Напоминания" />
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
            <p className="text-[15px] font-semibold">Время напоминания</p>
            <p className="text-[13px]" style={{ color: 'var(--app-hint)' }}>
              Бот пишет, если препарат ещё не принят
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <FieldLabel>Начиная с (не раньше 12:00)</FieldLabel>
            <input
              type="time"
              min="12:00"
              max="23:59"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="field-input tabular h-12 rounded-2xl px-3.5 text-[15px] font-semibold"
            />
          </label>
          <Button
            size="md"
            className="h-12"
            disabled={time === current}
            loading={busy}
            onClick={() => void save()}
          >
            Сохранить
          </Button>
        </div>
      </Card>
    </section>
  );
}
