import { nextOccurrence } from './gifts.service';

describe('nextOccurrence', () => {
  const today = { year: 2026, month: 12, day: 22 };

  it('возвращает null без даты', () => {
    expect(nextOccurrence(null, null, today)).toBeNull();
  });

  it('сегодняшняя дата — 0 дней', () => {
    expect(nextOccurrence(12, 22, today)).toEqual({ date: '2026-12-22', daysUntil: 0 });
  });

  it('дата в этом году впереди', () => {
    expect(nextOccurrence(12, 31, today)).toEqual({ date: '2026-12-31', daysUntil: 9 });
  });

  it('прошедшая дата переносится на следующий год', () => {
    expect(nextOccurrence(1, 1, today)).toEqual({ date: '2027-01-01', daysUntil: 10 });
  });

  it('29 февраля в невисокосный год — 28 февраля', () => {
    expect(nextOccurrence(2, 29, today)?.date).toBe('2027-02-28');
    expect(nextOccurrence(2, 29, { year: 2027, month: 12, day: 1 })?.date).toBe('2028-02-29');
  });
});
