import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { FaceIdStatus } from './faceid.rules';

/**
 * Xodimning terminaldan o'tishi — HR tizimi yuborgan «Kirish» / «Chiqish» (faqat tabel raqami faol xodimnikiga mos
 * kelganlari). Snapshot'ga kirmaydi. Takrori (HR qayta yuborsa) — xodim va vaqt bo'yicha tashlanadi; shu indeks
 * "xodimning oxirgi o'tishi" so'rovini ham beradi.
 */
@Entity('faceid_events')
@Index('UQ_faceid_events_staff_time', ['staffId', 'occurredAt'], { unique: true })
export class FaceIdEventRow {
  @PrimaryColumn({ type: 'varchar', length: 120, primaryKeyConstraintName: 'PK_faceid_events' })
  id: string;

  @Column({ type: 'varchar', length: 120 })
  staffId: string;

  /** terminaldagi tabel raqami (o'sha paytdagi) */
  @Column({ type: 'integer' })
  employeeNo: number;

  @Column({ type: 'varchar', length: 10 })
  status: FaceIdStatus;

  /** terminalda o'tilgan vaqt; kelajakdagisi (terminal soati oldinda) — qabul qilingan vaqt bilan */
  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  /** serverga yetib kelgan vaqt (internet / server yo'q bo'lsa HR navbatda ushlab turadi) */
  @Column({ type: 'timestamptz' })
  receivedAt: Date;

  /** terminal nomi (HR'dagi) */
  @Column({ type: 'varchar', length: 100, default: '' })
  device: string;
}

/**
 * HR tizimi bilan bog'lanish — bitta yozuv (id = 1). `key` — HR kaliti (admin Sozlamalarda ko'radi va HR'ga
 * nusxalaydi; snapshot'ga kirmaydi), `seenAt` — HR oxirgi marta bog'langan vaqt.
 */
@Entity('hr_link')
export class HrLinkRow {
  @PrimaryColumn({ type: 'integer', primaryKeyConstraintName: 'PK_hr_link' })
  id: number;

  @Column({ type: 'varchar', length: 100 })
  key: string;

  @Column({ type: 'timestamptz', nullable: true })
  seenAt: Date | null;
}
