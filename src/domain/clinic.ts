// AVTOMATIK NUSXA — ReactJS_Med/src/domain/clinic.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import { categoryOrder } from './categories'
import { addDays, atTime, dateOf, daysInMonth, diffDays, nowMs, toISODate, todayISO } from './dates'
import type {
  BedSegment,
  CategoryPercents,
  Db,
  ID,
  ISODate,
  ISODateTime,
  LText,
  Order,
  Payment,
  PaymentLine,
  PayrollPart,
  PayrollRecord,
  ShareBasis,
  Patient,
  Prescription,
  Role,
  Room,
  RoomType,
  ServiceCategory,
  Staff,
  Stay,
  TaskMark,
  Visit,
} from './types'

/**
 * Klinika qoidalari (UI ham, keyinchalik backend ham shu qoidalarga amal qiladi):
 *   - qayta ko'rik: shu vrachga oxirgi PULLIK qabuldan keyin `freeFollowUpDays` kun ichida — bepul
 *   - ambulator yo'llanma oldindan to'lanadi; statsionar bemorniki — chiqishda (billing: 'stay')
 *   - o'rin kuni: kalendar kunlari (yotqizilgan kun hisoblanadi, chiqqan kun — yo'q), kamida 1
 *   - hamshira vazifalari tayinlovdan hosil bo'ladi (saqlanmaydi), faqat belgilari saqlanadi (TaskMark)
 */

// ─────────────────────────── indekslar ───────────────────────────

export function byId<T extends { id: ID }>(list: T[]): Map<ID, T> {
  return new Map(list.map((x) => [x.id, x]))
}

export function findPatient(db: Db, id: ID | undefined): Patient | undefined {
  return id ? db.patients.find((p) => p.id === id) : undefined
}

export function findStaff(db: Db, id: ID | undefined): Staff | undefined {
  return id ? db.staff.find((s) => s.id === id) : undefined
}

// Toifalar (kim nimani bajaradi, tartibi) — `./categories`.

/** Buyurtma nomiga miqdor qo'shimchasi: " — 10 seans × 3 birlik" (ruscha " — 10 сеанс. × 3 ед.") */
export function orderQtySuffix(o: Pick<Order, 'qty' | 'units' | 'category'>, lang: 'uz' | 'ru'): string {
  const parts: string[] = []
  if (o.qty > 1 || o.category === 'physio' || o.category === 'massage') parts.push(lang === 'ru' ? `${o.qty} сеанс.` : `${o.qty} seans`)
  if (o.units) parts.push(`${o.units} ${lang === 'ru' ? 'ед.' : 'birlik'}`)
  return parts.length ? ` — ${parts.join(' × ')}` : ''
}

// ─────────────────────────── qayta ko'rik ───────────────────────────

export interface FollowUpInfo {
  free: boolean
  /** oxirgi pullik qabuldan beri o'tgan kun */
  daysSince?: number
  lastPaid?: Visit
  /** bepul muddat tugaydigan kun (shu kun ham bepul) */
  freeUntil?: ISODate
}

export function followUpInfo(db: Db, patientId: ID, doctorId: ID, date: ISODate = todayISO()): FollowUpInfo {
  const lastPaid = db.visits
    .filter((v) => v.patientId === patientId && v.doctorId === doctorId && v.payment === 'paid' && v.status !== 'cancelled' && v.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0]
  if (!lastPaid) return { free: false }
  const daysSince = diffDays(lastPaid.date, date)
  const freeUntil = addDays(lastPaid.date, db.settings.freeFollowUpDays)
  return { free: daysSince <= db.settings.freeFollowUpDays, daysSince, lastPaid, freeUntil }
}

export function consultPrice(db: Db, doctor: Staff | undefined): number {
  return doctor?.consultPrice ?? db.settings.defaultConsultPrice
}

// ─────────────────────────── palatalar ───────────────────────────

export function currentBed(stay: Stay): BedSegment | undefined {
  return stay.beds.find((b) => !b.to) ?? stay.beds[stay.beds.length - 1]
}

export function roomRate(type: RoomType | undefined, withCompanion: boolean): number {
  if (!type) return 0
  return withCompanion && type.priceWithCompanion ? type.priceWithCompanion : type.pricePerDay
}

export interface BedInfo {
  room: Room
  bed: number
  stay?: Stay
  patient?: Patient
}

