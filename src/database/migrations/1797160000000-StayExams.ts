import { MigrationInterface, QueryRunner } from 'typeorm';

/** Statsionar karta: bo'lim shifokorlarining ko'rigi (tekshirish va davolash rejasi). Eski kartalarda — bo'sh. */
export class StayExams1797160000000 implements MigrationInterface {
  name = 'StayExams1797160000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "stays" ADD "exams" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "stays" DROP COLUMN "exams"`);
  }
}
