import { Injectable, PipeTransform } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateNested,
  buildMessage,
  type ValidationOptions,
} from 'class-validator';
import { appError } from '../../common/errors';
import { DATE_PATTERN, ID_PATTERN, keysMatch } from '../../common/dto';
import type { CheckoutInput } from '../../domain/payments';
import type { LText } from '../../domain/i18n';
import type { Diagnosis, PaymentDiscount, PaymentTender, Role, Vitals } from '../../domain/types';

/**
 * Umumiy DTO lar. Qoida: domen tipini aks ettiruvchi har bir DTO yonida `keysMatch<Dto, Tip>(true)` — tipga maydon
 * qo'shilsa-yu, DTO ga qo'shilmasa, kompilyatsiya xatosi (aks holda `whitelist` maydonni jimgina tashlab yuborardi).
 */

export const ROLES: Role[] = ['admin', 'reception', 'doctor', 'nurse', 'head_nurse', 'lab', 'diagnostics', 'physio'];

/** Yo'l parametri (`:id`, `:key`) — `ID_PATTERN` ga mos bo'lmasa `invalid_input`. */
@Injectable()
export class IdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !ID_PATTERN.test(value)) throw appError('invalid_input', `id: ${String(value).slice(0, 40)}`);
    return value;
  }
}

/** Obyekt: kalit → qator (yoki son). `nullable` — qiymat `null` ham bo'lishi mumkin (keyin tozalanadi). */
export function IsRecordOf(kind: 'string' | 'number', options?: ValidationOptions & { nullable?: boolean }) {
  return ValidateBy(
    {
      name: 'isRecordOf',
      validator: {
        validate: (value: unknown) => {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
          const entries = Object.entries(value);
          if (entries.length > 2000) return false;
          return entries.every(([key, v]) => {
            if (key.length > 200) return false;
            if (v === null) return !!options?.nullable;
            return kind === 'string' ? typeof v === 'string' && v.length <= 20_000 : typeof v === 'number' && Number.isFinite(v);
          });
        },
        defaultMessage: buildMessage((each) => `${each}$property must be an object of ${kind} values`, options),
      },
    },
    options,
  );
}

/** Id (ichki obyektlarda — lab ko'rsatkichi, protokol maydoni ham). */
export const IsId = () => Matches(ID_PATTERN);

/** Narx / summa chegarasi (so'm): bazadagi `integer` (2^31) dan ancha past — chek, oylik yig'indilari ham sig'sin. */
export const MAX_MONEY = 1_000_000_000;

/** Pul — butun so'm, 0 … 1 mlrd (kasr yoki juda katta qiymat bazada 500 xato bermasin). */
export function Money() {
  return function (target: object, key: string) {
    IsInt()(target, key);
    Min(0)(target, key);
    Max(MAX_MONEY)(target, key);
  };
}

/** 'YYYY-MM-DD' — haqiqiy kalendar sanasi (2026-02-30 emas), 1900–2100 yillar. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1900 || y > 2100) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function IsCalendarDate(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isCalendarDate',
      validator: {
        validate: (value: unknown) => isCalendarDate(value),
        defaultMessage: buildMessage((each) => `${each}$property must be a real date YYYY-MM-DD`, options),
      },
    },
    options,
  );
}

/**
 * Majburiy ichki obyekt. Faqat `@ValidateNested()` yetmaydi: class-validator yo'q (`undefined`) qiymatni tekshirmay
 * o'tkazib yuboradi va amal kodi yo'q obyekt bilan yiqiladi (500). Bu yerda — `invalid_input` (400).
 */
export function Nested(type: () => new () => object) {
  return function (target: object, key: string) {
    IsDefined()(target, key);
    IsObject()(target, key);
    ValidateNested()(target, key);
    Type(type)(target, key);
  };
}

export class LTextDto {
  @IsString()
  @MaxLength(500)
  uz: string;

  @IsString()
  @MaxLength(500)
  ru: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  oz?: string;
}
keysMatch<LTextDto, LText>(true);

export class DiagnosisDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  code?: string;

  @IsString()
  @MaxLength(1000)
  text: string;

  @IsIn(['main', 'complication', 'concomitant'])
  kind: Diagnosis['kind'];
}
keysMatch<DiagnosisDto, Diagnosis>(true);

/** Tashxislar ro'yxati (qabul, yotqizish, chiqarish). */
export function Diagnoses() {
  return function (target: object, key: string) {
    IsArray()(target, key);
    ArrayMaxSize(50)(target, key);
    ValidateNested({ each: true })(target, key);
    Type(() => DiagnosisDto)(target, key);
  };
}

/** Hayotiy ko'rsatkichlar — aql bovar qiladigan chegaralar (masalan, 36.6 o'rniga 366 yozilsa — rad etiladi). */
export class VitalsDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bp?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(400)
  pulse?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  temp?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(700)
  weight?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(300)
  height?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  spo2?: number;
}
keysMatch<VitalsDto, Vitals>(true);

/** Pul — butun so'm (bazada `integer`). */
export class TenderDto {
  @IsIn(['cash', 'card', 'transfer'])
  method: PaymentTender['method'];

  @Money()
  amount: number;
}
keysMatch<TenderDto, PaymentTender>(true);

export class DiscountDto {
  @Money()
  amount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  percent?: number;

  @IsString()
  @MaxLength(500)
  reason: string;
}
keysMatch<DiscountDto, PaymentDiscount>(true);

/** Kassa formasi: usul (aralash bo'lsa — bo'linishi), chegirma. Summalar serverda qayta tekshiriladi. */
export class CheckoutDto {
  @IsIn(['cash', 'card', 'transfer', 'mixed'])
  method: CheckoutInput['method'];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => TenderDto)
  split?: TenderDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DiscountDto)
  discount?: DiscountDto;
}
keysMatch<CheckoutDto, CheckoutInput>(true);

/** Ixtiyoriy mantiqiy maydon. */
export function OptionalBool() {
  return function (target: object, key: string) {
    IsOptional()(target, key);
    IsBoolean()(target, key);
  };
}
