// Computer player: rule-based, sees only its own fog (see AI_LEVELS for what each level knows).
// Pure: answers "what next?" one action at a time; the caller applies it through apply().
import { AI_LEVELS, UNITS, TERRAIN } from '../config.js';
import { visibleTiles, effective, maxMotivation } from './vision.js';
import { random } from './rng.js';
import { distance, hexesInRange, neighbors } from './hex.js';
import { apply, productionOptions, idleFacilities } from './game.js';
import { reachable, moveCost } from './movement.js';
import { playTargets, fright, hitChance, healTargets } from './play.js';
import { tackleTargets } from './tackle.js';
import { boardTargets, unloadTargets, cargoOf, seats } from './transport.js';
import { mergeTargets, promoteTargets } from './merge.js';

const levelOf = (state, pid) => AI_LEVELS[state.players[pid].ai] ?? AI_LEVELS.amateur;

// Fresh notes for the player's current turn: own dice, units handled this turn, rivals seen.
export function observe(state, pid, tiles = visibleTiles(state, pid)) {
  const old = state.players[pid].notes ?? {};
  const turn = state.round * 100 + pid;
  const rng = old.rng ?? ((state.rng ^ (pid + 1) * 0x9E3779B1) | 0);
  const seen = levelOf(state, pid).memory ? { ...old.seen } : {};
  for (const [id, e] of Object.entries(seen))
    if (tiles.has(e.at) && state.units[id]?.at !== e.at) delete seen[id];
  for (const u of Object.values(state.units))
    if (u.owner !== pid && tiles.has(u.at) && !state.players[u.owner].wave) seen[u.id] = { type: u.type, owner: u.owner, at: u.at, motivation: u.motivation, rank: u.rank ?? 0 };
  return { rng, turn, done: old.turn === turn ? [...(old.done ?? [])] : [], seen };
}

export const knownTile = (state, pid, k) => levelOf(state, pid).mapKnown || !!state.explored[pid][k];

// Visible rivals (live unit data) plus remembered ones (last seen data).
export function knownRivals(state, pid, notes, tiles = visibleTiles(state, pid)) {
  return Object.entries(notes.seen).map(([id, e]) => {
    const visible = tiles.has(e.at) && state.units[id]?.at === e.at;
    return { id, ...(visible ? state.units[id] : { buffs: [], ...e }), visible };
  });
}

const RISK = 6;   // tile score lost for a tile where the unit could be knocked out (times AI_LEVELS danger)
const fights = u => UNITS[u.type].range > 0 && UNITS[u.type].power > 0;
const unitNo = id => Number(id.slice(1));

// Everything one call needs about the board, computed once.
function context(state, pid, notes) {
  const level = levelOf(state, pid), tiles = visibleTiles(state, pid);
  const rivals = knownRivals(state, pid, notes, tiles);
  const owner = k => tiles.has(k) ? state.facilities[k].owner : state.lastSeen[pid][k] ?? null;
  const targets = Object.keys(state.facilities).filter(k => knownTile(state, pid, k) && owner(k) !== pid);
  const takeable = new Set(targets);
  const threatMemo = {};
  // power values of known rivals that could reach and hit k next turn
  const actors = k => threatMemo[k] ??= rivals.filter(e => fights(e)
    && distance(e.at, k) <= UNITS[e.type].move + UNITS[e.type].range).map(e => effective(e, 'power'));
  // share of u's motivation those actors could take on k (0..1)
  // only where we are outnumbered: own fighters around k that could strike back
  const backup = k => own.filter(o => fights(o) && distance(o.at, k) <= UNITS[o.type].move + UNITS[o.type].range).length;
  const threat = (u, k) => { const a = actors(k); if (a.length < backup(k)) return 0; return Math.min(1, a.reduce((sum, power) => sum + Math.max(1, power - effective(u, 'calm')), 0) / u.motivation); };
  const own = Object.values(state.units).filter(u => u.owner === pid);
  const fields = {}, hits = {};
  const targetsOf = id => hits[id] ??= playTargets(state, id).filter(t => !state.players[state.units[t].owner].wave);   // wave units are not this player's business   // fog check is costly: once per unit and call
  // scouts look for land and facilities, not for fights
  const field = type => fields[type] ??= goalField(state, pid, type, [...targets, ...(fights({ type }) && !UNITS[type].scout ? rivals.filter(fights).map(e => e.at) : [])]);
  return { state, pid, notes, level, tiles, rivals, targets, takeable, threat, field, own, targetsOf };
}

