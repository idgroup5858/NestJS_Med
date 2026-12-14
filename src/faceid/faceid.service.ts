import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DataSource, EntityManager, IsNull, Not } from 'typeorm';
import { fail } from '../common/errors';
import { uid } from '../common/uid';
import { SettingsRow, StaffRow } from '../database/entities';
import type { FaceIdState } from '../domain/api';
import type { ClinicSettings, Role } from '../domain/types';
import { FaceIdEventRow, HrLinkRow } from './faceid.entities';
import type { HrEventDto } from './faceid.dto';
import { faceIdAllows, hrKeyHint, isFaceIdStatus, parseEmployeeNo, type FaceIdNeed } from './faceid.rules';

/** `hr_link.seenAt` har so'rovda yozilmasin. */
const HR_SEEN_WRITE_MS = 30_000;
/** Sozlamalardagi "oxirgi o'tishlar" ro'yxati. */
const RECENT_LIMIT = 10;

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * FaceID (2026-12-12, NYFF kassasidagidek): klinikadagi HR tizimi (Vita Med HR) yuborgan «Kirish» / «Chiqish» lar va
 * tekshiruv. FaceID belgilangan xodim (`Staff.faceId`, admindan tashqari) tizimga terminaldan o'tib kiradi, hamshira
 * smenani «Kirish» bilan ochadi, «Chiqish» bilan yopadi (`faceid.rules.ts`). Sozlamalardagi umumiy tugma
 * (`faceIdRequired`) — avariya uchun: terminal yoki HR ishlamasa admin uni o'chiradi va hech kim tekshirilmaydi.
 */
@Injectable()
export class FaceIdService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  // ───────────────────────── HR kaliti ─────────────────────────

  private link(em: EntityManager = this.ds.manager): Promise<HrLinkRow | null> {
    return em.findOneBy(HrLinkRow, { id: 1 });
  }

  /** Admin: HR kaliti (yo'q bo'lsa — yaratiladi). */
  async hrKey(): Promise<string> {
    return (await this.link())?.key ?? this.regenerateKey();
  }

  /** Admin: yangi kalit — eskisi bilan HR endi ulana olmaydi. */
  async regenerateKey(): Promise<string> {
    const key = `med.${randomBytes(24).toString('base64url')}`;
    await this.ds.query(`INSERT INTO "hr_link" ("id", "key") VALUES (1, $1) ON CONFLICT ("id") DO UPDATE SET "key" = EXCLUDED."key"`, [key]);
    return key;
  }

  /** HR so'rovidagi kalit to'g'rimi (vaqt bo'yicha bilinmaydigan solishtirish). */
  async verifyKey(key: string): Promise<boolean> {
    const stored = (await this.link())?.key;
    return !!stored && !!key && timingSafeEqual(digest(stored), digest(key));
  }

  /** HR tirikligi — Sozlamalarda ("HR: 3 daqiqa oldin"). */
  private async touch(now: Date): Promise<void> {
    await this.ds.query(`UPDATE "hr_link" SET "seenAt" = $1 WHERE "id" = 1 AND ("seenAt" IS NULL OR "seenAt" < $2)`, [
      now,
      new Date(now.getTime() - HR_SEEN_WRITE_MS),
    ]);
  }

  // ───────────────────────── HR tizimidan ─────────────────────────

  /** HR sozlamalaridagi "Sinov" va har 5 daqiqadagi "tirikman" — klinika nomi bilan. */
  async ping(now = new Date()): Promise<{ clinic: { name: string } }> {
    const settings = await this.settings();
    await this.touch(now);
    return { clinic: { name: settings.name } };
  }

  /**
   * HR yuborgan o'tishlar: faqat «Kirish» / «Chiqish» va tabel raqami faol xodimnikiga mos kelganlari saqlanadi.
   * Takrori (HR qayta yuborsa) tashlanadi. Kelajakdagi vaqt (terminal soati oldinda) — qabul qilingan vaqt bilan.
   */
  async ingest(events: HrEventDto[], now = new Date()): Promise<{ saved: number; ignored: number }> {
    const em = this.ds.manager;
    const staff = await em.find(StaffRow, { where: { active: true, employeeNo: Not(IsNull()) }, select: { id: true, employeeNo: true } });
    const staffByNo = new Map(staff.map((s) => [s.employeeNo!, s.id]));

    const values: FaceIdEventRow[] = [];
    for (const event of events) {
      const employeeNo = parseEmployeeNo(event.employeeNo);
      const staffId = employeeNo === null ? undefined : staffByNo.get(employeeNo);
      const at = Date.parse(event.occurredAt);
      if (!staffId || employeeNo === null || !isFaceIdStatus(event.status) || !Number.isFinite(at)) continue;
      values.push({
        id: uid('fev'),
        staffId,
        employeeNo,
        status: event.status,
        occurredAt: new Date(Math.min(at, now.getTime())),
        receivedAt: now,
        device: (event.device ?? '').trim().slice(0, 100),
      });
    }
    let saved = 0;
    if (values.length > 0) {
      const result = await em.createQueryBuilder().insert().into(FaceIdEventRow).values(values).orIgnore().returning(['id']).execute();
      saved = (result.raw as unknown[]).length;
    }
    await this.touch(now);
    return { saved, ignored: events.length - saved };
  }

  // ───────────────────────── tekshiruv ─────────────────────────

  private async settings(em: EntityManager = this.ds.manager): Promise<ClinicSettings> {
    return (await em.findOneByOrFail(SettingsRow, { id: 1 })).data as ClinicSettings;
  }

  /**
   * Xodim [need] ni qila oladimi — oxirgi «Kirish» / «Chiqish» bo'yicha (`faceIdAllows`). Bo'lmasa —
   * `faceid_checkin_required` (kirish, smena ochish) yoki `faceid_checkout_required` (smena yopish). FaceID yoqilganini
   * chaqiruvchi tekshiradi ([assertLogin] — o'zi).
   */
  async assert(need: FaceIdNeed, staffId: string, em: EntityManager = this.ds.manager, now = new Date()): Promise<void> {
    const last = await em.findOne(FaceIdEventRow, {
      where: { staffId },
      order: { occurredAt: 'DESC', receivedAt: 'DESC', id: 'DESC' },
    });
    if (faceIdAllows(need, last, now)) return;
    fail(need === 'close' ? 'faceid_checkout_required' : 'faceid_checkin_required');
  }

  /**
   * Tizimga kirish: FaceID belgilangan xodim (`staff.faceId`, admin emas) terminaldan o'tgan bo'lishi kerak —
   * Sozlamalardagi umumiy tugma (`faceIdRequired`) yoqilgan bo'lsa.
   */
  async assertLogin(staff: { id: string; role: Role | string; faceId?: boolean | null }, now = new Date()): Promise<void> {
    if (!staff.faceId || staff.role === 'admin') return;
    if (!(await this.settings()).faceIdRequired) return;
    await this.assert('login', staff.id, this.ds.manager, now);
  }

  // ───────────────────────── admin ─────────────────────────

  async state(): Promise<FaceIdState> {
    const link = await this.link();
    const recent = await this.ds.manager.find(FaceIdEventRow, { order: { receivedAt: 'DESC', occurredAt: 'DESC' }, take: RECENT_LIMIT });
    return {
      keyHint: link ? hrKeyHint(link.key) : null,
      hrSeenAt: link?.seenAt ? link.seenAt.toISOString() : null,
      recent: recent.map((e) => ({
        staffId: e.staffId,
        employeeNo: e.employeeNo,
        status: e.status,
        occurredAt: e.occurredAt.toISOString(),
        device: e.device,
      })),
    };
  }
}
