import { existsSync } from 'fs';
import path from 'path';
import { config } from 'dotenv';
import type { NextConfig } from 'next';

const rootEnv = path.resolve(__dirname, '../../.env');
if (existsSync(rootEnv)) config({ path: rootEnv });

const isProduction = process.env.NODE_ENV === 'production';

// The API is a separate origin until the reverse proxy lands, so `connect-src` has to
// name it. Anything unparseable falls back to same-origin rather than widening the policy.
function resolveApiOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (!configured) return "'self'";
  try {
    return new URL(configured).origin;
  } catch {
    return "'self'";
  }
}

const connectSources = Array.from(new Set(["'self'", resolveApiOrigin()])).join(' ');

// Report-only until the nonce middleware and inline-style removal land in PR 6. This
// policy deliberately allows the inline scripts and styles Next emits today; it must not
// block anything, so the browser only reports violations.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src ${connectSources}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'report-uri /csp-report',
].join('; ');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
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
  { key: 'Content-Security-Policy-Report-Only', value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  transpilePackages: ['@rupashree/shared'],
  ...(process.env.DOCKER_BUILD === '1' ? { output: 'standalone' as const } : {}),
  outputFileTracingRoot: path.join(__dirname, '../..'),
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
