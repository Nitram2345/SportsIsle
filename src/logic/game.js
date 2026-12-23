// Game state and the single entry point for changes: apply(state, action).
import { UNITS, BUILDINGS, SKINS, TERRAIN, RULES, RANKS, PLAYER_COLORS } from '../config.js';
import { distance, neighbors } from './hex.js';
import { random } from './rng.js';
import { effective, updateMemory, bonus, maxMotivation } from './vision.js';
import { doMove, moveCost } from './movement.js';
import { doPlay, doHeal } from './play.js';
import { doTackle } from './tackle.js';
import { doFollow } from './follow.js';
import { doBoard, doUnload, cargoOf } from './transport.js';
import { doMerge, doPromote } from './merge.js';
import { checkLevel, activateGoal } from './goals.js';
import { spawnDue, waveMoved } from './waves.js';

const pick = (state, list) => list[Math.floor(random(state) * list.length)];

export function spawnUnit(state, type, owner, at) {
  const id = 'u' + state.nextId++;
  const skin = {
    variant: pick(state, SKINS.variants),
    tone: Math.floor(random(state) * SKINS.tones.length),
    hair: Math.floor(random(state) * SKINS.hairPerVariant),
  };
  const unit = { id, type, owner, at, rank: 0, motivation: UNITS[type].motivation, movesLeft: UNITS[type].move, hasMoved: false, hasPlayed: false, skin, buffs: [], building: null };
  state.units[id] = unit;
  return unit;
}

// level (optional): runtime level from loadLevel (goal game) or { units, maxRank } (multiplayer rules only).
export function createGame(map, players, { seed, startSlots, level = null }) {
  // only what would corrupt the state; full playability check is validateMap (UI)
  for (const slot of startSlots) for (const k of map.starts[slot].facilities)
    if (!BUILDINGS[map.tiles[k]?.building]?.takeable) throw new Error(`Startpunkt ${slot + 1}: Feld ${k} ist keine Sportstätte.`);
  const goals = level?.goals ?? (level?.goal && [level.goal]);
  // a waves goal brings its own player, always last: never takes over, is never eliminated
  if (goals?.some(g => g.type === 'waves')) players = [...players, { name: 'Wellen', ai: 'wave', wave: true, color: PLAYER_COLORS.find(c => !players.some(p => p.color === c)) }];
  const { width, height } = map.meta;
  const state = {
    version: 4, rng: seed | 0, mapId: map.meta.id, width, height,
    tiles: structuredClone(map.tiles),
    players: players.map(p => ({ name: p.name, color: p.color, alive: true, ai: p.ai ?? null, ...(p.wave && { wave: true }) })),
    current: 0, round: 1, winner: null,
    units: {}, nextId: 1, facilities: {},
    explored: players.map(p => p.wave ? Object.fromEntries(Object.keys(map.tiles).map(k => [k, true])) : {}), lastSeen: players.map(() => ({})),
  };
  for (const [k, t] of Object.entries(state.tiles))
    if (BUILDINGS[t.building]?.takeable) state.facilities[k] = { type: t.building, owner: null, producing: null, progress: 0, needed: 0 };
  startSlots.forEach((slot, pid) => {
    const s = map.starts[slot];
    for (const k of s.facilities) state.facilities[k].owner = pid;
    const free = freeTilesNear(state, s.at, s.units.length);
    s.units.forEach((type, i) => { if (free[i]) spawnUnit(state, type, pid, free[i]); });
  });
  if (goals) {
    const human = startSlots.indexOf(level.slots.indexOf(null));
    state.level = { key: level.key, title: level.title, intro: level.intro, goals: structuredClone(goals), goalIndex: 0, goalStart: 1, rounds: level.rounds, stars: level.stars, units: level.units, maxRank: level.maxRank, hideFlags: !!level.hideFlags, human, escort: [] };
    activateGoal(state, 0);
  } else if (level) state.level = { units: level.units ?? null, maxRank: level.maxRank ?? 3 };
  startTurn(state, 0, []);
  return state;
}

// Passable, unoccupied tiles ordered by distance from `at` (start point first).
export function freeTilesNear(state, at, n) {
  const occupied = new Set(Object.values(state.units).map(u => u.at));
  return Object.keys(state.tiles)
    .filter(k => !occupied.has(k) && isPassable(state, k))
    .sort((a, b) => distance(at, a) - distance(at, b) || a.localeCompare(b))
    .slice(0, n);
}

// unit (optional): a swimmer may also stand on water
export const isPassable = (state, k, unit = null) => !!state.tiles[k] && isFinite(moveCost(state.tiles[k], unit));