/** Xonadagi o'rinlar holati (faol statsionar bemorlar bo'yicha). */
export function roomBeds(db: Db, room: Room): BedInfo[] {
  const active = db.stays.filter((s) => s.status === 'active')
  const beds: BedInfo[] = []
  for (let bed = 1; bed <= room.capacity; bed++) {
    const stay = active.find((s) => {
      const cur = currentBed(s)
      return cur && !cur.to && cur.roomId === room.id && cur.bed === bed
    })
    beds.push({ room, bed, stay, patient: stay ? findPatient(db, stay.patientId) : undefined })
  }
  return beds
}

export function freeBeds(db: Db, room: Room): number[] {
  return roomBeds(db, room)
    .filter((b) => !b.stay)
    .map((b) => b.bed)
}

export function occupancyStats(db: Db): { total: number; occupied: number; free: number } {
  const rooms = db.rooms.filter((r) => r.active)
  const total = rooms.reduce((s, r) => s + r.capacity, 0)
  const occupied = db.stays.filter((s) => s.status === 'active').length
  return { total, occupied, free: Math.max(0, total - occupied) }
}

/** "2-qavat, 9-palata, 1-o'rin" uchun ma'lumot. */
export function stayLocation(db: Db, stay: Stay): { room?: Room; floorNumber?: number; bed?: number } {
  const seg = currentBed(stay)
  const room = seg ? db.rooms.find((r) => r.id === seg.roomId) : undefined
  const floor = room ? db.floors.find((f) => f.id === room.floorId) : undefined
  return { room, floorNumber: floor?.number, bed: seg?.bed }
}

// ─────────────────────────── statsionar hisob-kitobi ───────────────────────────

/** O'rin kunlari: kalendar kunlari, kamida 1. */
export function stayDays(stay: Stay, until: ISODate = todayISO()): number {
  const end = stay.dischargedAt ? dateOf(stay.dischargedAt) : until
  return Math.max(1, diffDays(dateOf(stay.admittedAt), end))
}

export interface RoomLine {
  roomId: ID
  roomNumber: string
  roomTypeId: ID
  from: ISODate
  to: ISODate
  days: number
  rate: number
  amount: number
}

export interface StayBill {
  days: number
  roomLines: RoomLine[]
  roomTotal: number
  /** toifa bo'yicha statsionar hisobidagi buyurtmalar */
  groups: { category: ServiceCategory; orders: Order[]; total: number }[]
  ordersTotal: number
  total: number
}

export function stayBill(db: Db, stay: Stay, until: ISODate = todayISO()): StayBill {
  const days = stayDays(stay, until)
  const endDate = stay.dischargedAt ? dateOf(stay.dischargedAt) : until
  const roomLines: RoomLine[] = []
  let counted = 0
  stay.beds.forEach((seg, i) => {
    const from = dateOf(seg.from)
    const to = seg.to ? dateOf(seg.to) : endDate
    const isLast = i === stay.beds.length - 1
    let segDays = Math.max(0, diffDays(from, to))
    if (isLast) segDays = Math.max(0, days - counted)
    counted += segDays
    if (segDays === 0) return
    const room = db.rooms.find((r) => r.id === seg.roomId)
    roomLines.push({
      roomId: seg.roomId,
      roomNumber: room?.number ?? '?',
      roomTypeId: room?.roomTypeId ?? '',
      from,
      to,
      days: segDays,
      rate: seg.rate,
      amount: segDays * seg.rate,
    })
  })
  const roomTotal = roomLines.reduce((s, l) => s + l.amount, 0)
  const stayOrders = db.orders.filter((o) => o.stayId === stay.id && o.billing === 'stay' && o.status !== 'cancelled')
  // ro'yxatda yo'q toifa (masalan, o'chirilgan) bo'lsa ham — hisobdan tushib qolmasin
  const categories = [...new Set([...categoryOrder(db), ...stayOrders.map((o) => o.category)])]
  const groups = categories.map((category) => {
    const orders = stayOrders.filter((o) => o.category === category)
    return { category, orders, total: orders.reduce((s, o) => s + o.total, 0) }
  }).filter((g) => g.orders.length > 0)
  const ordersTotal = groups.reduce((s, g) => s + g.total, 0)
  return { days, roomLines, roomTotal, groups, ordersTotal, total: roomTotal + ordersTotal }
}

// ─────────────────────────── kassa ───────────────────────────

export interface UnpaidItem {
  kind: 'visit' | 'order'
  id: ID
  patientId: ID
  amount: number
  createdAt: string
  visit?: Visit
  order?: Order
}

