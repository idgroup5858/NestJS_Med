// AVTOMATIK NUSXA — ReactJS_Med/src/domain/dates.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { ISODate, ISODateTime } from './types'

/**
 * Sana va vaqt — doim KLINIKA vaqti bilan (Toshkent: UTC+5, 1992 yildan beri yozgi vaqt yo'q), brauzer yoki server
 * qaysi zonada turishidan qat'i nazar. Qiymatlar ikki xil:
 *   - payt (ISODateTime, Date, ms) → klinika soati: toISODate, dateOf, timeOf, clinicParts, atTime, todayISO, nowHM;
 *   - kalendar sanasi (ISODate 'YYYY-MM-DD') → zonasiz sof kalendar hisobi: addDays, diffDays, ageYears, weekdayOf.
 * "Hozir" — `nowMs()`: kompyuter soati + server soati bilan farq (`setClockOffset`; frontendda `app/clock.ts`
 * o'rnatadi, backendda doim 0). Davomiylikni o'lchash (kutish, so'rov vaqti) uchun — oddiy `Date.now()`.
 */

/** Klinika vaqt zonasi (IANA). */
export const CLINIC_TZ = 'Asia/Tashkent'
/** Klinika zonasining UTC dan farqi — Intl bir marta tasdiqlasa, hamma hisob shu bilan (tez yo'l). */
const CLINIC_OFFSET_MS = 5 * 3_600_000
const DAY_MS = 86_400_000

const pad = (n: number) => String(n).padStart(2, '0')

// ─────────────────────────── soat farqi ───────────────────────────

let clockSkew = 0

/** Server soati − kompyuter soati, ms (0 — tuzatilmaydi). */
export function setClockOffset(ms: number): void {
  clockSkew = Number.isFinite(ms) ? Math.round(ms) : 0
}

export function clockOffset(): number {
  return clockSkew
}

/** Hozirgi payt, ms — server soati bo'yicha tuzatilgan. */
export function nowMs(): number {
  return Date.now() + clockSkew
}

// ─────────────────────────── klinika zonasi ───────────────────────────

/** Payt: Date, ms yoki ISO vaqt. */
export type Instant = Date | number | ISODateTime

/** undefined — hali tekshirilmagan; true — doimiy UTC+5 (tez yo'l); false — har payt Intl bilan */
let fixedZone: boolean | undefined
let zoneFormat: Intl.DateTimeFormat | undefined
/** Intl yo'lida: UTC kuni → shu kundagi farq (kun ichida farq o'zgarsa — NaN: har chaqiruvda Intl) */
const dayOffsets = new Map<number, number>()

/** Intl bo'yicha klinika zonasining [ms] paytdagi UTC dan farqi. */
function intlOffset(ms: number): number {
  zoneFormat ??= new Intl.DateTimeFormat('en-US', {
    timeZone: CLINIC_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  })
  const p: Record<string, number> = {}
  for (const part of zoneFormat.formatToParts(ms)) p[part.type] = Number(part.value)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

/** Bir martalik: Intl ham o'tgan, joriy va keyingi yilda zonani doimiy UTC+5 deydimi (yozgi vaqt, farq o'zgarishi yo'q). */
function checkFixedZone(): boolean {
  try {
    const from = Date.UTC(new Date().getUTCFullYear() - 1, 0, 1)
    for (let i = 0; i < 37; i++) if (intlOffset(from + i * 30 * DAY_MS) !== CLINIC_OFFSET_MS) return false
    return true
  } catch {
    // Intl bu zonani bilmaydi — doimiy farqdan boshqa yo'l yo'q
    return true
  }
}

/** Klinika zonasining [ms] paytdagi UTC dan farqi. */
function offsetAt(ms: number): number {
  fixedZone ??= checkFixedZone()
  if (fixedZone) return CLINIC_OFFSET_MS
  const day = Math.floor(ms / DAY_MS)
  let off = dayOffsets.get(day)
  if (off === undefined) {
    const start = intlOffset(day * DAY_MS)
    off = start === intlOffset((day + 1) * DAY_MS - 1000) ? start : NaN
    if (dayOffsets.size >= 4096) dayOffsets.clear()
    dayOffsets.set(day, off)
  }
  return Number.isNaN(off) ? intlOffset(ms) : off
}

/** Payt → klinika devoriy soati: qiymatlari UTC getter'lari (getUTCHours, ...) bilan o'qiladi. */
function wall(t: Instant): Date {
  const ms = typeof t === 'number' ? t : typeof t === 'string' ? Date.parse(t) : t.getTime()
  return new Date(Number.isFinite(ms) ? ms + offsetAt(ms) : NaN)
}

/** Klinika devoriy vaqti (UTC ko'rinishida, ms) → payt, ms. */
function fromWall(wallMs: number): number {
  if (!Number.isFinite(wallMs)) return NaN
  return wallMs - offsetAt(wallMs - offsetAt(wallMs - CLINIC_OFFSET_MS))
}

/** Faqat testlar uchun: Intl yo'lini majburlash (`false` — yana avtomatik tanlov). */
export function forceIntlZone(on: boolean): void {
  fixedZone = on ? false : undefined
  dayOffsets.clear()
}

const isoOf = (w: Date): ISODate => `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}`

/** 'YYYY-MM-DD' → [yil, oy (1–12), kun] — zonasiz. */
function ymd(iso: ISODate): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number)
  return [y, m ?? 1, d ?? 1]
}

