import type { ClinicSettings, Floor, Room, RoomType, Service, ServiceCategory, Staff } from '../domain/types'
import type { LText } from '../domain/i18n'

/**
 * Boshlang'ich katalog — XORAZM VITA MED preyskurantlari (Desktop\Med rasmlari, 2025–2026).
 * "taxminiy" deb belgilangan narxlar preyskurant rasmlarida yo'q (blankalarda uchragan tahlillar) — admin
 * Preyskurant bo'limida to'g'rilaydi.
 */

export const SETTINGS: ClinicSettings = {
  name: 'XORAZM VITA MED',
  legalName: '«XORAZM VITA MED» xususiy klinikasi',
  address: "Urganch tumani, G'alaba qishlog'i, 171-kvartal",
  phone: '+998 95 602 03 07',
  chiefDoctor: 'A.K. Sultanova',
  freeFollowUpDays: 10,
  defaultConsultPrice: 150_000,
  defaultSharePercent: 20,
  defaultReferralPercent: 10,
  massageUnitPrice: 12_000,
  massageMinutes: [
    { units: 1, minutes: 8 },
    { units: 2, minutes: 14 },
    { units: 3, minutes: 21 },
    { units: 4, minutes: 28 },
    { units: 5, minutes: 35 },
    { units: 6, minutes: 40 },
    { units: 7, minutes: 45 },
    { units: 10, minutes: 60 },
  ],
}

// ─────────────────────────── xodimlar (demo; parol hammasida 1234 — seed.service.ts da xeshlanadi) ───────────────────────────

const CREATED = '2026-01-05T08:00:00.000Z'

function staff(
  id: string,
  fullName: string,
  role: Staff['role'],
  login: string,
  phone: string,
  extra: Partial<Staff> = {},
): Staff {
  return { id, fullName, role, login, phone, active: true, createdAt: CREATED, ...extra }
}

const sp = (uz: string, ru: string): LText => ({ uz, ru })

export const STAFF: Staff[] = [
  staff('u_admin', 'Rahimova Dilfuza Anvarovna', 'admin', 'admin', '+998901110001', { specialty: sp('Bosh vrach', 'Главный врач') }),
  staff('u_rec1', 'Yusupova Malika Odilovna', 'reception', 'qabul', '+998901110002'),
  staff('u_rec2', 'Davletova Nigora Bahodirovna', 'reception', 'qabul2', '+998901110003'),
  staff('u_doc1', 'Karimov Bahodir Akmalovich', 'doctor', 'terapevt', '+998901110011', {
    specialty: sp('Terapevt', 'Терапевт'),
    cabinet: '101',
    consultPrice: 150_000,
  }),
  staff('u_doc2', 'Saidova Nodira Rustamovna', 'doctor', 'nevrolog', '+998901110012', {
    specialty: sp('Nevrolog', 'Невролог'),
    cabinet: '102',
    consultPrice: 150_000,
  }),
  staff('u_doc3', 'Qodirov Jasur Olimovich', 'doctor', 'kardiolog', '+998901110013', {
    specialty: sp('Kardiolog', 'Кардиолог'),
    cabinet: '103',
    consultPrice: 150_000,
    sharePercent: 25,
  }),
  staff('u_doc4', 'Ergasheva Gulnora Bahromovna', 'doctor', 'endokrinolog', '+998901110014', {
    specialty: sp('Endokrinolog', 'Эндокринолог'),
    cabinet: '104',
    consultPrice: 150_000,
  }),
  staff('u_doc5', 'Matyoqubova Zulfiya Karimovna', 'doctor', 'ginekolog', '+998901110015', {
    specialty: sp('Akusher-ginekolog', 'Акушер-гинеколог'),
    cabinet: '105',
    consultPrice: 150_000,
  }),
  staff('u_doc6', 'Otaboyev Sardor Ilhomovich', 'doctor', 'urolog', '+998901110016', {
    specialty: sp('Urolog', 'Уролог'),
    cabinet: '106',
    consultPrice: 150_000,
  }),
  staff('u_nurse1', 'Xudoyberganova Feruza Rashidovna', 'nurse', 'hamshira1', '+998901110021'),
  staff('u_nurse2', 'Sapayeva Dilnoza Komilovna', 'nurse', 'hamshira2', '+998901110022'),
  staff('u_nurse3', 'Bekchanova Shahnoza Erkinovna', 'nurse', 'hamshira3', '+998901110023'),
  staff('u_nurse4', 'Jumaniyozova Mohira Alisherovna', 'nurse', 'hamshira4', '+998901110024'),
  staff('u_headnurse', 'Ruzmetova Gulbahor Saparbayevna', 'head_nurse', 'katta', '+998901110020'),
  staff('u_lab', 'Allayorova Nilufar Shavkatovna', 'lab', 'lab', '+998901110031', { specialty: sp('Laborant', 'Лаборант'), cabinet: '110' }),
  staff('u_uzi', "Rajabov Ulug'bek Toirovich", 'diagnostics', 'uzi', '+998901110041', {
    specialty: sp('UZI va funksional diagnostika shifokori', 'Врач УЗИ и функциональной диагностики'),
    cabinet: '108',
    sharePercent: 30,
  }),
  staff('u_physio', 'Masharipova Sevara Ikromovna', 'physio', 'fizio', '+998901110051', {
    specialty: sp('Fizioterapevt', 'Физиотерапевт'),
    cabinet: '112',
  }),
  staff('u_massage', 'Sobirov Anvar Rustamovich', 'physio', 'massaj', '+998901110052', {
    specialty: sp('Massajchi', 'Массажист'),
    cabinet: '113',
  }),
]

