# Single-player levels – design (step 1 + 2: level format, level editor, campaign)

## Intent

Sports Isle gets a single-player campaign aimed at children from about 7–8 years who can read, and at anyone else who wants to learn the game step by step. A level is a map plus fixed rules: a goal, fixed computer opponents, which units may be produced, a round limit and star thresholds, and an intro text. The campaign moves forward **very slowly**: each level introduces at most one new unit or rule. In the long run there will be roughly 10 levels per unit type (~140–170). The ranks (Club, National, Profi) only appear from around level 20.

Levels are built in a mix: Claude builds the first ones as examples, and the user builds the rest in the editor. So the **level editor is the core of this work**. Standing rule from now on: every change to the game also goes into the editor.

The work is split into steps. **This document covers step 1 (level format, level editor, playing a level) and step 2 (campaign: level selection, unlocking, stars, multiplayer unlock).** Later steps get their own documents: 3 = building the first 10–20 levels, 4 = "Ablauf" goals (waypoints, holding out against waves).

## Goals

- A level file holds a complete map plus a `level` block. Plain map files stay exactly as they are today.
- The editor can create, edit, test-play, export and import levels.
- The game logic knows the level rules (approach A, chosen by the user): goal checks, round limit, the unit allow-list and the rank cap live in `src/logic/` and go through `apply()`. They apply to humans and the computer alike, and they survive save and continue.
- The start menu has "Einzelspieler", which leads to a level list in campaign order. Levels unlock one by one. Each level shows its best result as 1–3 stars, saved on the device.
- A level with at least one star becomes playable in multiplayer ("Neues Spiel").
- Four goal types to start with: retire all rivals, reach target tiles (all start units, or only the torch bearer), take over a facility, hold a facility.
- New unit **torch bearer** (Fackelträger, as at the Olympics) for escort levels.

## Non-goals (for now)

- Goals with a sequence (waypoints, waves). The goal structure only has to leave room for them (an object with `type`, so new types can be added).
- The actual campaign content beyond a few sample levels (that is step 3).
- Level goals in multiplayer. There a level plays as a plain map.
- Online sharing, accounts, cloud progress.

## Anti-goals

- Children get stuck because something is unexplained or too hard. Every level must say in one or two short sentences what to do, and the goal must also be visible on the map.
- A level breaks its own rules: the computer produces a forbidden unit, or a saved level loses its goal on "Weiter".
- Levels that players can edit while playing. A level is fixed; only its author edits it in the level editor.
- War words. All new texts and code use the sports glossary (`docs/superpowers/specs/2026-12-17-friendly-language-design.md`), and `tests/language.test.js` guards them.

## Constraints

- Vanilla JS, no build step. Pure logic in `src/logic/`, every state change goes through `apply(state, action)`. Data-driven: new goal types extend a table and are not scattered through `if`s.
- Old saves don't matter (not in production yet). The state version goes up again.
- Offline/PWA: bundled level files go into the `sw.js` SHELL (the `tests/pwa.test.js` drift check). Bump CACHE.
- Update `anforderungen.md` in the same commit as the rule changes.
- Mobile first: the level panel in the editor and the level list must work at 412 px width.

## Approaches considered

**Where the level rules live** (decided by the user: **A**)

- **A. In the game logic (chosen).** The state carries `state.level`. `apply()` checks goals after every action and every end of turn and emits `levelWon` / `levelLost`. Production refuses units that are not allowed. Tested, survives save/continue, and the computer automatically obeys the same rules.
- B. A UI wrapper around unchanged logic. Rejected: the computer would build forbidden units, goals would hardly be testable, and continuing a save would need extra wiring.

**Where a level is stored** (decided by the user)

- Two kinds of files: **map files** (as today) and **level files**, which contain a complete map plus the level block. A level is an extended map. There is no separate level file that points to a map file. The user rejected "a map file with an optional level block" as the only kind, because levels have to be distinguishable and must not be edited as maps.

## Decided by the user

