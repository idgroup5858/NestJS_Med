import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
  ArrayMaxSize,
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
import { ID_PATTERN, MONTH_PATTERN, keysMatch } from '../../common/dto';
import {
  SETTINGS_UNSET,
  type ClosePayrollInput,
  type PayrollPaidInput,
  type ReferralPercentsInput,
  type SettingsPatch,
  type SharePercentInput,
  type StaffInput,
} from '../../domain/inputs';
import type {
  CategoryPercents,
  ClinicSettings,
  ConsumptionNorm,
  Floor,
  LabNorm,
  LabParam,
  LabTest,
  ProtocolField,
  ProtocolSection,
  ProtocolTemplate,
  Role,
  Room,
  RoomType,
  Service,
  ServiceCategoryDef,
  Specialty,
} from '../../domain/types';
import { CATEGORY_EXECUTOR_ROLES } from '../../domain/categories';
import { IsId, IsRecordOf, LTextDto, Money, Nested, OptionalBool, ROLES } from './common.dto';

// ─────────────────────────── xodim ───────────────────────────

export class StaffDto {
  @IsId()
  id: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName: string;

  @IsIn(ROLES)
  role: Role;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  login: string;

  @IsString()
  @MaxLength(60)
  phone: string;

  @IsBoolean()
  active: boolean;

  @IsOptional()
  @IsId()
  specialtyId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => LTextDto)
  specialty?: LTextDto;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  cabinet?: string;

  /** butun so'm */
  @IsOptional()
  @Money()
  consultPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  sharePercent?: number;

  @IsOptional()
  @IsObject()
  @IsRecordOf('number', { nullable: true })
  referralPercents?: CategoryPercents;

  /** rasm (data URL) */
  @IsOptional()
  @IsString()
  @MaxLength(3_000_000)
  photo?: string;

  /** tabel raqami (FaceID terminali): 1 … 999 999 999 */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999_999_999)
  employeeNo?: number;

  /** FaceID bilan kirish — tabel raqamisiz va adminga server tashlab yuboradi */
  @IsOptional()
  @IsBoolean()
  faceId?: boolean;

  /** yangisida — server qo'yadi, mavjudida — o'zgarmaydi */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  createdAt: string;

  /** faqat yangi parol qo'yilganda (bo'sh / yo'q — o'zgarmaydi; yangi xodimga majburiy) */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;
}
keysMatch<StaffDto, StaffInput>(true);

export class SharePercentDto {
  /** null — standart foizga qaytarish */
  @IsOptional()
  @IsNumber()
  percent: number | null;
}
keysMatch<SharePercentDto, SharePercentInput>(true);

export class ReferralPercentsDto {
  /** null yoki bo'sh — hammasi standart */
  @IsOptional()
  @IsObject()
  @IsRecordOf('number', { nullable: true })
  percents: CategoryPercents | null;
}
keysMatch<ReferralPercentsDto, ReferralPercentsInput>(true);

// ─────────────────────────── sozlamalar ───────────────────────────

export class MassageMinutesDto {
  @IsInt()
  @Min(0)
  @Max(1000)
  units: number;

  @IsInt()
  @Min(0)
  @Max(24 * 60)
  minutes: number;
}
keysMatch<MassageMinutesDto, ClinicSettings['massageMinutes'][number]>(true);

export class SettingsPatchDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  chiefDoctor?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  freeFollowUpDays?: number;

  @IsOptional()
  @Money()
  defaultConsultPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  defaultSharePercent?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  defaultReferralPercent?: number;

  @IsOptional()
  @IsObject()
  @IsRecordOf('number', { nullable: true })
  referralPercents?: CategoryPercents;

  @IsOptional()
  @Money()
  massageUnitPrice?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => MassageMinutesDto)
  massageMinutes?: MassageMinutesDto[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  maxDiscountPercent?: number;

  @IsOptional()
  @IsBoolean()
  faceIdRequired?: boolean;

  @IsOptional()
  @IsBoolean()
  autoCashier?: boolean;
}
keysMatch<SettingsPatchDto, SettingsPatch>(true);

export class SettingsPatchBody {
  @Nested(() => SettingsPatchDto)
  patch: SettingsPatchDto;

  @IsOptional()
  @IsArray()
  @IsIn(SETTINGS_UNSET, { each: true })
  unset?: (typeof SETTINGS_UNSET)[number][];
}

// ─────────────────────────── mutaxassislik, toifa ───────────────────────────

export class SpecialtyDto {
  @IsId()
  id: string;

  @Nested(() => LTextDto)
  name: LTextDto;

  @IsArray()
  @ArrayMaxSize(7)
  @IsIn(ROLES, { each: true })
  roles: Role[];

  @IsBoolean()
  active: boolean;
}
keysMatch<SpecialtyDto, Specialty>(true);

export class CategoryDto {
  @IsId()
  id: string;

  @Nested(() => LTextDto)
  name: LTextDto;

  /** bajaruvchi — faqat ijrochi rollar (qabulxona / admin bo'limi bo'lmaydi) */
  @IsIn(CATEGORY_EXECUTOR_ROLES)
  executor: Role;

  @IsBoolean()
  course: boolean;

  @IsBoolean()
  active: boolean;

  @IsNumber()
  sort: number;
}
keysMatch<CategoryDto, ServiceCategoryDef>(true);

// ─────────────────────────── oylik ───────────────────────────

