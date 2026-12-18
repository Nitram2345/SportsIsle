// Play: range, line of fire, fright.
import { UNITS, TERRAIN, BUILDINGS, SPECIALS } from '../config.js';
import { distance, lineBetween, extend } from './hex.js';
import { visibleUnits, effective, maxMotivation, bonus } from './vision.js';
import { dropCargo } from './transport.js';
import { followOptions } from './follow.js';
import { random } from './rng.js';

export function playRange(state, unit, targetAt) {
  const cfg = UNITS[unit.type];
  let range = effective(unit, 'range');
  const own = TERRAIN[state.tiles[unit.at].terrain];
  if (cfg.rangeOnFlag && own.flags.includes(cfg.rangeOnFlag.flag)) range = cfg.rangeOnFlag.range;
  if (range > 0 && state.tiles[targetAt]?.road) range += cfg.roadBonus;
  if (range > 0 && downhill(state, unit, targetAt)) range += 1;
  return range;
}

function tileBlocks(state, blockedBy, k) {
  const tile = state.tiles[k];
  if (!tile) return false;
  if (TERRAIN[tile.terrain].flags.some(f => blockedBy.includes(f))) return true;
  return blockedBy.includes('building') && !!BUILDINGS[tile.building]?.blocks;
}

// climb units playing from a higher level than the target
const height = (state, k) => TERRAIN[state.tiles[k]?.terrain]?.height ?? 0;
const downhill = (state, unit, targetAt) => !!UNITS[unit.type].climb && height(state, unit.at) > height(state, targetAt);

// A step blocks only if all its hexes block (line along an edge).
export function pathBlocked(state, unit, targetAt) {
  const { blockedBy } = UNITS[unit.type];
  if (UNITS[unit.type].climb && height(state, unit.at) === 2) return false;   // from a summit nothing blocks
  return lineBetween(unit.at, targetAt).some(step => step.every(k => tileBlocks(state, blockedBy, k)));
}

export const fright = (state, actor, target) =>
  Math.max(1, effective(actor, 'power') + (downhill(state, actor, target.at) ? 1 : 0) - (effective(target, 'calm') + TERRAIN[state.tiles[target.at].terrain].calm));

export function playTargets(state, unitId) {
  const unit = state.units[unitId];
  if (!UNITS[unit.type].range || unit.dazedNow) return [];
  return visibleUnits(state, unit.owner)
    .filter(t => t.owner !== unit.owner
      && distance(unit.at, t.at) <= playRange(state, unit, t.at)
      && !pathBlocked(state, unit, t.at))
    .map(t => t.id);
}

export function doPlay(state, unit, targetId, events) {
  if (unit.owner !== state.current) throw new Error('Diese Einheit gehört nicht dir.');
  if (unit.dazedNow) throw new Error('Diese Einheit ist angeschlagen und kann diese Runde nicht anspielen.');
  if (unit.hasMoved) throw new Error('Wer sich bewegt hat, kann nicht mehr schlagen.');
  if (unit.hasPlayed) throw new Error('Diese Einheit hat schon geschlagen.');
  if (!playTargets(state, unit.id).includes(targetId)) throw new Error('Ziel nicht erreichbar.');
  const target = state.units[targetId];
  // plays per turn (table tennis: 2); moving is over after the first one
  unit.playsUsed = (unit.playsUsed ?? 0) + 1;
  unit.movesLeft = 0;
  if (unit.playsUsed >= (UNITS[unit.type].plays ?? 1)) unit.hasPlayed = true;
  if (UNITS[unit.type].whistle) {
    // whistle: no fright, target is dazed for its next turn; a Profi lifeguard's whistle
    // also hurts an adjacent target (1 fright – it hurts the ears)
    target.dazed = true;
    events.push({ type: 'whistle', unitId: unit.id, targetId });
    const hurt = bonus(unit, 'hurtAdjacent');
    if (hurt && distance(unit.at, target.at) === 1) frighten(state, target, hurt, events);
    return;
  }
  const behind = UNITS[unit.type].splash ? extend(unit.at, target.at) : null, targetAt = target.at;
  const landed = rollHit(state, unit, target, events);
  if (landed) hit(state, unit, target, events, closeBonus(unit, target));
  if (landed) counterStrike(state, unit, target, events);
  // shot put: the rival right behind the target (straight line) takes a share of the power
  if (landed && behind && state.units[unit.id]) {
    const back = Object.values(state.units).find(u => u.at === behind && u.owner !== unit.owner);
    if (back) {
      const power = Math.floor(effective(unit, 'power') * UNITS[unit.type].splash);
      const amount = Math.max(1, power - (effective(back, 'calm') + TERRAIN[state.tiles[back.at].terrain].calm));
      events.push({ type: 'splash', unitId: unit.id, targetId: back.id });
      frighten(state, back, amount, events);
    }
  }
  // optional free step afterwards (expires with the next action)
  const options = state.units[unit.id] ? followOptions(state, unit, targetAt, landed) : {};
  if (Object.keys(options).length) state.follow = { unitId: unit.id, options };
}