- Target group: from 7–8 years, can read. Short, simple sentences plus symbols (flag on goal tiles, stars).
- Very slow progression; later levels may deliberately offer only some of the known units and facilities. Ranks only from about level 20, so a level must be able to cap the rank.
- Creative goals. Path puzzles without an opponent (all start units from A to B in as few rounds as possible) are allowed but rare.
- Levels you have finished can also be played in multiplayer.
- A level is not editable as a map. Building levels happens in the editor.
- Mix: Claude seeds the levels, the user continues in the editor.
- Rules in the logic (approach A).
- `reach`: the level editor decides who has to reach the flag: **all start units** of the human, or **only the torch bearer**. Either way the level is lost if one of these units gives up on the way.
- **Torch bearer:** a new unit, a jogger at the National rank with its own look (torch in hand). It cannot be produced, only placed by the author, and it can play like a jogger.
- **Order and progress:** the level number is the position in `levels/index.json`. New levels can be inserted anywhere later. Players catch up on new levels and solved ones stay solved. That's why progress is keyed by a **hash of the level**, not by number or id.
- **Hash only over what matters for play** (option a): map, starting line-up, opponents, allowed units, maxRank, goal, rounds, star thresholds. Not included: title, intro, author, name, id, `hash`, `hashOverwrite`. The hash value is stored in the file under `"hash"`. An optional field `"hashOverwrite"` lets the author fix a hash, so a level can be changed without players having to replay it.
- Getting levels into the game: the user exports the level from the editor and hands over the file. Claude puts it into `levels/`, adds it to `levels/index.json` and the `sw.js` SHELL, and commits. To fix things later, the editor with `?debug` can open bundled levels. A level keeps its `id` (file name, editor); progress hangs on the hash.

## Design

### Level file

Same fields as a map file (`format`, `id`, `name`, `author`, `width`, `height`, `players`, `terrain`, `roads`, `buildings`, `specials`, `starts`), plus:

```json
"kind": "level",
"level": {
  "title": "Der erste Abschlag",
  "intro": "Bring deine Golfer zur Fahne. Je schneller, desto mehr Sterne!",
  "slots": [null, "amateur"],
  "units": ["golfer", "jogger"],
  "maxRank": 0,
  "goal": { "type": "reach", "who": "all", "tiles": [[9, 4], [9, 5]] },
  "rounds": 12,
  "stars": [6, 9]
},
"hash": "3f9a1c07b2e4d",
"hashOverwrite": null
```

