import { Column, Generated, PrimaryColumn } from 'typeorm';

/**
 * Har bir jadval domen tipini (`src/domain/types.ts`) maydonma-maydon takrorlaydi: ustun nomi = maydon nomi,
 * ichki tuzilmalar (tahlil natijalari, tashxislar, o'rinlar tarixi, ...) — jsonb. Shuning uchun yozuv bazaga
 * va bazadan o'zgarishsiz o'tadi (`store/mapper.ts`).
 *
 * Bo'sh (null) ustun domenda — maydon yo'q (`undefined`). `seq` — qo'shilish tartibi (ro'yxatlar brauzerda ham
 * shu tartibda), domen yozuviga kirmaydi.
 */
export abstract class RowBase {
  @PrimaryColumn({ type: 'varchar', length: 120 })
  id: string;

  @Column({ type: 'bigint', select: true })
  @Generated('increment')
  seq: string;
}

/** Maydon turlari bo'yicha qisqa yozuv. */
export const col = {
  ref: (nullable = false) => Column({ type: 'varchar', length: 120, nullable }),
  text: (nullable = false) => Column({ type: 'text', nullable }),
  code: (length: number, nullable = false) => Column({ type: 'varchar', length, nullable }),
  int: (nullable = false) => Column({ type: 'integer', nullable }),
  num: (nullable = false) => Column({ type: 'double precision', nullable }),
  bool: (nullable = false) => Column({ type: 'boolean', nullable }),
  json: (nullable = false) => Column({ type: 'jsonb', nullable }),
  /** 'YYYY-MM-DD' (matn bo'lib qaytadi — `db-config.ts` dagi parser) */
  date: (nullable = false) => Column({ type: 'date', nullable }),
  /** ISO vaqt (`toISOString()` ko'rinishida qaytadi) */
  time: (nullable = false) => Column({ type: 'timestamptz', nullable }),
};
