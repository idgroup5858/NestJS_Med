import { Injectable } from '@nestjs/common';
import { In, type EntityManager } from 'typeorm';
import { fail } from '../common/errors';
import { FaceIdService } from '../faceid/faceid.service';
import { openShift, taskKey, tasksForDate } from '../domain/clinic';
import { nowISO, todayISO } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import type { CloseShiftInput, MarkTaskInput } from '../domain/inputs';
import type { NurseShift, Staff, TaskMark } from '../domain/types';
import { StoreService, type Scope } from '../store/store.service';
import { need, openShiftOf, stayRx } from './rules';

/**
 * Hamshira: smena va vazifa belgilari (vazifalar tayinlovdan hosil bo'ladi, faqat belgilari saqlanadi). FaceID yoqilgan
 * bo'lsa — smena terminalda «Kirish» dan, yopish «Chiqish» dan keyin 10 daqiqa ichida (`faceid.rules.ts`).
 */
@Injectable()
export class NurseService {
  constructor(
    private readonly store: StoreService,
    private readonly faceId: FaceIdService,
  ) {}

  openShift(me: Staff): Promise<CommandResponse<NurseShift>> {
    return this.store.run(me, { shifts: openShiftOf(me.id) }, async (d, ctx) => {
      const open = openShift(d, me.id);
      if (open) return open;
      if (d.settings.faceIdRequired && me.faceId) await this.faceId.assert('open', me.id, ctx.em);
      const shift: NurseShift = { id: ctx.uid('sh'), nurseId: me.id, openedAt: nowISO() };
      d.shifts.push(shift);
      return shift;
    });
  }

  closeShift(me: Staff, input: CloseShiftInput): Promise<CommandResponse<NurseShift | null>> {
    return this.store.run(me, { shifts: openShiftOf(me.id) }, async (d, ctx) => {
      const shift = openShift(d, me.id);
      if (!shift) return null;
      if (d.settings.faceIdRequired && me.faceId) await this.faceId.assert('close', me.id, ctx.em);
      shift.closedAt = nowISO();
      shift.note = input.note?.trim() || undefined;
      return shift;
    });
  }

  /**
   * Vazifani belgilash: smena ochiq, faqat bugungi va haqiqatan mavjud vazifa (hamshira ekranidagi ro'yxat bilan bir
   * xil qoida — `tasksForDate`: tayinlov shu kunda amalda, to'xtatilmagan, bemor chiqarilmagan; tahrirlangan bo'lsa —
   * eskisi bo'yicha berilgan doza yangisida yo'q). Boshqa hamshira belgilagan vazifa qayta belgilanmaydi (bir vaqtda
   * ikki hamshira bossa — ikkinchisiga xabar). Bajargan — so'rov yuborgan hamshira.
   */
  markTask(me: Staff, input: MarkTaskInput): Promise<CommandResponse<TaskMark>> {
    const id = taskKey(input.rxId, input.date, input.time);
    const scope = async (em: EntityManager): Promise<Scope> => {
      const { stayId, ids } = await stayRx(em, input.rxId);
      return {
        shifts: openShiftOf(me.id),
        taskMarks: { where: { prescriptionId: In(ids), date: input.date } },
        prescriptions: { ids },
        stays: { ids: stayId ? [stayId] : [] },
        // vazifa ro'yxati bemor ismini ham oladi — bu yerda kerak emas
        patients: 'none',
      };
    };
    return this.store.run(me, scope, (d) => {
      if (!openShift(d, me.id)) fail('shift_required');
      if (input.date !== todayISO()) fail('task_date');
      need(
        d.prescriptions.find((x) => x.id === input.rxId),
        'Tayinlov',
      );
      const task = need(
        tasksForDate(d, input.date).find((t) => t.key === id),
        'Vazifa',
      );
      if (task.mark && task.mark.nurseId !== me.id) fail('task_marked');
      const mark: TaskMark = {
        id,
        prescriptionId: input.rxId,
        date: input.date,
        time: input.time,
        status: input.status,
        nurseId: me.id,
        at: nowISO(),
        note: input.note?.trim() || undefined,
      };
      d.taskMarks = d.taskMarks.filter((m) => m.id !== id);
      d.taskMarks.push(mark);
      return mark;
    });
  }

  /** Belgini bekor qilish: smena ochiq, faqat bugungi va faqat o'zi qo'ygan belgi (o'tgan kunlar tarixi o'zgarmaydi). */
  unmarkTask(me: Staff, key: string): Promise<CommandResponse<null>> {
    return this.store.run(me, { shifts: openShiftOf(me.id), taskMarks: { ids: [key] } }, (d) => {
      if (!openShift(d, me.id)) fail('shift_required');
      const mark = d.taskMarks.find((m) => m.id === key);
      if (!mark) return null;
      if (mark.date !== todayISO()) fail('task_date');
      if (mark.nurseId !== me.id) fail('not_own_mark');
      d.taskMarks = d.taskMarks.filter((m) => m.id !== key);
      return null;
    });
  }
}