// ─────────────────────────── xizmatlar ───────────────────────────

let sort = 0
function svc(category: ServiceCategory, id: string, name: LText, price: number, extra: Partial<Service> = {}): Service {
  sort += 10
  return { id, category, name, price, active: true, sort, ...extra }
}

const G_CLINIC: LText = { uz: 'Umumiy klinik tahlillar', ru: 'Общеклинические анализы' }
const G_BIO: LText = { uz: 'Qonning biokimyoviy tahlillari', ru: 'Биохимические анализы крови' }
const G_SERO: LText = { uz: 'Serologiya va immunogematologiya', ru: 'Серология и иммуногематология' }
const G_HORM: LText = { uz: 'Gormonlar va vitaminlar', ru: 'Гормоны и витамины' }
const G_INF: LText = { uz: 'Infeksiyalar', ru: 'Инфекции' }

const lab = (id: string, uz: string, ru: string, price: number, group: LText, labTestId = id.replace(/^lab_/, '')) =>
  svc('lab', id, { uz, ru }, price, { group, labTestId })
const ifa = (id: string, uz: string, ru: string, price: number, group: LText, labTestId = id.replace(/^ifa_/, '')) =>
  svc('ifa', id, { uz, ru }, price, { group, labTestId })
const uzi = (id: string, uz: string, ru: string, price: number, protocolIds: string[]) => svc('uzi', id, { uz, ru }, price, { protocolIds })
const physio = (id: string, uz: string, ru: string) => svc('physio', id, { uz, ru }, 45_000)

