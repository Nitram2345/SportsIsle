# Computer opponent – design

## Intent
Players can fill any seat with a computer opponent, so the game is playable alone or with
too few people. The opponent is rule-based (no AI model, no network) and comes in four
difficulty levels named after the unit ranks.

## Goals
- Per player at game setup: "Mensch" or "Computer" + difficulty level.
- Four levels, all fair; stronger levels only play better:
  | Level | Behaviour |
  |---|---|
  | **Einfacher Amateur** | Often picks a random legal action instead of the best one; sometimes leaves units idle; never uses follow-up steps; merges/promotes occasionally and only by chance (when two fitting units happen to stand side by side). |
  | **Club Spieler** | Mostly picks the best attack (expected damage = damage × hit chance, kills first) and captures nearby facilities; hardly considers its own safety. |
  | **Nationaler Held** | Also weighs danger: avoids tiles many enemies can hit, sends hurt units to a physio or back, merges/promotes deliberately, focuses fire on one target. |
  | **Internationale Spitze** | Like Nationaler Held, plus coordinated unit order (e.g. daze first, then finish off) and planned production and captures. |
- Computer turns run without the hand-over screen.
- Works with any mix: 1 human + 15 computers, 2 humans + 2 computers, even all computers.

## What the computer knows (decided by the user)
| | Map terrain | Remembers enemy units seen earlier |
|---|---|---|
| Einfacher Amateur | only explored tiles | no – forgets them once out of sight |
| Club Spieler | only explored tiles | yes |
| Nationaler Held | only explored tiles | yes |
| Internationale Spitze | whole map (like a human who saw the setup preview / knows the bundled map) | yes |

- Levels without map knowledge must **scout**: send units (jogger first, if any) toward
  unexplored areas and toward facilities they know of; paths are planned over explored tiles,
  unexplored tiles are targets, not route plans.
- Unit memory = last seen type, owner, position and hp per enemy unit, kept per computer
  player in the saved state (e.g. `state.players[pid].memory`), updated by the computer code
  from what its player currently sees. Remembered units count for danger and planning but
  are only attacked once visible again. A remembered unit is dropped when its tile is seen
  empty.
- Knowing the map and remembering units is not counted as cheating; everything else in the
  anti-goals stays.

## Anti-goals (would be a failure even if it works)
- **No cheating at any level:** apart from the table above, the computer sees only what its
  player sees (fog), produces at normal speed, gets no bonus stats, and changes state only through
  `apply(state, action)` like a human.
- No AI/LLM, no network call.
- No hard-coded unit names in the decision logic: it reads `src/config.js` (range, hit,
  heal, carry, ram, follow, …) so new units work without touching the computer code.
- The browser must not freeze for long on a 16-player map.

## Constraints
- Lives in `src/logic/` (pure, no DOM): e.g. `src/logic/ai.js` exporting
  `planTurn(state, pid, level) -> action[]` or a step function returning the next action.
- Randomness for the Amateur uses the seeded game RNG so games stay reproducible — but
  only through a copy, so planning never shifts the dice of real attacks. (Builder's call
  how; key point: replaying the same actions gives the same game.)
- Player record gets `{ ai: null | 'amateur' | 'club' | 'national' | 'pro' }`; older saves
  without it load as all humans. Level names shown in German as above.
- Existing actions only (move, attack, follow, heal, ram, board, unload, merge, promote,
  produce, pause, buildRoad, endTurn).
- `anforderungen.md` updated in the same commit; logic tests with `npm test`.

## Decided UI behaviour
- Setup screen: each player row gets a selector "Mensch / Einfacher Amateur / Club Spieler /
  Nationaler Held / Internationale Spitze".
- Hand-over screen appears only before a human's turn. If only one human plays, they never
  see it.
- While computers play, the map shows the view of the human who **just played** (they still
  hold the device); computer actions they can see are animated quickly, the rest happens
  hidden. A small "🤖 <Name> spielt …" note shows. Then the hand-over for the next human.
  (Claude's call; keeps hot-seat secrecy.)
- Last human eliminated, or a game with no humans: a message, then "Weiter zuschauen"
  (no fog, computers play on) or "Hauptmenü". (Claude's call.)

## Left to the builder
- Scoring details, weights and thresholds per level.
- Exact search depth / how "coordinated" the top level gets, as long as a turn stays fast.
- Animation speed for computer turns.
- Test strategy (suggestion: each level finishes a small game vs. itself without errors;
  higher level beats Amateur in most seeded games; no action ever throws).
