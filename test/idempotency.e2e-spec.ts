import { DataSource } from 'typeorm';
import type { CommandResponse } from '../src/domain/api';
import type { Patient } from '../src/domain/types';
import { IdempotencyKeyRow } from '../src/database/entities';
import { StoreService } from '../src/store/store.service';
import { createTestApp, expectError, ok, PASSWORD, patientBody, type Api, type TestApp } from './helpers';

/** `Idempotency-Key`: a repeated changing request is executed once, the saved response comes back. */
describe('idempotency keys', () => {
  let t: TestApp;
  let rec: Api;
  let rec2: Api;
  let admin: Api;
  let n = 0;
  /** a fresh valid key for every test */
  const newKey = () => `test-key-${Date.now().toString(36)}-${(n += 1)}-abcdef`;

  beforeAll(async () => {
    t = await createTestApp();
    rec = await t.as('u_rec1');
    rec2 = await t.as('u_rec2');
    admin = await t.as('u_admin');
  });
  afterAll(async () => {
    await t?.close();
  });

  const patients = async (lastName: string) => (await t.db()).patients.filter((p) => p.lastName === lastName);
  const keyRows = () => t.app.get(DataSource).manager.count(IdempotencyKeyRow);

  it('the same request with the same key: executed once, the same response, no new rev', async () => {
    const key = newKey();
    const body = patientBody();
    const first = await ok<CommandResponse<Patient>>(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    const rev = await t.rev();
    const again = await ok<CommandResponse<Patient>>(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    expect(again).toEqual(first);
    expect(await t.rev()).toBe(rev);
    expect(await patients(body.lastName)).toHaveLength(1);
  });

  it('without a key (or with another key) the same request is a new action', async () => {
    const body = patientBody();
    await ok(rec.post('/api/patients', body), 201);
    await ok(rec.post('/api/patients', body), 201);
    await ok(rec.post('/api/patients', body).set('Idempotency-Key', newKey()), 201);
    await ok(rec.post('/api/patients', body).set('Idempotency-Key', newKey()), 201);
    expect(await patients(body.lastName)).toHaveLength(4);
  });

  it('parallel duplicates (double click): one action, every caller gets the same response', async () => {
    const key = newKey();
    const body = patientBody();
    const responses = await Promise.all([1, 2, 3].map(() => ok<CommandResponse<Patient>>(rec.post('/api/patients', body).set('Idempotency-Key', key), 201)));
    expect(new Set(responses.map((r) => r.result.id)).size).toBe(1);
    expect(new Set(responses.map((r) => r.patch.rev)).size).toBe(1);
    expect(await patients(body.lastName)).toHaveLength(1);
  });

  it('the key with another body or another path -> 400 invalid_input, nothing executed', async () => {
    const key = newKey();
    const body = patientBody();
    const { result } = await ok<CommandResponse<Patient>>(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    const rev = await t.rev();
    expectError(await rec.post('/api/patients', { ...body, firstName: 'Boshqa' }).set('Idempotency-Key', key), 400, 'invalid_input', /Idempotency-Key/);
    expectError(await rec.patch(`/api/patients/${result.id}`, { patch: { note: 'x' } }).set('Idempotency-Key', key), 400, 'invalid_input', /Idempotency-Key/);
    expect(await t.rev()).toBe(rev);
  });

  it('keys are per staff member: another one with the same key performs their own action', async () => {
    const key = newKey();
    const body = patientBody();
    const a = await ok<CommandResponse<Patient>>(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    const b = await ok<CommandResponse<Patient>>(rec2.post('/api/patients', body).set('Idempotency-Key', key), 201);
    expect(b.result.id).not.toBe(a.result.id);
    expect(await patients(body.lastName)).toHaveLength(2);
  });

  it('a failed action is not saved: the key can be used again', async () => {
    const key = newKey();
    const body = patientBody();
    // the validation pipe rejects it before the action
    expectError(await rec.post('/api/patients', { ...body, sex: 'X' }).set('Idempotency-Key', key), 400, 'invalid_input');
    // the action itself fails (a business rule) — nothing saved either
    expectError(await rec.patch('/api/patients/no-such-patient', { patch: { note: 'x' } }).set('Idempotency-Key', key), 404, 'not_found');
    const rows = await keyRows();
    await ok(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    expect(await keyRows()).toBe(rows + 1);
    expect(await patients(body.lastName)).toHaveLength(1);
  });

  it('a malformed key -> 400 invalid_input (too short, too long, bad characters)', async () => {
    const rev = await t.rev();
    for (const bad of ['short', 'x'.repeat(101), 'has spaces in the key 123', 'dots.in.the.key.are.bad', 'percent%key%percent%key']) {
      expectError(await rec.post('/api/patients', patientBody()).set('Idempotency-Key', bad), 400, 'invalid_input', /Idempotency-Key/);
    }
    expect(await t.rev()).toBe(rev);
  });

  it('ignored on reads and on /auth, /demo, /faceid (even a malformed key)', async () => {
    await ok(rec.get('/api/snapshot').set('Idempotency-Key', 'bad'), 200);
    const login = (await t.loginInfo()).staff!.find((s) => s.id === 'u_rec1')!.login;
    const key = newKey();
    for (let i = 0; i < 2; i++) {
      const res = await ok<{ token: string }>(t.anon.post('/api/auth/login', { login, password: PASSWORD }).set('Idempotency-Key', key), 200);
      expect(res.token).toEqual(expect.any(String));
    }
    await ok(t.anon.post('/api/auth/login', { login, password: PASSWORD }).set('Idempotency-Key', 'bad'), 200);
    await ok(admin.get('/api/faceid').set('Idempotency-Key', 'bad'), 200);
  });

  it('a saved response older than 24 hours is ignored (and cleaned up)', async () => {
    const key = newKey();
    const body = patientBody();
    await ok(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    const ds = t.app.get(DataSource);
    await ds.query(`UPDATE "idempotency_keys" SET "createdAt" = now() - interval '25 hours' WHERE "key" = $1`, [key]);
    // expired: the request is a new action, the row is overwritten
    await ok(rec.post('/api/patients', body).set('Idempotency-Key', key), 201);
    expect(await patients(body.lastName)).toHaveLength(2);
    await ds.query(`UPDATE "idempotency_keys" SET "createdAt" = now() - interval '25 hours' WHERE "key" = $1`, [key]);
    expect(await t.app.get(StoreService).cleanupIdempotency()).toBeGreaterThanOrEqual(1);
    expect(await ds.manager.countBy(IdempotencyKeyRow, { key })).toBe(0);
  });

  it('demo reset clears the saved responses', async () => {
    await ok(rec.post('/api/patients', patientBody()).set('Idempotency-Key', newKey()), 201);
    expect(await keyRows()).toBeGreaterThan(0);
    await ok(admin.post('/api/demo/reset'), 200);
    expect(await keyRows()).toBe(0);
  });
});
