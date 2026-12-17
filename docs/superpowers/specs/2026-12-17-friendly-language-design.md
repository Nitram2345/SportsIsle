# Sports Isle: friendly sports language – design

## Intent
The game should feel like a cheeky sporting contest, not a war. A golf ball does not hurt anyone,
it gives you a fright; after enough frights a player has had enough and **gives up the sport**
(like Nico Rosberg after his title) – the unit leaves the map. Words like death, kill, enemy,
attack, conquer, zone of control go. The game's name is **Sports Isle** ("Battle" came only from
the 90s inspiration Battle Isle).

Following DDD, code and spoken language should mirror each other; that is done in two steps.

## Goals
- Step 1 (this change): everything a player sees, plus docs, uses the glossary below. Name
  "Sports Isle" everywhere (title, start screen, manifest, README, CLAUDE.md, anforderungen.md,
  specs/plans keep their history). Storage keys and cache name become `si.*` / `si-v1`
  (old saves are dropped – not in production yet).
- Step 2 (separate design/plan later): code identifiers, events and config fields follow the same
  glossary (column "code" below).

## Non-goals
- No rule changes: numbers, damage formula, removal at 0 stay as they are.
- Step 1 does not rename code identifiers.

## Anti-goals
- Visible war words left in the UI (death, killed, enemy/Feind, attack/Angriff, conquer/erobern,
  zone of control, counter-strike) – would be a failure.

## Glossary (ubiquitous language)

| Today (UI) | New (UI, German) | Code (step 2) |
|---|---|---|
| HP / ❤ | Motivation 🔋 | `motivation` (was `hp`) |
| Verteidigung | Gelassenheit | `calm` (was `def`) |
| Angriff (Wert) | Stärke | `power` (was `atk`) |
| angreifen / Angriff (Aktion) | anspielen / Anspielen | `play` (was `attack`), `playTargets` |
| Treffer: −n ❤ | Schreck! −n Motivation | event `fright` (was `damage`) |
| ausgeschaltet / tot | 🏠 gibt den Sport auf | event `retired` (was `killed`) |
| ertrunken | geht baden und gibt auf | event `soaked` (was `drowned`) |
| Feind entdeckt | Gegner entdeckt | `rival`/`rivals` where code says enemy |
| erobert / erobern | übernommen / übernehmen | `takeOver` (was `capture`), `captured` → `takenOver` |
| Gegenschlag | Konter | `counter` (stays) |
| Rammen | Tackling | `tackle` (was `ram`) |
| Kontrollzone | Manndeckung | `marking` (was `zoc`/`zone`) |
| Angriffsziele | Ziele | – |
| Kampf | Spiel / Duell | – |
| Treffer / daneben, Gegner, Sieg, ausgeschieden | stay (sports language) | – |

## Approaches
- A – only what players see. B – also code. **C (picked): A now, B as its own later step**, so the
  visible change ships quickly and the code rename gets its own tests and review.

## Left to the builder
- Exact wording of each message and info-panel line, as long as it uses the glossary.
- The 🔋 icon may be swapped for another non-heart symbol if it reads badly on the map.
- Grep check (test): no visible war word remains in `index.html`, `src/ui/`, `src/render/`,
  `manifest.json` (list: Angriff, angreif, Feind, erober, ausgeschaltet, Gegenschlag, Kampf,
  Kontrollzone, Zone des Gegners, tot, getötet, ertrunken, Battle).
