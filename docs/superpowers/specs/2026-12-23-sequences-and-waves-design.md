# Level sequences and waves – design (step 4)

## Intent

Levels can get a sequence: several goals one after another (including waypoints), and a new goal type **waves**, in the style of a tower-defense game. Rival units walk in waves along a given path across the map; the player produces and places units and stops them along the path. The target group stays children aged 7+, so this starts easy as well: the first wave level has one wave of 3 units, and the player starts with 4 units and can produce more.

Builds on `2026-12-19-levels-design.md` (level format, goals), `2026-12-20-campaign-levels-design.md` (generator as the source of the campaign levels) and `2026-12-21-flags-and-concede-design.md`.

## Goals

- A level has a **list of goals** that are active one after another (only one at a time). Every goal can carry its own short sentence, shown when it becomes active.
- Waypoints = several `reach` goals in a row, each with its own flag tiles. Only the flags of the active goal are drawn.
- New goal type `waves`: rivals spawn at the start of a path, walk it to the exit, and play the player's units on the way.
  - Scoring: 0 through = ★★★, 1 = ★★, 2 = ★, 3 = lost (number configurable per level as `lives`, default 3).
- Waves can be combined with the other goals in a list (e.g. "first hold off the wave, then take over the tennis facility").
- Editor: build the goal list, set a path, set up waves.
- Campaign: a few new example levels and level 12 as a sequence, built with the generator.

## Non-goals

- Towers or new unit types for defending. The player defends with the normal units.
- Wave units that leave the path to chase someone.
- Branching goals (either/or) or goals that run in parallel.

## Anti-goals

- A wave level that is frustrating for children: the first one has to be clearly winnable.
- Wave units that take over the player's facilities as they walk by.
- War words. Use "Welle" (wave), "Gegner", "durchkommen", "aufgeben"; no "Angriff" or "Invasion".

## Decided by the user

- Waves like tower defense: an approximately given path; waves of 1–8 rival units that get stronger; meanwhile the player produces and places units.
- The goal is that no rival gets across the map.
- Stars for waves: 0 through ★★★, 1 ★★, 2 ★, 3 lost (option b, "trophies as a buffer").
- Start easy: e.g. one wave with 3 units; the player starts with 4 units and can produce more.
- A list of goals one after another with their own sentences. Waypoints are `reach` goals in a row. Waves are one goal type among others and can be combined.

## Approaches (my call; the user said "los")

- **Chosen: waves belong to their own player.** When a level contains a `waves` goal, `createGame` appends an extra player "Wellen" (`wave: true`) as the last player in turn order. A small controller in `ai.js` drives its units along the path. Reasons:
  - Wave units never get mixed up with the normal rival's AI.
  - Elimination, "alle aufgeben" and the concession can simply leave the wave player out.
  - A level can have a normal opponent and waves at the same time.
- Rejected: wave units belong to the existing computer opponent and carry a path flag. The normal AI would have to treat them differently everywhere. Levels without a rival slot (pure wave levels) would need a dummy opponent anyway. And elimination and concession would mix the two.
- Rejected: a separate level type "wave level". The user wants waves to be combinable with other goals.

## Design

### File format (`level` block)

