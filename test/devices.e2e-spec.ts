import { createTestApp, findKeys, ok, type TestApp } from './helpers';
import type { DevicesState } from '../src/devices/devices.types';

/** «Apparatlar» bo'limi: kim ko'radi, parol faqat adminga. Testlarda qabul qiluvchilar o'chiq (`DEVICES=off`). */
describe('Apparatlar (EKG / UZI ulash)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(() => t.close());

  it('admin: holat; qabul qiluvchilar o‘chiq (parol yuklanmagan)', async () => {
    const state = await ok<DevicesState>((await t.as('u_admin')).get('/api/devices'), 200);
    expect(state.enabled).toBe(false);
    expect(state.ekg.status.state).toBe('off');
    expect(state.uzi.status.state).toBe('off');
    expect(state.ekg).toMatchObject({ port: 21, user: 'EDANDAT', passwordFromEnv: true });
    expect(state.uzi).toMatchObject({ port: 11112, aeTitle: 'VITAMED' });
    expect(state.ekg.password).toBeUndefined();
    expect(state.ekg.pasv).toBe('50000-50010');
  });

  it('UZI vrachi: ko‘radi, lekin parolni emas; qayta ishga tushira olmaydi', async () => {
    const uzi = await t.as('u_uzi');
    const state = await ok<DevicesState>(uzi.get('/api/devices'), 200);
    expect(findKeys(state, ['password'])).toEqual([]);
    expect((await uzi.post('/api/devices/restart')).status).toBe(403);
    expect((await uzi.post('/api/devices/ekg/password')).status).toBe(403);
  });

  it('boshqalar va tokensiz — kira olmaydi', async () => {
    expect((await (await t.as('u_rec1')).get('/api/devices')).status).toBe(403);
    expect((await t.anon.get('/api/devices')).status).toBe(401);
  });

  it('o‘chiq holatda qayta ishga tushirish — rad etiladi; noto‘g‘ri fayl — 404', async () => {
    const admin = await t.as('u_admin');
    expect((await admin.post('/api/devices/restart')).status).toBe(403);
    expect((await admin.get('/api/devices/files/..%2F..%2Fpackage.json')).status).toBe(404);
    expect((await admin.get('/api/devices/files/ekg.2026-12-25.090000000-abcdef')).status).toBe(404);
  });
});
