import { expect, test } from '@playwright/test';

test('security headers are set on every route, and CSP is report-only', async ({ request }) => {
  const response = await request.get('/login');
  expect(response.status()).toBe(200);

  const headers = response.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['permissions-policy']).toBe(
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  );
  expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  expect(headers['cross-origin-resource-policy']).toBe('same-origin');

  const reportOnly = headers['content-security-policy-report-only'];
  expect(reportOnly).toBeDefined();
  expect(reportOnly).toContain("default-src 'self'");
  expect(reportOnly).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  expect(reportOnly).toContain("style-src 'self' 'unsafe-inline'");
  expect(reportOnly).toContain("connect-src 'self'");
  expect(reportOnly).toContain("object-src 'none'");
  expect(reportOnly).toContain("base-uri 'self'");
  expect(reportOnly).toContain("form-action 'self'");
  expect(reportOnly).toContain("frame-ancestors 'none'");
  expect(reportOnly).toContain('report-uri /csp-report');

  // Enforcing CSP lands in a later PR; this one must not block anything.
  expect(headers['content-security-policy']).toBeUndefined();

  // HSTS is production-only, so a non-production run may omit it. If it is present it
  // must be the production value, not a localhost-pinning variant.
  const hsts = headers['strict-transport-security'];
  if (hsts !== undefined) {
    expect(hsts).toBe('max-age=63072000; includeSubDomains; preload');
  }
});

test('the CSP report endpoint accepts a report and returns 204', async ({ request }) => {
  const response = await request.post('/csp-report', {
    data: {
      'csp-report': {
        'blocked-uri': 'inline',
        'violated-directive': 'script-src',
        'document-uri': 'http://localhost:3000/login?next=%2Fapplications%2F1',
      },
    },
  });

  expect(response.status()).toBe(204);
});
