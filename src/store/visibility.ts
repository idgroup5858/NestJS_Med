import type { CollectionName, Patch } from '../domain/api';
import type { Role } from '../domain/types';

/**
 * Faqat shu rollarga yuboriladigan ro'yxatlar. Boshqalarga snapshot'da — bo'sh ro'yxat, patch'larda — bu ro'yxatlar
 * olib tashlanadi (`rev` ketma-ketligi buzilmaydi). Sklad harakatlarida kirim narxi bor (laborant faqat qoldiqni —
 * `stockItems.qty` ni ko'radi), xarajatlar — faqat rahbarga.
 */
export const RESTRICTED: Partial<Record<CollectionName, readonly Role[]>> = {
  stockMoves: ['admin', 'head_nurse'],
  expenses: ['admin'],
};

export function canSee(role: Role, name: CollectionName): boolean {
  const roles = RESTRICTED[name];
  return !roles || roles.includes(role);
}

/** Patch yopiq ro'yxatga tegadimi (tegmasa — hammaga bir xil yuboriladi). */
export function touchesRestricted(patch: Patch): boolean {
  const names = [...Object.keys(patch.upsert ?? {}), ...Object.keys(patch.remove ?? {})] as CollectionName[];
  return names.some((name) => RESTRICTED[name] !== undefined);
}

/**
 * Patch'ning shu rolga ko'rinadigan qismi. Hamma narsa olib tashlansa ham `upsert: {}` qoladi: brauzer uni oddiy patch
 * sifatida (rev +1) qo'llaydi — bo'sh `{ rev }` esa "o'zgarishsiz amal javobi" deb tushuniladi va oraliq paydo bo'lardi.
 */
export function patchFor(patch: Patch, role: Role): Patch {
  if (!touchesRestricted(patch)) return patch;
  const out: Patch = { ...patch, upsert: {} };
  for (const [name, rows] of Object.entries(patch.upsert ?? {}) as [CollectionName, never][])
    if (canSee(role, name)) out.upsert![name] = rows;
  const remove: NonNullable<Patch['remove']> = {};
  for (const [name, ids] of Object.entries(patch.remove ?? {}) as [CollectionName, string[]][]) if (canSee(role, name)) remove[name] = ids;
  if (Object.keys(remove).length) out.remove = remove;
  else delete out.remove;
  return out;
}
