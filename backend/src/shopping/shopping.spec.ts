import { dueDateFor, nextRemindAt } from './shopping.priority';
import { ShoppingReminders, buildReminderText } from './shopping.reminders';
import { ShoppingService } from './shopping.service';

const TZ = 'Europe/Moscow'; // UTC+3
const at = (local: string) => new Date(`${local}:00+03:00`);

describe('dueDateFor', () => {
  it('срок зависит от важности и считается по местной дате', () => {
    const now = at('2027-01-30T00:30');
    expect(dueDateFor('urgent', now, TZ)).toBe('2027-01-31');
    expect(dueDateFor('soon', now, TZ)).toBe('2027-02-02');
    expect(dueDateFor('normal', now, TZ)).toBe('2027-02-13');
    expect(dueDateFor('someday', now, TZ)).toBeNull();
  });
});

describe('nextRemindAt', () => {
  it('срочное — в 10, 14 и 19, но не раньше чем через час', () => {
    const next = (time: string) => nextRemindAt('urgent', '2027-01-11', at(`2027-01-10T${time}`), TZ);
    expect(next('08:00')).toEqual(at('2027-01-10T10:00'));
    expect(next('10:00')).toEqual(at('2027-01-10T14:00'));
    expect(next('13:30')).toEqual(at('2027-01-10T19:00'));
    expect(next('19:00')).toEqual(at('2027-01-11T10:00'));
  });

  it('остальные — утром через свой интервал', () => {
    const now = at('2027-01-10T15:00');
    expect(nextRemindAt('soon', '2027-01-13', now, TZ)).toEqual(at('2027-01-11T10:00'));
    expect(nextRemindAt('normal', '2027-01-24', now, TZ)).toEqual(at('2027-01-13T10:00'));
    expect(nextRemindAt('someday', null, now, TZ)).toEqual(at('2027-01-24T10:00'));
  });

  it('в день срока напоминает обязательно, потом каждый день', () => {
    const next = (day: string) => nextRemindAt('normal', '2027-01-24', at(`${day}T10:00`), TZ);
    expect(next('2027-01-22')).toEqual(at('2027-01-24T10:00'));
    expect(next('2027-01-24')).toEqual(at('2027-01-25T10:00'));
    expect(next('2027-01-28')).toEqual(at('2027-01-29T10:00'));
  });
});

describe('buildReminderText', () => {
  const item = (title: string, priority: string, dueDate: string | null = null) => ({
    title,
    priority,
    dueDate,
  });

  it('группирует по важности', () => {
    expect(
      buildReminderText(
        [item('Лампа', 'someday'), item('Молоко', 'urgent', '2027-01-09')],
        '2027-01-10',
      ),
    ).toBe(
      '🛒 Не забудь купить\n\n🔴 Срочно\n• Молоко (просрочено на 1 дн.)\n\n⚪️ Когда-нибудь\n• Лампа',
    );
  });

  it('длинный список обрезается и влезает в сообщение Telegram', () => {
    const items = Array.from({ length: 20 }, () =>
      item('т'.repeat(120), 'soon', '2027-01-01'),
    );
    const text = buildReminderText(items, '2027-01-10');
    expect(text).toContain('И ещё 5');
    expect(text.length).toBeLessThan(4096);
  });
});

describe('ShoppingService.addItems', () => {
  it('добавляет список по порядку и пропускает пустые строки', async () => {
    const createMany = jest.fn();
    const service = new ShoppingService({
      shoppingItem: { createMany },
      userSettings: { findUnique: () => Promise.resolve({ timezone: TZ }) },
    } as never);
    await service.addItems(1, { titles: [' Молоко ', '', 'Хлеб  белый'], priority: 'soon' });
    const { data } = createMany.mock.calls[0][0];
    expect(data.map((item: { title: string }) => item.title)).toEqual(['Молоко', 'Хлеб белый']);
    expect(data[0].createdAt < data[1].createdAt).toBe(true);

    await expect(service.addItems(1, { titles: [' '], priority: 'soon' })).rejects.toThrow(
      'Напиши, что купить',
    );
  });
});

describe('ShoppingReminders.remind', () => {
  const row = (id: string, userId: bigint) => ({
    id,
    userId,
    title: id,
    priority: 'soon',
    dueDate: '2027-01-13',
    nextRemindAt: at('2027-01-10T10:00'),
    user: { settings: { timezone: TZ } },
  });

  function setup(sendMessage: jest.Mock) {
    const updateMany = jest.fn();
    const findMany = jest.fn().mockResolvedValue([row('a', 1n), row('b', 2n), row('c', 1n)]);
    const reminders = new ShoppingReminders(
      { shoppingItem: { findMany, updateMany } } as never,
      { sendMessage, getWebAppUrl: () => null } as never,
      { listSubscriberIds: () => Promise.resolve([1, 2]) } as never,
    );
    return { reminders, updateMany };
  }

  beforeEach(() => jest.useFakeTimers().setSystemTime(at('2027-01-10T10:00')));
  afterEach(() => jest.useRealTimers());

  it('каждому пользователю уходит одно сообщение только с его покупками', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const { reminders, updateMany } = setup(send);
    await reminders.remind();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toBe(1);
    expect(send.mock.calls[0][1]).toContain('• a');
    expect(send.mock.calls[0][1]).toContain('• c');
    expect(send.mock.calls[0][1]).not.toContain('• b');
    expect(updateMany).toHaveBeenCalledTimes(3);
  });

  it('при сбое сети повторяет позже, при блокировке бота — переносит', async () => {
    const send = jest
      .fn()
      .mockRejectedValueOnce(new Error('ETIMEDOUT'))
      .mockRejectedValueOnce({ response: { error_code: 403 } });
    const { reminders, updateMany } = setup(send);
    await reminders.remind();
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(updateMany.mock.calls[0][0].where.id).toBe('b');
  });

  it('ночью молчит', async () => {
    jest.setSystemTime(at('2027-01-10T23:00'));
    const send = jest.fn();
    await setup(send).reminders.remind();
    expect(send).not.toHaveBeenCalled();
  });
});
