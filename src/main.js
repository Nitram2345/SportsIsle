// App shell: screens, menus, new game setup, routing to game/editor views.
import { loadMap, saveMap, validateMap, uniqueMapId } from './logic/map.js';
import { createGame, suggestStarts } from './logic/game.js';
import { parseKey, hexToPixel } from './logic/hex.js';
import { PLAYER_COLORS, RULES, AI_LEVELS } from './config.js';
import { createRenderer } from './render/renderer.js';
import { preloadSvgs } from './render/sprites.js';
import { startGameView } from './ui/game-view.js';
import { loadGame, clearGame, listLocalMaps, saveLocalMap, listLocalLevels, loadProgress, saveStars } from './storage.js';
import { loadLevel, levelGame, saveLevel, isLevelFile } from './logic/level.js';
import { levelStatus, firstUnsolved } from './logic/campaign.js';

const $ = id => document.getElementById(id);
const canvas = $('board');
const renderer = createRenderer(canvas);
addEventListener('resize', () => renderer.resize());
renderer.resize();
preloadSvgs();

export function show(name) {
  document.querySelectorAll('[data-screen]').forEach(s => s.classList.toggle('active', s.dataset.screen === name));
  if (name === 'start') $('btn-continue').hidden = !loadGame();
  if (name === 'new') openNewGame();
  if (name === 'campaign') openCampaign();
}
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => b.dataset.go === 'editor' ? openEditor() : show(b.dataset.go)));

// ---------- maps ----------
let bundled = [];
async function loadIndex() {
  try { bundled = await (await fetch('maps/index.json')).json(); } catch { bundled = []; }
}
async function allMaps() {
  if (!bundled.length) await loadIndex();
  await loadCampaign();
  const progress = loadProgress();
  // solved bundled levels with 2+ starts are also playable as multiplayer maps (classic goal)
  const solved = campaign.filter(c => progress[c.level.key] > 0 && c.json.starts.length >= 2)
    .map(c => ({ id: 'level:' + c.level.key, name: '⭐ ' + c.level.title, source: 'level', json: c.json, players: { min: 2, max: c.json.starts.length }, width: c.json.width, height: c.json.height }));
  return [
    ...bundled.map(e => ({ id: e.id, name: e.name, source: 'bundled', file: e.file, players: e.players, width: e.width, height: e.height })),
    ...solved,
    ...listLocalMaps().map(j => ({ id: 'local:' + j.id, name: j.name + ' (eigene)', source: 'local', json: j, players: { min: 2, max: j.starts.length }, width: j.width, height: j.height })),
  ];
}
async function fetchMap(entry) {
  const json = entry.source === 'local' || entry.source === 'level' ? entry.json : await (await fetch('maps/' + entry.file)).json();
  ng.level = entry.source === 'level' ? loadLevel(json).level : null;
  return loadMap(json);
}

// ---------- new game ----------
let ng = { entries: [], map: null, slots: [], seed: 1, preselect: null };

async function openNewGame() {
  ng.entries = (await allMaps()).filter(e => e.players.max >= 2);
  const sel = $('new-map');
  sel.replaceChildren(...ng.entries.map((e, i) => new Option(`${e.name} (${e.players.max} Spieler, ${e.width}×${e.height})`, i)));
  if (ng.preselect) { const i = ng.entries.findIndex(e => e.id === ng.preselect); if (i >= 0) sel.value = i; ng.preselect = null; }
  await pickMap();
}

async function pickMap() {
  const entry = ng.entries[$('new-map').value];
  if (!entry) { $('new-map-info').textContent = 'Keine Maps gefunden.'; return; }
  $('new-start').disabled = true;
  try { ng.map = await fetchMap(entry); } catch (e) { $('new-map-info').textContent = e.message; ng.map = null; return; }
  const errs = validateMap(ng.map);
  if (errs.length) { $('new-map-info').textContent = 'Diese Map ist nicht spielbar:\n' + errs.join('\n'); ng.map = null; return; }
  $('new-start').disabled = false;
  const max = Math.min(ng.map.starts.length, RULES.maxPlayers);
  $('new-map-info').textContent = ng.map.meta.author ? `von ${ng.map.meta.author}` : '';
  const count = $('new-count'), prev = Number(count.value) || 2;
  count.innerHTML = Array.from({ length: max - 1 }, (_, i) => `<option>${i + 2}</option>`).join('');
  count.value = Math.min(prev, max);
  playerRows();
}