export const SERVICES: Service[] = [
  // Laboratoriya bo'limi (01.11.2026)
  lab('lab_oak', 'Qonning umumiy tahlili', 'Общий анализ крови', 60_000, G_CLINIC),
  lab('lab_hgb', 'Gemoglobin', 'Гемоглобин', 30_000, G_CLINIC),
  lab('lab_wbc', 'Leykotsitlar', 'Лейкоциты', 30_000, G_CLINIC),
  lab('lab_esr', 'EChT', 'СОЭ', 30_000, G_CLINIC),
  lab('lab_coag_time', 'Qonning ivuvchanligini aniqlash', 'Время свёртывания крови', 30_000, G_CLINIC),
  lab('lab_blood_smear', 'Qonning yoyma tahlili', 'Мазок крови (лейкоформула)', 100_000, G_CLINIC),
  lab('lab_oam', 'Siydikning umumiy tahlili', 'Общий анализ мочи', 60_000, G_CLINIC),
  lab('lab_urine_bili', 'Siydikda bilirubin', 'Билирубин в моче', 30_000, G_CLINIC),
  lab('lab_urine_protein', 'Siydikda oqsil', 'Белок в моче', 30_000, G_CLINIC),
  lab('lab_urine_glucose', 'Siydikda qand', 'Глюкоза в моче', 30_000, G_CLINIC),
  lab('lab_stool_helminth', 'Axlatni gijjaga tekshirish', 'Кал на яйца гельминтов', 50_000, G_CLINIC),
  lab('lab_pti', 'PTI (protrombin indeksi)', 'ПТИ (протромбиновый индекс)', 40_000, G_BIO),
  lab('lab_bilirubin', 'Bilirubin', 'Билирубин', 60_000, G_BIO),
  lab('lab_alt', 'ALT', 'АЛТ', 40_000, G_BIO),
  lab('lab_ast', 'AST', 'АСТ', 40_000, G_BIO),
  lab('lab_creatinine', 'Kreatinin', 'Креатинин', 40_000, G_BIO),
  lab('lab_glucose', 'Qand (glyukoza)', 'Глюкоза', 40_000, G_BIO),
  lab('lab_total_protein', 'Umumiy oqsil', 'Общий белок', 40_000, G_BIO),
  lab('lab_urea', 'Mochevina', 'Мочевина', 40_000, G_BIO),
  lab('lab_cholesterol', 'Umumiy xolesterin', 'Общий холестерин', 40_000, G_BIO),
  lab('lab_rf', 'Revma faktor', 'Ревматоидный фактор', 50_000, G_BIO),
  lab('lab_formol', 'Formol sinamasi', 'Формоловая проба', 40_000, G_BIO),
  lab('lab_crp', 'S-reaktiv oqsil', 'С-реактивный белок', 80_000, G_BIO),
  lab('lab_diastase', 'Diastaza', 'Диастаза', 50_000, G_BIO),
  lab('lab_calcium', 'Kalsiy', 'Кальций', 50_000, G_BIO),
  lab('lab_potassium', 'Kaliy', 'Калий', 50_000, G_BIO),
  lab('lab_sodium', 'Natriy', 'Натрий', 50_000, G_BIO),
  lab('lab_magnesium', 'Magniy', 'Магний', 50_000, G_BIO),
  lab('lab_uric_acid', 'Siydik kislotasi', 'Мочевая кислота', 50_000, G_BIO),
  lab('lab_alp', 'Ishqoriy fosfataza', 'Щелочная фосфатаза', 50_000, G_BIO),
  // taxminiy narxlar (blankalarda bor, preyskurant rasmida yo'q)
  lab('lab_lipid', 'Lipid spektri', 'Липидный спектр', 120_000, G_BIO),
  lab('lab_hba1c', 'Glikirlangan gemoglobin (HbA1c)', 'Гликированный гемоглобин (HbA1c)', 120_000, G_BIO),
  lab('lab_iron', 'Temir (zardobda)', 'Железо сыворотки', 50_000, G_BIO),
  lab('lab_ggt', 'GGT (gamma-glutamiltransferaza)', 'ГГТ (гамма-глутамилтрансфераза)', 50_000, G_BIO),
  lab('lab_amylase', 'Alfa-amilaza', 'Альфа-амилаза', 50_000, G_BIO),
  lab('lab_aslo', 'ASLO (antistreptolizin-O)', 'АСЛО (антистрептолизин-О)', 60_000, G_BIO),
  lab('lab_coagulogram', 'Koagulogramma', 'Коагулограмма', 120_000, G_BIO),
  lab('lab_rw', 'Vasserman reaksiyasi (RW)', 'Реакция Вассермана (RW)', 50_000, G_SERO),
  lab('lab_brucella', 'Brutsellyoz (Rayt-Xeddelson)', 'Бруцеллёз (Райт-Хеддельсон)', 60_000, G_SERO),
  lab('lab_blood_group', 'Qon guruhi va rezus omil', 'Группа крови и резус-фактор', 40_000, G_SERO),

  // IFA tahlili (01.11.2026)
  ifa('ifa_tsh', 'TTG (tireotrop gormon)', 'ТТГ (тиреотропный гормон)', 100_000, G_HORM),
  ifa('ifa_t3', 'T3 (triyodtironin)', 'Т3 (трийодтиронин)', 100_000, G_HORM),
  ifa('ifa_t4', 'T4 (tiroksin)', 'Т4 (тироксин)', 100_000, G_HORM),
  ifa('ifa_hbsag', 'HBsAg (gepatit B)', 'HBsAg (гепатит B)', 90_000, G_INF),
  ifa('ifa_anti_hcv', 'Anti-HCV (gepatit C)', 'Anti-HCV (гепатит C)', 90_000, G_INF),
  // taxminiy narxlar
  ifa('ifa_t3_free', 'T3 erkin', 'Т3 свободный', 100_000, G_HORM),
  ifa('ifa_t4_free', 'T4 erkin', 'Т4 свободный', 100_000, G_HORM),
  ifa('ifa_anti_tpo', 'AT-TPO (tireoperoksidazaga antitana)', 'АТ-ТПО', 120_000, G_HORM),
  ifa('ifa_insulin', 'Insulin', 'Инсулин', 120_000, G_HORM),
  ifa('ifa_testosterone', 'Testosteron', 'Тестостерон', 120_000, G_HORM),
  ifa('ifa_cortisol', 'Kortizol', 'Кортизол', 120_000, G_HORM),
  ifa('ifa_prolactin', 'Prolaktin', 'Пролактин', 120_000, G_HORM),
  ifa('ifa_lh', 'LG (lyuteinlovchi gormon)', 'ЛГ (лютеинизирующий гормон)', 120_000, G_HORM),
  ifa('ifa_fsh', 'FSG (follikulostimullovchi gormon)', 'ФСГ (фолликулостимулирующий гормон)', 120_000, G_HORM),
  ifa('ifa_pth', 'Paratgormon', 'Паратгормон', 150_000, G_HORM),
  ifa('ifa_vitd', 'Vitamin D (25-OH)', 'Витамин D (25-OH)', 150_000, G_HORM),
  ifa('ifa_b12', 'Vitamin B12', 'Витамин B12', 150_000, G_HORM),
  ifa('ifa_troponin', 'Troponin I', 'Тропонин I', 120_000, G_HORM),

  // UTT va EKG (01.11.2026)
  uzi('uzi_liver_complex', "Jigar, o't pufagi, oshqozon osti bezi (kompleks)", 'Печень, желчный пузырь, поджелудочная железа (комплекс)', 60_000, [
    'liver_gb',
    'pancreas',
  ]),
  uzi('uzi_liver_kidneys', "Jigar, o't pufagi, oshqozon osti bezi + buyraklar", 'Печень, желчный пузырь, поджелудочная + почки', 90_000, [
    'liver_gb',
    'pancreas',
    'kidneys',
  ]),
  uzi('uzi_pelvic_bladder', 'Bachadon va bachadon ortiqlari + siydik pufagi', 'Матка и придатки + мочевой пузырь', 60_000, ['pelvic', 'bladder']),
  uzi('uzi_kidneys_pelvic', 'Buyraklar + bachadon va ortiqlari + siydik pufagi', 'Почки + матка и придатки + мочевой пузырь', 80_000, [
    'kidneys',
    'pelvic',
    'bladder',
  ]),
  uzi('uzi_pancreas', 'Oshqozon osti bezi', 'Поджелудочная железа', 50_000, ['pancreas']),
  uzi('uzi_kidneys', 'Buyraklar', 'Почки', 50_000, ['kidneys']),
  uzi('uzi_prostate_bladder', 'Prostata bezi + siydik pufagi', 'Предстательная железа + мочевой пузырь', 50_000, ['prostate', 'bladder']),
  uzi('uzi_kidneys_prostate', 'Buyraklar + prostata bezi + siydik pufagi', 'Почки + предстательная железа + мочевой пузырь', 80_000, [
    'kidneys',
    'prostate',
    'bladder',
  ]),
  uzi('uzi_spleen', 'Taloq', 'Селезёнка', 40_000, ['spleen']),
  uzi('uzi_thyroid', 'Qalqonsimon bez', 'Щитовидная железа', 50_000, ['thyroid']),
  uzi('uzi_breast', "Ko'krak bezlari", 'Молочные железы', 60_000, ['breast']),
  uzi('uzi_knee', "Tizza bo'g'imlari", 'Коленные суставы', 50_000, ['knee']),
  uzi('uzi_soft_tissue', "Yumshoq to'qimalar", 'Мягкие ткани', 40_000, ['soft_tissue']),
  uzi(
    'uzi_general',
    "Umumiy (ovqat hazm qilish, siydik ajratish tizimi, jinsiy a'zolar)",
    'Комплексное (ЖКТ, мочевыделительная система, половые органы)',
    180_000,
    // jinsiy a'zolar bemorning jinsiga qarab: erkakda prostata, ayolda kichik chanoq (frontend: orderTemplates)
    ['liver_gb', 'pancreas', 'spleen', 'kidneys', 'bladder', 'prostate', 'pelvic'],
  ),
  svc('ekg', 'ekg_full', { uz: 'EKG (tahlili bilan)', ru: 'ЭКГ (с расшифровкой)' }, 80_000, { protocolIds: ['ekg'] }),
  svc('ekg', 'ekg_basic', { uz: 'EKG (tahlilsiz)', ru: 'ЭКГ (без расшифровки)' }, 50_000, { protocolIds: ['ekg'] }),

  // Fizioterapiya muolajalari (01.01.2026) — 1 seans narxi
  physio('ph_electrophoresis', 'Elektroforez', 'Электрофорез'),
  physio('ph_uhf', 'UVCh terapiya', 'УВЧ-терапия'),
  physio('ph_diadynamic', 'Diadinamoterapiya', 'Диадинамотерапия'),
  physio('ph_inhalation', 'Ingalyatsiya', 'Ингаляция'),
  physio('ph_quartz', 'Kvars', 'Кварц (УФО)'),
  physio('ph_sollux', 'Sollyuks bilan davolash', 'Соллюкс'),
  physio('ph_paraffin', 'Parafin-ozokerit bilan davolash', 'Парафино-озокеритотерапия'),
  physio('ph_amplipulse', 'Amplipuls bilan davolash', 'Амплипульстерапия'),
  physio('ph_traction', "Umurtqa pog'onasini mexanik tortib davolash", 'Механическое вытяжение позвоночника'),
  physio('ph_laser', 'Lazeroterapiya', 'Лазеротерапия'),
  physio('ph_darsonval', 'Darsonvalizatsiya', 'Дарсонвализация'),
  physio('ph_galvan', 'Galvanizatsiya', 'Гальванизация'),
  physio('ph_estim', 'Elektrostimulyatsiya', 'Электростимуляция'),
  physio('ph_ultrasound', 'UZT (ultratovush terapiya)', 'УЗТ (ультразвуковая терапия)'),
  physio('ph_tsinda', 'Tsinda', 'Цзинда'),
  physio('ph_light_bath', "Yorug'lik vannasi", 'Световая ванна'),
  physio('ph_irt', 'IRT (igna bilan davolash)', 'ИРТ (иглорефлексотерапия)'),

  // Massaj (02.01.2025): 1 birlik = 8 daqiqa = 12 000
  svc('massage', 'massage', { uz: 'Massaj', ru: 'Массаж' }, 12_000, { perUnit: true }),
]

