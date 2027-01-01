import { formatRate } from './rates.digest';

export type HistoryDay = { date: string; visa: number; eurBuy: number; total: number };

export type HistoryMonth = {
  /** YYYY-MM */
  month: string;
  days: HistoryDay[];
  /** Первый из лучших дней месяца. */
  best: HistoryDay;
  /** Сколько дней держался такой же лучший курс. */
  bestCount: number;
};

export type MonthPart = 'start' | 'middle' | 'end';

/** Меньше — это ещё не закономерность. */
const PATTERN_MIN_MONTHS = 3;
/** Месяц, где почти нет данных, в закономерности не участвует. */
const PATTERN_MIN_DAYS = 15;

function sameRate(a: HistoryDay, b: HistoryDay) {
  return formatRate(a.total) === formatRate(b.total);
}

/** Дни по возрастанию даты → месяцы, свежие сверху. */
export function buildMonths(days: HistoryDay[]): HistoryMonth[] {
  const byMonth = new Map<string, HistoryDay[]>();
  for (const day of days) {
    const month = day.date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), day]);
  }
  return [...byMonth]
    .map(([month, list]) => {
      const best = list.reduce((top, day) =>
        day.total > top.total && !sameRate(day, top) ? day : top,
      );
      return { month, days: list, best, bestCount: list.filter((day) => sameRate(day, best)).length };
    })
    .reverse();
}

export function monthPart(date: string): MonthPart {
  const day = Number(date.slice(8));
  return day <= 10 ? 'start' : day <= 20 ? 'middle' : 'end';
}

/** В какой части месяца лучший курс бывал чаще; текущий месяц ещё не закончился и не считается. */
export function findPattern(months: HistoryMonth[], currentMonth: string) {
  const finished = months.filter(
    (item) => item.month < currentMonth && item.days.length >= PATTERN_MIN_DAYS,
  );
  const counts = { start: 0, middle: 0, end: 0 };
  for (const item of finished) {
    counts[monthPart(item.best.date)] += 1;
  }
  return {
    ready: finished.length >= PATTERN_MIN_MONTHS,
    months: finished.length,
    needMonths: PATTERN_MIN_MONTHS,
    counts,
  };
}
