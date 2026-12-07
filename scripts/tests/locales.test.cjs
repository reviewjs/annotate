// Every locale table must cover the messages annotate.js uses, carry no stale
// keys, and keep each message's {placeholders}.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const source = fs.readFileSync(path.join(root, 'annotate.js'), 'utf8');
const used = new Set();
for (const m of source.matchAll(/\b(?:tx|tNodes)\(("(?:[^"\\]|\\.)*")/g)) used.add(JSON.parse(m[1]));
const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

const dir = path.join(root, 'locales');
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
  const table = require(path.join(dir, file));
  test(`${file} covers every message`, () => {
    assert.deepEqual([...used].filter(k => !(k in table)), []);
  });
  test(`${file} has no stale keys`, () => {
    assert.deepEqual(Object.keys(table).filter(k => !used.has(k)), []);
  });
  test(`${file} keeps placeholders and plural forms`, () => {
    for (const [key, value] of Object.entries(table)) {
      const forms = typeof value === 'string' ? [value] : Object.values(value);
      if (typeof value !== 'string') assert.ok('other' in value, `${key}: plural forms need "other"`);
      for (const form of forms)
        for (const name of placeholders(form))
          assert.ok(placeholders(key).includes(name), `${key}: unknown {${name}} in "${form}"`);
    }
  });
}
