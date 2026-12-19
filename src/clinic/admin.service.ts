import { Injectable } from '@nestjs/common';
import { Raw } from 'typeorm';
import { hashPassword, MIN_PASSWORD } from '../auth/password';
import { SessionEvents } from '../auth/session-events';
import { fail } from '../common/errors';
import { StaffRow } from '../database/entities';
import { isBuiltinCategory } from '../domain/categories';
import { cleanPercents, currentBed } from '../domain/clinic';
import { nowISO } from '../domain/dates';
import { protocolProblem, resultTemplateIds } from '../domain/protocols';
import type { CommandResponse } from '../domain/api';
import type { CatalogKey, PatchBody, SettingsPatch, StaffInput } from '../domain/inputs';
import type { CategoryPercents, Db, ID, ProtocolTemplate, ServiceCategoryDef, Specialty, Staff } from '../domain/types';
import { StoreService, type Scope } from '../store/store.service';
import { applyPatch, need, plain } from './rules';

export const CATALOG_KEYS: readonly CatalogKey[] = ['services', 'labTests', 'protocols', 'floors', 'roomTypes', 'rooms'];

type CatalogItem = Db[CatalogKey][number];

/** Katalog yozuvining bog'lanishlari (toifa, qavat, palata turi) mavjudligini tekshirish. */
function checkRefs(d: Db, key: CatalogKey, item: CatalogItem): void {
  if (key === 'services') {
    const s = item as Db['services'][number];
    if (!isBuiltinCategory(s.category) && !d.categories.some((c) => c.id === s.category)) fail('invalid_input', `category: ${s.category}`);
    // sklad sarfi: material mavjud, bir material bir marta; bo'sh ro'yxat — sarf yo'q
    const seen = new Set<string>();
    for (const n of s.consumption ?? []) {
      if (!d.stockItems.some((x) => x.id === n.itemId)) fail('invalid_input', `consumption: ${n.itemId}`);
      if (seen.has(n.itemId)) fail('invalid_input', `consumption: ${n.itemId} (takroriy)`);
      seen.add(n.itemId);
    }
    if (!s.consumption?.length) delete s.consumption;
  }
  if (key === 'rooms') {
    const r = item as Db['rooms'][number];
    if (!d.floors.some((f) => f.id === r.floorId)) fail('invalid_input', `floorId: ${r.floorId}`);
    if (!d.roomTypes.some((t) => t.id === r.roomTypeId)) fail('invalid_input', `roomTypeId: ${r.roomTypeId}`);
  }
}

/** Bemor yotgan palata nofaol qilinmaydi va o'rinlari band o'rin raqamidan kam bo'lmaydi (`d.stays` — faol yotishlar). */
function checkOccupancy(d: Db, room: Db['rooms'][number]): void {
  const beds = d.stays.map((s) => (s.status === 'active' ? currentBed(s) : undefined)).filter((b) => !!b && !b.to && b.roomId === room.id);
  if (!beds.length) return;
  if (!room.active) fail('room_occupied', 'active');
  if (beds.some((b) => b!.bed > room.capacity)) fail('room_occupied', 'capacity');
}

/** Admin: katalog (preyskurant, tahlillar, palatalar), xodimlar, sozlamalar, mutaxassisliklar, toifalar, ulush foizlari. */
@Injectable()
export class AdminService {
  constructor(
    private readonly store: StoreService,
    private readonly sessions: SessionEvents,
  ) {}

  // ─────────────────────────── katalog ───────────────────────────

  /** Qo'shish yoki yangilash (id bo'yicha, butun yozuv almashtiriladi). */
  upsertCatalog(me: Staff, key: CatalogKey, id: ID, item: CatalogItem): Promise<CommandResponse<CatalogItem>> {
    if (item.id !== id) fail('invalid_input', 'id');
    if (key === 'protocols') {
      // natija kaliti `<shablon>.<maydon>`: id larda nuqta yo'q, maydon id lari takrorlanmaydi, tanlovda variant bor
      const problem = protocolProblem(item as ProtocolTemplate);
      if (problem) fail('invalid_input', `${problem.path}: ${problem.reason}`);
    }
    // palata: hozir yotgan bemorlar (nofaol qilinsa yoki o'rinlar kamaysa — palatalar xaritasidan "yo'qolmasin")
    const scope: Scope = key === 'rooms' ? { stays: { where: { status: 'active' } } } : {};
    return this.store.run(me, scope, (d) => {
      const value = plain(item);
      checkRefs(d, key, value);
      if (key === 'rooms') checkOccupancy(d, value as Db['rooms'][number]);
      const list = d[key] as CatalogItem[];
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list[i] = value;
      else list.push(value);
      return value;
    });
  }

