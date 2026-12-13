import { createTestApp, ok, type Api, type TestApp } from './helpers';

type Items = { items: { code: string; name: string }[] };

/** GET /api/icd10 — search in the full ICD-10 list (Russian names). */
describe('icd10', () => {
  let t: TestApp;
  let doc: Api;

  beforeAll(async () => {
    t = await createTestApp();
    doc = await t.as('u_doc1');
  });

  afterAll(async () => {
    await t?.close();
  });

  const search = (api: Api, query: string) => api.get(`/api/icd10?${query}`);
  const q = (text: string, extra = '') => `q=${encodeURIComponent(text)}${extra}`;

  it('finds a code, a code typed on the Russian keyboard and a word; items are { code, name }', async () => {
    const { items } = await ok<Items>(search(doc, q('I10')), 200);
    expect(items[0]).toEqual({ code: 'I10', name: expect.stringMatching(/гипертензия/i) });
    for (const x of items) expect(Object.keys(x).sort()).toEqual(['code', 'name']);
    expect((await ok<Items>(search(doc, q('Ш10')), 200)).items[0].code).toBe('I10');
    expect((await ok<Items>(search(doc, q('k29.7')), 200)).items[0].code).toBe('K29.7');
    const words = (await ok<Items>(search(doc, q('гиперт')), 200)).items;
    expect(words.map((x) => x.code)).toContain('I10');
  });

  it('limit: 20 by default, 1…50', async () => {
    expect((await ok<Items>(search(doc, q('болезнь')), 200)).items).toHaveLength(20);
    expect((await ok<Items>(search(doc, q('болезнь', '&limit=3')), 200)).items).toHaveLength(3);
    expect((await ok<Items>(search(doc, q('болезнь', '&limit=50')), 200)).items).toHaveLength(50);
    expect((await ok<Items>(search(doc, q('qqqqqqqq')), 200)).items).toEqual([]);
  });

  it('400 invalid_input: no / blank / too long q, a bad limit', async () => {
    await t.rejects(() => search(doc, ''), 400, 'invalid_input', /q/);
    await t.rejects(() => search(doc, q('')), 400, 'invalid_input', /q/);
    await t.rejects(() => search(doc, q('   ')), 400, 'invalid_input', /q/);
    await t.rejects(() => search(doc, q('x'.repeat(101))), 400, 'invalid_input', /q/);
    await t.rejects(() => search(doc, 'q=a&q=b'), 400, 'invalid_input', /q/);
    for (const limit of ['0', '51', 'abc', '2.5']) await t.rejects(() => search(doc, q('I10', `&limit=${limit}`)), 400, 'invalid_input', /limit/);
    expect((await ok<Items>(search(doc, q('x'.repeat(100))), 200)).items).toEqual([]);
  });

  it('any staff member; 401 without a token', async () => {
    for (const id of ['u_rec1', 'u_nurse1', 'u_lab', 'u_admin']) {
      const api = await t.as(id);
      expect((await ok<Items>(search(api, q('I10')), 200)).items[0].code).toBe('I10');
    }
    await t.unauthorized((api) => search(api, q('I10')));
  });
});
