// AVTOMATIK NUSXA — ReactJS_Med/src/domain/api.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { ClinicSettings, Db, ID, ISODateTime, LText, Staff } from './types'

/**
 * Frontend ↔ backend (NestJS_Med) shartnomasi. Bu fayl backendga `npm run sync:domain` bilan nusxalanadi.
 *
 * Ishlash tartibi:
 *   1. `POST /api/auth/login` → token (har bir brauzer tab'ida alohida, sessionStorage).
 *   2. `GET /api/snapshot` → butun holat (`Db`) va `rev` raqami.
 *   3. Har bir amal — REST so'rov; javobda `{ result, patch }`. Xuddi shu `patch` socket orqali boshqa
 *      ekranlarga ham ketadi (`patch` voqeasi). Brauzer patch'larni `rev` tartibida qo'llaydi; oraliq yo'qolsa
 *      (internet uzilgan) — snapshot qaytadan olinadi.
 */

export type CollectionName =
  | 'staff'
  | 'specialties'
  | 'categories'
  | 'services'
  | 'labTests'
  | 'protocols'
  | 'floors'
  | 'roomTypes'
  | 'rooms'
  | 'patients'
  | 'visits'
  | 'orders'
  | 'payments'
  | 'stays'
  | 'prescriptions'
  | 'taskMarks'
  | 'shifts'
  | 'payrolls'
  | 'equipment'
  | 'stockItems'
  | 'stockMoves'
  | 'expenses'

export const COLLECTIONS: CollectionName[] = [
  'staff',
  'specialties',
  'categories',
  'services',
  'labTests',
  'protocols',
  'floors',
  'roomTypes',
  'rooms',
  'patients',
  'visits',
  'orders',
  'payments',
  'stays',
  'prescriptions',
  'taskMarks',
  'shifts',
  'payrolls',
  'equipment',
  'stockItems',
  'stockMoves',
  'expenses',
]

/** Bitta amaldan keyingi o'zgarishlar. */
export interface Patch {
  /** ketma-ket raqam (har bir o'zgartiruvchi amal +1) */
  rev: number
  /** qo'shilgan yoki o'zgargan yozuvlar (to'liq holda) */
  upsert?: { [K in CollectionName]?: Db[K] }
  /** o'chirilgan yozuvlar id lari */
  remove?: { [K in CollectionName]?: ID[] }
  settings?: ClinicSettings
  counters?: Db['counters']
  /** butun baza almashdi (demo qayta yaratildi) — snapshot qaytadan olinadi */
  reload?: boolean
}

export interface SnapshotResponse {
  rev: number
  db: Db
}

/** O'zgartiruvchi amal javobi. */
export interface CommandResponse<T = null> {
  result: T
  patch: Patch
}

export interface LoginResponse {
  token: string
  staff: Staff
}

/**
 * Parol almashtirildi: xodimning eski tokenlari (boshqa kompyuter / tab'lar) bekor bo'ladi, shu tab esa `token` bilan
 * davom etadi.
 */
export interface PasswordResponse {
  ok: true
  token: string
}

/** Kirish sahifasi uchun (tokensiz). `staff` — faqat demo rejimida (tezkor kirish tugmalari). */
export interface LoginInfo {
  clinic: Pick<ClinicSettings, 'name' | 'legalName' | 'address' | 'phone'>
  demo: boolean
  staff?: Pick<Staff, 'id' | 'fullName' | 'role' | 'login' | 'specialty'>[]
}

/**
 * Ochiq natija sahifasi (`/r/:ids`, blankadagi QR) uchun — tokensiz. Faqat kerakli ma'lumot: bemorning ismi,
 * jinsi va tug'ilgan sanasi (me'yorlar yoshga bog'liq), telefon/manzil yuborilmaydi.
 */
export interface PublicResults {
  settings: Pick<ClinicSettings, 'name' | 'legalName' | 'address' | 'phone'>
  db: Pick<Db, 'orders' | 'patients' | 'services' | 'labTests' | 'protocols' | 'staff' | 'categories'>
}

