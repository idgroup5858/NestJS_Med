import { Controller, HttpCode, Post } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { isDemo } from '../common/demo';
import { fail } from '../common/errors';
import { SeedService } from './seed.service';

@Controller('demo')
export class DemoController {
  constructor(private readonly seed: SeedService) {}

  /** Sozlamalar → "Demo ma'lumotlarni tiklash" (faqat admin va faqat `DEMO=1` da). */
  @Roles('admin')
  @Post('reset')
  @HttpCode(200)
  async reset() {
    if (!isDemo()) fail('demo_disabled');
    const rev = await this.seed.reset();
    return { rev };
  }
}
