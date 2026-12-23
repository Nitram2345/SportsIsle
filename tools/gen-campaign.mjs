// Generator for the bundled campaign levels 1-43: the SOURCE of levels/NN-*.json and levels/index.json.
// Usage: node tools/gen-campaign.mjs [id]   (SEEDS=40 for a longer simulation)
// Writes the files, then plays every level with a simple bot (human) + the real AI (opponents) and
// exits 1 if a level is invalid or not won within its round limit. Stars/limits are written by hand below.
import { writeFileSync, readdirSync } from 'node:fs';
import { loadLevel, saveLevel, validateLevel, levelGame } from '../src/logic/level.js';
import { nextAction } from '../src/logic/ai.js';
import { reachable, moveCost } from '../src/logic/movement.js';
import { playTargets } from '../src/logic/play.js';
import { apply, productionOptions, idleFacilities } from '../src/logic/game.js';
import { BUILDINGS } from '../src/config.js';
import { promoteTargets } from '../src/logic/merge.js';
import { neighbors, distance, parseKey } from '../src/logic/hex.js';

// ---- level descriptions ---------------------------------------------------------------------
// rows: terrain chars (G grass, F forest, H hill, L lake ...); start: [c,r]; goal / goals (a list = sequence; waves goal: path, waves, lives): tiles [c,r];
// bot: { noProduce, guard } (guard: index of the unit that stays on the first own facility) - the bot never produces (shows the level is winnable without).
const S = (at, units, facilities = []) => ({ at, units, facilities });
const grid = (w, h, over = {}, base = 'G') => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => over[`${c},${r}`] ?? base).join(''));
// water next to land becomes shallow (U), as the editor does; W/L = deep water
const shore = rows => rows.map((row, r) => [...row].map((ch, c) => 'WL'.includes(ch) && neighbors(`${c},${r}`, row.length, rows.length).some(k => { const [x, y] = parseKey(k); return !'WLUR'.includes(rows[y][x]); }) ? 'U' : ch).join(''));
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
  { id: '06-golfer-laufen', title: 'Der Golfer', starts: [S([0, 2], ['golfer', 'jogger'])],
    rows: ['GGGGGGGGGG', 'GGGFGGGGGG', 'GGGGGFGGGG', 'GGFGGGGGGG', 'GGGGGGGFGG'],
    intro: 'Der Golfer läuft langsamer als der Jogger. Er braucht mehr Runden. Bring beide zur Fahne!',
    slots: [null], units: [], goal: { type: 'reach', who: 'all', tiles: [[9, 2], [9, 3]] }, rounds: 8, stars: [4, 6] },
  { id: '07-erster-schlag', title: 'Der erste Schlag', starts: [S([1, 2], ['golfer']), S([6, 2], ['jogger'])],
    rows: ['GGGGGGGG', 'GGGGGGGG', 'GGGFGGGG', 'GGGGGFGG', 'GGGGGGGG'],
    intro: 'Der Golfer kann den Jogger anspielen. Tippe auf den Golfer und dann auf den Jogger. Ist seine Motivation weg, gibt er auf.',
    slots: [null, 'amateur'], units: [], goal: { type: 'retire', tiles: [] }, rounds: 12, stars: [3, 5] },
  { id: '08-weit-weg', title: 'Von weit weg', starts: [S([1, 2], ['golfer']), S([8, 2], ['jogger', 'jogger'])],
    rows: ['GGGGGGGGGG', 'GGGGGGGGGG', 'GGGFGGGGGG', 'GGGGGGFGGG', 'GGGGGGGGGG'],
    intro: 'Der Golfer spielt aus der Ferne. Bleib auf Abstand und spiele die Jogger an, bevor sie nah sind.',
    slots: [null, 'amateur'], units: [], goal: { type: 'retire', tiles: [] }, rounds: 16, stars: [6, 9] },
  { id: '09-nicht-jeder-treffer', title: 'Nicht jeder Schlag trifft', starts: [S([1, 2], ['golfer', 'golfer']), S([8, 3], ['jogger', 'jogger', 'jogger'])],
    rows: ['GGGGGGGGGG', 'GGGGGGGGGG', 'GGGFGGGGGG', 'GGGGGGFGGG', 'GGGGGGGGGG', 'GGGGGGGGGG'],
    intro: 'Nicht jeder Schlag trifft. Je weiter das Ziel weg ist, desto öfter geht er daneben. Spiele alle Jogger an!',
    slots: [null, 'amateur'], units: [], goal: { type: 'retire', tiles: [] }, rounds: 14, stars: [6, 9] },
  { id: '10-jogger-erkundet', title: 'Erst erkunden', starts: [S([0, 4], ['jogger', 'golfer', 'golfer']), S([13, 3], ['jogger', 'jogger'])],
    rows: ['GGGGGFFGGGGGGG', 'GGGGFFFGGGGGGG', 'GGGGGGGGGFGGGG', 'GGFFGGGGGGGGGG', 'GGFGGGGGGLLGGG', 'GGGGGGGGGLLGGG', 'GGGGGGGFGGGGGG', 'GGGGGGGGGGGGGG'],
    intro: 'Der Jogger sieht weit und findet die Gegner. Der Golfer spielt sie dann an. Schicke erst den Jogger los!',
    slots: [null, 'amateur'], units: [], goal: { type: 'retire', tiles: [] }, rounds: 20, stars: [9, 14] },
  { id: '11-sportstaette-uebernehmen', title: 'Der freie Park', starts: [S([0, 2], ['jogger'])],
    rows: grid(10, 5, { '3,1': 'F', '4,3': 'F', '5,1': 'F' }), buildings: [{ at: [7, 2], type: 'park' }],
    intro: 'Dieser Park gehört noch niemandem. Stelle dich auf den Park, dann gehört er dir. Das heißt übernehmen.',
    slots: [null], units: [], goal: { type: 'takeOver', tiles: [[7, 2]] }, rounds: 5, stars: [2, 3] },
  { id: '12-neue-jogger', hideFlags: true, title: 'Neue Jogger', starts: [S([0, 3], ['jogger', 'jogger'])],
    rows: ['GGGGGGGGGGGGGG', 'GGGGGGGGGGGGGG', 'GGGGGGGLLGGGGG', 'GGGGGGLLLLGGGG', 'GGGGGGGLLGGGGG', 'GGGGGGGGGGGGGG', 'GGGGGGGGGGGGGG'],
    buildings: [{ at: [6, 1], type: 'park' }], bot: { noProduce: true },
    intro: 'Übernimm zuerst den Park. Er stellt neue Jogger her. Danach müssen alle Läufer zur Fahne.',
    slots: [null], units: ['jogger'], rounds: 7, stars: [3, 5],
    goals: [{ type: 'takeOver', tiles: [[6, 1]], text: 'Park übernehmen' }, { type: 'reach', who: 'all', tiles: [[13, 3], [13, 4]], text: 'Alle zur Fahne' }] },
  { id: '13-golfplatz', title: 'Der Golfplatz', starts: [S([1, 2], ['jogger', 'golfer'], [[1, 2]]), S([10, 3], ['jogger', 'jogger', 'jogger'])],
    rows: grid(12, 6, { '5,1': 'F', '6,4': 'F', '7,2': 'F' }), buildings: [{ at: [1, 2], type: 'golf' }], bot: { guard: 0 },
    intro: 'Der Golfplatz stellt neue Golfer her. Wähle ihn aus und tippe auf Golfer. Nach ein paar Runden kommt Hilfe.',
    slots: [null, 'amateur'], units: ['golfer'], goal: { type: 'retire', tiles: [] }, rounds: 12, stars: [6, 9] },
  { id: '14-durchhalten', title: 'Durchhalten', starts: [S([4, 3], ['golfer', 'golfer'], [[3, 2]]), S([9, 3], ['jogger', 'jogger', 'jogger'])],
    rows: grid(10, 6, { '6,1': 'F', '6,4': 'F', '5,3': 'F' }), buildings: [{ at: [3, 2], type: 'park' }],
    intro: 'Der Park gehört dir. Halte ihn bis Runde 6! Nimmt ein Gegner ihn ein, ist das Level verloren.',
    slots: [null, 'amateur'], units: [], goal: { type: 'hold', tiles: [[3, 2]], until: 6 }, rounds: 8, stars: null },
  { id: '15-zweiter-aufschlag', title: 'Der zweite Aufschlag', starts: [S([1, 2], ['tennis', 'tennis']), S([8, 3], ['jogger', 'jogger'])],
    rows: ['GGGGGGGGGG', 'GGGGGGGGGG', 'GGGFGGGGGG', 'GGGGGGFGGG', 'GGGGGGGGGG', 'GGGGGGGGGG'],
    intro: 'Der Tennisspieler ist zäh. Verfehlt er den Ball, bekommt er einen zweiten Aufschlag. Spiele beide Jogger an!',
    slots: [null, 'amateur'], units: [], goal: { type: 'retire', tiles: [] }, rounds: 16, stars: [8, 12] },
  { id: '16-tennis-und-golf', title: 'Tennis und Golf', starts: [S([1, 2], ['tennis', 'golfer']), S([9, 3], ['jogger', 'jogger', 'golfer'])],
    rows: ['GGGGGGGGGGG', 'GGGGGGGGGGG', 'GGGFGGGGGGG', 'GGGGGGFGGGG', 'GGGGGGGGGGG', 'GGGGGGGGGGG'],
    intro: 'Der Tennisspieler ist zäh und steht vorne. Der Golfer spielt von hinten. Zusammen seid ihr stark!',
    slots: [null, 'amateur'], units: [], goal: { type: 'retire', tiles: [] }, rounds: 18, stars: [9, 14] },
  { id: '17-tennisanlage', title: 'Die Tennisanlage', starts: [S([1, 2], ['tennis', 'golfer', 'jogger']), S([11, 2], ['jogger', 'jogger'], [[11, 2]])],
    rows: grid(12, 5, { '5,1': 'F', '6,3': 'F', '7,2': 'F' }), buildings: [{ at: [11, 2], type: 'tennis' }],
    intro: 'Der Gegner hat eine Tennisanlage. Übernimm sie, indem du dich daraufstellst. Spiele zuerst die Wächter an.',
    slots: [null, 'amateur'], units: [], goal: { type: 'takeOver', tiles: [[11, 2]] }, rounds: 7, stars: [3, 5] },
  { id: '18-fackeltraeger', hideFlags: true, title: 'Der Fackelträger', starts: [S([0, 3], ['torchbearer', 'golfer'])],
    rows: ['GGGGGGGGGGGG', 'GGGGFFGGGGGG', 'GGGGLLLGGGGG', 'GGGGLLLLGGGG', 'GGGGGLLGGGGG', 'GGGGGGGGFGGG', 'GGGGGGGGGGGG'],
    intro: 'Der Fackelträger ist stark und schnell. Nur er muss die Fackel zur Fahne bringen. Der Golfer darf mitlaufen.',
    slots: [null], units: [], goal: { type: 'reach', who: 'torch', tiles: [[11, 3]] }, rounds: 7, stars: [3, 5] },
  { id: '19-mit-begleitung', hideFlags: true, title: 'Mit Begleitung', starts: [S([0, 3], ['torchbearer', 'golfer', 'golfer']), S([8, 3], ['jogger', 'jogger', 'jogger'])],
    rows: ['GGGGGGGGGGGG', 'GGGGFFGGGGGG', 'GGGGGGGGGGGG', 'GGGGGGGGGGGG', 'GGGFGGGGGGGG', 'GGGGGGGGFGGG', 'GGGGGGGGGGGG'],
    intro: 'Der Fackelträger muss zur Fahne. Deine Golfer begleiten ihn und spielen Gegner an. Gibt der Fackelträger auf, ist das Level verloren.',
    slots: [null, 'amateur'], units: [], goal: { type: 'reach', who: 'torch', tiles: [[11, 3]] }, rounds: 9, stars: [3, 5] },
  { id: '20-finale', title: 'Das Finale', starts: [S([2, 3], ['jogger', 'golfer', 'tennis'], [[1, 3]]), S([12, 4], ['jogger', 'jogger', 'golfer', 'tennis'], [[13, 4]])],
    rows: ['GGGGGGGGGGGGGG', 'GGGGFFGGGGGGGG', 'GGGGGGGGGFGGGG', 'GGFGGGGGGGGGGG', 'GGGGGGLLGGGGGG', 'GGGGGGLLGGFGGG', 'GGGGGGGGGGGGGG', 'GGGGGGGGGGGGGG'],
    buildings: [{ at: [1, 3], type: 'golf' }, { at: [13, 4], type: 'tennis' }], bot: { guard: 0 },
    intro: 'Jetzt kannst du alles! Erkunde, spiele die Gegner an und lass neue Golfer machen. Übernimm auch die Tennisanlage!',
    slots: [null, 'amateur'], units: ['golfer', 'jogger'], goal: { type: 'retire', tiles: [] }, rounds: 20, stars: [10, 15] },
  { id: '21-die-erste-welle', title: 'Die erste Welle', starts: [S([6, 2], ['golfer', 'golfer', 'jogger', 'jogger'], [[5, 2]])],
    rows: grid(12, 6, { '3,4': 'F', '8,1': 'F', '9,4': 'F' }), buildings: [{ at: [5, 2], type: 'park' }],
    intro: 'Drei Jogger laufen den gestrichelten Pfad entlang. Spiele sie an, bevor sie ankommen! Jeder, der durchkommt, kostet einen Pokal.',
    slots: [null], units: ['jogger'], rounds: 12, stars: null,
    goals: [{ type: 'waves', path: [[0, 3], [6, 3], [11, 3]], waves: [{ after: 2, units: ['jogger', 'jogger', 'jogger'] }], lives: 3 }] },
  { id: '22-drei-fahnen', title: 'Drei Fahnen', starts: [S([0, 3], ['jogger', 'jogger'])],
    rows: ['GGGGGGGGGGGGGG', 'GGGGFFGGGGGGGG', 'GGGGGGGGGGGGGG', 'GGGGGGGGGFGGGG', 'GGFGGGGGGGGGGG', 'GGGGGGGLLGGGGG', 'GGGGGGGLLGGGGG', 'GGGGGGGGGGGGGG'],
    intro: 'Lauf zur ersten Fahne. Hast du sie erreicht, erscheint die nächste. Nach der dritten Fahne hast du gewonnen!',
    slots: [null], units: [], rounds: 10, stars: [5, 8],
    goals: [{ type: 'reach', who: 'all', tiles: [[6, 0], [7, 0]], text: 'Erste Fahne' }, { type: 'reach', who: 'all', tiles: [[13, 3], [13, 4]], text: 'Zweite Fahne' }, { type: 'reach', who: 'all', tiles: [[6, 7], [7, 7]], text: 'Dritte Fahne' }] },
  { id: '23-erst-halten-dann-holen', title: 'Erst halten, dann holen', starts: [S([6, 2], ['golfer', 'golfer', 'jogger', 'jogger'])],
    rows: grid(14, 6, { '3,4': 'F', '8,1': 'F', '9,4': 'F' }), buildings: [{ at: [13, 0], type: 'park' }],
    intro: 'Zwei Wellen Jogger kommen. Halte sie auf! Danach wartet am Rand ein freier Park. Übernimm ihn.',
    slots: [null], units: [], rounds: 16, stars: null,
    goals: [{ type: 'waves', path: [[0, 3], [7, 3], [13, 3]], waves: [{ after: 2, units: ['jogger', 'jogger'] }, { after: 5, units: ['jogger', 'jogger', 'jogger'] }], lives: 3, text: 'Halte die Jogger auf' }, { type: 'takeOver', tiles: [[13, 0]], text: 'Park übernehmen' }] },
  { id: '24-der-hockeyspieler', title: 'Der Hockeyspieler', starts: [S([1, 2], ['hockey', 'hockey']), S([9, 2], ['jogger', 'jogger'])],
    rows: grid(11, 5, { '4,1': 'F', '4,2': 'F', '6,3': 'H', '6,4': 'H', '5,0': 'F' }),
    intro: 'Der Hockeyspieler ist stark. Auf Wald und Hügel kann er nicht laufen. Bleib auf freiem Gelände und spiele die Jogger an!',
    slots: [null, 'amateur'], units: ['hockey'], goal: { type: 'retire', tiles: [] }, rounds: 12, stars: [4, 6] },
  { id: '25-sprintfeld', title: 'Das Sprintfeld', starts: [S([0, 2], ['jogger', 'hockey'])],
    rows: grid(12, 5, { '3,1': 'F', '3,2': 'F', '3,3': 'F', '7,0': 'H', '7,1': 'H', '7,3': 'H', '7,4': 'H' }), specials: [{ at: [5, 2], type: 'sprint' }],
    intro: 'Auf dem Sprintfeld bist du ein paar Runden schneller. Lauf drüber und dann zur Fahne. Beide müssen ankommen!',
    slots: [null], units: ['jogger', 'hockey'], goal: { type: 'reach', who: 'all', tiles: [[11, 2], [11, 3]] }, rounds: 10, stars: [5, 8] },
  { id: '26-manndeckung', title: 'Manndeckung', starts: [S([6, 2], ['hockey', 'hockey', 'golfer'])],
    rows: grid(13, 6, { '3,2': 'H', '4,2': 'H', '5,2': 'H', '7,2': 'H', '8,2': 'H', '9,2': 'H', '3,4': 'H', '4,4': 'H', '5,4': 'H', '7,4': 'H', '8,4': 'H', '9,4': 'H' }),
    intro: 'Der Hockeyspieler deckt Gegner. Wer neben ihm vorbeiläuft, muss stehen bleiben. Stell ihn an die enge Stelle und spiele die Jogger an!',
    slots: [null], units: ['hockey', 'golfer'], rounds: 12, stars: null,
    goals: [{ type: 'waves', path: [[0, 3], [6, 3], [12, 3]], waves: [{ after: 2, units: ['jogger', 'jogger', 'jogger'] }], lives: 3 }] },
  { id: '27-kraftraum', title: 'Der Kraftraum', starts: [S([1, 2], ['golfer', 'tennis']), S([9, 2], ['jogger', 'jogger', 'jogger'])],
    rows: grid(11, 5, { '4,1': 'F', '6,3': 'F' }), specials: [{ at: [4, 2], type: 'power' }],
    intro: 'Im Kraftraum spielst du ein paar Runden stärker. Stell dich auf das Feld mit dem Hantel-Zeichen. Dann spiele die Jogger an!',
    slots: [null, 'amateur'], units: ['golfer', 'tennis'], goal: { type: 'retire', tiles: [] }, rounds: 16, stars: [8, 12] },
  { id: '28-hockeyplatz', title: 'Der Hockeyplatz', starts: [S([1, 2], ['jogger', 'hockey', 'hockey', 'hockey']), S([10, 2], ['jogger', 'jogger'], [[10, 2]])],
    rows: grid(12, 5, { '5,1': 'F', '5,3': 'F', '7,2': 'H' }), buildings: [{ at: [10, 2], type: 'hockey' }],
    intro: 'Der Gegner hat einen Hockeyplatz. Übernimm ihn und halte ihn bis Runde 8. Dort entstehen neue Hockeyspieler.',
    slots: [null, 'amateur'], units: ['hockey', 'jogger'], rounds: 12, stars: null,
    goals: [{ type: 'takeOver', tiles: [[10, 2]], text: 'Hockeyplatz übernehmen' }, { type: 'hold', tiles: [[10, 2]], until: 8, text: 'Platz halten' }] },
  { id: '29-der-fussballer', title: 'Der Fußballer', starts: [S([1, 2], ['soccer', 'soccer']), S([9, 2], ['jogger', 'jogger'])],
    rows: grid(11, 5, { '4,1': 'F', '6,3': 'F', '5,2': 'H' }),
    intro: 'Der Fußballer ist ein Kämpfer. Wen er trifft, ist benommen und bleibt eine Runde stehen. Spiele die Jogger an!',
    slots: [null, 'amateur'], units: ['soccer'], goal: { type: 'retire', tiles: [] }, rounds: 16, stars: [8, 12] },
  { id: '30-zusammenlegen', title: 'Zusammenlegen', starts: [S([1, 2], ['soccer', 'soccer', 'golfer']), S([9, 2], ['jogger', 'jogger', 'jogger'])],
    rows: grid(11, 5, { '4,1': 'F', '6,3': 'F', '5,2': 'H' }), maxRank: 1, bot: { promote: true },
    intro: 'Stehen zwei gleiche Spieler nebeneinander, kannst du sie zusammenlegen. So wird ein stärkerer Clubspieler mit Stern. Probier es mit den Fußballern!',
    slots: [null, 'amateur'], units: ['soccer', 'golfer'], goal: { type: 'retire', tiles: [] }, rounds: 14, stars: [6, 9] },
  { id: '31-ruhepol', title: 'Der Ruhepol', starts: [S([4, 3], ['tennis', 'hockey'], [[3, 2]]), S([9, 3], ['jogger', 'jogger', 'jogger'])],
    rows: grid(10, 6, { '6,1': 'F', '6,4': 'F', '5,3': 'F' }), buildings: [{ at: [3, 2], type: 'park' }], specials: [{ at: [4, 2], type: 'shield' }], maxRank: 1,
    intro: 'Auf dem Ruhepol mit dem Gesicht bist du ein paar Runden gelassener. Stell dich dorthin und halte den Park bis Runde 6!',
    slots: [null, 'amateur'], units: ['tennis', 'hockey'], goal: { type: 'hold', tiles: [[3, 2]], until: 6 }, rounds: 8, stars: null },
  { id: '32-clubspieler-bauen', title: 'Clubspieler bauen', starts: [S([1, 2], ['golfer', 'golfer', 'golfer'], [[0, 2]]), S([8, 2], ['jogger', 'jogger'], [[8, 2]])],
    rows: grid(9, 5, { '4,1': 'F', '4,3': 'F', '6,2': 'H' }), buildings: [{ at: [0, 2], type: 'golf' }, { at: [8, 2], type: 'park' }], maxRank: 1, bot: { promote: true, guard: 1 },
    intro: 'Lege zwei Golfer zusammen. Danach baut der Golfplatz gleich Clubspieler. Übernimm den Park und spiele dann alle Gegner an.',
    slots: [null, 'amateur'], units: ['golfer', 'jogger'], rounds: 16, stars: null,
    goals: [{ type: 'takeOver', tiles: [[8, 2]], text: 'Park übernehmen' }, { type: 'retire', tiles: [], text: 'Alle Gegner anspielen' }] },
  { id: '33-club-welle', title: 'Clubspieler kommen', starts: [S([6, 2], ['soccer', 'soccer', 'hockey', 'hockey'])],
    rows: grid(13, 6, { '3,2': 'H', '4,2': 'H', '5,2': 'H', '7,2': 'H', '8,2': 'H', '9,2': 'H', '3,4': 'H', '4,4': 'H', '5,4': 'H', '7,4': 'H', '8,4': 'H', '9,4': 'H' }), maxRank: 1,
    intro: 'Jetzt kommen Gegner mit Stern: Clubspieler. Sie sind stärker. Halte sie gemeinsam auf und spiele sie an!',
    slots: [null], units: ['soccer', 'hockey'], rounds: 13, stars: null,
    goals: [{ type: 'waves', path: [[0, 3], [6, 3], [12, 3]], waves: [{ after: 2, units: ['tennis'], rank: 1 }, { after: 4, units: ['tennis'], rank: 1 }], lives: 3 }] },
  { id: '34-der-schwimmer', title: 'Der Schwimmer', starts: [S([0, 2], ['swimmer', 'swimmer'])],
    rows: shore(['GFGWWWWWGFG', 'GGGWWWWWGGG', 'GGGWWWWWGGG', 'GGGWWWWWGGG', 'GFGWWWWWGGF']),
    intro: 'Der Schwimmer ist im Wasser schnell. An Land ist er langsam. Schwimm übers Meer zur Fahne!',
    slots: [null], units: ['swimmer'], goal: { type: 'reach', who: 'all', tiles: [[10, 2], [10, 3]] }, rounds: 8, stars: [4, 6] },
  { id: '35-schwimmbad-insel', title: 'Das Schwimmbad', starts: [S([1, 2], ['swimmer', 'golfer'])],
    rows: shore(['GGGWWWWWWWWW', 'GGGWWWGGGWWW', 'GGGWWWGGGWWW', 'GGGWWWGGGWWW', 'GGGWWWWWWWWW']), buildings: [{ at: [7, 2], type: 'pool' }],
    intro: 'Auf der Insel steht ein Schwimmbad. Der Golfer kommt nicht durchs tiefe Wasser. Der Schwimmer schon. Übernimm das Bad!',
    slots: [null], units: ['swimmer', 'golfer'], goal: { type: 'takeOver', tiles: [[7, 2]] }, rounds: 7, stars: [3, 5] },
  { id: '36-wege-bauen', title: 'Einen Weg bauen', starts: [S([0, 5], ['jogger', 'torchbearer'])],
    rows: ['GGGGGGGGGGGG', 'GGGGGHHGGGGG', 'GGGGGHHGGGGG', 'GGGGGHHGGGGG', 'GGGGGHHGGGGG', 'GGGGGHHGGGGG', 'GGGGGHHGGGGG'], bot: { stay: true },
    intro: 'Der Jogger kann einen Weg anlegen. Das dauert ein paar Runden. Auf dem Weg ist der Fackelträger schneller. Er muss zur Fahne!',
    slots: [null], units: ['jogger', 'torchbearer'], goal: { type: 'reach', who: 'torch', tiles: [[11, 5]] }, rounds: 7, stars: [3, 5] },
  { id: '37-starker-gegner', title: 'Ein starker Gegner', starts: [S([1, 3], ['swimmer', 'swimmer', 'tennis', 'soccer', 'soccer']), S([10, 3], ['jogger', 'golfer', 'tennis', 'jogger'])],
    rows: shore(['GGGGGGGGGGGG', 'GGGGLLLLGGGG', 'GGGGLLLLGGGG', 'GGGGLLLLGGGG', 'GGGGLLLLGGGG', 'GGGGLLLLGGGG', 'GGGGGGGGGGGG']),
    intro: 'Der Gegner ist jetzt stärker: ein Computer-Spieler vom Club. Nutze den See, nur der Schwimmer schwimmt hindurch. Spiele alle an!',
    slots: [null, 'club'], units: ['swimmer', 'tennis', 'soccer'], maxRank: 1, goal: { type: 'retire', tiles: [] }, rounds: 20, stars: [10, 15] },
  { id: '38-kuestenwelle', title: 'Die Küstenwelle', starts: [S([6, 2], ['swimmer', 'swimmer', 'hockey', 'hockey'])],
    rows: shore(['GGGGGGGGGGGGG', 'GGGGGGGGGGGGG', 'GGGGGGGGGGGGG', 'GGGGGWWWGGGGG', 'WWWWWWWWWWWWW', 'WWWWWWWWWWWWW']), maxRank: 1,
    intro: 'Die Jogger laufen an der Küste entlang, auch durch das seichte Wasser. Der Schwimmer steht im Wasser, der Hockeyspieler an Land. Haltet sie auf!',
    slots: [null], units: ['swimmer', 'hockey'], rounds: 12, stars: null,
    goals: [{ type: 'waves', path: [[0, 3], [6, 3], [12, 3]], waves: [{ after: 2, units: ['jogger', 'jogger', 'jogger'] }, { after: 4, units: ['jogger', 'jogger', 'jogger'] }], lives: 3 }] },
  { id: '39-der-karateka', title: 'Der Karateka', starts: [S([1, 2], ['karate', 'karate']), S([9, 2], ['jogger', 'golfer'])],
    rows: grid(11, 5, { '4,1': 'F', '6,3': 'F', '5,2': 'H' }),
    intro: 'Der Karateka ist zäh. Spielst du ihn direkt von nebenan an, spielt er zurück. Spiele die Gegner an!',
    slots: [null, 'amateur'], units: ['karate'], goal: { type: 'retire', tiles: [] }, rounds: 18, stars: [9, 14] },
  { id: '40-konter', title: 'Der Konter', starts: [S([1, 2], ['golfer', 'golfer', 'karate']), S([9, 2], ['karate', 'jogger', 'jogger'])],
    rows: grid(11, 5, { '4,1': 'F', '6,3': 'F', '5,2': 'H' }),
    intro: 'Der Karateka spielt zurück, wenn du direkt neben ihm anspielst. Die Golfer spielen aus der Ferne. Dann kontert er nicht!',
    slots: [null, 'amateur'], units: ['golfer', 'karate'], goal: { type: 'retire', tiles: [] }, rounds: 20, stars: [10, 15] },
  { id: '41-die-mauer', title: 'Die Mauer', starts: [S([6, 2], ['karate', 'karate', 'hockey'])],
    rows: grid(13, 6, { '3,2': 'H', '4,2': 'H', '5,2': 'H', '7,2': 'H', '8,2': 'H', '9,2': 'H', '3,4': 'H', '4,4': 'H', '5,4': 'H', '7,4': 'H', '8,4': 'H', '9,4': 'H' }),
    intro: 'Die Karatekas sind eine Mauer. Die Jogger beißen sich an ihnen fest. Stell sie an die enge Stelle und spiele die Jogger an!',
    slots: [null], units: ['karate', 'hockey'], rounds: 12, stars: null,
    goals: [{ type: 'waves', path: [[0, 3], [6, 3], [12, 3]], waves: [{ after: 2, units: ['jogger', 'jogger', 'jogger'] }, { after: 4, units: ['jogger', 'jogger', 'jogger'] }], lives: 3 }] },
  { id: '42-auf-der-insel', title: 'Auf der Insel', starts: [S([7, 2], ['karate', 'swimmer'], [[7, 2]]), S([1, 2], ['swimmer', 'swimmer', 'swimmer'])],
    rows: shore(['WWWWWWWWWWWWW', 'GGWWWWGGGWWWW', 'GGGWWWGGGGWWW', 'GGWWWWGGGWWWW', 'WWWWWWWWWWWWW']), buildings: [{ at: [7, 2], type: 'pool' }], bot: { stay: true },
    intro: 'Halte das Schwimmbad bis Runde 6. Der Karateka ist zäh und hält die Insel. Der Schwimmer hilft im Wasser.',
    slots: [null, 'amateur'], units: ['swimmer', 'karate'], goal: { type: 'hold', tiles: [[7, 2]], until: 6 }, rounds: 8, stars: null },
  { id: '43-das-finale-2', title: 'Das Finale am Meer', starts: [S([1, 3], ['swimmer', 'swimmer', 'soccer', 'soccer', 'karate']), S([11, 3], ['jogger', 'golfer', 'tennis', 'karate'])],
    rows: shore(['GGGWWWWWWGGG', 'GGGWWGGWWGGG', 'GGWWWGGWWWGG', 'GGGWWWWWWGGG', 'GGGGWWWWGGGG', 'GGGGGWWGGGGG']), maxRank: 1,
    intro: 'Ein Meer mit einer Insel und ein Gegner vom Club. Nur der Schwimmer kommt durchs tiefe Wasser. Nutze alle drei Sportler und spiele alle an!',
    slots: [null, 'club'], units: ['swimmer', 'soccer', 'karate'], goal: { type: 'retire', tiles: [] }, rounds: 18, stars: [9, 14] },
];

