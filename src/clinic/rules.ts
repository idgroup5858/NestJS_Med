import { And, IsNull, LessThan, MoreThanOrEqual, type EntityManager } from 'typeorm';
import { fail } from '../common/errors';
import { PrescriptionRow } from '../database/entities';
import { categoryExecutor, isBuiltinCategory } from '../domain/categories';
import { currentBed } from '../domain/clinic';
import { addDays, parseISODate } from '../domain/dates';
import type { Db, ID, ISODate, Order, Staff, Stay, Visit } from '../domain/types';

/**
 * Amallar uchun umumiy tekshiruvlar. Frontend (`data/actions.ts`) bularni bilmasdan ham ishlaydi — server qoidani
 * buzadigan so'rovni (eskirgan sahifa, ikki kassir, qo'lda yuborilgan so'rov) xato kodi bilan rad etadi.
 */

export function need<T>(value: T | undefined, what: string): T {
  return value === undefined ? fail('not_found', what) : value;
}

/** Qabul ustida ishlash (boshlash, saqlash, yakunlash): o'z qabuli (admin — hammasi), bekor qilinmagan, to'langan. */
export function assertVisitWork(actor: Staff, v: Visit): void {
  if (actor.role !== 'admin' && v.doctorId !== actor.id) fail('not_owner');
  if (v.status === 'cancelled') fail('visit_cancelled');
  if (v.payment === 'unpaid') fail('visit_unpaid');
}

/** Yo'llanmani bajaruvchi: toifaning ijrochi roli (laborant, UZI/EKG vrachi, fizioterapevt, ...) yoki admin. */
export function assertExecutor(d: Db, actor: Staff, o: Order): void {
  if (actor.role === 'admin') return;
  if (categoryExecutor(d, o.category) !== actor.role) fail('wrong_executor', o.category);
}

/** Ijro uchun ochiq: bekor qilinmagan va (oldindan to'lanadigan bo'lsa) to'langan. */
export function assertOrderOpen(o: Order): void {
  if (o.status === 'cancelled' || o.status === 'unpaid') fail('order_closed', o.status);
}

/** Seans bilan bajariladigan toifa: fizio, massaj yoki admin qo'shgan toifa (lab/IFA/UZI/EKG — natija bilan). */
export function isSessionCategory(category: string): boolean {
  return !isBuiltinCategory(category) || category === 'physio' || category === 'massage';
}

/** O'rin band: boshqa faol bemorning hozirgi joyi shu palata va o'rin. */
export function bedTaken(stays: readonly Stay[], roomId: ID, bed: number, exceptStayId?: ID): boolean {
  return stays.some((s) => {
    if (s.status !== 'active' || s.id === exceptStayId) return false;
    const cur = currentBed(s);
    return !!cur && !cur.to && cur.roomId === roomId && cur.bed === bed;
  });
}

/** Klinika vaqti bo'yicha sanalar oralig'i → `timestamptz` sharti: [from 00:00, to+1 00:00). */
export function createdBetween(from: ISODate, to: ISODate) {
  return And(MoreThanOrEqual(parseISODate(from)), LessThan(parseISODate(addDays(to, 1))));
}

/** Hamshiraning ochiq smenasi (scope uchun). */
export const openShiftOf = (nurseId: ID) => ({ where: { nurseId, closedAt: IsNull() } });

/**
 * Tayinlov va shu bemorning qolgan statsionar tayinlovlari (scope uchun): tahrirlangan kuni vazifalar eski va yangi
 * tayinlovga bo'linadi (`rxTimesOn`) — bittasining o'zi bilan ro'yxat noto'g'ri chiqadi.
 */
export async function stayRx(em: EntityManager, rxId: ID): Promise<{ stayId?: ID; ids: ID[] }> {
  const stayId = (await em.findOneBy(PrescriptionRow, { id: rxId }))?.stayId;
  if (!stayId) return { ids: [rxId] };
  const rows = await em.find(PrescriptionRow, { select: { id: true }, where: { stayId } });
  return { stayId, ids: rows.map((r) => r.id) };
}

/**
 * Qisman yangilash: `patch` dagi maydonlar yoziladi, `unset` dagilar (faqat ixtiyoriylari — DTO tekshiradi)
 * o'chiriladi. JSON da `undefined` yo'qolgani uchun bo'shatish alohida ro'yxat bilan keladi; `null` qiymat esa —
 * xato (majburiy maydon bo'shab qolmasin: bazada 500 o'rniga 400).
 */
export function applyPatch<T extends object>(target: T, patch: object, unset: readonly string[] = []): void {
  const t = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) if (value === null) fail('invalid_input', `${key}: null — bo'shatish uchun "unset"`);
  for (const [key, value] of Object.entries(patch)) if (value !== undefined) t[key] = value;
  for (const key of unset) delete t[key];
}

/** DTO nusxasidan oddiy obyekt (class-transformer nusxasi bazaga va javobga toza tushsin). */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
