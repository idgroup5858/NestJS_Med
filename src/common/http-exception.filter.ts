import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { QueryFailedError } from 'typeorm';
import type { ApiErrorBody, ErrorCode } from '../domain/api';
import { errorBody } from './errors';

const BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.UNAUTHORIZED]: 'unauthorized',
  [HttpStatus.FORBIDDEN]: 'forbidden',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'too_large',
  [HttpStatus.TOO_MANY_REQUESTS]: 'too_many_attempts',
};

/**
 * Postgres "ma'lumot noto'g'ri" xatolari (DTO tekshiruvidan o'tib ketgan qiymat: juda uzun matn, son chegarasi, sana,
 * bo'sh majburiy ustun) — mijoz xatosi (400), server xatosi emas.
 */
const DATA_ERRORS = new Set(['22001', '22003', '22007', '22008', '22P02', '23502']);

/**
 * Barcha xatolar bitta ko'rinishda: `{ statusCode, code, message, text, detail? }`. Kutilmagan xatoning matni
 * (baza xabari, stack) faqat logga yoziladi — javobga chiqmaydi.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let body: ApiErrorBody;
    if (exception instanceof HttpException) {
      const raw = exception.getResponse();
      if (typeof raw === 'object' && raw && 'code' in raw && 'text' in raw) body = raw as ApiErrorBody;
      else {
        const status = exception.getStatus();
        const code = BY_STATUS[status] ?? (status >= 500 ? 'internal' : 'invalid_input');
        body = { ...errorBody(code, status >= 500 ? undefined : exception.message), statusCode: status };
      }
    } else if (exception instanceof QueryFailedError && DATA_ERRORS.has(String((exception.driverError as { code?: unknown })?.code))) {
      const column = (exception.driverError as { column?: unknown }).column;
      this.logger.warn(`noto'g'ri qiymat bazaga yetib keldi: ${exception.message}`);
      body = errorBody('invalid_input', typeof column === 'string' ? column : undefined);
    } else {
      this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
      body = errorBody('internal');
    }
    res.status(body.statusCode).json(body);
  }
}
