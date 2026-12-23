import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  api,
  type DebtCurrency,
  type DebtEntry,
  type DebtEntryInput,
  type DebtKind,
  type DebtPerson,
  type DebtPersonInput,
  type DebtsOverview,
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

type DebtsAppProps = {
  onBack: () => void;
};

type Tab = 'debts' | 'history';
type Filter = 'all' | 'owedToMe' | 'iOwe';
type EntryMode = 'increase' | 'decrease';

type SheetState =
  | { kind: 'person'; id: string }
  | { kind: 'personForm'; id: string }
  | { kind: 'entryForm'; personId: string | null; mode: EntryMode }
  | null;

const CURRENCIES: { id: DebtCurrency; sign: string; label: string }[] = [
  { id: 'BYN', sign: 'Br', label: 'BYN' },
  { id: 'USD', sign: '$', label: 'USD' },
  { id: 'EUR', sign: '€', label: 'EUR' },
];

const QUICK_AMOUNTS = [5, 10, 20, 50, 100];

const KIND_META: Record<DebtKind, { label: string; icon: IconName; sign: 1 | -1 }> = {
  lent: { label: 'Дал в долг', icon: 'arrowUp', sign: 1 },
  repaid: { label: 'Мне вернули', icon: 'arrowDown', sign: -1 },
  borrowed: { label: 'Взял в долг', icon: 'arrowDown', sign: -1 },
  returned: { label: 'Я вернул', icon: 'arrowUp', sign: 1 },
};

const POSITIVE = 'var(--app-success)';
const NEGATIVE = 'var(--app-danger)';

/* ───────────────────────── Хелперы ───────────────────────── */

