import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test as NestTest } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import request, { type Response, type Test } from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { dbConnectionFromEnv, ensureDatabase } from '../src/database/db-config';
import { transaction } from '../src/database/transaction';
import type { CollectionName, CommandResponse, ErrorCode, LoginInfo, Patch, SnapshotResponse } from '../src/domain/api';
import { addDays, todayISO } from '../src/domain/dates';
import type { CheckoutInput } from '../src/domain/payments';
import type { AdmitInput, PatientInput } from '../src/domain/inputs';
import type { Db, Order, Patient, Payment, Room, RoomType, Stay, Visit } from '../src/domain/types';
import { writeSeed } from '../src/seed/write-seed';
import { StoreService } from '../src/store/store.service';

/**
 * E2E helpers: the whole application on a real Postgres database (`med_test`), HTTP via supertest and Socket.IO via
 * socket.io-client. Every test file creates its own app and a fresh demo data set (`createTestApp` in `beforeAll`).
 */

export const TEST_DB = 'med_test';
/** Password of every demo staff member (`src/seed/build-seed.ts`). */
export const PASSWORD = '1234';

export { addDays, todayISO };

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** HTTP client bound to one token (or anonymous). */
export interface Api {
  readonly token?: string;
  get(path: string): Test;
  post(path: string, body?: object): Test;
  put(path: string, body?: object): Test;
  patch(path: string, body?: object): Test;
  delete(path: string): Test;
}

function makeApi(server: Server, token?: string): Api {
  const call = (method: Method, path: string, body?: object): Test => {
    let req = request(server)[method](path);
    if (token) req = req.set('Authorization', `Bearer ${token}`);
    return body === undefined ? req : req.send(body);
  };
  return {
    token,
    get: (path) => call('get', path),
    post: (path, body) => call('post', path, body),
    put: (path, body) => call('put', path, body),
    patch: (path, body) => call('patch', path, body),
    delete: (path) => call('delete', path),
  };
}

const describeRes = (res: Response) => {
  const req = (res as unknown as { req?: { method?: string; path?: string } }).req;
  return `${req?.method ?? '?'} ${req?.path ?? '?'} -> ${res.status} ${JSON.stringify(res.body)}`;
};

/** Awaits the request and checks the status (default: any 2xx). Returns the body. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function ok<T = any>(req: Test, status?: number): Promise<T> {
  const res = await req;
  const good = status === undefined ? res.status >= 200 && res.status < 300 : res.status === status;
  if (!good) throw new Error(`unexpected response: ${describeRes(res)}`);
  return res.body as T;
}

/** Error response `{ statusCode, code, message, text: { uz, ru }, detail? }` with the given status and code. */
export function expectError(res: Response, status: number, code: ErrorCode, detail?: string | RegExp): void {
  if (res.status !== status || res.body?.code !== code) throw new Error(`expected ${status} ${code}, got: ${describeRes(res)}`);
  expect(res.body).toMatchObject({
    statusCode: status,
    code,
    message: expect.any(String),
    text: { uz: expect.any(String), ru: expect.any(String) },
  });
  if (detail !== undefined) expect(String(res.body.detail)).toMatch(detail);
}

/**
 * A value the API may either reject or normalize (e.g. a fractional amount for an integer column): anything but a
 * server error. A rejection must be a 400 with one of [codes].
 */
export function expectHandled(res: Response, codes: ErrorCode[] = ['invalid_input']): void {
  if (res.status >= 500) throw new Error(`server error: ${describeRes(res)}`);
  if (res.status >= 400 && (res.status !== 400 || !codes.includes(res.body?.code)))
    throw new Error(`expected 2xx or 400 ${codes.join('/')}, got: ${describeRes(res)}`);
}

