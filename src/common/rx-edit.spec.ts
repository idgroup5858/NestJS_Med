import { planRxEdit, rxIndex, rxTimesOn, tasksForDate, taskKey, type RxEditPlan } from '../domain/clinic';
import { atTime } from '../domain/dates';
import type { Db, Prescription, Stay, TaskMark, TaskStatus } from '../domain/types';

/**
 * Editing an inpatient prescription (`planRxEdit`) and the daily slots of the old and the new version (`rxTimesOn`).
 * One rule for the server, the nurse's task list and the prescription sheet, so it is checked with fixed times here;
 * the HTTP side is in `test/doctor.e2e-spec.ts` and `test/nurse.e2e-spec.ts`.
 *
 * "Today" is 2026-12-24 (Tashkent) unless a test says otherwise.
 */

const D = (day: number) => `2026-12-${String(day).padStart(2, '0')}`;
const TODAY = D(24);
const at = (time: string, date = TODAY) => atTime(date, time);
const iso = (time: string, date = TODAY) => at(time, date).toISOString();

/** A small clinic: one patient in a bed since the 18th, with prescriptions and nurse marks. */
class Ward {
  stay = { id: 's1', patientId: 'p1', admittedAt: iso('09:00', D(18)), status: 'active', beds: [] } as unknown as Stay;
  prescriptions: Prescription[] = [];
  taskMarks: TaskMark[] = [];
  private seq = 0;

  get db(): Db {
    return { stays: [this.stay], prescriptions: this.prescriptions, taskMarks: this.taskMarks, patients: [], rooms: [], floors: [] } as unknown as Db;
  }

  add(extra: Partial<Prescription> = {}): Prescription {
    const rx: Prescription = {
      id: `rx${++this.seq}`,
      patientId: 'p1',
      doctorId: 'd1',
      stayId: 's1',
      createdAt: iso('07:00'),
      drug: 'Seftriakson',
      dose: '1 g',
      route: 'im',
      times: ['08:00', '20:00'],
      startDate: TODAY,
      days: 5,
      status: 'active',
      ...extra,
    };
    this.prescriptions.push(rx);
    return rx;
  }

  mark(rx: Prescription, time: string, status: TaskStatus = 'done', date = TODAY): TaskMark {
    const mark: TaskMark = { id: taskKey(rx.id, date, time), prescriptionId: rx.id, date, time, status, nurseId: 'n1', at: iso(time, date) };
    this.taskMarks.push(mark);
    return mark;
  }

  undo(mark: TaskMark) {
    this.taskMarks = this.taskMarks.filter((m) => m !== mark);
  }

  plan(rx: Prescription, change: Partial<Prescription>, now: Date): RxEditPlan {
    return planRxEdit(this.db, rx.stayId ? this.stay : undefined, rx, { ...rx, ...change }, now);
  }

  /** What the server does with the plan (`DoctorService.editPrescription`). Returns the prescription now in force. */
  edit(rx: Prescription, change: Partial<Prescription>, now: Date): Prescription {
    const plan = this.plan(rx, change, now);
    if (plan.kind === 'days') throw new Error(`rx_days: ${plan.min}`);
    if (plan.kind === 'update') return Object.assign(rx, change, { createdAt: plan.createdAt });
    const fresh: Prescription = { ...rx, ...change, id: `rx${++this.seq}`, createdAt: now.toISOString(), startDate: plan.startDate, days: plan.days, replacesId: rx.id };
    Object.assign(rx, { status: 'stopped', stoppedAt: now.toISOString() });
    this.prescriptions.push(fresh);
    // the notice in the form promises exactly these times — they must be the ones the nurse gets
    expect(this.times(fresh)).toEqual(plan.today);
    return fresh;
  }

  times(rx: Prescription, date = TODAY): string[] {
    return rxTimesOn(rxIndex(this.db), rx, this.stay, date);
  }

  /** Slots still to be done (not marked), over all prescriptions of the patient: "drug dose@time". */
  pending(date = TODAY, now = at('12:00')): string[] {
    return tasksForDate(this.db, date, now)
      .filter((t) => !t.mark)
      .map((t) => `${t.rx.dose}@${t.time}`);
  }
}

