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

  test('history lines are whole sentences for you, for someone else and without a person', async ({ page }) => {
    await page.addInitScript(() => {
      window.AnnotateConfig = { messages: { '{who} replied': '{who} · dodano odpowiedź' } };
      localStorage.setItem('an-author', 'Test User');
      localStorage.setItem('annotate:locale', JSON.stringify({ comments: [{
        id: 'hist-fr', page: 'locale:' + location.pathname, type: 'note', author: 'Test User', text: 'Faute dans le titre',
        color: '#f59e0b', resolved: true, resolvedAt: '2026-01-04T00:00:00.000Z',
        replies: [
          { id: 'r1', author: 'Test User', text: 'Corrigé', createdAt: '2026-01-02T00:00:00.000Z' },
          { id: 'r2', author: 'Anna', text: 'Merci', createdAt: '2026-01-03T00:00:00.000Z' },
        ],
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z',
      }] }));
    });
    await page.goto('/tests/fixtures/locale');
    await page.waitForFunction(() => !!window.Annotate);
    await page.evaluate(() => window.Annotate.open());
    await page.locator('.an-chip[data-f="all"]').click();
    const card = page.locator('.an-card', { hasText: 'Faute dans le titre' });
    await card.hover();
    await card.locator('.an-histbtn').click();
    await expect(card.locator('.an-hlist li span:first-child')).toHaveText([
      'Vous avez créé ce commentaire',
      'Vous avez répondu',
      'Anna · dodano odpowiedź', // the table decides where the name goes
      'Marqué Résolu',
    ]);
  });

  test('long labels wrap the filter row instead of clipping the sort menu', async ({ page }) => {
    await page.addInitScript(() => {
      window.AnnotateConfig = { messages: {
        'Open': 'Otwarte komentarze', 'Resolved': 'Rozwiązane', 'All': 'Wszystkie',
        'Latest activity': 'Ostatnia aktywność w komentarzach',
      } };
    });
    await freshPage(page, '/');
    await page.evaluate(() => window.Annotate.open());
    const row = page.locator('.an-filters');
    await expect(row).toBeVisible();
    expect(await row.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await row.evaluate(el => {
      const box = el.getBoundingClientRect();
      return [...el.children].every(c => c.getBoundingClientRect().right <= box.right + 0.5);
    })).toBe(true);
  });
});