/** Rows of [name] in `patch.upsert` with the given ids (all of them must be there). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function upserted<T = any>(patch: Patch, name: CollectionName, ids: string[]): T[] {
  const rows = (patch.upsert?.[name] ?? []) as unknown as (T & { id: string })[];
  const got = rows.map((r) => r.id);
  for (const id of ids) if (!got.includes(id)) throw new Error(`patch.upsert.${name} has no ${id} (has: ${got.join(', ') || 'nothing'})`);
  return ids.map((id) => rows.find((r) => r.id === id)!);
}

/** One row of [name] in `patch.upsert`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function upsertedRow<T = any>(patch: Patch, name: CollectionName, id: string): T {
  return upserted<T>(patch, name, [id])[0];
}

export function expectRemoved(patch: Patch, name: CollectionName, ids: string[]): void {
  expect(patch.remove?.[name] ?? []).toEqual(expect.arrayContaining(ids));
}

/** Deep search for keys (e.g. `password`, `passwordHash`) anywhere in a JSON value. */
export function findKeys(value: unknown, keys: string[], path = '$'): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => findKeys(v, keys, `${path}[${i}]`));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => [...(keys.includes(k) ? [`${path}.${k}`] : []), ...findKeys(v, keys, `${path}.${k}`)]);
  return [];
}

export class TestApp {
  private readonly tokens = new Map<string, string>();
  private info?: LoginInfo;

  constructor(readonly app: NestExpressApplication) {}

  get server(): Server {
    return this.app.getHttpServer() as Server;
  }

  /** Base URL of the listening server (Socket.IO). */
  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  /** Without a token. */
  get anon(): Api {
    return makeApi(this.server);
  }

  api(token: string): Api {
    return makeApi(this.server, token);
  }

  /** `GET /api/auth/login-info` (demo mode: active staff with logins). */
  async loginInfo(): Promise<LoginInfo> {
    this.info ??= await ok<LoginInfo>(this.anon.get('/api/auth/login-info'), 200);
    return this.info;
  }

  /** Login of a demo staff member by id (from login-info). */
  async loginOf(staffId: string): Promise<string> {
    const staff = (await this.loginInfo()).staff ?? [];
    const found = staff.find((s) => s.id === staffId);
    if (!found) throw new Error(`login-info has no staff "${staffId}"`);
    return found.login;
  }

  /** `POST /api/auth/login` → token (cached per login + password). */
  async login(login: string, password = PASSWORD): Promise<string> {
    const key = `${login}\n${password}`;
    const cached = this.tokens.get(key);
    if (cached) return cached;
    const body = await ok<{ token: string }>(this.anon.post('/api/auth/login', { login, password }), 200);
    this.tokens.set(key, body.token);
    return body.token;
  }

  /** Client logged in as the demo staff member [staffId] (`u_admin`, `u_rec1`, `u_doc1`, ...). */
  async as(staffId: string): Promise<Api> {
    return this.api(await this.login(await this.loginOf(staffId)));
  }

  /** Current `rev` (counters). */
  rev(): Promise<number> {
    return this.app.get(StoreService).rev();
  }

  async snapshot(): Promise<SnapshotResponse> {
    return ok<SnapshotResponse>((await this.as('u_admin')).get('/api/snapshot'), 200);
  }

  async db(): Promise<Db> {
    return (await this.snapshot()).db;
  }

  /**
   * Changing command: response 2xx ([status] if given), `{ result, patch }`, `patch.rev` = previous rev + 1.
   * Use `upserted` / `expectRemoved` on the returned patch for the changed rows.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async cmd<T = any>(send: () => Test, status?: number): Promise<CommandResponse<T>> {
    const before = await this.rev();
    const body = await ok<CommandResponse<T>>(send(), status);
    expect(body).toHaveProperty('patch');
    if (body.patch.rev !== before + 1) throw new Error(`patch.rev ${body.patch.rev}, expected ${before + 1}`);
    expect(await this.rev()).toBe(before + 1);
    return body;
  }

  /** Command that changes nothing: 2xx, `patch.rev` = current rev, no rows in the patch. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async noop<T = any>(send: () => Test): Promise<CommandResponse<T>> {
    const before = await this.rev();
    const body = await ok<CommandResponse<T>>(send());
    expect(body.patch).toEqual({ rev: before });
    expect(await this.rev()).toBe(before);
    return body;
  }

  /** Rejected command: error status + code, and nothing was written (rev unchanged). */
  async rejects(send: () => PromiseLike<Response>, status: number, code: ErrorCode, detail?: string | RegExp): Promise<Response> {
    const before = await this.rev();
    const res = await send();
    expectError(res, status, code, detail);
    expect(await this.rev()).toBe(before);
    return res;
  }

  /** Every listed demo staff member gets 403 `forbidden` (role check) and nothing is written. */
  async forbidden(staffIds: string[], send: (api: Api) => Test): Promise<void> {
    for (const id of staffIds) {
      const api = await this.as(id);
      await this.rejects(() => send(api), 403, 'forbidden');
    }
  }

