# Sports Isle: friendly language in code (step 2) – design

Follows `2026-12-17-friendly-language-design.md` (step 1 shipped: UI and docs). Goal (DDD): code says
what players read. Names come from that glossary's "code" column; this doc pins every rename.

## Goals
- No war words left in identifiers, config fields, action/event types, state fields, file names,
  comments in `src/` and `tests/` (test names included).
- Rules, numbers and behaviour unchanged; `npm test` green after every commit.
- A guard test fails on English war words in code (extends `tests/language.test.js`).

## Non-goals
- No migration of old saves (not in production; `si.save` from an older build may simply fail to
  load and is discarded by the existing "Spielstand beschädigt" path).
- Map files keep their format (they contain no renamed fields – checked during the work).

## Approach
One commit per concept, each with a green suite, in this order (later ones depend on earlier
names least): attack → play, hp → motivation, atk/def → power/calm, damage/wound → fright,
ram → tackle, zoc/zone → marking, enemy → rival, capture → takeOver, killed/drowned → retired/soaked,
combat.js file. A single big rename was rejected: hard to review, a mistake is hard to locate.

## Rename map

| Today | New |
|---|---|
| action `attack`, `doAttack`, `attackTargets`, `attackRange` | action `play`, `doPlay`, `playTargets`, `playRange` |
| `hasAttacked`, `attacksUsed`, `UNITS.*.attacks`, `attacker` | `hasPlayed`, `playsUsed`, `UNITS.*.plays`, `actor` |
| unit `hp`, `UNITS.*.hp`, `maxHp` | `motivation`, `UNITS.*.motivation`, `maxMotivation` |
| `UNITS.*.atk`, `UNITS.*.def`, stats `'atk'`/`'def'` in buffs, `effective(u,'atk')` | `power`, `calm`, `'power'`/`'calm'` |
| `damage()`, event `damage`, `wound()` | `fright()`, event `fright`, `frighten()` |
| `UNITS.*.ram`, action `ram`, `doRam`, `ramTargets`, file `ram.js`, event `ram` | `tackle`, action `tackle`, `doTackle`, `tackleTargets`, `tackle.js`, event `tackle` |
| `UNITS.*.zoc`, `ignoresZoc`, occupancy `zone`, event `zone` | `marking`, `ignoresMarking`, `marked`, event `marking` |
| `enemy`/`enemies`, `knownEnemies` | `rival`/`rivals`, `knownRivals` |
| `capture()`, event `captured`, `capturable` (BUILDINGS) | `takeOver()`, event `takenOver`, `takeable` |
| event `killed`, `drowned` | `retired`, `soaked` |
| file `src/logic/combat.js`, `tests/combat.test.js` | `src/logic/play.js`, `tests/play.test.js` |
| `counter`, `hit`, `hitChance`, `dazed`, `whistle`, `follow` | stay (sports words) |

Also: `CLAUDE.md` rules section ("Combat Calculation", "Movement vs. Attack", "Battle Isle feel")
in the new words; `sw.js` SHELL file names; `anforderungen.md` mentions of code names
(e.g. `scout` stays).

## Left to the builder
- Local variable names follow the same words; `attacker` becomes `actor` (since `player` already
  means a seat/pid).
- Guard test word list (English, whole-word or camel-case part): attack, damage, wound, enemy,
  enemies, kill, killed, ram, zoc, combat, capture (except DOM `setPointerCapture`), hp, atk, def
  (as identifiers), drowned.
