import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AttemptsGuard } from '../auth/attempts.guard';
import { Public } from '../auth/decorators';
import { PublicService } from './public.service';

@Controller('public')
export class PublicController {
  constructor(private readonly pub: PublicService) {}

  /** Natijani QR orqali tekshirish: `ids` — vergul bilan buyurtma id lari. IP bo'yicha daqiqasiga 60 ta. */
  @Public()
  @UseGuards(AttemptsGuard)
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @Get('results/:ids')
  results(@Param('ids') ids: string) {
    return this.pub.results(String(ids).slice(0, 4000));
  }
}
