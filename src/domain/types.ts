// AVTOMATIK NUSXA — ReactJS_Med/src/domain/types.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { LText } from './i18n'

export type { LText }

export type ID = string
/** 'YYYY-MM-DD' (mahalliy sana) */
export type ISODate = string
/** `new Date().toISOString()` */
export type ISODateTime = string

// ─────────────────────────── xodimlar ───────────────────────────

/**
 * admin — bosh vrach / rahbar (hamma bo'limga kiradi)
 * reception — qabulxona: registrator + kassir (bitta odam)
 * doctor — vrach; nurse — hamshira; lab — laborant;
 * head_nurse — katta hamshira: hamshiralar ishini kuzatadi va boshqaradi (o'zi smena ochmaydi, vazifa belgilamaydi);
 * diagnostics — UZI / EKG shifokori; physio — fizioterapevt / massajchi
 */
export type Role = 'admin' | 'reception' | 'doctor' | 'nurse' | 'head_nurse' | 'lab' | 'diagnostics' | 'physio'
export type Sex = 'M' | 'F'

/** Xodim. Parol bu yerda YO'Q — serverda faqat xeshi saqlanadi (brauzerga hech qachon yuborilmaydi). */
export interface Staff {
  id: ID
  fullName: string
  role: Role
  login: string
  phone: string
  active: boolean
  /** mutaxassislik — `db.specialties` ro'yxatidan */
  specialtyId?: ID
  /** mutaxassislik nomi (ro'yxatdagi nomning nusxasi — ro'yxatda o'zgarsa, actions hamma xodimda yangilaydi) */
  specialty?: LText
  /** kabinet raqami */
  cabinet?: string
  /** vrach ko'rigi narxi (bo'lmasa — `settings.defaultConsultPrice`) */
  consultPrice?: number
  /** xizmat ulushi, % — qabul, statsionar, bajargan (bo'lmasa — `settings.defaultSharePercent`; vrach/diagnostika uchun) */
  sharePercent?: number
  /**
   * yo'llanma ulushi, % — toifa bo'yicha, o'zi yo'llagan xizmatlardan (faqat vrach).
   * Toifa yo'q bo'lsa — standart: `settings.referralPercents[toifa]` ?? `settings.defaultReferralPercent`.
   */
  referralPercents?: CategoryPercents
  /** rasm (data URL, foni shaffof) — qabulxonadagi vrach kartochkasida */
  photo?: string
  /**
   * tabel raqami — FaceID terminalidagi `employeeNo` (klinikadagi HR tizimi «Kirish» / «Chiqish» larni shu raqam bilan
   * yuboradi). Klinikada takrorlanmaydi
   */
  employeeNo?: number
  /**
   * FaceID bilan kirish: `true` — tizimga (hamshira smenasiga ham) faqat terminaldan o'tgandan keyin kiradi
   * (`settings.faceIdRequired` yoqilgan bo'lsa). Tabel raqamisiz va adminga qo'yilmaydi; yo'q — tekshirilmaydi
   */
  faceId?: boolean
  createdAt: ISODateTime
}

/** Mutaxassislik (spravochnik): admin yuritadi, xodimga ro'yxatdan tanlanadi. */
export interface Specialty {
  id: ID
  name: LText
  /** tanlash ro'yxatida qaysi rollarga chiqadi */
  roles: Role[]
  /** nofaol — yangi xodimga tanlanmaydi, eski bog'lanishlar qoladi */
  active: boolean
}

// ─────────────────────────── sozlamalar ───────────────────────────

