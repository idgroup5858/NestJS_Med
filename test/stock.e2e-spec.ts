import type { Patch } from '../src/domain/api';
import type { Equipment, Expense, Order, Service, StockItem, StockMove } from '../src/domain/types';
import { addDays, connectSocket, createTestApp, expectRemoved, nextEvent, ok, paidOrder, todayISO, upsertedRow, type Api, type Connected, type TestApp } from './helpers';

/**
 * Stock (admin + head nurse): equipment, consumables, receipts, manual write-offs; automatic write-off by the service
 * consumption norm when an order is done (once per order); expenses journal (admin only). Stock moves (they carry
 * prices) go only to admin and head nurse, expenses only to admin — in the snapshot and in patches.
 */
describe('stock and expenses', () => {
  let t: TestApp;
  let admin: Api;
  let head: Api;
  let lab: Api;
  let rec: Api;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
    head = await t.as('u_headnurse');
    lab = await t.as('u_lab');
    rec = await t.as('u_rec1');
  });

  afterAll(async () => {
    await t?.close();
  });

  const itemOf = async (id: string) => (await t.db()).stockItems.find((x) => x.id === id)!;
  const equipment = { id: 'eq_test', name: '  Gematologik   analizator ', serial: 'BC-30 / 1234', purchaseDate: '2025-03-01', status: 'working' };
  const tube = { id: 'si_tube', name: 'Probirka (binafsha)', unit: 'dona', equipmentId: 'eq_test', minQty: 20, active: true };

  // ─────────────────────────── equipment and items ───────────────────────────

  describe('PUT /api/stock/equipment/:id and /api/stock/items/:id', () => {
    it('head nurse adds equipment (trimmed name, createdAt by the server)', async () => {
      const { result, patch } = await t.cmd<Equipment>(() => head.put('/api/stock/equipment/eq_test', equipment), 200);
      expect(result).toEqual({ ...equipment, name: 'Gematologik analizator', createdAt: expect.any(String) });
      expect(upsertedRow(patch, 'equipment', 'eq_test')).toEqual(result);
    });

    it('admin edits it: status repair, createdAt stays', async () => {
      const before = (await t.db()).equipment.find((e) => e.id === 'eq_test')!;
      const { result } = await t.cmd<Equipment>(() => admin.put('/api/stock/equipment/eq_test', { ...equipment, status: 'repair', note: 'Servisda' }), 200);
      expect(result).toMatchObject({ status: 'repair', note: 'Servisda', createdAt: before.createdAt });
    });

    it('adds an item with qty 0; editing keeps the qty; unknown equipment → 400', async () => {
      const { result } = await t.cmd<StockItem>(() => head.put('/api/stock/items/si_tube', tube), 200);
      expect(result).toEqual({ ...tube, qty: 0, createdAt: expect.any(String) });
      await t.rejects(() => head.put('/api/stock/items/si_bad', { ...tube, id: 'si_bad', equipmentId: 'eq_missing' }), 400, 'invalid_input');
      await t.rejects(() => head.put('/api/stock/items/si_tube', { ...tube, unit: '  ' }), 400, 'invalid_input');
    });

    it('403 lab, nurse, doctor, reception; 401 without a token', async () => {
      await t.forbidden(['u_lab', 'u_nurse1', 'u_doc1', 'u_rec1'], (api) => api.put('/api/stock/items/si_tube', tube));
      await t.forbidden(['u_lab', 'u_nurse1'], (api) => api.put('/api/stock/equipment/eq_test', equipment));
      await t.unauthorized((api) => api.put('/api/stock/items/si_tube', tube));
    });
  });

  // ─────────────────────────── deleting a mistaken item / equipment ───────────────────────────

  describe('DELETE /api/stock/items/:id and /api/stock/equipment/:id', () => {
    const extra = { id: 'si_del', name: 'pr', unit: 'ml', active: true };

    it('an unused item is deleted (the patch removes it); unknown → 404', async () => {
      await t.cmd(() => head.put('/api/stock/items/si_del', extra), 200);
      const { patch } = await t.cmd(() => head.delete('/api/stock/items/si_del'), 200);
      expectRemoved(patch, 'stockItems', ['si_del']);
      expect((await t.db()).stockItems.some((x) => x.id === 'si_del')).toBe(false);
      await t.rejects(() => admin.delete('/api/stock/items/si_del'), 404, 'not_found');
    });

    it('an item with a move → 409; after cancelling the mistaken receipt it can be deleted', async () => {
      await t.cmd(() => head.put('/api/stock/items/si_del', extra), 200);
      const { result: move } = await t.cmd<StockMove>(() => head.post('/api/stock/receipts', { itemId: 'si_del', qty: 3, sum: 0 }), 201);
      await t.rejects(() => head.delete('/api/stock/items/si_del'), 409, 'stock_item_in_use', 'moves');
      await t.cmd(() => head.delete(`/api/stock/moves/${move.id}`), 200);
      await t.cmd(() => admin.delete('/api/stock/items/si_del'), 200);
    });

    it('an item in a service norm → 409; after removing the norm it can be deleted', async () => {
      await t.cmd(() => head.put('/api/stock/items/si_del', extra), 200);
      const service = (await t.db()).services.find((s) => s.id === 'uzi_kidneys')!;
      await t.cmd(() => admin.put('/api/catalog/services/uzi_kidneys', { ...service, consumption: [{ itemId: 'si_del', qty: 1 }] }), 200);
      await t.rejects(() => head.delete('/api/stock/items/si_del'), 409, 'stock_item_in_use', 'services');
      await t.cmd(() => admin.put('/api/catalog/services/uzi_kidneys', service), 200);
      await t.cmd(() => head.delete('/api/stock/items/si_del'), 200);
    });

    it('equipment with items → 409; without items it is deleted', async () => {
      await t.rejects(() => head.delete('/api/stock/equipment/eq_test'), 409, 'equipment_in_use', 'items');
      await t.cmd(() => head.put('/api/stock/equipment/eq_del', { id: 'eq_del', name: 'Xato apparat', status: 'working' }), 200);
      const { patch } = await t.cmd(() => admin.delete('/api/stock/equipment/eq_del'), 200);
      expectRemoved(patch, 'equipment', ['eq_del']);
      await t.rejects(() => admin.delete('/api/stock/equipment/eq_del'), 404, 'not_found');
    });

    it('403 lab, nurse, reception; 401 without a token', async () => {
      await t.forbidden(['u_lab', 'u_nurse1', 'u_rec1'], (api) => api.delete('/api/stock/items/si_tube'));
      await t.forbidden(['u_lab', 'u_nurse1'], (api) => api.delete('/api/stock/equipment/eq_test'));
      await t.unauthorized((api) => api.delete('/api/stock/items/si_tube'));
    });
  });

  // ─────────────────────────── moves ───────────────────────────

  describe('receipts, write-offs, cancelling', () => {
    let receipt: StockMove;

    it('a receipt adds to the qty; the move keeps the sum and who entered it', async () => {
      const { result, patch } = await t.cmd<StockMove>(() => head.post('/api/stock/receipts', { itemId: 'si_tube', qty: 100, sum: 150_000, note: ' Nakladnaya 15 ' }), 201);
      receipt = result;
      expect(result).toEqual({ id: expect.stringMatching(/^sm/), itemId: 'si_tube', kind: 'in', qty: 100, sum: 150_000, note: 'Nakladnaya 15', at: expect.any(String), by: 'u_headnurse' });
      expect(upsertedRow<StockItem>(patch, 'stockItems', 'si_tube').qty).toBe(100);
      expect(upsertedRow(patch, 'stockMoves', result.id)).toEqual(result);
    });

    it('a write-off needs a reason; it may take the qty below zero (work never stops)', async () => {
      await t.rejects(() => head.post('/api/stock/write-offs', { itemId: 'si_tube', qty: 5 }), 400, 'invalid_input');
      const { result } = await t.cmd<StockMove>(() => admin.post('/api/stock/write-offs', { itemId: 'si_tube', qty: 130.5, note: 'Singan' }), 201);
      expect(result).toMatchObject({ kind: 'out', qty: 130.5, note: 'Singan', by: 'u_admin' });
      expect(result.sum).toBeUndefined();
      expect((await itemOf('si_tube')).qty).toBe(-30.5);
    });

    it('cancelling a move gives the qty back; the patch removes it', async () => {
      const out = (await t.db()).stockMoves.find((m) => m.kind === 'out' && m.itemId === 'si_tube')!;
      const { patch } = await t.cmd(() => head.delete(`/api/stock/moves/${out.id}`), 200);
      expectRemoved(patch, 'stockMoves', [out.id]);
      expect((await itemOf('si_tube')).qty).toBe(100);
    });

    it('bad input: qty 0, negative sum, unknown item', async () => {
      await t.rejects(() => head.post('/api/stock/receipts', { itemId: 'si_tube', qty: 0, sum: 1 }), 400, 'invalid_input');
      await t.rejects(() => head.post('/api/stock/receipts', { itemId: 'si_tube', qty: 1, sum: -1 }), 400, 'invalid_input');
      await t.rejects(() => head.post('/api/stock/receipts', { itemId: 'si_missing', qty: 1, sum: 1 }), 404, 'not_found');
    });

    it('403 lab, nurse, reception', async () => {
      await t.forbidden(['u_lab', 'u_nurse1', 'u_rec1'], (api) => api.post('/api/stock/receipts', { itemId: 'si_tube', qty: 1, sum: 1 }));
      await t.forbidden(['u_lab'], (api) => api.delete(`/api/stock/moves/${receipt.id}`));
    });
  });

  // ─────────────────────────── consumption ───────────────────────────

  describe('automatic write-off when the result is done', () => {
    let service: Service;

    it('admin sets the norm on the service; an unknown item or a duplicate → 400', async () => {
      service = (await t.db()).services.find((s) => s.id === 'lab_oak')!;
      await t.rejects(() => admin.put('/api/catalog/services/lab_oak', { ...service, consumption: [{ itemId: 'si_missing', qty: 1 }] }), 400, 'invalid_input');
      await t.rejects(
        () => admin.put('/api/catalog/services/lab_oak', { ...service, consumption: [{ itemId: 'si_tube', qty: 1 }, { itemId: 'si_tube', qty: 2 }] }),
        400,
        'invalid_input',
      );
      const { result } = await t.cmd<Service>(() => admin.put('/api/catalog/services/lab_oak', { ...service, consumption: [{ itemId: 'si_tube', qty: 1 }] }), 200);
      expect(result.consumption).toEqual([{ itemId: 'si_tube', qty: 1 }]);
    });

    it('a draft does not write off; "done" writes off norm × qty once; saving again does not', async () => {
      const { order } = await paidOrder(rec, 'lab_oak');
      const before = (await itemOf('si_tube')).qty;
      await ok(lab.put(`/api/orders/${order.id}/lab`, { result: { values: { hgb: '130' } }, done: false }), 200);
      expect((await itemOf('si_tube')).qty).toBe(before);

      const { patch } = await t.cmd<Order>(() => lab.put(`/api/orders/${order.id}/lab`, { result: { values: { hgb: '131' } }, done: true }), 200);
      // the lab gets the new qty, but not the move (it carries prices)
      expect(upsertedRow<StockItem>(patch, 'stockItems', 'si_tube').qty).toBe(before - 1);
      expect(patch.upsert?.stockMoves).toBeUndefined();
      const moves = (await t.db()).stockMoves.filter((m) => m.orderId === order.id);
      expect(moves).toEqual([{ id: expect.any(String), itemId: 'si_tube', kind: 'use', qty: 1, orderId: order.id, at: expect.any(String), by: 'u_lab' }]);

      await ok(lab.put(`/api/orders/${order.id}/lab`, { result: { values: { hgb: '132' } }, done: true }), 200);
      expect((await itemOf('si_tube')).qty).toBe(before - 1);
      expect((await t.db()).stockMoves.filter((m) => m.orderId === order.id)).toHaveLength(1);
    });

    it('an automatic write-off cannot be cancelled by hand → 400', async () => {
      const use = (await t.db()).stockMoves.find((m) => m.kind === 'use')!;
      await t.rejects(() => admin.delete(`/api/stock/moves/${use.id}`), 400, 'invalid_input');
    });

    it('a service without a norm writes off nothing', async () => {
      const { order } = await paidOrder(rec, 'lab_cholesterol');
      const count = (await t.db()).stockMoves.length;
      await ok(lab.put(`/api/orders/${order.id}/lab`, { result: { values: { chol: '5,1' } }, done: true }), 200);
      expect((await t.db()).stockMoves).toHaveLength(count);
    });
  });

  // ─────────────────────────── visibility ───────────────────────────

  describe('who sees stock moves and expenses', () => {
    it('snapshot: lab and doctor — items and equipment, no moves or expenses; head nurse — moves, no expenses; admin — all', async () => {
      await ok(admin.put('/api/expenses/ex_vis', { id: 'ex_vis', date: todayISO(), category: 'food', amount: 1_000_000, note: 'Ovqat — 1 hafta' }), 200);
      for (const api of [lab, await t.as('u_doc1')]) {
        const snap = await ok<{ db: { stockItems: StockItem[]; equipment: Equipment[]; stockMoves: StockMove[]; expenses: Expense[] } }>(api.get('/api/snapshot'), 200);
        expect(snap.db.stockItems.some((x) => x.id === 'si_tube')).toBe(true);
        expect(snap.db.equipment.some((x) => x.id === 'eq_test')).toBe(true);
        expect(snap.db.stockMoves).toEqual([]);
        expect(snap.db.expenses).toEqual([]);
      }
      const headSnap = await ok<{ db: { stockMoves: StockMove[]; expenses: Expense[] } }>(head.get('/api/snapshot'), 200);
      expect(headSnap.db.stockMoves.length).toBeGreaterThan(0);
      expect(headSnap.db.expenses).toEqual([]);
      const adminSnap = await ok<{ db: { stockMoves: StockMove[]; expenses: Expense[] } }>(admin.get('/api/snapshot'), 200);
      expect(adminSnap.db.stockMoves.length).toBeGreaterThan(0);
      expect(adminSnap.db.expenses.some((e) => e.id === 'ex_vis')).toBe(true);
    });

    it('sockets: each role gets its own view of the same rev; a hidden-only patch still carries the rev (upsert {})', async () => {
      const connect = async (id: string): Promise<Connected> => connectSocket(t.url, await t.login(await t.loginOf(id)));
      const [a, h, l] = await Promise.all([connect('u_admin'), connect('u_headnurse'), connect('u_lab')]);
      try {
        const got = [a, h, l].map((c) => nextEvent<Patch>(c.socket, 'patch'));
        const { patch } = await t.cmd<StockMove>(() => head.post('/api/stock/receipts', { itemId: 'si_tube', qty: 10, sum: 15_000 }), 201);
        const [pa, ph, pl] = await Promise.all(got);
        expect(pa.rev).toBe(patch.rev);
        expect(pa.upsert?.stockMoves).toHaveLength(1);
        expect(ph.upsert?.stockMoves).toHaveLength(1);
        expect(pl.rev).toBe(patch.rev);
        expect(pl.upsert?.stockMoves).toBeUndefined();
        expect(pl.upsert?.stockItems).toHaveLength(1);

        // expense: only the admin socket sees it, the others get the rev with an empty upsert
        const next = [a, h, l].map((c) => nextEvent<Patch>(c.socket, 'patch'));
        await t.cmd(() => admin.put('/api/expenses/ex_sock', { id: 'ex_sock', date: todayISO(), category: 'utilities', amount: 500_000 }), 200);
        const [ea, eh, el] = await Promise.all(next);
        expect(ea.upsert?.expenses).toHaveLength(1);
        expect(eh).toEqual({ rev: ea.rev, upsert: {} });
        expect(el).toEqual({ rev: ea.rev, upsert: {} });
      } finally {
        for (const c of [a, h, l]) c.socket.disconnect();
      }
    });
  });

  // ─────────────────────────── expenses ───────────────────────────

  describe('PUT / DELETE /api/expenses/:id', () => {
    const body = { id: 'ex_food', date: todayISO(), category: 'food', amount: 1_000_000, note: ' Ovqat — 1 hafta ' };

    it('admin adds and edits an expense (createdBy / createdAt stay)', async () => {
      const { result } = await t.cmd<Expense>(() => admin.put('/api/expenses/ex_food', body), 200);
      expect(result).toEqual({ ...body, note: 'Ovqat — 1 hafta', createdBy: 'u_admin', createdAt: expect.any(String) });
      const { result: edited } = await t.cmd<Expense>(() => admin.put('/api/expenses/ex_food', { ...body, amount: 1_200_000, date: addDays(todayISO(), -3) }), 200);
      expect(edited).toMatchObject({ amount: 1_200_000, createdAt: result.createdAt });
    });

    it('bad input: future date, zero amount, unknown category, id mismatch', async () => {
      await t.rejects(() => admin.put('/api/expenses/ex_food', { ...body, date: addDays(todayISO(), 1) }), 400, 'invalid_input');
      await t.rejects(() => admin.put('/api/expenses/ex_food', { ...body, amount: 0 }), 400, 'invalid_input');
      await t.rejects(() => admin.put('/api/expenses/ex_food', { ...body, category: 'fun' }), 400, 'invalid_input');
      await t.rejects(() => admin.put('/api/expenses/ex_other', body), 400, 'invalid_input');
    });

    it('delete; unknown → 404', async () => {
      const { patch } = await t.cmd(() => admin.delete('/api/expenses/ex_food'), 200);
      expectRemoved(patch, 'expenses', ['ex_food']);
      await t.rejects(() => admin.delete('/api/expenses/ex_food'), 404, 'not_found');
    });

    it('only admin: 403 head nurse, reception, lab', async () => {
      await t.forbidden(['u_headnurse', 'u_rec1', 'u_lab'], (api) => api.put('/api/expenses/ex_x', { ...body, id: 'ex_x' }));
    });
  });
});
