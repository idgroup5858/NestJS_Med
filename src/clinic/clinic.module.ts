import { Module } from '@nestjs/common';
import { AdminController, CatalogController, PayrollController } from './admin.controller';
import { AdminService } from './admin.service';
import { DoctorController } from './doctor.controller';
import { DoctorService } from './doctor.service';
import { ExecutorController } from './executor.controller';
import { ExecutorService } from './executor.service';
import { HeadNurseController } from './head-nurse.controller';
import { HeadNurseService } from './head-nurse.service';
import { NurseController } from './nurse.controller';
import { NurseService } from './nurse.service';
import { PayrollService } from './payroll.service';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { ReceptionController } from './reception.controller';
import { ReceptionService } from './reception.service';
import { ExpenseController, StockController } from './stock.controller';
import { StockService } from './stock.service';

/** Klinika amallari: har biri `StoreService.run` orqali (qulf → yuklash → amal → saqlash → patch). */
@Module({
  controllers: [
    ReceptionController,
    DoctorController,
    ExecutorController,
    NurseController,
    HeadNurseController,
    StockController,
    ExpenseController,
    CatalogController,
    AdminController,
    PayrollController,
    PublicController,
  ],
  providers: [ReceptionService, DoctorService, ExecutorService, NurseService, HeadNurseService, StockService, AdminService, PayrollService, PublicService],
})
export class ClinicModule {}
