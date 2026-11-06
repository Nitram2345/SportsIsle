# Computer Opponent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any seat can be a rule-based computer player with four fair difficulty levels.

**Architecture:** A pure module `src/logic/ai.js` answers "what is the next action for player `pid`?" one action at a time; the game view applies it through the normal `apply()`, animates it if the watching human can see it, and asks again until the computer ends its turn. The computer's private notes (remembered enemies, units already handled this turn, its own dice) live in `state.players[pid].notes` and are written through a new `apply` action, so they are saved like everything else. All level differences are numbers in `AI_LEVELS` in `src/config.js`.

**Tech Stack:** Vanilla JS ES modules, Node built-in test runner (`npm test`), no dependencies.

**Spec:** `docs/superpowers/specs/2026-11-06-computer-opponent-design.md`

## Global Constraints

- No cheating: the computer sees only its own fog, except: level `pro` knows the whole map terrain; levels `club`, `national`, `pro` remember enemy units they saw. Normal production speed, no bonus stats.
- State changes only through `apply(state, action)`; `src/logic/` stays pure (no DOM).
- No AI/LLM, no network.
- No unit type names in `ai.js`: decisions read `UNITS[type]` fields (`range`, `hit`, `heal`, `whistle`, `carry`, `ram`, `follow`, `boat`, `swim`, `mergeInto`, `ranked`, `helper`, `atk`, `def`, `hp`, `move`).
- Level ids and German names: `amateur` „Einfacher Amateur“, `club` „Club Spieler“, `national` „Nationaler Held“, `pro` „Internationale Spitze“.
- Player record: `ai: null | 'amateur' | 'club' | 'national' | 'pro'`; missing field = human (old saves).
- Planning randomness never touches `state.rng` (the real attack dice); the computer has its own seeded `notes.rng`.
- `anforderungen.md` updated in the same commit as the behaviour; new files added to `SHELL` in `sw.js` and `CACHE` bumped.

## Review Focus

1. A computer unit with no sensible or legal action (blocked, dazed, building a road, in a zone, wading) – the turn must still end; never an endless loop or a thrown error. → Task 3 test `stuck units: turn always ends`.
2. 16 players on the 40×36 Archipel map – one computer turn must stay quick. → Task 4 test `pro turn on archipel stays fast`.
3. Unit cap reached / facility cannot produce anything – production choice must not throw. → Task 4 test `production at the unit cap does not throw`.
4. Game saved and reloaded while it is a computer's turn – the computer continues instead of waiting for a tap. → Task 5 manual check step.
5. Old save without `ai` / `notes` fields – loads as all humans, computer code tolerates missing `notes`. → Task 1 test `old players without ai are humans`.

---

### Task 1: Levels config, player `ai` field, `notes` action

**Files:**
- Modify: `src/config.js` (append `AI_LEVELS`)
- Modify: `src/logic/game.js` (`createGame` players map; new `apply` case)
- Test: `tests/ai.test.js` (create)

**Interfaces:**
- Produces: `AI_LEVELS` (ordered object, ids above) – each `{ name, randomness, idleChance, mergeChance, memory, mapKnown, follow, danger, focus, coordinated, production }`:

  | id | randomness | idleChance | mergeChance | memory | mapKnown | follow | danger | focus | coordinated | production |
  |---|---|---|---|---|---|---|---|---|---|---|
  | amateur | 0.5 | 0.2 | 0.3 | false | false | false | 0 | 0 | false | `'random'` |
  | club | 0.1 | 0 | 1 | true | false | true | 0.2 | 0 | false | `'cheap'` |
  | national | 0 | 0 | 1 | true | false | true | 1 | 1 | false | `'counter'` |
  | pro | 0 | 0 | 1 | true | true | true | 1 | 1.5 | true | `'counter'` |

  (`randomness`: share of decisions taken at random among legal ones; `idleChance`: a unit just stays; `mergeChance`: chance to merge/promote when a partner stands next to it — the amateur only merges with partners already adjacent, never walks to one; `danger`: weight of threat on a tile; `focus`: bonus for hitting already hurt targets. Exact weights may be tuned during Task 4.)
- Produces: `createGame` keeps `ai` from input players: `players: [{ name, color, ai? }]` → `{ name, color, alive: true, ai: p.ai ?? null }`.
- Produces: action `{ type: 'notes', pid, notes }` – sets `state.players[pid].notes = notes`; only allowed when `state.players[pid].ai`; produces no events; does not count as the "next action" for the follow offer (keep `s.follow` untouched for this action type).

