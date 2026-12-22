// @ts-check
// The element a mark is attached to: outlined before the press, named in the
// comment box, and changeable until the comment is posted.
const { test, expect } = require('@playwright/test');

const card = (name, text) => `<article class="card" style="flex:1;padding:20px;border:1px solid #ccc">
  <h3 style="margin:0 0 10px">${name}</h3><p>${text}</p><a class="btn primary" href="#${name.toLowerCase()}" style="display:inline-block;padding:10px 20px">Choose ${name}</a></article>`;
const CONTENT = `
  <main style="max-width:900px;margin:60px;font:16px/1.5 sans-serif">
    <section id="plans"><h2>Plans</h2>
      <div class="grid" style="display:flex;gap:20px">${card('Basic', 'For one person.')}${card('Team', 'For five people.')}${card('Company', 'For everyone.')}</div>
    </section>
    <form style="margin-top:40px"><label>Name <input id="name" value="Ada"></label></form>
    <div id="widget"></div>
    <div style="height:1500px"></div>
  </main>`;

async function open(page, head = '') {
  await page.addInitScript(() => {
    localStorage.setItem('an-author', 'Test User');
    localStorage.setItem('an-off', '0');
  });
  await page.route('**/target-page', route => route.fulfill({ contentType: 'text/html',
    body: `<!doctype html><html><head><title>Plans</title>${head}</head><body style="margin:0">${CONTENT}
      <script src="/annotate.js" data-project="target" data-start-open="true"></script></body></html>` }));
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no waiting for animations
  await page.goto('/target-page');
  await expect(page.locator('#__an_bar')).toBeVisible();
}
const outline = page => page.locator('#__an_target.an-show');
const composer = page => page.locator('#__an_compose.an-show');
const nameInComposer = page => composer(page).locator('.an-ctarget code');
// The browser takes the focus out of the hidden field with the next frame;
// until then a shortcut key still goes to that field.
async function cancel(page) {
  await page.keyboard.press('Escape');
  await expect(composer(page)).toHaveCount(0);
  await expect(page.locator('#__an_compose textarea')).not.toBeFocused();
}
const around = page => composer(page).getByRole('button', { name: 'Attach to the element around it' });
const inside = page => composer(page).getByRole('button', { name: 'Attach to an element inside it' });
const teamHeading = page => page.locator('.card', { hasText: 'Team' }).locator('h3');

// Which element the last comment points to, by its own name.
const attachedTo = page => page.evaluate(() => {
  const { geom } = window.Annotate.comments().at(-1), node = document.querySelector(geom.selector);
  return node.nodeName.toLowerCase() + ': ' + node.textContent.replace(/\s+/g, ' ').trim().slice(0, 24);
});
async function post(page, text = 'Fix this') {
  await composer(page).locator('textarea').fill(text);
  await composer(page).locator('.an-primary').click();
  await expect(composer(page)).toHaveCount(0);
}
async function sameBox(a, b, tolerance = 3) {
  const [x, y] = await Promise.all([a.boundingBox(), b.boundingBox()]);
  for (const key of ['x', 'y', 'width', 'height']) expect(Math.abs(x[key] - y[key]), key).toBeLessThanOrEqual(tolerance);
}
// Where a mark is on the page. Marks are drawn anew on every layout change, so
// this reads the position in one step.
const place = (page, selector) => page.evaluate(selector => {
  const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
  return { x: x + scrollX, y: y + scrollY, width, height };
}, selector);
function samePlace(a, b, tolerance = 1) {
  for (const key of ['x', 'y', 'width', 'height']) expect(Math.abs(a[key] - b[key]), key).toBeLessThan(tolerance);
}
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

test('the outline shows the element a pin will be attached to', async ({ page }) => {
  await open(page);
  await expect(outline(page)).toHaveCount(0);
  await page.keyboard.press('p');
  await teamHeading(page).hover();
  await expect(outline(page).locator('span')).toHaveText('h3');
  await sameBox(outline(page), teamHeading(page));
  await teamHeading(page).click();
  await expect(nameInComposer(page)).toHaveText('h3');
  await expect(composer(page).locator('.an-ctarget')).toContainText('Team');
  await post(page);
  expect(await attachedTo(page)).toBe('h3: Team');
});

