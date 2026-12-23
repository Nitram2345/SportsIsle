import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/logic/game.js';
import { loadLevel, levelGame, validateLevel } from '../src/logic/level.js';
import { checkLevel, activateGoal, goalLine } from '../src/logic/goals.js';
import { wavePlayer, spawnDue, waveThrough, wavesDone, starsForLeaks, waveAhead } from '../src/logic/waves.js';
import { visibleUnits, visibleTiles } from '../src/logic/vision.js';
import { distance } from '../src/logic/hex.js';
import { playTurn } from '../src/logic/ai.js';
import { sample, place } from './helpers.js';

const WAVES = { type: 'waves', path: [[0, 2], [5, 2], [9, 2]], waves: [{ after: 1, units: ['jogger', 'jogger', 'jogger'] }], lives: 3 };
// 10x5 grass, one human with 4 units, waves goal (plus optional extra goals / rival)
function wl({ goals = [WAVES], slots = [null], units = ['golfer', 'golfer', 'jogger', 'jogger'], rival = false, terrain } = {}) {
  const f = sample();
  Object.assign(f, { width: 10, height: 5, terrain: terrain ?? Array(5).fill('GGGGGGGGGG') });
  f.starts = [{ at: [5, 4], units, facilities: [] }, ...(rival ? [{ at: [9, 0], units: ['jogger'], facilities: [] }] : [])];
  f.level = { ...f.level, slots, goals, rounds: 10, stars: null }; delete f.level.goal;
  const { map, level } = loadLevel(f);
  return { map, level, s: levelGame(map, level, 1) };
}
const end = s => apply(s, { type: 'endTurn' });
const endRound = s => { const a = end(s), b = end(a.state); return { state: b.state, events: [...a.events, ...b.events] }; };
const waveUnits = s => Object.values(s.units).filter(u => u.wave);
const types = events => events.map(e => e.type);

test('level with waves gets a wave player as last player, never eliminated, level does not end in round 1', () => {
  const { s } = wl(), p = s.players.at(-1);
  assert.equal(s.players.length, 2); assert.equal(wavePlayer(s), 1);
  assert.deepEqual([p.name, p.ai, p.wave], ['Wellen', 'wave', true]);
  assert.notEqual(p.color, s.players[0].color);
  const r = endRound(s);
  assert.equal(r.state.round, 2); assert.equal(r.state.result ?? null, null);
  assert.ok(!types(r.events).some(t => ['levelWon', 'levelLost', 'eliminated', 'won'].includes(t)));
  assert.equal(r.state.players[1].alive, true); assert.equal(r.state.winner, null);
});

test('wave spawns at the end of the wave turn of round 1+after, on the path start', () => {
  const { s } = wl();
  const r1 = endRound(s);                                 // round 1 wave turn: nothing yet
  assert.equal(waveUnits(r1.state).length, 0);
  const a = end(r1.state), b = end(a.state);              // round 2 wave turn: wave comes at its end
  assert.ok(b.events.some(e => e.type === 'waveStarted' && e.wave === 1));
  const w = waveUnits(b.state);
  assert.equal(w.length, 3);
  assert.ok(w.every(u => u.owner === 1 && u.pathIndex === 1 && distance(u.at, '0,2') <= 1));
  assert.ok(w.some(u => u.at === '0,2'));
  assert.equal(b.state.current, 0);                       // they only act in the next wave turn
  assert.equal(b.state.level.wavesSpawned, 1);
});

test('waveThrough counts leaks; 3 leaks lose with reason waves', () => {
  const { s } = wl(), ev = [];
  const us = [0, 1, 2].map(i => Object.assign(place(s, 'jogger', 1, `${i + 3},2`), { wave: true }));
  waveThrough(s, us[0], ev);
  assert.equal(s.level.leaks, 1); assert.equal(s.units[us[0].id], undefined);
  assert.deepEqual(ev, [{ type: 'waveThrough', unitId: us[0].id }]);
  checkLevel(s, ev); assert.equal(s.result ?? null, null);
  waveThrough(s, us[1], ev); waveThrough(s, us[2], ev);
  checkLevel(s, ev);
  assert.deepEqual(s.result, { won: false, reason: 'waves' });
  assert.ok(ev.some(e => e.type === 'levelLost' && e.reason === 'waves'));
});

