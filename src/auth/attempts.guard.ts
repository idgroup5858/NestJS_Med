import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { appError } from '../common/errors';

/**
 * So'rovlar oqimi chegarasi (kirish, parolni almashtirish, ochiq natija sahifasi) — javob: `too_many_attempts`.
 * Kalit — IP (kirgan xodim bo'lsa — IP + xodim). Bu faqat oqimdan himoya: chegarasi keng (klinika VPS da turganda
 * butun xodimlar bitta tashqi IP dan kiradi). Parol terib ko'rishni esa `LoginAttempts` cheklaydi — u faqat noto'g'ri
 * urinishlarni sanaydi.
 */
@Injectable()
export class AttemptsGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const ip = String(req.ip ?? '');
    const staffId = typeof req.user?.id === 'string' ? req.user.id : '';
    return staffId ? `${ip}|${staffId}` : ip;
  }

  protected async throwThrottlingException(): Promise<void> {
    throw appError('too_many_attempts');
  }
}