export interface ClinicSettings {
  /** "XORAZM VITA MED" */
  name: string
  /** "«XORAZM VITA MED» xususiy klinikasi" — blankalar sarlavhasi */
  legalName: string
  address: string
  phone: string
  chiefDoctor: string
  /** qayta ko'rik shu kun ichida bepul (10 → 1..10-kun bepul, 11-kundan pullik) */
  freeFollowUpDays: number
  defaultConsultPrice: number
  /** xizmat ulushi, % — standart (har bir vrachda `Staff.sharePercent` bilan o'zgartiriladi) */
  defaultSharePercent: number
  /** yo'llanma ulushi, % — standart (toifaga alohida qo'yilmagan bo'lsa). Bo'lmasa — 10 */
  defaultReferralPercent?: number
  /** yo'llanma ulushi, % — toifa bo'yicha standart (har bir vrachda `Staff.referralPercents` bilan o'zgartiriladi) */
  referralPercents?: CategoryPercents
  /** massaj: 1 birlik narxi */
  massageUnitPrice: number
  /** massaj: birlik → daqiqa (preyskurant jadvali) */
  massageMinutes: { units: number; minutes: number }[]
  /** qabulxona (kassir) bera oladigan eng katta chegirma, % (admin — cheklovsiz). Bo'lmasa — 20 */
  maxDiscountPercent?: number
  /**
   * FaceID: yoqilgan bo'lsa xodim (administratordan tashqari) tizimga faqat terminalda «Kirish» bosib o'tgandan keyin
   * kira oladi; hamshira smenani «Kirish» dan, yopishni «Chiqish» dan keyin 10 daqiqa ichida qiladi. O'tishlarni
   * klinikadagi HR tizimi (Vita Med HR) yuboradi
   */
  faceIdRequired?: boolean
  /**
   * Qabulxonada ro'yxatga olingach to'lov bo'lsa — kassa avtomatik ochiladi (shu bemor bilan), to'langach qabulxonaga
   * qaytadi. Bo'lmasa — yoqiq (qabulxona va kassa — bitta xodim). `false` — kassada alohida kassir: qabulxona
   * keyingi bemorga o'tadi
   */
  autoCashier?: boolean
}

// ─────────────────────────── xizmatlar (preyskurant) ───────────────────────────

/**
 * O'rnatilgan toifalar — har birining o'z ish jarayoni bor:
 * lab — laboratoriya, ifa — IFA/IXLA tahlillar (laborant bajaradi), uzi — UZI (UTT), ekg — EKG,
 * physio — fizioterapiya (seans), massage — massaj (birlik). Vrach ko'rigi toifa emas (narx vrachda).
 */
export type BuiltinCategory = 'lab' | 'ifa' | 'uzi' | 'ekg' | 'physio' | 'massage'

/** Xizmat toifasi: o'rnatilgan yoki admin qo'shgan (`ServiceCategoryDef.id`, masalan "Hamshira xizmatlari"). */
export type ServiceCategory = BuiltinCategory | (string & {})

/**
 * Admin qo'shadigan toifa (Preyskurant → "Toifa qo'shish"). Yo'llanmalari "Xizmatlar navbati" sahifasiga,
 * `executor` rolidagi xodimlarga tushadi; ular "Bajarildi" (yoki kursda — seans) deb belgilaydi.
 */
/** Toifa → foiz (faqat qo'yilganlari; yo'q toifa — standartdan). */
export type CategoryPercents = Partial<Record<ServiceCategory, number>>

export interface ServiceCategoryDef {
  id: ID
  name: LText
  /** kim bajaradi (navbatini ko'radi) */
  executor: Role
  /** true — seanslar kursi (yo'llanmada seans soni tanlanadi, narx — 1 seans uchun); false — bir martalik */
  course: boolean
  /** nofaol — yangi yo'llanmada ko'rinmaydi, eski yozuvlar qoladi */
  active: boolean
  sort: number
}

export interface Service {
  id: ID
  category: ServiceCategory
  /** kichik guruh: "Qonning biokimyoviy tahlillari" */
  group?: LText
  name: LText
  /** narx (massajda — 1 birlik narxi) */
  price: number
  active: boolean
  /** lab/ifa: natija shabloni (LabTest.id) */
  labTestId?: ID
  /** uzi/ekg: protokol shablonlari (ProtocolTemplate.id) — bir xizmatda bir nechta a'zo bo'lishi mumkin */
  protocolIds?: ID[]
  /** massaj: narx = birlik × price */
  perUnit?: boolean
  sort: number
  /** sklad sarfi: xizmat bajarilganda (natija "Tayyor") shu materiallar avtomatik hisobdan chiqadi (× yo'llanma soni) */
  consumption?: ConsumptionNorm[]
}

