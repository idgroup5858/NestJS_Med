import { EntityManager, FindOptionsWhere, In, ObjectLiteral } from 'typeorm';
import type { CollectionName } from '../domain/api';
import { COLLECTION_ENTITY, HIDDEN_COLUMNS } from '../database/entities';
import { toDomainRow, type Row } from './mapper';

/**
 * Amal uchun qaysi yozuvlar yuklanadi:
 *   'all'  — hammasi;  'none' — hech biri (faqat yangi yozuv qo'shiladi);
 *   { ids } — shu id lar;  { where } — TypeORM sharti (massiv — YOKI).
 */
export type Load =
  | 'all'
  | 'none'
  | { ids: readonly string[] }
  | { where: FindOptionsWhere<ObjectLiteral> | FindOptionsWhere<ObjectLiteral>[]; take?: number };

/** Barcha yozishlar navbat bilan (bitta klinika — bir vaqtda bitta tranzaksiya): ikki kassir, bitta o'rin va h.k. */
export const WRITE_LOCK = 7140001;

export async function loadRows(em: EntityManager, name: CollectionName, load: Load): Promise<Row[]> {
  if (load === 'none') return [];
  const entity = COLLECTION_ENTITY[name];
  const meta = em.connection.getMetadata(entity);
  let where: FindOptionsWhere<ObjectLiteral> | FindOptionsWhere<ObjectLiteral>[] | undefined;
  let take: number | undefined;
  if (load === 'all') where = undefined;
  else if ('ids' in load) {
    const ids = [...new Set(load.ids)];
    if (!ids.length) return [];
    where = { id: In(ids) };
  } else {
    where = load.where;
    take = load.take;
  }
  const rows = await em.find(entity, { where, order: { seq: 'ASC' }, take });
  return rows.map((r) => toDomainRow(meta, r, HIDDEN_COLUMNS[name]));
}

/** Bir nechta yozuvni qo'shish yoki yangilash (id bo'yicha). Yashirin ustunlar (parol xeshi) tegilmaydi. */
export async function upsertRows(em: EntityManager, name: CollectionName, rows: readonly Row[]): Promise<void> {
  if (!rows.length) return;
  const entity = COLLECTION_ENTITY[name];
  const meta = em.connection.getMetadata(entity);
  const hidden = HIDDEN_COLUMNS[name] ?? [];
  const columns = meta.columns.filter(
    (c) => c.propertyName !== 'seq' && c.propertyName !== 'id' && !hidden.includes(c.propertyName),
  );
  const known = new Set(['id', ...columns.map((c) => c.propertyName)]);
  const values = rows.map((row) => {
    for (const key of Object.keys(row))
      if (!known.has(key) && row[key] !== undefined)
        throw new Error(`store: "${name}.${key}" uchun jadvalda ustun yo'q (yangi maydon — migratsiya kerak)`);
    const value: Record<string, unknown> = { id: row.id };
    for (const c of columns) value[c.propertyName] = row[c.propertyName] ?? null;
    return value;
  });
  const chunk = Math.max(1, Math.floor(20000 / (columns.length + 1)));
  for (let i = 0; i < values.length; i += chunk) {
    await em
      .createQueryBuilder()
      .insert()
      .into(entity)
      .values(values.slice(i, i + chunk))
      .orUpdate(
        columns.map((c) => c.databaseName),
        ['id'],
      )
      .execute();
  }
}
