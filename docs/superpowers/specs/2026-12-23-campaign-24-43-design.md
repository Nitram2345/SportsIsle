# Campaign levels 24–43 – short design

**Intent:** The next 20 campaign levels for kids aged 7+. Slow progress, combinational thinking. Builds on `2026-12-20-campaign-levels-design.md` (levels 1–20) and `2026-12-23-sequences-and-waves-design.md` (sequences, waves; levels 21–23).

**Rules decided by the user:**
- A new unit only every 5 levels (24, 29, 34, 39). The first level with a new unit is **exclusive**: the player's units and `units` allow only that type.
- Not all known units are available in every level. Each level allows 2–3 types (`level.units`), which forces combinations.
- One new thing per level. Slow progress.
- The lifeguard comes after level 43 (not in this block).

**Goals:**
- 20 more bundled levels `24-…` to `43-…` in `levels/`, in the order of the table, appended to `levels/index.json`.
- Every level is valid and winnable within its round limit (simulation in the generator), with an intro of ≤ 200 characters in simple sentences that names the new thing.

**Non-goals:** new game features; lifeguard, beach tower, rugby, climber, table tennis, physio, canoes, shot put.

**Anti-goals:** an unwinnable or frustrating level; two new things in one level; a new unit in a level that isn't exclusive.

## Progression (decided by the user)

| Level | New | Player units (`units`) | Goal |
|---|---|---|---|
| **24** | **Hockey player**: strong, only on open terrain | hockey only | retire |
| 25 | ⚡ Sprint field | jogger, hockey | reach |
| 26 | Marking: stopping rivals | hockey, golfer | waves |
| 27 | 💪 Weight room | golfer, tennis | retire |
| 28 | Hockey field | hockey, jogger | takeOver, then hold |
| **29** | **Soccer player**: a hit dazes | soccer only | retire |
| 30 | Merging → Club ★ (`maxRank` ≥ 1) | soccer, golfer | retire |
| 31 | 😌 Calm spot | tennis, hockey | hold |
| 32 | Producing Club directly | golfer, jogger | takeOver, then retire |
| 33 | Wave with Club rivals (`wave.rank`) | soccer, hockey | waves |
| **34** | **Swimmer**, water | swimmer only | reach, no rival |
| 35 | Swimming pool, island | swimmer, golfer | takeOver |
| 36 | Jogger builds a road | jogger, torch bearer | torch reach, no rival |
| 37 | First rival "Club Spieler" (`club`) | swimmer, tennis, soccer | retire |
| 38 | Wave along the coast | swimmer, hockey | waves |
| **39** | **Karateka**: tough, plays back | karate only | retire |
| 40 | Counter: don't play from next to him | golfer, karate | retire |
| 41 | Karate as a wall against waves | karate, hockey | waves |
| 42 | Holding on the island | swimmer, karate | hold |
| 43 | Finale 2: island map | swimmer, soccer, karate | retire, rival `club` |

## Calls made by me (marked)
- "Exclusive" applies to the player. Rivals in an exclusive level are simple (joggers/golfers, `amateur`), so it stays easy. *(my call)*
- Order of the new units: hockey → soccer → swimmer → karate (land first, then water as the bigger step). The user agreed.
- Rival up to level 36: `amateur`; from 37: `club` allowed (37, 43, and later where it fits).
- Ranks: `maxRank: 0` up to 29, from level 30 `maxRank: 1` (Club), unless a level needs more. *(my call)*

## Approach
- **Chosen (as for 1–20):** the generator `tools/gen-campaign.mjs` stays the source. Levels 24–43 are added there, written via `saveLevel` and simulated with many seeds. The star thresholds come from the simulation.
- Rejected: building in the editor via the browser (slow, expensive), and writing JSON by hand (the hash is wrong, typos).

## Constraints
- Level format, `validateLevel`, `tests/bundled-levels.test.js` (expected count 23 → 43).
- Small maps (about 8×6 to 14×10), sports words, slug ids `24-…`, German titles.
- `sw.js` CACHE +1; the campaign section in `anforderungen.md` lists levels 24–43 briefly.

## Left to the builder
- Exact maps, titles, intros, round limits within the table.
- Extending the simulation bot where a level needs it (merging, special fields, road building, swimming over water, marking in front of waves). If a level can't be simulated sensibly, ask instead of weakening the level.
- Browser spot check: levels 24, 30, 34 and 39 through the campaign UI at 412 px.
