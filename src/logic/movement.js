// Movement: reachable tiles and step-by-step moves with discovery stop.
import { TERRAIN, ROAD_MOVE, SPECIALS, UNITS } from '../config.js';
import { neighbors } from './hex.js';
import { visibleTiles, visibleUnits, updateMemory } from './vision.js';

export function moveCost(tile, unit = null) {
  const t = TERRAIN[tile.terrain];
  if (unit && UNITS[unit.type].boat) return t.flags.includes('water') ? 1 : Infinity;
  if (unit && UNITS[unit.type].swim) return t.flags.includes('water') ? 1 : tile.road ? ROAD_MOVE : 2;
  if (!t.passable) return Infinity;
  if (tile.road) return ROAD_MOVE;
  // climbers are not slowed by hills (incl. hilly forest) and mountains
  if (unit && UNITS[unit.type].climb && t.height > 0 && !t.flags.includes('ground')) return 1;
  return t.move;
}

// Unit positions split into own and foreign-but-visible (hidden enemies are ignored).
// marked = tiles next to a visible enemy with marking.
export function occupancy(state, unit) {
  const own = new Set(), enemy = new Set(), marked = new Set(), vis = visibleTiles(state, unit.owner);
  for (const u of Object.values(state.units)) {
    if (u.id === unit.id) continue;
    if (u.owner === unit.owner) own.add(u.at);
    else if (vis.has(u.at)) {
      enemy.add(u.at);
      if (UNITS[u.type].marking && !UNITS[unit.type].ignoresMarking) for (const n of neighbors(u.at, state.width, state.height)) marked.add(n);
    }
  }
  return { own, enemy, marked };
}

// Wading: non-swimmers stop when entering shallow water; from shallow water they can
// make exactly one step (any terrain they could enter), then they are done.
export const wades = (state, unit, k) => !UNITS[unit.type].swim && !UNITS[unit.type].boat && TERRAIN[state.tiles[k].terrain].flags.includes('shallow');

// Boats may land on a capturable facility right next to water (and capture it); the trip ends there.
export const landing = (state, unit, k) => !!UNITS[unit.type].boat && !!state.tiles[k]
  && !TERRAIN[state.tiles[k].terrain].flags.includes('water') && !!state.facilities[k]
  && neighbors(k, state.width, state.height).some(n => TERRAIN[state.tiles[n].terrain].flags.includes('water'));
// Cost of entering k for this unit, including boat landings (1 point).
export const stepCost = (state, unit, k) => landing(state, unit, k) ? 1 : moveCost(state.tiles[k], unit);

// Destination -> path (excluding start). Dijkstra over movesLeft.
// Marked tiles are destinations but never passed through; a jogger stopped in a marking
// (retreatTo) must take its first step straight back.
export function reachable(state, unitId) {
  const unit = state.units[unitId], { own, enemy, marked } = occupancy(state, unit);
  const out = {};
  if (unit.building || unit.movesLeft <= 0) return out;
  if (wades(state, unit, unit.at)) {
    for (const n of neighbors(unit.at, state.width, state.height))
      if (!enemy.has(n) && !own.has(n) && state.explored[unit.owner][n] && isFinite(moveCost(state.tiles[n], unit))
        && (!unit.retreatTo || n === unit.retreatTo)) out[n] = [n];
    return out;
  }
  const best = { [unit.at]: 0 }, prev = {}, queue = [[0, unit.at]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [cost, at] = queue.shift();
    if (cost > best[at]) continue;
    if (at !== unit.at && (marked.has(at) || wades(state, unit, at) || landing(state, unit, at))) continue;
    for (const n of neighbors(at, state.width, state.height)) {
      if (enemy.has(n) || !state.explored[unit.owner][n]) continue;
      if (at === unit.at && unit.retreatTo && n !== unit.retreatTo) continue;
      const c = cost + stepCost(state, unit, n);
      if (c > unit.movesLeft || c >= (best[n] ?? Infinity)) continue;
      best[n] = c; prev[n] = at; queue.push([c, n]);
    }
  }
  const out2 = out;
  for (const k of Object.keys(prev)) {
    if (own.has(k)) continue;
    const p = [];
    for (let at = k; at !== unit.at; at = prev[at]) p.unshift(at);
    out2[k] = p;
  }
  return out2;
}