- New: `goals: [goal, …]` instead of `goal`. When loading, an old `goal` is converted to `goals: [goal]`, and `saveLevel` always writes `goals`. The hash covers `goals`.
- Every goal may have `text` (a short sentence, ≤ 80 characters). Without `text`, the existing `goalLine` text is used.
- `reach` in a list: `who` as before. The units to bring in (escort) are fixed **when the goal becomes active**: `all` = all human units alive at that moment (units produced later don't count), `torch` = all torch bearers. My call. For the first goal this is identical to today (start units).
- `hold` in a list: as an alternative to `until` (absolute round), `for: N` = N rounds after activation. On activation it is converted to `until = round + N`. `until` stays valid for the first goal.
- New goal type:

```json
{ "type": "waves",
  "path": [[0,3],[4,3],[4,1],[9,1]],
  "waves": [ { "after": 1, "units": ["jogger","jogger","jogger"], "rank": 0 } ],
  "lives": 3,
  "text": "Halte die Jogger auf, bevor sie rechts ankommen!" }
```

  - `path`: waypoints in order. The first is the start of the waves, the last is the exit. Between waypoints, wave units take the cheapest walkable route (normal movement rules, including marking). So the path is "approximate".
  - `waves[i].after`: rounds after the goal's activation in which the wave starts. Waves start in increasing order of `after`. `units`: 1–8 types. `rank`: optional, 0–3, for later levels.
  - `lives`: 1–5, default 3.

### State and logic (`goals.js`, `game.js`, `ai.js`)

- `state.level.goals` and `state.level.goalIndex` (starts at 0) plus `state.level.goalStart` (round in which the active goal became active). `state.level.goal` remains as a shortcut to the active goal, so the HUD, renderer and existing code stay simple. My call; the builder may restructure this.
- **Order:** when the active goal is won and more goals follow, `goalIndex++`, `goalStart = round`, the next goal is prepared (escort, `for` → `until`), and event `{ type: 'goalReached', index }`. Only the last goal ends the level with `levelWon`.
- **Stars:** if the last goal is `waves`, stars come from the units that got through: `lives - leaks` maps to 3/2/1 per the user's table (with `lives: 3`: 0 → 3, 1 → 2, 2 → 1). My call for other `lives` values: 0 through = 3, at least one through but more than one life left = 2, exactly one life left = 1. Otherwise stars by round as before. The round limit (`rounds`) stays optional and applies to the whole level.
- **Wave player:**
  - `createGame` appends `{ name: 'Wellen', color: <next free colour>, ai: 'wave', wave: true }` if any goal has the type `waves`. `levelPlayers` stays unchanged; the extra player is added in `createGame`.
  - It **never takes over** facilities (skipped in `endTurn` → `takeOver`).
  - It is not eliminated (or ignored when it is), it doesn't count for `retire` won, and it doesn't count for the concession (neither its units nor as "everyone else").
  - It produces nothing.
- **Spawning:** at the start of the wave player's turn, every wave whose `goalStart + after === round` has come up spawns, as long as the `waves` goal is active. Its units appear on `path[0]` and the free tiles nearest to it (`freeTilesNear`). Each unit gets `pathIndex = 1`. Wave units are normal units (motivation, playing, frights, dazed).
- **Controller `wave`** in `ai.js` (`nextAction` branches on `players[pid].ai === 'wave'`). For each wave unit:
  1. If a human unit is in reach and visible → play it (the weakest one first).
  2. Otherwise walk as far as possible toward `path[pathIndex]`. When it reaches the waypoint, `pathIndex++`.
  3. On the exit tile (`path.at(-1)`) the unit leaves the map: it is removed, `state.level.leaks++`, event `{ type: 'waveThrough', unitId }`.
  Wave units don't leave the path to chase someone.
- **Won (waves):** all waves have started, and there is no wave unit left on the map. **Lost:** `leaks >= lives` → `levelLost { reason: 'waves' }`.
- The `retire` goal and the concession ignore the wave player. `reach`/`takeOver`/`hold` keep their rules.

### UI

- HUD goal line:
  - for a list: `` `Ziel ${i+1}/${n}: ` `` in front of the text
  - for waves: `🌊 Welle ${k}/${m} · nächste in ${r} Runden` (or `letzte Welle`) plus `🏆`×(remaining lives)
- When a goal is reached, a short message "Super! " + the next goal's text (toast or intro-style dialog). My call: a dialog with "Weiter", because children could miss a toast.
- Map: the wave path as a dashed line in the wave colour, plus a start and an exit marker. Shown while the `waves` goal is active. The next wave is announced one round ahead as a toast ("Nächste Runde kommt Welle 2!").
- End screen loss for `waves`: "Zu viele Gegner sind durchgekommen."

### Editor (level mode)

- The level panel gets a **goal list**:
  - goals can be added, removed and moved up/down
  - each goal has its type, `text` and type-specific fields (`who`, `until`/`for`)
  - exactly one goal is "being edited"; the "Ziel-Felder" tool and the new tool apply to that goal
- New tool **"🌊 Pfad"** (only when the goal being edited is `waves`): taps add waypoints in order, tapping the last point again removes it, and the renderer shows the path.
- Wave rows: "nach N Runden", unit types with counts (1–8 units in total), rank. Plus the `lives` field.
- `validateLevel` checks:
  - at least 1 goal
  - per `waves` goal: path ≥ 2 waypoints, all walkable; every wave has 1–8 known units; `after` ≥ 1 and increasing; `lives` 1–5; `rank` 0–3
  - per goal `text` ≤ 80 characters
  - `for` ≥ 1
  - and the existing checks per goal

### Campaign (generator `tools/gen-campaign.mjs`)

- Level 12 becomes a sequence: take over the park, then bring everyone to the flag. That is what the user originally wanted.
- New levels after 20:
  - **21** first waves: 1 wave of 3 joggers; the player starts with 4 units (golfer/jogger) plus a park, and can produce.
  - **22** waypoints: three flags one after another.
  - **23** waves plus a goal afterwards: 2 small waves, then take over the rival's facility.
  - All against the "Wellen" player only (no normal opponent), `maxRank: 0`.
- The simulation bot in the generator must be able to win sequences and waves. For waves: place units near the path, play the wave units.
- The test `tests/bundled-levels.test.js` checks for 23 levels.

## Calls after the builder check (my calls)

- **Progress keys:** the switch `goal` → `goals` changes every level hash. That's fine (not in production); no `hashOverwrite`, no legacy hash shape.
- **Blocked path:** wave units that can't get on wait where they are. They keep playing any human unit in reach. Blocking a narrow spot is a legitimate tactic; the player still has to make the stuck wave units give up, so the level doesn't stall by itself. No timeout and no leak after N rounds.
- **Spawn timing:** new wave units spawn at the **end** of the wave player's turn and only act in its next turn. So the player sees them first and gets one turn to react.
- **Visibility:** the wave path, its start and its exit, and all wave units are always visible to the human, even in fog (like goal flags with `hideFlags: false`). Children should see what is coming.
- **Leaks per goal:** `leaks` only count while a `waves` goal is active, and they are reset when one becomes active. Once a waves goal is won, the wave player is idle (it has no units left anyway). The stars come from the leaks only if the last goal is `waves`; otherwise they come from rounds.
- **Wave-only levels:** one human plus the wave player, with no normal opponent. The classic "last one left" winner is already off for goal games (only `retire` sets `winner`). The wave player is never eliminated, and `retire`/concession ignore it. A test pins that a wave-only level does not end in round 1.

## Left to the builder

- How the path is drawn and what the markers look like. The wave colour comes from `PLAYER_COLORS`, the next free colour.
- The dialog versus toast details, within "children must not miss the next goal".
- The heuristic of the simulation bot.
- The exact maps of levels 21–23 within the decisions above.
- Splitting code between `goals.js`, a possible `waves.js` and `ai.js`.
