import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThan } from 'typeorm';
import { fail } from '../common/errors';
import { uid } from '../common/uid';
import { COLLECTIONS, type CollectionName, type CommandResponse, type Patch, type SnapshotResponse } from '../domain/api';
import type { ClinicSettings, Db, Role, Staff } from '../domain/types';
import { COLLECTION_ENTITY, CountersRow, IdempotencyKeyRow, SettingsRow } from '../database/entities';
import { transaction } from '../database/transaction';
import { IDEMPOTENCY_TTL_MS, idempotencyContext } from './idempotency';
import { stable, type Row } from './mapper';
import { PatchBus } from './patch-bus';
import { loadRows, upsertRows, WRITE_LOCK, type Load } from './rows';
import { canSee, patchFor } from './visibility';

export type { Load };

/**
 * Amal uchun yuklanadigan yozuvlar. Katalog (xodimlar, preyskurant, palatalar, ...) doim to'liq yuklanadi.
 * Scope'da yo'q ro'yxatga murojaat — xato (amal noto'liq ma'lumot bilan jim ishlab ketmasin).
 */
export type Scope = Partial<Record<CollectionName, Load>>;

export interface Ctx {
  /** amalni bajargan xodim (tokendan) */
  actor: Staff;
  em: EntityManager;
  uid: (prefix?: string) => string;
  /**
   * Yozuvlar saqlangandan KEYIN, o'sha tranzaksiyada bajariladigan qo'shimcha so'rov (masalan, yangi xodimning
   * parol xeshi — qator hali yo'q paytda yozib bo'lmaydi). Xato bo'lsa — hammasi bekor.
   */
  defer: (fn: (em: EntityManager) => Promise<unknown>) => void;
}

export const CATALOG: readonly CollectionName[] = [
  'staff',
  'specialties',
  'categories',
  'services',
  'labTests',
  'protocols',
  'floors',
  'roomTypes',
  'rooms',
  // sklad: apparatlar va materiallar (kichik ro'yxatlar; xizmat bajarilganda sarf shu yerdan hisoblanadi)
  'equipment',
  'stockItems',
];

type Counters = Db['counters'];
const pickCounters = (c: CountersRow): Counters => ({ card: c.card, stay: c.stay, order: c.order, payment: c.payment });

function buildDb(seed: string, settings: ClinicSettings, counters: Counters, loaded: Map<CollectionName, Row[]>): Db {
  const d: Record<string, unknown> = { seed, settings, counters };
  for (const name of COLLECTIONS) {
    if (loaded.has(name)) d[name] = loaded.get(name);
    else {
      const fail = () => {
        throw new Error(`store: "${name}" yuklanmagan — amalning scope'iga qo'shing`);
      };
      Object.defineProperty(d, name, { enumerable: false, get: fail, set: fail });
    }
  }
  return d as unknown as Db;
}

/** Eskirgan takroriy so'rov javoblarini o'chirish oralig'i */
const IDEMPOTENCY_CLEANUP_MS = 3600_000;

/**
 * Baza bilan ishlashning yagona yo'li:
 *   - `snapshot()` — butun holat (brauzer shu bilan boshlaydi);
 *   - `run()` — o'zgartiruvchi amal: natija va patch (patch socket orqali hammaga ham ketadi).
 */
