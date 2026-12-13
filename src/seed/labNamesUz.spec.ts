import { LAB_PARAM_UZ, LAB_TEST_UZ } from './labNamesUz';
import { LAB_TESTS } from './labTests';

describe('lab names in Uzbek (seed)', () => {
  it('every lab test and every parameter has an Uzbek name (Latin, no Cyrillic)', () => {
    const missing: string[] = [];
    for (const t of LAB_TESTS) {
      if (!t.nameUz?.trim()) missing.push(`test ${t.id}`);
      for (const p of t.params) if (!p.nameUz?.trim()) missing.push(`${t.id}.${p.id} «${p.name}»`);
    }
    expect(missing).toEqual([]);
    const cyrillic = LAB_TESTS.flatMap((t) => [t.nameUz!, ...t.params.map((p) => p.nameUz!)]).filter((n) => /[Ѐ-ӿ]/.test(n));
    expect(cyrillic).toEqual([]);
  });

  it('no stale translations (each one is used by the seed)', () => {
    const testIds = new Set(LAB_TESTS.map((t) => t.id));
    const paramNames = new Set(LAB_TESTS.flatMap((t) => t.params.map((p) => p.name)));
    expect(Object.keys(LAB_TEST_UZ).filter((id) => !testIds.has(id))).toEqual([]);
    expect(Object.keys(LAB_PARAM_UZ).filter((name) => !paramNames.has(name))).toEqual([]);
  });

  it('the printed (Russian) names stay as they were', () => {
    const oak = LAB_TESTS.find((t) => t.id === 'oak')!;
    expect(oak).toMatchObject({ name: 'Общий анализ крови', nameUz: 'Qonning umumiy tahlili' });
    expect(oak.params.find((p) => p.id === 'hgb')).toMatchObject({ name: 'Гемоглобин', nameUz: 'Gemoglobin' });
  });
});
