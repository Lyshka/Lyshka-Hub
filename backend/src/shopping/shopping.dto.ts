import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { SHOPPING_PRIORITIES, type ShoppingPriority } from './shopping.priority';

export class ShoppingInitDto {
  @IsOptional()
  @IsString()
  initData?: string;
}

export class ShoppingItemDto extends ShoppingInitDto {
  /** Без id создаётся новая покупка. */
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  @IsIn(SHOPPING_PRIORITIES)
  priority!: ShoppingPriority;
}

export class ShoppingBoughtDto extends ShoppingInitDto {
  @IsBoolean()
  bought!: boolean;
}
