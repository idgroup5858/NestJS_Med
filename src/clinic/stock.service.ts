import { Injectable } from '@nestjs/common';
import { fail } from '../common/errors';
import { nowISO, todayISO } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import type { EquipmentInput, ExpenseInput, StockItemInput, StockReceiptInput, StockWriteOffInput } from '../domain/inputs';
import type { Equipment, Expense, ID, Staff, StockItem, StockMove } from '../domain/types';
import { StoreService } from '../store/store.service';
import { need, plain } from './rules';
import { roundQty } from './stock.rules';

const clean = (s: string | undefined) => s?.trim().replace(/\s+/g, ' ') || undefined;

/**
 * Sklad (admin va katta hamshira): apparatlar, materiallar, kirim va qo'lda hisobdan chiqarish. Xizmatga sarf —
 * avtomatik (`stock.rules.ts`). Qoldiq (`StockItem.qty`) faqat harakatlar bilan o'zgaradi; tugasa ham hech narsa
 * to'xtamaydi. Xarajatlar jurnali — faqat admin.
 */
@Injectable()
export class StockService {
  constructor(private readonly store: StoreService) {}

  saveEquipment(me: Staff, id: ID, input: EquipmentInput): Promise<CommandResponse<Equipment>> {
    if (input.id !== id) fail('invalid_input', 'id');
    return this.store.run(me, {}, (d) => {
      const existing = d.equipment.find((e) => e.id === id);
      const value = plain(input);
      const item: Equipment = {
        ...value,
        name: clean(value.name)!,
        serial: clean(value.serial),
        note: value.note?.trim() || undefined,
        createdAt: existing?.createdAt ?? nowISO(),
      };
      if (existing) Object.assign(existing, item);
      else d.equipment.push(item);
      return item;
    });
  }

  /** Material: qo'shish yoki tahrirlash. Qoldiq saqlanadi (yangisida — 0). */
  saveItem(me: Staff, id: ID, input: StockItemInput): Promise<CommandResponse<StockItem>> {
    if (input.id !== id) fail('invalid_input', 'id');
    return this.store.run(me, {}, (d) => {
      const value = plain(input);
      if (value.equipmentId && !d.equipment.some((e) => e.id === value.equipmentId)) fail('invalid_input', `equipmentId: ${value.equipmentId}`);
      const existing = d.stockItems.find((x) => x.id === id);
      const item: StockItem = {
        ...value,
        name: clean(value.name)!,
        unit: clean(value.unit)!,
        qty: existing?.qty ?? 0,
        createdAt: existing?.createdAt ?? nowISO(),
      };
      const i = d.stockItems.findIndex((x) => x.id === id);
      if (i >= 0) d.stockItems[i] = item;
      else d.stockItems.push(item);
      return item;
    });
  }

  /** Kirim (prixod): qoldiq oshadi, summa o'rtacha narx uchun saqlanadi. Nofaol materialga ham kiritiladi. */
  receive(me: Staff, input: StockReceiptInput): Promise<CommandResponse<StockMove>> {
    return this.store.run(me, { stockMoves: 'none' }, (d, ctx) => {
      const item = need(
        d.stockItems.find((x) => x.id === input.itemId),
        'Material',
      );
      const move: StockMove = { id: ctx.uid('sm'), itemId: item.id, kind: 'in', qty: input.qty, sum: input.sum, note: input.note?.trim() || undefined, at: nowISO(), by: me.id };
      d.stockMoves.push(move);
      item.qty = roundQty(item.qty + input.qty);
      return move;
    });
  }

  /** Qo'lda hisobdan chiqarish (singan, muddati o'tgan, ...). Qoldiqdan ko'p bo'lsa ham — manfiyga tushadi, xato emas. */
  writeOff(me: Staff, input: StockWriteOffInput): Promise<CommandResponse<StockMove>> {
    return this.store.run(me, { stockMoves: 'none' }, (d, ctx) => {
      const item = need(
        d.stockItems.find((x) => x.id === input.itemId),
        'Material',
      );
      const move: StockMove = { id: ctx.uid('sm'), itemId: item.id, kind: 'out', qty: input.qty, note: input.note.trim(), at: nowISO(), by: me.id };
      d.stockMoves.push(move);
      item.qty = roundQty(item.qty - input.qty);
      return move;
    });
  }

  /**
   * Xato kiritilgan kirim / chiqimni bekor qilish (qoldiq qaytadi). Xizmatga avtomatik sarf bekor qilinmaydi —
   * `invalid_input` (xizmat bajarilgan: material ishlatilgan).
   */
  removeMove(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { stockMoves: { ids: [id] } }, (d) => {
      const move = need(
        d.stockMoves.find((m) => m.id === id),
        'Harakat',
      );
      if (move.kind === 'use') fail('invalid_input', 'kind: use');
      const item = d.stockItems.find((x) => x.id === move.itemId);
      if (item) item.qty = roundQty(item.qty + (move.kind === 'in' ? -move.qty : move.qty));
      d.stockMoves = d.stockMoves.filter((m) => m.id !== id);
      return null;
    });
  }

  /**
   * Xato kiritilgan materialni o'chirish: kirim-chiqimi yoki xizmat sarf me'yori bo'lsa — `stock_item_in_use`
   * (tarix saqlanadi; xato kirimni avval bekor qilish kerak, ishlatilganini — nofaol qilish).
   */
  removeItem(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { stockMoves: { where: { itemId: id }, take: 1 } }, (d) => {
      need(
        d.stockItems.find((x) => x.id === id),
        'Material',
      );
      if (d.stockMoves.length) fail('stock_item_in_use', 'moves');
      if (d.services.some((s) => s.consumption?.some((n) => n.itemId === id))) fail('stock_item_in_use', 'services');
      d.stockItems = d.stockItems.filter((x) => x.id !== id);
      return null;
    });
  }

  /** Apparatni o'chirish: unga material bog'langan bo'lsa — `equipment_in_use`. */
  removeEquipment(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, {}, (d) => {
      need(
        d.equipment.find((e) => e.id === id),
        'Apparat',
      );
      if (d.stockItems.some((x) => x.equipmentId === id)) fail('equipment_in_use', 'items');
      d.equipment = d.equipment.filter((e) => e.id !== id);
      return null;
    });
  }

  // ─────────────────────────── xarajatlar (admin) ───────────────────────────

  /** Xarajat: qo'shish yoki tahrirlash (sana kelajakda bo'lmaydi; kim yozgani — birinchi marta yozgan). */
  saveExpense(me: Staff, id: ID, input: ExpenseInput): Promise<CommandResponse<Expense>> {
    if (input.id !== id) fail('invalid_input', 'id');
    if (input.date > todayISO()) fail('invalid_input', 'date');
    return this.store.run(me, { expenses: { ids: [id] } }, (d) => {
      const existing = d.expenses.find((e) => e.id === id);
      const value = plain(input);
      const item: Expense = {
        ...value,
        note: value.note?.trim() || undefined,
        createdBy: existing?.createdBy ?? me.id,
        createdAt: existing?.createdAt ?? nowISO(),
      };
      d.expenses = d.expenses.filter((e) => e.id !== id);
      d.expenses.push(item);
      return item;
    });
  }

  removeExpense(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { expenses: { ids: [id] } }, (d) => {
      need(
        d.expenses.find((e) => e.id === id),
        'Xarajat',
      );
      d.expenses = d.expenses.filter((e) => e.id !== id);
      return null;
    });
  }
}
