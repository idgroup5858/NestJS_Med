import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { fail } from '../common/errors';
import type { Role, Staff } from '../domain/types';
import type { AuthedRequest } from './auth.types';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Tokensiz ochiq endpoint (kirish, ochiq natija sahifasi). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Faqat shu rollardagi xodim. Berilmasa — istalgan kirgan xodim. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** Kirgan xodim (guard qo'ygan) — amalni kim bajargani shundan olinadi (so'rovdagi id ga ishonilmaydi). */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): Staff => {
  const user = context.switchToHttp().getRequest<AuthedRequest>().user;
  return user ?? fail('unauthorized');
});
