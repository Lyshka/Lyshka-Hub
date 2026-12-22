import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  api,
  type GiftIdea,
  type GiftPerson,
  type GiftPersonInput,
  type GiftsOverview,
  type GiftStatus,
} from '../api/client';
import { AppIconTile, appAccent } from '../components/AppIcon';
import { Sheet, useFeedback } from '../components/feedback';
import { Icon, type IconName } from '../components/Icon';
import { Shell, type ShellTab } from '../components/Shell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  LoadingCards,
  Notice,
  PageHeader,
  SectionHeader,
  Segmented,
  TextArea,
  TextField,
  pluralRu,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type GiftsAppProps = {
  onBack: () => void;
};

type Tab = 'people' | 'shopping';

type SheetState =
  | { kind: 'person'; id: string }
  | { kind: 'personForm'; person: GiftPerson | null }
  | { kind: 'ideaForm'; personId: string; idea: GiftIdea | null }
  | null;

const MONTHS_GEN = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MONTHS_NOM = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const EMOJIS = ['🎁', '👩', '👨', '👵', '👴', '👧', '👦', '👶', '💑', '❤️', '🧑‍💻', '🐱', '🎂', '🎄', '⭐', '🌸'];

const RELATIONS = ['Мама', 'Папа', 'Сестра', 'Брат', 'Друг', 'Подруга', 'Партнёр', 'Коллега'];

const OCCASIONS: { label: string; month?: number; day?: number }[] = [
  { label: 'День рождения' },
  { label: 'Новый год', month: 12, day: 31 },
  { label: 'Годовщина' },
  { label: '8 Марта', month: 3, day: 8 },
  { label: '23 Февраля', month: 2, day: 23 },
  { label: '14 Февраля', month: 2, day: 14 },
];

const STATUS_META: Record<GiftStatus, { label: string; icon: IconName; color: string }> = {
  idea: { label: 'Идея', icon: 'sparkle', color: 'var(--app-hint)' },
  bought: { label: 'Куплено', icon: 'package', color: 'var(--accent)' },
  given: { label: 'Подарено', icon: 'gift', color: 'var(--app-success)' },
};

const NEXT_STATUS: Record<GiftStatus, GiftStatus> = {
  idea: 'bought',
  bought: 'given',
  given: 'idea',
};

function formatDayMonth(month: number | null, day: number | null) {
  if (!month || !day) {
    return null;
  }
  return `${day} ${MONTHS_GEN[month - 1]}`;
}

function countdownLabel(days: number) {
  if (days === 0) {
    return 'Сегодня';
  }
  if (days === 1) {
    return 'Завтра';
  }
  return `через ${days} ${pluralRu(days, 'день', 'дня', 'дней')}`;
}

function countdownTone(days: number | null): 'danger' | 'warning' | 'accent' | 'neutral' {
  if (days == null) {
    return 'neutral';
  }
  if (days <= 3) {
    return 'danger';
  }
  if (days <= 14) {
    return 'warning';
  }
  return 'accent';
}

function formatGivenDate(iso: string) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatMoney(value: number) {
  return value.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
}

function parseMoney(value: string): number | null | 'bad' {
  const trimmed = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!trimmed) {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return 'bad';
  }
  return Math.round(num * 100) / 100;
}

function linkHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function normalizeUrl(url: string) {
  const trimmed = url.trim();
  if (!trimmed) {
    return '';
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Что-то пошло не так';
}

/* ───────────────────────── Мелкие компоненты ───────────────────────── */

function PersonAvatar({ emoji, size = 48 }: { emoji: string; size?: number }) {
  return (
    <span
      className="relative flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.36),
        background:
          'linear-gradient(150deg, color-mix(in srgb, var(--accent) 20%, transparent), color-mix(in srgb, #f59e0b 14%, transparent))',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--accent) 16%, transparent)',
        fontSize: Math.round(size * 0.5),
        lineHeight: 1,
      }}
    >
      {emoji || '🎁'}
    </span>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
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
      className="pressable rounded-full px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors"
      style={{
        background: active
          ? 'color-mix(in srgb, var(--accent) 16%, transparent)'
          : 'var(--fill-soft)',
        color: active ? 'var(--accent)' : 'var(--app-text)',
        boxShadow: active
          ? 'inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 45%, transparent)'
          : 'inset 0 0 0 1px var(--glass-edge)',
      }}
    >
      {children}
    </button>
  );
}

