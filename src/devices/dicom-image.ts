import { deflateSync } from 'node:zlib';

/**
 * UZI apparatidan kelgan DICOM rasmini brauzerda ko'rinadigan qilish (faqat ko'rib chiqish — asl `.dcm` o'zgarmaydi):
 *  - JPEG Baseline (siqilgan) — birinchi kadr o'zi tayyor JPEG;
 *  - siqilmagan (Implicit / Explicit VR Little Endian) — MONOCHROME1/2 (8, 16 bit), RGB, YBR_FULL, YBR_FULL_422
 *    (8 bit) birinchi kadri PNG ga.
 * Boshqasi (palitra, JPEG-LS, JPEG 2000 ...) — ko'rinish yo'q, fayl baribir saqlanadi.
 */

export const TS_IMPLICIT_LE = '1.2.840.10008.1.2';
export const TS_EXPLICIT_LE = '1.2.840.10008.1.2.1';
export const TS_JPEG_BASELINE = '1.2.840.10008.1.2.4.50';
const TS_JPEG_EXTENDED = '1.2.840.10008.1.2.4.51';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** 8 bitli RGB (`width * height * 3` bayt) → PNG. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit chuqurligi
  header[9] = 2; // RGB
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface PixelInfo {
  rows: number;
  columns: number;
  samplesPerPixel: number;
  bitsAllocated: number;
  photometric: string;
  /** 0 — RGBRGB…, 1 — RRR…GGG…BBB… */
  planar: number;
  /** 1 — ishorali 16 bit */
  pixelRepresentation: number;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

function ybrToRgb(out: Uint8Array, at: number, y: number, cb: number, cr: number): void {
  out[at] = clamp(y + 1.402 * (cr - 128));
  out[at + 1] = clamp(y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128));
  out[at + 2] = clamp(y + 1.772 * (cb - 128));
}

/** Birinchi kadr baytlari soni (YBR_FULL_422 siqilmagan: 2 piksel — 4 bayt). */
export function frameBytes(info: PixelInfo): number {
  const pixels = info.rows * info.columns;
  if (info.photometric === 'YBR_FULL_422') return pixels * 2;
  return pixels * info.samplesPerPixel * (info.bitsAllocated / 8);
}

/** Siqilmagan kadr → 8 bitli RGB; qo'llab-quvvatlanmasa — undefined. */
export function frameToRgb(info: PixelInfo, frame: Uint8Array): Uint8Array | undefined {
  const { rows, columns, photometric, bitsAllocated, samplesPerPixel, planar } = info;
  const n = rows * columns;
  if (!n || frame.length < frameBytes(info)) return undefined;
  const out = new Uint8Array(n * 3);

  if (photometric === 'MONOCHROME1' || photometric === 'MONOCHROME2') {
    if (samplesPerPixel !== 1) return undefined;
    const invert = photometric === 'MONOCHROME1';
    let values: ArrayLike<number>;
    if (bitsAllocated === 8) values = frame;
    else if (bitsAllocated === 16) {
      const view = new DataView(frame.buffer, frame.byteOffset, n * 2);
      const read = new Float64Array(n);
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < n; i++) {
        const v = info.pixelRepresentation === 1 ? view.getInt16(i * 2, true) : view.getUint16(i * 2, true);
        read[i] = v;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const scale = max > min ? 255 / (max - min) : 0;
      values = read.map((v) => (v - min) * scale);
    } else return undefined;
    for (let i = 0; i < n; i++) {
      const v = clamp(values[i]);
      const g = invert ? 255 - v : v;
      out[i * 3] = g;
      out[i * 3 + 1] = g;
      out[i * 3 + 2] = g;
    }
    return out;
  }

  if (bitsAllocated !== 8) return undefined;

  if (photometric === 'YBR_FULL_422') {
    // Y1 Y2 Cb Cr — har ikki piksel uchun
    for (let p = 0, at = 0; p < n; p += 2, at += 4) {
      const cb = frame[at + 2];
      const cr = frame[at + 3];
      ybrToRgb(out, p * 3, frame[at], cb, cr);
      if (p + 1 < n) ybrToRgb(out, (p + 1) * 3, frame[at + 1], cb, cr);
    }
    return out;
  }

  if (samplesPerPixel !== 3 || (photometric !== 'RGB' && photometric !== 'YBR_FULL')) return undefined;
  for (let i = 0; i < n; i++) {
    const a = planar === 1 ? frame[i] : frame[i * 3];
    const b = planar === 1 ? frame[n + i] : frame[i * 3 + 1];
    const c = planar === 1 ? frame[2 * n + i] : frame[i * 3 + 2];
    if (photometric === 'RGB') {
      out[i * 3] = a;
      out[i * 3 + 1] = b;
      out[i * 3 + 2] = c;
    } else ybrToRgb(out, i * 3, a, b, c);
  }
  return out;
}

