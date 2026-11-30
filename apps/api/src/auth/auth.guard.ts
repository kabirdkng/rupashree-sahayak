import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { SessionUser } from '../db/db.service';
import { forbidden } from '../http';
import { allowedWebOrigins } from '../runtime-config';
import { isAllowedOrigin, isStateChanging } from './origin-check';
import { IS_PUBLIC } from './public';
import { AuthService } from './auth.service';
import { readSessionCookie } from './session-cookie';

type RequestLike = {
  method?: string;
  headers: { authorization?: string; cookie?: string; origin?: string };
  user?: SessionUser;
};

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest<RequestLike>();

    // Cookie first for the browser; the bearer header stays for CLI and tests.
    const cookieToken = readSessionCookie(request.headers.cookie);
    const header = request.headers.authorization ?? '';
    const bearerToken = header.startsWith('Bearer ') ? header.slice(7) : '';
    const user = this.auth.verify(cookieToken ?? bearerToken);

    if (
      cookieToken &&
      isStateChanging(request.method) &&
      !isAllowedOrigin(request.headers.origin, allowedWebOrigins())
    ) {
      forbidden('অন্য সাইট থেকে এই কাজ করা যাবে না।');
    }

    request.user = user;
    return true;
  }
}