let w: Ward;
beforeEach(() => {
  w = new Ward();
});

describe('nothing done yet: changed in place', () => {
  it('dose, drug, route and note of a fresh prescription', () => {
    const rx = w.add();
    expect(w.plan(rx, { dose: '2 g', drug: 'Ampitsillin', route: 'iv', note: 'sekin' }, at('07:20'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
  });

  it('times: a passed time that has just been added is not a missed task', () => {
    const rx = w.add({ createdAt: iso('09:00'), times: ['20:00'] });
    // 10:00 is within an hour of 09:00 (the original order), but more than an hour before the edit
    const plan = w.plan(rx, { times: ['10:00', '20:00'] }, at('12:00'));
    expect(plan).toMatchObject({ kind: 'update', createdAt: iso('12:00') });
    w.edit(rx, { times: ['10:00', '20:00'] }, at('12:00'));
    expect(w.times(rx)).toEqual(['20:00']);
    expect(w.times(rx, D(25))).toEqual(['10:00', '20:00']);
  });

  it('times: an overdue task stays when the other time is changed', () => {
    const rx = w.add();
    w.edit(rx, { times: ['08:00', '18:00'] }, at('12:00'));
    expect(w.prescriptions).toHaveLength(1);
    expect(w.pending()).toEqual(['1 g@08:00', '1 g@18:00']);
  });

  it('times: an overdue task and an added passed time cannot both be right in place — a new version', () => {
    const rx = w.add();
    const plan = w.plan(rx, { times: ['08:00', '10:00', '20:00'] }, at('12:00'));
    expect(plan).toMatchObject({ kind: 'replace', startDate: TODAY, days: 5, given: [], today: ['08:00', '20:00'] });
    w.edit(rx, { times: ['08:00', '10:00', '20:00'] }, at('12:00'));
    expect(w.pending()).toEqual(['1 g@08:00', '1 g@20:00']);
  });

  it('start date: moved to the future, and back to a past day without false missed tasks', () => {
    const rx = w.add();
    expect(w.plan(rx, { startDate: D(26) }, at('07:30'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
    const later = w.add({ createdAt: iso('19:00', D(23)), startDate: TODAY, times: ['09:00', '22:00'] });
    // 22:00 of the 23rd is after the prescription was written, but nobody could have done it: it started on the 24th
    expect(w.plan(later, { startDate: D(23) }, at('07:30'))).toMatchObject({ kind: 'update', createdAt: iso('07:30') });
  });

  it('a prescription entered by mistake with old dates can be corrected', () => {
    const rx = w.add({ startDate: D(20), days: 3, createdAt: iso('10:00') });
    expect(w.plan(rx, { startDate: TODAY }, at('10:05'))).toMatchObject({ kind: 'update' });
    expect(w.plan(rx, { days: 7 }, at('10:05'))).toMatchObject({ kind: 'update' });
    // still in the past: nothing would ever be given
    expect(w.plan(rx, { dose: '2 g' }, at('10:05'))).toEqual({ kind: 'days', min: 5 });
  });

  it('nothing left for the last day: more days are needed', () => {
    const rx = w.add({ createdAt: iso('10:00'), times: ['12:00'], days: 1 });
    expect(w.plan(rx, { times: ['11:00'] }, at('14:00'))).toEqual({ kind: 'days', min: 2 });
    // the overdue 12:00 is still to be done — with the new dose
    expect(w.plan(rx, { dose: '2 g' }, at('14:00'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
  });
});

describe('started: history is kept, a new version for the days left', () => {
  /** 20–24 December (5 days), given on every past day. */
  const course = (extra: Partial<Prescription> = {}) => {
    const rx = w.add({ startDate: D(20), days: 7, createdAt: iso('07:00', D(20)), ...extra });
    for (let d = 20; d < 24; d++) for (const t of rx.times) w.mark(rx, t, 'done', D(d));
    return rx;
  };

  it('new dose: the past days keep the old one, the rest of the course gets the new one', () => {
    const rx = course();
    expect(w.plan(rx, { dose: '2 g' }, at('07:30'))).toMatchObject({ kind: 'replace', startDate: TODAY, days: 3, given: [], today: ['08:00', '20:00'] });
    const fresh = w.edit(rx, { dose: '2 g' }, at('07:30'));
    expect(rx).toMatchObject({ dose: '1 g', status: 'stopped', stoppedAt: iso('07:30') });
    expect(w.times(rx, D(23))).toEqual(['08:00', '20:00']);
    expect(w.times(rx)).toEqual([]);
    expect(w.pending()).toEqual(['2 g@08:00', '2 g@20:00']);
    expect(w.pending(D(26))).toEqual(['2 g@08:00', '2 g@20:00']);
    expect(w.pending(D(27))).toEqual([]);
    expect(fresh.replacesId).toBe(rx.id);
  });

  it('a dose given today does not come back; the given one stays in the old version', () => {
    const rx = course();
    w.mark(rx, '08:00');
    expect(w.plan(rx, { dose: '2 g' }, at('08:20'))).toMatchObject({ given: ['08:00'], today: ['20:00'] });
    const fresh = w.edit(rx, { dose: '2 g' }, at('08:20'));
    expect(w.times(rx)).toEqual(['08:00']);
    expect(w.times(fresh)).toEqual(['20:00']);
    expect(w.pending()).toEqual(['2 g@20:00']);
  });

  it('the nurse undoes a wrong mark after the edit: the task is back, in the new version', () => {
    const rx = course();
    const mark = w.mark(rx, '08:00');
    const fresh = w.edit(rx, { dose: '2 g' }, at('08:20'));
    w.undo(mark);
    expect(w.times(rx)).toEqual([]);
    expect(w.times(fresh)).toEqual(['08:00', '20:00']);
  });

  it('given before its time, then edited: not lost from the old version and not repeated in the new one', () => {
    const rx = course({ times: ['14:00', '20:00'] });
    w.mark(rx, '14:00'); // marked at 13:50
    const fresh = w.edit(rx, { dose: '2 g' }, at('13:55'));
    expect(w.times(rx)).toEqual(['14:00']);
    expect(w.times(fresh)).toEqual(['20:00']);
  });

  it('refused or skipped: a marked time does not come back either, also when the mark is corrected later', () => {
    const rx = course();
    const mark = w.mark(rx, '08:00', 'refused');
    expect(w.plan(rx, { route: 'oral' }, at('08:20'))).toMatchObject({ given: [], today: ['20:00'] });
    mark.status = 'done';
    const fresh = w.edit(rx, { route: 'oral' }, at('08:20'));
    mark.status = 'skipped'; // the head nurse, on another day
    expect(w.times(fresh)).toEqual(['20:00']);
  });

  it('an overdue task moves to the new version instead of disappearing or doubling', () => {
    const rx = course();
    w.edit(rx, { dose: '2 g' }, at('15:00'));
    expect(w.pending(TODAY, at('15:00'))).toEqual(['2 g@08:00', '2 g@20:00']);
  });

  it('a time moved: the old overdue time is not left behind', () => {
    const rx = course();
    w.edit(rx, { times: ['09:00', '20:00'] }, at('08:45'));
    expect(w.pending()).toEqual(['1 g@09:00', '1 g@20:00']);
  });

  it('a time moved after the dose was given: the form can warn about the extra dose', () => {
    const rx = course();
    w.mark(rx, '08:00');
    expect(w.plan(rx, { times: ['09:00', '21:00'] }, at('08:30'))).toMatchObject({ given: ['08:00'], was: ['20:00'], today: ['09:00', '21:00'] });
    // the same in two steps: the second one is in place, but the dose given in the old version still counts
    const fresh = w.edit(rx, { dose: '2 g' }, at('08:20'));
    expect(w.plan(fresh, { times: ['09:00', '21:00'] }, at('08:30'))).toMatchObject({ kind: 'update', given: ['08:00'], was: ['20:00'], today: ['09:00', '21:00'] });
  });

  it('several edits on one day: what was given stays given', () => {
    const a = course({ times: ['08:00', '14:00', '20:00'] });
    w.mark(a, '08:00');
    const b = w.edit(a, { dose: '2 g' }, at('09:00'));
    w.mark(b, '14:00');
    const c = w.edit(b, { dose: '3 g' }, at('14:10'));
    expect(w.plan(c, { dose: '4 g' }, at('14:20'))).toMatchObject({ kind: 'update', createdAt: c.createdAt });
    expect([w.times(a), w.times(b), w.times(c)]).toEqual([['08:00'], ['14:00'], ['20:00']]);
    expect(w.pending()).toEqual(['3 g@20:00']);
    // edited once more after a mark on the third one
    w.mark(c, '20:00');
    const d = w.edit(c, { dose: '5 g' }, at('20:10'));
    expect(w.times(d)).toEqual([]);
    expect(w.times(d, D(25))).toEqual(['08:00', '14:00', '20:00']);
  });

  it('a time dropped and put back on the same day: given stays given', () => {
    const a = course();
    w.mark(a, '08:00');
    const b = w.edit(a, { times: ['20:00'] }, at('08:10'));
    const c = w.edit(b, { times: ['08:00', '20:00'] }, at('08:15'));
    expect(w.times(c)).toEqual(['20:00']);
  });

  it('the new version is corrected in place while nothing is done in it', () => {
    const rx = course();
    w.mark(rx, '08:00');
    const fresh = w.edit(rx, { dose: '2 g' }, at('08:20'));
    expect(w.edit(fresh, { dose: '3 g' }, at('08:25'))).toBe(fresh);
    expect(w.prescriptions).toHaveLength(2);
    expect(w.times(fresh)).toEqual(['20:00']);
    // the time it was written may move to "now" — the link to the old version still works
    w.edit(fresh, { times: ['08:00', '10:00', '20:00'] }, at('11:30'));
    expect(w.prescriptions).toHaveLength(2);
    expect(w.times(fresh)).toEqual(['20:00']);
  });

  it('past days without any mark are history too', () => {
    const rx = w.add({ startDate: D(22), createdAt: iso('07:00', D(22)) });
    expect(w.plan(rx, { dose: '2 g' }, at('07:30'))).toMatchObject({ kind: 'replace', startDate: TODAY, days: 3 });
    // written yesterday evening for today: not started yet
    const fresh = w.add({ startDate: TODAY, createdAt: iso('19:00', D(23)) });
    expect(w.plan(fresh, { dose: '2 g' }, at('07:30'))).toMatchObject({ kind: 'update', createdAt: fresh.createdAt });
  });

  it('starts later: the old version stops now, the new one begins on its day', () => {
    const rx = course();
    w.mark(rx, '08:00');
    const change = { dose: '2 g', startDate: D(26), days: 3 };
    expect(w.plan(rx, change, at('10:00'))).toMatchObject({ kind: 'replace', startDate: D(26), days: 3, given: ['08:00'], was: ['20:00'], today: [] });
    w.edit(rx, change, at('10:00'));
    expect([24, 25, 26, 28, 29].map((d) => w.pending(D(d)))).toEqual([[], [], ['2 g@08:00', '2 g@20:00'], ['2 g@08:00', '2 g@20:00'], []]);
  });

  it('starts later: a missed time of today stays with the old version', () => {
    const rx = course();
    const fresh = w.edit(rx, { dose: '2 g', startDate: D(25) }, at('10:00'));
    expect([w.times(rx), w.times(fresh)]).toEqual([['08:00'], []]);
    // back to today: it goes to the new version again
    expect(w.edit(fresh, { startDate: TODAY }, at('10:30'))).toBe(fresh);
    expect([w.times(rx), w.times(fresh)]).toEqual([[], ['08:00', '20:00']]);
  });

  it('the start of the new version is moved there and back: never two versions on one day, a given dose is not repeated', () => {
    const rx = course();
    w.mark(rx, '08:00');
    const fresh = w.edit(rx, { dose: '2 g', startDate: D(25) }, at('08:20'));
    expect(w.edit(fresh, { startDate: TODAY }, at('08:30'))).toBe(fresh);
    expect(w.pending()).toEqual(['2 g@20:00']);
    // to tomorrow: the form can warn that the evening dose is dropped
    expect(w.plan(fresh, { startDate: D(25) }, at('08:40'))).toMatchObject({ kind: 'update', was: ['20:00'], today: [] });
    w.edit(fresh, { startDate: D(27) }, at('08:40'));
    expect([24, 25, 26, 27].map((d) => w.pending(D(d)))).toEqual([[], [], [], ['2 g@08:00', '2 g@20:00']]);
    expect(w.prescriptions).toHaveLength(2);
    // on the next day to "today": the morning that has passed is not a missed task
    w.edit(fresh, { startDate: D(25) }, at('12:00', D(25)));
    expect(w.pending(D(25))).toEqual(['2 g@20:00']);
  });

  it('moving the start of a new version does not rewrite the past day of the old one', () => {
    const rx = course({ times: ['18:00'] });
    const mark = w.mark(rx, '18:00');
    const fresh = w.edit(rx, { times: ['08:00'] }, at('19:00'));
    w.undo(mark); // 18:00 was dropped by the edit, 08:00 has passed: nothing is due on this day
    expect(w.pending()).toEqual([]);
    w.edit(fresh, { startDate: D(27) }, at('07:00', D(25)));
    expect([24, 25, 26, 27].map((d) => w.pending(D(d)))).toEqual([[], [], [], ['1 g@08:00']]);
  });

  it('no days left for the change: how many days are needed', () => {
    const rx = course({ days: 5 });
    expect(w.plan(rx, { dose: '2 g', days: 4 }, at('10:00'))).toEqual({ kind: 'days', min: 5 });
    w.mark(rx, '08:00');
    w.mark(rx, '20:00');
    expect(w.plan(rx, { dose: '2 g' }, at('20:30'))).toEqual({ kind: 'days', min: 6 });
    expect(w.plan(rx, { dose: '2 g', days: 6 }, at('20:30'))).toMatchObject({ kind: 'replace', startDate: TODAY, days: 2, given: ['08:00', '20:00'], today: [] });
  });

  it('around midnight', () => {
    const rx = course({ times: ['00:00', '12:00'] });
    // 00:20: the midnight dose of the new day is open and moves to the new version; yesterday is untouched
    const fresh = w.edit(rx, { dose: '2 g' }, at('00:20'));
    expect(w.times(rx, D(23))).toEqual(['00:00', '12:00']);
    expect(w.times(fresh)).toEqual(['00:00', '12:00']);
    // 23:50: nothing more today
    const other = course({ times: ['06:00', '18:00'] });
    w.mark(other, '06:00');
    w.mark(other, '18:00');
    expect(w.plan(other, { dose: '2 g' }, at('23:50'))).toMatchObject({ kind: 'replace', startDate: TODAY, days: 3, today: [] });
  });
});

describe('note and number of days only: always the same prescription', () => {
  const started = () => {
    const rx = w.add({ startDate: D(20), days: 5, createdAt: iso('07:00', D(20)) });
    w.mark(rx, '08:00', 'done', D(20));
    w.mark(rx, '08:00', 'done', D(22));
    return rx;
  };

  it('note — even right after a refused dose', () => {
    const rx = started();
    w.mark(rx, '08:00', 'refused');
    expect(w.plan(rx, { note: 'ovqatdan keyin' }, at('08:20'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
  });

  it('fewer days: not below the last marked day', () => {
    const rx = started();
    expect(w.plan(rx, { days: 3 }, at('10:00'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
    expect(w.plan(rx, { days: 2 }, at('10:00'))).toEqual({ kind: 'days', min: 3 });
    w.mark(rx, '08:00', 'refused');
    expect(w.plan(rx, { days: 4 }, at('10:00'))).toEqual({ kind: 'days', min: 5 });
  });

  it('more days of a running course', () => {
    const rx = started();
    expect(w.plan(rx, { days: 9 }, at('10:00'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
  });

  it('a finished course goes on: the days in between are not shown as missed', () => {
    const rx = w.add({ startDate: D(20), days: 3, createdAt: iso('07:00', D(20)) });
    for (const d of [20, 21, 22]) for (const t of rx.times) w.mark(rx, t, 'done', D(d));
    // ended on the 22nd: the 23rd was not prescribed
    expect(w.plan(rx, { days: 6 }, at('07:00'))).toMatchObject({ kind: 'replace', startDate: TODAY, days: 2, given: [], today: ['08:00', '20:00'] });
    const fresh = w.edit(rx, { days: 6 }, at('10:00'));
    expect(w.pending(D(23))).toEqual([]);
    expect(w.times(fresh)).toEqual(['20:00']);
    expect(w.plan(w.add({ ...rx, id: 'x', status: 'active' }), { days: 4 }, at('10:00'))).toEqual({ kind: 'days', min: 5 });
  });

  it('ended yesterday, prolonged in the morning: the same prescription; after the first time — from now on', () => {
    const rx = w.add({ startDate: D(20), days: 4, createdAt: iso('07:00', D(20)) });
    for (const d of [20, 21, 22, 23]) for (const t of rx.times) w.mark(rx, t, 'done', D(d));
    expect(w.plan(rx, { days: 6 }, at('07:00'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
    expect(w.plan(rx, { days: 6 }, at('12:00'))).toMatchObject({ kind: 'replace', startDate: TODAY, days: 2, given: [], today: ['20:00'] });
  });

  it('a finished course: another dose without more days makes no sense', () => {
    const rx = w.add({ startDate: D(20), days: 3, createdAt: iso('07:00', D(20)) });
    w.mark(rx, '08:00', 'done', D(20));
    expect(w.plan(rx, { dose: '2 g' }, at('10:00'))).toEqual({ kind: 'days', min: 5 });
    expect(w.plan(rx, { dose: '2 g' }, at('21:30'))).toEqual({ kind: 'days', min: 6 });
  });
});

describe('outpatient recipe', () => {
  it('has no nurse tasks: always in place, whatever the dates', () => {
    const rx = w.add({ stayId: undefined, visitId: 'v1', startDate: D(1), days: 3 });
    expect(w.plan(rx, { dose: '2 g', days: 1, startDate: D(2) }, at('10:00'))).toMatchObject({ kind: 'update', createdAt: rx.createdAt });
  });
});

describe('slots of a prescription that was not edited', () => {
  it('stopped: later times are gone, missed ones stay, given ones are always there', () => {
    const rx = w.add({ times: ['08:00', '14:00', '20:00'] });
    w.mark(rx, '14:00'); // given at 13:50, before its time
    Object.assign(rx, { status: 'stopped', stoppedAt: iso('13:55') });
    expect(w.times(rx)).toEqual(['08:00', '14:00']);
    expect(w.times(rx, D(25))).toEqual([]);
  });

  it('discharged: given before its time stays, the rest of the day and later days are gone', () => {
    const rx = w.add({ times: ['08:00', '14:00', '20:00'] });
    w.mark(rx, '14:00');
    Object.assign(w.stay, { status: 'discharged', dischargedAt: iso('13:55') });
    Object.assign(rx, { status: 'stopped', stoppedAt: iso('13:55') });
    expect(w.times(rx)).toEqual(['08:00', '14:00']);
    expect(w.times(rx, D(25))).toEqual([]);
  });

  it('times more than an hour before it was written are not tasks; days before admission neither', () => {
    const rx = w.add({ createdAt: iso('09:00'), startDate: D(16), days: 10 });
    expect(w.times(rx)).toEqual(['08:00', '20:00']);
    expect(w.times({ ...rx, createdAt: iso('09:01') })).toEqual(['20:00']);
    expect(w.times({ ...rx, createdAt: iso('07:00', D(16)) }, D(17))).toEqual([]);
    expect(w.times({ ...rx, createdAt: iso('07:00', D(16)) }, D(18))).toEqual(['08:00', '20:00']);
  });
});
