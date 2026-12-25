import { inflateSync } from 'node:zlib';
import { dicomPreview, dicomText, encodePng, frameToRgb, TS_EXPLICIT_LE, TS_JPEG_BASELINE, type PixelInfo } from './dicom-image';

/** PNG ni ochib, RGB baytlarini qaytaradi (filtr 0 — `encodePng` shunday yozadi). */
function decodePng(png: Buffer): { width: number; height: number; rgb: Buffer } {
  expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  let at = 8;
  const idat: Buffer[] = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const type = png.subarray(at + 4, at + 8).toString('ascii');
    if (type === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) rows.push(raw.subarray(y * (width * 3 + 1) + 1, (y + 1) * (width * 3 + 1)));
  return { width, height, rgb: Buffer.concat(rows) };
}

const base: PixelInfo = { rows: 1, columns: 2, samplesPerPixel: 1, bitsAllocated: 8, photometric: 'MONOCHROME2', planar: 0, pixelRepresentation: 0 };

describe('UZI rasmi ko‘rinishi (DICOM → PNG / JPEG)', () => {
  it('PNG to‘g‘ri yoziladi', () => {
    const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30]);
    const decoded = decodePng(encodePng(2, 2, rgb));
    expect(decoded).toMatchObject({ width: 2, height: 2 });
    expect([...decoded.rgb]).toEqual([...rgb]);
  });

  it('MONOCHROME2 / MONOCHROME1 (8 bit)', () => {
    expect([...frameToRgb(base, new Uint8Array([0, 200]))!]).toEqual([0, 0, 0, 200, 200, 200]);
    expect([...frameToRgb({ ...base, photometric: 'MONOCHROME1' }, new Uint8Array([0, 200]))!]).toEqual([255, 255, 255, 55, 55, 55]);
  });

  it('16 bit — min/max bo‘yicha 0..255 ga', () => {
    const frame = new Uint8Array(new Uint16Array([100, 1100]).buffer);
    expect([...frameToRgb({ ...base, bitsAllocated: 16 }, frame)!]).toEqual([0, 0, 0, 255, 255, 255]);
  });

  it('RGB: aralash (planar 0) va tekisliklar (planar 1)', () => {
    const info = { ...base, samplesPerPixel: 3, photometric: 'RGB' };
    expect([...frameToRgb(info, new Uint8Array([1, 2, 3, 4, 5, 6]))!]).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...frameToRgb({ ...info, planar: 1 }, new Uint8Array([1, 4, 2, 5, 3, 6]))!]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('YBR_FULL_422 (siqilmagan): Y1 Y2 Cb Cr — kulrang', () => {
    const info = { ...base, samplesPerPixel: 3, photometric: 'YBR_FULL_422' };
    expect([...frameToRgb(info, new Uint8Array([50, 150, 128, 128]))!]).toEqual([50, 50, 50, 150, 150, 150]);
  });

  it('qo‘llab-quvvatlanmaydigan (palitra) — ko‘rinishsiz', () => {
    expect(frameToRgb({ ...base, photometric: 'PALETTE COLOR' }, new Uint8Array([1, 2]))).toBeUndefined();
  });

  it('JPEG Baseline — birinchi kadr o‘zi JPEG', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
    const preview = dicomPreview({ PixelData: [jpeg.buffer], NumberOfFrames: '1' }, TS_JPEG_BASELINE);
    expect(preview?.ext).toBe('jpg');
    expect([...preview!.data]).toEqual([...jpeg]);
  });

  it('siqilmagan ko‘p kadrli — faqat birinchi kadr', () => {
    const pixels = new Uint8Array([10, 20, 30, 40]); // 2 kadr, har biri 1x2
    const preview = dicomPreview(
      { Rows: 1, Columns: 2, SamplesPerPixel: 1, BitsAllocated: 8, PhotometricInterpretation: 'MONOCHROME2', NumberOfFrames: '2', PixelData: [pixels.buffer] },
      TS_EXPLICIT_LE,
    );
    expect(preview?.ext).toBe('png');
    expect([...decodePng(preview!.data).rgb]).toEqual([10, 10, 10, 20, 20, 20]);
  });

  it('DICOM matni: PN obyekti va oddiy satr', () => {
    expect(dicomText([{ Alphabetic: 'ALIYEV^VALI' }])).toBe('ALIYEV VALI');
    expect(dicomText('ALIYEV^VALI')).toBe('ALIYEV VALI');
    expect(dicomText(' 123 ')).toBe('123');
    expect(dicomText(undefined)).toBeUndefined();
    expect(dicomText('')).toBeUndefined();
  });
});
