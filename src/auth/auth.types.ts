import type { Request } from 'express';
import type { Staff } from '../domain/types';

export interface StaffTokenPayload {
  typ: 'staff';
  sub: string;
  /** xodimning token versiyasi (parol almashtirilsa / nofaol qilinsa oshadi); eski tokenlarda yo'q — 0 */
  ver?: number;
  /** muddati (soniya, JWT) */
  exp?: number;
}

/** Kirgan xodim — har so'rovda bazadan yangidan olinadi (nofaol qilinsa yoki roli o'zgarsa darhol kuchga kiradi). */
export type AuthedRequest = Request & { user?: Staff };
