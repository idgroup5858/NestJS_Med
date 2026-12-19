import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { keysMatch } from '../../common/dto';
import type { EquipmentInput, ExpenseInput, StockItemInput, StockReceiptInput, StockWriteOffInput } from '../../domain/inputs';
import type { EquipmentStatus, ExpenseCategory } from '../../domain/types';
import { IsCalendarDate, IsId, Money } from './common.dto';

export const EQUIPMENT_STATUSES: EquipmentStatus[] = ['working', 'repair', 'retired'];
export const EXPENSE_CATEGORIES: ExpenseCategory[] = ['food', 'utilities', 'repair', 'household', 'salary', 'tax', 'other'];

/** Miqdor: musbat, ko'pi bilan 3 kasr xonasi (ml, gramm). */
function Qty() {
  return function (target: object, key: string) {
    IsNumber({ maxDecimalPlaces: 3 })(target, key);
    Min(0.001)(target, key);
    Max(10_000_000)(target, key);
  };
}

export class EquipmentDto {
  @IsId()
  id: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  serial?: string;

  @IsOptional()
  @IsCalendarDate()
  purchaseDate?: string;

  @IsIn(EQUIPMENT_STATUSES)
  status: EquipmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<EquipmentDto, EquipmentInput>(true);

export class StockItemDto {
  @IsId()
  id: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  name: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(30)
  unit: string;

  @IsOptional()
  @IsId()
  equipmentId?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(10_000_000)
  minQty?: number;

  @IsBoolean()
  active: boolean;
}
keysMatch<StockItemDto, StockItemInput>(true);

export class StockReceiptDto {
  @IsId()
  itemId: string;

  @Qty()
  qty: number;

  /** to'langan jami summa, butun so'm */
  @Money()
  sum: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
keysMatch<StockReceiptDto, StockReceiptInput>(true);

export class StockWriteOffDto {
  @IsId()
  itemId: string;

  @Qty()
  qty: number;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  note: string;
}
keysMatch<StockWriteOffDto, StockWriteOffInput>(true);

export class ExpenseDto {
  @IsId()
  id: string;

  @IsCalendarDate()
  date: string;

  @IsIn(EXPENSE_CATEGORIES)
  category: ExpenseCategory;

  /** butun so'm, 0 dan katta */
  @Money()
  @Min(1)
  amount: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  note?: string;
}
keysMatch<ExpenseDto, ExpenseInput>(true);
