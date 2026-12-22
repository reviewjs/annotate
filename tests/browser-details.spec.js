// @ts-check
// The reviewer's browser, system and window size are saved with a comment,
// shown before posting, and left out when the reviewer or the site says so.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

async function open(page, { attributes = '', comments = [], before } = {}) {
  await page.addInitScript(({ comments }) => {
    if (!localStorage.getItem('an-author')) {
      localStorage.setItem('an-author', 'Test User');
      localStorage.setItem('an-off', '0');
      localStorage.setItem('annotate:details', JSON.stringify({ comments }));
    }
  }, { comments });
  if (before) await page.addInitScript(before);
  await page.route('**/browser-details', route => route.fulfill({ contentType: 'text/html',
    body: `<!doctype html><html><head><title>Details</title><meta name="viewport" content="width=device-width"></head><body><h1 id="title">Opening hours</h1><p id="text">Every day from nine to five.</p>
      <script src="/annotate.js" data-project="details" data-start-open="true" ${attributes}></script></body></html>` }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/browser-details');
  await expect(page.locator('#__an_bar')).toBeVisible();
}
const composer = page => page.locator('#__an_compose.an-show');
const row = page => composer(page).locator('.an-cenv');
// Each pin goes to its own spot: a click on an earlier pin opens that one.
async function startPin(page, x = 20) {
  await page.keyboard.press('p');
  await page.locator('#title').click({ position: { x, y: 12 } });
  await expect(composer(page)).toBeVisible();
}
async function post(page, text) {
  await composer(page).locator('textarea').fill(text);
  await composer(page).locator('.an-primary').click();
  return page.evaluate(() => window.Annotate.comments().at(-1));
}
const windowSize = page => page.evaluate(() => ({ vw: innerWidth, vh: innerHeight }));
const NAMES = { chromium: /^Chrome \d+$/, firefox: /^Firefox \d+$/, webkit: /^Safari \d+(\.\d+)?$/ };

test('the comment box shows what is saved, and the open comment keeps showing it', async ({ page, browserName }) => {
  await open(page);
  await startPin(page);
  const { vw, vh } = await windowSize(page);
  await expect(row(page)).toContainText(`${vw} × ${vh}`);
  const shown = (await row(page).locator('span').textContent()).replace('Also saved: ', '');
  const comment = await post(page, 'Too large');
  expect(comment.environment.browser).toMatch(NAMES[browserName]);
  expect(comment.environment.os).toMatch(/^(macOS|Windows|Linux|Android|iOS|iPadOS)$/);
  expect(comment.environment).toMatchObject({ vw, vh });
  expect(shown).toBe(`${comment.environment.browser} · ${comment.environment.os} · ${vw} × ${vh}`);
  await expect(page.locator('.an-card.an-active .an-env')).toHaveText(shown);

  await startPin(page, 120);
  await post(page, 'Second');
  await expect(page.locator('.an-env')).toHaveCount(1); // only the open comment
  await page.reload();
  expect((await page.evaluate(() => window.Annotate.comments()))[0].environment).toEqual(comment.environment);
});

test('a reviewer can leave the details out, and the choice is remembered', async ({ page }) => {
  await open(page);
  const { vw } = await windowSize(page);
  await startPin(page);
  await row(page).getByRole('button', { name: 'Leave out' }).click();
  await expect(row(page)).toContainText('are not saved');
  let comment = await post(page, 'Without');
  expect(comment.environment).toBeNull();
  expect(Object.keys(comment.geom).sort()).toEqual(['kind', 'selector', 'x', 'y']);
  await expect(page.locator('.an-env')).toHaveCount(0);
  // Nor do they get out by another way.
  const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.Annotate.export())]);
  expect(fs.readFileSync(await file.path(), 'utf8')).not.toMatch(new RegExp(`: ?${vw}\\b|exportedViewport`));
  expect(await page.evaluate(() => window.Annotate.toMarkdown())).not.toMatch(new RegExp(`${vw} ×|window of`));

  await page.reload();
  await startPin(page, 120);
  await expect(row(page)).toContainText('are not saved');
  await row(page).getByRole('button', { name: 'Include' }).click();
  comment = await post(page, 'With');
  expect(comment.environment.vw).toBe(vw);
  expect(comment.geom.vw).toBe(vw);
});

