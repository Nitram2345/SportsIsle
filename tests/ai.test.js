import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_LEVELS, PLAYER_COLORS } from '../src/config.js';
import { apply, createGame, freeTilesNear } from '../src/logic/game.js';
import { observe, knownTile, knownEnemies, nextAction, playTurn } from '../src/logic/ai.js';
import { BUILDINGS, RULES } from '../src/config.js';
import { distance } from '../src/logic/hex.js';
import { readFileSync } from 'node:fs';
import { loadMap as parseMap } from '../src/logic/map.js';
import { gameFrom, mapFrom, place, exploreAll } from './helpers.js';

const duo = () => { const s = gameFrom(row()); place(s, 'jogger', 0, '0,0'); place(s, 'jogger', 1, '11,0'); return s; };

const row = () => ['G'.repeat(12)];

test('config: four levels in order', () => {
  assert.deepEqual(Object.keys(AI_LEVELS), ['amateur', 'club', 'national', 'pro']);
  assert.deepEqual(Object.values(AI_LEVELS).map(l => l.name),
    ['Einfacher Amateur', 'Club Spieler', 'Nationaler Held', 'Internationale Spitze']);
  assert.deepEqual(Object.values(AI_LEVELS).map(l => l.mapKnown), [false, false, false, true]);
  assert.deepEqual(Object.values(AI_LEVELS).map(l => l.memory), [false, true, true, true]);
});

test('createGame keeps ai per player', () => {
  const m = mapFrom(row(), { starts: [{ at: '0,0', units: [], facilities: [] }, { at: '11,0', units: [], facilities: [] }] });
  const s = createGame(m, [{ name: 'A', color: PLAYER_COLORS[0], ai: 'club' }, { name: 'B', color: PLAYER_COLORS[1] }], { seed: 1, startSlots: [0, 1] });
  assert.equal(s.players[0].ai, 'club');
  assert.equal(s.players[1].ai, null);
});

test('old players without ai are humans', () => {
  const s = duo();
  delete s.players[0].ai;
  assert.throws(() => apply(s, { type: 'notes', pid: 0, notes: {} }));
  assert.equal(apply(s, { type: 'endTurn' }).state.current, 1);
});

test('notes action stores notes and keeps a follow offer', () => {
  const s = duo();
  s.players[0].ai = 'club';
  s.follow = { unitId: 1, options: {} };
  const notes = { rng: 5, turn: 100, done: ['u1'], seen: {} };
  const r = apply(s, { type: 'notes', pid: 0, notes });
  assert.deepEqual(r.state.players[0].notes, notes);
  assert.deepEqual(r.state.follow, s.follow);
  assert.deepEqual(r.events, []);
});

// --- observe ---
const stored = (s, pid, notes) => { s.players[pid].notes = notes; return s; };
// watcher (tennis, sight 2) at 0,0 sees enemy jogger at 2,0; then the enemy walks to 10,0
function leaver(level) {
  const s = gameFrom(['G'.repeat(14)]);
  s.players[0].ai = level;
  const w = place(s, 'tennis', 0, '0,0');
  const e = place(s, 'jogger', 1, '2,0');
  place(s, 'jogger', 1, '13,0');
  stored(s, 0, observe(s, 0));
  s.units[e.id].at = '10,0';
  return { s, e, w };
}

test('club remembers an enemy that left sight; amateur forgets it', () => {
  for (const [level, kept] of [['club', '2,0'], ['amateur', undefined]]) {
    const { s, e, w } = leaver(level);
    s.units[w.id].at = '5,0'; // sees 3..7: neither 2,0 nor 10,0
    assert.equal(observe(s, 0).seen[e.id]?.at, kept, level);
  }
});

test('remembered unit dropped when its tile is seen empty', () => {
  const { s, e } = leaver('club');
  const notes = observe(s, 0);
  assert.equal(notes.seen[e.id], undefined);
});

