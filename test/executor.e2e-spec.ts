import type { Order } from '../src/domain/types';
import { createOrders, createPatient, createTestApp, expectError, ok, paidOrder, upsertedRow, type Api, type TestApp } from './helpers';

/** Order executors: laboratory results, UZI/EKG protocols, sessions (physio, massage, custom categories). */
describe('executors', () => {
  let t: TestApp;
  let rec: Api;
  let admin: Api;
  let lab: Api;
  let uzi: Api;
  let physio: Api;
  let massage: Api;
  let nurse: Api;
  let doc1: Api;

  const labResult = { values: { hgb: '135', wbc: '6,2', rbc: '4,6' }, comment: 'Norma' };
  const protocolResult = { values: { 'thyroid.volume_right': '6,1', 'thyroid.echo': 'однородная' }, conclusion: 'Patologiya aniqlanmadi', recommendation: 'Kuzatuv' };

  beforeAll(async () => {
    t = await createTestApp();
    rec = await t.as('u_rec1');
    admin = await t.as('u_admin');
    lab = await t.as('u_lab');
    uzi = await t.as('u_uzi');
    physio = await t.as('u_physio');
    massage = await t.as('u_massage');
    nurse = await t.as('u_nurse1');
    doc1 = await t.as('u_doc1');
    // custom category service: "Hamshira xizmatlari" (executor — nurse, one-off)
    await ok(
      admin.put('/api/catalog/services/svc_t_injection', {
        id: 'svc_t_injection',
        category: 'cat_nurse',
        name: { uz: "Ukol qilish", ru: 'Инъекция' },
        price: 20_000,
        active: true,
        sort: 1,
      }),
      200,
    );
  });

  afterAll(async () => {
    await t?.close();
  });

  /** Unpaid order of [serviceId] for a new patient. */
  async function unpaidOrder(serviceId: string): Promise<Order> {
    const p = await createPatient(rec);
    return (await createOrders(rec, p.id, [{ serviceId }]))[0];
  }

  describe('POST /api/orders/:id/start', () => {
    it('lab starts a paid lab order: in_progress, executor and start time from the server; patch has the order', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      const { result, patch } = await t.cmd<Order>(() => lab.post(`/api/orders/${order.id}/start`), 201);
      expect(result).toMatchObject({ id: order.id, status: 'in_progress', executorId: 'u_lab', startedAt: expect.any(String), paid: true });
      expect(upsertedRow(patch, 'orders', order.id)).toEqual(result);
    });

    it('starting an order that is already in progress changes nothing', async () => {
      const { order } = await paidOrder(rec, 'lab_glucose');
      await ok(lab.post(`/api/orders/${order.id}/start`), 201);
      await t.noop(() => lab.post(`/api/orders/${order.id}/start`));
    });

    it('each category is started by its executor role (diagnostics: UZI/EKG, physio: physio/massage); admin — any', async () => {
      const u = await paidOrder(rec, 'uzi_thyroid');
      expect((await t.cmd<Order>(() => uzi.post(`/api/orders/${u.order.id}/start`), 201)).result.executorId).toBe('u_uzi');
      const e = await paidOrder(rec, 'ekg_full');
      expect((await t.cmd<Order>(() => uzi.post(`/api/orders/${e.order.id}/start`), 201)).result.status).toBe('in_progress');
      const m = await paidOrder(rec, 'massage', 5);
      expect((await t.cmd<Order>(() => massage.post(`/api/orders/${m.order.id}/start`), 201)).result.executorId).toBe('u_massage');
      const l = await paidOrder(rec, 'ifa_tsh');
      expect((await t.cmd<Order>(() => admin.post(`/api/orders/${l.order.id}/start`), 201)).result.executorId).toBe('u_admin');
    });

    it('403 wrong_executor for a role that does not execute the category', async () => {
      const { order: labOrder } = await paidOrder(rec, 'lab_oak');
      const { order: uziOrder } = await paidOrder(rec, 'uzi_thyroid');
      const { order: physioOrder } = await paidOrder(rec, 'ph_laser', 3);
      await t.rejects(() => lab.post(`/api/orders/${uziOrder.id}/start`), 403, 'wrong_executor', 'uzi');
      await t.rejects(() => uzi.post(`/api/orders/${labOrder.id}/start`), 403, 'wrong_executor', 'lab');
      await t.rejects(() => nurse.post(`/api/orders/${labOrder.id}/start`), 403, 'wrong_executor');
      await t.rejects(() => doc1.post(`/api/orders/${physioOrder.id}/start`), 403, 'wrong_executor', 'physio');
    });

    it('409 order_closed for an unpaid or a cancelled order', async () => {
      const unpaid = await unpaidOrder('lab_oak');
      await t.rejects(() => lab.post(`/api/orders/${unpaid.id}/start`), 409, 'order_closed', 'unpaid');
      await ok(rec.post(`/api/orders/${unpaid.id}/cancel`), 201);
      await t.rejects(() => lab.post(`/api/orders/${unpaid.id}/start`), 409, 'order_closed', 'cancelled');
    });

    it('custom category: started by its executor role (nurse), wrong_executor for others', async () => {
      const { order } = await paidOrder(rec, 'svc_t_injection');
      expect(order.category).toBe('cat_nurse');
      await t.rejects(() => doc1.post(`/api/orders/${order.id}/start`), 403, 'wrong_executor', 'cat_nurse');
      await t.rejects(() => physio.post(`/api/orders/${order.id}/start`), 403, 'wrong_executor');
      const { result } = await t.cmd<Order>(() => nurse.post(`/api/orders/${order.id}/start`), 201);
      expect(result).toMatchObject({ status: 'in_progress', executorId: 'u_nurse1' });
    });

    it('404 unknown order; 400 malformed id; 403 reception; 401', async () => {
      await t.rejects(() => lab.post('/api/orders/o_nope/start'), 404, 'not_found');
      await t.rejects(() => lab.post('/api/orders/o%20nope/start'), 400, 'invalid_input');
      const { order } = await paidOrder(rec, 'lab_oak');
      await t.forbidden(['u_rec1', 'u_rec2'], (api) => api.post(`/api/orders/${order.id}/start`));
      await t.unauthorized((api) => api.post(`/api/orders/${order.id}/start`));
    });
  });

  describe('PUT /api/orders/:id/lab', () => {
    it('draft: values saved, executor set, in_progress; "done": status done + doneAt', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      const draft = await t.cmd<Order>(() => lab.put(`/api/orders/${order.id}/lab`, { result: labResult, done: false }), 200);
      expect(draft.result).toMatchObject({ status: 'in_progress', lab: labResult, executorId: 'u_lab', startedAt: expect.any(String) });
      expect(draft.result.doneAt).toBeUndefined();
      expect(upsertedRow(draft.patch, 'orders', order.id)).toEqual(draft.result);

      const final = { values: { ...labResult.values, hgb: '140' } };
      const done = await t.cmd<Order>(() => lab.put(`/api/orders/${order.id}/lab`, { result: final, done: true }), 200);
      expect(done.result).toMatchObject({ status: 'done', lab: final, doneAt: expect.any(String), startedAt: draft.result.startedAt });
      expect(done.result.lab?.comment).toBeUndefined();
      expect(upsertedRow(done.patch, 'orders', order.id)).toEqual(done.result);
    });

    it('IFA orders are lab orders too; admin may save results', async () => {
      const { order } = await paidOrder(rec, 'ifa_tsh');
      const { result } = await t.cmd<Order>(() => admin.put(`/api/orders/${order.id}/lab`, { result: { values: { tsh: '2,1' } }, done: true }), 200);
      expect(result).toMatchObject({ status: 'done', executorId: 'u_admin', lab: { values: { tsh: '2,1' } } });
    });

    it('400 invalid_input for a non-lab order (UZI)', async () => {
      const { order } = await paidOrder(rec, 'uzi_thyroid');
      await t.rejects(() => admin.put(`/api/orders/${order.id}/lab`, { result: labResult, done: true }), 400, 'invalid_input', /category: uzi/);
    });

    it('409 order_closed for an unpaid order', async () => {
      const order = await unpaidOrder('lab_oak');
      await t.rejects(() => lab.put(`/api/orders/${order.id}/lab`, { result: labResult, done: true }), 409, 'order_closed');
    });

    it('404 unknown order; 403 diagnostics, physio, reception, doctor; 401', async () => {
      await t.rejects(() => lab.put('/api/orders/o_nope/lab', { result: labResult, done: true }), 404, 'not_found');
      const { order } = await paidOrder(rec, 'lab_oak');
      await t.forbidden(['u_uzi', 'u_physio', 'u_rec1', 'u_doc1', 'u_nurse1'], (api) => api.put(`/api/orders/${order.id}/lab`, { result: labResult, done: true }));
      await t.unauthorized((api) => api.put(`/api/orders/${order.id}/lab`, { result: labResult, done: true }));
    });

    it('400 invalid_input for a bad body', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      await t.rejects(() => lab.put(`/api/orders/${order.id}/lab`, { result: labResult }), 400, 'invalid_input', /done/);
      await t.rejects(() => lab.put(`/api/orders/${order.id}/lab`, { result: { values: 'hgb=135' }, done: false }), 400, 'invalid_input', /values/);
      await t.rejects(() => lab.put(`/api/orders/${order.id}/lab`, { result: { values: { hgb: 135 } }, done: false }), 400, 'invalid_input', /values/);
      await t.rejects(() => lab.put(`/api/orders/${order.id}/lab`, { result: { values: {}, comment: 5 }, done: false }), 400, 'invalid_input', /comment/);
    });

    // Tuzatilgan xato (avval): `LabResultInputDto.result` has only @ValidateNested() — without `result` the request reaches
    // `plain(undefined)` and fails with 500 internal instead of 400 invalid_input.
    it('a body without "result" -> 400 invalid_input', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      expectError(await lab.put(`/api/orders/${order.id}/lab`, { done: true }), 400, 'invalid_input');
    });
  });

  describe('PUT /api/orders/:id/protocol', () => {
    it('draft then done for an UZI order; patch has the order', async () => {
      const { order } = await paidOrder(rec, 'uzi_thyroid');
      const draft = await t.cmd<Order>(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: false }), 200);
      expect(draft.result).toMatchObject({ status: 'in_progress', protocol: protocolResult, executorId: 'u_uzi' });
      expect(upsertedRow(draft.patch, 'orders', order.id)).toEqual(draft.result);
      const done = await t.cmd<Order>(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: true }), 200);
      expect(done.result).toMatchObject({ status: 'done', doneAt: expect.any(String) });
    });

    it('EKG orders use protocols too', async () => {
      const { order } = await paidOrder(rec, 'ekg_full');
      const { result } = await t.cmd<Order>(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: { values: { 'ekg.rhythm': 'синусовый' }, conclusion: 'Norma' }, done: true }), 200);
      expect(result).toMatchObject({ status: 'done', protocol: { conclusion: 'Norma' } });
    });

    it('400 invalid_input for a non-UZI/EKG order (lab)', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      await t.rejects(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: true }), 400, 'invalid_input', /category: lab/);
    });

    it('409 order_closed for an unpaid order', async () => {
      const order = await unpaidOrder('uzi_thyroid');
      await t.rejects(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: true }), 409, 'order_closed');
    });

    it('404 unknown order; 403 lab, physio, reception; 401', async () => {
      await t.rejects(() => uzi.put('/api/orders/o_nope/protocol', { result: protocolResult, done: true }), 404, 'not_found');
      const { order } = await paidOrder(rec, 'uzi_thyroid');
      await t.forbidden(['u_lab', 'u_physio', 'u_rec1', 'u_doc1'], (api) => api.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: true }));
      await t.unauthorized((api) => api.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: true }));
    });

    it('400 invalid_input for a bad body', async () => {
      const { order } = await paidOrder(rec, 'uzi_thyroid');
      await t.rejects(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: { values: {} }, done: true }), 400, 'invalid_input', /conclusion/);
      await t.rejects(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: { values: [], conclusion: 'x' }, done: true }), 400, 'invalid_input', /values/);
      await t.rejects(() => uzi.put(`/api/orders/${order.id}/protocol`, { result: protocolResult, done: 'yes' }), 400, 'invalid_input', /done/);
    });

    // Tuzatilgan xato (avval): same validation gap as the lab endpoint.
    it('a body without "result" -> 400 invalid_input', async () => {
      const { order } = await paidOrder(rec, 'uzi_thyroid');
      expectError(await uzi.put(`/api/orders/${order.id}/protocol`, { done: false }), 400, 'invalid_input');
    });
  });

  describe('POST /api/orders/:id/sessions', () => {
    it('physio: in_progress until all sessions are done, then done; staff from the token; note trimmed', async () => {
      const { order } = await paidOrder(rec, 'ph_laser', 2);
      const first = await t.cmd<Order>(() => physio.post(`/api/orders/${order.id}/sessions`, { note: '  yaxshi  ' }), 201);
      expect(first.result).toMatchObject({ status: 'in_progress', executorId: 'u_physio', startedAt: expect.any(String) });
      expect(first.result.sessions).toEqual([{ at: expect.any(String), staffId: 'u_physio', note: 'yaxshi' }]);
      expect(upsertedRow(first.patch, 'orders', order.id)).toEqual(first.result);

      // the second session by another physio-role staff member
      const second = await t.cmd<Order>(() => massage.post(`/api/orders/${order.id}/sessions`, {}), 201);
      expect(second.result).toMatchObject({ status: 'done', doneAt: expect.any(String), executorId: 'u_physio' });
      expect(second.result.sessions).toEqual([first.result.sessions![0], { at: expect.any(String), staffId: 'u_massage' }]);

      // the course is complete — one more session changes nothing
      await t.noop(() => physio.post(`/api/orders/${order.id}/sessions`, {}));
    });

    it('custom one-off category: one session marks it done (nurse)', async () => {
      const { order } = await paidOrder(rec, 'svc_t_injection');
      const { result } = await t.cmd<Order>(() => nurse.post(`/api/orders/${order.id}/sessions`, {}), 201);
      expect(result).toMatchObject({ status: 'done', executorId: 'u_nurse1', sessions: [{ staffId: 'u_nurse1', at: expect.any(String) }] });
    });

    it('400 invalid_input for a non-session category (lab)', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      await t.rejects(() => lab.post(`/api/orders/${order.id}/sessions`, {}), 400, 'invalid_input', /category: lab/);
    });

    it('403 wrong_executor: lab or nurse adds a session to a physio order', async () => {
      const { order } = await paidOrder(rec, 'ph_uhf', 3);
      await t.rejects(() => lab.post(`/api/orders/${order.id}/sessions`, {}), 403, 'wrong_executor');
      await t.rejects(() => nurse.post(`/api/orders/${order.id}/sessions`, {}), 403, 'wrong_executor');
    });

    it('409 order_closed for an unpaid order', async () => {
      const order = await unpaidOrder('ph_uhf');
      await t.rejects(() => physio.post(`/api/orders/${order.id}/sessions`, {}), 409, 'order_closed');
    });

    it('404 unknown order; 400 bad body; 403 reception; 401', async () => {
      await t.rejects(() => physio.post('/api/orders/o_nope/sessions', {}), 404, 'not_found');
      const { order } = await paidOrder(rec, 'ph_uhf', 3);
      await t.rejects(() => physio.post(`/api/orders/${order.id}/sessions`, { note: 42 }), 400, 'invalid_input', /note/);
      await t.forbidden(['u_rec1'], (api) => api.post(`/api/orders/${order.id}/sessions`, {}));
      await t.unauthorized((api) => api.post(`/api/orders/${order.id}/sessions`, {}));
    });
  });

  describe('DELETE /api/orders/:id/sessions/last', () => {
    it('removes the last session: done -> in_progress (doneAt cleared) -> queued', async () => {
      const { order } = await paidOrder(rec, 'ph_darsonval', 2);
      await ok(physio.post(`/api/orders/${order.id}/sessions`, {}), 201);
      await ok(physio.post(`/api/orders/${order.id}/sessions`, {}), 201);

      const one = await t.cmd<Order>(() => physio.delete(`/api/orders/${order.id}/sessions/last`), 200);
      expect(one.result).toMatchObject({ status: 'in_progress' });
      expect(one.result.sessions).toHaveLength(1);
      expect(one.result.doneAt).toBeUndefined();
      expect(upsertedRow(one.patch, 'orders', order.id)).toEqual(one.result);

      const none = await t.cmd<Order>(() => physio.delete(`/api/orders/${order.id}/sessions/last`), 200);
      expect(none.result).toMatchObject({ status: 'queued', sessions: [] });
      // back in the queue: the executor and the start time are cleared (the next session sets them anew)
      expect(none.result.executorId).toBeUndefined();
      expect(none.result.startedAt).toBeUndefined();

      // nothing left to remove
      await t.noop(() => physio.delete(`/api/orders/${order.id}/sessions/last`));
    });

    it('after undoing every session, the next session is credited to whoever does it', async () => {
      const { order } = await paidOrder(rec, 'massage', 3);
      await ok(massage.post(`/api/orders/${order.id}/sessions`, {}), 201);
      await ok(massage.delete(`/api/orders/${order.id}/sessions/last`), 200);
      const { result } = await t.cmd<Order>(() => admin.post(`/api/orders/${order.id}/sessions`, {}), 201);
      expect(result).toMatchObject({ executorId: 'u_admin', status: 'in_progress' });
    });

    it('?count=N: the number of sessions the screen showed; 409 stale if it changed meanwhile (nothing removed)', async () => {
      const { order } = await paidOrder(rec, 'ph_darsonval', 3);
      await ok(physio.post(`/api/orders/${order.id}/sessions`, {}), 201);
      await ok(physio.post(`/api/orders/${order.id}/sessions`, {}), 201);
      // the confirm dialog was opened at 1 session, someone added the second one since
      await t.rejects(() => physio.delete(`/api/orders/${order.id}/sessions/last?count=1`), 409, 'stale', /sessions: 2/);
      const { result } = await t.cmd<Order>(() => physio.delete(`/api/orders/${order.id}/sessions/last?count=2`), 200);
      expect(result.sessions).toHaveLength(1);
      await t.rejects(() => physio.delete(`/api/orders/${order.id}/sessions/last?count=abc`), 400, 'invalid_input', /count/);
    });

    it('400 invalid_input for a lab order; 403 wrong_executor; 409 order_closed for an unpaid order', async () => {
      const { order: labOrder } = await paidOrder(rec, 'lab_oak');
      await t.rejects(() => lab.delete(`/api/orders/${labOrder.id}/sessions/last`), 400, 'invalid_input');
      const { order: physioOrder } = await paidOrder(rec, 'ph_uhf', 2);
      await ok(physio.post(`/api/orders/${physioOrder.id}/sessions`, {}), 201);
      await t.rejects(() => uzi.delete(`/api/orders/${physioOrder.id}/sessions/last`), 403, 'wrong_executor');
      const unpaid = await unpaidOrder('ph_uhf');
      await t.rejects(() => physio.delete(`/api/orders/${unpaid.id}/sessions/last`), 409, 'order_closed');
    });

    it('404 unknown order; 403 reception; 401', async () => {
      await t.rejects(() => physio.delete('/api/orders/o_nope/sessions/last'), 404, 'not_found');
      const { order } = await paidOrder(rec, 'ph_uhf', 2);
      await t.forbidden(['u_rec1'], (api) => api.delete(`/api/orders/${order.id}/sessions/last`));
      await t.unauthorized((api) => api.delete(`/api/orders/${order.id}/sessions/last`));
    });
  });
});
