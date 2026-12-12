/**
 * FaceID qoidasi (NYFF kassasidagi bilan bir xil, 2026-12-12): xodim klinikadagi terminalda «Kirish» / «Chiqish»
 * tugmasini bosib yuzini ko'rsatadi, HR tizimi (Vita Med HR) buni serverga yuboradi. Sozlamalarda FaceID yoqilgan
 * bo'lsa (`settings.faceIdRequired`) tizimga kirish va hamshira smenasi shu o'tishlarga qarab ruxsat oladi.
 */

/** Terminal tugmasi: «Kirish» va «Chiqish» (Tushlik / Qo'shimcha ish va tugmasiz o'tish hisobga olinmaydi). */
export const FACEID_STATUSES = ['checkIn', 'checkOut'] as const;
export type FaceIdStatus = (typeof FACEID_STATUSES)[number];

export const isFaceIdStatus = (value: unknown): value is FaceIdStatus =>
  typeof value === 'string' && (FACEID_STATUSES as readonly string[]).includes(value);

/**
 * Nima qilinmoqchi: `login` — tizimga kirish (login + parol); `open` — hamshira smenasini ochish; `close` — smenani
 * yopish.
 */
export type FaceIdNeed = 'login' | 'open' | 'close';

/** Smena ochish uchun «Kirish», yopish uchun «Chiqish» — shuncha vaqt ichida bo'lishi kerak. */
export const FACEID_WINDOW_MS = 10 * 60_000;

/** «Kirish» dan keyin xodim shu vaqtgacha klinikada hisoblanadi (smena uzunligi) — tizimga kira oladi. */
export const FACEID_PRESENCE_MS = 16 * 3_600_000;

/** Xodimning oxirgi «Kirish» / «Chiqish» i. */
export interface LastFaceIdEvent {
  status: FaceIdStatus;
  occurredAt: Date;
}

/**
 * Ruxsat bormi — xodimning **oxirgi** o'tishiga qarab:
 *  - `open` — oxirgisi «Kirish», 10 daqiqa ichida;
 *  - `close` — oxirgisi «Chiqish», 10 daqiqa ichida;
 *  - `login` — oxirgisi «Kirish» (16 soat ichida) yoki «Chiqish» (10 daqiqa ichida — ketayotib smenani yopish uchun).
 */
export function faceIdAllows(need: FaceIdNeed, last: LastFaceIdEvent | null, now: Date): boolean {
  if (!last) return false;
  const age = now.getTime() - last.occurredAt.getTime();
  if (age < 0) return false;
  const recent = age <= FACEID_WINDOW_MS;
  if (need === 'open') return last.status === 'checkIn' && recent;
  if (need === 'close') return last.status === 'checkOut' && recent;
  return last.status === 'checkIn' ? age <= FACEID_PRESENCE_MS : recent;
}

/** Tabel raqami (terminaldagi `employeeNo`, HR'da butun son): `"17"`, `"0017"`, `17` → 17; boshqasi — `null`. */
export function parseEmployeeNo(value: unknown): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,9}$/.test(text)) return null;
  const number = Number(text);
  return number > 0 ? number : null;
}

/** HR kaliti: `med.` + maxfiy qism (HR tizimi shu ko'rinishni tekshiradi). */
export const HR_KEY_PATTERN = /^med\.[A-Za-z0-9_-]{16,}$/;

/** Kalitning ko'rinadigan qismi: `med.…a1b2`. */
export const hrKeyHint = (key: string): string => `med.…${key.slice(-4)}`;
