import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  NestMiddleware,
} from '@nestjs/common';
import type { Observable } from 'rxjs';

type HeaderResponse = { setHeader(name: string, value: string): void };

function applyNoStore(response: HeaderResponse): void {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Pragma', 'no-cache');
  response.setHeader('Vary', 'Authorization, Cookie');
}

/** Personalized API responses must never be cached by a browser, proxy, or shared cache. */
@Injectable()
export class NoStoreInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    applyNoStore(context.switchToHttp().getResponse<HeaderResponse>());
    return next.handle();
  }
}

/**
 * Guards run before interceptors, so a rejected request would otherwise miss the headers.
 * This middleware runs first and covers 401/403 responses from the auth guard too.
 */
@Injectable()
export class NoStoreMiddleware implements NestMiddleware {
  use(_request: unknown, response: HeaderResponse, next: () => void): void {
    applyNoStore(response);
    next();
  }
}