// ponytail: greedy, not optimal; fine for <=16 starts
export function suggestStarts(map, n, seed) {
  const holder = { rng: seed | 0 }, at = i => map.starts[i].at;
  const chosen = [Math.floor(random(holder) * map.starts.length)];
  while (chosen.length < n) {
    let best = -1, bestD = -1;
    map.starts.forEach((_, i) => {
      if (chosen.includes(i)) return;
      const d = Math.min(...chosen.map(j => distance(at(i), at(j))));
      if (d > bestD) { best = i; bestD = d; }
    });
    chosen.push(best);
  }
  return chosen;
}

export function startTurn(state, pid, events) {
  // wave units pushed or spawned onto their next waypoint (or the exit) count it as walked
  if (state.players[pid].wave) for (const u of Object.values(state.units)) if (u.owner === pid && u.wave) waveMoved(state, u, [u.at], events);
  for (const [at, f] of Object.entries(state.facilities)) if (f.owner === pid) tickProduction(state, at, f, events);
  for (const u of Object.values(state.units)) if (u.owner === pid) {
    const move = effective(u, 'move');
    // dazed (hit since last turn) -> this turn: half move, no play
    u.dazedNow = !!u.dazed; u.dazed = false;
    u.movesLeft = u.dazedNow ? Math.floor(move / 2) : move;
    u.hasMoved = false; u.hasPlayed = false; u.retreatTo = null; u.playsUsed = 0; u.treated = [];
    for (const c of cargoOf(u)) { c.justBoarded = false; c.dazed = false; }
    // freshly merged canoe: the whole next own turn it cannot act
    if (u.locked) { u.locked = 0; lockForRoad(u); u.mergeLock = true; } else u.mergeLock = false;
    if (u.building) {
      // road work: one turn of progress; finished -> road on the tile, unit free again
      u.building.left--;
      if (u.building.left <= 0) {
        state.tiles[u.building.at].road = true;
        events.push({ type: 'roadBuilt', unitId: u.id, at: u.building.at });
        u.building = null;
      } else lockForRoad(u);
    }
  }
  updateMemory(state, pid);
}

// Road build time for this jogger on this tile (rank: National -1 on hills/dunes/mountains, Profi -1 everywhere; min 1).
export function roadTurns(unit, tile) {
  const t = TERRAIN[tile.terrain];
  if (!t.roadTurns) return null;
  return Math.max(1, t.roadTurns + (t.height > 0 ? bonus(unit, 'roadHills') : 0) + bonus(unit, 'roadAll'));
}

const lockForRoad = u => { u.movesLeft = 0; u.hasMoved = true; u.hasPlayed = true; };

function doBuildRoad(state, unit) {
  if (unit.owner !== state.current) throw new Error('Diese Einheit gehört nicht dir.');
  if (!UNITS[unit.type].roadBuild) throw new Error('Nur der Jogger kann Wege anlegen.');
  if (unit.hasMoved || unit.hasPlayed || unit.playsUsed || unit.building) throw new Error('Einen Weg anlegen geht nur zu Beginn des Zuges.');
  const tile = state.tiles[unit.at], turns = roadTurns(unit, tile);
  if (!turns) throw new Error('Hier kann kein Weg angelegt werden.');
  if (tile.road || tile.building) throw new Error('Hier gibt es schon einen Weg.');
  unit.building = { at: unit.at, left: turns };
  lockForRoad(unit);
}

function doCancelRoad(state, unit) {
  if (unit.owner !== state.current) throw new Error('Diese Einheit gehört nicht dir.');
  if (!unit.building) throw new Error('Hier wird kein Weg gebaut.');
  unit.building = null;   // progress lost; free again from next turn
}

// carried units count too
const countUnits = (state, pid) => Object.values(state.units).reduce((n, u) => n + (u.owner === pid ? 1 + cargoOf(u).length : 0), 0);

// Units worth 2^k base units take 2^k times as long: rank r -> x2^r, a canoe of n paddlers -> xn.
// The slowdown for many units simply comes on top.
const worth = (unitType, rank) => UNITS[unitType].paddlers ?? 2 ** rank;
export function productionTime(state, pid, unitType, rank = 0) {
  const n = countUnits(state, pid);
  if (n >= RULES.unitCap) return null;
  const extra = n < RULES.slowdownFrom ? 0 : Math.floor((n - RULES.slowdownFrom) / RULES.slowdownStep) + 1;
  const base = UNITS[unitType].paddlers ? UNITS.canoe1.build : UNITS[unitType].build;
  return base * worth(unitType, rank) + extra;
}

