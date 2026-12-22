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

test('a pin dropped between two rows stays where it was dropped', async ({ page }) => {
  // Rows directly inside the scroller, with gaps: a press in a gap lands on
  // the scroller itself, which is not a usable anchor.
  await page.evaluate(() => {
    const scroller = document.querySelector('#scroller');
    scroller.replaceChildren(...[...document.querySelectorAll('.row')]);
    document.querySelectorAll('.row').forEach(row => { row.style.margin = '24px 0'; });
  });
  const gap = await page.evaluate(() => {
    const a = document.querySelectorAll('.row')[3].getBoundingClientRect(), b = document.querySelectorAll('.row')[4].getBoundingClientRect();
    return { x: a.left + 300, y: (a.bottom + b.top) / 2 };
  });
  await page.keyboard.press('p');
  await page.mouse.click(gap.x, gap.y);
  const composer = page.locator('#__an_compose');
  await composer.locator('textarea').fill('In the gap');
  await composer.locator('.an-primary').click();
  const pin = await page.locator('.an-pin').evaluate(node => ({ x: parseFloat(node.style.left), y: parseFloat(node.style.top) }));
  // On a phone that shows the page zoomed out, one screen pixel is 2.5 here.
  expect(Math.abs(pin.x - gap.x)).toBeLessThan(3);
  expect(Math.abs(pin.y - gap.y)).toBeLessThan(3);
});

async function highlightRow(page, n, text) {
  await page.evaluate((n) => {
    const row = [...document.querySelectorAll('.row')].find(r => r.textContent === 'Row ' + n);
    const range = document.createRange();
    range.selectNodeContents(row);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', isPrimary: true }));
  }, n);
  const composer = page.locator('#__an_compose');
  await expect(composer).toHaveClass(/an-show/);
  await composer.locator('textarea').fill(text);
  await composer.locator('.an-primary').click();
  return page.evaluate(() => window.Annotate.comments().at(-1).id);
}

test('a highlight scrolled out of its container is not drawn over the header, and comes back', async ({ page }) => {
  await highlightRow(page, 2, 'Highlight on row 2');
  await expect(page.locator('.an-highlight')).toHaveCount(1);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 1200; });
  await expect(page.locator('.an-highlight')).toHaveCount(0);
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; });
  await expect(page.locator('.an-highlight')).toHaveCount(1);
});

test('focusing a highlight scrolls the inner container to it', async ({ page }) => {
  const id = await highlightRow(page, 30, 'Highlight on row 30');
  await page.evaluate(() => { document.querySelector('#scroller').scrollTop = 0; });
  const inView = () => page.evaluate(() => {
    const row = [...document.querySelectorAll('.row')].find(r => r.textContent === 'Row 30').getBoundingClientRect();
    const box = document.querySelector('#scroller').getBoundingClientRect();
    return row.top >= box.top && row.bottom <= box.bottom;
  });
  expect(await inView()).toBe(false);
  await page.evaluate((id) => window.Annotate.focus(id), id);
  await expect.poll(inView).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

// Puts a comment saved earlier on the page.
async function saved(page, type, geom) {
  return page.evaluate(([type, geom]) => {
    const now = new Date().toISOString();
    localStorage.setItem('annotate:scroll-shell', JSON.stringify({ comments: [{
      id: 'saved', type, author: 'T', text: 'Wrong price', color: '#f59e0b', page: 'scroll-shell:' + location.pathname,
      geom: { kind: type, ...geom }, resolved: false, replies: [], createdAt: now, updatedAt: now,
    }] }));
    window.Annotate.refresh();
    return 'saved';
  }, [type, geom]);
}

// Replaces the app with a normal page, where the window scrolls.
async function normalPage(page, html) {
  await page.evaluate((html) => {
    document.querySelector('style:not([id])').remove();
    document.documentElement.style.cssText = document.body.style.cssText = 'height:auto;overflow:visible;margin:0';
    document.querySelector('#root').outerHTML = '<main>' + html + '</main>';
  }, html);
}
// A table in a wrapper that scrolls left and right only.
const TABLE = '<div id="wrap" style="overflow-x:auto;width:500px"><table style="width:1500px"><tr><td>Plan</td><td>Price</td></tr></table></div>';

test('focusing a comment inside a sideways-scrolling table still scrolls the page', async ({ page }) => {
  await normalPage(page, '<div style="height:2400px"></div>' + TABLE + '<div style="height:2400px"></div>');
  const id = await saved(page, 'pin', { selector: '#wrap > table', x: 0.05, y: 0.5 });
  await page.evaluate((id) => window.Annotate.focus(id), id);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(1800);
  await expect(page.locator('.an-pin')).toBeInViewport();
});

// The tab of a section note: its box, how much of it can be pressed inside and
// outside the box of `selector`, and how wide the page is.
async function tab(page, selector) {
  return page.evaluate((selector) => {
    const node = document.querySelector('.an-block-tab'), b = document.querySelector(selector).getBoundingClientRect();
    const t = node ? node.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 };
    const found = { left: t.left, right: t.right, top: t.top, inside: 0, outside: 0, page: document.documentElement.scrollWidth };
    for (let x = t.left + 1; x < t.right; x += 2) for (let y = t.top + 1; y < t.bottom; y += 2) {
      if (node.contains(document.elementFromPoint(x, y))) found[x > b.left && x < b.right && y > b.top && y < b.bottom ? 'inside' : 'outside']++;
    }
    return found;
  }, selector);
}

// Closes the side panel, which would cover the tab, and waits until it is gone.
async function closePanel(page) {
  await page.evaluate(() => window.Annotate.close());
  await page.waitForFunction(() => document.querySelector('#__an_panel').getAnimations().length === 0);
}

test('the tab of a section note leaves the list with its section, and comes back', async ({ page }) => {
  await saved(page, 'block', { selector: '.list > div:nth-of-type(2)' });
  await closePanel(page);
  const scrollTo = top => page.evaluate((top) => { document.querySelector('#scroller').scrollTop = top; }, top);
  const atRest = await tab(page, '#scroller');
  expect(atRest.inside).toBeGreaterThan(0);
  expect(atRest.outside).toBe(0);
  expect(atRest.right).toBeLessThanOrEqual(await page.evaluate(() => document.querySelector('#scroller').getBoundingClientRect().right));

  // Row 2 starts 80px down the list. Its top is now 12px above the list's edge.
  await scrollTo(92);
  await expect.poll(async () => (await tab(page, '#scroller')).top).toBeCloseTo(atRest.top - 92, 0);
  const partly = await tab(page, '#scroller');
  expect(partly.inside).toBeGreaterThan(0);
  expect(partly.inside).toBeLessThan(atRest.inside);
  expect(partly.outside).toBe(0);

  await scrollTo(130);
  await expect(page.locator('.an-block-tab')).toHaveCount(0);
  await scrollTo(0);
  await expect.poll(async () => (await tab(page, '#scroller')).inside).toBe(atRest.inside);
});

test('the tab of a section note does not cover what is beside the list', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('#scroller').style.marginRight = '300px'; });
  await saved(page, 'block', { selector: '.list > div:nth-of-type(2)' });
  await closePanel(page);
  const found = await tab(page, '#scroller');
  expect(found.inside).toBeGreaterThan(0);
  expect(found.outside).toBe(0);
});

