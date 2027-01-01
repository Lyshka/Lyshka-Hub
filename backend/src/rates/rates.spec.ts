import { buildDigest, buildSnapshot, parseSnapshot } from './rates.digest';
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
        'Приорбанк, EUR → BYN: 3.15 (было 3.1, ↑ +0.05 лучше)',
        '',
        'Итого за 1 USD, BYN: 2.961 (было 2.914, ↑ +0.047 лучше)',
      ].join('\n'),
    );
  });
});

describe('RatesService', () => {
  function setup(notifiedSnapshot: string | null) {
    const sendMessage = jest.fn().mockResolvedValue(undefined);
    const update = jest.fn();
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new RatesService(
      {
        cardRateSnapshot: {
          findUnique: () => Promise.resolve({ eurBuy: 3.15, visaRate: 0.94, notifiedSnapshot }),
          upsert: jest.fn(),
          update,
        },
        rateWatch: { findMany },
      } as never,
      { sendMessage } as never,
      { listSubscriberIds: () => Promise.resolve([1]) } as never,
    );
    return { service, sendMessage, update, findMany };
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
    const { service, sendMessage, update } = setup('visa:0.94|eur:3.1');
    await service.sendHourlyDigest();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0].data.notifiedSnapshot).toBe('visa:0.94|eur:3.15');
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