// state.unlocked[pid][type] = highest rank this player has reached by merging manually
// (true in old saves = 1); canoes: unlocked[pid][canoeN] = true after the first manual merge.
const unlockedRank = (state, pid, type) => { const v = state.unlocked?.[pid]?.[type]; return v === true ? 1 : v ?? 0; };
export const canProduceRank = (state, pid, unitType, rank = 0) =>
  (!state.level?.units || state.level.units.includes(unitType)) && rank <= (state.level?.maxRank ?? 3) &&
  (rank === 0 ? (!UNITS[unitType]?.paddlers || UNITS[unitType].paddlers === 1 || !!state.unlocked?.[pid]?.[unitType])
    : !!UNITS[unitType]?.ranked && rank <= unlockedRank(state, pid, unitType));

// What a facility can build for this player right now: [{ unitType, rank, time }].
export function productionOptions(state, pid, at) {
  const out = [];
  for (const type of BUILDINGS[state.facilities[at].type].produces) {
    if (UNITS[type].mergeInto || UNITS[type].paddlers) {
      // canoe yard: every unlocked size
      for (let t = type; t; t = UNITS[t].mergeInto) if (canProduceRank(state, pid, t)) out.push({ unitType: t, rank: 0, time: productionTime(state, pid, t) });
    } else for (let r = 0; r < RANKS.length; r++) if (canProduceRank(state, pid, type, r)) out.push({ unitType: type, rank: r, time: productionTime(state, pid, type, r) });
  }
  return out;
}

function tickProduction(state, at, f, events) {
  if (!f.producing) return;
  if (!f.needed) { f.needed = productionTime(state, f.owner, f.producing, f.rank ?? 0); if (f.needed === null) { f.needed = 0; return; } }
  if (countUnits(state, f.owner) >= RULES.unitCap) return;
  if (f.progress < f.needed) f.progress++;
  if (f.progress < f.needed) return;
  const occupied = new Set(Object.values(state.units).map(u => u.at));
  const spot = [at, ...neighbors(at, state.width, state.height)].find(k => !occupied.has(k) && isPassable(state, k, { type: f.producing }));
  if (!spot) return;  // wait, progress stays
  const u = spawnUnit(state, f.producing, f.owner, spot);
  if (f.rank) { u.rank = f.rank; u.motivation = maxMotivation(u); }   // produced Club unit: full motivation, no training lock
  events.push({ type: 'produced', unitId: u.id, at: spot });
  f.progress = 0;
  f.needed = productionTime(state, f.owner, f.producing, f.rank ?? 0) ?? 0;
}

function takeOver(state, at, pid, events) {
  const f = state.facilities[at];
  if (!f || f.owner === pid || state.players[pid].wave) return;   // wave units never take over
  Object.assign(f, { owner: pid, producing: null, progress: 0, needed: 0, rank: 0, paused: false });
  events.push({ type: 'takenOver', at, player: pid });
  updateMemory(state, pid);
}

function doProduce(state, at, unitType, rank = 0) {
  const f = state.facilities[at];
  if (!f || f.owner !== state.current) throw new Error('Das ist nicht deine Sportstätte.');
  if (unitType === null) { Object.assign(f, { producing: null, progress: 0, needed: 0, rank: 0 }); return; }
  const fam = t => { for (const p of BUILDINGS[f.type].produces) for (let x = p; x; x = UNITS[x].mergeInto) if (x === t) return true; return false; };
  if (!fam(unitType)) throw new Error('Diese Sportstätte stellt das nicht her.');
  if (!productionOptions(state, f.owner, at).some(o => o.unitType === unitType && o.rank === rank)) throw new Error('Diese Stufe ist noch nicht freigeschaltet.');
  if (f.producing === unitType && (f.rank ?? 0) === rank) return;
  Object.assign(f, { producing: unitType, rank, progress: 0, needed: productionTime(state, f.owner, unitType, rank) ?? 0, paused: false });
}

// Deliberately idle (e.g. near the unit cap): stops production, not counted by 'Nächste'.
function doPause(state, at) {
  const f = state.facilities[at];
  if (!f || f.owner !== state.current) throw new Error('Das ist nicht deine Sportstätte.');
  Object.assign(f, { producing: null, progress: 0, needed: 0, rank: 0, paused: true });
}