export class ClosePayrollDto {
  @Matches(MONTH_PATTERN)
  month: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @Matches(ID_PATTERN, { each: true })
  staffIds?: string[];
}
keysMatch<ClosePayrollDto, ClosePayrollInput>(true);

export class PayrollPaidDto {
  @IsBoolean()
  paid: boolean;
}
keysMatch<PayrollPaidDto, PayrollPaidInput>(true);

// ─────────────────────────── katalog ───────────────────────────

/** Xizmatning sklad sarfi: material va bitta xizmatga ketadigan miqdori. */
export class ConsumptionNormDto {
  @IsId()
  itemId: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(100_000)
  qty: number;
}
keysMatch<ConsumptionNormDto, ConsumptionNorm>(true);

export class ServiceDto {
  @IsId()
  id: string;

  @IsId()
  category: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => LTextDto)
  group?: LTextDto;

  @Nested(() => LTextDto)
  name: LTextDto;

  /** butun so'm */
  @Money()
  price: number;

  @IsBoolean()
  active: boolean;

  @IsOptional()
  @IsId()
  labTestId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(ID_PATTERN, { each: true })
  protocolIds?: string[];

  @OptionalBool()
  perUnit?: boolean;

  @IsNumber()
  sort: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ConsumptionNormDto)
  consumption?: ConsumptionNormDto[];
}
keysMatch<ServiceDto, Service>(true);

export class LabNormDto {
  @IsOptional()
  @IsIn(['M', 'F'])
  sex?: LabNorm['sex'];

  @IsOptional()
  @IsNumber()
  ageFrom?: number;

  @IsOptional()
  @IsNumber()
  ageTo?: number;

  @IsOptional()
  @IsNumber()
  min?: number;

  @IsOptional()
  @IsNumber()
  max?: number;
}
keysMatch<LabNormDto, LabNorm>(true);

/**
 * Ixtiyoriy nom (o'zbekcha): chetdagi bo'shliqlar olinadi, bo'sh qator va `null` — maydon yo'q. Shunda javob, patch va
 * snapshot bir xil: bo'sh nom bir joyda "" bo'lib, boshqasida yo'qolib qolmaydi (ko'rsatkichlar jsonb ichida — `null`
 * ham o'sha holicha saqlanib qolardi).
 */
const blankToUndefined = ({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() || undefined : (value ?? undefined));

export class LabParamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  id: string;

  @IsString()
  @MaxLength(300)
  name: string;

  /** o'zbekcha nomi (lotin); bo'lmasa — `name` ko'rsatiladi */
  @IsOptional()
  @Transform(blankToUndefined)
  @IsString()
  @MaxLength(300)
  nameUz?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  abbr?: string;

  @IsString()
  @MaxLength(60)
  unit: string;

  @IsIn(['number', 'select', 'text'])
  kind: LabParam['kind'];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  options?: string[];

  @IsString()
  @MaxLength(1000)
  normText: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LabNormDto)
  norms: LabNormDto[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  section?: string;
}
keysMatch<LabParamDto, LabParam>(true);

export class LabTestDto {
  @IsId()
  id: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  name: string;

  /** o'zbekcha nomi (lotin); bo'lmasa — `name` ko'rsatiladi */
  @IsOptional()
  @Transform(blankToUndefined)
  @IsString()
  @MaxLength(300)
  nameUz?: string;

  @IsString()
  @MaxLength(200)
  group: string;

  @IsString()
  @MaxLength(100)
  sample: string;

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => LabParamDto)
  params: LabParamDto[];
}
keysMatch<LabTestDto, LabTest>(true);

export class ProtocolFieldDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  id: string;

  @IsString()
  @MaxLength(300)
  label: string;

  @IsIn(['text', 'number', 'select', 'textarea'])
  kind: ProtocolField['kind'];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  options?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  unit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  norm?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  normal?: string;
}
keysMatch<ProtocolFieldDto, ProtocolField>(true);

export class ProtocolSectionDto {
  @IsString()
  @MaxLength(300)
  title: string;

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => ProtocolFieldDto)
  fields: ProtocolFieldDto[];
}
keysMatch<ProtocolSectionDto, ProtocolSection>(true);

export class ProtocolTemplateDto {
  @IsId()
  id: string;

  @IsIn(['uzi', 'ekg'])
  kind: ProtocolTemplate['kind'];

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  name: string;

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProtocolSectionDto)
  sections: ProtocolSectionDto[];

  @IsString()
  @MaxLength(20_000)
  normalConclusion: string;
}
keysMatch<ProtocolTemplateDto, ProtocolTemplate>(true);

export class FloorDto {
  @IsId()
  id: string;

  @IsInt()
  @Min(-10)
  @Max(200)
  number: number;

  @Nested(() => LTextDto)
  name: LTextDto;
}
keysMatch<FloorDto, Floor>(true);

export class RoomTypeDto {
  @IsId()
  id: string;

  @Nested(() => LTextDto)
  name: LTextDto;

  /** butun so'm */
  @Money()
  pricePerDay: number;

  @IsOptional()
  @Money()
  priceWithCompanion?: number;

  @OptionalBool()
  dayCare?: boolean;
}
keysMatch<RoomTypeDto, RoomType>(true);

export class RoomDto {
  @IsId()
  id: string;

  @IsId()
  floorId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  number: string;

  @IsId()
  roomTypeId: string;

  @IsInt()
  @Min(1)
  @Max(100)
  capacity: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsBoolean()
  active: boolean;
}
keysMatch<RoomDto, Room>(true);
