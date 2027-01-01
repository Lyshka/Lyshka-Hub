import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  type ShoppingItem,
  type ShoppingOverview,
  type ShoppingPriority,
  type ShoppingPriorityInfo,
} from '../api/client';
import { AppIconTile } from '../components/AppIcon';
import { Sheet, useFeedback } from '../components/feedback';
import { Icon } from '../components/Icon';
import { Shell, type ShellTab } from '../components/Shell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  LoadingCards,
  Notice,
  PageHeader,
  SectionHeader,
  TextArea,
  TextField,
  pluralRu,
} from '../components/ui';
import { useTelegram } from '../telegram/TelegramProvider';

type ShoppingAppProps = {
  onBack: () => void;
};

type Tab = 'list' | 'bought';

type SheetState = { kind: 'new' } | { kind: 'edit'; item: ShoppingItem } | null;

const PRIORITY_COLOR: Record<ShoppingPriority, string> = {
  urgent: 'var(--app-danger)',
  soon: 'var(--app-warning)',
  normal: 'var(--accent)',
  someday: 'var(--app-hint)',
};

const MAX_TITLE = 120;
const MAX_TITLES = 50;

/* ───────────────────────── Хелперы ───────────────────────── */

/** Одна строка — одна покупка; маркеры вставленного списка («- », «• ») убираем. */
function parseTitles(text: string) {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*[-–—•*]\s+/, '').trim())
    .filter(Boolean);
}

function countLabel(count: number) {
  return `${count} ${pluralRu(count, 'покупка', 'покупки', 'покупок')}`;
}

function errorText(err: unknown) {
  return err instanceof Error ? err.message : 'Что-то пошло не так';
}

function formatYmd(ymd: string) {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
  });
}

function dueLabel(days: number, ymd: string) {
  if (days < 0) {
    return `Просрочено на ${-days} ${pluralRu(-days, 'день', 'дня', 'дней')}`;
  }
  if (days === 0) {
    return 'Сегодня';
  }
  return days === 1 ? 'До завтра' : `До ${formatYmd(ymd)}`;
}

function formatMoment(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isHot(item: ShoppingItem) {
  return item.priority === 'urgent' || (item.daysUntilDue != null && item.daysUntilDue <= 0);
}

/* ───────────────────────── Строка списка ───────────────────────── */

function ItemRow({
  item,
  checked,
  disabled,
  onToggle,
  onOpen,
}: {
  item: ShoppingItem;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
  onOpen?: () => void;
}) {
  const color = PRIORITY_COLOR[item.priority];
  const days = item.daysUntilDue;
  const text = (
    <>
      <span
        className="block text-[15px] font-semibold break-words"
        style={checked ? { color: 'var(--app-hint)', textDecoration: 'line-through' } : undefined}
      >
        {item.title}
      </span>
      {item.boughtAt ? (
        <span className="mt-0.5 block text-[12.5px]" style={{ color: 'var(--app-hint)' }}>
          {formatMoment(item.boughtAt)}
        </span>
      ) : item.dueDate && days != null ? (
        <Badge tone={days < 0 ? 'danger' : days <= 1 ? 'warning' : 'neutral'} className="mt-1.5">
          <Icon name="calendar" size={12} strokeWidth={2.4} />
          {dueLabel(days, item.dueDate)}
        </Badge>
      ) : null}
    </>
  );

  return (
    <div className="flex items-stretch">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={`Куплено: ${item.title}`}
        disabled={disabled}
        onClick={onToggle}
        className="pressable flex shrink-0 items-center py-3 pr-3 pl-4"
      >
        <span
          className="flex h-[26px] w-[26px] items-center justify-center rounded-full text-white"
          style={
            checked
              ? { background: 'var(--app-success)' }
              : { boxShadow: `inset 0 0 0 2px ${color}` }
          }
        >
          {checked ? <Icon name="check" size={16} strokeWidth={3} /> : null}
        </span>
      </button>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          disabled={disabled}
          className="pressable min-w-0 flex-1 py-3 pr-4 text-left"
        >
          {text}
        </button>
      ) : (
        <div className="min-w-0 flex-1 py-3 pr-4">{text}</div>
      )}
    </div>
  );
}

/* ───────────────────────── Форма ───────────────────────── */

