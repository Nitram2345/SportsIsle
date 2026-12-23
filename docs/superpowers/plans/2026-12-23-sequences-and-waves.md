# Level sequences and waves implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Levels with a list of goals one after another (incl. waypoints) and a new goal type `waves` (tower-defense style), in the logic, the UI, the editor and the campaign.

**Architecture:** The level block gets `goals: [...]`. `checkLevel` in `src/logic/goals.js` works on the active goal (`state.level.goalIndex`) and moves to the next one. Waves live in a new `src/logic/waves.js`: spawning, leaks, won/lost. They belong to an extra player "Wellen" that `createGame` appends. A `wave` controller in `src/logic/ai.js` moves its units along the path.

**Tech Stack:** Vanilla JS ES modules, Node test runner (`npm test`), headless Chrome driver in `.superpowers/` for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-23-sequences-and-waves-design.md` (including the section "Calls after the builder check")

## Global Constraints

- Pure logic in `src/logic/`, every change goes through `apply()`. Gameplay values in `src/config.js` (`RULES.waveLives = 3`, max 8 units per wave, `lives` 1–5).
- File format: `level.goals` is an array. An old `level.goal` is converted on load to `goals: [goal]`. `saveLevel` writes only `goals`. The hash covers `goals`; all level hashes change once (accepted).
- `state.level.goal` always points to the active goal (shortcut for the HUD and renderer). The new fields are `goals`, `goalIndex`, `goalStart`, `leaks`, `wavesSpawned`.
- The wave player: `{ name: 'Wellen', ai: 'wave', wave: true, color: first PLAYER_COLORS entry not used by the others }`, always last.
  - It never takes over, is never eliminated, and is ignored by `retire`, the concession, `idle*` and the AI context of other players.
- Spawning at the **end** of the wave player's turn; new units only act in its next turn. Wave units and the path are always visible to the human.
- Stars: if the last goal is `waves` → by leaks (`lives` 3: 0 → 3, 1 → 2, 2 → 1, 3 → lost). Otherwise by round as before.
- German texts:
  - HUD: `Ziel ${i}/${n}: ` prefix; `🌊 Welle ${k}/${m} · nächste in ${r} Runden` / `🌊 Letzte Welle`, followed by ` · ` + `'🏆'.repeat(lives - leaks)`
  - goal-reached dialog: `'Super! '` + text of the next goal, button `'Weiter'`
  - toast: `` `Nächste Runde kommt Welle ${k}!` ``
  - loss: `'Zu viele Gegner sind durchgekommen.'`
- Sports words only (`tests/language.test.js`): no "Angriff"/"Invasion". Mobile 412 px.
- Every task: `npm test` green → commit; each message ends with a blank line and `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Bump the `sw.js` CACHE once in Task 5. Add new `src/` files to the SHELL.

## Review Focus

1. **Wave-only level** (one human + the wave player) does not end in round 1, and doesn't end after a wave until all waves have come. Test in Task 2.
2. **Blocked path:** wave units that can't get on wait and play human units in reach. There's no crash and no endless loop in `nextAction` (it ends with `endTurn`). Test in Task 3.
3. **Old level files with `goal`** load, validate and play (conversion). Test in Task 1.
4. **A wave unit standing on a facility at its turn end** doesn't take it over. Test in Task 2.
5. **Saving and continuing mid-sequence or mid-waves** keeps `goalIndex`, `leaks` and `wavesSpawned` (JSON round trip). Test in Task 2.

---

### Task 1: Goal list (sequence, waypoints)

**Files:** Modify `src/logic/level.js` (load/save/hash/validate/newLevel), `src/logic/goals.js` (`checkLevel`, `goalLine`), `src/logic/game.js` (`createGame`: `goals`, `goalIndex: 0`, `goalStart: 1`, activate the first goal). Test: `tests/level-goals.test.js`, `tests/level-file.test.js`.

**Interfaces:**
- Produces:
  - `activateGoal(state, index)` (in `goals.js`). It sets `goalIndex`, `goalStart = state.round` and `goal = goals[index]`; for `reach` it sets the escort from the living human units (`who`); for `hold` with `for` it sets `until = round + for`; for `waves` it sets `leaks = 0` and `wavesSpawned = 0` (Task 2 uses these).
  - The event `{ type: 'goalReached', index }` (index of the goal just reached).
  - `goalLine(level, round)` with the `Ziel i/n: ` prefix when `goals.length > 1`. When the goal has a `text`, the line uses that text instead of the default.
