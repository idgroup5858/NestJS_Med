import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { Staff } from '../domain/types';
import { DoctorService } from './doctor.service';
import { IdPipe } from './dto/common.dto';
import { AdmitDto, DiaryDto, DischargeDto, MoveBedDto, PrescriptionDto, VisitPatchBody } from './dto/clinical.dto';

/** Vrach: qabul, statsionar, tayinlovlar (admin ham bajara oladi). */
@Roles('doctor', 'admin')
@Controller()
export class DoctorController {
  constructor(private readonly doctor: DoctorService) {}

  @Post('visits/:id/start')
  startVisit(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.doctor.startVisit(me, id);
  }

  @Patch('visits/:id')
  saveVisit(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() body: VisitPatchBody) {
    return this.doctor.saveVisit(me, id, body);
  }

  @Post('visits/:id/finish')
  finishVisit(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() body: VisitPatchBody) {
    return this.doctor.finishVisit(me, id, body);
  }

  @Post('stays')
  admit(@CurrentUser() me: Staff, @Body() dto: AdmitDto) {
    return this.doctor.admit(me, dto);
  }

  @Post('stays/:id/move')
  moveBed(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: MoveBedDto) {
    return this.doctor.moveBed(me, id, dto);
  }

  @Post('stays/:id/diary')
  addDiary(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: DiaryDto) {
    return this.doctor.addDiary(me, id, dto);
  }

  @Post('stays/:id/exams')
  addStayExam(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: DiaryDto) {
    return this.doctor.addStayExam(me, id, dto);
  }

  @Post('stays/:id/discharge')
  discharge(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: DischargeDto) {
    return this.doctor.discharge(me, id, dto);
  }

  @Post('prescriptions')
  addPrescription(@CurrentUser() me: Staff, @Body() dto: PrescriptionDto) {
    return this.doctor.addPrescription(me, dto);
  }

  @Post('prescriptions/:id/stop')
  stopPrescription(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.doctor.stopPrescription(me, id);
  }
}
