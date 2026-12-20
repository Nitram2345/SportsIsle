import test from 'node:test';
import assert from 'node:assert/strict';
import { levelStatus, firstUnsolved } from '../src/logic/campaign.js';

test('unlock: first open; solved or successor of solved is open', () => {
  const st = levelStatus(['a', 'b', 'c', 'd'], { a: 2, c: 1 });
  assert.deepEqual(st.map(x => [x.stars, x.open]), [[2, true], [0, true], [1, true], [0, true]]);
  assert.deepEqual(levelStatus(['a', 'b', 'c'], {}).map(x => x.open), [true, false, false]);
});

test('inserted level: catch up while later solved levels stay solved', () => {
  const st = levelStatus(['a', 'new', 'b', 'c'], { a: 3, b: 3, c: 2 });
  assert.ok(st.every(x => x.open)); assert.equal(firstUnsolved(['a', 'new', 'b', 'c'], { a: 3, b: 3, c: 2 }), 1);
  assert.equal(firstUnsolved(['a'], { a: 1 }), -1);
});

test('progress keeps the best stars; own levels are stored by id', async () => {
  const mem = new Map();
  globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  const { saveStars, loadProgress, saveLocalLevel, listLocalLevels, deleteLocalLevel } = await import('../src/storage.js');
  saveStars('k', 2); saveStars('k', 1);
  assert.equal(loadProgress().k, 2);
  saveStars('k', 3); assert.equal(loadProgress().k, 3);
  saveLocalLevel({ id: 'x', a: 1 }); saveLocalLevel({ id: 'x', a: 2 }); saveLocalLevel({ id: 'y' });
  assert.deepEqual(listLocalLevels().map(f => f.id).sort(), ['x', 'y']);
  assert.equal(listLocalLevels().find(f => f.id === 'x').a, 2);
  deleteLocalLevel('x'); assert.deepEqual(listLocalLevels().map(f => f.id), ['y']);
});
