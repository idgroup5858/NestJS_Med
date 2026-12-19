import { Body, Controller, Delete, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import { fail } from '../common/errors';
import type { CatalogKey } from '../domain/inputs';
import type { Staff } from '../domain/types';
import { AdminService, CATALOG_KEYS } from './admin.service';
import {
  CategoryDto,
  ClosePayrollDto,
  FloorDto,
  LabTestDto,
  PayrollPaidDto,
  ProtocolTemplateDto,
  ReferralPercentsDto,
  RoomDto,
  RoomTypeDto,
  ServiceDto,
  SettingsPatchBody,
  SharePercentDto,
  SpecialtyDto,
  StaffDto,
} from './dto/admin.dto';
import { IdPipe } from './dto/common.dto';
import { PayrollService } from './payroll.service';

/** Admin katalogi: `PUT /api/catalog/<key>/:id` (butun yozuv), `DELETE /api/catalog/<key>/:id`. */
@Roles('admin')
@Controller('catalog')
export class CatalogController {
  constructor(private readonly admin: AdminService) {}

  @Put('services/:id')
  service(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: ServiceDto) {
    return this.admin.upsertCatalog(me, 'services', id, dto);
  }

  @Put('labTests/:id')
  labTest(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: LabTestDto) {
    return this.admin.upsertCatalog(me, 'labTests', id, dto);
  }

  @Put('protocols/:id')
  protocol(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: ProtocolTemplateDto) {
    return this.admin.upsertCatalog(me, 'protocols', id, dto);
  }

  @Put('floors/:id')
  floor(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: FloorDto) {
    return this.admin.upsertCatalog(me, 'floors', id, dto);
  }

  @Put('roomTypes/:id')
  roomType(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: RoomTypeDto) {
    return this.admin.upsertCatalog(me, 'roomTypes', id, dto);
  }

  @Put('rooms/:id')
  room(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: RoomDto) {
    return this.admin.upsertCatalog(me, 'rooms', id, dto);
  }

  @Delete(':key/:id')
  remove(@CurrentUser() me: Staff, @Param('key') key: string, @Param('id', IdPipe) id: string) {
    if (!CATALOG_KEYS.includes(key as CatalogKey)) fail('not_found', key);
    return this.admin.removeCatalog(me, key as CatalogKey, id);
  }
}

/** Xodimlar, sozlamalar, mutaxassisliklar, xizmat toifalari (faqat admin; hamshiralarni — katta hamshira ham). */
@Roles('admin')
@Controller()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /** Katta hamshira — faqat hamshiralarni (qoidasi `AdminService.saveStaff` da). */
  @Roles('admin', 'head_nurse')
  @Put('staff/:id')
  saveStaff(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: StaffDto) {
    return this.admin.saveStaff(me, id, dto);
  }

  @Put('staff/:id/share-percent')
  sharePercent(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: SharePercentDto) {
    return this.admin.setSharePercent(me, id, dto.percent ?? null);
  }

  @Put('staff/:id/referral-percents')
  referralPercents(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: ReferralPercentsDto) {
    return this.admin.setReferralPercents(me, id, dto.percents ?? null);
  }

  @Patch('settings')
  settings(@CurrentUser() me: Staff, @Body() body: SettingsPatchBody) {
    return this.admin.updateSettings(me, body);
  }

  @Put('specialties/:id')
  saveSpecialty(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: SpecialtyDto) {
    return this.admin.saveSpecialty(me, id, dto);
  }

  @Delete('specialties/:id')
  removeSpecialty(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.admin.removeSpecialty(me, id);
  }

  @Put('categories/:id')
  saveCategory(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: CategoryDto) {
    return this.admin.saveCategory(me, id, dto);
  }

  @Delete('categories/:id')
  removeCategory(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.admin.removeCategory(me, id);
  }
}

/** Vrachlar ulushi va oylik (faqat admin). */
@Roles('admin')
@Controller('payroll')
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Post('close')
  close(@CurrentUser() me: Staff, @Body() dto: ClosePayrollDto) {
    return this.payroll.close(me, dto);
  }

  @Post(':id/paid')
  paid(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: PayrollPaidDto) {
    return this.payroll.setPaid(me, id, dto.paid);
  }

  @Post(':id/reopen')
  reopen(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.payroll.reopen(me, id);
  }
}
