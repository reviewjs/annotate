// @ts-check
const { test, expect } = require('@playwright/test');

// Apps that keep a fixed-height shell and scroll an inner element: marks
// must move with the scrolled content, not stay put over the shell.

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/fixtures/scroll-shell');
  await page.evaluate(() => {
    Object.keys(localStorage).forEach(k => { if (k.startsWith('annotate:') || k.startsWith('an-')) localStorage.removeItem(k); });
    localStorage.setItem('an-author', 'Test User');
  });
  await page.reload();
  await page.waitForFunction(() => !!window.Annotate);
  await page.evaluate(() => window.Annotate.open());
});

async function pinOnRow(page, n, text) {
  const row = page.locator('.row', { hasText: new RegExp('^Row ' + n + '$') });
  const box = await row.boundingBox();
  await page.keyboard.press('p');
  // Click in empty space in the row, clear of the text and the side panel.
  await page.mouse.click(box.x + 300, box.y + box.height / 2);
  const composer = page.locator('#__an_compose');
  await expect(composer).toHaveClass(/an-show/);
  await composer.locator('textarea').fill(text);
  await composer.locator('.an-primary').click();
  return page.evaluate(() => {
    const list = window.Annotate.comments();
    return list[list.length - 1].id;
  });
}

// Viewport y of the pin's centre, minus the y of a row's centre.
async function pinOffsetFromRow(page, n) {
  return page.evaluate((n) => {
    const pin = document.querySelector('.an-pin');
    const row = [...document.querySelectorAll('.row')].find(r => r.textContent === 'Row ' + n);
    const p = pin.getBoundingClientRect(), r = row.getBoundingClientRect();
    return (p.top + p.height / 2) - (r.top + r.height / 2);
  }, n);
}

test('the anchor is inside the scroll container, not the fixed shell', async ({ page }) => {
  await pinOnRow(page, 3, 'Pin in the list');
  const inside = await page.evaluate(() => {
    const list = window.Annotate.comments();
    const el = document.querySelector(list[list.length - 1].geom.selector);
    return document.querySelector('#scroller').contains(el) && el !== document.querySelector('#scroller');
  });
  expect(inside).toBe(true);
});

test('a pin moves with the content when the inner container scrolls', async ({ page }) => {
  await pinOnRow(page, 3, 'Pin on row 3');
  const before = await pinOffsetFromRow(page, 3);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 120; });
  await expect.poll(() => pinOffsetFromRow(page, 3)).toBeLessThan(Math.abs(before) + 4);
  expect(Math.abs(await pinOffsetFromRow(page, 3) - before)).toBeLessThan(4);
});

test('a pin scrolled out of its container is not drawn over the header', async ({ page }) => {
  await pinOnRow(page, 2, 'Pin on row 2');
  await expect(page.locator('.an-pin')).toHaveCount(1);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 1200; });
  await expect(page.locator('.an-pin')).toHaveCount(0);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; });
  await expect(page.locator('.an-pin')).toHaveCount(1);
});

test('focusing a comment scrolls the inner container to it', async ({ page }) => {
  const id = await pinOnRow(page, 4, 'Pin on row 4');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 2000; });
  await page.evaluate((id) => window.Annotate.focus(id), id);
  await expect.poll(() => page.evaluate(() => document.querySelector('#scroller').scrollTop)).toBeLessThan(400);
  await expect(page.locator('.an-pin')).toHaveCount(1);
});
