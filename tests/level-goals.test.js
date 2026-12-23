import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/logic/game.js';
import { loadLevel, saveLevel, levelGame } from '../src/logic/level.js';
import { starsFor, goalLine, checkLevel, activateGoal } from '../src/logic/goals.js';
import { neighbors } from '../src/logic/hex.js';
import { sample, place, exploreAll } from './helpers.js';

// Level game from the sample file, patched by `patch` (level block fields, starts, ...).
function lv({ goal, goals, slots = [null], starts, units, rounds = 10, stars = [4, 7] } = {}) {
  const f = sample();
  f.level = { ...f.level, slots, rounds, stars, ...(goal && { goal }), ...(goals && { goals }) };
  if (starts) f.starts = starts;
  if (units) f.starts[0].units = units;
  const { map, level } = loadLevel(f), s = levelGame(map, level, 1);
  for (let i = 0; i < slots.length; i++) exploreAll(s, i);
  return s;
}
const act = (s, a) => apply(s, a);
const end = s => apply(s, { type: 'endTurn' }).state;
const move = (s, id, ...path) => apply(s, { type: 'move', unitId: id, path });
const unit = (s, type, owner = 0) => Object.values(s.units).find(u => u.type === type && u.owner === owner);
const types = events => events.map(e => e.type);
const twoStarts = units => [{ at: [0, 0], units, facilities: [] }, { at: [5, 0], units: [], facilities: [] }];

test('reach: won with stars when all escort units stand on goal tiles', () => {
  let s = lv(); const g = unit(s, 'golfer'), j = unit(s, 'jogger');
  g.at = '4,2'; j.at = '5,2';
  let r = move(s, g.id, '4,3');
  assert.equal(r.state.result ?? null, null); assert.ok(!types(r.events).includes('levelWon'));
  r = move(r.state, j.id, '5,3');
  assert.ok(r.events.some(e => e.type === 'levelWon' && e.stars === 3));
  assert.deepEqual(r.state.result, { won: true, stars: 3 });
});

test('reach: a passenger on a carrier counts on the carrier tile', () => {
  let s = lv({ units: ['lifeguard', 'jogger', 'golfer'] });
  const l = unit(s, 'lifeguard'), j = unit(s, 'jogger'), g = unit(s, 'golfer');
  l.at = '5,3'; g.at = '4,3'; j.at = neighbors('5,3', 6, 4).find(k => k !== '4,3');
  assert.equal(s.level.escort.length, 3);
  const r = act(s, { type: 'board', unitId: j.id, carrierId: l.id });
  assert.equal(r.state.units[j.id], undefined);                       // passenger left state.units
  assert.ok(r.events.some(e => e.type === 'levelWon'), 'cargo counts, not lost');
  assert.ok(!r.events.some(e => e.type === 'levelLost'));
});

test('reach: a merged escort canoe is followed, not lost', () => {
  const mk = goal => { const s = lv({ goal, units: ['canoe1', 'canoe1'] }); const [a, b] = Object.values(s.units); b.at = '2,1'; a.at = neighbors('2,1', 6, 4)[0]; return { s, a, b }; };
  // goal elsewhere: the merge neither loses nor wins, the escort follows the partner id
  let { s, a, b } = mk({ type: 'reach', who: 'all', tiles: [[5, 3]] });
  const r = act(s, { type: 'merge', unitId: a.id, withId: b.id });
  assert.ok(types(r.events).includes('merged')); assert.ok(!types(r.events).includes('levelLost'));
  assert.equal(r.state.result ?? null, null); assert.deepEqual(r.state.level.escort, [b.id]);
  // goal on the merged canoe's tile: won
  ({ s, a, b } = mk({ type: 'reach', who: 'all', tiles: [[2, 1]] }));
  const w = act(s, { type: 'merge', unitId: a.id, withId: b.id });
  assert.ok(types(w.events).includes('levelWon'));
});

