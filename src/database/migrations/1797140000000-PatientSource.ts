import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bemor qayerdan bilib kelgani: `source` (instagram, telegram, reklama, tavsiya, klinika, o'zi keldi, boshqa) va
 * `sourceNote` (qaysi kanal, qayerdagi banner, kim tavsiya qilgan, qaysi klinika). Eski bemorlarda — bo'sh.
 */
export class PatientSource1797140000000 implements MigrationInterface {
  name = 'PatientSource1797140000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" ADD "source" character varying(20)`);
    await queryRunner.query(`ALTER TABLE "patients" ADD "sourceNote" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "sourceNote"`);
    await queryRunner.query(`ALTER TABLE "patients" DROP COLUMN "source"`);
  }
}
