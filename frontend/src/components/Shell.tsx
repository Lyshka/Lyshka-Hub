import { useEffect, type ReactNode } from 'react';
import { useTelegram } from '../telegram/TelegramProvider';
import { Icon, type IconName } from './Icon';

export type ShellTab<T extends string> = {
  id: T;
  label: string;
  icon?: IconName;
  badge?: number;
};

type ShellProps<T extends string> = {
  tab: T;
  onTabChange: (tab: T) => void;
  children: ReactNode;
  tabs: ShellTab<T>[];
};

export function Shell<T extends string>({ tab, onTabChange, children, tabs }: ShellProps<T>) {
  const { haptic } = useTelegram();
  const activeIndex = Math.max(
    0,
    tabs.findIndex((item) => item.id === tab),
  );

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col">
      <main
        key={tab}
        className="animate-in px-4 pt-5"
        style={{ paddingBottom: 'calc(7rem + var(--safe-bottom))' }}
      >
        {children}
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 z-50 px-4"
        style={{ paddingBottom: 'calc(12px + var(--safe-bottom))' }}
      >
        <div
          className="app-nav relative mx-auto grid max-w-md rounded-[26px] p-1.5"
          style={{
            gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
            boxShadow:
              'inset 0 0 0 1px var(--glass-border), 0 18px 40px -16px rgba(15, 23, 42, 0.35)',
          }}
        >
          <span
            aria-hidden
            className="absolute top-1.5 bottom-1.5 left-1.5 rounded-[20px] transition-transform duration-[420ms]"
            style={{
              width: `calc((100% - 12px) / ${tabs.length})`,
              transform: `translateX(${activeIndex * 100}%)`,
              transitionTimingFunction: 'var(--ease-spring)',
              background: 'color-mix(in srgb, var(--accent) 15%, transparent)',
            }}
          />
          {tabs.map((item) => {
            const active = item.id === tab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (!active) {
                    haptic('selection');
                    onTabChange(item.id);
                  }
                }}
                className="pressable relative z-[1] flex flex-col items-center justify-center gap-0.5 rounded-[20px] px-1 py-1.5"
                style={{ color: active ? 'var(--accent)' : 'var(--app-hint)' }}
                aria-current={active ? 'page' : undefined}
              >
                {item.icon ? (
                  <span className="relative">
                    <Icon name={item.icon} size={22} strokeWidth={active ? 2.2 : 1.9} />
                    {item.badge ? (
                      <span
                        className="tabular absolute -top-1.5 -right-2.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                        style={{
                          background: 'var(--app-danger)',
                          boxShadow: '0 0 0 2px var(--glass-strong)',
                        }}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                ) : null}
                <span
                  className={`truncate font-semibold ${item.icon ? 'text-[11px]' : 'py-1 text-sm'}`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