test('reach: a promoted escort unit is followed too', () => {
  const s = lv({ goal: { type: 'reach', who: 'all', tiles: [[5, 3]] }, units: ['jogger', 'jogger'] });
  s.level.maxRank = 3;
  const [a, b] = Object.values(s.units); b.at = '2,1'; a.at = neighbors('2,1', 6, 4)[0];
  const r = act(s, { type: 'promote', unitId: a.id, withId: b.id });
  assert.ok(types(r.events).includes('promoted')); assert.equal(r.state.result ?? null, null);
  assert.deepEqual(r.state.level.escort, [b.id]);
});

test('reach: escort unit retires -> lost lostUnit', () => {
  let s = lv({ slots: [null, 'amateur'], starts: twoStarts(['golfer', 'jogger']) });
  const j = unit(s, 'jogger'), g = unit(s, 'golfer');
  j.at = '3,1'; j.motivation = 1; g.at = '0,3';
  const rival = place(s, 'karate', 1, '3,2');
  s = end(s);                                   // computer's turn
  const r = act(s, { type: 'play', unitId: rival.id, targetId: j.id });
  assert.ok(types(r.events).includes('retired'));
  assert.ok(r.events.some(e => e.type === 'levelLost' && e.reason === 'lostUnit'));
  assert.deepEqual(r.state.result, { won: false, reason: 'lostUnit' });
});

test('single human level is not won by the classic check', () => {
  const { map, level } = loadLevel(sample()); const s = levelGame(map, level, 1);
  const r = apply(s, { type: 'endTurn' });
  assert.equal(r.state.winner, null); assert.equal(r.state.result ?? null, null); assert.equal(r.state.round, 2);
});

test('round limit: win in the last round counts, loss at start of round rounds+1', () => {
  // rounds 2, stars [1,2]: round 2 is the last one
  let s = lv({ rounds: 2, stars: [1, 2] });
  const g = unit(s, 'golfer'), j = unit(s, 'jogger');
  g.at = '4,2'; j.at = '5,2';
  s = end(s); assert.equal(s.round, 2); assert.equal(s.result ?? null, null);
  let r = move(s, g.id, '4,3'); r = move(r.state, j.id, '5,3');
  assert.ok(r.events.some(e => e.type === 'levelWon' && e.stars === 2));
  // same game, nothing done: the end of round 2 loses
  const e = apply(s, { type: 'endTurn' });
  assert.equal(e.state.round, 3);
  assert.ok(e.events.some(x => x.type === 'levelLost' && x.reason === 'rounds'));
  assert.deepEqual(e.state.result, { won: false, reason: 'rounds' });
});

test('starsFor thresholds', () => {
  const l = { stars: [4, 7] };
  assert.deepEqual([3, 4, 5, 7, 8].map(r => starsFor(l, r)), [3, 3, 2, 2, 1]);
  assert.equal(starsFor({ stars: null }, 99), 3);
});

test('takeOver: owning all goal facilities wins', () => {
  const s = lv({ goal: { type: 'takeOver', tiles: [[3, 0]] } });
  s.tiles['3,0'].building = 'golf'; s.facilities['3,0'] = { type: 'golf', owner: null, producing: null, progress: 0, needed: 0 };
  const g = unit(s, 'golfer'); g.at = '2,0';
  const r = move(s, g.id, '3,0');
  assert.equal(r.state.facilities['3,0'].owner, 0);
  assert.ok(r.events.some(e => e.type === 'levelWon'));
});

test('hold: rival takeover loses at once', () => {
  let s = lv({ goal: { type: 'hold', until: 3, tiles: [[3, 0]] }, slots: [null, 'amateur'], starts: twoStarts(['golfer']) });
  s.tiles['3,0'].building = 'golf'; s.facilities['3,0'] = { type: 'golf', owner: 0, producing: null, progress: 0, needed: 0 };
  const rival = place(s, 'golfer', 1, '3,1');
  s = end(s);
  const r = move(s, rival.id, '3,0');
  assert.ok(r.events.some(e => e.type === 'levelLost' && e.reason === 'lostFacility'));
});

