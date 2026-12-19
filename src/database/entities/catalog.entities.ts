import { Column, Entity, Index } from 'typeorm';
import { col, RowBase } from './base';

/**
 * Xodim. `passwordHash` va `tokenVersion` — faqat serverda (domen yozuviga, snapshot va patch'larga kirmaydi).
 * `tokenVersion` tokenga yoziladi; parol almashtirilsa / tiklansa yoki xodim nofaol qilinsa +1 — eski tokenlar ishlamaydi.
 */
@Entity('staff')
export class StaffRow extends RowBase {
  @col.text() fullName: string;
  @col.code(20) role: string;
  @Index({ unique: true })
  @col.code(64)
  login: string;
  @col.text(true) passwordHash: string | null;
  @Column({ type: 'integer', default: 0 }) tokenVersion: number;
  @col.text() phone: string;
  @col.bool() active: boolean;
  @col.ref(true) specialtyId: string | null;
  @col.json(true) specialty: unknown;
  @col.text(true) cabinet: string | null;
  @col.int(true) consultPrice: number | null;
  @col.num(true) sharePercent: number | null;
  @col.json(true) referralPercents: unknown;
  @col.text(true) photo: string | null;
  /** tabel raqami (FaceID terminali) — takrorlanmaydi */
  @Index('IDX_staff_employeeNo', { unique: true })
  @col.int(true)
  employeeNo: number | null;
  /** FaceID bilan kirish (faqat `true` saqlanadi; yo'q — tekshirilmaydi) */
  @col.bool(true) faceId: boolean | null;
  @col.time() createdAt: Date;
}

@Entity('specialties')
export class SpecialtyRow extends RowBase {
  @col.json() name: unknown;
  @col.json() roles: unknown;
  @col.bool() active: boolean;
}

/** Admin qo'shgan xizmat toifalari (o'rnatilganlari — kodda). */
@Entity('service_categories')
export class CategoryRow extends RowBase {
  @col.json() name: unknown;
  @col.code(20) executor: string;
  @col.bool() course: boolean;
  @col.bool() active: boolean;
  @col.num() sort: number;
}

@Entity('services')
export class ServiceRow extends RowBase {
  @Index()
  @col.ref()
  category: string;
  @col.json(true) group: unknown;
  @col.json() name: unknown;
  @col.int() price: number;
  @col.bool() active: boolean;
  @col.ref(true) labTestId: string | null;
  @col.json(true) protocolIds: unknown;
  @col.bool(true) perUnit: boolean | null;
  @col.num() sort: number;
  @col.json(true) consumption: unknown;
}

@Entity('lab_tests')
export class LabTestRow extends RowBase {
  @col.text() name: string;
  /** o'zbekcha nomi (bo'sh — rus tilidagi `name` ko'rsatiladi); ko'rsatkichlarniki — `params` jsonb ichida */
  @col.text(true) nameUz?: string;
  @col.text() group: string;
  @col.text() sample: string;
  @col.json() params: unknown;
}

@Entity('protocols')
export class ProtocolRow extends RowBase {
  @col.code(10) kind: string;
  @col.text() name: string;
  @col.json() sections: unknown;
  @col.text() normalConclusion: string;
}

@Entity('floors')
export class FloorRow extends RowBase {
  @col.int() number: number;
  @col.json() name: unknown;
}

@Entity('room_types')
export class RoomTypeRow extends RowBase {
  @col.json() name: unknown;
  @col.int() pricePerDay: number;
  @col.int(true) priceWithCompanion: number | null;
  @col.bool(true) dayCare: boolean | null;
}

@Entity('rooms')
export class RoomRow extends RowBase {
  @col.ref() floorId: string;
  @col.text() number: string;
  @col.ref() roomTypeId: string;
  @col.int() capacity: number;
  @col.text(true) note: string | null;
  @col.bool() active: boolean;
}