test('done resets on a new turn', () => {
  const s = duo();
  s.players[0].ai = 'club';
  stored(s, 0, { rng: 1, turn: (s.round - 1) * 100, done: ['5'], seen: {} });
  assert.deepEqual(observe(s, 0).done, []);
  stored(s, 0, { rng: 1, turn: s.round * 100, done: ['5'], seen: {} });
  assert.deepEqual(observe(s, 0).done, ['5']);
});

test('pro knows unexplored terrain, club does not', () => {
  const s = duo();
  s.players[0].ai = 'pro';
  assert.equal(knownTile(s, 0, '8,0'), true);
  s.players[0].ai = 'club';
  assert.equal(knownTile(s, 0, '8,0'), false);
  assert.equal(knownTile(s, 0, '0,0'), true);
});

test('knownEnemies lists visible and remembered enemies', () => {
  const s = gameFrom(['G'.repeat(14)]);
  s.players[0].ai = 'club';
  const w = place(s, 'tennis', 0, '0,0');
  const e = place(s, 'jogger', 1, '2,0');
  place(s, 'jogger', 1, '13,0');
  stored(s, 0, observe(s, 0));
  assert.deepEqual(knownEnemies(s, 0, s.players[0].notes).map(x => [x.id, x.visible]), [[e.id, true]]);
  s.units[e.id].at = '10,0'; s.units[w.id].at = '5,0';
  const notes = observe(s, 0);
  assert.deepEqual(knownEnemies(s, 0, notes).map(x => [x.id, x.at, x.visible]), [[e.id, '2,0', false]]);
});

// --- nextAction ---
// one computer step: store the notes, then apply the action
function step(s) {
  const pid = s.current, { action, notes } = nextAction(s, pid);
  const t = apply(s, { type: 'notes', pid, notes }).state;
  return { s: apply(t, action).state, action };
}
const field = (w, h) => Array.from({ length: h }, () => 'G'.repeat(w));
const ai = (s, level, rng) => { s.players[0].ai = level; if (rng !== undefined) s.players[0].notes = { rng, turn: 0, done: [], seen: {} }; return s; };

test('club plays the target it can knock out', () => {
  let hits = 0;
  for (let rng = 1; rng <= 10; rng++) {
    const s = ai(gameFrom(field(10, 1)), 'club', rng);
    place(s, 'golfer', 0, '0,0');
    place(s, 'tennis', 1, '1,0');
    const weak = place(s, 'jogger', 1, '2,0');
    s.units[weak.id].motivation = 1;
    const { action } = nextAction(s, 0);
    if (action.type === 'play' && action.targetId === weak.id) hits++;
  }
  assert.ok(hits >= 8, `knock-out chosen ${hits}/10`);
});

test('national prefers a safe tile over a threatened one', () => {
  const s = ai(gameFrom(field(30, 7), { buildings: { '29,3': 'park' } }), 'national');
  exploreAll(s, 0);
  const p = place(s, 'physio', 0, '0,3');
  place(s, 'golfer', 0, '9,6');                       // watcher: sees the hockey players
  const hockeys = ['9,3', '9,2', '10,3'].map(k => place(s, 'hockey', 1, k).at);
  const threatened = k => hockeys.some(h => distance(h, k) <= 5);
  assert.ok(threatened('4,3'), 'straight tile toward the goal is threatened');
  const { action } = nextAction(s, 0);
  assert.equal(action.type, 'move');
  assert.equal(action.unitId, p.id);
  const dest = action.path.at(-1);
  assert.ok(!threatened(dest), `chose ${dest}`);
  assert.ok(distance(dest, '29,3') < distance('0,3', '29,3'), 'still moved toward the goal');
});

test('captures a free facility in reach', () => {
  const s = ai(gameFrom(field(10, 3), { buildings: { '2,1': 'park' } }), 'club', 3);
  exploreAll(s, 0);
  const j = place(s, 'jogger', 0, '0,1');
  place(s, 'jogger', 1, '9,2');
  s.units[j.id].at = '0,1';
  const { action } = nextAction(s, 0);
  assert.equal(action.type, 'move');
  assert.equal(action.path.at(-1), '2,1');
});

