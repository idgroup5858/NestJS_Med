import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { Staff } from '../domain/types';
import { IdPipe } from './dto/common.dto';
import { CreateOrdersDto, CreateVisitDto, PatientDto, PatientPatchBody, PayDto, SettleStayDto } from './dto/clinical.dto';
import { ReceptionService } from './reception.service';

/** Qabulxona va kassa. Javob: `{ result, patch }` (patch socket orqali boshqa ekranlarga ham ketadi). */
@Controller()
export class ReceptionController {
  constructor(private readonly reception: ReceptionService) {}

  @Roles('reception', 'admin', 'doctor')
  @Post('patients')
  createPatient(@CurrentUser() me: Staff, @Body() dto: PatientDto) {
    return this.reception.createPatient(me, dto);
  }

  @Roles('reception', 'admin', 'doctor')
  @Patch('patients/:id')
  updatePatient(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() body: PatientPatchBody) {
    return this.reception.updatePatient(me, id, body);
  }

  @Roles('reception', 'admin')
  @Post('visits')
  createVisit(@CurrentUser() me: Staff, @Body() dto: CreateVisitDto) {
    return this.reception.createVisit(me, dto);
  }

  @Roles('reception', 'admin')
  @Post('visits/:id/cancel')
  cancelVisit(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.reception.cancelVisit(me, id);
  }

  @Roles('reception', 'admin', 'doctor')
  @Post('orders')
  createOrders(@CurrentUser() me: Staff, @Body() dto: CreateOrdersDto) {
    return this.reception.createOrders(me, dto);
  }

  @Roles('reception', 'admin')
  @Post('orders/:id/cancel')
  cancelOrder(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.reception.cancelOrder(me, id);
  }

  @Roles('reception', 'admin')
  @Post('payments')
  pay(@CurrentUser() me: Staff, @Body() dto: PayDto) {
    return this.reception.pay(me, dto);
  }

  @Roles('reception', 'admin')
  @Post('stays/:id/settle')
  settleStay(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: SettleStayDto) {
    return this.reception.settleStay(me, id, dto);
  }
}