  /** Without a token: 401 `unauthorized`, nothing is written. */
  async unauthorized(send: (api: Api) => Test): Promise<void> {
    await this.rejects(() => send(this.anon), 401, 'unauthorized');
  }

  async close(): Promise<void> {
    await this.app.close();
  }
}

/**
 * The whole application (`AppModule` + `configureApp`) on `med_test`, listening on a random local port, with a fresh
 * demo data set (`writeSeed` in a transaction).
 */
export async function createTestApp(): Promise<TestApp> {
  const conn = dbConnectionFromEnv();
  if (conn.database !== TEST_DB) throw new Error(`tests must run on "${TEST_DB}", not "${conn.database}"`);
  await ensureDatabase(conn, 3);
  const moduleRef = await NestTest.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'], bodyParser: false });
  configureApp(app);
  await app.init();
  // migrations ran in init (migrationsRun) — now the demo data set
  await transaction(app.get(DataSource), (em) => writeSeed(em));
  await app.listen(0, '127.0.0.1');
  return new TestApp(app);
}

// ─────────────────────────── Socket.IO ───────────────────────────

export interface Connected {
  socket: Socket;
  ready?: { rev: number };
  authError?: { code: string };
  /** resolves with the reason when the socket is disconnected */
  disconnected: Promise<string>;
}