test('scouts when nothing is known', () => {
  const s = ai(gameFrom(field(20, 3)), 'club', 4);
  const j = place(s, 'jogger', 0, '0,1');
  place(s, 'jogger', 1, '19,1');
  const unknown = Object.keys(s.tiles).filter(k => !s.explored[0][k]);
  const near = at => Math.min(...unknown.map(k => distance(at, k)));
  const { action } = nextAction(s, 0);
  assert.equal(action.type, 'move');
  assert.ok(near(action.path.at(-1)) < near(j.at));
});

test('amateur sometimes merges an adjacent partner', () => {
  const types = new Set();
  for (let rng = 1; rng <= 20; rng++) {
    const s = ai(gameFrom(field(10, 3)), 'amateur', rng);
    exploreAll(s, 0);
    place(s, 'tennis', 0, '0,1');
    place(s, 'tennis', 0, '1,1');
    place(s, 'jogger', 1, '9,2');
    types.add(nextAction(s, 0).action.type === 'promote' ? 'promote' : 'other');
  }
  assert.deepEqual([...types].sort(), ['other', 'promote']);
});

test('uses the follow offer only from club up', () => {
  const offered = (level, rng) => {
    const s = ai(gameFrom(field(10, 1)), level, rng);
    exploreAll(s, 0);
    const g = place(s, 'golfer', 0, '0,0');
    const e = place(s, 'karate', 1, '3,0');
    place(s, 'jogger', 1, '9,0');
    let t = apply(s, { type: 'play', unitId: g.id, targetId: e.id }).state;
    assert.equal(t.follow?.unitId, g.id, 'golfer gets a follow offer');
    return nextAction(t, 0).action.type;
  };
  assert.equal(offered('club', 1), 'follow');
  for (let rng = 1; rng <= 10; rng++) assert.notEqual(offered('amateur', rng), 'follow');
});

test('stuck units: turn always ends', () => {
  let s = ai(gameFrom(['GGGGGGGG', 'GGGGGGGG', 'GGGGGGGG']), 'club', 7);
  exploreAll(s, 0);
  const t = place(s, 'tennis', 0, '0,0'); s.units[t.id].dazedNow = true; s.units[t.id].movesLeft = 0;
  const j = place(s, 'jogger', 0, '7,0'); s.units[j.id].building = { at: '7,0', left: 2 };
  const so = place(s, 'soccer', 0, '3,1');
  for (const k of ['2,1', '4,1', '2,0', '3,0', '2,2', '3,2']) place(s, 'physio', 0, k);
  s.units[so.id].movesLeft = 4;
  place(s, 'jogger', 1, '7,2');
  for (let i = 0; i < 20; i++) {
    const r = step(s);
    if (r.action.type === 'endTurn') return;
    s = r.s;
  }
  assert.fail('no endTurn within 20 steps');
});

const loadMap = id => parseMap(JSON.parse(readFileSync(`maps/${id}.json`, 'utf8')));
const mapGame = (id, levels, seed = 1) => {
  const m = loadMap(id), n = levels.length;
  return createGame(m, levels.map((ai, i) => ({ name: `P${i}`, color: PLAYER_COLORS[i], ai })), { seed, startSlots: [...Array(n).keys()] });
};

test('every action is legal', () => {
  let s = mapGame('duell', ['club', 'club']);
  for (let i = 0; s.round <= 10 && s.winner === null; i++) { assert.ok(i < 5000, 'too many steps'); s = step(s).s; }
});

// --- production and full turns ---
const ownFacility = (s, at, pid = 0) => { s.facilities[at].owner = pid; return s.facilities[at]; };