function ItemForm({
  item,
  priorities,
  busy,
  onSubmit,
  onDelete,
}: {
  item: ShoppingItem | null;
  priorities: ShoppingPriorityInfo[];
  busy: boolean;
  onSubmit: (titles: string[], priority: ShoppingPriority) => void;
  onDelete: () => void;
}) {
  const { haptic } = useTelegram();
  const { toast } = useFeedback();
  const [text, setText] = useState(item?.title ?? '');
  const [priority, setPriority] = useState<ShoppingPriority>(item?.priority ?? 'soon');

  const titles = item ? [text.trim()].filter(Boolean) : parseTitles(text);

  function submit() {
    const long = titles.find((title) => title.length > MAX_TITLE);
    if (titles.length === 0) {
      toast({ text: 'Напиши, что купить', tone: 'danger' });
    } else if (titles.length > MAX_TITLES) {
      toast({ text: `За раз можно добавить до ${MAX_TITLES} покупок`, tone: 'danger' });
    } else if (long) {
      toast({ text: `Слишком длинная строка: «${long.slice(0, 30)}…»`, tone: 'danger' });
    } else {
      onSubmit(titles, priority);
    }
  }

  return (
    <form
      className="space-y-4 pb-1"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {item ? (
        <TextField
          label="Что купить"
          icon="bag"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_TITLE}
        />
      ) : (
        <TextArea
          label="Что купить — каждая покупка с новой строки"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Молоко\nХлеб\nКорм коту'}
        />
      )}

      <div>
        <FieldLabel>Насколько важно</FieldLabel>
        <div className="space-y-2" role="radiogroup" aria-label="Насколько важно">
          {priorities.map((option) => {
            const active = option.id === priority;
            const color = PRIORITY_COLOR[option.id];
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  haptic('selection');
                  setPriority(option.id);
                }}
                className="pressable flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left"
                style={{
                  background: active
                    ? `color-mix(in srgb, ${color} 13%, transparent)`
                    : 'var(--fill-soft)',
                  boxShadow: active
                    ? `inset 0 0 0 1.5px color-mix(in srgb, ${color} 50%, transparent)`
                    : 'inset 0 0 0 1px var(--glass-edge)',
                }}
              >
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{option.label}</span>
                  <span
                    className="block text-[12.5px] first-letter:uppercase"
                    style={{ color: 'var(--app-hint)' }}
                  >
                    {option.dueText}, {option.remindText}
                  </span>
                </span>
                {active ? (
                  <Icon name="check" size={18} strokeWidth={2.6} style={{ color }} />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {item ? (
        <p className="px-1 text-[13px]" style={{ color: 'var(--app-hint)' }}>
          {item.priority === priority
            ? `Следующее напоминание: ${formatMoment(item.nextRemindAt)}`
            : 'Срок и напоминания отсчитаются заново от сегодня'}
        </p>
      ) : null}

      <div className="grid gap-2">
        <Button type="submit" size="lg" block loading={busy} icon="check">
          {item ? 'Сохранить' : titles.length > 1 ? `Добавить ${countLabel(titles.length)}` : 'Добавить'}
        </Button>
        {item ? (
          <Button size="lg" block variant="danger" icon="trash" disabled={busy} onClick={onDelete}>
            Удалить
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/* ───────────────────────── Экран ───────────────────────── */

export function ShoppingApp({ onBack }: ShoppingAppProps) {
  const { initData } = useTelegram();
  const { toast, confirm } = useFeedback();
  const [data, setData] = useState<ShoppingOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toggling, setToggling] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<Tab>('list');
  const [sheet, setSheet] = useState<SheetState>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const closeSheet = useCallback(() => setSheet(null), []);

  useEffect(() => {
    let alive = true;
    api
      .shoppingOverview(initData)
      .then((result) => {
        if (alive) {
          setData(result);
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(errorText(err));
        }
      });
    return () => {
      alive = false;
    };
  }, [initData]);

  // В магазине отмечают подряд: запросы идут по очереди, чтобы старый ответ не затёр новый.
  async function run(action: () => Promise<ShoppingOverview>) {
    const result = queue.current.then(action);
    queue.current = result.catch(() => undefined);
    try {
      setData(await result);
      return true;
    } catch (err) {
      toast({ text: errorText(err), tone: 'danger' });
      return false;
    }
  }

  async function runBusy(action: () => Promise<ShoppingOverview>, success: string) {
    setBusy(true);
    const ok = await run(action);
    setBusy(false);
    if (ok) {
      toast({ text: success, tone: 'success' });
    }
    return ok;
  }

  async function setBought(item: ShoppingItem, bought: boolean) {
    setToggling((prev) => new Set(prev).add(item.id));
    const ok = await run(() => api.shoppingSetBought(initData, item.id, bought));
    setToggling((prev) => {
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    if (ok) {
      toast({
        text: bought ? `Куплено: ${item.title}` : `Снова в списке: ${item.title}`,
        tone: 'success',
        action: bought
          ? { label: 'Вернуть', onClick: () => void setBought(item, false) }
          : undefined,
      });
    }
  }

  async function submitForm(
    item: ShoppingItem | null,
    titles: string[],
    priority: ShoppingPriority,
  ) {
    const ok = item
      ? await runBusy(
          () => api.shoppingSaveItem(initData, item.id, { title: titles[0], priority }),
          'Сохранено',
        )
      : await runBusy(
          () => api.shoppingAddItems(initData, { titles, priority }),
          titles.length === 1 ? `Добавлено: ${titles[0]}` : `Добавлено: ${countLabel(titles.length)}`,
        );
    if (ok) {
      closeSheet();
    }
  }

  async function deleteItem(item: ShoppingItem) {
    const ok = await confirm({
      title: 'Удалить покупку?',
      text: `«${item.title}» пропадёт из списка, напоминаний больше не будет.`,
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (ok && (await runBusy(() => api.shoppingDeleteItem(initData, item.id), 'Удалено'))) {
      closeSheet();
    }
  }

  async function clearBought() {
    const ok = await confirm({
      title: 'Очистить купленное?',
      text: 'Все купленные записи удалятся безвозвратно.',
      confirmLabel: 'Очистить',
      danger: true,
    });
    if (ok) {
      await runBusy(() => api.shoppingClearBought(initData), 'Список купленного очищен');
    }
  }

  const items = data?.items ?? [];
  const bought = data?.bought ?? [];
  const hot = items.filter(isHot).length;

  const header = (
    <PageHeader
      onBack={onBack}
      icon={<AppIconTile slug="shopping" />}
      eyebrow="Что купить"
      title="Покупки"
      subtitle={
        data
          ? items.length === 0
            ? 'Всё куплено'
            : `${countLabel(items.length)}${hot ? ` · горит ${hot}` : ''}`
          : undefined
      }
    />
  );

  if (error && !data) {
    return (
      <div className="mx-auto max-w-md">
        {header}
        <div className="px-4 pt-5">
          <Notice tone="danger">{error}</Notice>
        </div>
      </div>
    );
  }

  const tabs: ShellTab<Tab>[] = [
    { id: 'list', label: 'Купить', icon: 'bag', badge: hot || undefined },
    { id: 'bought', label: 'Куплено', icon: 'history' },
  ];
  const addItem = () => setSheet({ kind: 'new' });

  return (
    <div className="relative mx-auto w-full max-w-md">
      {header}

      <Shell tab={tab} onTabChange={setTab} tabs={tabs}>
        <div className="space-y-5">
          {!data ? (
            <LoadingCards count={3} height={110} />
          ) : tab === 'bought' ? (
            bought.length === 0 ? (
              <EmptyState
                icon="history"
                title="Пока пусто"
                text="Отмеченные покупки появятся здесь, их можно вернуть в список."
              />
            ) : (
              <>
                <Card padded={false} className="divide-y divide-[var(--glass-edge)]">
                  {bought.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      checked={!toggling.has(item.id)}
                      disabled={toggling.has(item.id)}
                      onToggle={() => void setBought(item, false)}
                    />
                  ))}
                </Card>
                <Button
                  block
                  variant="danger"
                  icon="trash"
                  disabled={busy}
                  onClick={() => void clearBought()}
                >
                  Очистить купленное
                </Button>
              </>
            )
          ) : items.length === 0 ? (
            <EmptyState
              icon="bag"
              title="Покупать нечего"
              text="Запиши, что нужно купить, и выбери важность — бот напомнит вовремя."
              action={
                <Button icon="plus" onClick={addItem}>
                  Добавить покупку
                </Button>
              }
            />
          ) : (
            <>
              <Button size="lg" block icon="plus" onClick={addItem}>
                Добавить покупку
              </Button>
              {data.priorities.map((group) => {
                const list = items.filter((item) => item.priority === group.id);
                if (list.length === 0) {
                  return null;
                }
                return (
                  <section key={group.id} className="space-y-2.5">
                    <div>
                      <SectionHeader
                        title={
                          <>
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ background: PRIORITY_COLOR[group.id] }}
                            />
                            {group.label}
                          </>
                        }
                        count={list.length}
                      />
                      <p
                        className="mt-0.5 px-1 text-[12.5px] first-letter:uppercase"
                        style={{ color: 'var(--app-hint)' }}
                      >
                        {group.remindText}
                      </p>
                    </div>
                    <Card padded={false} className="divide-y divide-[var(--glass-edge)]">
                      {list.map((item) => (
                        <ItemRow
                          key={item.id}
                          item={item}
                          checked={toggling.has(item.id)}
                          disabled={toggling.has(item.id)}
                          onToggle={() => void setBought(item, true)}
                          onOpen={() => setSheet({ kind: 'edit', item })}
                        />
                      ))}
                    </Card>
                  </section>
                );
              })}
            </>
          )}
        </div>
      </Shell>

      <Sheet
        open={sheet != null}
        onClose={closeSheet}
        title={sheet?.kind === 'edit' ? 'Покупка' : 'Новая покупка'}
      >
        {sheet && data ? (
          <ItemForm
            item={sheet.kind === 'edit' ? sheet.item : null}
            priorities={data.priorities}
            busy={busy}
            onSubmit={(titles, priority) =>
              void submitForm(sheet.kind === 'edit' ? sheet.item : null, titles, priority)
            }
            onDelete={() => {
              if (sheet.kind === 'edit') {
                void deleteItem(sheet.item);
              }
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}
