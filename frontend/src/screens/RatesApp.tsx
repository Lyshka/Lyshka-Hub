import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type RatesCalcResult,
  type RatesOverview,
  type RatesWatch,
} from '../api/client';
import { AppIconTile } from '../components/AppIcon';
import { useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { Shell, type ShellTab } from '../components/Shell';
import {
  Badge,
  Button,
  Card,
  LoadingCards,
  Notice,
  PageHeader,
  Switch,
  TextField,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type RatesAppProps = {
  onBack: () => void;
};

type Tab = 'rates' | 'calc' | 'alerts';

function formatRate(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return '—';
  }
  return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

function formatMoney(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Buy going up is good for us (we sell currency), sell going up is bad. */
function deltaInfo(delta: number | null | undefined, side: 'buy' | 'sell') {
  if (delta == null || !Number.isFinite(delta) || delta === 0) {
    return null;
  }
  const better = side === 'buy' ? delta > 0 : delta < 0;
  return {
    better,
    up: delta > 0,
    text: `${delta > 0 ? '+' : ''}${formatRate(delta)}`,
    quality: better ? 'лучше' : 'хуже',
  };
}

const currencyMeta = {
  usd: { symbol: '$', name: 'Доллар США', code: 'USD', tint: '#16a34a' },
  eur: { symbol: '€', name: 'Евро', code: 'EUR', tint: '#4f46e5' },
} as const;

const quickAmounts = ['500', '1000', '1400', '2000'];

export function RatesApp({ onBack }: RatesAppProps) {
  const { initData, haptic } = useTelegram();
  const { toast } = useFeedback();
  const [tab, setTab] = useState<Tab>('rates');
  const [data, setData] = useState<RatesOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [draftThresholds, setDraftThresholds] = useState<Record<string, string>>({});
  const [amountUsd, setAmountUsd] = useState('1400');
  const [calc, setCalc] = useState<RatesCalcResult | null>(null);
  const [calcBusy, setCalcBusy] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  const tabs = useMemo<ShellTab<Tab>[]>(
    () => [
      { id: 'rates', label: 'Курсы', icon: 'chart' },
      { id: 'calc', label: 'Калькулятор', icon: 'calculator' },
      { id: 'alerts', label: 'Планки', icon: 'target' },
    ],
    [],
  );

  const load = useCallback(async () => {
    const overview = await api.ratesOverview(initData);
    setData(overview);
    setDraftThresholds((prev) => {
      const next = { ...prev };
      for (const watch of overview.watches) {
        if (next[watch.key] === undefined) {
          next[watch.key] = watch.threshold == null ? '' : String(watch.threshold);
        }
      }
      return next;
    });
    setError(null);
    return overview;
  }, [initData]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void load()
      .catch((err: Error) => {
        if (alive) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    try {
      await load();
      toast({ text: 'Курсы обновлены', tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка обновления', tone: 'danger' });
    } finally {
      setRefreshing(false);
    }
  }

  function applyWatch(result: { rates: RatesOverview['rates']; watch: RatesWatch }) {
    setData((prev) =>
      prev
        ? {
            ...prev,
            rates: result.rates,
            watches: prev.watches.map((item) =>
              item.key === result.watch.key ? result.watch : item,
            ),
          }
        : prev,
    );
  }

  async function toggleWatch(watch: RatesWatch) {
    setBusyKey(watch.key);
    try {
      const result = await api.ratesWatch(initData, {
        key: watch.key,
        enabled: !watch.enabled,
      });
      applyWatch(result);
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
    } finally {
      setBusyKey(null);
    }
  }

  async function saveThreshold(watch: RatesWatch) {
    const raw = (draftThresholds[watch.key] ?? '').trim().replace(',', '.');
    const threshold = raw === '' ? null : Number(raw);
    if (raw !== '' && (!Number.isFinite(threshold) || (threshold ?? 0) < 0)) {
      toast({ text: 'Некорректная планка', tone: 'danger' });
      return;
    }

    setBusyKey(watch.key);
    haptic('medium');
    try {
      const result = await api.ratesWatch(initData, {
        key: watch.key,
        threshold,
        enabled: threshold != null,
      });
      applyWatch(result);
      setDraftThresholds((prev) => ({
        ...prev,
        [watch.key]: result.watch.threshold == null ? '' : String(result.watch.threshold),
      }));
      toast({
        text:
          result.watch.threshold == null
            ? `Планка ${watch.currency} снята`
            : `Планка ${watch.currency}: ${formatRate(result.watch.threshold)} BYN`,
        tone: 'success',
      });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
    } finally {
      setBusyKey(null);
    }
  }

  async function runCalc() {
    const amount = Number(amountUsd.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      setCalcError('Введи сумму в USD');
      return;
    }

    setCalcBusy(true);
    setCalcError(null);
    haptic('medium');
    try {
      const result = await api.ratesCalc(initData, amount);
      if (!result.ok) {
        setCalc(null);
        setCalcError(result.error);
        return;
      }
      setCalc(result);
    } catch (err) {
      setCalc(null);
      setCalcError(err instanceof Error ? err.message : 'Ошибка расчёта');
    } finally {
      setCalcBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <PageHeader
        onBack={onBack}
        icon={<AppIconTile slug="rates" />}
        eyebrow="Приорбанк · по карте"
        title="Курсы"
        right={
          <Button
            size="sm"
            variant="glass"
            iconOnly
            icon="refresh"
            loading={refreshing}
            onClick={() => void refresh()}
            aria-label="Обновить"
          />
        }
      />

      <Shell tab={tab} onTabChange={setTab} tabs={tabs}>
        {error ? (
          <Notice tone="danger" className="mb-4" onClose={() => setError(null)}>
            {error}
          </Notice>
        ) : null}

        {loading && !data ? <LoadingCards count={2} height={190} /> : null}

        {!loading && tab === 'rates' ? (
          <div className="stagger space-y-3">
            {(['usd', 'eur'] as const).map((currency) => {
              const quote = data?.rates[currency];
              const meta = currencyMeta[currency];
              const spread = quote ? quote.sell - quote.buy : null;
              const sides = [
                {
                  label: 'Покупка',
                  hint: 'банк покупает',
                  side: 'buy' as const,
                  value: quote?.buy,
                  previous: quote?.previousBuy,
                  delta: quote?.buyDelta,
                },
                {
                  label: 'Продажа',
                  hint: 'банк продаёт',
                  side: 'sell' as const,
                  value: quote?.sell,
                  previous: quote?.previousSell,
                  delta: quote?.sellDelta,
                },
              ];
              return (
                <Card key={currency} className="p-5">
                  <div className="flex items-center gap-3">
                    <span
                      className="font-display flex h-11 w-11 items-center justify-center rounded-full text-xl font-bold text-white"
                      style={{
                        background: `linear-gradient(145deg, ${meta.tint}, color-mix(in srgb, ${meta.tint} 60%, #000))`,
                        boxShadow: `0 8px 18px -8px ${meta.tint}`,
                      }}
                    >
                      {meta.symbol}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-lg leading-tight font-semibold">{meta.code}</p>
                      <p className="text-[13px]" style={{ color: 'var(--app-hint)' }}>
                        {meta.name}
                      </p>
                    </div>
                    <Badge tone="neutral">
                      <Icon name="clock" size={12} strokeWidth={2.4} />
                      {quote?.date
                        ? `${quote.date}${quote.time ? ` ${quote.time}` : ''}`
                        : 'нет данных'}
                    </Badge>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3">
                    {sides.map((side) => {
                      const info = deltaInfo(side.delta, side.side);
                      return (
                        <div
                          key={side.label}
                          className="rounded-[20px] p-3.5"
                          style={{ background: 'var(--fill-soft)' }}
                        >
                          <p
                            className="text-[11px] font-bold tracking-wider uppercase"
                            style={{ color: 'var(--app-hint)' }}
                          >
                            {side.label}
                          </p>
                          <p className="font-display tabular mt-1.5 text-[1.7rem] leading-none font-semibold">
                            {formatRate(side.value)}
                          </p>
                          {info ? (
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              <Badge tone={info.better ? 'success' : 'danger'}>
                                <Icon
                                  name={info.up ? 'arrowUp' : 'arrowDown'}
                                  size={12}
                                  strokeWidth={2.6}
                                />
                                <span className="tabular">{info.text}</span>
                              </Badge>
                              <span
                                className="text-[11px] font-semibold"
                                style={{
                                  color: info.better ? 'var(--app-success)' : 'var(--app-danger)',
                                }}
                              >
                                {info.quality}
                              </span>
                            </div>
                          ) : (
                            <p className="mt-2.5 text-[11px]" style={{ color: 'var(--app-hint)' }}>
                              {side.hint}
                            </p>
                          )}
                          {info && side.previous != null ? (
                            <p className="tabular mt-1 text-[11px]" style={{ color: 'var(--app-hint)' }}>
                              было {formatRate(side.previous)}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {spread != null && Number.isFinite(spread) ? (
                    <p className="tabular mt-3 px-1 text-xs" style={{ color: 'var(--app-hint)' }}>
                      Спред: {formatRate(spread)} BYN
                    </p>
                  ) : null}
                </Card>
              );
            })}
          </div>
        ) : null}

        {!loading && tab === 'calc' ? (
          <div className="space-y-4">
            <Card className="space-y-3 p-5">
              <TextField
                label="Сумма вывода"
                value={amountUsd}
                onChange={(event) => setAmountUsd(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    void runCalc();
                  }
                }}
                inputMode="decimal"
                placeholder="1400"
                suffix="USD"
                icon="wallet"
              />
              <div className="flex gap-2">
                {quickAmounts.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => {
                      haptic('selection');
                      setAmountUsd(amount);
                    }}
                    className="pressable tabular flex-1 rounded-xl py-2 text-[13px] font-bold"
                    style={
                      amountUsd === amount
                        ? {
                            background: 'color-mix(in srgb, var(--accent) 16%, transparent)',
                            color: 'var(--accent)',
                          }
                        : { background: 'var(--fill-soft)', color: 'var(--app-hint)' }
                    }
                  >
                    {amount}
                  </button>
                ))}
              </div>
              <Button
                size="lg"
                block
                icon="calculator"
                loading={calcBusy}
                haptic={false}
                onClick={() => void runCalc()}
              >
                Рассчитать
              </Button>
              <p className="px-1 text-xs leading-relaxed" style={{ color: 'var(--app-hint)' }}>
                USD → EUR по расчётному курсу Visa, затем EUR → BYN по покупке Приорбанка по карте.
              </p>
            </Card>

            {calcError ? <Notice tone="danger">{calcError}</Notice> : null}

            {calc?.ok ? (
              <Card className="animate-pop overflow-hidden" padded={false}>
                <div
                  className="px-5 pt-5 pb-4"
                  style={{
                    background:
                      'linear-gradient(160deg, color-mix(in srgb, var(--accent) 18%, transparent), transparent)',
                  }}
                >
                  <p
                    className="text-[12px] font-bold tracking-wider uppercase"
                    style={{ color: 'var(--accent)' }}
                  >
                    Получишь на карту
                  </p>
                  <p className="font-display tabular mt-1 text-[2.4rem] leading-none font-semibold">
                    {formatMoney(calc.total, 2)}
                    <span className="ml-1.5 text-lg" style={{ color: 'var(--app-hint)' }}>
                      BYN
                    </span>
                  </p>
                </div>
                <div className="px-5 pb-3">
                  {[
                    {
                      icon: 'swap' as const,
                      label: 'Visa USD → EUR',
                      value: `${formatRate(calc.visa.rate)}${calc.visa.source === 'fallback' ? ' · запасной' : ''}`,
                    },
                    {
                      icon: 'wallet' as const,
                      label: 'Сумма в EUR',
                      value: `${formatMoney(calc.eurAmount, 2)} €`,
                    },
                    {
                      icon: 'chart' as const,
                      label: 'Приорбанк, покупка EUR',
                      value: formatRate(calc.priorbank.eurBuy),
                    },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center gap-3 py-2.5"
                      style={{ borderTop: '1px solid var(--app-border)' }}
                    >
                      <span style={{ color: 'var(--app-hint)' }}>
                        <Icon name={row.icon} size={18} />
                      </span>
                      <span className="flex-1 text-sm" style={{ color: 'var(--app-hint)' }}>
                        {row.label}
                      </span>
                      <span className="tabular text-sm font-semibold">{row.value}</span>
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}
          </div>
        ) : null}

        {!loading && tab === 'alerts' ? (
          <div className="space-y-3">
            <Notice>
              Включи валюту и задай планку на покупку. Когда покупка станет равна или выше — бот
              начнёт писать каждую минуту.
            </Notice>
            <div className="stagger space-y-3">
              {(data?.watches ?? [])
                .filter((watch) => watch.side === 'buy')
                .map((watch) => {
                  const meta = watch.currency === 'EUR' ? currencyMeta.eur : currencyMeta.usd;
                  const reached =
                    watch.threshold != null && watch.value != null && watch.value >= watch.threshold;
                  const gap =
                    watch.threshold != null && watch.value != null
                      ? watch.threshold - watch.value
                      : null;
                  const draft = draftThresholds[watch.key] ?? '';
                  const saved = watch.threshold == null ? '' : String(watch.threshold);
                  return (
                    <Card key={watch.key} className="p-5">
                      <div className="flex items-center gap-3">
                        <span
                          className="font-display flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold text-white"
                          style={{ background: meta.tint }}
                        >
                          {meta.symbol}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-[1.05rem] font-semibold">
                            {watch.currency} · покупка
                          </p>
                          <p className="tabular text-[13px]" style={{ color: 'var(--app-hint)' }}>
                            Сейчас {formatRate(watch.value)} BYN
                          </p>
                        </div>
                        <Switch
                          checked={watch.enabled}
                          disabled={busyKey === watch.key}
                          onChange={() => void toggleWatch(watch)}
                          label={`Уведомления ${watch.currency}`}
                        />
                      </div>

                      {watch.enabled ? (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {reached ? (
                            <Badge tone="success">
                              <Icon name="check" size={12} strokeWidth={2.6} />
                              планка достигнута
                            </Badge>
                          ) : gap != null ? (
                            <Badge>
                              <span className="tabular">до планки {formatRate(gap)}</span>
                            </Badge>
                          ) : (
                            <Badge tone="warning">планка не задана</Badge>
                          )}
                          {watch.mutedToday ? <Badge tone="neutral">пауза до завтра</Badge> : null}
                        </div>
                      ) : null}

                      <div className="mt-4 flex items-end gap-2">
                        <TextField
                          className="min-w-0 flex-1"
                          label="Планка покупки"
                          value={draft}
                          onChange={(event) =>
                            setDraftThresholds((prev) => ({
                              ...prev,
                              [watch.key]: event.target.value,
                            }))
                          }
                          inputMode="decimal"
                          placeholder="например 3.4"
                          suffix="BYN"
                        />
                        <Button
                          className="h-12"
                          disabled={draft.trim() === saved}
                          loading={busyKey === watch.key}
                          haptic={false}
                          onClick={() => void saveThreshold(watch)}
                        >
                          Сохранить
                        </Button>
                      </div>
                    </Card>
                  );
                })}
            </div>
          </div>
        ) : null}
      </Shell>
    </div>
  );
}
