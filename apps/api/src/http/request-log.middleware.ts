import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

type RequestLike = {
  headers: Record<string, string | string[] | undefined>;
  method?: string;
  originalUrl?: string;
  url?: string;
};

type ResponseLike = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  on(event: 'finish', listener: () => void): void;
};

export const REQUEST_ID_HEADER = 'x-request-id';

/** Incoming IDs are echoed only when they are short and header-safe; otherwise we mint one. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/** Liveness and readiness probes are high-volume and carry no operator value in the log. */
const QUIET_PATHS = new Set(['/health', '/ready']);

type RequestLogLine = {
  timestamp: string;
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
};

/**
 * One structured line per request: no body, headers, cookies, query string, or applicant
 * data. The path is logged without the query string so filters and identifiers never leak.
 */
@Injectable()
export class RequestLogMiddleware implements NestMiddleware {
  use(request: RequestLike, response: ResponseLike, next: () => void): void {
    const requestId = requestIdFor(request.headers[REQUEST_ID_HEADER]);
    response.setHeader(REQUEST_ID_HEADER, requestId);

    const path = pathWithoutQuery(request);
    if (QUIET_PATHS.has(path)) {
      next();
      return;
    }

    const startedAt = Date.now();
    response.on('finish', () => {
      const line: RequestLogLine = {
        timestamp: new Date().toISOString(),
        requestId,
        method: request.method ?? 'GET',
        path,
        status: response.statusCode,
        durationMs: Date.now() - startedAt,
      };
      console.log(JSON.stringify(line));
    });
    next();
  }
}

function requestIdFor(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value === 'string' && SAFE_REQUEST_ID.test(value)) return value;
  return randomUUID();
}

function pathWithoutQuery(request: RequestLike): string {
  const raw = request.originalUrl || request.url || '/';
  const path = raw.split('?')[0].split('#')[0] || '/';
  return path.startsWith('/') ? path : `/${path}`;
}
