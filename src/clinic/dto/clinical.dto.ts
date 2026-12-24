import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ID_PATTERN, TIME_PATTERN, keysMatch } from '../../common/dto';
import {
  PATIENT_SOURCES,
  PATIENT_UNSET,
  PRESCRIPTION_UNSET,
  VISIT_UNSET,
  type AdmitInput,
  type CloseShiftInput,
  type CreateOrdersInput,
  type CreateVisitInput,
  type DiaryInput,
  type DischargeInput,
  type FixTaskMarkInput,
  type LabResultInput,
  type MarkTaskInput,
  type MoveBedInput,
  type OrderItemInput,
  type PatientInput,
  type PayInput,
  type PrescriptionInput,
  type PrescriptionPatch,
  type ProtocolResultInput,
  type SessionInput,
  type SettleStayInput,
  type VisitPatch,
} from '../../domain/inputs';
import type { LabResult, ProtocolResult } from '../../domain/types';
import { CheckoutDto, Diagnoses, DiagnosisDto, IsCalendarDate, IsId, IsRecordOf, Nested, VitalsDto } from './common.dto';

const BLOOD = ['O(I)', 'A(II)', 'B(III)', 'AB(IV)'] as const;

// ─────────────────────────── bemor ───────────────────────────

export class PatientDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  middleName?: string;

  @IsCalendarDate()
  birthDate: string;

  @IsIn(['M', 'F'])
  sex: PatientInput['sex'];

  @IsString()
  @MaxLength(60)
  phone: string;

  @IsString()
  @MaxLength(500)
  address: string;

  @IsOptional()
  @IsIn(BLOOD)
  bloodGroup?: PatientInput['bloodGroup'];

  @IsOptional()
  @IsIn(['+', '-'])
  rh?: PatientInput['rh'];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  allergies?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  workplace?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;

  @IsOptional()
  @IsIn(PATIENT_SOURCES)
  source?: PatientInput['source'];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  sourceNote?: string;
}
keysMatch<PatientDto, PatientInput>(true);

/** Qisman yangilash — barcha maydonlar ixtiyoriy (bo'shatish — `unset` orqali, faqat ixtiyoriylari). */
export class PatientPatchDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  middleName?: string;

  @IsOptional()
  @IsCalendarDate()
  birthDate?: string;

  @IsOptional()
  @IsIn(['M', 'F'])
  sex?: PatientInput['sex'];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsIn(BLOOD)
  bloodGroup?: PatientInput['bloodGroup'];

  @IsOptional()
  @IsIn(['+', '-'])
  rh?: PatientInput['rh'];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  allergies?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  workplace?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;

  @IsOptional()
  @IsIn(PATIENT_SOURCES)
  source?: PatientInput['source'];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  sourceNote?: string;
}
keysMatch<PatientPatchDto, PatientInput>(true);

export class PatientPatchBody {
  @Nested(() => PatientPatchDto)
  patch: PatientPatchDto;

  @IsOptional()
  @IsArray()
  @IsIn(PATIENT_UNSET, { each: true })
  unset?: (typeof PATIENT_UNSET)[number][];
}

// ─────────────────────────── vrach qabuli ───────────────────────────

export class CreateVisitDto {
  @IsId()
  patientId: string;

  @IsId()
  doctorId: string;

  @IsOptional()
  @IsIn(['ambulatory', 'inpatient'])
  intent?: CreateVisitInput['intent'];
}
keysMatch<CreateVisitDto, CreateVisitInput>(true);

export class VisitPatchDto {
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  complaints?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  anamnesis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  examination?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => VitalsDto)
  vitals?: VitalsDto;

  @IsOptional()
  @Diagnoses()
  diagnoses?: DiagnosisDto[];

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  recommendations?: string;

  @IsOptional()
  @IsCalendarDate()
  nextVisitDate?: string;
}
keysMatch<VisitPatchDto, Required<VisitPatch>>(true);

export class VisitPatchBody {
  @Nested(() => VisitPatchDto)
  patch: VisitPatchDto;

  @IsOptional()
  @IsArray()
  @IsIn(VISIT_UNSET, { each: true })
  unset?: (typeof VISIT_UNSET)[number][];
}

// ─────────────────────────── yo'llanmalar ───────────────────────────

export class OrderItemDto {
  @IsId()
  serviceId: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  qty?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  units?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<OrderItemDto, OrderItemInput>(true);

export class CreateOrdersDto {
  @IsId()
  patientId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @IsOptional()
  @IsId()
  visitId?: string;

  @IsOptional()
  @IsId()
  stayId?: string;
}
keysMatch<CreateOrdersDto, CreateOrdersInput>(true);

export class LabResultDto {
  @IsObject()
  @IsRecordOf('string')
  values: Record<string, string>;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  comment?: string;
}
keysMatch<LabResultDto, LabResult>(true);

export class LabResultInputDto {
  @Nested(() => LabResultDto)
  result: LabResultDto;