- [ ] **Step 1: Failing tests:**
  - `old goal field loads as goals [goal]`: a `sample()` file with `level.goal` gives `loadLevel(...).level.goals.length === 1`, and `saveLevel` writes `goals` and no `goal`.
  - `sequence: reaching goal 1 activates goal 2, only the last wins`: two `reach` goals with different tiles. After goal 1, `goalReached{index:0}`, `state.level.goalIndex === 1`, no `levelWon`. After goal 2, `levelWon`.
  - `takeOver then reach (level 12 shape)`: the escort of the reach goal is the human units alive at activation, including a unit produced before it.
  - `hold with for counts from activation`: goal 2 `hold {for: 2}` activated in round 3 → `until === 5`.
  - `validateLevel`: empty `goals` → message containing "Ziel"; `text` > 80 → "kurz"; `for: 0` → "Runden".
  - `goalLine` with 3 goals starts with `🏁 Ziel 2/3: ` on the second goal.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. Existing tests stay green (single-goal levels behave as before). **Step 4:** `npm test` → PASS. Regenerate the campaign levels (`node tools/gen-campaign.mjs`) so the stored hashes match; the generator must write `goals`. **Step 5:** Commit `feat: level goal sequences`.

### Task 2: Waves – rules and wave player

**Files:** Create `src/logic/waves.js`; Modify `src/logic/game.js` (append the wave player in `createGame`; skip `takeOver` for `wave` players in `endTurn`; skip the wave player in `checkElimination`; call `spawnDue(state, events)` at the end of the wave player's turn, before the turn passes on), `src/logic/goals.js` (`GOALS.waves`, stars by leaks, `retire`/concession without the wave player), `src/logic/level.js` (validate `waves`), `src/logic/vision.js` (wave units always visible to everyone: `visibleUnits` includes units whose owner has `wave: true`), `src/config.js` (`RULES.waveLives`), `sw.js` (SHELL). Test: `tests/waves.test.js`.

**Interfaces:**
- Produces in `waves.js`:
  - `wavePlayer(state) -> index | -1`
  - `spawnDue(state, events)`: spawns every wave with `goalStart + after === state.round` that hasn't been spawned yet; units on `path[0]` + `freeTilesNear`, `pathIndex: 1`, `wave: true`; event `{ type: 'waveStarted', wave: k }`
  - `waveThrough(state, unit, events)`: removes the unit, `leaks++`, event `{ type: 'waveThrough', unitId }`
  - `wavesDone(state) -> bool`: all waves spawned and no wave units left
  - `starsForLeaks(lives, leaks) -> 0..3` (0 = lost)
- `GOALS.waves`: `won = wavesDone`, `lost = leaks >= lives ? 'waves' : null`.
- [ ] **Step 1: Failing tests** in `tests/waves.test.js` (a small grass map, path `[[0,2],[5,2],[9,2]]`, one human with 4 units, `waves: [{ after: 1, units: ['jogger','jogger','jogger'] }]`):
  - `level with waves gets a wave player as last player, never eliminated` (also no `levelWon`/`levelLost` after `endTurn` in round 1 → Review Focus 1)
  - `wave spawns at end of the wave turn of round 1+after, on path start`: event `waveStarted`, 3 units with `wave: true` near `[0,2]`, `hasPlayed`/`movesLeft` irrelevant; they only act in the next wave turn
  - `waveThrough counts leaks; 3 leaks lose with reason waves`
  - `all waves spawned and gone -> levelWon with stars by leaks`: `starsForLeaks(3,0)=3, (3,1)=2, (3,2)=1, (3,3)=0`
  - `wave unit on a facility does not take it over` (Review Focus 4)
  - `retire and concession ignore the wave player`
  - `wave units are visible to the human in fog`
  - `JSON round trip keeps goalIndex, leaks, wavesSpawned` (Review Focus 5)
  - `validateLevel` for waves: path < 2 → "Pfad"; non-walkable waypoint → "begehbar"; 0 or 9 units → "1 bis 8"; `after` not increasing → "nach"; `lives` 6 → "Pokal"
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npm test` → PASS. **Step 5:** Commit `feat: wave goal and wave player`.

### Task 3: Wave controller and play UI

**Files:** Modify `src/logic/ai.js` (`nextAction`: branch for `players[pid].ai === 'wave'`), `src/ui/game-view.js` (HUD wave line, goal-reached dialog, wave toast, loss text `waves`), `src/render/renderer.js` (path as a dashed line in the wave colour, start/exit markers while a `waves` goal is active; flags only for the active goal), `src/main.js` (end-screen text for `reason: 'waves'`). Test: `tests/waves.test.js` (controller).

**Interfaces:**
- The controller per wave unit (unit-id order):
  1. A play target among human units (`playTargets`) → play the one with the least motivation.
  2. Otherwise move along `reachable` toward `path[pathIndex]` (the tile of the reachable set with the smallest remaining path cost to the target); on the waypoint, `pathIndex++` (on the unit, through the move action, so it stays pure: `pathIndex` is updated in `doMove` when `unit.wave` and `at === path[pathIndex]`).
  3. On the exit (the last waypoint) after the move → `waveThrough` (in `doMove` / after the move in `apply`).
  4. Nothing possible → mark it done.
  When all units are done → `endTurn`.
- [ ] **Step 1: Failing tests:**
  - `wave units walk the path toward the exit` (after a few wave turns their position comes closer to `[9,2]`, through `[5,2]`)
  - `wave unit plays a human unit in reach instead of walking`
  - `wave unit reaching the exit leaks`
  - `blocked path: wave units wait and the wave turn still ends` (Review Focus 2: `playTurn` returns with the current player changed, no exception)
- [ ] **Step 2:** FAIL → **Step 3:** implement the controller → **Step 4:** PASS.
- [ ] **Step 5:** Build the UI parts (texts from the Global Constraints). Browser check at 412 px with a hand-made wave level (generated with a throwaway script under `.superpowers/` via `saveLevel`), played through the campaign's "Eigene Levels" (set `si.levels`) or `?debug`:
  - path visible
  - toast before the wave
  - HUD `🌊 Welle 1/1 · …🏆🏆🏆`
  - wave units walk
  - win screen
  Use the server `node .superpowers/serve.mjs` in the background and stop exactly its PID at the end. Driver: `node --experimental-websocket .superpowers/drive.mjs`.
- [ ] **Step 6:** `npm test` → PASS. Commit `feat: wave controller and wave UI`.

### Task 4: Editor – goal list, path tool, waves

**Files:** Modify `src/ui/editor-view.js`, `src/logic/level.js` (`newLevel` with `goals: [{ type: 'retire', tiles: [] }]`), `style.css`, `anforderungen.md` (editor section). Test: `tests/level-file.test.js` (`newLevel` shape).

- [ ] **Step 1:** Adjust the `newLevel` test (`goals` instead of `goal`) → FAIL → implement → PASS.
- [ ] **Step 2:** Panel:
  - **goal list:** a row per goal with type, `text`, the type fields (`who`; `until`/`for`), ↑ ↓ ✕, `'+ Ziel'`, and a radio "bearbeiten"
  - the "🚩 Ziel-Felder" tool applies to the goal being edited
  - new tool **"🌊 Pfad"**, only for a `waves` goal: a tap appends a waypoint, tapping the last waypoint removes it
  - wave rows: "nach N Runden", a count per unit type (jogger/golfer/tennis/… from `UNITS` without `torchbearer`), rank 0–3, `'+ Welle'`, ✕; plus the field "Pokale" (`lives`, 1–5)
  - the renderer shows the path in the editor
- [ ] **Step 3: Browser check:** create a new level with two goals (waves + takeOver), set the path, set up a wave, test play → the wave comes, `goalReached` dialog, second goal. Screenshot `ed-waves`.
- [ ] **Step 4:** `npm test` → PASS, update `anforderungen.md` (editor section). Commit `feat: editor goal list, path tool and waves`.

### Task 5: Campaign – level 12 as a sequence, levels 21–23, docs

**Files:** Modify `tools/gen-campaign.mjs` (goal list and waves support in the generator and its simulation bot), `levels/*` (regenerate), `tests/bundled-levels.test.js` (23 levels, ids `01-` … `23-`), `anforderungen.md` (section 8a: sequences, waves, stars by leaks; campaign table with 21–23; level 12 new), `sw.js` (CACHE +1).

- [ ] **Step 1:** Change the test to 23 → FAIL.
- [ ] **Step 2:** Generator:
  - level 12 = `[takeOver park, reach flag]` with texts
  - **21** "Die erste Welle": 1 wave of 3 joggers (`after: 2`), the player starts with 4 units (2 golfers, 2 joggers) plus a park (`units: ['jogger']`), `lives: 3`
  - **22** "Drei Fahnen": 3 `reach` goals one after another, only joggers
  - **23** "Erst halten, dann holen": 2 small waves (2 and 3 joggers), then `takeOver` of a facility
  Simulation bot: for waves, place units next to the path and play wave units; follow the goal list. All seeds must win, stars as suggested; for wave levels 3 stars = no leak in the median.
- [ ] **Step 3:** `node tools/gen-campaign.mjs` → all won. `npm test` → PASS.
- [ ] **Step 4:** Browser check at 412 px: play level 21 through the campaign to "Geschafft!", and level 12 to the second goal (dialog "Super! …").
- [ ] **Step 5:** Update `anforderungen.md`, bump the CACHE. Commit `feat: campaign with sequences and waves (levels 12, 21-23)`.
