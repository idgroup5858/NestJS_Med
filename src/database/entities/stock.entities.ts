import { Entity, Index } from 'typeorm';
import { col, RowBase } from './base';

/** Apparat / uskuna. */
@Entity('equipment')
export class EquipmentRow extends RowBase {
  @col.text() name: string;
  @col.text(true) serial: string | null;
  @col.date(true) purchaseDate: string | null;
  @col.code(10) status: string;
  @col.text(true) note: string | null;
  @col.time() createdAt: Date;
}

/** Sklad pozitsiyasi. `qty` — joriy qoldiq (faqat sklad harakatlari bilan o'zgaradi). */
@Entity('stock_items')
export class StockItemRow extends RowBase {
  @col.text() name: string;
  @col.text() unit: string;
  @col.ref(true) equipmentId: string | null;
  @col.num(true) minQty: number | null;
  @col.num() qty: number;
  @col.bool() active: boolean;
  @col.time() createdAt: Date;
}

/** Sklad harakati: kirim, xizmatga sarf, qo'lda hisobdan chiqarish. */
@Entity('stock_moves')
export class StockMoveRow extends RowBase {
  @Index()
  @col.ref()
  itemId: string;
  @col.code(5) kind: string;
  @col.num() qty: number;
  @col.int(true) sum: number | null;
  @Index()
  @col.ref(true)
  orderId: string | null;
  @col.text(true) note: string | null;
  @Index()
  @col.time()
  at: Date;
  @col.ref() by: string;
}

/** Xarajat (faqat admin). */
@Entity('expenses')
export class ExpenseRow extends RowBase {
  @Index()
  @col.date()
  date: string;
  @col.code(20) category: string;
  @col.int() amount: number;
  @col.text(true) note: string | null;
  @col.ref() createdBy: string;
  @col.time() createdAt: Date;
}