function playerRows() {
  const n = Number($('new-count').value), box = $('new-players');
  const old = [...box.querySelectorAll('.player-row')].map(r => ({ name: r.querySelector('input').value, color: r.querySelector('.color').value, ai: r.querySelector('.ai').value }));
  box.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const row = document.createElement('div'); row.className = 'player-row';
    const color = old[i]?.color ?? PLAYER_COLORS[i];
    row.innerHTML = `<span class="swatch" style="background:${color}"></span><input type="text" maxlength="16">`
      + `<select class="color" aria-label="Farbe">${PLAYER_COLORS.map((c, j) => `<option value="${c}" ${c === color ? 'selected' : ''} style="background:${c}">${j + 1}</option>`).join('')}</select>`
      + `<select class="ai" aria-label="Spieler"><option value="">Mensch</option>${Object.entries(AI_LEVELS).map(([id, l]) => `<option value="${id}">${l.name}</option>`).join('')}</select>`;
    row.querySelector('input').value = old[i]?.name ?? `Spieler ${i + 1}`;
    row.querySelector('.ai').value = old[i]?.ai ?? '';
    row.querySelector('.color').onchange = e => { row.querySelector('.swatch').style.background = e.target.value; };
    box.append(row);
  }
  ng.seed = Date.now() | 0;
  reroll(false);
}

function reroll(newSeed = true) {
  if (!ng.map) return;
  if (newSeed) ng.seed = (ng.seed * 1103515245 + 12345) | 0;
  ng.slots = suggestStarts(ng.map, Number($('new-count').value), ng.seed);
  preview();
}

function preview() {
  const c = $('new-preview'), ctx = c.getContext('2d'), m = ng.map, { width, height } = m.meta;
  const size = Math.min(c.width / (Math.sqrt(3) * (width + 0.5)), c.height / (1.5 * height + 0.5));
  ctx.fillStyle = '#0d1520'; ctx.fillRect(0, 0, c.width, c.height);
  const COL = { sea: '#2b5d8c', lake: '#2f68a0', river: '#3d74a8', shallow: '#4d93bf', mountain: '#8b8170', forest: '#4b6b2c', hillforest: '#4f6e2f', beach: '#d9c78e', dunes: '#dcc27a', moor: '#5d6b45' };
  for (const [k, t] of Object.entries(m.tiles)) {
    const [x, y] = parseKey(k), p = hexToPixel(x, y, size);
    ctx.fillStyle = t.building ? '#eee' : COL[t.terrain] ?? '#6f9440';
    ctx.beginPath(); ctx.arc(p.x, p.y, size * 0.95, 0, 6.3); ctx.fill();
  }
  const rows = [...$('new-players').querySelectorAll('.color')];
  ng.slots.forEach((slot, i) => {
    const [x, y] = parseKey(m.starts[slot].at), p = hexToPixel(x, y, size);
    ctx.fillStyle = rows[i]?.value ?? PLAYER_COLORS[i]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(7, size * 1.6), 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#000'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(i + 1, p.x, p.y + 1);
  });
}

$('new-map').onchange = pickMap;
$('new-count').onchange = playerRows;
$('new-reroll').onclick = () => reroll(true);
$('new-players').addEventListener('change', preview);
$('new-start').onclick = () => {
  if (!ng.map) return;
  const players = [...$('new-players').querySelectorAll('.player-row')].map((r, i) => ({ name: r.querySelector('input').value.trim() || `Spieler ${i + 1}`, color: r.querySelector('.color').value, ai: r.querySelector('.ai').value || null }));
  if (new Set(players.map(p => p.color)).size !== players.length) { alert('Jeder Spieler braucht eine eigene Farbe.'); return; }
  try { play(createGame(ng.map, players, { seed: ng.seed, startSlots: ng.slots, ...(ng.level && { level: { units: ng.level.units, maxRank: ng.level.maxRank } }) })); }
  catch (err) { $('new-map-info').textContent = err.message; }
};

function play(state, opts = {}) {
  startGameView(state, { renderer, canvas, show, onExit: () => show('start'), onLevelEnd: (r, l) => levelEnd(r, l, opts), showIntro: opts.showIntro });
}

// ---------- campaign / levels ----------
let campaign = [];   // bundled levels in order: { file, json, level }
async function loadCampaign() {
  campaign = [];
  let index = [];
  try { index = await (await fetch('levels/index.json')).json(); } catch { /* offline without cache: empty list */ }
  for (const e of index) {
    try { const json = await (await fetch('levels/' + e.file)).json(); campaign.push({ file: e.file, json, level: loadLevel(json).level }); } catch { /* skip broken entry */ }
  }
}
async function openCampaign() {
  await loadCampaign();
  const progress = loadProgress(), status = levelStatus(campaign.map(c => c.level.key), progress), next = firstUnsolved(campaign.map(c => c.level.key), progress);
  const row = (label, stars, open, fn) => {
    const b = document.createElement('button'); b.className = 'btn alt'; b.disabled = !open; b.onclick = fn;
    b.innerHTML = '<span></span><span></span>'; b.firstChild.textContent = label;
    b.lastChild.textContent = !open ? '🔒' : stars === null ? '' : '★'.repeat(stars) + '☆'.repeat(3 - stars);
    return b;
  };
  $('campaign-next').hidden = next < 0;
  $('campaign-next').onclick = () => playLevel(campaign[next].json, { campaignIndex: next });
  $('campaign-list').replaceChildren(...campaign.map((c, i) => row(`${i + 1}. ${c.level.title}`, status[i].stars, status[i].open, () => playLevel(c.json, { campaignIndex: i }))));
  $('campaign-own').replaceChildren(...listLocalLevels().map(j => row(j.level?.title || j.name, null, true, () => playLevel(j, { campaignIndex: null }))));
  $('campaign-own').previousElementSibling.hidden = !$('campaign-own').children.length;
}
const loadLevelSafe = j => { try { return loadLevel(j).level; } catch { return null; } };

