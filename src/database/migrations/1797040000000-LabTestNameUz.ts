import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tahlil shablonining o'zbekcha nomi (`LabTest.nameUz`). Ko'rsatkichlarning o'zbekcha nomi (`LabParam.nameUz`) —
 * `params` jsonb ichida, migratsiya kerak emas. Bo'sh bo'lsa — rus tilidagi nom ko'rsatiladi.
 */
export class LabTestNameUz1797040000000 implements MigrationInterface {
  name = 'LabTestNameUz1797040000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lab_tests" ADD "nameUz" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lab_tests" DROP COLUMN "nameUz"`);
  }
}
