import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Takroriy so'rovdan himoya (`Idempotency-Key` sarlavhasi): amal javobi shu kalit bilan saqlanadi — javob yo'lda
 * yo'qolib, brauzer so'rovni qayta yuborsa, amal ikkinchi marta bajarilmaydi, saqlangan javob qaytadi.
 * Kalit xodim bo'yicha; 24 soatdan eski yozuvlar o'chiriladi.
 */
export class IdempotencyKeys1797050000000 implements MigrationInterface {
  name = 'IdempotencyKeys1797050000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "idempotency_keys" ("staffId" character varying(120) NOT NULL, "key" character varying(100) NOT NULL, "method" character varying(10) NOT NULL, "path" character varying(500) NOT NULL, "bodyHash" character varying(64) NOT NULL, "response" jsonb NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_idempotency_keys" PRIMARY KEY ("staffId", "key"))`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_idempotency_keys_createdAt" ON "idempotency_keys" ("createdAt") `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_idempotency_keys_createdAt"`);
    await queryRunner.query(`DROP TABLE "idempotency_keys"`);
  }
}
