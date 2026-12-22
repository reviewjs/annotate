// Every locale table must cover the messages annotate.js uses, carry no stale
// keys, register under its own file name, and keep each message's
// {placeholders}, markup and plural forms.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const source = fs.readFileSync(path.join(root, 'annotate.js'), 'utf8');
const used = new Set();
for (const m of source.matchAll(/\b(?:tx|tNodes)\(("(?:[^"\\]|\\.)*")/g)) used.add(JSON.parse(m[1]));
const EN_PLURALS = vm.runInNewContext('(' + source.match(/var EN_PLURALS = (\{[\s\S]*?\n  \});/)[1] + ')');

const unique = (text, re) => [...new Set(text.match(re) || [])].sort().join(' ');
const placeholders = text => unique(text, /\{\w+\}/g);
const tags = text => (text.match(/<\/?[a-zA-Z][^>]*>|[<>]/g) || []).sort().join(' ');

// Plural categories a language uses for everyday counts ("other" is always the
// fallback). French "many" only starts at a million, so it is not required.
function pluralForms(lang) {
  const rules = new Intl.PluralRules(lang);
  const needed = new Set(['other']);
  for (let n = 0; n <= 200; n++) needed.add(rules.select(n));
  return { needed: [...needed], known: rules.resolvedOptions().pluralCategories };
}

function problems(lang, table) {
  const out = [];
  const { needed, known } = pluralForms(lang);
  for (const key of used) if (!Object.hasOwn(table, key)) out.push(`missing: ${key}`);
  for (const [key, value] of Object.entries(table)) {
    if (!used.has(key)) { out.push(`stale: ${key}`); continue; }
    const plural = !!value && typeof value === 'object';
    if (plural) {
      for (const form of needed) if (!Object.hasOwn(value, form)) out.push(`no "${form}" form: ${key}`);
      for (const form of Object.keys(value)) if (!known.includes(form)) out.push(`"${form}" is not a plural form in ${lang}: ${key}`);
    } else if (Object.hasOwn(EN_PLURALS, key) && needed.length > 1) out.push(`needs plural forms: ${key}`);
    for (const text of plural ? Object.values(value) : [value]) {
      if (typeof text !== 'string' || !text.trim()) { out.push(`empty or not a text: ${key}`); continue; }
      if (placeholders(text) !== placeholders(key)) out.push(`placeholders differ: ${key}`);
      if (tags(text) !== tags(key)) out.push(`markup differs: ${key}`);
    }
  }
  return out;
}

const dir = path.join(root, 'locales');
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
  const lang = path.basename(file, '.js');
  test(`${file} is complete and consistent`, () => {
    assert.deepEqual(problems(lang, require(path.join(dir, file))), []);
  });
  test(`${file} registers as "${lang}" only`, () => {
    const window = {};
    vm.runInNewContext(fs.readFileSync(path.join(dir, file), 'utf8'), { window });
    assert.deepEqual(Object.keys(window.AnnotateLocales), [lang]);
  });
}

test('the check reports broken tables', () => {
  const fr = require(path.join(dir, 'fr.js'));
  const broken = change => { const t = structuredClone(fr); change(t); return problems('fr', t); };
  const count = 'Exported {count} comments';
  assert.deepEqual(broken(t => { delete t['Cancel']; }), ['missing: Cancel']);
  assert.deepEqual(broken(t => { t['Nope'] = 'Non'; }), ['stale: Nope']);
  assert.deepEqual(broken(t => { t['{who} replied'] = 'a répondu'; }), ['placeholders differ: {who} replied']);
  assert.deepEqual(broken(t => { t['{who} replied'] = '{qui} a répondu'; }), ['placeholders differ: {who} replied']);
  assert.deepEqual(broken(t => { t['<span>Reply</span>'] = 'Répondre'; }), ['markup differs: <span>Reply</span>']);
  assert.deepEqual(broken(t => { t['<span>Reply</span>'] = '<span>Répondre</span><span>!</span>'; }), ['markup differs: <span>Reply</span>']);
  assert.deepEqual(broken(t => { t['<span>Reply</span>'] = '<span>Répondre</span><img src=x onerror=1'; }), ['markup differs: <span>Reply</span>']);
  assert.deepEqual(broken(t => { t['Cancel'] = '<script>alert(1)</script>'; }), ['markup differs: Cancel']);
  assert.deepEqual(broken(t => { t['Cancel'] = ''; }), ['empty or not a text: Cancel']);
  assert.deepEqual(broken(t => { t[count] = '{count} commentaires'; }), [`needs plural forms: ${count}`]);
  assert.deepEqual(broken(t => { delete t[count].one; }), [`no "one" form: ${count}`]);
  assert.deepEqual(broken(t => { t[count].few = '{count} commentaires'; }), [`"few" is not a plural form in fr: ${count}`]);
  // Polish counts need one / few / many: 1 komentarz, 2 komentarze, 5 komentarzy.
  assert.deepEqual(pluralForms('pl').needed.sort(), ['few', 'many', 'one', 'other']);
});
