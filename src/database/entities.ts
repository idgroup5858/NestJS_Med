import type { ObjectLiteral } from 'typeorm';
import type { CollectionName } from '../domain/api';
import {
  CategoryRow,
  FloorRow,
  LabTestRow,
  ProtocolRow,
  RoomRow,
  RoomTypeRow,
  ServiceRow,
  SpecialtyRow,
  StaffRow,
} from './entities/catalog.entities';
import {
  OrderRow,
  PatientRow,
  PaymentRow,
  PayrollRecordRow,
  PrescriptionRow,
  ShiftRow,
  StayRow,
  TaskMarkRow,
  VisitRow,
} from './entities/clinical.entities';
import { EquipmentRow, ExpenseRow, StockItemRow, StockMoveRow } from './entities/stock.entities';
import { CountersRow, IdempotencyKeyRow, SettingsRow } from './entities/system.entities';
import { FaceIdEventRow, HrLinkRow } from '../faceid/faceid.entities';

export * from './entities/catalog.entities';
export * from './entities/clinical.entities';
export * from './entities/stock.entities';
export * from './entities/system.entities';

export type EntityClass = new () => ObjectLiteral;

/** `Db` ro'yxati → jadval. */
export const COLLECTION_ENTITY: Record<CollectionName, EntityClass> = {
  staff: StaffRow,
  specialties: SpecialtyRow,
  categories: CategoryRow,
  services: ServiceRow,
  labTests: LabTestRow,
  protocols: ProtocolRow,
  floors: FloorRow,
  roomTypes: RoomTypeRow,
  rooms: RoomRow,
  patients: PatientRow,
  visits: VisitRow,
  orders: OrderRow,
  payments: PaymentRow,
  stays: StayRow,
  prescriptions: PrescriptionRow,
  taskMarks: TaskMarkRow,
  shifts: ShiftRow,
  payrolls: PayrollRecordRow,
  equipment: EquipmentRow,
  stockItems: StockItemRow,
  stockMoves: StockMoveRow,
  expenses: ExpenseRow,
};

/** Domen yozuviga kirmaydigan (faqat serverdagi) ustunlar. */
export const HIDDEN_COLUMNS: Partial<Record<CollectionName, string[]>> = {
  staff: ['passwordHash', 'tokenVersion'],
};

/**
 * Barcha jadvallar. Snapshot'ga kirmaydiganlari ham: FaceID o'tishlari, HR kaliti, takroriy so'rov javoblari (demo
 * qayta yaratilganda hammasi tozalanadi — `writeSeed`).
 */
export const ENTITIES = [...Object.values(COLLECTION_ENTITY), SettingsRow, CountersRow, FaceIdEventRow, HrLinkRow, IdempotencyKeyRow];
