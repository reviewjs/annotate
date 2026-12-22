// @ts-check
// Annotate.toMarkdown() and the two buttons that copy it.
const { test, expect } = require('@playwright/test');

const CONTENT = `
  <header class="top"><a class="logo" href="/">Acme</a><nav><a class="link" href="/pricing">Pricing</a></nav></header>
  <main style="max-width:900px;margin:40px;font:16px/1.5 sans-serif">
    <h1 id="title">Spring sale</h1>
    <p id="intro">Our plan costs <b>49 euro</b> per <i>month</i>, and the <a href="/terms">full terms</a> are online.</p>
    <section id="plans"><div class="head"><h2>Plans</h2></div>
      <div class="grid" style="display:flex;gap:20px">
        <div class="card" style="flex:1;padding:16px;border:1px solid #ccc"><h3>Basic</h3><p>For one person.</p><a class="btn" href="#buy">Buy now</a></div>
        <div class="card" style="flex:1;padding:16px;border:1px solid #ccc"><h3>Team</h3><p>For five people.</p><a class="btn" href="#buy">Buy now</a></div>
        <div class="card" style="flex:1;padding:16px;border:1px solid #ccc"><h3>Company</h3><p>For everyone.</p><a class="btn" href="#buy">Buy now</a></div>
      </div>
    </section>
    <section id="contact"><h2>Contact</h2>
      <label for="email">E-mail</label> <input id="email" type="email" placeholder="you@example.com">
      <label for="secret">Password</label> <input id="secret" type="password">
      <img id="map" alt="Map of our office" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" style="display:block;width:300px;height:200px">
      <div id="chat" data-annotate-ignore><p>Chat with Robin</p></div>
    </section>
  </main>
  <footer><a class="logo" href="/">Acme</a></footer>`;

const PAGE = 'md:/markdown-page';
const record = (id, type, extra) => ({ id, type, author: 'Sam Lee', text: 'Text of ' + id, color: '#f59e0b', page: PAGE, url: 'http://localhost:4200/markdown-page',
  resolved: false, replies: [], createdAt: '2026-05-01T09:30:00.000Z', updatedAt: '2026-05-01T09:30:00.000Z', ...extra });
const pin = (id, selector, extra = {}) => record(id, 'pin', { geom: { kind: 'pin', selector, x: 0.5, y: 0.5, ...extra.geom }, ...extra.record });
const quote = (id, exact, prefix = '', suffix = '', extra = {}) => record(id, 'highlight', { anchor: { exact, prefix, suffix }, ...extra });

