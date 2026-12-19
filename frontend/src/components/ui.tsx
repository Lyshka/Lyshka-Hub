import {
  forwardRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { useTelegram } from '../telegram/TelegramProvider';
import { Icon, type IconName } from './Icon';

export { pluralRu } from '../lib/plural';

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

/* ───────────────────────── Button ───────────────────────── */

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tinted'
  | 'danger'
  | 'danger-solid'
  | 'ghost'
  | 'glass';

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  block?: boolean;
  iconOnly?: boolean;
  haptic?: false | 'light' | 'medium' | 'heavy' | 'selection';
  type?: 'button' | 'submit';
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    icon,
    iconRight,
    loading,
    block,
    iconOnly,
    haptic = 'light',
    className,
    children,
    disabled,
    onClick,
    type = 'button',
    ...rest
  },
  ref,
) {
  const { haptic: fire } = useTelegram();
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 20 : 18;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      onClick={(event) => {
        if (haptic) {
          fire(haptic);
        }
        onClick?.(event);
      }}
      className={cx(
        'btn',
        `btn-${size}`,
        `btn-${variant}`,
        iconOnly && 'btn-icon',
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="spinner" style={{ width: iconSize - 2, height: iconSize - 2 }} />
      ) : icon ? (
        <Icon name={icon} size={iconSize} strokeWidth={2.1} />
      ) : null}
      {children}
      {iconRight && !loading ? (
        <Icon name={iconRight} size={iconSize} strokeWidth={2.1} />
      ) : null}
    </button>
  );
});

/* ───────────────────────── Card ───────────────────────── */

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: 'section' | 'article' | 'div';
  padded?: boolean;
  strong?: boolean;
};

export function Card({
  as: Tag = 'section',
  padded = true,
  strong,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <Tag
      className={cx(
        strong ? 'glass-strong' : 'glass',
        'rounded-[26px]',
        padded && 'p-4',
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* ───────────────────────── Headers ───────────────────────── */

type PageHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
  icon?: ReactNode;
};

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  onBack,
  backLabel = 'Приложения',
  right,
  icon,
}: PageHeaderProps) {
  const { haptic } = useTelegram();
  return (
    <header className="animate-in px-4 pt-4">
      {onBack || right ? (
        <div className="mb-4 flex min-h-9 items-center justify-between gap-3">
          {onBack ? (
            <button
              type="button"
              onClick={() => {
                haptic('light');
                onBack();
              }}
              className="pressable btn-glass -ml-1 inline-flex h-9 items-center gap-1 rounded-full pr-3.5 pl-2 text-sm font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              <Icon name="chevron-left" size={18} strokeWidth={2.4} />
              {backLabel}
            </button>
          ) : (
            <span />
          )}
          {right ? <div className="flex items-center gap-2">{right}</div> : null}
        </div>
      ) : null}
      <div className="flex items-center gap-3.5">
        {icon ? <div className="shrink-0">{icon}</div> : null}
        <div className="min-w-0">
          {eyebrow ? (
            <p
              className="mb-1 text-[11px] font-bold tracking-[0.16em] uppercase"
              style={{ color: 'var(--accent)' }}
            >
              {eyebrow}
            </p>
          ) : null}
          <h1 className="font-display truncate text-[1.75rem] leading-[1.1] font-semibold">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-1 text-sm" style={{ color: 'var(--app-hint)' }}>
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export function SectionHeader({
  title,
  count,
  action,
  className,
}: {
  title: ReactNode;
  count?: number;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('flex items-end justify-between gap-3 px-1', className)}>
      <h2 className="font-display flex items-center gap-2 text-[1.05rem] font-semibold">
        {title}
        {count != null ? (
          <span
            className="tabular rounded-full px-2 py-0.5 text-xs font-bold"
            style={{
              background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
              color: 'var(--accent)',
            }}
          >
            {count}
          </span>
        ) : null}
      </h2>
      {action}
    </div>
  );
}

/* ───────────────────────── Feedback ───────────────────────── */

export function Spinner({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cx('spinner inline-block', className)}
      style={{ width: size, height: size }}
      aria-label="Загрузка"
    />
  );
}

export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return <div className={cx('skeleton rounded-2xl', className)} style={style} />;
}

