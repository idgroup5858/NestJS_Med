import { MigrationInterface, QueryRunner } from 'typeorm';

const NAME = 'Соли';
const OPTIONS = ['кристаллы мочевой кислоты', 'трипельфосфаты', 'аморфные ураты', 'аморфные фосфаты'];

interface Param {
  name?: string;
  kind?: string;
  options?: string[];
}

/**
 * Ma'lumot migratsiyasi: siydik tahlilidagi "Соли" tanlov ko'rsatkichiga 4 ta variant — "кристаллы мочевой кислоты",
 * "трипельфосфаты", "аморфные ураты", "аморфные фосфаты" (admin tahrirlagan shablonlar ham — variant bo'lmasa oxiriga
 * qo'shiladi). O'zgarish bo'lsa `rev` +1 — ochiq brauzerlar qayta ulanganda katalogni yangidan oladi.
 */
export class UrineSalts1797110000000 implements MigrationInterface {
  name = 'UrineSalts1797110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { id: string; params: Param[] }[] = await queryRunner.query(`SELECT "id", "params" FROM "lab_tests"`);
    let changed = 0;
    for (const row of rows) {
      let touched = false;
      for (const p of row.params ?? []) {
        if (p.kind !== 'select' || p.name !== NAME || !Array.isArray(p.options)) continue;
        for (const option of OPTIONS) {
          if (p.options.includes(option)) continue;
          p.options.push(option);
          touched = true;
        }
      }
      if (!touched) continue;
      await queryRunner.query(`UPDATE "lab_tests" SET "params" = $1 WHERE "id" = $2`, [JSON.stringify(row.params), row.id]);
      changed++;
    }
    if (changed) await queryRunner.query(`UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1`);
  }

  public async down(): Promise<void> {
    // variantlar qoldiriladi: saqlangan natijalarda ishlatilgan bo'lishi mumkin
  }
}
