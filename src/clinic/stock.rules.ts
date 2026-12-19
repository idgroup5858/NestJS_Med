import { nowISO } from '../domain/dates';
import type { Db, ID, Order, StockMove } from '../domain/types';

/** Miqdorni 3 kasr xonasigacha (0.1 + 0.2 kabi qoldiqlar to'planmasin). */
export const roundQty = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Xizmat bajarildi (natija "Tayyor" / oxirgi seans): xizmatning sarf me'yori bo'yicha materiallar hisobdan chiqadi
 * (me'yor × yo'llanma soni). Bir yo'llanmaga — bir marta: shu yo'llanmaning sarfi bor bo'lsa (qayta saqlangan natija,
 * bekor qilib qayta o'tkazilgan seans) — hech narsa qilinmaydi. Qoldiq yetmasa ham ish to'xtamaydi (manfiyga tushadi).
 * `d.stockMoves` — shu yo'llanmaning sarf yozuvlari yuklangan bo'lishi kerak (`useMovesOf`).
 */
export function consumeForOrder(d: Db, o: Order, by: ID, uid: (prefix?: string) => string): void {
  const norms = d.services.find((s) => s.id === o.serviceId)?.consumption ?? [];
  if (!norms.length || d.stockMoves.some((m) => m.kind === 'use' && m.orderId === o.id)) return;
  const at = nowISO();
  for (const n of norms) {
    const item = d.stockItems.find((x) => x.id === n.itemId);
    if (!item) continue;
    const qty = roundQty(n.qty * Math.max(1, o.qty));
    const move: StockMove = { id: uid('sm'), itemId: item.id, kind: 'use', qty, orderId: o.id, at, by };
    d.stockMoves.push(move);
    item.qty = roundQty(item.qty - qty);
  }
}

/** Scope: yo'llanmaning avtomatik sarf yozuvlari (bir marta hisobdan chiqarish uchun). */
export const useMovesOf = (orderId: ID) => ({ where: { orderId, kind: 'use' } });