  /**
   * O'chirish. Ishlatilayotgan yozuv (palatasi bor qavat / tur, bemor yotgan palata, xizmatga bog'langan yoki saqlangan
   * natijada qatnashgan UZI/EKG shabloni) — `in_use`.
   */
  removeCatalog(me: Staff, key: CatalogKey, id: ID): Promise<CommandResponse<null>> {
    // palata: statsionar tarixida bor-yo'qligi (o'rinlar tarixi — jsonb); xizmat: yo'llanmalarda bor-yo'qligi
    // (tarix, cheklar va natija blankalari xizmat nomini shundan oladi — o'chirilsa, nomi yo'qoladi)
    const scope: Scope =
      key === 'rooms'
        ? { stays: { where: { beds: Raw((alias) => `${alias} @> CAST(:seg AS jsonb)`, { seg: JSON.stringify([{ roomId: id }]) }) }, take: 1 } }
        : key === 'services'
          ? { orders: { where: { serviceId: id }, take: 1 } }
          : key === 'protocols'
            ? // natija kalitlari `<shablon>.<maydon>` — shu shablon kalitlari bor birinchi buyurtma
              { orders: { where: { protocol: Raw((alias) => `EXISTS (SELECT 1 FROM jsonb_object_keys(${alias} -> 'values') AS k WHERE starts_with(k, :prefix))`, { prefix: `${id}.` }) }, take: 1 } }
            : {};
    return this.store.run(me, scope, (d) => {
      if (key === 'services' && d.orders.some((o) => o.serviceId === id)) fail('in_use', 'orders');
      if (key === 'floors' && d.rooms.some((r) => r.floorId === id)) fail('in_use', 'rooms');
      if (key === 'roomTypes' && d.rooms.some((r) => r.roomTypeId === id)) fail('in_use', 'rooms');
      if (key === 'rooms' && d.stays.some((s) => s.beds.some((b) => b.roomId === id) || currentBed(s)?.roomId === id)) fail('in_use', 'stays');
      if (key === 'labTests' && d.services.some((s) => s.labTestId === id)) fail('in_use', 'services');
      if (key === 'protocols' && d.services.some((s) => s.protocolIds?.includes(id))) fail('in_use', 'services');
      if (key === 'protocols' && d.orders.some((o) => resultTemplateIds(o).includes(id))) fail('in_use', 'orders');
      const list = d[key] as CatalogItem[];
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
      return null;
    });
  }

  // ─────────────────────────── xodimlar ───────────────────────────

  /**
   * Xodimni qo'shish / tahrirlash. Parol — faqat yangisi qo'yilganda (yangi xodimga majburiy); xeshi saqlanadi.
   * Login va tabel raqami (FaceID) takrorlanmaydi.
   * O'zini nofaol qilish / admin rolidan olish mumkin emas; kamida bitta faol admin qoladi.
   */
  async saveStaff(me: Staff, id: ID, input: StaffInput): Promise<CommandResponse<Staff>> {
    if (input.id !== id) fail('invalid_input', 'id');
    const { password, ...rest } = plain(input);
    if (password && password.length < MIN_PASSWORD) fail('weak_password');
    const hash = password ? await hashPassword(password) : undefined;
    // tranzaksiya ichida (defer) yoziladi, muvaffaqiyatli tugagach — socket'lar uziladi
    let revoked = undefined as number | undefined;
    const response = await this.store.run(me, {}, (d, ctx) => {
      const existing = d.staff.find((s) => s.id === id);
      // katta hamshira — faqat hamshiralarni (qo'shish, tahrirlash, nofaol qilish, parol tiklash); ulush, ko'rik narxi
      // va mutaxassislik — admin qo'ygani qoladi
      if (me.role !== 'admin') {
        if (rest.role !== 'nurse' || (existing && existing.role !== 'nurse')) fail('forbidden', 'nurse_only');
        rest.sharePercent = existing?.sharePercent;
        rest.referralPercents = existing?.referralPercents;
        rest.consultPrice = existing?.consultPrice;
        rest.specialtyId = existing?.specialtyId;
        rest.specialty = existing?.specialty;
      }
      if (!existing && !hash) fail('weak_password');
      const login = rest.login.trim();
      if (d.staff.some((s) => s.id !== id && s.login.toLowerCase() === login.toLowerCase())) fail('login_taken');
      if (rest.employeeNo != null && d.staff.some((s) => s.id !== id && s.employeeNo === rest.employeeNo)) fail('employee_no_taken');
      if (id === me.id && (!rest.active || rest.role !== 'admin')) fail('self_action');
      const staff: Staff = {
        ...rest,
        login,
        fullName: rest.fullName.trim().replace(/\s+/g, ' '),
        phone: rest.phone.trim(),
        sharePercent: rest.sharePercent == null ? undefined : Math.max(0, Math.min(100, rest.sharePercent)),
        referralPercents: cleanPercents(rest.referralPercents),
        // FaceID — faqat tabel raqami bor, admin bo'lmagan xodimga (terminal shu raqam bilan yuboradi)
        faceId: rest.faceId && rest.employeeNo != null && rest.role !== 'admin' ? true : undefined,
        createdAt: existing?.createdAt ?? nowISO(),
      };
      if (staff.specialtyId) {
        const spec = need(
          d.specialties.find((s) => s.id === staff.specialtyId),
          'Mutaxassislik',
        );
        staff.specialty = { ...spec.name };
      }
      const i = d.staff.findIndex((s) => s.id === id);
      if (i >= 0) d.staff[i] = staff;
      else d.staff.push(staff);
      if (!d.staff.some((s) => s.role === 'admin' && s.active)) fail('last_admin');
      // parol tiklansa yoki xodim nofaol qilinsa — uning barcha eski tokenlari (ochiq ekranlari) bekor bo'ladi
      const revoke = !!existing && (!!hash || (existing.active && !staff.active));
      if (hash || revoke)
        ctx.defer(async (em) => {
          const out = await em
            .createQueryBuilder()
            .update(StaffRow)
            .set({ ...(hash && { passwordHash: hash }), ...(revoke && { tokenVersion: () => '"tokenVersion" + 1' }) })
            .where('id = :id', { id })
            .returning(['tokenVersion'])
            .execute();
          if (revoke) revoked = Number((out.raw as { tokenVersion: number }[])[0]?.tokenVersion);
        });
      return staff;
    });
    if (revoked !== undefined && Number.isFinite(revoked)) this.sessions.revoked(id, revoked);
    return response;
  }