test('all waves spawned and gone -> levelWon with stars by leaks', () => {
  assert.deepEqual([0, 1, 2, 3].map(l => starsForLeaks(3, l)), [3, 2, 1, 0]);
  assert.deepEqual([0, 1, 2].map(l => starsForLeaks(2, l)), [3, 1, 0]);
  for (const [leaks, stars] of [[0, 3], [1, 2], [2, 1]]) {
    const { s } = wl(), ev = [];
    checkLevel(s, ev); assert.equal(s.result ?? null, null);       // nothing spawned yet
    s.level.wavesSpawned = 1; s.level.leaks = leaks;
    assert.ok(wavesDone(s));
    checkLevel(s, ev);
    assert.deepEqual(s.result, { won: true, stars });
  }
  // a wave unit still on the map: not done
  const { s } = wl(); s.level.wavesSpawned = 1; Object.assign(place(s, 'jogger', 1, '4,2'), { wave: true });
  assert.ok(!wavesDone(s));
});

test('wave unit on a facility does not take it over, at turn end or by moving', () => {
  const { s } = wl();
  s.tiles['3,2'].building = 'park'; s.facilities['3,2'] = { type: 'park', owner: null, producing: null, progress: 0, needed: 0 };
  const w = place(s, 'jogger', 1, '2,2'); w.wave = true;
  const a = end(s).state;
  const m = apply(a, { type: 'move', unitId: w.id, path: ['3,2'] }).state;
  assert.equal(m.units[w.id].at, '3,2'); assert.equal(m.facilities['3,2'].owner, null);
  assert.equal(end(m).state.facilities['3,2'].owner, null);
});

test('retire and concession ignore the wave player', () => {
  const retire = { type: 'retire', tiles: [] };
  const mk = () => { const { s } = wl({ goals: [WAVES, retire], slots: [null, 'amateur'], rival: true }); activateGoal(s, 1); return s; };
  // retire: the rival gives up, the (always alive) wave player does not hold the win back
  let s = mk(); assert.equal(wavePlayer(s), 2);
  s.players[1].alive = false;
  const ev = []; checkLevel(s, ev);
  assert.ok(ev.some(e => e.type === 'levelWon'));
  // concession: 19 of 20 non-wave units are mine, 6 wave units must not count against the share
  s = mk(); s.units = {}; s.facilities = {};
  const add = (n, owner, tag, extra = {}) => { for (let i = 0; i < n; i++) s.units[`${tag}${i}`] = { id: `${tag}${i}`, type: 'jogger', owner, at: `${i},${owner}`, ...extra }; };
  add(19, 0, 'h'); add(1, 1, 'r'); add(6, 2, 'w', { wave: true });
  const e2 = []; checkLevel(s, e2);
  assert.equal(s.result?.reason, 'concede');
});

test('wave units are visible to the human in fog', () => {
  const { s } = wl();
  const w = place(s, 'jogger', 1, '0,0'); w.wave = true;
  assert.ok(!visibleTiles(s, 0).has('0,0'));
  assert.ok(visibleUnits(s, 0).some(u => u.id === w.id));
});

test('JSON round trip keeps goalIndex, leaks, wavesSpawned and play continues', () => {
  const { s } = wl({ goals: [{ type: 'takeOver', tiles: [[3, 0]] }, WAVES] });
  s.tiles['3,0'].building = 'golf'; s.facilities['3,0'] = { type: 'golf', owner: null, producing: null, progress: 0, needed: 0 };
  activateGoal(s, 1); s.level.leaks = 1; s.level.wavesSpawned = 1;
  const back = JSON.parse(JSON.stringify(s));
  assert.equal(back.level.goalIndex, 1); assert.equal(back.level.leaks, 1); assert.equal(back.level.wavesSpawned, 1);
  assert.equal(back.level.goal.type, 'waves');
  assert.equal(end(back).state.current, 1);
});

test('validateLevel for waves goals', () => {
  const bad = (patch, re, terrain) => {
    const { map, level } = wl({ goals: [{ ...WAVES, ...patch }], terrain });
    assert.ok(validateLevel(map, level).some(e => re.test(e)), re);
  };
  const ok = wl(); assert.deepEqual(validateLevel(ok.map, ok.level), []);
  bad({ path: ['0,2'] }, /Pfad/);
  bad({}, /begehbar/, ['GGGGGGGGGG', 'GGGGGGGGGG', 'GGGGGLGGGG', 'GGGGGGGGGG', 'GGGGGGGGGG']);
  bad({ waves: [{ after: 1, units: [] }] }, /1 bis 8/);
  bad({ waves: [{ after: 1, units: Array(9).fill('jogger') }] }, /1 bis 8/);
  bad({ waves: [{ after: 2, units: ['jogger'] }, { after: 2, units: ['jogger'] }] }, /nach/);
  bad({ lives: 6 }, /Pokal/);
});

// ---- wave controller ----
const wunit = (s, type, at, pathIndex = 1) => Object.assign(place(s, type, 1, at), { wave: true, pathIndex });

