import { Injectable } from '@nestjs/common';
import { fail } from '../common/errors';
import { nowISO } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import type { LabResultInput, ProtocolResultInput, SessionInput } from '../domain/inputs';
import type { ID, Order, Staff } from '../domain/types';
import { StoreService } from '../store/store.service';
import { assertExecutor, assertOrderOpen, isSessionCategory, need, plain } from './rules';
import { consumeForOrder, useMovesOf } from './stock.rules';

/**
 * Yo'llanmani bajarish: laboratoriya natijasi, UZI/EKG protokoli, fizio/massaj va qo'shilgan toifalar seanslari.
 * Bajaruvchi — so'rov yuborgan xodim (toifaning ijrochi roli yoki admin). Yo'llanma bajarilganda (natija "Tayyor",
 * oxirgi seans) xizmatning sarf me'yori bo'yicha sklad materiallari hisobdan chiqadi (`consumeForOrder`, bir marta).
 */
@Injectable()
export class ExecutorService {
  constructor(private readonly store: StoreService) {}

  startOrder(me: Staff, id: ID): Promise<CommandResponse<Order>> {
    return this.store.run(me, { orders: { ids: [id] } }, (d) => {
      const o = need(
        d.orders.find((x) => x.id === id),
        'Buyurtma',
      );
      assertExecutor(d, me, o);
      assertOrderOpen(o);
      if (o.status === 'queued') {
        o.status = 'in_progress';
        o.startedAt = nowISO();
        o.executorId = me.id;
      }
      return o;
    });
  }

  /** Laboratoriya natijasi. [done] — "Tayyor" (blanka chiqariladi), aks holda qoralama. */
  saveLabResult(me: Staff, id: ID, input: LabResultInput): Promise<CommandResponse<Order>> {
    return this.store.run(me, { orders: { ids: [id] }, stockMoves: useMovesOf(id) }, (d, ctx) => {
      const o = need(
        d.orders.find((x) => x.id === id),
        'Buyurtma',
      );
      if (o.category !== 'lab' && o.category !== 'ifa') fail('invalid_input', `category: ${o.category}`);
      assertExecutor(d, me, o);
      assertOrderOpen(o);
      o.lab = plain(input.result);
      o.executorId = me.id;
      o.startedAt ??= nowISO();
      if (input.done) {
        o.status = 'done';
        o.doneAt = nowISO();
        consumeForOrder(d, o, me.id, ctx.uid);
      } else if (o.status === 'queued') o.status = 'in_progress';
      return o;
    });
  }

  /** UZI / EKG protokoli. */
  saveProtocolResult(me: Staff, id: ID, input: ProtocolResultInput): Promise<CommandResponse<Order>> {
    return this.store.run(me, { orders: { ids: [id] }, stockMoves: useMovesOf(id) }, (d, ctx) => {
      const o = need(
        d.orders.find((x) => x.id === id),
        'Buyurtma',
      );
      if (o.category !== 'uzi' && o.category !== 'ekg') fail('invalid_input', `category: ${o.category}`);
      assertExecutor(d, me, o);
      assertOrderOpen(o);
      o.protocol = plain(input.result);
      o.executorId = me.id;
      o.startedAt ??= nowISO();
      if (input.done) {
        o.status = 'done';
        o.doneAt = nowISO();
        consumeForOrder(d, o, me.id, ctx.uid);
      } else if (o.status === 'queued') o.status = 'in_progress';
      return o;
    });
  }

  /**
   * Fizio / massaj / qo'shilgan toifa: bitta seans o'tkazildi (bir martalik xizmatda — "Bajarildi").
   * Hammasi o'tkazilsa — yo'llanma tugaydi.
   */
  addSession(me: Staff, id: ID, input: SessionInput): Promise<CommandResponse<Order>> {
    return this.store.run(me, { orders: { ids: [id] }, stockMoves: useMovesOf(id) }, (d, ctx) => {
      const o = need(
        d.orders.find((x) => x.id === id),
        'Buyurtma',
      );
      if (!isSessionCategory(o.category)) fail('invalid_input', `category: ${o.category}`);
      assertExecutor(d, me, o);
      assertOrderOpen(o);
      o.sessions ??= [];
      if (o.sessions.length >= o.qty) return o;
      const note = input.note?.trim();
      o.sessions.push({ at: nowISO(), staffId: me.id, ...(note && { note }) });
      o.executorId ??= me.id;
      o.startedAt ??= nowISO();
      if (o.sessions.length >= o.qty) {
        o.status = 'done';
        o.doneAt = nowISO();
        consumeForOrder(d, o, me.id, ctx.uid);
      } else o.status = 'in_progress';
      return o;
    });
  }

  /**
   * Oxirgi seansni bekor qilish (xato bosilgan bo'lsa). [expected] — tasdiqlash oynasi ochilganda ekrandagi seanslar
   * soni: orada boshqa xodim seans qo'shgan / bekor qilgan bo'lsa — `stale` (boshqaning seansi o'chib ketmasin).
   * Seans qolmasa — yo'llanma navbatga qaytadi (bajaruvchi va boshlangan vaqt ham tozalanadi).
   */
  undoSession(me: Staff, id: ID, expected?: number): Promise<CommandResponse<Order>> {
    return this.store.run(me, { orders: { ids: [id] } }, (d) => {
      const o = need(
        d.orders.find((x) => x.id === id),
        'Buyurtma',
      );
      if (!isSessionCategory(o.category)) fail('invalid_input', `category: ${o.category}`);
      assertExecutor(d, me, o);
      assertOrderOpen(o);
      const count = o.sessions?.length ?? 0;
      if (expected !== undefined && expected !== count) fail('stale', `sessions: ${count}`);
      if (!o.sessions?.length) return o;
      o.sessions.pop();
      o.status = o.sessions.length ? 'in_progress' : 'queued';
      o.doneAt = undefined;
      if (!o.sessions.length) {
        o.executorId = undefined;
        o.startedAt = undefined;
      }
      return o;
    });
  }
}
