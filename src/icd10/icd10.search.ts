/**
 * MKB-10 bo'yicha qidiruv (xotirada, ~14 600 yozuv). Tartib: aynan kod → kod boshi → so'z boshlari → matn ichida;
 * bir pog'ona ichida — kod tartibida (ro'yxat kod bo'yicha saralangan).
 *
 * Kod kirillcha ham tushuniladi: rus klaviaturasida terilgan (`Ш10` → `I10`, `л29.7` → `K29.7`) va lotinga o'xshash
 * kirill harfi (`А09` → `A09`, `С50` → `C50`). Lotin harflarida terilgan ruscha so'z (`ubgthn` → `гиперт`) ham
 * izlanadi. `ё` = `е`.
 */

export interface IcdEntry {
  code: string;
  name: string;
}

/** Rus klaviaturasi (ЙЦУКЕН) → lotin (QWERTY) tugmalari. */
const RU_TO_EN: Record<string, string> = {
  й: 'q', ц: 'w', у: 'e', к: 'r', е: 't', н: 'y', г: 'u', ш: 'i', щ: 'o', з: 'p', х: '[', ъ: ']',
  ф: 'a', ы: 's', в: 'd', а: 'f', п: 'g', р: 'h', о: 'j', л: 'k', д: 'l', ж: ';', э: "'",
  я: 'z', ч: 'x', с: 'c', м: 'v', и: 'b', т: 'n', ь: 'm', б: ',', ю: '.', ё: '`',
};
const EN_TO_RU: Record<string, string> = Object.fromEntries(Object.entries(RU_TO_EN).map(([ru, en]) => [en, ru]));

/** Lotin harfiga o'xshash kirill harflari (kod boshida). */
const LOOKALIKE: Record<string, string> = { а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x' };

const MAX_TIER = 4;

/** Kichik harf, `ё` → `е`, ortiqcha bo'shliqlarsiz. */
export function normText(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/** Kodga o'xshash so'rov variantlari (kichik harfda, nuqta bilan): `i10`, `k29.7`; kodga o'xshamasa — bo'sh. */
export function codeCandidates(query: string): string[] {
  const q = normText(query).replace(',', '.');
  const m = /^(\S)(\d{0,2})(?:\.?(\d{0,2}))?$/.exec(q);
  if (!m) return [];
  const [, letter, major, minor] = m;
  // `k297` → `k29.7`; `k29.` → `k29`
  const rest = major.length === 2 && minor ? `${major}.${minor}` : major;
  const letters = new Set<string>();
  if (/[a-z]/.test(letter)) letters.add(letter);
  // kirill harfining o'zi (raqamsiz) — kod emas, so'z boshi: `к` → «кашель», K/R kodlari emas
  else if (major) {
    const layout = RU_TO_EN[letter];
    if (layout && /[a-z]/.test(layout)) letters.add(layout);
    // `е` rus klaviaturasida `t`, ko'rinishi `e` — ikkalasi ham
    const look = LOOKALIKE[letter];
    if (look) letters.add(look);
  }
  return [...letters].map((l) => l + rest);
}

/** Lotin harflarida terilgan ruscha so'z (klaviatura almashmagan): `ubgthn` → `гиперт`. */
export function fromEnLayout(query: string): string | undefined {
  const q = normText(query);
  if (!/[a-z]/.test(q) || /[а-я]/.test(q)) return undefined;
  let out = '';
  for (const ch of q) out += EN_TO_RU[ch] ?? ch;
  return out;
}

interface Indexed {
  code: string;
  name: string;
  /** kichik harfda */
  lcode: string;
  /** normallashgan nom */
  text: string;
  /** so'z boshlari (` ` dan, `(`, `-` , `,` dan keyin) */
  words: string[];
}

const WORD_SPLIT = /[\s,;:()[\]/«»"'.-]+/;

export class IcdIndex {
  private readonly items: Indexed[];

  constructor(entries: readonly IcdEntry[]) {
    this.items = entries.map(({ code, name }) => {
      const text = normText(name);
      return { code, name, lcode: code.toLowerCase(), text, words: text.split(WORD_SPLIT).filter(Boolean) };
    });
  }

  get size(): number {
    return this.items.length;
  }

  /** [limit] tagacha natija — pog'ona bo'yicha, ichida kod tartibida. */
  search(query: string, limit: number): IcdEntry[] {
    const codes = codeCandidates(query);
    const text = normText(query);
    let found = this.rank(codes, text, limit);
    if (!found.length) {
      const alt = fromEnLayout(query);
      if (alt) found = this.rank([], alt, limit);
    }
    return found.map(({ code, name }) => ({ code, name }));
  }

  private rank(codes: string[], text: string, limit: number): Indexed[] {
    const tokens = text.split(' ').filter(Boolean);
    if (!tokens.length && !codes.length) return [];
    const tiers: Indexed[][] = Array.from({ length: MAX_TIER }, () => []);
    for (const item of this.items) {
      const tier = this.tier(item, codes, tokens);
      if (tier !== undefined) tiers[tier].push(item);
    }
    return tiers.flat().slice(0, limit);
  }

  private tier(item: Indexed, codes: string[], tokens: string[]): number | undefined {
    if (codes.includes(item.lcode)) return 0;
    if (codes.some((c) => item.lcode.startsWith(c))) return 1;
    if (!tokens.length) return undefined;
    // har bir so'z — nom so'zining boshi yoki kod boshi
    const wordStart = (t: string) => item.lcode.startsWith(t) || item.words.some((w) => w.startsWith(t));
    if (tokens.every(wordStart)) return 2;
    if (tokens.every((t) => item.text.includes(t))) return 3;
    return undefined;
  }
}
