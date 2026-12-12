/**
 * `npm run seed` — bazani demo ma'lumotlar bilan TO'LIQ qayta yaratish (migratsiyalar ham qo'llanadi). Faqat demo
 * rejimida (`.env: DEMO=1`) — ishlayotgan klinika bazasi tasodifan o'chib ketmasin.
 * Server ishlab turgan bo'lsa — Sozlamalar → "Demo ma'lumotlarni tiklash" tugmasi qulayroq (ekranlar o'zi yangilanadi).
 */
import '../env';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { isDemo } from '../common/demo';
import { dataSourceOptions, dbConnectionFromEnv, ensureDatabase } from '../database/db-config';
import { transaction } from '../database/transaction';
import { writeSeed } from './write-seed';

async function main() {
  if (!isDemo()) {
    console.error("Demo rejimi o'chiq (.env: DEMO=1 emas) — baza o'zgartirilmadi");
    process.exit(1);
  }
  const conn = dbConnectionFromEnv();
  await ensureDatabase(conn);
  const ds = await new DataSource(dataSourceOptions(conn)).initialize();
  try {
    await ds.runMigrations();
    const started = Date.now();
    const rev = await transaction(ds, (em) => writeSeed(em, { demo: true }));
    console.log(`Demo ma'lumotlar yaratildi (${conn.database}, rev ${rev}, ${Date.now() - started} ms)`);
  } finally {
    await ds.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
