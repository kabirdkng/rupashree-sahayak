import { expect, test } from '@playwright/test';

test('security headers are set on every route and CSP is enforced', async ({ request }) => {
  const response = await request.get('/login');
  expect(response.status()).toBe(200);

  const headers = response.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['permissions-policy']).toBe(
    'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
  );
  expect(headers['cross-origin-opener-policy']).toBe('same-origin');
  expect(headers['cross-origin-resource-policy']).toBe('same-origin');

  // Enforcing CSP only. A report-only header alongside it would be a second policy.
  const csp = headers['content-security-policy'];
  expect(csp).toBeDefined();
  expect(headers['content-security-policy-report-only']).toBeUndefined();
  expect(csp).toContain("default-src 'self'");
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(csp).toContain("style-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("form-action 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("frame-src 'none'");
  expect(csp).toContain("media-src 'none'");
  expect(csp).toContain("manifest-src 'self'");
  expect(csp).toContain("worker-src 'self' blob:");
  expect(csp).toContain('report-uri /csp-report');
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');

  // HSTS is production-only, so a non-production run may omit it. If it is present it
  // must be the production value, not a localhost-pinning variant.
  const hsts = headers['strict-transport-security'];
  if (hsts !== undefined) {
    expect(hsts).toBe('max-age=63072000; includeSubDomains; preload');
  }
});

test('the web origin proxies /api to the API', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ ok: true });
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

test('every inline script on /login carries the per-request nonce', async ({ page }) => {
  const cspErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (/content security policy|refused to (execute|apply|load)/i.test(text)) {
      cspErrors.push(text);
    }
  });

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'রূপশ্রী সহায়ক' })).toBeVisible();

  // `script.nonce` is the IDL attribute; browsers hide the raw `nonce` content attribute.
  const inlineScripts = await page.evaluate(() =>
    Array.from(document.querySelectorAll('script'))
      .filter((script) => !script.getAttribute('src'))
      .map((script) => ({
        nonce: script.nonce,
        type: script.getAttribute('type'),
      })),
  );

  expect(inlineScripts.length).toBeGreaterThan(0);
  for (const script of inlineScripts) {
    expect(script.nonce, `inline script without a nonce (type=${script.type})`).not.toBe('');
  }

  expect(cspErrors).toEqual([]);
});