export type ErrorCode =
  // umumiy
  | 'not_found'
  | 'unauthorized'
  | 'forbidden'
  | 'invalid_input'
  | 'too_many_attempts'
  | 'internal'
  | 'demo_disabled'
  /** yuborilgan ma'lumot (masalan, rasm) 10 MB dan katta */
  | 'too_large'
  /** ekrandagi ma'lumot eskirgan — boshqa xodim shu yozuvni o'zgartirgan (to'lov ro'yxati, seanslar) */
  | 'stale'
  // kirish va xodimlar
  | 'wrong_login'
  | 'wrong_password'
  | 'weak_password'
  | 'same_password'
  | 'login_taken'
  | 'self_action'
  | 'last_admin'
  /** tabel raqami boshqa xodimda */
  | 'employee_no_taken'
  // FaceID (sozlamalarda yoqilgan bo'lsa)
  /** terminalda «Kirish» yo'q yoki eskirgan: tizimga kirish (16 soat ichida), smena ochish (10 daqiqa ichida) */
  | 'faceid_checkin_required'
  /** smena yopish uchun terminalda «Chiqish» (10 daqiqa ichida) */
  | 'faceid_checkout_required'
  // qabul va yo'llanmalar
  | 'not_owner'
  | 'not_author'
  | 'visit_unpaid'
  | 'visit_cancelled'
  | 'cannot_cancel'
  | 'order_closed'
  | 'wrong_executor'
  // kassa
  | 'nothing_to_pay'
  | 'wrong_patient'
  | 'payment_invalid'
  | 'already_settled'
  | 'not_discharged'
  // statsionar
  | 'bed_taken'
  | 'already_admitted'
  | 'stay_closed'
  | 'room_inactive'
  /** bemor yotgan palatani nofaol qilish yoki o'rinlar sonini band o'rindan kam qilish */
  | 'room_occupied'
  // tayinlovni tahrirlash
  /** to'xtatilgan (yoki boshqa xodim tahrirlagan — o'rniga yangisi ochilgan) */
  | 'rx_stopped'
  /** tanlangan kunlar o'tib ketgan yoki belgilangan kundan oldin tugaydi */
  | 'rx_days'
  // hamshira
  | 'shift_required'
  | 'task_date'
  | 'task_marked'
  | 'not_own_mark'
  // katalog
  | 'specialty_in_use'
  | 'category_has_services'
  | 'category_has_orders'
  | 'in_use'
  // sklad: kirim-chiqim / xizmat me'yori bor material, materiali bor apparat — o'chirib bo'lmaydi
  | 'stock_item_in_use'
  | 'equipment_in_use'
  // oylik
  | 'payroll_paid'

// ─────────────────────────── FaceID ───────────────────────────

/** Terminaldagi o'tish (faqat «Kirish» / «Chiqish», tabel raqami xodimnikiga mos kelganlari). */
export interface FaceIdEvent {
  staffId: ID
  employeeNo: number
  status: 'checkIn' | 'checkOut'
  occurredAt: ISODateTime
  /** terminal nomi (HR tizimidagi) */
  device: string
}

/** Admin: Sozlamalar → FaceID (`GET /api/faceid`). */
export interface FaceIdState {
  /** HR kaliti bormi: `med.…a1b2` (to'liq kaliti — `GET /api/faceid/hr-key`) */
  keyHint: string | null
  /** HR tizimi oxirgi marta bog'langan vaqt (hodisa yoki har 5 daqiqadagi "tirikman") */
  hrSeenAt: ISODateTime | null
  /** oxirgi o'tishlar (eng yangisi birinchi) */
  recent: FaceIdEvent[]
}

/** HR kaliti (`GET` — ko'rish, yo'q bo'lsa yaratiladi; `POST` — yangisi, eskisi bilan HR ulana olmaydi). */
export interface HrKeyResponse {
  key: string
}

/** Xato javobi: `text` — foydalanuvchiga ko'rsatiladigan matn (uz / ru), `detail` — texnik izoh. */
export interface ApiErrorBody {
  statusCode: number
  code: ErrorCode
  message: string
  text: LText
  detail?: string
}
