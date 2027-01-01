import { buildDigest, buildSnapshot, parseSnapshot } from './rates.digest';
import { HistoryDay, buildMonths, findPattern } from './rates.history';
import { fetchPriorbankEurBuy } from './rates.priorbank';
import { RatesService } from './rates.service';
import { fetchVisaUsdToEur } from './rates.visa';

jest.mock('./rates.priorbank');
jest.mock('./rates.visa');
const eur = jest.mocked(fetchPriorbankEurBuy);
const visa = jest.mocked(fetchVisaUsdToEur);

describe('снимок курсов', () => {
  it('читает новый и старый формат', () => {
    const rates = { visa: 0.9423, eurBuy: 3.15 };
    expect(parseSnapshot(buildSnapshot(rates))).toEqual(rates);
    expect(parseSnapshot('usd:2.97:3.085|eur:3.15:3.275')).toEqual({ visa: null, eurBuy: 3.15 });
    expect(parseSnapshot(null)).toEqual({ visa: null, eurBuy: null });
  });
});

describe('buildDigest', () => {
  it('показывает только курсы из расчёта и итог', () => {
    expect(buildDigest({ visa: 0.94, eurBuy: 3.15 }, { visa: 0.94, eurBuy: 3.1 })).toBe(
      [
        'Курс вывода',
        '',
        'Visa, USD → EUR: 0.94',
        'Приорбанк, EUR → BYN: 3.15 (было 3.1, ↑ +0.05)',
        '',
        'Итого за 1 USD, BYN: 2.961 (было 2.914, ↑ +0.047 лучше)',
      ].join('\n'),
    );
  });
});

describe('оценка лучше/хуже', () => {
  it('зависит только от итоговой суммы, а не от отдельных курсов', () => {
    const text = buildDigest({ visa: 0.93, eurBuy: 3.15 }, { visa: 0.95, eurBuy: 3.1 });
    expect(text).toContain('EUR → BYN: 3.15 (было 3.1, ↑ +0.05)');
    expect(text).toContain('Итого за 1 USD, BYN: 2.9295 (было 2.945, ↓ -0.0155 хуже)');
    expect(text).not.toContain('лучше');
  });
});

describe('история', () => {
  const day = (date: string, total: number): HistoryDay => ({ date, total, visa: 1, eurBuy: total });
  const month = (name: string, bestDay: number) =>
    Array.from({ length: 28 }, (_, i) =>
      day(`${name}-${String(i + 1).padStart(2, '0')}`, i + 1 === bestDay ? 3 : 2.9),
    );

  it('лучший день месяца — первый из одинаково лучших, свежий месяц сверху', () => {
    const months = buildMonths([
      day('2026-12-30', 2.9),
      day('2027-01-01', 2.9),
      day('2027-01-02', 2.95),
      day('2027-01-03', 2.95000001),
    ]);
    expect(months.map((item) => item.month)).toEqual(['2027-01', '2026-12']);
    expect(months[0].best.date).toBe('2027-01-02');
    expect(months[0].bestCount).toBe(2);
  });

  it('закономерность считается по завершённым месяцам', () => {
    const months = buildMonths([
      ...month('2026-10', 25),
      ...month('2026-11', 28),
      ...month('2026-12', 3),
      ...month('2027-01', 2),
    ]);
    expect(findPattern(months, '2027-01')).toMatchObject({
      ready: true,
      months: 3,
      counts: { start: 1, middle: 0, end: 2 },
    });
    expect(findPattern(months, '2026-12').ready).toBe(false);
  });
});

describe('RatesService', () => {
  function setup(notifiedSnapshot: string | null) {
    const sendMessage = jest.fn().mockResolvedValue(undefined);
    const upsert = jest.fn();
    const payoutDay = { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() };
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new RatesService(
      {
        cardRateSnapshot: {
          findUnique: () => Promise.resolve({ notifiedSnapshot }),
          upsert,
        },
        payoutDay,
        rateWatch: { findMany },
      } as never,
      { sendMessage } as never,
      { listSubscriberIds: () => Promise.resolve([1]) } as never,
    );
    return { service, sendMessage, upsert, findMany, payoutDay };
  }

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-04T12:00:00+03:00'));
    eur.mockResolvedValue(3.15);
    visa.mockResolvedValue({ rate: 0.94, source: 'visa' });
  });
  afterEach(() => jest.useRealTimers());

  it('молчит, если курсы расчёта не изменились', async () => {
    const { service, sendMessage } = setup('visa:0.94|eur:3.15');
    await service.sendHourlyDigest();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('пишет об изменении и запоминает отправленное', async () => {
    const { service, sendMessage, upsert } = setup('visa:0.94|eur:3.1');
    await service.sendHourlyDigest();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][0].update.notifiedSnapshot).toBe('visa:0.94|eur:3.15');
  });

  it('запасной курс вместо Visa не считается изменением', async () => {
    visa.mockResolvedValue({ rate: 0.9, source: 'fallback' });
    const { service, sendMessage } = setup('visa:0.94|eur:3.15');
    await service.sendHourlyDigest();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('о новом курсе Visa ночью не пишет', async () => {
    jest.setSystemTime(new Date('2027-01-04T03:00:00+03:00'));
    const { service, sendMessage } = setup('visa:0.93|eur:3.15');
    await service.sendHourlyDigest();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('история: худший курс дня не затирает лучший', async () => {
    const { service, payoutDay } = setup(null);
    payoutDay.findUnique.mockResolvedValue({ bestVisaRate: 0.94, bestEurBuy: 3.2 });
    await service.recordDay();
    expect(payoutDay.upsert.mock.calls[0][0]).toMatchObject({
      where: { date: '2027-01-04' },
      update: { visaRate: 0.94, eurBuy: 3.15 },
    });
    expect(payoutDay.upsert.mock.calls[0][0].update).not.toHaveProperty('bestEurBuy');
  });

  it('история: запасной курс и ночь не записываются', async () => {
    visa.mockResolvedValue({ rate: 0.9, source: 'fallback' });
    const first = setup(null);
    await first.service.recordDay();
    expect(first.payoutDay.upsert).not.toHaveBeenCalled();

    visa.mockResolvedValue({ rate: 0.94, source: 'visa' });
    jest.setSystemTime(new Date('2027-01-04T03:00:00+03:00'));
    const second = setup(null);
    await second.service.recordDay();
    expect(second.payoutDay.upsert).not.toHaveBeenCalled();
  });

  it('калькулятор: USD → EUR → BYN', async () => {
    const result = await setup(null).service.calculate(1000);
    expect(result).toMatchObject({ ok: true, eurAmount: 940, eurBuy: 3.15 });
    expect(result.ok && result.total).toBeCloseTo(2961);
  });

  it('планка: одно сообщение, пауза на сегодня соблюдается', async () => {
    const { service, sendMessage, findMany } = setup(null);
    findMany.mockResolvedValue([
      { userId: 1n, threshold: 3.1, mutedOn: null },
      { userId: 2n, threshold: 3.1, mutedOn: '2027-01-04' },
    ]);
    await service.checkThresholds();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][0]).toBe(1);
  });
});