/** Kassada to'lanishi kutilayotganlar (bemor bo'yicha guruhlash — sahifada). */
export function unpaidItems(db: Db): UnpaidItem[] {
  const items: UnpaidItem[] = []
  for (const v of db.visits) {
    if (v.payment === 'unpaid' && v.status !== 'cancelled')
      items.push({ kind: 'visit', id: v.id, patientId: v.patientId, amount: v.price, createdAt: v.createdAt, visit: v })
  }
  for (const o of db.orders) {
    if (o.billing === 'prepaid' && !o.paid && o.status !== 'cancelled')
      items.push({ kind: 'order', id: o.id, patientId: o.patientId, amount: o.total, createdAt: o.createdAt, order: o })
  }
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

// ─────────────────────────── hamshira vazifalari ───────────────────────────

export function taskKey(rxId: ID, date: ISODate, time: string): string {
  return `${rxId}|${date}|${time}`
}

/** Tayinlov amal qiladigan kunlar (to'xtatilgan bo'lsa — shu kungacha). */
export function rxDates(rx: Prescription): ISODate[] {
  const dates: ISODate[] = []
  for (let i = 0; i < rx.days; i++) dates.push(addDays(rx.startDate, i))
  if (rx.status === 'stopped' && rx.stoppedAt) {
    const stopDate = dateOf(rx.stoppedAt)
    return dates.filter((d) => d <= stopDate)
  }
  return dates
}

export function rxEndDate(rx: Prescription): ISODate {
  return addDays(rx.startDate, rx.days - 1)
}

/** Tayinlov yozilishidan shuncha oldingi vaqt hali vazifa (masalan, 08:10 da yozilgan 08:00 — shu zahoti qilinadi). */
const RX_BACKDATE_MS = 60 * 60_000

/**
 * Vaqt tayinlov yozilishidan oldin o'tib ketganmi (1 soatdan ko'p): bunday vaqt vazifa emas. Masalan, 14:00 da yozilgan
 * "4× kuniga" — birinchi kuni 00:00, 06:00, 12:00 siz (aks holda darhol "kechikkan" bo'lib chiqardi), 18:00 dan boshlanadi.
 * Belgilangan bo'lsa (eski yozuv) — baribir ko'rsatiladi.
 */
export function rxBeforeCreated(rx: Prescription, due: Date): boolean {
  return due.getTime() < Date.parse(rx.createdAt) - RX_BACKDATE_MS
}

/** Tayinlovlar va belgilar indeksi (`rxTimesOn` uchun: ko'p tayinlov va kun bo'yicha chaqirilganda bir marta tuziladi). */
export interface RxIndex {
  marks: Map<string, TaskMark>
  rx: Map<ID, Prescription>
  /** tahrirda to'xtab, shu kunning o'zidan yangisi boshlangan tayinlovlar */
  replaced: Set<ID>
}

export function rxIndex(db: Pick<Db, 'prescriptions' | 'taskMarks'>): RxIndex {
  const rx = byId(db.prescriptions)
  const replaced = new Set<ID>()
  for (const r of db.prescriptions) {
    const prev = r.replacesId ? rx.get(r.replacesId) : undefined
    if (prev?.stoppedAt && r.startDate <= dateOf(prev.stoppedAt)) replaced.add(prev.id)
  }
  return { marks: new Map(db.taskMarks.map((m) => [m.id, m])), rx, replaced }
}

/**
 * Tahrirlangan kuni shu vaqt eski tayinlovda nima bo'lgan: 'marked' — hamshira belgilagan (yangisida qayta chiqmaydi, aks
 * holda dori ikki marta beriladi), 'open' — belgilanmagan vazifa edi (kechikkani ham yangisiga o'tadi). undefined —
 * odatdagi qoida (yangi vaqt). Bir kunda bir necha marta tahrirlangan bo'lishi mumkin.
 */
function slotBefore(ix: RxIndex, rx: Prescription, date: ISODate, time: string): 'marked' | 'open' | undefined {
  const prev = rx.replacesId && dateOf(rx.createdAt) === date ? ix.rx.get(rx.replacesId) : undefined
  if (!prev) return undefined
  if (ix.marks.has(taskKey(prev.id, date, time))) return 'marked'
  const before = slotBefore(ix, prev, date, time)
  // o'sha kuni eskisi hali boshlanmagan edi — undan oldingisidagi holat
  if (before === 'marked' || !rxDates(prev).includes(date)) return before
  if (!prev.times.includes(time)) return undefined
  return before === 'open' || !rxBeforeCreated(prev, atTime(date, time)) ? 'open' : undefined
}

/**
 * Tayinlovning [date] kunidagi vaqtlari — hamshira vazifalari va tayinlovlar varaqasi uchun bitta qoida:
 *   - belgilangan vaqt — bo'lgan ish, doim ko'rinadi (dori vaqtidan oldinroq berilib, keyin tayinlov to'xtatilsa ham);
 *   - to'xtatilgan / chiqarilgan paytdan keyingi va yozilishidan ancha oldingi (`rxBeforeCreated`) vaqtlar yo'q;
 *   - tahrirlangan kuni: eskisida faqat belgilangan vaqtlar qoladi (yangisida qayta chiqmaydi), belgilanmaganlari
 *     yangisiga o'tadi (`slotBefore`).
 */
export function rxTimesOn(ix: RxIndex, rx: Prescription, stay: Stay, date: ISODate): string[] {
  // chiqarilgan bemor: chiqqan kundan keyingi vazifalar yo'q
  if (date < dateOf(stay.admittedAt) || (stay.dischargedAt && date > dateOf(stay.dischargedAt))) return []
  if (!rxDates(rx).includes(date)) return []
  const stoppedAt = rx.status === 'stopped' ? rx.stoppedAt : undefined
  return rx.times.filter((time) => {
    if (ix.marks.has(taskKey(rx.id, date, time))) return true
    const due = atTime(date, time)
    if (stay.dischargedAt && due > new Date(stay.dischargedAt)) return false
    if (stoppedAt && (due > new Date(stoppedAt) || (ix.replaced.has(rx.id) && date === dateOf(stoppedAt)))) return false
    const before = slotBefore(ix, rx, date, time)
    return before ? before === 'open' : !rxBeforeCreated(rx, due)
  })
}

export interface NurseTask {
  key: string
  rx: Prescription
  date: ISODate
  time: string
  due: Date
  stay: Stay
  patient?: Patient
  room?: Room
  floorNumber?: number
  bed?: number
  mark?: TaskMark
  /** vaqti o'tgan, belgilanmagan */
  overdue: boolean
}

/** Statsionar bemorlarning shu kundagi vazifalari (vaqt bo'yicha). [stayId] — faqat bitta bemorniki. */
export function tasksForDate(db: Db, date: ISODate, now: Date = new Date(nowMs()), stayId?: ID): NurseTask[] {
  const ix = rxIndex(db)
  const tasks: NurseTask[] = []
  for (const rx of db.prescriptions) {
    if (!rx.stayId || (stayId && rx.stayId !== stayId)) continue
    const stay = db.stays.find((s) => s.id === rx.stayId)
    if (!stay) continue
    const times = rxTimesOn(ix, rx, stay, date)
    if (!times.length) continue
    const loc = stayLocation(db, stay)
    for (const time of times) {
      const due = atTime(date, time)
      const key = taskKey(rx.id, date, time)
      const mark = ix.marks.get(key)
      tasks.push({
        key,
        rx,
        date,
        time,
        due,
        stay,
        patient: findPatient(db, stay.patientId),
        room: loc.room,
        floorNumber: loc.floorNumber,
        bed: loc.bed,
        mark,
        overdue: !mark && due.getTime() + 30 * 60_000 < now.getTime(),
      })
    }
  }
  return tasks.sort((a, b) => a.time.localeCompare(b.time) || (a.room?.number ?? '').localeCompare(b.room?.number ?? '', undefined, { numeric: true }))
}

export interface TaskStats {
  total: number
  done: number
  refused: number
  skipped: number
  pending: number
  overdue: number
}

export function taskStats(tasks: NurseTask[]): TaskStats {
  const s: TaskStats = { total: tasks.length, done: 0, refused: 0, skipped: 0, pending: 0, overdue: 0 }
  for (const t of tasks) {
    if (t.mark) s[t.mark.status]++
    else {
      s.pending++
      if (t.overdue) s.overdue++
    }
  }
  return s
}

/**
 * Bugungi vaqtlar — formadagi ogohlantirish uchun: `given` — dori berilgani, `was` — tahrirgacha belgilanmay turgani,
 * `today` — tahrirdan keyin beriladigani.
 */
export interface RxEditToday {
  given: string[]
  was: string[]
  today: string[]
}

/** Tayinlov tahriri nimaga olib keladi (`planRxEdit`). */
export type RxEditPlan =
  /** joyida o'zgaradi; `createdAt` hozirgi payt bo'lsa — endi qo'shilgan, lekin o'tib ketgan soat «kechikkan» bo'lib chiqmaydi */
  | ({ kind: 'update'; createdAt: ISODateTime } & RxEditToday)
  /** eskisi hozir to'xtab, tarixda qoladi; o'rniga yangisi ochiladi: `startDate` dan `days` kun */
  | ({ kind: 'replace'; startDate: ISODate; days: number } & RxEditToday)
  /** tanlangan kunlar o'tib ketgan yoki belgilangan kundan oldin tugaydi: kamida `min` kun kerak */
  | { kind: 'days'; min: number }

/** Davolashning o'zi bir xilmi (dori, doza, usul, vaqtlar, boshlanish sanasi) — izoh va kunlar soni hisobga olinmaydi. */
export function sameTreatment(a: Prescription, b: Prescription): boolean {
  const key = (r: Prescription) => JSON.stringify([r.drug, r.dose, r.route, [...r.times].sort(), r.startDate])
  return key(a) === key(b)
}

/**
 * Tayinlovni tahrirlash qoidasi: server shu bo'yicha saqlaydi, forma oldindan ko'rsatadi. Hamshira belgilari va o'tgan
 * kunlarda nima tayinlangani o'zgarib qolmaydi:
 *   - izoh va kunlar soni — joyida (belgilangan kundan oldin tugatib bo'lmaydi);
 *   - dori, doza, usul, vaqtlar, boshlanish sanasi — boshlanmagan bo'lsa joyida; boshlangan bo'lsa (belgi qo'yilgan yoki
 *     o'tgan kunlarda vazifasi bo'lgan) — eskisi tarixda qoladi, yangisi qolgan kunlarga ochiladi;
 *   - ambulator retsept ([stay] yo'q) — doim joyida.
 * Bitta davolashning doim bitta amaldagi versiyasi bor: yangisi ochilsa, eskisi albatta to'xtaydi (ikkalasi bir kunda
 * chiqib, dori ikki marta berilmasin).
 * [next] — shu tayinlovning o'zi, yangi maydonlari bilan (id, createdAt — eskisiniki).
 */
export function planRxEdit(db: Pick<Db, 'prescriptions' | 'taskMarks'>, stay: Stay | undefined, rx: Prescription, next: Prescription, now: Date): RxEditPlan {
  if (!stay) return { kind: 'update', createdAt: rx.createdAt, given: [], was: [], today: [] }
  const today = toISODate(now)
  const at = now.toISOString()
  const end = rxEndDate(next)
  const list = db.prescriptions.filter((r) => r.stayId === stay.id)
  const ids = new Set(list.map((r) => r.id))
  const taskMarks = db.taskMarks.filter((m) => ids.has(m.prescriptionId))
  const marks = taskMarks.filter((m) => m.prescriptionId === rx.id)
  const ix = rxIndex({ prescriptions: list, taskMarks })
  /** shu tayinlov o'rnida [rows] bo'lsa */
  const after = (...rows: Prescription[]) => rxIndex({ prescriptions: [...list.filter((r) => r.id !== rx.id), ...rows], taskMarks })
  const open = (i: RxIndex, r: Prescription) => rxTimesOn(i, r, stay, today).filter((t) => !i.marks.has(taskKey(r.id, today, t)))

  const given = new Set<string>()
  for (let r: Prescription | undefined = rx; r; r = r.replacesId && dateOf(r.createdAt) === today ? ix.rx.get(r.replacesId) : undefined)
    for (const m of taskMarks) if (m.prescriptionId === r.id && m.date === today && m.status === 'done') given.add(m.time)
  const day = { given: [...given].sort(), was: open(ix, rx) }

  const same = sameTreatment(rx, next)
  if (same) {
    const last = marks.reduce((d, m) => (m.date > d ? m.date : d), '')
    if (end < last) return { kind: 'days', min: diffDays(next.startDate, last) + 1 }
    // tugagan kursni uzaytirish — pastda: o'tib ketgan kunlar «bajarilmagan» bo'lib qolmasin
    if (next.days <= rx.days || rxEndDate(rx) >= today) return { kind: 'update', createdAt: rx.createdAt, ...day, today: open(after(next), next) }
  }

  // o'rniga yangisi ochilsa: bugundan (yoki kelajakdagi boshlanish sanasidan) kursning oxirigacha
  const startDate = next.startDate > today ? next.startDate : today
  const days = Math.max(1, diffDays(startDate, end) + 1)
  const old: Prescription = { ...rx, status: 'stopped', stoppedAt: at }
  const fresh: Prescription = { ...next, id: `${rx.id}+`, createdAt: at, startDate, days, replacesId: rx.id }
  const times = rxTimesOn(after(old, fresh), fresh, stay, today)
  // bugunga vazifa qolmagan bo'lsa — kurs kamida ertagacha davom etishi kerak
  const minEnd = times.length ? today : addDays(today, 1)
  if (end < minEnd) return { kind: 'days', min: diffDays(next.startDate, minEnd) + 1 }

  // joyida o'zgarsa — o'tgan kunlardagi vazifalar o'sha-o'sha, bugungilari esa yangisidagidek bo'lsin
  const past = (i: RxIndex, r: Prescription) =>
    rxDates(r)
      .filter((d) => d < today)
      .flatMap((d) => rxTimesOn(i, r, stay, d).map((t) => `${d} ${t}`))
      .join()
  const prev = rx.replacesId ? ix.rx.get(rx.replacesId) : undefined
  const history = past(ix, rx)
  const started = marks.length > 0 || history !== ''
  if (same || !started) {
    for (const createdAt of started ? [rx.createdAt] : [rx.createdAt, at]) {
      const r: Prescription = { ...next, createdAt }
      const i = after(r)
      const kept = past(i, r) === history && (!prev || past(i, prev) === past(ix, prev))
      if (kept && rxTimesOn(i, r, stay, today).join() === times.join()) return { kind: 'update', createdAt, ...day, today: times }
    }
  }
  return { kind: 'replace', startDate, days, ...day, today: times }
}

/** Hamshiraning ochiq smenasi. */
export function openShift(db: Db, nurseId: ID) {
  return db.shifts.find((s) => s.nurseId === nurseId && !s.closedAt)
}

// ─────────────────────────── vrach ulushi va oylik ───────────────────────────
//
// Qoida: tushum KASSAGA TUSHGAN kuni (to'lov sanasi) hisoblanadi.
//   consult   — qabul to'lovi → qabul qilgan vrach
//   referral  — yo'llanma (lab/IFA/UZI/EKG/fizio/massaj/qo'shilgan toifalar) → yo'llagan vrach; statsionar hisobidagi
//               yo'llanmani vrach bo'lmagan xodim (registratura) kiritsa — davolovchi vrach; ambulator bemorni
//               registratura yo'llasa — hech kim (`orderReferrer`)
//   stay      — palata to'lovi → davolovchi vrach
//   performed — tekshiruvni bajargan xodim (UZI/EKG vrachi, laborant; boshqalar — faqat foiz qo'yilsa)
// Foiz ikki xil:
//   xizmat ulushi (consult, stay, performed) — Staff.sharePercent ?? settings.defaultSharePercent (vrach, diagnostika,
//               laborant), qolganlarga 0
//   yo'llanma ulushi (referral), TOIFA bo'yicha — Staff.referralPercents[toifa] ?? settings.referralPercents[toifa]
//                                                 ?? settings.defaultReferralPercent ?? 10 (faqat vrach)
// Oy yopilganda (PayrollRecord) foizlar va summa muzlatiladi — keyingi foiz o'zgarishi o'tgan oyga ta'sir qilmaydi.

/** Standart foiz bilan ulush oladigan rollar. */
export const SHARE_ROLES: Role[] = ['doctor', 'diagnostics', 'lab']
export const SHARE_BASES: ShareBasis[] = ['consult', 'referral', 'stay', 'performed']
export const DEFAULT_REFERRAL_PERCENT = 10

/**
 * Laborantga standart foiz shu oydan boshlab (avval laborant faqat admin foiz qo'ysa ulush olardi): o'tgan oylarda
 * laborantga birdan ulush paydo bo'lmaydi va yopilgan oylar o'zgarmaydi. Admin qo'ygan foiz — doim.
 */
export const LAB_DEFAULT_SHARE_FROM = '2026-12'

/** Xizmat ulushi (qabul, statsionar, bajargan). [month] — qaysi oy uchun ("2026-12"; bo'lmasa — hozirgi qoida). */
export function sharePercent(db: Db, staff: Staff | undefined, month?: string): number {
  if (!staff) return 0
  if (staff.sharePercent != null) return staff.sharePercent
  if (staff.role === 'lab' && month && month < LAB_DEFAULT_SHARE_FROM) return 0
  return SHARE_ROLES.includes(staff.role) ? db.settings.defaultSharePercent : 0
}

/** Yo'llanma ulushi — umumiy standart (toifaga alohida qo'yilmagan bo'lsa). */
export function defaultReferralPercent(db: Db): number {
  return db.settings.defaultReferralPercent ?? DEFAULT_REFERRAL_PERCENT
}

/** Yo'llanma ulushi — shu toifa uchun standart (Sozlamalar). */
export function categoryReferralPercent(db: Db, category: ServiceCategory | undefined): number {
  const own = category ? db.settings.referralPercents?.[category] : undefined
  return own ?? defaultReferralPercent(db)
}

/** Vrachning shu toifa bo'yicha yo'llanma ulushi — faqat vrach yo'llaganda hisoblanadi. */
export function referralPercent(db: Db, staff: Staff | undefined, category: ServiceCategory | undefined): number {
  if (!staff) return 0
  const own = category ? staff.referralPercents?.[category] : undefined
  if (own != null) return own
  return staff.role === 'doctor' ? categoryReferralPercent(db, category) : 0
}

/** Barcha toifalar bo'yicha standart yo'llanma ulushi (Sozlamalar). */
export function standardReferralPercents(db: Db): Record<string, number> {
  return Object.fromEntries(categoryOrder(db).map((c) => [c, categoryReferralPercent(db, c)]))
}

/** Vrachning barcha toifalar bo'yicha yo'llanma ulushi (amaldagi foizlar). */
export function referralPercents(db: Db, staff: Staff | undefined): Record<string, number> {
  return Object.fromEntries(categoryOrder(db).map((c) => [c, referralPercent(db, staff, c)]))
}

export function percentFor(db: Db, staff: Staff | undefined, basis: ShareBasis, category?: ServiceCategory, month?: string): number {
  return basis === 'referral' ? referralPercent(db, staff, category) : sharePercent(db, staff, month)
}

/** Toifa foizlarini 0–100 oralig'iga keltirish (faqat son qo'yilganlari); bo'sh bo'lsa — undefined. */
export function cleanPercents(percents: CategoryPercents | null | undefined): CategoryPercents | undefined {
  const entries = Object.entries(percents ?? {})
    .filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]))
    .map(([c, p]) => [c, Math.max(0, Math.min(100, p))] as const)
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** Foizlar oralig'i: "10%" yoki "5–20%". */
export function percentRange(values: number[]): string {
  if (!values.length) return '0%'
  const min = Math.min(...values)
  const max = Math.max(...values)
  return min === max ? `${min}%` : `${min}–${max}%`
}

