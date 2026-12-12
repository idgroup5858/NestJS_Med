import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Postgres `bigint` matn bo'lib qaytadi — son sifatida ishlatiladi. */
const bigintNumber = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

/** Klinika sozlamalari — bitta yozuv (id = 1), `ClinicSettings` to'liq jsonb da. */
@Entity('settings')
export class SettingsRow {
  @PrimaryColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'jsonb' })
  data: unknown;
}

/**
 * Ketma-ket raqamlar — bitta yozuv (id = 1): karta, kasallik tarixi, yo'llanma, chek raqamlari va `rev` — har
 * bir o'zgartiruvchi amal +1 (brauzer patch'larni shu tartibda qo'llaydi). `seed` — demo to'plami belgisi.
 */
@Entity('counters')
export class CountersRow {
  @PrimaryColumn({ type: 'integer' })
  id: number;

  @Column({ type: 'integer' })
  card: number;

  @Column({ type: 'integer' })
  stay: number;

  @Column({ type: 'integer' })
  order: number;

  @Column({ type: 'integer' })
  payment: number;

  @Column({ type: 'bigint', transformer: bigintNumber })
  rev: number;

  @Column({ type: 'varchar', length: 60 })
  seed: string;
}
