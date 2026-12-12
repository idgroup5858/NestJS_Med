import { Body, Controller, Delete, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import { appError } from '../common/errors';
import type { Role, Staff } from '../domain/types';
import { IdPipe } from './dto/common.dto';
import { LabResultInputDto, ProtocolResultInputDto, SessionDto } from './dto/clinical.dto';
import { ExecutorService } from './executor.service';

/** Toifa ijrochilari (qaysi rol qaysi toifani bajarishi — serverda tekshiriladi: `wrong_executor`). */
const EXECUTORS: Role[] = ['lab', 'diagnostics', 'physio', 'nurse', 'doctor', 'admin'];

@Controller('orders/:id')
export class ExecutorController {
  constructor(private readonly executor: ExecutorService) {}

  @Roles(...EXECUTORS)
  @Post('start')
  start(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string) {
    return this.executor.startOrder(me, id);
  }

  @Roles('lab', 'admin')
  @Put('lab')
  lab(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: LabResultInputDto) {
    return this.executor.saveLabResult(me, id, dto);
  }

  @Roles('diagnostics', 'admin')
  @Put('protocol')
  protocol(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: ProtocolResultInputDto) {
    return this.executor.saveProtocolResult(me, id, dto);
  }

  @Roles(...EXECUTORS)
  @Post('sessions')
  addSession(@CurrentUser() me: Staff, @Param('id', IdPipe) id: string, @Body() dto: SessionDto) {
    return this.executor.addSession(me, id, dto);
  }

  /** `?count=N` — ekranda ko'rilgan seanslar soni (orada o'zgargan bo'lsa — 409 `stale`). */
  @Roles(...EXECUTORS)
  @Delete('sessions/last')
  undoSession(
    @CurrentUser() me: Staff,
    @Param('id', IdPipe) id: string,
    @Query('count', new ParseIntPipe({ optional: true, exceptionFactory: () => appError('invalid_input', 'count') })) count?: number,
  ) {
    return this.executor.undoSession(me, id, count);
  }
}