/** Yo'llanma foizlari oralig'i faol toifalar bo'yicha: "10%" yoki "5–20%". */
export function referralRange(db: Db, percents: CategoryPercents): string {
  const active = new Set<string>(categoryOrder(db, true))
  const all = Object.entries(percents).filter((e): e is [string, number] => typeof e[1] === 'number')
  const values = all.filter(([c]) => active.has(c)).map(([, p]) => p)
  return percentRange(values.length ? values : all.map(([, p]) => p))
}

/** Yopilgan oylikdagi yo'llanma foizi (toifa bo'yicha). Eski yozuvlarda — bitta foiz; yo'q toifa — undefined (joriy). */
export function frozenReferralPercent(r: PayrollRecord, category: ServiceCategory | undefined): number | undefined {
  if (r.referralPercents) return category ? r.referralPercents[category] : undefined
  return r.referralPercent ?? r.percent
}

/** "2026-11" */
export function monthOf(date: ISODate): string {
  return date.slice(0, 7)
}

export function monthRange(month: string): { from: ISODate; to: ISODate } {
  const [y, m] = month.split('-').map(Number)
  const last = daysInMonth(y, m)
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

export interface ShareItem {
  staffId: ID
  basis: ShareBasis
  paymentId: ID
  paymentNo: number
  at: ISODateTime
  patientId: ID
  title: LText
  /** yo'llanma / bajargan: xizmat toifasi */
  category?: ServiceCategory
  base: number
  percent: number
  amount: number
}

function lineEarners(db: Db, line: PaymentLine): { staffId: ID; basis: ShareBasis; category?: ServiceCategory }[] {
  if (line.kind === 'visit') {
    const v = db.visits.find((x) => x.id === line.refId)
    return v ? [{ staffId: v.doctorId, basis: 'consult' }] : []
  }
  if (line.kind === 'room') {
    const s = db.stays.find((x) => x.id === line.refId)
    return s ? [{ staffId: s.doctorId, basis: 'stay' }] : []
  }
  const o = db.orders.find((x) => x.id === line.refId)
  if (!o || o.status === 'cancelled') return []
  const out: { staffId: ID; basis: ShareBasis; category?: ServiceCategory }[] = []
  const referrer = orderReferrer(db, o)
  if (referrer) out.push({ staffId: referrer, basis: 'referral', category: o.category })
  // o'zi yo'llab o'zi bajargan — faqat yo'llanma ulushi
  if (o.executorId && o.executorId !== o.orderedBy && o.executorId !== referrer) out.push({ staffId: o.executorId, basis: 'performed', category: o.category })
  return out
}

/**
 * Yo'llanma ulushi kimga: yo'llagan vrach. Statsionar hisobidagi yo'llanmani vrach bo'lmagan xodim (qabulxona)
 * kiritgan bo'lsa — davolovchi vrach (bemor uning qaramog'ida). Ambulator bemorni qabulxona yo'llasa — hech kim.
 */
export function orderReferrer(db: Db, o: Order): ID | undefined {
  if (findStaff(db, o.orderedBy)?.role === 'doctor') return o.orderedBy
  if (o.billing !== 'stay' || !o.stayId) return undefined
  const stay = db.stays.find((s) => s.id === o.stayId)
  return stay && findStaff(db, stay.doctorId)?.role === 'doctor' ? stay.doctorId : undefined
}

/**
 * Davr ichidagi to'lovlardan ulushlar ro'yxati.
 * `percentOf` — yopilgan oy foizini berish uchun (bo'lmasa joriy foiz).
 */
export function shareItems(
  db: Db,
  from: ISODate,
  to: ISODate,
  opts: { staffId?: ID; percentOf?: (staffId: ID, basis: ShareBasis, category: ServiceCategory | undefined) => number | undefined } = {},
): ShareItem[] {
  const out: ShareItem[] = []
  const staff = byId(db.staff)
  const inRange = (p: Payment) => {
    const d = dateOf(p.createdAt)
    return d >= from && d <= to
  }
  for (const p of db.payments) {
    if (!inRange(p)) continue
    for (const line of p.lines) {
      if (line.amount <= 0) continue
      for (const e of lineEarners(db, line)) {
        if (opts.staffId && e.staffId !== opts.staffId) continue
        const percent =
          opts.percentOf?.(e.staffId, e.basis, e.category) ?? percentFor(db, staff.get(e.staffId), e.basis, e.category, monthOf(dateOf(p.createdAt)))
        if (percent <= 0) continue
        out.push({
          staffId: e.staffId,
          basis: e.basis,
          paymentId: p.id,
          paymentNo: p.no,
          at: p.createdAt,
          patientId: p.patientId,
          title: line.title,
          category: e.category,
          base: line.amount,
          percent,
          amount: Math.round((line.amount * percent) / 100),
        })
      }
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

export function sumParts(items: ShareItem[]): PayrollPart[] {
  return SHARE_BASES.map((basis) => {
    const list = items.filter((i) => i.basis === basis)
    return {
      basis,
      count: list.length,
      base: list.reduce((s, i) => s + i.base, 0),
      amount: list.reduce((s, i) => s + i.amount, 0),
    }
  })
}

export interface PayrollRow {
  staffId: ID
  /** xizmat ulushi, % */
  percent: number
  /** yo'llanma ulushi, % — toifa bo'yicha (yopilgan oyda — muzlatilgan) */
  referralPercents: Record<string, number>
  /** 4 ta asos bo'yicha (nol bo'lsa ham) */
  parts: PayrollPart[]
  base: number
  amount: number
  items: ShareItem[]
  /** oy yopilgan bo'lsa — muzlatilgan yozuv */
  record?: PayrollRecord
}

/**
 * Oy bo'yicha oylik jadvali: ulush oladigan barcha faol xodimlar (+ shu oyda yozuvi/ulushi borlar).
 * Yopilgan oy — yozuvdagi foiz va summalar; ochiq oy — jonli hisob (joriy foiz).
 */
export function payrollMonth(db: Db, month: string): PayrollRow[] {
  const { from, to } = monthRange(month)
  const records = new Map(db.payrolls.filter((r) => r.month === month).map((r) => [r.staffId, r]))
  const items = shareItems(db, from, to, {
    percentOf: (id, basis, category) => {
      const r = records.get(id)
      if (!r) return undefined
      return basis === 'referral' ? frozenReferralPercent(r, category) : r.percent
    },
  })
  const ids = new Set<ID>([
    ...db.staff.filter((s) => s.active && (sharePercent(db, s, month) > 0 || Object.values(referralPercents(db, s)).some((p) => p > 0))).map((s) => s.id),
    ...records.keys(),
    ...items.map((i) => i.staffId),
  ])
  const rows: PayrollRow[] = [...ids].map((staffId) => {
    const own = items.filter((i) => i.staffId === staffId)
    const record = records.get(staffId)
    const parts = record?.parts ?? sumParts(own)
    const live = referralPercents(db, findStaff(db, staffId))
    return {
      staffId,
      percent: record?.percent ?? sharePercent(db, findStaff(db, staffId), month),
      referralPercents: record ? Object.fromEntries(Object.entries(live).map(([c, p]) => [c, frozenReferralPercent(record, c) ?? p])) : live,
      parts,
      base: record?.base ?? parts.reduce((s, p) => s + p.base, 0),
      amount: record?.amount ?? parts.reduce((s, p) => s + p.amount, 0),
      items: own,
      record,
    }
  })
  return rows.sort((a, b) => b.amount - a.amount)
}
