import type { Db, Order, Patient, Payment, Stay, Visit } from '../src/domain/types';
import {
  admit,
  CASH,
  createOrders,
  createPatient,
  createTestApp,
  createVisit,
  DIAGNOSIS,
  expectError,
  expectHandled,
  freeBed,
  ok,
  paidVisit,
  pay,
  patientBody,
  todayISO,
  upserted,
  upsertedRow,
  type Api,
  type TestApp,
} from './helpers';

/** Reception desk and cashier: patients, visits, orders, payments, stay settlement. */
describe('reception and cashier', () => {
  let t: TestApp;
  let rec: Api;
  let admin: Api;
  let doc1: Api;

  beforeAll(async () => {
    t = await createTestApp();
    rec = await t.as('u_rec1');
    admin = await t.as('u_admin');
    doc1 = await t.as('u_doc1');
  });

  afterAll(async () => {
    await t?.close();
  });

  // ─────────────────────────── patients ───────────────────────────

  describe('POST /api/patients', () => {
    it('creates a patient: card number from the counter, id/createdBy from the server; patch has the row and counters', async () => {
      const cardBefore = (await t.db()).counters.card;
      const input = patientBody({ note: 'VIP', allergies: 'Penitsillin', bloodGroup: 'A(II)', rh: '+' });
      // id / cardNo / createdBy in the body are ignored (whitelist) — the server sets them
      const body = { ...input, id: 'hack', cardNo: 1, createdBy: 'u_admin' };
      const { result, patch } = await t.cmd<Patient>(() => rec.post('/api/patients', body), 201);
      expect(result).toMatchObject(input);
      expect(result.id).toMatch(/^p/);
      expect(result.id).not.toBe('hack');
      expect(result.cardNo).toBe(cardBefore + 1);
      expect(result.createdBy).toBe('u_rec1');
      expect(new Date(result.createdAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
      expect(upsertedRow(patch, 'patients', result.id)).toEqual(result);
      expect(patch.counters?.card).toBe(cardBefore + 1);
      expect(Object.keys(patch.upsert ?? {})).toEqual(['patients']);
    });

    it('admin and doctor may create patients too', async () => {
      const a = await t.cmd<Patient>(() => admin.post('/api/patients', patientBody()), 201);
      expect(a.result.createdBy).toBe('u_admin');
      const d = await t.cmd<Patient>(() => doc1.post('/api/patients', patientBody({ sex: 'F' })), 201);
      expect(d.result).toMatchObject({ createdBy: 'u_doc1', sex: 'F', cardNo: a.result.cardNo + 1 });
    });

    it('403 forbidden for nurse, lab, diagnostics, physio; 401 without a token', async () => {
      await t.forbidden(['u_nurse1', 'u_lab', 'u_uzi', 'u_physio'], (api) => api.post('/api/patients', patientBody()));
      await t.unauthorized((api) => api.post('/api/patients', patientBody()));
    });

    it('400 invalid_input for a bad body', async () => {
      const { lastName: _ln, ...noLastName } = patientBody();
      await t.rejects(() => rec.post('/api/patients', noLastName), 400, 'invalid_input', /lastName/);
      await t.rejects(() => rec.post('/api/patients', patientBody({ firstName: '' })), 400, 'invalid_input', /firstName/);
      await t.rejects(() => rec.post('/api/patients', { ...patientBody(), birthDate: '12.04.1985' }), 400, 'invalid_input', /birthDate/);
      await t.rejects(() => rec.post('/api/patients', { ...patientBody(), sex: 'X' }), 400, 'invalid_input', /sex/);
      await t.rejects(() => rec.post('/api/patients', { ...patientBody(), bloodGroup: 'C' }), 400, 'invalid_input', /bloodGroup/);
      await t.rejects(() => rec.post('/api/patients', { ...patientBody(), phone: 998901234567 }), 400, 'invalid_input', /phone/);
    });

    it('source: saved with its note (trimmed); a blank note is dropped', async () => {
      const a = await t.cmd<Patient>(() => rec.post('/api/patients', patientBody({ source: 'telegram', sourceNote: '  Xiva yangiliklari ' })), 201);
      expect(a.result).toMatchObject({ source: 'telegram', sourceNote: 'Xiva yangiliklari' });
      const b = await t.cmd<Patient>(() => rec.post('/api/patients', patientBody({ source: 'walk_in', sourceNote: '   ' })), 201);
      expect(b.result.source).toBe('walk_in');
      expect(b.result).not.toHaveProperty('sourceNote');
      expect((await t.db()).patients.find((x) => x.id === b.result.id)).not.toHaveProperty('sourceNote');
    });

    it('source: 400 for an unknown source, a clinic / "other" without a note, a note without a source', async () => {
      await t.rejects(() => rec.post('/api/patients', patientBody({ source: 'tiktok' as never })), 400, 'invalid_input', /source/);
      await t.rejects(() => rec.post('/api/patients', patientBody({ source: 'clinic' })), 400, 'invalid_input', /source_note_required/);
      await t.rejects(() => rec.post('/api/patients', patientBody({ source: 'other', sourceNote: ' ' })), 400, 'invalid_input', /source_note_required/);
      await t.rejects(() => rec.post('/api/patients', patientBody({ sourceNote: 'Shifo Med' })), 400, 'invalid_input', /source_required/);
    });
  });

  describe('PATCH /api/patients/:id', () => {
    it('updates the given fields only; patch has the row', async () => {
      const p = await createPatient(rec, { note: 'old note' });
      const { result, patch } = await t.cmd<Patient>(() => rec.patch(`/api/patients/${p.id}`, { patch: { phone: '+998911111111', address: 'Xiva sh.' } }), 200);
      expect(result).toEqual({ ...p, phone: '+998911111111', address: 'Xiva sh.' });
      expect(upsertedRow(patch, 'patients', p.id)).toEqual(result);
    });

    it('"unset" clears optional fields (and they stay cleared in the snapshot)', async () => {
      const p = await createPatient(rec, { middleName: 'Valiyevich', note: 'izoh', allergies: 'Analgin', workplace: 'Zavod' });
      const { result, patch } = await t.cmd<Patient>(
        () => rec.patch(`/api/patients/${p.id}`, { patch: { workplace: 'Maktab' }, unset: ['middleName', 'note', 'allergies'] }),
        200,
      );
      expect(result.middleName).toBeUndefined();
      expect(result.note).toBeUndefined();
      expect(result.allergies).toBeUndefined();
      expect(result.workplace).toBe('Maktab');
      const row = upsertedRow<Patient>(patch, 'patients', p.id);
      expect(row).not.toHaveProperty('middleName');
      expect(row).not.toHaveProperty('note');
      const saved = (await t.db()).patients.find((x) => x.id === p.id)!;
      expect(saved).not.toHaveProperty('middleName');
      expect(saved).not.toHaveProperty('allergies');
      expect(saved.workplace).toBe('Maktab');
    });

    it('source: set on an old patient, changed, cleared together with its note; a clinic keeps its note required', async () => {
      const p = await createPatient(rec);
      expect(p).not.toHaveProperty('source');
      const set = await t.cmd<Patient>(() => rec.patch(`/api/patients/${p.id}`, { patch: { source: 'clinic', sourceNote: 'Shifo Med — Karimov A.' } }), 200);
      expect(set.result).toMatchObject({ source: 'clinic', sourceNote: 'Shifo Med — Karimov A.' });
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: {}, unset: ['sourceNote'] }), 400, 'invalid_input', /source_note_required/);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: {}, unset: ['source'] }), 400, 'invalid_input', /source_required/);
      const changed = await t.cmd<Patient>(() => rec.patch(`/api/patients/${p.id}`, { patch: { source: 'instagram' }, unset: ['sourceNote'] }), 200);
      expect(changed.result.source).toBe('instagram');
      expect(changed.result).not.toHaveProperty('sourceNote');
      const cleared = await t.cmd<Patient>(() => rec.patch(`/api/patients/${p.id}`, { patch: {}, unset: ['source', 'sourceNote'] }), 200);
      expect(cleared.result).toEqual(p);
    });

    it('"unset" of a required field is rejected (400 invalid_input)', async () => {
      const p = await createPatient(rec);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: {}, unset: ['phone'] }), 400, 'invalid_input', /unset/);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: {}, unset: 'note' }), 400, 'invalid_input', /unset/);
    });

    it('400 invalid_input for bad patch values', async () => {
      const p = await createPatient(rec);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: { lastName: '' } }), 400, 'invalid_input', /lastName/);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: { birthDate: '1985-4-1' } }), 400, 'invalid_input', /birthDate/);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: { sex: 'male' } }), 400, 'invalid_input', /sex/);
      await t.rejects(() => rec.patch(`/api/patients/${p.id}`, { patch: 'x' }), 400, 'invalid_input');
    });

    it('404 not_found for an unknown patient; 400 invalid_input for a malformed id', async () => {
      await t.rejects(() => rec.patch('/api/patients/p_nope', { patch: { phone: '1' } }), 404, 'not_found');
      await t.rejects(() => rec.patch('/api/patients/bad%20id', { patch: { phone: '1' } }), 400, 'invalid_input', /id/);
    });

    it('403 for nurse and lab; 401 without a token', async () => {
      const p = await createPatient(rec);
      await t.forbidden(['u_nurse1', 'u_lab'], (api) => api.patch(`/api/patients/${p.id}`, { patch: { phone: '1' } }));
      await t.unauthorized((api) => api.patch(`/api/patients/${p.id}`, { patch: { phone: '1' } }));
    });

    // Tuzatilgan xato (avval): `PatientPatchBody.patch` has only @ValidateNested() — a missing `patch` passes validation and then
    // `plain(undefined)` (JSON.parse(undefined)) throws -> 500 internal instead of 400 invalid_input.
    it('a body without "patch" -> 400 invalid_input', async () => {
      const p = await createPatient(rec);
      expectError(await rec.patch(`/api/patients/${p.id}`, { unset: ['note'] }), 400, 'invalid_input');
    });
  });

  // ─────────────────────────── visits ───────────────────────────

  describe('POST /api/visits', () => {
    it('creates a waiting, unpaid visit with the doctor price and the next queue number', async () => {
      const today = todayISO();
      const db = await t.db();
      const lastQueue = Math.max(0, ...db.visits.filter((v) => v.doctorId === 'u_doc4' && v.date === today).map((v) => v.queueNo));
      const p = await createPatient(rec);
      const { result, patch } = await t.cmd<Visit>(() => rec.post('/api/visits', { patientId: p.id, doctorId: 'u_doc4' }), 201);
      expect(result).toMatchObject({
        patientId: p.id,
        doctorId: 'u_doc4',
        date: today,
        queueNo: lastQueue + 1,
        status: 'waiting',
        payment: 'unpaid',
        price: 150_000,
        followUp: false,
        intent: 'ambulatory',
        createdBy: 'u_rec1',
        diagnoses: [],
      });
      expect(upsertedRow(patch, 'visits', result.id)).toEqual(result);

      const p2 = await createPatient(rec);
      const second = await t.cmd<Visit>(() => admin.post('/api/visits', { patientId: p2.id, doctorId: 'u_doc4', intent: 'inpatient' }), 201);
      expect(second.result).toMatchObject({ queueNo: lastQueue + 2, intent: 'inpatient', createdBy: 'u_admin' });
    });

    it('the queue number is counted per doctor and day', async () => {
      const today = todayISO();
      const db = await t.db();
      const last = (doctorId: string) => Math.max(0, ...db.visits.filter((v) => v.doctorId === doctorId && v.date === today).map((v) => v.queueNo));
      const p = await createPatient(rec);
      expect((await createVisit(rec, p.id, 'u_doc6')).queueNo).toBe(last('u_doc6') + 1);
      expect((await createVisit(rec, p.id, 'u_doc5')).queueNo).toBe(last('u_doc5') + 1);
      expect((await createVisit(rec, (await createPatient(rec)).id, 'u_doc6')).queueNo).toBe(last('u_doc6') + 2);
    });

    it('a repeat visit to the same doctor within freeFollowUpDays after a paid one is free', async () => {
      const { patient, visit } = await paidVisit(rec, 'u_doc2');
      expect(visit.price).toBe(150_000);
      const { result } = await t.cmd<Visit>(() => rec.post('/api/visits', { patientId: patient.id, doctorId: 'u_doc2' }), 201);
      expect(result).toMatchObject({ followUp: true, price: 0, payment: 'free', status: 'waiting' });
      // another doctor — not a follow-up
      const other = await createVisit(rec, patient.id, 'u_doc3');
      expect(other).toMatchObject({ followUp: false, price: 150_000, payment: 'unpaid' });
    });

    it('an unpaid (or cancelled) earlier visit does not make the next one free', async () => {
      const p = await createPatient(rec);
      await createVisit(rec, p.id, 'u_doc5');
      const second = await createVisit(rec, p.id, 'u_doc5');
      expect(second).toMatchObject({ followUp: false, payment: 'unpaid' });
    });

    it('404 not_found for an unknown patient, an unknown doctor, a non-doctor or an inactive doctor', async () => {
      const p = await createPatient(rec);
      await t.rejects(() => rec.post('/api/visits', { patientId: 'p_nope', doctorId: 'u_doc1' }), 404, 'not_found');
      await t.rejects(() => rec.post('/api/visits', { patientId: p.id, doctorId: 'u_nope' }), 404, 'not_found');
      await t.rejects(() => rec.post('/api/visits', { patientId: p.id, doctorId: 'u_nurse1' }), 404, 'not_found');
      const doctor = (await t.db()).staff.find((s) => s.id === 'u_doc6')!;
      await ok(admin.put('/api/staff/u_doc6', { ...doctor, active: false }), 200);
      try {
        await t.rejects(() => rec.post('/api/visits', { patientId: p.id, doctorId: 'u_doc6' }), 404, 'not_found');
      } finally {
        await ok(admin.put('/api/staff/u_doc6', { ...doctor, active: true }), 200);
      }
    });

    it('403 for doctor and nurse; 401 without a token', async () => {
      const p = await createPatient(rec);
      await t.forbidden(['u_doc1', 'u_nurse1', 'u_lab'], (api) => api.post('/api/visits', { patientId: p.id, doctorId: 'u_doc1' }));
      await t.unauthorized((api) => api.post('/api/visits', { patientId: p.id, doctorId: 'u_doc1' }));
    });

    it('400 invalid_input for a bad body', async () => {
      const p = await createPatient(rec);
      await t.rejects(() => rec.post('/api/visits', { patientId: p.id }), 400, 'invalid_input', /doctorId/);
      await t.rejects(() => rec.post('/api/visits', { patientId: p.id, doctorId: 'u_doc1', intent: 'surgery' }), 400, 'invalid_input', /intent/);
      await t.rejects(() => rec.post('/api/visits', { patientId: 'bad id', doctorId: 'u_doc1' }), 400, 'invalid_input', /patientId/);
    });
  });

  describe('POST /api/visits/:id/cancel', () => {
    it('cancels a waiting unpaid visit; patch has the visit', async () => {
      const p = await createPatient(rec);
      const v = await createVisit(rec, p.id, 'u_doc1');
      const { result, patch } = await t.cmd(() => rec.post(`/api/visits/${v.id}/cancel`), 201);
      expect(result).toBeNull();
      expect(upsertedRow<Visit>(patch, 'visits', v.id)).toMatchObject({ id: v.id, status: 'cancelled', payment: 'unpaid' });
    });

    it('cancelling an already cancelled visit changes nothing (rev unchanged)', async () => {
      const p = await createPatient(rec);
      const v = await createVisit(rec, p.id, 'u_doc1');
      await ok(admin.post(`/api/visits/${v.id}/cancel`), 201);
      const { result } = await t.noop(() => rec.post(`/api/visits/${v.id}/cancel`));
      expect(result).toBeNull();
    });

    it('409 cannot_cancel for a paid visit', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => rec.post(`/api/visits/${visit.id}/cancel`), 409, 'cannot_cancel');
    });

    it('409 cannot_cancel for a (free follow-up) visit that the doctor has already started', async () => {
      const { patient } = await paidVisit(rec, 'u_doc1');
      const free = await createVisit(rec, patient.id, 'u_doc1');
      expect(free.payment).toBe('free');
      await ok(doc1.post(`/api/visits/${free.id}/start`), 201);
      await t.rejects(() => rec.post(`/api/visits/${free.id}/cancel`), 409, 'cannot_cancel');
    });

    it('a free (not started) follow-up visit can be cancelled', async () => {
      const { patient } = await paidVisit(rec, 'u_doc3');
      const free = await createVisit(rec, patient.id, 'u_doc3');
      const { patch } = await t.cmd(() => rec.post(`/api/visits/${free.id}/cancel`), 201);
      expect(upsertedRow<Visit>(patch, 'visits', free.id).status).toBe('cancelled');
    });

    it('404 for an unknown visit; 403 for doctor; 401 without a token', async () => {
      await t.rejects(() => rec.post('/api/visits/v_nope/cancel'), 404, 'not_found');
      const p = await createPatient(rec);
      const v = await createVisit(rec, p.id, 'u_doc1');
      await t.forbidden(['u_doc1', 'u_nurse1'], (api) => api.post(`/api/visits/${v.id}/cancel`));
      await t.unauthorized((api) => api.post(`/api/visits/${v.id}/cancel`));
    });
  });

  // ─────────────────────────── orders ───────────────────────────

  describe('POST /api/orders', () => {
    it('reception orders services: unpaid prepaid orders, total = price x units x qty; patch has orders and counters', async () => {
      const p = await createPatient(rec);
      const counterBefore = (await t.db()).counters.order;
      const { result, patch } = await t.cmd<Order[]>(
        () =>
          rec.post('/api/orders', {
            patientId: p.id,
            items: [{ serviceId: 'lab_oak' }, { serviceId: 'massage', qty: 5, units: 3, note: '  bel sohasi  ' }, { serviceId: 'ph_laser', qty: 7 }],
          }),
        201,
      );
      expect(result).toHaveLength(3);
      const [oak, massage, laser] = result;
      expect(oak).toMatchObject({ serviceId: 'lab_oak', category: 'lab', unitPrice: 60_000, qty: 1, total: 60_000, status: 'unpaid', billing: 'prepaid', paid: false, orderedBy: 'u_rec1', patientId: p.id });
      expect(oak.units).toBeUndefined();
      expect(oak.title).toEqual({ uz: 'Qonning umumiy tahlili', ru: 'Общий анализ крови' });
      expect(massage).toMatchObject({ category: 'massage', unitPrice: 12_000, units: 3, qty: 5, total: 180_000, note: 'bel sohasi' });
      expect(laser).toMatchObject({ category: 'physio', qty: 7, total: 315_000 });
      expect(result.map((o) => o.no)).toEqual([counterBefore + 1, counterBefore + 2, counterBefore + 3]);
      expect(patch.counters?.order).toBe(counterBefore + 3);
      expect(upserted(patch, 'orders', result.map((o) => o.id))).toEqual(result);
    });

    it('a doctor orders for own visit: visitId kept, orderedBy = doctor', async () => {
      const { patient, visit } = await paidVisit(rec, 'u_doc1');
      const { result } = await t.cmd<Order[]>(() => doc1.post('/api/orders', { patientId: patient.id, visitId: visit.id, items: [{ serviceId: 'uzi_thyroid' }] }), 201);
      expect(result[0]).toMatchObject({ visitId: visit.id, orderedBy: 'u_doc1', category: 'uzi', total: 50_000, status: 'unpaid' });
    });

    it('orders of an active inpatient are billed to the stay and queued at once', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db());
      const stay = await admit(doc1, p.id, roomId, bed);
      const { result, patch } = await t.cmd<Order[]>(() => doc1.post('/api/orders', { patientId: p.id, stayId: stay.id, items: [{ serviceId: 'lab_oak' }] }), 201);
      expect(result[0]).toMatchObject({ stayId: stay.id, billing: 'stay', status: 'queued', paid: false });
      expect(upsertedRow(patch, 'orders', result[0].id)).toEqual(result[0]);
    });

    it('400 wrong_patient when the visit belongs to another patient', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      const other = await createPatient(rec);
      await t.rejects(() => doc1.post('/api/orders', { patientId: other.id, visitId: visit.id, items: [{ serviceId: 'lab_oak' }] }), 400, 'wrong_patient');
    });

    it('400 wrong_patient when the stay belongs to another patient', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db());
      const stay = await admit(doc1, p.id, roomId, bed);
      const other = await createPatient(rec);
      await t.rejects(() => doc1.post('/api/orders', { patientId: other.id, stayId: stay.id, items: [{ serviceId: 'lab_oak' }] }), 400, 'wrong_patient');
    });

    it('404 not_found for an unknown service, patient or visit', async () => {
      const p = await createPatient(rec);
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id, items: [{ serviceId: 'svc_nope' }] }), 404, 'not_found');
      await t.rejects(() => rec.post('/api/orders', { patientId: 'p_nope', items: [{ serviceId: 'lab_oak' }] }), 404, 'not_found');
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id, visitId: 'v_nope', items: [{ serviceId: 'lab_oak' }] }), 404, 'not_found');
    });

    it('403 for nurse, lab, physio; 401 without a token', async () => {
      const p = await createPatient(rec);
      const body = { patientId: p.id, items: [{ serviceId: 'lab_oak' }] };
      await t.forbidden(['u_nurse1', 'u_lab', 'u_physio'], (api) => api.post('/api/orders', body));
      await t.unauthorized((api) => api.post('/api/orders', body));
    });

    it('400 invalid_input for a bad body', async () => {
      const p = await createPatient(rec);
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id, items: [] }), 400, 'invalid_input', /items/);
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id, items: [{ serviceId: 'lab_oak', qty: 0 }] }), 400, 'invalid_input', /qty/);
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id, items: [{ serviceId: 'massage', units: 5000 }] }), 400, 'invalid_input', /units/);
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id, items: [{ qty: 1 }] }), 400, 'invalid_input', /serviceId/);
      await t.rejects(() => rec.post('/api/orders', { patientId: p.id }), 400, 'invalid_input', /items/);
    });
  });

  describe('POST /api/orders/:id/cancel', () => {
    it('cancels an unpaid order; patch has the order', async () => {
      const p = await createPatient(rec);
      const [o] = await createOrders(rec, p.id, [{ serviceId: 'lab_oak' }]);
      const { result, patch } = await t.cmd(() => rec.post(`/api/orders/${o.id}/cancel`), 201);
      expect(result).toBeNull();
      expect(upsertedRow<Order>(patch, 'orders', o.id)).toMatchObject({ status: 'cancelled', paid: false });
    });

    it('cancelling an already cancelled order changes nothing', async () => {
      const p = await createPatient(rec);
      const [o] = await createOrders(rec, p.id, [{ serviceId: 'lab_oak' }]);
      await ok(rec.post(`/api/orders/${o.id}/cancel`), 201);
      await t.noop(() => admin.post(`/api/orders/${o.id}/cancel`));
    });

    it('409 cannot_cancel for a paid order', async () => {
      const p = await createPatient(rec);
      const [o] = await createOrders(rec, p.id, [{ serviceId: 'lab_oak' }]);
      await pay(rec, p.id, [], [o.id]);
      await t.rejects(() => rec.post(`/api/orders/${o.id}/cancel`), 409, 'cannot_cancel');
    });

    it('a queued stay order can be cancelled until its first session; then 409 cannot_cancel', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db());
      const stay = await admit(doc1, p.id, roomId, bed);
      const [first, second] = await createOrders(doc1, p.id, [{ serviceId: 'ph_laser', qty: 5 }, { serviceId: 'ph_uhf', qty: 5 }], { stayId: stay.id });
      const { patch } = await t.cmd(() => rec.post(`/api/orders/${first.id}/cancel`), 201);
      expect(upsertedRow<Order>(patch, 'orders', first.id).status).toBe('cancelled');
      await ok((await t.as('u_physio')).post(`/api/orders/${second.id}/sessions`, {}), 201);
      await t.rejects(() => rec.post(`/api/orders/${second.id}/cancel`), 409, 'cannot_cancel');
    });

    it('404 for an unknown order; 403 for doctor; 401 without a token', async () => {
      await t.rejects(() => rec.post('/api/orders/o_nope/cancel'), 404, 'not_found');
      const p = await createPatient(rec);
      const [o] = await createOrders(rec, p.id, [{ serviceId: 'lab_oak' }]);
      await t.forbidden(['u_doc1', 'u_lab', 'u_nurse1'], (api) => api.post(`/api/orders/${o.id}/cancel`));
      await t.unauthorized((api) => api.post(`/api/orders/${o.id}/cancel`));
    });
  });

  // ─────────────────────────── cashier ───────────────────────────

  describe('POST /api/payments', () => {
    async function unpaidSet(): Promise<{ patient: Patient; visit: Visit; orders: Order[] }> {
      const patient = await createPatient(rec);
      const visit = await createVisit(rec, patient.id, 'u_doc1');
      const orders = await createOrders(rec, patient.id, [{ serviceId: 'lab_oak' }, { serviceId: 'uzi_thyroid' }]);
      return { patient, visit, orders };
    }

    it('pays a visit and orders on one receipt; visit -> paid, orders -> paid + queued; patch has all rows', async () => {
      const { patient, visit, orders } = await unpaidSet();
      const before = (await t.db()).counters.payment;
      const { result, patch } = await t.cmd<Payment>(
        () => rec.post('/api/payments', { patientId: patient.id, visitIds: [visit.id, visit.id], orderIds: orders.map((o) => o.id), checkout: CASH }),
        201,
      );
      expect(result).toMatchObject({ patientId: patient.id, amount: 260_000, method: 'cash', cashierId: 'u_rec1', no: before + 1 });
      expect(result.subtotal).toBeUndefined();
      expect(result.discount).toBeUndefined();
      expect(result.split).toBeUndefined();
      expect(result.lines).toEqual([
        { kind: 'visit', refId: visit.id, title: { uz: "Vrach ko'rigi — Karimov Bahodir Akmalovich", ru: 'Приём врача — Karimov Bahodir Akmalovich' }, amount: 150_000 },
        { kind: 'order', refId: orders[0].id, title: orders[0].title, amount: 60_000 },
        { kind: 'order', refId: orders[1].id, title: orders[1].title, amount: 50_000 },
      ]);
      expect(upsertedRow(patch, 'payments', result.id)).toEqual(result);
      expect(upsertedRow<Visit>(patch, 'visits', visit.id).payment).toBe('paid');
      for (const o of upserted<Order>(patch, 'orders', orders.map((x) => x.id))) expect(o).toMatchObject({ paid: true, status: 'queued' });
      expect(patch.counters?.payment).toBe(before + 1);
    });

    it('409 nothing_to_pay when everything is already paid or cancelled', async () => {
      const { patient, visit, orders } = await unpaidSet();
      await pay(rec, patient.id, [visit.id], [orders[0].id]);
      await ok(rec.post(`/api/orders/${orders[1].id}/cancel`), 201);
      await t.rejects(() => rec.post('/api/payments', { patientId: patient.id, visitIds: [visit.id], orderIds: orders.map((o) => o.id), checkout: CASH }), 409, 'nothing_to_pay');
      await t.rejects(() => rec.post('/api/payments', { patientId: patient.id, visitIds: [], orderIds: [], checkout: CASH }), 409, 'nothing_to_pay');
    });

    // Tuzatilgan xato (avval): allaqachon to'langani jimgina tashlab o'tilardi — ikkinchi kassir ekrandagidan kam summa olardi
    it('409 stale when a selected item was paid meanwhile (another cashier): nothing is paid', async () => {
      const { patient, visit, orders } = await unpaidSet();
      await pay(rec, patient.id, [visit.id], []);
      await t.rejects(
        () => rec.post('/api/payments', { patientId: patient.id, visitIds: [visit.id], orderIds: [orders[0].id], checkout: CASH }),
        409,
        'stale',
        visit.id,
      );
      expect((await t.db()).orders.find((o) => o.id === orders[0].id)?.paid).toBe(false);
      // with a fresh list (only the order) — paid
      const { result } = await t.cmd<Payment>(() => rec.post('/api/payments', { patientId: patient.id, visitIds: [], orderIds: [orders[0].id], checkout: CASH }), 201);
      expect(result.amount).toBe(60_000);
    });

    it('409 stale: a percent discount computed from a different total than the server one', async () => {
      const { patient, visit, orders } = await unpaidSet();
      // the screen showed only the visit: 10% of 150 000 = 15 000; the server total is 210 000 (10% = 21 000)
      const body = { patientId: patient.id, visitIds: [visit.id], orderIds: [orders[0].id], checkout: { method: 'cash', discount: { amount: 15_000, percent: 10, reason: 'Nafaqaxo‘r' } } };
      await t.rejects(() => rec.post('/api/payments', body), 409, 'stale', 'discount_percent');
      // a fixed sum (no percent) is accepted as is
      const { result } = await t.cmd<Payment>(() => rec.post('/api/payments', { ...body, checkout: { method: 'cash', discount: { amount: 15_000, reason: 'Nafaqaxo‘r' } } }), 201);
      expect(result).toMatchObject({ amount: 195_000, subtotal: 210_000 });
    });

    it('stay-billed orders are not paid at the cashier', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db());
      const stay = await admit(doc1, p.id, roomId, bed);
      const [o] = await createOrders(doc1, p.id, [{ serviceId: 'lab_oak' }], { stayId: stay.id });
      await t.rejects(() => rec.post('/api/payments', { patientId: p.id, visitIds: [], orderIds: [o.id], checkout: CASH }), 409, 'nothing_to_pay');
    });

    it('400 wrong_patient when a visit or an order belongs to another patient', async () => {
      const a = await unpaidSet();
      const b = await createPatient(rec);
      await t.rejects(() => rec.post('/api/payments', { patientId: b.id, visitIds: [a.visit.id], orderIds: [], checkout: CASH }), 400, 'wrong_patient');
      await t.rejects(() => rec.post('/api/payments', { patientId: b.id, visitIds: [], orderIds: [a.orders[0].id], checkout: CASH }), 400, 'wrong_patient');
      // nothing was paid
      const db = await t.db();
      expect(db.visits.find((v) => v.id === a.visit.id)?.payment).toBe('unpaid');
    });

    it('mixed payment: split over two methods summing to the total', async () => {
      const { patient, visit, orders } = await unpaidSet();
      const { result } = await t.cmd<Payment>(
        () =>
          rec.post('/api/payments', {
            patientId: patient.id,
            visitIds: [visit.id],
            orderIds: [orders[0].id],
            checkout: { method: 'mixed', split: [{ method: 'cash', amount: 100_000 }, { method: 'card', amount: 110_000 }, { method: 'transfer', amount: 0 }] },
          }),
        201,
      );
      expect(result).toMatchObject({ method: 'mixed', amount: 210_000, split: [{ method: 'cash', amount: 100_000 }, { method: 'card', amount: 110_000 }] });
    });

    it('400 payment_invalid: mixed split sum mismatch, a single part, duplicate methods', async () => {
      const { patient, visit, orders } = await unpaidSet();
      const body = (checkout: object) => ({ patientId: patient.id, visitIds: [visit.id], orderIds: [orders[0].id], checkout });
      await t.rejects(
        () => rec.post('/api/payments', body({ method: 'mixed', split: [{ method: 'cash', amount: 100_000 }, { method: 'card', amount: 100_000 }] })),
        400,
        'payment_invalid',
        'split_sum',
      );
      await t.rejects(() => rec.post('/api/payments', body({ method: 'mixed', split: [{ method: 'cash', amount: 210_000 }] })), 400, 'payment_invalid', 'split_parts');
      await t.rejects(
        () => rec.post('/api/payments', body({ method: 'mixed', split: [{ method: 'cash', amount: 110_000 }, { method: 'cash', amount: 100_000 }] })),
        400,
        'payment_invalid',
        'split_parts',
      );
      await t.rejects(() => rec.post('/api/payments', body({ method: 'mixed' })), 400, 'payment_invalid', 'split_parts');
      // nothing was paid
      expect((await t.db()).visits.find((v) => v.id === visit.id)?.payment).toBe('unpaid');
    });

    it('discount within the reception limit (20% by default) is spread over the lines', async () => {
      const { patient, visit, orders } = await unpaidSet();
      const { result } = await t.cmd<Payment>(
        () =>
          rec.post('/api/payments', {
            patientId: patient.id,
            visitIds: [visit.id],
            orderIds: [orders[0].id],
            checkout: { method: 'card', discount: { amount: 42_000, percent: 20, reason: "  Nogironligi bor  " } },
          }),
        201,
      );
      expect(result).toMatchObject({ amount: 168_000, subtotal: 210_000, method: 'card', discount: { amount: 42_000, percent: 20, reason: 'Nogironligi bor' } });
      expect(result.lines).toEqual([
        expect.objectContaining({ kind: 'visit', amount: 120_000, gross: 150_000 }),
        expect.objectContaining({ kind: 'order', amount: 48_000, gross: 60_000 }),
      ]);
    });

    it('400 payment_invalid: discount over the reception limit (admin has no limit)', async () => {
      const { patient, visit, orders } = await unpaidSet();
      const body = { patientId: patient.id, visitIds: [visit.id], orderIds: [orders[0].id], checkout: { method: 'cash', discount: { amount: 63_000, percent: 30, reason: 'Tanish' } } };
      await t.rejects(() => rec.post('/api/payments', body), 400, 'payment_invalid', 'discount_limit');
      expect((await t.db()).visits.find((v) => v.id === visit.id)?.payment).toBe('unpaid');
      const { result } = await t.cmd<Payment>(() => admin.post('/api/payments', body), 201);
      expect(result).toMatchObject({ amount: 147_000, subtotal: 210_000, cashierId: 'u_admin' });
    });

    it('400 payment_invalid: discount without a reason or above the subtotal; a negative one fails validation', async () => {
      const { patient, visit } = await unpaidSet();
      const body = (discount: object) => ({ patientId: patient.id, visitIds: [visit.id], orderIds: [], checkout: { method: 'cash', discount } });
      await t.rejects(() => rec.post('/api/payments', body({ amount: 10_000, reason: '   ' })), 400, 'payment_invalid', 'discount_reason');
      await t.rejects(() => admin.post('/api/payments', body({ amount: 200_000, reason: 'x' })), 400, 'payment_invalid', 'discount_range');
      // DTO: chegirma — butun, manfiy emas
      await t.rejects(() => rec.post('/api/payments', body({ amount: -1, reason: 'x' })), 400, 'invalid_input', /discount/);
    });

    it('404 not_found for an unknown patient, visit or order', async () => {
      const { patient } = await unpaidSet();
      await t.rejects(() => rec.post('/api/payments', { patientId: 'p_nope', visitIds: [], orderIds: [], checkout: CASH }), 404, 'not_found');
      await t.rejects(() => rec.post('/api/payments', { patientId: patient.id, visitIds: ['v_nope'], orderIds: [], checkout: CASH }), 404, 'not_found');
      await t.rejects(() => rec.post('/api/payments', { patientId: patient.id, visitIds: [], orderIds: ['o_nope'], checkout: CASH }), 404, 'not_found');
    });

    it('403 for doctor, nurse, lab; 401 without a token', async () => {
      const { patient, visit } = await unpaidSet();
      const body = { patientId: patient.id, visitIds: [visit.id], orderIds: [], checkout: CASH };
      await t.forbidden(['u_doc1', 'u_nurse1', 'u_lab'], (api) => api.post('/api/payments', body));
      await t.unauthorized((api) => api.post('/api/payments', body));
    });

    it('400 invalid_input for a bad body', async () => {
      const { patient, visit } = await unpaidSet();
      const base = { patientId: patient.id, visitIds: [visit.id], orderIds: [], checkout: CASH };
      await t.rejects(() => rec.post('/api/payments', { ...base, checkout: { method: 'bitcoin' } }), 400, 'invalid_input', /method/);
      await t.rejects(() => rec.post('/api/payments', { ...base, visitIds: visit.id }), 400, 'invalid_input', /visitIds/);
      await t.rejects(() => rec.post('/api/payments', { ...base, orderIds: ['bad id'] }), 400, 'invalid_input', /orderIds/);
      await t.rejects(() => rec.post('/api/payments', { ...base, checkout: { method: 'cash', discount: { amount: 'all' } } }), 400, 'invalid_input', /discount/);
      await t.rejects(
        () => rec.post('/api/payments', { ...base, checkout: { method: 'mixed', split: [{ method: 'gold', amount: 1 }] } }),
        400,
        'invalid_input',
        /split/,
      );
    });

    // Tuzatilgan xato (avval): `PayDto.checkout` has only @ValidateNested() — a missing `checkout` passes validation and crashes in
    // `checkoutProblem` (input.discount of undefined) -> 500 internal instead of 400 invalid_input.
    it('a body without "checkout" -> 400 invalid_input', async () => {
      const p = await createPatient(rec);
      const v = await createVisit(rec, p.id, 'u_doc1');
      expectError(await rec.post('/api/payments', { patientId: p.id, visitIds: [v.id], orderIds: [] }), 400, 'invalid_input');
    });

    // Tuzatilgan xato (avval): `DiscountDto.amount` accepts any number, but `payments.amount` is an integer column — a fractional discount
    // makes the net amount fractional and the INSERT fails ("invalid input syntax for type integer"): 500 internal.
    it('a fractional discount is rejected with 400 or rounded', async () => {
      const { patient, visit } = await unpaidSet();
      const checkout = { method: 'cash', discount: { amount: 1000.5, reason: 'Doimiy mijoz' } };
      expectHandled(await rec.post('/api/payments', { patientId: patient.id, visitIds: [visit.id], orderIds: [], checkout }), ['invalid_input', 'payment_invalid']);
    });
  });

  describe('POST /api/stays/:id/settle', () => {
    let stay: Stay;
    let order: Order;
    let rate: number;

    beforeAll(async () => {
      const p = await createPatient(rec);
      const db: Db = await t.db();
      const { roomId, bed } = freeBed(db);
      const room = db.rooms.find((r) => r.id === roomId)!;
      rate = db.roomTypes.find((x) => x.id === room.roomTypeId)!.pricePerDay;
      stay = await admit(doc1, p.id, roomId, bed);
      [order] = await createOrders(doc1, p.id, [{ serviceId: 'lab_oak' }], { stayId: stay.id });
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
    });

    it('400 payment_invalid: discount over the reception limit (nothing settled)', async () => {
      await t.rejects(
        () => rec.post(`/api/stays/${stay.id}/settle`, { checkout: { method: 'cash', discount: { amount: Math.round((rate + 60_000) * 0.5), reason: 'x' } } }),
        400,
        'payment_invalid',
        'discount_limit',
      );
    });

    // Tuzatilgan xato (avval): `SettleStayDto.checkout` has only @ValidateNested() — a missing `checkout` crashes -> 500 internal.
    it('a body without "checkout" -> 400 invalid_input', async () => {
      expectError(await rec.post(`/api/stays/${stay.id}/settle`, {}), 400, 'invalid_input');
    });

    it('400 invalid_input for a bad checkout', async () => {
      await t.rejects(() => rec.post(`/api/stays/${stay.id}/settle`, { checkout: { method: 'iou' } }), 400, 'invalid_input', /method/);
    });

    it('403 for doctor and nurse; 401 without a token', async () => {
      await t.forbidden(['u_doc1', 'u_nurse1'], (api) => api.post(`/api/stays/${stay.id}/settle`, { checkout: CASH }));
      await t.unauthorized((api) => api.post(`/api/stays/${stay.id}/settle`, { checkout: CASH }));
    });

    it('settles a discharged stay: room days + stay orders on one receipt, stay settled, orders paid', async () => {
      const before = (await t.db()).counters.payment;
      const { result, patch } = await t.cmd<Payment>(() => rec.post(`/api/stays/${stay.id}/settle`, { checkout: CASH }), 201);
      expect(result).toMatchObject({ stayId: stay.id, patientId: stay.patientId, amount: rate + 60_000, method: 'cash', cashierId: 'u_rec1', no: before + 1 });
      expect(result.lines).toEqual([
        expect.objectContaining({ kind: 'room', refId: stay.id, amount: rate, title: expect.objectContaining({ uz: expect.stringContaining(`1 kun × ${rate}`) }) }),
        { kind: 'order', refId: order.id, title: order.title, amount: 60_000 },
      ]);
      expect(upsertedRow(patch, 'payments', result.id)).toEqual(result);
      expect(upsertedRow<Stay>(patch, 'stays', stay.id)).toMatchObject({ settled: true, paymentId: result.id, status: 'discharged' });
      expect(upsertedRow<Order>(patch, 'orders', order.id).paid).toBe(true);
      expect(patch.counters?.payment).toBe(before + 1);
    });

    it('409 already_settled the second time (and for demo stays settled at discharge)', async () => {
      await t.rejects(() => rec.post(`/api/stays/${stay.id}/settle`, { checkout: CASH }), 409, 'already_settled');
      const settled = (await t.db()).stays.find((s) => s.settled && s.id !== stay.id)!;
      await t.rejects(() => admin.post(`/api/stays/${settled.id}/settle`, { checkout: CASH }), 409, 'already_settled');
    });

    it('409 not_discharged for an active stay', async () => {
      const active = (await t.db()).stays.find((s) => s.status === 'active')!;
      await t.rejects(() => rec.post(`/api/stays/${active.id}/settle`, { checkout: CASH }), 409, 'not_discharged');
    });

    it('404 for an unknown stay', async () => {
      await t.rejects(() => rec.post('/api/stays/s_nope/settle', { checkout: CASH }), 404, 'not_found');
    });
  });
});