/** Bitta xizmatga ketadigan material va miqdori (admin belgilaydi, odatda 1). */
export interface ConsumptionNorm {
  itemId: ID
  qty: number
}

// ─────────────────────────── laboratoriya katalogi ───────────────────────────

/** Me'yor: jins va yosh (yil) bo'yicha; mos kelgan birinchisi olinadi. */
export interface LabNorm {
  sex?: Sex
  /** yosh, yil (shu jumladan) */
  ageFrom?: number
  /** yosh, yil (shu jumladan emas) */
  ageTo?: number
  min?: number
  max?: number
}

export interface LabParam {
  id: ID
  /** blankadagi nom (rus tilida, hozirgi blankalardek): "Гемоглобин" */
  name: string
  /** o'zbekcha nomi (lotin): "Gemoglobin" — interfeys o'zbek tilida bo'lsa ko'rinadi; bo'lmasa — `name` */
  nameUz?: string
  abbr?: string
  unit: string
  kind: 'number' | 'select' | 'text'
  /** select: ['отрицательный', 'положительный'] — birinchisi me'yor */
  options?: string[]
  /** blankada ko'rinadigan me'yor matni ("Муж. 130-175\nЖен. 115-150") */
  normText: string
  /** avtomatik belgilash uchun (bo'sh bo'lsa — belgilanmaydi) */
  norms: LabNorm[]
  /** blanka ichidagi kichik sarlavha: "Гормоны", "Биохимические анализы" */
  section?: string
}

export interface LabTest {
  id: ID
  /** blanka sarlavhasi: "Общий анализ крови" */
  name: string
  /** o'zbekcha nomi (lotin): "Qonning umumiy tahlili"; bo'lmasa — `name` (chop etiladigan blankada doim `name`) */
  nameUz?: string
  /** guruh: "Гематология", "Биохимия", "Гормоны", "Инфекции", "Моча" ... */
  group: string
  /** namuna: "кровь", "моча", "кал" */
  sample: string
  params: LabParam[]
}

// ─────────────────────────── UZI / EKG protokollari ───────────────────────────

export interface ProtocolField {
  id: ID
  label: string
  kind: 'text' | 'number' | 'select' | 'textarea'
  options?: string[]
  unit?: string
  /** me'yor (izoh sifatida ko'rinadi): "в норме 700-2000 см3" */
  norm?: string
  /** "me'yorda" to'ldirish tugmasi bosilganda qo'yiladigan qiymat */
  normal?: string
}

export interface ProtocolSection {
  title: string
  fields: ProtocolField[]
}

export interface ProtocolTemplate {
  id: ID
  kind: 'uzi' | 'ekg'
  /** "Печень и желчный пузырь" */
  name: string
  sections: ProtocolSection[]
  /** "me'yorda" xulosa namunasi */
  normalConclusion: string
}

// ─────────────────────────── statsionar: qavat, palata ───────────────────────────

export interface Floor {
  id: ID
  number: number
  name: LText
}

export interface RoomType {
  id: ID
  name: LText
  /** bir o'rin kuni narxi (1 kishiga) */
  pricePerDay: number
  /** qarovchi bilan (2 kishiga) — bo'lmasa qarovchi qo'shib bo'lmaydi */
  priceWithCompanion?: number
  /** kunduzgi statsionar */
  dayCare?: boolean
}

export interface Room {
  id: ID
  floorId: ID
  /** "9", "11", "K-1" */
  number: string
  roomTypeId: ID
  /** o'rinlar soni */
  capacity: number
  note?: string
  active: boolean
}

// ─────────────────────────── bemor ───────────────────────────

