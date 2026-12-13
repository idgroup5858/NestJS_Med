// AVTOMATIK NUSXA — ReactJS_Med/src/domain/protocols.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { Order, ProtocolTemplate } from './types'

/**
 * UZI/EKG protokol shablonlari qoidalari — frontend muharriri va backend (`PUT /catalog/protocols/:id`) bir xil
 * tekshiradi. Natija kaliti `<shablon id>.<maydon id>`, shuning uchun ikkala id da ham nuqta bo'lmaydi.
 */

/** Shablon va maydon id si: `A-Z a-z 0-9 _ -`, nuqtasiz. */
export const PROTOCOL_ID = /^[A-Za-z0-9_-]{1,120}$/

export type ProtocolProblemReason =
  /** id qoidaga mos emas */
  | 'id'
  /** nom (shablon, bo'lim yoki maydon) bo'sh */
  | 'empty'
  /** maydon id si shablon ichida takrorlangan */
  | 'duplicate'
  /** tanlov maydonida variant yo'q, bo'sh yoki takrorlangan variant bor */
  | 'options'
  /** tanlov maydonining `normal` qiymati variantlarda yo'q */
  | 'normal'

export interface ProtocolProblem {
  /** `id`, `name`, `sections.0.title`, `sections.0.fields.2.options` … */
  path: string
  reason: ProtocolProblemReason
  section?: number
  field?: number
}

/** Shablondagi birinchi qoidabuzarlik; hammasi to'g'ri bo'lsa — undefined. */
export function protocolProblem(t: ProtocolTemplate): ProtocolProblem | undefined {
  if (!PROTOCOL_ID.test(t.id)) return { path: 'id', reason: 'id' }
  if (!t.name.trim()) return { path: 'name', reason: 'empty' }
  const seen = new Set<string>()
  for (const [si, s] of t.sections.entries()) {
    const at = `sections.${si}`
    if (!s.title.trim()) return { path: `${at}.title`, reason: 'empty', section: si }
    for (const [fi, f] of s.fields.entries()) {
      const fat = `${at}.fields.${fi}`
      const where = { section: si, field: fi }
      if (!PROTOCOL_ID.test(f.id)) return { path: `${fat}.id`, reason: 'id', ...where }
      if (seen.has(f.id)) return { path: `${fat}.id`, reason: 'duplicate', ...where }
      seen.add(f.id)
      if (!f.label.trim()) return { path: `${fat}.label`, reason: 'empty', ...where }
      if (f.kind !== 'select') continue
      const options = f.options ?? []
      if (!options.length || options.some((o) => !o.trim()) || new Set(options).size !== options.length) return { path: `${fat}.options`, reason: 'options', ...where }
      if (f.normal !== undefined && !options.includes(f.normal)) return { path: `${fat}.normal`, reason: 'normal', ...where }
    }
  }
  return undefined
}

/** Natija kalitidagi shablon id si: `thyroid.echo` → `thyroid` (nuqtasiz kalit — undefined). */
export function resultTemplateId(key: string): string | undefined {
  const dot = key.indexOf('.')
  return dot > 0 ? key.slice(0, dot) : undefined
}

/** Saqlangan natijada qatnashgan shablonlar (kalitlar tartibida, takrorsiz). */
export function resultTemplateIds(order: Pick<Order, 'protocol'>): string[] {
  const ids = new Set<string>()
  for (const key of Object.keys(order.protocol?.values ?? {})) {
    const id = resultTemplateId(key)
    if (id) ids.add(id)
  }
  return [...ids]
}
