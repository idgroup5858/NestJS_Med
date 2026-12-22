import { Injectable } from '@nestjs/common';
import { fail } from '../common/errors';
import { consultPrice, followUpInfo, orderQtySuffix, stayBill } from '../domain/clinic';
import { nowISO, todayISO } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import { patientSourceProblem, type CreateOrdersInput, type CreateVisitInput, type PatchBody, type PatientInput, type PayInput, type SettleStayInput } from '../domain/inputs';
import { buildCheckout, checkoutProblem, discountFromPercent, discountLimit, type CheckoutInput } from '../domain/payments';
import type { Db, ID, LText, Order, Patient, Payment, PaymentLine, Staff, Visit } from '../domain/types';
import { StoreService } from '../store/store.service';
import { applyPatch, need, plain } from './rules';

/** Chek qatori nomi: xizmat + miqdor ("Massaj — 10 seans × 3 birlik"). */
const orderLineTitle = (o: Order): LText => ({ uz: o.title.uz + orderQtySuffix(o, 'uz'), ru: o.title.ru + orderQtySuffix(o, 'ru') });

/** Manba tafsiloti: bo'sh matn — yo'q; klinika / «boshqa» da majburiy, manbasiz — bo'lmaydi (`invalid_input`). */
function checkSource(p: Patient): void {
  const note = p.sourceNote?.trim();
  if (note) p.sourceNote = note;
  else delete p.sourceNote;
  const problem = patientSourceProblem(p);
  if (problem) fail('invalid_input', problem);
}

/** Chek maydonlari: avval tekshiruv (`payment_invalid` + sabab), keyin yig'ish. */
function checkout(lines: PaymentLine[], input: CheckoutInput, limit: number) {
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const problem = checkoutProblem(subtotal, input, limit);
  if (problem) fail('payment_invalid', problem);
  // foizli chegirma kassir ko'rgan jami bo'yicha hisoblangan: serverdagi jamidan boshqacha chiqsa — ekran eskirgan
  const d = input.discount;
  if (d && d.amount > 0 && d.percent != null && discountFromPercent(subtotal, d.percent) !== d.amount) fail('stale', 'discount_percent');
  return buildCheckout(lines, plain(input), limit);
}

/**
 * Qabulxona va kassa: bemor, qabulga yozish, yo'llanma, to'lov, statsionar hisob-kitobi.
 * Mantiq frontenddagi `data/actions.ts` (UI bosqichi) bilan bir xil + server tekshiruvlari.
 */
@Injectable()
export class ReceptionService {
  constructor(private readonly store: StoreService) {}

  // ─────────────────────────── bemor ───────────────────────────

  createPatient(me: Staff, input: PatientInput): Promise<CommandResponse<Patient>> {
    return this.store.run(me, { patients: 'none' }, (d, ctx) => {
      d.counters.card += 1;
      const patient: Patient = { ...plain(input), id: ctx.uid('p'), cardNo: d.counters.card, createdAt: nowISO(), createdBy: me.id };
      checkSource(patient);
      d.patients.push(patient);
      return patient;
    });
  }

  updatePatient(me: Staff, id: ID, body: PatchBody<Partial<PatientInput>>): Promise<CommandResponse<Patient>> {
    return this.store.run(me, { patients: { ids: [id] } }, (d) => {
      const p = need(
        d.patients.find((x) => x.id === id),
        'Bemor',
      );
      applyPatch(p, plain(body.patch), body.unset);
      checkSource(p);
      return p;
    });
  }

  // ─────────────────────────── qabulga yozish ───────────────────────────

