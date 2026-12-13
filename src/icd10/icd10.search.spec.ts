import { codeCandidates, fromEnLayout, normText } from './icd10.search';
import { Icd10Service } from './icd10.service';

describe('ICD-10 search', () => {
  const icd = new Icd10Service();
  const codes = (q: string, limit = 20) => icd.search(q, limit).map((x) => x.code);

  it('the full list: ~14 600 unique codes, sorted, Russian names, no U07.3–U07.9 placeholders', () => {
    const all = icd.search('а', 50_000);
    expect(all.length).toBeGreaterThan(10_000);
    const every = icd['load']()['items'] as { code: string; name: string }[];
    expect(every.length).toBeGreaterThan(14_000);
    expect(new Set(every.map((x) => x.code)).size).toBe(every.length);
    for (let i = 1; i < every.length; i++) expect(every[i - 1].code < every[i].code).toBe(true);
    for (const x of every) {
      expect(x.code).toMatch(/^[A-Z]\d\d(\.\d{1,2})?$/);
      expect(x.name.trim()).toBe(x.name);
    }
    // Russian names; a few are Latin in the official list too (Myasthenia gravis, Situs inversus…)
    expect(every.filter((x) => !/[а-яё]/i.test(x.name)).length).toBeLessThan(10);
    const u07 = every.filter((x) => x.code.startsWith('U07')).map((x) => x.code);
    expect(u07).toEqual(['U07', 'U07.0', 'U07.1', 'U07.2']);
  });

  it('exact code first, then codes that start with it', () => {
    expect(codes('I10')[0]).toBe('I10');
    expect(codes('i10')[0]).toBe('I10');
    expect(codes(' I10 ')[0]).toBe('I10');
    const k29 = codes('K29');
    expect(k29[0]).toBe('K29');
    expect(k29.slice(1, 5)).toEqual(['K29.0', 'K29.1', 'K29.2', 'K29.3']);
    expect(codes('K29.7')[0]).toBe('K29.7');
    expect(codes('K297')[0]).toBe('K29.7');
    expect(codes('k29,7')[0]).toBe('K29.7');
    expect(codes('J18.9')[0]).toBe('J18.9');
  });

  it('codes typed on the Russian keyboard or with look-alike Cyrillic letters', () => {
    expect(codes('Ш10')[0]).toBe('I10'); // Ш = I key
    expect(codes('ш10')[0]).toBe('I10');
    expect(codes('л29.7')[0]).toBe('K29.7'); // л = K key
    expect(codes('К29.7')[0]).toBe('K29.7'); // К looks like K
    expect(codes('С50')[0]).toBe('C50'); // С looks like C
    expect(codes('А09').slice(0, 2)).toEqual(['A09', 'F09']); // А: looks like A, and is the F key
  });

  it('words: every word starts a word of the name; then the words anywhere in the name', () => {
    const items = icd.search('гиперт', 50);
    expect(items.map((x) => x.code)).toContain('I10');
    for (const x of items) expect(normText(x.name)).toMatch(/(^|[\s,;:()[\]/«»"'.-])гиперт/);
    const diabetes = icd.search('сахарный диабет', 10);
    expect(diabetes.length).toBe(10);
    for (const x of diabetes) expect(normText(x.name)).toMatch(/сахарн.*диабет|диабет.*сахарн/);
    // "тензия" starts no word: found inside "гипертензия"
    const inside = icd.search('тензия', 20);
    expect(inside.length).toBeGreaterThan(0);
    for (const x of inside) expect(normText(x.name)).toContain('тензия');
    // a single Cyrillic letter is a word start, not a code
    for (const x of icd.search('к', 20)) expect(normText(x.name)).toMatch(/(^|[\s,;:()[\]/«»"'.-])к/);
  });

  it('Russian words typed on the Latin keyboard; ё = е; limit', () => {
    expect(codes('ubgthn', 50)).toEqual(codes('гиперт', 50));
    expect(fromEnLayout('ujkjdyfz ,jkm')).toBe('головная боль');
    expect(fromEnLayout('гиперт')).toBeUndefined();
    expect(normText('  Ёж  ЁЛКА ')).toBe('еж елка');
    expect(icd.search('болезнь', 5)).toHaveLength(5);
    expect(icd.search('qqqqqqqq', 20)).toEqual([]);
  });

  it('code candidates', () => {
    expect(codeCandidates('I10')).toEqual(['i10']);
    expect(codeCandidates('k297')).toEqual(['k29.7']);
    expect(codeCandidates('k29.')).toEqual(['k29']);
    expect(codeCandidates('Ш10')).toEqual(['i10']);
    expect(codeCandidates('е11')).toEqual(['t11', 'e11']);
    expect(codeCandidates('к')).toEqual([]);
    expect(codeCandidates('гиперт')).toEqual([]);
    expect(codeCandidates('I10 гиперт')).toEqual([]);
  });
});