test('the arrow keys choose a larger element, and go back the same way', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await teamHeading(page).hover();
  const label = outline(page).locator('span');
  await expect(label).toHaveText('h3');
  await page.keyboard.press('ArrowUp');
  await expect(label).toHaveText('article.card');
  await sameBox(outline(page), page.locator('.card').nth(1));
  await page.keyboard.press('ArrowUp');
  await expect(label).toHaveText('div.grid');
  await page.keyboard.press('ArrowDown');
  await expect(label).toHaveText('article.card');
  const box = await teamHeading(page).boundingBox();
  const at = { x: box.x + 20, y: box.y + box.height / 2 };
  await page.mouse.click(at.x, at.y);
  await expect(nameInComposer(page)).toHaveText('article.card');
  await post(page);
  expect(await attachedTo(page)).toMatch(/^article: Team/);
  const pin = await place(page, '.an-pin');
  expect(Math.abs(pin.x + pin.width / 2 - at.x)).toBeLessThan(3);
  expect(Math.abs(pin.y + pin.height / 2 - at.y)).toBeLessThan(3);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a choice made with the arrow keys is dropped when the pointer moves to another element', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await teamHeading(page).hover();
  await page.keyboard.press('ArrowUp');
  await expect(outline(page).locator('span')).toHaveText('article.card');
  await page.locator('.btn').first().hover();
  await expect(outline(page).locator('span')).toHaveText('a.btn.primary');
});

test('the comment box can move a pin to the element around it and back, and the pin stays put', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await teamHeading(page).click();
  await expect(page.locator('.an-pin.an-draft')).toHaveCount(1);
  await page.mouse.move(5, 5); // a pin grows under the pointer
  const before = await place(page, '.an-pin');
  await expect(inside(page)).toBeDisabled();
  await around(page).click();
  await expect(nameInComposer(page)).toHaveText('article.card');
  await sameBox(outline(page), page.locator('.card').nth(1));
  await inside(page).click();
  await expect(nameInComposer(page)).toHaveText('h3');
  await around(page).click();
  samePlace(await place(page, '.an-pin'), before);
  await post(page);
  expect(await attachedTo(page)).toMatch(/^article: Team/);
  await expect(page.locator('.an-draft')).toHaveCount(0);
  await expect(page.locator('.an-pin')).toHaveCount(1);
  samePlace(await place(page, '.an-pin'), before);
});

test('the element around can be chosen all the way up to the whole page', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await teamHeading(page).click();
  for (const name of ['article.card', 'div.grid', 'section#plans', 'main', 'Whole page']) {
    await around(page).click();
    await expect(nameInComposer(page)).toHaveText(name);
  }
  await expect(around(page)).toBeDisabled();
  await post(page);
  expect((await page.evaluate(() => window.Annotate.comments()))[0].geom.selector).toBe('body');
});

for (const [key, kind, mark] of [['r', 'rect', '#__an_overlay rect'], ['c', 'circle', '#__an_overlay ellipse'], ['d', 'pen', '#__an_overlay path']]) {
  test(`a ${kind} drawn around a button is attached to the button, and stays put when that is changed`, async ({ page }) => {
    await open(page);
    await page.keyboard.press(key);
    const button = await page.locator('.btn').nth(1).boundingBox();
    await drag(page, { x: button.x - 8, y: button.y - 8 }, { x: button.x + button.width + 8, y: button.y + button.height + 8 });
    await expect(nameInComposer(page)).toHaveText('a.btn.primary');
    const before = await place(page, mark);
    await around(page).click();
    await expect(nameInComposer(page)).toHaveText('article.card');
    await inside(page).click();
    await expect(nameInComposer(page)).toHaveText('a.btn.primary');
    await expect(inside(page)).toBeDisabled();
    await post(page);
    expect(await attachedTo(page)).toBe('a: Choose Team');
    await page.reload();
    await expect(page.locator(mark)).toHaveCount(1);
    samePlace(await place(page, mark), before);
  });
}

test('plain boxes are found too, not only headings and links; words inside a line are not', async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.querySelector('#plans').insertAdjacentHTML('beforeend', `
    <div class="facts" style="display:flex;gap:20px;padding:20px"><div class="fact" style="padding:20px"><div class="value">0</div><div>Fees</div></div>
      <div class="fact" style="padding:20px"><div class="value">2</div><div>Shops</div></div></div>
    <table><tbody><tr><td>Contract</td><td style="padding:10px"><span class="no">No</span></td></tr></tbody></table>
    <p id="terms">Cancel <b>any time</b> you like.</p>`));
  for (const [selector, name] of [['.fact .value', 'div.value'], ['.no', 'td'], ['#terms b', 'p#terms']]) {
    await page.keyboard.press('p');
    await page.locator(selector).first().click();
    await expect(nameInComposer(page)).toHaveText(name);
    await cancel(page);
  }
  // Words inside a line can still be chosen by hand.
  await page.keyboard.press('p');
  await page.locator('.no').click();
  await inside(page).click();
  await expect(nameInComposer(page)).toHaveText('span.no');
  await cancel(page);
});

