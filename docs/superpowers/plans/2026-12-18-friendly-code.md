# Friendly Language in Code (Step 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Code, tests and comments use the same sports words as the game; no behaviour change.

**Architecture:** Pure rename, one concept per task and commit. A guard test in `tests/language.test.js` lists English war words with a `PENDING` set; each task removes its words from `PENDING` first (RED), renames (GREEN).

**Tech Stack:** Vanilla JS, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-18-friendly-code-design.md` (rename map is binding)

## Global Constraints

- Names exactly as the spec's rename map; `attacker` → `actor`; `counter`, `hit`, `hitChance`, `dazed`, `whistle`, `follow` stay.
- No rule/number change: every existing test keeps its assertions; only names/strings in them change.
- `npm test` green after every commit.
- Existing `play` names: `renderer.play(anim)` and `play(state)` in `src/main.js` stay; new game names avoid clashes (e.g. test helper `attack()` → `playAt()` if `play` is taken in that file).

## Review Focus

1. String-typed names (action `type`, event `type`, buff `stat`, `UNITS[t].flag` read via strings/brackets, `effective(u, 'atk')`) – a missed one silently breaks a rule without a syntax error. → after each task the full suite runs; Task 3 adds test `buff stats use power and calm`.
2. Map JSON / bundled maps – must not contain renamed fields. → Task 2 step: grep `maps/` for `"hp"|"atk"|"def"`; expected none.
3. Renderer/anim reading event types (`damage`, `killed`, `ram`, `zone` …) – animations silently stop. → `tests/anim.test.js` must stay green; add an assertion per renamed event if none exists.
4. AI (`src/logic/ai.js`) reading unit fields by name. → AI tests stay green.
5. Save game written before the change – falls into the existing "beschädigt" path, no crash. → manual check at the end.

---

### Task 0: Guard test

**Files:** Modify `tests/language.test.js`.

- [ ] **Step 1:** Add `test('code speaks sports', …)`: for every `.js` in `src/` and `tests/` except `tests/language.test.js`, split identifiers and string contents into camelCase/underscore parts (lower-cased); fail if a part is in `CODE_WORDS` and not in `PENDING`. `CODE_WORDS = attack attacks attacked attacker attackers attacking hp atk def damage wound ram rams zoc zone enemy enemies kill killed drowned capture captured capturable combat`. Allowed tokens: `setPointerCapture`, `releasePointerCapture`. `PENDING` starts with all words.
- [ ] **Step 2: Run** → PASS (everything pending). Commit `test: guard war words in code`.

### Tasks 1–9: one concept each

Each task: (a) remove its words from `PENDING`, run `node --test tests/language.test.js` → FAIL listing hits; (b) rename per spec map in `src/` and `tests/` (identifiers, strings, comments, test names); (c) `npm test` → all pass; (d) commit `refactor: <old> becomes <new>`.

| Task | Words removed from PENDING | Renames |
|---|---|---|
| 1 | attack, attacks, attacked, attacker, attackers, attacking | action `play`, `doPlay`, `playTargets`, `playRange`, `hasPlayed`, `playsUsed`, `UNITS.*.plays`, `actor` |
| 2 | hp | `motivation`, `UNITS.*.motivation`, `maxMotivation`; grep `maps/` for `"hp"` → none; state `version: 2` in `createGame` and the continue check in `src/main.js` (old saves → "beschädigt" path); test `old version-1 save is rejected` is not possible in node (main.js is DOM) → manual check in Task 10 |
| 3 | atk, def | `power`, `calm` (config factory args, buff `stat`, `SPECIALS.*.stat`, `RANK_BONUS`, `effective` calls); add test `buff stats use power and calm` (a shield/Ruhepol buff raises `effective(u,'calm')` by its amount) |
| 4 | damage, wound | `fright()`, event `fright`, `frighten()` |
| 5 | ram, rams | `tackle`, action `tackle`, `doTackle`, `tackleTargets`, `src/logic/tackle.js` (git mv), event `tackle`; `sw.js` SHELL |
| 6 | zoc, zone | `UNITS.*.marking`, `ignoresMarking`, occupancy `marked`, event `marking` |
| 7 | enemy, enemies | `rival`, `rivals`, `knownRivals` |
| 8 | capture, captured, capturable | `takeOver()`, event `takenOver`, `BUILDINGS.*.takeable` |
| 9 | kill, killed, drowned, combat | events `retired`, `soaked`; `src/logic/play.js` and `tests/play.test.js` (git mv from combat); `sw.js` SHELL + `CACHE` bump |

### Task 10: Docs

- [ ] `CLAUDE.md` section 3 in the new words (play, fright = `max(1, power − (calm + terrain bonus))`, `hasPlayed`, `movesLeft`), language line "binding for UI and code"; `anforderungen.md` code mentions; `npm test` green; commit `docs: rules in sports words`.
- [ ] Manual: browser game start, one play action with toast, reload with an old-format save in `si.save` → "beschädigt" message, no crash.
