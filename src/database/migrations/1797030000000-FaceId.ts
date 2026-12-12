import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FaceID (2026-12-12): xodimning tabel raqami (terminal), HR tizimi yuborgan «Kirish» / «Chiqish» lar va HR kaliti.
 * `settings.faceIdRequired` — jsonb ichida (migratsiya kerak emas).
 */
export class FaceId1797030000000 implements MigrationInterface {
  name = 'FaceId1797030000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "staff" ADD "employeeNo" integer`);
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_staff_employeeNo" ON "staff" ("employeeNo") `);
    await queryRunner.query(
      `CREATE TABLE "faceid_events" ("id" character varying(120) NOT NULL, "staffId" character varying(120) NOT NULL, "employeeNo" integer NOT NULL, "status" character varying(10) NOT NULL, "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL, "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "device" character varying(100) NOT NULL DEFAULT '', CONSTRAINT "PK_faceid_events" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_faceid_events_staff_time" ON "faceid_events" ("staffId", "occurredAt") `);
    await queryRunner.query(
      `CREATE TABLE "hr_link" ("id" integer NOT NULL, "key" character varying(100) NOT NULL, "seenAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_hr_link" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "hr_link"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_faceid_events_staff_time"`);
    await queryRunner.query(`DROP TABLE "faceid_events"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_staff_employeeNo"`);
    await queryRunner.query(`ALTER TABLE "staff" DROP COLUMN "employeeNo"`);
  }
}