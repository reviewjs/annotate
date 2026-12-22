// @ts-check
// Areas the site owner marked with data-annotate-ignore, or listed in
// data-ignore, cannot be commented on and keep their own clicks.
const { test, expect } = require('@playwright/test');

const CONTENT = `
  <main style="max-width:640px;margin:40px;font:16px/1.5 sans-serif">
    <h1 id="title">Spring sale</h1>
    <p id="intro">Everything is cheaper this week.</p>
    <div id="chat" data-annotate-ignore style="padding:20px;background:#eef">
      <p id="chat-text">Ask us anything about your order.</p>
      <button id="chat-btn" onclick="window.__chat = (window.__chat || 0) + 1">Open chat</button>
    </div>
    <p id="outro">Prices go back up on Monday.</p>
    <div class="cookie-bar" style="padding:20px;background:#efe">
      <p id="cookie-text">We use cookies on this site.</p>
      <button id="cookie-btn" onclick="window.__cookies = true">OK</button>
    </div>
    <p id="not-blocked" data-annotate-ignore="false">Comments are welcome here.</p>
  </main>`;

async function open(page, { attributes = 'data-ignore=".cookie-bar"', config, comments = [], content = CONTENT } = {}) {
  await page.addInitScript(({ comments, config }) => {
    localStorage.setItem('an-author', 'Test User');
    localStorage.setItem('an-off', '0');
    if (!localStorage.getItem('annotate:blocked')) localStorage.setItem('annotate:blocked', JSON.stringify({ comments }));
    if (config) window.AnnotateConfig = config;
  }, { comments, config });
  await page.route('**/blocked-areas', route => route.fulfill({ contentType: 'text/html',
    body: `<!doctype html><html><head><title>Sale</title></head><body style="margin:0">${content}
      <script src="/annotate.js" data-project="blocked" data-start-open="true" ${attributes}></script></body></html>` }));
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no waiting for animations
  await page.goto('/blocked-areas');
  await expect(page.locator('#__an_bar')).toBeVisible();
}
const composer = page => page.locator('#__an_compose.an-show');
const stored = page => page.evaluate(() => window.Annotate.comments());
const record = extra => ({ id: 'old', type: 'pin', author: 'T', text: 'Saved earlier', color: '#f59e0b', page: 'blocked:/blocked-areas',
  resolved: false, replies: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...extra });

async function select(page, from, to = from) {
  await page.evaluate(({ from, to }) => {
    const range = document.createRange();
    range.setStart(document.querySelector(from).firstChild, 0);
    const last = document.querySelector(to).firstChild;
    range.setEnd(last, last.nodeValue.length);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.querySelector(to).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', isPrimary: true }));
  }, { from, to });
}

test('a press in a blocked area is the page\'s own, and the tool stays ready', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await page.locator('#chat-btn').click();
  await page.locator('#cookie-btn').click();
  expect(await page.evaluate(() => [window.__chat, window.__cookies])).toEqual([1, true]);
  await expect(composer(page)).toHaveCount(0);
  await expect(page.locator('body')).toHaveClass(/an-drawing/);
  await page.locator('#title').click();
  await expect(composer(page)).toBeVisible();
});

test('a shape cannot start in a blocked area, and nothing there is outlined', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await page.locator('#intro').hover();
  await expect(page.locator('#__an_target')).toHaveClass(/an-show/);
  const box = await page.locator('#chat').boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await expect(page.locator('#__an_target')).not.toHaveClass(/an-show/);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(composer(page)).toHaveCount(0);
  await expect(page.locator('body')).toHaveClass(/an-drawing/);
});

test('a blocked area has no button for section notes', async ({ page }) => {
  await open(page);
  const plus = page.locator('#__an_plus');
  await page.locator('#chat-text').hover();
  await page.locator('#cookie-text').hover();
  await page.waitForTimeout(200);
  await expect(plus).not.toHaveClass(/an-show/);
  await page.locator('#not-blocked').hover();
  await expect(plus).toHaveClass(/an-show/);
});

test('text inside a blocked area cannot be highlighted', async ({ page }) => {
  await open(page);
  await select(page, '#chat-text');
  await page.waitForTimeout(100);
  await expect(composer(page)).toHaveCount(0);
  await select(page, '#cookie-text');
  await page.waitForTimeout(100);
  await expect(composer(page)).toHaveCount(0);
  await select(page, '#not-blocked');
  await expect(composer(page)).toBeVisible();
});

test('a highlight across a blocked area leaves its words out, and is found again after a reload', async ({ page }) => {
  await open(page);
  await select(page, '#intro', '#outro');
  await composer(page).locator('textarea').fill('Say when it ends');
  await composer(page).locator('.an-primary').click();
  const [comment] = await stored(page);
  expect(comment.anchor.exact).toContain('Everything is cheaper this week.');
  expect(comment.anchor.exact).toContain('Prices go back up on Monday.');
  expect(JSON.stringify(comment.anchor)).not.toMatch(/Ask us|Open chat|cookies/);
  await page.reload();
  await expect(page.locator('.an-highlight')).toHaveCount(2);
  await expect(page.locator('.an-badge-circle')).toHaveCount(0);
});

test('comments saved before an area was blocked stay visible, and its clicks stay with the page', async ({ page }) => {
  await open(page, { comments: [
    record({ id: 'pin', geom: { kind: 'pin', selector: '#chat', x: 0.9, y: 0.2 } }),
    record({ id: 'quote', type: 'highlight', anchor: { exact: 'anything about your order', prefix: 'Ask us ', suffix: '.' } }),
  ] });
  await expect(page.locator('.an-pin')).toHaveCount(1);
  await expect(page.locator('.an-highlight')).toHaveCount(1);
  const [mark, text] = await page.evaluate(() => ['.an-highlight', '#chat-text'].map(selector => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return { x, y, width, height };
  }));
  expect(mark.y).toBeGreaterThanOrEqual(text.y - 2);
  expect(mark.y + mark.height).toBeLessThanOrEqual(text.y + text.height + 2);
  await page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
  await expect(page.locator('#__an_panel')).not.toHaveClass(/an-open/);
  await page.locator('.an-pin').click();
  await expect(page.locator('#__an_panel')).toHaveClass(/an-open/);
});

test('a press in a blocked area keeps the comment being written', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await page.locator('#title').click();
  await composer(page).locator('textarea').fill('Half a thought');
  await page.waitForTimeout(150);
  await page.locator('#chat-btn').click();
  expect(await page.evaluate(() => window.__chat)).toBe(1);
  await expect(composer(page).locator('textarea')).toHaveValue('Half a thought');
  // Anywhere else the press starts a new pin, as it always did.
  await page.locator('#outro').click();
  await expect(composer(page).locator('textarea')).toHaveValue('');
});

test('a selector can be set in the config, and an invalid one is reported and has no effect', async ({ page }) => {
  await open(page, { attributes: '', config: { ignore: '.cookie-bar' } });
  await page.keyboard.press('p');
  await page.locator('#cookie-text').click();
  await expect(composer(page)).toHaveCount(0);

  const warnings = [];
  page.on('console', m => { if (m.type() === 'warning') warnings.push(m.text()); });
  await page.unroute('**/blocked-areas');
  await open(page, { attributes: 'data-ignore="div[["' });
  expect(warnings.filter(w => w.includes('data-ignore'))).toHaveLength(1);
  await page.keyboard.press('p');
  await page.locator('#chat-text').click();
  await expect(composer(page)).toHaveCount(0);
  await page.locator('#cookie-text').click();
  await expect(composer(page)).toBeVisible();
});
