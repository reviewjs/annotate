// @ts-check
const { test, expect } = require('@playwright/test');

async function freshPage(page, url) {
  // The demo page scrolls smoothly: a button would move away during a click
  // that Playwright retries, see annotate.spec.js.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.style.scrollBehavior = 'auto';
  }));
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => localStorage.setItem('an-author', 'Test User'));
  await page.reload();
  await page.waitForFunction(() => !!document.getElementById('__an_launch') || !!document.getElementById('__an_bar'));
}

async function pinComment(page, selector, text) {
  // Review mode without the panel, which covers most of the page on a phone.
  await page.evaluate(() => { window.Annotate.open(); window.Annotate.close(); });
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

  test('untrusted markup in messages and search queries never executes HTML or breaks disable()', async ({ page }) => {
    await page.addInitScript(() => {
      window.AnnotateConfig = {
        messages: {
          '<span>Review</span>': '<img id="__an_xss1" src=x onerror="window.__xss=1">',
          'No comments yet.<br>Select any text, or pick a tool from the toolbar — try <kbd>H</kbd> highlight or <kbd>P</kbd> pin.': 'Empty<br><kbd>H</kbd><img id="__an_xss2" src=x onerror="window.__xss=1">',
          'No comments match “{query}”.': 'Zero for {query} <img id="__an_xss3" src=x onerror="window.__xss=1">',
          'Resolve': '<img id="__an_xss4" src=x onerror="window.__xss=1">',
          '{key} to cancel': '{constructor} {key} {key}',
        },
      };
    });
    await freshPage(page, '/');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('#__an_xss1')).toHaveCount(0);

    await page.evaluate(() => window.Annotate.open());
    await expect(page.locator('.an-empty kbd')).toHaveText(['H']);
    await expect(page.locator('#__an_xss2')).toHaveCount(0);

    const search = page.locator('.an-search input');
    await search.fill('<img id="__an_xss_q" src=x> & co');
    await expect(page.locator('.an-empty')).toContainText('Zero for <img id="__an_xss_q" src=x> & co <img id="__an_xss3" src=x onerror="window.__xss=1">');
    await expect(page.locator('#__an_xss3')).toHaveCount(0);
    await expect(page.locator('#__an_xss_q')).toHaveCount(0);

    await search.fill('');
    await search.blur();
    await page.keyboard.press('p');
    await expect(page.locator('#__an_hint')).toContainText('{constructor}');
    await expect(page.locator('#__an_hint kbd')).toHaveText(['Esc', 'Esc']);

    const composer = await pinComment(page, 'header.hero h1');
    await composer.locator('textarea').fill('Safe pin');
    await composer.locator('.an-primary').click();
    await expect(page.locator('#__an_xss4')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();

    // Omitting <span> in messages['<span>Review</span>'] must not break disable().
    await page.evaluate(() => window.Annotate.disable());
    await expect(page.locator('#__an_launch span')).toBeVisible();
  });

  test('prototype keys, case-insensitive tags, and custom non-BCP47 locales work safely', async ({ page }) => {
    const warnings = [];
    page.on('console', m => { if (m.type() === 'warning' && m.text().includes('[annotate]')) warnings.push(m.text()); });
    await page.addInitScript(() => { window.AnnotateConfig = { locale: 'constructor' }; });
    await freshPage(page, '/');
    expect(await page.evaluate(() => window.Annotate.config.locale)).toBe('en');
    expect(warnings.some(w => w.includes('"constructor"'))).toBe(true);

    await freshPage(page, '/tests/fixtures/locale?locale=FR_fr');
    expect(await page.evaluate(() => window.Annotate.config.locale)).toBe('fr');
    await expect(page.locator('#__an_launch span')).toHaveText(/^Annoter/);

    // Custom non-BCP47 locale table must not throw RangeError on >24h dates.
    const page2 = await page.context().newPage();
    await page2.addInitScript(() => {
      window.AnnotateLocales = { pirate: { '<span>Review</span>': '<span>Ahoy</span>', 'Review': 'Ahoy', 'Review ({count})': 'Ahoy ({count})' } };
      window.AnnotateConfig = { locale: 'pirate' };
      localStorage.setItem('an-author', 'Test User');
      localStorage.setItem('annotate:annotate-demo', JSON.stringify({ comments: [{
        id: 'old-pirate', page: 'annotate-demo:' + location.pathname, type: 'note', author: 'Test User', text: 'Old comment',
        color: '#f59e0b', resolved: false, replies: [],
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }] }));
    });
    await page2.goto('/');
    await page2.waitForFunction(() => !!window.Annotate);
    expect(await page2.evaluate(() => window.Annotate.config.locale)).toBe('pirate');
    await expect(page2.locator('#__an_launch span')).toHaveText('Ahoy');
    await page2.evaluate(() => window.Annotate.open());
    await expect(page2.locator('.an-card', { hasText: 'Old comment' })).toBeVisible();
    await page2.evaluate(() => window.Annotate.disable());
    await expect(page2.locator('#__an_launch span')).toHaveText('Ahoy (1)');
    await page2.close();
  });

  test('ES module init switches cleanly between locales across destroy/reinit', async ({ page }) => {
    await page.route('**/__esm_locale', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><head><title>ESM Locale</title><script src="/locales/fr.js"></script></head><body><main><h1 id="t">Bonjour</h1></main></body></html>',
    }));
    await page.goto('/__esm_locale');
    const result = await page.evaluate(async () => {
      const mod = await import('/annotate.mjs');
      mod.init({ project: 'esm-locale', locale: 'fr' });
      const frLocale = mod.default.config.locale;
      const frLaunch = document.querySelector('#__an_launch span')?.textContent;
      mod.destroy();
      mod.init({ project: 'esm-locale', locale: 'en' });
      const enLocale = mod.default.config.locale;
      const enLaunch = document.querySelector('#__an_launch span')?.textContent;
      mod.destroy();
      return { frLocale, frLaunch, enLocale, enLaunch, hostCount: document.querySelectorAll('#__an_host').length };
    });
    expect(result).toEqual({
      frLocale: 'fr',
      frLaunch: 'Annoter',
      enLocale: 'en',
      enLaunch: 'Review',
      hostCount: 0,
    });
  });
});