  /** Xizmat ulushi foizi (null — standart foizga qaytarish). */
  setSharePercent(me: Staff, staffId: ID, percent: number | null): Promise<CommandResponse<null>> {
    return this.store.run(me, {}, (d) => {
      const s = need(
        d.staff.find((x) => x.id === staffId),
        'Xodim',
      );
      if (percent == null) delete s.sharePercent;
      else s.sharePercent = Math.max(0, Math.min(100, percent));
      return null;
    });
  }

  /** Vrachning toifa bo'yicha yo'llanma ulushi (faqat qo'yilganlari; bo'sh / null — hammasi standart). */
  setReferralPercents(me: Staff, staffId: ID, percents: CategoryPercents | null): Promise<CommandResponse<null>> {
    return this.store.run(me, {}, (d) => {
      const s = need(
        d.staff.find((x) => x.id === staffId),
        'Xodim',
      );
      const clean = cleanPercents(percents);
      if (clean) s.referralPercents = clean;
      else delete s.referralPercents;
      return null;
    });
  }

  // ─────────────────────────── sozlamalar ───────────────────────────

  updateSettings(me: Staff, body: PatchBody<SettingsPatch>): Promise<CommandResponse<null>> {
    return this.store.run(me, {}, (d) => {
      const patch = plain(body.patch);
      applyPatch(d.settings, patch, body.unset);
      if (patch.referralPercents !== undefined) {
        const clean = cleanPercents(d.settings.referralPercents);
        if (clean) d.settings.referralPercents = clean;
        else delete d.settings.referralPercents;
      }
      return null;
    });
  }

  // ─────────────────────────── mutaxassisliklar ───────────────────────────

  /** Qo'shish / yangilash. Nomi o'zgarsa — unga bog'langan barcha xodimlarda ham yangilanadi. */
  saveSpecialty(me: Staff, id: ID, item: Specialty): Promise<CommandResponse<Specialty>> {
    if (item.id !== id) fail('invalid_input', 'id');
    return this.store.run(me, {}, (d) => {
      const value = plain(item);
      const i = d.specialties.findIndex((x) => x.id === id);
      if (i >= 0) d.specialties[i] = value;
      else d.specialties.push(value);
      for (const s of d.staff) if (s.specialtyId === id) s.specialty = { ...value.name };
      return value;
    });
  }

  /** O'chirish — faqat hech bir xodimga biriktirilmagan bo'lsa (aks holda nofaol qilinadi). */
  removeSpecialty(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, {}, (d) => {
      if (d.staff.some((s) => s.specialtyId === id)) fail('specialty_in_use');
      d.specialties = d.specialties.filter((x) => x.id !== id);
      return null;
    });
  }

  // ─────────────────────────── xizmat toifalari ───────────────────────────

  /** Admin qo'shgan toifani qo'shish / yangilash (o'rnatilgan toifa id si band). */
  saveCategory(me: Staff, id: ID, item: ServiceCategoryDef): Promise<CommandResponse<ServiceCategoryDef>> {
    if (item.id !== id) fail('invalid_input', 'id');
    if (isBuiltinCategory(id)) fail('invalid_input', `builtin: ${id}`);
    return this.store.run(me, {}, (d) => {
      const value = plain(item);
      const i = d.categories.findIndex((x) => x.id === id);
      if (i >= 0) d.categories[i] = value;
      else d.categories.push(value);
      return value;
    });
  }

  /** O'chirish — faqat xizmati ham, yo'llanmasi ham bo'lmasa (aks holda nofaol qilinadi). */
  removeCategory(me: Staff, id: ID): Promise<CommandResponse<null>> {
    return this.store.run(me, { orders: { where: { category: id }, take: 1 } }, (d) => {
      if (d.services.some((s) => s.category === id)) fail('category_has_services');
      if (d.orders.some((o) => o.category === id)) fail('category_has_orders');
      d.categories = d.categories.filter((x) => x.id !== id);
      return null;
    });
  }
}
