import { DataSource } from 'typeorm';
import { atTime } from '../src/domain/dates';
import type { NurseShift, Prescription, Stay, TaskMark } from '../src/domain/types';
import {
  addDays,
  admit,
  createPatient,
  createTestApp,
  expectRemoved,
  freeBed,
  ok,
  standardRoom,
  todayISO,
  upsertedRow,
  type Api,
  type TestApp,
} from './helpers';

/**
 * Nurse: shifts and task marks (tasks come from inpatient prescriptions, only the marks are stored).
 * Demo data note: only u_nurse2 may have an open shift (the current day shift, 07:55–20:05), so the tests use the other
 * nurses and do not depend on the time of day.
 */
describe('nurse', () => {
  let t: TestApp;
  let rec: Api;
  let doc1: Api;
  let nurse1: Api;
  let nurse3: Api;
  let nurse4: Api;

  beforeAll(async () => {
    t = await createTestApp();
    rec = await t.as('u_rec1');
    doc1 = await t.as('u_doc1');
    nurse1 = await t.as('u_nurse1');
    nurse3 = await t.as('u_nurse3');
    nurse4 = await t.as('u_nurse4');
  });

  afterAll(async () => {
    await t?.close();
  });

  const taskPath = (key: string) => `/api/nurse/tasks/${encodeURIComponent(key)}`;

  /**
   * A patient admitted by doc1 with an inpatient prescription (08:00 and 20:00, from today). The prescription is
   * backdated to 00:00 today: times more than an hour before it was written are not tasks (`rxBeforeCreated`), and
   * the tests must not depend on the time of day.
   */
  async function stayWithRx(): Promise<{ stay: Stay; rx: Prescription }> {
    const p = await createPatient(rec);
    const { roomId, bed } = freeBed(await t.db(), standardRoom);
    const stay = await admit(doc1, p.id, roomId, bed);
    const body = { patientId: p.id, stayId: stay.id, drug: 'Seftriakson', dose: '1 g', route: 'im', times: ['08:00', '20:00'], startDate: todayISO(), days: 5 };
    const rx = (await ok(doc1.post('/api/prescriptions', body), 201)).result as Prescription;
    const createdAt = atTime(todayISO(), '00:00');
    await t.app.get(DataSource).query('UPDATE prescriptions SET "createdAt" = $1 WHERE id = $2', [createdAt, rx.id]);
    return { stay, rx: { ...rx, createdAt: createdAt.toISOString() } };
  }

  /** Makes sure [nurse] has no open shift. */
  async function noShift(nurse: Api): Promise<void> {
    await ok(nurse.post('/api/nurse/shift/close', {}), 201);
  }

  // ─────────────────────────── shifts ───────────────────────────

  describe('POST /api/nurse/shift/open', () => {
    it('opens a shift for the nurse from the token; patch has the shift', async () => {
      const { result, patch } = await t.cmd<NurseShift>(() => nurse3.post('/api/nurse/shift/open'), 201);
      expect(result).toEqual({ id: expect.stringMatching(/^sh/), nurseId: 'u_nurse3', openedAt: expect.any(String) });
      expect(Date.now() - Date.parse(result.openedAt)).toBeLessThan(60_000);
      expect(upsertedRow(patch, 'shifts', result.id)).toEqual(result);
    });

    it('opening again returns the same open shift and changes nothing', async () => {
      const first = (await ok(nurse3.post('/api/nurse/shift/open'), 201)).result as NurseShift;
      const { result } = await t.noop<NurseShift>(() => nurse3.post('/api/nurse/shift/open'));
      expect(result).toEqual(first);
      expect((await t.db()).shifts.filter((s) => s.nurseId === 'u_nurse3' && !s.closedAt)).toHaveLength(1);
    });

    it('403 doctor, admin, reception, lab; 401 without a token', async () => {
      await t.forbidden(['u_doc1', 'u_admin', 'u_rec1', 'u_lab'], (api) => api.post('/api/nurse/shift/open'));
      await t.unauthorized((api) => api.post('/api/nurse/shift/open'));
    });
  });

  describe('POST /api/nurse/shift/close', () => {
    it('closes the open shift: closedAt + trimmed note; patch has the shift', async () => {
      const opened = (await ok(nurse4.post('/api/nurse/shift/open'), 201)).result as NurseShift;
      const { result, patch } = await t.cmd<NurseShift>(() => nurse4.post('/api/nurse/shift/close', { note: '  Hammasi joyida  ' }), 201);
      expect(result).toEqual({ ...opened, closedAt: expect.any(String), note: 'Hammasi joyida' });
      expect(Date.parse(result.closedAt!)).toBeGreaterThanOrEqual(Date.parse(opened.openedAt));
      expect(upsertedRow(patch, 'shifts', opened.id)).toEqual(result);
    });

    it('without an open shift: result null, nothing changes', async () => {
      await noShift(nurse4);
      const { result } = await t.noop(() => nurse4.post('/api/nurse/shift/close', {}));
      expect(result).toBeNull();
    });

    it('works without a body; a whitespace-only note is dropped', async () => {
      await ok(nurse4.post('/api/nurse/shift/open'), 201);
      const { result } = await t.cmd<NurseShift>(() => nurse4.post('/api/nurse/shift/close', { note: '   ' }), 201);
      expect(result.closedAt).toEqual(expect.any(String));
      expect(result.note).toBeUndefined();
      await ok(nurse4.post('/api/nurse/shift/open'), 201);
      const closed = await t.cmd<NurseShift>(() => nurse4.post('/api/nurse/shift/close'), 201);
      expect(closed.result.closedAt).toEqual(expect.any(String));
    });

    it('a new shift can be opened after closing (a different id)', async () => {
      const a = (await ok(nurse4.post('/api/nurse/shift/open'), 201)).result as NurseShift;
      await ok(nurse4.post('/api/nurse/shift/close', {}), 201);
      const { result } = await t.cmd<NurseShift>(() => nurse4.post('/api/nurse/shift/open'), 201);
      expect(result.id).not.toBe(a.id);
      expect(result.closedAt).toBeUndefined();
      await noShift(nurse4);
    });

    it('400 invalid_input for a bad note; 403 doctor, admin; 401', async () => {
      await t.rejects(() => nurse4.post('/api/nurse/shift/close', { note: 42 }), 400, 'invalid_input', /note/);
      await t.rejects(() => nurse4.post('/api/nurse/shift/close', { note: 'x'.repeat(4001) }), 400, 'invalid_input', /note/);
      await t.forbidden(['u_doc1', 'u_admin', 'u_rec1'], (api) => api.post('/api/nurse/shift/close', {}));
      await t.unauthorized((api) => api.post('/api/nurse/shift/close', {}));
    });
  });

  // ─────────────────────────── task marks ───────────────────────────

  describe('POST /api/nurse/tasks', () => {
    let rx: Prescription;

    beforeAll(async () => {
      ({ rx } = await stayWithRx());
      await ok(nurse1.post('/api/nurse/shift/open'), 201);
    });

    it('marks a task: id = rx|date|time, nurse from the token, server time; patch has the mark', async () => {
      const today = todayISO();
      const { result, patch } = await t.cmd<TaskMark>(
        () => nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: today, time: '08:00', status: 'done' }),
        201,
      );
      expect(result).toEqual({
        id: `${rx.id}|${today}|08:00`,
        prescriptionId: rx.id,
        date: today,
        time: '08:00',
        status: 'done',
        nurseId: 'u_nurse1',
        at: expect.any(String),
      });
      expect(Date.now() - Date.parse(result.at)).toBeLessThan(60_000);
      expect(upsertedRow(patch, 'taskMarks', result.id)).toEqual(result);
    });

    it("another nurse cannot overwrite a mark (409 task_marked); the nurse's own mark is replaced (status, trimmed note)", async () => {
      const today = todayISO();
      const key = `${rx.id}|${today}|08:00`;
      await ok(nurse3.post('/api/nurse/shift/open'), 201);
      await t.rejects(
        () => nurse3.post('/api/nurse/tasks', { rxId: rx.id, date: today, time: '08:00', status: 'refused', note: 'x' }),
        409,
        'task_marked',
      );
      const { result, patch } = await t.cmd<TaskMark>(
        () => nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: today, time: '08:00', status: 'refused', note: '  Bemor rad etdi  ' }),
        201,
      );
      expect(result).toMatchObject({ id: key, status: 'refused', note: 'Bemor rad etdi', nurseId: 'u_nurse1' });
      expect(upsertedRow(patch, 'taskMarks', key)).toEqual(result);
      const marks = (await t.db()).taskMarks.filter((m) => m.id === key);
      expect(marks).toEqual([result]);
    });

    it('all statuses are accepted: done, refused, skipped', async () => {
      const today = todayISO();
      for (const status of ['skipped', 'done', 'refused'] as const) {
        const { result } = await t.cmd<TaskMark>(() => nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: today, time: '20:00', status }), 201);
        expect(result.status).toBe(status);
      }
      // still one mark for the task
      expect((await t.db()).taskMarks.filter((m) => m.id === `${rx.id}|${today}|20:00`)).toHaveLength(1);
    });

    it('409 shift_required without an open shift', async () => {
      await noShift(nurse4);
      await t.rejects(() => nurse4.post('/api/nurse/tasks', { rxId: rx.id, date: todayISO(), time: '08:00', status: 'done' }), 409, 'shift_required');
    });

    it('409 task_date for yesterday or tomorrow', async () => {
      const today = todayISO();
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: addDays(today, -1), time: '08:00', status: 'done' }), 409, 'task_date');
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: addDays(today, 1), time: '20:00', status: 'done' }), 409, 'task_date');
    });

    it("404 not_found when there is no such task today (time not in the prescription, no stay, stopped prescription)", async () => {
      const today = todayISO();
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: today, time: '12:00', status: 'done' }), 404, 'not_found', 'Vazifa');
      const p = await createPatient(rec);
      const body = { patientId: p.id, drug: 'Pantoprazol', dose: '40 mg', route: 'oral', times: ['08:00'], startDate: today, days: 10 };
      const outpatient = (await ok(doc1.post('/api/prescriptions', body), 201)).result as Prescription;
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: outpatient.id, date: today, time: '08:00', status: 'done' }), 404, 'not_found', 'Vazifa');
      // to'xtatilgan tayinlov: to'xtatilgandan keyingi vaqtlar vazifa emas
      const { rx: other } = await stayWithRx();
      await ok(doc1.post(`/api/prescriptions/${other.id}/stop`), 201);
      const late = other.times.find((x) => x > new Date().toTimeString().slice(0, 5));
      if (late) await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: other.id, date: today, time: late, status: 'done' }), 404, 'not_found', 'Vazifa');
    });

    it('404 not_found for a time more than an hour before the prescription was written (e.g. today 00:00 of a new one)', async () => {
      // 00:00–01:00 da bugungi 00:00 hali vazifa (1 soat chegarasi) — tekshirib bo'lmaydi
      if (Date.now() - atTime(todayISO(), '00:00').getTime() < 61 * 60_000) return;
      const { stay } = await stayWithRx();
      const body = { patientId: stay.patientId, stayId: stay.id, drug: 'Ketorolak', dose: '1 ml', route: 'im', times: ['00:00'], startDate: todayISO(), days: 3 };
      const fresh = (await ok(doc1.post('/api/prescriptions', body), 201)).result as Prescription;
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: fresh.id, date: todayISO(), time: '00:00', status: 'done' }), 404, 'not_found', 'Vazifa');
    });

    it('404 unknown prescription', async () => {
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { rxId: 'rx_nope', date: todayISO(), time: '08:00', status: 'done' }), 404, 'not_found');
    });

    it('400 invalid_input for a bad body', async () => {
      const base = { rxId: rx.id, date: todayISO(), time: '08:00', status: 'done' };
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { ...base, status: 'ok' }), 400, 'invalid_input', /status/);
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { ...base, time: '8:00' }), 400, 'invalid_input', /time/);
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { ...base, time: '24:00' }), 400, 'invalid_input', /time/);
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { ...base, date: '11.12.2026' }), 400, 'invalid_input', /date/);
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { ...base, rxId: 'rx nope' }), 400, 'invalid_input', /rxId/);
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { ...base, note: 5 }), 400, 'invalid_input', /note/);
      await t.rejects(() => nurse1.post('/api/nurse/tasks', { date: base.date, time: base.time, status: base.status }), 400, 'invalid_input', /rxId/);
    });

    it('403 doctor, admin, reception; 401 without a token', async () => {
      const body = { rxId: rx.id, date: todayISO(), time: '08:00', status: 'done' };
      await t.forbidden(['u_doc1', 'u_admin', 'u_rec1'], (api) => api.post('/api/nurse/tasks', body));
      await t.unauthorized((api) => api.post('/api/nurse/tasks', body));
    });
  });

  /** The slot rules themselves (times of day, several edits, days left) — `src/common/rx-edit.spec.ts`. */
  describe('a prescription edited by the doctor (PATCH /api/prescriptions/:id)', () => {
    const edit = (id: string, patch: object) => doc1.patch(`/api/prescriptions/${id}`, { patch });
    const mark = (rxId: string, time: string, status = 'done') => nurse1.post('/api/nurse/tasks', { rxId, date: todayISO(), time, status });

    beforeAll(async () => {
      await ok(nurse1.post('/api/nurse/shift/open'), 201);
    });

    it('started: the old one is stopped with its marks, a new one is opened; a given dose cannot be given twice', async () => {
      const { stay, rx } = await stayWithRx();
      await ok(mark(rx.id, '08:00'), 201);
      const { result, patch } = await t.cmd<Prescription>(() => edit(rx.id, { dose: '2 g' }), 200);
      expect(result).toEqual({ ...rx, id: expect.stringMatching(/^rx/), dose: '2 g', createdAt: expect.any(String), replacesId: rx.id });
      expect(result.id).not.toBe(rx.id);
      expect(Object.keys(patch.upsert ?? {})).toEqual(['prescriptions']);
      expect(patch.remove).toBeUndefined();
      expect(upsertedRow(patch, 'prescriptions', result.id)).toEqual(result);
      expect(upsertedRow(patch, 'prescriptions', rx.id)).toEqual({ ...rx, status: 'stopped', stoppedAt: result.createdAt });
      expect((await t.db()).prescriptions.filter((r) => r.stayId === stay.id)).toHaveLength(2);

      // 08:00 was given — it is not offered again; 20:00 belongs to the new one only
      await t.rejects(() => mark(result.id, '08:00'), 404, 'not_found', 'Vazifa');
      await t.rejects(() => mark(rx.id, '20:00'), 404, 'not_found', 'Vazifa');
      await t.cmd(() => mark(result.id, '20:00'), 201);
      // the old one is history now
      await t.rejects(() => edit(rx.id, { dose: '3 g' }), 409, 'rx_stopped');
      // "stopped" would be untrue: the drug goes on in the new one
      await t.rejects(() => doc1.post(`/api/prescriptions/${rx.id}/stop`), 409, 'rx_stopped');
    });

    it('the nurse undoes a wrong mark after the edit: the dose can be marked in the new one', async () => {
      const { rx } = await stayWithRx();
      await ok(mark(rx.id, '08:00'), 201);
      const fresh = (await ok(edit(rx.id, { route: 'oral' }), 200)).result as Prescription;
      await t.rejects(() => mark(fresh.id, '08:00'), 404, 'not_found', 'Vazifa');
      await ok(nurse1.delete(taskPath(`${rx.id}|${todayISO()}|08:00`)), 200);
      await t.cmd(() => mark(fresh.id, '08:00'), 201);
      await t.rejects(() => mark(rx.id, '08:00'), 404, 'not_found', 'Vazifa');
    });

    it('note and days of a started prescription change in place', async () => {
      const { rx } = await stayWithRx();
      await ok(mark(rx.id, '08:00'), 201);
      const { result, patch } = await t.cmd<Prescription>(() => edit(rx.id, { note: 'sekin', days: 2 }), 200);
      expect(result).toEqual({ ...rx, note: 'sekin', days: 2 });
      expect(patch.upsert).toEqual({ prescriptions: [result] });
      await t.cmd(() => mark(rx.id, '20:00'), 201);
    });

    it('starts tomorrow, then today after all: one version at a time, the given dose is never offered again', async () => {
      const today = todayISO();
      const { rx } = await stayWithRx();
      await ok(mark(rx.id, '08:00'), 201);
      const { result, patch } = await t.cmd<Prescription>(() => edit(rx.id, { dose: '2 g', startDate: addDays(today, 1), days: 3 }), 200);
      expect(result).toEqual({ ...rx, id: expect.any(String), dose: '2 g', startDate: addDays(today, 1), days: 3, createdAt: expect.any(String), replacesId: rx.id });
      expect(upsertedRow(patch, 'prescriptions', rx.id)).toEqual({ ...rx, status: 'stopped', stoppedAt: result.createdAt });
      await t.rejects(() => mark(result.id, '20:00'), 404, 'not_found', 'Vazifa');

      const back = await t.cmd<Prescription>(() => edit(result.id, { startDate: today }), 200);
      expect(back.result).toEqual({ ...result, startDate: today });
      await t.rejects(() => mark(result.id, '08:00'), 404, 'not_found', 'Vazifa');
      await t.rejects(() => mark(rx.id, '20:00'), 404, 'not_found', 'Vazifa');
      await t.cmd(() => mark(result.id, '20:00'), 201);
    });

    it('409 rx_days when everything of the last day is already given', async () => {
      const { rx } = await stayWithRx();
      await ok(mark(rx.id, '08:00'), 201);
      await ok(mark(rx.id, '20:00'), 201);
      await t.rejects(() => edit(rx.id, { dose: '2 g', days: 1 }), 409, 'rx_days', 'days >= 2');
      const { result } = await t.cmd<Prescription>(() => edit(rx.id, { dose: '2 g', days: 2 }), 200);
      expect(result).toMatchObject({ startDate: todayISO(), days: 2, replacesId: rx.id });
    });

    it('a mark sent before the prescription was stopped stays valid: given early, then stopped', async () => {
      const { rx } = await stayWithRx();
      await ok(mark(rx.id, '20:00'), 201);
      await ok(doc1.post(`/api/prescriptions/${rx.id}/stop`), 201);
      // still the nurse's own mark of today: may be corrected
      await t.cmd(() => mark(rx.id, '20:00', 'refused'), 201);
    });
  });

  describe('DELETE /api/nurse/tasks/:key', () => {
    let rx: Prescription;

    beforeAll(async () => {
      ({ rx } = await stayWithRx());
      await ok(nurse1.post('/api/nurse/shift/open'), 201);
    });

    it('removes the mark: patch.remove.taskMarks has the key, result null', async () => {
      const key = `${rx.id}|${todayISO()}|20:00`;
      await ok(nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: todayISO(), time: '20:00', status: 'done' }), 201);
      const { result, patch } = await t.cmd(() => nurse1.delete(taskPath(key)), 200);
      expect(result).toBeNull();
      expectRemoved(patch, 'taskMarks', [key]);
      expect((await t.db()).taskMarks.some((m) => m.id === key)).toBe(false);
    });

    it('removing a mark that does not exist changes nothing', async () => {
      await t.noop(() => nurse1.delete(taskPath(`${rx.id}|${todayISO()}|08:00`)));
      await t.noop(() => nurse1.delete(taskPath('rx_nope|2026-01-01|08:00')));
    });

    it('409 shift_required without an open shift (the mark stays)', async () => {
      const key = `${rx.id}|${todayISO()}|08:00`;
      await ok(nurse1.post('/api/nurse/tasks', { rxId: rx.id, date: todayISO(), time: '08:00', status: 'done' }), 201);
      await noShift(nurse4);
      await t.rejects(() => nurse4.delete(taskPath(key)), 409, 'shift_required');
      expect((await t.db()).taskMarks.some((m) => m.id === key)).toBe(true);
    });

    it('400 invalid_input for a malformed key', async () => {
      await t.rejects(() => nurse1.delete('/api/nurse/tasks/bad%20key'), 400, 'invalid_input');
      await t.rejects(() => nurse1.delete(`/api/nurse/tasks/${'a'.repeat(121)}`), 400, 'invalid_input');
    });

    it('403 doctor, admin, reception; 401 without a token', async () => {
      const key = taskPath(`${rx.id}|${todayISO()}|08:00`);
      await t.forbidden(['u_doc1', 'u_admin', 'u_rec1'], (api) => api.delete(key));
      await t.unauthorized((api) => api.delete(key));
    });

    describe('a mark of a past day (demo data)', () => {
      let past: TaskMark;

      it('setup: the demo data has marks of previous days', async () => {
        const today = todayISO();
        const found = (await t.db()).taskMarks.find((m) => m.date < today);
        expect(found).toBeDefined();
        past = found!;
      });

      // Tuzatilgan xato (avval): unmarkTask checks only the open shift — any nurse can delete a mark of any previous day (the history of
      // what was given), while marking is limited to today's tasks (task_date: "only today's tasks can be marked")
      // and the UI offers "undo" only for today.
      it("removing a previous day's mark -> 409 task_date", async () => {
        await t.rejects(() => nurse1.delete(taskPath(past.id)), 409, 'task_date');
      });
    });
  });
});
