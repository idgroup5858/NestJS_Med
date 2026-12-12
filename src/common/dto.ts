/**
 * DTO kalitlari domen tipi bilan AYNAN bir xil ekanini kompilyatsiyada tekshirish (frontend yangi maydon yuborsa-yu,
 * DTO da bo'lmasa — `forbidNonWhitelisted` so'rovni rad etadi; shuning uchun ro'yxatlar bir xil bo'lishi shart):
 *
 *   keysMatch<ServiceDto, Service>(true)
 */
export type SameKeys<A, B> = [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [never, never]
  ? true
  : { missingInDto: Exclude<keyof B, keyof A>; extraInDto: Exclude<keyof A, keyof B> };

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function keysMatch<A, B>(check: SameKeys<A, B>): void {}

/** id (katalog, yo'l parametri): harf, raqam, `_`, `-`, `.`, `|` — 120 belgigacha. */
export const ID_PATTERN = /^[A-Za-z0-9_.|:-]{1,120}$/;

/** 'YYYY-MM-DD' */
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 'HH:MM' */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "2026-11" */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
