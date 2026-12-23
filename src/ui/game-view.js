// Hot-seat game screen: hand-over, map interaction, HUD, production, victory.
import { apply, idleUnits, idleFacilities, roadTurns, productionOptions } from '../logic/game.js';
import { reachable } from '../logic/movement.js';
import { playTargets, healTargets, hitChance } from '../logic/play.js';
import { tackleTargets } from '../logic/tackle.js';
import { boardTargets, unloadTargets, cargoOf, seats } from '../logic/transport.js';
import { mergeTargets, promoteTargets } from '../logic/merge.js';
import { visibleUnits, visibleTiles, knownOwner, effective, maxMotivation, bonus } from '../logic/vision.js';
import { nextAction } from '../logic/ai.js';
import { parseKey, hexToPixel, pixelToHex } from '../logic/hex.js';
import { UNITS, BUILDINGS, SPECIALS, TERRAIN, RANKS } from '../config.js';
import { HEX_SIZE } from '../render/renderer.js';
import { createCamera, screenToWorld, zoomAt, centerOn } from '../render/camera.js';
import { saveGame, clearGame } from '../storage.js';
import { attachInput } from './input.js';
import { buildAnim } from '../render/anim.js';
import { nextInQueue } from './next-queue.js';
import { goalLine, goalText } from '../logic/goals.js';
import { waveAhead } from '../logic/waves.js';

// respect the OS setting 'reduce motion'
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const $ = id => document.getElementById(id);

