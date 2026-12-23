// All gameplay values. Logic never hardcodes these.
// Start values from the design spec; tune by playing.

const t = (name, char, move, calm, passable, buildable, flags = []) => ({ name, char, move, calm, passable, buildable, flags });

export const TERRAIN = {
  grass:      t('Grasland', 'G', 1, 0, true, true),
  steppe:     t('Steppe', 'T', 1, 0, true, true),
  beach:      t('Strand', 'S', 1, 0, true, true),
  dunes:      t('Dünen', 'D', 2, 0, true, true, ['ground']),
  hillgrass:  t('hügeliges Grasland', 'g', 2, 1, true, true, ['hill']),
  hill:       t('Hügel', 'H', 2, 1, true, true, ['hill']),
  forest:     t('Wald', 'F', 2, 1, true, true, ['forest']),
  hillforest: t('hügeliger Wald', 'h', 3, 2, true, true, ['hill', 'forest']),
  moor:       t('Moor', 'B', 3, 0, true, false),
  mountain:   t('Berg', 'M', 3, 2, true, false, ['mountain']),
  river:      t('Fluss', 'R', 3, 0, true, false, ['water']),
  lake:       t('See', 'L', Infinity, 0, false, false, ['water']),
  sea:        t('Meer', 'W', Infinity, 0, false, false, ['water']),
  // wading: entering ends the move; leaving allows exactly one tile (see movement.js)
  shallow:    t('Seichtes Wasser', 'U', 1, 0, true, false, ['water', 'shallow']),
};

export const TERRAIN_BY_CHAR = Object.fromEntries(Object.entries(TERRAIN).map(([id, v]) => [v.char, id]));

// Height levels for downhill bonuses: mountain 2, hills/hilly forest/dunes 1, rest 0.
for (const v of Object.values(TERRAIN)) v.height = v.flags.includes('mountain') ? 2 : (v.flags.includes('hill') || v.flags.includes('ground')) ? 1 : 0;

// Turns a jogger needs to lay a road (null = not possible).
for (const v of Object.values(TERRAIN)) v.roadTurns = v.flags.includes('water') ? null
  : v.flags.includes('mountain') ? 7 : (v.height === 1) ? 4 : v.flags.includes('forest') ? 3 : 2;

export const ROAD_MOVE = 1;

const b = (name, blocks, takeable, produces, sight) => ({ name, blocks, takeable, produces, sight });

export const BUILDINGS = {
  house:       b('Gebäude', true, false, [], 0),
  park:        b('Park', false, true, ['jogger'], 1),
  golf:        b('Golfplatz', true, true, ['golfer'], 2),
  tennis:      b('Tennisanlage', true, true, ['tennis'], 1),
  hockey:      b('Hockeyplatz', true, true, ['hockey'], 1),
  tabletennis: b('Tischtennishalle', true, true, ['tabletennis'], 1),
  soccer:      b('Fußballplatz', true, true, ['soccer'], 1),
  dojo:        b('Dojo', true, true, ['karate'], 1),
  rugby:       b('Rugbyplatz', true, true, ['rugby'], 1),
  outdoor:     b('Outdoor-Geschäft', true, true, ['climber'], 1),
  pool:        b('Schwimmbad', true, true, ['swimmer'], 1),
  physio:      b('Physiopraxis', true, true, ['physio'], 1),
  tower:       b('Strandturm', true, true, ['lifeguard'], 2),
  boathouse:   b('Bootshaus', true, true, ['canoe1'], 1),
  stadium:     b('Leichtathletikstadion', true, true, ['shotput'], 1),
};
for (const [id, v] of Object.entries(BUILDINGS)) v.svg = `facilities/${id}.svg`;

const u = (name, motivation, power, calm, move, sight, build, range, blockedBy, rangeOnFlag, roadBonus) =>
  ({ name, motivation, power, calm, move, sight, build, range, blockedBy, rangeOnFlag, roadBonus });