export type BloodGroup = 'O(I)' | 'A(II)' | 'B(III)' | 'AB(IV)'

/** Bemor klinikani qayerdan bilib kelgan: reklama samarasini ko'rish uchun (hisobotlar → «Manbalar»). */
export type PatientSource = 'instagram' | 'telegram' | 'ads' | 'recommendation' | 'clinic' | 'walk_in' | 'other'

export interface Patient {
  id: ID
  /** karta raqami (blankalardagi "417279") */
  cardNo: number
  lastName: string
  firstName: string
  middleName?: string
  birthDate: ISODate
  sex: Sex
  phone: string
  address: string
  bloodGroup?: BloodGroup
  rh?: '+' | '-'
  /** dorilarning nojo'ya ta'siri / allergiya */
  allergies?: string
  workplace?: string
  note?: string
  /** qayerdan bilib kelgan (bu maydon qo'shilishidan oldingi bemorlarda — yo'q) */
  source?: PatientSource
  /** manba tafsiloti: qaysi kanal, qayerdagi banner, kim tavsiya qilgan, qaysi klinika / vrach */
  sourceNote?: string
  createdAt: ISODateTime
  createdBy: ID
}

// ─────────────────────────── tashxis ───────────────────────────

export interface Diagnosis {
  /** MKB-10 kodi (bo'lmasligi mumkin — erkin matn) */
  code?: string
  text: string
  /** asosiy / asorati / yo'ldosh */
  kind: 'main' | 'complication' | 'concomitant'
}

// ─────────────────────────── vrach qabuli (ambulator) ───────────────────────────

export type VisitStatus = 'waiting' | 'in_progress' | 'done' | 'cancelled'

export interface Vitals {
  /** "120/80" */
  bp?: string
  pulse?: number
  temp?: number
  weight?: number
  height?: number
  spo2?: number
}

export interface Visit {
  id: ID
  patientId: ID
  doctorId: ID
  /** shu kun, shu vrach bo'yicha navbat raqami */
  queueNo: number
  date: ISODate
  createdAt: ISODateTime
  createdBy: ID
  /** qayta ko'rik (10 kun ichida — bepul) */
  followUp: boolean
  /** qabulxona belgilagan yo'nalish: ambulator yoki statsionar (yotqizish uchun) — vrach qaror qiladi */
  intent?: 'ambulatory' | 'inpatient'
  price: number
  /** unpaid — kassada to'lanmagan (vrachga chiqmaydi); free — bepul qayta ko'rik */
  payment: 'unpaid' | 'paid' | 'free'
  status: VisitStatus
  startedAt?: ISODateTime
  finishedAt?: ISODateTime
  complaints?: string
  anamnesis?: string
  examination?: string
  vitals?: Vitals
  diagnoses: Diagnosis[]
  recommendations?: string
  /** keyingi (qayta) ko'rik sanasi */
  nextVisitDate?: ISODate
  /** shu qabuldan statsionarga yotqizilgan */
  stayId?: ID
}

// ─────────────────────────── yo'llanma / xizmat buyurtmasi ───────────────────────────

/**
 * unpaid — kassada to'lanishi kutilmoqda (ijrochiga ko'rinmaydi)
 * queued — navbatda (to'langan yoki statsionar hisobiga)
 * in_progress — bajarilmoqda (fizio/massaj — kurs boshlangan)
 * done — natija tayyor / kurs tugagan
 */
export type OrderStatus = 'unpaid' | 'queued' | 'in_progress' | 'done' | 'cancelled'

export interface LabResult {
  /** LabParam.id → qiymat */
  values: Record<ID, string>
  comment?: string
}

export interface ProtocolResult {
  /** `${templateId}.${fieldId}` → qiymat */
  values: Record<string, string>
  conclusion: string
  recommendation?: string
}

