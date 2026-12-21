# Campaign levels 1–20 – short design (step 3)

**Intent:** The first 20 campaign levels for children aged 7+. Very slow progression: one new thing per level. Builds on the level system from `2026-12-19-levels-design.md`.

**Goals:**
- 20 bundled levels in `levels/`, in the order of the table below. They replace the 4 sample levels (erster-lauf, erster-sieg, uebernahme, fackellauf); their files are removed.
- Every level is valid, winnable within its round limit, and has a short intro (≤ 200 characters, simple sentences) that names the new thing.

**Non-goals:**
- Ranks (`maxRank: 0` everywhere).
- Water, hockey and marking, and units other than jogger, golfer, tennis and torch bearer.
- New game features.

**Anti-goals:**
- A level that is unwinnable or frustrating for a child.
- Two new things in one level.
- Opponents stronger than `amateur`.

## Progression (decided by the user)

| Block | Level | New | Goal |
|---|---|---|---|
| Jogger | 1 | Tap and walk | reach, straight route |
| | 2 | Forest and hills cost more | reach, the detour pays off |
| | 3 | Road: walk faster | reach |
| | 4 | Moving several times (jogger) | reach, tight round limit |
| | 5 | Fog: you can't see everything | reach on a hidden flag |
| Golfer | 6 | Moving the golfer | reach with golfer and jogger |
| | 7 | Playing, the first fright | 1 golfer vs 1 jogger (amateur), retire |
| | 8 | Range: the golfer hits from far away | vs 2 joggers |
| | 9 | Hit chance: not every shot lands | vs 3 joggers |
| | 10 | Jogger scouts, golfer plays | mixed, retire |
| Facilities | 11 | Taking over a facility | take over a free park |
| | 12 | Producing: new joggers | take over, then reach |
| | 13 | The golf course produces golfers | vs amateur, retire |
| | 14 | Holding out | hold your own facility for 6 rounds |
| Tennis | 15 | Tennis player: second serve | retire |
| | 16 | Tennis and golfer together | vs amateur |
| | 17 | Take over the rival's tennis facility | takeOver |
| Mix | 18 | Torch bearer | torch to the flag, no opponent |
| | 19 | Torch bearer with an escort | vs amateur |
| | 20 | Finale: everything learned so far | vs amateur |

Note on level 12: "take over, then reach" can't be expressed as a single goal today (only one goal per level). My call: goal `reach` with `who: "all"`. The start units have to go to the flag, and the way there leads past a park whose produced joggers help (scouting). Taking over isn't required, but the intro suggests it. Sequences come in step 4.

## Approach (decided by the user)

- **Chosen:** a generator script. Each level is described in code (terrain rows, buildings, starts, level block) and written via `saveLevel`, so `hash` is correct. A simulation then plays every level automatically (a simple greedy bot for the human plus the real AI for the opponent, several seeds). The star thresholds come from the simulated win rounds: 3 stars ≈ bot round, 2 stars ≈ +50 %, round limit ≈ double.
- Rejected: clicking through the editor with browser automation (slow, expensive, same result), and hand-writing JSON (typos, the hash has to be calculated separately).
- **The script is the source of levels 1–20 (decided by the user, option b):** `tools/gen-campaign.mjs` is checked in. Changes to these levels are made only in the script and then regenerated; the editor is for new levels. We keep working interactively on the levels for now; whether the editor becomes the source later will be decided then. The script isn't loaded by the app (not in the SW SHELL).
- Usage: `node tools/gen-campaign.mjs` (all levels) or `node tools/gen-campaign.mjs <id>` (one level). It writes `levels/<id>.json` and `levels/index.json`, simulates each level and stops with an error if a level is not won within its round limit. It prints the suggested star thresholds.

## Constraints

- Level format, `validateLevel` and `tests/bundled-levels.test.js` from step 2. The test now also checks that there are exactly 20 levels in `index.json`.
- Small maps (roughly 8×6 to 14×10), so everything fits at 412 px with little scrolling.
- `units` (allowed units) only contains what the level teaches or needs.
- Sports words in all texts. Level ids are short slugs (`01-loslaufen` … `20-finale`), and titles are German.
- `sw.js` CACHE +1. `anforderungen.md`: the campaign section lists the 20 levels briefly.

## Left to the builder

- Exact maps, titles and intro wordings within the table and the rules above.
- How the simulation bot works, as long as it shows that the level can be won.
- A browser check of samples: levels 1, 7, 11, 14 and 18 played through the campaign UI at 412 px.