export const UNITS = {
  golfer: u('Golfer', 8, 4, 1, 3, 3, 3, 3, ['mountain'], null, 1),
  tennis: u('Tennisspieler', 10, 5, 2, 3, 2, 2, 2, ['mountain', 'hill', 'building'], null, 1),
  hockey: u('Hockeyspieler', 10, 7, 2, 3, 2, 3, 2, ['forest', 'hill', 'ground', 'mountain', 'building'], { flag: 'forest', range: 1 }, 1),
  jogger: u('Jogger', 6, 1, 1, 6, 4, 2, 1, [], null, 0),   // kicks weakly (range 1)
  soccer: u('Fußballer', 10, 5, 2, 4, 2, 2, 2, ['mountain', 'hill', 'building'], null, 1),
  karate: u('Karateka', 12, 5, 4, 2, 2, 3, 1, [], null, 0),
  rugby:  u('Rugbyspieler', 12, 4, 4, 3, 2, 3, 0, [], null, 0),
  climber: u('Bergsteiger', 8, 4, 2, 4, 3, 2, 2, ['mountain'], null, 0),
  swimmer: u('Schwimmer', 8, 3, 1, 4, 3, 2, 1, [], null, 0),
  tabletennis: u('Tischtennisspieler', 8, 3, 2, 3, 2, 2, 1, [], null, 0),
  physio: u('Physiotherapeut', 6, 0, 1, 4, 3, 2, 0, [], null, 0),
  lifeguard: u('Rettungsschwimmer', 10, 0, 2, 4, 3, 3, 2, [], null, 0),
  canoe1: u('1er-Kanu', 6, 3, 2, 5, 3, 2, 0, [], null, 0),
  shotput: u('Kugelstoßer', 14, 6, 2, 2, 2, 3, 1, [], null, 0),
};
for (const [id, v] of Object.entries(UNITS)) v.svg = `units/${id}.svg`;
// Special abilities:
// multiMove  – leftover move points can be used for further moves in the same turn.
// marking    – rivals entering a neighbouring tile must stop there (man-marking).
// ignoresMarking – walks through markings.
// dazeOnHit  – after taking a fright: next own turn half movement and no play.
// counter    – strikes back once when played from an adjacent tile and survives.
// tackle     – plays by charging (>= 2 tiles run-up): pushes the target one tile on
//              and takes its place; if it cannot give way, stops in front of it.
// climb      – hills, hilly forest and mountains cost 1 move; on a mountain: sight +2 and
//              nothing blocks its throws; playing downhill: power +1, range +1.
// swim       – the only unit that enters water (cost 1); every land tile costs 2 (road 1).
// plays      – number of plays per turn (default 1).
// heal       – instead of playing: heals one adjacent own unit by this much, cures dazed.
// roadBuild  – lays a road on its own tile (TERRAIN.roadTurns turns, locked meanwhile).
// whistle    – its play does no fright; the target is dazed next turn (no play, half move).
// carry      – transports this many own units (board from a neighbour tile, unload next turn).
// boat       – moves only on water (all water tiles cost 1).
// splash     – also hits the rival on the tile right behind the target with this share of its power.
// mergeInto  – two equal canoes side by side merge into this type (button, locked one turn).
// hit        – chance to hit by distance [1 tile, 2 tiles, ...] (last value for farther; none = always hits).
// secondServe – a miss gets one more try with this chance (tennis).
// closeBonus – extra fright share for a hit from the neighbouring tile (golf).
// follow     – optional free step after the play (tap a marked tile):
//              net  – after a hit: 1 tile toward the target or ~60° to its right,
//              ball – after a hit: as many tiles as the shot, each closer to the target or onto its neighbours,
//              line – along the ball's line as far as the shot; after a miss in a wider corridor (searching),
//              back – 1 of the 3 tiles facing away from the target (followDown: not uphill).
// unloadHeal – a passenger stepping off gets this many motivation back.
UNITS.jogger.multiMove = true;
UNITS.jogger.roadBuild = true;
UNITS.jogger.scout = true;   // computer players explore with these first
UNITS.hockey.marking = true;
UNITS.soccer.marking = true;
UNITS.soccer.dazeOnHit = true;
UNITS.karate.counter = true;
UNITS.rugby.tackle = true;
UNITS.rugby.ignoresMarking = true;
UNITS.climber.climb = true;
UNITS.swimmer.swim = true;
UNITS.tabletennis.plays = 2;
UNITS.physio.heal = 3;
UNITS.lifeguard.swim = true;
UNITS.lifeguard.whistle = true;
UNITS.lifeguard.carry = 1;
UNITS.shotput.splash = 0.5;
UNITS.tennis.hit = [0.65]; UNITS.tennis.secondServe = 0.45; UNITS.tennis.follow = 'net';
UNITS.soccer.hit = [0.9]; UNITS.soccer.follow = 'ball';
UNITS.golfer.hit = [0.95, 0.9, 0.65]; UNITS.golfer.closeBonus = 0.25; UNITS.golfer.follow = 'line';
UNITS.climber.follow = 'back'; UNITS.climber.followDown = true;
UNITS.shotput.follow = 'back';
UNITS.lifeguard.unloadHeal = 1;
// Beach towers stand only on beach or shallow water (overrides TERRAIN.buildable).
BUILDINGS.tower.onlyOn = ['beach', 'shallow'];
BUILDINGS.boathouse.onlyOn = ['beach', 'shallow'];

// Canoes: only the 1er is built; two equal canoes merge into the next size.
// Each step: move +1, motivation and power x1.4 (from the 1er, rounded per level), calm unchanged.
UNITS.canoe1.boat = true; UNITS.canoe1.tackle = true; UNITS.canoe1.scout = true;
for (const [from, to, n, step] of [['canoe1', 'canoe2', 2, 1], ['canoe2', 'canoe4', 4, 2], ['canoe4', 'canoe8', 8, 3]]) {
  const a = UNITS[from], base = UNITS.canoe1;
  UNITS[to] = { ...a, name: `${n}er-Kanu`, motivation: Math.round(base.motivation * 1.4 ** step), power: Math.round(base.power * 1.4 ** step), move: base.move + step, svg: `units/${to}.svg` };
  a.mergeInto = to;
}
for (const t of ['canoe1', 'canoe2', 'canoe4', 'canoe8']) UNITS[t].paddlers = Number(t.slice(5));

