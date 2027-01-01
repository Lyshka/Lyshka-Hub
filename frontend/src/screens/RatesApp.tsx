import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type RatesCalcResult,
  type RatesOverview,
} from '../api/client';
import { AppIconTile } from '../components/AppIcon';
import { useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { Shell, type ShellTab } from '../components/Shell';
import { formatRate } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  IconTile,
  LoadingCards,
  Notice,
  PageHeader,
  Switch,
  TextField,
} from '../components/ui';
import { RatesHistory, formatDay } from './RatesHistory';
import { useTelegram } from '../telegram/TelegramProvider';

type RatesAppProps = {
  onBack: () => void;
};

type Tab = 'rates' | 'calc' | 'history' | 'alerts';

function formatMoney(value: number | null | undefined, digits = 2) {
  if (value == null || !Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/**
 * Сравнение с прошлым днём. «Лучше/хуже» (и цвет) — только у итога:
 * важно, сколько рублей придёт, а не каждый курс сам по себе.
 */
function Delta({
  rate,
  previous,
  rated,
}: {
  rate: number | null | undefined;
  previous: number | null | undefined;
  rated?: boolean;
}) {
  if (rate == null || previous == null || formatRate(previous) === formatRate(rate)) {
    return null;
  }
  const up = rate > previous;
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
      <Badge tone={rated ? (up ? 'success' : 'danger') : 'neutral'}>
        <Icon name={up ? 'arrowUp' : 'arrowDown'} size={12} strokeWidth={2.6} />
        <span className="tabular">
          {up ? '+' : ''}
          {formatRate(rate - previous)}
          {rated ? (up ? ' лучше' : ' хуже') : ''}
        </span>
      </Badge>
      <span className="tabular text-[11px]" style={{ color: 'var(--app-hint)' }}>
        было {formatRate(previous)}
      </span>
    </span>
  );
}

const quickAmounts = ['500', '1000', '1400', '2000'];

export function RatesApp({ onBack }: RatesAppProps) {
  const { initData, haptic } = useTelegram();
  const { toast } = useFeedback();
  const [tab, setTab] = useState<Tab>('rates');
  const [data, setData] = useState<RatesOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchBusy, setWatchBusy] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [amountUsd, setAmountUsd] = useState('1400');
  const [calc, setCalc] = useState<RatesCalcResult | null>(null);
  const [calcBusy, setCalcBusy] = useState(false);
  const [calcError, setCalcError] = useState<string | null>(null);

  const tabs = useMemo<ShellTab<Tab>[]>(
    () => [
      { id: 'rates', label: 'Курсы', icon: 'chart' },
      { id: 'calc', label: 'Калькулятор', icon: 'calculator' },
      { id: 'history', label: 'История', icon: 'calendar' },
      { id: 'alerts', label: 'Планка', icon: 'target' },
    ],
    [],
  );

  const load = useCallback(async () => {
    const overview = await api.ratesOverview(initData);
    setData(overview);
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

  async function updateWatch(change: { enabled?: boolean; threshold?: number | null }) {
    setWatchBusy(true);
    try {
      const watch = await api.ratesWatch(initData, change);
      setData((prev) => (prev ? { ...prev, watch } : prev));
      return true;
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Ошибка', tone: 'danger' });
      return false;
    } finally {
      setWatchBusy(false);
    }
  }

  async function saveThreshold(text: string) {
    const raw = text.trim().replace(',', '.');
    const threshold = raw === '' ? null : Number(raw);
    if (threshold != null && (!Number.isFinite(threshold) || threshold <= 0)) {
      toast({ text: 'Некорректная планка', tone: 'danger' });
      return;
    }
    haptic('medium');
    if (await updateWatch({ threshold, enabled: threshold != null })) {
      setDraft(null);
      toast({
        text: threshold == null ? 'Планка снята' : `Планка: ${formatRate(threshold)} BYN`,
        tone: 'success',
      });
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

  const visa = data?.visa ?? null;
  const eurBuy = data?.eurBuy ?? null;
  const previous = data?.previous ?? null;
  const total = visa && eurBuy != null ? visa.rate * eurBuy : null;
  const watch = data?.watch ?? null;
  const savedThreshold = watch?.threshold == null ? '' : String(watch.threshold);
  const thresholdText = draft ?? savedThreshold;
  const reached =
    watch?.threshold != null && watch.value != null && watch.value >= watch.threshold;

  return (
    <div className="mx-auto w-full max-w-md">
      <PageHeader
        onBack={onBack}
        icon={<AppIconTile slug="rates" />}
        eyebrow="Visa · Приорбанк"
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

        {data && tab === 'rates' ? (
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
                За 1 доллар
              </p>
              <p className="font-display tabular mt-1 text-[2.4rem] leading-none font-semibold">
                {formatRate(total)}
                <span className="ml-1.5 text-lg" style={{ color: 'var(--app-hint)' }}>
                  BYN
                </span>
              </p>
              {previous ? (
                <>
                  <Delta rate={total} previous={previous.visa * previous.eurBuy} rated />
                  <p className="mt-1.5 text-[11.5px]" style={{ color: 'var(--app-hint)' }}>
                    По сравнению с {formatDay(previous.date)}
                  </p>
                </>
              ) : null}
            </div>
            <div className="px-5 pb-2">
              {[
                {
                  icon: 'swap' as const,
                  title: 'Visa',
                  hint: visa?.source === 'fallback' ? 'USD → EUR · запасной курс' : 'USD → EUR',
                  rate: visa?.rate,
                  previous: previous?.visa,
                },
                {
                  icon: 'chart' as const,
                  title: 'Приорбанк',
                  hint: 'EUR → BYN, покупка по карте',
                  rate: eurBuy,
                  previous: previous?.eurBuy,
                },
              ].map((row) => (
                <div
                  key={row.title}
                  className="flex items-center gap-3 py-3.5"
                  style={{ borderTop: '1px solid var(--app-border)' }}
                >
                  <IconTile icon={row.icon} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">{row.title}</p>
                    <p className="text-[12.5px]" style={{ color: 'var(--app-hint)' }}>
                      {row.hint}
                    </p>
                    <Delta rate={row.rate} previous={row.previous} />
                  </div>
                  <span className="font-display tabular text-[1.35rem] font-semibold">
                    {formatRate(row.rate)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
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
                      value: formatRate(calc.eurBuy),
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

        {data && tab === 'history' ? (
          <RatesHistory months={data.months} pattern={data.pattern} />
        ) : null}

        {watch && tab === 'alerts' ? (
          <div className="space-y-3">
            <Notice>
              Когда Приорбанк начнёт покупать евро по твоей планке или выше, бот будет писать каждую
              минуту, пока не нажмёшь «Увидел».
            </Notice>
            <Card className="p-5">
              <div className="flex items-center gap-3">
                <IconTile icon="target" />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[1.05rem] font-semibold">Покупка EUR</p>
                  <p className="tabular text-[13px]" style={{ color: 'var(--app-hint)' }}>
                    Сейчас {formatRate(watch.value)} BYN
                  </p>
                </div>
                <Switch
                  checked={watch.enabled}
                  disabled={watchBusy}
                  onChange={(enabled) => void updateWatch({ enabled })}
                  label="Уведомления о планке"
                />
              </div>

              {watch.enabled ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {reached ? (
                    <Badge tone="success">
                      <Icon name="check" size={12} strokeWidth={2.6} />
                      планка достигнута
                    </Badge>
                  ) : watch.threshold == null ? (
                    <Badge tone="warning">планка не задана</Badge>
                  ) : watch.value != null ? (
                    <Badge>
                      <span className="tabular">
                        до планки {formatRate(watch.threshold - watch.value)}
                      </span>
                    </Badge>
                  ) : null}
                  {watch.mutedToday ? <Badge tone="neutral">пауза до завтра</Badge> : null}
                </div>
              ) : null}

              <div className="mt-4 flex items-end gap-2">
                <TextField
                  className="min-w-0 flex-1"
                  label="Планка"
                  value={thresholdText}
                  onChange={(event) => setDraft(event.target.value)}
                  inputMode="decimal"
                  placeholder="например 3.4"
                  suffix="BYN"
                />
                <Button
                  className="h-12"
                  disabled={thresholdText.trim() === savedThreshold}
                  loading={watchBusy}
                  haptic={false}
                  onClick={() => void saveThreshold(thresholdText)}
                >
                  Сохранить
                </Button>
              </div>
            </Card>
          </div>
        ) : null}
      </Shell>
    </div>
  );
}