- `kind` is missing or `"map"` for map files, `"level"` for levels. `format` stays 1, since map files don't change.
- `slots[i]` belongs to `starts[i]`. `null` means human, otherwise an `AI_LEVELS` id. **Exactly one** slot is human. All starts are used (there is no slot choice as in "Neues Spiel").
- `units`: unit types that may be produced. A canoe size counts as its own type (`canoe1`, `canoe2`, …), and a facility only offers family members on this list. Missing or `null` means everything is allowed. Start units are not limited by the list (the author places them deliberately).
- Facilities are not limited by a list. Facilities that are not available simply aren't placed on the map. This is my call, because placing them on the map already says everything.
- `maxRank` (0–3): highest rank reachable through production, promotion or merging (also the canoe size through merging; see builder). Missing = 3.
- `goal`, see goal types. `rounds`: round limit (optional; missing = no limit, which the editor only allows for `retire`). `stars: [three, two]`: winning by round ≤ `three` gives 3 stars, ≤ `two` gives 2 stars, otherwise 1. Missing = every win gives 3 stars. A `hold` level has no star thresholds (you can only win at the end of round `until`), so it always gives 3 stars and the editor hides the star fields. My call.
- `hash`: computed by `levelHash(file)` (`src/logic/level.js`), synchronous and deterministic. Canonical JSON (sorted keys) over `width`, `height`, `terrain`, `roads`, `buildings`, `specials`, `starts` and `level` without `title`/`intro`, then a 53-bit string hash (cyrb53) as hex. My call: no async crypto in the pure logic, and collisions don't matter at a few hundred levels. The editor writes `hash` on every save/export. A test checks that every bundled level's stored `hash` matches the computed one (catches hand edits).
- `hashOverwrite` (optional, string): if set, it counts as the level's progress key instead of `hash`. Typical use: the author changes the map slightly and enters the old hash as `hashOverwrite`, so players keep their stars. Never part of the hash calculation.
- **Progress key** of a level = `hashOverwrite ?? levelHash(file)` (computed at load time, so it doesn't depend on a stored value that might be wrong).
- The player names in the level are fixed: the human is "Du", computers get the name of their level (e.g. "Club Spieler"). Colours are the first `PLAYER_COLORS` in order. My call.

### Goal types (table in `src/logic/level.js`)

| type | won when | additionally lost when |
|---|---|---|
| `retire` | all rivals have given up (the existing elimination) | – |
| `reach` | every unit to bring in stands on a target tile at the same time (checked after every action of the human). `who: "all"` = all start units of the human (their ids are stored in `state.level.escort` at `createGame`; units produced later don't count), `who: "torch"` = all torch bearers of the human. Units riding on a carrier count as standing on its tile. | one of these units has given up (retired, gone swimming/soaked) → reason `lostUnit` |
| `takeOver` | the human owns all listed facilities (checked after every action/end of turn) | – |
| `hold` | at the end of round `until` (`goal.until`) the human still owns all listed facilities | a rival takes over one of them |

Always lost: the human gives up completely (elimination), or round `rounds` has ended without a win (checked at the start of the round after it, before the human acts).

Win: event `levelWon { stars }`. Loss: event `levelLost { reason }`, where `reason` is `'rounds' | 'out' | 'lostFacility' | 'lostUnit'`. After either, `state.result = { won, stars, reason }` is set and `apply()` refuses further actions (like `winner` today). The classic winner check (`alive.length === 1`) does **not** end a level game unless the goal is `retire`. Example: a path puzzle with only one player is not won immediately.

### Logic changes (overview)

- `createGame(map, players, { seed, startSlots, level })`: with `level`, the state gets `state.level = { id, goal, rounds, stars, units, maxRank, human }` (`human` = player index of the human). State version 3.
- New `src/logic/level.js`: `checkLevel(state, events)` (goal table), `starsFor(level, round)`, `validateLevel(map, level)` (editor and bundled levels), load/save of the `level` block alongside `loadMap`/`saveMap`.
- `productionOptions` and the merge/promote checks respect `units` and `maxRank`. Since the computer uses the same functions, it automatically obeys the rules.
- `apply()` calls `checkLevel` at the end when `state.level` is set.
- `validateMap` stays for maps (≥ 2 starts). A level may have **1** start (path puzzle); `validateLevel` checks the level rules instead.

### `validateLevel` (messages in German, in game language)

- At least 1 start, exactly one human slot, every AI id is known.
- `units` only contains known types. `maxRank` is 0–3.
- `reach`: at least one tile, all passable, and enough tiles for all units to bring in. With `who: "torch"`, the human start has at least one torch bearer. `takeOver`/`hold`: every tile carries a takeable facility. For `hold`, the facility must belong to the human at the start, and `until` ≤ `rounds` if set.
- `rounds` is required unless the goal is `retire`. `stars`: `three` ≤ `two` ≤ `rounds`.
- Title and intro are not empty (intro ≤ 200 characters, so it stays short for children).
- Plus the map checks that also apply to levels (start on passable terrain, facilities allowed on the terrain).

### Torch bearer (new unit)

- `UNITS.torchbearer`, name "Fackelträger", derived in `config.js` from the jogger like the canoe sizes: motivation and power = jogger × `RANK_FACTOR`² (rounded, i.e. the National values), everything else as the jogger. Rank stays 0, it cannot be promoted or merged, and no facility produces it.
- Its own SVG `units/torchbearer.svg` (a jogger with a torch, placeholder colours as with all units), plus the `sw.js` SHELL.
- Editor: it can be picked in the start line-up like any unit. `anforderungen.md`: unit table.

### Editor

- "Neue Map" asks: **Map or level**. Levels are created in level mode. An existing map can be turned into a level ("Als Level speichern" creates a copy with `kind: "level"`). Never the other way around.
- In level mode there is an extra tool group **"Level"**:
  - **Ziel-Felder**: tapping toggles a tile as a goal tile (flag drawn on the map).
  - **Level-Einstellungen** (panel): shows the current hash (read only) and a field for `hashOverwrite` (author mode, with the hint "nur ausfüllen, wenn Spieler ihren Fortschritt behalten sollen"); title, intro (text field), goal type, `until` for `hold`, round limit, star thresholds, `maxRank`, checkboxes for allowed units (grouped like the facility menu), and per start point human/computer level.
- Goal tiles are drawn with a flag in the editor **and** in the game (renderer, only when `state.level` is set), so children can see the goal.
- Test play in level mode starts the level directly (intro → game). No "Neues Spiel" screen.
- Storage: own levels go into a separate store `si.levels` (like `si.maps`), so they never show up as maps. Export/import: a file with `kind: "level"` opens in level mode, a map file in map mode. When a level with the same `id` is imported, the editor asks "Vorhandenes Level ersetzen?" (yes = keep the id, no = new id), instead of renaming silently.
- Bundled levels (`levels/`) cannot be opened in the editor, except with `?debug` (author mode: "Mitgeliefertes Level öffnen" in the editor menu, saved to `si.levels` with the same `id`, then exported and handed to Claude). Own and imported level files can always be opened.

### Campaign (step 2)

- `levels/index.json`: an ordered list `[{ id, file, title }]`. The level files sit next to it in `levels/`.
- Start menu: new button **"Einzelspieler"** above "Neues Spiel".
- Level list screen:
  - one row per level: number, title, stars (☆/★), lock 🔒 if not yet unlocked
  - below that, a section **"Eigene Levels"** with levels from `si.levels`, always unlocked and with no stars saved (my call: nice for testing, no extra effort)
  - unlocking: a level is open if it is solved (≥ 1 star) or its predecessor is solved; level 1 is always open. Example: level 5 is inserted later and the player is at 12 → 5 (catch up) and 13 are open, 6–12 stay solved.
  - At the top, the button **"Weiter"** jumps to the first unsolved level in order.
  - tap → intro dialog (title, intro, goal as a short line plus "Los geht's") → game
- During the game, the HUD shows the goal in a short form (e.g. "🏁 Ziel: alle zur Fahne · Runde 4/12"). Tapping "Ziel" shows the intro again. My call on how exactly it looks.
- End screen:
  - win: "Geschafft!" with 1–3 stars, buttons "Weiter" (next level, if any), "Nochmal", "Levelauswahl"
  - loss: reason in one sentence ("Die Runden sind um." / "Alle deine Spieler haben aufgegeben." / "Deine Sportstätte wurde übernommen." / "Ein Spieler hat unterwegs aufgegeben."), buttons "Nochmal", "Levelauswahl"
- Progress: `si.progress = { [progressKey]: bestStars }`, only bundled levels, the best result counts. It is also saved when a level that was continued via "Weiter" ends (the state stores the progress key in `state.level.key`).
- Multiplayer: in "Neues Spiel", levels with ≥ 1 star and ≥ 2 starts appear in the map list as "⭐ <title>". They play like a map: map, starting line-up and `units`/`maxRank` apply, the goal is the classic one (all rivals give up), and human/computer is chosen as usual. State without a goal: `state.level = { units, maxRank }` without `goal`, so `checkLevel` doesn't apply.

### Sample levels

Step 2 includes **four bundled sample levels** so the campaign can be tested: a path puzzle (`reach` all, no opponent), a torch level (`reach` torch against Amateur), an easy `retire` against Amateur, and a `takeOver`. Building the real campaign is step 3.

## Left to the builder

- File and function split inside `src/logic/level.js` and the UI, names of events beyond `levelWon`/`levelLost`.
- How the panels and the level list look exactly, within the existing CSS look and mobile width.
- How the AI scores goal tiles (simple heuristics are enough: `reach` doesn't involve the computer, and for `takeOver`/`hold` the existing facility preference is enough).
- How canoe sizes interact with `maxRank` (merging canoes is a size, not a rank; the author caps canoes via `units`).
- The test cut, TDD per task as usual.