export interface Order {
  id: ID
  /** buyurtma raqami (ketma-ket) */
  no: number
  patientId: ID
  serviceId: ID
  category: ServiceCategory
  /** xizmat nomi (yozilgan paytdagi) */
  title: LText
  /** xizmat narxi (yozilgan paytdagi; massajda — 1 birlik narxi) */
  unitPrice: number
  /** fizio/massaj — seanslar soni, qolganlar — 1 */
  qty: number
  /** massaj: bir seansdagi birliklar — narx = unitPrice × units × qty */
  units?: number
  total: number
  createdAt: ISODateTime
  orderedBy: ID
  visitId?: ID
  stayId?: ID
  /** prepaid — oldindan kassada; stay — statsionardan chiqishda hisoblanadi */
  billing: 'prepaid' | 'stay'
  paid: boolean
  status: OrderStatus
  executorId?: ID
  startedAt?: ISODateTime
  doneAt?: ISODateTime
  /** vrach izohi (massaj sohasi, maxsus ko'rsatma) */
  note?: string
  lab?: LabResult
  protocol?: ProtocolResult
  /** fizio/massaj: o'tkazilgan seanslar (qty — rejadagi soni) */
  sessions?: { at: ISODateTime; staffId: ID; note?: string }[]
}

// ─────────────────────────── to'lovlar ───────────────────────────

/** Haqiqiy to'lov vositasi */
export type PayMethod = 'cash' | 'card' | 'transfer'
/** Chekdagi usul: bitta vosita yoki aralash (masalan, yarmi naqd, yarmi karta) */
export type PaymentMethod = PayMethod | 'mixed'

export interface PaymentTender {
  method: PayMethod
  amount: number
}

export interface PaymentDiscount {
  /** chegirma summasi (so'm) */
  amount: number
  /** foizda berilgan bo'lsa */
  percent?: number
  /** sababi (majburiy) */
  reason: string
}

export interface PaymentLine {
  kind: 'visit' | 'order' | 'room'
  /** visit / order / stay id */
  refId: ID
  title: LText
  /** haqiqatda to'langan (chegirma taqsimlangandan keyin) — tushum va vrach ulushi shundan */
  amount: number
  /** chegirmagacha narx (faqat chegirma bo'lsa) */
  gross?: number
}

export interface Payment {
  id: ID
  /** chek raqami */
  no: number
  patientId: ID
  /** haqiqatda to'langan summa (chegirmadan keyin) */
  amount: number
  method: PaymentMethod
  /** aralash to'lovda vositalar bo'yicha bo'linishi (yig'indisi = amount) */
  split?: PaymentTender[]
  /** chegirmagacha jami (faqat chegirma bo'lsa) */
  subtotal?: number
  discount?: PaymentDiscount
  createdAt: ISODateTime
  cashierId: ID
  lines: PaymentLine[]
  /** statsionardan chiqishdagi yakuniy hisob-kitob */
  stayId?: ID
}

// ─────────────────────────── vrach ulushi va oylik ───────────────────────────

/**
 * Ulush manbai:
 *  consult   — o'z qabuli (vrach ko'rigi to'lovi)
 *  referral  — o'zi yo'llagan xizmatlar (lab, IFA, UZI, EKG, fizio, massaj)
 *  stay      — davolovchi vrach sifatida palata to'lovi
 *  performed — o'zi bajargan tekshiruv (UZI/EKG vrachi, laborant)
 */
export type ShareBasis = 'consult' | 'referral' | 'stay' | 'performed'

export interface PayrollPart {
  basis: ShareBasis
  count: number
  base: number
  amount: number
}

/** Yopilgan oy bo'yicha vrach oyligi (foiz shu paytdagi holatda muzlatiladi). */
export interface PayrollRecord {
  id: ID
  /** "2026-11" */
  month: string
  staffId: ID
  /** xizmat ulushi, % */
  percent: number
  /** yo'llanma ulushi, % — toifa bo'yicha (oy yopilgan paytdagi, barcha toifalar) */
  referralPercents?: CategoryPercents
  /** eski yozuvlar: yo'llanma ulushi bitta foiz (bu ham yo'q bo'lsa — `percent` bilan hisoblangan) */
  referralPercent?: number
  /** ulush hisoblangan tushum */
  base: number
  /** hisoblangan oylik (ulush) */
  amount: number
  parts: PayrollPart[]
  closedAt: ISODateTime
  closedBy: ID
  paidAt?: ISODateTime
  paidBy?: ID
}

