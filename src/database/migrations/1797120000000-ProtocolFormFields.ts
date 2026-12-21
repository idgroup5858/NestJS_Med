import { MigrationInterface, QueryRunner } from 'typeorm';
import type { ProtocolSection, ProtocolTemplate } from '../../domain/types';
import { PROTOCOLS } from '../../seed/protocols';

const both = (...ids: string[]) => ids.flatMap((id) => [`r_${id}`, `l_${id}`]);

/**
 * Klinikaning qog'oz blankalarida (162-1 shakl) bor, shablonlarda yetishmagan maydonlar (id) va bo'limlar (sarlavha).
 * Ta'rifi (nomi, me'yori, "me'yor bilan to'ldirish" qiymati) — `seed/protocols.ts` dan.
 */
export const ADDED: Record<string, { fields: string[]; sections?: string[] }> = {
  liver_gb: { fields: ['rl_nu', 'll_nu', 'rdvp', 'rsvp', 'vhm', 'bd_r', 'bd_l', 'bd_hep', 'gb_neck_len', 'gb_wall_neck'] },
  pancreas: { fields: ['len', 'duct_head', 'duct_body'] },
  spleen: { fields: ['width', 'volume', 'sound'] },
  kidneys: { fields: both('fat_caps', 'fib_caps', 'volume', 'par_apical', 'par_upper', 'par_lower', 'par_post', 'cri') },
  bladder: { fields: ['wall_after', 'orifices'] },
  prostate: { fields: ['ejac'], sections: ['Правый семенной пузырёк', 'Левый семенной пузырёк'] },
  pelvic: { fields: ['pos', 'endo_struct', 'cx_thick', 'cx_width', 'cx_contour', 'cx_endo'] },
  thyroid: {
    fields: ['isth_contour', 'isth_elastic', 'isth_mobility', 'isth_echo', ...both('topo', 'elastic', 'mobility', 'form')],
    sections: ['Антропометрия'],
  },
};

/** Me'yor izohi tuzatiladi (seed'dagi yangisiga) — faqat eski matn turgan bo'lsa: admin o'zgartirganiga tegilmaydi. */
export const NORM_FIXES: { template: string; field: string; from: string }[] = [
  // chap buyrak: ThXII–LIII emas, ThXI–LII (blankadagidek)
  { template: 'kidneys', field: 'l_topo', from: 'на уровне ThXII–LIII' },
];

/** Umumiy UZI: jinsiy a'zolar — bemorning jinsiga qarab ko'rsatiladi (frontend `orderTemplates`). */
const GENERAL_UZI = 'uzi_general';
const GENERAL_ADD = ['prostate', 'pelvic'];

/**
 * Bazadagi shablon bo'limlariga (admin tahrirlagan bo'lishi mumkin) seed'dagi yangi maydon va bo'limlarni qo'shadi:
 *  - maydon — seed'da undan oldin turgan, bazada bor maydondan keyin (yo'q bo'lsa — bo'lim boshiga);
 *  - bo'lim — seed'da undan oldin turgan bo'limdan keyin (yo'q bo'lsa — boshiga).
 * Bazada bor maydon (id bo'yicha, istalgan bo'limda) va bo'lim (sarlavha bo'yicha) qayta qo'shilmaydi; admin o'chirgan
 * bo'limga maydon qo'shilmaydi. Mavjud maydonlar tartibi o'zgarmaydi. O'zgarish bo'ldimi — qaytaradi.
 */