test('production at the unit cap does not throw', () => {
  const s = ai(gameFrom(field(12, 6), { buildings: { '0,0': 'tennis' } }), 'national');
  exploreAll(s, 0);
  ownFacility(s, '0,0');
  for (let i = 0; i < RULES.unitCap; i++) place(s, 'physio', 0, `${i % 10 + 1},${Math.floor(i / 10)}`);
  place(s, 'jogger', 1, '11,5');
  for (const u of Object.values(s.units)) if (u.owner === 0) { u.hasMoved = true; u.movesLeft = 0; u.hasPlayed = true; }
  const { action } = nextAction(s, 0);
  assert.notEqual(action.type, 'produce');
});

test('facility gets something to build', () => {
  for (const level of ['club', 'national']) {
    const s = ai(gameFrom(field(8, 3), { buildings: { '0,0': 'golf' } }), level, 1);
    exploreAll(s, 0);
    ownFacility(s, '0,0');
    place(s, 'jogger', 1, '7,2');
    const { action } = nextAction(s, 0);
    assert.equal(action.type, 'produce', level);
    assert.ok(BUILDINGS.golf.produces.includes(action.unitType), level);
  }
});

test('each level finishes rounds without errors', () => {
  for (const level of Object.keys(AI_LEVELS)) {
    let s = mapGame('duell', [level, level]);
    while (s.round <= 40 && s.winner === null) s = playTurn(s, s.current);
  }
});

test('deterministic', () => {
  const run = () => { let s = mapGame('duell', ['club', 'amateur'], 3); while (s.round <= 15 && s.winner === null) s = playTurn(s, s.current); return JSON.stringify(s); };
  assert.equal(run(), run());
});

test('stronger levels beat the amateur', () => {
  const score = (s, pid) => Object.values(s.facilities).filter(f => f.owner === pid).length * 3 + Object.values(s.units).filter(u => u.owner === pid).length;
  let wins = 0;
  for (let seed = 1; seed <= 5; seed++) {
    let s = mapGame('duell', ['national', 'amateur'], seed);
    while (s.round <= 60 && s.winner === null) s = playTurn(s, s.current);
    if (s.winner === 0 || (s.winner === null && score(s, 0) > score(s, 1))) wins++;
  }
  assert.ok(wins >= 4, `national won ${wins}/5`);
});

test('pro turn on archipel stays fast', () => {
  let s = mapGame('archipel', Array(16).fill('pro'));
  const t0 = performance.now();
  do s = playTurn(s, s.current); while (s.current !== 0 && s.winner === null);
  const ms = performance.now() - t0;
  assert.ok(ms < 16 * 500, `${Math.round(ms)} ms`);
});

test('late-game pro turn stays fast (many units)', () => {
  const s = mapGame('archipel', ['pro', 'pro']);
  exploreAll(s, 0); exploreAll(s, 1);
  const types = ['tennis', 'golfer', 'hockey', 'soccer', 'jogger', 'lifeguard', 'physio', 'rugby', 'swimmer'];
  // one big front: both sides mixed around player 0's start
  const home = Object.values(s.units).find(u => u.owner === 0).at;
  freeTilesNear(s, home, 90).forEach((k, i) => place(s, types[i % types.length], i % 2, k));
  let worst = 0, t = s;
  const t0 = performance.now();
  while (t.current === 0 && t.winner === null) {
    const a = performance.now(), { action, notes } = nextAction(t, 0);
    worst = Math.max(worst, performance.now() - a);
    t = apply(apply(t, { type: 'notes', pid: 0, notes }).state, action).state;
  }
  const total = performance.now() - t0;
  assert.ok(worst < 100, `worst step ${Math.round(worst)} ms`);
  assert.ok(total < 1500, `turn ${Math.round(total)} ms`);
});

