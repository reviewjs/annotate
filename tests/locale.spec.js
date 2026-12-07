// @ts-check
const { test, expect } = require('@playwright/test');

async function freshPage(page, url) {
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => localStorage.setItem('an-author', 'Test User'));
  await page.reload();
  await page.waitForFunction(() => !!document.getElementById('__an_launch') || !!document.getElementById('__an_bar'));
}

async function pinComment(page, selector, text) {
  await page.evaluate(() => window.Annotate.open());
  await page.keyboard.press('p');
  await page.locator(selector).click();
  const composer = page.locator('#__an_compose');
  await expect(composer).toHaveClass(/an-show/);
  return composer;
}

test.describe('Locale', () => {
  test('English stays the default', async ({ page }) => {
    await freshPage(page, '/');
    await expect(page.locator('#__an_launch span')).toHaveText(/^Review/);
  });

  test('data-locale="fr" with locales/fr.js shows the French UI', async ({ page }) => {
    await freshPage(page, '/tests/fixtures/locale');
    await expect(page.locator('#__an_launch span')).toHaveText(/^Annoter/);
    const composer = await pinComment(page, '#title');
    await expect(composer.locator('.an-ctitle')).toContainText('Commentaire · Épingle');
    await expect(composer.locator('textarea')).toHaveAttribute('placeholder', 'Écrivez votre remarque…');
    await composer.locator('textarea').fill('Bonjour');
    await composer.locator('.an-primary').click();
    await page.evaluate(() => window.Annotate.export());
    // plural form chosen with Intl.PluralRules("fr")
    await expect(page.locator('.an-toast', { hasText: '1 commentaire exporté' })).toBeVisible();
  });

  test('"auto" follows the browser language', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'fr-FR' });
    const page = await context.newPage();
    await freshPage(page, '/tests/fixtures/locale?locale=auto');
    await expect(page.locator('#__an_launch span')).toHaveText(/^Annoter/);
    await context.close();
  });

  test('"auto" falls back to English for a language without a table', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE' });
    const page = await context.newPage();
    await freshPage(page, '/tests/fixtures/locale?locale=auto');
    await expect(page.locator('#__an_launch span')).toHaveText(/^Review/);
    await context.close();
  });

  test('an unknown locale keeps English and warns once in the console', async ({ page }) => {
    const warnings = [];
    page.on('console', m => { if (m.type() === 'warning' && m.text().includes('[annotate]')) warnings.push(m.text()); });
    await page.addInitScript(() => { window.AnnotateConfig = { locale: 'xx' }; });
    await freshPage(page, '/');
    await expect(page.locator('#__an_launch span')).toHaveText(/^Review/);
    expect(warnings.some(w => w.includes('"xx"'))).toBe(true);
  });

  test('messages override single texts, and missing ones stay English', async ({ page }) => {
    await page.addInitScript(() => {
      window.AnnotateConfig = { messages: { 'Comment': 'Send', 'Exported {count} comments': { one: 'One comment saved', other: '{count} comments saved' } } };
    });
    await freshPage(page, '/');
    const composer = await pinComment(page, 'header.hero h1');
    await expect(composer.locator('.an-primary')).toHaveText('Send');
    await expect(composer.locator('.an-ghost')).toHaveText('Cancel');
    await composer.locator('textarea').fill('Hello');
    await composer.locator('.an-primary').click();
    await page.evaluate(() => window.Annotate.export());
    await expect(page.locator('.an-toast', { hasText: 'One comment saved' })).toBeVisible();
  });
});
