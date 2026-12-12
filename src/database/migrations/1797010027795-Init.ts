import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1797010027795 implements MigrationInterface {
    name = 'Init1797010027795'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "staff" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "fullName" text NOT NULL, "role" character varying(20) NOT NULL, "login" character varying(64) NOT NULL, "passwordHash" text, "phone" text NOT NULL, "active" boolean NOT NULL, "specialtyId" character varying(120), "specialty" jsonb, "cabinet" text, "consultPrice" integer, "sharePercent" double precision, "referralPercents" jsonb, "photo" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_e4ee98bb552756c180aec1e854a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_614685aacd66c9e9c17d5d13c2" ON "staff" ("login") `);
        await queryRunner.query(`CREATE TABLE "specialties" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "name" jsonb NOT NULL, "roles" jsonb NOT NULL, "active" boolean NOT NULL, CONSTRAINT "PK_ba01cec5aa8ac48778a1d097e98" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "service_categories" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "name" jsonb NOT NULL, "executor" character varying(20) NOT NULL, "course" boolean NOT NULL, "active" boolean NOT NULL, "sort" double precision NOT NULL, CONSTRAINT "PK_fe4da5476c4ffe5aa2d3524ae68" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "services" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "category" character varying(120) NOT NULL, "group" jsonb, "name" jsonb NOT NULL, "price" integer NOT NULL, "active" boolean NOT NULL, "labTestId" character varying(120), "protocolIds" jsonb, "perUnit" boolean, "sort" double precision NOT NULL, CONSTRAINT "PK_ba2d347a3168a296416c6c5ccb2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_cfdcce31c9c571f9e5a8226dec" ON "services" ("category") `);
        await queryRunner.query(`CREATE TABLE "lab_tests" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "name" text NOT NULL, "group" text NOT NULL, "sample" text NOT NULL, "params" jsonb NOT NULL, CONSTRAINT "PK_400d229da68540bf586c0f4a20f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "protocols" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "kind" character varying(10) NOT NULL, "name" text NOT NULL, "sections" jsonb NOT NULL, "normalConclusion" text NOT NULL, CONSTRAINT "PK_69900eec42c88582ac8affff3e1" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "floors" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "number" integer NOT NULL, "name" jsonb NOT NULL, CONSTRAINT "PK_dae78234002afa84842d3a08ee0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "room_types" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "name" jsonb NOT NULL, "pricePerDay" integer NOT NULL, "priceWithCompanion" integer, "dayCare" boolean, CONSTRAINT "PK_b6e1d0a9b67d4b9fbff9c35ab69" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "rooms" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "floorId" character varying(120) NOT NULL, "number" text NOT NULL, "roomTypeId" character varying(120) NOT NULL, "capacity" integer NOT NULL, "note" text, "active" boolean NOT NULL, CONSTRAINT "PK_0368a2d7c215f2d0458a54933f2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "patients" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "cardNo" integer NOT NULL, "lastName" text NOT NULL, "firstName" text NOT NULL, "middleName" text, "birthDate" date NOT NULL, "sex" character varying(1) NOT NULL, "phone" text NOT NULL, "address" text NOT NULL, "bloodGroup" character varying(10), "rh" character varying(1), "allergies" text, "workplace" text, "note" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdBy" character varying(120) NOT NULL, CONSTRAINT "PK_a7f0b9fcbb3469d5ec0b0aceaa7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_a05a8821c8562acbe19f958aef" ON "patients" ("cardNo") `);
        await queryRunner.query(`CREATE TABLE "visits" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "patientId" character varying(120) NOT NULL, "doctorId" character varying(120) NOT NULL, "queueNo" integer NOT NULL, "date" date NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "createdBy" character varying(120) NOT NULL, "followUp" boolean NOT NULL, "intent" character varying(20), "price" integer NOT NULL, "payment" character varying(10) NOT NULL, "status" character varying(20) NOT NULL, "startedAt" TIMESTAMP WITH TIME ZONE, "finishedAt" TIMESTAMP WITH TIME ZONE, "complaints" text, "anamnesis" text, "examination" text, "vitals" jsonb, "diagnoses" jsonb NOT NULL, "recommendations" text, "nextVisitDate" date, "stayId" character varying(120), CONSTRAINT "PK_0b0b322289a41015c6ea4e8bf30" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_bfa22b367f591db46d899afd82" ON "visits" ("patientId") `);
        await queryRunner.query(`CREATE INDEX "IDX_1ccd701dc4137402de1bea4c65" ON "visits" ("date") `);
        await queryRunner.query(`CREATE INDEX "IDX_1cd8c3c045538a01c8adf74416" ON "visits" ("doctorId", "date") `);
        await queryRunner.query(`CREATE TABLE "orders" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "no" integer NOT NULL, "patientId" character varying(120) NOT NULL, "serviceId" character varying(120) NOT NULL, "category" character varying(120) NOT NULL, "title" jsonb NOT NULL, "unitPrice" integer NOT NULL, "qty" integer NOT NULL, "units" integer, "total" integer NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "orderedBy" character varying(120) NOT NULL, "visitId" character varying(120), "stayId" character varying(120), "billing" character varying(10) NOT NULL, "paid" boolean NOT NULL, "status" character varying(20) NOT NULL, "executorId" character varying(120), "startedAt" TIMESTAMP WITH TIME ZONE, "doneAt" TIMESTAMP WITH TIME ZONE, "note" text, "lab" jsonb, "protocol" jsonb, "sessions" jsonb, CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_3b7ad7998998c5d973b3de1c0b" ON "orders" ("no") `);
        await queryRunner.query(`CREATE INDEX "IDX_43121c180ee0c44e41b4a8e2de" ON "orders" ("patientId") `);
        await queryRunner.query(`CREATE INDEX "IDX_3df6307a199ce5bf0c99b1d8dd" ON "orders" ("category") `);
        await queryRunner.query(`CREATE INDEX "IDX_51d47118d83ac81352c86f092c" ON "orders" ("stayId") `);
        await queryRunner.query(`CREATE INDEX "IDX_775c9f06fc27ae3ff8fb26f2c4" ON "orders" ("status") `);
        await queryRunner.query(`CREATE TABLE "payments" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "no" integer NOT NULL, "patientId" character varying(120) NOT NULL, "amount" integer NOT NULL, "method" character varying(10) NOT NULL, "split" jsonb, "subtotal" integer, "discount" jsonb, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "cashierId" character varying(120) NOT NULL, "lines" jsonb NOT NULL, "stayId" character varying(120), CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_e1eb0621a0b9047541189516a6" ON "payments" ("no") `);
        await queryRunner.query(`CREATE INDEX "IDX_e1f738d342393a3c19867610f2" ON "payments" ("patientId") `);
        await queryRunner.query(`CREATE INDEX "IDX_8277a466232344577740a61344" ON "payments" ("createdAt") `);
        await queryRunner.query(`CREATE TABLE "stays" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "no" integer NOT NULL, "patientId" character varying(120) NOT NULL, "doctorId" character varying(120) NOT NULL, "visitId" character varying(120), "admittedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "dischargedAt" TIMESTAMP WITH TIME ZONE, "status" character varying(20) NOT NULL, "dayCare" boolean NOT NULL, "withCompanion" boolean NOT NULL, "emergency" boolean NOT NULL, "transport" character varying(20) NOT NULL, "beds" jsonb NOT NULL, "admissionDiagnosis" jsonb NOT NULL, "finalDiagnosis" jsonb, "outcome" character varying(20), "diary" jsonb NOT NULL, "settled" boolean NOT NULL, "paymentId" character varying(120), CONSTRAINT "PK_55e31a0cae0fd6ab1a9f3c6b593" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_359be0f842e9bacdd697d3f120" ON "stays" ("no") `);
        await queryRunner.query(`CREATE INDEX "IDX_dc663b6ab6505d2f76b0310107" ON "stays" ("patientId") `);
        await queryRunner.query(`CREATE INDEX "IDX_67ab997d434b8485ea86fe131f" ON "stays" ("status") `);
        await queryRunner.query(`CREATE TABLE "prescriptions" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "patientId" character varying(120) NOT NULL, "doctorId" character varying(120) NOT NULL, "visitId" character varying(120), "stayId" character varying(120), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "drug" text NOT NULL, "dose" text NOT NULL, "route" character varying(20) NOT NULL, "times" jsonb NOT NULL, "startDate" date NOT NULL, "days" integer NOT NULL, "note" text, "status" character varying(10) NOT NULL, "stoppedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_097b2cc2f2b7e56825468188503" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_51f48335657278b20348dde416" ON "prescriptions" ("patientId") `);
        await queryRunner.query(`CREATE INDEX "IDX_64f0e3b06aac78f61606fe7a48" ON "prescriptions" ("stayId") `);
        await queryRunner.query(`CREATE TABLE "task_marks" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "prescriptionId" character varying(120) NOT NULL, "date" date NOT NULL, "time" character varying(5) NOT NULL, "status" character varying(10) NOT NULL, "nurseId" character varying(120) NOT NULL, "at" TIMESTAMP WITH TIME ZONE NOT NULL, "note" text, CONSTRAINT "PK_e747029b858d6b14c3a758764d2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_100e7dbb86883dc5387a6bc99a" ON "task_marks" ("prescriptionId") `);
        await queryRunner.query(`CREATE INDEX "IDX_864552114b54447ef7887ad892" ON "task_marks" ("date") `);
        await queryRunner.query(`CREATE TABLE "nurse_shifts" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "nurseId" character varying(120) NOT NULL, "openedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "closedAt" TIMESTAMP WITH TIME ZONE, "note" text, CONSTRAINT "PK_0fd9885ef1bb41524dfbb1748c6" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_a550a13d652729289491f3b134" ON "nurse_shifts" ("nurseId") `);
        await queryRunner.query(`CREATE TABLE "payrolls" ("id" character varying(120) NOT NULL, "seq" BIGSERIAL NOT NULL, "month" character varying(7) NOT NULL, "staffId" character varying(120) NOT NULL, "percent" double precision NOT NULL, "referralPercents" jsonb, "referralPercent" double precision, "base" integer NOT NULL, "amount" integer NOT NULL, "parts" jsonb NOT NULL, "closedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "closedBy" character varying(120) NOT NULL, "paidAt" TIMESTAMP WITH TIME ZONE, "paidBy" character varying(120), CONSTRAINT "PK_4fc19dcf3522661435565b5ecf3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_c175df59ec12175ab7425c4068" ON "payrolls" ("month", "staffId") `);
        await queryRunner.query(`CREATE TABLE "settings" ("id" integer NOT NULL, "data" jsonb NOT NULL, CONSTRAINT "PK_0669fe20e252eb692bf4d344975" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "counters" ("id" integer NOT NULL, "card" integer NOT NULL, "stay" integer NOT NULL, "order" integer NOT NULL, "payment" integer NOT NULL, "rev" bigint NOT NULL, "seed" character varying(60) NOT NULL, CONSTRAINT "PK_910bfcbadea9cde6397e0daf996" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "counters"`);
        await queryRunner.query(`DROP TABLE "settings"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c175df59ec12175ab7425c4068"`);
        await queryRunner.query(`DROP TABLE "payrolls"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a550a13d652729289491f3b134"`);
        await queryRunner.query(`DROP TABLE "nurse_shifts"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_864552114b54447ef7887ad892"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_100e7dbb86883dc5387a6bc99a"`);
        await queryRunner.query(`DROP TABLE "task_marks"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_64f0e3b06aac78f61606fe7a48"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_51f48335657278b20348dde416"`);
        await queryRunner.query(`DROP TABLE "prescriptions"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_67ab997d434b8485ea86fe131f"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_dc663b6ab6505d2f76b0310107"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_359be0f842e9bacdd697d3f120"`);
        await queryRunner.query(`DROP TABLE "stays"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_8277a466232344577740a61344"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e1f738d342393a3c19867610f2"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e1eb0621a0b9047541189516a6"`);
        await queryRunner.query(`DROP TABLE "payments"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_775c9f06fc27ae3ff8fb26f2c4"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_51d47118d83ac81352c86f092c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3df6307a199ce5bf0c99b1d8dd"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_43121c180ee0c44e41b4a8e2de"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3b7ad7998998c5d973b3de1c0b"`);
        await queryRunner.query(`DROP TABLE "orders"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_1cd8c3c045538a01c8adf74416"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_1ccd701dc4137402de1bea4c65"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_bfa22b367f591db46d899afd82"`);
        await queryRunner.query(`DROP TABLE "visits"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a05a8821c8562acbe19f958aef"`);
        await queryRunner.query(`DROP TABLE "patients"`);
        await queryRunner.query(`DROP TABLE "rooms"`);
        await queryRunner.query(`DROP TABLE "room_types"`);
        await queryRunner.query(`DROP TABLE "floors"`);
        await queryRunner.query(`DROP TABLE "protocols"`);
        await queryRunner.query(`DROP TABLE "lab_tests"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cfdcce31c9c571f9e5a8226dec"`);
        await queryRunner.query(`DROP TABLE "services"`);
        await queryRunner.query(`DROP TABLE "service_categories"`);
        await queryRunner.query(`DROP TABLE "specialties"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_614685aacd66c9e9c17d5d13c2"`);
        await queryRunner.query(`DROP TABLE "staff"`);
    }

}
