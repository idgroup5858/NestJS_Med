import { MigrationInterface, QueryRunner } from 'typeorm';

interface Line {
  title?: { uz?: string; ru?: string };
}

/** O'zbekcha chek qatori oxiridagi "… × 3 Ed" / "… — 3 Ed". */
const OLD_UNIT = / (\d+) Ed$/;

/** Chek qatorlaridagi o'zbekcha "3 Ed" → "3 birlik" (joyida). O'zgargan bo'lsa — true. Ruschasi ("ед.") va summalar — o'zgarmaydi. */
export function renameUnitLines(lines: Line[]): boolean {
  let changed = false;
  for (const line of lines) {
    const uz = line.title?.uz;
    if (!uz || !OLD_UNIT.test(uz)) continue;
    line.title!.uz = uz.replace(OLD_UNIT, ' $1 birlik');
    changed = true;
  }
  return changed;
}

/**
 * Ma'lumot migratsiyasi: massaj birligi o'zbekchada "Ed" emas — "birlik" ("Massaj — 2 seans × 1 birlik"). Yangi cheklar
 * kod bilan (`orderQtySuffix`) shunday yoziladi; bu migratsiya eski chek qatorlari nomini (`payments.lines[].title.uz`)
 * tuzatadi. O'zgarish bo'lsa `rev` +1 — ochiq brauzerlar qayta ulanganda yangi nomni oladi.
 */
export class MassageUnitName1797150000000 implements MigrationInterface {
  name = 'MassageUnitName1797150000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { id: string; lines: Line[] }[] = await queryRunner.query(
      `SELECT "id", "lines" FROM "payments" WHERE "lines"::text LIKE '% Ed"%'`,
    );
    let changed = 0;
    for (const row of rows) {
      if (!renameUnitLines(row.lines ?? [])) continue;
      await queryRunner.query(`UPDATE "payments" SET "lines" = $1 WHERE "id" = $2`, [
        JSON.stringify(row.lines),
        row.id,
      ]);
      changed++;
    }
    if (changed) await queryRunner.query(`UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1`);
  }

  public async down(): Promise<void> {
    // matn tuzatilishi — qaytarilmaydi ("Ed" xato yozuv edi)
  }
}
