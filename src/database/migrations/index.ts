import { Init1797010027795 } from './1797010027795-Init';
import { StaffTokenVersion1797020000000 } from './1797020000000-StaffTokenVersion';
import { FaceId1797030000000 } from './1797030000000-FaceId';
import { LabTestNameUz1797040000000 } from './1797040000000-LabTestNameUz';
import { IdempotencyKeys1797050000000 } from './1797050000000-IdempotencyKeys';
import { StaffFaceId1797060000000 } from './1797060000000-StaffFaceId';
import { HeadNurse1797070000000 } from './1797070000000-HeadNurse';
import { StockExpenses1797080000000 } from './1797080000000-StockExpenses';
import { KidneyClsDeformed1797090000000 } from './1797090000000-KidneyClsDeformed';
import { ProtocolNormals1797100000000 } from './1797100000000-ProtocolNormals';

/** Migratsiyalar ro'yxati (tartib bilan). Yangisi `npm run migration:generate -- src/database/migrations/<Nom>` dan keyin shu yerga. */
export const MIGRATIONS: (new () => unknown)[] = [
  Init1797010027795,
  StaffTokenVersion1797020000000,
  FaceId1797030000000,
  LabTestNameUz1797040000000,
  IdempotencyKeys1797050000000,
  StaffFaceId1797060000000,
  HeadNurse1797070000000,
  StockExpenses1797080000000,
  KidneyClsDeformed1797090000000,
  ProtocolNormals1797100000000,
];