// Physio: own units on neighbouring tiles that are hurt or dazed, not treated this turn.
// Treatments per turn: 1 (+1 as Profi); from National on, patients also get its gift buff.
export function healTargets(state, unitId) {
  const unit = state.units[unitId];
  if (!UNITS[unit.type].heal || unit.hasMoved || unit.hasPlayed) return [];
  return Object.values(state.units)
    .filter(t => t.owner === unit.owner && t.id !== unit.id && distance(unit.at, t.at) === 1
      && !(unit.treated ?? []).includes(t.id)
      && (t.motivation < maxMotivation(t) || t.dazed || t.dazedNow))
    .map(t => t.id);
}

export function doHeal(state, unit, targetId, events) {
  if (unit.owner !== state.current) throw new Error('Diese Einheit gehört nicht dir.');
  if (!UNITS[unit.type].heal) throw new Error('Diese Einheit kann nicht behandeln.');
  if (unit.hasMoved || unit.hasPlayed) throw new Error('Behandeln geht nur einmal pro Zug und nicht nach dem Ziehen.');
  if (!healTargets(state, unit.id).includes(targetId)) throw new Error('Diese Einheit kann hier nicht behandelt werden.');
  const t = state.units[targetId], before = t.motivation;
  t.motivation = Math.min(maxMotivation(t), t.motivation + UNITS[unit.type].heal + bonus(unit, 'heal'));
  t.dazed = false; t.dazedNow = false;
  events.push({ type: 'healed', unitId: targetId, amount: t.motivation - before });
  if (unit.gift && bonus(unit, 'gift')) {
    const sp = SPECIALS[unit.gift];
    t.buffs = t.buffs.filter(b => b.special !== unit.gift);
    t.buffs.push({ special: unit.gift, stat: sp.stat, amount: sp.amount, turns: sp.turns, fresh: true });
    events.push({ type: 'buff', unitId: targetId, special: unit.gift });
  }
  unit.treated = [...(unit.treated ?? []), targetId];
  unit.movesLeft = 0;
  if (unit.treated.length >= 1 + bonus(unit, 'treats')) unit.hasPlayed = true;
  else unit.playsUsed = (unit.playsUsed ?? 0) + 1;   // started treating: no more moving
}

// Fighting back: survivor with counter strikes back at an adjacent actor (free, once).
export function counterStrike(state, actor, target, events) {
  if (state.units[target.id] && state.units[actor.id] && UNITS[target.type].counter && distance(actor.at, target.at) === 1) {
    events.push({ type: 'counter', unitId: target.id, targetId: actor.id });
    hit(state, target, actor, events);
  }
}

export function hit(state, actor, target, events, extra = 0) {
  frighten(state, target, Math.round(fright(state, actor, target) * (1 + extra)), events);
}

// Chance to hit at this distance (UNITS.hit by distance, last value for farther).
export const hitChance = (unit, target) => {
  const h = UNITS[unit.type].hit;
  return h ? h[Math.min(distance(unit.at, target.at), h.length) - 1] : 1;
};
const closeBonus = (unit, target) => distance(unit.at, target.at) === 1 ? UNITS[unit.type].closeBonus ?? 0 : 0;

// Seeded roll; tennis gets a second serve after a miss.
function rollHit(state, unit, target, events) {
  if (!UNITS[unit.type].hit || random(state) < hitChance(unit, target)) return true;
  const second = UNITS[unit.type].secondServe;
  if (second) {
    events.push({ type: 'secondServe', unitId: unit.id });
    if (random(state) < second) return true;
  }
  events.push({ type: 'miss', unitId: unit.id, targetId: target.id });
  return false;
}

// Apply fright: event, knock-out (drops cargo), soccer daze.
function frighten(state, target, amount, events) {
  target.motivation -= amount;
  events.push({ type: 'fright', targetId: target.id, amount });
  if (target.motivation <= 0) { delete state.units[target.id]; events.push({ type: 'retired', unitId: target.id }); dropCargo(state, target, events); return; }
  if (UNITS[target.type].dazeOnHit) target.dazed = true;
}
