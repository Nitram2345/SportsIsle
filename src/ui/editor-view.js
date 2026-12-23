// Map editor: paint layers, start points with line-ups, import/export, test play.
import { createEmptyMap, loadMap, saveMap, validateMap, canPlace, uniqueMapId, applyShallows } from '../logic/map.js';
import { pixelToHex, parseKey, hexToPixel } from '../logic/hex.js';
import { TERRAIN, BUILDINGS, SPECIALS, UNITS, RULES, RANKS, AI_LEVELS } from '../config.js';
import { loadLevel, saveLevel, validateLevel, levelHash, newLevel, isLevelFile } from '../logic/level.js';
import { HEX_SIZE } from '../render/renderer.js';
import { createCamera, screenToWorld, zoomAt, centerOn } from '../render/camera.js';
import { saveLocalMap, listLocalMaps, saveLocalLevel, listLocalLevels } from '../storage.js';
import { attachInput } from './input.js';

const $ = id => document.getElementById(id);
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';

export const toJson = m => saveMap(m);

// Level file from the start menu or the editor: the user decides whether an existing level with the same id is replaced.
export function prepareLevelImport(json) {
  const { map, level } = loadLevel(json);
  const taken = listLocalLevels().map(x => x.id);
  if (taken.includes(map.meta.id) && !confirm('Vorhandenes Level ersetzen?')) map.meta.id = uniqueMapId(map.meta.id, taken);
  saveLocalLevel(saveLevel(map, level));
  return { map, level };
}

const SW = {
  grass: '#6f9440', steppe: '#a3a058', beach: '#d9c78e', dunes: '#dcc27a', hillgrass: '#7f9a46', hill: '#8d9a4c', forest: '#4b6b2c',
  hillforest: '#4f6e2f', moor: '#5d6b45', mountain: '#8b8170', river: '#3d74a8', lake: '#2f68a0', sea: '#2b5d8c', shallow: '#4d93bf',
};

