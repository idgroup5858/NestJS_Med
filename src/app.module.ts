import { Controller, DynamicModule, Get, Logger, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ThrottlerModule } from '@nestjs/throttler';
import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { AuthModule } from './auth/auth.module';
import { Public } from './auth/decorators';
import { ClinicModule } from './clinic/clinic.module';
import { DatabaseModule } from './database/database.module';
import { DevicesModule } from './devices/devices.module';
import { FaceIdModule } from './faceid/faceid.module';
import { Icd10Module } from './icd10/icd10.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SeedModule } from './seed/seed.module';
import { SnapshotController } from './snapshot/snapshot.controller';
import { StoreModule } from './store/store.module';

@Controller('health')
class HealthController {
  @Public()
  @Get()
  health() {
    return { ok: true, time: new Date().toISOString(), tz: process.env.TZ };
  }
}

/**
 * Tayyor web ilova (`UI_DIST`, standart — `../ReactJS_Med/dist`) — `/` da; `/api` va `/socket.io` dan tashqari hamma
 * yo'l index.html ga (SPA). Papka bo'lmasa — faqat API (ishlab chiqishda UI Vite'da, 5173).
 */
function uiModule(): DynamicModule[] {
  const dir = process.env.UI_DIST || '../ReactJS_Med/dist';
  const rootPath = isAbsolute(dir) ? dir : resolve(process.cwd(), dir);
  if (!existsSync(join(rootPath, 'index.html'))) {
    new Logger('UI').warn(`Web ilova topilmadi (${rootPath}) — faqat API ishlaydi`);
    return [];
  }
  return [ServeStaticModule.forRoot({ rootPath, exclude: ['/api/{*path}', '/socket.io/{*path}'] })];
}

@Module({
  imports: [
    // .env birinchi yuklanadi — quyidagi modullar process.env dan o'qiydi
    ConfigModule.forRoot({ isGlobal: true }),
    // faqat `AttemptsGuard` qo'yilgan endpointlarda (kirish, parol, ochiq natija sahifasi)
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 60 }],
      skipIf: () => process.env.THROTTLE === 'off',
    }),
    DatabaseModule,
    StoreModule,
    FaceIdModule,
    AuthModule,
    RealtimeModule,
    ClinicModule,
    Icd10Module,
    SeedModule,
    // «Apparatlar» (EKG / UZI ulash) — alohida, olib tashlash oson
    DevicesModule,
    ...uiModule(),
  ],
  controllers: [HealthController, SnapshotController],
})
export class AppModule {}
