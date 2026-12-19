import type { NurseShift, Staff, TaskMark } from '../src/domain/types';
import { createTestApp, expectRemoved, ok, todayISO, upsertedRow, type Api, type TestApp } from './helpers';

/**
 * Head nurse (`head_nurse`): watches the nurses' work — closes a forgotten shift, fixes or removes a nurse's mark
 * (any day, who did it is taken from the token) and manages nurses (only nurses). Does not open shifts or mark tasks.
 * Admin can do the same. Demo data: only u_nurse2 may have an open shift, so the tests use u_nurse3.
 */
describe('head nurse', () => {
  let t: TestApp;
  let admin: Api;
  let head: Api;
  let nurse3: Api;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
    head = await t.as('u_headnurse');
    nurse3 = await t.as('u_nurse3');
  });

  afterAll(async () => {
    await t?.close();
  });

  const shiftClose = (id: string) => `/api/head-nurse/shifts/${encodeURIComponent(id)}/close`;
  const markPath = (key: string) => `/api/head-nurse/marks/${encodeURIComponent(key)}`;
  const staffOf = async (id: string) => (await t.db()).staff.find((s) => s.id === id)!;
  /** A past-day demo mark that the head nurse has not touched yet. */
  const pastMark = async (except: string[] = []) => (await t.db()).taskMarks.find((m) => m.date < todayISO() && !m.editedBy && !except.includes(m.id))!;

  it('demo head nurse logs in with "katta"; role head_nurse', async () => {
    await expect(t.login('katta')).resolves.toEqual(expect.any(String));
    expect(await staffOf('u_headnurse')).toMatchObject({ role: 'head_nurse', login: 'katta', active: true });
  });

  it('nurse endpoints stay nurse-only (the head nurse does not open shifts or mark tasks)', async () => {
    await t.forbidden(['u_headnurse'], (api) => api.post('/api/nurse/shift/open'));
    await t.forbidden(['u_headnurse'], (api) => api.post('/api/nurse/tasks', { rxId: 'rx_x', date: todayISO(), time: '08:00', status: 'done' }));
  });

  // ─────────────────────────── shifts ───────────────────────────

  describe('POST /api/head-nurse/shifts/:id/close', () => {
    it("closes a nurse's open shift: closedAt, closedBy from the token, trimmed note; the nurse can open a new one", async () => {
      const opened = (await ok(nurse3.post('/api/nurse/shift/open'), 201)).result as NurseShift;
      const { result, patch } = await t.cmd<NurseShift>(() => head.post(shiftClose(opened.id), { note: '  Yopishni unutgan  ' }), 201);
      expect(result).toEqual({ ...opened, closedAt: expect.any(String), closedBy: 'u_headnurse', note: 'Yopishni unutgan' });
      expect(Date.now() - Date.parse(result.closedAt!)).toBeLessThan(60_000);
      expect(upsertedRow(patch, 'shifts', opened.id)).toEqual(result);

      const again = (await ok(nurse3.post('/api/nurse/shift/open'), 201)).result as NurseShift;
      expect(again.id).not.toBe(opened.id);
      await ok(nurse3.post('/api/nurse/shift/close', {}), 201);
    });

    it('admin can close too; without a body there is no note', async () => {
      const opened = (await ok(nurse3.post('/api/nurse/shift/open'), 201)).result as NurseShift;
      const { result } = await t.cmd<NurseShift>(() => admin.post(shiftClose(opened.id)), 201);
      expect(result).toEqual({ ...opened, closedAt: expect.any(String), closedBy: 'u_admin' });
    });

    it('an already closed shift does not change', async () => {
      const closed = (await t.db()).shifts.find((s) => s.closedAt && !s.closedBy)!;
      const { result } = await t.noop<NurseShift>(() => head.post(shiftClose(closed.id), { note: 'qayta' }));
      expect(result).toEqual(closed);
    });

    it('unknown shift → 404 not_found', async () => {
      await t.rejects(() => head.post(shiftClose('sh_missing'), {}), 404, 'not_found');
    });

    it('403 nurse, doctor, reception, lab; 401 without a token', async () => {
      const closed = (await t.db()).shifts.find((s) => s.closedAt)!;
      await t.forbidden(['u_nurse3', 'u_doc1', 'u_rec1', 'u_lab'], (api) => api.post(shiftClose(closed.id), {}));
      await t.unauthorized((api) => api.post(shiftClose(closed.id), {}));
    });
  });

  // ─────────────────────────── marks ───────────────────────────

  describe('PUT /api/head-nurse/marks/:key', () => {
    it("fixes a past-day mark: new status + editedBy / editedAt / editNote; the nurse's note and time stay", async () => {
      const mark = await pastMark();
      const status = mark.status === 'done' ? 'skipped' : 'done';
      const { result, patch } = await t.cmd<TaskMark>(() => head.put(markPath(mark.id), { status, note: '  Aslida qilinmagan  ' }), 200);
      expect(result).toEqual({ ...mark, status, editedBy: 'u_headnurse', editedAt: expect.any(String), editNote: 'Aslida qilinmagan' });
      expect(upsertedRow(patch, 'taskMarks', mark.id)).toEqual(result);
    });

    it('admin can fix too', async () => {
      const mark = await pastMark();
      const { result } = await t.cmd<TaskMark>(() => admin.put(markPath(mark.id), { status: 'refused', note: 'Bemor rad etgan' }), 200);
      expect(result).toMatchObject({ status: 'refused', editedBy: 'u_admin', editNote: 'Bemor rad etgan' });
    });

    it('the reason is required; status must be done / refused / skipped → 400 invalid_input', async () => {
      const mark = await pastMark();
      await t.rejects(() => head.put(markPath(mark.id), { status: 'done' }), 400, 'invalid_input');
      await t.rejects(() => head.put(markPath(mark.id), { status: 'done', note: '   ' }), 400, 'invalid_input');
      await t.rejects(() => head.put(markPath(mark.id), { status: 'pending', note: 'x' }), 400, 'invalid_input');
    });

    it('unknown mark → 404 not_found', async () => {
      await t.rejects(() => head.put(markPath('rx_missing|2026-01-01|08:00'), { status: 'done', note: 'x' }), 404, 'not_found');
    });

    it('403 nurse, doctor, reception; 401 without a token', async () => {
      const mark = await pastMark();
      await t.forbidden(['u_nurse1', 'u_doc1', 'u_rec1'], (api) => api.put(markPath(mark.id), { status: 'done', note: 'x' }));
      await t.unauthorized((api) => api.put(markPath(mark.id), { status: 'done', note: 'x' }));
    });
  });

  describe('DELETE /api/head-nurse/marks/:key', () => {
    it("removes another nurse's mark of a past day; the patch removes it", async () => {
      const mark = await pastMark();
      const { patch } = await t.cmd(() => head.delete(markPath(mark.id)), 200);
      expectRemoved(patch, 'taskMarks', [mark.id]);
      expect((await t.db()).taskMarks.some((m) => m.id === mark.id)).toBe(false);
    });

    it('unknown mark → 404 not_found', async () => {
      await t.rejects(() => head.delete(markPath('rx_missing|2026-01-01|08:00')), 404, 'not_found');
    });

    it('403 nurse, doctor, reception; 401 without a token', async () => {
      const mark = await pastMark();
      await t.forbidden(['u_nurse1', 'u_doc1', 'u_rec1'], (api) => api.delete(markPath(mark.id)));
      await t.unauthorized((api) => api.delete(markPath(mark.id)));
    });
  });

  // ─────────────────────────── nurses ───────────────────────────

  describe('PUT /api/staff/:id by the head nurse (nurses only)', () => {
    const newNurse = {
      id: 'u_hn_test',
      fullName: 'Sinov Hamshira Qizi',
      role: 'nurse',
      login: 'hn_test',
      phone: '+998901234567',
      active: true,
      createdAt: new Date().toISOString(),
    };

    it('adds a nurse who can log in; share / price fields from the head nurse are ignored', async () => {
      const { result } = await t.cmd<Staff>(() => head.put(`/api/staff/${newNurse.id}`, { ...newNurse, password: 'abcd', sharePercent: 50, consultPrice: 100_000 }), 200);
      expect(result).toMatchObject({ id: newNurse.id, role: 'nurse', login: 'hn_test', active: true });
      expect(result.sharePercent).toBeUndefined();
      expect(result.consultPrice).toBeUndefined();
      await expect(t.login('hn_test', 'abcd')).resolves.toEqual(expect.any(String));
    });

    it("resets the password and deactivates; the admin's share percent stays", async () => {
      await ok(admin.put(`/api/staff/${newNurse.id}/share-percent`, { percent: 10 }), 200);
      const current = await staffOf(newNurse.id);
      const { result } = await t.cmd<Staff>(() => head.put(`/api/staff/${newNurse.id}`, { ...current, active: false, password: 'efgh', sharePercent: 99 }), 200);
      expect(result).toMatchObject({ active: false, sharePercent: 10 });
      const res = await t.anon.post('/api/auth/login', { login: 'hn_test', password: 'efgh' });
      expect(res.status).toBeGreaterThanOrEqual(400);
    });

    it('cannot add or edit other roles, change a nurse role or edit self → 403 forbidden', async () => {
      const doc = await staffOf('u_doc1');
      await t.rejects(() => head.put('/api/staff/u_doc1', { ...doc, phone: '+998900000000' }), 403, 'forbidden');
      await t.rejects(() => head.put('/api/staff/u_hn_doc', { ...newNurse, id: 'u_hn_doc', login: 'hn_doc', role: 'doctor', password: 'abcd' }), 403, 'forbidden');
      const nurse = await staffOf('u_nurse4');
      await t.rejects(() => head.put('/api/staff/u_nurse4', { ...nurse, role: 'head_nurse' }), 403, 'forbidden');
      const self = await staffOf('u_headnurse');
      await t.rejects(() => head.put('/api/staff/u_headnurse', { ...self, phone: '+998900000000' }), 403, 'forbidden');
    });

    it('other admin endpoints stay admin-only', async () => {
      await t.forbidden(['u_headnurse'], (api) => api.put('/api/staff/u_nurse4/share-percent', { percent: 5 }));
      await t.forbidden(['u_headnurse'], (api) => api.patch('/api/settings', { patch: { defaultSharePercent: 1 } }));
    });

    it('admin adds a head nurse', async () => {
      const body = { ...newNurse, id: 'u_hn_head', login: 'hn_head', role: 'head_nurse', password: 'abcd' };
      const { result } = await t.cmd<Staff>(() => admin.put('/api/staff/u_hn_head', body), 200);
      expect(result).toMatchObject({ role: 'head_nurse', login: 'hn_head' });
      await expect(t.login('hn_head', 'abcd')).resolves.toEqual(expect.any(String));
    });
  });
});
