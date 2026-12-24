import { Body, Controller, Delete, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { Staff } from '../domain/types';
import { DoctorService } from './doctor.service';
import { IdPipe } from './dto/common.dto';
import { AdmitDto, DiaryDto, DischargeDto, MoveBedDto, PrescriptionDto, PrescriptionPatchBody, VisitPatchBody } from './dto/clinical.dto';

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

  @Patch('stays/:id/diary/:noteId')
  editDiary(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Param('noteId', IdPipe) noteId: string, @Body() dto: DiaryDto) {
    return this.doctor.editNote(me, id, 'diary', noteId, dto);
  }

  @Delete('stays/:id/diary/:noteId')
  removeDiary(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Param('noteId', IdPipe) noteId: string) {
    return this.doctor.removeNote(me, id, 'diary', noteId);
  }

  @Patch('stays/:id/exams/:noteId')
  editStayExam(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Param('noteId', IdPipe) noteId: string, @Body() dto: DiaryDto) {
    return this.doctor.editNote(me, id, 'exams', noteId, dto);
  }

  @Delete('stays/:id/exams/:noteId')
  removeStayExam(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Param('noteId', IdPipe) noteId: string) {
    return this.doctor.removeNote(me, id, 'exams', noteId);
  }

  @Post('stays/:id/discharge')
  discharge(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: DischargeDto) {
    return this.doctor.discharge(me, id, dto);
  }

  @Post('prescriptions')
  addPrescription(@CurrentUser() me: Staff, @Body() dto: PrescriptionDto) {
    return this.doctor.addPrescription(me, dto);
  }

  @Patch('prescriptions/:id')
  editPrescription(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() body: PrescriptionPatchBody) {
    return this.doctor.editPrescription(me, id, body);
  }

  @Post('prescriptions/:id/stop')
  stopPrescription(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.doctor.stopPrescription(me, id);
  }
}
