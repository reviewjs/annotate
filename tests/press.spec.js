// @ts-check
// A press on a mark, by mouse, touch or keyboard, while the page keeps
// changing. Annotate draws its marks again shortly after every change, and a
// click only counts on an element that is there from the press to the release.
const { test, expect } = require('@playwright/test');

const CONTENT = `
  <main style="width:300px;margin:60px 20px;font:16px/1.5 sans-serif">
    <div id="news" style="height:40px">3 left</div>
    <h1 id="title" style="margin:20px 0">Fresh bread</h1>
    <p id="hours">Open from 7:00 to 13:00, and on Saturdays from 8:00 to noon.</p>
  </main>
  <div style="height:1200px"></div>`;

const record = (id, type, extra) => ({ id, type, author: 'Sam Lee', text: 'Text of ' + id, color: '#f59e0b', page: 'press:/press-page', resolved: false, replies: [],
  createdAt: '2026-05-01T09:30:00.000Z', updatedAt: '2026-05-01T09:30:00.000Z', ...extra });
const PIN = record('pin', 'pin', { geom: { kind: 'pin', selector: '#title', x: 0.5, y: 0.5 } });
const SHAPE = record('shape', 'shape', { geom: { kind: 'rect', selector: '#title', x: 0.1, y: 0, w: 0.5, h: 1 } });
const NOTE = record('note', 'block', { geom: { kind: 'block', selector: '#hours' } });
const LINES = record('lines', 'highlight', { anchor: { exact: 'from 7:00 to 13:00, and on Saturdays from', prefix: 'Open ', suffix: ' 8:00' } });