test('the tab of a section note does not cover the scrollbar of the list', async ({ page }) => {
  // Test browsers may hide scrollbars. A border takes up the same room at the edge.
  const edge = await page.evaluate(() => {
    const list = document.querySelector('#scroller');
    list.style.borderRight = '16px solid #999';
    return list.getBoundingClientRect().left + list.clientWidth;
  });
  await saved(page, 'block', { selector: '.list > div:nth-of-type(2)' });
  await closePanel(page);
  const found = await tab(page, '#scroller');
  expect(found.inside).toBeGreaterThan(0);
  expect(found.right).toBeLessThanOrEqual(edge);
});

test('the tab of a note on a wide table stays beside the part in view', async ({ page }) => {
  await normalPage(page, TABLE + '<div style="height:2400px"></div>');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  await saved(page, 'block', { selector: '#wrap > table' });
  await closePanel(page);
  for (const left of [0, 400, 1000]) {
    await page.evaluate((left) => new Promise((done) => {
      document.querySelector('#wrap').scrollLeft = left;
      // The tab follows in the next frame or the one after it.
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)));
    }), left);
    const found = await tab(page, 'body');
    expect(found.inside).toBeGreaterThan(0);
    expect(found.right).toBeLessThanOrEqual(500);
    expect(found.page).toBe(width);
  }
});

test('opening the note on a long section brings its tab into view', async ({ page }) => {
  await page.evaluate(() => { document.querySelectorAll('.row')[9].style.height = '900px'; });
  const id = await saved(page, 'block', { selector: '.list > div:nth-of-type(10)' });
  await page.evaluate((id) => window.Annotate.focus(id), id);
  await page.waitForFunction(() => { // until the smooth scrolling has ended
    const at = document.querySelector('#scroller').scrollTop, still = at > 0 && at === window.lastTop;
    window.lastTop = at;
    return still;
  }, null, { polling: 200 });
  await expect(page.locator('.an-block-tab')).toHaveCount(1);
  expect(await page.evaluate(() => {
    const t = document.querySelector('.an-block-tab').getBoundingClientRect(), s = document.querySelector('#scroller').getBoundingClientRect();
    return t.top >= s.top && t.bottom <= s.bottom;
  })).toBe(true);
});

test('on a normal page the tab sits beside the section, or inside the window when there is no room', async ({ page }) => {
  await normalPage(page, '<p id="narrow" style="margin:0;width:400px">Narrow</p><p id="full" style="margin:0">Full width</p>');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  await closePanel(page);
  await saved(page, 'block', { selector: '#narrow' });
  const narrow = await tab(page, 'body');
  expect(narrow.left).toBeCloseTo(414, 1);
  expect(narrow.top).toBeCloseTo(2, 1);
  expect(narrow.page).toBe(width);
  await saved(page, 'block', { selector: '#full' });
  const full = await tab(page, 'body');
  expect(full.inside).toBeGreaterThan(0);
  expect(full.right).toBeLessThanOrEqual(width);
  expect(full.page).toBe(width);
});
