// Generator for the bundled campaign levels 1-20: the SOURCE of levels/NN-*.json and levels/index.json.
// Usage: node tools/gen-campaign.mjs [id]   (SEEDS=40 for a longer simulation)
// Writes the files, then plays every level with a simple bot (human) + the real AI (opponents) and
// exits 1 if a level is invalid or not won within its round limit. Stars/limits are written by hand below.
import { writeFileSync, readdirSync } from 'node:fs';
import { loadLevel, saveLevel, validateLevel, levelGame } from '../src/logic/level.js';
import { nextAction } from '../src/logic/ai.js';
import { reachable, moveCost } from '../src/logic/movement.js';
import { playTargets } from '../src/logic/play.js';
import { apply, productionOptions, idleFacilities } from '../src/logic/game.js';
import { neighbors, distance, parseKey } from '../src/logic/hex.js';

// ---- level descriptions ---------------------------------------------------------------------
// rows: terrain chars (G grass, F forest, H hill, L lake ...); start: [c,r]; goal.tiles: [c,r];
// bot: { noProduce } - the bot never produces (shows the level is winnable without).
const S = (at, units, facilities = []) => ({ at, units, facilities });
const grid = (w, h, over = {}, base = 'G') => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => over[`${c},${r}`] ?? base).join(''));
const LEVELS = [
  { id: '01-loslaufen', title: 'Loslaufen', rows: grid(10, 5), starts: [S([0, 2], ['jogger'])],
    intro: 'Tippe auf den Jogger und dann auf ein Feld. So läuft er los. Bring ihn bis zur Fahne!',
    slots: [null], units: [], goal: { type: 'reach', who: 'all', tiles: [[9, 2]] }, rounds: 5, stars: [2, 3] },
  { id: '02-wald-und-huegel', title: 'Der Umweg lohnt sich', starts: [S([0, 3], ['jogger'])],
    rows: ['GGGGGGGGGG', 'GGFFHHFFGG', 'GGHFFFFHGG', 'GGFFHHFFGG', 'GGHFFFFHGG', 'GGFFHHFFGG', 'GGGGGGGGGG'],
    intro: 'Wald und Hügel kosten mehr Schritte. Ein Weg außen herum ist oft schneller. Bring den Jogger zur Fahne!',
    slots: [null], units: [], goal: { type: 'reach', who: 'all', tiles: [[9, 3]] }, rounds: 5, stars: [2, 3] },
  { id: '03-die-strasse', title: 'Die Straße', starts: [S([0, 2], ['jogger'])],
    rows: ['GHHHHHHHHHHG', 'GHHHHHHHHHHG', 'GGGGGGGGGGGG', 'GHHHHHHHHHHG', 'GHHHHHHHHHHG'], roads: Array.from({ length: 12 }, (_, c) => [c, 2]),
    intro: 'Auf der Straße läufst du schneller. Folge der Straße bis zur Fahne!',
    slots: [null], units: [], goal: { type: 'reach', who: 'all', tiles: [[11, 2]] }, rounds: 5, stars: [2, 3] },
  { id: '04-mehrmals-laufen', title: 'Schritt für Schritt', starts: [S([0, 4], ['jogger'])],
    rows: ['GGGGGGGGG', 'GGLLLLLLL', 'GGGGGGGGG', 'LLLLLLLGG', 'GGGGGGGGG'],
    intro: 'Der Jogger darf mehrmals laufen, bis seine Schritte aufgebraucht sind. Du hast nur wenige Runden. Lauf zur Fahne!',
    slots: [null], units: [], goal: { type: 'reach', who: 'all', tiles: [[0, 0]] }, rounds: 5, stars: [3, 4] },
  { id: '05-im-nebel', title: 'Im Nebel', starts: [S([0, 3], ['jogger'])],
    rows: ['GGGGGGGGGGGGGG', 'GGGGGGLLGGGGGG', 'GGGGGLLLLGGGGG', 'GGGGGLLLLLGGGG', 'GGGGGGLLLGGGGG', 'GGGGGGGGGGGGGG', 'GGGGGGGGGGGGGG'],
    intro: 'Im Nebel siehst du nicht alles. Lauf los, dann wird die Karte heller. Such den Weg zur Fahne!',
    slots: [null], units: [], goal: { type: 'reach', who: 'all', tiles: [[13, 3]] }, rounds: 7, stars: [3, 5] },
];

// ---- file building --------------------------------------------------------------------------
function build(d) {
  const h = d.rows.length, w = d.rows[0].length;
  const f = {
    format: 1, kind: 'level', id: d.id, name: d.title, author: 'Sports Isle', width: w, height: h,
    players: { min: 1, max: d.starts.length }, terrain: d.rows, roads: d.roads ?? [],
    buildings: d.buildings ?? [], specials: [], starts: d.starts,
    level: { title: d.title, intro: d.intro, slots: d.slots, units: d.units, maxRank: 0, goal: d.goal, rounds: d.rounds, stars: d.stars },
  };
  const { map, level } = loadLevel(f);
  const errs = validateLevel(map, level);
  return { map, level, errs, file: errs.length ? null : saveLevel(map, level) };
}

// ---- simulation: bot for the human, real AI for the opponents ------------------------------------
const mapEnv = Number(process.env.SEEDS) || 8;

