import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class GiftsInitDto {
  @IsOptional()
  @IsString()
  initData?: string;

  @IsOptional()
  @IsInt()
  ownerId?: number;
}

export class GiftPersonDto {
  @IsOptional()
  @IsString()
  initData?: string;

  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  relation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  emoji?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  occasion?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  dateMonth?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dateDay?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  budget?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class GiftIdeaDto {
  @IsOptional()
  @IsString()
  initData?: string;

  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  personId!: string;

  @IsString()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  url?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class GiftStatusDto {
  @IsOptional()
  @IsString()
  initData?: string;

  @IsIn(['idea', 'bought', 'given'])
  status!: 'idea' | 'bought' | 'given';
}
