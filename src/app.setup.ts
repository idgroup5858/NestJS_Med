import { ValidationError, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import type { NextFunction, Request, Response } from 'express';
import { appError, errorBody } from './common/errors';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { idempotencyMiddleware } from './store/idempotency';

/**
 * JSON tanasini o'qishdagi xatolar (buzilgan JSON, 10 MB dan katta) — Nest filtriga yetib bormaydi: ularsiz SPA fayllar
 * moduli (serve-static) 404 qaytarardi. Shuning uchun tana o'quvchidan darhol keyin shu yerda.
 */
function bodyParserErrors(error: { type?: unknown; status?: unknown; statusCode?: unknown } | undefined, _req: Request, res: Response, next: NextFunction): void {
  const status = Number(error?.status ?? error?.statusCode);
  if (error?.type === 'entity.too.large' || status === 413) {
    res.status(413).json(errorBody('too_large', 'body > 10 MB'));
    return;
  }
  // buzilgan JSON, noto'g'ri kodlash / siqish (zlib xatosida `type` yo'q — faqat 4xx status)
  if ((typeof error?.type === 'string' && (error.type.startsWith('entity.') || error.type.endsWith('.unsupported'))) || (status >= 400 && status < 500)) {
    const type = typeof error?.type === 'string' ? error.type : 'body';
    res.status(400).json(errorBody('invalid_input', type === 'entity.parse.failed' ? 'JSON' : type));
    return;
  }
  next(error);
}

/** Xato xabarlari: `items.0.qty: qty must not be less than 1` ko'rinishida. */
function flatten(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {}).map((message) => `${path}: ${message}`);
    return [...own, ...flatten(error.children ?? [], path)];
  });
}

export function validationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    // DTO da yo'q maydonlar jimgina tashlanadi (DTO kalitlari domen tipi bilan `keysMatch` orqali bir xil)
    whitelist: true,
    exceptionFactory: (errors) => appError('invalid_input', flatten(errors).join('; ')),
  });
}

/** `main.ts` va testlar uchun umumiy sozlash. */
export function configureApp(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  const origins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors(origins.length ? { origin: origins } : undefined);
  // reverse proxy (nginx) orqasida — urinishlar chegarasi haqiqiy IP bo'yicha ishlasin
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.enableShutdownHooks();
  // butun holat (snapshot) katta — siqib yuboriladi; xodim rasmi (data URL) uchun tana 10 MB gacha
  app.use(compression());
  // ilova `bodyParser: false` bilan yaratiladi: ikkala o'quvchi shu yerda, xato ishlovchisidan oldin (aks holda Nest
  // o'zinikini keyin qo'shadi va uning xatolari 404 "Cannot POST" bo'lib qaytadi)
  app.useBodyParser('json', { limit: '10mb' });
  app.useBodyParser('urlencoded', { limit: '10mb', extended: true });
  app.use(bodyParserErrors);
  // `Idempotency-Key` → so'rov konteksti (tekshiruv va saqlash — `StoreService.run` da); tana o'qilgandan keyin
  app.use(idempotencyMiddleware);
  app.useGlobalPipes(validationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
}