const SCOUT = 6;     // an unexplored tile counts as a goal this far away for scouts (known goals nearby win)
const EXPLORE = 20;  // ... and this far for all other units: they explore only with nothing known nearby
const FAR = 1000;    // no goal reachable

// Move cost from every known tile to the nearest goal for this unit type, over known passable
// terrain (units ignored); unexplored tiles are goals too (scouting), never routes.
function goalField(state, pid, type, goals, explore = true) {
  const unit = { type }, dist = {}, buckets = [];
  const push = (k, d) => { if (d < (dist[k] ?? Infinity)) { dist[k] = d; (buckets[d] ??= []).push(k); } };
  for (const k of goals) push(k, 0);
  const far = UNITS[type].scout ? SCOUT : EXPLORE;
  if (explore) for (const k of Object.keys(state.tiles)) if (!knownTile(state, pid, k)) push(k, far);
  for (let d = 0; d < buckets.length; d++) for (const k of buckets[d] ?? []) {
    if (dist[k] !== d) continue;
    const enter = d === 0 || !knownTile(state, pid, k) ? 1 : moveCost(state.tiles[k], unit);
    for (const n of neighbors(k, state.width, state.height))
      if (knownTile(state, pid, n) && isFinite(moveCost(state.tiles[n], unit))) push(n, d + enter);
  }
  return dist;
}

const nearest = (from, list) => list.reduce((best, k) => best === null || distance(from, k) < distance(from, best) ? k : best, null);

// How far k is from where the unit wants to go: a physio when hurt (careful levels),
// else rivals / facilities, else unexplored land.
// ---------- ferry ----------
// A land unit with no goal it can reach over known land waits for a carrier.
const carries = u => !!UNITS[u.type].carry;
const waiting = (c, u) => !carries(u) && !UNITS[u.type].swim && !UNITS[u.type].boat && c.field(u.type)[u.at] === undefined;
const waitingUnits = c => c.waitingMemo ??= c.own.filter(u => waiting(c, u));
// the passenger that may step off now (not the one that just boarded)
const passenger = u => cargoOf(u).find(x => !x.justBoarded) ?? cargoOf(u)[0];
// carrier with a passenger: toward any tile from which the passenger reaches a goal
function ferryField(c, carrier, type) {
  c.ferryMemo ??= {};
  return c.ferryMemo[carrier.type + '>' + type] ??= goalField(c.state, c.pid, carrier.type, Object.keys(c.field(type)), false);
}

function pullOf(c, u) {
  if (c.level.danger > 0 && u.motivation < maxMotivation(u) / 2) {
    const medic = nearest(u.at, c.own.filter(o => o.id !== u.id && UNITS[o.type].heal).map(o => o.at));
    if (medic) return k => distance(k, medic);
  }
  if (carries(u) && cargoOf(u).length) { const f = ferryField(c, u, passenger(u).type); return k => f[k] ?? FAR; }
  if (carries(u) && waitingUnits(c).length) {
    const w = nearest(u.at, waitingUnits(c).map(o => o.at));
    return k => distance(k, w);
  }
  if (waiting(c, u)) {
    const ferry = nearest(u.at, c.own.filter(o => carries(o) && cargoOf(o).length < seats(o)).map(o => o.at));
    return k => ferry ? distance(k, ferry) : FAR;
  }
  const f = c.field(u.type);
  return k => f[k] ?? FAR;
}

function tileScore(c, u, k, pull) {
  return (c.takeable.has(k) ? 10 : 0) - c.level.danger * RISK * c.threat(u, k) - pull(k);
}

const roll = c => random(c.notes);

