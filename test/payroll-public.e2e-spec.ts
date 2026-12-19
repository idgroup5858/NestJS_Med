import type { CommandResponse, PublicResults } from '../src/domain/api';
import { orderReferrer, payrollMonth, shareItems } from '../src/domain/clinic';
import type { Order, Patient, Payment, PayrollRecord, Stay } from '../src/domain/types';
import {
  addDays,
  admit,
  createOrders,
  createPatient,
  createTestApp,
  DIAGNOSIS,
  expectRemoved,
  findKeys,
  freeBed,
  ok,
  paidOrder,
  pay,
  todayISO,
  upsertedRow,
  type Api,
  type TestApp,
} from './helpers';

/** Payroll (doctors' shares by month, admin only) and the public result page (QR on the result blanks, no token). */
describe('payroll and public results', () => {
  let t: TestApp;
  let admin: Api;
  let rec: Api;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
    rec = await t.as('u_rec1');
  });

  afterAll(async () => {
    await t?.close();
  });

  const month = () => todayISO().slice(0, 7);
  const records = async (m: string): Promise<PayrollRecord[]> => (await t.db()).payrolls.filter((r) => r.month === m);

  // ─────────────────────────── payroll ───────────────────────────

  // Runs before the month is closed below: the close test compares the server's records with the domain computation
  // on the snapshot, so these payments are checked on the server side too (stays / orders loaded by `monthScope`).
  describe('referral share of inpatient orders', () => {
    let stay: Stay;
    let byRec: Order;
    let byDoc2: Order;
    let settlement: Payment;

    it('setup: doc1 admits, reception and doc2 refer the inpatient, discharge, the stay is settled', async () => {
      const doc1 = await t.as('u_doc1');
      const doc2 = await t.as('u_doc2');
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db());
      stay = await admit(doc1, p.id, roomId, bed);
      [byRec] = await createOrders(rec, p.id, [{ serviceId: 'uzi_thyroid' }], { stayId: stay.id });
      [byDoc2] = await createOrders(doc2, p.id, [{ serviceId: 'lab_oak' }], { stayId: stay.id });
      expect(byRec).toMatchObject({ orderedBy: 'u_rec1', billing: 'stay', status: 'queued', stayId: stay.id, category: 'uzi' });
      expect(byDoc2).toMatchObject({ orderedBy: 'u_doc2', billing: 'stay', status: 'queued', stayId: stay.id, category: 'lab' });
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      settlement = (await ok<CommandResponse<Payment>>(rec.post(`/api/stays/${stay.id}/settle`, { checkout: { method: 'cash' } }), 201)).result;
      expect(settlement.lines.filter((l) => l.kind === 'order').map((l) => l.refId)).toEqual(expect.arrayContaining([byRec.id, byDoc2.id]));
    });

    it('entered by reception -> the attending doctor gets the referral share; entered by a doctor -> that doctor', async () => {
      const db = await t.db();
      expect(orderReferrer(db, byRec)).toBe('u_doc1');
      expect(orderReferrer(db, byDoc2)).toBe('u_doc2');
      const referral = shareItems(db, todayISO(), todayISO()).filter((i) => i.paymentId === settlement.id && i.basis === 'referral');
      expect(referral.map((i) => ({ staffId: i.staffId, category: i.category, base: i.base }))).toEqual(
        expect.arrayContaining([
          { staffId: 'u_doc1', category: 'uzi', base: byRec.total },
          { staffId: 'u_doc2', category: 'lab', base: byDoc2.total },
        ]),
      );
      expect(referral).toHaveLength(2);
      for (const i of referral) {
        expect(i.percent).toBeGreaterThan(0);
        expect(i.amount).toBe(Math.round((i.base * i.percent) / 100));
      }
      expect(referral.some((i) => i.staffId === 'u_rec1')).toBe(false);
    });

    it('an outpatient referred by reception: still no referral share for anyone', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      const db = await t.db();
      expect(orderReferrer(db, order)).toBeUndefined();
      const payment = db.payments.find((p) => p.lines.some((l) => l.refId === order.id))!;
      expect(shareItems(db, todayISO(), todayISO()).filter((i) => i.paymentId === payment.id && i.basis === 'referral')).toEqual([]);
    });
  });

  describe('POST /api/payroll/close', () => {
    it('closes the current month: a frozen record per payroll row (as computed by the domain), closedBy from the token', async () => {
      const m = month();
      const db = await t.db();
      expect(db.payrolls.some((r) => r.month === m)).toBe(false);
      const expected = payrollMonth(db, m);
      expect(expected.length).toBeGreaterThan(0);
      expect(expected.some((r) => r.amount > 0)).toBe(true);

      const { result, patch } = await t.cmd<number>(() => admin.post('/api/payroll/close', { month: m }), 201);
      expect(result).toBe(expected.length);
      const closed = (patch.upsert?.payrolls ?? []) as PayrollRecord[];
      expect(closed).toHaveLength(expected.length);
      for (const row of expected) {
        const r = closed.find((x) => x.staffId === row.staffId);
        expect(r).toMatchObject({ month: m, percent: row.percent, base: row.base, amount: row.amount, closedBy: 'u_admin', closedAt: expect.any(String) });
        expect(r!.parts).toEqual(row.parts);
        expect(r!.referralPercents ?? {}).toEqual(row.referralPercents);
        expect(r!.amount).toBe(r!.parts.reduce((s, p) => s + p.amount, 0));
        expect(r!.paidAt).toBeUndefined();
      }
      expect(await records(m)).toHaveLength(expected.length);
    });

    it('closing the month again creates nothing', async () => {
      const { result } = await t.noop<number>(() => admin.post('/api/payroll/close', { month: month() }));
      expect(result).toBe(0);
    });

    it('staffIds: only the listed staff members are closed (after a reopen)', async () => {
      const m = month();
      const [a, b] = (await records(m)).filter((r) => !r.paidAt);
      for (const r of [a, b]) {
        const { result, patch } = await t.cmd(() => admin.post(`/api/payroll/${r.id}/reopen`), 201);
        expect(result).toBeNull();
        expectRemoved(patch, 'payrolls', [r.id]);
      }
      const { result, patch } = await t.cmd<number>(() => admin.post('/api/payroll/close', { month: m, staffIds: [a.staffId, 'u_nope'] }), 201);
      expect(result).toBe(1);
      expect(((patch.upsert?.payrolls ?? []) as PayrollRecord[]).map((r) => r.staffId)).toEqual([a.staffId]);
      expect((await records(m)).some((r) => r.staffId === b.staffId)).toBe(false);
      await ok(admin.post('/api/payroll/close', { month: m }), 201);
    });

    it('400 invalid_input for a bad month or staffIds; 403 reception, doctor; 401', async () => {
      await t.rejects(() => admin.post('/api/payroll/close', { month: '2026-13' }), 400, 'invalid_input', /month/);
      await t.rejects(() => admin.post('/api/payroll/close', { month: '2026-1' }), 400, 'invalid_input', /month/);
      await t.rejects(() => admin.post('/api/payroll/close', {}), 400, 'invalid_input', /month/);
      await t.rejects(() => admin.post('/api/payroll/close', { month: month(), staffIds: ['bad id'] }), 400, 'invalid_input', /staffIds/);
      await t.rejects(() => admin.post('/api/payroll/close', { month: month(), staffIds: 'u_doc1' }), 400, 'invalid_input', /staffIds/);
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.post('/api/payroll/close', { month: month() }));
      await t.unauthorized((api) => api.post('/api/payroll/close', { month: month() }));
    });

    // Tuzatilgan xato (avval): close() accepts any month. Closing a future month freezes every staff member's share for that month at 0 —
    // payments made later in that month are not counted until each record is reopened by hand. The admin UI hides the
    // button for future months (`!isFuture`), the server does not check.
    it('closing a future month creates no records', async () => {
      const future = addDays(`${month()}-01`, 40).slice(0, 7);
      await admin.post('/api/payroll/close', { month: future });
      expect(await records(future)).toEqual([]);
    });
  });

  describe('POST /api/payroll/:id/paid', () => {
    it('paid: true sets paidAt/paidBy; false removes them; false again changes nothing', async () => {
      const r = (await records(month())).find((x) => !x.paidAt)!;
      const on = await t.cmd(() => admin.post(`/api/payroll/${r.id}/paid`, { paid: true }), 201);
      expect(on.result).toBeNull();
      expect(upsertedRow<PayrollRecord>(on.patch, 'payrolls', r.id)).toEqual({ ...r, paidAt: expect.any(String), paidBy: 'u_admin' });
      const off = await t.cmd(() => admin.post(`/api/payroll/${r.id}/paid`, { paid: false }), 201);
      expect(upsertedRow<PayrollRecord>(off.patch, 'payrolls', r.id)).toEqual(r);
      await t.noop(() => admin.post(`/api/payroll/${r.id}/paid`, { paid: false }));
    });

    it('404 unknown record; 400 invalid_input for a bad body or id; 403; 401', async () => {
      const r = (await records(month()))[0];
      await t.rejects(() => admin.post('/api/payroll/pr_nope/paid', { paid: true }), 404, 'not_found');
      await t.rejects(() => admin.post(`/api/payroll/${r.id}/paid`, { paid: 'yes' }), 400, 'invalid_input', /paid/);
      await t.rejects(() => admin.post(`/api/payroll/${r.id}/paid`, {}), 400, 'invalid_input', /paid/);
      await t.rejects(() => admin.post('/api/payroll/bad%20id/paid', { paid: true }), 400, 'invalid_input');
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.post(`/api/payroll/${r.id}/paid`, { paid: true }));
      await t.unauthorized((api) => api.post(`/api/payroll/${r.id}/paid`, { paid: true }));
    });
  });

  describe('POST /api/payroll/:id/reopen', () => {
    it('409 payroll_paid for a paid record (the previous month in the demo data); the record stays', async () => {
      const paid = (await t.db()).payrolls.find((r) => r.paidAt);
      expect(paid).toBeDefined();
      await t.rejects(() => admin.post(`/api/payroll/${paid!.id}/reopen`), 409, 'payroll_paid');
      expect((await t.db()).payrolls.some((r) => r.id === paid!.id)).toBe(true);
    });

    it('a record paid via the API cannot be reopened either; after "unpaid" it can', async () => {
      const r = (await records(month())).find((x) => !x.paidAt)!;
      await ok(admin.post(`/api/payroll/${r.id}/paid`, { paid: true }), 201);
      await t.rejects(() => admin.post(`/api/payroll/${r.id}/reopen`), 409, 'payroll_paid');
      await ok(admin.post(`/api/payroll/${r.id}/paid`, { paid: false }), 201);
      const { patch } = await t.cmd(() => admin.post(`/api/payroll/${r.id}/reopen`), 201);
      expectRemoved(patch, 'payrolls', [r.id]);
    });

    it('an unknown record changes nothing; 400 malformed id; 403; 401', async () => {
      await t.noop(() => admin.post('/api/payroll/pr_nope/reopen'));
      await t.rejects(() => admin.post('/api/payroll/bad%20id/reopen'), 400, 'invalid_input');
      const r = (await records(month()))[0];
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.post(`/api/payroll/${r.id}/reopen`));
      await t.unauthorized((api) => api.post(`/api/payroll/${r.id}/reopen`));
    });
  });

  // ─────────────────────────── public results ───────────────────────────

  describe('GET /api/public/results/:ids', () => {
    const labResult = { values: { hgb: '128', wbc: '5,4' }, comment: 'Norma' };
    let patient: Patient;
    let done: Order;
    let started: Order;
    let cancelled: Order;
    let other: Order;

    beforeAll(async () => {
      const lab = await t.as('u_lab');
      const uzi = await t.as('u_uzi');
      patient = await createPatient(rec, { firstName: 'Dilnoza', middleName: 'Karimovna', sex: 'F', phone: '+998935554433', address: 'Xiva sh., 5-uy', allergies: 'Penitsillin', note: 'VIP' });
      const [o1, o2, o3] = await createOrders(rec, patient.id, [{ serviceId: 'lab_oak', note: 'Och qoringa' }, { serviceId: 'uzi_thyroid' }, { serviceId: 'lab_glucose' }]);
      await pay(rec, patient.id, [], [o1.id, o2.id]);
      done = (await ok(lab.put(`/api/orders/${o1.id}/lab`, { result: labResult, done: true }), 200)).result;
      started = (await ok(uzi.post(`/api/orders/${o2.id}/start`), 201)).result;
      await ok(rec.post(`/api/orders/${o3.id}/cancel`), 201);
      cancelled = { ...o3, status: 'cancelled' };
      other = (await paidOrder(rec, 'lab_crp')).order;
    });

    it('no token needed: clinic settings (4 fields), orders in link order without internal fields, the patient masked', async () => {
      const res = await ok<PublicResults>(t.anon.get(`/api/public/results/${started.id},${done.id}`), 200);
      const settings = (await t.db()).settings;
      expect(res.settings).toEqual({ name: settings.name, legalName: settings.legalName, address: settings.address, phone: settings.phone });

      expect(res.db.orders.map((o) => o.id)).toEqual([started.id, done.id]);
      for (const o of res.db.orders) for (const key of ['note', 'sessions', 'visitId', 'stayId']) expect(o).not.toHaveProperty(key);
      expect(res.db.orders[1]).toMatchObject({ status: 'done', lab: labResult, executorId: 'u_lab', serviceId: 'lab_oak' });

      expect(res.db.patients).toEqual([
        { id: patient.id, cardNo: 0, lastName: patient.lastName, firstName: 'D', birthDate: patient.birthDate, sex: 'F', phone: '', address: '', createdAt: '', createdBy: '' },
      ]);
      expect(findKeys(res, ['middleName', 'allergies', 'note', 'password', 'passwordHash'])).toEqual([]);

      expect(res.db.services.map((s) => s.id).sort()).toEqual(['lab_oak', 'uzi_thyroid']);
      expect(res.db.labTests.map((x) => x.id)).toEqual(['oak']);
      expect(res.db.protocols.map((x) => x.id)).toEqual(['thyroid']);
      expect([...res.db.staff].sort((a, b) => a.id.localeCompare(b.id))).toEqual([
        { id: 'u_lab', fullName: expect.any(String), role: 'lab', login: '', phone: '', active: true, createdAt: '' },
        { id: 'u_uzi', fullName: expect.any(String), role: 'diagnostics', login: '', phone: '', active: true, createdAt: '' },
      ]);
      expect(res.db.categories).toEqual((await t.db()).categories);
    });

    it('an invalid token does not matter on the public route', async () => {
      const res = await ok<PublicResults>(t.api('not-a-token').get(`/api/public/results/${done.id}`), 200);
      expect(res.db.orders.map((o) => o.id)).toEqual([done.id]);
    });

    it("cancelled orders and other patients' orders are left out (the first found order decides the patient)", async () => {
      const own = await ok<PublicResults>(t.anon.get(`/api/public/results/${cancelled.id},${done.id},${other.id}`), 200);
      expect(own.db.orders.map((o) => o.id)).toEqual([done.id]);
      expect(own.db.patients.map((p) => p.id)).toEqual([patient.id]);

      const foreign = await ok<PublicResults>(t.anon.get(`/api/public/results/${cancelled.id},${other.id},${done.id}`), 200);
      expect(foreign.db.orders.map((o) => o.id)).toEqual([other.id]);
      expect(foreign.db.patients.map((p) => p.id)).toEqual([other.patientId]);
    });

    it('unknown or only cancelled ids: empty result; malformed and duplicate ids are dropped', async () => {
      const emptyDb = { orders: [], patients: [], services: [], labTests: [], protocols: [], staff: [], categories: [] };
      for (const ids of ['o_nope', cancelled.id, encodeURIComponent('bad id,also bad')]) {
        const res = await ok<PublicResults>(t.anon.get(`/api/public/results/${ids}`), 200);
        expect(res.db).toEqual(emptyDb);
        expect(res.settings.name).toEqual(expect.any(String));
      }
      const mixed = await ok<PublicResults>(t.anon.get(`/api/public/results/${encodeURIComponent(`bad id,${done.id},${done.id}`)}`), 200);
      expect(mixed.db.orders.map((o) => o.id)).toEqual([done.id]);
    });

    it('at most 50 ids are looked at', async () => {
      const filler = Array.from({ length: 50 }, (_, i) => `o_nope${i}`);
      const over = await ok<PublicResults>(t.anon.get(`/api/public/results/${[...filler, done.id].join(',')}`), 200);
      expect(over.db.orders).toEqual([]);
      const within = await ok<PublicResults>(t.anon.get(`/api/public/results/${[...filler.slice(1), done.id].join(',')}`), 200);
      expect(within.db.orders.map((o) => o.id)).toEqual([done.id]);
    });
  });
});
