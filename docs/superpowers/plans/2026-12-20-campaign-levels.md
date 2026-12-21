# Campaign levels 1–20 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A checked-in generator script that builds and simulates the first 20 campaign levels and replaces the 4 sample levels.

**Architecture:** `tools/gen-campaign.mjs` holds one description per level in a `LEVELS` array. For each entry it runs `loadLevel` → `validateLevel` → `saveLevel` and writes `levels/<id>.json`. It then simulates the level and writes `levels/index.json` in array order. The level files it produces are plain level files; the game doesn't change.

**Tech Stack:** Node ES modules, existing `src/logic/*` (no new dependencies).

**Spec:** `docs/superpowers/specs/2026-12-20-campaign-levels-design.md` (progression table = binding)

## Global Constraints

- The script is the **source** of levels 1–20. It overwrites `levels/<id>.json` and `levels/index.json`. Files in `levels/` that it doesn't own are removed from `index.json`; delete the old sample files `erster-lauf.json`, `erster-sieg.json`, `uebernahme.json`, `fackellauf.json`.
- `maxRank: 0` everywhere. Opponents only `amateur`. Units only jogger, golfer, tennis, torchbearer. `units` (production allow-list) only what the level needs.
- One new thing per level, as in the spec table. The intro names it; ≤ 200 characters, short simple German sentences, sports words only (`tests/language.test.js`).
- Ids `01-…` to `20-…` (short German slugs, e.g. `01-loslaufen`), `name` = title, `author: 'Sports Isle'`.
- Maps between 8×6 and 14×10.
- CLI: `node tools/gen-campaign.mjs` = all levels; `node tools/gen-campaign.mjs <id>` = only that level (index is still written for all). Exit code 1 if any level is invalid or the simulation doesn't win it within `rounds`.
- The simulation runs 8 seeds per level and prints `id: won in rounds [..], suggested stars [three, two], rounds limit N`. Suggested values: `three = median bot round`, `two = ceil(three * 1.5)`, `rounds ≈ 2 * three` (at least `two + 2`). Write the chosen values into `LEVELS` by hand, so the files stay stable; the script only suggests.
- Starting point for the simulation bot: the existing throwaway `.superpowers/mk-levels.mjs`. It has a greedy walker toward goal tiles for `reach`/`takeOver`, and `playTurn` from `src/logic/ai.js` for the opponents and for `retire`. Copy its ideas into the tool and clean them up; don't import from `.superpowers/`.
- After each task: `npm test` green, commit with a message ending in a blank line and `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Don't push or merge.

## Review Focus

1. **Fog levels (5, 10):** the bot must not cheat with map knowledge the child doesn't have. Let the bot explore before walking to a hidden flag, or accept a longer round count. Don't set `explored` to true for those levels.
2. **Level 7 (first fright):** the golfer's hit chance can miss for several turns. The round limit must allow for bad luck: check the worst seed, not just the median.
3. **Level 14 (hold):** the amateur must actually threaten the facility. Otherwise the level teaches nothing, so check in the simulation that the opponent gets near it at least once.
4. **Level 12** (reach with a park on the way): it must be winnable **without** taking over the park.
5. **Unlock chain:** after regeneration, old progress keys from the 4 sample levels no longer match. That's fine (not in production); just make sure the campaign screen still opens without errors.

---

### Task 1: Generator script with the jogger block (levels 1–5)

**Files:**
- Create: `tools/gen-campaign.mjs`, `levels/01-…json` to `levels/05-…json`
- Delete: `levels/erster-lauf.json`, `levels/erster-sieg.json`, `levels/uebernahme.json`, `levels/fackellauf.json`
- Modify: `levels/index.json` (written by the script)
- Test: `tests/bundled-levels.test.js` (already exists and covers validity and hash)

- [ ] **Step 1:** Write the script (structure, CLI, simulation, index writing as in the Global Constraints) with the `LEVELS` entries for levels 1–5 from the spec table:
  - 1: a straight route
  - 2: forest/hills, where the detour pays off
  - 3: a road
  - 4: moving several times under a tight limit
  - 5: fog with a hidden flag
  All of them are `reach`/`all` with jogger(s) only and no opponent.
- [ ] **Step 2:** `node tools/gen-campaign.mjs` → all 5 are won. Enter the suggested stars and limits, then run it again.
- [ ] **Step 3:** `npm test` → all PASS (the bundled-levels test checks the new files).
- [ ] **Step 4:** Commit `feat: campaign generator and jogger levels 1-5`.

### Task 2: Golfer and facilities (levels 6–14)

**Files:** Modify `tools/gen-campaign.mjs`; Create `levels/06-…` to `levels/14-…`

- [ ] **Step 1:** `LEVELS` entries for 6–14 following the spec table:
  - 6: reach with golfer and jogger
  - 7: 1 golfer vs 1 jogger, retire
  - 8: vs 2 joggers
  - 9: vs 3 joggers
  - 10: jogger scouts, golfer plays (fog), retire
  - 11: take over a free park
  - 12: reach past a park whose produced joggers help (`units: ['jogger']`); see Review Focus 4
  - 13: the golf course produces golfers, vs amateur, retire
  - 14: hold your own facility for 6 rounds (`until: 6`); see Review Focus 3
- [ ] **Step 2:** Generate, check the worst seed for 7 and 9 (Review Focus 2), enter the stars and limits.
- [ ] **Step 3:** `npm test` → PASS. Commit `feat: campaign levels 6-14 (golfer, facilities)`.

### Task 3: Tennis, torch bearer, finale (levels 15–20), docs, check

**Files:** Modify `tools/gen-campaign.mjs`, `tests/bundled-levels.test.js`, `sw.js` (CACHE +1), `anforderungen.md` (campaign section: a short list of the 20 levels, one line each; note that the script is the source); Create `levels/15-…` to `levels/20-…`

- [ ] **Step 1: Failing test.** Add to `tests/bundled-levels.test.js`:

```js
test('the campaign has exactly 20 levels with ids 01-… to 20-…', () => {
  const index = JSON.parse(readFileSync('levels/index.json', 'utf8'));
  assert.equal(index.length, 20);
  index.forEach((e, i) => assert.ok(e.file.startsWith(String(i + 1).padStart(2, '0') + '-'), e.file));
});
```

  Run it → FAIL (14 levels).
- [ ] **Step 2:** `LEVELS` entries for 15–20 following the spec table:
  - 15: tennis second serve, retire
  - 16: tennis and golfer, vs amateur
  - 17: take over the rival's tennis facility
  - 18: torch to the flag, no opponent
  - 19: torch with an escort vs amateur
  - 20: finale with everything learned, vs amateur
  Generate them and enter the stars and limits.
- [ ] **Step 3:** `npm test` → PASS. CACHE +1, update `anforderungen.md`.
- [ ] **Step 4: Browser check** at 412 px. Server: `node .superpowers/serve.mjs` in the background (note the PID and stop exactly that one at the end). Driver: `node --experimental-websocket .superpowers/drive.mjs <steps.json>` (examples `.superpowers/cam1.json`, `lv-*.json`).
  - Play levels 1, 7, 11, 14 and 18 through the campaign screen until "Geschafft!" (set `si.progress` so they are unlocked; the keys come from `loadLevel(file).level.key`).
  - Check that the intro is readable and the units are visible at the start.
  - Report `EXC` lines.
- [ ] **Step 5:** Commit `feat: campaign levels 15-20 and docs`.