- [ ] **Step 1: Write failing tests** in `tests/ai.test.js`:
  - `config: four levels in order` – `Object.keys(AI_LEVELS)` deep-equals `['amateur','club','national','pro']`; names equal the German names above; `AI_LEVELS.pro.mapKnown === true`, others false; `AI_LEVELS.amateur.memory === false`, others true.
  - `createGame keeps ai per player` – players `[{name:'A',color:c0,ai:'club'},{name:'B',color:c1}]` → `state.players[0].ai === 'club'`, `state.players[1].ai === null`.
  - `old players without ai are humans` – delete `ai` from a player, then `apply(s, {type:'notes', pid, notes:{}})` throws; `apply` of a normal `endTurn` works.
  - `notes action stores notes and keeps a follow offer` – set `s.follow = { unitId: 1, options: {} }`, apply notes → `state.players[0].notes` deep-equals given notes, `state.follow` unchanged.
- [ ] **Step 2: Run** `node --test tests/ai.test.js` → FAIL (`AI_LEVELS` not exported).
- [ ] **Step 3: Implement** config, `createGame` change, `case 'notes'` in `apply` (restore `s.follow = follow` for this case).
- [ ] **Step 4: Run** `npm test` → all pass.
- [ ] **Step 5: Commit** `feat: computer levels config and player notes`

---

### Task 2: What the computer knows – `observe`

**Files:**
- Create: `src/logic/ai.js`
- Test: `tests/ai.test.js`

**Interfaces:**
- Consumes: `AI_LEVELS`, `visibleTiles`, `visibleUnits` (`src/logic/vision.js`), `random` (`src/logic/rng.js`).
- Produces:
  - `observe(state, pid) -> notes` – returns fresh notes for the player's current turn (does not mutate). Notes shape: `{ rng: number, turn: number, done: string[], seen: { [unitId]: { type, owner, at, hp, rank } } }`.
    - `turn` = `state.round * 100 + pid`; if it differs from the stored one, `done` resets to `[]`.
    - `rng` starts as `(state.rng ^ (pid + 1) * 0x9E3779B1) | 0` when missing.
    - `seen`: visible enemy units overwrite their entry; an entry whose `at` is visible but no longer holds that unit is deleted; killed units (not in `state.units` and their tile visible) deleted. Level without `memory`: `seen` holds only currently visible enemies.
  - `knownTile(state, pid, k) -> boolean` – `AI_LEVELS[level].mapKnown || state.explored[pid][k]`.
  - `knownEnemies(state, pid, notes) -> [{ id, type, owner, at, hp, rank, visible }]` – visible enemies plus remembered ones (`visible: false`).

- [ ] **Step 1: Write failing tests:**
  - `club remembers an enemy that left sight; amateur forgets it` – 2-player row map, own tennis at `0,0` (sight 2), enemy jogger at `2,0`; observe; move enemy to `10,0` directly in state; observe again with previous notes stored → club: `seen[id].at === '2,0'`; amateur: `seen` has no entry.
  - `remembered unit dropped when its tile is seen empty` – after the above (club), the enemy is out of sight but its old tile `2,0` is visible and empty → entry deleted on the next observe.
  - `done resets on a new turn` – notes with `turn` of last round and `done:['5']` → observe returns `done: []`.
  - `pro knows unexplored terrain, club does not` – fresh game: `knownTile(s, 0, farKey)` is true for `pro`, false for `club`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run** `npm test` → pass.
- [ ] **Step 5: Commit** `feat: computer player observation and memory`

---

### Task 3: Unit decisions – `nextAction`

**Files:**
- Modify: `src/logic/ai.js`
- Test: `tests/ai.test.js`

**Interfaces:**
- Consumes: `observe`, `knownEnemies`, `knownTile`; `reachable` (`movement.js`), `attackTargets`, `damage`, `hitChance`, `healTargets` (`combat.js`), `ramTargets` (`ram.js`), `mergeTargets`, `promoteTargets` (`merge.js`), `distance`, `neighbors` (`hex.js`), `effective`, `maxHp` (`vision.js`).
- Produces: `nextAction(state, pid) -> { action, notes }` – `action` is one legal action for `apply`, or `{ type: 'endTurn' }`; `notes` is the updated notes (caller stores them via the `notes` action before applying `action`). Never throws for a valid state.