// All candidate actions of one unit with scores (stay = 0 is implicit).
function candidates(c, u, moves = true) {
  const { state, level } = c, out = [];
  const fresh = !u.hasMoved && !u.hasPlayed;
  // a loaded carrier ferries; playing would end its move for the turn
  if ((fresh || (u.playsUsed && !u.hasPlayed)) && !(carries(u) && cargoOf(u).length)) {
    for (const id of c.targetsOf(u.id)) {
      const t = state.units[id], max = maxMotivation(t);
      let score;
      if (UNITS[u.type].whistle) {
        score = effective(t, 'power');
        if (level.coordinated && c.own.some(o => o.id !== u.id && !o.hasMoved && !o.hasPlayed && !c.notes.done.includes(o.id) && c.targetsOf(o.id).includes(id))) score += 3;
      } else {
        const scare = fright(state, u, t);
        score = scare * hitChance(u, t) + (scare >= t.motivation ? max : 0);
      }
      score += level.focus * (1 - t.motivation / max) * 5;
      out.push({ score, action: { type: 'play', unitId: u.id, targetId: id } });
    }
  }
  if (fresh) {
    for (const [id, path] of Object.entries(tackleTargets(state, u.id))) {
      const t = state.units[id], scare = fright(state, u, t), max = maxMotivation(t);
      out.push({ score: scare + (scare >= t.motivation ? max : 0) + level.focus * (1 - t.motivation / max) * 5, action: { type: 'tackle', unitId: u.id, path } });
    }
  }
  for (const id of healTargets(state, u.id)) {
    const t = state.units[id];
    out.push({ score: maxMotivation(t) - t.motivation + (t.dazed || t.dazedNow ? 3 : 0), action: { type: 'heal', unitId: u.id, targetId: id } });
  }
  if (!u.hasMoved && !u.hasPlayed && waiting(c, u))
    for (const carrierId of boardTargets(state, u.id)) out.push({ score: 8, action: { type: 'board', unitId: u.id, carrierId }, done: true });
  if (carries(u) && cargoOf(u).length) {
    const p = passenger(u), f = c.field(p.type);
    for (const to of unloadTargets(state, u.id))
      if (f[to] !== undefined) out.push({ score: Math.max(1, 20 - f[to]), action: { type: 'unload', unitId: u.id, to } });
  }
  const partners = [...mergeTargets(state, u.id).map(id => ['merge', id]), ...promoteTargets(state, u.id).map(id => ['promote', id])];
  if (partners.length && (level.mergeChance >= 1 || roll(c) < level.mergeChance))
    for (const [type, withId] of partners) out.push({ score: 4, action: { type, unitId: u.id, withId } });
  if (moves && !u.hasPlayed && !u.playsUsed) {
    const pull = pullOf(c, u), here = tileScore(c, u, u.at, pull);
    for (const [k, path] of Object.entries(reachable(state, u.id))) {
      const score = tileScore(c, u, k, pull) - here;
      if (score > 0) out.push({ score, action: { type: 'move', unitId: u.id, path }, done: true });
    }
  }
  return out;
}

// The unit's chosen candidate, or null (stays).
function choose(c, u) {
  const list = candidates(c, u);
  if (!list.length) return null;
  if (c.level.randomness && roll(c) < c.level.randomness) {
    const pick = Math.floor(roll(c) * (list.length + 1));   // +1: staying is a choice too
    return list[pick] ?? null;
  }
  return list.reduce((a, b) => b.score > a.score ? b : a);
}

function followStep(c) {
  const { state } = c, f = state.follow, u = f && state.units[f.unitId];
  if (!u || u.owner !== c.pid || !c.level.follow) return null;
  const pull = pullOf(c, u), here = tileScore(c, u, u.at, pull);
  let best = null, bestScore = here;
  for (const k of Object.keys(f.options)) {
    const sc = tileScore(c, u, k, pull);
    if (sc > bestScore) { best = k; bestScore = sc; }
  }
  return best && { type: 'follow', unitId: u.id, to: best };
}


