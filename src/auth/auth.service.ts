import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { DataSource, Raw } from 'typeorm';
import { isDemo } from '../common/demo';
import { fail } from '../common/errors';
import type { CommandResponse, LoginInfo, LoginResponse, PasswordResponse } from '../domain/api';
import type { ChangePasswordInput, ProfileInput } from '../domain/inputs';
import type { Staff } from '../domain/types';
import { HIDDEN_COLUMNS, StaffRow } from '../database/entities';
import { FaceIdService } from '../faceid/faceid.service';
import { toDomainRow } from '../store/mapper';
import { StoreService } from '../store/store.service';
import type { StaffTokenPayload } from './auth.types';
import { deviceKey, readDevice, rememberLogin, signDevice, type DeviceCookie } from './device-cookie';
import { LoginAttempts, loginKeys } from './login-attempts';
import { hashPassword, MIN_PASSWORD, verifyPassword } from './password';
import { SessionEvents } from './session-events';

export { isDemo };

/** Klinikada smena 24 soatgacha — token shuncha amal qiladi (keyin qayta kirish). */
const TOKEN_TTL = '24h';

/** Socket uchun tekshirilgan token: xodim, token versiyasi va muddati (ms, epoch). */
export interface SocketAuth {
  staff: Staff;
  ver: number;
  expiresAt: number | null;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger('Auth');
  private secret = '';
  /** qurilma cookie'si imzosi kaliti (JWT kalitidan ajratib olinadi) */
  private deviceKey: Buffer = Buffer.alloc(0);
  /** noma'lum login uchun ham bcrypt tekshiruvi bo'lsin (javob vaqtidan qaysi login borligi bilinmasin) */
  private dummyHash = '';

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly jwt: JwtService,
    private readonly store: StoreService,
    private readonly attempts: LoginAttempts,
    private readonly sessions: SessionEvents,
    private readonly faceId: FaceIdService,
  ) {}

  async onModuleInit() {
    const fromEnv = process.env.JWT_SECRET?.trim();
    if (fromEnv) this.secret = fromEnv;
    else {
      this.secret = randomBytes(32).toString('hex');
      this.logger.warn("JWT_SECRET .env da yo'q — vaqtinchalik kalit (server qayta ishga tushsa, hamma qayta kiradi)");
    }
    this.deviceKey = deviceKey(this.secret);
    this.dummyHash = await hashPassword(randomBytes(16).toString('hex'));
  }

  private toStaff(row: StaffRow): Staff {
    const meta = this.ds.getMetadata(StaffRow);
    return toDomainRow(meta, row as unknown as Record<string, unknown>, HIDDEN_COLUMNS.staff) as unknown as Staff;
  }

  private findByLogin(login: string): Promise<StaffRow | null> {
    const key = login.trim().toLowerCase();
    return this.ds.manager.findOneBy(StaffRow, { login: Raw((alias) => `LOWER(${alias}) = :key`, { key }) });
  }

  private sign(staffId: string, ver: number): Promise<string> {
    const payload: StaffTokenPayload = { typ: 'staff', sub: staffId, ver };
    return this.jwt.signAsync(payload, { secret: this.secret, expiresIn: TOKEN_TTL });
  }

  /**
   * Login + parol. Nofaol xodim ham, noma'lum login ham "noto'g'ri" javobini oladi va bir xil vaqt oladi (qaysi login
   * borligi bilinmasin). Noto'g'ri urinishlar chegarasi (`LoginAttempts`, `loginKeys`): [device] — so'rovdagi haqiqiy
   * qurilma cookie'si (`device`); unda shu login bo'lsa — qurilma + login bo'yicha, aks holda IP + login va login
   * bo'yicha umumiy.
   * Sozlamalarda FaceID yoqilgan bo'lsa — login va parol to'g'ri bo'lgandan keyin xodim (admindan tashqari) terminalda
   * «Kirish» bosgan bo'lishi kerak (`faceid_checkin_required`; noto'g'ri urinish deb sanalmaydi).
   */
  async login(login: string, password: string, ip = '', device: DeviceCookie | null = null): Promise<LoginResponse> {
    const settle = this.attempts.begin(loginKeys(login.trim().toLowerCase(), ip, device)) ?? fail('too_many_attempts');
    // undefined — tekshiruv tugamadi (baza xatosi): noto'g'ri urinish deb hisoblanmaydi
    let good: boolean | undefined;
    let row: StaffRow | null = null;
    try {
      row = await this.findByLogin(login);
      const ok = await verifyPassword(password, row?.passwordHash || this.dummyHash);
      good = !!row && row.active && !!row.passwordHash && ok;
    } finally {
      settle(good !== false);
    }
    if (!good || !row) fail('wrong_login');
    await this.faceId.assertLogin(row);
    return { token: await this.sign(row.id, row.tokenVersion), staff: this.toStaff(row) };
  }

  /** So'rovdagi qurilma cookie'si (`Cookie` sarlavhasi): imzosi to'g'ri va muddati o'tmagan bo'lsa, aks holda `null`. */
  device(cookieHeader: string | string[] | undefined, now = Date.now()): DeviceCookie | null {
    return readDevice(cookieHeader, this.deviceKey, now);
  }

  /** Muvaffaqiyatli kirishdan keyin qurilma cookie'sining yangi qiymati (qurilma id saqlanadi, login ro'yxat boshida). */
  deviceCookie(device: DeviceCookie | null, login: string, now = Date.now()): string {
    return signDevice(rememberLogin(device, login.trim().toLowerCase(), now), this.deviceKey);
  }

  /**
   * Token → xodim qatori. Imzo / muddat / format noto'g'ri, xodim nofaol yoki token versiyasi eskirgan (parol
   * almashtirilgan) — `null`. Baza xatosi esa tashlanadi (500 — sessiya tugamaydi, keyin qayta urinish mumkin).
   */
  private async check(token: string): Promise<{ row: StaffRow; payload: StaffTokenPayload } | null> {
    let payload: StaffTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<StaffTokenPayload>(token, { secret: this.secret });
    } catch {
      return null;
    }
    if (payload?.typ !== 'staff' || typeof payload.sub !== 'string') return null;
    const row = await this.ds.manager.findOneBy(StaffRow, { id: payload.sub });
    if (!row || !row.active || (payload.ver ?? 0) !== row.tokenVersion) return null;
    return { row, payload };
  }

  /** Token → xodim (har so'rovda bazadan: nofaol qilinsa yoki paroli almashtirilsa — darhol `null`). */
  async verify(token: string): Promise<Staff | null> {
    const found = await this.check(token);
    return found ? this.toStaff(found.row) : null;
  }

  /** Socket ulanishi uchun: xodim, token versiyasi (bekor qilinganda uzish uchun) va muddati. */
  async verifySocket(token: string): Promise<SocketAuth | null> {
    const found = await this.check(token);
    if (!found) return null;
    const exp = found.payload.exp;
    return { staff: this.toStaff(found.row), ver: found.row.tokenVersion, expiresAt: typeof exp === 'number' ? exp * 1000 : null };
  }

  async loginInfo(): Promise<LoginInfo> {
    const s = await this.store.settings();
    const info: LoginInfo = { clinic: { name: s.name, legalName: s.legalName, address: s.address, phone: s.phone }, demo: isDemo() };
    if (s.faceIdRequired) info.faceIdRequired = true;
    if (info.demo) {
      const staff = (await this.store.read('staff', { where: { active: true } })) as unknown as Staff[];
      info.staff = staff.map((x) => ({ id: x.id, fullName: x.fullName, role: x.role, login: x.login, ...(x.specialty && { specialty: x.specialty }) }));
    }
    return info;
  }

  /** O'z profili: F.I.Sh., telefon, rasm (rol, login, ulush — faqat administrator). */
  updateProfile(actor: Staff, input: ProfileInput): Promise<CommandResponse<null>> {
    const fullName = input.fullName.trim().replace(/\s+/g, ' ');
    if (fullName.split(' ').length < 2) fail('invalid_input', 'fullName');
    return this.store.run(actor, {}, (d) => {
      const me = d.staff.find((s) => s.id === actor.id) ?? fail('not_found', 'Xodim');
      me.fullName = fullName;
      me.phone = input.phone.trim();
      me.photo = input.photo || undefined;
      return null;
    });
  }

  /**
   * Parolni almashtirish. Xodimning barcha eski tokenlari (boshqa kompyuter / tab'lar) bekor bo'ladi, shu tab yangi
   * token bilan davom etadi. Joriy parolni terib ko'rish ham cheklangan (`LoginAttempts`).
   */
  async changePassword(actor: Staff, input: ChangePasswordInput): Promise<PasswordResponse> {
    const key = `password|${actor.id}`;
    if (this.attempts.blocked(key)) fail('too_many_attempts');
    if (input.next.length < MIN_PASSWORD) fail('weak_password');
    const settle = this.attempts.begin(key) ?? fail('too_many_attempts');
    let row: StaffRow | null = null;
    // undefined — tekshiruv tugamadi (baza xatosi) yoki xodim yo'q: noto'g'ri urinish deb hisoblanmaydi
    let good: boolean | undefined;
    try {
      row = await this.ds.manager.findOneBy(StaffRow, { id: actor.id });
      if (row) good = await verifyPassword(input.current, row.passwordHash);
    } finally {
      settle(good !== false);
    }
    if (!row) fail('not_found', 'Xodim');
    if (!good) fail('wrong_password');
    if (input.current === input.next) fail('same_password');
    const out = await this.ds
      .createQueryBuilder()
      .update(StaffRow)
      .set({ passwordHash: await hashPassword(input.next), tokenVersion: () => '"tokenVersion" + 1' })
      .where('id = :id', { id: actor.id })
      .returning(['tokenVersion'])
      .execute();
    const ver = Number((out.raw as { tokenVersion: number }[])[0]?.tokenVersion ?? row.tokenVersion + 1);
    this.sessions.revoked(actor.id, ver);
    return { ok: true, token: await this.sign(actor.id, ver) };
  }
}
