import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FaceID har xodimga alohida (`Staff.faceId`): Sozlamalardagi umumiy tugma (`faceIdRequired`) endi faqat belgilangan
 * xodimlarni tekshiradi. Eski xodimlarda ustun bo'sh — tekshirilmaydi (admin kerakli xodimlarga belgini qo'yadi).
 */
export class StaffFaceId1797060000000 implements MigrationInterface {
  name = 'StaffFaceId1797060000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "staff" ADD "faceId" boolean`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "staff" DROP COLUMN "faceId"`);
  }
}
