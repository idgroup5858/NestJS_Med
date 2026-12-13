import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export const ICD_LIMIT_DEFAULT = 20;
export const ICD_LIMIT_MAX = 50;

/** `GET /icd10?q=&limit=` */
export class Icd10QueryDto {
  /** kod yoki so'z: `I10`, `Ш10`, `гиперт` (bo'shliqlar qirqiladi) */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 100)
  q: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ICD_LIMIT_MAX)
  limit?: number;
}
