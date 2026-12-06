import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Markup } from 'telegraf';
import { AppsService } from '../apps/apps.service';
import { BotService } from '../bot/bot.service';
import { formatYmd } from '../common/calendar';
import { PrismaService } from '../prisma/prisma.service';
import {
  fetchPriorbankCardRates,
  type CardQuote,
  type CardRates,
} from './rates.priorbank';
import {
  RATE_ALERT_KEYS,
  RATE_WATCH_KEYS,
  type RateAlertKey,
  type RateWatchKey,
} from './rates.dto';
import { fetchVisaUsdToEur } from './rates.visa';

const TIME_ZONE = 'Europe/Minsk';
const COMMISSION_RATE = 0;

export const RATES_SEEN_PREFIX = 'rates:seen:';

const WATCH_META: Record<
  RateWatchKey,
  { currency: 'USD' | 'EUR'; side: 'buy' | 'sell'; title: string }
> = {
  usd_buy: { currency: 'USD', side: 'buy', title: 'USD' },
  usd_sell: { currency: 'USD', side: 'sell', title: 'USD продажа' },
  eur_buy: { currency: 'EUR', side: 'buy', title: 'EUR' },
  eur_sell: { currency: 'EUR', side: 'sell', title: 'EUR продажа' },
};

type RateState = {
  current: CardRates;
  previous: CardRates | null;
  changed: boolean;
};