test('hold: holding past round until wins with 3 stars', () => {
  let s = lv({ goal: { type: 'hold', until: 2, tiles: [[3, 0]] }, stars: null });
  s.tiles['3,0'].building = 'golf'; s.facilities['3,0'] = { type: 'golf', owner: 0, producing: null, progress: 0, needed: 0 };
  s = end(s); assert.equal(s.round, 2); assert.equal(s.result ?? null, null);   // round `until` still running
  const r = apply(s, { type: 'endTurn' });
  assert.ok(r.events.some(e => e.type === 'levelWon' && e.stars === 3));
});

test('retire: last rival gives up -> levelWon (not just winner)', () => {
  const s = lv({ goal: { type: 'retire', tiles: [] }, slots: [null, 'amateur'], starts: twoStarts(['karate']), rounds: null, stars: null });
  const g = unit(s, 'karate'); g.at = '3,1';
  const rival = place(s, 'jogger', 1, '3,2'); rival.motivation = 1;
  const r = act(s, { type: 'play', unitId: g.id, targetId: rival.id });
  assert.ok(types(r.events).includes('won'));
  assert.ok(r.events.some(e => e.type === 'levelWon' && e.stars === 3));
  assert.deepEqual(r.state.result, { won: true, stars: 3 });
});

test('human out -> levelLost out', () => {
  let s = lv({ slots: [null, 'amateur'], starts: twoStarts(['jogger']) });
  const j = unit(s, 'jogger'); j.at = '3,1'; j.motivation = 1;
  const rival = place(s, 'karate', 1, '3,2');
  s = end(s);
  const r = act(s, { type: 'play', unitId: rival.id, targetId: j.id });
  assert.ok(r.events.some(e => e.type === 'levelLost' && e.reason === 'out'));
});

test('after the result no action is accepted', () => {
  const s = lv({ goal: { type: 'takeOver', tiles: [[3, 0]] } });
  s.tiles['3,0'].building = 'golf'; s.facilities['3,0'] = { type: 'golf', owner: null, producing: null, progress: 0, needed: 0 };
  const g = unit(s, 'golfer'); g.at = '2,0';
  const { state } = move(s, g.id, '3,0');
  assert.ok(state.result.won);
  assert.throws(() => apply(state, { type: 'endTurn' }), /vorbei/);
});

test('goalLine texts', () => {
  const L = (goal, rounds = null) => ({ goal, goals: [goal], rounds });
  assert.equal(goalLine(L({ type: 'retire' }), 1), '🏁 Alle anderen sollen aufgeben');
  assert.equal(goalLine(L({ type: 'reach' }, 10), 3), '🏁 Alle zur Fahne · Runde 3/10');
  assert.equal(goalLine(L({ type: 'reach', who: 'torch' }), 1), '🏁 Fackel zur Fahne');
  assert.equal(goalLine(L({ type: 'takeOver' }), 1), '🏁 Sportstätte übernehmen');
  assert.equal(goalLine(L({ type: 'hold', until: 8 }, 8), 2), '🏁 Sportstätte halten bis Runde 8 · Runde 2/8');
});

// concession: retire level, human (owner 0) vs one opponent; state patched directly
function concede({ mine, theirs, fac = [] }) {
  const s = lv({ goal: { type: 'retire', tiles: [] }, slots: [null, 'amateur'], starts: twoStarts(['jogger']) });
  s.units = {}; s.facilities = {};
  const add = (n, owner) => { for (let i = 0; i < n; i++) s.units[`${owner}-${i}`] = { id: `${owner}-${i}`, type: 'jogger', owner, at: `${i},${owner}` }; };
  add(mine, 0); add(theirs, 1);
  fac.forEach((owner, i) => { s.facilities[`f${i}`] = { type: 'park', owner }; });
  const ev = []; checkLevel(s, ev); return { s, ev };
}
test('concede: retire level is won with more than 75% facilities and 90% units', () => {
  const { s, ev } = concede({ mine: 19, theirs: 1, fac: [0, 0, 0, 1, 0, 0, 0, 0] });
  assert.deepEqual(s.result, { won: true, stars: 3, reason: 'concede' });
  assert.ok(ev.some(e => e.type === 'levelWon' && e.reason === 'concede'));
});
test('concede: not at exactly 75% facilities or 90% units', () => {
  assert.equal(concede({ mine: 19, theirs: 1, fac: [0, 0, 0, 1] }).s.result ?? null, null);
  assert.equal(concede({ mine: 9, theirs: 1, fac: [0, 0, 0, 0] }).s.result ?? null, null);
});
test('concede: no facilities on the map counts units only', () => {
  assert.equal(concede({ mine: 19, theirs: 1 }).s.result?.reason, 'concede');
});
test('concede: other goals are not affected', () => {
  for (const goal of [{ type: 'takeOver', tiles: [[5, 0]] }, { type: 'hold', tiles: [[0, 0]], until: 9 }, { type: 'reach', who: 'all', tiles: [[5, 3]] }]) {
    const s = lv({ goal, slots: [null, 'amateur'], starts: twoStarts(['jogger']) });
    s.units = { a: { id: 'a', type: 'jogger', owner: 0, at: '1,1' } }; s.facilities = {};
    checkLevel(s, []); assert.notEqual(s.result?.reason, 'concede');
  }
});

