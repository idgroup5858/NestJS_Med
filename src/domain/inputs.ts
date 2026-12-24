// AVTOMATIK NUSXA — ReactJS_Med/src/domain/inputs.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { CheckoutInput } from './payments'
import type {
  CategoryPercents,
  ClinicSettings,
  Diagnosis,
  Equipment,
  Expense,
  ID,
  ISODate,
  LabResult,
  Patient,
  PatientSource,
  Prescription,
  ProtocolResult,
  Staff,
  StockItem,
  Stay,
  StayOutcome,
  TaskStatus,
  Visit,
} from './types'

/**
 * Amallarning kirish ma'lumotlari — frontend (`data/actions.ts`) va backend (NestJS_Med DTO lari) uchun umumiy.
 * Amalni KIM bajargani (kassir, vrach, hamshira, ijrochi) bu yerda yo'q: server uni tokendan oladi.
 */

/**
 * Qisman yangilash so'rovi. JSON da `undefined` yo'qoladi — shuning uchun bo'sh qilinadigan (o'chiriladigan)
 * maydonlar `unset` ro'yxatida alohida yuboriladi (frontend: `splitPatch`).
 */
export interface PatchBody<T> {
  patch: T
  unset?: (keyof T & string)[]
}

export type PatientInput = Omit<Patient, 'id' | 'cardNo' | 'createdAt' | 'createdBy'>

export type VisitPatch = Partial<
  Pick<Visit, 'complaints' | 'anamnesis' | 'examination' | 'vitals' | 'diagnoses' | 'recommendations' | 'nextVisitDate'>
>

/** Bemor manbalari (tanlash ro'yxati tartibida). */
export const PATIENT_SOURCES = ['instagram', 'telegram', 'ads', 'recommendation', 'clinic', 'walk_in', 'other'] as const satisfies readonly PatientSource[]
/** Bu manbalarda tafsilot (`sourceNote`) majburiy: klinika nomi / vrach, «boshqa» — nimadan bilgani. */
export const SOURCE_NOTE_REQUIRED: readonly PatientSource[] = ['clinic', 'other']

/** Manba qoidasi buzilganmi: tafsilot majburiy, lekin yo'q; yoki manbasiz tafsilot. Server ham shu bilan tekshiradi. */
export function patientSourceProblem(p: Pick<Patient, 'source' | 'sourceNote'>): 'source_note_required' | 'source_required' | undefined {
  if (p.source && SOURCE_NOTE_REQUIRED.includes(p.source) && !p.sourceNote?.trim()) return 'source_note_required'
  if (!p.source && p.sourceNote) return 'source_required'
  return undefined
}

/** Bo'shatish mumkin bo'lgan (ixtiyoriy) maydonlar — `PatchBody.unset` da faqat shular (server ham tekshiradi). */
export const PATIENT_UNSET = ['middleName', 'bloodGroup', 'rh', 'allergies', 'workplace', 'note', 'source', 'sourceNote'] as const satisfies readonly (keyof PatientInput)[]
/** `diagnoses` — majburiy (bo'sh ro'yxat bo'lishi mumkin). */
export const VISIT_UNSET = ['complaints', 'anamnesis', 'examination', 'vitals', 'recommendations', 'nextVisitDate'] as const satisfies readonly (keyof VisitPatch)[]
export const PRESCRIPTION_UNSET = ['note'] as const satisfies readonly (keyof PrescriptionPatch)[]
export const SETTINGS_UNSET = ['defaultReferralPercent', 'referralPercents', 'maxDiscountPercent'] as const satisfies readonly (keyof ClinicSettings)[]

export interface CreateVisitInput {
  patientId: ID
  doctorId: ID
  intent?: Visit['intent']
}

export interface OrderItemInput {
  serviceId: ID
  /** fizio/massaj — seanslar soni */
  qty?: number
  /** massaj — bir seansdagi birliklar */
  units?: number
  note?: string
}

export interface CreateOrdersInput {
  patientId: ID
  items: OrderItemInput[]
  visitId?: ID
  /** faol statsionar bemor — chiqishda hisoblanadi */
  stayId?: ID
}

