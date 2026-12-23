import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLevel, levelGame } from '../src/logic/level.js';
import { productionOptions, apply } from '../src/logic/game.js';
import { promoteTargets } from '../src/logic/merge.js';
import { nextAction } from '../src/logic/ai.js';
import { sample, gameFrom, place, exploreAll } from './helpers.js';

const own = (s, at, type, owner = 0) => { s.facilities[at] = { type, owner, producing: null, progress: 0, needed: 0 }; s.tiles[at].building = type; };

test('level game: state.level carries rules, human index and escort ids', () => {
  const { map, level } = loadLevel(sample());
  const s = levelGame(map, level, 1);
  assert.equal(s.version, 4); assert.equal(s.level.human, 0); assert.equal(s.level.key, level.key);
  assert.deepEqual(s.level.escort.sort(), Object.keys(s.units).sort());
});
test('production offers only allowed unit types', () => {
  const s = gameFrom(['GGGGGGGG']); own(s, '0,0', 'tennis');
  assert.ok(productionOptions(s, 0, '0,0').some(o => o.unitType === 'tennis'));
  s.level = { units: ['golfer'], maxRank: 3 };
  assert.ok(!productionOptions(s, 0, '0,0').map(o => o.unitType).includes('tennis'));
});
test('maxRank caps production ranks and promotion', () => {
  const s = gameFrom(['GGGGGGGG']); exploreAll(s, 0); own(s, '0,0', 'tennis');
  const a = place(s, 'tennis', 0, '2,0'); place(s, 'tennis', 0, '3,0');
  s.unlocked = { 0: { tennis: 3 } };
  s.level = { units: null, maxRank: 0 };
  assert.deepEqual(promoteTargets(s, a.id), []);
  assert.ok(productionOptions(s, 0, '0,0').every(o => o.rank === 0));
  s.level = { units: null, maxRank: 1 };
  assert.equal(promoteTargets(s, a.id).length, 1);
  assert.equal(Math.max(...productionOptions(s, 0, '0,0').map(o => o.rank)), 1);
});
test('the computer obeys the allow-list', () => {
  let s = gameFrom(['GGGGGGGG'], {}, { players: 2 }); exploreAll(s, 1);
  own(s, '7,0', 'tennis', 1); place(s, 'jogger', 0, '0,0');
  s.level = { units: ['jogger'], maxRank: 3 };
  s = apply(s, { type: 'endTurn' }).state;
  assert.equal(s.current, 1);
  for (let i = 0; i < 20 && s.current === 1; i++) {
    const { action } = nextAction(s, 1);
    assert.ok(!(action.type === 'produce' && action.unitType === 'tennis'), JSON.stringify(action));
    s = apply(s, action).state;
  }
});
test('a level game survives a JSON round trip', () => {
  const { map, level } = loadLevel(sample()); const s = levelGame(map, level, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(s)).level, s.level);
});