// What an idle own facility should build (null: nothing possible right now).
function production(c, at) {
  const { state, pid, level } = c;
  const options = productionOptions(state, pid, at).filter(o => o.time !== null);
  if (!options.length) return null;
  if (level.production === 'random') return options[Math.floor(roll(c) * options.length)];
  const base = t => options.find(o => o.unitType === t && o.rank === 0)?.time ?? Infinity;
  if (level.production === 'cheap') return options.filter(o => o.rank === 0).reduce((a, b) => b.time < a.time ? b : a, options[0]);
  // counter: strongest value for the time, boats/swimmers by the water, a medic if none
  const near = hexesInRange(at, 4, state.width, state.height).filter(k => knownTile(state, pid, k));
  const wet = near.filter(k => TERRAIN[state.tiles[k].terrain].flags.includes('water')).length >= 0.3 * near.length && c.rivals.length + c.targets.length > 0;
  const medic = c.own.some(u => UNITS[u.type].heal);
  const ferryWanted = !c.own.some(carries) && waitingUnits(c).length > 0;
  const value = o => {
    const u = UNITS[o.unitType];
    return u.power * (u.hit?.[0] ?? 1) + u.motivation / 2 + u.range * 2 + (wet && (u.boat || u.swim) ? 4 : 0) + (u.heal && !medic ? 3 : 0) + (u.carry && ferryWanted ? 5 : 0) - o.time;
  };
  return options.filter(o => o.rank === 0 || o.time <= 2 * base(o.unitType)).reduce((a, b) => value(b) > value(a) ? b : a);
}
// Wave controller: play a human unit in reach (the weakest), else walk toward the next waypoint; stuck units wait.
function waveAction(state, pid, notes) {
  const path = state.level?.goal?.path, fields = {};
  const open = Object.values(state.units).filter(u => u.owner === pid && u.wave && !notes.done.includes(u.id)).sort((a, b) => unitNo(a.id) - unitNo(b.id));
  for (const u of open) {
    const fresh = !u.hasMoved && !u.hasPlayed || (u.playsUsed && !u.hasPlayed);
    const target = fresh && playTargets(state, u.id).sort((a, b) => state.units[a].motivation - state.units[b].motivation)[0];
    if (target) return { action: { type: 'play', unitId: u.id, targetId: target }, notes };
    notes.done.push(u.id);
    const goal = path?.[u.pathIndex];
    if (!goal || u.hasPlayed || u.playsUsed) continue;
    const f = fields[u.type + goal] ??= goalField(state, pid, u.type, [goal], false);
    let best = null;
    for (const [k, p] of Object.entries(reachable(state, u.id))) if (f[k] < (best ? best[0] : f[u.at] ?? Infinity)) best = [f[k], p];
    if (best) return { action: { type: 'move', unitId: u.id, path: best[1] }, notes };
  }
  return { action: { type: 'endTurn' }, notes };
}

// Next action for player pid (the current player) plus updated notes to store first.
export function nextAction(state, pid) {
  const notes = observe(state, pid);
  if (state.players[pid].wave) return waveAction(state, pid, notes);
  const c = context(state, pid, notes);
  const done = id => notes.done.push(id);
  const follow = followStep(c);
  if (follow) return { action: follow, notes };
  const open = c.own.filter(u => !notes.done.includes(u.id) && !u.building && !u.mergeLock)
    .sort((a, b) => unitNo(a.id) - unitNo(b.id));
  let pick = null;
  // coordinated: the best strike (play, daze, tackle, heal, merge) of all units first, then walk;
  // moves are scored one unit at a time, so a turn stays O(units) in path searches
  if (c.level.coordinated)
    for (const u of open) for (const x of candidates(c, u, false)) if (!pick || x.score > pick.score) pick = x;
  if (!pick) for (const u of open) {
    if (c.level.idleChance && roll(c) < c.level.idleChance) { done(u.id); continue; }
    const best = choose(c, u);
    if (best) { pick = best; break; }
    done(u.id);
  }
  if (pick) {
    if (pick.done || pick.action.type === 'merge' || pick.action.type === 'promote') done(pick.action.unitId);
    return { action: pick.action, notes };
  }
  // ponytail: no options (unit cap) -> facility just stays idle this turn instead of a 'pause'
  // that would stop it for good once units are free again
  for (const at of idleFacilities(state).filter(k => !notes.done.includes(k))) {
    const o = production(c, at);
    done(at);
    if (o) return { action: { type: 'produce', at, unitType: o.unitType, rank: o.rank }, notes };
  }
  return { action: { type: 'endTurn' }, notes };
}

// Whole computer turn (tests, and a fallback for the UI): until the turn passes or the game ends.
export function playTurn(state, pid, maxSteps = 300) {
  let s = state;
  for (let i = 0; i < maxSteps && s.current === pid && s.winner === null; i++) {
    const { action, notes } = nextAction(s, pid);
    s = apply(apply(s, { type: 'notes', pid, notes }).state, action).state;
  }
  return s.current === pid && s.winner === null ? apply(s, { type: 'endTurn' }).state : s;
}
