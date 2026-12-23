// Level goals: win/loss checks after every action. Table-driven; new goal types extend GOALS.
import { cargoOf } from './transport.js';
import { RULES } from '../config.js';
import { wavesDone, livesOf, starsForLeaks } from './waves.js';

// 3 stars up to stars[0], 2 up to stars[1], else 1; no thresholds = always 3.
export const starsFor = (level, round) => !level.stars || round <= level.stars[0] ? 3 : round <= level.stars[1] ? 2 : 1;

const owns = (state, tiles, who) => tiles.every(k => state.facilities[k]?.owner === who);

// won(state, ctx) -> bool; lost(state, ctx) -> reason | null. ctx = { human, goal, escort, at } (at: unit id -> tile, cargo included)
export const GOALS = {
  retire: {
    won: (s, c) => s.players.every((p, i) => i === c.human || p.wave || !p.alive),
    // opponent gives up when the human clearly dominates facilities and units
    concede: (s, c) => {
      const fac = Object.values(s.facilities), units = Object.values(s.units).flatMap(u => [u, ...cargoOf(u)]).filter(u => !s.players[u.owner].wave);
      return (!fac.length || fac.filter(f => f.owner === c.human).length / fac.length > RULES.concede.facilities) &&
        units.filter(u => u.owner === c.human).length / units.length > RULES.concede.units;
    },
  },
  reach: {
    won: (s, c) => c.escort.length > 0 && c.escort.every(id => c.goal.tiles.includes(c.at[id])),
    lost: (s, c) => c.escort.some(id => !(id in c.at)) ? 'lostUnit' : null,
  },
  takeOver: { won: (s, c) => owns(s, c.goal.tiles, c.human) },
  hold: {
    won: (s, c) => s.round > c.goal.until && owns(s, c.goal.tiles, c.human),
    lost: (s, c) => owns(s, c.goal.tiles, c.human) ? null : 'lostFacility',
  },
  waves: { won: s => wavesDone(s), lost: (s, c) => s.level.leaks >= livesOf(c.goal) ? 'waves' : null },
};

// Make goals[index] the active goal: escort, hold deadline, wave counters are fixed now.
export function activateGoal(state, index) {
  const L = state.level, g = L.goals[index];
  Object.assign(L, { goalIndex: index, goalStart: state.round, goal: g });
  const mine = Object.values(state.units).filter(u => u.owner === L.human).flatMap(u => [u, ...cargoOf(u)]);
  L.escort = g.type !== 'reach' ? [] : (g.who === 'torch' ? mine.filter(u => u.type === 'torchbearer') : mine).map(u => u.id);
  if (g.type === 'hold' && g.for) g.until = state.round + g.for;
  if (g.type === 'waves') { L.leaks = 0; L.wavesSpawned = 0; }
}

// round (optional): the round the action was played in, for the stars (endTurn may already have advanced state.round)
export function checkLevel(state, events, round = state.round) {
  const L = state.level;
  if (!L?.goal || state.result) return;
  // merged / promoted escort units live on under the partner's id
  for (const e of events) if (e.type === 'merged' || e.type === 'promoted') L.escort = L.escort.map(id => id === e.unitId ? e.intoId : id);
  L.escort = [...new Set(L.escort)];
  const at = {};
  for (const u of Object.values(state.units)) { at[u.id] = u.at; for (const c of cargoOf(u)) at[c.id] = u.at; }
  const ctx = { human: L.human, goal: L.goal, escort: L.escort, at }, g = GOALS[L.goal.type];
  const lose = reason => { state.result = { won: false, reason }; events.push({ type: 'levelLost', reason }); };
  if (!state.players[L.human].alive) return lose('out');
  const reason = g.lost?.(state, ctx);
  if (reason) return lose(reason);
  const conceded = !g.won(state, ctx) && g.concede?.(state, ctx);
  if (conceded || g.won(state, ctx)) {
    if (L.goalIndex < L.goals.length - 1) {   // sequence: next goal; the new goal may already hold
      events.push({ type: 'goalReached', index: L.goalIndex });
      activateGoal(state, L.goalIndex + 1);
      return checkLevel(state, events, round);
    }
    const stars = L.goal.type === 'hold' ? 3 : L.goal.type === 'waves' ? starsForLeaks(livesOf(L.goal), L.leaks) : starsFor(L, round), reason = conceded ? 'concede' : undefined;
    state.result = { won: true, stars, ...(reason && { reason }) }; events.push({ type: 'levelWon', stars, ...(reason && { reason }) });
  } else if (L.rounds && state.round > L.rounds) lose('rounds');
}

const GOAL_TEXT = {
  retire: () => 'Alle anderen sollen aufgeben',
  reach: g => g.who === 'torch' ? 'Fackel zur Fahne' : 'Alle zur Fahne',
  takeOver: () => 'Sportstätte übernehmen',
  hold: g => `Sportstätte halten bis Runde ${g.until}`,
  waves: () => 'Halte die Gegner auf',
};
export const goalText = g => g.text ?? GOAL_TEXT[g.type](g);

// 🌊 Welle k/m · nächste in r Runden (or Letzte Welle) · 🏆 per remaining life. Rounds until the wave shows up: it spawns at the end of round goalStart+after.
const waveLine = (level, round) => {
  const g = level.goal, m = g.waves.length, spawned = level.wavesSpawned ?? 0, leaks = level.leaks ?? 0;
  const r = spawned < m ? level.goalStart + g.waves[spawned].after - round + 1 : 0, runden = `${r} ${r === 1 ? 'Runde' : 'Runden'}`;
  const part = spawned >= m ? 'Letzte Welle' : spawned === 0 ? `Welle 1/${m} · kommt in ${runden}` : `Welle ${spawned}/${m} · nächste in ${runden}`;
  return `${part} · ${'🏆'.repeat(Math.max(0, livesOf(g) - leaks))}`;
};
// HUD / intro line; level is the runtime level or state.level
export const goalLine = (level, round) => {
  const g = level.goal, n = level.goals?.length ?? 1, prefix = n > 1 ? `Ziel ${(level.goalIndex ?? 0) + 1}/${n}: ` : '';
  return `${g.type === 'waves' ? '🌊' : '🏁'} ${prefix}${g.type === 'waves' ? waveLine(level, round) : goalText(g)}` + (level.rounds ? ` · Runde ${round}/${level.rounds}` : '');
};
