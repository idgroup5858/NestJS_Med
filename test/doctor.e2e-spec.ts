import type { Prescription, Room, Stay, Visit } from '../src/domain/types';
import {
  admit,
  admitBody,
  companionRoom,
  createPatient,
  createTestApp,
  createVisit,
  DIAGNOSIS,
  expectError,
  emptyRoom,
  freeBed,
  occupiedBed,
  ok,
  paidVisit,
  standardRoom,
  todayISO,
  upsertedRow,
  type Api,
  type TestApp,
} from './helpers';

/** Doctor (and admin): visits, inpatient stays, prescriptions. */
describe('doctor', () => {
  let t: TestApp;
  let rec: Api;
  let admin: Api;
  let doc1: Api;
  let doc2: Api;

  beforeAll(async () => {
    t = await createTestApp();
    rec = await t.as('u_rec1');
    admin = await t.as('u_admin');
    doc1 = await t.as('u_doc1');
    doc2 = await t.as('u_doc2');
  });

  afterAll(async () => {
    await t?.close();
  });

  /** New patient admitted by [doctor] to a free standard bed. */
  async function newStay(doctor: Api = doc1): Promise<Stay> {
    const p = await createPatient(rec);
    const { roomId, bed } = freeBed(await t.db(), standardRoom);
    return admit(doctor, p.id, roomId, bed);
  }

  async function newRx(doctor: Api, extra: Partial<Prescription> & { patientId: string }): Promise<Prescription> {
    const body = { drug: 'Seftriakson', dose: '1 g', route: 'im', times: ['08:00', '20:00'], startDate: todayISO(), days: 5, ...extra };
    return (await ok(doctor.post('/api/prescriptions', body), 201)).result as Prescription;
  }

  // ─────────────────────────── visits ───────────────────────────

  describe('POST /api/visits/:id/start', () => {
    it('starts own paid visit: in_progress + startedAt; patch has the visit', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      const { result, patch } = await t.cmd<Visit>(() => doc1.post(`/api/visits/${visit.id}/start`), 201);
      expect(result).toMatchObject({ id: visit.id, status: 'in_progress', payment: 'paid', startedAt: expect.any(String) });
      expect(upsertedRow(patch, 'visits', visit.id)).toEqual(result);
    });

    it('starting a visit that is already in progress changes nothing', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      const started = (await ok(doc1.post(`/api/visits/${visit.id}/start`), 201)).result as Visit;
      const { result } = await t.noop<Visit>(() => doc1.post(`/api/visits/${visit.id}/start`));
      expect(result.startedAt).toBe(started.startedAt);
    });

    it('a free follow-up visit can be started', async () => {
      const { patient } = await paidVisit(rec, 'u_doc1');
      const free = await createVisit(rec, patient.id, 'u_doc1');
      const { result } = await t.cmd<Visit>(() => doc1.post(`/api/visits/${free.id}/start`), 201);
      expect(result).toMatchObject({ status: 'in_progress', payment: 'free' });
    });

    it("403 not_owner for another doctor's visit", async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => doc2.post(`/api/visits/${visit.id}/start`), 403, 'not_owner');
    });

    it('409 visit_unpaid for an unpaid visit', async () => {
      const p = await createPatient(rec);
      const v = await createVisit(rec, p.id, 'u_doc1');
      await t.rejects(() => doc1.post(`/api/visits/${v.id}/start`), 409, 'visit_unpaid');
    });

    it('409 visit_cancelled for a cancelled visit', async () => {
      const p = await createPatient(rec);
      const v = await createVisit(rec, p.id, 'u_doc1');
      await ok(rec.post(`/api/visits/${v.id}/cancel`), 201);
      await t.rejects(() => doc1.post(`/api/visits/${v.id}/start`), 409, 'visit_cancelled');
    });

    it("admin may start any doctor's visit", async () => {
      const { visit } = await paidVisit(rec, 'u_doc3');
      const { result } = await t.cmd<Visit>(() => admin.post(`/api/visits/${visit.id}/start`), 201);
      expect(result).toMatchObject({ status: 'in_progress', doctorId: 'u_doc3' });
    });

    it('404 unknown visit; 400 malformed id; 403 reception, nurse, lab; 401 without a token', async () => {
      await t.rejects(() => doc1.post('/api/visits/v_nope/start'), 404, 'not_found');
      await t.rejects(() => doc1.post('/api/visits/v%20nope/start'), 400, 'invalid_input');
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.forbidden(['u_rec1', 'u_nurse1', 'u_lab'], (api) => api.post(`/api/visits/${visit.id}/start`));
      await t.unauthorized((api) => api.post(`/api/visits/${visit.id}/start`));
    });
  });

  describe('PATCH /api/visits/:id', () => {
    const exam = {
      complaints: "Bosh og'rig'i",
      anamnesis: '2 kundan beri',
      examination: 'Qoniqarli',
      vitals: { bp: '130/85', pulse: 76, temp: 36.7, spo2: 98 },
      diagnoses: [{ code: 'I10', text: 'Gipertoniya', kind: 'main' }],
      recommendations: 'Parhez',
      nextVisitDate: '2027-01-10',
    };

    it('saves the examination (status unchanged); patch has the visit', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await ok(doc1.post(`/api/visits/${visit.id}/start`), 201);
      const { result, patch } = await t.cmd<Visit>(() => doc1.patch(`/api/visits/${visit.id}`, { patch: exam }), 200);
      expect(result).toMatchObject({ ...exam, status: 'in_progress' });
      expect(upsertedRow(patch, 'visits', visit.id)).toEqual(result);
    });

    it('"unset" clears optional fields', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await ok(doc1.patch(`/api/visits/${visit.id}`, { patch: exam }), 200);
      const { result, patch } = await t.cmd<Visit>(
        () => doc1.patch(`/api/visits/${visit.id}`, { patch: { recommendations: 'Yangi' }, unset: ['complaints', 'vitals', 'nextVisitDate'] }),
        200,
      );
      expect(result.complaints).toBeUndefined();
      expect(result.vitals).toBeUndefined();
      expect(result.nextVisitDate).toBeUndefined();
      expect(result).toMatchObject({ anamnesis: exam.anamnesis, recommendations: 'Yangi', diagnoses: exam.diagnoses });
      const row = upsertedRow<Visit>(patch, 'visits', visit.id);
      expect(row).not.toHaveProperty('complaints');
      expect(row).not.toHaveProperty('vitals');
    });

    it('"unset" of the required diagnoses list is rejected (400 invalid_input)', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => doc1.patch(`/api/visits/${visit.id}`, { patch: {}, unset: ['diagnoses'] }), 400, 'invalid_input', /unset/);
    });

    it('403 not_owner, 409 visit_unpaid, 409 visit_cancelled', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => doc2.patch(`/api/visits/${visit.id}`, { patch: { complaints: 'x' } }), 403, 'not_owner');
      const p = await createPatient(rec);
      const unpaid = await createVisit(rec, p.id, 'u_doc1');
      await t.rejects(() => doc1.patch(`/api/visits/${unpaid.id}`, { patch: { complaints: 'x' } }), 409, 'visit_unpaid');
      await ok(rec.post(`/api/visits/${unpaid.id}/cancel`), 201);
      await t.rejects(() => doc1.patch(`/api/visits/${unpaid.id}`, { patch: { complaints: 'x' } }), 409, 'visit_cancelled');
    });

    it('400 invalid_input for bad values', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => doc1.patch(`/api/visits/${visit.id}`, { patch: { vitals: { pulse: -1 } } }), 400, 'invalid_input', /pulse/);
      await t.rejects(() => doc1.patch(`/api/visits/${visit.id}`, { patch: { nextVisitDate: '10.01.2027' } }), 400, 'invalid_input', /nextVisitDate/);
      await t.rejects(() => doc1.patch(`/api/visits/${visit.id}`, { patch: { diagnoses: [{ text: 'x', kind: 'other' }] } }), 400, 'invalid_input', /kind/);
      await t.rejects(() => doc1.patch(`/api/visits/${visit.id}`, { patch: { complaints: 5 } }), 400, 'invalid_input', /complaints/);
    });

    it('403 reception, nurse; 401 without a token', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.patch(`/api/visits/${visit.id}`, { patch: { complaints: 'x' } }));
      await t.unauthorized((api) => api.patch(`/api/visits/${visit.id}`, { patch: { complaints: 'x' } }));
    });

    // Tuzatilgan xato (avval): `VisitPatchBody.patch` has only @ValidateNested() — without `patch` the request reaches `plain(undefined)`
    // and fails with 500 internal instead of 400 invalid_input.
    it('a body without "patch" -> 400 invalid_input', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      expectError(await doc1.patch(`/api/visits/${visit.id}`, {}), 400, 'invalid_input');
    });
  });

  describe('POST /api/visits/:id/finish', () => {
    it('finishes the visit with the final data: done + startedAt + finishedAt; patch has the visit', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      const { result, patch } = await t.cmd<Visit>(
        () => doc1.post(`/api/visits/${visit.id}/finish`, { patch: { diagnoses: DIAGNOSIS, recommendations: 'Dam olish' } }),
        201,
      );
      expect(result).toMatchObject({ status: 'done', diagnoses: DIAGNOSIS, recommendations: 'Dam olish', startedAt: expect.any(String), finishedAt: expect.any(String) });
      expect(upsertedRow(patch, 'visits', visit.id)).toEqual(result);
    });

    it('keeps the original start time of a started visit', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      const started = (await ok(doc1.post(`/api/visits/${visit.id}/start`), 201)).result as Visit;
      const { result } = await t.cmd<Visit>(() => doc1.post(`/api/visits/${visit.id}/finish`, { patch: {}, unset: ['complaints'] }), 201);
      expect(result.startedAt).toBe(started.startedAt);
      expect(result.status).toBe('done');
    });

    it('403 not_owner, 409 visit_unpaid, 409 visit_cancelled', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => doc2.post(`/api/visits/${visit.id}/finish`, { patch: {} }), 403, 'not_owner');
      const p = await createPatient(rec);
      const unpaid = await createVisit(rec, p.id, 'u_doc1');
      await t.rejects(() => doc1.post(`/api/visits/${unpaid.id}/finish`, { patch: {} }), 409, 'visit_unpaid');
      await ok(rec.post(`/api/visits/${unpaid.id}/cancel`), 201);
      await t.rejects(() => doc1.post(`/api/visits/${unpaid.id}/finish`, { patch: {} }), 409, 'visit_cancelled');
    });

    it('404; 400 invalid_input for bad values; 403 reception; 401', async () => {
      await t.rejects(() => doc1.post('/api/visits/v_nope/finish', { patch: {} }), 404, 'not_found');
      const { visit } = await paidVisit(rec, 'u_doc1');
      await t.rejects(() => doc1.post(`/api/visits/${visit.id}/finish`, { patch: { diagnoses: 'I10' } }), 400, 'invalid_input', /diagnoses/);
      await t.rejects(() => doc1.post(`/api/visits/${visit.id}/finish`, { patch: {}, unset: ['status'] }), 400, 'invalid_input', /unset/);
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.post(`/api/visits/${visit.id}/finish`, { patch: {} }));
      await t.unauthorized((api) => api.post(`/api/visits/${visit.id}/finish`, { patch: {} }));
    });

    // Tuzatilgan xato (avval): same as PATCH — finishing with an empty body is a 500.
    it('an empty body -> 400 invalid_input', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      expectError(await doc1.post(`/api/visits/${visit.id}/finish`, {}), 400, 'invalid_input');
    });
  });

  // ─────────────────────────── inpatient stays ───────────────────────────

  describe('POST /api/stays (admit)', () => {
    it('admits: attending doctor from the token, bed segment with the room rate, history number; visit gets stayId', async () => {
      const { patient, visit } = await paidVisit(rec, 'u_doc1');
      const db = await t.db();
      const { roomId, bed, type } = freeBed(db, standardRoom);
      const counter = db.counters.stay;
      const { result, patch } = await t.cmd<Stay>(
        () => doc1.post('/api/stays', admitBody(patient.id, roomId, bed, { visitId: visit.id, emergency: true, transport: 'wheelchair', withCompanion: true })),
        201,
      );
      expect(result).toMatchObject({
        patientId: patient.id,
        doctorId: 'u_doc1',
        visitId: visit.id,
        no: counter + 1,
        status: 'active',
        // the room type has no companion price — companion is ignored
        withCompanion: false,
        dayCare: false,
        emergency: true,
        transport: 'wheelchair',
        settled: false,
        diary: [],
        admissionDiagnosis: admitBody(patient.id, roomId, bed).diagnosis,
      });
      expect(result.beds).toEqual([{ roomId, bed, from: result.admittedAt, rate: type.pricePerDay }]);
      expect(upsertedRow(patch, 'stays', result.id)).toEqual(result);
      expect(upsertedRow<Visit>(patch, 'visits', visit.id).stayId).toBe(result.id);
      expect(patch.counters?.stay).toBe(counter + 1);
    });

    it('with a companion in a VIP room: companion rate', async () => {
      const p = await createPatient(rec);
      const { roomId, bed, type } = freeBed(await t.db(), companionRoom);
      const { result } = await t.cmd<Stay>(() => doc2.post('/api/stays', admitBody(p.id, roomId, bed, { withCompanion: true })), 201);
      expect(result).toMatchObject({ withCompanion: true, doctorId: 'u_doc2' });
      expect(result.beds[0].rate).toBe(type.priceWithCompanion);
    });

    it('day care room: dayCare flag and day care rate', async () => {
      const p = await createPatient(rec);
      const { roomId, bed, type } = freeBed(await t.db(), (_r, rt) => !!rt?.dayCare);
      const { result } = await t.cmd<Stay>(() => doc1.post('/api/stays', admitBody(p.id, roomId, bed)), 201);
      expect(result.dayCare).toBe(true);
      expect(result.beds[0].rate).toBe(type.pricePerDay);
    });

    it('admin may admit (and becomes the attending doctor)', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      const { result } = await t.cmd<Stay>(() => admin.post('/api/stays', admitBody(p.id, roomId, bed)), 201);
      expect(result.doctorId).toBe('u_admin');
    });

    it('409 room_inactive: bed number beyond the capacity, or an inactive room', async () => {
      const p = await createPatient(rec);
      const db = await t.db();
      const single = freeBed(db, (r) => r.capacity === 1);
      await t.rejects(() => doc1.post('/api/stays', admitBody(p.id, single.roomId, 2)), 409, 'room_inactive');
      const { room } = emptyRoom(db, standardRoom);
      await ok(admin.put(`/api/catalog/rooms/${room.id}`, { ...room, active: false }), 200);
      try {
        await t.rejects(() => doc1.post('/api/stays', admitBody(p.id, room.id, 1)), 409, 'room_inactive');
      } finally {
        await ok(admin.put(`/api/catalog/rooms/${room.id}`, room), 200);
      }
    });

    it('409 already_admitted for a patient with an active stay', async () => {
      const stay = await newStay();
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      await t.rejects(() => doc1.post('/api/stays', admitBody(stay.patientId, roomId, bed)), 409, 'already_admitted');
    });

    it('409 bed_taken for the current bed of another active stay', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = occupiedBed(await t.db());
      await t.rejects(() => doc1.post('/api/stays', admitBody(p.id, roomId, bed)), 409, 'bed_taken');
    });

    it('400 wrong_patient when the visit belongs to another patient', async () => {
      const { visit } = await paidVisit(rec, 'u_doc1');
      const other = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      await t.rejects(() => doc1.post('/api/stays', admitBody(other.id, roomId, bed, { visitId: visit.id })), 400, 'wrong_patient');
    });

    it('404 not_found for an unknown room, patient or visit', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      await t.rejects(() => doc1.post('/api/stays', admitBody(p.id, 'r_nope', 1)), 404, 'not_found');
      await t.rejects(() => doc1.post('/api/stays', admitBody('p_nope', roomId, bed)), 404, 'not_found');
      await t.rejects(() => doc1.post('/api/stays', admitBody(p.id, roomId, bed, { visitId: 'v_nope' })), 404, 'not_found');
    });

    it('403 reception, nurse; 401 without a token', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      await t.forbidden(['u_rec1', 'u_nurse1', 'u_physio'], (api) => api.post('/api/stays', admitBody(p.id, roomId, bed)));
      await t.unauthorized((api) => api.post('/api/stays', admitBody(p.id, roomId, bed)));
    });

    it('400 invalid_input for a bad body', async () => {
      const p = await createPatient(rec);
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      const good = admitBody(p.id, roomId, bed);
      await t.rejects(() => doc1.post('/api/stays', { ...good, transport: 'car' }), 400, 'invalid_input', /transport/);
      await t.rejects(() => doc1.post('/api/stays', { ...good, bed: 0 }), 400, 'invalid_input', /bed/);
      await t.rejects(() => doc1.post('/api/stays', { ...good, bed: 1.5 }), 400, 'invalid_input', /bed/);
      const { diagnosis: _d, ...noDiagnosis } = good;
      await t.rejects(() => doc1.post('/api/stays', noDiagnosis), 400, 'invalid_input', /diagnosis/);
      const { withCompanion: _w, ...noCompanion } = good;
      await t.rejects(() => doc1.post('/api/stays', noCompanion), 400, 'invalid_input', /withCompanion/);
    });
  });

  describe('POST /api/stays/:id/move', () => {
    it('moves to another bed: previous segment closed, new segment with the new rate (companion in a VIP room)', async () => {
      const stay = await newStay();
      const to = freeBed(await t.db(), companionRoom);
      const { result, patch } = await t.cmd<Stay>(() => doc1.post(`/api/stays/${stay.id}/move`, { roomId: to.roomId, bed: to.bed, withCompanion: true }), 201);
      expect(result.beds).toHaveLength(2);
      expect(result.beds[0]).toEqual({ ...stay.beds[0], to: result.beds[1].from });
      expect(result.beds[1]).toEqual({ roomId: to.roomId, bed: to.bed, from: expect.any(String), rate: to.type.priceWithCompanion });
      expect(result.withCompanion).toBe(true);
      expect(upsertedRow(patch, 'stays', stay.id)).toEqual(result);

      // back to a standard room: no companion, standard rate
      const std = freeBed(await t.db(), standardRoom);
      const back = await t.cmd<Stay>(() => doc2.post(`/api/stays/${stay.id}/move`, { roomId: std.roomId, bed: std.bed }), 201);
      expect(back.result.withCompanion).toBe(false);
      expect(back.result.beds[2]).toMatchObject({ roomId: std.roomId, rate: std.type.pricePerDay });
      expect(back.result.beds[1].to).toBe(back.result.beds[2].from);
    });

    it('409 stay_closed for a discharged stay', async () => {
      const stay = await newStay();
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      const { roomId, bed } = freeBed(await t.db(), standardRoom);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/move`, { roomId, bed }), 409, 'stay_closed');
    });

    it('409 bed_taken for a bed occupied by another stay; 409 room_inactive for a bed beyond the capacity', async () => {
      const stay = await newStay();
      const db = await t.db();
      const taken = occupiedBed({ ...db, stays: db.stays.filter((s) => s.id !== stay.id) });
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/move`, { roomId: taken.roomId, bed: taken.bed }), 409, 'bed_taken');
      const room = db.rooms.find((r: Room) => r.id === taken.roomId)!;
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/move`, { roomId: room.id, bed: room.capacity + 1 }), 409, 'room_inactive');
    });

    it('404 unknown stay or room; 400 bad body; 403 reception; 401', async () => {
      const stay = await newStay();
      await t.rejects(() => doc1.post('/api/stays/s_nope/move', { roomId: 'r_1', bed: 1 }), 404, 'not_found');
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/move`, { roomId: 'r_nope', bed: 1 }), 404, 'not_found');
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/move`, { roomId: 'r_1', bed: 'two' }), 400, 'invalid_input', /bed/);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/move`, { bed: 1 }), 400, 'invalid_input', /roomId/);
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.post(`/api/stays/${stay.id}/move`, { roomId: 'r_1', bed: 1 }));
      await t.unauthorized((api) => api.post(`/api/stays/${stay.id}/move`, { roomId: 'r_1', bed: 1 }));
    });
  });

  describe.each(['diary', 'exams'] as const)('PATCH / DELETE /api/stays/:id/%s/:noteId', (kind) => {
    const add = async (stayId: string) => {
      const { result } = await t.cmd<Stay>(() => doc1.post(`/api/stays/${stayId}/${kind}`, { text: 'Xato' }), 201);
      return result[kind]!.at(-1)!;
    };

    it('the author edits (date kept, editedAt set) and deletes only that note', async () => {
      const stay = await newStay();
      const first = await add(stay.id);
      const note = await add(stay.id);
      const url = `/api/stays/${stay.id}/${kind}/${note.id}`;
      const edited = await t.cmd<Stay>(() => doc1.patch(url, { text: ' Togri ' }), 200);
      expect(edited.result[kind]).toEqual([first, { ...note, text: 'Togri', editedAt: expect.any(String) }]);
      const removed = await t.cmd<Stay>(() => doc1.delete(url), 200);
      expect(removed.result[kind]).toEqual([first]);
      expect(upsertedRow(removed.patch, 'stays', stay.id)).toEqual(removed.result);
      await t.rejects(() => doc1.delete(url), 404, 'not_found');
    });

    it('403 another doctor, reception, nurse; 400 empty; 409 discharged', async () => {
      const stay = await newStay();
      const note = await add(stay.id);
      const url = `/api/stays/${stay.id}/${kind}/${note.id}`;
      await t.rejects(() => doc2.patch(url, { text: 'x' }), 403, 'not_author');
      await t.rejects(() => doc2.delete(url), 403, 'not_author');
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.delete(url));
      await t.rejects(() => doc1.patch(url, { text: '  ' }), 400, 'invalid_input', /text/);
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'improved' }), 201);
      await t.rejects(() => doc1.patch(url, { text: 'x' }), 409, 'stay_closed');
      await t.rejects(() => doc1.delete(url), 409, 'stay_closed');
    });
  });

  describe('POST /api/stays/:id/exams', () => {
    it('any doctor adds exams; the diary is untouched', async () => {
      const stay = await newStay();
      await ok(doc1.post(`/api/stays/${stay.id}/exams`, { text: 'Birinchi' }), 201);
      const { result, patch } = await t.cmd<Stay>(() => doc2.post(`/api/stays/${stay.id}/exams`, { text: '  EKG, UZI  ' }), 201);
      expect(result.exams).toMatchObject([
        { doctorId: 'u_doc1', text: 'Birinchi' },
        { doctorId: 'u_doc2', text: 'EKG, UZI' },
      ]);
      expect(result.diary).toEqual([]);
      expect(upsertedRow(patch, 'stays', stay.id)).toEqual(result);
    });

    it('400 empty; 403 reception, nurse; 409 discharged', async () => {
      const stay = await newStay();
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/exams`, { text: '  ' }), 400, 'invalid_input', /text/);
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.post(`/api/stays/${stay.id}/exams`, { text: 'x' }));
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'improved' }), 201);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/exams`, { text: 'x' }), 409, 'stay_closed');
    });
  });

  describe('POST /api/stays/:id/diary', () => {
    it('adds a (trimmed) diary entry by the token doctor; patch has the stay', async () => {
      const stay = await newStay();
      const { result, patch } = await t.cmd<Stay>(() => doc2.post(`/api/stays/${stay.id}/diary`, { text: '  Ahvoli qoniqarli  ' }), 201);
      expect(result.diary).toEqual([{ id: expect.any(String), at: expect.any(String), doctorId: 'u_doc2', text: 'Ahvoli qoniqarli' }]);
      expect(upsertedRow(patch, 'stays', stay.id)).toEqual(result);
    });

    it('400 invalid_input for an empty or whitespace-only text', async () => {
      const stay = await newStay();
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/diary`, { text: '    ' }), 400, 'invalid_input', /text/);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/diary`, { text: '' }), 400, 'invalid_input', /text/);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/diary`, {}), 400, 'invalid_input', /text/);
    });

    it('404 unknown stay; 403 reception, nurse; 401', async () => {
      const stay = await newStay();
      await t.rejects(() => doc1.post('/api/stays/s_nope/diary', { text: 'x' }), 404, 'not_found');
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.post(`/api/stays/${stay.id}/diary`, { text: 'x' }));
      await t.unauthorized((api) => api.post(`/api/stays/${stay.id}/diary`, { text: 'x' }));
    });

    describe('discharged stay', () => {
      let closed: Stay;

      it('setup: a discharged stay', async () => {
        closed = await newStay();
        await ok(doc1.post(`/api/stays/${closed.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'improved' }), 201);
      });

      // Tuzatilgan xato (avval): addDiary has no `stay.status !== 'active'` check (move / discharge / prescriptions all have it, the UI
      // allows the diary only for an active stay) — a stale page can still write into a closed history.
      it('a diary entry for a discharged stay -> 409 stay_closed', async () => {
        await t.rejects(() => doc1.post(`/api/stays/${closed.id}/diary`, { text: 'Kech yozuv' }), 409, 'stay_closed');
      });
    });
  });

  describe('POST /api/stays/:id/discharge', () => {
    it('discharges: status, time, final diagnosis, outcome; bed closed; active stay prescriptions stopped', async () => {
      const stay = await newStay();
      const rxActive = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      const rxStopped = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id, drug: 'Paratsetamol' });
      await ok(doc1.post(`/api/prescriptions/${rxStopped.id}/stop`), 201);
      const rxOutpatient = await newRx(doc1, { patientId: stay.patientId, drug: 'Vitamin D', route: 'oral' });

      const { result, patch } = await t.cmd<Stay>(
        () => doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'improved' }),
        201,
      );
      expect(result).toMatchObject({ status: 'discharged', outcome: 'improved', finalDiagnosis: DIAGNOSIS, dischargedAt: expect.any(String), settled: false });
      expect(result.beds[0].to).toBe(result.dischargedAt);
      expect(upsertedRow(patch, 'stays', stay.id)).toEqual(result);
      expect(upsertedRow<Prescription>(patch, 'prescriptions', rxActive.id)).toMatchObject({ status: 'stopped', stoppedAt: result.dischargedAt });
      const touched = (patch.upsert?.prescriptions ?? []).map((r) => r.id);
      expect(touched).not.toContain(rxStopped.id);
      expect(touched).not.toContain(rxOutpatient.id);
      expect((await t.db()).prescriptions.find((r) => r.id === rxOutpatient.id)?.status).toBe('active');
    });

    it('409 stay_closed when discharging twice', async () => {
      const stay = await newStay();
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 409, 'stay_closed');
    });

    it('404; 400 bad outcome / diagnosis list; 403 reception, nurse; 401', async () => {
      const stay = await newStay();
      await t.rejects(() => doc1.post('/api/stays/s_nope/discharge', { finalDiagnosis: [], outcome: 'recovered' }), 404, 'not_found');
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: [], outcome: 'healed' }), 400, 'invalid_input', /outcome/);
      await t.rejects(() => doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: 'I10', outcome: 'recovered' }), 400, 'invalid_input', /finalDiagnosis/);
      await t.forbidden(['u_rec1', 'u_nurse1'], (api) => api.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: [], outcome: 'recovered' }));
      await t.unauthorized((api) => api.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: [], outcome: 'recovered' }));
    });
  });

  // ─────────────────────────── prescriptions ───────────────────────────

  describe('POST /api/prescriptions', () => {
    it('creates an inpatient prescription: doctor from the token, times de-duplicated and sorted, note trimmed', async () => {
      const stay = await newStay();
      const body = {
        patientId: stay.patientId,
        stayId: stay.id,
        drug: 'Seftriakson',
        dose: '1 g',
        route: 'im',
        times: ['20:00', '08:00', '20:00'],
        startDate: todayISO(),
        days: 7,
        note: '  ovqatdan keyin  ',
        // ignored: set by the server
        doctorId: 'u_doc5',
        status: 'stopped',
      };
      const { result, patch } = await t.cmd<Prescription>(() => doc2.post('/api/prescriptions', body), 201);
      expect(result).toMatchObject({
        patientId: stay.patientId,
        stayId: stay.id,
        doctorId: 'u_doc2',
        drug: 'Seftriakson',
        dose: '1 g',
        route: 'im',
        times: ['08:00', '20:00'],
        startDate: todayISO(),
        days: 7,
        note: 'ovqatdan keyin',
        status: 'active',
        createdAt: expect.any(String),
      });
      expect(result.id).toMatch(/^rx/);
      expect(result.stoppedAt).toBeUndefined();
      expect(upsertedRow(patch, 'prescriptions', result.id)).toEqual(result);
    });

    it('outpatient prescription for a visit (no stay)', async () => {
      const { patient, visit } = await paidVisit(rec, 'u_doc1');
      const { result } = await t.cmd<Prescription>(
        () => doc1.post('/api/prescriptions', { patientId: patient.id, visitId: visit.id, drug: 'Pantoprazol', dose: '40 mg', route: 'oral', times: ['08:00'], startDate: todayISO(), days: 14 }),
        201,
      );
      expect(result).toMatchObject({ visitId: visit.id, doctorId: 'u_doc1' });
      expect(result.stayId).toBeUndefined();
      expect(result.note).toBeUndefined();
    });

    it('400 wrong_patient for a stay or a visit of another patient', async () => {
      const stay = await newStay();
      const { visit } = await paidVisit(rec, 'u_doc1');
      const other = await createPatient(rec);
      const base = { patientId: other.id, drug: 'X', dose: '1', route: 'oral', times: ['08:00'], startDate: todayISO(), days: 1 };
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, stayId: stay.id }), 400, 'wrong_patient');
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, visitId: visit.id }), 400, 'wrong_patient');
    });

    it('409 stay_closed for a discharged stay', async () => {
      const stay = await newStay();
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      const body = { patientId: stay.patientId, stayId: stay.id, drug: 'X', dose: '1', route: 'oral', times: ['08:00'], startDate: todayISO(), days: 1 };
      await t.rejects(() => doc1.post('/api/prescriptions', body), 409, 'stay_closed');
    });

    it('404 unknown patient, stay or visit', async () => {
      const p = await createPatient(rec);
      const base = { drug: 'X', dose: '1', route: 'oral', times: ['08:00'], startDate: todayISO(), days: 1 };
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, patientId: 'p_nope' }), 404, 'not_found');
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, patientId: p.id, stayId: 's_nope' }), 404, 'not_found');
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, patientId: p.id, visitId: 'v_nope' }), 404, 'not_found');
    });

    it('403 nurse, reception; 401', async () => {
      const p = await createPatient(rec);
      const body = { patientId: p.id, drug: 'X', dose: '1', route: 'oral', times: ['08:00'], startDate: todayISO(), days: 1 };
      await t.forbidden(['u_nurse1', 'u_rec1', 'u_lab'], (api) => api.post('/api/prescriptions', body));
      await t.unauthorized((api) => api.post('/api/prescriptions', body));
    });

    it('400 invalid_input for a bad body', async () => {
      const p = await createPatient(rec);
      const base = { patientId: p.id, drug: 'X', dose: '1', route: 'oral', times: ['08:00'], startDate: todayISO(), days: 1 };
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, times: [] }), 400, 'invalid_input', /times/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, times: ['8:00'] }), 400, 'invalid_input', /times/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, times: ['24:00'] }), 400, 'invalid_input', /times/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, days: 0 }), 400, 'invalid_input', /days/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, days: 366 }), 400, 'invalid_input', /days/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, route: 'nasal' }), 400, 'invalid_input', /route/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, drug: '' }), 400, 'invalid_input', /drug/);
      await t.rejects(() => doc1.post('/api/prescriptions', { ...base, startDate: '11/12/2026' }), 400, 'invalid_input', /startDate/);
    });
  });

  describe('PATCH /api/prescriptions/:id', () => {
    const edit = (api: Api, id: string, patch: object, unset?: string[]) => api.patch(`/api/prescriptions/${id}`, unset ? { patch, unset } : { patch });
    // one stay for the whole block (discharged by its last test): the demo clinic has few free beds
    let stay: Stay;

    beforeAll(async () => {
      stay = await newStay();
    });

    // a prescription the nurse has already started — nurse.e2e-spec ("a prescription edited by the doctor")
    it('nothing done yet: changed in place; times de-duplicated and sorted, drug and note trimmed; only this row in the patch', async () => {
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id, note: 'sekin' });
      const change = { drug: '  Ampitsillin ', dose: '2 g', route: 'iv', times: ['21:00', '09:00', '21:00'], days: 3, note: ' ovqatdan keyin ' };
      const { result, patch } = await t.cmd<Prescription>(() => edit(doc1, rx.id, change), 200);
      expect(result).toEqual({
        ...rx,
        drug: 'Ampitsillin',
        dose: '2 g',
        route: 'iv',
        times: ['09:00', '21:00'],
        days: 3,
        note: 'ovqatdan keyin',
        createdAt: expect.any(String),
      });
      expect(patch.upsert).toEqual({ prescriptions: [result] });
      expect((await t.db()).prescriptions.filter((r) => r.id === rx.id || r.replacesId === rx.id)).toEqual([result]);
    });

    it('only the sent fields change; the note is removed with "unset" or an empty text', async () => {
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id, note: 'sekin' });
      const days = await t.cmd<Prescription>(() => edit(doc1, rx.id, { days: 10 }), 200);
      expect(days.result).toEqual({ ...rx, days: 10 });
      const { result } = await t.cmd<Prescription>(() => edit(doc1, rx.id, {}, ['note']), 200);
      expect(result.note).toBeUndefined();
      await ok(edit(doc1, rx.id, { note: 'yana' }), 200);
      expect((await t.cmd<Prescription>(() => edit(doc1, rx.id, { note: '   ' }), 200)).result.note).toBeUndefined();
    });

    it('an outpatient recipe is changed in place too, also with past dates', async () => {
      const { patient, visit } = await paidVisit(rec, 'u_doc1');
      const rx = await newRx(doc1, { patientId: patient.id, visitId: visit.id, startDate: '2026-01-05', days: 7 });
      const { result } = await t.cmd<Prescription>(() => edit(doc1, rx.id, { dose: '500 mg', days: 3 }), 200);
      expect(result).toEqual({ ...rx, dose: '500 mg', days: 3 });
    });

    it('the doctor who changed the treatment is the one to ask; days or a correction by the admin do not change the doctor', async () => {
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      expect((await t.cmd<Prescription>(() => edit(doc2, rx.id, { days: 6 }), 200)).result.doctorId).toBe('u_doc1');
      expect((await t.cmd<Prescription>(() => edit(admin, rx.id, { dose: '1,5 g' }), 200)).result.doctorId).toBe('u_doc1');
      expect((await t.cmd<Prescription>(() => edit(doc2, rx.id, { dose: '2 g' }), 200)).result.doctorId).toBe('u_doc2');
    });

    it('the same values change nothing', async () => {
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      const { result } = await t.noop<Prescription>(() => edit(doc2, rx.id, { drug: rx.drug, dose: rx.dose, times: ['20:00', '08:00'], days: rx.days }));
      expect(result).toEqual(rx);
      await t.noop(() => edit(doc1, rx.id, {}));
    });

    it('409 rx_days when the chosen days are over', async () => {
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      await t.rejects(() => edit(doc1, rx.id, { dose: '2 g', startDate: '2026-01-05', days: 3 }), 409, 'rx_days', /days >= \d+/);
    });

    it('409 rx_stopped for a stopped prescription, stay_closed after the discharge', async () => {
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      const other = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      await ok(doc1.post(`/api/prescriptions/${rx.id}/stop`), 201);
      await t.rejects(() => edit(doc1, rx.id, { dose: '2 g' }), 409, 'rx_stopped');
      await t.rejects(() => edit(doc1, rx.id, { note: 'x' }), 409, 'rx_stopped');
      await ok(doc1.post(`/api/stays/${stay.id}/discharge`, { finalDiagnosis: DIAGNOSIS, outcome: 'recovered' }), 201);
      await t.rejects(() => edit(doc1, other.id, { dose: '2 g' }), 409, 'stay_closed');
    });

    it('404 unknown prescription; 403 nurse, reception, lab; 401', async () => {
      await t.rejects(() => edit(doc1, 'rx_nope', { dose: '2 g' }), 404, 'not_found', 'Tayinlov');
      const p = await createPatient(rec);
      const rx = await newRx(doc1, { patientId: p.id });
      await t.forbidden(['u_nurse1', 'u_rec1', 'u_lab'], (api) => edit(api, rx.id, { dose: '2 g' }));
      await t.unauthorized((api) => edit(api, rx.id, { dose: '2 g' }));
    });

    it('the patient, the stay, the status and the link are not taken from the body', async () => {
      const p = await createPatient(rec);
      const rx = await newRx(doc1, { patientId: p.id });
      const { result } = await t.noop<Prescription>(() => edit(doc1, rx.id, { patientId: 'p1', stayId: 's1', visitId: 'v1', status: 'stopped', doctorId: 'u_doc5', replacesId: 'rx1', createdAt: '2026-01-01T00:00:00.000Z' }));
      expect(result).toEqual(rx);
    });

    it('400 invalid_input for a bad body', async () => {
      const p = await createPatient(rec);
      const rx = await newRx(doc1, { patientId: p.id });
      const bad: [object, RegExp][] = [
        [{ times: [] }, /times/],
        [{ times: ['8:00'] }, /times/],
        [{ days: 0 }, /days/],
        [{ days: 366 }, /days/],
        [{ days: '5' }, /days/],
        [{ route: 'nasal' }, /route/],
        [{ drug: '' }, /drug/],
        [{ drug: '   ' }, /drug/],
        [{ drug: null }, /drug/],
        [{ startDate: '11/12/2026' }, /startDate/],
      ];
      for (const [patch, detail] of bad) await t.rejects(() => edit(doc1, rx.id, patch), 400, 'invalid_input', detail);
      await t.rejects(() => edit(doc1, rx.id, {}, ['dose']), 400, 'invalid_input', /unset/);
      await t.rejects(() => doc1.patch(`/api/prescriptions/${rx.id}`, { dose: '2 g' }), 400, 'invalid_input');
    });
  });

  describe('POST /api/prescriptions/:id/stop', () => {
    it('stops a prescription: status stopped + stoppedAt; patch has the row', async () => {
      const stay = await newStay();
      const rx = await newRx(doc1, { patientId: stay.patientId, stayId: stay.id });
      const { result, patch } = await t.cmd(() => doc1.post(`/api/prescriptions/${rx.id}/stop`), 201);
      expect(result).toBeNull();
      expect(upsertedRow<Prescription>(patch, 'prescriptions', rx.id)).toMatchObject({ status: 'stopped', stoppedAt: expect.any(String) });
    });

    it('stopping a stopped prescription changes nothing', async () => {
      const p = await createPatient(rec);
      const rx = await newRx(doc1, { patientId: p.id });
      await ok(doc1.post(`/api/prescriptions/${rx.id}/stop`), 201);
      await t.noop(() => admin.post(`/api/prescriptions/${rx.id}/stop`));
    });

    it('404 unknown prescription; 403 nurse, reception; 401', async () => {
      await t.rejects(() => doc1.post('/api/prescriptions/rx_nope/stop'), 404, 'not_found');
      const p = await createPatient(rec);
      const rx = await newRx(doc1, { patientId: p.id });
      await t.forbidden(['u_nurse1', 'u_rec1'], (api) => api.post(`/api/prescriptions/${rx.id}/stop`));
      await t.unauthorized((api) => api.post(`/api/prescriptions/${rx.id}/stop`));
    });
  });
});
