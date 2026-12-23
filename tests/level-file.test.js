import test from 'node:test';
import assert from 'node:assert/strict';
import { isLevelFile, levelHash, loadLevel, saveLevel, validateLevel, levelPlayers } from '../src/logic/level.js';
import { sample } from './helpers.js';

test('hash ignores texts, id, hash and hashOverwrite, but not the map', () => {
  const a = sample(), h = levelHash(a);
  assert.match(h, /^[0-9a-f]+$/);
  assert.equal(levelHash({ ...a, name: 'X', id: 'y', author: 'z', hash: 'q', hashOverwrite: 'w', level: { ...a.level, title: 'Neu', intro: 'Anders.' } }), h);
  assert.notEqual(levelHash({ ...a, terrain: ['GGGGGF', ...a.terrain.slice(1)] }), h);
  assert.notEqual(levelHash({ ...a, level: { ...a.level, rounds: 11 } }), h);
});
test('key is hashOverwrite when set, else the hash', () => {
  assert.equal(loadLevel(sample()).level.key, levelHash(sample()));
  assert.equal(loadLevel({ ...sample(), hashOverwrite: 'abc' }).level.key, 'abc');
});
test('save/load round trip writes kind and hash', () => {
  const { map, level } = loadLevel(sample());
  const f = saveLevel(map, level);
  assert.equal(f.kind, 'level'); assert.equal(f.hash, levelHash(f));
  assert.deepEqual(loadLevel(f).level.goals, [{ type: 'reach', who: 'all', tiles: ['5,3', '4,3'] }]);
  assert.deepEqual(loadLevel(f), loadLevel(saveLevel(loadLevel(f).map, loadLevel(f).level)));
});
test('loadLevel rejects map files; isLevelFile tells them apart', () => {
  const { kind, level, ...plain } = sample();
  assert.equal(isLevelFile(plain), false); assert.throws(() => loadLevel(plain), /Keine Level-Datei/);
});
test('validateLevel: one human, known ids, goal tiles, rounds and stars', () => {
  const ok = loadLevel(sample()); assert.deepEqual(validateLevel(ok.map, ok.level), []);
  const bad = (patch, re) => { const { map, level } = loadLevel(sample()); Object.assign(level, patch); assert.ok(validateLevel(map, level).some(e => re.test(e)), re); };
  bad({ slots: ['amateur'] }, /genau ein Mensch/i);
  bad({ slots: [null, null] }, /Startpunkt/);
  bad({ goals: [{ type: 'reach', who: 'all', tiles: [] }] }, /Zielfeld/);
  bad({ goals: [{ type: 'reach', who: 'torch', tiles: ['5,3'] }] }, /Fackelträger/);
  bad({ goals: [{ type: 'takeOver', tiles: ['5,3'] }] }, /Sportstätte/);
  bad({ rounds: null }, /Runden/);
  bad({ stars: [8, 7] }, /Sterne/);
  bad({ units: ['dragon'] }, /unbekannte Einheit/);
  bad({ intro: '' }, /Einleitung/);
  bad({ goals: [] }, /Ziel/);
  bad({ goals: [{ type: 'reach', who: 'all', tiles: ['5,3'], text: 'x'.repeat(81) }] }, /kurz/);
  bad({ goals: [{ type: 'hold', tiles: ['5,3'], for: 0 }] }, /Runden/);
});
test('levelPlayers: human is "Du", computers named by level', () => {
  assert.deepEqual(levelPlayers({ slots: [null, 'club'] }).map(p => [p.name, p.ai]), [['Du', null], ['Club Spieler', 'club']]);
});

test('newLevel: defaults for the editor, intro still missing', async () => {
  const { newLevel } = await import('../src/logic/level.js');
  const { createEmptyMap } = await import('../src/logic/map.js');
  const map = createEmptyMap({ id: 'x', name: 'Insel', width: 6, height: 6 });
  map.starts.push({ at: '0,0', units: ['jogger'], facilities: [] }, { at: '5,5', units: ['jogger'], facilities: [] });
  const l = newLevel(map);
  assert.deepEqual(l, { title: 'Insel', intro: '', slots: [null, 'amateur'], units: null, maxRank: 0, goals: [{ type: 'retire', tiles: [] }], rounds: null, stars: null, hideFlags: false, hashOverwrite: null });
  assert.ok(validateLevel(map, l).some(e => /Einleitung/.test(e)));
});

test('validateLevel: retire needs a computer rival', () => {
  const { map, level } = loadLevel(sample());
  level.goals = [{ type: 'retire', tiles: [] }];
  assert.ok(validateLevel(map, level).some(e => /Computer-Gegner/.test(e)));
});
test('hash: omitted optional fields hash like their editor defaults', () => {
  const f = sample(), { units, maxRank, stars, rounds, ...bare } = f.level;
  const full = { ...f, level: { ...f.level, units: units ?? null, maxRank: maxRank ?? 3 } };
  assert.equal(levelHash({ ...f, level: { ...bare, stars, rounds } }), levelHash(full));
});
test('hideFlags survives the round trip and counts for the hash (missing = false)', () => {
  const a = sample(), h = levelHash(a);
  assert.equal(levelHash({ ...a, level: { ...a.level, hideFlags: false } }), h);
  assert.notEqual(levelHash({ ...a, level: { ...a.level, hideFlags: true } }), h);
  assert.equal(loadLevel(a).level.hideFlags, false);
  const { map, level } = loadLevel({ ...a, level: { ...a.level, hideFlags: true } });
  assert.equal(level.hideFlags, true);
  assert.equal(saveLevel(map, level).level.hideFlags, true);
});
