// Level files: a map plus level rules (goal, rounds, stars, allowed units). File format <-> runtime, hash, validation.
import { AI_LEVELS, UNITS, TERRAIN, BUILDINGS, PLAYER_COLORS } from '../config.js';
import { loadMap, saveMap, validateMap } from './map.js';
import { key, parseKey } from './hex.js';
import { createGame } from './game.js';

export const isLevelFile = json => json?.kind === 'level';

const canon = v => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',')}}`
  : JSON.stringify(v ?? null);
function cyrb53(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

// Progress key source: map + level rules, without texts, id, name, author, hash, hashOverwrite.
export function levelHash(f) {
  // defaults filled in, so a hand-written file without optional fields hashes like its editor round trip
  const { title, intro, goal, ...rest } = f.level ?? {};
  if (goal && !rest.goals) rest.goals = [goal];   // old files: goal -> goals [goal], same hash
  const rules = { ...rest, units: rest.units ?? null, maxRank: rest.maxRank ?? 3, rounds: rest.rounds ?? null, stars: rest.stars ?? null, hideFlags: rest.hideFlags ?? false, goals: rest.goals?.map(({ text, ...g }) => g) };
  const { width, height, terrain, roads, buildings, specials, starts } = f;
  return cyrb53(canon({ width, height, terrain, roads, buildings, specials, starts, level: rules }));
}

export function loadLevel(f) {
  if (!isLevelFile(f)) throw new Error('Keine Level-Datei.');
  const map = loadMap(f), l = f.level ?? {};
  const goals = (l.goals ?? [l.goal ?? {}]).map(g => {
    const goal = { type: g.type, tiles: (g.tiles ?? []).map(([c, r]) => key(c, r)) };
    for (const k of ['who', 'until', 'for', 'text', 'lives']) if (g[k] !== undefined) goal[k] = g[k];
    if (g.path) goal.path = g.path.map(([c, r]) => key(c, r));
    if (g.waves) goal.waves = structuredClone(g.waves);
    return goal;
  });
  const hashOverwrite = f.hashOverwrite ?? null;
  const level = {
    title: l.title ?? '', intro: l.intro ?? '', slots: [...(l.slots ?? [])], units: l.units ? [...l.units] : null,
    maxRank: l.maxRank ?? 3, goals, rounds: l.rounds ?? null, stars: l.stars ? [...l.stars] : null, hideFlags: l.hideFlags ?? false,
    hashOverwrite, key: hashOverwrite ?? levelHash(f),
  };
  return { map, level };
}

export function saveLevel(map, level) {
  const f = saveMap(map);
  f.kind = 'level';
  const goals = (level.goals ?? [level.goal]).map(g => {
    const goal = { type: g.type, tiles: g.tiles.map(parseKey) };
    for (const k of ['who', 'until', 'for', 'text', 'lives']) if (g[k] !== undefined) goal[k] = g[k];
    if (g.path) goal.path = g.path.map(parseKey);
    if (g.waves) goal.waves = structuredClone(g.waves);
    return goal;
  });
  f.level = {
    title: level.title, intro: level.intro, slots: [...level.slots], units: level.units ? [...level.units] : null,
    maxRank: level.maxRank, goals, rounds: level.rounds, stars: level.stars ? [...level.stars] : null, hideFlags: level.hideFlags ?? false,
  };
  f.hash = levelHash(f);
  if (level.hashOverwrite) f.hashOverwrite = level.hashOverwrite;
  return f;
}

export function validateLevel(map, level) {
  const errs = [], goals = level.goals ?? [level.goal];
  errs.push(...validateMap(map).filter(e => e !== 'Mindestens 2 Startpunkte nötig.'));
  if (map.starts.length < 1) errs.push('Mindestens 1 Startpunkt nötig.');
  if (level.slots.length !== map.starts.length) errs.push('Jeder Startpunkt braucht einen Eintrag: Mensch oder Computer.');
  if (level.slots.filter(s => s === null).length !== 1) errs.push('Es muss genau ein Mensch mitspielen.');
  for (const s of level.slots) if (s !== null && !AI_LEVELS[s]) errs.push(`Unbekannter Computer-Spieler "${s}".`);
  for (const u of level.units ?? []) if (!UNITS[u]) errs.push(`Level: unbekannte Einheit "${u}".`);
  if (!Number.isInteger(level.maxRank) || level.maxRank < 0 || level.maxRank > 3) errs.push('Höchste Stufe muss 0 bis 3 sein.');
  const human = map.starts[level.slots.indexOf(null)];
  if (!goals.length) errs.push('Das Level braucht mindestens ein Ziel.');
  goals.forEach((goal, i) => {
    const tiles = goal.tiles ?? [];
    if (goal.text && goal.text.length > 80) errs.push(`Ziel ${i + 1}: Der Satz muss kurz sein (höchstens 80 Zeichen).`);
    if (goal.type === 'reach' || goal.type === 'takeOver' || goal.type === 'hold') {
      if (!tiles.length) errs.push('Das Level braucht mindestens ein Zielfeld.');
      if (goal.type === 'reach') {
        for (const k of tiles) if (!TERRAIN[map.tiles[k]?.terrain]?.passable) errs.push(`Zielfeld ${k} muss begehbar sein.`);
        if (i === 0) {   // later goals take their escort from the units alive at activation
          const mine = human?.units ?? [], n = goal.who === 'torch' ? mine.filter(u => u === 'torchbearer').length : mine.length;
          if (goal.who === 'torch' && !n) errs.push('Der Startpunkt des Menschen braucht einen Fackelträger.');
          else if (tiles.length < n) errs.push('Zu wenige Zielfelder für alle Einheiten.');
        }
      } else {
        for (const k of tiles) if (!BUILDINGS[map.tiles[k]?.building]?.takeable) errs.push(`Zielfeld ${k} ist keine Sportstätte.`);
        if (goal.type === 'takeOver') for (const k of tiles) if (human?.facilities.includes(k)) errs.push(`Zielfeld ${k}: Diese Sportstätte gehört dem Menschen schon am Anfang.`);
        if (goal.type === 'hold') {
          if (i === 0) for (const k of tiles) if (!human?.facilities.includes(k)) errs.push(`Zielfeld ${k}: Die Sportstätte muss am Anfang dem Menschen gehören.`);
          if (goal.for !== undefined) { if (!Number.isInteger(goal.for) || goal.for < 1) errs.push('Durchhalten: Die Anzahl der Runden muss mindestens 1 sein.'); }
          else if (!Number.isInteger(goal.until) || goal.until < 1) errs.push('Durchhalten braucht eine Runde (bis Runde ...).');
          else if (level.rounds && goal.until > level.rounds) errs.push('Durchhalten: Die Runde darf nicht nach dem Rundenlimit liegen.');
        }
      }
    }
    if (goal.type === 'waves') {
      const { path = [], waves = [] } = goal;
      if (path.length < 2) errs.push('Der Pfad braucht mindestens 2 Punkte.');
      for (const k of path) if (!TERRAIN[map.tiles[k]?.terrain]?.passable) errs.push(`Pfad-Punkt ${k} muss begehbar sein.`);
      if (!waves.length) errs.push('Mindestens eine Welle nötig.');
      waves.forEach((w, n) => {
        if (!w.units?.length || w.units.length > 8) errs.push(`Welle ${n + 1}: 1 bis 8 Einheiten.`);
        for (const u of w.units ?? []) if (!UNITS[u]) errs.push(`Welle ${n + 1}: unbekannte Einheit "${u}".`);
        if (!(w.after >= 1) || (n && w.after <= waves[n - 1].after)) errs.push(`Welle ${n + 1}: "nach" muss mindestens 1 sein und größer als bei der Welle davor.`);
        if (w.rank !== undefined && !(w.rank >= 0 && w.rank <= 3)) errs.push(`Welle ${n + 1}: Stufe muss 0 bis 3 sein.`);
      });
      if (goal.lives !== undefined && !(Number.isInteger(goal.lives) && goal.lives >= 1 && goal.lives <= 5)) errs.push('Pokale müssen 1 bis 5 sein.');
    }
    if (goal.type === 'retire' && !level.slots.some(s => s !== null)) errs.push('Für dieses Ziel braucht es mindestens einen Computer-Gegner.');
  });
  if (goals.some(g => g.type !== 'retire') && !level.rounds) errs.push('Das Level braucht ein Limit für die Runden.');
  if (level.stars) {
    const [three, two] = level.stars;
    if (!(three <= two) || (level.rounds && two > level.rounds)) errs.push('Sterne: drei Sterne ≤ zwei Sterne ≤ Runden.');
  }
  if (!level.title?.trim()) errs.push('Das Level braucht einen Titel.');
  if (!level.intro?.trim()) errs.push('Das Level braucht eine Einleitung.');
  else if (level.intro.length > 200) errs.push('Die Einleitung darf höchstens 200 Zeichen lang sein.');
  return errs;
}

export const levelPlayers = level => level.slots.map((id, i) => id === null
  ? { name: 'Du', color: PLAYER_COLORS[i], ai: null }
  : { name: AI_LEVELS[id].name, color: PLAYER_COLORS[i], ai: id });

export const levelGame = (map, level, seed) =>
  createGame(map, levelPlayers(level), { seed, startSlots: map.starts.map((_, i) => i), level });

export const newLevel = map => ({
  title: map.meta.name, intro: '', slots: map.starts.map((_, i) => i === 0 ? null : 'amateur'), units: null, maxRank: 0,
  goals: [{ type: 'retire', tiles: [] }], rounds: null, stars: null, hideFlags: false, hashOverwrite: null,
});