test('a shape is attached to what it is drawn around, not to what is behind it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });   // everything drawn below is in view
  await open(page);
  await page.evaluate(() => document.querySelector('#plans').insertAdjacentHTML('beforeend', `
    <div id="news"></div>
    <div class="chips" style="display:flex;gap:10px;margin-top:30px">${['One', 'Two', 'Three', 'Four'].map(t => `<span class="chip" style="padding:6px 14px">${t}</span>`).join('')}</div>
    <p class="terms" style="margin:30px 0 30px 40px;width:400px">Cancel any time you like, <b>no questions</b> asked.</p>
    <ul class="scroller" style="height:90px;overflow:auto;margin:0;padding:10px;list-style:none">${[1, 2, 3, 4, 5, 6].map(n => `<li class="row" style="height:24px;margin:4px">Row ${n}</li>`).join('')}</ul>
    <div class="blank" style="height:200px;position:relative"><i class="dot" style="position:absolute;left:300px;top:90px;width:8px;height:8px;background:#ccc"></i></div>`));
  // Draws around everything from the first to the last match, with some room.
  async function drawAround(key, selector, from, to, room = 8) {
    const [a, b] = [await page.locator(selector).nth(from).boundingBox(), await page.locator(selector).nth(to).boundingBox()];
    await page.keyboard.press(key);
    await drag(page, { x: a.x - room, y: a.y - room }, { x: b.x + b.width + room, y: b.y + b.height + room });
  }
  await drawAround('c', '.chip', 1, 1);
  await expect(nameInComposer(page)).toHaveText('span.chip');
  await cancel(page);
  // Part of a text, reached from the margin next to it.
  const terms = await page.locator('.terms').boundingBox();
  await page.keyboard.press('r');
  await drag(page, { x: terms.x - 30, y: terms.y - 8 }, { x: terms.x + 60, y: terms.y + terms.height + 8 });
  await expect(nameInComposer(page)).toHaveText('p.terms');
  await cancel(page);
  await page.keyboard.press('d');   // a line under the first words
  await drag(page, { x: terms.x - 6, y: terms.y + terms.height + 1 }, { x: terms.x + 90, y: terms.y + terms.height + 3 });
  await expect(nameInComposer(page)).toHaveText('p.terms');
  await cancel(page);
  // Never the scrolling box itself: its content would move away under the mark.
  await drawAround('r', '.row', 0, 1, 3);
  await expect(nameInComposer(page)).toHaveText('li.row');
  await cancel(page);
  // Something tiny in a large empty area is not what the shape is about.
  await drawAround('r', '.dot', 0, 0, 80);
  await expect(nameInComposer(page)).toHaveText('div.blank');
  await cancel(page);

  // Two of four: attached to the row, so content that grows above it (a tab
  // that is opened, say) does not leave the mark behind.
  await drawAround('r', '.chip', 1, 2);
  await expect(nameInComposer(page)).toHaveText('div.chips');
  await post(page);
  const offset = () => page.evaluate(() => {
    const mark = document.querySelector('#__an_overlay rect').getBoundingClientRect(), chip = document.querySelectorAll('.chip')[1].getBoundingClientRect();
    return { x: Math.round(mark.x - chip.x), y: Math.round(mark.y - chip.y) };
  });
  const before = await offset();
  await page.evaluate(() => { document.querySelector('#news').style.height = '120px'; });
  await expect.poll(offset).toEqual(before);
});

test('a pin on the label of a button is about the button', async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.querySelector('#plans').insertAdjacentHTML('beforeend', `
    <button class="cta" style="display:flex;gap:8px;padding:10px"><svg width="14" height="14"></svg><span class="label">Order now</span></button>
    <a class="tile" href="#rolls" style="display:block;padding:10px"><div class="name">Rolls</div><div>Fresh every day</div></a>`));
  for (const [selector, name] of [['.cta .label', 'button.cta'], ['.tile .name', 'div.name']]) {
    await page.keyboard.press('p');
    await page.locator(selector).click();
    await expect(nameInComposer(page)).toHaveText(name);
    await cancel(page);
  }
});

test('a mark stays on content that sticks to the window while the page scrolls', async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.querySelector('#plans').insertAdjacentHTML('beforeend', `
    <div style="display:flex;gap:40px;height:1400px"><div class="side" style="position:sticky;top:100px;align-self:flex-start"><div class="phone">Call us: 0800 123</div></div><p>Long story</p></div>`));
  const gap = () => page.evaluate(() => {
    const pin = document.querySelector('.an-pin').getBoundingClientRect(), phone = document.querySelector('.phone').getBoundingClientRect();
    return [Math.round(pin.x - phone.x), Math.round(pin.y - phone.y)];
  });
  await page.keyboard.press('p');
  await page.locator('.phone').click();
  await post(page);
  const before = await gap();
  await page.evaluate(() => window.scrollTo(0, 700));
  await expect.poll(gap).toEqual(before);
});