@Injectable()
export class StoreService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Store');
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly bus: PatchBus,
  ) {}

  onApplicationBootstrap() {
    void this.cleanupIdempotency();
    this.cleanupTimer = setInterval(() => void this.cleanupIdempotency(), IDEMPOTENCY_CLEANUP_MS);
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }

  /** 24 soatdan eski takroriy so'rov javoblari (`idempotency_keys`) — o'chiriladi. O'chirilganlar soni. */
  async cleanupIdempotency(now = Date.now()): Promise<number> {
    try {
      const out = await this.ds.manager.delete(IdempotencyKeyRow, { createdAt: LessThan(new Date(now - IDEMPOTENCY_TTL_MS)) });
      return out.affected ?? 0;
    } catch (error) {
      this.logger.warn(`idempotency_keys tozalanmadi: ${error instanceof Error ? error.message : String(error)}`);
      return 0;
    }
  }

  /** Butun holat (bir lahzadagi izchil ko'rinish) va `rev`. Rolga yopiq ro'yxatlar (`visibility.ts`) — bo'sh. */
  snapshot(role: Role): Promise<SnapshotResponse> {
    return transaction(
      this.ds,
      async (em) => {
        const counters = await em.findOneByOrFail(CountersRow, { id: 1 });
        const settings = await em.findOneByOrFail(SettingsRow, { id: 1 });
        const loaded = new Map<CollectionName, Row[]>();
        for (const name of COLLECTIONS) loaded.set(name, canSee(role, name) ? await loadRows(em, name, 'all') : []);
        const db = buildDb(counters.seed, settings.data as ClinicSettings, pickCounters(counters), loaded);
        return { rev: counters.rev, db: { ...db } };
      },
      'REPEATABLE READ',
    );
  }

  /**
   * Amalni bajarish: qulf → scope bo'yicha yuklash → [fn] (frontenddagi amal kodi bilan bir xil, `Db` ustida) →
   * o'zgarganlarni saqlash → `rev` +1 → (tranzaksiyadan keyin) patch socket orqali hammaga.
   * [fn] xato tashlasa — hech narsa saqlanmaydi.
   *
   * So'rovda `Idempotency-Key` bo'lsa (`idempotency.ts`): qulfdan keyin shu xodim + kalit bo'yicha saqlangan javob
   * qidiriladi — bor bo'lsa amal bajarilmaydi, o'sha `{ result, patch }` qaytadi (patch qayta yuborilmaydi; kalit
   * boshqa yo'l / tana bilan kelgan bo'lsa — `invalid_input`); yo'q bo'lsa javob shu tranzaksiyada saqlanadi.
   * Xato bilan tugagan amal saqlanmaydi. Kalitni so'rovdagi birinchi `run` oladi.
   */
  async run<T>(
    actor: Staff,
    scope: Scope | ((em: EntityManager) => Promise<Scope>),
    fn: (d: Db, ctx: Ctx) => T | Promise<T>,
  ): Promise<CommandResponse<T>> {
    const context = idempotencyContext();
    const idem = context && !context.used ? context : undefined;
    if (idem) idem.used = true;
    const out = await transaction(this.ds, async (em) => {
      await em.query('SELECT pg_advisory_xact_lock($1)', [WRITE_LOCK]);
      if (idem) {
        const saved = await em.findOneBy(IdempotencyKeyRow, { staffId: actor.id, key: idem.key });
        if (saved && Date.now() - saved.createdAt.getTime() < IDEMPOTENCY_TTL_MS) {
          if (saved.method !== idem.method || saved.path !== idem.path || saved.bodyHash !== idem.bodyHash) fail('invalid_input', 'Idempotency-Key');
          const response = saved.response as CommandResponse<T>;
          return { result: response.result, patch: response.patch, own: response.patch, changed: false };
        }
      }
      const resolved = typeof scope === 'function' ? await scope(em) : scope;
      const countersRow = await em.findOneByOrFail(CountersRow, { id: 1 });
      const settingsRow = await em.findOneByOrFail(SettingsRow, { id: 1 });

      const loaded = new Map<CollectionName, Row[]>();
      for (const name of COLLECTIONS) {
        const load = resolved[name] ?? (CATALOG.includes(name) ? 'all' : undefined);
        if (load !== undefined) loaded.set(name, await loadRows(em, name, load));
      }
      const before = new Map<CollectionName, Map<string, string>>();
      for (const [name, rows] of loaded) before.set(name, new Map(rows.map((r) => [r.id, stable(r)])));
      const counters = pickCounters(countersRow);
      const settingsBefore = stable(settingsRow.data);
      const countersBefore = stable(counters);

      const d = buildDb(countersRow.seed, structuredClone(settingsRow.data as ClinicSettings), counters, loaded);
      const deferred: ((em: EntityManager) => Promise<unknown>)[] = [];
      const result = await fn(d, { actor, em, uid, defer: (f) => void deferred.push(f) });

      const patch: Patch = { rev: countersRow.rev };
      let changed = false;
      for (const name of loaded.keys()) {
        const rows = d[name] as unknown as Row[];
        const prev = before.get(name)!;
        const seen = new Set<string>();
        const upserts: Row[] = [];
        for (const row of rows) {
          if (seen.has(row.id)) throw new Error(`store: ${name} ro'yxatida takroriy id: ${row.id}`);
          seen.add(row.id);
          const was = prev.get(row.id);
          if (was === undefined || was !== stable(row)) upserts.push(row);
        }
        const removes = [...prev.keys()].filter((id) => !seen.has(id));
        if (removes.length) {
          await em.delete(COLLECTION_ENTITY[name], { id: In(removes) });
          (patch.remove ??= {})[name] = removes;
          changed = true;
        }
        if (upserts.length) {
          await upsertRows(em, name, upserts);
          // bazadagi ko'rinishda (vaqt formati, bo'sh maydonlar) — snapshot bilan aynan bir xil bo'lsin
          (patch.upsert ??= {})[name] = (await loadRows(em, name, { ids: upserts.map((r) => r.id) })) as never;
          changed = true;
        }
      }
      if (stable(d.settings) !== settingsBefore) {
        await em.update(SettingsRow, { id: 1 }, { data: d.settings });
        patch.settings = d.settings;
        changed = true;
      }
      if (stable(d.counters) !== countersBefore) {
        await em.update(CountersRow, { id: 1 }, { ...d.counters });
        patch.counters = { ...d.counters };
        changed = true;
      }
      for (const f of deferred) await f(em);
      if (changed) {
        await em.query('UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1');
        patch.rev = (await em.findOneByOrFail(CountersRow, { id: 1 })).rev;
      }
      // amalni bajargan xodimga — uning roliga ko'rinadigan qismi (masalan, laborant natijasi sklad sarfini ham
      // yozadi, lekin narxli harakatlar unga ketmaydi); socket'larga to'liq patch — gateway har rolga ajratadi
      const own = patchFor(patch, actor.role);
      if (idem) {
        const row = { staffId: actor.id, key: idem.key, method: idem.method, path: idem.path, bodyHash: idem.bodyHash };
        // eskirgan (24 soatdan eski) yozuv bo'lsa — ustidan
        await em.upsert(IdempotencyKeyRow, { ...row, response: { result, patch: own }, createdAt: new Date() }, ['staffId', 'key']);
      }
      return { result, patch, own, changed };
    });
    if (out.changed) this.bus.publish(out.patch);
    return { result: out.result, patch: out.own };
  }

  /** Faqat o'qish (ochiq natija sahifasi, kirish ma'lumotlari): bitta ro'yxatdan yozuvlar. */
  read(name: CollectionName, load: Load): Promise<Row[]> {
    return loadRows(this.ds.manager, name, load);
  }

  /** Joriy `rev` (socket ulanganda brauzerga). */
  async rev(): Promise<number> {
    return (await this.ds.manager.findOneByOrFail(CountersRow, { id: 1 })).rev;
  }

  async settings(): Promise<ClinicSettings> {
    return (await this.ds.manager.findOneByOrFail(SettingsRow, { id: 1 })).data as ClinicSettings;
  }
}