async function open(page, comments) {
  await page.addInitScript((comments) => {
    localStorage.setItem('an-author', 'Sam Lee');
    localStorage.setItem('an-off', '0');
    localStorage.setItem('annotate:press', JSON.stringify({ comments }));
  }, comments);
  await page.route('**/press-page', route => route.fulfill({ contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><title>Bakery</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${CONTENT}
      <script src="/annotate.js" data-project="press" data-start-open="true"></script></body></html>` }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/press-page');
  await expect(page.locator('#__an_bar')).toBeVisible();
}
// Presses the mouse button on a mark, in its middle or on its left line, and
// keeps it down.
async function press(page, mark, onLine) {
  await expect(page.locator(mark).first()).toBeVisible();
  const box = await page.evaluate(mark => document.querySelector(mark).getBoundingClientRect().toJSON(), mark);
  await page.mouse.move(box.x + (onLine ? 1 : box.width / 2), box.y + box.height / 2);
  await page.mouse.down();
}
// How far down the page the middle of a mark is. A pin grows under the pointer.
const middle = (page, mark) => page.evaluate(mark => {
  const box = document.querySelector(mark).getBoundingClientRect();
  return Math.round(box.top + box.height / 2 + scrollY);
}, mark);
const moveContent = page => page.evaluate(() => { document.getElementById('news').style.height = '100px'; });
const panel = page => page.locator('#__an_panel');
const activeCard = page => page.locator('.an-card.an-active');

for (const [name, comment, mark, onLine] of [
  ['a pin', PIN, '.an-pin'],
  ['the line of a shape', SHAPE, '.an-hit', true],
  ['the number of a shape', SHAPE, '#__an_overlay g'],
  ['the tab of a section note', NOTE, '.an-block-tab'],
  ['a mark whose element is gone', { ...PIN, geom: { ...PIN.geom, selector: '#gone' } }, '#__an_overlay g'],
  ['a highlight whose words are gone', { ...LINES, anchor: { exact: 'closed on Mondays', prefix: '', suffix: '' } }, '.an-unanchored-pill'],
]) test(`a press on ${name} counts when the page changes before the release`, async ({ page }) => {
  await open(page, [comment]);
  await press(page, mark, onLine);
  await page.evaluate(() => { document.getElementById('news').textContent = '2 left'; });
  await page.waitForTimeout(400);   // longer than the marks take to be drawn again
  await page.mouse.up();
  await expect(panel(page)).toHaveClass(/an-open/);
  await expect(activeCard(page)).toContainText(comment.text);
});

test('a mark stays under the pointer while it is pressed, and goes to its new place after that', async ({ page }) => {
  await open(page, [PIN]);
  const before = await middle(page, '.an-pin');
  await press(page, '.an-pin');
  await moveContent(page);
  await page.waitForTimeout(400);
  expect(await middle(page, '.an-pin')).toBe(before);
  await page.mouse.move(200, 500);   // released beside it, so nothing opens
  await page.mouse.up();
  await expect.poll(() => middle(page, '.an-pin')).toBe(before + 60);
  await expect(panel(page)).not.toHaveClass(/an-open/);
});

// Touches the pin and moves the content under it. Then takes the steps given:
// a time to wait, or an event on the pin that was touched. Returns how far down
// the pin of the page is after each of them.
const touchPin = (page, ...steps) => page.evaluate(async (steps) => {
  const pin = document.querySelector('.an-pin'), top = () => Math.round(document.querySelector('.an-pin').getBoundingClientRect().top + scrollY);
  const send = type => pin.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'touch' }));
  const before = top(), moved = [];
  send('pointerdown');
  document.getElementById('news').style.height = '100px';
  for (const step of steps) {
    if (typeof step === 'number') await new Promise(done => setTimeout(done, step));
    else if (step === 'click') pin.click();
    else send(step);
    moved.push(top() - before);
  }
  return moved;
}, steps);

test('a tap counts when the page changes before its click arrives', async ({ page }) => {
  await open(page, [PIN]);
  // Safari on a phone sends the click up to 350 ms after the finger has gone.
  expect(await touchPin(page, 'pointerup', 350, 'click')).toEqual([0, 0, 60]);
  await expect(activeCard(page)).toContainText(PIN.text);
});

test('a press that turns into a swipe lets the marks go at once', async ({ page }) => {
  await open(page, [PIN]);
  expect(await touchPin(page, 300, 'pointercancel', 50)).toEqual([0, 0, 60]);
});

test('a press whose end never comes does not hold the marks for good', async ({ page }) => {
  await open(page, [PIN]);
  expect(await touchPin(page, 1000, 1500)).toEqual([0, 60]);
});

test('a tool used on top of a mark shows the new one before the release', async ({ page }) => {
  await open(page, [PIN]);
  await page.keyboard.press('p');
  await press(page, '.an-pin');
  expect(await page.locator('.an-pin.an-draft').count()).toBe(1);   // at once
  await page.mouse.up();
  await expect(page.locator('#__an_compose')).toHaveClass(/an-show/);
  await expect(panel(page)).not.toHaveClass(/an-open/);
});

for (const [name, comment, mark, nth] of [
  ['a pin', PIN, '.an-pin', 0],
  ['the number of a shape', SHAPE, '#__an_overlay g', 0],
  ['the tab of a section note', NOTE, '.an-block-tab', 0],
  ['the second line of a highlight', LINES, '.an-highlight', 1],
]) test(`${name} keeps the keyboard focus when the page changes`, async ({ page }) => {
  await open(page, [comment]);
  const focused = page.locator(mark).nth(nth), before = await middle(page, mark);
  await focused.focus();
  await moveContent(page);
  await expect.poll(() => middle(page, mark)).toBe(before + 60);   // drawn again
  await expect(focused).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toHaveClass(/an-open/);
  await expect(activeCard(page)).toContainText(comment.text);
});

test('a page that changes something on every focus does not make the marks draw again for ever', async ({ page }) => {
  await open(page, [PIN]);
  await page.evaluate(() => {
    document.addEventListener('focusin', () => document.body.classList.toggle('focus-moved'));
    window.__drawn = 0;
    new MutationObserver(() => { window.__drawn++; }).observe(document.getElementById('__an_pins'), { childList: true });
  });
  await page.locator('.an-pin').focus();
  await page.waitForTimeout(1500);
  // Once for the change, and twice more right after loading. Not every 150 ms.
  expect(await page.evaluate(() => window.__drawn)).toBeLessThanOrEqual(3);
  await expect(page.locator('.an-pin')).toBeFocused();
});