test('a section note can be moved to the element around it', async ({ page }) => {
  await open(page);
  await teamHeading(page).hover();
  await page.locator('#__an_plus.an-show').click();
  await expect(nameInComposer(page)).toHaveText('h3');
  await expect(outline(page)).toHaveCount(1);
  await around(page).click();
  await post(page);
  expect(await attachedTo(page)).toMatch(/^article: Team/);
  await expect(page.locator('.an-block-tab')).toHaveCount(1);
});

test('the outline leaves annotate\'s own controls alone and goes away with the tool', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await teamHeading(page).hover();
  await expect(outline(page)).toHaveCount(1);
  await page.locator('#__an_bar').hover();
  await expect(outline(page)).toHaveCount(0);

  await teamHeading(page).hover();
  await expect(outline(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(outline(page)).toHaveCount(0);

  await page.keyboard.press('p');
  await teamHeading(page).click();
  await expect(outline(page)).toHaveCount(1);
  await composer(page).locator('.an-ghost').click();
  await expect(outline(page)).toHaveCount(0);
  await expect(page.locator('.an-draft')).toHaveCount(0);

  await page.keyboard.press('p');
  await expect(outline(page)).toHaveCount(1);
  await page.evaluate(() => window.Annotate.disable());
  await expect(outline(page)).toHaveCount(0);

  await page.evaluate(() => { window.Annotate.enable(); window.Annotate.setTool('pin'); });
  await expect(outline(page)).toHaveCount(1);
  await page.evaluate(() => window.Annotate.destroy());
  await expect(page.locator('#__an_target')).toHaveCount(0);
});

test('a cancelled drawing leaves no outline behind', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  const box = await teamHeading(page).boundingBox();
  await page.evaluate(({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    const fire = (type, x, y) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
    fire('pointerdown', x, y); fire('pointermove', x + 60, y + 20); fire('pointercancel', x + 60, y + 20);
  }, { x: box.x + 5, y: box.y + 5 });
  await expect(outline(page)).toHaveCount(0);
  await expect(page.locator('#__an_overlay rect')).toHaveCount(0);
});

test('keys typed in a page field stay with the field', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await page.evaluate(() => {
    document.querySelector('#widget').attachShadow({ mode: 'open' }).innerHTML = '<input id="inner" value="">';
  });
  await teamHeading(page).hover();
  await expect(outline(page).locator('span')).toHaveText('h3');
  for (const field of ['#name', '#widget input']) {
    await page.locator(field).focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.type('va');
    await expect(outline(page).locator('span')).toHaveText('h3');
    await expect(page.locator('#__an_panel')).not.toHaveClass(/an-open/);
    await expect(page.locator('body')).toHaveClass(/an-drawing/);
    expect(await page.locator(field).inputValue()).toMatch(/va$|^va/);
  }
});

test('without a tool the arrow keys belong to the page', async ({ page }) => {
  await open(page);
  await teamHeading(page).hover();
  const taken = await page.evaluate(() => !document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })));
  expect(taken).toBe(false);
});

test('the mark being commented on follows its element when the page changes', async ({ page }) => {
  await open(page);
  await page.keyboard.press('p');
  await teamHeading(page).click();
  const heading = '.card:nth-of-type(2) h3';
  const [mark, element] = [await place(page, '.an-draft'), await place(page, heading)];
  await page.evaluate(() => document.querySelector('main').insertAdjacentHTML('afterbegin', '<div style="height:80px">News</div>'));
  const moved = (await place(page, heading)).y - element.y;
  expect(moved).toBeGreaterThan(70);
  await expect.poll(async () => Math.abs((await place(page, '.an-draft')).y - mark.y - moved)).toBeLessThan(0.5);
  await sameBox(outline(page), teamHeading(page));
});

test('on a touch screen the comment box names the element', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true });
  const page = await context.newPage();
  await open(page, '<meta name="viewport" content="width=device-width">');
  await page.locator('#__an_bar [data-tool=pin]').tap();
  await expect(outline(page)).toHaveCount(0);
  await teamHeading(page).tap();
  await expect(nameInComposer(page)).toHaveText('h3');
  await expect(outline(page)).toHaveCount(1);
  await around(page).tap();
  await expect(nameInComposer(page)).toHaveText('article.card');
  await context.close();
});
