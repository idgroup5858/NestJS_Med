import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Qurilma cookie'si (OWASP «device cookies»). Klinika VPS da turganda hamma kompyuter bitta tashqi IP dan chiqadi:
 * hamkasbining loginiga noto'g'ri parol terib ko'rgan odam uni bloklab qo'ymasin. Shu login ilgari muvaffaqiyatli
 * kirgan brauzer «ishonchli» — uning xatolari shu qurilma + login bo'yicha alohida sanaladi (`loginKeys`).
 *
 * Qiymat: `base64url(JSON { v: 1, d, l, t })` + `.` + `base64url(HMAC-SHA256(kalit, birinchi qism))`; kalit —
 * `HMAC-SHA256(JWT_SECRET, 'device-cookie')` (token imzosi bilan aralashmaydi). Buzilgan, soxta yoki 180 kundan eski
 * cookie — yo'q deb hisoblanadi. HttpOnly, `Path=/api/auth`, `SameSite=Strict`, HTTPS da — `Secure`.
 */
export interface DeviceCookie {
  v: 1;
  /** qurilma (brauzer) id — tasodifiy; cookie qayta berilganda saqlanadi */
  d: string;
  /** shu brauzerdan muvaffaqiyatli kirgan loginlar (kichik harf), eng yangisi boshida, `DEVICE_MAX_LOGINS` tagacha */
  l: string[];
  /** berilgan vaqt (ms, epoch) — har muvaffaqiyatli kirishda yangilanadi */
  t: number;
}

export const DEVICE_COOKIE = 'med_device';
export const DEVICE_COOKIE_PATH = '/api/auth';
/** amal qilish muddati — 180 kun (oxirgi muvaffaqiyatli kirishdan) */
export const DEVICE_TTL_MS = 180 * 24 * 3600_000;
export const DEVICE_MAX_LOGINS = 20;
/** server soati orqaga surilsa: shuncha «kelajakdagi» `t` ham qabul qilinadi */
const CLOCK_SKEW_MS = 24 * 3600_000;
/** cookie qiymatining eng katta uzunligi (20 ta 64 belgili login ham sig'adi) */
const MAX_VALUE = 4096;
const MAX_LOGIN = 64;
const B64URL = /^[A-Za-z0-9_-]+$/;
const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

/** Imzo kaliti — JWT kalitidan ajratib olinadi. */
export function deviceKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('device-cookie').digest();
}

const mac = (key: Buffer, data: string): string => createHmac('sha256', key).update(data).digest('base64url');

export function signDevice(device: DeviceCookie, key: Buffer): string {
  const body = Buffer.from(JSON.stringify(device), 'utf8').toString('base64url');
  return `${body}.${mac(key, body)}`;
}

/** Imzo, format va muddat tekshiriladi; biror narsa noto'g'ri bo'lsa — `null` (cookie yo'q deb hisoblanadi). */
export function verifyDevice(value: string, key: Buffer, now = Date.now()): DeviceCookie | null {
  if (!value || value.length > MAX_VALUE) return null;
  const dot = value.indexOf('.');
  if (dot <= 0 || dot !== value.lastIndexOf('.')) return null;
  const body = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  if (!B64URL.test(body) || !B64URL.test(sig)) return null;
  const expected = Buffer.from(mac(key, body));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const { v, d, l, t } = data as Record<string, unknown>;
  if (v !== 1 || typeof d !== 'string' || !DEVICE_ID.test(d)) return null;
  if (!Array.isArray(l) || !l.every((x) => typeof x === 'string' && x.length > 0 && x.length <= MAX_LOGIN)) return null;
  if (typeof t !== 'number' || !Number.isFinite(t)) return null;
  // muddati o'tgan yoki «kelajakdan» (soat bilan muammo) — yo'q deb hisoblanadi
  if (now - t >= DEVICE_TTL_MS || t - now > CLOCK_SKEW_MS) return null;
  return { v: 1, d, l: (l as string[]).slice(0, DEVICE_MAX_LOGINS), t };
}

/** `Cookie` sarlavhasidagi [name] nomli cookie qiymatlari (turli `Path` bilan bir nechta bo'lishi mumkin). */
export function cookieValues(header: string | string[] | undefined, name: string): string[] {
  if (!header) return [];
  const raw = Array.isArray(header) ? header.join('; ') : header;
  const out: string[] = [];
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== name) continue;
    let value = part.slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      value = decodeURIComponent(value);
    } catch {
      // foiz-kodlash buzilgan — qiymat o'zicha (imzo tekshiruvi baribir o'tmaydi)
    }
    out.push(value);
  }
  return out;
}

/** So'rovdagi birinchi haqiqiy qurilma cookie'si; yo'q / buzilgan / soxta / eskirgan bo'lsa — `null`. */
export function readDevice(header: string | string[] | undefined, key: Buffer, now = Date.now()): DeviceCookie | null {
  for (const value of cookieValues(header, DEVICE_COOKIE)) {
    const device = verifyDevice(value, key, now);
    if (device) return device;
  }
  return null;
}

/**
 * Muvaffaqiyatli kirishdan keyingi cookie: qurilma id saqlanadi (cookie bo'lmasa — yangi), login ro'yxat boshiga
 * o'tadi, eng eskilari `DEVICE_MAX_LOGINS` dan oshsa tashlanadi. [login] — kichik harf, bo'shliqlarsiz.
 */
export function rememberLogin(device: DeviceCookie | null, login: string, now = Date.now()): DeviceCookie {
  return {
    v: 1,
    d: device?.d ?? randomBytes(16).toString('base64url'),
    l: [login, ...(device?.l ?? []).filter((x) => x !== login)].slice(0, DEVICE_MAX_LOGINS),
    t: now,
  };
}
