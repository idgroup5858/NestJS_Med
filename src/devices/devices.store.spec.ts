import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeviceStore, safeExt, stampOf } from './devices.store';

describe('Apparat fayllari ombori', () => {
  let dir: string;
  let store: DeviceStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'devices-'));
    store = new DeviceStore(dir);
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('saqlaydi, ro‘yxatda yangisi birinchi, topadi', async () => {
    const first = await store.save({ kind: 'ekg', ext: 'pdf', data: Buffer.from('%PDF-1.4 a'), meta: { name: 'a.pdf', remote: '10.0.0.5', isPdf: true }, at: new Date(2026, 11, 25, 9, 0, 0) });
    const second = await store.save({ kind: 'ekg', ext: 'pdf', data: Buffer.from('%PDF-1.4 bb'), meta: { name: 'b.pdf', remote: '10.0.0.5', isPdf: true }, at: new Date(2026, 11, 25, 10, 0, 0) });
    expect(first.id).toMatch(/^ekg\.2026-12-25\.090000000-[0-9a-f]{6}$/);
    expect(second.size).toBe(11);

    expect((await store.list('ekg')).map((f) => f.name)).toEqual(['b.pdf', 'a.pdf']);
    expect(await store.list('uzi')).toEqual([]);

    const found = await store.find(second.id);
    expect(found?.meta.name).toBe('b.pdf');
    expect(await readFile(found!.path, 'utf8')).toBe('%PDF-1.4 bb');
  });

  it('UZI: o‘zi yozuvchi funksiya va ko‘rinish rasmi', async () => {
    const saved = await store.save({
      kind: 'uzi',
      ext: 'dcm',
      data: (path) => import('node:fs/promises').then((fs) => fs.writeFile(path, Buffer.alloc(132))),
      preview: { ext: 'png', data: Buffer.from('png') },
      meta: { name: 'US', remote: '10.0.0.7' },
    });
    expect(saved.size).toBe(132);
    const found = await store.find(saved.id);
    expect(found?.previewPath).toMatch(/\.preview\.png$/);
    expect(await readFile(found!.previewPath!, 'utf8')).toBe('png');
  });

  it('qayta nomlash faqat ko‘rsatiladigan nomni o‘zgartiradi', async () => {
    const saved = await store.save({ kind: 'ekg', ext: 'pdf', data: Buffer.from('x'), meta: { name: 'tmp.part', remote: '10.0.0.5' } });
    await store.rename(saved.id, 'ECG_1042.pdf');
    expect((await store.find(saved.id))?.meta).toMatchObject({ name: 'ECG_1042.pdf', id: saved.id, ext: 'pdf' });
  });

  it('noto‘g‘ri / chetga chiquvchi id — topilmaydi', async () => {
    for (const id of ['', '../../etc/passwd', 'ekg.2026-12-25.../x', 'ekg.2026-12-25.090000000-zzzzzz', 'mri.2026-12-25.090000000-abcdef', 'ekg.2026-12-25.090000000-abcdef'])
      expect(await store.find(id)).toBeUndefined();
  });

  it('yordamchilar', () => {
    expect(safeExt('ECG.PDF')).toBe('pdf');
    expect(safeExt('noext')).toBe('bin');
    expect(safeExt('a.../../x')).toBe('bin');
    expect(stampOf(new Date(2026, 0, 2, 3, 4, 5, 6))).toEqual({ day: '2026-01-02', time: '030405006' });
  });
});
