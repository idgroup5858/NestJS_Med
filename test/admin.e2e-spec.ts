import type { CatalogKey, StaffInput } from '../src/domain/inputs';
import type { Floor, LabTest, Payment, ProtocolTemplate, Room, RoomType, Service, ServiceCategoryDef, Specialty, Staff } from '../src/domain/types';
import {
  admit,
  createOrders,
  createPatient,
  createTestApp,
  DIAGNOSIS,
  expectError,
  expectHandled,
  findKeys,
  occupiedBed,
  ok,
  paidOrder,
  PASSWORD,
  upserted,
  upsertedRow,
  type Api,
  type TestApp,
} from './helpers';

/** Admin: catalog (price list, lab tests, protocols, wards), staff, settings, specialties, categories, demo reset. */
describe('admin', () => {
  let t: TestApp;
  let admin: Api;
  let rec: Api;
  let doc1: Api;

  beforeAll(async () => {
    t = await createTestApp();
    admin = await t.as('u_admin');
    rec = await t.as('u_rec1');
    doc1 = await t.as('u_doc1');
  });

  afterAll(async () => {
    await t?.close();
  });

  const LT = (uz: string, ru: string) => ({ uz, ru });
  const rows = async (key: CatalogKey) => (await t.db())[key] as { id: string }[];
  const staffRow = async (id: string): Promise<Staff> => (await t.db()).staff.find((s) => s.id === id)!;

  // ─────────────────────────── catalog bodies ───────────────────────────

  const service = (id: string, extra: Partial<Service> = {}): Service => ({
    id,
    category: 'lab',
    group: LT('Biokimyo', 'Биохимия'),
    name: LT('Test xizmat', 'Тестовая услуга'),
    price: 55_000,
    active: true,
    sort: 99,
    ...extra,
  });
  const labTest = (id: string): LabTest => ({
    id,
    name: 'Jigar fermentlari',
    group: 'Biokimyo',
    sample: 'Venoz qon',
    params: [
      { id: 'alt', name: 'ALT', unit: 'U/L', kind: 'number', normText: '0–41', norms: [{ sex: 'M', min: 0, max: 41 }, { sex: 'F', min: 0, max: 33 }] },
      { id: 'color', name: 'Rangi', unit: '', kind: 'select', options: ['sariq', 'qizil'], normText: 'sariq', norms: [], section: 'Fizik' },
    ],
  });
  const protocol = (id: string): ProtocolTemplate => ({
    id,
    kind: 'uzi',
    name: "Qalqonsimon bez (qisqa)",
    sections: [
      {
        title: "O'ng bo'lak",
        fields: [
          { id: 'tr_size', label: "O'lchami", kind: 'number', unit: 'mm', norm: '10–20' },
          { id: 'tr_echo', label: 'Exogenlik', kind: 'select', options: ["o'rtacha", 'past'], normal: "o'rtacha" },
        ],
      },
    ],
    normalConclusion: 'Patologiya aniqlanmadi',
  });
  const floor = (id: string, number = 7): Floor => ({ id, number, name: LT(`${number}-qavat`, `${number}-й этаж`) });
  const roomType = (id: string, extra: Partial<RoomType> = {}): RoomType => ({ id, name: LT('Test palata', 'Тестовая палата'), pricePerDay: 210_000, ...extra });
  const room = (id: string, extra: Partial<Room> = {}): Room => ({ id, floorId: 'f1', number: `T${id.slice(-3)}`, roomTypeId: 'rt_std2', capacity: 2, active: true, ...extra });

  // ─────────────────────────── catalog: PUT ───────────────────────────

  const catalog: { key: CatalogKey; id: string; body: object }[] = [
    { key: 'services', id: 'svc_t1', body: service('svc_t1', { labTestId: 'oak', protocolIds: [], perUnit: false }) },
    { key: 'labTests', id: 'lt_t1', body: labTest('lt_t1') },
    { key: 'protocols', id: 'pt_t1', body: protocol('pt_t1') },
    { key: 'floors', id: 'f_t1', body: floor('f_t1') },
    { key: 'roomTypes', id: 'rt_t1', body: roomType('rt_t1', { priceWithCompanion: 320_000, dayCare: false }) },
    { key: 'rooms', id: 'r_t1', body: room('r_t1', { note: 'Deraza tomonda' }) },
  ];

  describe.each(catalog)('PUT /api/catalog/$key/:id', ({ key, id, body }) => {
    it('adds a record: the result, the patch row and the snapshot row equal the body', async () => {
      const { result, patch } = await t.cmd(() => admin.put(`/api/catalog/${key}/${id}`, body), 200);
      expect(result).toEqual(body);
      expect(upsertedRow(patch, key, id)).toEqual(body);
      expect((await rows(key)).find((x) => x.id === id)).toEqual(body);
    });

    it('saving the same record again changes nothing', async () => {
      await t.noop(() => admin.put(`/api/catalog/${key}/${id}`, body));
    });

    it('400 invalid_input when the body id differs from the URL id, or the URL id is malformed', async () => {
      await t.rejects(() => admin.put(`/api/catalog/${key}/${id}_other`, body), 400, 'invalid_input', /^id$/);
      await t.rejects(() => admin.put(`/api/catalog/${key}/bad%20id`, { ...body, id: 'bad id' }), 400, 'invalid_input');
    });

    it('403 reception, doctor, lab; 401 without a token', async () => {
      await t.forbidden(['u_rec1', 'u_doc1', 'u_lab'], (api) => api.put(`/api/catalog/${key}/${id}`, body));
      await t.unauthorized((api) => api.put(`/api/catalog/${key}/${id}`, body));
    });
  });

  describe('PUT /api/catalog/services/:id (rules)', () => {
    it('replaces the whole record: an omitted optional field is removed', async () => {
      const existing = (await t.db()).services.find((s) => s.id === 'lab_crp')!;
      expect(existing.group).toBeDefined();
      const input: Partial<Service> = { ...existing, price: 85_000 };
      delete input.group;
      const { result, patch } = await t.cmd<Service>(() => admin.put('/api/catalog/services/lab_crp', input), 200);
      expect(result).toEqual(input);
      expect(upsertedRow<Service>(patch, 'services', 'lab_crp')).toEqual(input);
    });

    it('a custom category is accepted; 400 invalid_input for an unknown category', async () => {
      await t.cmd(() => admin.put('/api/catalog/services/svc_t_nurse', service('svc_t_nurse', { category: 'cat_nurse' })), 200);
      await t.rejects(() => admin.put('/api/catalog/services/svc_t_bad', service('svc_t_bad', { category: 'cat_nope' })), 400, 'invalid_input', 'category: cat_nope');
    });

    it('400 invalid_input for a bad body', async () => {
      const put = (extra: object) => admin.put('/api/catalog/services/svc_t2', { ...service('svc_t2'), ...extra });
      await t.rejects(() => put({ price: -1 }), 400, 'invalid_input', /price/);
      await t.rejects(() => put({ price: '55000' }), 400, 'invalid_input', /price/);
      await t.rejects(() => put({ name: { uz: 'Xizmat' } }), 400, 'invalid_input', /name\.ru/);
      await t.rejects(() => put({ active: 'yes' }), 400, 'invalid_input', /active/);
      await t.rejects(() => put({ category: 'bad id' }), 400, 'invalid_input', /category/);
      await t.rejects(() => put({ protocolIds: 'thyroid' }), 400, 'invalid_input', /protocolIds/);
      await t.rejects(() => put({ perUnit: 1 }), 400, 'invalid_input', /perUnit/);
      await t.rejects(() => put({ sort: undefined }), 400, 'invalid_input', /sort/);
    });

    // Tuzatilgan xato (avval): `name` (LText) has only @ValidateNested() — a missing name passes validation and the INSERT fails on the
    // NOT NULL jsonb column: 500 internal instead of 400 invalid_input (same for floors, room types, specialties and
    // categories below).
    it('a body without "name" -> 400 invalid_input', async () => {
      const body: Partial<Service> = service('svc_t_noname');
      delete body.name;
      expectError(await admin.put('/api/catalog/services/svc_t_noname', body), 400, 'invalid_input');
    });

    // Tuzatilgan xato (avval): `price` accepts any number, the column is integer: 1000.5 -> "invalid input syntax for type integer" -> 500.
    it('a fractional price is rejected with 400 or rounded', async () => {
      expectHandled(await admin.put('/api/catalog/services/svc_t_frac', service('svc_t_frac', { price: 1000.5 })));
    });
  });

  describe('PUT /api/catalog/labTests/:id (rules)', () => {
    it('400 invalid_input for a bad body', async () => {
      const base = labTest('lt_t2');
      const put = (extra: object) => admin.put('/api/catalog/labTests/lt_t2', { ...base, ...extra });
      await t.rejects(() => put({ name: '' }), 400, 'invalid_input', /name/);
      await t.rejects(() => put({ params: undefined }), 400, 'invalid_input', /params/);
      await t.rejects(() => put({ params: [{ ...base.params[0], kind: 'bool' }] }), 400, 'invalid_input', /kind/);
      await t.rejects(() => put({ params: [{ ...base.params[0], norms: [{ sex: 'X' }] }] }), 400, 'invalid_input', /sex/);
      await t.rejects(() => put({ params: [{ ...base.params[0], id: '' }] }), 400, 'invalid_input', /id/);
      await t.rejects(() => put({ sample: 5 }), 400, 'invalid_input', /sample/);
    });
  });

  describe('PUT /api/catalog/protocols/:id (rules)', () => {
    it('400 invalid_input for a bad body', async () => {
      const put = (extra: object) => admin.put('/api/catalog/protocols/pt_t2', { ...protocol('pt_t2'), ...extra });
      await t.rejects(() => put({ kind: 'mrt' }), 400, 'invalid_input', /kind/);
      await t.rejects(() => put({ name: '' }), 400, 'invalid_input', /name/);
      await t.rejects(() => put({ sections: [{ title: 'X', fields: [{ id: 'x', label: 'X', kind: 'date' }] }] }), 400, 'invalid_input', /kind/);
      await t.rejects(() => put({ normalConclusion: undefined }), 400, 'invalid_input', /normalConclusion/);
    });

    // Result keys are `<template>.<field>`: a dot in an id, or a field id used twice, mixes up saved results.
    it('400 invalid_input: ids with a dot or a space, duplicate field ids, blank names, bad select options', async () => {
      const put = (extra: object) => admin.put('/api/catalog/protocols/pt_t2', { ...protocol('pt_t2'), ...extra });
      const withFields = (...fields: object[]) => put({ sections: [{ title: "Bo'lim", fields }] });
      const field = (extra: object = {}) => ({ id: 'f1', label: 'Maydon', kind: 'text', ...extra });
      // the id pipe and the DTO allow a dot in ids; the protocol rule does not
      await t.rejects(() => admin.put('/api/catalog/protocols/pt.dot', protocol('pt.dot')), 400, 'invalid_input', 'id: id');
      await t.rejects(() => withFields(field({ id: 'a.b' })), 400, 'invalid_input', 'sections.0.fields.0.id: id');
      await t.rejects(() => withFields(field({ id: 'a b' })), 400, 'invalid_input', 'sections.0.fields.0.id: id');
      await t.rejects(() => withFields(field(), field({ label: 'Ikkinchi' })), 400, 'invalid_input', 'sections.0.fields.1.id: duplicate');
      await t.rejects(
        () => put({ sections: [{ title: 'A', fields: [field({ id: 'x' })] }, { title: 'B', fields: [field({ id: 'x' })] }] }),
        400,
        'invalid_input',
        'sections.1.fields.0.id: duplicate',
      );
      await t.rejects(() => put({ name: '   ' }), 400, 'invalid_input', 'name: empty');
      await t.rejects(() => put({ sections: [{ title: ' ', fields: [] }] }), 400, 'invalid_input', 'sections.0.title: empty');
      await t.rejects(() => withFields(field({ label: '' })), 400, 'invalid_input', 'sections.0.fields.0.label: empty');
      await t.rejects(() => withFields(field({ kind: 'select' })), 400, 'invalid_input', 'sections.0.fields.0.options: options');
      await t.rejects(() => withFields(field({ kind: 'select', options: [] })), 400, 'invalid_input', 'options: options');
      await t.rejects(() => withFields(field({ kind: 'select', options: ['ha', 'ha'] })), 400, 'invalid_input', 'options: options');
      await t.rejects(() => withFields(field({ kind: 'select', options: ['ha', ' '] })), 400, 'invalid_input', 'options: options');
      await t.rejects(() => withFields(field({ kind: 'select', options: ['ha', "yo'q"], normal: 'balki' })), 400, 'invalid_input', 'normal: normal');
      expect((await rows('protocols')).some((x) => x.id === 'pt_t2' || x.id === 'pt.dot')).toBe(false);
    });

    it('accepts a select with one option and "normal" among the options, a "-" in ids, an empty section', async () => {
      const body = { ...protocol('pt-t3'), sections: [{ title: 'A', fields: [{ id: 'f-1', label: 'X', kind: 'select', options: ['bor'], normal: 'bor' }] }, { title: 'B', fields: [] }] };
      const { result } = await t.cmd(() => admin.put('/api/catalog/protocols/pt-t3', body), 200);
      expect(result).toEqual(body);
    });
  });

  describe('PUT /api/catalog/floors/:id (rules)', () => {
    it('400 invalid_input for a bad body', async () => {
      const put = (extra: object) => admin.put('/api/catalog/floors/f_t2', { ...floor('f_t2'), ...extra });
      await t.rejects(() => put({ number: 2.5 }), 400, 'invalid_input', /number/);
      await t.rejects(() => put({ number: 201 }), 400, 'invalid_input', /number/);
      await t.rejects(() => put({ name: { uz: '2-qavat' } }), 400, 'invalid_input', /name\.ru/);
    });

    it('a body without "name" -> 400 invalid_input', async () => {
      expectError(await admin.put('/api/catalog/floors/f_t_noname', { id: 'f_t_noname', number: 8 }), 400, 'invalid_input');
    });
  });

  describe('PUT /api/catalog/roomTypes/:id (rules)', () => {
    it('400 invalid_input for a bad body', async () => {
      const put = (extra: object) => admin.put('/api/catalog/roomTypes/rt_t2', { ...roomType('rt_t2'), ...extra });
      await t.rejects(() => put({ pricePerDay: -1 }), 400, 'invalid_input', /pricePerDay/);
      await t.rejects(() => put({ priceWithCompanion: 'x' }), 400, 'invalid_input', /priceWithCompanion/);
      await t.rejects(() => put({ dayCare: 'no' }), 400, 'invalid_input', /dayCare/);
    });

    it('a body without "name" -> 400 invalid_input', async () => {
      expectError(await admin.put('/api/catalog/roomTypes/rt_t_noname', { id: 'rt_t_noname', pricePerDay: 100_000 }), 400, 'invalid_input');
    });

    // Tuzatilgan xato (avval): integer price columns accept fractional numbers in the DTO -> 500.
    it('a fractional pricePerDay is rejected with 400 or rounded', async () => {
      expectHandled(await admin.put('/api/catalog/roomTypes/rt_t_frac', roomType('rt_t_frac', { pricePerDay: 100_000.5 })));
    });
  });

  describe('PUT /api/catalog/rooms/:id (rules)', () => {
    it('400 invalid_input for an unknown floor or room type', async () => {
      await t.rejects(() => admin.put('/api/catalog/rooms/r_t2', room('r_t2', { floorId: 'f_nope' })), 400, 'invalid_input', 'floorId: f_nope');
      await t.rejects(() => admin.put('/api/catalog/rooms/r_t2', room('r_t2', { roomTypeId: 'rt_nope' })), 400, 'invalid_input', 'roomTypeId: rt_nope');
    });

    it('400 invalid_input for a bad body', async () => {
      const put = (extra: object) => admin.put('/api/catalog/rooms/r_t2', { ...room('r_t2'), ...extra });
      await t.rejects(() => put({ capacity: 0 }), 400, 'invalid_input', /capacity/);
      await t.rejects(() => put({ capacity: 101 }), 400, 'invalid_input', /capacity/);
      await t.rejects(() => put({ capacity: 1.5 }), 400, 'invalid_input', /capacity/);
      await t.rejects(() => put({ number: '' }), 400, 'invalid_input', /number/);
      await t.rejects(() => put({ active: undefined }), 400, 'invalid_input', /active/);
    });

    it('409 room_occupied: deactivating a room with a patient, or shrinking it below an occupied bed', async () => {
      await ok(admin.put('/api/catalog/rooms/r_t_occ', room('r_t_occ', { capacity: 3 })), 200);
      const p = await createPatient(rec);
      const stay = await admit(doc1, p.id, 'r_t_occ', 2);
      try {
        await t.rejects(() => admin.put('/api/catalog/rooms/r_t_occ', room('r_t_occ', { capacity: 3, active: false })), 409, 'room_occupied', 'active');
        await t.rejects(() => admin.put('/api/catalog/rooms/r_t_occ', room('r_t_occ', { capacity: 1 })), 409, 'room_occupied', 'capacity');
        // the occupied bed is kept: other edits are fine
        await ok(admin.put('/api/catalog/rooms/r_t_occ', room('r_t_occ', { capacity: 2, number: 'T-occ' })), 200);
      } finally {
        await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      }
      // nobody in the room any more: it may be deactivated / shrunk
      await ok(admin.put('/api/catalog/rooms/r_t_occ', room('r_t_occ', { capacity: 1, active: false })), 200);
    });
  });

  // ─────────────────────────── catalog: DELETE ───────────────────────────

  describe('DELETE /api/catalog/:key/:id', () => {
    it('removes unused records of every catalog; patch.remove has the id', async () => {
      await ok(admin.put('/api/catalog/floors/f_del', floor('f_del', 9)), 200);
      await ok(admin.put('/api/catalog/roomTypes/rt_del', roomType('rt_del')), 200);
      await ok(admin.put('/api/catalog/rooms/r_del', room('r_del', { floorId: 'f_del', roomTypeId: 'rt_del' })), 200);
      await ok(admin.put('/api/catalog/labTests/lt_del', labTest('lt_del')), 200);
      await ok(admin.put('/api/catalog/protocols/pt_del', protocol('pt_del')), 200);
      await ok(admin.put('/api/catalog/services/svc_del', service('svc_del')), 200);
      // while the room exists, its floor and room type are in use
      await t.rejects(() => admin.delete('/api/catalog/floors/f_del'), 409, 'in_use', 'rooms');
      await t.rejects(() => admin.delete('/api/catalog/roomTypes/rt_del'), 409, 'in_use', 'rooms');
      const order: [CatalogKey, string][] = [
        ['rooms', 'r_del'],
        ['roomTypes', 'rt_del'],
        ['floors', 'f_del'],
        ['labTests', 'lt_del'],
        ['protocols', 'pt_del'],
        ['services', 'svc_del'],
      ];
      for (const [key, id] of order) {
        const { result, patch } = await t.cmd(() => admin.delete(`/api/catalog/${key}/${id}`), 200);
        expect(result).toBeNull();
        expect(patch.remove).toEqual({ [key]: [id] });
        expect((await rows(key)).some((x) => x.id === id)).toBe(false);
      }
    });

    it('409 in_use: a floor / room type with rooms, a lab test / protocol linked to a service', async () => {
      await t.rejects(() => admin.delete('/api/catalog/floors/f1'), 409, 'in_use', 'rooms');
      await t.rejects(() => admin.delete('/api/catalog/roomTypes/rt_std2'), 409, 'in_use', 'rooms');
      await t.rejects(() => admin.delete('/api/catalog/labTests/oak'), 409, 'in_use', 'services');
      await t.rejects(() => admin.delete('/api/catalog/protocols/liver_gb'), 409, 'in_use', 'services');
    });

    it('409 in_use orders: a protocol that is only in a saved result (unlinked from its service)', async () => {
      const uzi = await t.as('u_uzi');
      await ok(admin.put('/api/catalog/protocols/pt_res', protocol('pt_res')), 200);
      await ok(admin.put('/api/catalog/protocols/pt_re', protocol('pt_re')), 200);
      await ok(admin.put('/api/catalog/services/svc_pt_res', service('svc_pt_res', { category: 'uzi', protocolIds: ['pt_res'] })), 200);
      const { order } = await paidOrder(rec, 'svc_pt_res');
      await ok(uzi.put(`/api/orders/${order.id}/protocol`, { result: { values: { 'pt_res.tr_size': '14' }, conclusion: 'Norma' }, done: true }), 200);
      await ok(admin.put('/api/catalog/services/svc_pt_res', service('svc_pt_res', { category: 'uzi', protocolIds: [] })), 200);
      await t.rejects(() => admin.delete('/api/catalog/protocols/pt_res'), 409, 'in_use', 'orders');
      expect((await rows('protocols')).some((x) => x.id === 'pt_res')).toBe(true);
      // an id that only starts the same way is not in use
      await t.cmd(() => admin.delete('/api/catalog/protocols/pt_re'), 200);
    });

    it('409 in_use: a room with a patient now, or only in the history of a discharged stay', async () => {
      const { roomId } = occupiedBed(await t.db());
      await t.rejects(() => admin.delete(`/api/catalog/rooms/${roomId}`), 409, 'in_use', 'stays');
      await ok(admin.put('/api/catalog/rooms/r_t_hist', room('r_t_hist', { capacity: 1 })), 200);
      const p = await createPatient(rec);
      const stay = await admit(doc1, p.id, 'r_t_hist', 1);
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      await t.rejects(() => admin.delete('/api/catalog/rooms/r_t_hist'), 409, 'in_use', 'stays');
    });

    it('404 not_found for an unknown catalog key; a missing id changes nothing; 400 malformed id', async () => {
      await t.rejects(() => admin.delete('/api/catalog/staff/u_doc1'), 404, 'not_found');
      await t.rejects(() => admin.delete('/api/catalog/specialties/sp_gastro'), 404, 'not_found');
      await t.noop(() => admin.delete('/api/catalog/services/svc_nope'));
      await t.noop(() => admin.delete('/api/catalog/rooms/r_nope'));
      await t.rejects(() => admin.delete('/api/catalog/services/bad%20id'), 400, 'invalid_input');
    });

    it('403 reception, doctor; 401 without a token', async () => {
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.delete('/api/catalog/services/svc_t1'));
      await t.unauthorized((api) => api.delete('/api/catalog/services/svc_t1'));
    });

    describe('a service that has orders', () => {
      it('setup: a new service ordered for a patient', async () => {
        await ok(admin.put('/api/catalog/services/svc_t_used', service('svc_t_used')), 200);
        const p = await createPatient(rec);
        await createOrders(rec, p.id, [{ serviceId: 'svc_t_used' }]);
      });

      // Tuzatilgan xato (avval): removeCatalog checks floors, room types, rooms, lab tests and protocols, but not services — a service with
      // orders is deleted and the orders keep a dangling serviceId (the name disappears from the history, receipts and
      // the public result page). The admin UI refuses it ("history must be kept — deactivate instead"), and the
      // analogous category delete has `category_has_orders`.
      it('deleting a service that has orders -> 409 in_use', async () => {
        await t.rejects(() => admin.delete('/api/catalog/services/svc_t_used'), 409, 'in_use');
      });
    });
  });

  // ─────────────────────────── staff ───────────────────────────

  describe('PUT /api/staff/:id', () => {
    const staffBody = (login: string, extra: Partial<StaffInput> = {}): StaffInput => ({
      id: `u_t_${login}`,
      fullName: 'Testova Malika Akramovna',
      role: 'nurse',
      login,
      phone: '+998901112233',
      active: true,
      createdAt: '',
      password: 'pass1',
      ...extra,
    });

    it('adds a staff member: login trimmed, name normalized, createdAt from the server, no password anywhere; can log in', async () => {
      const body = staffBody('newnurse', { login: '  NewNurse  ', fullName: '  Testova   Malika  Akramovna ', phone: ' +998901112233 ', createdAt: '2000-01-01T00:00:00.000Z' });
      const { result, patch } = await t.cmd<Staff>(() => admin.put('/api/staff/u_t_newnurse', body), 200);
      expect(result).toEqual({
        id: 'u_t_newnurse',
        fullName: 'Testova Malika Akramovna',
        role: 'nurse',
        login: 'NewNurse',
        phone: '+998901112233',
        active: true,
        createdAt: expect.any(String),
      });
      expect(Date.now() - Date.parse(result.createdAt)).toBeLessThan(60_000);
      expect(upsertedRow(patch, 'staff', 'u_t_newnurse')).toEqual(result);
      expect(findKeys({ result, patch }, ['password', 'passwordHash'])).toEqual([]);
      // logs in with the password (the login is case-insensitive)
      const login = await ok(t.anon.post('/api/auth/login', { login: 'newnurse', password: 'pass1' }), 200);
      expect(login.staff).toEqual(result);
    });

    it('an update without a password keeps the password and createdAt; an empty password too', async () => {
      const before = await staffRow('u_t_newnurse');
      const { result } = await t.cmd<Staff>(() => admin.put('/api/staff/u_t_newnurse', { ...before, cabinet: '12', createdAt: '1999-01-01T00:00:00.000Z' }), 200);
      expect(result).toEqual({ ...before, cabinet: '12' });
      await ok(t.anon.post('/api/auth/login', { login: 'newnurse', password: 'pass1' }), 200);
      await ok(admin.put('/api/staff/u_t_newnurse', { ...before, cabinet: '12', password: '' }), 200);
      await ok(t.anon.post('/api/auth/login', { login: 'newnurse', password: 'pass1' }), 200);
    });

    it('a new password replaces the old one and ends the old sessions of that staff member (demo nurse)', async () => {
      const nurse = await staffRow('u_nurse3');
      const oldToken = await t.login(nurse.login);
      await ok(t.api(oldToken).get('/api/auth/me'), 200);
      await ok(admin.put('/api/staff/u_nurse3', { ...nurse, password: 'yangi-parol' }), 200);
      const fresh = await ok(t.anon.post('/api/auth/login', { login: nurse.login, password: 'yangi-parol' }), 200);
      expectError(await t.anon.post('/api/auth/login', { login: nurse.login, password: PASSWORD }), 401, 'wrong_login');
      // Tuzatilgan xato (avval): parol tiklangandan keyin ham eski token 24 soatgacha ishlayverardi
      expectError(await t.api(oldToken).get('/api/auth/me'), 401, 'unauthorized');
      await ok(t.api(fresh.token).get('/api/auth/me'), 200);
    });

    it('saving without a password does not end anyone\'s session', async () => {
      const nurse = await staffRow('u_nurse2');
      const token = await t.login(nurse.login);
      await ok(admin.put('/api/staff/u_nurse2', { ...nurse, cabinet: '5' }), 200);
      await ok(t.api(token).get('/api/auth/me'), 200);
    });

    it('a specialty from the list: its name is copied over the sent one; 404 for an unknown specialty', async () => {
      const body = staffBody('tdoc', { role: 'doctor', specialtyId: 'sp_gastro', specialty: LT('eski', 'старое'), consultPrice: 120_000, cabinet: '7' });
      const { result } = await t.cmd<Staff>(() => admin.put('/api/staff/u_t_tdoc', body), 200);
      expect(result).toMatchObject({ role: 'doctor', specialtyId: 'sp_gastro', specialty: LT('Gastroenterolog', 'Гастроэнтеролог'), consultPrice: 120_000, cabinet: '7' });
      await t.rejects(() => admin.put('/api/staff/u_t_tdoc2', staffBody('tdoc2', { role: 'doctor', specialtyId: 'sp_nope' })), 404, 'not_found');
    });

    it('sharePercent is kept; referralPercents are cleaned (clamped to 0..100, null entries dropped)', async () => {
      const cur = await staffRow('u_t_tdoc');
      const { result } = await t.cmd<Staff>(() => admin.put('/api/staff/u_t_tdoc', { ...cur, sharePercent: 30, referralPercents: { lab: 150, uzi: null, physio: -3 } }), 200);
      expect(result.sharePercent).toBe(30);
      expect(result.referralPercents).toEqual({ lab: 100, physio: 0 });
      const cleared = await t.cmd<Staff>(() => admin.put('/api/staff/u_t_tdoc', { ...cur, referralPercents: { lab: null } }), 200);
      expect(cleared.result.referralPercents).toBeUndefined();
      expect(cleared.result.sharePercent).toBeUndefined();
    });

    it('409 login_taken: the login of another staff member (case-insensitive, trimmed); own login is fine', async () => {
      await t.rejects(() => admin.put('/api/staff/u_t_dup', staffBody('dup', { login: ' TERAPEVT ' })), 409, 'login_taken');
      const doc = await staffRow('u_doc1');
      await t.cmd(() => admin.put('/api/staff/u_doc1', { ...doc, login: doc.login.toUpperCase() }), 200);
    });

    it('400 weak_password: a new staff member without a password or with a short one; a short new password', async () => {
      await t.rejects(() => admin.put('/api/staff/u_t_weak', staffBody('weak', { password: undefined })), 400, 'weak_password');
      await t.rejects(() => admin.put('/api/staff/u_t_weak', staffBody('weak', { password: '' })), 400, 'weak_password');
      await t.rejects(() => admin.put('/api/staff/u_t_weak', staffBody('weak', { password: '123' })), 400, 'weak_password');
      const nurse = await staffRow('u_nurse4');
      await t.rejects(() => admin.put('/api/staff/u_nurse4', { ...nurse, password: 'abc' }), 400, 'weak_password');
    });

    it('403 self_action: the admin cannot deactivate himself or drop his own admin role (other fields are fine)', async () => {
      const me = await staffRow('u_admin');
      await t.rejects(() => admin.put('/api/staff/u_admin', { ...me, active: false }), 403, 'self_action');
      await t.rejects(() => admin.put('/api/staff/u_admin', { ...me, role: 'doctor' }), 403, 'self_action');
      await t.cmd(() => admin.put('/api/staff/u_admin', { ...me, phone: '+998 90 000 00 01' }), 200);
    });

    it('a deactivated staff member cannot log in and their token stops working — even after reactivation', async () => {
      const token = await t.login('newnurse', 'pass1');
      const s = await staffRow('u_t_newnurse');
      const { result } = await t.cmd<Staff>(() => admin.put('/api/staff/u_t_newnurse', { ...s, active: false }), 200);
      expect(result.active).toBe(false);
      expectError(await t.anon.post('/api/auth/login', { login: 'newnurse', password: 'pass1' }), 401, 'wrong_login');
      expectError(await t.api(token).get('/api/auth/me'), 401, 'unauthorized');
      // Tuzatilgan xato (avval): qayta faollashtirilsa, eski token yana ishlay boshlardi
      await ok(admin.put('/api/staff/u_t_newnurse', { ...s, active: true }), 200);
      expectError(await t.api(token).get('/api/auth/me'), 401, 'unauthorized');
      await ok(t.anon.post('/api/auth/login', { login: 'newnurse', password: 'pass1' }), 200);
    });

    it('400 invalid_input for a bad body, a mismatched or malformed id', async () => {
      const put = (extra: object) => admin.put('/api/staff/u_t_bad', { ...staffBody('bad'), ...extra });
      await t.rejects(() => put({ id: 'u_t_other' }), 400, 'invalid_input', /^id$/);
      await t.rejects(() => put({ role: 'chief' }), 400, 'invalid_input', /role/);
      await t.rejects(() => put({ sharePercent: 150 }), 400, 'invalid_input', /sharePercent/);
      await t.rejects(() => put({ consultPrice: -1 }), 400, 'invalid_input', /consultPrice/);
      await t.rejects(() => put({ login: '' }), 400, 'invalid_input', /login/);
      await t.rejects(() => put({ fullName: '' }), 400, 'invalid_input', /fullName/);
      await t.rejects(() => put({ active: 'yes' }), 400, 'invalid_input', /active/);
      await t.rejects(() => put({ phone: undefined }), 400, 'invalid_input', /phone/);
      await t.rejects(() => put({ referralPercents: { lab: '10' } }), 400, 'invalid_input', /referralPercents/);
      await t.rejects(() => put({ specialty: { uz: 'X' } }), 400, 'invalid_input', /specialty\.ru/);
      await t.rejects(() => admin.put('/api/staff/bad%20id', staffBody('bad', { id: 'bad id' })), 400, 'invalid_input');
    });

    it('403 reception, doctor, nurse; 401 without a token', async () => {
      const body = staffBody('forbidden');
      await t.forbidden(['u_rec1', 'u_doc1', 'u_nurse1'], (api) => api.put('/api/staff/u_t_forbidden', body));
      await t.unauthorized((api) => api.put('/api/staff/u_t_forbidden', body));
    });

    // Tuzatilgan xato (avval): `consultPrice` accepts any number, the column is integer -> 500.
    it('a fractional consultPrice is rejected with 400 or rounded', async () => {
      expectHandled(await admin.put('/api/staff/u_t_frac', staffBody('frac', { role: 'doctor', consultPrice: 150_000.5 })));
    });
  });

  describe('PUT /api/staff/:id/share-percent', () => {
    it('sets the percent (clamped to 0..100); null returns to the default; no value when unset changes nothing', async () => {
      const share = async (percent: unknown) => {
        const { result, patch } = await t.cmd(() => admin.put('/api/staff/u_doc2/share-percent', { percent }), 200);
        expect(result).toBeNull();
        return upsertedRow<Staff>(patch, 'staff', 'u_doc2').sharePercent;
      };
      expect(await share(35)).toBe(35);
      expect(await share(150)).toBe(100);
      expect(await share(-5)).toBe(0);
      expect(await share(null)).toBeUndefined();
      await t.noop(() => admin.put('/api/staff/u_doc2/share-percent', {}));
    });

    it('404 unknown staff; 400 invalid_input for a bad percent; 403; 401', async () => {
      await t.rejects(() => admin.put('/api/staff/u_nope/share-percent', { percent: 10 }), 404, 'not_found');
      await t.rejects(() => admin.put('/api/staff/u_doc2/share-percent', { percent: 'abc' }), 400, 'invalid_input', /percent/);
      await t.forbidden(['u_rec1', 'u_doc2'], (api) => api.put('/api/staff/u_doc2/share-percent', { percent: 99 }));
      await t.unauthorized((api) => api.put('/api/staff/u_doc2/share-percent', { percent: 99 }));
    });
  });

  describe('PUT /api/staff/:id/referral-percents', () => {
    it('sets per-category percents (clamped, null entries dropped); null removes them; {} when unset changes nothing', async () => {
      const set = async (percents: unknown) => {
        const { result, patch } = await t.cmd(() => admin.put('/api/staff/u_doc2/referral-percents', { percents }), 200);
        expect(result).toBeNull();
        return upsertedRow<Staff>(patch, 'staff', 'u_doc2').referralPercents;
      };
      expect(await set({ lab: 15, uzi: 120, physio: null })).toEqual({ lab: 15, uzi: 100 });
      expect(await set(null)).toBeUndefined();
      await t.noop(() => admin.put('/api/staff/u_doc2/referral-percents', { percents: {} }));
    });

    it('404 unknown staff; 400 invalid_input for bad percents; 403; 401', async () => {
      await t.rejects(() => admin.put('/api/staff/u_nope/referral-percents', { percents: { lab: 10 } }), 404, 'not_found');
      await t.rejects(() => admin.put('/api/staff/u_doc2/referral-percents', { percents: { lab: 'x' } }), 400, 'invalid_input', /percents/);
      await t.rejects(() => admin.put('/api/staff/u_doc2/referral-percents', { percents: [10] }), 400, 'invalid_input', /percents/);
      await t.forbidden(['u_rec1', 'u_doc2'], (api) => api.put('/api/staff/u_doc2/referral-percents', { percents: null }));
      await t.unauthorized((api) => api.put('/api/staff/u_doc2/referral-percents', { percents: null }));
    });
  });

  // ─────────────────────────── settings ───────────────────────────

  describe('PATCH /api/settings', () => {
    it('updates the given fields; patch.settings is the whole settings object', async () => {
      const before = (await t.db()).settings;
      const { result, patch } = await t.cmd(() => admin.patch('/api/settings', { patch: { phone: '+998 95 000 00 00', freeFollowUpDays: 7 } }), 200);
      expect(result).toBeNull();
      expect(patch.settings).toEqual({ ...before, phone: '+998 95 000 00 00', freeFollowUpDays: 7 });
      expect((await t.db()).settings).toEqual(patch.settings);
    });

    it('"unset" removes an optional field', async () => {
      await ok(admin.patch('/api/settings', { patch: { maxDiscountPercent: 25 } }), 200);
      const { patch } = await t.cmd(() => admin.patch('/api/settings', { patch: {}, unset: ['maxDiscountPercent'] }), 200);
      expect(patch.settings).toBeDefined();
      expect(patch.settings).not.toHaveProperty('maxDiscountPercent');
    });

    it('referralPercents are cleaned (clamped, null entries dropped); all-null removes the field', async () => {
      const { patch } = await t.cmd(() => admin.patch('/api/settings', { patch: { referralPercents: { lab: 150, uzi: -5, ifa: null, physio: 12.5 } } }), 200);
      expect(patch.settings!.referralPercents).toEqual({ lab: 100, uzi: 0, physio: 12.5 });
      const cleared = await t.cmd(() => admin.patch('/api/settings', { patch: { referralPercents: { lab: null } } }), 200);
      expect(cleared.patch.settings).not.toHaveProperty('referralPercents');
    });

    it('maxDiscountPercent is the cashier limit: 30% is accepted after raising it, 35% is not', async () => {
      await t.cmd(() => admin.patch('/api/settings', { patch: { maxDiscountPercent: 30 } }), 200);
      const p = await createPatient(rec);
      const [a, b] = await createOrders(rec, p.id, [{ serviceId: 'lab_oak' }, { serviceId: 'lab_oak' }]);
      const discounted = (orderId: string, amount: number) => ({ patientId: p.id, visitIds: [], orderIds: [orderId], checkout: { method: 'cash', discount: { amount, reason: 'Imtiyoz' } } });
      const { result } = await t.cmd<Payment>(() => rec.post('/api/payments', discounted(a.id, 18_000)), 201);
      expect(result).toMatchObject({ amount: 42_000, subtotal: 60_000 });
      await t.rejects(() => rec.post('/api/payments', discounted(b.id, 21_000)), 400, 'payment_invalid', 'discount_limit');
      await ok(admin.patch('/api/settings', { patch: {}, unset: ['maxDiscountPercent'] }), 200);
    });

    it('400 invalid_input: unset of a required field, bad values', async () => {
      const bad = (body: object, detail: RegExp) => t.rejects(() => admin.patch('/api/settings', body), 400, 'invalid_input', detail);
      await bad({ patch: {}, unset: ['name'] }, /unset/);
      await bad({ patch: { name: '' } }, /name/);
      await bad({ patch: { freeFollowUpDays: 1.5 } }, /freeFollowUpDays/);
      await bad({ patch: { freeFollowUpDays: 400 } }, /freeFollowUpDays/);
      await bad({ patch: { defaultSharePercent: 101 } }, /defaultSharePercent/);
      await bad({ patch: { maxDiscountPercent: -1 } }, /maxDiscountPercent/);
      await bad({ patch: { referralPercents: { lab: 'x' } } }, /referralPercents/);
      await bad({ patch: { massageMinutes: [{ units: 1 }] } }, /minutes/);
      await bad({ patch: { defaultConsultPrice: '150000' } }, /defaultConsultPrice/);
    });

    it('403 reception, doctor; 401 without a token', async () => {
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.patch('/api/settings', { patch: { phone: '1' } }));
      await t.unauthorized((api) => api.patch('/api/settings', { patch: { phone: '1' } }));
    });

    // Tuzatilgan xato (avval): `SettingsPatchBody.patch` has only @ValidateNested() — without `patch` the request reaches `plain(undefined)`
    // (JSON.parse of undefined) -> 500 internal instead of 400 invalid_input.
    it('a body without "patch" -> 400 invalid_input', async () => {
      expectError(await admin.patch('/api/settings', { unset: ['maxDiscountPercent'] }), 400, 'invalid_input');
    });
  });

  // ─────────────────────────── specialties ───────────────────────────

  describe('PUT /api/specialties/:id', () => {
    const specialty = (id: string, extra: Partial<Specialty> = {}): Specialty => ({ id, name: LT('Allergolog', 'Аллерголог'), roles: ['doctor'], active: true, ...extra });

    it('adds a specialty', async () => {
      const { result, patch } = await t.cmd<Specialty>(() => admin.put('/api/specialties/sp_t_new', specialty('sp_t_new')), 200);
      expect(result).toEqual(specialty('sp_t_new'));
      expect(upsertedRow(patch, 'specialties', 'sp_t_new')).toEqual(specialty('sp_t_new'));
    });

    it('a rename updates the specialty name of every linked staff member in the same patch', async () => {
      const db = await t.db();
      const sp = db.specialties.find((s) => s.id === 'sp_terapevt')!;
      const linked = db.staff.filter((s) => s.specialtyId === 'sp_terapevt').map((s) => s.id);
      expect(linked).toContain('u_doc1');
      const name = LT('Terapevt (umumiy)', 'Терапевт (общий)');
      const { patch } = await t.cmd(() => admin.put('/api/specialties/sp_terapevt', { ...sp, name }), 200);
      expect(upsertedRow(patch, 'specialties', 'sp_terapevt')).toEqual({ ...sp, name });
      for (const row of upserted<Staff>(patch, 'staff', linked)) expect(row.specialty).toEqual(name);
    });

    it('400 invalid_input: mismatched id, bad roles or name; 403; 401', async () => {
      await t.rejects(() => admin.put('/api/specialties/sp_t_x', specialty('sp_t_y')), 400, 'invalid_input', /^id$/);
      await t.rejects(() => admin.put('/api/specialties/sp_t_x', { ...specialty('sp_t_x'), roles: ['chief'] }), 400, 'invalid_input', /roles/);
      await t.rejects(() => admin.put('/api/specialties/sp_t_x', { ...specialty('sp_t_x'), name: { uz: 1, ru: 'x' } }), 400, 'invalid_input', /name\.uz/);
      await t.rejects(() => admin.put('/api/specialties/sp_t_x', { ...specialty('sp_t_x'), active: undefined }), 400, 'invalid_input', /active/);
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.put('/api/specialties/sp_t_x', specialty('sp_t_x')));
      await t.unauthorized((api) => api.put('/api/specialties/sp_t_x', specialty('sp_t_x')));
    });

    it('a body without "name" -> 400 invalid_input', async () => {
      expectError(await admin.put('/api/specialties/sp_t_noname', { id: 'sp_t_noname', roles: ['doctor'], active: true }), 400, 'invalid_input');
    });
  });

  describe('DELETE /api/specialties/:id', () => {
    it('removes a specialty that no staff member has', async () => {
      await ok(admin.put('/api/specialties/sp_t_del', { id: 'sp_t_del', name: LT('Vaqtinchalik', 'Временная'), roles: ['doctor'], active: false }), 200);
      const { result, patch } = await t.cmd(() => admin.delete('/api/specialties/sp_t_del'), 200);
      expect(result).toBeNull();
      expect(patch.remove).toEqual({ specialties: ['sp_t_del'] });
    });

    it('409 specialty_in_use when a staff member has it', async () => {
      await t.rejects(() => admin.delete('/api/specialties/sp_terapevt'), 409, 'specialty_in_use');
    });

    it('a missing id changes nothing; 400 malformed id; 403; 401', async () => {
      await t.noop(() => admin.delete('/api/specialties/sp_nope'));
      await t.rejects(() => admin.delete('/api/specialties/bad%20id'), 400, 'invalid_input');
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.delete('/api/specialties/sp_t_new'));
      await t.unauthorized((api) => api.delete('/api/specialties/sp_t_new'));
    });
  });

  // ─────────────────────────── service categories ───────────────────────────

  describe('PUT /api/categories/:id', () => {
    const category = (id: string, extra: Partial<ServiceCategoryDef> = {}): ServiceCategoryDef => ({
      id,
      name: LT('Kosmetologiya', 'Косметология'),
      executor: 'nurse',
      course: true,
      active: true,
      sort: 5,
      ...extra,
    });

    it('adds a category that services can use', async () => {
      const { result, patch } = await t.cmd<ServiceCategoryDef>(() => admin.put('/api/categories/cat_t_new', category('cat_t_new')), 200);
      expect(result).toEqual(category('cat_t_new'));
      expect(upsertedRow(patch, 'categories', 'cat_t_new')).toEqual(category('cat_t_new'));
      await t.cmd(() => admin.put('/api/catalog/services/svc_t_cosm', service('svc_t_cosm', { category: 'cat_t_new' })), 200);
    });

    it('400 invalid_input for a built-in category id', async () => {
      await t.rejects(() => admin.put('/api/categories/lab', category('lab')), 400, 'invalid_input', 'builtin: lab');
      await t.rejects(() => admin.put('/api/categories/massage', category('massage')), 400, 'invalid_input', 'builtin: massage');
    });

    it('400 invalid_input: mismatched id, bad fields; 403; 401', async () => {
      await t.rejects(() => admin.put('/api/categories/cat_t_x', category('cat_t_y')), 400, 'invalid_input', /^id$/);
      await t.rejects(() => admin.put('/api/categories/cat_t_x', category('cat_t_x', { executor: 'chief' as never })), 400, 'invalid_input', /executor/);
      await t.rejects(() => admin.put('/api/categories/cat_t_x', { ...category('cat_t_x'), course: 'yes' }), 400, 'invalid_input', /course/);
      await t.rejects(() => admin.put('/api/categories/cat_t_x', { ...category('cat_t_x'), sort: undefined }), 400, 'invalid_input', /sort/);
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.put('/api/categories/cat_t_x', category('cat_t_x')));
      await t.unauthorized((api) => api.put('/api/categories/cat_t_x', category('cat_t_x')));
    });

    it('a body without "name" -> 400 invalid_input', async () => {
      expectError(await admin.put('/api/categories/cat_t_noname', { id: 'cat_t_noname', executor: 'nurse', course: false, active: true, sort: 1 }), 400, 'invalid_input');
    });
  });

  describe('DELETE /api/categories/:id', () => {
    const category = (id: string): ServiceCategoryDef => ({ id, name: LT('Toifa', 'Категория'), executor: 'nurse', course: false, active: true, sort: 9 });

    it('removes an unused category', async () => {
      await ok(admin.put('/api/categories/cat_t_del', category('cat_t_del')), 200);
      const { result, patch } = await t.cmd(() => admin.delete('/api/categories/cat_t_del'), 200);
      expect(result).toBeNull();
      expect(patch.remove).toEqual({ categories: ['cat_t_del'] });
    });

    it('409 category_has_services while a service uses it', async () => {
      await t.rejects(() => admin.delete('/api/categories/cat_t_new'), 409, 'category_has_services');
    });

    it('409 category_has_orders: its service moved to another category, the orders stay', async () => {
      await ok(admin.put('/api/categories/cat_t_ord', category('cat_t_ord')), 200);
      await ok(admin.put('/api/catalog/services/svc_t_ord', service('svc_t_ord', { category: 'cat_t_ord' })), 200);
      const p = await createPatient(rec);
      const [order] = await createOrders(rec, p.id, [{ serviceId: 'svc_t_ord' }]);
      expect(order.category).toBe('cat_t_ord');
      await ok(admin.put('/api/catalog/services/svc_t_ord', service('svc_t_ord', { category: 'cat_nurse' })), 200);
      await t.rejects(() => admin.delete('/api/categories/cat_t_ord'), 409, 'category_has_orders');
    });

    it('a missing id changes nothing; 400 malformed id; 403; 401', async () => {
      await t.noop(() => admin.delete('/api/categories/cat_nope'));
      await t.rejects(() => admin.delete('/api/categories/bad%20id'), 400, 'invalid_input');
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.delete('/api/categories/cat_nurse'));
      await t.unauthorized((api) => api.delete('/api/categories/cat_nurse'));
    });
  });

  // ─────────────────────────── demo reset (last: it replaces the data) ───────────────────────────

  describe('POST /api/demo/reset', () => {
    it('403 reception, doctor; 401 without a token', async () => {
      await t.forbidden(['u_rec1', 'u_doc1'], (api) => api.post('/api/demo/reset'));
      await t.unauthorized((api) => api.post('/api/demo/reset'));
    });

    it('403 demo_disabled when DEMO is off', async () => {
      const saved = process.env.DEMO;
      process.env.DEMO = '0';
      try {
        await t.rejects(() => admin.post('/api/demo/reset'), 403, 'demo_disabled');
      } finally {
        process.env.DEMO = saved;
      }
    });

    it('admin: the demo data is created anew (rev + 1); demo passwords are back; tokens keep working', async () => {
      const before = await t.rev();
      expect(await ok(admin.post('/api/demo/reset'), 200)).toEqual({ rev: before + 1 });
      expect(await t.rev()).toBe(before + 1);
      const db = await t.db();
      expect(db.staff.some((s) => s.id === 'u_t_newnurse')).toBe(false);
      expect(db.services.some((s) => s.id === 'svc_t1')).toBe(false);
      expect(db.specialties.find((s) => s.id === 'sp_terapevt')?.name).toEqual(LT('Terapevt', 'Терапевт'));
      const nurse = db.staff.find((s) => s.id === 'u_nurse3')!;
      await ok(t.anon.post('/api/auth/login', { login: nurse.login, password: PASSWORD }), 200);
    });
  });
});
