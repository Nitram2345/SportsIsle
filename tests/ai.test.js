import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_LEVELS, PLAYER_COLORS } from '../src/config.js';
import { apply, createGame } from '../src/logic/game.js';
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