function endTurn(state, events) {
  const pid = state.current;
  for (const u of Object.values(state.units)) if (u.owner === pid) {
    takeOver(state, u.at, pid, events);
    u.dazedNow = false;  // the dazed turn is over; a hit taken this turn stays pending in u.dazed
    for (const b of u.buffs) if (b.fresh) b.fresh = false; else b.turns--;
    u.buffs = u.buffs.filter(b => b.turns > 0);
  }
  if (state.players[pid].wave) spawnDue(state, events);
  checkElimination(state, events);
  if (state.winner !== null || !state.players.some(p => p.alive)) return;
  let next = pid;
  do {
    next = (next + 1) % state.players.length;
    if (next === 0) state.round++;
  } while (!state.players[next].alive);
  state.current = next;
  startTurn(state, next, events);
}

const getUnit = (s, id) => s.units[id] ?? (() => { throw new Error('Einheit nicht gefunden.'); })();

export function apply(state, action) {
  if (state.winner !== null || state.result) throw new Error('Das Spiel ist vorbei.');
  const s = structuredClone(state), events = [], round = state.round;
  // a follow-up offer is good for the very next action only
  const follow = s.follow; s.follow = null;
  switch (action?.type) {
    case 'move': {
      const u = getUnit(s, action.unitId);
      doMove(s, u, action.path, events);
      takeOver(s, u.at, u.owner, events);
      if (u.wave) waveMoved(s, u, action.path, events);
      break;
    }
    case 'produce': doProduce(s, action.at, action.unitType, action.rank ?? 0); break;
    case 'pause': doPause(s, action.at); break;
    case 'endTurn': endTurn(s, events); break;
    case 'notes': {
      // computer player's private notes; not a game move, so a follow offer stays open
      if (!s.players[action.pid]?.ai) throw new Error('Nur Computer-Spieler haben Notizen.');
      s.players[action.pid].notes = action.notes;
      s.follow = follow;
      break;
    }
    case 'follow': {
      const u = getUnit(s, action.unitId);
      doFollow(s, u, action.to, follow, events);
      takeOver(s, u.at, u.owner, events);
      break;
    }
    case 'play': doPlay(s, getUnit(s, action.unitId), action.targetId, events); break;
    case 'heal': doHeal(s, getUnit(s, action.unitId), action.targetId, events); break;
    case 'buildRoad': doBuildRoad(s, getUnit(s, action.unitId)); break;
    case 'cancelRoad': doCancelRoad(s, getUnit(s, action.unitId)); break;
    case 'board': doBoard(s, getUnit(s, action.unitId), action.carrierId, events); break;
    case 'merge': doMerge(s, getUnit(s, action.unitId), action.withId, events); break;
    case 'promote': doPromote(s, getUnit(s, action.unitId), action.withId, events); break;
    case 'unload': {
      const c = getUnit(s, action.unitId);
      doUnload(s, c, action.to, events);
      takeOver(s, action.to, c.owner, events);
      break;
    }
    case 'tackle': {
      const u = getUnit(s, action.unitId);
      doTackle(s, u, action.path, events);
      if (s.units[u.id]) takeOver(s, u.at, u.owner, events);
      break;
    }
    default: throw new Error(`Unbekannte Aktion: ${action?.type}`);
  }
  checkElimination(s, events);
  checkLevel(s, events, round);
  return { state: s, events };
}

export function checkElimination(state, events) {
  state.players.forEach((p, pid) => {
    if (!p.alive || p.wave) return;
    const hasUnit = Object.values(state.units).some(u => u.owner === pid);
    const hasFacility = Object.values(state.facilities).some(f => f.owner === pid);
    if (!hasUnit && !hasFacility) { p.alive = false; events.push({ type: 'eliminated', player: pid }); }
  });
  const alive = state.players.map((p, i) => p.alive && !p.wave ? i : -1).filter(i => i >= 0);
  if (alive.length === 1 && state.winner === null && (!state.level?.goal || state.level.goal.type === 'retire' && state.level.goalIndex === state.level.goals.length - 1)) { state.winner = alive[0]; events.push({ type: 'won', player: alive[0] }); }
}

// Own units of the current player that have neither moved nor played yet ("next unit").
export const idleUnits = state => Object.values(state.units)
  .filter(u => u.owner === state.current && !u.hasMoved && !u.hasPlayed && !u.playsUsed)
  .map(u => u.id);

// Own facilities of the current player that could produce something but are idle.
export const idleFacilities = state => Object.entries(state.facilities)
  .filter(([, f]) => f.owner === state.current && !f.producing && !f.paused && BUILDINGS[f.type].produces.length)
  .map(([k]) => k);
