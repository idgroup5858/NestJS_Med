// AVTOMATIK NUSXA — ReactJS_Med/src/domain/dates.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { ISODate, ISODateTime } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Mahalliy sana → 'YYYY-MM-DD'. */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayISO(): ISODate {
  return toISODate(new Date())
}

export function nowISO(): ISODateTime {
  return new Date().toISOString()
}

/** 'YYYY-MM-DD' → mahalliy yarim tun. */
export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

/** Vaqtning mahalliy sanasi. */
export function dateOf(dt: ISODateTime): ISODate {
  return toISODate(new Date(dt))
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** b − a, kunlarda (kalendar bo'yicha). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000)
}

/** Sana + 'HH:MM' → Date (mahalliy). */
export function atTime(date: ISODate, time: string): Date {
  const d = parseISODate(date)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h ?? 0, m ?? 0, 0, 0)
  return d
}

/** To'liq yillar. */
export function ageYears(birth: ISODate, at: ISODate = todayISO()): number {
  const b = parseISODate(birth)
  const a = parseISODate(at)
  let age = a.getFullYear() - b.getFullYear()
  if (a.getMonth() < b.getMonth() || (a.getMonth() === b.getMonth() && a.getDate() < b.getDate())) age--
  return Math.max(0, age)
}

/** 'HH:MM' joriy vaqt. */
export function nowHM(): string {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function isSameDay(dt: ISODateTime, date: ISODate): boolean {
  return dateOf(dt) === date
}
