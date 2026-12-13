import request from 'supertest';
import { COLLECTIONS } from '../src/domain/api';
import type { StaffInput } from '../src/domain/inputs';
import type { Staff } from '../src/domain/types';
import { createTestApp, expectError, findKeys, ok, PASSWORD, upsertedRow, type Api, type TestApp } from './helpers';

/** Authentication, own profile and password, login page info, snapshot, health. */
describe('auth, profile, snapshot', () => {
  let t: TestApp;
  let admin: Api;

  /** New staff member created by the admin (to deactivate / change password without touching demo staff). */
  async function newStaff(login: string, extra: Partial<StaffInput> = {}): Promise<Staff> {
    const id = `u_t_${login}`;
    const body = { id, fullName: `Test ${login} Xodim`, role: 'nurse', login, phone: '+998900000000', active: true, createdAt: '', password: 'pass1', ...extra };
    return (await ok(admin.put(`/api/staff/${id}`, body), 200)).result as Staff;
  }

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
  });

  afterAll(async () => {
    await t?.close();
  });

  describe('GET /api/health', () => {
    it('is public', async () => {
      const body = await ok(t.anon.get('/api/health'), 200);
      expect(body).toEqual({ ok: true, time: expect.any(String), tz: expect.any(String) });
    });
  });

  describe('GET /api/auth/login-info', () => {
    it('is public: clinic name/address and (demo mode) the active staff list without secrets', async () => {
      const info = await ok(t.anon.get('/api/auth/login-info'), 200);
      expect(info.demo).toBe(true);
      expect(info.clinic).toEqual({
        name: 'XORAZM VITA MED',
        legalName: expect.any(String),
        address: expect.any(String),
        phone: expect.any(String),
      });
      const staff = info.staff as Record<string, unknown>[];
      expect(staff.length).toBeGreaterThanOrEqual(17);
      expect(staff).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'u_admin', login: 'admin', role: 'admin' })]));
      for (const s of staff) {
        for (const key of Object.keys(s)) expect(['id', 'fullName', 'role', 'login', 'specialty']).toContain(key);
      }
      expect(findKeys(info, ['password', 'passwordHash'])).toEqual([]);
    });

    it('does not list staff when demo mode is off', async () => {
      process.env.DEMO = '0';
      try {
        const info = await ok(t.anon.get('/api/auth/login-info'), 200);
        expect(info.demo).toBe(false);
        expect(info.staff).toBeUndefined();
      } finally {
        process.env.DEMO = '1';
      }
    });

    it('lists only active staff', async () => {
      await newStaff('inactive1', { active: false, password: 'pass1' });
      const info = await ok(t.anon.get('/api/auth/login-info'), 200);
      expect(info.staff.map((s: Staff) => s.id)).not.toContain('u_t_inactive1');
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns a token and the staff member (without password hash)', async () => {
      const body = await ok(t.anon.post('/api/auth/login', { login: 'terapevt', password: PASSWORD }), 200);
      expect(body.token).toEqual(expect.any(String));
      expect(body.staff).toMatchObject({ id: 'u_doc1', role: 'doctor', login: 'terapevt', active: true });
      expect(findKeys(body, ['password', 'passwordHash'])).toEqual([]);
      // the token works
      const me = await ok(t.api(body.token).get('/api/auth/me'), 200);
      expect(me.id).toBe('u_doc1');
    });

    it('login is case-insensitive and trimmed', async () => {
      const body = await ok(t.anon.post('/api/auth/login', { login: '  ADMIN ', password: PASSWORD }), 200);
      expect(body.staff.id).toBe('u_admin');
    });

    it('wrong password or unknown login -> 401 wrong_login', async () => {
      expectError(await t.anon.post('/api/auth/login', { login: 'admin', password: 'nope' }), 401, 'wrong_login');
      expectError(await t.anon.post('/api/auth/login', { login: 'no_such_user', password: PASSWORD }), 401, 'wrong_login');
    });

    it('inactive staff member -> 401 wrong_login (even with the right password)', async () => {
      await newStaff('inactive2', { active: false, password: 'pass1' });
      expectError(await t.anon.post('/api/auth/login', { login: 'inactive2', password: 'pass1' }), 401, 'wrong_login');
    });

    it('400 invalid_input for a bad body', async () => {
      expectError(await t.anon.post('/api/auth/login', { login: 'admin' }), 400, 'invalid_input', /password/);
      expectError(await t.anon.post('/api/auth/login', { login: 123, password: PASSWORD }), 400, 'invalid_input', /login/);
      expectError(await t.anon.post('/api/auth/login', { login: 'x'.repeat(65), password: PASSWORD }), 400, 'invalid_input', /login/);
      expectError(await t.anon.post('/api/auth/login', {}), 400, 'invalid_input');
    });

    it('unreadable bodies: 400 invalid_input / 413 too_large, never a 404 "Cannot POST"', async () => {
      const raw = () => request(t.server).post('/api/auth/login');
      expectError(await raw().set('Content-Type', 'application/json').send('{"login": '), 400, 'invalid_input', 'JSON');
      // gzip header with a body that is not gzip (zlib error has no body-parser type)
      expectError(await raw().set('Content-Type', 'application/json').set('Content-Encoding', 'gzip').send('not gzip at all'), 400, 'invalid_input');
      expectError(await raw().set('Content-Type', 'application/json').send(JSON.stringify({ login: 'x'.repeat(11 * 1024 * 1024) })), 413, 'too_large');
      expectError(await raw().set('Content-Type', 'application/x-www-form-urlencoded').send(`login=${'x'.repeat(11 * 1024 * 1024)}`), 413, 'too_large');
      // a form body is read (not 404) — validation answers
      expectError(await raw().set('Content-Type', 'application/x-www-form-urlencoded').send('login=admin'), 400, 'invalid_input', /password/);
    });
  });

  describe('login limits and the device cookie', () => {
    const saved = process.env.THROTTLE;
    // the limits are on only here (setup-env turns them off for the other tests)
    beforeEach(() => delete process.env.THROTTLE);
    afterEach(() => {
      process.env.THROTTLE = saved;
    });

    const cookieOf = (res: request.Response): string => {
      const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      const found = set.find((c) => c.startsWith('med_device='));
      if (!found) throw new Error(`no med_device cookie: ${JSON.stringify(set)}`);
      return found;
    };

    it('a successful login sets the HttpOnly device cookie (180 days, only /api/auth, SameSite=Strict); a failed one does not', async () => {
      const res = await t.anon.post('/api/auth/login', { login: 'qabul2', password: PASSWORD });
      expect(res.status).toBe(200);
      const cookie = cookieOf(res);
      expect(cookie).toMatch(/^med_device=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43};/);
      expect(cookie).toMatch(/; Max-Age=15552000;/);
      expect(cookie).toMatch(/; Path=\/api\/auth;/);
      expect(cookie).toMatch(/; HttpOnly/);
      expect(cookie).toMatch(/; SameSite=Strict/);
      const failed = await t.anon.post('/api/auth/login', { login: 'qabul2', password: 'wrong' });
      expectError(failed, 401, 'wrong_login');
      expect(failed.headers['set-cookie']).toBeUndefined();
    });

    it('10 wrong passwords block unknown browsers; the browser that logged in before still gets in, a forged cookie does not', async () => {
      const staff = await newStaff('cookie1');
      const first = await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' });
      expect(first.status).toBe(200);
      const device = cookieOf(first).split(';')[0];
      for (let i = 0; i < 10; i++) expectError(await t.anon.post('/api/auth/login', { login: staff.login, password: `wrong${i}` }), 401, 'wrong_login');
      // the right password from an unknown browser (same IP) — blocked
      expectError(await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' }), 429, 'too_many_attempts');
      // a cookie that is not signed by the server — just an unknown browser
      expectError(await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' }).set('Cookie', `med_device=${'A'.repeat(30)}.${'B'.repeat(43)}`), 429, 'too_many_attempts');
      // the staff member's own browser
      const own = await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' }).set('Cookie', device);
      expect(own.status).toBe(200);
      cookieOf(own);
      // other logins are not affected
      expect((await t.anon.post('/api/auth/login', { login: 'qabul2', password: PASSWORD })).status).toBe(200);
    });

    it('wrong passwords in the trusted browser are limited there too (10 per device + login)', async () => {
      const staff = await newStaff('cookie2');
      const device = cookieOf(await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' })).split(';')[0];
      for (let i = 0; i < 10; i++) expectError(await t.anon.post('/api/auth/login', { login: staff.login, password: `wrong${i}` }).set('Cookie', device), 401, 'wrong_login');
      expectError(await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' }).set('Cookie', device), 429, 'too_many_attempts');
      // they were counted for the device only — another browser of the same IP is not blocked
      expect((await t.anon.post('/api/auth/login', { login: staff.login, password: 'pass1' })).status).toBe(200);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns the logged-in staff member', async () => {
      const me = await ok((await t.as('u_lab')).get('/api/auth/me'), 200);
      expect(me).toMatchObject({ id: 'u_lab', role: 'lab', login: 'lab' });
      expect(findKeys(me, ['password', 'passwordHash'])).toEqual([]);
    });

    it('401 unauthorized without a token, with a garbage token or a non-Bearer header', async () => {
      expectError(await t.anon.get('/api/auth/me'), 401, 'unauthorized');
      expectError(await t.api('garbage.token.value').get('/api/auth/me'), 401, 'unauthorized');
      const token = await t.login('admin');
      expectError(await t.anon.get('/api/auth/me').set('Authorization', `Token ${token}`), 401, 'unauthorized');
    });

    it('a token stops working as soon as the staff member is deactivated', async () => {
      const staff = await newStaff('deact1');
      const token = await t.login('deact1', 'pass1');
      await ok(t.api(token).get('/api/auth/me'), 200);
      await ok(admin.put(`/api/staff/${staff.id}`, { ...staff, active: false }), 200);
      expectError(await t.api(token).get('/api/auth/me'), 401, 'unauthorized');
      expectError(await t.api(token).get('/api/snapshot'), 401, 'unauthorized');
    });
  });

  describe('PATCH /api/auth/profile', () => {
    it('updates own name (whitespace normalized), phone and photo; patch has the staff row', async () => {
      const physio = await t.as('u_physio');
      const { result, patch } = await t.cmd(
        () => physio.patch('/api/auth/profile', { fullName: '  Masharipova   Sevara  Ikromovna ', phone: ' +998901112233 ', photo: 'data:image/png;base64,AAAA' }),
        200,
      );
      expect(result).toBeNull();
      const row = upsertedRow<Staff>(patch, 'staff', 'u_physio');
      expect(row).toMatchObject({ fullName: 'Masharipova Sevara Ikromovna', phone: '+998901112233', photo: 'data:image/png;base64,AAAA', role: 'physio' });
      expect(findKeys(patch, ['password', 'passwordHash'])).toEqual([]);
      // only own row changed
      expect(patch.upsert?.staff).toHaveLength(1);

      // omitting the photo removes it
      const second = await t.cmd(() => physio.patch('/api/auth/profile', { fullName: 'Masharipova Sevara', phone: '+998901112233' }), 200);
      const after = upsertedRow<Staff>(second.patch, 'staff', 'u_physio');
      expect(after.fullName).toBe('Masharipova Sevara');
      expect(after.photo).toBeUndefined();
    });

    it('a single-word name -> 400 invalid_input', async () => {
      const physio = await t.as('u_physio');
      await t.rejects(() => physio.patch('/api/auth/profile', { fullName: '  Sevara  ', phone: '1' }), 400, 'invalid_input', /fullName/);
    });

    it('400 invalid_input for a bad body', async () => {
      const physio = await t.as('u_physio');
      await t.rejects(() => physio.patch('/api/auth/profile', { fullName: 'A B' }), 400, 'invalid_input', /phone/);
      await t.rejects(() => physio.patch('/api/auth/profile', { fullName: 'A B', phone: 5 }), 400, 'invalid_input', /phone/);
      await t.rejects(() => physio.patch('/api/auth/profile', { fullName: 'A B', phone: '1', photo: 7 }), 400, 'invalid_input', /photo/);
    });

    it('401 without a token', async () => {
      expectError(await t.anon.patch('/api/auth/profile', { fullName: 'A B', phone: '1' }), 401, 'unauthorized');
    });
  });

  describe('POST /api/auth/password', () => {
    it('changes the password: the old one stops working, the new one works; returns a new token for this tab', async () => {
      const massage = await t.as('u_massage');
      // another session of the same staff member (e.g. a second computer)
      const other = (await ok(t.anon.post('/api/auth/login', { login: 'massaj', password: PASSWORD }), 200)).token as string;
      const body = await ok(massage.post('/api/auth/password', { current: PASSWORD, next: 'newpass' }), 200);
      expect(body).toEqual({ ok: true, token: expect.any(String) });
      expectError(await t.anon.post('/api/auth/login', { login: 'massaj', password: PASSWORD }), 401, 'wrong_login');
      const relogin = await ok(t.anon.post('/api/auth/login', { login: 'massaj', password: 'newpass' }), 200);
      expect(relogin.staff.id).toBe('u_massage');
      // Tuzatilgan xato (avval): eski tokenlar (shu tab'niki ham, boshqa kompyuterniki ham) ishlayverardi
      expectError(await massage.get('/api/auth/me'), 401, 'unauthorized');
      expectError(await t.api(other).get('/api/auth/me'), 401, 'unauthorized');
      // this tab continues with the returned token
      const renewed = t.api(body.token);
      expect((await ok(renewed.get('/api/auth/me'), 200)).id).toBe('u_massage');
      // and back (other checks below use the demo password)
      const back = await ok(renewed.post('/api/auth/password', { current: 'newpass', next: PASSWORD }), 200);
      expectError(await renewed.get('/api/auth/me'), 401, 'unauthorized');
      await ok(t.api(back.token).get('/api/auth/me'), 200);
    });

    it('wrong current password -> 400 wrong_password', async () => {
      const lab = await t.as('u_lab');
      expectError(await lab.post('/api/auth/password', { current: 'wrong', next: 'newpass' }), 400, 'wrong_password');
      await ok(t.anon.post('/api/auth/login', { login: 'lab', password: PASSWORD }), 200);
    });

    it('same password -> 400 same_password', async () => {
      const lab = await t.as('u_lab');
      expectError(await lab.post('/api/auth/password', { current: PASSWORD, next: PASSWORD }), 400, 'same_password');
    });

    it('new password shorter than 4 characters -> 400 weak_password', async () => {
      const lab = await t.as('u_lab');
      expectError(await lab.post('/api/auth/password', { current: PASSWORD, next: '123' }), 400, 'weak_password');
      await ok(t.anon.post('/api/auth/login', { login: 'lab', password: PASSWORD }), 200);
    });

    it('400 invalid_input for a bad body', async () => {
      const lab = await t.as('u_lab');
      expectError(await lab.post('/api/auth/password', { current: PASSWORD }), 400, 'invalid_input', /next/);
      expectError(await lab.post('/api/auth/password', { current: 1234, next: 'abcdef' }), 400, 'invalid_input', /current/);
    });

    it('401 without a token', async () => {
      expectError(await t.anon.post('/api/auth/password', { current: PASSWORD, next: 'abcdef' }), 401, 'unauthorized');
    });
  });

  describe('GET /api/snapshot', () => {
    it('returns the whole state and rev; never contains password or passwordHash', async () => {
      const snap = await ok((await t.as('u_rec1')).get('/api/snapshot'), 200);
      expect(snap.rev).toBe(await t.rev());
      for (const name of COLLECTIONS) expect(Array.isArray(snap.db[name])).toBe(true);
      expect(snap.db.settings.name).toBe('XORAZM VITA MED');
      expect(snap.db.counters).toEqual({ card: expect.any(Number), stay: expect.any(Number), order: expect.any(Number), payment: expect.any(Number) });
      expect(snap.db.seed).toMatch(/^demo-/);
      expect(snap.db.staff.length).toBeGreaterThanOrEqual(17);
      expect(snap.db.patients.length).toBeGreaterThan(0);
      expect(findKeys(snap, ['password', 'passwordHash'])).toEqual([]);
      expect(JSON.stringify(snap)).not.toMatch(/passwordHash|\$2[aby]\$/);
    });

    it('is available to every role (e.g. nurse)', async () => {
      const snap = await ok((await t.as('u_nurse1')).get('/api/snapshot'), 200);
      expect(snap.db.staff.some((s: Staff) => s.id === 'u_nurse1')).toBe(true);
    });

    it('401 without a token', async () => {
      expectError(await t.anon.get('/api/snapshot'), 401, 'unauthorized');
    });
  });
});