// Cost to the goal from every tile (Dijkstra backwards). Only what the player knows counts:
// explored tiles at their real cost, unexplored ones as plain grass.
function field(s, unit, sources) {
  const dist = {}, q = [];
  for (const k of sources) { dist[k] = 0; q.push(k); }
  const cost = k => s.explored[unit.owner][k] ? moveCost(s.tiles[k], unit) : 1;
  while (q.length) {
    q.sort((a, b) => dist[a] - dist[b]);
    const k = q.shift(), c = cost(k);
    if (!isFinite(c)) continue;
    for (const n of neighbors(k, s.width, s.height)) if (!(n in dist) || dist[n] > dist[k] + c) { dist[n] = dist[k] + c; q.push(n); }
  }
  return dist;
}

function humanTurn(s, d) {
  const me = s.level.human, goal = s.level.goal, own = () => Object.values(s.units).filter(u => u.owner === me).map(u => u.id).sort();
  if (!d.bot?.noProduce) for (const at of idleFacilities(s)) {
    const opts = productionOptions(s, me, at).filter(o => o.rank === 0).sort((a, b) => ['golfer', 'tennis', 'jogger'].indexOf(a.unitType) - ['golfer', 'tennis', 'jogger'].indexOf(b.unitType));
    if (opts[0]) s = apply(s, { type: 'produce', at, unitType: opts[0].unitType, rank: 0 }).state;
  }
  const goalTiles = goal.tiles, rivalStarts = d.starts.slice(1).map(x => x.at.join(','));
  own().forEach((id, i) => {
    for (let step = 0; step < 6 && !s.result; step++) {
      const u = s.units[id]; if (!u) return;
      const seen = Object.values(s.units).filter(x => x.owner !== me && playTargets(s, id).includes(x.id));
      if (seen.length && !u.hasMoved && !u.hasPlayed) {
        seen.sort((a, b) => a.motivation - b.motivation);
        s = apply(s, { type: 'play', unitId: id, targetId: seen[0].id }).state; return;
      }
      let src;
      if (goal.type === 'retire') {
        const rivals = Object.values(s.units).filter(x => x.owner !== me && visibleNow(s, me, x.at)).map(x => x.at);
        src = rivals.length ? rivals : rivalStarts;
      } else if (goal.type === 'hold') {
        // the first unit guards the facility, the others go for rivals they can see
        const rivals = Object.values(s.units).filter(x => x.owner !== me && visibleNow(s, me, x.at)).map(x => x.at);
        src = i === 0 || !rivals.length ? goalTiles : rivals;
      } else src = [goalTiles[i % goalTiles.length]];
      const dist = field(s, u, src), r = reachable(s, id);
      const best = Object.keys(r).sort((a, b) => (dist[a] ?? 1e9) - (dist[b] ?? 1e9))[0];
      if (!best || (dist[best] ?? 1e9) >= (dist[u.at] ?? 1e9)) return;
      s = apply(s, { type: 'move', unitId: id, path: r[best] }).state;
    }
  });
  return s.result ? s : apply(s, { type: 'endTurn' }).state;
}
import { visibleTiles } from '../src/logic/vision.js';
const visibleNow = (s, pid, k) => visibleTiles(s, pid).has(k);

function aiTurn(s, pid) {
  for (let i = 0; i < 300 && s.current === pid && !s.result; i++) {
    const { action, notes } = nextAction(s, pid);
    s = apply(apply(s, { type: 'notes', pid, notes }).state, action).state;
  }
  return s.current === pid && !s.result ? apply(s, { type: 'endTurn' }).state : s;
}

// returns { round, stars } of a win or { lost: reason }; nearest = closest distance an opponent got to the goal tile
function simulate(d, built, seed) {
  let s = levelGame(built.map, { ...built.level, rounds: 60 }, seed), nearest = 99;
  for (let guard = 0; guard < 400 && !s.result; guard++) {
    const before = s.round;
    s = s.current === s.level.human ? humanTurn(s, d) : aiTurn(s, s.current);
    if (s.result) return { ...s.result, round: before, nearest };
    for (const u of Object.values(s.units)) if (u.owner !== s.level.human) for (const k of s.level.goal.tiles) nearest = Math.min(nearest, distance(u.at, k));
  }
  return { won: false, reason: 'stuck', nearest };
}

// ---- main -----------------------------------------------------------------------------------
const only = process.argv[2];
let failed = false;
const index = [];
for (const d of LEVELS) {
  const b = build(d);
  if (b.errs.length) { console.log(`${d.id}: INVALID`, b.errs); failed = true; continue; }
  index.push({ file: d.id + '.json' });
  if (only && only !== d.id) continue;
  writeFileSync(`levels/${d.id}.json`, JSON.stringify(b.file, null, 1) + '\n');
  const res = Array.from({ length: mapEnv }, (_, i) => simulate(d, b, i + 1));
  const wins = res.filter(r => r.won).map(r => r.round).sort((a, c) => a - c);
  const lost = res.filter(r => !r.won).map(r => r.reason);
  const three = wins[Math.floor((wins.length - 1) / 2)] ?? 0, two = Math.ceil(three * 1.5);
  const worst = wins.at(-1) ?? 0, limit = d.rounds ?? 0;
  const near = d.goal.type === 'hold' ? ` nearest rival ${Math.min(...res.map(r => r.nearest))}` : '';
  console.log(`${d.id}: won in rounds [${res.map(r => r.won ? r.round : r.reason).join(' ')}], median ${three}, worst ${worst}, suggested stars [${three}, ${two}], rounds limit ${Math.max(2 * three, two + 2)}; now stars ${JSON.stringify(d.stars)} limit ${limit}${near}`);
  if (lost.length || (limit && worst > limit)) { console.log(`  FAIL ${lost.length} lost/stuck, worst ${worst} vs limit ${limit}`); failed = true; }
}
writeFileSync('levels/index.json', JSON.stringify(index, null, 1) + '\n');
process.exit(failed ? 1 : 0);
