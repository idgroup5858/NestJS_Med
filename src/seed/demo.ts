import { followUpInfo, monthOf, orderQtySuffix, payrollMonth, roomRate, stayBill, tasksForDate } from '../domain/clinic'
import { addDays, ageYears, atTime, clinicParts, todayISO, weekdayOf } from '../domain/dates'
import { pickNorm } from '../domain/labNorms'
import type {
  Db,
  Diagnosis,
  ID,
  ISODate,
  Order,
  Patient,
  Payment,
  PaymentLine,
  Prescription,
  RxRoute,
  Sex,
  Stay,
  Visit,
} from '../domain/types'
import { findIcd } from './icd10'

/**
 * Demo ma'lumotlar (o'ylab topilgan bemorlar — haqiqiy blankalardagi ismlar ishlatilmaydi):
 * oxirgi 30 kun qabullari, to'lovlar, natijalar, chiqarilgan va hozir yotgan bemorlar, hamshira belgilari,
 * bugungi navbat va kassa. Sanalar — bugundan orqaga hisoblanadi.
 */

// ─────────────────────────── tasodif (takrorlanuvchi) ───────────────────────────

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Demo bemorlar soni. */
const PATIENT_COUNT = 24

let rnd = mulberry32(20261209)
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1))
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)]
const chance = (p: number) => rnd() < p
const round1 = (n: number) => Math.round(n * 10) / 10

let idSeq = 0
const did = (prefix: string) => `${prefix}d${(++idSeq).toString(36)}`

