import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Sklad va xarajatlar: apparatlar, sarf materiallari (joriy qoldiq bilan), sklad harakatlari (kirim / xizmatga sarf /
 * hisobdan chiqarish), xarajatlar jurnali va xizmatning sarf me'yori (`services.consumption`). Yangi jadvallar bo'sh.
 */
export class StockExpenses1797080000000 implements MigrationInterface {
  name = 'StockExpenses1797080000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "equipment" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "name" text NOT NULL, "serial" text, "purchaseDate" date, "status" character varying(10) NOT NULL, "note" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_0722e1b9d6eb19f5874c1678740" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "stock_items" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "name" text NOT NULL, "unit" text NOT NULL, "equipmentId" character varying(120), "minQty" double precision, "qty" double precision NOT NULL, "active" boolean NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_52a266aa3e04b8ad1f01088f3f0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "stock_moves" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "itemId" character varying(120) NOT NULL, "kind" character varying(5) NOT NULL, "qty" double precision NOT NULL, "sum" integer, "orderId" character varying(120), "note" text, "at" TIMESTAMP WITH TIME ZONE NOT NULL, "by" character varying(120) NOT NULL, CONSTRAINT "PK_27d4cab9a9996a1805d132497b7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_6014c1810568024555eecc16c1" ON "stock_moves" ("itemId") `);
    await queryRunner.query(`CREATE INDEX "IDX_1a7e212fd361682d87b4880207" ON "stock_moves" ("orderId") `);
    await queryRunner.query(`CREATE INDEX "IDX_45daa5d5533ecd85d39a6c7e90" ON "stock_moves" ("at") `);
    await queryRunner.query(
      `CREATE TABLE "expenses" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "date" date NOT NULL, "category" character varying(20) NOT NULL, "amount" integer NOT NULL, "note" text, "createdBy" character varying(120) NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_94c3ceb17e3140abc9282c20610" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_280137355ed0f561f9aee0ac2c" ON "expenses" ("date") `);
    await queryRunner.query(`ALTER TABLE "services" ADD "consumption" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "services" DROP COLUMN "consumption"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_280137355ed0f561f9aee0ac2c"`);
    await queryRunner.query(`DROP TABLE "expenses"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_45daa5d5533ecd85d39a6c7e90"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_1a7e212fd361682d87b4880207"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_6014c1810568024555eecc16c1"`);
    await queryRunner.query(`DROP TABLE "stock_moves"`);
    await queryRunner.query(`DROP TABLE "stock_items"`);
    await queryRunner.query(`DROP TABLE "equipment"`);
  }
}
