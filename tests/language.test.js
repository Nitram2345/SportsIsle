// Players see sports, not war: guards the visible texts (glossary: docs/superpowers/specs/2026-12-17-friendly-language-design.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const WAR_WORDS = ['Angriff', 'angreif', 'Feind', 'erober', 'ausgeschaltet', 'Gegenschlag', 'Kampf', 'Kontrollzone',
  'Zone des Gegners', 'getötet', 'ertrunken', 'Battle', 'Verteidigung', '❤', '⚔', '🛡', 'Ramm', 'gerammt', 'Schaden'];
// case-sensitive extras: 'Zone' (code has a variable `zone`), whole-word 'tot'
const hits = text => [...WAR_WORDS.filter(w => text.toLowerCase().includes(w.toLowerCase())),
  ...(/\btot\b/i.test(text) ? ['tot'] : []), ...(text.includes('Zone') ? ['Zone'] : [])];

const jsFiles = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? jsFiles(join(dir, e.name)) : e.name.endsWith('.js') ? [join(dir, e.name)] : []);
// whole source minus comments: the German war words never appear in (English) identifiers,
// and pairing quotes is unreliable with nested template literals
const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

test('no war words in what players see', () => {
  const found = [];
  for (const f of ['index.html', 'manifest.json']) for (const w of hits(readFileSync(f, 'utf8'))) found.push(`${f}: ${w}`);
  for (const f of jsFiles('src')) code(readFileSync(f, 'utf8')).split('\n').forEach((line, i) => { for (const w of hits(line)) found.push(`${f}:${i + 1}: ${w}`); });
  assert.deepEqual(found, []);
});

test('scanner sees words in nested templates, not in comments', () => {
  const sample = "x = `🔋 ${a ? ` · Angriff ${r}` : ''} b`; // Feind in a comment\n/* Kampf */ y = 1;";
  assert.deepEqual(hits(code(sample)), ['Angriff']);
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

// --- code speaks sports too (step 2: docs/superpowers/specs/2026-12-18-friendly-code-design.md) ---
const CODE_WORDS = new Set(('attack attacks attacked attacker attackers attacking hp atk def damage wound ram rams zoc zone '
  + 'enemy enemies kill killed drowned capture captured capturable combat').split(' '));
// words still waiting for their rename task; each task removes its words first
const DONE = ['attack', 'attacks', 'attacked', 'attacker', 'attackers', 'attacking', 'hp', 'atk', 'def', 'damage', 'wound', 'ram', 'rams', 'zoc', 'zone', 'enemy', 'enemies', 'capture', 'captured', 'capturable'];
const PENDING = new Set([...CODE_WORDS].filter(w => !DONE.includes(w)));
const ALLOWED = new Set(['setPointerCapture', 'releasePointerCapture']);
const parts = token => token.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s_]+/).map(p => p.toLowerCase());

test('code speaks sports', () => {
  const found = new Set();
  const files = [...jsFiles('src'), ...jsFiles('tests')].filter(f => !f.endsWith('language.test.js'));
  for (const f of files) for (const token of readFileSync(f, 'utf8').match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) {
    if (ALLOWED.has(token)) continue;
    for (const p of parts(token)) if (CODE_WORDS.has(p) && !PENDING.has(p)) found.add(`${f}: ${token}`);
  }
  assert.deepEqual([...found], []);
});
