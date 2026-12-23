import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DEBT_CURRENCIES = ['BYN', 'USD', 'EUR'] as const;
export type DebtCurrency = (typeof DEBT_CURRENCIES)[number];

/**
 * lent — я дал в долг, repaid — мне вернули,
 * borrowed — я взял в долг, returned — я вернул.
 */
export const DEBT_KINDS = ['lent', 'repaid', 'borrowed', 'returned'] as const;
export type DebtKind = (typeof DEBT_KINDS)[number];

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export class DebtsInitDto {
  @IsOptional()
  @IsString()
  initData?: string;
}

export class DebtEntryDto extends DebtsInitDto {
  /** Без personId человек ищется по имени, а если его нет — создаётся. */
  @IsOptional()
  @IsString()
  personId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsIn(DEBT_KINDS)
  kind!: DebtKind;

  @IsNumber({}, { message: 'Сумма должна быть числом' })
  @Min(0.01, { message: 'Сумма должна быть больше нуля' })
  @Max(10_000_000, { message: 'Слишком большая сумма' })
  amount!: number;

  @IsIn(DEBT_CURRENCIES)
  currency!: DebtCurrency;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsOptional()
  @Matches(YMD, { message: 'Неверная дата' })
  dueDate?: string | null;
}

export class DebtPersonDto extends DebtsInitDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsOptional()
  @Matches(YMD, { message: 'Неверная дата' })
  dueDate?: string | null;
}