// ─────────────────────────── statsionar ───────────────────────────

export interface BedSegment {
  roomId: ID
  /** o'rin raqami (1..capacity) */
  bed: number
  from: ISODateTime
  to?: ISODateTime
  /** shu davrdagi bir kunlik narx (yozilgan paytdagi) */
  rate: number
}

export type StayOutcome = 'recovered' | 'improved' | 'unchanged' | 'worse' | 'transferred'

/** Statsionar kartadagi vrach yozuvi (kundalik yoki ko'rik). */
export interface StayNote {
  id: ID
  at: ISODateTime
  doctorId: ID
  text: string
  /** oxirgi tahrirlangan vaqti */
  editedAt?: ISODateTime
}

export interface Stay {
  id: ID
  /** kasallik tarixi raqami */
  no: number
  patientId: ID
  doctorId: ID
  visitId?: ID
  admittedAt: ISODateTime
  dischargedAt?: ISODateTime
  status: 'active' | 'discharged'
  dayCare: boolean
  withCompanion: boolean
  emergency: boolean
  transport: 'walking' | 'wheelchair' | 'stretcher'
  /** o'rin(lar) tarixi; oxirgisi (to bo'lmagani) — hozirgi joyi */
  beds: BedSegment[]
  admissionDiagnosis: Diagnosis[]
  finalDiagnosis?: Diagnosis[]
  outcome?: StayOutcome
  /** vrach kundaligi */
  diary: StayNote[]
  /** bo'lim shifokorlarining ko'rigi (tekshirish va davolash rejasi) */
  exams?: StayNote[]
  /** yakuniy hisob-kitob to'langan */
  settled: boolean
  paymentId?: ID
}

// ─────────────────────────── tayinlovlar va hamshira ───────────────────────────

/** oral — ichish, im — m/o ukol, iv — v/i ukol, drip — kapelnitsa, sc — teri ostiga, topical — surtish, inhalation, procedure */
export type RxRoute = 'oral' | 'im' | 'iv' | 'drip' | 'sc' | 'topical' | 'inhalation' | 'procedure'

export interface Prescription {
  id: ID
  patientId: ID
  doctorId: ID
  visitId?: ID
  /** bo'lsa — statsionar: hamshira vazifalari shundan hosil bo'ladi */
  stayId?: ID
  createdAt: ISODateTime
  /** "Seftriakson" */
  drug: string
  /** "1 g", "500 mg", "1 tab." */
  dose: string
  route: RxRoute
  /** kunlik vaqtlar: ['08:00', '20:00'] */
  times: string[]
  startDate: ISODate
  days: number
  note?: string
  status: 'active' | 'stopped'
  stoppedAt?: ISODateTime
  /** boshlangan tayinlov tahrirlangan: shu (to'xtatilib, tarixda qolgan) tayinlov o'rniga yozilgan — `planRxEdit` */
  replacesId?: ID
}

/** done — bajarildi (ukol qilindi / ichildi / muolaja qilindi), refused — bemor rad etdi, skipped — o'tkazildi (izoh bilan) */
export type TaskStatus = 'done' | 'refused' | 'skipped'

export interface TaskMark {
  /** `${prescriptionId}|${date}|${time}` */
  id: string
  prescriptionId: ID
  date: ISODate
  time: string
  status: TaskStatus
  nurseId: ID
  at: ISODateTime
  note?: string
  /** katta hamshira (yoki admin) tuzatgan bo'lsa — kim, qachon va nega */
  editedBy?: ID
  editedAt?: ISODateTime
  editNote?: string
}

