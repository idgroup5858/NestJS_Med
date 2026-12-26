import { randomInt } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/**
 * «Apparatlar» sozlamalari (`.env`, hammasi ixtiyoriy):
 *   DEVICES=off               — qabul qiluvchilar ishga tushmaydi (testlar)
 *   DEVICES_DIR               — fayllar papkasi (standart: `device-files`, backend papkasida)
 *   DEVICES_FTP_PORT          — EKG FTP porti (standart 21: EDAN apparatida port sozlanmaydi)
 *   DEVICES_FTP_USER          — FTP login (standart `EDANDAT`)
 *   DEVICES_FTP_PASSWORD      — FTP parol (standart `EDANDAT`)
 *   DEVICES_FTP_PASV          — passiv portlar (standart `50000-50010`; firewall'da ochiq bo'lishi kerak)
 *   DEVICES_DICOM_PORT        — UZI DICOM porti (standart 11112)
 *   DEVICES_DICOM_AET         — serverning AE nomi (standart `VITAMED`)
 *   DEVICES_ALLOW             — faqat shu IP lardan (vergul bilan); bo'sh — hamma
 */

export interface DevicesConfig {
  enabled: boolean;
  dir: string;
  ftp: { port: number; user: string; envPassword?: string; pasvMin: number; pasvMax: number; maxBytes: number };
  dicom: { port: number; aeTitle: string };
  allow: string[];
}

/**
 * EDAN apparatidagi zavod login/paroli. Klinikadagi apparat ruscha, klaviaturasida lotin harfi yo'q — login/parol
 * maydoniga faqat raqam yoziladi, shuning uchun server apparatga moslanadi (internetdan himoya — `DEVICES_ALLOW`).
 */
const EDAN_FTP_DEFAULT = 'EDANDAT';

const intOf = (value: string | undefined, fallback: number, min = 0, max = 65535): number => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

export function devicesConfig(env: NodeJS.ProcessEnv = process.env): DevicesConfig {
  const dir = env.DEVICES_DIR?.trim() || 'device-files';
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(env.DEVICES_FTP_PASV?.trim() ?? '');
  let pasvMin = range ? intOf(range[1], 50000, 1) : 50000;
  let pasvMax = range ? intOf(range[2], 50010, 1) : 50010;
  if (pasvMax < pasvMin) [pasvMin, pasvMax] = [pasvMax, pasvMin];
  return {
    enabled: env.DEVICES !== 'off',
    dir: isAbsolute(dir) ? dir : resolve(process.cwd(), dir),
    ftp: {
      port: intOf(env.DEVICES_FTP_PORT, 21),
      user: env.DEVICES_FTP_USER?.trim() || EDAN_FTP_DEFAULT,
      envPassword: env.DEVICES_FTP_PASSWORD?.trim() || EDAN_FTP_DEFAULT,
      pasvMin,
      pasvMax,
      maxBytes: 50 * 1024 * 1024,
    },
    dicom: {
      port: intOf(env.DEVICES_DICOM_PORT, 11112),
      aeTitle: (env.DEVICES_DICOM_AET?.trim() || 'VITAMED').toUpperCase().slice(0, 16),
    },
    allow: (env.DEVICES_ALLOW ?? '')
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean),
  };
}

/** Apparat klaviaturasida terish oson: kichik lotin harflari va raqamlar (o'xshashlari — l, 1, o, 0 — yo'q). */
const PASSWORD_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function newDevicePassword(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) out += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  return out;
}

interface Secrets {
  ftpPassword?: string;
}

const secretsPath = (dir: string) => join(dir, 'devices.json');

/** Saqlangan FTP parol; yo'q bo'lsa — yaratadi. */
export async function loadFtpPassword(dir: string): Promise<string> {
  const saved = await readFile(secretsPath(dir), 'utf8')
    .then((text) => JSON.parse(text) as Secrets)
    .catch(() => ({}) as Secrets);
  if (saved.ftpPassword && /^[a-z0-9]{4,32}$/.test(saved.ftpPassword)) return saved.ftpPassword;
  return saveFtpPassword(dir, newDevicePassword());
}

export async function saveFtpPassword(dir: string, password: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  const tmp = `${secretsPath(dir)}.tmp`;
  await writeFile(tmp, JSON.stringify({ ftpPassword: password } satisfies Secrets, null, 2));
  await rename(tmp, secretsPath(dir));
  return password;
}

/** Serverning tashqi (tarmoqdagi) IPv4 manzillari. */
export function serverAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}
