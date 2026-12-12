// AVTOMATIK NUSXA — ReactJS_Med/src/domain/labNorms.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { LabNorm, LabParam, Sex } from './types'

/** "5,43" / "5.43" → 5.43; son bo'lmasa — NaN */
export function parseNum(raw: string | undefined): number {
  if (raw === undefined) return NaN
  const cleaned = raw.replace(',', '.').replace(/[^\d.-]/g, '')
  return cleaned ? Number(cleaned) : NaN
}

/** Bemorning jinsi va yoshiga mos birinchi me'yor. */
export function pickNorm(param: LabParam, sex: Sex, age: number): LabNorm | undefined {
  return param.norms.find(
    (n) => (!n.sex || n.sex === sex) && (n.ageFrom === undefined || age >= n.ageFrom) && (n.ageTo === undefined || age < n.ageTo),
  )
}

export type LabFlag = 'low' | 'high' | 'normal' | 'abnormal'

/**
 * Natija me'yordan chiqqanmi: son — min/max bo'yicha; select — birinchi variant me'yor, qolgani `abnormal`.
 * Aniqlab bo'lmasa — undefined.
 */
export function flagValue(param: LabParam, raw: string | undefined, sex: Sex, age: number): LabFlag | undefined {
  if (raw === undefined || raw.trim() === '') return undefined
  if (param.kind === 'select') {
    // normText '—' — me'yor yo'q (qon guruhi, rezus): belgilanmaydi
    if (!param.options?.length || param.normText.trim() === '—') return undefined
    return raw === param.options[0] ? 'normal' : 'abnormal'
  }
  if (param.kind !== 'number') return undefined
  const value = parseNum(raw)
  if (Number.isNaN(value)) return undefined
  const n = pickNorm(param, sex, age)
  if (!n) return undefined
  if (n.min !== undefined && value < n.min) return 'low'
  if (n.max !== undefined && value > n.max) return 'high'
  return 'normal'
}

/** Me'yor qisqa matni (tanlangan me'yor bo'yicha): "130 – 175" */
export function normRange(n: LabNorm | undefined): string {
  if (!n) return ''
  if (n.min !== undefined && n.max !== undefined) return `${n.min} – ${n.max}`
  if (n.max !== undefined) return `≤ ${n.max}`
  if (n.min !== undefined) return `≥ ${n.min}`
  return ''
}
