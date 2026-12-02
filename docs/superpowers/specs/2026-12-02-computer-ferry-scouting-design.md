# Computer opponent: ferry and scouting – design

Extends `2026-11-06-computer-opponent-design.md` (all its anti-goals stay: no cheating, no unit
names in `src/logic/ai.js`, state changes only through `apply`).

## Intent
The computer currently never leaves its island and sends every idle unit exploring. It should
ferry land units with the lifeguard when there is no way over land, and leave exploring mainly to
the scout units (jogger, canoe). Ferrying should happen occasionally on every map, not only on
island maps.

## Goals
- A land unit whose goals cannot be reached over land (and land units on a fully explored island
  with nothing left to do) walks to the nearest own carrier with a free seat and boards it.
- A carrier with a passenger moves toward land from which the passenger can reach a goal, and
  unloads it there (next turn, as the rules require).
- An empty carrier moves toward an own unit that is waiting for a ferry.
- Exploring: units marked `scout` in `UNITS` (jogger, canoe1) prefer unexplored tiles; all other
  units go there only when no known goal is anywhere near.
- Production (`'counter'` levels): a carrier gets a bonus when the player has none and some own
  unit is waiting for a ferry.

## Non-goals
- Ferrying as a shortcut when a land route exists (approach B below).
- Multi-turn paired planning of carrier and passenger (approach C).
- Road building.

## Approaches
- **A – ferry only when there is no land route (picked).** Simple, robust; happens on any map as
  soon as goals lie on another island.
- B – also ferry when water is much shorter. More frequent, but needs a combined
  land-water-land route cost; more CPU, more failure points.
- C – planned ferry missions over several turns. Only worth it for the top level; much work.

Scouts: a `scout: true` flag in `src/config.js` (picked) rather than deriving it from stats
(e.g. move ≥ 5), which would also catch future fast fighters.

## Decided
- Levels: from Club up the ferry is used on purpose; the Amateur only by chance (boarding is one
  of its candidate actions, picked by its usual randomness).
- Uses the existing actions `board` and `unload` and the existing goal field.

## Left to the builder (Claude's calls)
- "Waiting for a ferry" = the unit's goal field has no value on its tile (no reachable goal,
  including unexplored land).
- Scores and the exploring cost for non-scouts (e.g. unexplored tiles count as a goal 20 steps
  away instead of 6).
- Tests: a unit on an empty island with a goal across water boards an adjacent carrier; a loaded
  carrier unloads next to land with a reachable goal; a scout goes exploring while a fighter
  heads for a known facility; all levels still finish rounds on every bundled map without errors.
- `anforderungen.md` (section 2.1) updated; its "Offen" line loses the ferry.