test('old goal field loads as goals [goal]; saveLevel writes goals only', () => {
  const f = sample(), { map, level } = loadLevel(f);
  assert.equal(level.goals.length, 1); assert.equal(level.goals[0].type, 'reach');
  const out = saveLevel(map, level);
  assert.equal(out.level.goal, undefined); assert.equal(out.level.goals.length, 1);
  assert.equal(loadLevel(out).level.key, level.key);          // old and new shape hash alike
});

test('sequence: reaching goal 1 activates goal 2, only the last wins', () => {
  const s = lv({ units: ['jogger'], goals: [{ type: 'reach', who: 'all', tiles: [[5, 3]] }, { type: 'reach', who: 'all', tiles: [[5, 2]] }] });
  const j = unit(s, 'jogger'); j.at = '5,2';
  let r = move(s, j.id, '5,3');
  assert.ok(r.events.some(e => e.type === 'goalReached' && e.index === 0));
  assert.equal(r.state.level.goalIndex, 1); assert.deepEqual(r.state.level.goal.tiles, ['5,2']);
  assert.ok(!types(r.events).includes('levelWon')); assert.equal(r.state.result ?? null, null);
  r = move(r.state, j.id, '5,2');
  assert.ok(types(r.events).includes('levelWon')); assert.ok(!types(r.events).includes('goalReached'));
});

test('takeOver then reach (level 12 shape): escort = human units alive at activation, incl. produced ones', () => {
  const s = lv({ goals: [{ type: 'takeOver', tiles: [[3, 0]] }, { type: 'reach', who: 'all', tiles: [[5, 3], [4, 3], [5, 2]] }] });
  s.tiles['3,0'].building = 'golf'; s.facilities['3,0'] = { type: 'golf', owner: null, producing: null, progress: 0, needed: 0 };
  assert.deepEqual(s.level.escort, []);
  const extra = place(s, 'jogger', 0, '2,2'), g = unit(s, 'golfer'); g.at = '2,0';
  const r = move(s, g.id, '3,0');
  assert.ok(r.events.some(e => e.type === 'goalReached' && e.index === 0));
  assert.equal(r.state.level.escort.length, 3); assert.ok(r.state.level.escort.includes(extra.id));
});

test('hold with for counts from activation', () => {
  const s = lv({ goals: [{ type: 'takeOver', tiles: [[3, 0]] }, { type: 'hold', tiles: [[3, 0]], for: 2 }] });
  s.round = 3; activateGoal(s, 1);
  assert.equal(s.level.goal.until, 5); assert.equal(s.level.goalStart, 3); assert.equal(s.level.goalIndex, 1);
});

test('goalLine: Ziel i/n prefix for lists, text wins over the default', () => {
  const goals = [{ type: 'reach' }, { type: 'takeOver' }, { type: 'hold', until: 4, text: 'Halte durch!' }];
  assert.equal(goalLine({ goals, goalIndex: 1, goal: goals[1], rounds: null }, 1), '🏁 Ziel 2/3: Sportstätte übernehmen');
  assert.equal(goalLine({ goals, goalIndex: 2, goal: goals[2], rounds: 8 }, 3), '🏁 Ziel 3/3: Halte durch! · Runde 3/8');
});
