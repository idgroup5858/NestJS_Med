import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fail } from '../common/errors';
import type { Role } from '../domain/types';
import { AuthService } from './auth.service';
import type { AuthedRequest } from './auth.types';
import { IS_PUBLIC, ROLES } from './decorators';

function bearer(request: AuthedRequest): string | null {
  const header = request.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
}

/** Global guard: standart bo'yicha — xodim tokeni (`Authorization: Bearer <token>`), `@Roles()` bo'lsa — rol ham. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const meta = <T>(key: string) => this.reflector.getAllAndOverride<T>(key, [context.getHandler(), context.getClass()]);
    if (meta<boolean>(IS_PUBLIC)) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = bearer(request);
    const user = (token && (await this.auth.verify(token))) || fail('unauthorized');
    const roles = meta<Role[]>(ROLES);
    if (roles && !roles.includes(user.role)) fail('forbidden', user.role);
    request.user = user;
    return true;
  }
}