/** Connects with `auth: { token }` and waits for `ready` or `auth_error`. */
export function connectSocket(url: string, token?: unknown): Promise<Connected> {
  return new Promise((resolve, reject) => {
    const socket = io(url, {
      auth: token === undefined ? {} : { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    const disconnected = new Promise<string>((res) => socket.once('disconnect', (reason: string) => res(reason)));
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('socket: neither "ready" nor "auth_error" within 5 s'));
    }, 5000);
    socket.once('ready', (ready: { rev: number }) => {
      clearTimeout(timer);
      resolve({ socket, ready, disconnected });
    });
    socket.once('auth_error', (authError: { code: string }) => {
      clearTimeout(timer);
      resolve({ socket, authError, disconnected });
    });
    socket.once('connect_error', (error: Error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

/** Next [event] on the socket (optionally the first one matching [match]). */
export function nextEvent<T>(socket: Socket, event: string, match?: (data: T) => boolean, ms = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const handler = (data: T) => {
      if (match && !match(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`socket: no "${event}" within ${ms} ms`));
    }, ms);
    socket.on(event, handler);
  });
}

/** Collects every [event] on the socket (for "nothing was sent" checks). */
export function collectEvents<T>(socket: Socket, event: string): T[] {
  const list: T[] = [];
  socket.on(event, (data: T) => list.push(data));
  return list;
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ─────────────────────────── test data (through the API) ───────────────────────────

let seq = 0;

/** Valid patient body (every call — a different last name). */
export function patientBody(extra: Partial<PatientInput> = {}): PatientInput {
  seq += 1;
  return {
    lastName: `Testov${seq}`,
    firstName: 'Alisher',
    middleName: 'Rustamovich',
    birthDate: '1985-04-12',
    sex: 'M',
    phone: '+998901234567',
    address: 'Urganch sh., Navbahor MFY, 12-uy',
    ...extra,
  };
}

export const CASH: CheckoutInput = { method: 'cash' };

export async function createPatient(api: Api, extra: Partial<PatientInput> = {}): Promise<Patient> {
  return (await ok<CommandResponse<Patient>>(api.post('/api/patients', patientBody(extra)), 201)).result;
}

export async function createVisit(api: Api, patientId: string, doctorId: string): Promise<Visit> {
  return (await ok<CommandResponse<Visit>>(api.post('/api/visits', { patientId, doctorId }), 201)).result;
}

export async function pay(api: Api, patientId: string, visitIds: string[], orderIds: string[], checkout = CASH): Promise<Payment> {
  return (await ok<CommandResponse<Payment>>(api.post('/api/payments', { patientId, visitIds, orderIds, checkout }), 201)).result;
}

/** New patient + visit to [doctorId], paid at the cashier ([reception] does it all). */
export async function paidVisit(reception: Api, doctorId: string): Promise<{ patient: Patient; visit: Visit }> {
  const patient = await createPatient(reception);
  const visit = await createVisit(reception, patient.id, doctorId);
  await pay(reception, patient.id, [visit.id], []);
  return { patient, visit: { ...visit, payment: 'paid' } };
}

export async function createOrders(
  api: Api,
  patientId: string,
  items: { serviceId: string; qty?: number; units?: number; note?: string }[],
  extra: { visitId?: string; stayId?: string } = {},
): Promise<Order[]> {
  return (await ok<CommandResponse<Order[]>>(api.post('/api/orders', { patientId, items, ...extra }), 201)).result;
}

/** New patient + paid order of [serviceId] (status `queued`). */
export async function paidOrder(reception: Api, serviceId: string, qty?: number): Promise<{ patient: Patient; order: Order }> {
  const patient = await createPatient(reception);
  const [order] = await createOrders(reception, patient.id, [{ serviceId, qty }]);
  await pay(reception, patient.id, [], [order.id]);
  return { patient, order: { ...order, paid: true, status: 'queued' } };
}

export function admitBody(patientId: string, roomId: string, bed: number, extra: Partial<AdmitInput> = {}): AdmitInput {
  return {
    patientId,
    roomId,
    bed,
    withCompanion: false,
    emergency: false,
    transport: 'walking',
    diagnosis: [{ code: 'J20.9', text: "O'tkir bronxit", kind: 'main' }],
    ...extra,
  };
}

export async function admit(doctor: Api, patientId: string, roomId: string, bed: number, extra: Partial<AdmitInput> = {}): Promise<Stay> {
  return (await ok<CommandResponse<Stay>>(doctor.post('/api/stays', admitBody(patientId, roomId, bed, extra)), 201)).result;
}

/** Is [bed] of [roomId] the current bed of an active stay? */
export function bedOccupied(db: Db, roomId: string, bed: number): boolean {
  return db.stays.some((s) => {
    if (s.status !== 'active') return false;
    const cur = s.beds.find((b) => !b.to) ?? s.beds[s.beds.length - 1];
    return !!cur && !cur.to && cur.roomId === roomId && cur.bed === bed;
  });
}

/**
 * A free bed (from the snapshot): an active room (optionally matching [filter]) whose bed is not the current bed of
 * an active stay. Returns the room and its type too.
 */
export function freeBed(db: Db, filter: (room: Room, type: RoomType | undefined) => boolean = () => true): { roomId: string; bed: number; room: Room; type: RoomType } {
  for (const room of db.rooms) {
    const type = db.roomTypes.find((x) => x.id === room.roomTypeId);
    if (!room.active || !filter(room, type)) continue;
    for (let bed = 1; bed <= room.capacity; bed++) if (!bedOccupied(db, room.id, bed)) return { roomId: room.id, bed, room, type: type! };
  }
  throw new Error('no matching free bed in the demo data');
}

/** An active room with no patient in any bed (it may be deactivated / shrunk without `room_occupied`). */
export function emptyRoom(db: Db, filter: (room: Room, type: RoomType | undefined) => boolean = () => true): { room: Room; type: RoomType } {
  for (const room of db.rooms) {
    const type = db.roomTypes.find((x) => x.id === room.roomTypeId);
    if (!room.active || !filter(room, type)) continue;
    let empty = true;
    for (let bed = 1; bed <= room.capacity && empty; bed++) if (bedOccupied(db, room.id, bed)) empty = false;
    if (empty) return { room, type: type! };
  }
  throw new Error('no matching empty room in the demo data');
}

/** An occupied bed: the current bed of some active stay. */
export function occupiedBed(db: Db): { roomId: string; bed: number; stay: Stay } {
  for (const stay of db.stays) {
    if (stay.status !== 'active') continue;
    const cur = stay.beds.find((b) => !b.to);
    if (cur) return { roomId: cur.roomId, bed: cur.bed, stay };
  }
  throw new Error('no active stay in the demo data');
}

/** Standard room (no companion price, not day care). */
export const standardRoom = (_room: Room, type: RoomType | undefined) => !!type && !type.priceWithCompanion && !type.dayCare;
/** Room whose type has a price with a companion (VIP / lux). */
export const companionRoom = (_room: Room, type: RoomType | undefined) => !!type?.priceWithCompanion;

export const DIAGNOSIS = [{ code: 'I10', text: 'Essensial gipertoniya', kind: 'main' as const }];
