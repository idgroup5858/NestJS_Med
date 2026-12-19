import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { fail } from '../common/errors';
import { PaymentRow } from '../database/entities';
import { monthOf, monthRange, payrollMonth } from '../domain/clinic';
import { nowISO, todayISO } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import type { ClosePayrollInput } from '../domain/inputs';
import type { ID, PaymentLine, Staff } from '../domain/types';
import { StoreService, type Scope } from '../store/store.service';
import { createdBetween, need } from './rules';

/**
 * Oy bo'yicha hisob uchun kerakli yozuvlar: shu oydagi to'lovlar, oy yozuvlari va to'lov qatorlari ko'rsatgan
 * qabul / yo'llanma / statsionar (ulush kimga tegishli ekanini aniqlash uchun). Statsionar — palata qatori va
 * yakuniy hisob chekining statsionari (qabulxona kiritgan statsionar yo'llanmasining ulushi davolovchi vrachga —
 * `orderReferrer`).
 */
async function monthScope(em: EntityManager, month: string): Promise<Scope> {
  const { from, to } = monthRange(month);
  const createdAt = createdBetween(from, to);
  const payments = await em.find(PaymentRow, { where: { createdAt }, select: { id: true, lines: true, stayId: true } });
  const refs = { visit: new Set<ID>(), order: new Set<ID>(), room: new Set<ID>() };
  for (const p of payments) {
    for (const line of p.lines as PaymentLine[]) refs[line.kind]?.add(line.refId);
    if (p.stayId) refs.room.add(p.stayId);
  }
  return {
    payments: { where: { createdAt } },
    payrolls: { where: { month } },
    visits: { ids: [...refs.visit] },
    orders: { ids: [...refs.order] },
    stays: { ids: [...refs.room] },
  };
}

/** Vrachlar ulushi va oylik: oyni yopish (foiz va summa muzlatiladi), to'landi belgisi, qayta ochish. */
@Injectable()
export class PayrollService {
  constructor(private readonly store: StoreService) {}

  /** Hali yopilmagan xodimlar uchun (yoki faqat `staffIds`) oylik yozuvi. Yaratilgan yozuvlar sonini qaytaradi. */
  close(me: Staff, input: ClosePayrollInput): Promise<CommandResponse<number>> {
    // kelajakdagi oyni yopib bo'lmaydi: nol summali yozuvlar muzlab qolardi va keyingi to'lovlar hisobga kirmasdi
    if (input.month > monthOf(todayISO())) fail('invalid_input', 'month');
    return this.store.run(
      me,
      (em) => monthScope(em, input.month),
      (d, ctx) => {
        let n = 0;
        for (const row of payrollMonth(d, input.month)) {
          if (row.record) continue;
          if (input.staffIds && !input.staffIds.includes(row.staffId)) continue;
          d.payrolls.push({
            id: ctx.uid('pr'),
            month: input.month,
            staffId: row.staffId,
            percent: row.percent,
            referralPercents: row.referralPercents,
            base: row.base,
            amount: row.amount,
            parts: row.parts,
            closedAt: nowISO(),
            closedBy: me.id,
          });
          n += 1;
        }
        return n;
      },
    );
  }

  /** Yopilgan oylikni "to'landi" deb belgilash (yoki bekor qilish). */
  setPaid(me: Staff, id: ID, paid: boolean): Promise<CommandResponse<null>> {
    return this.store.run(me, { payrolls: { ids: [id] } }, (d) => {
      const r = need(
        d.payrolls.find((x) => x.id === id),
        'Oylik',
      );
      if (paid) {
        r.paidAt = nowISO();
        r.paidBy = me.id;
      } else {
        delete r.paidAt;
        delete r.paidBy;
      }
      return null;
    });
  }

  /** Yopilgan oylikni qayta ochish (faqat to'lanmagan bo'lsa) — yana jonli hisob. */
  reopen(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { payrolls: { ids: [id] } }, (d) => {
      const i = d.payrolls.findIndex((x) => x.id === id);
      if (i < 0) return null;
      if (d.payrolls[i].paidAt) fail('payroll_paid');
      d.payrolls.splice(i, 1);
      return null;
    });
  }
}
