import type { ReactNode } from 'react';
import { CustomDateField } from './CustomDateField';
import { Button, Card } from './ui';

type DayRangeFilterProps = {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onApply: () => void;
  onReset: () => void;
  disabled?: boolean;
  children?: ReactNode;
};

export function DayRangeFilter({
  from,
  to,
  onFromChange,
  onToChange,
  onApply,
  onReset,
  disabled,
  children,
}: DayRangeFilterProps) {
  return (
    <Card className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <CustomDateField label="С" value={from} onChange={onFromChange} />
        <CustomDateField label="По" value={to} onChange={onToChange} />
      </div>
      {children}
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={disabled} onClick={onApply} icon="filter">
          Показать
        </Button>
        <Button disabled={disabled} onClick={onReset} variant="secondary">
          Сбросить
        </Button>
      </div>
    </Card>
  );
}
