import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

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

/**
 * Takroriy so'rovdan himoya: `Idempotency-Key` bilan kelgan amalning javobi (`{ result, patch }`), xodim + kalit
 * bo'yicha. Shu kalit bilan so'rov qayta kelsa — amal bajarilmaydi, shu javob qaytadi (`StoreService.run`). Kalit
 * boshqa yo'l / tana bilan kelsa — `invalid_input`. 24 soatdan eskisi o'chiriladi. Snapshot'ga kirmaydi.
 */
@Entity('idempotency_keys')
@Index('IDX_idempotency_keys_createdAt', ['createdAt'])
export class IdempotencyKeyRow {
  @PrimaryColumn({ type: 'varchar', length: 120, primaryKeyConstraintName: 'PK_idempotency_keys' })
  staffId: string;

  @PrimaryColumn({ type: 'varchar', length: 100, primaryKeyConstraintName: 'PK_idempotency_keys' })
  key: string;

  @Column({ type: 'varchar', length: 10 })
  method: string;

  /** so'rov satri bilan (`/api/orders/o1/sessions/last?count=2`) */
  @Column({ type: 'varchar', length: 500 })
  path: string;

  /** tananing SHA-256 (hex) */
  @Column({ type: 'varchar', length: 64 })
  bodyHash: string;

  /** amal javobi `{ result, patch }` */
  @Column({ type: 'jsonb' })
  response: unknown;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