export function LoadingCards({ count = 3, height = 96 }: { count?: number; height?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton
          key={index}
          className="rounded-[26px]"
          style={{ height, opacity: 1 - index * 0.18 }}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  icon = 'sparkle',
  title,
  text,
  action,
}: {
  icon?: IconName;
  title: ReactNode;
  text?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="animate-pop flex flex-col items-center px-6 py-9 text-center">
      <div
        className="mb-4 flex h-14 w-14 items-center justify-center rounded-[20px]"
        style={{
          background: 'color-mix(in srgb, var(--accent) 14%, transparent)',
          color: 'var(--accent)',
        }}
      >
        <Icon name={icon} size={26} />
      </div>
      <p className="font-display text-lg font-semibold">{title}</p>
      {text ? (
        <p className="mt-1.5 max-w-[17rem] text-sm leading-relaxed" style={{ color: 'var(--app-hint)' }}>
          {text}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  );
}

export function Notice({
  tone = 'info',
  children,
  onClose,
  className,
}: {
  tone?: 'info' | 'danger' | 'success' | 'warning';
  children: ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  const color =
    tone === 'danger'
      ? 'var(--app-danger)'
      : tone === 'success'
        ? 'var(--app-success)'
        : tone === 'warning'
          ? 'var(--app-warning)'
          : 'var(--accent)';
  const icon: IconName =
    tone === 'danger' || tone === 'warning' ? 'alert' : tone === 'success' ? 'check' : 'info';
  return (
    <div
      className={cx('animate-pop flex items-start gap-3 rounded-2xl px-4 py-3 text-sm', className)}
      style={{
        background: `color-mix(in srgb, ${color} 11%, var(--glass-bg))`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 22%, transparent)`,
      }}
    >
      <span className="mt-px" style={{ color }}>
        <Icon name={icon} size={18} strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="pressable -mr-1 rounded-full p-0.5"
          style={{ color: 'var(--app-hint)' }}
          aria-label="Закрыть"
        >
          <Icon name="x" size={16} />
        </button>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'accent',
  className,
}: {
  children: ReactNode;
  tone?: 'accent' | 'neutral' | 'danger' | 'success' | 'warning';
  className?: string;
}) {
  const color =
    tone === 'danger'
      ? 'var(--app-danger)'
      : tone === 'success'
        ? 'var(--app-success)'
        : tone === 'warning'
          ? 'var(--app-warning)'
          : tone === 'neutral'
            ? 'var(--app-hint)'
            : 'var(--accent)';
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] leading-none font-bold whitespace-nowrap',
        className,
      )}
      style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
    >
      {children}
    </span>
  );
}

/* ───────────────────────── Form controls ───────────────────────── */

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <span className="mb-1.5 block px-1 text-[12.5px] font-semibold" style={{ color: 'var(--app-hint)' }}>
      {children}
    </span>
  );
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  suffix?: ReactNode;
  icon?: IconName;
};

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, suffix, icon, className, ...rest },
  ref,
) {
  return (
    <label className={cx('block', className)}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <span className="app-input flex h-12 items-center gap-2 rounded-2xl px-3.5">
        {icon ? <Icon name={icon} size={18} style={{ color: 'var(--app-hint)' }} /> : null}
        <input
          ref={ref}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:opacity-60"
          {...rest}
        />
        {suffix ? (
          <span className="shrink-0 text-sm font-semibold" style={{ color: 'var(--app-hint)' }}>
            {suffix}
          </span>
        ) : null}
      </span>
      {hint ? (
        <span className="mt-1.5 block px-1 text-xs" style={{ color: 'var(--app-hint)' }}>
          {hint}
        </span>
      ) : null}
    </label>
  );
});

export function TextArea({
  label,
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode }) {
  return (
    <label className={cx('block', className)}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <textarea
        rows={3}
        className="field-input min-h-[5.5rem] resize-none rounded-2xl px-3.5 py-3 text-[15px] leading-relaxed"
        {...rest}
      />
    </label>
  );
}

function roundStep(value: number) {
  return Math.round(value * 100) / 100;
}

export function Stepper({
  label,
  value,
  onChange,
  min = 0,
  max = 9999,
  step = 1,
  suffix,
}: {
  label?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  const { haptic } = useTelegram();
  const numeric = Number(value.replace(',', '.'));
  const current = Number.isFinite(numeric) ? numeric : min;

  function bump(direction: 1 | -1) {
    const next = roundStep(Math.min(max, Math.max(min, current + direction * step)));
    if (next !== current) {
      haptic('selection');
      onChange(String(next));
    }
  }

  return (
    <div>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <div className="app-input flex h-12 items-center rounded-2xl px-1">
        <button
          type="button"
          onClick={() => bump(-1)}
          disabled={current <= min}
          className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-30"
          style={{ color: 'var(--accent)' }}
          aria-label="Меньше"
        >
          <Icon name="minus" size={18} strokeWidth={2.4} />
        </button>
        <div className="flex min-w-0 flex-1 items-baseline justify-center">
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            inputMode="decimal"
            className="tabular w-full min-w-0 bg-transparent text-center text-base font-bold outline-none"
          />
          {suffix ? (
            <span className="-ml-1 shrink-0 pr-1 text-xs font-semibold" style={{ color: 'var(--app-hint)' }}>
              {suffix}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => bump(1)}
          disabled={current >= max}
          className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-30"
          style={{ color: 'var(--accent)' }}
          aria-label="Больше"
        >
          <Icon name="plus" size={18} strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  const { haptic } = useTelegram();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        haptic('selection');
        onChange(!checked);
      }}
      className="relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50"
      style={{
        background: checked ? 'var(--app-success)' : 'var(--fill-medium)',
        boxShadow: checked ? 'none' : 'inset 0 0 0 1px var(--glass-edge)',
      }}
    >
      <span
        className="absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white transition-transform duration-300"
        style={{
          transform: checked ? 'translateX(20px)' : 'translateX(0)',
          transitionTimingFunction: 'var(--ease-spring)',
          boxShadow: '0 3px 8px rgba(0,0,0,0.15), 0 1px 1px rgba(0,0,0,0.16)',
        }}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { id: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const { haptic } = useTelegram();
  const index = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  );
  return (
    <div
      className={cx('relative grid rounded-[14px] p-[3px]', className)}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        background: 'var(--fill-medium)',
      }}
    >
      <span
        className="absolute top-[3px] bottom-[3px] left-[3px] rounded-[11px] transition-transform duration-300"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
          transitionTimingFunction: 'var(--ease-spring)',
          background: 'var(--glass-strong)',
          boxShadow: '0 3px 8px rgba(0,0,0,0.08), 0 0 0 0.5px rgba(0,0,0,0.04)',
        }}
      />
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => {
            if (option.id !== value) {
              haptic('selection');
              onChange(option.id);
            }
          }}
          className="relative z-[1] truncate rounded-[11px] px-2 py-[7px] text-[13px] font-semibold transition-colors"
          style={{ color: option.id === value ? 'var(--app-text)' : 'var(--app-hint)' }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────── Lists ───────────────────────── */

export function ListRow({
  title,
  subtitle,
  icon,
  right,
  onClick,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const content = (
    <>
      {icon ? <div className="shrink-0">{icon}</div> : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{title}</div>
        {subtitle ? (
          <div className="mt-0.5 text-[13px]" style={{ color: 'var(--app-hint)' }}>
            {subtitle}
          </div>
        ) : null}
      </div>
      {right}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cx('pressable flex w-full items-center gap-3 px-4 py-3 text-left', className)}
      >
        {content}
      </button>
    );
  }
  return <div className={cx('flex items-center gap-3 px-4 py-3', className)}>{content}</div>;
}

export function IconTile({
  icon,
  tone = 'accent',
  size = 40,
}: {
  icon: IconName;
  tone?: 'accent' | 'danger' | 'success' | 'warning' | 'neutral';
  size?: number;
}) {
  const color =
    tone === 'danger'
      ? 'var(--app-danger)'
      : tone === 'success'
        ? 'var(--app-success)'
        : tone === 'warning'
          ? 'var(--app-warning)'
          : tone === 'neutral'
            ? 'var(--app-hint)'
            : 'var(--accent)';
  return (
    <span
      className="flex items-center justify-center rounded-[13px]"
      style={{
        width: size,
        height: size,
        background: `color-mix(in srgb, ${color} 14%, transparent)`,
        color,
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} strokeWidth={2} />
    </span>
  );
}
