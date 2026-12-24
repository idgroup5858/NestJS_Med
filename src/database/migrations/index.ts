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
import { UrineSalts1797110000000 } from './1797110000000-UrineSalts';
import { ProtocolFormFields1797120000000 } from './1797120000000-ProtocolFormFields';
import { HbA1cName1797130000000 } from './1797130000000-HbA1cName';
import { PatientSource1797140000000 } from './1797140000000-PatientSource';
import { MassageUnitName1797150000000 } from './1797150000000-MassageUnitName';
import { StayExams1797160000000 } from './1797160000000-StayExams';
import { PrescriptionReplaces1797170000000 } from './1797170000000-PrescriptionReplaces';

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
  UrineSalts1797110000000,
  ProtocolFormFields1797120000000,
  HbA1cName1797130000000,
  PatientSource1797140000000,
  MassageUnitName1797150000000,
  StayExams1797160000000,
  PrescriptionReplaces1797170000000,
];