function playLevel(json, { campaignIndex = null, back } = {}) {
  const { map, level } = loadLevel(json);
  play(levelGame(map, level, Date.now() | 0), { showIntro: true, json, campaignIndex, back });
}

const LOSS_TEXT = { rounds: 'Die Runden sind um.', out: 'Alle deine Spieler haben aufgegeben.', lostFacility: 'Deine Sportstätte wurde übernommen.', lostUnit: 'Ein Spieler hat unterwegs aufgegeben.', waves: 'Zu viele Gegner sind durchgekommen.' };
function levelEnd(result, level, opts) {
  // a continued game has no opts: find the file and campaign index by the progress key
  let { json, campaignIndex } = opts;
  if (!json) {
    campaignIndex = campaign.findIndex(c => c.level.key === level.key);
    json = campaign[campaignIndex]?.json ?? listLocalLevels().find(j => loadLevelSafe(j)?.key === level.key);
    if (campaignIndex < 0) campaignIndex = null;
  }
  if (result.won && campaignIndex != null) saveStars(level.key, result.stars);
  const back = opts.back ?? ['Levelauswahl', () => show('campaign')];
  const buttons = [];
  if (result.won && campaignIndex != null && campaign[campaignIndex + 1]) buttons.push(['Weiter', () => playLevel(campaign[campaignIndex + 1].json, { campaignIndex: campaignIndex + 1 })]);
  if (json) buttons.push(['Nochmal', () => playLevel(json, { campaignIndex, back: opts.back }), true]);
  buttons.push([...back.slice(0, 2), true]);
  $('level-end-title').textContent = result.won ? 'Geschafft!' : 'Nicht geschafft';
  $('level-end-text').textContent = result.won ? '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars) + (result.reason === 'concede' ? '\nDein Gegner gibt auf.' : '') : LOSS_TEXT[result.reason];
  $('level-end-buttons').replaceChildren(...buttons.map(([label, fn, alt]) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = label; b.onclick = fn; return b; }));
  show('level-end');
}

$('btn-continue').onclick = async () => {
  const s = loadGame();
  if (s?.version < 4) { clearGame(); $('start-msg').textContent = 'Der Spielstand stammt aus einer älteren Version und wurde verworfen.'; show('start'); return; }
  if (s?.version !== 4 || !s.players || !s.units) { clearGame(); $('start-msg').textContent = 'Der Spielstand war beschädigt und wurde verworfen.'; show('start'); return; }
  if (s.level?.goal) await loadCampaign();
  play(s);
};

// ---------- import / editor ----------
$('import-file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    if (isLevelFile(json)) {
      const ed = await loadEditor();
      const { map, level } = ed.prepareLevelImport(json);
      $('start-msg').textContent = `Level „${level.title || map.meta.name}" importiert.`;
      return openEditor(map, level);
    }
    const map = loadMap(json);
    map.meta.id = uniqueMapId(map.meta.id, listLocalMaps().map(m => m.id));
    saveLocalMap(saveMap(map));
    const errs = validateMap(map);
    $('start-msg').textContent = `Map „${map.meta.name}" importiert.` + (errs.length ? '\nNoch nicht spielbar:\n' + errs.join('\n') : '');
    openEditorWith(map);
  } catch (err) { $('start-msg').textContent = 'Import fehlgeschlagen:\n' + err.message; }
};

let editorModule = null;
const loadEditor = async () => editorModule ??= await import('./ui/editor-view.js');
async function openEditor(map = null, level = null) {
  await loadEditor().catch(() => null);
  if (!editorModule) { $('start-msg').textContent = 'Editor kommt bald.'; show('start'); return; }
  editorModule.startEditorView(map, {
    renderer, canvas, show, level,
    onExit: () => show('start'),
    onTestPlay: (m, lv) => {
      if (lv) return playLevel(saveLevel(m, lv), { campaignIndex: null, back: ['Zurück zum Editor', () => openEditor(m, lv)] });
      saveLocalMap(editorModule.toJson(m)); ng.preselect = 'local:' + m.meta.id; show('new'); },
  });
}
const openEditorWith = map => openEditor(map);

show('start');

// ponytail: no SW on localhost?debug so scripted checks always see fresh files
if ('serviceWorker' in navigator && !location.search.includes('debug')) navigator.serviceWorker.register('sw.js').catch(() => {});
