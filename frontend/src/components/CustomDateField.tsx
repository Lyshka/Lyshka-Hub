import { useRef } from 'react';
import { Icon } from './Icon';
import { FieldLabel } from './ui';

type CustomDateFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
};

function formatDisplay(value: string) {
  if (!value) {
    return null;
  }
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

export function CustomDateField({ label, value, onChange }: CustomDateFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function openPicker() {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    try {
      if (typeof input.showPicker === 'function') {
        input.showPicker();
        return;
      }
    } catch {
      //
    }
    input.focus();
    input.click();
  }

  const display = formatDisplay(value);

  return (
    <div className="block">
      <FieldLabel>{label}</FieldLabel>
      <button
        type="button"
        onClick={openPicker}
        className="app-input relative flex h-12 w-full items-center gap-2 overflow-hidden rounded-2xl px-3.5 text-left"
      >
        <span style={{ color: 'var(--accent)' }}>
          <Icon name="calendar" size={18} />
        </span>
        <span
          className="tabular flex-1 truncate text-[15px] font-semibold"
          style={{ color: display ? 'var(--app-text)' : 'var(--app-hint)' }}
        >
          {display ?? 'Любая'}
        </span>
        {value ? (
          <span
            role="button"
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation();
              onChange('');
            }}
            className="relative z-[3] -mr-1 rounded-full p-1"
            style={{ color: 'var(--app-hint)' }}
            aria-label="Очистить"
          >
            <Icon name="x" size={14} strokeWidth={2.4} />
          </span>
        ) : null}
        <input
          ref={inputRef}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onInput={(e) => onChange((e.target as HTMLInputElement).value)}
          className="date-native-input"
          tabIndex={-1}
        />
      </button>
    </div>
  );
}
