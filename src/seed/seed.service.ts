import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isDemo } from '../common/demo';
import { OrderRow, PatientRow, PaymentRow, StaffRow, StayRow, VisitRow } from '../database/entities';
import { transaction } from '../database/transaction';
import { PatchBus } from '../store/patch-bus';
import { writeSeed } from './write-seed';

/** Birinchi administrator paroli (demo o'chiq bo'lsa) — kamida shuncha belgi. */
const ADMIN_PASSWORD_MIN = 8;

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Seed');

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly bus: PatchBus,
  ) {}

  /**
   * Birinchi ishga tushish (baza butunlay bo'sh): `DEMO=1` — demo ma'lumotlar; aks holda — katalog va bitta
   * administrator (`admin`, paroli `.env: ADMIN_PASSWORD`). `SEED_ON_EMPTY=0` — hech narsa yozilmaydi.
   * Xodimlar jadvali bo'sh-u, boshqa jadvallarda ma'lumot bo'lsa (qisman tiklangan zaxira) — hech narsa o'chirilmaydi.
   */
  async onApplicationBootstrap() {
    if (process.env.SEED_ON_EMPTY === '0') return;
    const m = this.ds.manager;
    if ((await m.count(StaffRow)) > 0) return;
    const other = await Promise.all([PatientRow, VisitRow, OrderRow, PaymentRow, StayRow].map((e) => m.count(e)));
    if (other.some((n) => n > 0)) {
      this.logger.error("Xodimlar jadvali bo'sh, lekin bazada bemorlar / to'lovlar bor — avtomatik to'ldirish o'tkazib yuborildi");
      return;
    }
    if (isDemo()) {
      await this.reset();
      this.logger.log("Baza bo'sh edi — demo ma'lumotlar yaratildi (parol: 1234)");
      return;
    }
    const adminPassword = process.env.ADMIN_PASSWORD ?? '';
    if (adminPassword.length < ADMIN_PASSWORD_MIN)
      throw new Error(
        `Baza bo'sh va demo rejimi o'chiq: birinchi administrator uchun .env da ADMIN_PASSWORD bering (kamida ${ADMIN_PASSWORD_MIN} belgi) yoki DEMO=1`,
      );
    const rev = await transaction(this.ds, (em) => writeSeed(em, { demo: false, adminPassword }));
    this.bus.publish({ rev, reload: true });
    this.logger.log("Baza bo'sh edi — katalog va administrator (login: admin) yaratildi");
  }

  /** Demo ma'lumotlarni boshidan yaratish; ochiq ekranlar `reload` olib, snapshot'ni qaytadan yuklaydi. */
  async reset(): Promise<number> {
    const rev = await transaction(this.ds, (em) => writeSeed(em, { demo: true }));
    this.bus.publish({ rev, reload: true });
    return rev;
  }
}