// ─────────────────────────── palatalar ───────────────────────────

export const ROOM_TYPES: RoomType[] = [
  { id: 'rt_day', name: { uz: 'Kunduzgi statsionar', ru: 'Дневной стационар' }, pricePerDay: 100_000, dayCare: true },
  { id: 'rt_std2', name: { uz: 'Ikki kishilik bir xonali palata', ru: 'Двухместная однокомнатная палата' }, pricePerDay: 160_000 },
  { id: 'rt_semi', name: { uz: 'Ikki kishilik ikki xonali yarim lyuks', ru: 'Двухместный двухкомнатный полулюкс' }, pricePerDay: 250_000 },
  {
    id: 'rt_vip2',
    name: { uz: 'Ikki kishilik VIP palata', ru: 'Двухместная VIP-палата' },
    pricePerDay: 400_000,
    priceWithCompanion: 500_000,
  },
  {
    id: 'rt_lux2r',
    name: { uz: 'Bir kishilik ikki xonali lyuks', ru: 'Одноместный двухкомнатный люкс' },
    pricePerDay: 400_000,
    priceWithCompanion: 500_000,
  },
  { id: 'rt_lux1', name: { uz: 'Bir kishilik bir xonali lyuks', ru: 'Одноместный однокомнатный люкс' }, pricePerDay: 300_000 },
  {
    id: 'rt_vip1',
    name: { uz: 'Bir kishilik VIP palata', ru: 'Одноместная VIP-палата' },
    pricePerDay: 400_000,
    priceWithCompanion: 500_000,
  },
]