/** Kalendar sanasi → shu sananing UTC yarim tuni (faqat ichki kalendar hisobi uchun). */
function utcDay(iso: ISODate): number {
  const [y, m, d] = ymd(iso)
  return Date.UTC(y, m - 1, d)
}

// ─────────────────────────── paytlar (klinika soati) ───────────────────────────

export interface ClinicParts {
  y: number
  /** 1–12 */
  m: number
  d: number
  hh: number
  mm: number
  /** hafta kuni: 0 — yakshanba, 1 — dushanba … 6 — shanba */
  wd: number
}

/** Paytning klinika vaqtidagi qismlari (sana, soat, hafta kuni). */
export function clinicParts(t: Instant): ClinicParts {
  const w = wall(t)
  return { y: w.getUTCFullYear(), m: w.getUTCMonth() + 1, d: w.getUTCDate(), hh: w.getUTCHours(), mm: w.getUTCMinutes(), wd: w.getUTCDay() }
}

/** Payt → klinika vaqti bo'yicha sana 'YYYY-MM-DD'. */
export function toISODate(d: Date): ISODate {
  return isoOf(wall(d))
}

/** Bugungi sana (klinika vaqti, tuzatilgan soat bilan). */
export function todayISO(): ISODate {
  return isoOf(wall(nowMs()))
}

export function nowISO(): ISODateTime {
  return new Date(nowMs()).toISOString()
}

/** Paytning klinika vaqti bo'yicha sanasi. */
export function dateOf(dt: ISODateTime): ISODate {
  return isoOf(wall(dt))
}

/** Paytning klinika vaqti 'HH:MM'. */
export function timeOf(t: Instant): string {
  const w = wall(t)
  return `${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`
}

/** 'HH:MM' joriy vaqt (klinika). */
export function nowHM(): string {
  return timeOf(nowMs())
}

export function isSameDay(dt: ISODateTime, date: ISODate): boolean {
  return dateOf(dt) === date
}

/** Sana + 'HH:MM' (klinika vaqti) → payt. */
export function atTime(date: ISODate, time: string): Date {
  const [y, m, d] = ymd(date)
  const [h, mi] = time.split(':').map(Number)
  return new Date(fromWall(Date.UTC(y, m - 1, d, h ?? 0, mi ?? 0)))
}

/** 'YYYY-MM-DD' → shu kun klinika vaqti bilan 00:00 (payt). Kalendar hisobi uchun — addDays, diffDays, weekdayOf. */
export function parseISODate(iso: ISODate): Date {
  return atTime(iso, '00:00')
}

// ─────────────────────────── kalendar sanalari (zonasiz) ───────────────────────────

export function addDays(iso: ISODate, n: number): ISODate {
  const [y, m, d] = ymd(iso)
  return isoOf(new Date(Date.UTC(y, m - 1, d + n)))
}

/** b − a, kunlarda (kalendar bo'yicha). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((utcDay(b) - utcDay(a)) / DAY_MS)
}

/** Kalendar sanasining hafta kuni: 0 — yakshanba, 1 — dushanba … 6 — shanba. */
export function weekdayOf(iso: ISODate): number {
  return new Date(utcDay(iso)).getUTCDay()
}

/** Oydagi kunlar soni (oy: 1–12). */
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** To'liq yillar (kalendar bo'yicha). */
export function ageYears(birth: ISODate, at: ISODate = todayISO()): number {
  const [by, bm, bd] = ymd(birth)
  const [ay, am, ad] = ymd(at)
  let age = ay - by
  if (am < bm || (am === bm && ad < bd)) age--
  return Math.max(0, age)
}
