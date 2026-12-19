import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTelegram } from '../telegram/TelegramProvider';
import { Icon, type IconName } from './Icon';
import { Button } from './ui';

/* ───────────────────────── Sheet ───────────────────────── */

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center" role="dialog" aria-modal>
      <div
        className="sheet-backdrop absolute inset-0"
        style={{ background: 'rgba(5, 8, 14, 0.42)', backdropFilter: 'blur(3px)' }}
        onClick={onClose}
      />
      <div
        className="sheet-panel glass-strong relative w-full max-w-md rounded-t-[30px] px-5 pt-2.5"
        style={{ paddingBottom: 'calc(20px + var(--safe-bottom))' }}
      >
        <div
          className="mx-auto mb-3 h-[5px] w-10 rounded-full"
          style={{ background: 'var(--fill-medium)' }}
        />
        {title ? (
          <h2 className="font-display mb-3 text-center text-lg font-semibold">{title}</h2>
        ) : null}
        <div className="max-h-[75dvh] overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/* ───────────────────────── Confirm ───────────────────────── */

type ConfirmOptions = {
  title: ReactNode;
  text?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  icon?: IconName;
};

type ConfirmState = ConfirmOptions & { resolve: (ok: boolean) => void };

/* ───────────────────────── Toast ───────────────────────── */

type ToastTone = 'info' | 'success' | 'danger';

type ToastOptions = {
  text: ReactNode;
  tone?: ToastTone;
  action?: { label: string; onClick: () => void };
  duration?: number;
};

type ToastItem = ToastOptions & { id: number };

type FeedbackContextValue = {
  toast: (options: ToastOptions | string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { haptic } = useTelegram();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastOptions | string) => {
      const options = typeof input === 'string' ? { text: input } : input;
      const id = nextId.current++;
      if (options.tone === 'danger') {
        haptic('error');
      } else if (options.tone === 'success') {
        haptic('success');
      }
      setToasts((prev) => [...prev.slice(-2), { ...options, id }]);
      window.setTimeout(() => dismiss(id), options.duration ?? (options.action ? 5000 : 2800));
    },
    [dismiss, haptic],
  );

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        haptic(options.danger ? 'warning' : 'light');
        setConfirmState({ ...options, resolve });
      }),
    [haptic],
  );

  const closeConfirm = useCallback(
    (ok: boolean) => {
      setConfirmState((state) => {
        state?.resolve(ok);
        return null;
      });
    },
    [],
  );

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {createPortal(
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center gap-2 px-4"
          style={{ paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}
        >
          {toasts.map((item) => {
            const color =
              item.tone === 'danger'
                ? 'var(--app-danger)'
                : item.tone === 'success'
                  ? 'var(--app-success)'
                  : 'var(--accent)';
            const icon: IconName =
              item.tone === 'danger' ? 'alert' : item.tone === 'success' ? 'check' : 'info';
            return (
              <div
                key={item.id}
                className="toast-in glass-strong pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[20px] py-3 pr-3 pl-3.5 text-sm font-medium"
              >
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                  style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}
                >
                  <Icon name={icon} size={16} strokeWidth={2.4} />
                </span>
                <span className="min-w-0 flex-1 leading-snug">{item.text}</span>
                {item.action ? (
                  <button
                    type="button"
                    className="pressable shrink-0 rounded-full px-3 py-1.5 text-[13px] font-bold"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                      color: 'var(--accent)',
                    }}
                    onClick={() => {
                      haptic('light');
                      item.action?.onClick();
                      dismiss(item.id);
                    }}
                  >
                    {item.action.label}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>,
        document.body,
      )}

      <Sheet open={Boolean(confirmState)} onClose={() => closeConfirm(false)}>
        {confirmState ? (
          <div className="pt-2 text-center">
            <div
              className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[20px]"
              style={{
                background: confirmState.danger
                  ? 'color-mix(in srgb, var(--app-danger) 13%, transparent)'
                  : 'color-mix(in srgb, var(--accent) 13%, transparent)',
                color: confirmState.danger ? 'var(--app-danger)' : 'var(--accent)',
              }}
            >
              <Icon
                name={confirmState.icon ?? (confirmState.danger ? 'trash' : 'info')}
                size={26}
              />
            </div>
            <h2 className="font-display text-xl font-semibold">{confirmState.title}</h2>
            {confirmState.text ? (
              <p className="mx-auto mt-2 max-w-[19rem] text-sm leading-relaxed" style={{ color: 'var(--app-hint)' }}>
                {confirmState.text}
              </p>
            ) : null}
            <div className="mt-6 grid gap-2">
              <Button
                size="lg"
                block
                variant={confirmState.danger ? 'danger-solid' : 'primary'}
                haptic={confirmState.danger ? 'heavy' : 'medium'}
                onClick={() => closeConfirm(true)}
              >
                {confirmState.confirmLabel ?? 'Подтвердить'}
              </Button>
              <Button size="lg" block variant="secondary" onClick={() => closeConfirm(false)}>
                {confirmState.cancelLabel ?? 'Отмена'}
              </Button>
            </div>
          </div>
        ) : null}
      </Sheet>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback вне FeedbackProvider');
  }
  return ctx;
}
