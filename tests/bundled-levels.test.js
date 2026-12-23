import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLevel, validateLevel, levelHash } from '../src/logic/level.js';

test('every bundled level loads, validates, and its stored hash matches', () => {
  const index = JSON.parse(readFileSync('levels/index.json', 'utf8'));
  assert.ok(index.length >= 1);
  for (const e of index) {
    const f = JSON.parse(readFileSync('levels/' + e.file, 'utf8'));
    const { map, level } = loadLevel(f);
    assert.deepEqual(validateLevel(map, level), [], e.file);
    assert.equal(f.hash, levelHash(f), `${e.file}: hash is stale`);
  }
});

test('the campaign has exactly 23 levels with ids 01-… to 23-…', () => {
  const index = JSON.parse(readFileSync('levels/index.json', 'utf8'));
  assert.equal(index.length, 23);
  index.forEach((e, i) => assert.ok(e.file.startsWith(String(i + 1).padStart(2, '0') + '-'), e.file));
});