function formatMoney(value: number, currency: DebtCurrency) {
  const sign = CURRENCIES.find((item) => item.id === currency)?.sign ?? currency;
  const digits = Number.isInteger(value) ? 0 : 2;
  const number = Math.abs(value).toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${number}\u00a0${sign}`;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function parseAmount(value: string) {
  const num = Number(value.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? round2(num) : null;
}

function amountColor(value: number) {
  return value > 0 ? POSITIVE : NEGATIVE;
}

function balanceIn(person: DebtPerson | null, currency: DebtCurrency) {
  return person?.balances.find((item) => item.currency === currency)?.amount ?? 0;
}

function balanceText(value: number, currency: DebtCurrency) {
  if (value === 0) {
    return 'в расчёте';
  }
  return `${value > 0 ? 'тебе должны' : 'ты должен'} ${formatMoney(value, currency)}`;
}

function formatYmd(ymd: string) {
  const [year, month, day] = ymd.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(year === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatDay(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) {
    return 'Сегодня';
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return 'Вчера';
  }
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

function dueLabel(days: number, ymd: string) {
  if (days < 0) {
    return `Просрочено на ${-days} ${pluralRu(-days, 'день', 'дня', 'дней')}`;
  }
  if (days === 0) {
    return 'Срок сегодня';
  }
  if (days === 1) {
    return 'Срок завтра';
  }
  return `До ${formatYmd(ymd)}`;
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Что-то пошло не так';
}

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}

function nameHue(name: string) {
  return Array.from(name).reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) % 360, 7);
}

/* ───────────────────────── Мелкие компоненты ───────────────────────── */

function Avatar({ name, size = 46 }: { name: string; size?: number }) {
  const hue = nameHue(name);
  return (
    <span
      className="font-display flex shrink-0 items-center justify-center font-semibold text-white"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.36),
        background: `linear-gradient(145deg, hsl(${hue} 60% 56%), hsl(${hue} 62% 40%))`,
        fontSize: Math.round(size * 0.36),
      }}
    >
      {initials(name)}
    </span>
  );
}

function Chip({
  active = false,
  onClick,
  children,
}: {
  active?: boolean;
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
      className="pressable tabular rounded-full px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap"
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

function DueBadge({ person }: { person: DebtPerson }) {
  if (person.dueDate == null || person.daysUntilDue == null) {
    return null;
  }
  const days = person.daysUntilDue;
  return (
    <Badge tone={days < 0 ? 'danger' : days <= 3 ? 'warning' : 'neutral'}>
      <Icon name="calendar" size={12} strokeWidth={2.4} />
      {dueLabel(days, person.dueDate)}
    </Badge>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex gap-2">
        <div className="app-input relative flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3.5 text-[15px]">
          <Icon name="calendar" size={18} style={{ color: 'var(--app-hint)' }} />
          <span style={value ? undefined : { color: 'var(--app-hint)' }}>
            {value ? formatYmd(value) : 'Без срока'}
          </span>
          <input
            type="date"
            aria-label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="date-native-input"
          />
        </div>
        {value ? (
          <Button
            variant="secondary"
            icon="x"
            iconOnly
            aria-label="Убрать срок"
            onClick={() => onChange('')}
          />
        ) : null}
      </div>
    </div>
  );
}

/* ───────────────────────── Карточки ───────────────────────── */

function TotalsHero({ data }: { data: DebtsOverview }) {
  const accent = appAccent('debts', '#15803d');
  const columns = [
    {
      title: 'Мне должны',
      items: data.totals.map((t) => ({ currency: t.currency, amount: t.owedToMe })),
    },
    {
      title: 'Я должен',
      items: data.totals.map((t) => ({ currency: t.currency, amount: t.iOwe })),
    },
  ];
  return (
    <div
      className="animate-pop relative overflow-hidden rounded-[30px] p-5 text-white"
      style={{
        background: `linear-gradient(140deg, #22a355 0%, ${accent.to} 60%, #14532d 100%)`,
        boxShadow: `0 26px 50px -24px ${accent.glow}`,
      }}
    >
      <span className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
      <div className="relative grid grid-cols-2 gap-4">
        {columns.map((column) => {
          const items = column.items.filter((item) => item.amount > 0);
          return (
            <div key={column.title} className="min-w-0">
              <p className="text-[11px] font-bold tracking-[0.12em] uppercase opacity-85">
                {column.title}
              </p>
              <div className="font-display tabular mt-2 space-y-1 font-semibold">
                {items.length === 0 ? (
                  <p className="text-[1.6rem] leading-tight opacity-60">0</p>
                ) : (
                  items.map((item, index) => (
                    <p
                      key={item.currency}
                      className={`leading-tight break-words ${index === 0 ? 'text-[1.6rem]' : 'text-lg opacity-90'}`}
                    >
                      {formatMoney(item.amount, item.currency)}
                    </p>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PersonCard({ person, onOpen }: { person: DebtPerson; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="pressable glass flex w-full items-center gap-3.5 rounded-[26px] p-4 text-left"
    >
      <Avatar name={person.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-semibold">{person.name}</p>
        {person.dueDate ? (
          <div className="mt-1">
            <DueBadge person={person} />
          </div>
        ) : (
          <p className="truncate text-[13px]" style={{ color: 'var(--app-hint)' }}>
            {person.note || formatDay(person.lastActivityAt)}
          </p>
        )}
      </div>
      <div className="shrink-0 text-right">
        {person.balances.length === 0 ? (
          <Badge tone="success">
            <Icon name="check" size={12} strokeWidth={2.6} />
            В расчёте
          </Badge>
        ) : (
          person.balances.map((item) => (
            <p
              key={item.currency}
              className="font-display tabular text-[1.05rem] leading-snug font-semibold"
              style={{ color: amountColor(item.amount) }}
            >
              {item.amount > 0 ? '+' : '−'}
              {formatMoney(item.amount, item.currency)}
            </p>
          ))
        )}
      </div>
    </button>
  );
}

function EntryRow({
  entry,
  personName,
  busy,
  onDelete,
  onOpen,
}: {
  entry: DebtEntry;
  personName?: string;
  busy?: boolean;
  onDelete?: () => void;
  onOpen?: () => void;
}) {
  const meta = KIND_META[entry.kind];
  const time = formatTime(entry.createdAt);
  const details = personName
    ? [meta.label, time, entry.note]
    : [`${formatDay(entry.createdAt)}, ${time}`, entry.note];
  // Цветом выделяем новые долги, возвраты — нейтральные.
  const isDebt = entry.kind === 'lent' || entry.kind === 'borrowed';
  const color = isDebt ? amountColor(meta.sign) : 'var(--app-hint)';
  const body = (
    <>
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
      >
        <Icon name={meta.icon} size={17} strokeWidth={2.3} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold">{personName ?? meta.label}</p>
        <p className="text-[12.5px] break-words" style={{ color: 'var(--app-hint)' }}>
          {details.filter(Boolean).join(' · ')}
        </p>
      </div>
      <span className="font-display tabular shrink-0 font-semibold" style={{ color }}>
        {meta.sign > 0 ? '+' : '−'}
        {formatMoney(entry.amount, entry.currency)}
      </span>
    </>
  );
  if (onOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="pressable flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        {body}
      </button>
    );
  }
  return (
    <div className="flex items-center gap-3 py-3 pr-2 pl-4">
      {body}
      {onDelete ? (
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          className="pressable flex h-9 w-8 shrink-0 items-center justify-center rounded-full"
          style={{ color: 'var(--app-hint)' }}
          aria-label="Удалить запись"
        >
          <Icon name="trash" size={16} />
        </button>
      ) : null}
    </div>
  );
}

/* ───────────────────────── Формы ───────────────────────── */

function EntryForm({
  person: fixedPerson,
  people,
  mode,
  busy,
  onSubmit,
}: {
  person: DebtPerson | null;
  people: DebtPerson[];
  mode: EntryMode;
  busy: boolean;
  onSubmit: (input: DebtEntryInput) => void;
}) {
  const { toast } = useFeedback();
  const decrease = mode === 'decrease';
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<DebtCurrency>(
    fixedPerson?.balances[0]?.currency ?? 'BYN',
  );
  const [direction, setDirection] = useState<'lent' | 'borrowed'>(
    (fixedPerson?.balances[0]?.amount ?? 0) < 0 ? 'borrowed' : 'lent',
  );
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState(fixedPerson?.dueDate ?? '');

  // Имя, которое уже есть в списке, дополняет существующий долг.
  const normalized = name.trim().replace(/\s+/g, ' ').toLowerCase();
  const person =
    fixedPerson ?? people.find((item) => item.name.toLowerCase() === normalized) ?? null;
  const suggestions = people
    .filter((item) => item !== person && item.name.toLowerCase().includes(normalized))
    .slice(0, 8);

  const balance = balanceIn(person, currency);
  const kind: DebtKind = decrease ? (balance < 0 ? 'returned' : 'repaid') : direction;
  const parsed = parseAmount(amount);
  const after = parsed == null ? null : round2(balance + KIND_META[kind].sign * parsed);
  const currencies = decrease
    ? CURRENCIES.filter((item) => balanceIn(person, item.id) !== 0)
    : CURRENCIES;

  function addQuick(value: number) {
    setAmount(String(round2((parsed ?? 0) + value)).replace('.', ','));
  }

  function submit() {
    if (!fixedPerson && !name.trim()) {
      toast({ text: 'Напиши имя', tone: 'danger' });
      return;
    }
    if (parsed == null) {
      toast({ text: 'Укажи сумму больше нуля', tone: 'danger' });
      return;
    }
    onSubmit({
      personId: person?.id,
      name: person ? undefined : name.trim(),
      kind,
      amount: parsed,
      currency,
      note: note.trim(),
      dueDate: decrease ? undefined : dueDate || null,
    });
  }

  return (
    <div className="space-y-4 pb-1">
      {fixedPerson ? null : (
        <div>
          <TextField
            label="Имя"
            icon="user"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например, Саша"
            maxLength={80}
          />
          {suggestions.length > 0 ? (
            <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {suggestions.map((item) => (
                <Chip key={item.id} onClick={() => setName(item.name)}>
                  {item.name}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {decrease ? null : (
        <Segmented
          value={direction}
          onChange={setDirection}
          options={[
            { id: 'lent', label: 'Мне должны' },
            { id: 'borrowed', label: 'Я должен' },
          ]}
        />
      )}

      <div>
        <div className="mb-2 flex items-center gap-2">
          <div className="app-input flex h-16 min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              aria-label="Сумма"
              maxLength={12}
              className="tabular h-full min-w-0 flex-1 bg-transparent outline-none placeholder:opacity-40"
              // Инлайн: глобальное `input { font: inherit }` сильнее утилит Tailwind.
              style={{ font: '600 2rem var(--font-display)' }}
            />
            {amount ? (
              <button
                type="button"
                onClick={() => setAmount('')}
                className="pressable flex h-9 w-9 items-center justify-center rounded-full"
                style={{ background: 'var(--fill-soft)', color: 'var(--app-hint)' }}
                aria-label="Очистить сумму"
              >
                <Icon name="x" size={16} strokeWidth={2.3} />
              </button>
            ) : null}
            <span className="text-xl font-semibold" style={{ color: 'var(--app-hint)' }}>
              {CURRENCIES.find((item) => item.id === currency)?.sign}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {QUICK_AMOUNTS.map((value) => (
            <Button
              key={value}
              size="sm"
              variant="tinted"
              haptic="selection"
              className="tabular !px-0"
              onClick={() => addQuick(value)}
            >
              +{value}
            </Button>
          ))}
        </div>
        {decrease && balance !== 0 ? (
          <Button
            size="sm"
            block
            variant="secondary"
            className="mt-1.5"
            onClick={() => setAmount(String(Math.abs(balance)).replace('.', ','))}
          >
            Вся сумма · {formatMoney(balance, currency)}
          </Button>
        ) : null}
      </div>

      {currencies.length > 1 ? (
        <Segmented value={currency} onChange={setCurrency} options={currencies} />
      ) : null}

      {person && after != null ? (
        <div
          className="tabular rounded-2xl px-4 py-3 text-[13px] leading-relaxed"
          style={{ background: 'var(--fill-soft)', color: 'var(--app-hint)' }}
        >
          Сейчас: {balanceText(balance, currency)}
          <br />
          Станет: <b style={{ color: 'var(--app-text)' }}>{balanceText(after, currency)}</b>
        </div>
      ) : null}

      <TextField
        label="За что"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Необязательно"
        maxLength={200}
      />

      {decrease ? null : <DateField label="Вернуть до" value={dueDate} onChange={setDueDate} />}

      <Button size="lg" block loading={busy} icon="check" onClick={submit}>
        {decrease ? 'Уменьшить долг' : 'Записать'}
      </Button>
    </div>
  );
}

function PersonForm({
  person,
  busy,
  onSubmit,
  onDelete,
}: {
  person: DebtPerson;
  busy: boolean;
  onSubmit: (input: DebtPersonInput) => void;
  onDelete: () => void;
}) {
  const { toast } = useFeedback();
  const [name, setName] = useState(person.name);
  const [note, setNote] = useState(person.note);
  const [dueDate, setDueDate] = useState(person.dueDate ?? '');

  function submit() {
    if (!name.trim()) {
      toast({ text: 'Напиши имя', tone: 'danger' });
      return;
    }
    onSubmit({ name: name.trim(), note: note.trim(), dueDate: dueDate || null });
  }

  return (
    <div className="space-y-4 pb-1">
      <TextField
        label="Имя"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
      />
      {person.balances.length > 0 ? (
        <DateField label="Вернуть до" value={dueDate} onChange={setDueDate} />
      ) : null}
      <TextArea
        label="Заметка"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Телефон, номер карты, договорённости…"
        maxLength={1000}
      />
      <Button size="lg" block loading={busy} icon="check" onClick={submit}>
        Сохранить
      </Button>
      <Button size="lg" block variant="danger" icon="trash" disabled={busy} onClick={onDelete}>
        Удалить с историей
      </Button>
    </div>
  );
}

/* ───────────────────────── Карточка человека ───────────────────────── */

function PersonDetail({
  person,
  busy,
  onEntry,
  onSettle,
  onEdit,
  onCopy,
  onDeleteEntry,
}: {
  person: DebtPerson;
  busy: boolean;
  onEntry: (mode: EntryMode) => void;
  onSettle: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onDeleteEntry: (entry: DebtEntry) => void;
}) {
  const hasDebt = person.balances.length > 0;
  const owesMe = person.balances.some((item) => item.amount > 0);
  return (
    <div className="space-y-4 pb-1">
      <div className="flex items-center gap-3.5">
        <Avatar name={person.name} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-xl font-semibold">{person.name}</h2>
          <div className="mt-1">
            {hasDebt ? <DueBadge person={person} /> : <Badge tone="success">В расчёте</Badge>}
          </div>
        </div>
        <Button variant="secondary" icon="edit" iconOnly aria-label="Изменить" onClick={onEdit} />
      </div>

      {hasDebt ? (
        <div className="rounded-[22px] px-4 py-3" style={{ background: 'var(--fill-soft)' }}>
          {person.balances.map((item) => (
            <div key={item.currency} className="flex items-baseline justify-between gap-3 py-1">
              <span className="text-[13px] font-semibold" style={{ color: 'var(--app-hint)' }}>
                {item.amount > 0 ? 'Тебе должны' : 'Ты должен'}
              </span>
              <span
                className="font-display tabular text-2xl font-semibold"
                style={{ color: amountColor(item.amount) }}
              >
                {formatMoney(item.amount, item.currency)}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {person.note ? (
        <p className="px-1 text-sm leading-relaxed break-words whitespace-pre-wrap">{person.note}</p>
      ) : null}

      <div className={`grid gap-2 ${hasDebt ? 'grid-cols-2' : ''}`}>
        <Button icon="plus" variant={hasDebt ? 'tinted' : 'primary'} onClick={() => onEntry('increase')}>
          Добавить
        </Button>
        {hasDebt ? (
          <>
            <Button icon="minus" onClick={() => onEntry('decrease')}>
              Уменьшить
            </Button>
            <Button
              icon="check"
              variant="secondary"
              disabled={busy}
              className={owesMe ? '' : 'col-span-2'}
              onClick={onSettle}
            >
              Закрыть долг
            </Button>
            {owesMe ? (
              <Button icon="copy" variant="secondary" onClick={onCopy}>
                Напомнить
              </Button>
            ) : null}
          </>
        ) : null}
      </div>

      <SectionHeader title="История" count={person.entries.length} />
      {person.entries.length === 0 ? (
        <p className="px-1 text-sm" style={{ color: 'var(--app-hint)' }}>
          Записей пока нет.
        </p>
      ) : (
        <div className="gift-list rounded-[22px]" style={{ background: 'var(--fill-soft)' }}>
          {person.entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              busy={busy}
              onDelete={() => onDeleteEntry(entry)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function HistoryTab({
  people,
  onOpen,
}: {
  people: DebtPerson[];
  onOpen: (personId: string) => void;
}) {
  const names = new Map(people.map((person) => [person.id, person.name]));
  const entries = people
    .flatMap((person) => person.entries)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const days: { title: string; entries: DebtEntry[] }[] = [];
  for (const entry of entries) {
    const title = formatDay(entry.createdAt);
    const last = days[days.length - 1];
    if (last?.title === title) {
      last.entries.push(entry);
    } else {
      days.push({ title, entries: [entry] });
    }
  }

  if (days.length === 0) {
    return (
      <EmptyState
        icon="history"
        title="История пуста"
        text="Здесь появятся все долги и возвраты."
      />
    );
  }
  return days.map((day) => (
    <section key={day.title} className="space-y-2.5">
      <SectionHeader title={day.title} />
      <Card padded={false} className="overflow-hidden">
        <div className="gift-list">
          {day.entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              personName={names.get(entry.personId)}
              onOpen={() => onOpen(entry.personId)}
            />
          ))}
        </div>
      </Card>
    </section>
  ));
}

/* ───────────────────────── Экран ───────────────────────── */

export function DebtsApp({ onBack }: DebtsAppProps) {
  const { initData } = useTelegram();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<DebtsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('debts');
  const [filter, setFilter] = useState<Filter>('all');
  const [sheet, setSheet] = useState<SheetState>(null);

  useEffect(() => {
    let alive = true;
    api
      .debtsOverview(initData)
      .then((result) => {
        if (alive) {
          setData(result);
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(errorText(err));
        }
      });
    return () => {
      alive = false;
    };
  }, [initData]);

  const people = useMemo(() => data?.people ?? [], [data]);
  const open = people.filter((person) => person.balances.length > 0);
  const settled = people.filter((person) => person.balances.length === 0);
  const visible = open.filter(
    (person) =>
      filter === 'all' ||
      person.balances.some((item) => (filter === 'owedToMe' ? item.amount > 0 : item.amount < 0)),
  );
  const overdue = open.filter((person) => (person.daysUntilDue ?? 0) < 0).length;

  const sheetPersonId =
    sheet?.kind === 'entryForm' ? sheet.personId : sheet ? sheet.id : null;
  const sheetPerson = people.find((person) => person.id === sheetPersonId) ?? null;

  const closeSheet = useCallback(() => {
    // Из формы возвращаемся к карточке человека, из карточки — к списку.
    setSheet((current) => {
      if (current?.kind === 'personForm') {
        return { kind: 'person', id: current.id };
      }
      if (current?.kind === 'entryForm' && current.personId) {
        return { kind: 'person', id: current.personId };
      }
      return null;
    });
  }, []);

  async function run(action: () => Promise<DebtsOverview>, success: string) {
    if (busy) {
      return false;
    }
    setBusy(true);
    try {
      setData(await action());
      toast({ text: success, tone: 'success' });
      return true;
    } catch (err) {
      toast({ text: errorText(err), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addEntry(input: DebtEntryInput) {
    const text = `${KIND_META[input.kind].label}: ${formatMoney(input.amount, input.currency)}`;
    if (await run(() => api.debtsAddEntry(initData, input), text)) {
      closeSheet();
    }
  }

  async function deleteEntry(entry: DebtEntry) {
    const ok = await confirm({
      title: 'Удалить запись?',
      text: `${KIND_META[entry.kind].label}: ${formatMoney(entry.amount, entry.currency)}. Остаток долга пересчитается.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (ok) {
      await run(() => api.debtsDeleteEntry(initData, entry.id), 'Запись удалена');
    }
  }

  async function savePerson(person: DebtPerson, input: DebtPersonInput) {
    if (await run(() => api.debtsSavePerson(initData, person.id, input), 'Сохранено')) {
      setSheet({ kind: 'person', id: person.id });
    }
  }

  async function settle(person: DebtPerson) {
    const ok = await confirm({
      title: 'Закрыть долг?',
      text: `${person.name}: ${person.balances
        .map((item) => balanceText(item.amount, item.currency))
        .join(', ')}. Долг обнулится, запись останется в истории.`,
      confirmLabel: 'Закрыть долг',
      icon: 'check',
    });
    if (ok) {
      await run(() => api.debtsSettle(initData, person.id), `${person.name}: в расчёте`);
    }
  }

  async function deletePerson(person: DebtPerson) {
    const ok = await confirm({
      title: `Удалить «${person.name}»?`,
      text: 'Долг и вся история с этим человеком удалятся безвозвратно.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (ok && (await run(() => api.debtsDeletePerson(initData, person.id), 'Удалено'))) {
      setSheet(null);
    }
  }

  async function copyReminder(person: DebtPerson) {
    const sums = person.balances
      .filter((item) => item.amount > 0)
      .map((item) => formatMoney(item.amount, item.currency))
      .join(' и ');
    const due =
      person.dueDate && (person.daysUntilDue ?? -1) >= 0
        ? ` Договаривались до ${formatYmd(person.dueDate)}.`
        : '';
    try {
      await navigator.clipboard.writeText(`Привет! Напоминаю про долг: ${sums}.${due}`);
      toast({ text: 'Текст напоминания скопирован', tone: 'success' });
    } catch {
      toast({ text: 'Не получилось скопировать', tone: 'danger' });
    }
  }

  const header = (
    <PageHeader
      onBack={onBack}
      icon={<AppIconTile slug="debts" />}
      eyebrow="Кто кому должен"
      title="Долги"
      subtitle={
        data
          ? open.length === 0
            ? 'Долгов нет'
            : `${open.length} ${pluralRu(open.length, 'человек', 'человека', 'человек')}${overdue ? ` · просрочено ${overdue}` : ''}`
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
    { id: 'debts', label: 'Долги', icon: 'wallet', badge: overdue || undefined },
    { id: 'history', label: 'История', icon: 'history' },
  ];
  const openPerson = (id: string) => setSheet({ kind: 'person', id });
  const newDebt = () => setSheet({ kind: 'entryForm', personId: null, mode: 'increase' });

  return (
    <div className="relative mx-auto w-full max-w-md">
      {header}

      <Shell tab={tab} onTabChange={setTab} tabs={tabs}>
        <div className="space-y-5">
          {!data ? (
            <LoadingCards count={3} height={110} />
          ) : tab === 'history' ? (
            <HistoryTab people={people} onOpen={openPerson} />
          ) : people.length === 0 ? (
            <EmptyState
              icon="wallet"
              title="Долгов нет"
              text="Запиши, кто и сколько тебе должен или сколько должен ты."
              action={
                <Button icon="plus" onClick={newDebt}>
                  Записать долг
                </Button>
              }
            />
          ) : (
            <>
              <TotalsHero data={data} />
              <Button size="lg" block icon="plus" onClick={newDebt}>
                Новый долг
              </Button>

              {open.length > 0 ? (
                <section className="space-y-3">
                  <Segmented
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { id: 'all', label: 'Все' },
                      { id: 'owedToMe', label: 'Мне должны' },
                      { id: 'iOwe', label: 'Я должен' },
                    ]}
                  />
                  {visible.length === 0 ? (
                    <p className="py-4 text-center text-sm" style={{ color: 'var(--app-hint)' }}>
                      Здесь пусто
                    </p>
                  ) : (
                    <div className="stagger space-y-3">
                      {visible.map((person) => (
                        <PersonCard
                          key={person.id}
                          person={person}
                          onOpen={() => openPerson(person.id)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ) : null}

              {settled.length > 0 ? (
                <section className="space-y-3">
                  <SectionHeader title="В расчёте" count={settled.length} />
                  <div className="space-y-3">
                    {settled.map((person) => (
                      <PersonCard
                        key={person.id}
                        person={person}
                        onOpen={() => openPerson(person.id)}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </Shell>

      <Sheet open={sheet?.kind === 'person' && sheetPerson !== null} onClose={closeSheet}>
        {sheetPerson ? (
          <PersonDetail
            person={sheetPerson}
            busy={busy}
            onEntry={(mode) => setSheet({ kind: 'entryForm', personId: sheetPerson.id, mode })}
            onSettle={() => void settle(sheetPerson)}
            onEdit={() => setSheet({ kind: 'personForm', id: sheetPerson.id })}
            onCopy={() => void copyReminder(sheetPerson)}
            onDeleteEntry={(entry) => void deleteEntry(entry)}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={sheet?.kind === 'entryForm'}
        onClose={closeSheet}
        title={
          sheet?.kind !== 'entryForm'
            ? null
            : !sheetPerson
              ? 'Новый долг'
              : `${sheet.mode === 'decrease' ? 'Уменьшить долг' : 'Добавить долг'} · ${sheetPerson.name}`
        }
      >
        {sheet?.kind === 'entryForm' ? (
          <EntryForm
            person={sheetPerson}
            people={people}
            mode={sheet.mode}
            busy={busy}
            onSubmit={(input) => void addEntry(input)}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={sheet?.kind === 'personForm' && sheetPerson !== null}
        onClose={closeSheet}
        title="Изменить"
      >
        {sheetPerson ? (
          <PersonForm
            person={sheetPerson}
            busy={busy}
            onSubmit={(input) => void savePerson(sheetPerson, input)}
            onDelete={() => void deletePerson(sheetPerson)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
