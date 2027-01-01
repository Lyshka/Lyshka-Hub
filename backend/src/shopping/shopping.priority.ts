import { addDaysToYmd, formatYmd, zonedDateTimeToUtc } from '../common/calendar';

export const SHOPPING_PRIORITIES = ['urgent', 'soon', 'normal', 'someday'] as const;
export type ShoppingPriority = (typeof SHOPPING_PRIORITIES)[number];

type PriorityMeta = {
  label: string;
  emoji: string;
  /** За сколько дней надо купить; null — без срока. */
  dueInDays: number | null;
  /** Раз в сколько дней напоминать; 0 — несколько раз в день. */
  everyDays: number;
  dueText: string;
  remindText: string;
};

/** Важность задаёт и срок покупки, и частоту напоминаний. */
export const PRIORITY_META: Record<ShoppingPriority, PriorityMeta> = {
  urgent: {
    label: 'Срочно',
    emoji: '🔴',
    dueInDays: 1,
    everyDays: 0,
    dueText: 'купить до завтра',
    remindText: 'напоминаю 3 раза в день',
  },
  soon: {
    label: 'Скоро',
    emoji: '🟠',
    dueInDays: 3,
    everyDays: 1,
    dueText: 'купить за 3 дня',
    remindText: 'напоминаю каждый день',
  },
  normal: {
    label: 'Не спеша',
    emoji: '🟣',
    dueInDays: 14,
    everyDays: 3,
    dueText: 'купить за 2 недели',
    remindText: 'напоминаю раз в 3 дня',
  },
  someday: {
    label: 'Когда-нибудь',
    emoji: '⚪️',
    dueInDays: null,
    everyDays: 14,
    dueText: 'без срока',
    remindText: 'напоминаю раз в 2 недели',
  },
};

const MORNING_HOUR = 10;
const URGENT_HOURS = [MORNING_HOUR, 14, 19];
/** Срочное напоминание не приходит сразу после добавления или предыдущего. */
const URGENT_GAP_MS = 60 * 60 * 1000;

export function dueDateFor(priority: ShoppingPriority, from: Date, timeZone: string) {
  const days = PRIORITY_META[priority].dueInDays;
  return days == null ? null : addDaysToYmd(formatYmd(from, timeZone), days);
}

/**
 * Когда напомнить в следующий раз. В день срока напоминание приходит
 * обязательно, а начиная с него — каждый день, пока не куплено.
 */
export function nextRemindAt(
  priority: ShoppingPriority,
  dueDate: string | null,
  from: Date,
  timeZone: string,
): Date {
  const today = formatYmd(from, timeZone);
  const tomorrow = addDaysToYmd(today, 1);
  const { everyDays } = PRIORITY_META[priority];

  if (everyDays === 0) {
    const slot = URGENT_HOURS.map((hour) => zonedDateTimeToUtc(today, timeZone, hour)).find(
      (at) => at.getTime() >= from.getTime() + URGENT_GAP_MS,
    );
    return slot ?? zonedDateTimeToUtc(tomorrow, timeZone, MORNING_HOUR);
  }

  let day = addDaysToYmd(today, everyDays);
  if (dueDate && dueDate < day) {
    day = dueDate > today ? dueDate : tomorrow;
  }
  return zonedDateTimeToUtc(day, timeZone, MORNING_HOUR);
}
