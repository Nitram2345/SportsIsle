# Flags in fog and "Dein Gegner gibt auf" – short design

Small change on top of the level system (`2026-12-19-levels-design.md`) and the campaign (`2026-12-20-campaign-levels-design.md`). Decided by the user on 2026-12-21.

## 1. Goal flags in fog

- New optional level field `hideFlags` (boolean, default `false`).
  - `false`: 🚩 on goal tiles is always drawn, even on unexplored tiles (today's behaviour).
  - `true`: 🚩 is only drawn on tiles the human has explored (`state.explored[human][k]`).
- **Why:** it should start easy. The first fog level (5 "Im Nebel") still shows the flag; later `reach` levels (12, 18, 19) hide it.
- `hideFlags` is a rule, so it counts towards the level hash (part of the `level` block, like `units`). `levelHash` normalises it like the other optional fields: `hideFlags ?? false`.
- The runtime level and `state.level` carry `hideFlags`. The renderer reads `view.state.level.hideFlags`. The editor shows flags always (authoring).
- **Editor:** a checkbox "Zielfahnen im Nebel verstecken" in the level panel.

## 2. Single-player concession: "Dein Gegner gibt auf"

- Applies only to level games with goal `retire`.
- Won early when, after an action, **both** hold:
  - the human owns more than `RULES.concede.facilities` (0.75) of all takeable facilities on the map. If the map has none, this condition counts as met.
  - the human owns more than `RULES.concede.units` (0.9) of all units (units in `state.units` plus carrier passengers).
- The result is `state.result = { won: true, stars, reason: 'concede' }`, event `levelWon { stars, reason: 'concede' }`. The stars are as usual (by round).
- End screen: "Geschafft!" plus the line **"Dein Gegner gibt auf."** under the stars.
- Values in `src/config.js`: `RULES.concede = { facilities: 0.75, units: 0.9 }`.

## Consequences

- `tools/gen-campaign.mjs`: set `hideFlags: true` on levels 12, 18, 19. Level 20 intro: no hint that the tennis facility must be taken over. Regenerate all levels (the hashes change; not in production yet, so that's fine).
- `anforderungen.md` section 8a: both rules.

## Steps (TDD)

1. `tests/level-goals.test.js`:
   - concede wins a retire level once the human holds > 75 % facilities and > 90 % units (with `reason: 'concede'`)
   - no concession at exactly 75 % / 90 %
   - no concession in `reach`/`takeOver`/`hold` levels
   - no facilities on the map: units-only
   Run red → implement in `goals.js` (retire) + `RULES.concede` → green.
2. `tests/level-file.test.js`: `hideFlags` survives the round trip; `levelHash` treats a missing value like `false` and `true` differently. Then the renderer and the editor checkbox.
3. End-screen line in `main.js`/`game-view.js`. Generator changes, regenerate, `npm test`, `anforderungen.md`, `sw.js` CACHE +1.
4. Browser check (412 px):
   - level 5: flag visible in fog
   - level 12 or 18: flag hidden until explored
   - one retire level, ended by concession: the end screen shows "Dein Gegner gibt auf."