function StatusButton({
  status,
  onClick,
  disabled,
}: {
  status: GiftStatus;
  onClick: () => void;
  disabled?: boolean;
}) {
  const meta = STATUS_META[status];
  const filled = status !== 'idea';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      aria-label={`Статус: ${meta.label}`}
      className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-100"
      style={{
        background: filled ? meta.color : 'transparent',
        color: filled ? '#fff' : meta.color,
        boxShadow: filled ? `0 6px 14px -6px ${meta.color}` : `inset 0 0 0 2px var(--fill-medium)`,
      }}
    >
      <Icon name={filled ? meta.icon : 'plus'} size={filled ? 17 : 15} strokeWidth={2.3} />
    </button>
  );
}

function ProgressBar({ value, max }: { value: number; max: number }) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const over = value > max;
  return (
    <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--fill-medium)' }}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{
          width: `${Math.max(ratio * 100, value > 0 ? 6 : 0)}%`,
          background: over
            ? 'var(--app-danger)'
            : 'linear-gradient(90deg, color-mix(in srgb, var(--accent) 70%, #f59e0b), var(--accent))',
        }}
      />
    </div>
  );
}

/* ───────────────────────── Карточки ───────────────────────── */

function NextOccasionHero({ person, onOpen }: { person: GiftPerson; onOpen: () => void }) {
  const accent = appAccent('gifts', '#e11d48');
  const days = person.daysUntil ?? 0;
  const bigNumber = days === 0 ? '🎉' : String(days);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="pressable animate-pop relative block w-full overflow-hidden rounded-[30px] p-5 text-left text-white"
      style={{
        background: `linear-gradient(140deg, ${accent.from} 0%, ${accent.to} 70%, #881337 100%)`,
        boxShadow: `0 26px 50px -24px ${accent.glow}`,
      }}
    >
      <span className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
      <span className="pointer-events-none absolute -bottom-20 -left-10 h-44 w-44 rounded-full bg-amber-300/25 blur-2xl" />
      <span className="pointer-events-none absolute top-0 right-[22%] h-full w-5 bg-white/10" />
      <div className="relative flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase opacity-80">
            Ближайший повод
          </p>
          <div className="mt-3 flex items-center gap-3">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] text-[26px]"
              style={{ background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(8px)' }}
            >
              {person.emoji || '🎁'}
            </span>
            <div className="min-w-0">
              <p className="font-display truncate text-[1.3rem] leading-tight font-semibold">
                {person.name}
              </p>
              <p className="truncate text-[13px] opacity-85">
                {[person.occasion || 'Повод', formatDayMonth(person.dateMonth, person.dateDay)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display tabular text-[2.6rem] leading-none font-semibold">{bigNumber}</p>
          <p className="mt-1 text-[12px] font-semibold opacity-85">
            {days === 0 ? 'сегодня' : days === 1 ? 'день' : pluralRu(days, 'день', 'дня', 'дней')}
          </p>
        </div>
      </div>
      <div
        className="relative mt-4 flex items-center gap-2 rounded-2xl px-3 py-2.5 text-[13px] font-semibold"
        style={{ background: 'rgba(255,255,255,0.16)' }}
      >
        <Icon name={person.gifted ? 'gift' : person.ready ? 'check' : 'sparkle'} size={16} strokeWidth={2.4} />
        {person.gifted
          ? 'Подарок уже вручён 🎉'
          : person.ready
            ? 'Подарок куплен — осталось вручить'
            : person.ideas.length > 0
            ? `${person.ideas.length} ${pluralRu(person.ideas.length, 'идея', 'идеи', 'идей')} — пора выбрать`
            : 'Идей пока нет — самое время придумать'}
      </div>
    </button>
  );
}

function StatTile({ value, label, icon }: { value: ReactNode; label: string; icon: IconName }) {
  return (
    <Card className="flex flex-col gap-2 px-3.5 py-3">
      <span style={{ color: 'var(--accent)' }}>
        <Icon name={icon} size={18} strokeWidth={2.1} />
      </span>
      <span className="font-display tabular text-[1.35rem] leading-none font-semibold">{value}</span>
      <span className="text-[12px] font-semibold" style={{ color: 'var(--app-hint)' }}>
        {label}
      </span>
    </Card>
  );
}

function PersonCard({ person, onOpen }: { person: GiftPerson; onOpen: () => void }) {
  const date = formatDayMonth(person.dateMonth, person.dateDay);
  const counts = person.ideas.reduce(
    (acc, idea) => {
      acc[idea.status] += 1;
      return acc;
    },
    { idea: 0, bought: 0, given: 0 } as Record<GiftStatus, number>,
  );
  const subtitle = [person.relation, person.occasion].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      onClick={onOpen}
      className="pressable glass block w-full rounded-[26px] p-4 text-left"
    >
      <div className="flex items-center gap-3.5">
        <PersonAvatar emoji={person.emoji} size={52} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[16px] font-semibold">{person.name}</p>
            {person.gifted ? (
              <Badge tone="success">
                <Icon name="gift" size={12} strokeWidth={2.4} />
                Подарено
              </Badge>
            ) : person.ready ? (
              <span style={{ color: 'var(--app-success)' }}>
                <Icon name="check" size={16} strokeWidth={2.6} />
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="truncate text-[13px]" style={{ color: 'var(--app-hint)' }}>
              {subtitle}
            </p>
          ) : null}
        </div>
        <span style={{ color: 'var(--app-hint)', opacity: 0.5 }}>
          <Icon name="chevron-right" size={18} strokeWidth={2.2} />
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {date ? (
          <Badge tone={countdownTone(person.daysUntil)}>
            <Icon name="calendar" size={12} strokeWidth={2.4} />
            {date}
            {person.daysUntil != null ? ` · ${countdownLabel(person.daysUntil).toLowerCase()}` : ''}
          </Badge>
        ) : (
          <Badge tone="neutral">Без даты</Badge>
        )}
        {person.ideas.length === 0 ? (
          <Badge tone="neutral">Нет идей</Badge>
        ) : (
          <>
            {counts.idea > 0 ? (
              <Badge tone="neutral">
                <Icon name="sparkle" size={12} strokeWidth={2.4} />
                {counts.idea}
              </Badge>
            ) : null}
            {counts.bought > 0 ? (
              <Badge>
                <Icon name="package" size={12} strokeWidth={2.4} />
                {counts.bought}
              </Badge>
            ) : null}
            {counts.given > 0 ? (
              <Badge tone="success">
                <Icon name="gift" size={12} strokeWidth={2.4} />
                {counts.given}
              </Badge>
            ) : null}
          </>
        )}
      </div>

      {person.budget ? (
        <div className="mt-3">
          <div className="mb-1.5 flex justify-between text-[12px] font-semibold" style={{ color: 'var(--app-hint)' }}>
            <span>Бюджет</span>
            <span className="tabular">
              {formatMoney(person.spent)} из {formatMoney(person.budget)}
            </span>
          </div>
          <ProgressBar value={person.spent} max={person.budget} />
        </div>
      ) : null}
    </button>
  );
}

function IdeaRow({
  idea,
  person,
  readOnly,
  busy,
  onToggle,
  onEdit,
}: {
  idea: GiftIdea;
  person?: GiftPerson;
  readOnly: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const meta = STATUS_META[idea.status];
  const details = [
    person ? `${person.emoji} ${person.name}` : null,
    idea.status === 'given' && idea.givenAt ? formatGivenDate(idea.givenAt) : null,
    idea.price != null ? formatMoney(idea.price) : null,
    idea.url ? linkHost(idea.url) : null,
  ].filter(Boolean);

  const body = (
    <>
      <StatusButton status={idea.status} onClick={onToggle} disabled={readOnly || busy} />
      <div className="min-w-0 flex-1">
        <p
          className="truncate text-[15px] font-semibold"
          style={{ opacity: idea.status === 'given' ? 0.6 : 1 }}
        >
          {idea.title}
        </p>
        <p className="truncate text-[12.5px]" style={{ color: 'var(--app-hint)' }}>
          <span style={{ color: meta.color }} className="font-semibold">
            {meta.label}
          </span>
          {details.length > 0 ? ` · ${details.join(' · ')}` : ''}
        </p>
      </div>
      {idea.url ? (
        <a
          href={idea.url}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          style={{ background: 'var(--fill-soft)', color: 'var(--accent)' }}
          aria-label="Открыть ссылку"
        >
          <Icon name="external" size={16} strokeWidth={2.2} />
        </a>
      ) : null}
    </>
  );

  if (readOnly) {
    return <div className="flex items-center gap-3 px-4 py-3">{body}</div>;
  }
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onEdit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          onEdit();
        }
      }}
      className="pressable flex cursor-pointer items-center gap-3 px-4 py-3"
    >
      {body}
    </div>
  );
}

