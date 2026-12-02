import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_LEVELS, PLAYER_COLORS } from '../src/config.js';
import { apply, createGame } from '../src/logic/game.js';
import { observe, knownTile, knownEnemies } from '../src/logic/ai.js';
import { gameFrom, mapFrom, place } from './helpers.js';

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