export function startEditorView(initial, { renderer, canvas, show, onExit, onTestPlay, level: initialLevel = null }) {
  let map = initial, level = initialLevel, tool = null, detach = null, saveTimer = null, assignFor = null, lastPainted = null;
  const camera = createCamera();
  const view = { camera, state: null, viewer: null, starts: [] };
  const restart = (m, lv = null) => startEditorView(m, { renderer, canvas, show, onExit, onTestPlay, level: lv });
  const persist = () => level ? saveLocalLevel(saveLevel(map, level)) : saveLocalMap(saveMap(map));

  function newMapDialog() {
    const d = $('menu-dialog'), body = $('menu-body');
    body.innerHTML = `<h3 style="margin:0">Neue Map</h3>
      <div class="chips"><label><input type="radio" name="nm-kind" value="map" checked> Map</label> <label><input type="radio" name="nm-kind" value="level"> Level</label></div>
      <label>Name <input type="text" id="nm-name" value="Meine Insel" maxlength="40"></label>
      <label>Breite (6–40) <input type="number" id="nm-w" value="16" min="6" max="40"></label>
      <label>Höhe (6–40) <input type="number" id="nm-h" value="12" min="6" max="40"></label>`;
    const row = document.createElement('div'); row.className = 'row';
    const cancel = Object.assign(document.createElement('button'), { className: 'btn alt small', textContent: 'Abbrechen' });
    const ok = Object.assign(document.createElement('button'), { className: 'btn small', textContent: 'Erstellen' });
    row.append(cancel, ok); body.append(row);
    cancel.onclick = () => { d.close(); onExit(); };
    ok.onclick = () => {
      const clamp = v => Math.min(40, Math.max(6, Math.round(Number(v) || 12)));
      const name = $('nm-name').value.trim() || 'Meine Insel';
      const isLevel = document.querySelector('input[name=nm-kind]:checked').value === 'level';
      const id = uniqueMapId(slug(name), (isLevel ? listLocalLevels() : listLocalMaps()).map(m => m.id));
      map = createEmptyMap({ id, name, author: '', width: clamp($('nm-w').value), height: clamp($('nm-h').value) });
      level = isLevel ? newLevel(map) : null;
      d.close(); begin();
    };
    d.showModal();
  }

  function begin() {
    show('editor');
    $('ed-name').value = map.meta.name;
    // id stays stable on rename (it is the storage key); export file name uses it too
    $('ed-name').oninput = () => { map.meta.name = $('ed-name').value; changed(false); };
    renderer.setMap(map.tiles, map.meta.width, map.meta.height);
    const { w, h } = renderer.worldSize();
    camera.zoom = Math.max(0.4, Math.min(1.2, canvas.clientWidth / w, (canvas.clientHeight - 140) / h));
    centerOn(camera, w / 2, h / 2, canvas.clientWidth, canvas.clientHeight);
    buildTools();
    selectTool({ layer: 'terrain', value: 'forest' });
    detach = attachInput(canvas, {
      onTap: (x, y) => paint(x, y, true),
      onPaint: (x, y) => paint(x, y, false),
      onPan: (dx, dy) => { camera.x -= dx / camera.zoom; camera.y -= dy / camera.zoom; redraw(); },
      onZoom: (f, x, y) => { zoomAt(camera, f, x, y); redraw(); },
      mode: () => (tool && ['terrain', 'road', 'building', 'special'].includes(tool.layer) ? 'paint' : 'pan'),
    });
    redraw();
  }

  const redraw = () => { view.starts = map.starts; view.goalTiles = level ? level.goals[0].tiles : null; renderer.draw(view); };

  function toast(text) {
    const t = $('ed-toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function changed(terrainChanged = true) {
    if (terrainChanged) { applyShallows(map); renderer.setMap(map.tiles, map.meta.width, map.meta.height); }
    redraw();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 1000);
  }

  // ---------- tools ----------
  function buildTools() {
    const bar = $('ed-tools'); bar.innerHTML = '';
    const group = items => { const g = document.createElement('div'); g.className = 'tool-group'; items.forEach(i => g.append(i)); bar.append(g); };
    const btn = (label, t, inner = '') => {
      const b = document.createElement('button'); b.className = 'tool'; b.innerHTML = `${inner}<span>${label}</span>`;
      b.onclick = () => selectTool(t, b); b.dataset.tool = `${t.layer}:${t.value ?? 'none'}`; return b;
    };
    group([btn('Hand', { layer: 'pan' }, '<span style="font-size:18px">✋</span>')]);
    group(Object.entries(TERRAIN).map(([id, t]) => btn(t.name.replace('hügeliges ', 'hüg. ').replace('hügeliger ', 'hüg. '), { layer: 'terrain', value: id }, `<span class="sw" style="background:${SW[id]}"></span>`)));
    group([btn('Straße', { layer: 'road', value: true }, '<span class="sw" style="background:#b5a17a;height:6px;margin:6px 0"></span>'),
           btn('Str. weg', { layer: 'road', value: false }, '<span style="font-size:16px">🚫</span>')]);
    group([...Object.entries(BUILDINGS).map(([id, b]) => btn(b.name.replace('Tischtennishalle', 'Tischtennis'), { layer: 'building', value: id }, `<img src="${b.svg}" alt="">`)),
           btn('Bau weg', { layer: 'building', value: null }, '<span style="font-size:16px">🚫</span>')]);
    group([...Object.entries(SPECIALS).map(([id, s]) => btn(s.name, { layer: 'special', value: id }, `<span style="font-size:18px">${s.icon}</span>`)),
           btn('Sonder weg', { layer: 'special', value: null }, '<span style="font-size:16px">🚫</span>')]);
    group([btn('Start', { layer: 'start' }, '<span style="font-size:18px">🚩</span>')]);
    if (level) group([btn('Ziel-Felder', { layer: 'goal' }, '<span style="font-size:18px">🚩</span>'), btn('Level', { layer: 'settings' }, '<span style="font-size:18px">⚙️</span>')]);
  }

  function selectTool(t, el) {
    tool = t; assignFor = null; $('ed-panel').hidden = true; $('ed-panel').classList.remove('lv');
    document.querySelectorAll('#ed-tools .tool').forEach(b => b.classList.toggle('on', b.dataset.tool === `${t.layer}:${t.value ?? 'none'}`));
    el?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    if (t.layer === 'goal') toast('Tippe auf Felder: Ziel-Feld setzen oder entfernen');
    if (t.layer === 'settings') levelPanel();
    if (t.layer === 'start') toast('Tippe auf ein Feld: Startpunkt setzen oder bearbeiten');
  }

  // ---------- painting ----------
  function hexAt(sx, sy) {
    const w = screenToWorld(camera, sx, sy), k = pixelToHex(w.x, w.y, HEX_SIZE);
    return map.tiles[k] ? k : null;
  }

  function paint(sx, sy, isTap) {
    const k = hexAt(sx, sy);
    if (!k) return;
    if (assignFor !== null) return assignFacility(k);
    if (!tool || tool.layer === 'pan' || tool.layer === 'settings') return;
    if (tool.layer === 'goal') { if (isTap) toggleGoal(k); return; }
    if (tool.layer === 'start') { if (isTap) startTap(k); return; }
    if (!isTap && k === lastPainted) return;
    lastPainted = k;
    const t = map.tiles[k];
    if (tool.layer === 'terrain') {
      if (t.terrain === tool.value) return;
      t.terrain = tool.value;
      if (t.building && !canPlace(t, t.building)) { dropBuilding(k); toast('Bebauung entfernt – hier nicht erlaubt'); }
      if (!TERRAIN[t.terrain].passable) { t.road = false; }
    } else if (tool.layer === 'road') {
      if (tool.value && !TERRAIN[t.terrain].passable) return toast('Keine Straße auf Wasser');
      if (t.road === tool.value) return;
      t.road = tool.value;
    } else if (tool.layer === 'building') {
      if (tool.value === null) { if (!t.building) return; dropBuilding(k); }
      else {
        if (!canPlace(t, tool.value)) return toast(`${BUILDINGS[tool.value].name} ist auf ${TERRAIN[t.terrain].name} nicht erlaubt`);
        if (t.building === tool.value) return;
        if (t.building) dropBuilding(k);
        t.building = tool.value;
      }
    } else if (tool.layer === 'special') {
      if (t.special === tool.value) return;
      t.special = tool.value;
    }
    changed();
  }

  function dropBuilding(k) {
    map.tiles[k].building = null;
    for (const s of map.starts) s.facilities = s.facilities.filter(f => f !== k);
  }

  // ---------- start points ----------
  function startTap(k) {
    const i = map.starts.findIndex(s => s.at === k);
    if (i >= 0) return startPanel(i);
    if (!TERRAIN[map.tiles[k].terrain].passable) return toast('Startpunkt muss begehbar sein');
    if (map.starts.length >= RULES.maxPlayers) return toast(`Höchstens ${RULES.maxPlayers} Startpunkte`);
    map.starts.push({ at: k, units: ['jogger'], facilities: [] });
    level?.slots.push(level.slots.includes(null) ? 'amateur' : null);
    changed(false);
    startPanel(map.starts.length - 1);
  }

  function startPanel(i) {
    const s = map.starts[i], p = $('ed-panel');
    p.hidden = false; p.innerHTML = '';
    const h = document.createElement('h3'); h.textContent = `Startpunkt ${i + 1}`; p.append(h);
    const list = document.createElement('div');
    list.innerHTML = '<b>Einheiten:</b> ' + (s.units.length ? s.units.map(u => UNITS[u].name).join(', ') : '–');
    p.append(list);
    const chips = (label, items) => {
      const box = document.createElement('div'); box.className = 'chips';
      box.innerHTML = `<span style="align-self:center">${label}</span>`;
      items.forEach(([text, fn]) => { const c = document.createElement('button'); c.className = 'chip'; c.textContent = text; c.onclick = fn; box.append(c); });
      p.append(box);
    };
    chips('+', Object.entries(UNITS).map(([id, u]) => [u.name, () => { s.units.push(id); changed(false); startPanel(i); }]));
    if (s.units.length) chips('−', s.units.map((u, j) => [UNITS[u].name, () => { s.units.splice(j, 1); changed(false); startPanel(i); }]));
    const fac = document.createElement('div');
    fac.innerHTML = '<b>Sportstätten:</b> ' + (s.facilities.length ? s.facilities.map(f => BUILDINGS[map.tiles[f].building].name).join(', ') : '–');
    p.append(fac);
    chips('', [
      ['Sportstätte zuordnen', () => { assignFor = i; p.hidden = true; toast('Tippe auf eine Sportstätte'); }],
      ...(s.facilities.length ? [['Zuordnungen löschen', () => { s.facilities = []; changed(false); startPanel(i); }]] : []),
    ]);
    chips('', [
      ['Startpunkt löschen', () => { map.starts.splice(i, 1); level?.slots.splice(i, 1); p.hidden = true; changed(false); }],
      ['Fertig', () => { p.hidden = true; assignFor = null; }],
    ]);
  }

// ---------- level mode ----------
  function toggleGoal(k) {
    const t = level.goals[0].tiles, i = t.indexOf(k);
    if (i >= 0) t.splice(i, 1); else t.push(k);
    changed(false);
  }

  function levelPanel() {
    const p = $('ed-panel'), g = level.goals[0];
    p.hidden = false; p.classList.add('lv');
    const sel = (id, opts, cur) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    p.innerHTML = `<h3>Level-Einstellungen</h3>
      <div>Kennung: <code id="lv-hash"></code></div>
      <label>Eigene Kennung <input type="text" id="lv-over" maxlength="40"></label>
      <small>nur ausfüllen, wenn Spieler ihren Fortschritt behalten sollen</small>
      <label>Titel <input type="text" id="lv-title" maxlength="40"></label>
      <label>Einleitung <textarea id="lv-intro" maxlength="200" rows="3"></textarea></label>
      <label>Ziel ${sel('lv-goal', [['retire', 'Alle zum Aufgeben bringen'], ['reach', 'Ankommen'], ['takeOver', 'Sportstätte übernehmen'], ['hold', 'Durchhalten']], g.type)}</label>
      <label id="lv-who-row">Wer muss ankommen? ${sel('lv-who', [['all', 'Alle Start-Einheiten'], ['torch', 'Nur Fackelträger']], g.who ?? 'all')}</label>
      <label id="lv-until-row">Durchhalten bis Runde <input type="number" id="lv-until" min="1"></label>
      <label>Runden (leer = ohne Limit) <input type="number" id="lv-rounds" min="1"></label>
      <div id="lv-stars-row"><label>★★★ bis Runde <input type="number" id="lv-s3" min="1"></label>
        <label>★★ bis Runde <input type="number" id="lv-s2" min="1"></label></div>
      <label><input type="checkbox" id="lv-hide"> Zielfahnen im Nebel verstecken</label>
      <label>Höchste Stufe ${sel('lv-rank', RANKS.map((r, i) => [i, r.short]), level.maxRank)}</label>
      <div><b>Erlaubte Einheiten:</b><div class="chips" id="lv-units"></div></div>
      <div><b>Startpunkte:</b><div id="lv-slots"></div></div>
      <div class="chips"><button class="chip" id="lv-done">Fertig</button></div>`;
    const $$ = id => p.querySelector('#' + id);
    $$('lv-over').value = level.hashOverwrite ?? ''; $$('lv-title').value = level.title; $$('lv-intro').value = level.intro;
    $$('lv-until').value = g.until ?? ''; $$('lv-rounds').value = level.rounds ?? '';
    $$('lv-s3').value = level.stars?.[0] ?? ''; $$('lv-s2').value = level.stars?.[1] ?? '';
    const num = id => { const v = parseInt($$(id).value, 10); return v > 0 ? v : null; };
    const sync = () => {
      $$('lv-who-row').hidden = g.type !== 'reach'; $$('lv-until-row').hidden = g.type !== 'hold'; $$('lv-stars-row').hidden = g.type === 'hold';
      $$('lv-hash').textContent = levelHash(saveLevel(map, level));
    };
    const upd = fn => () => { fn(); sync(); changed(false); };
    $$('lv-over').oninput = upd(() => { level.hashOverwrite = $$('lv-over').value.trim() || null; });
    $$('lv-title').oninput = upd(() => { level.title = $$('lv-title').value; });
    $$('lv-intro').oninput = upd(() => { level.intro = $$('lv-intro').value; });
    $$('lv-goal').onchange = upd(() => {
      g.type = $$('lv-goal').value;
      if (g.type === 'reach') g.who ??= 'all'; else delete g.who;
      if (g.type === 'hold') g.until ??= 5; else delete g.until;
      $$('lv-who').value = g.who ?? 'all'; $$('lv-until').value = g.until ?? '';
    });
    $$('lv-who').onchange = upd(() => { g.who = $$('lv-who').value; });
    $$('lv-until').oninput = upd(() => { g.until = num('lv-until'); });
    $$('lv-rounds').oninput = upd(() => { level.rounds = num('lv-rounds'); });
    const stars = upd(() => { const a = num('lv-s3'), b = num('lv-s2'); level.stars = a && b ? [a, b] : null; });
    $$('lv-s3').oninput = stars; $$('lv-s2').oninput = stars;
    $$('lv-hide').checked = !!level.hideFlags; $$('lv-hide').onchange = upd(() => { level.hideFlags = $$('lv-hide').checked; });
    $$('lv-rank').onchange = upd(() => { level.maxRank = Number($$('lv-rank').value); });
    const types = Object.keys(UNITS).filter(u => u !== 'torchbearer');
    const unitChips = () => {
      const on = level.units ?? types;
      $$('lv-units').replaceChildren(...types.map(u => {
        const c = Object.assign(document.createElement('button'), { className: 'chip' + (on.includes(u) ? ' on' : ''), textContent: UNITS[u].name });
        c.onclick = () => {
          const next = on.includes(u) ? on.filter(x => x !== u) : [...on, u];
          level.units = next.length === types.length ? null : next; sync(); changed(false); unitChips();
        };
        return c;
      }));
    };
    unitChips();
    $$('lv-slots').replaceChildren(...level.slots.map((s, i) => {
      const row = document.createElement('label'); row.style.display = 'block';
      row.innerHTML = `Start ${i + 1} ${sel('lv-slot' + i, [['', 'Mensch'], ...Object.entries(AI_LEVELS).map(([id, a]) => [id, a.name])], s ?? '')}`;
      row.querySelector('select').onchange = upd(() => { level.slots[i] = row.querySelector('select').value || null; });
      return row;
    }));
    $$('lv-done').onclick = () => { p.hidden = true; };
    sync();
  }


  function assignFacility(k) {
    const i = assignFor; assignFor = null;
    const b = BUILDINGS[map.tiles[k].building];
    if (!b?.takeable) { toast('Das ist keine Sportstätte'); return startPanel(i); }
    for (const s of map.starts) s.facilities = s.facilities.filter(f => f !== k);
    map.starts[i].facilities.push(k);
    changed(false); startPanel(i);
  }

  // ---------- menu ----------
  $('ed-menu').onclick = () => {
    const d = $('menu-dialog'), body = $('menu-body');
    body.innerHTML = '';
    const btn = (label, fn, alt) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = label; b.onclick = () => { d.close(); fn(); }; body.append(b); };
    btn('Weiter bearbeiten', () => {});
    btn('Testspiel', () => {
      const errs = level ? validateLevel(map, level) : validateMap(map);
      if (errs.length) return alertErrors(errs);
      finish(); onTestPlay(map, level);
    });
    btn('Exportieren (Datei)', exportMap, true);
    btn('Map importieren', () => $('ed-import').click(), true);
    if (!level) btn('Als Level speichern', () => {
      const copy = loadMap(saveMap(map)), taken = listLocalLevels().map(x => x.id);
      copy.meta.id = uniqueMapId(copy.meta.id, taken);
      finish(); const lv = newLevel(copy); saveLocalLevel(saveLevel(copy, lv)); restart(copy, lv);
    }, true);
    if (location.search.includes('debug')) btn('Mitgeliefertes Level öffnen', openBundled, true);
    btn('Neue Map', () => { finish(); restart(null); }, true);
    btn('Zum Hauptmenü', () => { finish(); onExit(); }, true);
    d.showModal();
  };

  // ponytail: author mode (?debug) only; bundled levels are opened by hand
  async function openBundled() {
    const d = $('menu-dialog'), body = $('menu-body');
    body.innerHTML = '<h3>Mitgeliefertes Level öffnen</h3>';
    try {
      for (const e of await (await fetch('levels/index.json')).json()) {
        const b = Object.assign(document.createElement('button'), { className: 'btn alt', textContent: e.file });
        b.onclick = async () => {
          d.close(); const { map: m, level: lv } = loadLevel(await (await fetch('levels/' + e.file)).json());
          finish(); saveLocalLevel(saveLevel(m, lv)); restart(m, lv);
        };
        body.append(b);
      }
    } catch (err) { body.append(err.message); }
    d.showModal();
  }

  function alertErrors(errs) { alert((level ? 'Das Level ist noch nicht spielbar:\n\n' : 'Die Map ist noch nicht spielbar:\n\n') + errs.join('\n')); }

  function exportMap() {
    const errs = level ? validateLevel(map, level) : validateMap(map);
    if (errs.length) return alertErrors(errs);
    const json = level ? saveLevel(map, level) : saveMap(map);
    persist();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(json, null, 1)], { type: 'application/json' }));
    a.download = `${json.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`${json.id}.json gespeichert`);
  }

  let imp = $('ed-import');
  if (!imp) { imp = Object.assign(document.createElement('input'), { type: 'file', id: 'ed-import', accept: '.json,application/json', hidden: true }); document.body.append(imp); }
  imp.onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (isLevelFile(json)) { const r = prepareLevelImport(json); finish(); return restart(r.map, r.level); }
      const m = loadMap(json);
      m.meta.id = uniqueMapId(m.meta.id, listLocalMaps().map(x => x.id));
      saveLocalMap(saveMap(m));
      finish();
      restart(m);
    } catch (err) { alert('Import fehlgeschlagen:\n' + err.message); }
  };

  function finish() {
    detach?.(); detach = null;
    clearTimeout(saveTimer);
    if (map) persist();
    $('ed-panel').hidden = true; $('ed-panel').classList.remove('lv');
  }

  if (map) begin(); else newMapDialog();

  // ponytail: test hook for scripted browser checks, only with ?debug
  if (location.search.includes('debug')) window.__ed = {
    get map() { return map; },
    screenOf: k => { const [c, r] = parseKey(k), p = hexToPixel(c, r, HEX_SIZE); return [(p.x - camera.x) * camera.zoom, (p.y - camera.y) * camera.zoom + canvas.getBoundingClientRect().top]; },
  };
}
