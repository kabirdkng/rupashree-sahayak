import { NextResponse, type NextRequest } from 'next/server';

// Production policy: scripts are nonce-tagged, styles come from one external file, and
// every connection is same-origin because the API is reverse-proxied under `/api`.
function buildCsp(nonce: string): string {
  const isProduction = process.env.NODE_ENV === 'production';

  // React Refresh needs `eval` while `next dev` runs. The header test asserts that the
  // production response contains neither `unsafe-eval` nor `unsafe-inline`.
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(isProduction ? [] : ["'unsafe-eval'"]),
  ].join(' ');
  // `next dev` injects styles from the JS bundle; a production build emits one CSS file.
  const styleSrc = isProduction ? "'self'" : "'self' 'unsafe-inline'";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "media-src 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    // Production is HTTPS-only. Dev omits the directive so plain-HTTP localhost works;
    // browsers also exempt localhost from upgrades during a local `next start`.
    ...(isProduction ? ['upgrade-insecure-requests'] : []),
    'report-uri /csp-report',
  ].join('; ');
}

export function middleware(request: NextRequest) {
  // Edge-compatible: `crypto.randomUUID` and `btoa` exist in the middleware runtime.
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);

  // Next reads the nonce from the request's CSP header and applies it to its own inline
  // bootstrap and flight scripts. The response header is the one browsers enforce.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Static assets are immutable and carry no inline scripts, so they skip the nonce.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.json).*)'],
};
