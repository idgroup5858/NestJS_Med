import { EntityManager, MoreThan } from 'typeorm';
import { hashPassword } from '../auth/password';
import { COLLECTIONS } from '../domain/api';
import type { Row } from '../store/mapper';
import { upsertRows, WRITE_LOCK } from '../store/rows';
import { CountersRow, ENTITIES, SettingsRow, StaffRow } from '../database/entities';
import { buildSeed, DEMO_PASSWORD } from './build-seed';

export interface SeedOptions {
  /** demo xodimlar va ma'lumotlar (standart) yoki faqat katalog va bitta administrator */
  demo?: boolean;
  /** demo bo'lmasa — administrator paroli (majburiy) */
  adminPassword?: string;
}

/**
 * Bazani TO'LIQ almashtirish (tranzaksiya ichida): demo ma'lumotlar yoki (demo o'chiq) katalog + administrator.
 * `rev` oshib boradi — ochiq ekranlar `reload` patch'ini olib, snapshot'ni qaytadan yuklaydi. Yangi `rev` ni qaytaradi.
 * Bekor qilingan tokenlar (parol almashtirilgan xodimlar) bekorligicha qoladi — token versiyalari saqlanadi.
 */
export async function writeSeed(em: EntityManager, options: SeedOptions = {}): Promise<number> {
  const demo = options.demo ?? true;
  const password = demo ? DEMO_PASSWORD : options.adminPassword;
  if (!password) throw new Error('writeSeed: administrator paroli berilmagan');
  await em.query('SELECT pg_advisory_xact_lock($1)', [WRITE_LOCK]);
  const old = await em.findOneBy(CountersRow, { id: 1 });
  const versions = await em.find(StaffRow, { select: { id: true, tokenVersion: true }, where: { tokenVersion: MoreThan(0) } });
  const db = buildSeed(`${demo ? 'demo' : 'init'}-${Date.now().toString(36)}`, demo);
  const tables = ENTITIES.map((e) => `"${em.connection.getMetadata(e).tableName}"`).join(', ');
  await em.query(`TRUNCATE ${tables} RESTART IDENTITY`);
  await em.insert(SettingsRow, { id: 1, data: db.settings });
  const rev = (old?.rev ?? 0) + 1;
  await em.insert(CountersRow, { id: 1, ...db.counters, rev, seed: db.seed });
  for (const name of COLLECTIONS) await upsertRows(em, name, db[name] as unknown as Row[]);
  const hash = await hashPassword(password);
  await em.createQueryBuilder().update(StaffRow).set({ passwordHash: hash }).execute();
  for (const v of versions) await em.update(StaffRow, { id: v.id }, { tokenVersion: v.tokenVersion });
  return rev;
}
