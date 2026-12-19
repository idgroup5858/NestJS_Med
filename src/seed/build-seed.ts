import type { Db } from '../domain/types';
import { FLOORS, ROOM_TYPES, ROOMS, SERVICES, SETTINGS, STAFF } from './catalog';
import { DEFAULT_CATEGORIES } from './categories';
import { buildDemo } from './demo';
import { LAB_TESTS } from './labTests';
import { PROTOCOLS } from './protocols';
import { ensureSpecialties, SPECIALTIES } from './specialties';

/** Demo xodimlarning paroli (hammasida bir xil — kirish sahifasida yozilgan). */
export const DEMO_PASSWORD = '1234';

/** Demo o'chiq bo'lsa yaratiladigan yagona xodim (paroli — `.env: ADMIN_PASSWORD`). */
export const FIRST_ADMIN_ID = 'u_admin';

/**
 * Katalog (XORAZM VITA MED preyskuranti, palatalar, tahlil va UZI shablonlari) va:
 *   - `demo` — demo xodimlar va ma'lumotlar: oxirgi 30 kun qabullari, to'lovlar, natijalar, statsionar, hamshira
 *     belgilari, bugungi navbat va kassa (sanalar ishga tushirilgan kundan orqaga hisoblanadi);
 *   - aks holda — faqat bitta administrator (`admin`), qolgan xodimlarni u o'zi qo'shadi.
 */
export function buildSeed(tag: string, demo = true): Db {
  const staff = structuredClone(STAFF);
  const db: Db = {
    seed: tag,
    settings: structuredClone(SETTINGS),
    staff: demo ? staff : staff.filter((s) => s.id === FIRST_ADMIN_ID),
    specialties: structuredClone(SPECIALTIES),
    categories: structuredClone(DEFAULT_CATEGORIES),
    services: structuredClone(SERVICES),
    labTests: structuredClone(LAB_TESTS),
    protocols: structuredClone(PROTOCOLS),
    floors: structuredClone(FLOORS),
    roomTypes: structuredClone(ROOM_TYPES),
    rooms: structuredClone(ROOMS),
    patients: [],
    visits: [],
    orders: [],
    payments: [],
    stays: [],
    prescriptions: [],
    taskMarks: [],
    shifts: [],
    payrolls: [],
    equipment: [],
    stockItems: [],
    stockMoves: [],
    expenses: [],
    counters: { card: 520_100, stay: 1_240, order: 31_000, payment: 8_400 },
  };
  ensureSpecialties(db);
  if (demo) buildDemo(db);
  return db;
}
