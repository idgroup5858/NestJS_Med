import { Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles } from '../auth/decorators';
import { fail } from '../common/errors';
import type { Staff } from '../domain/types';
import { contentTypeOf } from './devices.store';
import { DevicesService } from './devices.service';
import type { DevicesState } from './devices.types';

/**
 * «Apparatlar» bo'limi (admin va UZI/EKG vrachi): qabul qiluvchilar holati, apparatga yoziladigan sozlamalar, kelgan
 * fayllar va hodisalar. FTP parol, qayta ishga tushirish — faqat admin.
 */
@Roles('admin', 'diagnostics')
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  state(@CurrentUser() me: Staff): Promise<DevicesState> {
    return this.devices.state(me.role === 'admin');
  }

  /** Asl fayl (EKG — PDF, UZI — .dcm). */
  @Get('files/:id')
  async file(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const found = await this.devices.file(id);
    res.setHeader('Content-Type', contentTypeOf(found.meta.ext));
    res.setHeader('Content-Disposition', `inline; filename="${found.meta.id}.${found.meta.ext}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(found.path, { dotfiles: 'allow' }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  }

  /** UZI rasmining ko'rinishi (JPEG / PNG). */
  @Get('files/:id/preview')
  async preview(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const found = await this.devices.file(id);
    if (!found.previewPath || !found.meta.preview) fail('not_found', 'preview');
    res.setHeader('Content-Type', contentTypeOf(found.meta.preview));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(found.previewPath, { dotfiles: 'allow' }, (error) => {
      if (error && !res.headersSent) res.status(404).end();
    });
  }

  @Roles('admin')
  @Post('restart')
  @HttpCode(200)
  restart(): Promise<DevicesState> {
    return this.devices.restart();
  }

  @Roles('admin')
  @Post('ekg/password')
  @HttpCode(200)
  regeneratePassword(): Promise<DevicesState> {
    return this.devices.regeneratePassword();
  }
}
