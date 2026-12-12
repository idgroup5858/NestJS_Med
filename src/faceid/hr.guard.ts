import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { fail } from '../common/errors';
import { FaceIdService } from './faceid.service';

/** HR so'rov sarlavhasi: klinika kaliti `med.<maxfiy qism>` (Sozlamalar → FaceID → «HR kaliti»). */
export const HR_KEY_HEADER = 'x-hr-key';

/** Klinikadagi HR tizimi: `X-Hr-Key` — xodim tokeni emas. Kalit noto'g'ri yoki yo'q — 401 `unauthorized`. */
@Injectable()
export class HrGuard implements CanActivate {
  constructor(private readonly faceId: FaceIdService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const value = request.headers[HR_KEY_HEADER];
    const key = (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
    if (!key || !(await this.faceId.verifyKey(key))) fail('unauthorized', 'hr key');
    return true;
  }
}
