// AVTOMATIK NUSXA — ReactJS_Med/src/domain/payments.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { ClinicSettings, Payment, PaymentDiscount, PaymentLine, PaymentMethod, PaymentTender, Role } from './types'

/**
 * Kassa qoidalari:
 *  - aralash to'lov: chek bitta, summa vositalarga bo'linadi (masalan, naqd + karta), yig'indisi = to'lanadigan summa;
 *  - chegirma: so'mda yoki foizda, sababi majburiy; kassir (qabulxona) uchun chegara sozlamalarda (standart 20%),
 *    admin — cheklovsiz. Chegirma chek qatorlariga narxiga mutanosib taqsimlanadi, shuning uchun tushum hisobotlari
 *    va vrach ulushi haqiqatda to'langan summadan hisoblanadi.
 */

export const DEFAULT_MAX_DISCOUNT = 20

export interface CheckoutInput {
  method: PaymentMethod
  /** faqat method = 'mixed' */
  split?: PaymentTender[]
  discount?: PaymentDiscount
}

/** Chekdagi to'lov vositalari: aralash bo'lsa — bo'linishi, aks holda bitta vosita. */
export function paymentTenders(p: Pick<Payment, 'method' | 'split' | 'amount'>): PaymentTender[] {
  if (p.method === 'mixed') return p.split?.length ? p.split : [{ method: 'cash', amount: p.amount }]
  return [{ method: p.method, amount: p.amount }]
}

/** Rol bo'yicha chegirma chegarasi, %. */
export function discountLimit(settings: ClinicSettings, role: Role): number {
  return role === 'admin' ? 100 : (settings.maxDiscountPercent ?? DEFAULT_MAX_DISCOUNT)
}

/** Foizdan so'mga (butun so'm). */
export function discountFromPercent(subtotal: number, percent: number): number {
  return Math.round((subtotal * percent) / 100)
}

/** Chegirmani qatorlarga narxiga mutanosib taqsimlash; yaxlitlash qoldig'i eng katta qatorga. */
export function distributeDiscount(lines: PaymentLine[], discount: number): PaymentLine[] {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0)
  if (discount <= 0 || subtotal <= 0) return lines
  let left = discount
  const out = lines.map((l) => {
    const cut = Math.floor((discount * l.amount) / subtotal)
    left -= cut
    return { ...l, gross: l.amount, amount: l.amount - cut }
  })
  if (left > 0) {
    let big = 0
    for (let i = 1; i < out.length; i++) if (out[i].amount > out[big].amount) big = i
    out[big].amount -= left
  }
  return out
}

export type CheckoutProblem = 'discount_range' | 'discount_limit' | 'discount_reason' | 'split_parts' | 'split_sum'

/** To'lovni tekshirish. Muammo bo'lmasa — undefined. */
export function checkoutProblem(subtotal: number, input: CheckoutInput, limitPercent: number): CheckoutProblem | undefined {
  const d = input.discount
  const discount = d?.amount ?? 0
  if (d) {
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) return 'discount_range'
    if (subtotal > 0 && (discount / subtotal) * 100 > limitPercent + 1e-9) return 'discount_limit'
    if (discount > 0 && !d.reason.trim()) return 'discount_reason'
  }
  const net = subtotal - discount
  if (input.method === 'mixed' && net > 0) {
    const parts = (input.split ?? []).filter((p) => p.amount > 0)
    if (parts.length < 2 || new Set(parts.map((p) => p.method)).size !== parts.length) return 'split_parts'
    if (parts.reduce((s, p) => s + p.amount, 0) !== net) return 'split_sum'
  }
  return undefined
}

/** Chek maydonlarini yig'ish (pay / settleStay ichida). */
export function buildCheckout(
  lines: PaymentLine[],
  input: CheckoutInput,
  limitPercent: number,
): Pick<Payment, 'amount' | 'method' | 'split' | 'subtotal' | 'discount' | 'lines'> {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0)
  const problem = checkoutProblem(subtotal, input, limitPercent)
  if (problem) throw new Error(`To'lov ma'lumotlari noto'g'ri: ${problem}`)
  const discount = input.discount && input.discount.amount > 0 ? { ...input.discount, reason: input.discount.reason.trim() } : undefined
  const net = subtotal - (discount?.amount ?? 0)
  const mixed = input.method === 'mixed' && net > 0
  return {
    amount: net,
    method: mixed ? 'mixed' : input.method === 'mixed' ? 'cash' : input.method,
    split: mixed ? input.split!.filter((p) => p.amount > 0) : undefined,
    subtotal: discount ? subtotal : undefined,
    discount,
    lines: discount ? distributeDiscount(lines, discount.amount) : lines,
  }
}
