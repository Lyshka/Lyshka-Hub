import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { RateWatch } from '@prisma/client';
import { Markup } from 'telegraf';
import { AppsService } from '../apps/apps.service';
import { BotService } from '../bot/bot.service';
import { formatYmd, localNowParts } from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import { buildDigest, buildSnapshot, formatRate, parseSnapshot } from './rates.digest';
import { RATE_WATCH_KEY } from './rates.dto';
import { buildMonths, findPattern } from './rates.history';
import { fetchPriorbankEurBuy } from './rates.priorbank';
import { fetchVisaUsdToEur, type VisaUsdEur } from './rates.visa';

const TIME_ZONE = 'Europe/Minsk';
const SNAPSHOT_ID = 'priorbank-card';
const MINUTE_MS = 60_000;
const EUR_TTL_MS = MINUTE_MS;
/** Visa меняет курс раз в сутки; запасной источник перепроверяем чаще. */
const VISA_TTL_MS = 30 * MINUTE_MS;
const VISA_RETRY_MS = 5 * MINUTE_MS;
const VISA_KEEP_MS = 24 * 60 * MINUTE_MS;
/** Курс старше часа в историю не пишем: источник мог не отвечать. */
const FRESH_MS = 60 * MINUTE_MS;
/**
 * День курса. Visa обновляется ночью, Приорбанк — около 8:30: о новом курсе Visa
 * пишем днём, а в историю не попадает вчерашний курс, доживший до утра.
 */
const DAY_START_HOUR = 9;
const DAY_END_HOUR = 22;

export const RATES_SEEN_PREFIX = 'rates:seen:';

function isDaytime() {
  const { hour } = localNowParts(TIME_ZONE);
  return hour >= DAY_START_HOUR && hour < DAY_END_HOUR;
}

