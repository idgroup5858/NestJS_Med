import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { errorBody } from '../common/errors';

/**
 * Takroriy so'rovdan himoya (`Idempotency-Key` sarlavhasi). Web ilova har bir o'zgartiruvchi so'rovga tasodifiy kalit
 * qo'shadi; javob yo'lda yo'qolib so'rov qayta kelsa (yoki tugma ikki marta bosilsa) — `StoreService.run` amalni
 * qayta bajarmaydi, saqlangan javobni qaytaradi (`idempotency_keys`, xodim + kalit, 24 soat).
 *
 * Middleware faqat kalitni so'rov kontekstiga (AsyncLocalStorage) yozadi; tekshiruv va saqlash — `run` ichida, amal
 * bilan bitta tranzaksiyada (lock olingandan keyin: bir xil kalitli parallel so'rovlar ham navbat bilan).
 */
export interface IdempotencyContext {
  key: string;
  method: string;
  /** `/api/...` so'rov satri bilan (masalan, `?count=3`) — kalit boshqa so'rov bilan kelsa, `invalid_input` */
  path: string;
  /** tananing SHA-256 (hex) — yo'l bilan birga solishtiriladi */
  bodyHash: string;
  /** so'rovdagi birinchi `run` kalitni oladi (bitta so'rov — bitta amal) */
  used: boolean;
}

export const IDEMPOTENCY_HEADER = 'idempotency-key';
/** Kalit shakli: 16–100 belgi, `A-Z a-z 0-9 _ -` */
export const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,100}$/;
/** Saqlangan javob shuncha amal qiladi (keyin o'chiriladi; eskisi topilsa — yo'q deb hisoblanadi). */
export const IDEMPOTENCY_TTL_MS = 24 * 3600_000;
/** `path` ustuni uzunligi */
const MAX_PATH = 500;

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Bu yo'llarda kalit e'tiborga olinmaydi (kirish, demo, HR / FaceID — o'z qoidalari bor). */
const IGNORED = ['/api/auth', '/api/demo', '/api/hr', '/api/faceid'];

const storage = new AsyncLocalStorage<IdempotencyContext>();

/** Joriy so'rovning kaliti (bo'lmasa — `undefined`). */
export function idempotencyContext(): IdempotencyContext | undefined {
  return storage.getStore();
}

/** Testlar va ichki chaqiruvlar uchun: [fn] ni berilgan kalit konteksti bilan bajarish. */
export function withIdempotency<T>(context: IdempotencyContext, fn: () => T): T {
  return storage.run(context, fn);
}

function ignored(path: string): boolean {
  const bare = path.split('?')[0];
  return IGNORED.some((p) => bare === p || bare.startsWith(`${p}/`));
}

export function bodyHash(body: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(body ?? null))
    .digest('hex');
}

/** `app.use` — tana o'qilgandan keyin. Kalit shakli noto'g'ri bo'lsa — darhol 400 `invalid_input`. */
export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): void {
  const raw = req.headers[IDEMPOTENCY_HEADER];
  const path = req.originalUrl || req.url;
  if (raw === undefined || !MUTATING.has(req.method) || ignored(path)) {
    next();
    return;
  }
  const key = Array.isArray(raw) ? raw.join(',') : raw;
  if (!IDEMPOTENCY_KEY.test(key)) {
    res.status(400).json(errorBody('invalid_input', 'Idempotency-Key'));
    return;
  }
  storage.run({ key, method: req.method, path: path.slice(0, MAX_PATH), bodyHash: bodyHash(req.body), used: false }, next);
}
