/**
 * Lighthouse CI login helper (example).
 *
 * Add this to lighthouserc.json:
 *   "collect": { "puppeteerScript": "./docs/release/lighthouse-login.example.cjs", ... }
 *
 * Copy it to scripts/lighthouse-login.cjs if you prefer. With the current
 * localStorage session, the token must be set on the measured origin. With the
 * recommended HttpOnly cookie session, the cookie is already in the browser
 * context after login and the localStorage block can be deleted.
 */
module.exports = async (browser) => {
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle0' });
  await page.type('input[autocomplete="username"]', 'receiver');
  await page.type('input[type="password"]', 'Receive#2026');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.click('button[type="submit"]'),
  ]);

  // Current app: copy the session token into the measured origin.
  const session = await page.evaluate(() => localStorage.getItem('rupashree.session'));
  if (session) {
    await page.evaluate((value) => localStorage.setItem('rupashree.session', value), session);
  }

  await page.close();
};