test('wave units walk the path toward the exit, through the waypoint', () => {
  const { s } = wl(); for (const u of Object.values(s.units)) delete s.units[u.id]; place(s, 'golfer', 0, '5,0');
  const w = wunit(s, 'jogger', '0,2');
  let cur = end(s).state, seen = new Set(), last = 99;
  for (let i = 0; i < 8 && cur.units[w.id]; i++) {
    cur = playTurn(cur, 1);
    const u = cur.units[w.id];
    if (u) { seen.add(u.pathIndex); assert.ok(distance(u.at, '9,2') < last); last = distance(u.at, '9,2'); }
    cur = end(cur).state;
  }
  assert.ok(seen.has(2), 'waypoint 5,2 passed');
  assert.equal(cur.units[w.id], undefined); assert.equal(cur.level.leaks, 1);
});

test('wave unit plays a human unit in reach instead of walking', () => {
  const { s } = wl(); const w = wunit(s, 'golfer', '4,3');
  const mot = st => Object.values(st.units).filter(u => u.owner === 0).reduce((a, u) => a + u.motivation, 0), before = mot(s);
  const r = playTurn(end(s).state, 1);
  assert.ok(mot(r) < before);
  assert.equal(r.units[w.id].at, '4,3');
});

test('wave unit reaching the exit leaks', () => {
  const { s } = wl(); const w = wunit(s, 'jogger', '8,2', 2);
  const r = playTurn(end(s).state, 1);
  assert.equal(r.units[w.id], undefined); assert.equal(r.level.leaks, 1);
});

test('blocked path: wave units wait, the wave turn still ends, no exception', () => {
  const walls = ['GGGLGGGGGG', 'GGGLGGGGGG', 'GGGGGGGGGG', 'GGGLGGGGGG', 'GGGLGGGGGG'];
  const { s } = wl({ terrain: walls });
  place(s, 'golfer', 0, '3,2');
  wunit(s, 'jogger', '0,2'); wunit(s, 'jogger', '1,2');
  let cur = end(s).state;
  for (let i = 0; i < 4 && !cur.result; i++) {
    cur = playTurn(cur, 1);
    assert.notEqual(cur.current, 1);
    if (cur.result) break;
    cur = end(cur).state;
  }
  assert.ok(Object.values(cur.units).some(u => u.wave) || cur.result);
});

test('wave HUD line, announcement one round ahead, texts', () => {
  const { s } = wl();                                     // wave 1 spawns at the end of round 2
  assert.equal(goalLine(s.level, 1), '🌊 Welle 1/1 · kommt in 2 Runden · 🏆🏆🏆 · Runde 1/10');
  assert.equal(waveAhead(s), 0);
  s.round = 2; assert.equal(waveAhead(s), 1);
  assert.equal(goalLine(s.level, 2), '🌊 Welle 1/1 · kommt in 1 Runde · 🏆🏆🏆 · Runde 2/10');
  s.level.wavesSpawned = 1; s.level.leaks = 1; assert.equal(waveAhead(s), 0);
  assert.equal(goalLine(s.level, 3), '🌊 Letzte Welle · 🏆🏆 · Runde 3/10');
});

test('wave unit standing on its next waypoint (pushed / spawned there) counts it at the start of the wave turn', () => {
  const { s } = wl();
  const r = endRound(endRound(s).state).state;           // wave spawned, walked once
  const u = waveUnits(r)[0];
  u.at = '5,2'; u.pathIndex = 1;                         // e.g. tackled onto waypoint 1
  const a = end(r).state;                                 // human ends -> wave turn starts
  assert.equal(a.units[u.id].pathIndex, 2);
  a.units[u.id].at = '9,2'; a.current = 0;               // now standing on the exit
  const b = end(a);
  assert.ok(!b.state.units[u.id]); assert.equal(b.state.level.leaks, 1);
});

test('wave with no room at the path start waits instead of counting as spawned', () => {
  const { s } = wl({ terrain: ['WWWWWWWWWW', 'WWWWWWWWWW', 'GWWWWWWWWG', 'WWWWWWWWWW', 'WWWWWGWWWW'] });
  const r = endRound(s).state;
  assert.equal(r.level.wavesSpawned, 0); assert.equal(r.result ?? null, null);
});

test('retire as a first goal of a sequence does not set a winner', () => {
  const { s } = wl({ rival: true, slots: [null, 'amateur'], goals: [{ type: 'retire' }, WAVES] });
  for (const id of Object.keys(s.units)) if (s.units[id].owner === 1) delete s.units[id];
  const r = end(s).state;
  assert.equal(r.winner, null);
});