@Injectable()
export class RatesService {
  private eurBuy: number | null = null;
  private eurAt = 0;
  private visa: VisaUsdEur | null = null;
  private visaAt = 0;
  private visaCheckedAt = 0;
  private thresholdReached = false;
  private readonly lastAlertSentAt = new Map<number, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly botService: BotService,
    private readonly appsService: AppsService,
  ) {}

  async overview(userId: number) {
    const [visa, eurBuy, watch] = await Promise.all([
      this.getVisa(),
      this.getEurBuy(),
      this.ensureWatch(userId),
    ]);
    const today = formatYmd(new Date(), TIME_ZONE);
    const days = await this.prisma.payoutDay.findMany({ orderBy: { date: 'asc' } });
    const before = days.filter((day) => day.date < today).at(-1);
    const months = buildMonths(
      days.map((day) => ({
        date: day.date,
        visa: day.bestVisaRate,
        eurBuy: day.bestEurBuy,
        total: day.bestVisaRate * day.bestEurBuy,
      })),
    );

    return {
      visa: visa ? { rate: visa.rate, source: visa.source } : null,
      eurBuy,
      // Запасной курс с прошлым курсом Visa не сравниваем.
      previous:
        before && visa?.source === 'visa'
          ? { date: before.date, visa: before.visaRate, eurBuy: before.eurBuy }
          : null,
      months,
      pattern: findPattern(months, today.slice(0, 7)),
      watch: this.serializeWatch(watch, eurBuy),
    };
  }

  async updateWatch(userId: number, data: { enabled?: boolean; threshold?: number | null }) {
    await this.ensureWatch(userId);
    const updated = await this.prisma.rateWatch.update({
      where: { userId_key: { userId: BigInt(userId), key: RATE_WATCH_KEY } },
      data: { enabled: data.enabled, threshold: data.threshold },
    });
    return this.serializeWatch(updated, await this.getEurBuy());
  }

  async calculate(amountUsd: number) {
    const [visa, eurBuy] = await Promise.all([this.getVisa(), this.getEurBuy(true)]);
    if (!visa || eurBuy == null) {
      return { ok: false as const, error: 'Не удалось получить курсы для расчёта' };
    }
    const eurAmount = amountUsd * visa.rate;
    return {
      ok: true as const,
      amountUsd,
      visa: { rate: visa.rate, source: visa.source },
      eurAmount,
      eurBuy,
      total: eurAmount * eurBuy,
    };
  }

  muteWatchForToday(userId: number) {
    return this.prisma.rateWatch.updateMany({
      where: { userId: BigInt(userId), key: RATE_WATCH_KEY },
      data: { mutedOn: formatYmd(new Date(), TIME_ZONE) },
    });
  }

  @Cron('0 * * * *', { timeZone: TIME_ZONE })
  async sendHourlyDigest() {
    const [visa, eurBuy] = await Promise.all([this.getVisa(), this.getEurBuy(true)]);
    if (eurBuy == null) {
      return;
    }
    const row = await this.prisma.cardRateSnapshot.findUnique({ where: { id: SNAPSHOT_ID } });
    const notified = parseSnapshot(row?.notifiedSnapshot);
    // Запасной курс — не повод писать: оставляем последний известный курс Visa.
    const rates = { visa: visa?.source === 'visa' ? visa.rate : notified.visa, eurBuy };

    const snapshot = buildSnapshot(rates);
    if (snapshot === buildSnapshot(notified)) {
      return;
    }
    const onlyVisaChanged = snapshot === buildSnapshot({ ...notified, visa: rates.visa });
    if (onlyVisaChanged && !isDaytime()) {
      return;
    }

    const text = buildDigest(rates, notified);
    const subscribers = await this.appsService.listSubscriberIds('rates');
    let sent = false;
    for (const chatId of subscribers) {
      try {
        await this.botService.sendMessage(chatId, text);
        sent = true;
      } catch {
        //
      }
    }

    if (sent || subscribers.length === 0) {
      await this.prisma.cardRateSnapshot.upsert({
        where: { id: SNAPSHOT_ID },
        create: { id: SNAPSHOT_ID, notifiedSnapshot: snapshot },
        update: { notifiedSnapshot: snapshot },
      });
    }
  }

  /** Копит историю: последний и самый выгодный курс каждого дня. */
  @Cron('*/5 * * * *', { timeZone: TIME_ZONE })
  async recordDay() {
    if (!isDaytime()) {
      return;
    }
    const [visa, eurBuy] = await Promise.all([this.getVisa(), this.getEurBuy()]);
    const now = Date.now();
    if (
      visa?.source !== 'visa' ||
      eurBuy == null ||
      now - this.visaAt > FRESH_MS ||
      now - this.eurAt > FRESH_MS
    ) {
      return;
    }
    const date = formatYmd(new Date(), TIME_ZONE);
    const current = { visaRate: visa.rate, eurBuy };
    const best = { bestVisaRate: visa.rate, bestEurBuy: eurBuy };
    const row = await this.prisma.payoutDay.findUnique({ where: { date } });
    const improved = !row || visa.rate * eurBuy > row.bestVisaRate * row.bestEurBuy;
    await this.prisma.payoutDay.upsert({
      where: { date },
      create: { date, ...current, ...best },
      update: improved ? { ...current, ...best } : current,
    });
  }

  @Cron('*/5 * * * *', { timeZone: TIME_ZONE })
  async checkThresholds() {
    const eurBuy = await this.getEurBuy(true);
    if (eurBuy == null) {
      return;
    }
    const reached = await this.prisma.rateWatch.findMany({
      where: { key: RATE_WATCH_KEY, enabled: true, threshold: { lte: eurBuy } },
    });
    this.thresholdReached = reached.length > 0;
    for (const watch of reached) {
      await this.sendWatchAlert(watch, eurBuy);
    }
  }

  @Cron('* * * * *', { timeZone: TIME_ZONE })
  async sendMinuteAlerts() {
    if (this.thresholdReached) {
      await this.checkThresholds();
    }
  }

  private async sendWatchAlert(watch: RateWatch, eurBuy: number) {
    if (watch.threshold == null || watch.mutedOn === formatYmd(new Date(), TIME_ZONE)) {
      return;
    }
    const userId = Number(watch.userId);
    const now = Date.now();
    if (now - (this.lastAlertSentAt.get(userId) ?? 0) < 50_000) {
      return;
    }
    this.lastAlertSentAt.set(userId, now);

    try {
      await this.botService.sendMessage(
        userId,
        [
          'Приорбанк: покупка EUR достигла планки',
          '',
          `Сейчас: ${formatRate(eurBuy)} BYN`,
          `Планка: ${formatRate(watch.threshold)} BYN`,
        ].join('\n'),
        Markup.inlineKeyboard([
          Markup.button.callback(
            'Увидел, хватит на сегодня',
            `${RATES_SEEN_PREFIX}${RATE_WATCH_KEY}`,
          ),
        ]),
      );
    } catch {
      //
    }
  }

  private ensureWatch(userId: number) {
    const key = { userId: BigInt(userId), key: RATE_WATCH_KEY };
    return this.prisma.rateWatch.upsert({
      where: { userId_key: key },
      create: key,
      update: {},
    });
  }

  private async getEurBuy(force = false): Promise<number | null> {
    if (!force && this.eurBuy != null && Date.now() - this.eurAt < EUR_TTL_MS) {
      return this.eurBuy;
    }
    const fresh = await fetchPriorbankEurBuy();
    if (fresh != null) {
      this.eurBuy = fresh;
      this.eurAt = Date.now();
    }
    return this.eurBuy;
  }

  private async getVisa(): Promise<VisaUsdEur | null> {
    const now = Date.now();
    const ttl = now - this.visaAt < VISA_TTL_MS ? VISA_TTL_MS : VISA_RETRY_MS;
    if (this.visa && now - this.visaCheckedAt < ttl) {
      return this.visa;
    }
    const fresh = await fetchVisaUsdToEur();
    this.visaCheckedAt = now;
    if (fresh?.source === 'visa') {
      this.visa = fresh;
      this.visaAt = now;
    } else if (fresh && now - this.visaAt > VISA_KEEP_MS) {
      // Сайт Visa не ответил: сегодняшний курс Visa точнее запасного.
      this.visa = fresh;
    }
    return this.visa;
  }

  private serializeWatch(watch: RateWatch, value: number | null) {
    return {
      enabled: watch.enabled,
      threshold: watch.threshold,
      value,
      mutedToday: watch.mutedOn === formatYmd(new Date(), TIME_ZONE),
    };
  }
}