  /** Qabulga yozish: qayta ko'rik bo'lsa (`freeFollowUpDays` ichida) — bepul, aks holda kassada to'lanadi. */
  createVisit(me: Staff, input: CreateVisitInput): Promise<CommandResponse<Visit>> {
    const date = todayISO();
    return this.store.run(
      me,
      {
        // navbat raqami (shu kun, shu vrach) va qayta ko'rik (shu bemor, shu vrach) uchun
        visits: { where: [{ doctorId: input.doctorId, date }, { patientId: input.patientId, doctorId: input.doctorId }] },
        patients: { ids: [input.patientId] },
      },
      (d, ctx) => {
        need(
          d.patients.find((p) => p.id === input.patientId),
          'Bemor',
        );
        const doctor = d.staff.find((s) => s.id === input.doctorId && s.role === 'doctor' && s.active) ?? fail('not_found', 'Vrach');
        const fu = followUpInfo(d, input.patientId, doctor.id, date);
        const queueNo = d.visits.filter((v) => v.doctorId === doctor.id && v.date === date).reduce((m, v) => Math.max(m, v.queueNo), 0) + 1;
        const visit: Visit = {
          id: ctx.uid('v'),
          patientId: input.patientId,
          doctorId: doctor.id,
          queueNo,
          date,
          createdAt: nowISO(),
          createdBy: me.id,
          followUp: fu.free,
          intent: input.intent ?? 'ambulatory',
          price: fu.free ? 0 : consultPrice(d, doctor),
          payment: fu.free ? 'free' : 'unpaid',
          status: 'waiting',
          diagnoses: [],
        };
        d.visits.push(visit);
        return visit;
      },
    );
  }

