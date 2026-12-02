// Computer player: rule-based, sees only its own fog (see AI_LEVELS for what each level knows).
// Pure: answers "what next?" one action at a time; the caller applies it through apply().
import { AI_LEVELS } from '../config.js';
import { visibleTiles } from './vision.js';

const levelOf = (state, pid) => AI_LEVELS[state.players[pid].ai] ?? AI_LEVELS.amateur;

// Fresh notes for the player's current turn: own dice, units handled this turn, enemies seen.
export function observe(state, pid, tiles = visibleTiles(state, pid)) {
  const old = state.players[pid].notes ?? {};
  const turn = state.round * 100 + pid;
  const rng = old.rng ?? ((state.rng ^ (pid + 1) * 0x9E3779B1) | 0);
  const seen = levelOf(state, pid).memory ? { ...old.seen } : {};
  for (const [id, e] of Object.entries(seen))
    if (tiles.has(e.at) && state.units[id]?.at !== e.at) delete seen[id];
  for (const u of Object.values(state.units))
    if (u.owner !== pid && tiles.has(u.at)) seen[u.id] = { type: u.type, owner: u.owner, at: u.at, hp: u.hp, rank: u.rank ?? 0 };
  return { rng, turn, done: old.turn === turn ? [...(old.done ?? [])] : [], seen };
}

export const knownTile = (state, pid, k) => levelOf(state, pid).mapKnown || !!state.explored[pid][k];

// Visible enemies (live unit data) plus remembered ones (last seen data).
export function knownEnemies(state, pid, notes, tiles = visibleTiles(state, pid)) {
  return Object.entries(notes.seen).map(([id, e]) => {
    const visible = tiles.has(e.at) && state.units[id]?.at === e.at;
    return { id, ...(visible ? state.units[id] : e), visible };
  });
}