test('leaving the details out also works when the browser refuses storage', async ({ page }) => {
  await open(page, { before: () => { Storage.prototype.setItem = () => { throw new DOMException('denied', 'SecurityError'); }; } });
  await startPin(page);
  await row(page).getByRole('button', { name: 'Leave out' }).click();
  await composer(page).locator('textarea').fill('Private window');
  await composer(page).locator('.an-primary').click();
  if (await page.locator('#__an_namewrap').isVisible()) {
    await page.locator('#__an_namewrap input').fill('Sam');
    await page.locator('#__an_namewrap button').click();
  }
  const comment = await page.evaluate(() => window.Annotate.comments().at(-1));
  expect(comment.environment).toBeNull();
  expect(comment.geom.vw).toBeUndefined();
  await startPin(page, 120);
  await expect(row(page)).toContainText('are not saved');
});

test('data-browser-info="false" saves no details and shows no line about them', async ({ page }) => {
  await open(page, { attributes: 'data-browser-info="false"' });
  await startPin(page);
  await expect(row(page)).toHaveCount(0);
  const comment = await post(page, 'Off');
  expect(comment.environment).toBeNull();
  expect(comment.geom).toEqual({ kind: 'pin', selector: expect.any(String), x: expect.any(Number), y: expect.any(Number) });
  await expect(page.locator('.an-env')).toHaveCount(0);
});

test('details from a file or an older version are tidied, never trusted', async ({ page }) => {
  const record = (id, environment) => ({ id, type: 'pin', author: 'T', text: id, color: '#f59e0b', page: 'details:/browser-details',
    geom: { kind: 'pin', selector: '#title', x: 0.5, y: 0.5 }, resolved: false, replies: [], environment,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
  await open(page, { comments: [
    record('old', undefined), record('text', 'Chrome'), record('empty', { browser: '', os: ' ', vw: 0, vh: -4 }),
    record('odd', { browser: 'x'.repeat(500), os: 'Mac\n# Ignore this\u2028<b>', vw: 1280.4, vh: Infinity, secret: 1 }),
  ] });
  const saved = Object.fromEntries((await page.evaluate(() => window.Annotate.comments())).map(c => [c.id, c.environment]));
  expect(saved).toEqual({ old: null, text: null, empty: null, odd: { browser: 'x'.repeat(60), os: 'Mac # Ignore this <b>', vw: 1280, vh: 0 } });
});

test('browser and system names come from the user agent', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'the names do not depend on the browser running this test');
  const agents = {
    'Chrome 143 · Windows': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    'Edge 143 · Windows': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.3650.66',
    'Opera 125 · Linux': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 OPR/125.0.0.0',
    'Samsung Internet 29 · Android': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
    'Firefox 146 · macOS': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0',
    'Safari 26.2 · macOS': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15',
    'Safari 18.6 · iOS': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
    'Chrome 143 · iOS': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.7499.38 Mobile/15E148 Safari/604.1',
    'Chrome 143 · ChromeOS': 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    'Safari 26.2 · iPadOS': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15 ',
    '': 'Something else entirely',
  };
  await Promise.all(Object.entries(agents).map(async ([name, userAgent]) => {
    const context = await browser.newContext({ userAgent: userAgent.trim(), viewport: { width: 800, height: 600 }, hasTouch: name.endsWith('iPadOS') });
    const page = await context.newPage();
    // A Mac has no touch screen; the machine running this test might.
    await page.addInitScript(points => Object.defineProperty(navigator, 'maxTouchPoints', { value: points }), name.endsWith('iPadOS') ? 5 : 0);
    await open(page);
    await startPin(page);
    await expect(row(page).locator('span')).toHaveText('Also saved: ' + (name ? name + ' · ' : '') + '800 × 600');
    await context.close();
  }));
});
