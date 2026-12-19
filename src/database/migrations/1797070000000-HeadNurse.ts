import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Katta hamshira (`head_nurse`): unutilgan smenani yopadi (`nurse_shifts.closedBy`) va hamshira belgisini tuzatadi
 * (`task_marks.editedBy / editedAt / editNote`). Eski yozuvlarda ustunlar bo'sh — hamshiraning o'zi yopgan / qo'ygan.
 */
export class HeadNurse1797070000000 implements MigrationInterface {
  name = 'HeadNurse1797070000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "nurse_shifts" ADD "closedBy" character varying(120)`);
    await queryRunner.query(`ALTER TABLE "task_marks" ADD "editedBy" character varying(120)`);
    await queryRunner.query(`ALTER TABLE "task_marks" ADD "editedAt" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "task_marks" ADD "editNote" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "task_marks" DROP COLUMN "editNote"`);
    await queryRunner.query(`ALTER TABLE "task_marks" DROP COLUMN "editedAt"`);
    await queryRunner.query(`ALTER TABLE "task_marks" DROP COLUMN "editedBy"`);
    await queryRunner.query(`ALTER TABLE "nurse_shifts" DROP COLUMN "closedBy"`);
  }
}
