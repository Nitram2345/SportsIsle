# Friendly Sports Language (Step 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything a player sees, and the docs, speak sports instead of war, and the game is called "Sports Isle".

**Architecture:** Text-only change: string literals in `src/` (UI messages, info panel, thrown error messages that reach the player as toasts), `index.html`, `manifest.json`, docs. Code identifiers stay (step 2). A new test scans string literals and page files for war words, so regressions fail `npm test`.

**Tech Stack:** Vanilla JS, Node built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-17-friendly-language-design.md`

## Global Constraints

- Glossary from the spec is binding for all visible German text: Motivation 🔋 (not HP/❤), Gelassenheit (Verteidigung), Stärke (Angriffswert), anspielen/Anspielen (angreifen/Angriff), „Schreck! −n Motivation“, „🏠 … gibt den Sport auf“, „geht baden und gibt auf“, Gegner (not Feind), übernommen/übernehmen (erobert/erobern), Konter, Tackling (Rammen), Manndeckung (Kontrollzone), Ziele (Angriffsziele), Spiel/Duell (Kampf). Treffer, daneben, Gegner, Sieg, ausgeschieden stay.
- Name: "Sports Isle". Storage keys `si.save`, `si.maps`; `sw.js` `CACHE = 'si-v1'`.
- No rule or number changes; no code identifier renames (`attack`, `hp`, `ram`, `zoc` … stay).
- Old specs/plans in `docs/superpowers/` keep their wording (history).

## Review Focus

1. Error messages thrown in `src/logic/` reach the player as toasts – they count as visible text. → `tests/language.test.js` scans string literals in all of `src/`.
2. Map editor texts (`src/ui/editor-view.js`) – visible too. → same scan.
3. Saves under the old `sbi.*` keys – ignored, game starts clean, no crash. → test `storage uses si keys`.
4. Existing tests that match old German error texts – update them to the new wording, never loosen the assertion.
5. Info-panel stat labels (HP, Angriff, Verteidigung) – → same scan (❤, Angriff, Verteidigung in the word list).

---

### Task 1: Name, storage keys, language guard test

**Files:** Create `tests/language.test.js`. Modify `index.html` (`<title>`, `<h1>`), `manifest.json` (`name`, `short_name`), `src/storage.js:2`, `sw.js:2`, `README.md` (title and name mentions), `CLAUDE.md` (title line, overview).

**Interfaces:** Produces `WAR_WORDS` list inside the test: `['Angriff', 'angreif', 'Feind', 'erober', 'ausgeschaltet', 'Gegenschlag', 'Kampf', 'Kontrollzone', 'Zone des Gegners', 'getötet', 'ertrunken', 'Battle', 'Verteidigung', '❤', 'Ramm', 'gerammt', 'Schaden']` plus whole-word `tot`.

- [ ] **Step 1: Write failing tests** in `tests/language.test.js`:
  - `no war words in what players see` – for `index.html` and `manifest.json` the whole text; for every `.js` file under `src/` the string literals only (regex over `'…'`, `"…"`, `` `…` `` on one file's text); assert no entry of `WAR_WORDS` occurs (case-insensitive), message lists file and word.
  - `game is called Sports Isle` – `index.html` `<title>` is `Sports Isle`; `manifest.json` `name === 'Sports Isle'`.
  - `storage uses si keys` – `src/storage.js` text contains `'si.save'` and `'si.maps'` and no `sbi.`.
- [ ] **Step 2: Run** `node --test tests/language.test.js` → all three FAIL.
- [ ] **Step 3: Implement** name, keys, `CACHE = 'si-v1'`, README/CLAUDE.md name.
- [ ] **Step 4: Run** `node --test tests/language.test.js` → name and storage PASS; war-word test still FAILS (Task 2). `npm test` otherwise green.
- [ ] **Step 5: Commit** `feat: game is called Sports Isle` (war-word test committed with `{ todo: 'step 1, task 2' }` so the suite stays green; Task 2 removes the todo).

### Task 2: Sports wording everywhere

**Files:** Modify string literals in `src/ui/game-view.js`, `src/ui/editor-view.js`, `src/render/renderer.js`, `src/render/terrain.js`, `src/render/anim.js`, `src/main.js`, `src/config.js` (visible names/descriptions only), thrown messages in `src/logic/*.js`; `anforderungen.md` (whole doc, plus „Stand“ line); `README.md` terms; tests that assert on changed messages.

- [ ] **Step 1:** Remove the `todo` from `no war words in what players see`; run → FAIL listing every offending literal.
- [ ] **Step 2:** Reword each listed literal per the glossary (event messages: „Schreck! −n 🔋“, „🏠 <Einheit> gibt den Sport auf“, „Gegner entdeckt!“, „<Sportstätte> übernommen“, „🥋 Konter!“, „🏉 Tackling!“, „Manndeckung – Halt!“, „Eine Einheit geht baden und gibt auf“; info panel: „🔋 Motivation“, „Stärke“, „Gelassenheit“).
- [ ] **Step 3: Run** `npm test` → all pass (fix tests that matched old texts by updating their expected text).
- [ ] **Step 4:** Rewrite `anforderungen.md` with the glossary (keep structure and all rules; add a short „Sprache“ section with the glossary table), README terms.
- [ ] **Step 5: Manual check:** headless browser screenshot of a game turn with an info panel open and a „Schreck“ toast; read it for leftover war words.
- [ ] **Step 6: Commit** `feat: sports instead of war words`
