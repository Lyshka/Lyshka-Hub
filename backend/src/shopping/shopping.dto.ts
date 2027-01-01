import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SHOPPING_PRIORITIES, type ShoppingPriority } from './shopping.priority';

const MAX_TITLE = 120;
const MAX_TITLES = 50;

export class ShoppingInitDto {
  @IsOptional()
  @IsString()
  initData?: string;
}

/** Сразу несколько покупок с одной важностью. */
export class ShoppingAddDto extends ShoppingInitDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Напиши, что купить' })
  @ArrayMaxSize(MAX_TITLES, { message: `За раз можно добавить до ${MAX_TITLES} покупок` })
  @IsString({ each: true })
  @MaxLength(MAX_TITLE, { each: true, message: 'Слишком длинное название' })
  titles!: string[];

  @IsIn(SHOPPING_PRIORITIES)
  priority!: ShoppingPriority;
}

export class ShoppingItemDto extends ShoppingInitDto {
  @IsString()
  @MaxLength(MAX_TITLE, { message: 'Слишком длинное название' })
  title!: string;

  @IsIn(SHOPPING_PRIORITIES)
  priority!: ShoppingPriority;
}

export class ShoppingBoughtDto extends ShoppingInitDto {
  @IsBoolean()
  bought!: boolean;
}
