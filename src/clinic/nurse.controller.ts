import { Body, Controller, Delete, Param, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import type { Staff } from '../domain/types';
import { IdPipe } from './dto/common.dto';
import { CloseShiftDto, MarkTaskDto } from './dto/clinical.dto';
import { NurseService } from './nurse.service';

/** Hamshira: smena va vazifalar (bajargan hamshira — tokendan). */
@Roles('nurse')
@Controller('nurse')
export class NurseController {
  constructor(private readonly nurse: NurseService) {}

  @Post('shift/open')
  openShift(@CurrentUser() me: Staff) {
    return this.nurse.openShift(me);
  }

  @Post('shift/close')
  closeShift(@CurrentUser() me: Staff, @Body() dto: CloseShiftDto) {
    return this.nurse.closeShift(me, dto);
  }

  @Post('tasks')
  markTask(@CurrentUser() me: Staff, @Body() dto: MarkTaskDto) {
    return this.nurse.markTask(me, dto);
  }

  /** `:key` — `${rxId}|${sana}|${vaqt}` (URL da kodlangan). */
  @Delete('tasks/:key')
  unmarkTask(@CurrentUser() me: Staff, @Param('key', IdPipe) key: string) {
    return this.nurse.unmarkTask(me, key);
  }
}
