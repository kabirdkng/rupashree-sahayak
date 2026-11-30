import { existsSync } from 'fs';
import path from 'path';
import { config } from 'dotenv';
import type { NextConfig } from 'next';

const rootEnv = path.resolve(__dirname, '../../.env');
if (existsSync(rootEnv)) config({ path: rootEnv });

const isProduction = process.env.NODE_ENV === 'production';

// The browser talks to the web origin. Next proxies `/api/*` to the API, so the session
// cookie is same-site and the CSP can stay `connect-src 'self'`.
const apiDestination = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(
  /\/$/,
  '',
);

// A Vercel build with a localhost destination looks healthy but cannot log in. Fail the
// build instead of shipping a demo where every request goes to the reviewer's own machine.
if (
  process.env.VERCEL &&
  isProduction &&
  (!process.env.NEXT_PUBLIC_API_URL || /localhost|127\.0\.0\.1/.test(apiDestination))
) {
  throw new Error('NEXT_PUBLIC_API_URL must be the deployed HTTPS API origin on Vercel');
}

// CSP is set per request in `src/middleware.ts` so it can carry a nonce. Do not add a
// CSP header here: two policies would intersect and block the nonced scripts.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  // HSTS only on HTTPS production builds; sending it from localhost would pin the
  // browser to HTTPS and break local development.
  ...(isProduction
    ? [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload',
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  transpilePackages: ['@rupashree/shared'],
  ...(process.env.DOCKER_BUILD === '1' ? { output: 'standalone' as const } : {}),
  outputFileTracingRoot: path.join(__dirname, '../..'),
  eslint: { ignoreDuringBuilds: true },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiDestination}/:path*` }];
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
