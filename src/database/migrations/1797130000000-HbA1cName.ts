import { MigrationInterface, QueryRunner } from 'typeorm';

const SERVICE = 'lab_hba1c';
const OLD = 'Glikozillangan gemoglobin (HbA1c)';
const NEW = 'Glikirlangan gemoglobin (HbA1c)';

/** "services" yoki "orders" jadvalida [serviceId] xizmatining o'zbekcha nomi [from] bo'lgan qatorlarda — [to]. */
async function rename(queryRunner: QueryRunner, from: string, to: string): Promise<number> {
  const set = (table: string, column: string, idColumn: string) =>
    `UPDATE "${table}" SET "${column}" = jsonb_set("${column}", '{uz}', to_jsonb($1::text)) WHERE "${idColumn}" = $2 AND "${column}"->>'uz' = $3`;
  const count = async (table: string, column: string, idColumn: string) => {
    const [row]: { n: string }[] = await queryRunner.query(
      `SELECT COUNT(*) AS "n" FROM "${table}" WHERE "${idColumn}" = $1 AND "${column}"->>'uz' = $2`,
      [SERVICE, from],
    );
    return Number(row?.n ?? 0);
  };
  const services = await count('services', 'name', 'id');
  const orders = await count('orders', 'title', 'serviceId');
  if (services) await queryRunner.query(set('services', 'name', 'id'), [to, SERVICE, from]);
  if (orders) await queryRunner.query(set('orders', 'title', 'serviceId'), [to, SERVICE, from]);
  return services + orders;
}

/**
 * Ma'lumot migratsiyasi: "Glikozillangan gemoglobin (HbA1c)" xizmatining o'zbekcha nomi — "Glikirlangan gemoglobin
 * (HbA1c)", tahlil shablonidagi nom bilan bir xil (ruschasi "Гликированный"). Xizmat va undan yozilgan buyurtmalar
 * nomida (`orders.title` — nom nusxasi) — faqat eski nom turgan joyda: admin o'zgartirgan nomga tegilmaydi.
 * O'zgarish bo'lsa `rev` +1 — ochiq brauzerlar qayta ulanganda yangi nomni oladi.
 */
export class HbA1cName1797130000000 implements MigrationInterface {
  name = 'HbA1cName1797130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await rename(queryRunner, OLD, NEW))
      await queryRunner.query(`UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await rename(queryRunner, NEW, OLD))
      await queryRunner.query(`UPDATE "counters" SET "rev" = "rev" + 1 WHERE "id" = 1`);
  }
}
