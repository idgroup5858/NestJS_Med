import type { Socket } from 'socket.io-client';
import type { Patch } from '../src/domain/api';
import type { Staff } from '../src/domain/types';
import {
  collectEvents,
  connectSocket,
  createTestApp,
  findKeys,
  nextEvent,
  ok,
  patientBody,
  sleep,
  upsertedRow,
  type Api,
  type Connected,
  type TestApp,
} from './helpers';

/** Socket.IO: `ready` / `auth_error` on connect, every REST change as a `patch` to all staff screens. */
describe('realtime (Socket.IO)', () => {
  let t: TestApp;
  let admin: Api;
  let rec: Api;
  let nurse: Api;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
    rec = await t.as('u_rec1');
    nurse = await t.as('u_nurse1');
  });

  afterAll(async () => {
    for (const s of sockets) s.disconnect();
    await t?.close();
  });

  async function connect(token?: unknown): Promise<Connected> {
    const c = await connectSocket(t.url, token);
    sockets.push(c.socket);
    return c;
  }

  async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
    const until = Date.now() + ms;
    while (!check()) {
      if (Date.now() > until) throw new Error('waitFor: timeout');
      await sleep(20);
    }
  }

  /** New active staff member with a password; returns the row and a token. */
  async function newStaff(login: string): Promise<{ staff: Staff; token: string }> {
    const id = `u_t_${login}`;
    const body = { id, fullName: `Socket ${login} Test`, role: 'nurse', login, phone: '', active: true, createdAt: '', password: 'pass1' };
    const staff = (await ok(admin.put(`/api/staff/${id}`, body), 200)).result as Staff;
    return { staff, token: await t.login(login, 'pass1') };
  }

  it('a valid token: "ready" with the current rev', async () => {
    const c = await connect(admin.token);
    expect(c.authError).toBeUndefined();
    expect(c.ready).toEqual({ rev: await t.rev() });
    expect(c.socket.connected).toBe(true);
  });

  it('an invalid, missing or non-string token: "auth_error" { code: unauthorized }, then disconnected by the server', async () => {
    for (const token of ['not-a-jwt', undefined, 12345, `${admin.token}x`]) {
      const c = await connect(token);
      expect(c.ready).toBeUndefined();
      expect(c.authError).toEqual({ code: 'unauthorized' });
      expect(await c.disconnected).toBe('io server disconnect');
    }
  });

  it('a token of a deactivated staff member: "auth_error"', async () => {
    const { staff, token } = await newStaff('sockoff');
    await ok(admin.put(`/api/staff/${staff.id}`, { ...staff, active: false }), 200);
    const c = await connect(token);
    expect(c.authError).toEqual({ code: 'unauthorized' });
    expect(await c.disconnected).toBe('io server disconnect');
  });

  it('every connected screen receives exactly the patch the REST command returned', async () => {
    const a = await connect(admin.token);
    const b = await connect(nurse.token);
    const gotA = nextEvent<Patch>(a.socket, 'patch');
    const gotB = nextEvent<Patch>(b.socket, 'patch');
    const { result, patch } = await t.cmd(() => rec.post('/api/patients', patientBody()), 201);
    expect(upsertedRow(patch, 'patients', result.id)).toEqual(result);
    expect(await gotA).toEqual(patch);
    expect(await gotB).toEqual(patch);
  });

  it('a command that changes nothing sends no patch', async () => {
    const a = await connect(admin.token);
    const next = nextEvent<Patch>(a.socket, 'patch');
    // the nurse has no open shift: closing it changes nothing
    await t.noop(() => nurse.post('/api/nurse/shift/close', {}));
    const { patch } = await t.cmd(() => rec.post('/api/patients', patientBody()), 201);
    // the first patch on the socket is the one of the real change
    expect(await next).toEqual(patch);
  });

  it('concurrent commands: patches arrive once each, in rev order', async () => {
    const a = await connect(admin.token);
    const events = collectEvents<Patch>(a.socket, 'patch');
    const before = await t.rev();
    await Promise.all(Array.from({ length: 6 }, () => ok(rec.post('/api/patients', patientBody()), 201)));
    await waitFor(() => events.length >= 6);
    await sleep(100);
    expect(events.map((p) => p.rev)).toEqual([1, 2, 3, 4, 5, 6].map((n) => before + n));
  });

  it('staff patches on the socket carry no password data', async () => {
    const a = await connect(admin.token);
    const next = nextEvent<Patch>(a.socket, 'patch');
    const { staff } = await newStaff('socknew');
    const patch = await next;
    expect(upsertedRow(patch, 'staff', staff.id)).toEqual(staff);
    expect(findKeys(patch, ['password', 'passwordHash'])).toEqual([]);
  });

  it('deactivating a staff member: their open screens get "auth_error" and are disconnected, others stay', async () => {
    const { staff, token } = await newStaff('sockkick');
    const victim = await connect(token);
    const other = await connect(admin.token);
    expect(victim.ready).toBeDefined();
    const kicked = nextEvent<{ code: string }>(victim.socket, 'auth_error');
    const otherPatch = nextEvent<Patch>(other.socket, 'patch');
    await t.cmd(() => admin.put(`/api/staff/${staff.id}`, { ...staff, active: false }), 200);
    expect(await kicked).toEqual({ code: 'unauthorized' });
    expect(await victim.disconnected).toBe('io server disconnect');
    expect(upsertedRow<Staff>(await otherPatch, 'staff', staff.id).active).toBe(false);
    await sleep(100);
    expect(other.socket.connected).toBe(true);
  });

  it('changing the password: the old screens get "auth_error" after a short delay, a screen with the new token stays', async () => {
    const { token } = await newStaff('sockpass');
    const old = await connect(token);
    expect(old.ready).toBeDefined();
    const kicked = nextEvent<{ code: string }>(old.socket, 'auth_error');
    const { token: fresh } = await ok<{ token: string }>(t.api(token).post('/api/auth/password', { current: 'pass1', next: 'pass2' }), 200);
    // the tab that changed the password reconnects with the new token before the old screens are dropped
    const renewed = await connect(fresh);
    expect(renewed.ready).toBeDefined();
    expect(await kicked).toEqual({ code: 'unauthorized' });
    expect(await old.disconnected).toBe('io server disconnect');
    await sleep(100);
    expect(renewed.socket.connected).toBe(true);
    // the old token cannot connect again
    const again = await connect(token);
    expect(again.authError).toEqual({ code: 'unauthorized' });
  });

  it('demo reset: every screen gets { rev, reload: true }', async () => {
    const a = await connect(rec.token);
    const next = nextEvent<Patch>(a.socket, 'patch');
    const { rev } = await ok<{ rev: number }>(admin.post('/api/demo/reset'), 200);
    expect(await next).toEqual({ rev, reload: true });
  });
});