Decision order per call (first that yields an action wins):
1. **Follow offer** (`state.follow?.unitId` is own unit): if level `follow` is true, take the offered tile with the best tile score (below) if it beats staying; else skip (do nothing, the offer simply lapses with the next action).
2. **Unit actions:** candidate units = own units not in `notes.done`, not `building`, not `mergeLock`. Non-coordinated levels take units in id order and decide for the first one; `coordinated` (pro) scores the best action of every candidate and takes the global best. A unit with no chosen action is pushed to `notes.done`.
   Per unit, candidates and scores:
   - **attack** each `attackTargets` id: `damage × hitChance` (whistle: `effective(target,'atk')` as value of silencing it), `+ maxHp(target)` bonus if it kills, `+ focus × (1 − hp/maxHp)` × 5; pro additionally `+3` for a whistle on a target other own units can still attack this turn.
   - **ram** each `ramTargets` path: same as attack with `damage`, no hit chance.
   - **heal** each `healTargets` id: missing hp + 3 if dazed.
   - **merge/promote** a partner from `mergeTargets`/`promoteTargets`: score 4; amateur only with probability `mergeChance` (rolled on `notes.rng`).
   - **move** each `reachable` destination: tile score − current tile score, must be > 0.
   - **stay**: 0.
   Tile score for unit `u` on `k`: `+10` if a capturable facility not owned by `pid` stands on `k`; `−danger × threat(k)` where threat = sum over `knownEnemies` that could hit `k` next turn (`distance ≤ enemy move + range`) of their `atk`; goal pull `−distance(k, goal)`, where goal = nearest of: known enemy (units with `atk > 0`), known not-owned facility, or — if neither is known — nearest tile `!knownTile` (scouting; prefer units with the highest `move` for scouting). Hurt units (`hp < maxHp/2`) with danger weight > 0 pull toward the nearest own unit with `heal` instead.
   - `randomness`: with that probability pick a random candidate with score ≥ 0 instead of the best; `idleChance`: with that probability the unit just goes to `done`.
3. **Production** (Task 4).
4. Otherwise `{ type: 'endTurn' }`.

Guard: if `notes.done` already holds every own unit, go to step 3 directly.

- [ ] **Step 1: Write failing tests** (2-player maps via `gameFrom`, player 0 `ai` set by `s.players[0].ai = level`; helper `step(s)` = run `nextAction`, apply `notes` then the action, return new state):
  - `club attacks the target it can knock out` – own golfer, two enemies in range, one at 1 hp → action `attack` with that `targetId`.
  - `national prefers a safe tile over a threatened one` – unit choosing between two equal-distance destinations, one next to 3 visible enemy hockey players → chooses the other.
  - `captures a free facility in reach` – neutral facility two tiles away, nothing else known → move action ending on it.
  - `scouts when nothing is known` (club) – only unexplored tiles ahead → move action toward the nearest unexplored tile (distance to it decreases).
  - `amateur sometimes merges an adjacent partner` – two adjacent rank-0 tennis players; over seeds 1..20 of `notes.rng`, at least one `promote` action and at least one non-promote action.
  - `uses the follow offer only from club up` – after a hit with a follow offer: club returns `follow`; amateur never returns `follow` (seeds 1..10).
  - `stuck units: turn always ends` – own units: dazed tennis with no targets, jogger building a road, soccer player boxed in by own units; repeatedly `step` → reaches `endTurn` within 20 steps, no throw.
  - `every action is legal` – on `maps/duell.json` with both players `club`, 10 rounds via `step`; wrapping each `apply` in no try/catch – any throw fails the test.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `nextAction` as described. Cache per call: `knownEnemies` and the threat map computed once per call, not per tile.
- [ ] **Step 4: Run** `npm test` → pass.
- [ ] **Step 5: Commit** `feat: computer player unit decisions`

---

### Task 4: Production and full-game checks

**Files:**
- Modify: `src/logic/ai.js`
- Test: `tests/ai.test.js`

**Interfaces:**
- Consumes: `productionOptions`, `idleFacilities` (`game.js`).
- Produces: production step inside `nextAction`: for each own facility in `idleFacilities(state)` (current player = `pid`), choose among `productionOptions(state, pid, at)` with `time !== null`; if none, `{ type: 'pause', at }`. Choice by level `production`:
  - `'random'`: random option (on `notes.rng`).
  - `'cheap'`: lowest `time`, rank 0.
  - `'counter'`: score = `atk × hit(1 dist or 1) + hp/2 + range × 2`, `+4` for boats/swimmers if ≥ 30 % of known tiles around the facility (radius 4) are water and enemies are known across water, `+3` for a unit with `heal` if none owned, `−time`; higher rank options only if `time ≤ 2 × rank-0 time`.
