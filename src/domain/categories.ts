// AVTOMATIK NUSXA — ReactJS_Med/src/domain/categories.ts. O'sha yerda o'zgartiring, keyin: npm run sync:domain
import type { BuiltinCategory, Db, ID, Role, ServiceCategory, ServiceCategoryDef } from './types'

/**
 * Xizmat toifalari:
 *   - o'rnatilganlar (kodda) — o'z sahifalari bor: laboratoriya, UZI/EKG, fizioterapiya/massaj;
 *   - admin qo'shganlari (`db.categories`, masalan "Hamshira xizmatlari") — "Xizmatlar navbati" sahifasida
 *     `executor` rolidagi xodim "Bajarildi" (kursda — seans) deb belgilaydi.
 * Tartib: o'rnatilganlar, keyin qo'shilganlar (`sort` bo'yicha).
 */

export const BUILTIN_CATEGORIES: BuiltinCategory[] = ['lab', 'ifa', 'uzi', 'ekg', 'physio', 'massage']

const BUILTIN_EXECUTOR: Record<BuiltinCategory, Role> = {
  lab: 'lab',
  ifa: 'lab',
  uzi: 'diagnostics',
  ekg: 'diagnostics',
  physio: 'physio',
  massage: 'physio',
}

/** Qo'shilgan toifani bajarishi mumkin bo'lgan rollar (tanlash ro'yxati shu tartibda). */
export const CATEGORY_EXECUTOR_ROLES: Role[] = ['nurse', 'doctor', 'physio', 'lab', 'diagnostics']

export function isBuiltinCategory(c: ServiceCategory): c is BuiltinCategory {
  return (BUILTIN_CATEGORIES as string[]).includes(c)
}

type CatDb = Pick<Db, 'categories'>

/** Admin qo'shgan toifalar (`sort` bo'yicha). */
export function customCategories(db: CatDb, activeOnly = false): ServiceCategoryDef[] {
  return (db.categories ?? []).filter((c) => !activeOnly || c.active).sort((a, b) => a.sort - b.sort)
}

/** Barcha toifalar tartibda. `activeOnly` — nofaol qo'shilgan toifalarsiz (o'rnatilganlar doim bor). */
export function categoryOrder(db: CatDb, activeOnly = false): ServiceCategory[] {
  return [...BUILTIN_CATEGORIES, ...customCategories(db, activeOnly).map((c) => c.id)]
}

export function findCategory(db: CatDb, id: ID): ServiceCategoryDef | undefined {
  return (db.categories ?? []).find((c) => c.id === id)
}

/** Toifani kim bajaradi. */
export function categoryExecutor(db: CatDb, c: ServiceCategory): Role | undefined {
  return isBuiltinCategory(c) ? BUILTIN_EXECUTOR[c] : findCategory(db, c)?.executor
}

/** Rol ko'radigan buyurtma toifalari. */
export function categoriesForRole(db: CatDb, role: Role): ServiceCategory[] {
  return categoryOrder(db).filter((c) => categoryExecutor(db, c) === role)
}

/** Seanslar kursimi (fizio, massaj yoki kurs deb belgilangan qo'shilgan toifa). */
export function isCourseCategory(db: CatDb, c: ServiceCategory): boolean {
  return c === 'physio' || c === 'massage' || !!findCategory(db, c)?.course
}

/**
 * "Xizmatlar navbati" sahifasidagi toifalar: rolga biriktirilgan qo'shilgan toifalar (admin — hammasi).
 * Nofaol toifa ham chiqadi, agar navbatda bajarilmagan yo'llanmasi qolgan bo'lsa.
 */
export function queueCategories(db: Pick<Db, 'categories' | 'orders'>, role: Role): ServiceCategoryDef[] {
  return customCategories(db).filter(
    (c) =>
      (role === 'admin' || c.executor === role) &&
      (c.active || db.orders.some((o) => o.category === c.id && (o.status === 'queued' || o.status === 'in_progress'))),
  )
}

// ─────────────────────────── yorliq uchun ro'yxat ───────────────────────────
// `categoryLabel(tr, c)` ko'p joyda (chop etish sahifalari ham) bazasiz chaqiriladi — qo'shilgan toifa nomi
// shu ro'yxatdan olinadi. `data/db` baza yuklanganda va har o'zgarishda yangilaydi.

let registered: ServiceCategoryDef[] = []

export function registerCategories(list: ServiceCategoryDef[] | undefined): void {
  registered = list ?? []
}

export function registeredCategory(id: ServiceCategory): ServiceCategoryDef | undefined {
  return registered.find((c) => c.id === id)
}
