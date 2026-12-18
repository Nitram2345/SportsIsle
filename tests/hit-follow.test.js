import test from 'node:test';
import assert from 'node:assert/strict';
import { UNITS } from '../src/config.js';
import { apply } from '../src/logic/game.js';
import { hitChance } from '../src/logic/combat.js';
import { gameFrom, place, exploreAll } from './helpers.js';

const setup = rows => { const s = gameFrom(rows); exploreAll(s, 0); exploreAll(s, 1); return s; };
const field = () => ['G'.repeat(8), 'G'.repeat(8), 'G'.repeat(8), 'G'.repeat(8), 'G'.repeat(8)];
// play with the first seed that gives the wanted outcome (hit or miss)
function playWith(s, unitId, targetId, wantHit) {
  for (let seed = 1; ; seed++) {
    const r = apply({ ...s, rng: seed }, { type: 'play', unitId, targetId });
    if (r.events.some(e => e.type === 'fright') === wantHit) return r;
  }
}
const options = s => Object.keys(s.follow?.options ?? {}).sort();

test('hit chances come from config, by distance', () => {
  const s = setup(field());
  const g = place(s, 'golfer', 0, '1,2'), t = place(s, 'tennis', 0, '1,0');
  assert.equal(hitChance(g, { at: '2,2' }), 0.95);
  assert.equal(hitChance(g, { at: '3,2' }), 0.9);
  assert.equal(hitChance(g, { at: '4,2' }), 0.65);
  assert.equal(hitChance(t, { at: '3,0' }), UNITS.tennis.hit[0]);
  assert.equal(hitChance({ type: 'karate', at: '0,0' }, { at: '1,0' }), 1);
});

test('miss: no fright, play used up; tennis gets a second serve first', () => {
  const s = setup(field());
  const t = place(s, 'tennis', 0, '1,2'), e = place(s, 'karate', 1, '3,2');
  const r = playWith(s, t.id, e.id, false);
  assert.ok(r.events.some(x => x.type === 'secondServe'));
  assert.ok(r.events.some(x => x.type === 'miss'));
  assert.equal(r.state.units[e.id].motivation, UNITS.karate.motivation);
  assert.equal(r.state.units[t.id].hasPlayed, true);
  assert.deepEqual(options(r.state), []);                 // no follow after a miss
});

test('golfer next to the target: +25% fright', () => {
  const s = setup(field());
  const g = place(s, 'golfer', 0, '1,2'), e = place(s, 'tennis', 1, '2,2');
  const amount = playWith(s, g.id, e.id, true).events.find(x => x.type === 'fright').amount;
  assert.equal(amount, Math.round((UNITS.golfer.power - UNITS.tennis.calm) * 1.25));
});

test('tennis after a hit: to the net or ~60° right, once, for free', () => {
  const s = setup(field());
  const t = place(s, 'tennis', 0, '1,2'), e = place(s, 'karate', 1, '3,2');
  const r = playWith(s, t.id, e.id, true);
  assert.deepEqual(options(r.state), ['1,3', '2,2']);       // east (net) and south-east (right, y down)
  const after = apply(r.state, { type: 'follow', unitId: t.id, to: '2,2' }).state;
  assert.equal(after.units[t.id].at, '2,2');
  assert.equal(after.follow, null);
  assert.throws(() => apply(after, { type: 'follow', unitId: t.id, to: '2,3' }), /nachlaufen/);
});

test('follow offer expires with any other action', () => {
  const s = setup(field());
  const t = place(s, 'tennis', 0, '1,2'), e = place(s, 'karate', 1, '3,2'), j = place(s, 'jogger', 0, '0,0');
  const r = playWith(s, t.id, e.id, true);
  const s2 = apply(r.state, { type: 'move', unitId: j.id, path: ['1,0'] }).state;
  assert.throws(() => apply(s2, { type: 'follow', unitId: t.id, to: '2,2' }), /nachlaufen/);
});

test('soccer runs after the ball: shot length tiles, toward the target or next to it', () => {
  const s = setup(field());
  const f = place(s, 'soccer', 0, '1,2'), e = place(s, 'karate', 1, '3,2');
  const opts = options(playWith(s, f.id, e.id, true).state);
  assert.ok(opts.includes('2,2'));                       // 1 step toward
  assert.ok(opts.includes('2,1') && opts.includes('2,3'));   // 2 steps, next to the target
  assert.ok(!opts.includes('0,2') && !opts.includes('1,1')); // not away / sideways-back
});

test('golfer: straight line after a hit, wider corridor after a miss', () => {
  const s = setup(field());
  const g = place(s, 'golfer', 0, '0,2'), e = place(s, 'karate', 1, '3,2');
  const hit = options(playWith(s, g.id, e.id, true).state);
  assert.deepEqual(hit, ['1,2', '2,2']);
  const miss = options(playWith(s, g.id, e.id, false).state);
  assert.ok(miss.length > hit.length && hit.every(k => miss.includes(k)) && miss.includes('1,1'));
});

test('climber steps back away from the target, not uphill; shot putter steps back', () => {
  const rows = field(); rows[2] = 'GHGGGGGG';   // hill west of the climber... climber stands on grass at 2,2
  const s = setup(rows);
  const c = place(s, 'climber', 0, '2,2'), e = place(s, 'karate', 1, '4,2');
  const opts = options(playWith(s, c.id, e.id, true).state);
  assert.deepEqual(opts, ['1,1', '1,3']);                 // 1,2 is a hill: uphill not allowed
  const s2 = setup(field());
  const p = place(s2, 'shotput', 0, '2,2'), e2 = place(s2, 'karate', 1, '3,2');
  assert.deepEqual(options(playWith(s2, p.id, e2.id, true).state), ['1,1', '1,2', '1,3']);
});

test('lifeguard: passenger gets 1 motivation back when stepping off', () => {
  const s = setup(['GWWG', 'GWWG']);
  const l = place(s, 'lifeguard', 0, '1,0'), t = place(s, 'tennis', 0, '0,0'); place(s, 'golfer', 1, '3,1');
  t.motivation = 5;
  let st = apply(s, { type: 'board', unitId: t.id, carrierId: l.id }).state;
  st = apply(apply(st, { type: 'endTurn' }).state, { type: 'endTurn' }).state;
  const r = apply(st, { type: 'unload', unitId: l.id, to: '0,0' });
  assert.equal(r.state.units[t.id].motivation, 6);
  assert.ok(r.events.some(e => e.type === 'healed' && e.amount === 1));
});

test('follow from shallow water: only one tile, like any move out of it', () => {
  const s = setup(['UGGGGGGG', 'GGGGGGGG', 'GGGGGGGG']);
  const g = place(s, 'golfer', 0, '0,0'), e = place(s, 'karate', 1, '3,0');
  const r = playWith(s, g.id, e.id, true);
  const paths = Object.values(r.state.follow?.options ?? {});
  assert.ok(paths.length, 'some follow offered');
  assert.ok(paths.every(p => p.length === 1), JSON.stringify(paths));
});