const iso = (date: ISODate, time: string) => atTime(date, time).toISOString()
const hm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`

// ─────────────────────────── ismlar ───────────────────────────

const MALE = ['Alisher', 'Bekzod', 'Davron', 'Farrux', "G'ayrat", 'Ilhom', 'Jamshid', 'Komil', 'Mansur', 'Nodir', 'Oybek', 'Qahramon', 'Rustam', 'Sanjar', 'Temur', 'Umid', 'Xurshid', 'Zafar', 'Shuhrat', 'Dilshod', 'Akbar', 'Ravshan', 'Sherzod', 'Baxtiyor', "O'tkir"]
const FEMALE = ['Aziza', 'Barno', 'Dildora', 'Gulchehra', 'Hilola', 'Iroda', 'Kamola', 'Lola', 'Madina', 'Nargiza', 'Oydin', 'Rano', 'Sabina', 'Shahlo', 'Umida', 'Xurshida', 'Zarina', 'Yulduz', 'Muqaddas', 'Mehribon', 'Gulnoza', 'Maftuna', 'Sitora', 'Dilfuza', 'Ozoda']
const SURNAMES = ['Abdullayev', 'Bobojonov', 'Davletov', 'Egamberdiyev', 'Hamroyev', 'Ibragimov', 'Karimov', 'Masharipov', 'Nurmetov', 'Otajonov', 'Polvonov', 'Qurbonov', 'Rahimov', "To'rayev", 'Urinboyev', "Yo'ldoshev", "Ro'zmetov", 'Atajanov', 'Bekjonov', 'Qalandarov', 'Sultonov', 'Yaxshimurodov', 'Xolmatov', 'Ollaberganov', 'Saparboyev']
const FATHERS = ['Rustam', 'Akmal', 'Bahodir', 'Erkin', 'Olim', 'Ravshan', 'Shavkat', 'Komil', 'Islom', 'Anvar', 'Hamid', 'Karim', 'Yusuf', 'Murod', 'Sobir']
const PLACES = ['Urganch sh.', 'Urganch tumani', 'Xiva sh.', 'Shovot tumani', 'Gurlan tumani', 'Xonqa tumani', "Bog'ot tumani", 'Yangiariq tumani', "Qo'shko'pir tumani", 'Hazorasp tumani', 'Yangibozor tumani', "Tuproqqal'a tumani"]
const MAHALLA = ['Navbahor', 'Guliston', 'Bunyodkor', 'Istiqlol', "Do'stlik", 'Yangi hayot', 'Mustaqillik', 'Obod', 'Bog‘ishamol', 'Chinor', 'Tinchlik', 'Navro‘z']

function makePatient(i: number, cardNo: number, by: ID): Patient {
  const sex: Sex = i % 2 === 0 ? 'F' : 'M'
  const surname = pick(SURNAMES)
  const father = pick(FATHERS)
  const year = chance(0.12) ? int(2010, 2020) : int(1948, 2004)
  const birth = `${year}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`
  return {
    id: did('p'),
    cardNo,
    lastName: sex === 'F' ? `${surname}a` : surname,
    firstName: sex === 'F' ? pick(FEMALE) : pick(MALE),
    middleName: sex === 'F' ? `${father}ovna` : `${father}ovich`,
    birthDate: birth,
    sex,
    phone: `+998${pick(['90', '91', '93', '94', '95', '97', '99', '88', '33'])}${int(1000000, 9999999)}`,
    address: `${pick(PLACES)}, ${pick(MAHALLA).replace(/‘/g, "'")} MFY, ${int(1, 160)}-uy`,
    bloodGroup: chance(0.6) ? pick(['O(I)', 'A(II)', 'B(III)', 'AB(IV)'] as const) : undefined,
    rh: chance(0.6) ? (chance(0.85) ? '+' : '-') : undefined,
    allergies: chance(0.12) ? pick(['Penitsillin', 'Analgin', 'Novokain', 'Seftriakson']) : undefined,
    createdAt: iso(addDays(todayISO(), -int(35, 400)), '09:00'),
    createdBy: by,
  }
}

// ─────────────────────────── vrachlar bo'yicha shablonlar ───────────────────────────

interface Case {
  icd: string
  complaints: string
  labs: string[]
  uzi?: string
  ekg?: boolean
  physio?: string[]
}

const CASES: Record<string, Case[]> = {
  u_doc1: [
    { icd: 'I10', complaints: "Bosh og'rig'i, bosh aylanishi, qon bosimining ko'tarilishi", labs: ['lab_oak', 'lab_cholesterol'], ekg: true },
    { icd: 'J06.9', complaints: "Tomoq og'rig'i, burun bitishi, harorat 37,8 °C", labs: ['lab_oak'] },
    { icd: 'J20.9', complaints: "Balg'amli yo'tal, holsizlik, kechqurun harorat ko'tarilishi", labs: ['lab_oak', 'lab_crp'] },
    { icd: 'K29.5', complaints: "Qorinning yuqori qismida og'riq, jig'ildon qaynashi, ko'ngil aynishi", labs: ['lab_oak'], uzi: 'uzi_liver_complex' },
    { icd: 'D50.9', complaints: 'Holsizlik, tez charchash, bosh aylanishi, teri rangparligi', labs: ['lab_oak', 'lab_iron'] },
    { icd: 'K81.1', complaints: "O'ng qovurg'a ostida og'irlik, og'izda achchiq ta'm", labs: ['lab_bilirubin', 'lab_alt', 'lab_ast'], uzi: 'uzi_liver_complex' },
  ],
  u_doc2: [
    { icd: 'M42.1', complaints: "Bel sohasida og'riq, chap oyoqqa tarqaladi, uzoq o'tirganda kuchayadi", labs: ['lab_oak'], physio: ['ph_electrophoresis', 'massage'] },
    { icd: 'M54.2', complaints: "Bo'yin og'rig'i, qo'l barmoqlarida uvishish", labs: ['lab_oak'], physio: ['ph_amplipulse', 'massage'] },
    { icd: 'G44.2', complaints: "Bosh og'rig'i (siquvchi), uyqu buzilishi, asabiylashish", labs: ['lab_oak'] },
    { icd: 'I67.8', complaints: "Bosh aylanishi, quloqda shovqin, xotira pasayishi", labs: ['lab_oak', 'lab_cholesterol'], physio: ['ph_darsonval'] },
    { icd: 'G90.9', complaints: "Yurak o'ynashi, terlash, xavotir hissi", labs: ['lab_oak', 'ifa_tsh'] },
    { icd: 'M51.1', complaints: "Beldan o'ng oyoqqa tarqaluvchi kuchli og'riq, yurish qiyin", labs: ['lab_oak', 'lab_crp'], physio: ['ph_traction', 'ph_laser'] },
  ],
  u_doc3: [
    { icd: 'I11.9', complaints: "Yurak sohasida og'riq, yurganda hansirash, oyoqlarda shish", labs: ['lab_oak', 'lab_cholesterol'], ekg: true },
    { icd: 'I20.8', complaints: "Zinadan ko'tarilganda ko'krak qafasida siquvchi og'riq", labs: ['lab_lipid', 'lab_glucose'], ekg: true },
    { icd: 'I25.1', complaints: "Hansirash, yurak sohasida noxush sezgi, holsizlik", labs: ['lab_lipid', 'lab_coagulogram'], ekg: true },
    { icd: 'I49.9', complaints: "Yurak urishi notekis, yurak o'ynashi, bosh aylanishi", labs: ['lab_potassium', 'lab_magnesium', 'ifa_tsh'], ekg: true },
    { icd: 'I10', complaints: "Ensa sohasida og'riq, qon bosimi 160/100 gacha ko'tariladi", labs: ['lab_oak', 'lab_creatinine'], ekg: true },
  ],
  u_doc4: [
    { icd: 'E11.9', complaints: "Og'iz qurishi, ko'p suv ichish, tez-tez siyish, holsizlik", labs: ['lab_glucose', 'lab_hba1c'] },
    { icd: 'E04.1', complaints: "Bo'yin sohasida noqulaylik, yutinganda bezovtalik", labs: ['ifa_tsh', 'ifa_t4_free'], uzi: 'uzi_thyroid' },
    { icd: 'E03.9', complaints: "Holsizlik, uyquchanlik, vazn ortishi, sochlar to'kilishi", labs: ['ifa_tsh', 'ifa_t4'], uzi: 'uzi_thyroid' },
    { icd: 'E55.9', complaints: "Suyaklarda og'riq, holsizlik, mushaklarda tortishish", labs: ['ifa_vitd', 'lab_calcium'] },
    { icd: 'E66.0', complaints: "Ortiqcha vazn, harakatda hansirash", labs: ['lab_glucose', 'lab_lipid', 'ifa_insulin'] },
    { icd: 'E06.3', complaints: "Tez charchash, kayfiyat o'zgaruvchanligi", labs: ['ifa_tsh', 'ifa_anti_tpo'], uzi: 'uzi_thyroid' },
  ],
  u_doc5: [
    { icd: 'N70.1', complaints: "Qorinning pastki qismida og'riq, bel sohasiga tarqaladi", labs: ['lab_oak', 'lab_oam'], uzi: 'uzi_pelvic_bladder' },
    { icd: 'N92.6', complaints: "Hayz siklining buzilishi, 2 oydan beri kechikish", labs: ['ifa_prolactin', 'ifa_lh', 'ifa_fsh'], uzi: 'uzi_pelvic_bladder' },
    { icd: 'N83.2', complaints: "Qorin pastida chap tomonda og'riq", labs: ['lab_oak'], uzi: 'uzi_pelvic_bladder' },
    { icd: 'Z34.9', complaints: "Homiladorlik bo'yicha navbatdagi kuzatuv", labs: ['lab_oak', 'lab_oam', 'lab_glucose'] },
    { icd: 'D25.9', complaints: "Hayz vaqtida ko'p qon ketishi, holsizlik", labs: ['lab_oak', 'lab_hgb'], uzi: 'uzi_pelvic_bladder' },
  ],
  u_doc6: [
    { icd: 'N40', complaints: 'Tez-tez siyish, ayniqsa kechasi, siydik oqimi sust', labs: ['lab_oam', 'lab_creatinine'], uzi: 'uzi_prostate_bladder' },
    { icd: 'N20.0', complaints: "Bel sohasida sanchiqli og'riq, siydikda qon", labs: ['lab_oam', 'lab_uric_acid'], uzi: 'uzi_kidneys' },
    { icd: 'N30.0', complaints: 'Siyganda achishish, tez-tez siyish', labs: ['lab_oam', 'lab_oak'] },
    { icd: 'N41.1', complaints: "Oraliq sohasida og'riq, siyish qiyinlashishi", labs: ['lab_oam'], uzi: 'uzi_prostate_bladder' },
    { icd: 'N11.9', complaints: "Bel og'rig'i, kechqurun harorat 37,4 °C", labs: ['lab_oak', 'lab_oam', 'lab_urea'], uzi: 'uzi_kidneys' },
  ],
}

const ANAMNESIS = [
  "Kasallik 2 hafta oldin boshlangan. Mustaqil davolanmagan.",
  "Shikoyatlar bir necha oydan beri bezovta qiladi, oxirgi kunlarda kuchaygan.",
  "Surunkali kasallik, yiliga 1–2 marta zo'rayadi. Oxirgi marta 6 oy oldin davolangan.",
  "Kasallik sovqotishdan keyin boshlangan. Uyda paratsetamol qabul qilgan.",
  'Avval shu kasallik bilan statsionarda davolangan. Dorilarni muntazam ichmagan.',
]
const EXAM = [
  "Umumiy ahvoli qoniqarli. Teri qoplamlari toza. O'pkada nafas vezikulyar. Yurak tonlari aniq, ritmik. Qorin yumshoq, og'riqsiz.",
  "Umumiy ahvoli o'rta og'irlikda. Teri rangpar. Yurak tonlari bo'g'iqroq, ritmik. Jigar qovurg'a ravog'i chetida.",
  "Ahvoli qoniqarli, es-hushi aniq. Paravertebral nuqtalar og'riqli. Lasseg simptomi musbat.",
]
const RECOMMEND = [
  "Parhez. Tavsiya etilgan dorilarni muntazam qabul qilish. 10 kundan keyin qayta ko'rik.",
  "Jismoniy zo'riqishdan saqlanish. Qon bosimini kuniga 2 marta o'lchab, daftarga yozib borish.",
  "Ko'p suyuqlik ichish. Sovqotishdan saqlanish. Natijalar bilan qayta ko'rikka kelish.",
  "Tahlil natijalari tayyor bo'lgach qayta ko'rik. Davolash kursini to'liq o'tash.",
]

interface RxTpl {
  drug: string
  dose: string
  route: RxRoute
  times: string[]
}

const RX_POOL: Record<string, RxTpl[]> = {
  u_doc1: [
    { drug: 'Seftriakson', dose: '1 g', route: 'im', times: ['08:00', '20:00'] },
    { drug: 'Natriy xlorid 0,9% + Ambroksol 2 ml', dose: '200 ml', route: 'drip', times: ['10:00'] },
    { drug: 'Pantoprazol', dose: '40 mg', route: 'oral', times: ['08:00'] },
    { drug: 'Paratsetamol', dose: '500 mg', route: 'oral', times: ['08:00', '14:00', '20:00'] },
  ],
  u_doc2: [
    { drug: 'Milgamma', dose: '2 ml', route: 'im', times: ['09:00'] },
    { drug: 'Kavinton 10 mg + Natriy xlorid 0,9%', dose: '200 ml', route: 'drip', times: ['11:00'] },
    { drug: 'Diklofenak', dose: '3 ml', route: 'im', times: ['09:00'] },
    { drug: 'Meksidol', dose: '5 ml', route: 'iv', times: ['10:00'] },
    { drug: 'Nimesulid', dose: '100 mg', route: 'oral', times: ['09:00', '21:00'] },
  ],
  u_doc3: [
    { drug: 'Enoksaparin', dose: '0,4 ml', route: 'sc', times: ['08:00', '20:00'] },
    { drug: 'Bisoprolol', dose: '5 mg', route: 'oral', times: ['08:00'] },
    { drug: 'Aspirin kardio', dose: '100 mg', route: 'oral', times: ['20:00'] },
    { drug: 'Atorvastatin', dose: '20 mg', route: 'oral', times: ['21:00'] },
    { drug: 'Furosemid', dose: '40 mg', route: 'oral', times: ['08:00'] },
  ],
  u_doc4: [
    { drug: 'Insulin (Aktrapid)', dose: '6 TB', route: 'sc', times: ['07:30', '12:30', '17:30'] },
    { drug: 'Tiogamma', dose: '600 mg / 50 ml', route: 'drip', times: ['10:00'] },
    { drug: 'Metformin', dose: '1000 mg', route: 'oral', times: ['08:00', '20:00'] },
    { drug: 'Aktovegin', dose: '5 ml', route: 'iv', times: ['09:00'] },
  ],
  u_doc5: [
    { drug: 'Seftriakson', dose: '1 g', route: 'im', times: ['08:00', '20:00'] },
    { drug: 'Metronidazol', dose: '100 ml', route: 'drip', times: ['10:00'] },
    { drug: 'Ibuprofen', dose: '400 mg', route: 'oral', times: ['09:00', '21:00'] },
  ],
  u_doc6: [
    { drug: 'Seftriakson', dose: '1 g', route: 'im', times: ['08:00', '20:00'] },
    { drug: 'Tamsulozin', dose: '0,4 mg', route: 'oral', times: ['21:00'] },
    { drug: 'Kanefron', dose: '2 tab.', route: 'oral', times: ['08:00', '14:00', '20:00'] },
    { drug: 'Drotaverin 2 ml + Natriy xlorid 0,9%', dose: '200 ml', route: 'drip', times: ['11:00'] },
  ],
}

const DOCTORS = ['u_doc1', 'u_doc2', 'u_doc3', 'u_doc4', 'u_doc5', 'u_doc6']
const NURSES = ['u_nurse1', 'u_nurse2', 'u_nurse3', 'u_nurse4']

// ─────────────────────────── natija generatorlari ───────────────────────────

function fillLab(db: Db, order: Order, patient: Patient, date: ISODate): void {
  const service = db.services.find((s) => s.id === order.serviceId)
  const test = db.labTests.find((t) => t.id === service?.labTestId)
  if (!test) return
  const age = ageYears(patient.birthDate, date)
  const values: Record<string, string> = {}
  for (const p of test.params) {
    if (p.kind === 'select') values[p.id] = p.options?.length ? (chance(0.88) ? p.options[0] : pick(p.options.slice(1))) : ''
    else if (p.kind === 'text') values[p.id] = ''
    else {
      const n = pickNorm(p, patient.sex, age)
      let lo = n?.min ?? 0
      let hi = n?.max ?? (n?.min !== undefined ? n.min * 2 : 10)
      if (lo === hi) hi = lo + 1
      const span = hi - lo
      if (chance(0.22)) {
        // me'yordan chiqqan
        if (chance(0.5) && n?.min !== undefined) {
          lo = n.min - span * 0.25
          hi = n.min - span * 0.02
        } else {
          lo = hi + span * 0.02
          hi = hi + span * 0.35
        }
      }
      const v = Math.max(0, lo + rnd() * (hi - lo))
      const decimals = (n?.max ?? n?.min ?? 1) < 2 ? 2 : (n?.max ?? n?.min ?? 1) < 30 ? 1 : 0
      values[p.id] = v.toFixed(decimals).replace('.', ',')
    }
  }
  order.lab = { values }
}

const ABNORMAL: Record<string, string> = {
  liver_gb: 'Эхопризнаки диффузных изменений печени. Хронический холецистит.',
  pancreas: 'Эхопризнаки диффузных изменений поджелудочной железы.',
  kidneys: 'Эхопризнаки микролитиаза обеих почек.',
  thyroid: 'Эхопризнаки узлового образования правой доли щитовидной железы (TI-RADS 2).',
  prostate: 'Эхопризнаки доброкачественной гиперплазии предстательной железы.',
  pelvic: 'Эхопризнаки хронического аднексита.',
  ekg: 'Синусовая тахикардия. Признаки гипертрофии левого желудочка.',
}

function fillProtocol(db: Db, order: Order): void {
  const service = db.services.find((s) => s.id === order.serviceId)
  const templates = (service?.protocolIds ?? []).map((id) => db.protocols.find((p) => p.id === id)).filter((t) => !!t)
  const values: Record<string, string> = {}
  const conclusions: string[] = []
  for (const t of templates) {
    for (const sec of t.sections) for (const f of sec.fields) if (f.normal) values[`${t.id}.${f.id}`] = f.normal
    conclusions.push(chance(0.3) && ABNORMAL[t.id] ? ABNORMAL[t.id] : t.normalConclusion)
  }
  order.protocol = { values, conclusion: conclusions.join(' ') }
}

// ─────────────────────────── generator ───────────────────────────

export function buildDemo(db: Db): void {
  rnd = mulberry32(20261209)
  idSeq = 0
  const today = todayISO()
  const now = new Date()
  const service = (id: string) => db.services.find((s) => s.id === id)

  // bemorlar (demo uchun oz — 24 ta; har birining tarixi boyroq)
  const patients: Patient[] = []
  for (let i = 0; i < PATIENT_COUNT; i++) {
    db.counters.card += 1
    patients.push(makePatient(i, db.counters.card, pick(['u_rec1', 'u_rec2'])))
  }
  db.patients.push(...patients)

  const queue = new Map<string, number>()
  function makeVisit(patient: Patient, doctorId: ID, date: ISODate, time: string, status: Visit['status'], forcePay?: Visit['payment']): Visit {
    const fu = followUpInfo(db, patient.id, doctorId, date)
    const qk = `${doctorId}|${date}`
    const queueNo = (queue.get(qk) ?? 0) + 1
    queue.set(qk, queueNo)
    const visit: Visit = {
      id: did('v'),
      patientId: patient.id,
      doctorId,
      queueNo,
      date,
      createdAt: iso(date, time),
      createdBy: pick(['u_rec1', 'u_rec2']),
      followUp: fu.free,
      price: fu.free ? 0 : db.settings.defaultConsultPrice,
      payment: forcePay ?? (fu.free ? 'free' : 'paid'),
      status,
      diagnoses: [],
    }
    if (forcePay === 'unpaid' && fu.free) {
      visit.payment = 'free'
    }
    db.visits.push(visit)
    return visit
  }

  function diag(icd: string): Diagnosis {
    const item = findIcd(icd)
    return { code: icd, text: item?.uz ?? icd, kind: 'main' }
  }

  function completeVisit(visit: Visit, c: Case, date: ISODate, startTime: string): void {
    visit.status = 'done'
    visit.startedAt = iso(date, startTime)
    const [h, m] = startTime.split(':').map(Number)
    visit.finishedAt = iso(date, hm(h, Math.min(59, m + int(10, 25))))
    visit.complaints = c.complaints
    visit.anamnesis = pick(ANAMNESIS)
    visit.examination = pick(EXAM)
    visit.vitals = {
      bp: `${int(105, 165)}/${int(65, 100)}`,
      pulse: int(62, 98),
      temp: round1(36.3 + rnd() * 1.4),
      weight: int(52, 104),
      height: int(152, 186),
      spo2: int(95, 99),
    }
    visit.diagnoses = [diag(c.icd)]
    visit.recommendations = pick(RECOMMEND)
    if (chance(0.5)) visit.nextVisitDate = addDays(date, 10)
  }

  function makeOrder(patient: Patient, serviceId: string, createdAt: string, by: ID, opts: Partial<Order> = {}): Order | undefined {
    const s = service(serviceId)
    if (!s) return undefined
    db.counters.order += 1
    const qty = opts.qty ?? (s.category === 'physio' ? int(5, 10) : s.category === 'massage' ? int(5, 10) : 1)
    const units = s.perUnit ? (opts.units ?? int(2, 5)) : undefined
    const order: Order = {
      id: did('o'),
      no: db.counters.order,
      patientId: patient.id,
      serviceId: s.id,
      category: s.category,
      title: { ...s.name },
      unitPrice: s.price,
      qty,
      units,
      total: s.price * (units ?? 1) * qty,
      createdAt,
      orderedBy: by,
      billing: 'prepaid',
      paid: true,
      status: 'queued',
      ...opts,
    }
    db.orders.push(order)
    return order
  }

  function executor(category: Order['category']): ID {
    if (category === 'lab' || category === 'ifa') return 'u_lab'
    if (category === 'uzi' || category === 'ekg') return 'u_uzi'
    return category === 'massage' ? 'u_massage' : 'u_physio'
  }

  function finishOrder(order: Order, patient: Patient, date: ISODate, time: string): void {
    order.status = 'done'
    order.executorId = executor(order.category)
    order.startedAt = iso(date, time)
    const [h, m] = time.split(':').map(Number)
    order.doneAt = iso(date, hm(Math.min(19, h + int(0, 2)), m))
    if (order.category === 'lab' || order.category === 'ifa') fillLab(db, order, patient, date)
    else if (order.category === 'uzi' || order.category === 'ekg') fillProtocol(db, order)
    else {
      order.sessions = Array.from({ length: order.qty }, (_, i) => ({
        at: iso(addDays(date, i), hm(int(9, 16), pick([0, 15, 30, 45]))),
        staffId: order.executorId!,
      }))
      order.doneAt = order.sessions[order.sessions.length - 1].at
    }
  }

  function payFor(patient: Patient, createdAt: string, visits: Visit[], orders: Order[]): void {
    const lines: PaymentLine[] = []
    for (const v of visits)
      if (v.payment === 'paid') {
        const doc = db.staff.find((s) => s.id === v.doctorId)
        lines.push({
          kind: 'visit',
          refId: v.id,
          title: { uz: `Vrach ko'rigi — ${doc?.fullName ?? ''}`, ru: `Приём врача — ${doc?.fullName ?? ''}` },
          amount: v.price,
        })
      }
    for (const o of orders)
      lines.push({ kind: 'order', refId: o.id, title: { uz: o.title.uz + orderQtySuffix(o, 'uz'), ru: o.title.ru + orderQtySuffix(o, 'ru') }, amount: o.total })
    if (!lines.length) return
    db.counters.payment += 1
    const payment: Payment = {
      id: did('pay'),
      no: db.counters.payment,
      patientId: patient.id,
      amount: lines.reduce((s, l) => s + l.amount, 0),
      method: chance(0.6) ? 'cash' : chance(0.8) ? 'card' : 'transfer',
      createdAt,
      cashierId: pick(['u_rec1', 'u_rec2']),
      lines,
    }
    db.payments.push(payment)
  }

  /** [exclude] — statsionarda bo'lgan bemorlar (bitta bemor ikki marta yotqizilmasin; topilmasa — cheklovsiz). */
  function patientFor(doctorId: ID, exclude?: Set<ID>): Patient {
    for (let tries = 0; ; tries++) {
      const p = pick(patients)
      if (doctorId === 'u_doc5' && p.sex !== 'F') continue
      if (doctorId === 'u_doc6' && p.sex !== 'M' && chance(0.8)) continue
      if (ageYears(p.birthDate) < 16 && doctorId !== 'u_doc1') continue
      if (exclude?.has(p.id) && tries < 500) continue
      return p
    }
  }

  /** Vrach qabuli + yo'llanmalar (o'tgan kun — hammasi bajarilgan). */
  function pastVisit(date: ISODate, slot: number): void {
    const doctorId = pick(DOCTORS)
    const patient = patientFor(doctorId)
    const c = pick(CASES[doctorId])
    const time = hm(8 + Math.floor(slot / 2), slot % 2 ? 30 : int(0, 20))
    const visit = makeVisit(patient, doctorId, date, time, 'waiting')
    completeVisit(visit, c, date, hm(8 + Math.floor(slot / 2), slot % 2 ? 40 : 25))
    payFor(patient, iso(date, time), [visit], [])
    const orders: Order[] = []
    if (chance(0.7)) {
      const ids = [...c.labs, ...(c.uzi ? [c.uzi] : []), ...(c.ekg ? ['ekg_full'] : [])]
      for (const sid of ids) {
        const o = makeOrder(patient, sid, visit.finishedAt!, doctorId, { visitId: visit.id })
        if (o) orders.push(o)
      }
    }
    if (c.physio && chance(0.5)) for (const sid of c.physio) {
      const o = makeOrder(patient, sid, visit.finishedAt!, doctorId, { visitId: visit.id })
      if (o) orders.push(o)
    }
    if (orders.length) payFor(patient, visit.finishedAt!, [], orders)
    for (const o of orders) finishOrder(o, patient, date, hm(int(9, 15), pick([0, 15, 30, 45])))
    // ambulator retsept
    const pool = RX_POOL[doctorId].filter((r) => r.route === 'oral')
    for (const tpl of pool.slice(0, int(1, Math.min(2, pool.length)))) {
      db.prescriptions.push({
        id: did('rx'),
        patientId: patient.id,
        doctorId,
        visitId: visit.id,
        createdAt: visit.finishedAt!,
        ...tpl,
        startDate: date,
        days: pick([5, 7, 10, 14]),
        status: 'active',
      })
    }
  }

  // ── o'tgan 30 kun (yakshanbadan tashqari) ──
  for (let d = 30; d >= 1; d--) {
    const date = addDays(today, -d)
    if (weekdayOf(date) === 0) continue
    const count = int(6, 11)
    for (let s = 0; s < count; s++) pastVisit(date, s)
  }

  // ── statsionar ──
  const occupied = new Set<string>()
  function takeBed(roomId: string): number {
    const room = db.rooms.find((r) => r.id === roomId)!
    for (let b = 1; b <= room.capacity; b++) if (!occupied.has(`${roomId}|${b}`)) return b
    return 1
  }

  const stayPatients = new Set<ID>()
  function makeStay(daysAgo: number, length: number | undefined, roomId: string, doctorId: ID): Stay {
    const admitDate = addDays(today, -daysAgo)
    const patient = patientFor(doctorId, stayPatients)
    stayPatients.add(patient.id)
    const c = pick(CASES[doctorId])
    const time = hm(int(9, 12), pick([0, 15, 30, 45]))
    const visit = makeVisit(patient, doctorId, admitDate, time, 'waiting')
    completeVisit(visit, c, admitDate, time)
    visit.recommendations = 'Statsionar davolash tavsiya etildi.'
    visit.nextVisitDate = undefined
    payFor(patient, iso(admitDate, time), [visit], [])
    const room = db.rooms.find((r) => r.id === roomId)!
    const type = db.roomTypes.find((t) => t.id === room.roomTypeId)
    const companion = !!type?.priceWithCompanion && chance(0.5)
    const bed = takeBed(roomId)
    db.counters.stay += 1
    const admittedAt = iso(admitDate, hm(Number(time.slice(0, 2)), 50))
    const dischargedAt = length !== undefined ? iso(addDays(admitDate, length), '11:00') : undefined
    if (!dischargedAt) occupied.add(`${roomId}|${bed}`)
    const stay: Stay = {
      id: did('s'),
      no: db.counters.stay,
      patientId: patient.id,
      doctorId,
      visitId: visit.id,
      admittedAt,
      dischargedAt,
      status: dischargedAt ? 'discharged' : 'active',
      dayCare: !!type?.dayCare,
      withCompanion: companion,
      emergency: chance(0.2),
      transport: chance(0.85) ? 'walking' : 'wheelchair',
      beds: [{ roomId, bed, from: admittedAt, to: dischargedAt, rate: roomRate(type, companion) }],
      admissionDiagnosis: [diag(c.icd)],
      diary: [],
      settled: false,
    }
    if (dischargedAt) {
      stay.finalDiagnosis = [diag(c.icd)]
      stay.outcome = pick(['recovered', 'improved', 'improved'] as const)
    }
    visit.stayId = stay.id
    db.stays.push(stay)

    // tayinlovlar
    const pool = [...RX_POOL[doctorId]]
    const n = Math.min(pool.length, int(3, 4))
    for (let i = 0; i < n; i++) {
      const tpl = pool.splice(Math.floor(rnd() * pool.length), 1)[0]
      const rx: Prescription = {
        id: did('rx'),
        patientId: patient.id,
        doctorId,
        visitId: visit.id,
        stayId: stay.id,
        createdAt: admittedAt,
        ...tpl,
        startDate: admitDate,
        days: tpl.route === 'drip' || tpl.drug.includes('Diklofenak') ? int(3, 5) : int(5, 10),
        status: dischargedAt ? 'stopped' : 'active',
        stoppedAt: dischargedAt,
      }
      db.prescriptions.push(rx)
    }

    // statsionar hisobidagi tahlillar va muolajalar
    const ids = [c.labs[0], ...(c.uzi ? [c.uzi] : []), ...(c.ekg ? ['ekg_full'] : []), ...(c.physio ?? [])]
    for (const sid of ids) {
      const o = makeOrder(patient, sid, iso(admitDate, hm(int(10, 13), 0)), doctorId, {
        stayId: stay.id,
        billing: 'stay',
        paid: !!dischargedAt,
        status: 'queued',
      })
      if (!o) continue
      const isCourse = o.category === 'physio' || o.category === 'massage'
      if (dischargedAt || daysAgo >= 1 || (!isCourse && chance(0.4))) {
        if (isCourse && !dischargedAt) {
          const done = Math.min(o.qty - 1, daysAgo)
          o.status = done > 0 ? 'in_progress' : 'queued'
          o.executorId = executor(o.category)
          o.sessions = Array.from({ length: done }, (_, i) => ({ at: iso(addDays(admitDate, i + 1), hm(int(9, 15), 0)), staffId: o.executorId! }))
          if (done > 0) o.startedAt = o.sessions[0].at
        } else finishOrder(o, patient, admitDate, hm(int(10, 15), 30))
      }
    }

    // kundalik
    const lastDay = dischargedAt ? length! : daysAgo
    for (let i = 1; i <= lastDay; i++) {
      if (i === lastDay && !dischargedAt && clinicParts(now).hh < 10) break
      stay.diary.push({
        id: did('d'),
        at: iso(addDays(admitDate, i), hm(9, int(0, 50))),
        doctorId,
        text: pick([
          `Ahvoli qoniqarli, shikoyatlari kamaygan. AQB ${int(110, 140)}/${int(70, 90)}, puls ${int(64, 86)}.`,
          `Ahvoli barqaror. Harorat ${round1(36.4 + rnd() * 0.6)} °C. Davolash davom ettirilmoqda.`,
          "Ijobiy dinamika kuzatilmoqda. Tayinlovlar o'zgarishsiz.",
          `Kechasi tinch uxlagan. AQB ${int(115, 135)}/${int(70, 85)}. Davolash davom etmoqda.`,
        ]),
      })
    }
    return stay
  }

  // chiqarilgan (hisob-kitob qilingan) bemorlar
  const discharged: Stay[] = []
  for (const [ago, len, room, doc] of [
    [24, 6, 'r_5', 'u_doc1'],
    [19, 7, 'r_11', 'u_doc2'],
    [15, 5, 'r_9', 'u_doc3'],
    [12, 8, 'r_2', 'u_doc4'],
    [9, 5, 'r_k1', 'u_doc2'],
    [7, 6, 'r_6', 'u_doc6'],
  ] as const)
    discharged.push(makeStay(ago, len, room, doc))

  // hozir yotganlar
  const active: [number, string, string][] = [
    [5, 'r_2', 'u_doc2'],
    [4, 'r_3', 'u_doc1'],
    [3, 'r_5', 'u_doc3'],
    [6, 'r_9', 'u_doc3'],
    [2, 'r_11', 'u_doc4'],
    [1, 'r_13', 'u_doc5'],
    [3, 'r_k1', 'u_doc2'],
    [1, 'r_k1', 'u_doc2'],
    [2, 'r_6', 'u_doc6'],
    [0, 'r_0', 'u_doc1'],
    [4, 'r_12', 'u_doc4'],
  ]
  for (const [ago, room, doc] of active) makeStay(ago, undefined, room, doc)

  // ── hamshira smenalari: kunduzgi 08–20, tungi 20–08 (navbat bilan) ──
  const shiftOf = new Map<string, ID>()
  for (let d = 26; d >= 0; d--) {
    const date = addDays(today, -d)
    const dayNurse = NURSES[(d * 2) % 4]
    const nightNurse = NURSES[(d * 2 + 1) % 4]
    shiftOf.set(`${date}|day`, dayNurse)
    shiftOf.set(`${date}|night`, nightNurse)
    const dayOpen = atTime(date, '07:55')
    const dayClose = atTime(date, '20:05')
    if (dayOpen < now) {
      const isCurrentDay = d === 0 && now < dayClose
      db.shifts.push({
        id: did('sh'),
        nurseId: d === 0 ? 'u_nurse2' : dayNurse,
        openedAt: dayOpen.toISOString(),
        closedAt: isCurrentDay ? undefined : dayClose.toISOString(),
      })
    }
    const nightOpen = atTime(date, '19:55')
    if (nightOpen < now && d > 0)
      db.shifts.push({ id: did('sh'), nurseId: nightNurse, openedAt: nightOpen.toISOString(), closedAt: atTime(addDays(date, 1), '08:05').toISOString() })
  }
  shiftOf.set(`${today}|day`, 'u_nurse2')

  function nurseAt(date: ISODate, time: string): ID {
    const h = Number(time.slice(0, 2))
    if (h >= 8 && h < 20) return shiftOf.get(`${date}|day`) ?? NURSES[0]
    const key = h < 8 ? `${addDays(date, -1)}|night` : `${date}|night`
    return shiftOf.get(key) ?? NURSES[1]
  }

  // ── vazifa belgilari (o'tgan vaqtlar) ──
  const firstDate = addDays(today, -26)
  for (let d = firstDate; d <= today; d = addDays(d, 1)) {
    for (const task of tasksForDate(db, d, now)) {
      const due = task.due.getTime()
      if (due > now.getTime() - 10 * 60_000) continue
      // bugun: bir nechtasi belgilanmagan qolsin (kechikkan)
      if (d === today && chance(0.15)) continue
      const roll = rnd()
      const status = roll < 0.94 ? 'done' : roll < 0.97 ? 'refused' : 'skipped'
      db.taskMarks.push({
        id: task.key,
        prescriptionId: task.rx.id,
        date: d,
        time: task.time,
        status,
        nurseId: nurseAt(d, task.time),
        at: new Date(due + int(0, 25) * 60_000).toISOString(),
        note:
          status === 'refused'
            ? 'Bemor rad etdi, vrachga xabar berildi'
            : status === 'skipped'
              ? "Dori tugagan — qarindoshi olib keladi"
              : undefined,
      })
    }
  }

  // ── chiqarilganlarning yakuniy hisob-kitobi ──
  for (const stay of discharged) {
    const bill = stayBill(db, stay)
    const lines: PaymentLine[] = bill.roomLines.map((l) => {
      const type = db.roomTypes.find((t) => t.id === l.roomTypeId)
      return {
        kind: 'room' as const,
        refId: stay.id,
        title: {
          uz: `${l.roomNumber}-palata (${type?.name.uz ?? ''}): ${l.days} kun × ${l.rate}`,
          ru: `Палата ${l.roomNumber} (${type?.name.ru ?? ''}): ${l.days} дн. × ${l.rate}`,
        },
        amount: l.amount,
      }
    })
    for (const g of bill.groups)
      for (const o of g.orders) {
        o.paid = true
        lines.push({ kind: 'order', refId: o.id, title: { uz: o.title.uz + orderQtySuffix(o, 'uz'), ru: o.title.ru + orderQtySuffix(o, 'ru') }, amount: o.total })
      }
    db.counters.payment += 1
    const payment: Payment = {
      id: did('pay'),
      no: db.counters.payment,
      patientId: stay.patientId,
      amount: bill.total,
      method: chance(0.5) ? 'cash' : 'card',
      createdAt: stay.dischargedAt!,
      cashierId: 'u_rec1',
      lines,
      stayId: stay.id,
    }
    db.payments.push(payment)
    stay.settled = true
    stay.paymentId = payment.id
  }

  // ── bugun ──
  const hour = Math.max(9, Math.min(17, clinicParts(now).hh))
  const todayPlan: { doctorId: ID; status: Visit['status']; pay?: Visit['payment'] }[] = [
    { doctorId: 'u_doc1', status: 'done' },
    { doctorId: 'u_doc2', status: 'done' },
    { doctorId: 'u_doc3', status: 'done' },
    { doctorId: 'u_doc1', status: 'in_progress' },
    { doctorId: 'u_doc1', status: 'waiting' },
    { doctorId: 'u_doc1', status: 'waiting' },
    { doctorId: 'u_doc2', status: 'waiting' },
    { doctorId: 'u_doc4', status: 'waiting' },
    { doctorId: 'u_doc5', status: 'waiting' },
    { doctorId: 'u_doc1', status: 'waiting', pay: 'unpaid' },
    { doctorId: 'u_doc3', status: 'waiting', pay: 'unpaid' },
  ]
  todayPlan.forEach((p, i) => {
    const patient = patientFor(p.doctorId)
    const time = hm(Math.min(hour, 8 + Math.floor(i / 2)), (i * 11) % 60)
    const visit = makeVisit(patient, p.doctorId, today, time, 'waiting', p.pay)
    if (visit.payment === 'paid') payFor(patient, iso(today, time), [visit], [])
    const c = pick(CASES[p.doctorId])
    if (p.status === 'done') {
      completeVisit(visit, c, today, time)
      // yo'llanmalar: biri tayyor, qolgani navbatda
      const ids = [...c.labs.slice(0, 2), ...(c.uzi ? [c.uzi] : []), ...(c.ekg ? ['ekg_full'] : [])]
      const orders = ids.map((sid) => makeOrder(patient, sid, visit.finishedAt!, p.doctorId, { visitId: visit.id })).filter((o) => !!o)
      payFor(patient, visit.finishedAt!, [], orders)
      if (orders[0]) finishOrder(orders[0], patient, today, time)
    } else if (p.status === 'in_progress') {
      visit.status = 'in_progress'
      visit.startedAt = iso(today, time)
      visit.complaints = c.complaints
    }
  })

  // kassada kutayotgan yo'llanmalar (to'lanmagan)
  for (const sid of ['lab_oak', 'uzi_thyroid']) {
    const patient = pick(patients)
    makeOrder(patient, sid, iso(today, hm(Math.min(hour, 10), 20)), 'u_rec1', { paid: false, status: 'unpaid' })
  }
  // qabulxonadan to'g'ridan-to'g'ri (vrachsiz) tahlil: to'langan, navbatda
  for (const sid of ['lab_glucose', 'ifa_vitd', 'ifa_tsh', 'ekg_basic']) {
    const patient = pick(patients)
    const o = makeOrder(patient, sid, iso(today, hm(Math.min(hour, 9), 40)), 'u_rec2')
    if (o) payFor(patient, o.createdAt, [], [o])
  }
  // ambulator fizio kurslari (davom etmoqda)
  for (const sid of ['ph_electrophoresis', 'massage', 'ph_laser']) {
    const patient = pick(patients)
    const start = addDays(today, -3)
    const o = makeOrder(patient, sid, iso(start, '10:00'), 'u_doc2', { qty: 10 })
    if (!o) continue
    payFor(patient, o.createdAt, [], [o])
    o.status = 'in_progress'
    o.executorId = executor(o.category)
    o.sessions = [0, 1, 2].map((i) => ({ at: iso(addDays(start, i), '10:30'), staffId: o.executorId! }))
    o.startedAt = o.sessions[0].at
  }

  // ── o'tgan oy oyligi: yopilgan va to'langan (joriy oy — jonli hisob) ──
  const prevMonth = monthOf(addDays(`${monthOf(today)}-01`, -1))
  for (const row of payrollMonth(db, prevMonth)) {
    db.payrolls.push({
      id: did('pr'),
      month: prevMonth,
      staffId: row.staffId,
      percent: row.percent,
      referralPercents: row.referralPercents,
      base: row.base,
      amount: row.amount,
      parts: row.parts,
      closedAt: iso(`${monthOf(today)}-01`, '10:00'),
      closedBy: 'u_admin',
      paidAt: iso(`${monthOf(today)}-03`, '16:00'),
      paidBy: 'u_admin',
    })
  }
}