export interface NurseShift {
  id: ID
  nurseId: ID
  openedAt: ISODateTime
  closedAt?: ISODateTime
  note?: string
  /** smenani hamshiraning o'zi emas, katta hamshira (yoki admin) yopgan bo'lsa — kim */
  closedBy?: ID
}

// ─────────────────────────── sklad va xarajatlar ───────────────────────────

/** working — ishlayapti; repair — ta'mirda; retired — hisobdan chiqarilgan (ro'yxatda qoladi). */
export type EquipmentStatus = 'working' | 'repair' | 'retired'

/** Apparat / uskuna (laboratoriya analizatori, UZI apparati, ...). */
export interface Equipment {
  id: ID
  name: string
  serial?: string
  purchaseDate?: ISODate
  status: EquipmentStatus
  note?: string
  createdAt: ISODateTime
}

/**
 * Sklad pozitsiyasi (sarf materiali). `qty` — joriy qoldiq: faqat sklad harakatlari bilan o'zgaradi (server),
 * tugasa ham ish to'xtamaydi — manfiy bo'lishi mumkin (kirim kiritilmagan).
 */
export interface StockItem {
  id: ID
  name: string
  /** o'lchov birligi: dona, ml, quti, ... */
  unit: string
  /** qaysi apparatga ketadi (hisobotda shu bo'yicha guruhlanadi) */
  equipmentId?: ID
  /** shundan kam qolsa — ogohlantirish */
  minQty?: number
  qty: number
  active: boolean
  createdAt: ISODateTime
}

/** in — kirim (prixod); use — xizmat bajarilganda avtomatik sarf; out — qo'lda hisobdan chiqarish (sababi bilan). */
export type StockMoveKind = 'in' | 'use' | 'out'

/** Sklad harakati. Narx faqat kirimda — sarf summasi o'rtacha kirim narxida hisoblanadi. */
export interface StockMove {
  id: ID
  itemId: ID
  kind: StockMoveKind
  /** miqdor (birlikda, doim musbat) */
  qty: number
  /** kirim: to'langan jami summa (so'm) */
  sum?: number
  /** use: qaysi yo'llanma bajarilganda */
  orderId?: ID
  /** out — sababi; in — izoh (yetkazib beruvchi, hujjat) */
  note?: string
  at: ISODateTime
  by: ID
}

export type ExpenseCategory = 'food' | 'utilities' | 'repair' | 'household' | 'salary' | 'tax' | 'other'

/** Xarajat (faqat admin): "ovqatga 1 mln — bir hafta" kabi yirik yozuvlar. */
export interface Expense {
  id: ID
  date: ISODate
  category: ExpenseCategory
  amount: number
  note?: string
  createdBy: ID
  createdAt: ISODateTime
}

// ─────────────────────────── baza ───────────────────────────

/** Butun holat (serverdagi bazaning brauzerdagi nusxasi — `GET /api/snapshot`, keyin socket orqali patch'lar). */
export interface Db {
  /** ma'lumotlar to'plami belgisi (demo qayta yaratilganda o'zgaradi) */
  seed: string
  settings: ClinicSettings
  staff: Staff[]
  specialties: Specialty[]
  /** admin qo'shgan xizmat toifalari (o'rnatilganlari — kodda) */
  categories: ServiceCategoryDef[]
  services: Service[]
  labTests: LabTest[]
  protocols: ProtocolTemplate[]
  floors: Floor[]
  roomTypes: RoomType[]
  rooms: Room[]
  patients: Patient[]
  visits: Visit[]
  orders: Order[]
  payments: Payment[]
  stays: Stay[]
  prescriptions: Prescription[]
  taskMarks: TaskMark[]
  shifts: NurseShift[]
  payrolls: PayrollRecord[]
  equipment: Equipment[]
  stockItems: StockItem[]
  /** faqat admin va katta hamshiraga yuboriladi (boshqalarda — bo'sh) */
  stockMoves: StockMove[]
  /** faqat adminga yuboriladi (boshqalarda — bo'sh) */
  expenses: Expense[]
  counters: { card: number; stay: number; order: number; payment: number }
}
