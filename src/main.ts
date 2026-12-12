import './env';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  // tana o'quvchilari `configureApp` da (xato ishlovchisidan oldin) — Nest o'zinikini keyinroq qo'shmasin
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureApp(app);

  const port = Number(process.env.PORT || 3077);
  await app.listen(port, '0.0.0.0');
  new Logger('Bootstrap').log(
    `XORAZM VITA MED backend: http://localhost:${port}/api (Socket.IO — shu portda, TZ=${process.env.TZ}, demo=${process.env.DEMO ?? '0'})`,
  );
}
void bootstrap();
