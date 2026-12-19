import { Body, Controller, Delete, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { Staff } from '../domain/types';
import { IdPipe } from './dto/common.dto';
import { CloseShiftDto, FixTaskMarkDto } from './dto/clinical.dto';
import { HeadNurseService } from './head-nurse.service';

/** Katta hamshira (va admin): hamshiralar smenasi va belgilarini nazorat qilish (kim qilgani — tokendan). */
@Roles('head_nurse', 'admin')
@Controller('head-nurse')
export class HeadNurseController {
  constructor(private readonly headNurse: HeadNurseService) {}

  @Post('shifts/:id/close')
  closeShift(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: CloseShiftDto) {
    return this.headNurse.closeShift(me, id, dto);
  }

  /** `:key` — `${rxId}|${sana}|${vaqt}` (URL da kodlangan). */
  @Put('marks/:key')
  fixMark(@CurrentUser() me: Staff, @Param('key', IdPipe) key: string, @Body() dto: FixTaskMarkDto) {
    return this.headNurse.fixMark(me, key, dto);
  }

  @Delete('marks/:key')
  removeMark(@CurrentUser() me: Staff, @Param('key', IdPipe) key: string) {
    return this.headNurse.removeMark(me, key);
  }
}