@Injectable()
export class RatesService {
  private cachedRates: CardRates | null = null;
  private cachedAt = 0;
  private cachedPrevious: CardRates | null = null;
  private readonly activeKeys = new Set<RateWatchKey>();
  private readonly lastAlertSentAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly botService: BotService,
    private readonly appsService: AppsService,
  ) {}

  async overview(userId: number) {
    const [state, watches] = await Promise.all([
      this.getRateState(),
      this.ensureWatches(userId),
    ]);

    return {
      rates: this.serializeRates(state?.current ?? null, state?.previous ?? null),
      watches: watches
        .filter((watch) => this.isAlertKey(watch.key))
        .map((watch) => this.serializeWatch(watch, state?.current ?? null)),
      commissionRate: COMMISSION_RATE,
    };
  }

  async updateWatch(
    userId: number,
    key: RateAlertKey,
    data: { enabled?: boolean; threshold?: number | null },
  ) {
    await this.ensureWatches(userId);

    const updated = await this.prisma.rateWatch.update({
      where: {
        userId_key: {
          userId: BigInt(userId),
          key,
        },
      },
      data: {
        ...(typeof data.enabled === 'boolean' ? { enabled: data.enabled } : {}),
        ...(data.threshold !== undefined
          ? { threshold: data.threshold }
          : {}),
      },
    });

    const state = await this.getRateState();
    return {
      rates: this.serializeRates(state?.current ?? null, state?.previous ?? null),
      watch: this.serializeWatch(updated, state?.current ?? null),
    };
  }

  async calculate(_userId: number, amountUsd: number) {
    const [visa, cardRates] = await Promise.all([
      fetchVisaUsdToEur(amountUsd),
      this.getCardRates(true),
    ]);

    if (!visa || !cardRates?.eur) {
      return {
        ok: false as const,
        error: 'Не удалось получить курсы для расчёта',
      };
    }

    const eurAmount = amountUsd * visa.rate;
    const eurBuy = cardRates.eur.buy;
    const bynAmount = eurAmount * eurBuy;
    const total = bynAmount;

    return {
      ok: true as const,
      amountUsd,
      visa: {
        rate: visa.rate,
        source: visa.source,
        asOf: visa.asOf ?? null,
      },
      eurAmount,
      priorbank: {
        eurBuy,
        date: cardRates.eur.date ?? null,
        time: cardRates.eur.time ?? null,
      },
      bynAmount,
      commissionRate: COMMISSION_RATE,
      commission: 0,
      total,
    };
  }

  muteWatchForToday(userId: number, key: RateWatchKey) {
    const today = formatYmd(new Date(), TIME_ZONE);
    return this.prisma.rateWatch.updateMany({
      where: {
        userId: BigInt(userId),
        key,
      },
      data: { mutedOn: today },
    });
  }

  @Cron('0 * * * *', { timeZone: TIME_ZONE })
  async sendHourlyDigest() {
    const state = await this.getRateState(true);
    if (!state?.current.usd && !state?.current.eur) {
      return;
    }

    const snapshot = this.buildRatesSnapshot(state.current);
    const row = await this.prisma.cardRateSnapshot.findUnique({
      where: { id: 'priorbank-card' },
    });
    if (row?.notifiedSnapshot === snapshot) {
      return;
    }

    const text = this.buildDigestMessage(state.current, state.previous);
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
      await this.prisma.cardRateSnapshot.update({
        where: { id: 'priorbank-card' },
        data: { notifiedSnapshot: snapshot, updatedAt: new Date() },
      });
    }
  }

  @Cron('*/5 * * * *', { timeZone: TIME_ZONE })
  async checkThresholds() {
    const rates = await this.getCardRates(true);
    if (!rates) {
      return;
    }

    const watches = await this.prisma.rateWatch.findMany({
      where: {
        enabled: true,
        threshold: { not: null },
      },
    });

    const newlyTriggered: Array<{
      userId: number;
      key: RateAlertKey;
      threshold: number;
      value: number;
    }> = [];

    this.activeKeys.clear();

    for (const watch of watches) {
      if (!this.isAlertKey(watch.key) || watch.threshold == null) {
        continue;
      }
      const value = this.readWatchValue(watch.key, rates);
      if (value == null || value < watch.threshold) {
        continue;
      }

      this.activeKeys.add(watch.key);
      newlyTriggered.push({
        userId: Number(watch.userId),
        key: watch.key,
        threshold: watch.threshold,
        value,
      });
    }

    for (const item of newlyTriggered) {
      await this.sendWatchAlert(item, rates);
    }
  }

  @Cron('* * * * *', { timeZone: TIME_ZONE })
  async sendMinuteAlerts() {
    if (this.activeKeys.size === 0) {
      return;
    }

    const rates = await this.getCardRates(true);
    if (!rates) {
      return;
    }

    const keys = [...this.activeKeys];
    const watches = await this.prisma.rateWatch.findMany({
      where: {
        enabled: true,
        key: { in: keys },
        threshold: { not: null },
      },
    });

    this.activeKeys.clear();

    for (const watch of watches) {
      if (!this.isAlertKey(watch.key) || watch.threshold == null) {
        continue;
      }
      const value = this.readWatchValue(watch.key, rates);
      if (value == null || value < watch.threshold) {
        continue;
      }
      this.activeKeys.add(watch.key);
      await this.sendWatchAlert(
        {
          userId: Number(watch.userId),
          key: watch.key,
          threshold: watch.threshold,
          value,
        },
        rates,
      );
    }
  }

  private async sendWatchAlert(
    item: {
      userId: number;
      key: RateAlertKey;
      threshold: number;
      value: number;
    },
    rates: CardRates,
  ) {
    const today = formatYmd(new Date(), TIME_ZONE);
    const watch = await this.prisma.rateWatch.findUnique({
      where: {
        userId_key: {
          userId: BigInt(item.userId),
          key: item.key,
        },
      },
    });
    if (!watch || !watch.enabled || watch.mutedOn === today) {
      return;
    }

    const dedupeKey = `${item.userId}:${item.key}`;
    const now = Date.now();
    const last = this.lastAlertSentAt.get(dedupeKey) ?? 0;
    if (now - last < 50_000) {
      return;
    }

    const meta = WATCH_META[item.key];
    const quote = meta.currency === 'USD' ? rates.usd : rates.eur;
    const text = [
      `Приорбанк — ${meta.title} покупка выше планки`,
      '',
      `Покупка: ${this.formatRate(item.value)} BYN`,
      `Планка: ${this.formatRate(item.threshold)} BYN`,
      quote
        ? `Продажа: ${this.formatRate(quote.sell)} BYN`
        : null,
      quote?.date
        ? `Обновлено: ${quote.date}${quote.time ? ` ${quote.time}` : ''}`
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    const extra = Markup.inlineKeyboard([
      Markup.button.callback(
        'Увидел, хватит на сегодня',
        `${RATES_SEEN_PREFIX}${item.key}`,
      ),
    ]);

    this.lastAlertSentAt.set(dedupeKey, now);

    try {
      await this.botService.sendMessage(item.userId, text, extra);
    } catch {
      //
    }
  }

  private async ensureWatches(userId: number) {
    const uid = BigInt(userId);
    const existing = await this.prisma.rateWatch.findMany({
      where: { userId: uid },
    });
    const have = new Set(existing.map((item) => item.key));

    for (const key of RATE_WATCH_KEYS) {
      if (have.has(key)) {
        continue;
      }
      await this.prisma.rateWatch.create({
        data: {
          userId: uid,
          key,
          enabled: false,
          threshold: null,
        },
      });
    }

    await this.prisma.rateWatch.updateMany({
      where: {
        userId: uid,
        key: { in: ['usd_sell', 'eur_sell'] },
        enabled: true,
      },
      data: { enabled: false },
    });

    return this.prisma.rateWatch.findMany({
      where: { userId: uid },
      orderBy: { key: 'asc' },
    });
  }

  private async getCardRates(force = false): Promise<CardRates | null> {
    const state = await this.getRateState(force);
    return state?.current ?? null;
  }

  private async getRateState(force = false): Promise<RateState | null> {
    if (
      !force &&
      this.cachedRates &&
      Date.now() - this.cachedAt < 60_000
    ) {
      return {
        current: this.cachedRates,
        previous: this.cachedPrevious,
        changed: false,
      };
    }

    const rates = await fetchPriorbankCardRates();
    if (!rates) {
      if (!this.cachedRates) {
        return null;
      }
      return {
        current: this.cachedRates,
        previous: this.cachedPrevious,
        changed: false,
      };
    }

    const state = await this.persistRateState(rates);
    this.cachedRates = state.current;
    this.cachedPrevious = state.previous;
    this.cachedAt = Date.now();
    return state;
  }

  private async persistRateState(rates: CardRates): Promise<RateState> {
    const id = 'priorbank-card';
    const existing = await this.prisma.cardRateSnapshot.findUnique({
      where: { id },
    });

    const current = this.quotePairFromRow(existing, false);
    const previousStored = this.quotePairFromRow(existing, true);
    const changed = !existing || this.buildRatesSnapshot(current) !== this.buildRatesSnapshot(rates);

    if (!existing) {
      await this.prisma.cardRateSnapshot.create({
        data: {
          id,
          ...this.flattenCurrent(rates),
          updatedAt: new Date(),
        },
      });
      return { current: rates, previous: null, changed: true };
    }

    if (!changed) {
      return {
        current: rates,
        previous: previousStored,
        changed: false,
      };
    }

    await this.prisma.cardRateSnapshot.update({
      where: { id },
      data: {
        prevUsdBuy: existing.usdBuy,
        prevUsdSell: existing.usdSell,
        prevEurBuy: existing.eurBuy,
        prevEurSell: existing.eurSell,
        prevDate: existing.date,
        prevTime: existing.time,
        ...this.flattenCurrent(rates),
        updatedAt: new Date(),
      },
    });

    return {
      current: rates,
      previous: current.usd || current.eur ? current : previousStored,
      changed: true,
    };
  }

  private flattenCurrent(rates: CardRates) {
    const stamp = rates.usd ?? rates.eur;
    return {
      usdBuy: rates.usd?.buy ?? null,
      usdSell: rates.usd?.sell ?? null,
      eurBuy: rates.eur?.buy ?? null,
      eurSell: rates.eur?.sell ?? null,
      date: stamp?.date ?? null,
      time: stamp?.time ?? null,
    };
  }

  private quotePairFromRow(
    row: {
      usdBuy: number | null;
      usdSell: number | null;
      eurBuy: number | null;
      eurSell: number | null;
      date: string | null;
      time: string | null;
      prevUsdBuy: number | null;
      prevUsdSell: number | null;
      prevEurBuy: number | null;
      prevEurSell: number | null;
      prevDate: string | null;
      prevTime: string | null;
    } | null,
    previous: boolean,
  ): CardRates {
    if (!row) {
      return { usd: null, eur: null };
    }

    if (previous) {
      return {
        usd: this.makeQuote(row.prevUsdBuy, row.prevUsdSell, row.prevDate, row.prevTime),
        eur: this.makeQuote(row.prevEurBuy, row.prevEurSell, row.prevDate, row.prevTime),
      };
    }

    return {
      usd: this.makeQuote(row.usdBuy, row.usdSell, row.date, row.time),
      eur: this.makeQuote(row.eurBuy, row.eurSell, row.date, row.time),
    };
  }

  private makeQuote(
    buy: number | null,
    sell: number | null,
    date: string | null,
    time: string | null,
  ): CardQuote | null {
    if (buy == null || sell == null) {
      return null;
    }
    return {
      buy,
      sell,
      date: date ?? undefined,
      time: time ?? undefined,
    };
  }

  private buildRatesSnapshot(rates: CardRates): string {
    return [
      rates.usd ? `usd:${rates.usd.buy}:${rates.usd.sell}` : 'usd:',
      rates.eur ? `eur:${rates.eur.buy}:${rates.eur.sell}` : 'eur:',
    ].join('|');
  }

  private buildDigestMessage(
    rates: CardRates,
    previous: CardRates | null,
  ): string {
    const lines = ['Приорбанк — курсы по карте'];

    if (rates.usd) {
      lines.push(
        '',
        'USD:',
        this.formatDigestLine('Покупка', rates.usd.buy, previous?.usd?.buy, 'buy'),
        this.formatDigestLine('Продажа', rates.usd.sell, previous?.usd?.sell, 'sell'),
      );
    }
    if (rates.eur) {
      lines.push(
        '',
        'EUR:',
        this.formatDigestLine('Покупка', rates.eur.buy, previous?.eur?.buy, 'buy'),
        this.formatDigestLine('Продажа', rates.eur.sell, previous?.eur?.sell, 'sell'),
      );
    }

    const stamp = rates.usd ?? rates.eur;
    if (stamp?.date) {
      lines.push(
        '',
        `Обновлено: ${stamp.date}${stamp.time ? ` ${stamp.time}` : ''}`,
      );
    }

    return lines.join('\n');
  }

  private formatDigestLine(
    label: string,
    value: number,
    previous: number | null | undefined,
    side: 'buy' | 'sell',
  ): string {
    if (previous == null || previous === value) {
      return `${label}: ${this.formatRate(value)} BYN`;
    }

    const delta = value - previous;
    const sign = delta > 0 ? '+' : '';
    const better =
      side === 'buy' ? delta > 0 : delta < 0;
    const quality = better ? 'лучше' : 'хуже';
    const arrow = delta > 0 ? '↑' : '↓';
    return `${label}: ${this.formatRate(value)} BYN (было ${this.formatRate(previous)}, ${arrow} ${sign}${this.formatRate(delta)} ${quality})`;
  }

  private serializeRates(
    rates: CardRates | null,
    previous: CardRates | null,
  ) {
    return {
      usd: rates?.usd
        ? this.serializeQuote(rates.usd, previous?.usd ?? null)
        : null,
      eur: rates?.eur
        ? this.serializeQuote(rates.eur, previous?.eur ?? null)
        : null,
    };
  }

  private serializeQuote(quote: CardQuote, previous: CardQuote | null) {
    return {
      buy: quote.buy,
      sell: quote.sell,
      date: quote.date ?? null,
      time: quote.time ?? null,
      previousBuy: previous?.buy ?? null,
      previousSell: previous?.sell ?? null,
      previousDate: previous?.date ?? null,
      previousTime: previous?.time ?? null,
      buyDelta:
        previous?.buy != null ? quote.buy - previous.buy : null,
      sellDelta:
        previous?.sell != null ? quote.sell - previous.sell : null,
    };
  }

  private serializeWatch(
    watch: {
      id: string;
      key: string;
      enabled: boolean;
      threshold: number | null;
      mutedOn: string | null;
    },
    rates: CardRates | null,
  ) {
    const key = this.isWatchKey(watch.key) ? watch.key : null;
    const meta = key ? WATCH_META[key] : null;
    const value =
      key && rates ? this.readWatchValue(key, rates) : null;
    const today = formatYmd(new Date(), TIME_ZONE);

    return {
      id: watch.id,
      key: watch.key,
      title: meta?.title ?? watch.key,
      currency: meta?.currency ?? null,
      side: meta?.side ?? null,
      enabled: watch.enabled,
      threshold: watch.threshold,
      value,
      mutedToday: watch.mutedOn === today,
    };
  }

  private readWatchValue(key: RateWatchKey, rates: CardRates): number | null {
    const meta = WATCH_META[key];
    const quote = meta.currency === 'USD' ? rates.usd : rates.eur;
    if (!quote) {
      return null;
    }
    return meta.side === 'buy' ? quote.buy : quote.sell;
  }

  private isWatchKey(value: string): value is RateWatchKey {
    return (RATE_WATCH_KEYS as readonly string[]).includes(value);
  }

  private isAlertKey(value: string): value is RateAlertKey {
    return (RATE_ALERT_KEYS as readonly string[]).includes(value);
  }

  private formatRate(value: number): string {
    return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }
}