function toBytes(value: unknown): Uint8Array | undefined {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return undefined;
}

/** `PixelData` (dcmjs: ArrayBuffer ro'yxati — siqilganda kadr / bo'lak bo'yicha) → baytlar ro'yxati. */
export function pixelParts(value: unknown): Uint8Array[] {
  const list = Array.isArray(value) ? value : [value];
  return list.map(toBytes).filter((x): x is Uint8Array => !!x);
}

const num = (value: unknown, fallback: number): number => {
  const v = Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(v) ? v : fallback;
};

export function pixelInfo(elements: Record<string, unknown>): PixelInfo {
  return {
    rows: num(elements.Rows, 0),
    columns: num(elements.Columns, 0),
    samplesPerPixel: num(elements.SamplesPerPixel, 1),
    bitsAllocated: num(elements.BitsAllocated, 8),
    photometric: String((Array.isArray(elements.PhotometricInterpretation) ? elements.PhotometricInterpretation[0] : elements.PhotometricInterpretation) ?? '')
      .trim()
      .toUpperCase(),
    planar: num(elements.PlanarConfiguration, 0),
    pixelRepresentation: num(elements.PixelRepresentation, 0),
  };
}

export interface Preview {
  ext: 'jpg' | 'png';
  data: Buffer;
}

/** Ko'rib chiqish rasmi (birinchi kadr); bo'lmasa — undefined. */
export function dicomPreview(elements: Record<string, unknown>, transferSyntax: string): Preview | undefined {
  const parts = pixelParts(elements.PixelData);
  if (!parts.length) return undefined;
  if (transferSyntax === TS_JPEG_BASELINE || transferSyntax === TS_JPEG_EXTENDED) {
    const frames = num(elements.NumberOfFrames, 1);
    const jpeg = Buffer.from(frames > 1 ? parts[0] : Buffer.concat(parts));
    return jpeg[0] === 0xff && jpeg[1] === 0xd8 ? { ext: 'jpg', data: jpeg } : undefined;
  }
  if (transferSyntax !== TS_IMPLICIT_LE && transferSyntax !== TS_EXPLICIT_LE) return undefined;
  const info = pixelInfo(elements);
  const all = parts.length === 1 ? parts[0] : Buffer.concat(parts);
  const size = frameBytes(info);
  if (!size || all.length < size) return undefined;
  const rgb = frameToRgb(info, all.subarray(0, size));
  return rgb ? { ext: 'png', data: encodePng(info.columns, info.rows, rgb) } : undefined;
}

/** DICOM matn qiymati (dcmjs: satr, ro'yxat yoki PN obyekti `{ Alphabetic }`). */
export function dicomText(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  if (first === undefined || first === null) return undefined;
  if (typeof first === 'object') {
    const alphabetic = (first as { Alphabetic?: unknown }).Alphabetic;
    return typeof alphabetic === 'string' ? alphabetic.replace(/\^+/g, ' ').trim() || undefined : undefined;
  }
  const text = String(first).replace(/\^+/g, ' ').trim();
  return text || undefined;
}
