import { MigrationInterface, QueryRunner } from 'typeorm';

/** Tayinlovni tahrirlash: o'rniga yangisi ochilgan bo'lsa — eskisining id si. Eski tayinlovlarda — bo'sh. */
export class PrescriptionReplaces1797170000000 implements MigrationInterface {
  name = 'PrescriptionReplaces1797170000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "prescriptions" ADD "replacesId" character varying(120)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "prescriptions" DROP COLUMN "replacesId"`);
  }
}
