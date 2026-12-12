import type { EntityMetadata } from 'typeorm';

export type Row = { id: string } & Record<string, unknown>;

/**
 * Jadval yozuvi → domen yozuvi: null ustunlar tashlanadi (domenda — maydon yo'q), vaqt — `toISOString()`,
 * `seq` va yashirin ustunlar (parol xeshi) kirmaydi.
 */
export function toDomainRow(meta: EntityMetadata, entity: Record<string, unknown>, hidden: readonly string[] = []): Row {
  const out: Record<string, unknown> = {};
  for (const column of meta.columns) {
    const key = column.propertyName;
    if (key === 'seq' || hidden.includes(key)) continue;
    const value = entity[key];
    if (value === null || value === undefined) continue;
    out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out as Row;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined && v !== null) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

/** Taqqoslash uchun barqaror JSON: kalitlar tartiblangan, `undefined`/`null` maydonlar tashlangan. */
export function stable(value: unknown): string {
  return JSON.stringify(sortKeys(value)) ?? 'undefined';
}
