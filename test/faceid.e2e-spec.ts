import type { FaceIdState, HrKeyResponse } from '../src/domain/api';
import type { NurseShift, Staff } from '../src/domain/types';
import { createTestApp, expectError, ok, PASSWORD, type Api, type TestApp } from './helpers';

/**
 * FaceID: the clinic HR system (Vita Med HR) sends «Kirish» / «Chiqish» with the clinic key (`X-Hr-Key`); with
 * `settings.faceIdRequired` staff (not admin) log in only after the terminal, a nurse opens a shift after «Kirish» and
 * closes it after «Chiqish» (10 minutes).
 */
describe('faceid', () => {
  let t: TestApp;
  let admin: Api;
  let key: string;
  /** passes are per staff member (not per tabel number): every scenario uses its own staff member */
  let nurse: Staff;
  let doctor: Staff;
  let other: Staff;
  let hrNurse: Staff;
  const MIN = 60_000;
  let no = 7000 + Math.floor(Math.random() * 1000);

  /** HR client: [k] — the key header (`null` — no header). */
  const hr = (k: string | null = key) => ({
    get: (path: string) => (k === null ? t.anon.get(path) : t.anon.get(path).set('X-Hr-Key', k)),
    post: (path: string, body: object) => (k === null ? t.anon.post(path, body) : t.anon.post(path, body).set('X-Hr-Key', k)),
  });
  const event = (employeeNo: number | string, status: string, agoMs: number, device = 'Kirish eshigi') => ({
    employeeNo: String(employeeNo),
    occurredAt: new Date(Date.now() - agoMs).toISOString(),
    status,
    device,
  });
  const send = (events: object[]) => ok<{ saved: number; ignored: number }>(hr().post('/api/hr/events', { events }), 200);
  const setFaceId = (on: boolean) => ok(admin.patch('/api/settings', { patch: { faceIdRequired: on } }));
  const login = (s: Staff) => t.anon.post('/api/auth/login', { login: s.login, password: PASSWORD });
  /** A new unique tabel number for [s]. */
  async function freshNo(s: Staff): Promise<Staff> {
    no += 1;
    const next = { ...s, employeeNo: no };
    await ok(admin.put(`/api/staff/${s.id}`, next), 200);
    return next;
  }

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
    key = (await ok<HrKeyResponse>(admin.post('/api/faceid/hr-key'), 200)).key;
    const db = await t.db();
    nurse = db.staff.find((s) => s.id === 'u_nurse4')!;
    doctor = db.staff.find((s) => s.id === 'u_doc2')!;
    other = db.staff.find((s) => s.id === 'u_doc1')!;
    hrNurse = db.staff.find((s) => s.id === 'u_nurse3')!;
  });

  afterAll(async () => {
    if (admin) await setFaceId(false).catch(() => undefined);
    await t?.close();
  });

  describe('HR key', () => {
    it('admin sees / regenerates the key: med.<secret>; the state shows only a hint', async () => {
      expect(key).toMatch(/^med\.[A-Za-z0-9_-]{32}$/);
      expect(await ok<HrKeyResponse>(admin.get('/api/faceid/hr-key'), 200)).toEqual({ key });
      const state = await ok<FaceIdState>(admin.get('/api/faceid'), 200);
      expect(state.keyHint).toBe(`med.…${key.slice(-4)}`);
      expect(JSON.stringify(state)).not.toContain(key);
    });

    it('403 for other roles, 401 without a token; the key is not in the snapshot', async () => {
      await t.forbidden(['u_doc1', 'u_rec1', 'u_nurse1'], (api) => api.get('/api/faceid/hr-key'));
      await t.forbidden(['u_doc1'], (api) => api.post('/api/faceid/hr-key'));
      await t.forbidden(['u_rec1'], (api) => api.get('/api/faceid'));
      await t.unauthorized((api) => api.get('/api/faceid'));
      expect(JSON.stringify(await t.snapshot())).not.toContain(key);
    });

    it('a new key replaces the old one: the old key gets 401', async () => {
      const old = key;
      key = (await ok<HrKeyResponse>(admin.post('/api/faceid/hr-key'), 200)).key;
      expect(key).not.toBe(old);
      expectError(await hr(old).get('/api/hr/ping'), 401, 'unauthorized');
      await ok(hr().get('/api/hr/ping'), 200);
    });
  });

  describe('HR endpoints', () => {
    it('ping: clinic name; HR seen time in the admin state', async () => {
      expect(await ok(hr().get('/api/hr/ping'), 200)).toEqual({ clinic: { name: 'XORAZM VITA MED' } });
      const state = await ok<FaceIdState>(admin.get('/api/faceid'), 200);
      expect(Date.now() - Date.parse(state.hrSeenAt!)).toBeLessThan(60_000);
    });

    it('401 without a key, with a wrong key, with a staff token', async () => {
      expectError(await hr(null).get('/api/hr/ping'), 401, 'unauthorized');
      expectError(await hr('med.' + 'x'.repeat(32)).get('/api/hr/ping'), 401, 'unauthorized');
      expectError(await hr('').post('/api/hr/events', { events: [] }), 401, 'unauthorized');
      expectError(await admin.get('/api/hr/ping'), 401, 'unauthorized');
    });

    it('events: only checkIn / checkOut of active staff with that tabel number; resend is ignored', async () => {
      hrNurse = await freshNo(hrNurse);
      const batch = [
        event(hrNurse.employeeNo!, 'checkIn', 3 * MIN),
        event(`00${hrNurse.employeeNo}`, 'checkOut', 2 * MIN),
        event(hrNurse.employeeNo!, 'breakOut', MIN),
        event(999_999_998, 'checkIn', MIN),
        event('abc', 'checkIn', MIN),
      ];
      expect(await send(batch)).toEqual({ saved: 2, ignored: 3 });
      expect(await send(batch)).toEqual({ saved: 0, ignored: 5 });
      const state = await ok<FaceIdState>(admin.get('/api/faceid'), 200);
      expect(state.recent.filter((e) => e.staffId === hrNurse.id)).toEqual([
        expect.objectContaining({ staffId: hrNurse.id, employeeNo: hrNurse.employeeNo, status: 'checkOut', device: 'Kirish eshigi' }),
        expect.objectContaining({ status: 'checkIn' }),
      ]);
    });

    it('400 invalid_input for a malformed body (a batch over 200, a bad time)', async () => {
      expectError(await hr().post('/api/hr/events', { events: Array.from({ length: 201 }, () => event(1, 'checkIn', 0)) }), 400, 'invalid_input');
      expectError(await hr().post('/api/hr/events', { events: [{ employeeNo: '1', occurredAt: 'kecha', status: 'checkIn' }] }), 400, 'invalid_input');
      expectError(await hr().post('/api/hr/events', {}), 400, 'invalid_input');
    });
  });

  describe('staff tabel number', () => {
    it('is saved and shown in the snapshot; a duplicate -> 409 employee_no_taken', async () => {
      const d = await freshNo(doctor);
      expect((await t.db()).staff.find((s) => s.id === doctor.id)?.employeeNo).toBe(d.employeeNo);
      await t.rejects(() => admin.put(`/api/staff/${nurse.id}`, { ...nurse, employeeNo: d.employeeNo }), 409, 'employee_no_taken');
      await t.rejects(() => admin.put(`/api/staff/${nurse.id}`, { ...nurse, employeeNo: 0 }), 400, 'invalid_input', /employeeNo/);
      await t.rejects(() => admin.put(`/api/staff/${nurse.id}`, { ...nurse, employeeNo: 1.5 }), 400, 'invalid_input', /employeeNo/);
      doctor = d;
    });
  });

  describe('login with FaceID on', () => {
    beforeAll(async () => {
      await setFaceId(true);
    });
    afterAll(async () => {
      await setFaceId(false);
    });

    it('login-info says so', async () => {
      expect((await ok(t.anon.get('/api/auth/login-info'), 200)).faceIdRequired).toBe(true);
    });

    it('no terminal pass -> 403 faceid_checkin_required (after a correct password only); admin is not checked', async () => {
      expectError(await login(doctor), 403, 'faceid_checkin_required');
      expectError(await t.anon.post('/api/auth/login', { login: doctor.login, password: 'wrong' }), 401, 'wrong_login');
      await ok(t.anon.post('/api/auth/login', { login: (await t.loginInfo()).staff!.find((s) => s.id === 'u_admin')!.login, password: PASSWORD }), 200);
    });

    it('«Kirish» within 16 hours lets in; then «Chiqish» lets in only within 10 minutes (each pass newer than the last)', async () => {
      const n = doctor.employeeNo!;
      await send([event(n, 'checkIn', 17 * 60 * MIN)]);
      expectError(await login(doctor), 403, 'faceid_checkin_required');
      await send([event(n, 'checkIn', 15 * 60 * MIN)]);
      await ok(login(doctor), 200);
      // the last pass decides: «Chiqish» 11 minutes ago — no (even though «Kirish» was within 16 hours)
      await send([event(n, 'checkOut', 11 * MIN)]);
      expectError(await login(doctor), 403, 'faceid_checkin_required');
      await send([event(n, 'checkOut', 5 * MIN)]);
      await ok(login(doctor), 200);
    });

    it('«Kirish» then «Chiqish» 20 minutes ago -> no; FaceID off -> login without the terminal', async () => {
      other = await freshNo(other);
      await send([event(other.employeeNo!, 'checkIn', 60 * MIN), event(other.employeeNo!, 'checkOut', 20 * MIN)]);
      expectError(await login(other), 403, 'faceid_checkin_required');
      await setFaceId(false);
      try {
        await ok(login(other), 200);
      } finally {
        await setFaceId(true);
      }
    });
  });

  describe('nurse shift with FaceID on', () => {
    let api: Api;

    beforeAll(async () => {
      nurse = await freshNo(nurse);
      await send([event(nurse.employeeNo!, 'checkIn', 30 * MIN)]);
      await setFaceId(true);
      const token = (await ok<{ token: string }>(login(nurse), 200)).token;
      api = t.api(token);
      // u_nurse4 must not have an open shift
      await setFaceId(false);
      await ok(api.post('/api/nurse/shift/close', {}), 201);
      await setFaceId(true);
    });
    afterAll(async () => {
      await setFaceId(false);
    });

    it('open: «Kirish» older than 10 minutes -> 403; a fresh «Kirish» -> opens', async () => {
      await t.rejects(() => api.post('/api/nurse/shift/open'), 403, 'faceid_checkin_required');
      await send([event(nurse.employeeNo!, 'checkIn', MIN)]);
      const { result } = await t.cmd<NurseShift>(() => api.post('/api/nurse/shift/open'), 201);
      expect(result.nurseId).toBe(nurse.id);
      // already open — returned as is (no terminal check)
      await send([event(nurse.employeeNo!, 'checkOut', 30 * 1000)]);
      await t.noop(() => api.post('/api/nurse/shift/open'));
    });

    it('close: needs «Chiqish» within 10 minutes (the last pass)', async () => {
      await send([event(nurse.employeeNo!, 'checkIn', 20 * 1000)]);
      await t.rejects(() => api.post('/api/nurse/shift/close', {}), 403, 'faceid_checkout_required');
      await send([event(nurse.employeeNo!, 'checkOut', 10 * 1000)]);
      const { result } = await t.cmd<NurseShift>(() => api.post('/api/nurse/shift/close', { note: 'ok' }), 201);
      expect(result.closedAt).toEqual(expect.any(String));
      // no open shift — nothing to check
      await t.noop(() => api.post('/api/nurse/shift/close', {}));
    });
  });
});
