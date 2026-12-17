# Sports Isle

Rundenbasiertes Strategiespiel auf Hex-Karte inspiriert von Battle Isle 2 – aber sportliches Kräftemessen statt Krieg: Sportler spielen einander an, und wer genug Schreck abbekommen hat, gibt den Sport auf.
Läuft als PWA im Browser und auf dem Handy, offline spielbar. Hot-Seat für 2 bis 16 Spieler an einem Gerät.

## Spielen

Kein Build nötig, nur ein statischer Webserver:

```bash
npx http-server -c-1 -p 8080
```

Dann `http://localhost:8080` öffnen.

## Spielprinzip

- Jeder Spieler startet mit wenigen Einheiten (von der Map vorgegeben) und erkundet die Karte.
- **Sportstätten** übernehmen (Zug darauf beenden) und dort neue Einheiten herstellen.
- **Nebel der Sicht:** Entdecktes Gelände bleibt bekannt, fremde Einheiten sieht man nur in Sichtweite.
- **Sonderfelder** geben 3 Züge lang einen Bonus.
- Verloren hat, wer weder Einheiten noch Sportstätten hat. Der Letzte gewinnt.

| Einheit | Schlagweite | Besonderheit |
|---|---|---|
| Golfer | 3 | schlägt über Hügel, nicht über Berge |
| Tennisspieler | 2 | Hügel und Gebäude blockieren |
| Hockeyspieler | 2 (im Wald 1) | viel Stärke, alles Bodennahe blockiert; 🧱 Manndeckung |
| Jogger | 1 | schnell, sieht weit, übernimmt Sportstätten; darf Restbewegung für weitere Züge nutzen; schwacher Tritt nur vor dem ersten Schritt; 🛤️ legt Wege an (Berg 7, Hügel/hügeliger Wald/Dünen 4, Wald 3, sonst 2 Runden) |
| Fußballer | 2 | 🧱 Manndeckung; nach einem Treffer im nächsten Zug 🤕 angeschlagen (kein Anspielen, halbe Bewegung) |
| Karateka | 1 | viel Motivation und Gelassenheit; 🥋 kontert, wenn er von direkt daneben angespielt wird |
| Rugbyspieler | – | hohe Gelassenheit; 🏉 Tackling nach mind. 2 Feldern Anlauf: Gegner wird 1 Feld weggedrückt, der Rugbyspieler nimmt seinen Platz ein (kann er nicht ausweichen, bleibt der Rugbyspieler davor stehen); ignoriert Manndeckung |
| Bergsteiger | 2 | wirft Steine; Hügel (auch hügeliger Wald) und Berge kosten ihn nur 1; auf dem Berg +2 Sicht und nichts blockiert seinen Wurf; bergab +1 Stärke und Reichweite |
| Schwimmer | 1 | einzige Einheit im Wasser (Fluss, See, Meer: 1 Punkt); an Land langsam (2 Punkte, Straße 1) |
| Tischtennisspieler | 1 | wenig Stärke, aber 🏓 2× anspielen pro Zug |
| Physiotherapeut | – | spielt nicht an; ➕ behandelt eine eigene Einheit daneben (+3 Motivation, hebt „angeschlagen“ auf) |
| Rettungsschwimmer | 2 | 🏊 schwimmt; 📣 Trillerpfeife (kein Schreck, Ziel angeschlagen); 🛟 trägt eine Einheit übers Wasser; aus dem Strandturm |
| Kugelstoßer | 1 | langsam, viel Motivation; 💥 die Kugel trifft auch den Gegner dahinter mit halber Kraft; aus dem Leichtathletikstadion |
| Kanu (1er/2er/4er/8er) | – | nur Wasser; 🏉 Tackling wie der Rugbyspieler (Ziele im Wasser oder am Ufer); zwei gleich große Kanus lassen sich zusammenlegen (Bewegung +1, Motivation/Stärke × 1,4); aus dem Bootshaus |

Steht das Ziel auf einer Straße, reicht der Schlag 1 Feld weiter.

**Stufen:** Zwei gleiche Sportler gleicher Stufe lassen sich zusammenlegen: Freizeit → ★ Club → ★★ National → 🏆 Profi, jeweils Motivation und Stärke × 1,4. Helfer (Jogger, Physio, Rettungsschwimmer) bekommen statt mehr Stärke eigene Boni (siehe `anforderungen.md`).

**Seichtes Wasser:** umgibt jedes Land mit 1 Feld. Alle können hineinwaten, dort endet die Bewegung; heraus geht es genau 1 Feld weit. Schwimmer werden nicht gebremst.

**Manndeckung (🧱):** Wer ein Nachbarfeld eines gegnerischen Hockeyspielers oder Fußballers betritt, muss dort stehen bleiben. Der Jogger behält seine Restpunkte, darf aber nur genau zurück.

## Map-Editor

Gelände, Straßen, Gebäude, Sportstätten, Sonderfelder und Startpunkte malen.
Maps sind JSON-Dateien und lassen sich exportieren, importieren und weitergeben.
Mitgelieferte Maps liegen in `maps/` und sind in `maps/index.json` eingetragen:
Insel-Duell (2), Vierland (4), Archipel (16), Die Erde (16), Philippinen (6), Mordor (4), Mars mit Ozean (6), Hawaii (5), Alpen (4).

## Entwicklung

- Reines HTML5 / Canvas / JavaScript (ES-Module), keine Abhängigkeiten.
- Alle Spielwerte in `src/config.js`, Spiellogik in `src/logic/` (ohne DOM).
- Figuren und Sportstätten als bearbeitbare SVGs in `units/` und `facilities/`.
- Tests: `npm test` (Node ≥ 21).
- Neue Dateien in `sw.js` (`SHELL`) eintragen und `CACHE` hochzählen – der Test meldet vergessene Einträge.

Design und Plan: `docs/superpowers/specs/` und `docs/superpowers/plans/`.
