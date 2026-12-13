import { Injectable } from '@nestjs/common';
import type { DeviceCookie } from './device-cookie';

/** Urinishlar kaliti va uning chegarasi (berilmasa — `LoginAttempts.LIMIT`). */
export interface AttemptKey {
  key: string;
  limit?: number;
}

/**
 * Noto'g'ri parol urinishlari, 15 daqiqalik oynada; chegaraga yetsa — oyna o'tguncha `too_many_attempts`. To'g'ri
 * kirish hisoblanmaydi. Kalitlar:
 *  - kirish, ishonchli qurilmadan (qurilma cookie'sida shu login bor — `device-cookie.ts`): qurilma + login — 10 ta;
 *  - kirish, boshqa mijozlar: IP + login — 10 ta VA login bo'yicha (barcha ishonchsiz mijozlar birga) — 30 ta.
 *    Klinika bitta tashqi IP orqali ishlasa, hamkasbining loginiga parol terib ko'rgan odam uni faqat notanish
 *    brauzerlarda bloklay oladi — xodim o'z kompyuteridan kiraveradi; ko'p IP dan terib ko'rish ham sekinlashadi;
 *  - parolni almashtirish: xodim bo'yicha — 10 ta.
 * Hisob xotirada (server qayta ishga tushsa — boshidan). `.env: THROTTLE=off` — o'chiq (testlar).
 */
@Injectable()
export class LoginAttempts {
  static readonly LIMIT = 10;
  /** login bo'yicha, barcha ishonchsiz (qurilma cookie'siz) mijozlar uchun umumiy chegara */
  static readonly LIMIT_UNTRUSTED = 30;
  static readonly WINDOW_MS = 15 * 60_000;
  private static readonly MAX_KEYS = 10_000;

  private readonly failures = new Map<string, number[]>();
  /** tekshirilayotgan (javobi hali yo'q) urinishlar: parallel so'rovlar ham chegaraga kiradi */
  private readonly pending = new Map<string, number>();

  private off(): boolean {
    return process.env.THROTTLE === 'off';
  }

  /** Oynadagi urinishlar (eskilari tashlanadi). */
  private recent(key: string, now: number): number[] {
    const list = (this.failures.get(key) ?? []).filter((at) => now - at < LoginAttempts.WINDOW_MS);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  blocked(key: string, now = Date.now(), limit = LoginAttempts.LIMIT): boolean {
    return !this.off() && this.recent(key, now).length + (this.pending.get(key) ?? 0) >= limit;
  }

  /**
   * Urinishni boshlash (birinchi `await` dan OLDIN chaqiriladi): kalitlardan biri chegaraga yetgan bo'lsa — `null`
   * va hech biri band qilinmaydi; aks holda hammasi birga band qilinadi va natijani aytadigan funksiya qaytadi
   * (`false` — noto'g'ri parol, har bir kalitga urinish boshlangan vaqt [now] bilan yoziladi). Shunda bir vaqtda
   * yuborilgan ko'p so'rov ham chegaradan oshib keta olmaydi.
   */
  begin(keys: string | readonly (string | AttemptKey)[], now = Date.now()): ((ok: boolean) => void) | null {
    if (this.off()) return () => undefined;
    const list = LoginAttempts.normalize(keys);
    if (list.some(({ key, limit }) => this.blocked(key, now, limit))) return null;
    for (const { key } of list) this.pending.set(key, (this.pending.get(key) ?? 0) + 1);
    let settled = false;
    return (ok) => {
      if (settled) return;
      settled = true;
      for (const { key } of list) {
        const left = (this.pending.get(key) ?? 1) - 1;
        if (left > 0) this.pending.set(key, left);
        else this.pending.delete(key);
        if (!ok) this.failed(key, now);
      }
    };
  }

  failed(key: string, now = Date.now()): void {
    if (this.off()) return;
    const list = this.recent(key, now);
    list.push(now);
    this.failures.set(key, list);
    if (this.failures.size > LoginAttempts.MAX_KEYS) this.shrink(now);
  }

  /** Bir xil kalit ikki marta berilsa — bittasi (kichik chegarasi bilan). */
  private static normalize(keys: string | readonly (string | AttemptKey)[]): Required<AttemptKey>[] {
    const byKey = new Map<string, number>();
    for (const item of typeof keys === 'string' ? [keys] : keys) {
      const { key, limit = LoginAttempts.LIMIT } = typeof item === 'string' ? { key: item } : item;
      byKey.set(key, Math.min(limit, byKey.get(key) ?? Infinity));
    }
    return [...byKey].map(([key, limit]) => ({ key, limit }));
  }

  /** Xotira cheklangan: avval eskirganlari, keyin eng eski kalitlar tashlanadi. */
  private shrink(now: number): void {
    for (const key of [...this.failures.keys()]) this.recent(key, now);
    let extra = this.failures.size - LoginAttempts.MAX_KEYS;
    for (const key of this.failures.keys()) {
      if (extra-- <= 0) break;
      this.failures.delete(key);
    }
  }
}

/**
 * Kirish urinishi kalitlari ([login] — kichik harf, bo'shliqlarsiz). Qurilma cookie'sida shu login bo'lsa — faqat
 * shu qurilma + login; aks holda IP + login va login bo'yicha umumiy (`LIMIT_UNTRUSTED`).
 */
export function loginKeys(login: string, ip: string, device: DeviceCookie | null): AttemptKey[] {
  if (device?.l.includes(login)) return [{ key: `login-dev|${device.d}|${login}` }];
  return [{ key: `login|${ip}|${login}` }, { key: `login-any|${login}`, limit: LoginAttempts.LIMIT_UNTRUSTED }];
}