export function startGameView(initial, { renderer, canvas, show, onExit, onLevelEnd, showIntro = false }) {
  let state = initial, sel = null, pending = null, detach = null, eliminatedNote = '', tackles = {}, busy = false, merging = false, skippedQueue = [];
  // computer turns: shown from the view of the human who holds the device (null = spectate, no fog)
  // UNKNOWN: started/resumed in a computer's turn with several humans – nobody's map may show
  const UNKNOWN = -1;
  let watcher = null, spectating = false, running = true;
  const over = () => state.winner !== null || !!state.result;
  const isAI = pid => !!state.players[pid].ai;
  const humans = () => state.players.map((p, i) => p.alive && !p.ai ? i : -1).filter(i => i >= 0);
  const camera = createCamera();
  const view = { camera, state, viewer: null, selected: null, reach: [], targets: [] };

  renderer.setMap(state.tiles, state.width, state.height);
  saveGame(state);

  const viewerNow = () => isAI(state.current) ? watcher : state.current;
  const redraw = () => {
    if (viewerNow() === UNKNOWN) { view.state = null; renderer.draw({ ...view, state: null }); return; }
    Object.assign(view, { state, viewer: viewerNow() }); renderer.draw(view); goalHud(); if (!isAI(state.current)) updateNext();
  };

  function goalHud() {
    const el = $('hud-goal'), L = state.level;
    el.hidden = !L?.goal;
    if (L?.goal) el.textContent = goalLine(L, state.round);
  }
  function intro() {
    const d = $('menu-dialog'), body = $('menu-body'), L = state.level;
    body.innerHTML = '';
    const h = document.createElement('h3'); h.textContent = L.title;
    const p = document.createElement('p'); p.textContent = L.intro;
    const q = document.createElement('p'); q.textContent = goalLine(L, state.round);
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = "Los geht's"; b.onclick = () => d.close();
    body.append(h, p, q, b);
    d.showModal();
  }

  // "Next unit": cycles through own units that have not acted yet; when none is left the
  // button gives way to a "all moved" note.
  // "Next": cycles through idle units first, then idle facilities (💤)
  const todo = () => [...idleUnits(state).map(id => ({ kind: 'unit', id, at: state.units[id].at })),
    ...idleFacilities(state).map(k => ({ kind: 'facility', id: k, at: k }))];
  function updateNext() {
    const list = todo();
    $('hud-next').hidden = !list.length;
    $('hud-done').hidden = !!list.length;
    if (list.length) $('hud-next').textContent = `Nächste (${list.length})`;
  }
  function nextUnit() {
    const list = todo(), key = x => `${x.kind}:${x.id}`;
    const r = nextInQueue(list.map(key), skippedQueue, sel ? `${sel.kind}:${sel.id}` : null);
    skippedQueue = r.skipped;
    const next = list.find(x => key(x) === r.pick);
    if (!next) return;
    const [c, row] = parseKey(next.at), p = hexToPixel(c, row, HEX_SIZE);
    centerOn(camera, p.x, p.y, canvas.clientWidth, canvas.clientHeight);
    select(next.kind, next.id);
  }

  function toast(text) {
    const t = $('toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function describe(events) {
    const name = p => state.players[p].name, out = [];
    for (const e of events) {
      if (e.type === 'discovered') out.push('Gegner entdeckt!');
      if (e.type === 'takenOver') out.push(`${BUILDINGS[state.tiles[e.at].building].name} übernommen`);
      if (e.type === 'fright') out.push(`Schreck! −${e.amount} 🔋`);
      if (e.type === 'secondServe') out.push('🎾 Fehler – 2. Aufschlag');
      if (e.type === 'miss') out.push('Daneben!');
      if (e.type === 'counter') out.push('🥋 Konter!');
      if (e.type === 'tackle') out.push('🏉 Tackling!');
      if (e.type === 'healed') out.push(`➕ Behandelt: +${e.amount} 🔋`);
      if (e.type === 'whistle') out.push('📣 Pfiff! Gegner angeschlagen');
      if (e.type === 'boarded') out.push('🛟 Eingestiegen');
      if (e.type === 'merged') out.push(`🛶 ${UNITS[e.newType].name}!`);
      if (e.type === 'unlocked') out.push(`🔓 ${UNITS[e.unitType].name}${e.rank ? ' · ' + RANKS[e.rank].short : ''} jetzt direkt herstellbar`);
      if (e.type === 'promoted') out.push(`⬆️ Aufgestiegen: ${RANKS[e.rank].name}` + (e.gift && e.rank === 2 ? ` – gibt jetzt ${SPECIALS[e.gift].icon} ${SPECIALS[e.gift].name} mit` : ''));
      if (e.type === 'unloaded') out.push('🛟 Ausgestiegen');
      if (e.type === 'soaked') out.push('Eine Einheit geht baden und gibt auf');
      if (e.type === 'rescued') out.push('Eine Einheit konnte sich retten');
      if (e.type === 'roadBuilt' && state.units[e.unitId]?.owner === state.current) out.push('🛤️ Weg fertig');
      if (e.type === 'pushed') out.push('Gegner zurückgedrängt');
      if (e.type === 'blocked') out.push('Gegner konnte nicht ausweichen');
      if (e.type === 'marking') out.push('Manndeckung – Halt!');
      if (e.type === 'waveThrough') out.push('🏆 Ein Gegner ist durchgekommen!');
      if (e.type === 'retired') out.push('🏠 Eine Einheit gibt den Sport auf');
      if (e.type === 'eliminated') out.push(`${name(e.player)} ist ausgeschieden`);
      if (e.type === 'buff') out.push(`${SPECIALS[e.special].icon} ${SPECIALS[e.special].name}!`);
      if (e.type === 'produced' && state.units[e.unitId]?.owner === state.current) out.push(`${UNITS[state.units[e.unitId].type].name} ist bereit`);
    }
    if (out.length) toast(out.join('\n'));
  }

  // next goal of a sequence: a dialog (children could miss a toast)
  function goalReached(events) {
    if (!events.some(e => e.type === 'goalReached') || over()) return;
    const d = $('menu-dialog'), body = $('menu-body'), p = document.createElement('p'), b = document.createElement('button');
    p.textContent = 'Super! ' + goalText(state.level.goal);
    b.className = 'btn'; b.textContent = 'Weiter'; b.onclick = () => d.close();
    body.innerHTML = ''; body.append(p, b); d.showModal();
  }

  function act(action) {
    try {
      const before = state;
      const r = apply(state, action);
      state = r.state;
      // terrain is pre-rendered: repaint when a road appeared
      if (r.events.some(e => e.type === 'roadBuilt')) renderer.setMap(state.tiles, state.width, state.height);
      saveGame(state);
      // end of turn: nothing of the previous player may leak past the hand-over;
      // eliminations are shown on the hand-over screen instead
      if (action.type === 'endTurn') {
        eliminatedNote = r.events.filter(e => e.type === 'eliminated').map(e => `${state.players[e.player].name} ist ausgeschieden`).join('\n');
      } else describe(r.events);
      goalReached(r.events);
      // play the action (input is blocked meanwhile); victory waits for the last hit
      const a = action.type === 'endTurn' ? null : buildAnim(before, state, action, r.events, { size: HEX_SIZE, reduced: REDUCED });
      if (a?.duration) {
        busy = true; Object.assign(view, { state, viewer: state.current });
        renderer.play(a).then(() => { busy = false; if (over()) victory(); else redraw(); });
        return r.events;
      }
      if (over()) return victory();
      return r.events;
    } catch (err) { toast(err.message); return null; }
  }

  // ---------- selection ----------
  function select(kind, id) {
    sel = kind ? { kind, id } : null; pending = null; tackles = {}; merging = false;
    view.reach = []; view.targets = []; view.heals = []; view.boards = []; view.unloads = []; view.follows = []; view.chances = {}; view.selected = null; view.path = null; view.pathColor = null;
    if (kind === 'unit') {
      const u = state.units[id];
      view.selected = u.at;
      if (u.owner === state.current) {
        if (!u.hasPlayed && !u.playsUsed && u.movesLeft > 0) view.reach = Object.keys(reachable(state, id));
        if (!u.hasMoved && !u.hasPlayed) view.targets = playTargets(state, id);
        if (UNITS[u.type].hit) view.chances = Object.fromEntries(view.targets.map(t => [t, Math.round(hitChance(u, state.units[t]) * 100)]));
        tackles = tackleTargets(state, id);
        view.targets = [...view.targets, ...Object.keys(tackles)];
        view.heals = healTargets(state, id);
        view.boards = boardTargets(state, id);       // carriers to climb aboard (green)
        view.unloads = unloadTargets(state, id);     // tiles where the cargo can step off (green)
        if (state.follow?.unitId === id) view.follows = Object.keys(state.follow.options);   // optional free step (yellow)
      }
    }
    if (kind === 'facility') view.selected = id;
    info(); redraw();
  }

  function info() {
    const box = $('hud-info');
    box.innerHTML = '';
    if (!sel) { box.innerHTML = `<span class="hint">Einheit oder Sportstätte antippen</span>`; return; }
    const div = document.createElement('div'), title = document.createElement('div'), line = document.createElement('div');
    title.className = 'title'; div.append(title, line); box.append(div);
    if (sel.kind === 'unit') {
      const u = state.units[sel.id], cfg = UNITS[u.type], mine = u.owner === state.current;
      const buffs = u.buffs.map(b => `${SPECIALS[b.special].icon}${b.turns}`).join(' ');
      const range = effective(u, 'range');
      // ranked units: "Tennisspieler · ★ Club" with the long rank name as tooltip
      const rank = cfg.ranked ? RANKS[u.rank ?? 0] : null;
      title.textContent = cfg.name + (rank ? ` · ${rank.badge ? rank.badge + ' ' : ''}${rank.short}` : '') + (mine ? '' : ` (${state.players[u.owner].name})`);
      if (rank) title.title = rank.name;
      line.textContent = `🔋 ${u.motivation}/${maxMotivation(u)} · 💪 ${effective(u, 'power')} · 😌 ${effective(u, 'calm')} · 👟 ${mine ? u.movesLeft + '/' : ''}${effective(u, 'move')}${range ? ` · 🎯 ${range}` : ''} ${buffs}`;
      if (cfg.multiMove) line.textContent += ' · 🔁 kann mehrmals ziehen';
      if (cfg.marking) line.textContent += ' · 🧱 Manndeckung: Gegner, die ein Nachbarfeld betreten, müssen anhalten';
      if (cfg.counter) line.textContent += ' · 🥋 kontert';
      if (cfg.tackle) line.textContent += ' · 🏉 Tackling (mind. 2 Felder Anlauf)';
      if (cfg.hit) line.textContent += ' · 🎯 trifft ' + cfg.hit.map(h => Math.round(h * 100) + '%').join('/') + (cfg.hit.length > 1 ? ' (1/2/3 Felder)' : '') + (cfg.secondServe ? `, 2. Aufschlag ${Math.round(cfg.secondServe * 100)}%` : '') + (cfg.closeBonus ? ` · direkt daneben +${Math.round(cfg.closeBonus * 100)}% Schreck` : '');
      if (mine && state.follow?.unitId === u.id) line.textContent += ' · gelbes Feld antippen zum Nachlaufen (freiwillig)';
      if (cfg.splash) line.textContent += ' · 💥 Kugel trifft auch den Gegner dahinter (halbe Kraft)';
      if (cfg.climb) line.textContent += ' · 🧗 klettert; auf dem Berg +2 Sicht; bergab +1 Stärke/Reichweite';
      if (cfg.swim) line.textContent += ' · 🏊 schwimmt; an Land langsam';
      if (cfg.plays > 1) line.textContent += ` · 🏓 ${cfg.plays}× anspielen pro Zug` + (mine && u.playsUsed && !u.hasPlayed ? ` (noch ${cfg.plays - u.playsUsed})` : '');
      if (cfg.heal) {
        const per = 1 + bonus(u, 'treats'), done = (u.treated ?? []).length;
        line.textContent += ` · ➕ behandelt Nachbarn (+${cfg.heal + bonus(u, 'heal')} 🔋` + (per > 1 ? `, ${per} pro Zug` : '') + ')';
        if (u.gift && bonus(u, 'gift')) line.textContent += ` · gibt ${SPECIALS[u.gift].icon} ${SPECIALS[u.gift].name} mit`;
        if (mine && done && done < per && !u.hasPlayed) line.textContent += ` · noch ${per - done} Behandlung`;
      }
      if (cfg.whistle) line.textContent += ' · 📣 Trillerpfeife: kein Schreck, Ziel angeschlagen' + (bonus(u, 'hurtAdjacent') ? ' (direkt daneben: 1 Schreck)' : '');
      if (cfg.carry) {
        const load = cargoOf(u), free = seats(u) - load.length;
        line.textContent += load.length ? ` · 🛟 trägt ${load.map(c => UNITS[c.type].name).join(' + ')}` + (load.some(c => !c.justBoarded) ? ' – grünes Feld antippen zum Aussteigen' : ' (Aussteigen nächsten Zug)') : '';
        line.textContent += free > 0 ? ` · 🛟 ${free} ${free === 1 ? 'Platz' : 'Plätze'} frei` : '';
      }
      if (mine && boardTargets(state, u.id).length) line.textContent += ' · grünen Rettungsschwimmer antippen zum Einsteigen';
      if (u.dazedNow || u.dazed) line.textContent += u.dazedNow ? ' · 🤕 angeschlagen: kein Anspielen, halbe Bewegung' : ' · 🤕 nächste Runde angeschlagen';
      if (u.retreatTo && mine) line.textContent += ' · nur zurück möglich';
      if (mine && pending) { const b = document.createElement('b'); b.textContent = tackles && Object.values(tackles).some(p => p[p.length - 1] === pending) ? 'Nochmal tippen zum Tackling' : 'Nochmal tippen zum Bewegen'; div.append(b); }
      // merge (canoes) / promote (ranked units): button arms the mode, then tap a green partner
      if ((cfg.mergeInto || cfg.ranked) && mine) {
        const kind = cfg.mergeInto ? 'merge' : 'promote';
        const partners = kind === 'merge' ? mergeTargets(state, u.id) : promoteTargets(state, u.id);
        const into = kind === 'merge' ? UNITS[cfg.mergeInto].name : RANKS[(u.rank ?? 0) + 1]?.short;
        if (u.mergeLock) line.textContent += kind === 'merge' ? ' · 🛶 wird umgebaut – diese Runde unbeweglich' : ' · 🏋️ Trainingslager – diese Runde unbeweglich';
        else if (partners.length) {
          const btn = document.createElement('button'); btn.className = 'chip' + (merging ? ' on' : '');
          btn.textContent = merging ? 'Partner antippen …' : `${kind === 'merge' ? '🛶' : '⬆️'} Zusammenlegen → ${into}`;
          btn.onclick = () => {
            merging = !merging;
            if (merging && partners.length === 1) { if (act({ type: kind, unitId: u.id, withId: partners[0] })) select('unit', partners[0]); merging = false; return; }
            view.boards = merging ? partners : []; info(); redraw();
          };
          div.append(btn);
        }
      }
      // jogger road work
      if (cfg.roadBuild && mine) {
        const tile = state.tiles[u.at], turns = roadTurns(u, tile);
        const btn = document.createElement('button'); btn.className = 'chip';
        if (u.building) {
          line.textContent += ` · 🛤️ baut Weg: noch ${u.building.left} ${u.building.left === 1 ? 'Runde' : 'Runden'}`;
          btn.textContent = 'Bau abbrechen';
          btn.onclick = () => { if (act({ type: 'cancelRoad', unitId: u.id })) select('unit', u.id); };
          div.append(btn);
        } else if (turns && !tile.road && !tile.building && !u.hasMoved && !u.hasPlayed && !u.playsUsed) {
          btn.textContent = `🛤️ Weg anlegen (${turns} ${turns === 1 ? "Runde" : "Runden"})`;
          btn.onclick = () => { if (act({ type: 'buildRoad', unitId: u.id })) select('unit', u.id); };
          div.append(btn);
        }
      }
      return;
    }
    const f = state.facilities[sel.id], b = BUILDINGS[f.type], mine = f.owner === state.current;
    const owner = knownOwner(state, state.current, sel.id);
    title.textContent = b.name;
    if (!mine) line.textContent = owner === null ? 'Neutral – mit einer Einheit übernehmen' : `Gehört ${state.players[owner].name}`;
    else if (!b.produces.length) line.textContent = 'Stellt im Moment nichts her';
    else {
      line.textContent = f.producing ? `Baut ${UNITS[f.producing].name}${f.rank ? ' · ' + RANKS[f.rank].short : ''}: ${f.progress}/${f.needed}` : f.paused ? 'Pausiert – Einheit wählen, um weiterzumachen' : 'Keine Produktion';
      const chips = document.createElement('div'); chips.className = 'chips';
      // Freizeit always; higher ranks / canoe sizes once reached by merging manually
      for (const { unitType: type, rank, time: t } of productionOptions(state, state.current, sel.id)) {
        const label = UNITS[type].name + (rank ? ` · ${RANKS[rank].badge} ${RANKS[rank].short}` : '');
        const c = document.createElement('button'); c.className = 'chip' + (f.producing === type && (f.rank ?? 0) === rank ? ' on' : '');
        c.textContent = t === null ? `${label} (Limit)` : `${label} · ${t} Züge`;
        c.disabled = t === null;
        c.onclick = () => { act({ type: 'produce', at: sel.id, unitType: type, rank }); select('facility', sel.id); };
        chips.append(c);
      }
      // pause: deliberately idle (e.g. near the unit cap) – no 💤, skipped by 'Nächste'
      const pause = document.createElement('button'); pause.className = 'chip' + (f.paused ? ' on' : '');
      pause.textContent = f.paused ? '⏸ Pausiert' : '⏸ Pause';
      pause.disabled = !!f.paused;
      pause.onclick = () => { act({ type: 'pause', at: sel.id }); select('facility', sel.id); };
      chips.append(pause);
      div.append(chips);
    }
  }

  // ---------- taps ----------
  function tap(sx, sy) {
    const w = screenToWorld(camera, sx, sy), k = pixelToHex(w.x, w.y, HEX_SIZE);
    if (!state.tiles[k]) return select(null);
    const seenUnit = visibleUnits(state, state.current).find(u => u.at === k);
    const me = sel?.kind === 'unit' ? state.units[sel.id] : null;
    const mine = me && me.owner === state.current;

    if (mine && merging && view.boards.includes(seenUnit?.id)) {
      merging = false;
      const ev = act({ type: UNITS[me.type].mergeInto ? 'merge' : 'promote', unitId: me.id, withId: seenUnit.id });
      if (ev) select('unit', seenUnit.id);
      return;
    }
    merging = false;
    if (mine && view.boards.includes(seenUnit?.id)) {
      const ev = act({ type: 'board', unitId: me.id, carrierId: seenUnit.id });
      if (ev) select('unit', seenUnit.id);
      return;
    }
    if (mine && view.unloads.includes(k) && !seenUnit) {
      const ev = act({ type: 'unload', unitId: me.id, to: k });
      if (ev) select('unit', me.id);
      return;
    }
    if (mine && view.follows.includes(k)) {
      const ev = act({ type: 'follow', unitId: me.id, to: k });
      if (ev && !over()) select('unit', me.id);
      return;
    }
    if (mine && view.heals.includes(seenUnit?.id)) {
      const ev = act({ type: 'heal', unitId: me.id, targetId: seenUnit.id });
      if (ev) select('unit', me.id);
      return;
    }
    if (mine && seenUnit && tackles[seenUnit.id]) {
      // tackle: first tap shows the run-up, second tap charges
      if (pending !== k) {
        pending = k; view.path = tackles[seenUnit.id]; view.pathColor = '#ff3b30';
        info(); redraw(); toast('Nochmal tippen zum Tackling');
        return;
      }
      $('toast').classList.remove('show');
      const ev = act({ type: 'tackle', unitId: me.id, path: tackles[seenUnit.id] });
      if (ev && !over()) select(state.units[me.id] ? 'unit' : null, me.id);
      return;
    }
    if (mine && seenUnit && view.targets.includes(seenUnit.id)) {
      const ev = act({ type: 'play', unitId: me.id, targetId: seenUnit.id });
      if (ev) select(state.units[me.id] ? 'unit' : null, me.id);
      return;
    }
    if (mine && view.reach.includes(k)) {
      if (pending !== k) {
        pending = k; view.pathColor = null;
        view.path = reachable(state, me.id)[k];
        info(); redraw(); toast('Nochmal tippen zum Bewegen');
        return;
      }
      const path = reachable(state, me.id)[k];
      $('toast').classList.remove('show');
      const ev = act({ type: 'move', unitId: me.id, path });
      if (ev && !over()) select('unit', me.id);
      return;
    }
    // second tap on a selected unit standing on a facility switches to the facility
    if (seenUnit && !(sel?.kind === 'unit' && sel.id === seenUnit.id && state.facilities[k])) return select('unit', seenUnit.id);
    if (state.facilities[k] && state.explored[state.current][k]) return select('facility', k);
    select(null);
  }

  // ---------- turn flow ----------
  // centre on all own units and facilities; the first time, zoom out (not below 0.5) until they fit
  let fitted = false;
  function focusCurrent() {
    const pid = state.current;
    const keys = [...Object.values(state.units).filter(x => x.owner === pid).map(x => x.at),
      ...Object.keys(state.facilities).filter(k => state.facilities[k].owner === pid)];
    if (!keys.length) return;
    const ps = keys.map(k => { const [c, r] = parseKey(k); return hexToPixel(c, r, HEX_SIZE); });
    const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (!fitted) {
      fitted = true;
      const pad = HEX_SIZE * 4, fit = Math.min(canvas.clientWidth / (x1 - x0 + pad), (canvas.clientHeight - 180) / (y1 - y0 + pad));
      camera.zoom = Math.max(0.5, Math.min(camera.zoom, fit));
    }
    centerOn(camera, (x0 + x1) / 2, (y0 + y1) / 2, canvas.clientWidth, canvas.clientHeight);
  }

  function handoff() {
    sel = null; pending = null;
    const p = state.players[state.current];
    $('handoff').style.background = p.color;
    $('handoff-name').textContent = p.name;
    $('handoff-round').textContent = state.round;
    $('handoff-note').textContent = eliminatedNote; eliminatedNote = '';
    clearTimeout(toast.timer); $('toast').classList.remove('show');
    view.state = null; view.viewer = state.current;  // never draw the map behind the hand-over
    renderer.draw({ ...view, state: null });
    show('handoff');
  }

  // ---------- computer turns ----------
  function passTurn() {
    if (over()) return;
    if (isAI(state.current)) return computerTurn();
    if (state.current === watcher) beginTurn(); else handoff();
  }

  function computerTurn() {
    show('game');
    busy = true; sel = null; pending = null;
    Object.assign(view, { selected: null, reach: [], targets: [], heals: [], boards: [], unloads: [], follows: [], chances: {}, path: null });
    const p = state.players[state.current];
    $('hud-dot').style.background = p.color;
    $('hud-name').textContent = `🤖 ${p.name} spielt …`;
    $('hud-round').textContent = state.round;
    $('hud-next').hidden = true; $('hud-done').hidden = true; $('hud-end').disabled = true;
    $('hud-info').innerHTML = '';
    redraw();
    setTimeout(computerStep, 0);
  }

  // where an action happens, before and after (for "can the watcher see it?")
  const spots = (s, a) => [a.at, a.to, s.units[a.unitId]?.at, s.units[a.targetId]?.at, a.path?.at(-1)].filter(Boolean);

  function computerStep() {
    if (!running || over()) return;
    if (!isAI(state.current)) { busy = false; $('hud-end').disabled = false; return passTurn(); }
    if (!spectating && !humans().length) return noHumansLeft();
    const pid = state.current, before = state;
    let r;
    try {
      const { action, notes } = nextAction(state, pid);
      const noted = apply(state, { type: 'notes', pid, notes }).state;
      r = { action, ...apply(noted, action) };
    } catch (err) {
      console.error(err);   // never get stuck: a broken computer move just ends its turn
      r = { action: { type: 'endTurn' }, ...apply(state, { type: 'endTurn' }) };
    }
    state = r.state;
    if (r.events.some(e => e.type === 'roadBuilt')) renderer.setMap(state.tiles, state.width, state.height);
    saveGame(state);
    if (r.action.type === 'endTurn') {
      const out = r.events.filter(e => e.type === 'eliminated').map(e => `${state.players[e.player].name} ist ausgeschieden`);
      if (out.length) eliminatedNote = [eliminatedNote, ...out].filter(Boolean).join('\n');
      if (over()) return victory();
      // next is a human: straight to the hand-over, never draw their view for the old holder
      if (!isAI(state.current)) { busy = false; $('hud-end').disabled = false; return passTurn(); }
      if (isAI(state.current)) { const n = state.players[state.current]; $('hud-dot').style.background = n.color; $('hud-name').textContent = `🤖 ${n.name} spielt …`; $('hud-round').textContent = state.round; }
      redraw();
      return setTimeout(computerStep, 0);
    }
    if (watcher === UNKNOWN) return over() ? victory() : setTimeout(computerStep, 0);
    const seen = watcher === null ? null : [visibleTiles(before, watcher), visibleTiles(state, watcher)];
    const visible = !seen || state.players[pid].wave || spots(before, r.action).some(k => seen[0].has(k)) || spots(state, r.action).some(k => seen[1].has(k));
    if (!visible) return over() ? victory() : setTimeout(computerStep, 0);
    describe(r.events); goalReached(r.events);
    const a = buildAnim(before, state, r.action, r.events, { size: HEX_SIZE, reduced: REDUCED });
    Object.assign(view, { state, viewer: watcher });
    const next = () => { if (!running) return; if (over()) victory(); else { redraw(); setTimeout(computerStep, 0); } };
    if (a?.duration) renderer.play(a).then(next); else next();
  }

  function noHumansLeft() {
    const d = $('menu-dialog'), body = $('menu-body');
    body.innerHTML = '<p>Kein Mensch mehr im Spiel</p>';
    const btn = (label, fn, alt) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = label; b.onclick = () => { d.close(); fn(); }; body.append(b); };
    btn('Weiter zuschauen', () => { spectating = true; watcher = null; redraw(); setTimeout(computerStep, 0); });
    btn('Hauptmenü', leave, true);
    d.showModal();
  }

  function leave() { running = false; detach?.(); onExit(); }

  function beginTurn() {
    show('game');
    watcher = state.current; busy = false; $('hud-end').disabled = false;
    const ahead = waveAhead(state);
    const note = [eliminatedNote, ahead && `Nächste Runde kommt Welle ${ahead}!`].filter(Boolean).join('\n'); eliminatedNote = '';
    if (note) toast(note);
    skippedQueue = [];   // skips only last for the current turn
    const p = state.players[state.current];
    $('hud-dot').style.background = p.color;
    $('hud-name').textContent = p.name;
    $('hud-round').textContent = state.round;
    focusCurrent();
    select(null);
  }

  function victory() {
    running = false;
    clearGame();
    detach?.();
    if (state.result) {
      renderer.draw({ ...view, state, viewer: null, reach: [], targets: [], selected: null });
      return onLevelEnd(state.result, state.level);
    }
    $('victory-name').textContent = state.players[state.winner].name;
    renderer.draw({ ...view, state, viewer: null, reach: [], targets: [], selected: null });
    show('victory');
  }

  $('handoff').onclick = beginTurn;
  $('hud-next').onclick = () => { if (!busy) nextUnit(); };
  $('hud-end').onclick = () => {
    if (busy) return;
    const pid = state.current, ev = act({ type: 'endTurn' });
    if (ev && !over()) { watcher = pid; passTurn(); }
  };
  $('hud-menu').onclick = () => {
    const d = $('menu-dialog'), body = $('menu-body');
    body.innerHTML = '';
    const btn = (label, fn, alt) => { const b = document.createElement('button'); b.className = 'btn' + (alt ? ' alt' : ''); b.textContent = label; b.onclick = () => { d.close(); fn(); }; body.append(b); };
    btn('Weiterspielen', () => {});
    if (state.level?.goal) btn('Ziel', intro, true);
    btn('Zum Hauptmenü (Spiel bleibt gespeichert)', leave, true);
    btn('Spiel aufgeben und löschen', () => { if (confirm('Spiel wirklich löschen?')) { clearGame(); leave(); } }, true);
    d.showModal();
  };

  detach = attachInput(canvas, {
    onTap: (x, y) => { if (!busy && document.querySelector('[data-screen="game"].active')) tap(x, y); },
    onPan: (dx, dy) => { camera.x -= dx / camera.zoom; camera.y -= dy / camera.zoom; redraw(); },
    onZoom: (f, x, y) => { zoomAt(camera, f, x, y); redraw(); },
  });

  // ponytail: test hook for scripted browser checks, only with ?debug
  if (location.search.includes('debug')) window.__sbi = {
    get state() { return state; }, view,
    screenOf: k => { const [c, r] = parseKey(k), p = hexToPixel(c, r, HEX_SIZE); return [(p.x - camera.x) * camera.zoom, (p.y - camera.y) * camera.zoom + canvas.getBoundingClientRect().top]; },
  };

  // start / continue: a computer's turn runs right away (watched by the first human, if any);
  // a single human never needs the hand-over screen
  const people = humans();
  if (showIntro && state.level?.goal) intro();
  if (isAI(state.current)) { watcher = people.length > 1 ? UNKNOWN : people[0] ?? null; computerTurn(); }
  else if (people.length === 1) beginTurn();
  else handoff();
}