  @IsBoolean()
  done: boolean;
}
keysMatch<LabResultInputDto, LabResultInput>(true);

export class ProtocolResultDto {
  @IsObject()
  @IsRecordOf('string')
  values: Record<string, string>;

  @IsString()
  @MaxLength(20_000)
  conclusion: string;

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  recommendation?: string;
}
keysMatch<ProtocolResultDto, ProtocolResult>(true);

export class ProtocolResultInputDto {
  @Nested(() => ProtocolResultDto)
  result: ProtocolResultDto;

  @IsBoolean()
  done: boolean;
}
keysMatch<ProtocolResultInputDto, ProtocolResultInput>(true);

export class SessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<SessionDto, SessionInput>(true);

// ─────────────────────────── kassa ───────────────────────────

export class PayDto {
  @IsId()
  patientId: string;

  @IsArray()
  @ArrayMaxSize(500)
  @Matches(ID_PATTERN, { each: true })
  visitIds: string[];

  @IsArray()
  @ArrayMaxSize(500)
  @Matches(ID_PATTERN, { each: true })
  orderIds: string[];

  @Nested(() => CheckoutDto)
  checkout: CheckoutDto;
}
keysMatch<PayDto, PayInput>(true);

export class SettleStayDto {
  @Nested(() => CheckoutDto)
  checkout: CheckoutDto;
}
keysMatch<SettleStayDto, SettleStayInput>(true);

// ─────────────────────────── statsionar ───────────────────────────

export class AdmitDto {
  @IsId()
  patientId: string;

  @IsOptional()
  @IsId()
  visitId?: string;

  @IsId()
  roomId: string;

  @IsInt()
  @Min(1)
  bed: number;

  @IsBoolean()
  withCompanion: boolean;

  @IsBoolean()
  emergency: boolean;

  @IsIn(['walking', 'wheelchair', 'stretcher'])
  transport: AdmitInput['transport'];

  @Diagnoses()
  diagnosis: DiagnosisDto[];
}
keysMatch<AdmitDto, AdmitInput>(true);

export class MoveBedDto {
  @IsId()
  roomId: string;

  @IsInt()
  @Min(1)
  bed: number;

  @IsOptional()
  @IsBoolean()
  withCompanion?: boolean;
}
keysMatch<MoveBedDto, MoveBedInput>(true);

export class DiaryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20_000)
  text: string;
}
keysMatch<DiaryDto, DiaryInput>(true);

export class DischargeDto {
  @Diagnoses()
  finalDiagnosis: DiagnosisDto[];

  @IsIn(['recovered', 'improved', 'unchanged', 'worse', 'transferred'])
  outcome: DischargeInput['outcome'];
}
keysMatch<DischargeDto, DischargeInput>(true);

// ─────────────────────────── tayinlovlar ───────────────────────────

export class PrescriptionDto {
  @IsId()
  patientId: string;

  @IsOptional()
  @IsId()
  visitId?: string;

  @IsOptional()
  @IsId()
  stayId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  drug: string;

  @IsString()
  @MaxLength(200)
  dose: string;

  @IsIn(['oral', 'im', 'iv', 'drip', 'sc', 'topical', 'inhalation', 'procedure'])
  route: PrescriptionInput['route'];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(24)
  @Matches(TIME_PATTERN, { each: true })
  times: string[];

  @IsCalendarDate()
  startDate: string;

  @IsInt()
  @Min(1)
  @Max(365)
  days: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<PrescriptionDto, PrescriptionInput>(true);

export class PrescriptionPatchDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  drug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  dose?: string;

  @IsOptional()
  @IsIn(['oral', 'im', 'iv', 'drip', 'sc', 'topical', 'inhalation', 'procedure'])
  route?: PrescriptionPatch['route'];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(24)
  @Matches(TIME_PATTERN, { each: true })
  times?: string[];

  @IsOptional()
  @IsCalendarDate()
  startDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<PrescriptionPatchDto, PrescriptionPatch>(true);

export class PrescriptionPatchBody {
  @Nested(() => PrescriptionPatchDto)
  patch: PrescriptionPatchDto;

  @IsOptional()
  @IsArray()
  @IsIn(PRESCRIPTION_UNSET, { each: true })
  unset?: (typeof PRESCRIPTION_UNSET)[number][];
}

// ─────────────────────────── hamshira ───────────────────────────

export class CloseShiftDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;
}
keysMatch<CloseShiftDto, CloseShiftInput>(true);

export class MarkTaskDto {
  @IsId()
  rxId: string;

  @IsCalendarDate()
  date: string;

  @Matches(TIME_PATTERN)
  time: string;

  @IsIn(['done', 'refused', 'skipped'])
  status: MarkTaskInput['status'];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<MarkTaskDto, MarkTaskInput>(true);

/** Katta hamshira: belgini tuzatish — sababi majburiy (bo'sh joylardan iborat bo'lmasin). */
export class FixTaskMarkDto {
  @IsIn(['done', 'refused', 'skipped'])
  status: FixTaskMarkInput['status'];

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  note: string;
}
keysMatch<FixTaskMarkDto, FixTaskMarkInput>(true);
