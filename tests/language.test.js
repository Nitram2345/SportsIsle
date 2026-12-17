// Players see sports, not war: guards the visible texts (glossary: docs/superpowers/specs/2026-12-17-friendly-language-design.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const WAR_WORDS = ['Angriff', 'angreif', 'Feind', 'erober', 'ausgeschaltet', 'Gegenschlag', 'Kampf', 'Kontrollzone',
  'Zone des Gegners', 'getötet', 'ertrunken', 'Battle', 'Verteidigung', '❤', 'Ramm', 'gerammt', 'Schaden'];
const hits = text => [...WAR_WORDS.filter(w => text.toLowerCase().includes(w.toLowerCase())), ...(/\btot\b/i.test(text) ? ['tot'] : [])];

const jsFiles = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? jsFiles(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);
// string literals only: code identifiers (attack, hp, ram …) are renamed in step 2
const literals = text => text.match(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g) ?? [];

test('no war words in what players see', { todo: 'step 1, task 2' }, () => {
  const found = [];
  for (const f of ['index.html', 'manifest.json']) for (const w of hits(readFileSync(f, 'utf8'))) found.push(`${f}: ${w}`);
  for (const f of jsFiles('src')) for (const s of literals(readFileSync(f, 'utf8'))) for (const w of hits(s)) found.push(`${f}: ${w} in ${s.slice(0, 80)}`);
  assert.deepEqual(found, []);
});

test('game is called Sports Isle', () => {
  assert.match(readFileSync('index.html', 'utf8'), /<title>Sports Isle<\/title>/);
  assert.equal(JSON.parse(readFileSync('manifest.json', 'utf8')).name, 'Sports Isle');
});

test('storage uses si keys', () => {
  const t = readFileSync('src/storage.js', 'utf8');
  assert.ok(t.includes("'si.save'") && t.includes("'si.maps'"));
  assert.ok(!t.includes('sbi.'));
});