export function doMove(state, unit, path, events) {
  if (unit.owner !== state.current) throw new Error('Diese Einheit gehört nicht dir.');
  if (unit.hasPlayed || unit.playsUsed) throw new Error('Diese Einheit hat schon geschlagen.');
  if (!Array.isArray(path) || !path.length) throw new Error('Kein Weg angegeben.');
  const { own, enemy, marked } = occupancy(state, unit);
  if (unit.retreatTo && path[0] !== unit.retreatTo) throw new Error('In der Manndeckung kann der Jogger nur genau zurück, woher er kam.');
  if (unit.building) throw new Error('Der Jogger baut gerade einen Weg.');
  const fromShallow = wades(state, unit, unit.at);
  if (fromShallow && path.length !== 1) throw new Error('Aus dem seichten Wasser geht es nur 1 Feld weit.');
  let at = unit.at, total = 0;
  for (const [i, k] of path.entries()) {
    if (!state.tiles[k] || !neighbors(at, state.width, state.height).includes(k)) throw new Error('Ungültiger Weg.');
    if (!state.explored[unit.owner][k]) throw new Error('Dieses Feld ist noch unerkundet.');
    if (enemy.has(k)) throw new Error('Dort steht eine gegnerische Einheit.');
    if (marked.has(k) && i < path.length - 1) throw new Error('Durch eine Manndeckung kommt man nicht hindurch.');
    if (wades(state, unit, k) && i < path.length - 1) throw new Error('Im seichten Wasser endet die Bewegung.');
    if (landing(state, unit, k) && i < path.length - 1) throw new Error('Am Ufer endet die Fahrt des Kanus.');
    if (!isFinite(stepCost(state, unit, k))) throw new Error('Dieses Feld ist nicht begehbar.');
    total += stepCost(state, unit, k);
    at = k;
  }
  if (!fromShallow && total > unit.movesLeft) throw new Error('Nicht genug Bewegungspunkte.');
  if (own.has(at)) throw new Error('Dort steht schon eine eigene Einheit.');

  const seenBefore = new Set(visibleUnits(state, unit.owner).filter(u => u.owner !== unit.owner).map(u => u.id));
  const unitAt = k => Object.values(state.units).find(u => u.at === k && u.id !== unit.id);
  const walked = [];  // [{ from, cost }]
  let stopped = null;
  for (const k of path) {
    const other = unitAt(k);
    if (other && other.owner !== unit.owner) { stopped = [other.id]; break; }  // hidden enemy in the way
    const cost = stepCost(state, unit, k);
    walked.push({ from: unit.at, cost });
    unit.at = k; unit.movesLeft = Math.max(0, unit.movesLeft - cost);
    const sp = SPECIALS[state.tiles[k].special];
    if (sp) {
      unit.buffs = unit.buffs.filter(b => b.special !== state.tiles[k].special);
      unit.buffs.push({ special: state.tiles[k].special, stat: sp.stat, amount: sp.amount, turns: sp.turns, fresh: true });
      events.push({ type: 'buff', unitId: unit.id, special: state.tiles[k].special });
    }
    updateMemory(state, unit.owner);
    const fresh = visibleUnits(state, unit.owner).filter(u => u.owner !== unit.owner && !seenBefore.has(u.id)).map(u => u.id);
    if (fresh.length) { stopped = fresh; break; }
  }
  if (stopped) {
    // Never stop on an own unit: back up and refund.
    while (unitAt(unit.at)) { const w = walked.pop(); unit.at = w.from; unit.movesLeft += w.cost; }
    const seen = [...new Set([...stopped, ...visibleUnits(state, unit.owner).filter(u => u.owner !== unit.owner && !seenBefore.has(u.id)).map(u => u.id)])];
    events.push({ type: 'discovered', unitId: unit.id, seen });
  }
  unit.retreatTo = null;
  // Wading: stepping into or out of shallow water ends the move for everyone (incl. jogger).
  if (!stopped && (fromShallow || wades(state, unit, unit.at) || landing(state, unit, unit.at))) unit.movesLeft = 0;
  else if (!stopped && marked.has(unit.at)) {
    // Entered an enemy marking: stop. Jogger keeps its points but may only go back.
    events.push({ type: 'marking', unitId: unit.id });
    if (UNITS[unit.type].multiMove && unit.movesLeft > 0) unit.retreatTo = walked[walked.length - 1].from;
    else unit.movesLeft = 0;
  }
  // Leftover points stay usable only after a discovery stop (spec) or for units
  // with the multiMove ability (jogger); everyone else is done for this turn.
  else if (!stopped && !UNITS[unit.type].multiMove) unit.movesLeft = 0;
  unit.hasMoved = true;
  // the tiles actually walked (shorter than path after a discovery stop) – used for animation
  if (walked.length) events.unshift({ type: 'moved', unitId: unit.id, from: walked[0].from, path: [...walked.slice(1).map(w => w.from), unit.at] });
}
