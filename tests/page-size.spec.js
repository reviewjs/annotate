// @ts-check
// Annotate draws its marks on a layer over the whole page. That layer must not
// make the page larger than its own content.
const { test, expect } = require('@playwright/test');

// Chromium's test browser hides scrollbars unless it is told not to.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const now = '2026-12-01T00:00:00.000Z';
const note = { id: 'note', type: 'block', author: 'T', text: 'Too long', color: '#f59e0b', page: 'size:/size-page',
  geom: { kind: 'block', selector: '#intro' }, resolved: false, replies: [], createdAt: now, updatedAt: now };

async function open(page, content, comments = [note]) {
  await page.addInitScript((comments) => {
    localStorage.setItem('an-author', 'Test User');
    localStorage.setItem('an-off', '0');
    localStorage.setItem('annotate:size', JSON.stringify({ comments }));
  }, comments);
  // With a mouse, scrollbars that take up room, as on Windows. Phones have none.
  await page.route('**/size-page', route => route.fulfill({ contentType: 'text/html',
    body: `<!doctype html><html><head><title>Size</title><meta name="viewport" content="width=device-width">
      <style>body{margin:0} p{margin:0;height:100px} @media (pointer:fine){::-webkit-scrollbar{width:16px;height:16px} ::-webkit-scrollbar-thumb{background:#999}}</style></head>
      <body><p id="intro">Introduction</p>${content}<script src="/annotate.js" data-project="size" data-start-open="true"></script></body></html>` }));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/size-page');
  await expect(page.locator('#__an_bar')).toBeVisible();
  await page.evaluate(() => window.Annotate.close());
}
// How much further the page scrolls than the window shows, to the side and down.
const beyond = page => page.evaluate(() => {
  const d = document.documentElement;
  return { side: d.scrollWidth - d.clientWidth, down: d.scrollHeight - d.clientHeight };
});
const tabEnd = page => page.evaluate(() => document.documentElement.clientWidth - document.querySelector('.an-block-tab').getBoundingClientRect().right);

test('a page gets as narrow as its window', async ({ page }) => {
  await open(page, '<div style="height:2000px"></div>');
  for (const width of [1280, 800, 1000, 600]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(async () => (await beyond(page)).side).toBe(0);
    await expect.poll(() => tabEnd(page)).toBeGreaterThanOrEqual(0);
  }
});

test('a page that needs more room than the window keeps its size', async ({ page }) => {
  await open(page, '<div id="wide" style="width:1500px;height:2000px"></div>');
  for (const width of [1280, 800, 1400]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1500);
  }
  // The layer covers all of it: a mark at the far end can be pressed.
  await page.evaluate(() => window.scrollTo(700, 1000));
  await expect.poll(() => page.evaluate(() => {
    const layer = document.querySelector('#__an_overlay').getBoundingClientRect(), d = document.documentElement;
    return [Math.round(layer.width) - d.scrollWidth, Math.round(layer.height) - d.scrollHeight];
  })).toEqual([0, 0]);
});

test('a page gets shorter with its content and with its window', async ({ page }) => {
  await open(page, '<div id="long" style="height:2000px"></div>');
  await page.evaluate(() => window.scrollTo(0, 1000));
  await expect.poll(async () => (await beyond(page)).down).toBeGreaterThan(1300);
  await page.evaluate(() => document.querySelector('#long').remove());
  await expect.poll(() => beyond(page)).toEqual({ side: 0, down: 0 });
  await page.setViewportSize({ width: 1280, height: 400 });
  await expect.poll(() => beyond(page)).toEqual({ side: 0, down: 0 });
});

test('a comment box stays in a window that gets narrower, and leaves no room behind', async ({ page }) => {
  await open(page, '<div style="height:2000px"></div>', []);
  const box = page.locator('#__an_compose');
  await page.keyboard.press('p');
  await page.mouse.click(1200, 50);
  await expect(box).toHaveClass(/an-show/);
  await box.locator('textarea').fill('Half a sentence');
  expect((await beyond(page)).side).toBe(0);
  await page.setViewportSize({ width: 800, height: 720 });
  await expect.poll(async () => (await beyond(page)).side).toBe(0);
  const r = await box.boundingBox();
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(800);
  await expect(box.locator('textarea')).toHaveValue('Half a sentence');
  await box.locator('.an-ghost').click();
  await expect.poll(() => beyond(page)).toEqual({ side: 0, down: 2100 - await page.evaluate(() => document.documentElement.clientHeight) });
});

test('the name of an element at the side of the window does not make the page wider', async ({ page }) => {
  await open(page, '<div id="edge-of-the-window" style="position:absolute;right:0;top:40px;width:30px;height:30px"></div><div style="height:2000px"></div>', []);
  await page.keyboard.press('p');
  await page.locator('#edge-of-the-window').hover();
  const label = page.locator('#__an_target.an-show span');
  await expect(label).toHaveText('div#edge-of-the-window');
  expect((await beyond(page)).side).toBe(0);
  const box = await label.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
});
