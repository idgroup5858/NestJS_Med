import { MigrationInterface, QueryRunner } from 'typeorm';

/** Xodim tokenlarini bekor qilish uchun versiya (parol almashtirilganda / nofaol qilinganda +1). */
export class StaffTokenVersion1797020000000 implements MigrationInterface {
  name = 'StaffTokenVersion1797020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "staff" ADD "tokenVersion" integer NOT NULL DEFAULT 0`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "staff" DROP COLUMN "tokenVersion"`);
  }
}
