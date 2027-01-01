import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';

/** Планка одна — на покупку EUR: только она участвует в расчёте вывода. */
export const RATE_WATCH_KEY = 'eur_buy';

export class RatesInitDto {
  @IsOptional()
  @IsString()
  initData?: string;
}

export class RatesWatchDto {
  @IsOptional()
  @IsString()
  initData?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsNumber()
  @Min(0)
  threshold?: number | null;
}

export class RatesCalcDto {
  @IsOptional()
  @IsString()
  initData?: string;

  @IsNumber()
  @Min(0.01)
  amountUsd!: number;
}
