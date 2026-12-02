# Computer Ferry and Scouting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The computer explores mainly with scout units and ferries land units with carriers when no land route exists.

**Architecture:** Both changes live in `src/logic/ai.js` on top of the existing goal field (`goalField`, one Dijkstra per unit type and call). Scouting changes the cost of unexplored tiles per type; ferrying adds `board`/`unload` candidates and carrier goals derived from the passenger's goal field.

**Tech Stack:** Vanilla JS ES modules, Node built-in test runner (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-02-computer-ferry-scouting-design.md` (extends `2026-11-06-computer-opponent-design.md`)

## Global Constraints

- No unit type names in `ai.js`; read `UNITS[type]` flags (`scout`, `carry`, `swim`, `boat`).
- State changes only through `apply`; only existing actions `board` and `unload`.
- No cheating: goal fields use only known tiles (`knownTile`) and known enemies.
- `anforderungen.md` (2.1 and 11) updated in the same commit as the behaviour; `sw.js` `CACHE` bumped.

## Review Focus

1. Carrier full / passenger just boarded (cannot unload this turn) – no illegal `unload`, turn ends. → Task 2 test `loaded carrier waits a turn before unloading`.
2. Waiting unit with no carrier anywhere – stays, no loop. → Task 2 test `stuck unit without carrier just stays`.
3. Carrier with passenger and no reachable land with goals – keeps the passenger, no throw. → covered by `every bundled map: all levels play rounds`.
4. Boat units (`boat`) and swimmers never count as "waiting for a ferry". → Task 2 test `stuck unit without carrier just stays` asserts no `board` for a swimmer.
5. All bundled maps, every level – no rejected action. → Task 2 test `every bundled map: all levels play rounds`.

---

### Task 1: Scouts explore, others prefer known goals

**Files:** Modify `src/config.js` (unit flags block near `UNITS.jogger.roadBuild`), `src/logic/ai.js` (`goalField`, `SCOUT`), `anforderungen.md` (6. Einheiten Fähigkeiten: scout note; 2.1 Erkunden line). Test: `tests/ai.test.js`.

**Interfaces:** Produces `UNITS.jogger.scout = true`, `UNITS.canoe1.scout = true`; unexplored-tile cost in `goalField`: `SCOUT = 6` for `UNITS[type].scout`, `EXPLORE = 20` otherwise.

- [ ] **Step 1: Failing test** `scout explores while a fighter heads for a known facility`: field 24×5, park at `12,2`, player 0 (`club`) has tennis at `0,2` and jogger at `0,1`; tiles with column ≤ 13 explored for player 0 (rest unknown, beyond the park); call `nextAction` twice via `step` → tennis move ends closer to `12,2`; jogger move ends closer to the nearest unexplored tile than to `12,2`… simpler assertion: with the facility owned by player 0 already (no known goal), tennis does **not** move toward unexplored if a known enemy is within 20; jogger does. Use: enemy jogger known at `10,4`, tennis targets it (distance decreases), jogger moves toward column ≥ 14 (its column grows).
- [ ] **Step 2: Run** `node --test tests/ai.test.js` → FAIL (jogger walks toward the enemy).
- [ ] **Step 3: Implement** flags and per-type unexplored cost.
- [ ] **Step 4: Run** `npm test` → pass.
- [ ] **Step 5: Commit** `feat: computer explores with scout units`

### Task 2: Ferry

**Files:** Modify `src/logic/ai.js` (context, `pullOf`, `candidates`, `production`), `anforderungen.md`, `sw.js`. Test: `tests/ai.test.js`.

**Interfaces:**
- Consumes `boardTargets(state, unitId)`, `unloadTargets(state, carrierId)`, `cargoOf`, `seats` (`transport.js`).
- `waiting(c, u)`: `!UNITS[u.type].carry && !swim && !boat` and `c.field(u.type)[u.at] === undefined`.
- Waiting unit: pull = hex distance to nearest own carrier with a free seat (`cargoOf(c).length < seats(c)`); candidate `{ type: 'board', unitId, carrierId }` for each `boardTargets`, score 8.
- Carrier with cargo: pull = goal field for the carrier type whose goals are tiles where the passenger type's field is defined; candidate `{ type: 'unload', unitId: carrierId, to }` for each `unloadTargets` tile with defined passenger field, score `20 − passengerField[to]` (> 0).
- Empty carrier and some own waiting unit: pull = hex distance to the nearest waiting unit.
- `'counter'` production: `+5` for a `carry` unit when none owned and some own unit waits.

- [ ] **Step 1: Failing tests:**
  - `stranded unit boards an adjacent carrier` – map: small island `GGG` at columns 0–2 row 1, sea, big island with neutral park at column 10; player 0 (`club`) tennis at `1,1`, lifeguard at `3,1` (shallow/sea next to it); all explored → action `board` with that carrier.
  - `loaded carrier waits a turn before unloading` – after boarding (apply `board`), `nextAction` never returns `unload` this turn; after the carrier swam next to the far island and a new turn started, action is `unload` onto a land tile.
  - `stuck unit without carrier just stays` – same island, no lifeguard, a swimmer of player 0 also there → steps reach `endTurn` within 10, no `board`.
  - `every bundled map: all levels play rounds` – each map in `maps/index.json`, players = min(4, starts), levels cycling amateur/club/national/pro, 8 rounds via `playTurn`, no throw.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` → pass; Archipel perf tests still pass.
- [ ] **Step 5: Commit** `feat: computer ferries land units with carriers`
