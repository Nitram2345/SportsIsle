import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS, BUILDINGS, RANK_FACTOR } from '../src/config.js';

test('torch bearer is a jogger at National rank values, never produced', () => {
  const t = UNITS.torchbearer, j = UNITS.jogger;
  assert.equal(t.name, 'Fackelträger');
  assert.equal(t.motivation, Math.round(j.motivation * RANK_FACTOR ** 2));
  assert.equal(t.power, Math.round(j.power * RANK_FACTOR ** 2));
  assert.equal(t.move, j.move); assert.equal(t.calm, j.calm); assert.equal(t.sight, j.sight);
  assert.ok(!t.ranked && !t.mergeInto);
  assert.ok(Object.values(BUILDINGS).every(b => !(b.produces ?? []).includes('torchbearer')));
});
