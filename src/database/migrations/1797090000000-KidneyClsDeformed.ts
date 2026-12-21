import { MigrationInterface, QueryRunner } from 'typeorm';

const LABEL = 'Чашечно-лоханочная система';
const OPTION = 'деформирована';

interface Field {
  label?: string;
  kind?: string;
  options?: string[];
}
interface Section {
  fields?: Field[];
}

/**
 * Ma'lumot migratsiyasi: UZI shablonlaridagi "Чашечно-лоханочная система" tanlov maydoniga "деформирована" varianti
 * (o'ng va chap buyrak; admin tahrirlagan shablonlar ham — variant bo'lmasa qo'shiladi). O'zgarish bo'lsa `rev` +1 —
 * ochiq brauzerlar qayta ulanganda katalogni yangidan oladi.
 */
export class KidneyClsDeformed1797090000000 implements MigrationInterface {
  name = 'KidneyClsDeformed1797090000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { id: string; sections: Section[] }[] = await queryRunner.query(`SELECT "id", "sections" FROM "protocols"`);
    let changed = 0;
    for (const row of rows) {
      let touched = false;
      for (const sec of row.sections ?? []) {
        for (const f of sec.fields ?? []) {
          if (f.kind === 'select' && f.label === LABEL && Array.isArray(f.options) && !f.options.includes(OPTION)) {
            f.options.push(OPTION);
            touched = true;
          }
        }
      }
      if (!touched) continue;
      await queryRunner.query(`UPDATE "protocols" SET "sections" = $1 WHERE "id" = $2`, [JSON.stringify(row.sections), row.id]);
      changed++;
    }
    if (changed) await queryRunner.query(`UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1`);
  }

  public async down(): Promise<void> {
    // variant qoldiriladi: saqlangan natijalarda ishlatilgan bo'lishi mumkin
  }
}