// --- scouting and ferry ---
test('scout explores while a fighter heads for a known enemy', () => {
  const s = ai(gameFrom(field(24, 5)), 'club', 2);
  for (const k of Object.keys(s.tiles)) if (+k.split(',')[0] <= 13) s.explored[0][k] = true;
  const t = place(s, 'tennis', 0, '6,2'), j = place(s, 'jogger', 0, '6,1');
  const e = place(s, 'jogger', 1, '1,4');
  s.players[0].notes = { rng: 2, turn: 0, done: [], seen: { [e.id]: { type: 'jogger', owner: 1, at: '1,4', motivation: 6, rank: 0 } } };
  const dests = {};
  let x = s;
  for (let i = 0; i < 2; i++) { const r = step(x); if (r.action.type === 'move') dests[r.action.unitId] = r.action.path.at(-1); x = r.s; }
  assert.ok(distance(dests[t.id], '1,4') < distance('6,2', '1,4'), 'tennis toward the enemy');
  assert.ok(distance(dests[j.id], '14,1') < distance('6,1', '14,1'), `jogger toward unexplored land, went ${dests[j.id]}`);
});

// two islands: 0..2 and 10..12 on row 1, park on the far one, sea between (shallow at the shores)
const islands = level => {
  const s = ai(gameFrom(['WWWWWWWWWWWWW', 'GGGUWWWWWUGGG', 'WWWWWWWWWWWWW'], { buildings: { '11,1': 'park' } }), level, 5);
  exploreAll(s, 0);
  return s;
};
const toTurnOf = (s, pid) => { let t = s; do t = apply(t, { type: 'endTurn' }).state; while (t.current !== pid); return t; };

test('stranded unit boards an adjacent carrier', () => {
  const s = islands('club');
  place(s, 'tennis', 0, '2,1');
  const c = place(s, 'lifeguard', 0, '3,1');
  place(s, 'jogger', 1, '12,1');
  const { action } = nextAction(s, 0);
  assert.deepEqual([action.type, action.carrierId], ['board', c.id]);
});

test('loaded carrier waits a turn before unloading', () => {
  let s = islands('club');
  const t = place(s, 'tennis', 0, '2,1'), c = place(s, 'lifeguard', 0, '3,1');
  place(s, 'jogger', 1, '12,1');
  s = apply(s, { type: 'board', unitId: t.id, carrierId: c.id }).state;
  for (let i = 0; i < 20; i++) {
    const r = step(s);
    assert.notEqual(r.action.type, 'unload');
    if (r.action.type === 'endTurn') break;
    s = r.s;
  }
  s.units[c.id].at = '9,1';
  s = toTurnOf(s, 0);
  const { action } = nextAction(s, 0);
  assert.equal(action.type, 'unload');
  assert.equal(action.unitId, c.id);
  assert.equal(action.to, '10,1');
});

test('stuck unit without carrier just stays', () => {
  let s = islands('club');
  place(s, 'tennis', 0, '2,1');
  place(s, 'swimmer', 0, '1,1');
  place(s, 'jogger', 1, '12,1');
  for (let i = 0; i < 10; i++) {
    const r = step(s);
    assert.notEqual(r.action.type, 'board');
    if (r.action.type === 'endTurn') return;
    s = r.s;
  }
  assert.fail('no endTurn within 10 steps');
});

test('every bundled map: all levels play rounds', () => {
  const levels = Object.keys(AI_LEVELS);
  for (const e of JSON.parse(readFileSync('maps/index.json', 'utf8'))) {
    const id = e.file.replace('.json', ''), n = Math.min(4, loadMap(id).starts.length);
    let s = mapGame(id, Array.from({ length: n }, (_, i) => levels[i % 4]));
    while (s.round <= 8 && s.winner === null) s = playTurn(s, s.current);
  }
});

test('loaded carrier ferries instead of whistling', () => {
  let s = islands('national');
  const t = place(s, 'tennis', 0, '2,1'), c = place(s, 'lifeguard', 0, '3,1');
  place(s, 'swimmer', 1, '5,1');                       // enemy in whistle range
  place(s, 'jogger', 1, '12,1');
  s = apply(s, { type: 'board', unitId: t.id, carrierId: c.id }).state;
  const { action } = nextAction(s, 0);
  assert.equal(action.unitId, c.id);
  assert.equal(action.type, 'move');
});