export const SPECIALS = {
  sprint: { name: 'Sprint', stat: 'move', amount: 2, turns: 3, icon: '⚡' },
  power:  { name: 'Kraftraum', stat: 'power', amount: 2, turns: 3, icon: '💪' },
  shield: { name: 'Ruhepol', stat: 'calm', amount: 1, turns: 3, icon: '😌' },
};

export const SKINS = {
  variants: ['m', 'f', 'd'],
  tones: ['#f1c27d', '#d9a066', '#a86b3c', '#6b4226'],
  hairPerVariant: 3,
};

// Colors in the SVG files that get replaced at load time.
export const PLACEHOLDER = { team: '#FF00FF', skin: '#00FFFF' };

export const PLAYER_COLORS = [
  '#e63946', '#2f6fd6', '#f4c20d', '#2a9d4b', '#8e44ad', '#f28c28', '#16b5c4', '#ececec',
  '#ff6fb5', '#7a4a22', '#1f2a44', '#a4d93c', '#b0b7c3', '#7b1e3a', '#ffd9a0', '#00897b',
];

// concede: single-player retire levels end early when the human owns more than these shares
export const RULES = { waveLives: 3, unitCap: 50, slowdownFrom: 30, slowdownStep: 5, maxPlayers: 16, concede: { facilities: 0.75, units: 0.9 } };

// Ranks: produced units start at rank 0; two of the same kind and rank side by side
// can be promoted (button) into one of the next rank. motivation and power x1.4 per rank
// (computed from the base value, rounded); move, calm, range, sight unchanged.
export const RANKS = [
  { short: 'Freizeit', name: 'Freizeitspieler', badge: '' },
  { short: 'Club', name: 'Fortgeschrittene Clubspieler', badge: '★' },
  { short: 'National', name: 'Nationale Spitzenamateure', badge: '★★' },
  { short: 'Profi', name: 'Profi', badge: '🏆' },
];
export const RANK_FACTOR = 1.4;
for (const t of ['tennis', 'soccer', 'golfer', 'karate', 'swimmer', 'hockey', 'rugby', 'climber', 'tabletennis', 'shotput']) UNITS[t].ranked = true;

// Helpers have ranks too: motivation x1.4 per rank (no power), plus their own bonus per rank.
// RANK_BONUS[type][rank] adds up from rank 0 to the unit's rank (numbers add, true switches on).
for (const t of ['jogger', 'physio', 'lifeguard']) { UNITS[t].ranked = true; UNITS[t].helper = true; }
export const RANK_BONUS = {
  jogger: [{}, { sight: 1, move: 1 }, { roadHills: -1 }, { roadAll: -1, move: 1 }],
  physio: [{}, { heal: 1 }, { gift: true }, { treats: 1 }],          // treats: extra patients per turn
  lifeguard: [{}, { range: 1 }, { carry: 1 }, { range: 1, hurtAdjacent: 1 }],   // carry: extra seats
};

// Torch bearer: a jogger at National rank values, placed by level authors only (no facility produces it).
UNITS.torchbearer = { ...UNITS.jogger, name: 'Fackelträger', motivation: Math.round(UNITS.jogger.motivation * RANK_FACTOR ** 2), power: Math.round(UNITS.jogger.power * RANK_FACTOR ** 2), ranked: false, svg: 'units/torchbearer.svg' };

// Computer players. randomness: share of decisions taken at random; idleChance: a unit just stays;
// mergeChance: merge/promote an adjacent partner; memory: remembers rivals seen earlier;
// mapKnown: knows all terrain; follow: uses follow-up steps; danger: weight of threat on a tile;
// focus: bonus for hitting hurt targets; coordinated: picks the best action over all units;
// production: 'random' | 'cheap' | 'counter'.
export const AI_LEVELS = {
  amateur: { name: 'Einfacher Amateur', randomness: 0.5, idleChance: 0.2, mergeChance: 0.3, memory: false, mapKnown: false, follow: false, danger: 0, focus: 0, coordinated: false, production: 'random' },
  club: { name: 'Club Spieler', randomness: 0.1, idleChance: 0, mergeChance: 1, memory: true, mapKnown: false, follow: true, danger: 0.2, focus: 0, coordinated: false, production: 'cheap' },
  national: { name: 'Nationaler Held', randomness: 0, idleChance: 0, mergeChance: 1, memory: true, mapKnown: false, follow: true, danger: 1, focus: 1, coordinated: false, production: 'counter' },
  pro: { name: 'Internationale Spitze', randomness: 0, idleChance: 0, mergeChance: 1, memory: true, mapKnown: true, follow: true, danger: 1, focus: 1.5, coordinated: true, production: 'counter' },
};
