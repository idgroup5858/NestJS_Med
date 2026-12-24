import { Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { fail } from '../common/errors';
import { currentBed, planRxEdit, roomRate, sameTreatment } from '../domain/clinic';
import { nowISO, nowMs } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import type {
  AdmitInput,
  DiaryInput,
  DischargeInput,
  MoveBedInput,
  PatchBody,
  PrescriptionInput,
  PrescriptionPatch,
  VisitPatch,
} from '../domain/inputs';
import type { Db, ID, Prescription, Room, Staff, Stay, StayNote, Visit } from '../domain/types';
import { StoreService, type Scope } from '../store/store.service';
import { applyPatch, assertVisitWork, bedTaken, need, plain, stayRx } from './rules';

/** Palata faol va o'rin raqami 1..sig'im oralig'ida. */
function usableRoom(d: Db, roomId: ID, bed: number): Room {
  const room = need(
    d.rooms.find((r) => r.id === roomId),
    'Palata',
  );
  if (!room.active || !Number.isInteger(bed) || bed < 1 || bed > room.capacity) fail('room_inactive');
  return room;
}

/** Vrach: qabul (boshlash, saqlash, yakunlash), statsionar (yotqizish, ko'chirish, kundalik, chiqarish), tayinlovlar. */
@Injectable()
export class DoctorService {
  constructor(private readonly store: StoreService) {}

  // ─────────────────────────── qabul ───────────────────────────

  startVisit(me: Staff, id: ID): Promise<CommandResponse<Visit>> {
    return this.store.run(me, { visits: { ids: [id] } }, (d) => {
      const v = need(
        d.visits.find((x) => x.id === id),
        'Qabul',
      );
      assertVisitWork(me, v);
      if (v.status === 'waiting') {
        v.status = 'in_progress';
        v.startedAt = nowISO();
      }
      return v;
    });
  }

  saveVisit(me: Staff, id: ID, body: PatchBody<VisitPatch>): Promise<CommandResponse<Visit>> {
    return this.store.run(me, { visits: { ids: [id] } }, (d) => {
      const v = need(
        d.visits.find((x) => x.id === id),
        'Qabul',
      );
      assertVisitWork(me, v);
      applyPatch(v, plain(body.patch), body.unset);
      return v;
    });
  }

  finishVisit(me: Staff, id: ID, body: PatchBody<VisitPatch>): Promise<CommandResponse<Visit>> {
    return this.store.run(me, { visits: { ids: [id] } }, (d) => {
      const v = need(
        d.visits.find((x) => x.id === id),
        'Qabul',
      );
      assertVisitWork(me, v);
      applyPatch(v, plain(body.patch), body.unset);
      v.status = 'done';
      v.startedAt ??= nowISO();
      v.finishedAt = nowISO();
      return v;
    });
  }

  // ─────────────────────────── statsionar ───────────────────────────

  /** Yotqizish: davolovchi vrach — so'rov yuborgan xodim. Bemor allaqachon yotgan bo'lsa yoki o'rin band — xato. */
  admit(me: Staff, input: AdmitInput): Promise<CommandResponse<Stay>> {
    return this.store.run(
      me,
      {
        stays: { where: { status: 'active' } },
        patients: { ids: [input.patientId] },
        ...(input.visitId && { visits: { ids: [input.visitId] } }),
      },
      (d, ctx) => {
        need(
          d.patients.find((p) => p.id === input.patientId),
          'Bemor',
        );
        const room = usableRoom(d, input.roomId, input.bed);
        if (d.stays.some((s) => s.patientId === input.patientId && s.status === 'active')) fail('already_admitted');
        if (bedTaken(d.stays, room.id, input.bed)) fail('bed_taken');
        const visit = input.visitId
          ? need(
              d.visits.find((x) => x.id === input.visitId),
              'Qabul',
            )
          : undefined;
        if (visit && visit.patientId !== input.patientId) fail('wrong_patient');
        const type = d.roomTypes.find((t) => t.id === room.roomTypeId);
        d.counters.stay += 1;
        const at = nowISO();
        const withCompanion = input.withCompanion && !!type?.priceWithCompanion;
        const stay: Stay = {
          id: ctx.uid('s'),
          no: d.counters.stay,
          patientId: input.patientId,
          doctorId: me.id,
          visitId: input.visitId,
          admittedAt: at,
          status: 'active',
          dayCare: !!type?.dayCare,
          withCompanion,
          emergency: input.emergency,
          transport: input.transport,
          beds: [{ roomId: room.id, bed: input.bed, from: at, rate: roomRate(type, input.withCompanion) }],
          admissionDiagnosis: plain(input.diagnosis),
          diary: [],
          settled: false,
        };
        d.stays.push(stay);
        if (visit) visit.stayId = stay.id;
        return stay;
      },
    );
  }

  /** Boshqa palata / o'ringa o'tkazish (yoki qarovchi qo'shish / olib tashlash). */
  moveBed(me: Staff, stayId: ID, input: MoveBedInput): Promise<CommandResponse<Stay>> {
    return this.store.run(me, { stays: { where: [{ status: 'active' }, { id: stayId }] } }, (d) => {
      const stay = need(
        d.stays.find((s) => s.id === stayId),
        'Statsionar',
      );
      if (stay.status !== 'active') fail('stay_closed');
      const room = usableRoom(d, input.roomId, input.bed);
      if (bedTaken(d.stays, room.id, input.bed, stay.id)) fail('bed_taken');
      const type = d.roomTypes.find((t) => t.id === room.roomTypeId);
      const at = nowISO();
      const cur = currentBed(stay);
      if (cur && !cur.to) cur.to = at;
      const companion = (input.withCompanion ?? stay.withCompanion) && !!type?.priceWithCompanion;
      stay.withCompanion = companion;
      stay.dayCare = !!type?.dayCare;
      stay.beds.push({ roomId: room.id, bed: input.bed, from: at, rate: roomRate(type, companion) });
      return stay;
    });
  }

  addDiary(me: Staff, stayId: ID, input: DiaryInput): Promise<CommandResponse<Stay>> {
    return this.addNote(me, stayId, input, 'diary');
  }

  /** Bo'lim shifokorlarining ko'rigi (tekshirish va davolash rejasi) — istalgan vrach yozadi. */
  addStayExam(me: Staff, stayId: ID, input: DiaryInput): Promise<CommandResponse<Stay>> {
    return this.addNote(me, stayId, input, 'exams');
  }

  private addNote(me: Staff, stayId: ID, input: DiaryInput, kind: 'diary' | 'exams'): Promise<CommandResponse<Stay>> {
    const text = input.text.trim();
    if (!text) fail('invalid_input', 'text');
    return this.store.run(me, { stays: { ids: [stayId] } }, (d, ctx) => {
      const stay = need(
        d.stays.find((s) => s.id === stayId),
        'Statsionar',
      );
      // chiqarilgan bemorning kasallik tarixi yopiq (UI ham kundalikni faqat faol bemorga ko'rsatadi)
      if (stay.status !== 'active') fail('stay_closed');
      stay[kind] = [...(stay[kind] ?? []), { id: ctx.uid('d'), at: nowISO(), doctorId: me.id, text }];
      return stay;
    });
  }

  editNote(me: Staff, stayId: ID, kind: 'diary' | 'exams', noteId: ID, input: DiaryInput): Promise<CommandResponse<Stay>> {
    const text = input.text.trim();
    if (!text) fail('invalid_input', 'text');
    return this.changeNote(me, stayId, kind, noteId, (notes, note) => notes.map((n) => (n === note ? { ...n, text, editedAt: nowISO() } : n)));
  }

  removeNote(me: Staff, stayId: ID, kind: 'diary' | 'exams', noteId: ID): Promise<CommandResponse<Stay>> {
    return this.changeNote(me, stayId, kind, noteId, (notes, note) => notes.filter((n) => n !== note));
  }

  /** Yozuvni faqat uni kiritgan vrach (yoki admin) o'zgartiradi, faqat bemor yotgan paytda. */
  private changeNote(
    me: Staff,
    stayId: ID,
    kind: 'diary' | 'exams',
    noteId: ID,
    change: (notes: StayNote[], note: StayNote) => StayNote[],
  ): Promise<CommandResponse<Stay>> {
    return this.store.run(me, { stays: { ids: [stayId] } }, (d) => {
      const stay = need(
        d.stays.find((s) => s.id === stayId),
        'Statsionar',
      );
      if (stay.status !== 'active') fail('stay_closed');
      const notes = stay[kind] ?? [];
      const note = need(
        notes.find((n) => n.id === noteId),
        'Yozuv',
      );
      if (me.role !== 'admin' && note.doctorId !== me.id) fail('not_author');
      stay[kind] = change(notes, note);
      return stay;
    });
  }

  /** Chiqarish: yakuniy tashxis va natija; faol tayinlovlar to'xtatiladi. To'lov — kassada (settleStay). */
  discharge(me: Staff, stayId: ID, input: DischargeInput): Promise<CommandResponse<Stay>> {
    return this.store.run(me, { stays: { ids: [stayId] }, prescriptions: { where: { stayId } } }, (d) => {
      const stay = need(
        d.stays.find((s) => s.id === stayId),
        'Statsionar',
      );
      if (stay.status !== 'active') fail('stay_closed');
      const at = nowISO();
      stay.status = 'discharged';
      stay.dischargedAt = at;
      stay.finalDiagnosis = plain(input.finalDiagnosis);
      stay.outcome = input.outcome;
      const cur = currentBed(stay);
      if (cur && !cur.to) cur.to = at;
      for (const rx of d.prescriptions)
        if (rx.stayId === stayId && rx.status === 'active') {
          rx.status = 'stopped';
          rx.stoppedAt = at;
        }
      return stay;
    });
  }

  // ─────────────────────────── tayinlovlar ───────────────────────────

  addPrescription(me: Staff, input: PrescriptionInput): Promise<CommandResponse<Prescription>> {
    return this.store.run(
      me,
      {
        prescriptions: 'none',
        patients: { ids: [input.patientId] },
        ...(input.stayId && { stays: { ids: [input.stayId] } }),
        ...(input.visitId && { visits: { ids: [input.visitId] } }),
      },
      (d, ctx) => {
        need(
          d.patients.find((p) => p.id === input.patientId),
          'Bemor',
        );
        if (input.stayId) {
          const stay = need(
            d.stays.find((s) => s.id === input.stayId),
            'Statsionar',
          );
          if (stay.patientId !== input.patientId) fail('wrong_patient');
          if (stay.status !== 'active') fail('stay_closed');
        }
        if (input.visitId) {
          const v = need(
            d.visits.find((x) => x.id === input.visitId),
            'Qabul',
          );
          if (v.patientId !== input.patientId) fail('wrong_patient');
        }
        const rx: Prescription = {
          ...plain(input),
          doctorId: me.id,
          times: [...new Set(input.times)].sort(),
          note: input.note?.trim() || undefined,
          id: ctx.uid('rx'),
          createdAt: nowISO(),
          status: 'active',
        };
        d.prescriptions.push(rx);
        return rx;
      },
    );
  }

  /**
   * Tayinlovni tahrirlash (`planRxEdit` — forma ham shu qoida bilan oldindan ko'rsatadi): boshlanmagani joyida o'zgaradi;
   * boshlangani (belgi qo'yilgan) — to'xtab, belgilari bilan tarixda qoladi, o'rniga yangisi ochiladi. Bajarilgan ish
   * o'zgarib qolmaydi va bugun belgilangan vaqt ikkinchi marta chiqmaydi. Javob — amaldagi tayinlov (o'zi yoki yangisi).
   */
  editPrescription(me: Staff, id: ID, body: PatchBody<PrescriptionPatch>): Promise<CommandResponse<Prescription>> {
    const scope = async (em: EntityManager): Promise<Scope> => {
      const { stayId, ids } = await stayRx(em, id);
      return {
        prescriptions: { ids },
        taskMarks: { where: { prescriptionId: In(ids) } },
        stays: { ids: stayId ? [stayId] : [] },
      };
    };
    return this.store.run(me, scope, (d, ctx) => {
      const rx = need(
        d.prescriptions.find((x) => x.id === id),
        'Tayinlov',
      );
      const stay = rx.stayId
        ? need(
            d.stays.find((s) => s.id === rx.stayId),
            'Statsionar',
          )
        : undefined;
      if (stay && stay.status !== 'active') fail('stay_closed');
      if (rx.status === 'stopped') fail('rx_stopped');

      const next: Prescription = { ...rx };
      applyPatch(next, plain(body.patch), body.unset);
      next.drug = next.drug.trim();
      if (!next.drug) fail('invalid_input', 'drug');
      next.times = [...new Set(next.times)].sort();
      next.note = next.note?.trim() || undefined;

      const now = new Date(nowMs());
      const plan = planRxEdit(d, stay, rx, next, now);
      if (plan.kind === 'days') fail('rx_days', `days >= ${plan.min}`);
      // hamshira savol bilan kimga murojaat qilsin: davolashni o'zgartirgan vrach (admin tuzatsa — vrach o'sha-o'sha)
      const doctorId = me.role === 'doctor' ? me.id : rx.doctorId;
      if (plan.kind === 'update') {
        if (!sameTreatment(rx, next)) next.doctorId = doctorId;
        return Object.assign(rx, next, { createdAt: plan.createdAt });
      }
      const at = now.toISOString();
      const fresh: Prescription = {
        ...next,
        id: ctx.uid('rx'),
        doctorId,
        createdAt: at,
        startDate: plan.startDate,
        days: plan.days,
        replacesId: rx.id,
      };
      rx.status = 'stopped';
      rx.stoppedAt = at;
      d.prescriptions.push(fresh);
      return fresh;
    });
  }

  stopPrescription(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { prescriptions: { where: [{ id }, { replacesId: id }] } }, (d) => {
      const rx = need(
        d.prescriptions.find((x) => x.id === id),
        'Tayinlov',
      );
      // orada tahrirlangan: dori yangi tayinlovda davom etyapti — «to'xtatildi» deb bo'lmaydi
      if (d.prescriptions.some((x) => x.replacesId === id)) fail('rx_stopped');
      if (rx.status === 'stopped') return null;
      rx.status = 'stopped';
      rx.stoppedAt = nowISO();
      return null;
    });
  }
}
