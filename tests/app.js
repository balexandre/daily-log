// Opens the real page with the fake database (tests/fake-supabase.js) in place of Supabase.

const fs = require('node:fs');
const path = require('node:path');
const base = require('@playwright/test');

const ROOT = path.join(__dirname, '..');
const ORIGIN = 'http://daily-log.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// Tuesday 10 March 2026, 10:00 in Lisbon (the config's time zone).
const NOW = '2026-03-10T10:00:00Z';
const TODAY = '2026-03-10';

// Signed in, with an empty account: the app adds its default symptoms, habits and meal tags.
const SIGNED_IN = { session: { user: { id: 'user-1', email: 'me@example.com' } } };

const test = base.test.extend({
  // Every test fails if the page throws, or if Alpine can't work out an expression (it only logs those).
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.text().startsWith('Alpine Expression Error')) errors.push(m.text().split('\n\n<')[0]); });
    await use(page);
    base.expect(errors, 'errors thrown in the page').toEqual([]);
  },
});

async function openApp(page, { hash = 'today', seed = SIGNED_IN, now = NOW } = {}) {
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript((seed) => {
    if (!localStorage.getItem('fake-db')) localStorage.setItem('fake-db', JSON.stringify(seed));
  }, seed);
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url()).pathname;
    if (url === '/js/config.js') {
      return route.fulfill({ contentType: 'text/javascript', body: 'window.DAILY_LOG_CONFIG = { supabaseUrl: "fake", supabaseKey: "fake", build: {} };' });
    }
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] });
  });
  // Tailwind and Alpine come from their CDN once, then from a copy on disk: a slow network doesn't fail a test.
  await page.route(/^https:\/\/(cdn\.tailwindcss\.com|cdn\.jsdelivr\.net\/npm\/alpinejs)/, async (route) => {
    const copy = path.join(ROOT, 'node_modules/.cache/cdn', encodeURIComponent(route.request().url()));
    if (!fs.existsSync(copy)) {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.writeFileSync(`${copy}.${process.pid}`, await response.body());
      fs.renameSync(`${copy}.${process.pid}`, copy);
    }
    return route.fulfill({ path: copy, contentType: 'text/javascript' });
  });
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/**', (route) => route.fulfill({ path: path.join(__dirname, 'fake-supabase.js'), contentType: 'text/javascript' }));
  await page.goto(`${ORIGIN}/#${hash}`);
  await base.expect(page.getByText('Loading…')).toBeHidden();
}

// Everything in the fake database, as the app left it.
function db(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('fake-db')));
}

async function entries(page) {
  return (await db(page)).entries;
}

module.exports = { test, expect: base.expect, openApp, db, entries, TODAY };
