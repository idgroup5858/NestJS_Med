import { Injectable } from '@nestjs/common';
import { nowISO } from '../domain/dates';
import type { CommandResponse } from '../domain/api';
import type { CloseShiftInput, FixTaskMarkInput } from '../domain/inputs';
import type { ID, NurseShift, Staff, TaskMark } from '../domain/types';
import { StoreService } from '../store/store.service';
import { need } from './rules';

/**
 * Katta hamshira (va admin): hamshiralar ishini nazorat qilish. O'zi smena ochmaydi va vazifa belgilamaydi — faqat
 * unutilgan smenani yopadi va hamshira belgisini tuzatadi / o'chiradi (istalgan kun, kim qilgani yoziladi).
 */
@Injectable()
export class HeadNurseService {
  constructor(private readonly store: StoreService) {}

  /**
   * Hamshira yopishni unutgan smenani yopish. FaceID so'ralmaydi (hamshira terminal oldida emas). Yopilgan bo'lsa —
   * o'zgarmaydi (ikki marta bosilsa ham xato emas).
   */
  closeShift(me: Staff, id: ID, input: CloseShiftInput): Promise<CommandResponse<NurseShift>> {
    return this.store.run(me, { shifts: { ids: [id] } }, (d) => {
      const shift = need(
        d.shifts.find((s) => s.id === id),
        'Smena',
      );
      if (shift.closedAt) return shift;
      shift.closedAt = nowISO();
      shift.closedBy = me.id;
      const note = input.note?.trim();
      if (note) shift.note = note;
      return shift;
    });
  }

  /** Belgini tuzatish: yangi holat + sababi. Hamshiraning izohi va vaqti qoladi, tuzatgan — tokendan. */
  fixMark(me: Staff, key: string, input: FixTaskMarkInput): Promise<CommandResponse<TaskMark>> {
    return this.store.run(me, { taskMarks: { ids: [key] } }, (d) => {
      const mark = need(
        d.taskMarks.find((m) => m.id === key),
        'Belgi',
      );
      mark.status = input.status;
      mark.editedBy = me.id;
      mark.editedAt = nowISO();
      mark.editNote = input.note.trim();
      return mark;
    });
  }

  /** Noto'g'ri qo'yilgan belgini o'chirish: vazifa yana belgilanmagan bo'ladi (bugungi bo'lsa — hamshira qayta belgilaydi). */
  removeMark(me: Staff, key: string): Promise<CommandResponse<null>> {
    return this.store.run(me, { taskMarks: { ids: [key] } }, (d) => {
      need(
        d.taskMarks.find((m) => m.id === key),
        'Belgi',
      );
      d.taskMarks = d.taskMarks.filter((m) => m.id !== key);
      return null;
    });
  }
}