function IdeasList({ children }: { children: ReactNode }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <div className="gift-list">{children}</div>
    </Card>
  );
}

/* ───────────────────────── Формы ───────────────────────── */

function PersonForm({
  initial,
  busy,
  onSubmit,
  onDelete,
}: {
  initial: GiftPerson | null;
  busy: boolean;
  onSubmit: (input: GiftPersonInput) => void;
  onDelete?: () => void;
}) {
  const { toast } = useFeedback();
  const [emoji, setEmoji] = useState(initial?.emoji ?? '🎁');
  const [name, setName] = useState(initial?.name ?? '');
  const [relation, setRelation] = useState(initial?.relation ?? '');
  const [occasion, setOccasion] = useState(initial?.occasion ?? 'День рождения');
  const [month, setMonth] = useState(initial?.dateMonth ? String(initial.dateMonth) : '');
  const [day, setDay] = useState(initial?.dateDay ? String(initial.dateDay) : '');
  const [budget, setBudget] = useState(initial?.budget != null ? String(initial.budget) : '');
  const [note, setNote] = useState(initial?.note ?? '');

  function pickOccasion(option: (typeof OCCASIONS)[number]) {
    setOccasion(option.label);
    if (option.month && option.day) {
      setMonth(String(option.month));
      setDay(String(option.day));
    }
  }

  function submit() {
    if (!name.trim()) {
      toast({ text: 'Напиши имя', tone: 'danger' });
      return;
    }
    const parsedBudget = parseMoney(budget);
    if (parsedBudget === 'bad') {
      toast({ text: 'Бюджет должен быть числом', tone: 'danger' });
      return;
    }
    if (Boolean(month) !== Boolean(day)) {
      toast({ text: 'Выбери и день, и месяц — или оставь дату пустой', tone: 'danger' });
      return;
    }
    onSubmit({
      id: initial?.id,
      name: name.trim(),
      relation: relation.trim(),
      emoji,
      occasion: occasion.trim(),
      dateMonth: month ? Number(month) : null,
      dateDay: day ? Number(day) : null,
      budget: parsedBudget,
      note: note.trim(),
    });
  }

  const selectClass = 'field-input h-12 rounded-2xl px-3.5 text-[15px] font-semibold';

  return (
    <div className="space-y-4 pb-1">
      <div>
        <FieldLabel>Аватар</FieldLabel>
        <div className="grid grid-cols-8 gap-1.5">
          {EMOJIS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setEmoji(item)}
              className="pressable flex aspect-square items-center justify-center rounded-[14px] text-[22px]"
              style={{
                background:
                  item === emoji
                    ? 'color-mix(in srgb, var(--accent) 18%, transparent)'
                    : 'var(--fill-soft)',
                boxShadow:
                  item === emoji
                    ? 'inset 0 0 0 2px color-mix(in srgb, var(--accent) 60%, transparent)'
                    : 'none',
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <TextField
        label="Имя"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Например, Аня"
        maxLength={80}
      />

      <div>
        <TextField
          label="Кто это"
          value={relation}
          onChange={(e) => setRelation(e.target.value)}
          placeholder="Мама, друг, коллега…"
          maxLength={60}
        />
        <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {RELATIONS.map((item) => (
            <Chip key={item} active={relation === item} onClick={() => setRelation(item)}>
              {item}
            </Chip>
          ))}
        </div>
      </div>

      <div>
        <FieldLabel>Повод</FieldLabel>
        <div className="flex flex-wrap gap-1.5">
          {OCCASIONS.map((option) => (
            <Chip
              key={option.label}
              active={occasion === option.label}
              onClick={() => pickOccasion(option)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
        <TextField
          className="mt-2"
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          placeholder="Или свой повод"
          maxLength={60}
        />
      </div>

      <div>
        <FieldLabel>Дата</FieldLabel>
        <div className="grid grid-cols-[5.5rem_1fr] gap-2">
          <select value={day} onChange={(e) => setDay(e.target.value)} className={selectClass}>
            <option value="">День</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className={selectClass}>
            <option value="">Месяц</option>
            {MONTHS_NOM.map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <TextField
        label="Бюджет"
        value={budget}
        onChange={(e) => setBudget(e.target.value)}
        placeholder="Сколько готов потратить"
        inputMode="decimal"
        icon="wallet"
      />

      <TextArea
        label="Заметка"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Размер одежды, любимый цвет, что уже дарили…"
        maxLength={1000}
      />

      <Button size="lg" block loading={busy} onClick={submit} icon="check">
        {initial ? 'Сохранить' : 'Добавить человека'}
      </Button>
      {onDelete ? (
        <Button size="lg" block variant="danger" icon="trash" disabled={busy} onClick={onDelete}>
          Удалить из списка
        </Button>
      ) : null}
    </div>
  );
}

function IdeaForm({
  initial,
  busy,
  onSubmit,
  onDelete,
}: {
  initial: GiftIdea | null;
  busy: boolean;
  onSubmit: (input: { title: string; url: string; price: number | null; note: string }) => void;
  onDelete?: () => void;
}) {
  const { toast } = useFeedback();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [price, setPrice] = useState(initial?.price != null ? String(initial.price) : '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [note, setNote] = useState(initial?.note ?? '');

  function submit() {
    if (!title.trim()) {
      toast({ text: 'Напиши, что подарить', tone: 'danger' });
      return;
    }
    const parsedPrice = parseMoney(price);
    if (parsedPrice === 'bad') {
      toast({ text: 'Цена должна быть числом', tone: 'danger' });
      return;
    }
    onSubmit({ title: title.trim(), url: normalizeUrl(url), price: parsedPrice, note: note.trim() });
  }

  return (
    <div className="space-y-4 pb-1">
      <TextField
        label="Подарок"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Например, тёплый плед"
        maxLength={120}
      />
      <TextField
        label="Цена"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        placeholder="Необязательно"
        inputMode="decimal"
        icon="wallet"
      />
      <TextField
        label="Ссылка"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Где купить"
        inputMode="url"
        icon="link"
      />
      <TextArea
        label="Заметка"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Цвет, размер, идея упаковки…"
        maxLength={1000}
      />
      <Button size="lg" block loading={busy} onClick={submit} icon="check">
        {initial ? 'Сохранить' : 'Добавить идею'}
      </Button>
      {onDelete ? (
        <Button size="lg" block variant="danger" icon="trash" disabled={busy} onClick={onDelete}>
          Удалить идею
        </Button>
      ) : null}
    </div>
  );
}

/* ───────────────────────── Карточка человека ───────────────────────── */

function PersonDetail({
  person,
  readOnly,
  busy,
  onToggle,
  onEditIdea,
  onAddIdea,
  onEdit,
  onGifted,
}: {
  person: GiftPerson;
  readOnly: boolean;
  busy: boolean;
  onGifted: () => void;
  onToggle: (idea: GiftIdea) => void;
  onEditIdea: (idea: GiftIdea) => void;
  onAddIdea: () => void;
  onEdit: () => void;
}) {
  const date = formatDayMonth(person.dateMonth, person.dateDay);
  const boughtCount = person.ideas.filter((idea) => idea.status === 'bought').length;
  const givenNow = person.ideas.find((idea) => idea.status === 'given' && idea.givenAt);
  const planned = person.ideas.reduce((sum, idea) => sum + (idea.price ?? 0), 0);
  return (
    <div className="space-y-5 pb-1">
      <div className="flex flex-col items-center text-center">
        <PersonAvatar emoji={person.emoji} size={76} />
        <p className="font-display mt-3 text-[1.45rem] leading-tight font-semibold">{person.name}</p>
        {person.relation || person.occasion ? (
          <p className="mt-1 text-sm" style={{ color: 'var(--app-hint)' }}>
            {[person.relation, person.occasion].filter(Boolean).join(' · ')}
          </p>
        ) : null}
        {date ? (
          <div className="mt-3">
            <Badge tone={countdownTone(person.daysUntil)}>
              <Icon name="calendar" size={12} strokeWidth={2.4} />
              {date}
              {person.daysUntil != null ? ` · ${countdownLabel(person.daysUntil).toLowerCase()}` : ''}
            </Badge>
          </div>
        ) : null}
      </div>

      {person.gifted ? (
        <Notice tone="success">
          Подарок вручён{givenNow?.givenAt ? ` ${formatGivenDate(givenNow.givenAt)}` : ''} 🎉
          {date ? (
            <span className="block text-[12.5px]" style={{ color: 'var(--app-hint)' }}>
              Через 2 недели после повода уйдёт в историю, и к следующему разу список начнётся заново.
            </span>
          ) : null}
        </Notice>
      ) : !readOnly ? (
        <div>
          <Button size="lg" block icon="gift" loading={busy} haptic="medium" onClick={onGifted}>
            Подарил
          </Button>
          <p className="mt-1.5 px-1 text-center text-[12px]" style={{ color: 'var(--app-hint)' }}>
            {boughtCount > 0
              ? `Купленное (${boughtCount}) отметится подаренным`
              : 'Запишем «Подарок» — потом можно переименовать'}
          </p>
        </div>
      ) : null}

      {person.budget ? (
        <Card className="space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] font-semibold" style={{ color: 'var(--app-hint)' }}>
              Потрачено
            </span>
            <span className="font-display tabular text-lg font-semibold">
              {formatMoney(person.spent)}
              <span className="text-sm" style={{ color: 'var(--app-hint)' }}>
                {' '}
                / {formatMoney(person.budget)}
              </span>
            </span>
          </div>
          <ProgressBar value={person.spent} max={person.budget} />
          {planned > 0 ? (
            <p className="text-[12px]" style={{ color: 'var(--app-hint)' }}>
              Все идеи вместе: {formatMoney(planned)}
            </p>
          ) : null}
        </Card>
      ) : null}

      {person.note ? (
        <div
          className="rounded-2xl px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap"
          style={{ background: 'var(--fill-soft)' }}
        >
          {person.note}
        </div>
      ) : null}

      <section className="space-y-2.5">
        <SectionHeader
          title="Идеи подарков"
          count={person.ideas.length}
          action={
            readOnly ? null : (
              <Button size="sm" variant="tinted" icon="plus" onClick={onAddIdea}>
                Идея
              </Button>
            )
          }
        />
        {person.ideas.length === 0 ? (
          <div
            className="rounded-[22px] px-5 py-6 text-center text-sm"
            style={{ background: 'var(--fill-soft)', color: 'var(--app-hint)' }}
          >
            {readOnly ? 'Идей пока нет.' : 'Запиши первую идею — потом отметишь, когда купишь и подаришь.'}
          </div>
        ) : (
          <IdeasList>
            {person.ideas.map((idea) => (
              <IdeaRow
                key={idea.id}
                idea={idea}
                readOnly={readOnly}
                busy={busy}
                onToggle={() => onToggle(idea)}
                onEdit={() => onEditIdea(idea)}
              />
            ))}
          </IdeasList>
        )}
        {!readOnly && person.ideas.length > 0 ? (
          <p className="px-1 text-[12px]" style={{ color: 'var(--app-hint)' }}>
            Нажми на кружок, чтобы сменить статус: идея → куплено → подарено.
          </p>
        ) : null}
      </section>

      {person.history.length > 0 ? (
        <section className="space-y-2.5">
          <SectionHeader title="История" count={person.history.length} />
          <IdeasList>
            {person.history.map((idea) => (
              <IdeaRow
                key={idea.id}
                idea={idea}
                readOnly={readOnly}
                busy={busy}
                onToggle={() => onToggle(idea)}
                onEdit={() => onEditIdea(idea)}
              />
            ))}
          </IdeasList>
        </section>
      ) : null}

      {!readOnly ? (
        <Button size="lg" block variant="secondary" icon="edit" onClick={onEdit}>
          Изменить
        </Button>
      ) : null}
    </div>
  );
}

/* ───────────────────────── Экран ───────────────────────── */

export function GiftsApp({ onBack }: GiftsAppProps) {
  const { initData, haptic } = useTelegram();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<GiftsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState<number | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('people');
  const [shopFilter, setShopFilter] = useState<GiftStatus>('idea');
  const [sheet, setSheet] = useState<SheetState>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (owner?: number) => {
      setError(null);
      const result = await api.giftsOverview(initData, owner);
      setData(result);
    },
    [initData],
  );

  useEffect(() => {
    let alive = true;
    load(ownerId).catch((err: unknown) => {
      if (alive) {
        setError(errorText(err));
      }
    });
    return () => {
      alive = false;
    };
  }, [load, ownerId]);

  const readOnly = data?.readOnly ?? false;
  const people = useMemo(() => data?.people ?? [], [data]);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const allIdeas = useMemo(() => people.flatMap((person) => person.ideas), [people]);
  const nextPerson = people.find((person) => person.daysUntil != null) ?? null;
  const readyCount = people.filter((person) => person.ready).length;
  const totalSpent = people.reduce((sum, person) => sum + person.spent, 0);
  const toBuyCount = allIdeas.filter((idea) => idea.status === 'idea').length;

  async function run(action: () => Promise<GiftsOverview>, success?: string) {
    setBusy(true);
    try {
      const result = await action();
      setData(result);
      if (success) {
        toast({ text: success, tone: 'success' });
      }
      return true;
    } catch (err) {
      toast({ text: errorText(err), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function savePerson(input: GiftPersonInput) {
    const ok = await run(
      () => api.giftsSavePerson(initData, input),
      input.id ? 'Сохранено' : `${input.name} в списке`,
    );
    if (ok) {
      setSheet(input.id ? { kind: 'person', id: input.id } : null);
    }
  }

  async function deletePerson(person: GiftPerson) {
    const ok = await confirm({
      title: `Удалить «${person.name}»?`,
      text:
        person.ideas.length > 0
          ? `Вместе с человеком удалятся ${person.ideas.length} ${pluralRu(person.ideas.length, 'идея', 'идеи', 'идей')}.`
          : 'Человек пропадёт из списка.',
      confirmLabel: 'Удалить',
      danger: true,
      icon: 'trash',
    });
    if (!ok) {
      return;
    }
    if (await run(() => api.giftsDeletePerson(initData, person.id), 'Удалено')) {
      setSheet(null);
    }
  }

  async function saveIdea(
    personId: string,
    idea: GiftIdea | null,
    input: { title: string; url: string; price: number | null; note: string },
  ) {
    const ok = await run(
      () => api.giftsSaveIdea(initData, { ...input, id: idea?.id, personId }),
      idea ? 'Сохранено' : 'Идея добавлена',
    );
    if (ok) {
      setSheet({ kind: 'person', id: personId });
    }
  }

  async function deleteIdea(idea: GiftIdea) {
    const ok = await confirm({
      title: `Удалить «${idea.title}»?`,
      confirmLabel: 'Удалить',
      danger: true,
      icon: 'trash',
    });
    if (!ok) {
      return;
    }
    if (await run(() => api.giftsDeleteIdea(initData, idea.id), 'Идея удалена')) {
      setSheet({ kind: 'person', id: idea.personId });
    }
  }

  async function markGifted(person: GiftPerson) {
    haptic('success');
    await run(() => api.giftsMarkGifted(initData, person.id), `${person.name}: подарено 🎉`);
  }

  async function toggleIdea(idea: GiftIdea) {
    const next = NEXT_STATUS[idea.status];
    haptic(next === 'given' ? 'success' : 'light');
    await run(() => api.giftsSetStatus(initData, idea.id, next));
  }

  const viewingOther = data && data.readOnly;
  const header = (
    <PageHeader
      onBack={onBack}
      icon={<AppIconTile slug="gifts" />}
      eyebrow={viewingOther ? `Список: ${data.ownerName}` : 'Список подарков'}
      title="Подарки"
      subtitle={
        data
          ? people.length === 0
            ? 'Пока никого нет'
            : `${people.length} ${pluralRu(people.length, 'человек', 'человека', 'человек')} · готово ${readyCount}`
          : undefined
      }
    />
  );

  if (error && !data) {
    return (
      <div className="mx-auto max-w-md">
        {header}
        <div className="px-4 pt-5">
          <Notice tone="danger">{error}</Notice>
        </div>
      </div>
    );
  }

  const tabs: ShellTab<Tab>[] = [
    { id: 'people', label: 'Люди', icon: 'users' },
    { id: 'shopping', label: 'Покупки', icon: 'gift', badge: toBuyCount || undefined },
  ];

  const ownerSwitcher =
    data?.owners && data.owners.length > 1 ? (
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {data.owners.map((owner) => {
          const active = owner.id === data.ownerUserId;
          return (
            <Chip
              key={owner.id}
              active={active}
              onClick={() => {
                setSheet(null);
                setOwnerId(owner.isSelf ? undefined : owner.id);
              }}
            >
              {owner.isSelf ? 'Мой список' : owner.name}
              <span className="tabular ml-1.5 opacity-60">{owner.peopleCount}</span>
            </Chip>
          );
        })}
      </div>
    ) : null;

  const sheetPerson =
    sheet?.kind === 'person' ? (peopleById.get(sheet.id) ?? null) : null;
  const ideaFormPerson =
    sheet?.kind === 'ideaForm' ? (peopleById.get(sheet.personId) ?? null) : null;

  const historyIdeas = people.flatMap((person) => person.history);
  const shopIdeas =
    shopFilter === 'given'
      ? [...allIdeas.filter((idea) => idea.status === 'given'), ...historyIdeas]
      : allIdeas.filter((idea) => idea.status === shopFilter);
  const shopSum = shopIdeas.reduce((sum, idea) => sum + (idea.price ?? 0), 0);
  const shopCounts = {
    idea: allIdeas.filter((i) => i.status === 'idea').length,
    bought: allIdeas.filter((i) => i.status === 'bought').length,
    given: allIdeas.filter((i) => i.status === 'given').length + historyIdeas.length,
  };

  return (
    <div className="relative mx-auto w-full max-w-md">
      {header}

      <Shell tab={tab} onTabChange={setTab} tabs={tabs}>
        <div className="space-y-5">
          {ownerSwitcher}
          {viewingOther ? (
            <Notice tone="info">
              Это список пользователя <b>{data.ownerName}</b>. Только просмотр — он не знает, что ты
              заглядываешь.
            </Notice>
          ) : null}

          {!data ? (
            <LoadingCards count={3} height={120} />
          ) : tab === 'people' ? (
            people.length === 0 ? (
              <EmptyState
                icon="gift"
                title={readOnly ? 'Список пуст' : 'Кого порадуем?'}
                text={
                  readOnly
                    ? 'Этот пользователь ещё никого не добавил.'
                    : 'Добавь людей, которым нужно подарить подарки, — а идеи, бюджет и даты будут под рукой.'
                }
                action={
                  readOnly ? null : (
                    <Button icon="plus" onClick={() => setSheet({ kind: 'personForm', person: null })}>
                      Добавить человека
                    </Button>
                  )
                }
              />
            ) : (
              <>
                {nextPerson ? (
                  <NextOccasionHero
                    person={nextPerson}
                    onOpen={() => setSheet({ kind: 'person', id: nextPerson.id })}
                  />
                ) : null}

                <div className="grid grid-cols-3 gap-2.5">
                  <StatTile icon="users" value={people.length} label="в списке" />
                  <StatTile
                    icon="check"
                    value={
                      <>
                        {readyCount}
                        <span className="text-sm" style={{ color: 'var(--app-hint)' }}>
                          /{people.length}
                        </span>
                      </>
                    }
                    label="с подарком"
                  />
                  <StatTile icon="wallet" value={formatMoney(totalSpent)} label="потрачено" />
                </div>

                <section className="space-y-3">
                  <SectionHeader
                    title="Кому дарим"
                    count={people.length}
                    action={
                      readOnly ? null : (
                        <Button
                          size="sm"
                          variant="tinted"
                          icon="plus"
                          onClick={() => setSheet({ kind: 'personForm', person: null })}
                        >
                          Добавить
                        </Button>
                      )
                    }
                  />
                  <div className="stagger space-y-3">
                    {people.map((person) => (
                      <PersonCard
                        key={person.id}
                        person={person}
                        onOpen={() => setSheet({ kind: 'person', id: person.id })}
                      />
                    ))}
                  </div>
                </section>
              </>
            )
          ) : (
            <>
              <Segmented
                value={shopFilter}
                onChange={setShopFilter}
                options={[
                  { id: 'idea', label: `Купить · ${shopCounts.idea}` },
                  { id: 'bought', label: `Куплено · ${shopCounts.bought}` },
                  { id: 'given', label: `Подарено · ${shopCounts.given}` },
                ]}
              />

              {shopIdeas.length === 0 ? (
                <EmptyState
                  icon={STATUS_META[shopFilter].icon}
                  title={
                    shopFilter === 'idea'
                      ? 'Всё куплено'
                      : shopFilter === 'bought'
                        ? 'Пока ничего не куплено'
                        : 'Пока ничего не подарено'
                  }
                  text={
                    shopFilter === 'idea'
                      ? 'Идеи, которые ещё нужно купить, появятся здесь.'
                      : 'Отмечай статус кружком рядом с подарком.'
                  }
                />
              ) : (
                <>
                  {shopSum > 0 ? (
                    <Card className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold" style={{ color: 'var(--app-hint)' }}>
                        {shopFilter === 'idea' ? 'Понадобится' : 'Сумма'}
                      </span>
                      <span className="font-display tabular text-xl font-semibold">
                        {formatMoney(shopSum)}
                      </span>
                    </Card>
                  ) : null}
                  <IdeasList>
                    {shopIdeas.map((idea) => (
                      <IdeaRow
                        key={idea.id}
                        idea={idea}
                        person={peopleById.get(idea.personId)}
                        readOnly={readOnly}
                        busy={busy}
                        onToggle={() => void toggleIdea(idea)}
                        onEdit={() =>
                          setSheet({ kind: 'ideaForm', personId: idea.personId, idea })
                        }
                      />
                    ))}
                  </IdeasList>
                </>
              )}
            </>
          )}
        </div>
      </Shell>

      <Sheet open={sheetPerson !== null} onClose={() => setSheet(null)}>
        {sheetPerson ? (
          <PersonDetail
            person={sheetPerson}
            readOnly={readOnly}
            busy={busy}
            onToggle={(idea) => void toggleIdea(idea)}
            onEditIdea={(idea) => setSheet({ kind: 'ideaForm', personId: sheetPerson.id, idea })}
            onAddIdea={() => setSheet({ kind: 'ideaForm', personId: sheetPerson.id, idea: null })}
            onEdit={() => setSheet({ kind: 'personForm', person: sheetPerson })}
            onGifted={() => void markGifted(sheetPerson)}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={sheet?.kind === 'personForm' && !readOnly}
        onClose={() => setSheet(null)}
        title={sheet?.kind === 'personForm' && sheet.person ? 'Изменить' : 'Новый человек'}
      >
        {sheet?.kind === 'personForm' ? (
          <PersonForm
            key={sheet.person?.id ?? 'new'}
            initial={sheet.person}
            busy={busy}
            onSubmit={(input) => void savePerson(input)}
            onDelete={sheet.person ? () => void deletePerson(sheet.person!) : undefined}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={sheet?.kind === 'ideaForm' && !readOnly}
        onClose={() =>
          setSheet(sheet?.kind === 'ideaForm' ? { kind: 'person', id: sheet.personId } : null)
        }
        title={
          ideaFormPerson
            ? `${ideaFormPerson.emoji} ${sheet?.kind === 'ideaForm' && sheet.idea ? 'Идея' : 'Новая идея'} для ${ideaFormPerson.name}`
            : 'Идея'
        }
      >
        {sheet?.kind === 'ideaForm' ? (
          <IdeaForm
            key={sheet.idea?.id ?? 'new'}
            initial={sheet.idea}
            busy={busy}
            onSubmit={(input) => void saveIdea(sheet.personId, sheet.idea, input)}
            onDelete={sheet.idea ? () => void deleteIdea(sheet.idea!) : undefined}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
