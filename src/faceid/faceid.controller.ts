import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Public, Roles } from '../auth/decorators';
import type { FaceIdState, HrKeyResponse } from '../domain/api';
import { HrEventsDto } from './faceid.dto';
import { FaceIdService } from './faceid.service';
import { HrGuard } from './hr.guard';

/**
 * Klinikadagi HR tizimi (Vita Med HR — FaceID terminal ulangan kompyuterda) uchun — xodim tokeni emas, klinika kaliti
 * (`X-Hr-Key`). HR terminaldagi «Kirish» / «Chiqish» larni yuboradi (server yo'q bo'lsa — navbatda kutadi, keyin).
 */
@Public()
@UseGuards(HrGuard)
@Controller('hr')
export class HrController {
  constructor(private readonly faceId: FaceIdService) {}

  /** HR sozlamalaridagi "Sinov" va "tirikman" — klinika nomi. */
  @Get('ping')
  ping() {
    return this.faceId.ping();
  }

  @Post('events')
  @HttpCode(200)
  events(@Body() dto: HrEventsDto) {
    return this.faceId.ingest(dto.events);
  }
}

/** Admin: Sozlamalar → FaceID — HR holati, oxirgi o'tishlar, HR kaliti (ko'rish / yangilash). */
@Roles('admin')
@Controller('faceid')
export class FaceIdController {
  constructor(private readonly faceId: FaceIdService) {}

  @Get()
  state(): Promise<FaceIdState> {
    return this.faceId.state();
  }

  @Get('hr-key')
  async key(): Promise<HrKeyResponse> {
    return { key: await this.faceId.hrKey() };
  }

  /** Yangi kalit — eskisi bilan HR endi ulana olmaydi (HR Sozlamalarida yangisini kiritish kerak). */
  @Post('hr-key')
  @HttpCode(200)
  async regenerate(): Promise<HrKeyResponse> {
    return { key: await this.faceId.regenerateKey() };
  }
}
