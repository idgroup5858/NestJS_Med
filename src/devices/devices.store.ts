import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DeviceFile, DeviceKind } from './devices.types';

/**
 * Apparatlardan kelgan fayllar — diskda (bazada emas): `<papka>/<ekg|uzi>/<kun>/<vaqt>-<tasodif>.<kengaytma>`,
 * yonida `.json` (ma'lumot) va UZI uchun `.preview.jpg|png` (ko'rib chiqish rasmi). Kun — klinika vaqtida (`TZ`).
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STEM = /^\d{9}-[0-9a-f]{6}$/;
const ID = /^(ekg|uzi)\.(\d{4}-\d{2}-\d{2})\.(\d{9}-[0-9a-f]{6})$/;

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Mahalliy (klinika) sanasi va vaqti: `2026-12-25`, `120305123`. */
export function stampOf(date: Date): { day: string; time: string } {
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}${pad(date.getMilliseconds(), 3)}`,
  };
}

/** Fayl kengaytmasi (asl nomdan, xavfsiz); noma'lum — `bin`. */
export function safeExt(name: string): string {
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(name);
  return match ? match[1].toLowerCase() : 'bin';
}

const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  xml: 'application/xml',
  dcm: 'application/dicom',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  bmp: 'image/bmp',
};

export const contentTypeOf = (ext: string): string => CONTENT_TYPES[ext] ?? 'application/octet-stream';

export interface SaveInput {
  kind: DeviceKind;
  ext: string;
  /** asl fayl: baytlar yoki o'zi yozuvchi funksiya (DICOM — `Dataset.toFile`) */
  data: Buffer | ((path: string) => Promise<void>);
  preview?: { ext: 'jpg' | 'png'; data: Buffer };
  meta: Omit<DeviceFile, 'id' | 'kind' | 'receivedAt' | 'size' | 'ext' | 'preview'>;
  at?: Date;
}

export interface FoundFile {
  meta: DeviceFile;
  path: string;
  previewPath?: string;
}

export class DeviceStore {
  constructor(readonly dir: string) {}

  private paths(kind: DeviceKind, day: string, stem: string) {
    const folder = join(this.dir, kind, day);
    return { folder, meta: join(folder, `${stem}.json`), file: (ext: string) => join(folder, `${stem}.${ext}`), preview: (ext: string) => join(folder, `${stem}.preview.${ext}`) };
  }

  async save(input: SaveInput): Promise<DeviceFile> {
    const at = input.at ?? new Date();
    const { day, time } = stampOf(at);
    const stem = `${time}-${randomBytes(3).toString('hex')}`;
    const p = this.paths(input.kind, day, stem);
    await mkdir(p.folder, { recursive: true });
    const filePath = p.file(input.ext);
    let size: number;
    if (Buffer.isBuffer(input.data)) {
      await writeFile(filePath, input.data);
      size = input.data.length;
    } else {
      await input.data(filePath);
      size = (await stat(filePath)).size;
    }
    if (input.preview) await writeFile(p.preview(input.preview.ext), input.preview.data);
    const meta: DeviceFile = {
      ...input.meta,
      id: `${input.kind}.${day}.${stem}`,
      kind: input.kind,
      ext: input.ext,
      size,
      receivedAt: at.toISOString(),
      preview: input.preview?.ext,
    };
    await writeFile(p.meta, JSON.stringify(meta, null, 2));
    return meta;
  }

  /** Oxirgi kelganlar (yangisi birinchi). */
  async list(kind: DeviceKind, limit = 60): Promise<DeviceFile[]> {
    const root = join(this.dir, kind);
    const days = (await readdir(root).catch(() => [] as string[])).filter((d) => DAY.test(d)).sort().reverse();
    const out: DeviceFile[] = [];
    for (const day of days) {
      const names = (await readdir(join(root, day)).catch(() => [] as string[]))
        .filter((n) => n.endsWith('.json') && STEM.test(n.slice(0, -5)))
        .sort()
        .reverse();
      for (const name of names) {
        const meta = await readFile(join(root, day, name), 'utf8')
          .then((text) => JSON.parse(text) as DeviceFile)
          .catch(() => undefined);
        if (meta) out.push(meta);
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  async find(id: string): Promise<FoundFile | undefined> {
    const match = ID.exec(id);
    if (!match) return undefined;
    const [, kind, day, stem] = match as unknown as [string, DeviceKind, string, string];
    const p = this.paths(kind, day, stem);
    const meta = await readFile(p.meta, 'utf8')
      .then((text) => JSON.parse(text) as DeviceFile)
      .catch(() => undefined);
    if (!meta || meta.id !== id || !/^[a-z0-9]{1,5}$/.test(meta.ext)) return undefined;
    return { meta, path: p.file(meta.ext), previewPath: meta.preview ? p.preview(meta.preview) : undefined };
  }

  /** FTP orqali qayta nomlangan (RNFR / RNTO) — faqat ko'rsatiladigan nom. */
  async rename(id: string, name: string): Promise<void> {
    const found = await this.find(id);
    if (!found) return;
    const match = ID.exec(id)!;
    const p = this.paths(match[1] as DeviceKind, match[2], match[3]);
    const next = { ...found.meta, name };
    const tmp = `${p.meta}.tmp`;
    await writeFile(tmp, JSON.stringify(next, null, 2));
    await rename(tmp, p.meta);
  }
}
