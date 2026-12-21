import { MigrationInterface, QueryRunner } from 'typeorm';

interface Field {
  label?: string;
  kind?: string;
  norm?: string;
  normal?: string;
}
interface Section {
  fields?: Field[];
}

const CYCLE_DAY = 'День менструального цикла';

/**
 * Ma'lumot migratsiyasi: "Me'yor bilan to'ldirish" endi sonli maydonlarni ham to'ldiradi, shuning uchun seed'dagi
 * namuna qiymatlar tuzatiladi (faqat seed qiymati turgan bo'lsa — admin o'zgartirganiga tegilmaydi):
 *  - "День менструального цикла" (kichik chanoq, ko'krak bezi) — me'yori yo'q, bemorga xos: `normal` olib tashlanadi;
 *  - qalqonsimon bez bo'lagi "Толщина" (me'yor 16–18) — `normal` 15 → 17 (aks holda to'ldirilishi bilan qizil chiqardi).
 * O'zgarish bo'lsa `rev` +1 — ochiq brauzerlar qayta ulanganda katalogni yangidan oladi.
 */
export class ProtocolNormals1797100000000 implements MigrationInterface {
  name = 'ProtocolNormals1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { id: string; sections: Section[] }[] = await queryRunner.query(`SELECT "id", "sections" FROM "protocols"`);
    let changed = 0;
    for (const row of rows) {
      let touched = false;
      for (const sec of row.sections ?? []) {
        for (const f of sec.fields ?? []) {
          if (f.kind !== 'number') continue;
          if (f.label === CYCLE_DAY && (f.normal === '9' || f.normal === '8')) {
            delete f.normal;
            touched = true;
          } else if (f.label === 'Толщина' && f.norm === '16–18' && f.normal === '15') {
            f.normal = '17';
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
    // namuna qiymatlar qaytarilmaydi
  }
}
