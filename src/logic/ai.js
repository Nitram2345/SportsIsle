// Computer player: rule-based, sees only its own fog (see AI_LEVELS for what each level knows).
// Pure: answers "what next?" one action at a time; the caller applies it through apply().
import { AI_LEVELS, UNITS, BUILDINGS } from '../config.js';
import { visibleTiles, effective, maxHp } from './vision.js';
import { random } from './rng.js';
import { distance } from './hex.js';
import { reachable } from './movement.js';
import { attackTargets, damage, hitChance, healTargets } from './combat.js';
import { ramTargets } from './ram.js';
import { mergeTargets, promoteTargets } from './merge.js';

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
    return { id, ...(visible ? state.units[id] : { buffs: [], ...e }), visible };
  });
}

const fights = u => UNITS[u.type].range > 0 && UNITS[u.type].atk > 0;
const unitNo = id => Number(id.slice(1));

// Everything one call needs about the board, computed once.
function context(state, pid, notes) {
  const level = levelOf(state, pid), tiles = visibleTiles(state, pid);
  const enemies = knownEnemies(state, pid, notes, tiles);
  const owner = k => tiles.has(k) ? state.facilities[k].owner : state.lastSeen[pid][k] ?? null;
  const targets = Object.keys(state.facilities).filter(k => knownTile(state, pid, k) && owner(k) !== pid);
  const capturable = new Set(targets);
  const threatMemo = {};
  // attack power of known enemies that could reach and hit k next turn
  const threat = k => threatMemo[k] ??= enemies.reduce((sum, e) => fights(e)
    && distance(e.at, k) <= UNITS[e.type].move + UNITS[e.type].range ? sum + effective(e, 'atk') : sum, 0);
  let unknown = null;   // tiles still to explore, computed only when needed
  const unexplored = () => unknown ??= Object.keys(state.tiles).filter(k => !knownTile(state, pid, k));
  const own = Object.values(state.units).filter(u => u.owner === pid);
  return { state, pid, notes, level, tiles, enemies, targets, capturable, threat, unexplored, own };
}

const nearest = (from, list) => list.reduce((best, k) => best === null || distance(from, k) < distance(from, best) ? k : best, null);

// Where the unit wants to go: a physio when hurt (careful levels), else enemies / facilities, else unexplored land.
function goalOf(c, u) {
  if (c.level.danger > 0 && u.hp < maxHp(u) / 2) {
    const medic = nearest(u.at, c.own.filter(o => o.id !== u.id && UNITS[o.type].heal).map(o => o.at));
    if (medic) return medic;
  }
  const list = [...c.targets, ...(fights(u) ? c.enemies.filter(fights).map(e => e.at) : [])];
  return nearest(u.at, list.length ? list : c.unexplored());
}

function tileScore(c, u, k, goal) {
  return (c.capturable.has(k) ? 10 : 0) - c.level.danger * c.threat(k) - (goal ? distance(k, goal) : 0);
}

const roll = c => random(c.notes);

// All candidate actions of one unit with scores (stay = 0 is implicit).
function candidates(c, u) {
  const { state, level } = c, out = [];
  const fresh = !u.hasMoved && !u.hasAttacked;
  if (fresh || (u.attacksUsed && !u.hasAttacked)) {
    for (const id of attackTargets(state, u.id)) {
      const t = state.units[id], max = maxHp(t);
      let score;
      if (UNITS[u.type].whistle) {
        score = effective(t, 'atk');
        if (level.coordinated && c.own.some(o => o.id !== u.id && !o.hasMoved && !o.hasAttacked && !c.notes.done.includes(o.id) && attackTargets(state, o.id).includes(id))) score += 3;
      } else {
        const dmg = damage(state, u, t);
        score = dmg * hitChance(u, t) + (dmg >= t.hp ? max : 0);
      }
      score += level.focus * (1 - t.hp / max) * 5;
      out.push({ score, action: { type: 'attack', unitId: u.id, targetId: id } });
    }
  }
  if (fresh) {
    for (const [id, path] of Object.entries(ramTargets(state, u.id))) {
      const t = state.units[id], dmg = damage(state, u, t), max = maxHp(t);
      out.push({ score: dmg + (dmg >= t.hp ? max : 0) + level.focus * (1 - t.hp / max) * 5, action: { type: 'ram', unitId: u.id, path } });
    }
  }
  for (const id of healTargets(state, u.id)) {
    const t = state.units[id];
    out.push({ score: maxHp(t) - t.hp + (t.dazed || t.dazedNow ? 3 : 0), action: { type: 'heal', unitId: u.id, targetId: id } });
  }
  const partners = [...mergeTargets(state, u.id).map(id => ['merge', id]), ...promoteTargets(state, u.id).map(id => ['promote', id])];
  if (partners.length && (level.mergeChance >= 1 || roll(c) < level.mergeChance))
    for (const [type, withId] of partners) out.push({ score: 4, action: { type, unitId: u.id, withId } });
  if (!u.hasAttacked && !u.attacksUsed) {
    const goal = goalOf(c, u), here = tileScore(c, u, u.at, goal);
    for (const [k, path] of Object.entries(reachable(state, u.id))) {
      const score = tileScore(c, u, k, goal) - here;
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
  const goal = goalOf(c, u), here = tileScore(c, u, u.at, goal);
  let best = null, bestScore = here;
  for (const k of Object.keys(f.options)) {
    const sc = tileScore(c, u, k, goal);
    if (sc > bestScore) { best = k; bestScore = sc; }
  }
  return best && { type: 'follow', unitId: u.id, to: best };
}

// Next action for player pid (the current player) plus updated notes to store first.
export function nextAction(state, pid) {
  const notes = observe(state, pid), c = context(state, pid, notes);
  const done = id => notes.done.push(id);
  const follow = followStep(c);
  if (follow) return { action: follow, notes };
  const open = c.own.filter(u => !notes.done.includes(u.id) && !u.building && !u.mergeLock)
    .sort((a, b) => unitNo(a.id) - unitNo(b.id));
  let pick = null;
  for (const u of open) {
    if (c.level.idleChance && roll(c) < c.level.idleChance) { done(u.id); continue; }
    const best = choose(c, u);
    if (!best) { done(u.id); continue; }
    if (!c.level.coordinated) { pick = best; break; }
    if (!pick || best.score > pick.score) pick = best;
  }
  if (pick) {
    if (pick.done || pick.action.type === 'merge' || pick.action.type === 'promote') done(pick.action.unitId);
    return { action: pick.action, notes };
  }
  return { action: { type: 'endTurn' }, notes };
}