// ---- file building --------------------------------------------------------------------------
function build(d) {
  const h = d.rows.length, w = d.rows[0].length;
  const f = {
    format: 1, kind: 'level', id: d.id, name: d.title, author: 'Sports Isle', width: w, height: h,
    players: { min: 1, max: d.starts.length }, terrain: d.rows, roads: d.roads ?? [],
    buildings: d.buildings ?? [], specials: d.specials ?? [], starts: d.starts,
    level: { title: d.title, intro: d.intro, slots: d.slots, units: d.units, maxRank: d.maxRank ?? 0, goals: d.goals ?? [d.goal], rounds: d.rounds, stars: d.stars, hideFlags: d.hideFlags ?? false },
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

// what the bot remembers: rival id -> last seen tile (a child remembers where it saw somebody)
let memo = {}, seenAt = {};
function rivalTargets(s, me, d) {
  const vis = visibleTiles(s, me);
  for (const [id, at] of Object.entries(memo)) if (vis.has(at) || !s.units[id]) delete memo[id];
  for (const u of Object.values(s.units)) if (u.owner !== me && vis.has(u.at)) memo[u.id] = u.at;
  const known = Object.values(memo);
  if (known.length) return known;
  // a player is out only without units AND facilities: then go for the rival's facilities
  const theirs = Object.entries(s.facilities).filter(([k, f]) => f.owner !== null && f.owner !== me && s.explored[me][k]).map(([k]) => k);
  if (theirs.length) return theirs;
  // nobody known: go look where nobody has looked for the longest time (never seen first)
  for (const k of vis) seenAt[k] = s.round;
  const out = Object.keys(s.tiles).filter(k => !vis.has(k)), oldest = Math.min(...out.map(k => seenAt[k] ?? 0));
  return out.filter(k => (seenAt[k] ?? 0) === oldest);
}

function humanTurn(s, d) {
  const me = s.level.human, own = () => Object.values(s.units).filter(u => u.owner === me).map(u => u.id).sort();
  if (d.bot?.promote) for (const id of own()) {
    const t = s.units[id] && promoteTargets(s, id);
    if (t?.length) s = apply(s, { type: 'promote', unitId: id, withId: t[0] }).state;
  }
  if (!d.bot?.noProduce) for (const at of idleFacilities(s)) {
    const pref = d.units?.length ? d.units : ['golfer', 'tennis', 'jogger'];
    const opts = productionOptions(s, me, at).sort((a, b) => b.rank - a.rank || pref.indexOf(a.unitType) - pref.indexOf(b.unitType));
    if (opts[0]) s = apply(s, { type: 'produce', at, unitType: opts[0].unitType, rank: opts[0].rank }).state;
  }
  own().forEach((id, i) => {
    for (let step = 0; step < 6 && !s.result; step++) {
      const u = s.units[id]; if (!u) return;
      const goal = s.level.goal, goalTiles = goal.tiles;
      const seen = Object.values(s.units).filter(x => x.owner !== me && playTargets(s, id).includes(x.id));
      if (seen.length && !u.hasMoved && !u.hasPlayed) {
        seen.sort((a, b) => a.motivation - b.motivation);
        s = apply(s, { type: 'play', unitId: id, targetId: seen[0].id }).state; return;
      }
      if (d.bot?.stay && u.type !== 'torchbearer') return;   // others stay put (so they do not block the flag)
      let src;
      if (d.bot?.guard === i) { rivalTargets(s, me, d); src = [d.starts[0].facilities[0].join(',')]; }
      else if (goal.type === 'retire') {
        src = rivalTargets(s, me, d);
      } else if (goal.type === 'hold') {
        // the first unit guards the facility, the others go for rivals they can see
        rivalTargets(s, me, d); const rivals = Object.values(memo);
        src = i === 0 || !rivals.length ? goalTiles : rivals;
      } else if (goal.type === 'waves') {
        // stand next to the middle of the path (not on it) and play whoever comes by
        const mid = goal.path[goal.path.length >> 1], onPath = new Set(goal.path);
        const posts = neighbors(mid, s.width, s.height).filter(k => !onPath.has(k) && isFinite(moveCost(s.tiles[k], u)));
        src = [posts[i % posts.length]];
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

function aiTurn(s, pid) {
  for (let i = 0; i < 300 && s.current === pid && !s.result; i++) {
    const { action, notes } = nextAction(s, pid);
    s = apply(apply(s, { type: 'notes', pid, notes }).state, action).state;
  }
  return s.current === pid && !s.result ? apply(s, { type: 'endTurn' }).state : s;
}

// returns { round, stars } of a win or { lost: reason }; nearest = closest distance an opponent got to the goal tile
function simulate(d, built, seed) {
  memo = {}; seenAt = {};
  let s = levelGame(built.map, { ...built.level, rounds: 60 }, seed), nearest = 99;
  for (let guard = 0; guard < 400 && !s.result; guard++) {
    const before = s.round;
    s = s.current === s.level.human ? humanTurn(s, d) : aiTurn(s, s.current);
    if (process.env.TRACE == seed) console.log(before, s.current, Object.values(s.units).map(u => `${u.id}${u.type[0]}${u.owner}@${u.at}:${u.motivation}`).join(' '));
    if (s.result) return { ...s.result, round: before, nearest, leaks: s.level.leaks };
    for (const u of Object.values(s.units)) if (u.owner !== s.level.human) for (const k of s.level.goal.tiles ?? []) nearest = Math.min(nearest, distance(u.at, k));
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
  if (d.units.length && parseInt(d.id) >= 24) {   // (levels 1-23 predate this rule) human start units must be allowed (or produced by its own facilities)
    const ok = new Set(d.units);
    for (const [c, r] of d.starts[0].facilities) for (const x of d.buildings ?? []) if (x.at[0] === c && x.at[1] === r) BUILDINGS[x.type].produces.forEach(p => ok.add(p));
    const bad = d.starts[0].units.filter(u => u !== 'torchbearer' && !ok.has(u));
    if (bad.length) { console.log(`${d.id}: INVALID units`, bad); failed = true; continue; }
  }
  index.push({ file: d.id + '.json' });
  if (only && only !== d.id) continue;
  writeFileSync(`levels/${d.id}.json`, JSON.stringify(b.file, null, 1) + '\n');
  const res = Array.from({ length: mapEnv }, (_, i) => simulate(d, b, i + 1));
  const wins = res.filter(r => r.won).map(r => r.round).sort((a, c) => a - c);
  const lost = res.filter(r => !r.won).map(r => r.reason);
  const three = wins[Math.floor((wins.length - 1) / 2)] ?? 0, two = Math.ceil(three * 1.5);
  const worst = wins.at(-1) ?? 0, limit = d.rounds ?? 0;
  const first = (d.goals ?? [d.goal])[0], isWaves = (d.goals ?? [d.goal]).some(g => g.type === 'waves');
  const near = first.type === 'hold' ? ` nearest rival ${Math.min(...res.map(r => r.nearest))}` : '';
  if (isWaves) {   // stars come from leaks: 3 stars = no leak in the median
    const st = res.map(r => r.won ? r.stars : 0).sort((a, c) => a - c);
    console.log(`${d.id}: won in rounds [${res.map(r => r.won ? r.round : r.reason).join(' ')}], stars [${st.join(' ')}], leaks [${res.map(r => r.leaks)}], limit ${d.rounds}`);
    if (lost.length || worst > d.rounds || st[Math.floor((st.length - 1) / 2)] !== 3) { console.log('  FAIL lost, over limit or median below 3 stars'); failed = true; }
    continue;
  }
  console.log(`${d.id}: won in rounds [${res.map(r => r.won ? r.round : r.reason).join(' ')}], median ${three}, worst ${worst}, suggested stars [${three}, ${two}], rounds limit ${Math.max(2 * three, two + 2)}; now stars ${JSON.stringify(d.stars)} limit ${limit}${near}`);
  if (lost.length || (limit && worst > limit)) { console.log(`  FAIL ${lost.length} lost/stuck, worst ${worst} vs limit ${limit}`); failed = true; }
}
writeFileSync('levels/index.json', JSON.stringify(index, null, 1) + '\n');
process.exit(failed ? 1 : 0);
