import { Module } from '@nestjs/common';
import { Icd10Controller } from './icd10.controller';
import { Icd10Service } from './icd10.service';

/** MKB-10 to'liq ro'yxati va qidiruv (`GET /api/icd10`). */
@Module({
  controllers: [Icd10Controller],
  providers: [Icd10Service],
})
export class Icd10Module {}
