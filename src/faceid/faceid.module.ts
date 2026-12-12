import { Global, Module } from '@nestjs/common';
import { FaceIdController, HrController } from './faceid.controller';
import { FaceIdService } from './faceid.service';
import { HrGuard } from './hr.guard';

/** FaceID: HR tizimidan o'tishlar va tekshiruv (kirish — `AuthService`, hamshira smenasi — `NurseService`). */
@Global()
@Module({
  controllers: [HrController, FaceIdController],
  providers: [FaceIdService, HrGuard],
  exports: [FaceIdService],
})
export class FaceIdModule {}
