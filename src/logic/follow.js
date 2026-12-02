// Follow-up after an attack: optional free step(s), shape set by UNITS.follow (see config).
// Directions use the real angle between tile centres, not the grid axes.
import { UNITS, TERRAIN } from '../config.js';
import { neighbors, parseKey, hexToPixel, distance } from './hex.js';
import { occupancy, wades, moveCost, doMove } from './movement.js';

const W = Math.sqrt(3);   // centre distance of neighbours at hex size 1
const px = k => { const [c, r] = parseKey(k); return hexToPixel(c, r, 1); };
const angle = (a, b) => { const A = px(a), B = px(b); return Math.atan2(B.y - A.y, B.x - A.x); };
const diff = (a, b) => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
const height = (state, k) => TERRAIN[state.tiles[k].terrain].height;

// Destination -> path over tiles the unit may use; stepOk(from, to) shapes the follow.
function paths(state, unit, steps, stepOk) {
  if (wades(state, unit, unit.at)) steps = 1;   // out of shallow water: one tile only (as doMove)
  const { own, enemy, zone } = occupancy(state, unit), out = {};
  let front = [[unit.at, []]];
  for (let i = 0; i < steps; i++) {
    const next = [];
    for (const [at, path] of front) {
      if (path.length && (zone.has(at) || wades(state, unit, at))) continue;   // these end the walk
      for (const n of neighbors(at, state.width, state.height)) {
        if (n === unit.at || path.includes(n) || enemy.has(n) || !state.explored[unit.owner][n]) continue;
        if (!isFinite(moveCost(state.tiles[n], unit)) || !stepOk(at, n)) continue;
        if (!own.has(n) && !out[n]) out[n] = [...path, n];
        next.push([n, [...path, n]]);
      }
    }
    front = next;
  }
  return out;
}

// Follow options right after attacking the unit on targetAt (hit: did the shot land).
export function followOptions(state, unit, targetAt, hit) {
  const kind = UNITS[unit.type].follow, from = unit.at, dist = distance(from, targetAt), aim = angle(from, targetAt);
  if (!kind || (!hit && kind !== 'line')) return {};
  const around = neighbors(from, state.width, state.height).map(n => ({ n, d: diff(angle(from, n), aim) }));
  if (kind === 'net') {
    // toward the net, or the neighbour 60° clockwise of it (= right, screen y points down)
    const fwd = around.reduce((a, b) => b.d < a.d ? b : a).n, right = angle(from, fwd) + Math.PI / 3;
    const ok = new Set([fwd, around.find(x => diff(angle(from, x.n), right) < 0.01)?.n]);
    return paths(state, unit, 1, (a, n) => ok.has(n));
  }
  if (kind === 'back') {
    // the 3 tiles facing away from the target; climbers only downhill or level
    return paths(state, unit, 1, (a, n) => around.find(x => x.n === n).d >= Math.PI / 2 - 1e-9
      && (!UNITS[unit.type].followDown || height(state, n) <= height(state, from)));
  }
  if (kind === 'ball') {
    // run after the ball: each step closer to the target, or onto a tile next to it
    return paths(state, unit, dist, (a, n) => distance(n, targetAt) < distance(a, targetAt) || distance(n, targetAt) === 1);
  }
  // line: tiles along the shot, centre within half a tile of it (miss: 1.5 tiles – searching)
  const A = px(from), B = px(targetAt), L = Math.hypot(B.x - A.x, B.y - A.y), width = (hit ? 0.5 : 1.5) * W;
  const inCorridor = n => {
    const P = px(n), along = ((P.x - A.x) * (B.x - A.x) + (P.y - A.y) * (B.y - A.y)) / L;
    const side = Math.abs((P.x - A.x) * (B.y - A.y) - (P.y - A.y) * (B.x - A.x)) / L;
    return along > 0 && side <= width + 1e-9;
  };
  return paths(state, unit, dist, (a, n) => inCorridor(n) && distance(from, n) === distance(from, a) + 1);
}

// Take the follow step: a normal move (discovery stop, zones, buffs) with free move points.
// follow = the offer left by the attack just before ({ unitId, options }).
export function doFollow(state, unit, to, follow, events) {
  const path = follow?.unitId === unit.id && follow.options[to];
  if (!path) throw new Error('Dorthin kann die Einheit nicht nachlaufen.');
  const keep = { hasAttacked: unit.hasAttacked, attacksUsed: unit.attacksUsed };
  Object.assign(unit, { hasAttacked: false, attacksUsed: 0, movesLeft: Infinity });
  try { doMove(state, unit, path, events); }
  finally { Object.assign(unit, keep, { movesLeft: 0 }); }
}
