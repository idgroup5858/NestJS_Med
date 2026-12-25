import { Module } from '@nestjs/common';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';

/**
 * «Apparatlar»: EKG (EDAN, FTP orqali PDF) va UZI (Esaote MyLab, DICOM) ni ulash va tekshirish. Boshqa modullarga
 * bog'liq emas va ularga tegmaydi — olib tashlash: shu papka + `app.module.ts` dagi bitta qator.
 */
@Module({
  controllers: [DevicesController],
  providers: [DevicesService],
})
export class DevicesModule {}
