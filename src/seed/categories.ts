import type { ServiceCategoryDef } from '../domain/types'

/** Admin qo'shadigan xizmat toifalari — boshlang'ich ro'yxat (admin keyin Preyskurant → "Toifa qo'shish"). */
export const DEFAULT_CATEGORIES: ServiceCategoryDef[] = [
  { id: 'cat_nurse', name: { uz: 'Hamshira xizmatlari', ru: 'Услуги медсестры' }, executor: 'nurse', course: false, active: true, sort: 1 },
]