- Produces: `playTurn(state, pid, maxSteps = 300) -> state` (test helper and UI fallback): loops `nextAction` + `apply` until the current player changes or the game is won; after `maxSteps` applies `endTurn`.

- [ ] **Step 1: Write failing tests:**
  - `production at the unit cap does not throw` – own facility idle, player at `RULES.unitCap` units → action is `pause` (or no production action), no throw.
  - `facility gets something to build` – idle own facility, levels club and national → `produce` action with a `unitType` from that facility's `produces`.
  - `each level finishes rounds without errors` – for every level, `maps/duell.json`, both players that level, 40 rounds via `playTurn`; no throw.
  - `deterministic` – same seed played twice → `JSON.stringify` of both end states equal.
  - `stronger levels beat the amateur` – `duell`, player 0 `national` vs player 1 `amateur`, seeds 1..5, 60 rounds each; score = facilities × 3 + units; national ahead in ≥ 4 of 5.
  - `pro turn on archipel stays fast` – `maps/archipel.json`, 16 players all `pro`, one full round via `playTurn`; total time < 16 × 500 ms.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** production and `playTurn`; tune `AI_LEVELS` weights until the strength test holds (keep the table's structure; record final numbers in config).
- [ ] **Step 4: Run** `npm test` → pass.
- [ ] **Step 5: Commit** `feat: computer player production and full turns`

---

### Task 5: Setup screen, turn flow, docs

**Files:**
- Modify: `src/main.js` (`playerRows`, `$('new-start').onclick`)
- Modify: `src/ui/game-view.js` (turn flow: `hud-end` handler, `handoff`, `beginTurn`, start of `startGameView`)
- Modify: `index.html` (if a spectate dialog is needed – reuse `menu-dialog`)
- Modify: `sw.js` (`SHELL` + `src/logic/ai.js`, bump `CACHE`)
- Modify: `anforderungen.md` (sections 2 Partie, 9 Bedienung, 11 Offen)

**Interfaces:**
- Consumes: `nextAction`, `AI_LEVELS`.
- Produces (UI behaviour, from the spec):
  - Each player row gets a second `<select aria-label="Spieler">` with „Mensch“ (value `''`) and the four level names; `new-start` passes `ai: value || null`. Old rows keep their choice on re-render like name/color.
  - After a human ends the turn: while `state.players[state.current].ai` and no winner → computer plays step by step: store notes (`apply` notes action, no animation), apply the action; animate with `buildAnim` only if the acting unit/tile is visible to the watching human (`visibleTiles(state, lastHuman)` before or after), else apply instantly. A toast/HUD line „🤖 <Name> spielt …“. Input stays blocked (`busy`).
  - Watching human = the last human who played (`view.viewer`). When the next human is reached: show the hand-over only if that human differs from the watching one; else go straight to `beginTurn`.
  - No human alive (or a game with no humans): dialog „Kein Mensch mehr im Spiel“ with „Weiter zuschauen“ (computers play on, `viewer = null`, no fog) and „Hauptmenü“.
  - `startGameView` on load: if the current player is a computer, start the computer loop right away (watching = first human in seat order, or spectate if none).
  - Use `setTimeout(…, 0)` between steps when no animation plays so the page stays responsive.

- [ ] **Step 1: Implement** setup selector and turn flow.
- [ ] **Step 2: Update** `anforderungen.md`: Partie (computer players, four levels with the behaviour table and the knowledge table from the spec, no cheating), Bedienung (setup selector, hand-over only before humans, „🤖 … spielt“, spectate dialog), remove the computer opponent from „Offen“ if listed. Add `src/logic/ai.js` to `sw.js` and bump `CACHE`.
- [ ] **Step 3: Run** `npm test` → pass (incl. `tests/pwa.test.js`).
- [ ] **Step 4: Manual check** (`npx serve` or any static server, phone-width window):
  1. 1 human + 1 Club Spieler on Insel-Duell: no hand-over ever; computer moves animate; human turn starts directly.
  2. 2 humans + 1 computer: computer turn runs on the first human's view, then hand-over to the second human.
  3. Reload during a computer turn (menu → Hauptmenü → Weiterspielen): the computer continues.
  4. 2 computers only: spectate dialog → „Weiter zuschauen“ runs without fog until a winner.
- [ ] **Step 5: Commit** `feat: computer opponents in setup and turn flow`
