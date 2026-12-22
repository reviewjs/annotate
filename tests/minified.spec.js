// @ts-check
// annotate.min.js, the compressed copy for script tags. It is not kept in git,
// so these tests make their own with scripts/minify.mjs.
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { gzipSync } = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function minify(folder) {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'minify.mjs'), folder], { stdio: 'pipe' });
  return fs.readFileSync(path.join(folder, 'annotate.min.js'), 'utf8');
}

test('a page that loads annotate.min.js can be reviewed', async ({ page }, testInfo) => {
  const code = minify(testInfo.outputPath());
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  await page.route('**/annotate.min.js', route => route.fulfill({ contentType: 'text/javascript', body: code }));
  await page.route('**/minified-page', route => route.fulfill({ contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><title>Bakery</title><link rel="icon" href="data:,"></head><body>
      <main style="margin:40px;width:600px"><h1 id="title">Fresh bread</h1><p id="hours">Open from 7:00 to 13:00.</p></main>
      <script src="/annotate.min.js" data-project="minified" data-accent="#123456" data-start-open="true" defer></script></body></html>` }));
  await page.addInitScript(() => localStorage.setItem('an-author', 'Sam Lee'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/minified-page');
  await expect(page.locator('#__an_bar')).toBeVisible();
  expect(await page.evaluate(() => [window.Annotate.version, window.Annotate.config.accent])).toEqual([pkg.version, '#123456']);

  await page.evaluate(() => window.Annotate.setTool('pin'));
  await page.locator('#hours').click();
  await page.locator('#__an_host textarea').fill('Closed on Mondays — say so');
  await page.locator('#__an_host .an-primary').click();
  await page.reload();
  await page.evaluate(() => window.Annotate.open());
  await expect(page.locator('#__an_panel')).toContainText('Closed on Mondays — say so');
  const markdown = await page.evaluate(() => window.Annotate.toMarkdown());
  expect(markdown).toContain('> Closed on Mondays — say so');
  expect(markdown).toContain('- Element: `<p id="hours">`, text `Open from 7:00 to 13:00.`');
  expect(problems).toEqual([]);
});

test('annotate.min.js is small, names its version and leads back to annotate.js', async ({}, testInfo) => {
  const folder = testInfo.outputPath(), code = minify(folder);
  const source = fs.readFileSync(path.join(root, 'annotate.js'));
  const small = gzipSync(code).length, full = gzipSync(source).length;
  expect(small).toBeLessThan(50_000);
  expect(small).toBeLessThan(full * 0.7);
  expect(code.startsWith(`/*! annotate.js v${pkg.version} | MIT licensed | https://github.com/reviewjs/annotate */`)).toBe(true);
  expect(code.trimEnd().endsWith('//# sourceMappingURL=annotate.min.js.map')).toBe(true);
  const map = JSON.parse(fs.readFileSync(path.join(folder, 'annotate.min.js.map'), 'utf8'));
  expect(map.sources.map(file => path.resolve(folder, file))).toEqual([path.join(root, 'annotate.js')]);
  expect(map.sourcesContent).toBeUndefined();
});

test('the package publishes annotate.min.js and CDNs serve it by default', async () => {
  expect(pkg.files).toEqual(expect.arrayContaining(['annotate.js', 'annotate.min.js', 'annotate.min.js.map']));
  expect([pkg.unpkg, pkg.jsdelivr, pkg.exports['./annotate.min.js'].default]).toEqual(['annotate.min.js', 'annotate.min.js', './annotate.min.js']);
  expect(pkg.scripts.prepack).toContain('build:min');
});
