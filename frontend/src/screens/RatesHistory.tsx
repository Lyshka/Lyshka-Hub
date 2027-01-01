import { useState, type PointerEvent } from 'react';
import type { RatesDay, RatesMonth, RatesOverview } from '../api/client';
import { Icon } from '../components/Icon';
import { Badge, Card, EmptyState, IconTile, ListRow, SectionHeader } from '../components/ui';
import { formatRate } from '../lib/format';
import { pluralRu } from '../lib/plural';

/* ───────────────────────── Хелперы ───────────────────────── */

function parseYmd(ymd: string) {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function formatDay(ymd: string, weekday = false) {
  const date = parseYmd(ymd);
  const text = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  return weekday ? `${text}, ${date.toLocaleDateString('ru-RU', { weekday: 'short' })}` : text;
}

function formatMonth(month: string) {
  const date = parseYmd(`${month}-01`);
  const name = date.toLocaleDateString('ru-RU', { month: 'long' });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${date.getFullYear()}`;
}

function dayNumber(day: RatesDay) {
  return Number(day.date.slice(8));
}

/* ───────────────────────── График месяца ───────────────────────── */

const W = 340;
const H = 150;
const LEFT = 44;
const RIGHT = 12;
const TOP = 14;
const BOTTOM = 24;

function MonthChart({
  month,
  selected,
  onSelect,
}: {
  month: RatesMonth;
  selected: RatesDay;
  onSelect: (day: RatesDay) => void;
}) {
  const { days, best } = month;
  const [year, monthIndex] = month.month.split('-').map(Number);
  const lastDay = new Date(year, monthIndex, 0).getDate();
  const min = Math.min(...days.map((day) => day.total));
  const max = best.total;
  const flat = formatRate(min) === formatRate(max);

  const x = (day: RatesDay) =>
    LEFT + ((dayNumber(day) - 1) / (lastDay - 1)) * (W - LEFT - RIGHT);
  const y = (day: RatesDay) =>
    flat
      ? (TOP + H - BOTTOM) / 2
      : TOP + ((max - day.total) / (max - min)) * (H - TOP - BOTTOM);

  // Пропущенный день — разрыв линии, а не выдуманное значение.
  const path = days
    .map((day, index) => {
      const joined = index > 0 && dayNumber(day) - dayNumber(days[index - 1]) === 1;
      return `${joined ? 'L' : 'M'}${x(day).toFixed(1)} ${y(day).toFixed(1)}`;
    })
    .join('');

  function pick(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * W;
    onSelect(days.reduce((near, day) => (Math.abs(x(day) - at) < Math.abs(x(near) - at) ? day : near)));
  }

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block w-full"
      style={{ touchAction: 'pan-y' }}
      role="img"
      aria-label={`Курс по дням, ${formatMonth(month.month)}. Лучший — ${formatRate(best.total)} BYN, ${formatDay(best.date)}`}
      onPointerDown={pick}
      onPointerMove={pick}
    >
      {(flat ? [best] : [best, days.find((day) => day.total === min) ?? best]).map((day) => (
        <g key={day.date}>
          <line x1={LEFT} x2={W - RIGHT} y1={y(day)} y2={y(day)} stroke="var(--app-border)" />
          <text
            x={LEFT - 8}
            y={y(day) + 3.5}
            textAnchor="end"
            fontSize="10.5"
            className="tabular"
            fill="var(--app-hint)"
          >
            {formatRate(day.total)}
          </text>
        </g>
      ))}
      {[1, 10, 20, lastDay].map((day) => (
        <text
          key={day}
          x={LEFT + ((day - 1) / (lastDay - 1)) * (W - LEFT - RIGHT)}
          y={H - 6}
          textAnchor="middle"
          fontSize="10.5"
          fill="var(--app-hint)"
        >
          {day}
        </text>
      ))}
      <line
        x1={x(selected)}
        x2={x(selected)}
        y1={TOP - 6}
        y2={H - BOTTOM + 4}
        stroke="var(--app-hint)"
        strokeDasharray="2 3"
      />
      <path
        d={path}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {days.length <= 10 || selected !== best
        ? days
            .filter((day) => days.length <= 10 || day === selected)
            .map((day) => (
              <circle key={day.date} cx={x(day)} cy={y(day)} r="4" fill="var(--accent)" />
            ))
        : null}
      <circle
        cx={x(best)}
        cy={y(best)}
        r="6"
        fill="var(--app-success)"
        stroke="var(--app-surface)"
        strokeWidth="2"
      />
    </svg>
  );
}

function MonthCard({ month }: { month: RatesMonth }) {
  const { best, bestCount } = month;
  const [selected, setSelected] = useState(best);
  const [open, setOpen] = useState(false);

  return (
    <Card className="overflow-hidden" padded={false}>
      <div className="px-5 pt-5">
        <p className="text-[12px] font-bold tracking-wider uppercase" style={{ color: 'var(--accent)' }}>
          Лучший день · {formatMonth(month.month)}
        </p>
        <p className="font-display mt-1 text-[1.7rem] leading-tight font-semibold">
          {formatDay(best.date, true)}
        </p>
        <p className="tabular mt-0.5 text-sm" style={{ color: 'var(--app-hint)' }}>
          {formatRate(best.total)} BYN за 1 USD
          {bestCount > 1
            ? ` · такой курс был ${bestCount} ${pluralRu(bestCount, 'день', 'дня', 'дней')}`
            : ''}
        </p>
      </div>

      <div className="px-3 pt-4">
        <MonthChart month={month} selected={selected} onSelect={setSelected} />
      </div>

      <div
        className="mx-5 mt-2 mb-4 flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
        style={{ background: 'var(--fill-soft)' }}
      >
        <div className="min-w-0">
          <p className="text-[14px] font-semibold">{formatDay(selected.date, true)}</p>
          <p className="tabular text-[12px]" style={{ color: 'var(--app-hint)' }}>
            Visa {formatRate(selected.visa)} × Приорбанк {formatRate(selected.eurBuy)}
          </p>
        </div>
        <span className="font-display tabular shrink-0 text-lg font-semibold">
          {formatRate(selected.total)}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="pressable flex w-full items-center justify-center gap-1.5 py-3 text-[13px] font-semibold"
        style={{ borderTop: '1px solid var(--app-border)', color: 'var(--accent)' }}
      >
        {open ? 'Скрыть дни' : 'Все дни'}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={15} strokeWidth={2.4} />
      </button>
      {open ? (
        <table className="tabular w-full text-[13.5px]">
          <tbody>
            {[...month.days].reverse().map((day) => (
              <tr key={day.date} style={{ borderTop: '1px solid var(--app-border)' }}>
                <td className="py-2.5 pl-5">{formatDay(day.date, true)}</td>
                <td className="py-2.5 text-right">
                  {formatRate(day.total) === formatRate(best.total) ? (
                    <Badge tone="success">лучший</Badge>
                  ) : (
                    <span style={{ color: 'var(--app-hint)' }}>
                      {formatRate(day.total - best.total)}
                    </span>
                  )}
                </td>
                <td className="py-2.5 pr-5 text-right font-semibold">{formatRate(day.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Card>
  );
}

/* ───────────────────────── Закономерность ───────────────────────── */

const PARTS = [
  { id: 'start', label: 'Начало месяца', hint: '1–10 число' },
  { id: 'middle', label: 'Середина', hint: '11–20 число' },
  { id: 'end', label: 'Конец месяца', hint: 'с 21 числа' },
] as const;

function PatternCard({ pattern }: { pattern: RatesOverview['pattern'] }) {
  if (!pattern.ready) {
    return (
      <Card className="flex items-center gap-3">
        <IconTile icon="sparkle" />
        <p className="min-w-0 flex-1 text-[13px] leading-relaxed" style={{ color: 'var(--app-hint)' }}>
          Когда накопится {pattern.needMonths} полных месяца, здесь будет видно, в какой части месяца
          курс обычно лучше. Сейчас: {pattern.months} из {pattern.needMonths}.
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <p className="text-[15px] font-semibold">Когда курс бывал лучшим</p>
      <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--app-hint)' }}>
        По {pattern.months} {pluralRu(pattern.months, 'месяцу', 'месяцам', 'месяцам')}
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {PARTS.map((part) => (
          <div
            key={part.id}
            className="rounded-2xl px-2 py-3 text-center"
            style={{ background: 'var(--fill-soft)' }}
          >
            <p className="font-display tabular text-xl font-semibold">{pattern.counts[part.id]}</p>
            <p className="mt-0.5 text-[12px] font-semibold">{part.label}</p>
            <p className="text-[11px]" style={{ color: 'var(--app-hint)' }}>
              {part.hint}
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ───────────────────────── Вкладка ───────────────────────── */

export function RatesHistory({
  months,
  pattern,
}: {
  months: RatesMonth[];
  pattern: RatesOverview['pattern'];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const month = months.find((item) => item.month === picked) ?? months[0];

  if (!month) {
    return (
      <EmptyState
        icon="calendar"
        title="История копится"
        text="Курс записывается каждый день с 9 до 22. Первый день скоро появится здесь."
      />
    );
  }

  return (
    <div className="space-y-5">
      <MonthCard key={month.month} month={month} />
      <PatternCard pattern={pattern} />
      {months.length > 1 ? (
        <section className="space-y-3">
          <SectionHeader title="Лучшие дни по месяцам" />
          <Card padded={false} className="divide-y divide-[var(--glass-edge)]">
            {months.map((item) => (
              <ListRow
                key={item.month}
                onClick={() => {
                  setPicked(item.month);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                title={formatDay(item.best.date, true)}
                subtitle={formatMonth(item.month)}
                right={
                  <span className="flex items-center gap-2">
                    <span className="font-display tabular font-semibold">
                      {formatRate(item.best.total)}
                    </span>
                    <Icon
                      name={item === month ? 'check' : 'chevron-right'}
                      size={16}
                      style={{ color: item === month ? 'var(--accent)' : 'var(--app-hint)' }}
                    />
                  </span>
                }
              />
            ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}