export function addFormFields(sections: ProtocolSection[], seed: ProtocolTemplate, added: { fields: string[]; sections?: string[] }): boolean {
  const newFields = new Set(added.fields);
  const newSections = new Set(added.sections ?? []);
  const has = (id: string) => sections.some((s) => (s.fields ?? []).some((f) => f.id === id));
  // seed bo'limiga mos bazadagisi: sarlavhasi yoki eski maydonlaridan biri bo'yicha (admin sarlavhani o'zgartirgan bo'lsa ham)
  const match = (ss: ProtocolSection) =>
    sections.find((d) => d.title === ss.title) ??
    sections.find((d) => ss.fields.some((f) => !newFields.has(f.id) && (d.fields ?? []).some((x) => x.id === f.id)));
  let touched = false;

  seed.sections.forEach((ss, si) => {
    if (newSections.has(ss.title)) {
      if (sections.some((d) => d.title === ss.title)) return;
      let at = 0;
      for (let k = si - 1; k >= 0; k--) {
        const prev = match(seed.sections[k]);
        if (prev) {
          at = sections.indexOf(prev) + 1;
          break;
        }
      }
      sections.splice(at, 0, structuredClone(ss));
      touched = true;
      return;
    }
    const target = match(ss);
    if (!target) return;
    target.fields ??= [];
    ss.fields.forEach((f, fi) => {
      if (!newFields.has(f.id) || has(f.id)) return;
      let at = 0;
      for (let k = fi - 1; k >= 0; k--) {
        const i = target.fields.findIndex((x) => x.id === ss.fields[k].id);
        if (i >= 0) {
          at = i + 1;
          break;
        }
      }
      target.fields.splice(at, 0, structuredClone(f));
      touched = true;
    });
  });
  return touched;
}

/** `NORM_FIXES` ni qo'llaydi. O'zgarish bo'ldimi — qaytaradi. */
export function fixNorms(sections: ProtocolSection[], seed: ProtocolTemplate): boolean {
  let touched = false;
  for (const fix of NORM_FIXES.filter((x) => x.template === seed.id)) {
    const to = seed.sections.flatMap((s) => s.fields).find((f) => f.id === fix.field)?.norm;
    if (!to) continue;
    for (const sec of sections)
      for (const f of sec.fields ?? [])
        if (f.id === fix.field && f.norm === fix.from) {
          f.norm = to;
          touched = true;
        }
  }
  return touched;
}

/**
 * Ma'lumot migratsiyasi: UZI shablonlariga klinikaning qog'oz blankalaridagi yetishmagan maydonlar (jigar НУ, RDVP/RSVP,
 * VHM, o't yo'llari; o't pufagi bo'yni; oshqozon osti bezi uzunligi va yo'li; taloq kengligi, hajmi; buyrak kapsulalari,
 * hajmi, parenxima segmentlari, KRI; siydik pufagi; urug' pufakchalari; bachadon bo'yni; qalqonsimon bez bo'lagi va
 * antropometriya), chap buyrak topografiyasi me'yori, umumiy UZIga prostata va kichik chanoq (jinsga qarab).
 * O'zgarish bo'lsa `rev` +1 — ochiq brauzerlar qayta ulanganda katalogni yangidan oladi.
 */
export class ProtocolFormFields1797120000000 implements MigrationInterface {
  name = 'ProtocolFormFields1797120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { id: string; sections: ProtocolSection[] | null }[] = await queryRunner.query(`SELECT "id", "sections" FROM "protocols"`);
    let changed = 0;
    for (const row of rows) {
      const seed = PROTOCOLS.find((t) => t.id === row.id);
      if (!seed) continue;
      const sections = row.sections ?? [];
      const added = ADDED[row.id];
      const touched = [added ? addFormFields(sections, seed, added) : false, fixNorms(sections, seed)].some(Boolean);
      if (!touched) continue;
      await queryRunner.query(`UPDATE "protocols" SET "sections" = $1 WHERE "id" = $2`, [JSON.stringify(sections), row.id]);
      changed++;
    }

    const [general]: { protocolIds: string[] | null }[] = await queryRunner.query(`SELECT "protocolIds" FROM "services" WHERE "id" = $1`, [GENERAL_UZI]);
    if (general && Array.isArray(general.protocolIds)) {
      const ids = general.protocolIds;
      const missing = GENERAL_ADD.filter((id) => !ids.includes(id) && rows.some((r) => r.id === id));
      if (missing.length) {
        await queryRunner.query(`UPDATE "services" SET "protocolIds" = $1 WHERE "id" = $2`, [JSON.stringify([...ids, ...missing]), GENERAL_UZI]);
        changed++;
      }
    }

    if (changed) await queryRunner.query(`UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1`);
  }

  public async down(): Promise<void> {
    // maydonlar qoldiriladi: saqlangan natijalarda ishlatilgan bo'lishi mumkin
  }
}