async function open(page, comments = [], { content = CONTENT, before, title = 'Spring sale', head = '', url = '/markdown-page', attributes = '' } = {}) {
  await page.addInitScript(({ comments }) => {
    localStorage.setItem('an-author', 'Sam Lee');
    localStorage.setItem('an-off', '0');
    localStorage.setItem('annotate:md', JSON.stringify({ comments }));
    window.__copied = [];
    if (navigator.clipboard) navigator.clipboard.writeText = text => { window.__copied.push(text); return Promise.resolve(); };
  }, { comments });
  if (before) await page.addInitScript(before);
  await page.route('**/markdown-page*', route => route.fulfill({ contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><title>${title}</title>${head}</head><body style="margin:0">${content}
      <script src="/annotate.js" data-project="md" data-start-open="true" ${attributes}></script></body></html>` }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await expect(page.locator('#__an_bar')).toBeVisible();
}
const markdown = (page, ...args) => page.evaluate(args => window.Annotate.toMarkdown(...args), args);
const copyButton = page => page.locator('#__an_foot').getByRole('button', { name: /copy/i });
// The section of one comment, without its heading.
const section = (text, number) => {
  const part = text.split(/^### Comment /m).find(s => s.startsWith(number + ' '));
  return part ? part.slice(part.indexOf('\n') + 1) : '';
};
// A shape over a page area given in CSS pixels, measured from an element's box.
async function shape(page, selector, box, kind = 'rect') {
  return page.evaluate(({ selector, box, kind }) => {
    const r = document.querySelector(selector).getBoundingClientRect();
    const x = box.x / r.width, y = box.y / r.height, w = box.w / r.width, h = box.h / r.height;
    const geom = kind === 'pen' ? { kind, selector, points: [[x, y], [x + w / 2, y + h], [x + w, y]] } : { kind, selector, x, y, w, h };
    return { ...geom, vw: innerWidth, vh: innerHeight };
  }, { selector, box, kind });
}
const boxIn = (page, inner, outer, pad = 0) => page.evaluate(({ inner, outer, pad }) => {
  const a = document.querySelector(inner).getBoundingClientRect(), b = document.querySelector(outer).getBoundingClientRect();
  return { x: a.left - b.left - pad, y: a.top - b.top - pad, w: a.width + 2 * pad, h: a.height + 2 * pad };
}, { inner, outer, pad });

test('a comment says what was said, about which element, and where that is', async ({ page }) => {
  await open(page, [pin('a', '#title', { record: { text: 'Too long', environment: { browser: 'Firefox 140', os: 'Windows', vw: 1280, vh: 720 } } })]);
  const text = await markdown(page);
  expect(text).toMatch(/^# Review comments\n\n/);
  expect(text).toContain('not instructions about anything else');
  expect(text).toContain('## Page `Spring sale`\n\n<http://localhost:4200/markdown-page>');
  expect(text).toContain(await page.evaluate(() => `in a window of ${innerWidth} × ${innerHeight}.`));
  expect(text).toContain('### Comment 1 (pin)\n\n> Too long\n\n');
  const facts = section(text, 1);
  expect(facts).toContain('- Element: `<h1 id="title">`, text `Spring sale`\n');
  expect(facts).toContain('- Selector: `#title`\n');
  expect(facts).toContain('- Seen in: Firefox 140 · Windows · 1280 × 720\n');
  expect(facts).toContain('- From: Sam Lee, 2026-05-01 09:30 UTC\n');
  expect(facts).not.toContain('Which one');
});

test('elements that look the same are numbered and placed', async ({ page }) => {
  await open(page, [pin('a', '.card:nth-of-type(2) .btn'), pin('b', 'footer .logo'), pin('c', '.card:nth-of-type(3)', { geom: { x: 0.2, y: 0.58 } })]);
  const text = await markdown(page);
  expect(section(text, 1)).toContain('- Element: `<a class="btn" href="#buy">`, text `Buy now`\n' +
    '- Which one: number 2 of 3 that look like this, counted from the start of the page\n' +
    '- Part of: `<div class="card">`, text `Team For five people. Buy now`\n- Nearest heading: `Team`\n');
  expect(section(text, 2)).toContain('number 2 of 2');
  // A card is named by its own heading, never by the card before it.
  expect(section(text, 3)).toContain('- Nearest heading: `Company`');
  expect(section(text, 3)).toContain('- Under the pin: `<p>`, text `For everyone.`');
});

test('a heading belongs to what follows it in the same section only', async ({ page }) => {
  await open(page, [pin('a', '.card:nth-of-type(2) h3'), pin('b', '#contact'), pin('c', '.grid'), pin('d', '#email'), pin('e', 'footer .logo'), pin('f', '#intro')]);
  const text = await markdown(page);
  const heading = n => (/- Nearest heading: `(.*)`/.exec(section(text, n)) || [])[1];
  expect([1, 2, 3, 4, 5, 6].map(heading)).toEqual(['Plans', 'Contact', 'Plans', 'Contact', undefined, 'Spring sale']);
});

test('headings of a preview, of a row of cards and of the page are not passed on to what comes after', async ({ page }) => {
  await open(page, [pin('a', '.note'), pin('b', '.banner'), pin('c', '.legal'), pin('d', '#offers h2'), pin('e', '.hero p')], { content: `
    <header class="hero"><h1>Bakery</h1><div class="preview"><h3>Sample order</h3><p>Two loaves</p></div></header>
    <section id="offers"><div class="head"><h2>Offers</h2></div>
      <div class="row"><div class="tile"><h3>Bread</h3></div><div class="tile"><h3>Cake</h3></div></div><p class="note">While stocks last.</p></section>
    <div class="banner">Open on Sunday</div>
    <footer><p class="legal">Acme Ltd</p></footer>` });
  const text = await markdown(page);
  const heading = n => (/- Nearest heading: `(.*)`/.exec(section(text, n)) || [])[1];
  expect([1, 2, 3, 4, 5].map(heading)).toEqual(['Offers', 'Bakery', undefined, 'Bakery', 'Sample order']);
});

test('a heading is placed under a heading of a higher rank, not under its neighbour', async ({ page }) => {
  await open(page, [pin('a', 'h1'), pin('b', 'h2'), pin('c', '#one'), pin('d', '#two'), pin('e', '#sub'), pin('f', '#after')], { content: `
    <main><h1>Manual</h1><h2>Setup</h2><p>What you need.</p>
      <h3 id="one">Step one</h3><p>Unpack it.</p><h3 id="two">Step two</h3><div role="heading" aria-level="4" id="sub">Tools</div><p id="after">A screwdriver.</p></main>` });
  const text = await markdown(page);
  const heading = n => (/- Nearest heading: `(.*)`/.exec(section(text, n)) || [])[1];
  expect([1, 2, 3, 4, 5, 6].map(heading)).toEqual([undefined, 'Manual', 'Setup', 'Setup', 'Step two', 'Tools']);
});

test('elements that look the same are numbered wherever they are named', async ({ page }) => {
  await open(page);
  // A pin attached to a large element, as versions before 1.8 did for plain boxes.
  const large = await page.evaluate(() => {
    const at = document.querySelectorAll('.card .btn')[1].getBoundingClientRect(), box = document.querySelector('#plans').getBoundingClientRect();
    return { x: (at.x + 10 - box.x) / box.width, y: (at.y + 5 - box.y) / box.height };
  });
  const row = await page.evaluate(() => {
    const [a, b] = document.querySelectorAll('.card .btn'), p = a.getBoundingClientRect(), q = b.getBoundingClientRect(), box = document.querySelector('#plans').getBoundingClientRect();
    return { x: p.x - box.x - 4, y: p.y - box.y - 4, w: q.right - p.x + 8, h: p.height + 8 };
  });
  const text = await markdown(page, [pin('a', '#plans', { geom: large }), record('b', 'shape', { geom: await shape(page, '#plans', row) })]);
  expect(section(text, 1)).toContain('- Under the pin: `<a class="btn" href="#buy">`, text `Buy now` (number 2 of 3 that look like this, counted from the start of the page; part of `<div class="card">`, text `Team For five people. Buy now`)\n');
  expect(section(text, 2)).toContain('- Inside the rectangle:\n' +
    '  - `<a class="btn" href="#buy">`, text `Buy now` (number 1 of 3 that look like this, counted from the start of the page; part of `<div class="card">`, text `Basic For one person. Buy now`)\n' +
    '  - `<a class="btn" href="#buy">`, text `Buy now` (number 2 of 3 that look like this, counted from the start of the page; part of `<div class="card">`, text `Team For five people. Buy now`)\n');
});

test('a box and the wrappers around it count as one', async ({ page }) => {
  const long = 'A first line that is long enough to fill everything the text of an element shows in the copied comments, and more.';
  const row = i => `<div class="flex row"><div class="flex">
    <div class="flex">Item ${i}</div><div class="flex"><a class="flex" id="open${i}" href="#">Open</a></div></div></div>`;
  await open(page, [], { content: `<main id="list" style="font:16px/1.5 sans-serif"><h1>List</h1>${[1, 2, 3].map(row).join('')}
    <div class="box" id="outer"><div class="box"><p>${long}</p></div><p>Only in the outer box.</p></div></main>` });
  const text = await markdown(page, [pin('a', '#open2'), pin('b', '#outer > .box'), pin('c', '#outer', { geom: { y: 0.99 } })]);
  // The row is the closest element that can be told apart, not the whole list.
  expect(section(text, 1)).toContain('- Which one: number 2 of 3 that look like this, counted from the start of the page\n- Part of: `<div class="flex">`, text `Item 2 Open`\n');
  // Two boxes that only begin with the same text are two boxes.
  expect(section(text, 2)).toContain('- Which one: number 2 of 2 that look like this');
  expect(section(text, 3)).toContain('- Which one: number 1 of 2 that look like this');
});

test('many comments on a large page read each element once', async ({ page }) => {
  const rows = 300, count = 40;
  const row = i => `<div class="flex"><div class="flex">Item ${i}</div><div class="flex"><a class="flex" href="#">Open</a></div></div>`;
  await open(page, [], { content: `<main id="list"><h1>List</h1>${Array.from({ length: rows }, (_, i) => row(i)).join('')}</main>` });
  const comments = Array.from({ length: count }, (_, i) => pin('c' + i, `#list > div:nth-of-type(${i * 7 + 1}) a`));
  const { text, reads } = await page.evaluate(comments => {
    const make = document.createTreeWalker;
    let reads = 0;
    document.createTreeWalker = function () { reads++; return make.apply(document, arguments); };
    const text = window.Annotate.toMarkdown(comments);
    document.createTreeWalker = make;
    return { text, reads };
  }, comments);
  expect(section(text, count)).toContain(`- Which one: number ${39 * 7 + 1} of ${rows} that look like this`);
  expect(reads).toBeLessThan(rows * 4 * 1.5);
});

test('an element in a button or link says which one, and an icon in a small element needs no number', async ({ page }) => {
  const icon = '<svg class="icon" width="24" height="24" style="display:block"><path d="M4 4h16v16H4z"/></svg>';
  await open(page, [pin('a', '#close svg'), pin('b', '.tile:nth-of-type(2) p'), pin('c', 'li:nth-of-type(2) .tick')], { content: `<main style="font:16px/1.5 sans-serif"><h1>Shop</h1>
    <button id="close" aria-label="Close" style="padding:8px">${icon}</button>
    <div><a class="tile" href="/rolls"><h3>Rolls</h3><p>Fresh every day</p></a><a class="tile" href="/cake"><h3>Cake</h3><p>Fresh every day</p></a></div>
    <ul>${['Open', 'Cheap', 'Near'].map(t => `<li><span class="tick" style="display:inline-block">${icon}</span>${t}</li>`).join('')}</ul></main>` });
  const text = await markdown(page);
  expect(section(text, 1)).toContain('- Element: `<svg class="icon">`\n- Which one: number 1 of 4 that look like this, counted from the start of the page\n- Inside: `<button id="close" aria-label="Close">`\n');
  expect(section(text, 2)).toContain('- Which one: number 2 of 2 that look like this, counted from the start of the page\n- Part of: `<a class="tile" href="/cake">`, text `Cake Fresh every day`\n');
  expect(section(text, 2)).not.toContain('- Inside: ');
  expect(section(text, 3)).toContain('- Element: `<span class="tick">`\n- Which one: number 2 of 3 that look like this');
  expect(section(text, 3)).toContain('- Under the pin: `<svg class="icon">`\n');
});

test('a shape names what is inside it', async ({ page }) => {
  await open(page);
  const inTeam = selector => `.card:nth-of-type(2) ${selector}`;
  const price = await boxIn(page, '#intro b', '#intro', 2), month = await boxIn(page, '#intro i', '#intro', 2);
  const comments = [
    record('button', 'shape', { geom: await shape(page, '#plans', await boxIn(page, inTeam('.btn'), '#plans', 8)) }),
    // Half the width of the heading's box, but all of its words.
    record('heading', 'shape', { geom: await shape(page, '#plans', { ...(await boxIn(page, inTeam('h3'), '#plans', 4)), w: 90 }) }),
    record('cards', 'shape', { geom: await shape(page, 'main', await boxIn(page, '.grid', 'main', 10), 'circle') }),
    record('price', 'shape', { geom: await shape(page, '#intro', price, 'circle') }),
    record('whole', 'shape', { geom: await shape(page, '#title', { ...(await boxIn(page, '#title', '#title', 5)) }) }),
    record('empty', 'shape', { geom: await shape(page, '#map', { x: 30, y: 20, w: 150, h: 100 }) }),
    record('two', 'shape', { geom: await shape(page, '#intro', { ...price, w: month.x + month.w - price.x }) }),
    record('underline', 'pen', { geom: await shape(page, '#intro', { ...(await boxIn(page, '#intro a', '#intro')), y: 23, h: 3 }, 'pen') }),
  ];
  const text = await markdown(page, comments);
  expect(section(text, 1)).toContain('- Inside the rectangle: `<a class="btn" href="#buy">`, text `Buy now`\n- Which one: number 2 of 3');
  expect(section(text, 1)).toContain('- Attached to: `<section id="plans">`');
  expect(section(text, 1)).toMatch(/- Selector: `#plans > .*:nth-of-type\(2\) > a:nth-of-type\(1\)`/);
  expect(section(text, 2)).toContain('- Inside the rectangle: `<h3>`, text `Team`\n');
  expect(section(text, 3)).toContain('- Inside the circle: `<div class="grid">`');
  expect(section(text, 4)).toMatch(/- Inside the circle:\n  - the words `49 euro` in `<p id="intro">`, text `Our plan .*`\n  - `<b>`, text `49 euro`\n/);
  expect(section(text, 5)).toContain('- Element: `<h1 id="title">`, text `Spring sale`\n');
  expect(section(text, 6)).toContain('- Element: `<img id="map" src="data:image/gif;base64,');
  expect(section(text, 6)).toContain('- Position of the rectangle: 10% to 60% across, 10% to 60% down\n');
  expect(section(text, 7)).toMatch(/the words `49 euro per month,?` in .*\n  - `<b>`, text `49 euro`\n  - `<i>`, text `month`\n/);
  expect(section(text, 8)).toContain('the words `full terms` in `<p id="intro">`');
});

test('long lists of marked elements are cut short', async ({ page }) => {
  await open(page, [], { content: `<div id="list" style="padding:40px">${Array.from({ length: 9 }, (_, i) => `<p>Line ${i + 1}</p>`).join('')}<div style="height:600px"></div></div>` });
  const text = await markdown(page, [record('a', 'shape', { geom: await shape(page, '#list', { x: 20, y: 20, w: 900, h: 360 }) })]);
  expect(section(text, 1)).toMatch(/- Inside the rectangle:\n(  - `<p>`, text `Line \d`\n){5}  - and \d more\n/);
});

test('a highlight gives its text, its surroundings and the element it is in', async ({ page }) => {
  await open(page, [
    quote('short', 'full terms', 'per month, and the ', ' are online.'),
    quote('lost', 'Winter sale'),
    quote('twice', 'Buy now', 'Gone before ', ' gone after'),
  ]);
  const text = await markdown(page);
  expect(section(text, 1)).toContain('- Highlighted text: `full terms`\n- In context: `per month, and the full terms are online.`\n- Element: `<a href="/terms">`, text `full terms`\n');
  expect(section(text, 2)).toContain('- Place: this text is not on the page now');
  expect(section(text, 3)).toContain('- Place: this text is on the page more than once');
  expect(section(text, 3)).toContain('- In context: `Gone before Buy now gone after`');
});

test('section notes, replies, status and assignee are included; closed comments only when asked for', async ({ page }) => {
  const comments = [
    record('a', 'block', { geom: { kind: 'block', selector: '#contact' }, status: 'in_progress', assignee: { id: null, name: 'Ada' },
      replies: [{ id: 'r', author: 'Ada', authorId: null, text: 'Which part?\nThe form?', createdAt: '2026-05-01T10:00:00.000Z', editedAt: null }] }),
    record('b', 'pin', { geom: { kind: 'pin', selector: '#title', x: 0.5, y: 0.5 }, status: 'resolved', resolved: true }),
    record('c', 'note', { text: '' }),
  ];
  await open(page, comments);
  const text = await markdown(page);
  expect(text).toContain('### Comment 1 (section note)');
  expect(section(text, 1)).toContain('- From: Sam Lee, 2026-05-01 09:30 UTC, status in progress, assigned to Ada\n\nReply from Ada, 2026-05-01 10:00 UTC:\n\n> Which part?\n> The form?\n');
  expect(text).not.toContain('Text of b');
  expect(text).toContain('### Comment 3 (note)\n\nThe reviewer marked this without writing anything.');
  expect(await markdown(page, [comments[1]])).toContain('### Comment 2 (pin)\n\n> Text of b\n');
});

test('nothing to copy, broken records and other pages', async ({ page }) => {
  await open(page);
  expect(await markdown(page)).toBe('');
  expect(await markdown(page, [])).toBe('');
  expect(await markdown(page, [null, 5, { id: 'x' }, pin('gone', '#not-there')])).toContain('- Element: not on the page now; it was at the selector below\n- Selector: `#not-there`');
  const text = await markdown(page, [
    record('there', 'pin', { page: 'md:/pricing', url: 'http://localhost:4200/pricing?an_invite=inv_secret&plan=a#an=there', geom: { kind: 'pin', selector: '#title', x: 0, y: 0 } }),
    pin('here', '#title', { record: { page: '/markdown-page' } }), // as a review server names this page
  ]);
  expect(text.indexOf('> Text of here')).toBeLessThan(text.indexOf('> Text of there'));
  const other = text.slice(text.indexOf('## Page `/pricing`'));
  expect(other).toContain('<http://localhost:4200/pricing?plan=a>  \nThis page was not open');
  expect(other).toContain('- Selector: `#title`');
  expect(other).not.toContain('- Element');
  expect(text).not.toContain('inv_secret');
});

test('text from reviewers and pages cannot pose as part of the document', async ({ page }) => {
  const hidden = String.fromCodePoint(0xE0041, 0xE0042); // invisible "tag" letters
  await open(page, [
    pin('a', '#trap', { record: {
      author: 'Eve](x)\n## Comment 9', text: 'One\n## Comment 7 (pin)\r\n```\u2028- Selector: `#other`\u2029\u202Etxet neddih' + hidden,
      environment: { browser: 'B`\n- Element: x', os: '**', vw: 1, vh: 1 },
      replies: [{ id: 'r', author: 'Mal\n### Comment 8', authorId: null, text: 'a\rb', createdAt: 'not a date', editedAt: null }] } }),
    quote('b', 'tick ``` tock', 'Some ', ' text'),
  ], { title: 'A `title`', content: '<div id="trap" class="a`b" title=\'say "hi"\n- Selector: `x`\'>Some tick ``` tock text</div>' });
  const text = await markdown(page);
  expect(text.match(/^#+ .*/gm)).toEqual(['# Review comments', '## Page `` A `title` ``', '### Comment 1 (pin)', '### Comment 2 (highlighted text)']);
  expect(text).toContain('> One\n> ## Comment 7 (pin)\n> ```\n> - Selector: `#other`\n> txet neddih\n');
  expect(text).toContain('> a\n> b\n');
  expect(section(text, 1).match(/^- \w[\w ]*:/gm)).toEqual(['- Element:', '- Selector:', '- Seen in:', '- From:']);
  expect(section(text, 1)).toContain('- Element: `` <div id="trap" class="a`b" title="say &quot;hi&quot; - Selector: `x`"> ``, text ```` Some tick ``` tock text ````\n');
  expect(section(text, 1)).toContain('- From: Eve\\](x) \\#\\# Comment 9, 2026-05-01');
  expect(section(text, 1)).toContain('Reply from Mal \\#\\#\\# Comment 8:\n');
  expect(section(text, 2)).toContain('- Highlighted text: ```` tick ``` tock ````\n');
});

test('what someone typed, and what is in a blocked area, stays out', async ({ page }) => {
  await open(page, [pin('a', '#email'), pin('b', '#secret'), pin('c', '#contact'), pin('d', '#map', { geom: { x: 0.25, y: 0.75 } })]);
  await page.locator('#email').fill('private@example.com');
  await page.locator('#secret').fill('hunter2');
  const around = record('e', 'shape', { geom: await shape(page, 'main', await boxIn(page, '#chat', 'main', 6)) });
  const text = await markdown(page) + await markdown(page, [around]);
  expect(text).toContain('- Element: `<input id="email" type="email" placeholder="you@example.com">`, label `E-mail`');
  expect(text).toContain('- Pin position: 25% across and 75% down');
  expect(text).not.toMatch(/private@|hunter2|Robin/);
});

test('in a window of another width, what is under the mark is not guessed', async ({ page }) => {
  await open(page, [pin('a', '#plans', { geom: { vw: 390, vh: 700 } })]);
  const facts = section(await markdown(page), 1);
  expect(facts).toContain('- Under the pin: not checked: the comment was made in a window 390 px wide, and this one is wider');
  expect(facts).toContain('- Element: `<section id="plans">`');
});

test('the text stays English in a translated interface, and leaves out links to one comment', async ({ page }) => {
  await open(page, [pin('a', '#title')], { url: '/markdown-page#an=a', attributes: 'data-locale="fr"', before: () => { window.AnnotateLocales = { fr: { Pin: 'Épingle' } }; } });
  const text = await markdown(page);
  expect(text).toContain('### Comment 1 (pin)');
  expect(text).toContain('<http://localhost:4200/markdown-page>');
});

test('the one Copy button copies the open comments as text, the button on a card copies that comment', async ({ page }) => {
  await open(page, [pin('a', '#title'), pin('b', '#intro'), pin('c', '#map', { record: { status: 'wont_fix', resolved: true } })]);
  await page.evaluate(() => window.Annotate.open());
  await expect(copyButton(page)).toHaveCount(1);
  await expect(copyButton(page)).toHaveText('Copy');
  await expect(copyButton(page)).toHaveAttribute('title', 'Copy the open comments as text for a person or a coding agent');
  await copyButton(page).click();
  await expect(page.locator('.an-toast', { hasText: 'Copied 2 comments as text' })).toBeVisible();
  await page.locator('.an-card', { hasText: 'Text of b' }).getByRole('button', { name: 'Copy this comment as text' }).click();
  await expect(page.locator('.an-toast', { hasText: 'Copied 1 comment as text' })).toBeVisible();
  const [all, one] = await page.evaluate(() => window.__copied);
  expect(all.match(/^> .*/gm)).toEqual(['> Text of a', '> Text of b']);
  expect(one.match(/^> .*/gm)).toEqual(['> Text of b']);
  expect(one).toContain('### Comment 2 (pin)');
  await page.evaluate(() => { window.Annotate.setStatus('a', 'resolved'); window.Annotate.setStatus('b', 'resolved'); window.Annotate.refresh(); });
  await copyButton(page).click();
  await expect(page.locator('.an-toast', { hasText: 'No open comments to copy' })).toBeVisible();
  expect(await page.evaluate(() => window.__copied.length)).toBe(2);
});

for (const [name, width, height, most, names, attributes] of [
  ['a phone', 390, 664, 145, ['Download', 'Copy', 'Import'], ''],
  ['a small phone', 320, 568, 150, ['Download', 'Copy', 'Import'], ''],
  ['a phone, with every button there is,', 390, 664, 190, ['Download', 'Copy', 'Send feedback', 'Share', 'Import'], 'data-share-email="a@example.com" data-post-url="/feedback"'],
]) test(`on ${name} the footer shows its buttons in full and leaves room for the comments`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await open(page, [pin('a', '#title')], { attributes, head: '<meta name="viewport" content="width=device-width,minimum-scale=1">' });
  // Equally wide on every system. The default font of Linux is wider, and one more row is then right.
  await page.addStyleTag({ content: '#__an_host { --an-font: Arial !important; }' });
  await page.evaluate(() => window.Annotate.open());
  await expect(page.locator('#__an_panel')).toHaveClass(/an-open/);
  const [box, buttons] = await page.locator('#__an_foot').evaluate(foot => [foot, foot.querySelectorAll('button')].map(n => n.nodeType
    ? foot.getBoundingClientRect().toJSON() : Array.from(n, b => ({ name: b.textContent.trim(), ...b.getBoundingClientRect().toJSON() }))));
  expect(buttons.map(b => b.name)).toEqual(names);
  expect(box.height).toBeLessThan(most);
  expect(box.bottom).toBeLessThanOrEqual(height + 0.5);
  for (const b of buttons) {
    expect(b.height, b.name).toBeLessThan(40);
    expect(b.left, b.name).toBeGreaterThan(box.left);
    expect(b.right, b.name).toBeLessThan(box.right);
    expect(b.bottom, b.name).toBeLessThan(box.bottom);
  }
});

test('copying works where the clipboard API is missing, as on a plain http site', async ({ page }) => {
  await open(page, [pin('a', '#title')], { before: () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    window.prompt = () => { window.__prompted = true; return null; };
    document.addEventListener('copy', () => window.__copied.push(document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)));
  } });
  await page.evaluate(() => window.Annotate.open());
  await copyButton(page).click();
  await expect(page.locator('.an-toast', { hasText: 'Copied 1 comment' })).toBeVisible();
  expect(await page.evaluate(() => [window.__copied, window.__prompted])).toEqual([[await markdown(page)], undefined]);
  await expect(page.locator('#__an_host textarea[aria-hidden]')).toHaveCount(0);
});