export interface LabResultInput {
  result: LabResult
  /** true — "Tayyor" (blanka chiqariladi), false — qoralama */
  done: boolean
}

export interface ProtocolResultInput {
  result: ProtocolResult
  done: boolean
}

export interface SessionInput {
  note?: string
}

export interface PayInput {
  patientId: ID
  visitIds: ID[]
  orderIds: ID[]
  checkout: CheckoutInput
}

export interface SettleStayInput {
  checkout: CheckoutInput
}

export interface AdmitInput {
  patientId: ID
  visitId?: ID
  roomId: ID
  bed: number
  withCompanion: boolean
  emergency: boolean
  transport: Stay['transport']
  diagnosis: Diagnosis[]
}

export interface MoveBedInput {
  roomId: ID
  bed: number
  withCompanion?: boolean
}

export interface DiaryInput {
  text: string
}

export interface DischargeInput {
  finalDiagnosis: Diagnosis[]
  outcome: StayOutcome
}

/** Tayinlov: vrach (`doctorId`) — tokendan. */
export type PrescriptionInput = Omit<Prescription, 'id' | 'createdAt' | 'status' | 'stoppedAt' | 'replacesId' | 'doctorId'>

/** Tayinlovni tahrirlash: joyida o'zgaradimi yoki (boshlangan bo'lsa) o'rniga yangisi ochiladimi — `planRxEdit`. */
export type PrescriptionPatch = Partial<Pick<Prescription, 'drug' | 'dose' | 'route' | 'times' | 'startDate' | 'days' | 'note'>>

export interface CloseShiftInput {
  note?: string
}

export interface MarkTaskInput {
  rxId: ID
  date: ISODate
  time: string
  status: TaskStatus
  note?: string
}

/** Katta hamshira: hamshira belgisini tuzatish — yangi holat va sababi (majburiy). */
export interface FixTaskMarkInput {
  status: TaskStatus
  note: string
}

/** Admin: xodimni qo'shish / tahrirlash. `password` — faqat yangi parol qo'yilganda (bo'sh — o'zgarmaydi). */
export type StaffInput = Staff & { password?: string }

/** Xodimning o'z profili. */
export interface ProfileInput {
  fullName: string
  phone: string
  photo?: string
}

export interface ChangePasswordInput {
  current: string
  next: string
}

export type SettingsPatch = Partial<ClinicSettings>

export interface SharePercentInput {
  /** null — standart foizga qaytarish */
  percent: number | null
}

export interface ReferralPercentsInput {
  /** null yoki bo'sh — hammasi standart */
  percents: CategoryPercents | null
}

export interface ClosePayrollInput {
  /** "2026-11" */
  month: string
  staffIds?: ID[]
}

export interface PayrollPaidInput {
  paid: boolean
}

/** Admin katalogi: `PUT /api/catalog/:key/:id`, `DELETE /api/catalog/:key/:id`. */
export type CatalogKey = 'services' | 'labTests' | 'protocols' | 'floors' | 'roomTypes' | 'rooms'

// ─────────────────────────── sklad va xarajatlar ───────────────────────────

/** Apparat: `PUT /api/stock/equipment/:id` (qo'shish yoki tahrirlash; `createdAt` — server). */
export type EquipmentInput = Omit<Equipment, 'createdAt'>

/** Material: `PUT /api/stock/items/:id`. Qoldiq (`qty`) bu yerda o'zgarmaydi — faqat kirim / chiqim bilan. */
export type StockItemInput = Omit<StockItem, 'qty' | 'createdAt'>

/** Kirim (prixod): miqdor va to'langan jami summa. */
export interface StockReceiptInput {
  itemId: ID
  qty: number
  sum: number
  note?: string
}

/** Qo'lda hisobdan chiqarish (singan, muddati o'tgan, ...): sababi majburiy. */
export interface StockWriteOffInput {
  itemId: ID
  qty: number
  note: string
}

/** Xarajat: `PUT /api/expenses/:id` (kim va qachon yozgani — server). */
export type ExpenseInput = Omit<Expense, 'createdBy' | 'createdAt'>