export const FLOORS: Floor[] = [
  { id: 'f1', number: 1, name: { uz: '1-qavat', ru: '1-й этаж' } },
  { id: 'f2', number: 2, name: { uz: '2-qavat', ru: '2-й этаж' } },
  { id: 'f3', number: 3, name: { uz: '3-qavat', ru: '3-й этаж' } },
]

const room = (floorId: string, number: string, roomTypeId: string, capacity: number, note?: string): Room => ({
  id: `r_${number.replace(/\W/g, '').toLowerCase()}`,
  floorId,
  number,
  roomTypeId,
  capacity,
  note,
  active: true,
})

export const ROOMS: Room[] = [
  room('f1', '0', 'rt_vip1', 1),
  room('f1', '1', 'rt_lux1', 1),
  room('f1', '2', 'rt_std2', 2),
  room('f1', '3', 'rt_std2', 2),
  room('f1', '4', 'rt_std2', 2),
  room('f1', 'K-1', 'rt_day', 6, 'Kunduzgi statsionar zali'),
  room('f2', '5', 'rt_std2', 2),
  room('f2', '6', 'rt_std2', 2),
  room('f2', '7', 'rt_std2', 2),
  room('f2', '8', 'rt_std2', 2),
  room('f2', '9', 'rt_vip2', 2),
  room('f2', '10', 'rt_std2', 2),
  room('f3', '11', 'rt_semi', 2),
  room('f3', '12', 'rt_semi', 2),
  room('f3', '13', 'rt_lux2r', 1),
  room('f3', '14', 'rt_lux2r', 1),
  room('f3', '15', 'rt_semi', 2),
]
