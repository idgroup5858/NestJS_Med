import type { Db, LText, Role, Specialty } from '../domain/types'

/**
 * Mutaxassisliklar — boshlang'ich ro'yxat. SEED_KEY xeshiga KIRMAYDI: bu yerga qo'shish brauzerdagi bazani
 * qayta yaratmaydi — `ensureSpecialties` mavjud bazaga yetishmaganini qo'shadi.
 */
const sp = (id: string, uz: string, ru: string, roles: Role[]): Specialty => ({ id: `sp_${id}`, name: { uz, ru }, roles, active: true })

export const SPECIALTIES: Specialty[] = [
  sp('terapevt', 'Terapevt', 'Терапевт', ['doctor']),
  sp('kardiolog', 'Kardiolog', 'Кардиолог', ['doctor']),
  sp('nevrolog', 'Nevrolog', 'Невролог', ['doctor']),
  sp('endokrinolog', 'Endokrinolog', 'Эндокринолог', ['doctor']),
  sp('ginekolog', 'Akusher-ginekolog', 'Акушер-гинеколог', ['doctor']),
  sp('urolog', 'Urolog', 'Уролог', ['doctor']),
  sp('gastro', 'Gastroenterolog', 'Гастроэнтеролог', ['doctor']),
  sp('pediatr', 'Pediatr', 'Педиатр', ['doctor']),
  sp('xirurg', 'Xirurg', 'Хирург', ['doctor']),
  sp('lor', 'LOR (otorinolaringolog)', 'ЛОР (оториноларинголог)', ['doctor']),
  sp('oftalmolog', 'Oftalmolog', 'Офтальмолог', ['doctor']),
  sp('dermatolog', 'Dermatolog', 'Дерматолог', ['doctor']),
  sp('travmatolog', 'Travmatolog-ortoped', 'Травматолог-ортопед', ['doctor']),
  sp('revmatolog', 'Revmatolog', 'Ревматолог', ['doctor']),
  sp('pulmonolog', 'Pulmonolog', 'Пульмонолог', ['doctor']),
  sp('nefrolog', 'Nefrolog', 'Нефролог', ['doctor']),
  sp('uzi', 'UZI va funksional diagnostika shifokori', 'Врач УЗИ и функциональной диагностики', ['diagnostics']),
  sp('fizio', 'Fizioterapevt', 'Физиотерапевт', ['physio']),
  sp('massaj', 'Massajchi', 'Массажист', ['physio']),
  sp('laborant', 'Laborant', 'Лаборант', ['lab']),
  sp('vrach_laborant', 'Vrach-laborant', 'Врач-лаборант', ['lab']),
  sp('bosh_vrach', 'Bosh vrach', 'Главный врач', ['admin']),
]

const key = (t: string | undefined) => (t ?? '').trim().toLowerCase()

/** Xodim yozuvidagi nomga mos mutaxassislik (o'zbekcha yoki ruscha nomi bo'yicha). */
function match(list: Specialty[], name: LText): Specialty | undefined {
  return list.find((s) => (key(name.uz) && key(s.name.uz) === key(name.uz)) || (key(name.ru) && key(s.name.ru) === key(name.ru)))
}

/**
 * Eski bazani yangi tuzilishga o'tkazish (va seed'da bog'lash): ro'yxat yo'q bo'lsa — boshlang'ich ro'yxat;
 * qo'lda yozilgan mutaxassisliklar ro'yxatdagisiga bog'lanadi, mos kelmasa — ro'yxatga yangi bo'lib qo'shiladi.
 * O'zgarish bo'lsa — true.
 */
export function ensureSpecialties(db: Db): boolean {
  let changed = false
  if (!Array.isArray(db.specialties)) {
    db.specialties = structuredClone(SPECIALTIES)
    changed = true
  }
  let n = 0
  for (const s of db.staff) {
    if (!s.specialty || (s.specialtyId && db.specialties.some((x) => x.id === s.specialtyId))) continue
    let spec = match(db.specialties, s.specialty)
    if (!spec) {
      spec = { id: `sp_m${Date.now().toString(36)}${(n++).toString(36)}`, name: { uz: s.specialty.uz || s.specialty.ru, ru: s.specialty.ru || s.specialty.uz }, roles: [s.role], active: true }
      db.specialties.push(spec)
    } else if (!spec.roles.includes(s.role)) spec.roles.push(s.role)
    s.specialtyId = spec.id
    s.specialty = { ...spec.name }
    changed = true
  }
  return changed
}