  /** Bekor qilish — faqat kutayotgan va to'lanmagan qabul (to'langanini qaytarish — keyingi bosqich). */
  cancelVisit(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { visits: { ids: [id] } }, (d) => {
      const v = need(
        d.visits.find((x) => x.id === id),
        'Qabul',
      );
      if (v.status === 'cancelled') return null;
      if (v.status !== 'waiting' || v.payment === 'paid') fail('cannot_cancel');
      v.status = 'cancelled';
      return null;
    });
  }

  // ─────────────────────────── yo'llanmalar ───────────────────────────

  /**
   * Xizmatlarga yo'llanma. Faol statsionar bemor bo'lsa ([stayId]) — chiqishda hisoblanadi va darhol navbatga
   * tushadi; aks holda kassada to'lanishi kerak. Yo'llagan — so'rov yuborgan xodim.
   */
  createOrders(me: Staff, input: CreateOrdersInput): Promise<CommandResponse<Order[]>> {
    return this.store.run(
      me,
      {
        orders: 'none',
        patients: { ids: [input.patientId] },
        ...(input.stayId && { stays: { ids: [input.stayId] } }),
        ...(input.visitId && { visits: { ids: [input.visitId] } }),
      },
      (d, ctx) => {
        need(
          d.patients.find((p) => p.id === input.patientId),
          'Bemor',
        );
        if (input.visitId) {
          const v = need(
            d.visits.find((x) => x.id === input.visitId),
            'Qabul',
          );
          if (v.patientId !== input.patientId) fail('wrong_patient');
        }
        const stay = input.stayId ? d.stays.find((s) => s.id === input.stayId && s.status === 'active') : undefined;
        if (stay && stay.patientId !== input.patientId) fail('wrong_patient');
        const created: Order[] = [];
        for (const item of input.items) {
          const service = need(
            d.services.find((s) => s.id === item.serviceId),
            'Xizmat',
          );
          const qty = Math.max(1, Math.round(item.qty ?? 1));
          const units = service.perUnit ? Math.max(1, Math.round(item.units ?? 1)) : undefined;
          d.counters.order += 1;
          const order: Order = {
            id: ctx.uid('o'),
            no: d.counters.order,
            patientId: input.patientId,
            serviceId: service.id,
            category: service.category,
            title: { ...service.name },
            unitPrice: service.price,
            qty,
            units,
            total: service.price * (units ?? 1) * qty,
            createdAt: nowISO(),
            orderedBy: me.id,
            visitId: input.visitId,
            stayId: stay?.id,
            billing: stay ? 'stay' : 'prepaid',
            paid: false,
            status: stay ? 'queued' : 'unpaid',
            note: item.note?.trim() || undefined,
          };
          d.orders.push(order);
          created.push(order);
        }
        return created;
      },
    );
  }

  /** Bekor qilish — faqat to'lanmagan va boshlanmagan yo'llanma. */
  cancelOrder(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { orders: { ids: [id] } }, (d) => {
      const o = need(
        d.orders.find((x) => x.id === id),
        'Buyurtma',
      );
      if (o.status === 'cancelled') return null;
      const open = o.status === 'unpaid' || (o.billing === 'stay' && o.status === 'queued' && !o.sessions?.length);
      if (o.paid || !open) fail('cannot_cancel');
      o.status = 'cancelled';
      return null;
    });
  }

  // ─────────────────────────── kassa ───────────────────────────

  /**
   * Ambulator to'lov: tanlangan qabullar va yo'llanmalar. Ulardan biri allaqachon to'langan / bekor qilingan bo'lsa
   * (ikkinchi kassir, eskirgan ekran) — `stale`: summa kassir ko'rganidan boshqacha bo'lib qolmasin.
   */
  pay(me: Staff, input: PayInput): Promise<CommandResponse<Payment>> {
    return this.store.run(
      me,
      {
        visits: { ids: input.visitIds },
        orders: { ids: input.orderIds },
        payments: 'none',
        patients: { ids: [input.patientId] },
      },
      (d, ctx) => {
        need(
          d.patients.find((p) => p.id === input.patientId),
          'Bemor',
        );
        const limit = discountLimit(d.settings, me.role);
        const lines: PaymentLine[] = [];
        const stale: ID[] = [];
        for (const id of new Set(input.visitIds)) {
          const v = need(
            d.visits.find((x) => x.id === id),
            'Qabul',
          );
          if (v.patientId !== input.patientId) fail('wrong_patient');
          if (v.payment !== 'unpaid' || v.status === 'cancelled') {
            stale.push(v.id);
            continue;
          }
          const doctor = d.staff.find((s) => s.id === v.doctorId);
          v.payment = 'paid';
          const title: LText = {
            uz: `Vrach ko'rigi — ${doctor?.fullName ?? ''}`,
            ru: `Приём врача — ${doctor?.fullName ?? ''}`,
          };
          lines.push({ kind: 'visit', refId: v.id, title, amount: v.price });
        }
        for (const id of new Set(input.orderIds)) {
          const o = need(
            d.orders.find((x) => x.id === id),
            'Buyurtma',
          );
          if (o.patientId !== input.patientId) fail('wrong_patient');
          if (o.paid || o.billing !== 'prepaid' || o.status === 'cancelled') {
            stale.push(o.id);
            continue;
          }
          o.paid = true;
          if (o.status === 'unpaid') o.status = 'queued';
          lines.push({ kind: 'order', refId: o.id, title: orderLineTitle(o), amount: o.total });
        }
        if (!lines.length) fail('nothing_to_pay');
        if (stale.length) fail('stale', stale.join(','));
        const co = checkout(lines, input.checkout, limit);
        d.counters.payment += 1;
        const payment: Payment = {
          id: ctx.uid('pay'),
          no: d.counters.payment,
          patientId: input.patientId,
          ...co,
          createdAt: nowISO(),
          cashierId: me.id,
        };
        d.payments.push(payment);
        return payment;
      },
    );
  }

  /** Statsionardan chiqishdagi yakuniy hisob-kitob (palata + statsionar hisobidagi xizmatlar) — vrach chiqargandan keyin. */
  settleStay(me: Staff, stayId: ID, input: SettleStayInput): Promise<CommandResponse<Payment>> {
    return this.store.run(me, { stays: { ids: [stayId] }, orders: { where: { stayId } }, payments: 'none' }, (d, ctx) => {
      const stay = need(
        d.stays.find((s) => s.id === stayId),
        'Statsionar',
      );
      if (stay.settled) fail('already_settled');
      if (stay.status !== 'discharged') fail('not_discharged');
      const limit = discountLimit(d.settings, me.role);
      const bill = stayBill(d as Db, stay);
      const lines: PaymentLine[] = [];
      for (const l of bill.roomLines) {
        const type = d.roomTypes.find((t) => t.id === l.roomTypeId);
        lines.push({
          kind: 'room',
          refId: stay.id,
          title: {
            uz: `${l.roomNumber}-palata (${type?.name.uz ?? ''}): ${l.days} kun × ${l.rate}`,
            ru: `Палата ${l.roomNumber} (${type?.name.ru ?? ''}): ${l.days} дн. × ${l.rate}`,
          },
          amount: l.amount,
        });
      }
      for (const g of bill.groups)
        for (const o of g.orders) {
          o.paid = true;
          lines.push({ kind: 'order', refId: o.id, title: orderLineTitle(o), amount: o.total });
        }
      const co = checkout(lines, input.checkout, limit);
      d.counters.payment += 1;
      const payment: Payment = {
        id: ctx.uid('pay'),
        no: d.counters.payment,
        patientId: stay.patientId,
        ...co,
        createdAt: nowISO(),
        cashierId: me.id,
        stayId: stay.id,
      };
      d.payments.push(payment);
      stay.settled = true;
      stay.paymentId = payment.id;
      return payment;
    });
  }
}
