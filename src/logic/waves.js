// Waves goal: rivals walk a path across the map in waves; every one that gets to the exit costs a trophy.
// They belong to an extra player ("Wellen", wave: true) that createGame appends. Pure logic, no DOM.
import { RULES } from '../config.js';
import { spawnUnit, freeTilesNear } from './game.js';
import { maxMotivation } from './vision.js';

export const wavePlayer = state => state.players.findIndex(p => p.wave);

export const livesOf = goal => goal.lives ?? RULES.waveLives;

// 0 = lost; with 3 lives: 0 through -> 3 stars, 1 -> 2, 2 -> 1. Other lives: 1 life left = 1 star, else 2.
export const starsForLeaks = (lives, leaks) => leaks >= lives ? 0 : leaks === 0 ? 3 : lives - leaks === 1 ? 1 : 2;

// Spawn every wave that is due (goalStart + after <= round), in order. Called at the end of the wave player's turn:
// the new units only act in its next turn, so the human sees them first.
export function spawnDue(state, events) {
  const L = state.level, pid = wavePlayer(state);
  if (L?.goal?.type !== 'waves' || pid < 0) return;
  const { path, waves } = L.goal;
  while (L.wavesSpawned < waves.length && L.goalStart + waves[L.wavesSpawned].after <= state.round) {
    const w = waves[L.wavesSpawned++], tiles = freeTilesNear(state, path[0], w.units.length);
    w.units.forEach((type, i) => {
      if (!tiles[i]) return;   // ponytail: no room at the start -> that unit is skipped; maps have space
      const u = spawnUnit(state, type, pid, tiles[i]);
      if (w.rank) { u.rank = w.rank; u.motivation = maxMotivation(u); }
      Object.assign(u, { wave: true, pathIndex: 1 });
    });
    events.push({ type: 'waveStarted', wave: L.wavesSpawned });
  }
}

// The unit reached the exit: it leaves the map and costs a trophy.
export function waveThrough(state, unit, events) {
  delete state.units[unit.id];
  state.level.leaks++;
  events.push({ type: 'waveThrough', unitId: unit.id });
}

export const wavesDone = state => {
  const L = state.level, pid = wavePlayer(state);
  return L.wavesSpawned >= L.goal.waves.length && !Object.values(state.units).some(u => u.owner === pid);
};
