# Sports Isle – Anforderungen

Lebendes Dokument: beschreibt den **aktuellen** Stand des Spiels. Bei jeder Änderung an Regeln, Einheiten, Gelände, Maps oder Bedienung wird es im selben Commit mitgepflegt.

- Ursprüngliches Design (MVP): `docs/superpowers/specs/2026-10-28-sports-battle-isle-mvp-design.md`
- Spielwerte: Quelle der Wahrheit ist `src/config.js`. Die Tabellen hier sind ein Abbild davon.

Stand: 2026-12-17 (Sports Isle: Sportsprache statt Kriegswörter)

---

## 1. Kernkonzept

Rundenbasiertes Strategiespiel auf Hex-Karte inspiriert von **Battle Isle 2**, aber als sportliches Kräftemessen statt Krieg. Sportstätten stellen Sportler her; Sportler spielen einander an, erkunden und übernehmen Sportstätten. Wer genug Schreck abbekommen hat, gibt den Sport auf (siehe Abschnitt Sprache).

- **Plattform:** PWA (Browser, iOS, Android), installierbar, offline spielbar.
- **Technik:** HTML5 Canvas, Vanilla JavaScript (ES-Module), kein Framework, kein Build-Schritt.
- **Multiplayer:** Hot-Seat für 2–16 Spieler an einem Gerät. Später: Server, der Aktionen weiterreicht.
- **Hosting:** statisch aus dem Git-Repo (z. B. GitHub Pages).

### 1.1 Sprache

Sportlich statt kriegerisch: ein Golfball verletzt niemanden, er erschreckt. Nach genug Schreck hat eine Einheit keine Motivation mehr und **gibt den Sport auf** (sie verlässt das Feld). Verbindlich für alle Texte im Spiel (auch für den Code: `play`, `fright`, `motivation`, `power`/`calm`, `tackle`, `marking`, `rival`, `takeOver`, `retired`/`soaked`; `tests/language.test.js` wacht darüber), Herleitung in `docs/superpowers/specs/2026-12-17-friendly-language-design.md`:

| Begriff | statt |
|---|---|
| Motivation 🔋 | HP / Lebenspunkte ❤ |
| Stärke 💪 | Angriffswert ⚔ |
| Gelassenheit 😌 | Verteidigung 🛡 |
| anspielen / Anspielen | angreifen / Angriff |
| Schreck (−n Motivation) | Schaden |
| gibt den Sport auf 🏠 | ausgeschaltet, tot |
| geht baden und gibt auf | ertrinkt |
| übernehmen / übernommen | erobern / erobert |
| Konter | Gegenschlag |
| Tackling | Rammen |
| Manndeckung | Kontrollzone |
| Gegner, Treffer, daneben, Sieg, ausgeschieden | bleiben (Sportsprache) |

Ein Test (`tests/language.test.js`) prüft, dass in den Texten des Spiels keine Kriegswörter stehen.

## 2. Partie

1. Map und Spielerzahl wählen (2 bis Anzahl Startpunkte, max. 16). Name, Farbe und **Mensch oder Computer** (mit Stufe) je Spieler, keine doppelten Farben.
2. Startpunkte werden möglichst weit auseinander vorgeschlagen, neu würfeln möglich. Einheiten unbenutzter Startpunkte entfallen, ihre Sportstätten werden neutral.
3. Spieler ziehen reihum. Vor dem Zug eines **Menschen** verdeckt ein **Übergabe-Bildschirm** die Karte vollständig („Gerät an … geben“), aber nur wenn das Gerät wirklich den Besitzer wechselt: spielt nur ein Mensch mit, sieht er ihn nie. Ausscheiden wird dort angezeigt (ohne Übergabe als kurze Meldung).
4. **Verloren** hat, wer weder Einheiten noch Sportstätten besitzt. **Gewonnen** hat der letzte Übrige.
5. Der Spielstand wird nach jeder Aktion im Browser gespeichert (ein Spielstand). Wird ein Spiel während eines Computerzugs fortgesetzt, spielt der Computer sofort weiter.

### 2.1 Computer-Gegner

Jeder Platz kann ein Computer sein (regelbasiert, keine KI, kein Netz), beliebig gemischt – auch nur Computer. Vier Stufen, alle fair; stärkere spielen nur besser. Werte in `AI_LEVELS` (`src/config.js`), Logik in `src/logic/ai.js`.

| Stufe | Verhalten |
|---|---|
| **Einfacher Amateur** | wählt oft (50 %) eine zufällige erlaubte Aktion, lässt manchmal Einheiten stehen, nutzt kein Nachlaufen, legt nur zufällig zusammen (wenn zwei passende Einheiten schon nebeneinander stehen), baut zufällig. |
| **Club Spieler** | meist das beste Anspielen (erwarteter Schreck = Schreck × Trefferchance, zum Aufgeben bringen zuerst), übernimmt nahe Sportstätten, achtet kaum auf Gefahr, baut die schnellste Einheit. |
| **Nationaler Held** | meidet zusätzlich Felder, auf denen er unterlegen ist und die Einheit aufgeben könnte, schickt Einheiten mit wenig Motivation zum Physio, legt gezielt zusammen, konzentriert sich auf angeschlagene Ziele, baut nach Wert (Stärke, Motivation, Reichweite; Boote/Schwimmer am Wasser, ein Physio wenn keiner da). |
| **Internationale Spitze** | wie Nationaler Held, plus abgestimmte Reihenfolge (erst alles Anspielen und Pfeifen, dann Züge; Pfiff bevorzugt auf Ziele, die andere noch anspielen können). |

| Stufe | Kennt Gelände | Merkt sich gesehene Gegner |
|---|---|---|
| Einfacher Amateur | nur erkundete Felder | nein |
| Club Spieler | nur erkundete Felder | ja |
| Nationaler Held | nur erkundete Felder | ja |
| Internationale Spitze | ganze Karte | ja |

- **Kein Schummeln:** sonst sieht der Computer nur seinen Nebel, baut normal schnell, hat keine Bonuswerte und ändert den Spielstand nur über dieselben Aktionen wie ein Mensch. Erinnerte Gegner zählen für Gefahr und Planung, angespielt werden sie erst, wenn sie wieder sichtbar sind; sieht er ihr Feld leer, vergisst er sie.
- **Erkunden:** Wege plant er über erkundete Felder; Unerkundetes ist Ziel, nicht Weg. Erkundet wird vor allem mit den **Späher-Einheiten** Jogger und 1er-Kanu (`scout` in `src/config.js`): sie suchen unerkundetes Land und Sportstätten und jagen keine Gegner. Alle anderen ziehen zu Sportstätten, die ihm nicht gehören, und (Einheiten, die anspielen können) zu bekannten Gegnern; ins Unerkundete nur, wenn in der Nähe nichts Bekanntes ist.
- Sein Würfel für Zufallsentscheidungen ist ein eigener (gespeichert in seinen Notizen), die Würfel des Spiels fürs Anspielen bleiben unberührt: dieselben Aktionen ergeben dasselbe Spiel.
- **Übersetzen:** Kann eine Landeinheit kein Ziel über bekanntes Land erreichen (auch kein unerkundetes Land), wartet sie auf eine Fähre: sie läuft zum nächsten eigenen Rettungsschwimmer mit freiem Platz und steigt ein. Ein leerer Rettungsschwimmer schwimmt zu wartenden Einheiten; ein beladener schwimmt dorthin, wo der Passagier sein Ziel erreicht, und lässt ihn im nächsten Zug aussteigen. Als Abkürzung (wenn es auch zu Land ginge) setzt er nicht über. Ab Club gezielt, der Amateur nur zufällig. Fehlt ein Rettungsschwimmer, während Einheiten warten, bauen Nationaler Held und Internationale Spitze bevorzugt einen.
- Nicht genutzt: Wegebau.

## 3. Karte

### 3.1 Raster und Schichten
Pointy-Top-Hex, odd-r-Koordinaten. Jedes Feld hat: **Gelände** (genau eins), **Straße** ja/nein, **Bebauung** (keine / Gebäude / Park / Sportstätte), optional **Startpunkt** und **Sonderfeld**.

### 3.2 Gelände

| Gelände | Zeichen | Bewegung | Gelassenheit | Höhe | Wegebau (Runden) | Hinweis |
|---|---|---|---|---|---|---|
| Grasland | G | 1 | 0 | 0 | 2 | |
| Steppe | T | 1 | 0 | 0 | 2 | |
| Strand | S | 1 | 0 | 0 | 2 | |
| Dünen | D | 2 | 0 | 1 | 4 | bodennah (blockt Hockey) |
| hügeliges Grasland | g | 2 | +1 | 1 | 4 | Hügel |
| Hügel | H | 2 | +1 | 1 | 4 | Hügel |
| Wald | F | 2 | +1 | 0 | 3 | Wald |
| hügeliger Wald | h | 3 | +2 | 1 | 4 | Hügel + Wald |
| Moor | B | 3 | 0 | 0 | 2 | nicht bebaubar |
| Berg | M | 3 | +2 | 2 | 7 | nicht bebaubar |
| Fluss | R | 3 | 0 | 0 | – | Straße darauf = Brücke |
| See | L | – | – | 0 | – | nur Schwimmer |
| Meer | W | – | – | 0 | – | nur Schwimmer |
| Seichtes Wasser | U | s. u. | 0 | 0 | – | Ring um jedes Land |

- **Straße:** kostet 1 Bewegungspunkt auf jedem passierbaren Gelände.
- **Seichtes Wasser:** umgibt jedes Land mit genau 1 Feld (Meer/See neben Land wird automatisch seicht, auch im Editor). Alle Einheiten können **hineinwaten**, dort endet die Bewegung. **Heraus** geht es genau 1 Feld weit (egal welche Kosten), danach ist die Bewegung zu Ende – auch für den Jogger. Schwimmer werden nicht gebremst.
- Gebäude, Parks und Sportstätten nur auf bebaubarem Gelände (nicht auf Wasser, Berg, Moor, Fluss). Ausnahme: **Strandtürme** und **Bootshäuser** stehen nur auf Strand oder seichtem Wasser.

### 3.3 Sonderfelder
Betreten (auch Durchlaufen) gibt einen Bonus für **3 eigene Züge**; der Zug der Aufnahme zählt nicht mit. Gleiches Feld erneut: Dauer beginnt von vorn. Ein Bewegungsbonus gilt erst ab dem nächsten Zug.

| Sonderfeld | Bonus |
|---|---|
| ⚡ Sprint | Bewegung +2 |
| 💪 Kraftraum | Stärke +2 |
| 😌 Ruhepol | Gelassenheit +1 |

### 3.4 Nebel der Sicht (zweistufig)
1. **Nie erkundet:** gleiche Farbe wie der Bereich außerhalb der Karte – der Spieler erkennt nicht einmal die Kartengröße.
2. **Erkundet, aber gerade außer Sicht:** Gelände, Bebauung und Sonderfelder bleiben sichtbar (abgedunkelt), Sportstätten zeigen den **zuletzt gesehenen** Besitzer, fremde Einheiten sind unsichtbar.

Sicht kommt von eigenen Einheiten und eigenen Sportstätten; Gelände blockiert Sicht nicht.

## 4. Bewegung

- Bewegungspunkte gegen Geländekosten. **Nur über bereits erkundete Felder.**
- Felder mit Einheiten sind kein Ziel; durch **eigene** Einheiten darf man hindurch.
- Eine Einheit **zieht oder greift an** pro Zug. Nach einem Zug verfallen restliche Punkte (Ausnahme Jogger, s. u.).
- **Entdecken unterwegs:** wird eine fremde Einheit sichtbar, bleibt die eigene sofort stehen und behält ihre Restpunkte; der Spieler entscheidet neu (gilt für alle Einheiten).
- **Manndeckung (🧱 Hockey, Fußball):** wer ein Nachbarfeld eines sichtbaren gegnerischen Hockeyspielers/Fußballers betritt, muss dort stehen bleiben; hindurch geht nicht. Wer seinen Zug schon in einer Manndeckung beginnt, darf frei wegziehen.
- **Bedienung:** erster Tipp auf das Ziel zeigt den Weg, zweiter Tipp bewegt.

## 5. Anspielen und Schreck

- **Schreck:** `max(1, Stärke − (Gelassenheit + Geländebonus des Ziels))`.
- **Schlagbahn:** gezählt werden nur Felder **zwischen** anspielender Einheit und Ziel; liegt die Linie auf einer Kante, blockiert sie nur, wenn beide Felder blockieren. Einheiten blockieren nie.
- **Straßenbonus:** steht das Ziel auf einer Straße, reicht der Schlag 1 Feld weiter (bei Einheiten mit Straßenbonus).
- Ziele müssen für den eigenen Spieler sichtbar sein (eine andere eigene Einheit darf das Ziel „sehen“).

## 6. Einheiten

Alle Einheiten gibt es in männlicher, weiblicher und diverser Darstellung mit zufälligem **Skin** (Variante, Hautton, Frisur), der für die Lebensdauer der Einheit gleich bleibt und keinen Einfluss auf das Spiel hat. Die Spielerfarbe zeigt sich an der Kleidung.

| Einheit | Herstellung | Motivation | Stärke | Gel. | Bew. | Sicht | Bauzeit | Reichw. | Blockiert durch | Besonderheit |
|---|---|---|---|---|---|---|---|---|---|---|
| Golfer | Golfplatz | 8 | 4 | 1 | 3 | 3 | 3 | 3 | Berg | schlägt über Hügel |
| Tennisspieler | Tennisanlage | 10 | 5 | 2 | 3 | 2 | 2 | 2 | Berg, Hügel, Gebäude | |
| Hockeyspieler | Hockeyplatz | 10 | 7 | 2 | 3 | 2 | 3 | 2 (im Wald 1) | Wald, Hügel, Dünen, Berg, Gebäude | 🧱 Manndeckung |
| Jogger | Park | 6 | 1 | 1 | 6 | 4 | 2 | 1 | – | 🔁 mehrmals ziehen; Tritt nur vor dem ersten Schritt; 🛤️ Wege anlegen |
| Fackelträger | – (nur Level-Autor) | 12 | 2 | 1 | 6 | 4 | 2 | 1 | – | Jogger auf Rang National, nur vom Level-Autor gesetzt, nicht produzierbar |
| Fußballer | Fußballplatz | 10 | 5 | 2 | 4 | 2 | 2 | 2 | Berg, Hügel, Gebäude | 🧱 Manndeckung; 🤕 angeschlagen nach Treffer |
| Karateka | Dojo | 12 | 5 | 4 | 2 | 2 | 3 | 1 | – | 🥋 Konter |
| Rugbyspieler | Rugbyplatz | 12 | 4 | 4 | 3 | 2 | 3 | – | – | 🏉 Tackling; ignoriert Manndeckungen |
| Bergsteiger | Outdoor-Geschäft | 8 | 4 | 2 | 4 | 3 | 2 | 2 | Berg | 🧗 Klettern |
| Schwimmer | Schwimmbad | 8 | 3 | 1 | 4 | 3 | 2 | 1 | – | 🏊 Wasser |
| Tischtennisspieler | Tischtennishalle | 8 | 3 | 2 | 3 | 2 | 2 | 1 | – | 🏓 2× anspielen pro Zug |
| Physiotherapeut | Physiopraxis | 6 | – | 1 | 4 | 3 | 2 | – | – | ➕ Behandeln |
| Rettungsschwimmer | Strandturm | 10 | – | 2 | 4 | 3 | 3 | 2 | – | 🏊 Wasser; 📣 Trillerpfeife; 🛟 trägt 1 Einheit |
| Kugelstoßer | Leichtathletikstadion | 14 | 6 | 2 | 2 | 2 | 3 | 1 | – | 💥 trifft auch den Gegner dahinter |
| 1er-Kanu | Bootshaus | 6 | 3 | 2 | 5 | 3 | 2 | – | – | 🛶 nur Wasser; 🏉 Tackling; Zusammenlegen |
| 2er-Kanu | (2 × 1er) | 8 | 4 | 2 | 6 | 3 | – | – | – | wie oben |
| 4er-Kanu | (2 × 2er) | 12 | 6 | 2 | 7 | 3 | – | – | – | wie oben |
| 8er-Kanu | (2 × 4er) | 16 | 8 | 2 | 8 | 3 | – | – | – | wie oben, größte Stufe |

### Stufen (Aufsteigen)
Tennis, Fußball, Golf, Karate, Schwimmer, Hockey, Rugby, Bergsteiger, Tischtennis und Kugelstoßer haben 4 Stufen. Hergestellt wird immer die erste.

| Stufe | Name | Abzeichen | Motivation / Stärke |
|---|---|---|---|
| 1 | Freizeitspieler | – | Grundwert |
| 2 | Fortgeschrittene Clubspieler | ★ | × 1,4 |
| 3 | Nationale Spitzenamateure | ★★ | × 1,4² |
| 4 | Profi | 🏆 + Goldschein | × 1,4³ |

- Werte werden vom Grundwert aus gerechnet und gerundet (Tennis: Motivation 10/14/20/27, Stärke 5/7/10/14). Bewegung, Gelassenheit, Reichweite und Sicht bleiben gleich.
- **Aufsteigen:** zwei eigene Einheiten gleicher Sportart und gleicher Stufe nebeneinander, die in diesem Zug noch nichts getan haben, werden per Knopf „Zusammenlegen“ zu einer Einheit der nächsten Stufe (auf dem Feld des Partners, verlorene Motivation bleibt anteilig erhalten). Sie ist in diesem und im nächsten eigenen Zug unbeweglich („Trainingslager“). Bei mehreren Partnern wird der Partner angetippt (grün markiert).
- Im Info-Feld steht die Kurzform (Freizeit · Club · National · Profi), der volle Name als Tooltip.
- **Höhere Stufen direkt herstellen:** Sobald ein Spieler eine Stufe einer Sportart zum ersten Mal von Hand zusammengelegt hat, kann er diese Stufe (und alle darunter) in allen eigenen Sportstätten dieser Sportart direkt herstellen – auch National und Profi, auch bei Helfern. Gilt pro Spieler und pro Sportart. Bauzeit: Club × 2, National × 4, Profi × 8; die Verzögerung ab 30 Einheiten kommt einfach obendrauf. Die Einheit hat volle Motivation und ist sofort einsatzbereit (kein Trainingslager). Wird eine Sportstätte übernommen, startet die Produktion beim neuen Besitzer neu; höhere Stufen nur, wenn er sie selbst freigeschaltet hat.
- **Helfer** (Jogger, Physiotherapeut, Rettungsschwimmer) haben dieselben 4 Stufen. Ihre Motivation steigt × 1,4 je Stufe, ihre Stärke nicht; dafür bekommen sie eigene Boni (addieren sich):

| Helfer | Club (2) | National (3) | Profi (4) |
|---|---|---|---|
| Jogger | Sicht +1, Bewegung +1 | Wegebau auf Hügel, hügeligem Grasland, hügeligem Wald, Dünen und Berg −1 Runde | Wegebau überall −1 Runde, Bewegung +1 (min. 1 Runde) |
| Physiotherapeut | heilt +1 Motivation (also 4) | würfelt beim Aufstieg eine zufällige Kraft (wie Sonderfelder ⚡/💪/😌), die er jedem behandelten Patienten für 3 Züge mitgibt | behandelt 2 verschiedene Einheiten pro Zug |
| Rettungsschwimmer | Trillerpfeife +1 Reichweite (3) | trägt 2 Einheiten | Trillerpfeife +1 Reichweite (4); direkt daneben macht der Pfiff zusätzlich 1 Schreck |

- Zwei Rettungsschwimmer mit Ladung können nur zusammengelegt werden, wenn alle Passagiere in den aufgestiegenen passen. Wird ein Rettungsschwimmer mit 2 Passagieren an Land/im seichten Wasser zum Aufgeben gebracht, rettet sich der zweite auf ein freies Nachbarfeld (sonst geht er baden und gibt auf).

### Fähigkeiten im Detail
- **🔁 Jogger – mehrmals ziehen:** Restbewegungspunkte dürfen für weitere Züge genutzt werden. In einer Manndeckung behält er die Punkte, darf aber nur genau zurück, woher er kam. Der **Tritt** (Stärke 1, Nachbarfeld) geht nur, bevor er sich bewegt hat.
- **🛤️ Jogger – Wege anlegen:** baut auf seinem eigenen Feld eine Straße. Dauer siehe Gelände-Tabelle (Berg 7, Hügel/hügeliger Wald/Dünen 4, Wald 3, sonst 2 Runden). Währenddessen weder ziehen noch anspielen. „Bau abbrechen“ verwirft den Fortschritt. Nicht auf Wasser, vorhandenen Straßen oder Gebäuden. Die fertige Straße gilt für alle Spieler.
- **🧱 Manndeckung:** siehe Bewegung.
- **🤕 Fußballer – angeschlagen:** nach erlittenem Schreck im nächsten eigenen Zug kein Anspielen und halbe Bewegung (abgerundet). Mehrere Treffer verlängern das nicht.
- **🥋 Karateka – Konter:** wird er von einer **direkt angrenzenden** Einheit angespielt und gibt nicht auf, kontert er sofort einmal (kostenlos, kann sie zum Aufgeben bringen). Anspielen aus der Ferne erwidert er nicht.
- **🏉 Rugbyspieler – Tackling:** braucht mindestens 2 Felder Anlauf (aus dem Stand oder vom Nachbarfeld nicht möglich). Ziel bekommt normalen Schreck und wird 1 Feld in Laufrichtung weggedrückt; der Rugbyspieler nimmt seinen Platz ein. Kann das Ziel nicht ausweichen (Wasser, Einheit, Kartenrand), bleibt er davor stehen. Nur der Anlauf kostet Bewegungspunkte. Kein Entdeckungsstopp während des Anlaufs. Bedienung: rot markiertes Ziel antippen zeigt den Anlauf, zweiter Tipp tackelt.
- **🧗 Bergsteiger – Klettern:** Hügel, hügeliger Wald, hügeliges Grasland und Berg kosten ihn 1 Punkt (Dünen normal). Auf einem Berg: Sicht +2 und nichts blockiert seinen Wurf. **Bergab** (Höhe Berg 2 > Hügel/Dünen 1 > Rest 0): Stärke +1 und Reichweite +1.
- **🏊 Schwimmer:** einzige Einheit auf Fluss, See und Meer (1 Punkt); jedes Landfeld 2, Straße 1.
- **🏓 Tischtennisspieler:** 2× anspielen pro Zug (auch dasselbe Ziel); nach dem ersten Anspielen kein Ziehen mehr.
- **📣 Rettungsschwimmer – Trillerpfeife:** Pfiff auf 2 Felder ohne Schreck; das Ziel ist im nächsten eigenen Zug angeschlagen (kein Anspielen, halbe Bewegung). Der Physiotherapeut kann das aufheben.
- **🛟 Rettungsschwimmer – Transport:** schwimmt wie der Schwimmer (Wasser 1, Land 2, Straße 1). Trägt **eine** eigene Einheit (keinen anderen Rettungsschwimmer): sie steigt von einem Nachbarfeld auf (ihre Bewegung endet, sie verschwindet von der Karte, kann weder anspielen noch angespielt werden); der Rettungsschwimmer darf danach noch im selben Zug losschwimmen. **Aussteigen** ab dem nächsten Zug: genau 1 Feld auf ein freies Nachbarfeld, auf dem die Einheit stehen kann (nicht tiefes Wasser); danach ist ihre Bewegung zu Ende. Beim Aussteigen gibt der Rettungsschwimmer ihr 1 Motivation zurück (bis zum Maximum). Gibt der Rettungsschwimmer auf, geht die Ladung in tiefem Wasser baden und gibt ebenfalls auf; im seichten Wasser oder an Land rettet sie sich auf sein Feld. Getragene Einheiten zählen für die Einheiten-Grenze. Bedienung: Einheit wählen, grün markierten Rettungsschwimmer antippen; zum Aussteigen Rettungsschwimmer wählen und grünes Feld antippen.
- **💥 Kugelstoßer:** spielt nur das Nachbarfeld an; die Kugel trifft zusätzlich den Gegner auf dem Feld direkt dahinter (gerade Linie vom Kugelstoßer aus) mit halber Stärke (Geländebonus zählt, kann zum Aufgeben bringen). Eigene Einheiten dahinter werden nicht getroffen. Langsam (Bewegung 2), viel Motivation. Hat die 4 Stufen.
- **🎯 Trefferchance:** Tennis 65 % (daneben: automatisch 2. Aufschlag mit 45 %), Fußball 90 %, Golf nach Entfernung 1/2/3 Felder: 95/90/65 %. Alle anderen treffen immer. Daneben = kein Schreck, das Anspielen ist trotzdem verbraucht. Gewürfelt wird mit dem Spiel-Zufall (Seed, wiederholbar). Die Chance steht beim Zielen unter dem rot markierten Ziel.
- **⛳ Golfer aus nächster Nähe:** trifft er vom Nachbarfeld aus, macht er 25 % mehr Schreck (gerundet).
- **👣 Nachlaufen/Zurückweichen nach dem Anspielen (freiwillig, kostenlos):** gelb markierte Felder; antippen führt den Schritt aus, jede andere Aktion lässt die Chance verfallen. Das Feld muss frei, begehbar und erkundet sein; Manndeckungen, seichtes Wasser (aus dem seichten Wasser nur 1 Feld) und Entdeckungsstopp gelten wie beim normalen Ziehen. Richtungen nach dem echten Winkel Spieler → Ziel (nicht nach Gitterachsen).
  - Tennis (nur nach Treffer): 1 Feld ans Netz (Richtung Ziel) oder das Feld rund 60° rechts davon, oder stehen bleiben.
  - Fußball (nur nach Treffer): so viele Felder wie die Schussweite (1 oder 2); jeder Schritt näher ans Ziel oder auf ein Feld direkt neben dem Ziel.
  - Golf: nach Treffer entlang der geraden Linie zum Ziel (höchstens ein halbes Feld daneben), höchstens so weit wie der Schlag; nach Fehlschlag sucht er den Ball in einem breiteren Korridor (1,5 Felder).
  - Bergsteiger (nach jedem Wurf): 1 der 3 Felder vom Ziel weg, nur bergab oder auf gleicher Höhe.
  - Kugelstoßer (nach jedem Stoß): 1 der 3 Felder vom Ziel weg (er verlässt den Ring nach hinten).
- **🛶 Kanu:** fährt nur auf Wasser (tief, seicht, Fluss: je 1 Punkt; seichtes Wasser bremst es nicht), kann nicht an Land – Ausnahme: es darf auf eine übernehmbare Sportstätte direkt am Wasser fahren (1 Punkt) und übernimmt sie damit; dort endet seine Fahrt, im nächsten Zug fährt es zurück aufs Wasser. Auch beim Tackling nimmt es den Platz auf einer solchen Sportstätte ein. Im Bootshaus entsteht immer ein 1er-Kanu.
- **🛶 Kanu – Zusammenlegen:** zwei eigene Kanus gleicher Größe nebeneinander, die in diesem Zug noch nichts getan haben, werden per Knopf „Zusammenlegen“ zum nächstgrößeren (1er → 2er → 4er → 8er). Jede Stufe: Bewegung +1, Motivation und Stärke × 1,4 (gerundet, vom 1er gerechnet), Gelassenheit gleich. Das neue Kanu steht auf dem Feld des Partners, verlorene Motivation bleibt anteilig erhalten. Es ist in diesem und im nächsten eigenen Zug unbeweglich. Nach dem ersten von Hand zusammengelegten 2er/4er/8er-Kanu kann das Bootshaus diese Größe direkt bauen (Bauzeit × 2/× 4/× 8, sofort einsatzbereit). Gibt es mehrere Partner, wird nach dem Knopf der Partner angetippt (grün markiert). Die Größe sieht man an der Zahl der Paddler.
- **🏉 Kanu – Tackling:** wie beim Rugbyspieler (mind. 2 Felder Anlauf, Ziel wird 1 Feld weggedrückt). Ziele im tiefen oder seichten Wasser und an Land direkt am Wasser. Bei Zielen an Land bleibt das Kanu im Wasser stehen.
- **➕ Physiotherapeut – Behandeln:** statt anzuspielen behandelt er **eine** eigene Einheit auf einem Nachbarfeld um 3 Motivation (bis zum Maximum) und hebt „angeschlagen“ auf. Nicht nach dem Ziehen. Patienten sind grün markiert.

## 7. Sportstätten und Produktion

| Sportstätte | stellt her | Sicht |
|---|---|---|
| Park | Jogger | 1 |
| Golfplatz | Golfer | 2 |
| Tennisanlage | Tennisspieler | 1 |
| Hockeyplatz | Hockeyspieler | 1 |
| Tischtennishalle | Tischtennisspieler | 1 |
| Fußballplatz | Fußballer | 1 |
| Dojo | Karateka | 1 |
| Rugbyplatz | Rugbyspieler | 1 |
| Outdoor-Geschäft | Bergsteiger | 1 |
| Schwimmbad | Schwimmer | 1 |
| Physiopraxis | Physiotherapeut | 1 |
| Strandturm | Rettungsschwimmer | 2 |
| Bootshaus | 1er-Kanu | 1 |
| Leichtathletikstadion | Kugelstoßer | 1 |
| Gebäude | – (nicht übernehmbar, blockiert Schläge) | – |

- **Übernehmen:** automatisch, wenn eine Einheit ihre Bewegung auf einer fremden Sportstätte beendet (auch beim Zugende, wenn sie dort schon stand). Laufende Produktion wird abgebrochen.
- **Herstellen:** Einheitentyp (und ggf. Stufe Club, s. Stufen) wählen; eine Produktion gleichzeitig, wiederholt sich automatisch. Fertige Einheit erscheint auf der Sportstätte oder einem freien Nachbarfeld (Schwimmer auch auf Wasser); ist alles belegt, wartet sie.
- **Grenze:** max. 50 Einheiten pro Spieler. Ab 30 Einheiten +1 Runde Bauzeit, ab 35 +2, ab 40 +3, ab 45 +4.
- Eigene Sportstätten geben Sicht im angegebenen Umkreis.

## 8. Maps

- Maps sind JSON-Dateien (`maps/<id>.json`, `"format": 1`), Liste in `maps/index.json`.
- **Mitgeliefert:** Insel-Duell (2), Vierland (4), Archipel (16), Die Erde (16), Philippinen (6), Mordor (4), Mars mit Ozean (6), Hawaii (5), Alpen (4).
- Jede mitgelieferte Map enthält alle Sportstätten-Typen; Schwimmbäder stehen an der Küste, Strandtürme und Bootshäuser auf Strand oder seichtem Wasser.

### Map-Editor
Neue Map (6–40 × 6–40), Pinsel je Schicht (Gelände, Straße, Bebauung, Sonderfeld, Startpunkt), Startaufstellung je Startpunkt, Sportstätten einem Start zuordnen. Seichtes Wasser wird automatisch gezogen. Export als Datei, Import über Dateiauswahl (fehlerhafte Dateien werden mit Meldung abgelehnt), Testspiel. Eigene Maps werden lokal gespeichert, neue/importierte Maps bekommen eine eindeutige ID.

**Level-Modus:** „Neue Map“ fragt Map oder Level; eine Map lässt sich über das Menü als Level speichern (Kopie mit neuer ID, nie umgekehrt). Im Level-Modus gibt es die Werkzeuge „Ziel-Felder“ (Tippen setzt/entfernt eine 🚩 beim Ziel, das gerade bearbeitet wird), „🌊 Pfad“ (nur wenn das bearbeitete Ziel „Wellen aufhalten“ ist: Tippen hängt einen Pfad-Punkt an, den letzten Punkt nochmal tippen entfernt ihn; der Pfad wird gestrichelt mit Start und Ausgang gezeigt) und „Level“ (Panel): Kennung (Hash, nur lesbar) und „Eigene Kennung“ (`hashOverwrite`, nur ausfüllen, wenn Spieler ihren Fortschritt behalten sollen), Titel, Einleitung (höchstens 200 Zeichen), die **Zielliste** (Ziele werden nacheinander aktiv; je Ziel: Art Aufgeben / Ankommen / Übernehmen / Durchhalten / Wellen aufhalten, ein kurzer Satz (höchstens 80 Zeichen), Art-Felder wie „Wer muss ankommen?“ und „Durchhalten bis Runde“ (erstes Ziel) bzw. „für N Runden“ (spätere Ziele); ↑ ↓ ✕, „+ Ziel“ und ein Auswahlknopf „bearbeiten“, der festlegt, für welches Ziel die Werkzeuge gelten; bei Wellen die Felder „Pokale“ (1–5) und je Welle „nach N Runden“, Einheiten (1–8, mit +/−), Stufe, „+ Welle“, ✕), Runden, Sterne, höchste Stufe, erlaubte Einheiten, Mensch/Computer je Startpunkt. Neue Level starten mit Stufe Freizeit und Ziel „Alle zum Aufgeben bringen“. Levels werden getrennt von Maps in `si.levels` gespeichert. Das Häkchen „Zielfahnen im Nebel verstecken“ (`hideFlags`, Teil der Regeln und des Hashs, Standard aus): Dann ist die 🚩 im Spiel erst sichtbar, wenn das Feld erkundet ist (Level 12, 18, 19); der Editor zeigt sie immer. Testspiel prüft das Level („Das Level ist noch nicht spielbar“) und startet es direkt, am Ende gibt es „Zurück zum Editor“. Export/Import: Level-Dateien (`kind: "level"`) öffnen den Level-Editor, auch über das Startmenü; gibt es die ID schon, fragt „Vorhandenes Level ersetzen?“ (ja = ID behalten, nein = neue ID). Mit `?debug` öffnet „Mitgeliefertes Level öffnen“ ein mitgeliefertes Level im Editor.

## 8a. Levels (Einzelspieler)

**Aufgeben des Gegners:** In Levels mit Ziel „Alle zum Aufgeben bringen“ ist das Level auch gewonnen, wenn dem Menschen mehr als 75 % aller übernehmbaren Sportstätten (ohne Sportstätten zählt die Bedingung als erfüllt) und mehr als 90 % aller Einheiten (inkl. Mitfahrer) gehören (`RULES.concede`). Sterne wie üblich nach Runde; der Endbildschirm zeigt „Dein Gegner gibt auf.“

Ein Level ist eine Map mit festen Regeln (`state.level`). Nach jeder Aktion prüft `apply()` das Ziel (`src/logic/goals.js`). Danach steht `state.result` und weitere Aktionen werden abgelehnt.

- **Ziele:** `retire` (alle anderen geben auf), `reach` (alle Start-Einheiten oder nur der Fackelträger stehen auf Zielfeldern; Passagiere zählen auf dem Feld ihres Trägers; zusammengelegte Einheiten werden weiterverfolgt), `takeOver` (alle Ziel-Sportstätten gehören dem Menschen), `hold` (nach Runde `until` gehören sie ihm noch), `waves` (Wellen aufhalten).
- **Zielfolge:** Ein Level hat eine Liste `goals` (alte Dateien mit `goal` werden zu einer Liste mit einem Eintrag). Immer ist ein Ziel aktiv; ist es erreicht, kommt das Ereignis `goalReached` (Dialog „Super! …“) und das nächste wird aktiv (Begleiter bei `reach` und Frist bei `hold` mit `for` zählen ab Aktivierung). Nur das letzte Ziel gewinnt das Level. Jedes Ziel kann einen kurzen `text` haben (höchstens 80 Zeichen); die Anzeige lautet „Ziel i/n: …“. Nur die Fahnen des aktiven Ziels werden gezeigt.
- **Wellen:** Ziel `waves` (`path` = Wegpunkte, `waves` = Liste `{ after, units }` mit 1–8 Einheiten und `after` = Runden nach Aktivierung, `lives` = Pokale, Standard 3). Die Gegner gehören einem zusätzlichen Spieler „Wellen“ (letzter Spieler, nie ausgeschieden, immer sichtbar), laufen den Pfad entlang, spielen nur Einheiten des Menschen in Reichweite an und übernehmen nichts. Jede Einheit, die das Pfadende erreicht, kostet einen Pokal (`leaks`); bei `leaks >= lives` ist das Level verloren (`waves`), sind alle Wellen gekommen und besiegt, ist es gewonnen. Wellenlevel brauchen ein Rundenlimit.
- **Sterne:** Sieg bis Runde `stars[0]` = 3 Sterne, bis `stars[1]` = 2, sonst 1; ohne `stars` und bei `hold` immer 3. Bei Wellen zählen die Durchgekommenen: keiner = 3 Sterne, einer = 2, zwei = 1 (bei 3 Pokalen), alle = verloren. Ein Sieg in der letzten Runde zählt.
- **Verloren:** `out` (der Mensch hat aufgegeben), `lostUnit` (eine Einheit bei `reach` hat aufgegeben), `lostFacility` (bei `hold` übernimmt ein Gegner), `waves` (zu viele Gegner durchgekommen), `rounds` (erst zu Beginn der Runde `rounds`+1).
- Nur bei `retire` beendet der klassische Sieg das Spiel; sonst zählt allein das Ziel.

### Kampagne
- **Zielgruppe:** Kinder ab 7–8 Jahren, die lesen können. Sehr langsam steigern: pro Level höchstens eine neue Einheit oder Regel; Einleitung kurz (höchstens 200 Zeichen). Ränge erst ab etwa Level 20. Langfristig etwa 10 Level je Einheitentyp (~140–170). Weg-Rätsel ohne Gegner gibt es, aber selten.
- **Reihenfolge:** Mitgelieferte Level stehen in `levels/index.json`; die Position ist die Levelnummer. Die Levelauswahl zeigt sie nummeriert mit Sternen; „Weiter“ startet das erste ungelöste. Darunter „Eigene Levels“ (aus dem Editor, immer offen, ohne Sterne).
- **Aktueller Stand:** 43 mitgelieferte Level (`01-loslaufen` bis `43-das-finale-2`, siehe unten).
- **Freischalten:** Level 1 ist immer offen; jedes weitere ist offen, wenn es selbst oder sein Vorgänger mindestens einen Stern hat; gesperrte Zeilen zeigen 🔒. Später hinzugekommene Level sind nachzuholen, schon gelöste werden übersprungen.
- **Fortschritt:** Gespeichert wird die beste Sternezahl je Level in `si.progress`, nicht unter der Levelnummer, sondern unter einem Hash des Levels (Karte, Startpunkte und Regeln; ohne Titel, Einleitung, ID, Name, Autor). Der Hash steht in `hash` (wird beim Speichern berechnet und nie mit eingerechnet). Mit dem optionalen Feld `hashOverwrite` lässt sich ein Hash vorgeben, damit Änderungen den Fortschritt nicht verwerfen; auch er geht nicht in die Berechnung ein. Schlüssel = `hashOverwrite ?? Hash`.
- **Mehrspieler:** Gelöste mitgelieferte Level mit mindestens 2 Startpunkten erscheinen in „Neues Spiel“ als „⭐ Titel“ (klassisches Ziel, erlaubte Einheiten und höchste Stufe des Levels gelten).
- **Woher die Level kommen:** Die Level 1–43 erzeugt das Skript `tools/gen-campaign.mjs` (Quelle dieser Level; Änderungen nur dort, danach neu erzeugen). Es spielt jedes Level automatisch durch, bricht ab, wenn eines nicht im Rundenlimit gewinnbar ist, und schlägt Sterne-Grenzen vor.

### Kampagne Level 1–23

Überall Gegner „Einfacher Amateur“, keine Ränge; Einheiten nur Jogger, Golfer, Tennis, Fackelträger. Alle Level sind klein (8×5 bis 14×8). Die erlaubten Einheiten (`units`) sind nur die, die das Level braucht (meist keine Produktion). Titel und Einleitung (höchstens 200 Zeichen) stehen im Skript; Sterne und Rundenlimit kommen aus der Simulation (Skript schlägt vor, Werte stehen von Hand in `LEVELS`).

| Block | Nr. | Datei | Titel | Neu | Ziel |
|---|---|---|---|---|---|
| Jogger | 01 | 01-loslaufen | Loslaufen | Tippen und laufen | Ankommen, gerade Strecke |
|  | 02 | 02-wald-und-huegel | Der Umweg lohnt sich | Wald und Hügel kosten mehr | Ankommen, Umweg lohnt |
|  | 03 | 03-die-strasse | Die Straße | Straße: schneller laufen | Ankommen |
|  | 04 | 04-mehrmals-laufen | Schritt für Schritt | Mehrmals ziehen | Ankommen, knappes Rundenlimit |
|  | 05 | 05-im-nebel | Im Nebel | Nebel | Ankommen (Fahne liegt im Dunkeln) |
| Golfer | 06 | 06-golfer-laufen | Der Golfer | Golfer laufen lassen | Ankommen mit Golfer und Jogger |
|  | 07 | 07-erster-schlag | Der erste Schlag | Anspielen, erster Schreck | 1 Golfer gegen 1 Jogger, aufgeben lassen |
|  | 08 | 08-weit-weg | Von weit weg | Reichweite | 1 Golfer gegen 2 Jogger |
|  | 09 | 09-nicht-jeder-treffer | Nicht jeder Schlag trifft | Treffer-Chance | 2 Golfer gegen 3 Jogger |
|  | 10 | 10-jogger-erkundet | Erst erkunden | Jogger erkundet, Golfer spielt | Jogger + 2 Golfer gegen 2 Jogger, Nebel |
| Sportstätten | 11 | 11-sportstaette-uebernehmen | Der freie Park | Sportstätte übernehmen | freien Park übernehmen |
|  | 12 | 12-neue-jogger | Neue Jogger | Zielfolge, Produzieren | 1. Park übernehmen, 2. alle zur Fahne (neue Jogger laufen mit) |
|  | 13 | 13-golfplatz | Der Golfplatz | Golfplatz produziert Golfer | aufgeben lassen |
|  | 14 | 14-durchhalten | Durchhalten | Durchhalten | eigenen Park bis Runde 6 halten |
| Tennis | 15 | 15-zweiter-aufschlag | Der zweite Aufschlag | Tennis: zweiter Aufschlag | aufgeben lassen |
|  | 16 | 16-tennis-und-golf | Tennis und Golf | Tennis und Golfer zusammen | aufgeben lassen |
|  | 17 | 17-tennisanlage | Die Tennisanlage | Gegnerische Tennisanlage übernehmen | Übernehmen (Wächter auf der Anlage) |
| Mix | 18 | 18-fackeltraeger | Der Fackelträger | Fackelträger | Fackel zur Fahne, ohne Gegner |
|  | 19 | 19-mit-begleitung | Mit Begleitung | Fackelträger mit Begleitschutz | Fackel zur Fahne, gegen Amateur |
|  | 20 | 20-finale | Das Finale | alles Gelernte | aufgeben lassen (auch die gegnerische Tennisanlage übernehmen) |

| Wellen | 21 | 21-die-erste-welle | Die erste Welle | Wellen, Pokale | 1 Welle mit 3 Joggern aufhalten, Start: 2 Golfer + 2 Jogger + Park |
|  | 22 | 22-drei-fahnen | Drei Fahnen | Mehrere Ziele nacheinander | 3 Fahnen nacheinander, nur Jogger |
|  | 23 | 23-erst-halten-dann-holen | Erst halten, dann holen | Wellen, dann Übernahme | 2 Wellen (2 und 3 Jogger), danach freien Park übernehmen |

Bei „aufgeben lassen“ scheidet ein Gegner erst aus, wenn er weder Einheiten noch Sportstätten hat (Level 20: Tennisanlage übernehmen). In Level 12 muss der Park übernommen werden (Ziel 1), neue Jogger sind freiwillig; in Level 14 kommen die Gegner bis an die Sportstätte heran.

### Kampagne Level 24–43

Erzeugt ebenfalls von `tools/gen-campaign.mjs`. Neue Einheit nur alle 5 Level (24 Hockey, 29 Fußball, 34 Schwimmer, 39 Karate); das erste Level einer neuen Einheit ist exklusiv. Nicht immer sind alle bekannten Einheiten erlaubt. Rang 1 ab Level 30, Gegner „Amateur“, nur 37 und 43 „Club“.

| Nr. | Titel | Neu | Ziel |
|---|---|---|---|
| 24 | Der Hockeyspieler | Hockey: stark, nur auf offenem Gelände | aufgeben lassen |
| 25 | Das Sprintfeld | ⚡ Sprintfeld | Ankommen |
| 26 | Manndeckung | Hockey deckt Gegner | Wellen |
| 27 | Der Kraftraum | 💪 Kraftraum | aufgeben lassen |
| 28 | Der Hockeyplatz | Hockeyplatz | Übernehmen, dann halten |
| 29 | Der Fußballer | Fußball: Treffer macht benommen | aufgeben lassen |
| 30 | Zusammenlegen | Zusammenlegen zum Clubspieler ★ | aufgeben lassen |
| 31 | Der Ruhepol | 😌 Ruhepol | Park halten |
| 32 | Clubspieler bauen | Platz baut Clubspieler | Übernehmen, aufgeben lassen |
| 33 | Clubspieler kommen | Wellen mit Clubspielern | Wellen |
| 34 | Der Schwimmer | Schwimmer, Wasser | Ankommen über Wasser |
| 35 | Das Schwimmbad | Schwimmbad auf Insel | Übernehmen |
| 36 | Einen Weg bauen | Jogger legt Weg an | Fackel zur Fahne |
| 37 | Ein starker Gegner | Gegner „Club“ | aufgeben lassen |
| 38 | Die Küstenwelle | Wellen an der Küste | Wellen |
| 39 | Der Karateka | Karate: zäh, spielt zurück | aufgeben lassen |
| 40 | Der Konter | Konter: aus der Ferne anspielen | aufgeben lassen |
| 41 | Die Mauer | Karate als Mauer | Wellen |
| 42 | Auf der Insel | Insel halten | Schwimmbad bis Runde 6 halten |
| 43 | Das Finale am Meer | Finale: Meer und Insel, Gegner „Club“ | aufgeben lassen |

**Skript `tools/gen-campaign.mjs`:** Quelle der Level 1–23 (Zielfolgen und Wellen werden unterstützt; bei Wellenlevels stellt sich der Bot neben die Pfadmitte und spielt Gegner an; Bedingung: Median 3 Sterne, also kein Pokal verloren). `node tools/gen-campaign.mjs` erzeugt alle Dateien und `levels/index.json`, `node tools/gen-campaign.mjs <id>` nur ein Level (Index immer komplett). Es spielt jedes Level mit einem einfachen Läufer-Bot (Mensch, kennt nur das Erkundete) und der echten Computer-Spieler-KI (Gegner) mit 8 Zufallszahlen (`SEEDS=40` für mehr, `TRACE=<seed>` zeigt den Verlauf), gibt Median und schlechtesten Fall der Gewinnrunde samt vorgeschlagener Sterne/Limits aus und endet mit Fehler, wenn ein Level ungültig oder nicht im Rundenlimit zu gewinnen ist. Das Skript wird von der App nicht geladen.

## 9. Bedienung (Spiel)

- Tippen wählt aus, Wischen verschiebt, zwei Finger zoomen (Maus: Ziehen, Mausrad).
- **Markierungen:** erreichbare Felder blau, Ziele rot gestrichelt, Heilziele und Rettungsschwimmer zum Einsteigen grün gestrichelt, Aussteigefelder grün, Nachlauf-Felder nach dem Anspielen gelb, Trefferchance (%) unter Zielen mit Würfelwurf, gewählter Weg als gestrichelte Linie (Tackling rot).
- **„Nächste (n)“** oben springt zur nächsten Einheit, die noch nichts getan hat, danach zu eigenen Sportstätten ohne Produktion. Ist alles erledigt: „✓ Alles erledigt“. Drückt man den Knopf, während die gewählte Einheit/Sportstätte noch zu tun hat, gilt sie als übersprungen und wandert ans Ende der Liste (gilt bis Zugende, auch wenn man zwischendurch andere Einheiten bewegt).
- **Gewählte Einheit** wippt sanft auf der Stelle, damit man sie leicht findet.
- **Eigene Sportstätten** des Spielers am Zug: ohne Produktion ein pulsierendes 💤 oben rechts, mit Produktion ein blauer Fortschrittsbalken darunter, pausiert ein kleines graues ⏸. Bei fremden Sportstätten wird nichts davon angezeigt.
- **⏸ Pause** in jeder Sportstätte: hält die Produktion bewusst an (z. B. kurz vor der Einheiten-Grenze, damit nur die Lieblingssportstätten weiterbauen). Pausierte Sportstätten zeigen kein 💤 und zählen nicht bei „Nächste“. Eine Einheit wählen beendet die Pause; beim Übernehmen ist sie ebenfalls weg. (Ersetzt den früheren Knopf „Stopp“.)
- **Info-Feld** unten: Werte, Fähigkeiten, Zustände (Buffs, angeschlagen, Wegebau), Produktion bei Sportstätten, Aktionsknöpfe (Weg anlegen / abbrechen).
- Kurze Meldungen bei Ereignissen (Treffer, Konter, übernommen, entdeckt, Weg fertig …).
- Menü: Weiterspielen, Hauptmenü (Spiel bleibt gespeichert), Spiel aufgeben.
- **Neues Spiel:** je Spieler eine Auswahl „Mensch / Einfacher Amateur / Club Spieler / Nationaler Held / Internationale Spitze“.
- **Computerzüge** laufen ohne Übergabe. Die Karte zeigt die Sicht des Menschen, der zuletzt gespielt hat (er hält das Gerät noch); Aktionen, die er sehen kann, werden animiert, der Rest geschieht verdeckt. Oben steht „🤖 <Name> spielt …“, Eingaben sind gesperrt. Danach Übergabe an den nächsten Menschen (oder direkt weiter, wenn es derselbe ist).
- **Kein Mensch mehr im Spiel** (letzter ausgeschieden oder nur Computer): Hinweis mit „Weiter zuschauen“ (ohne Nebel, die Computer spielen bis zum Sieg) oder „Hauptmenü“.

## 10. Darstellung

- Bedienoberfläche flach und freundlich (große Knöpfe), Gelände im Stil von Battle Isle 2.
- Figuren und Sportstätten sind SVG-Dateien (`units/`, `facilities/`) mit Platzhalterfarben für Spielerfarbe (`#FF00FF`) und Hautton (`#00FFFF`). Figuren ragen über den Feldrand, Sportstätten haben innen einen Rand in Besitzerfarbe.
- Motivationsbalken und Zustandssymbole an den Figuren.

### 10.1 Animationen
Kurz und schnell, Eingaben sind während einer Animation gesperrt. Die Spiellogik bleibt unverändert: die Animation spielt nur das Ergebnis einer Aktion ab (gleiche Ereignisse funktionieren später auch online). Mit der Systemeinstellung „Bewegung reduzieren“ entfallen sie.
- **Bewegung:** Die Figur gleitet Feld für Feld den gelaufenen Weg entlang (110 ms pro Feld) und wippt dabei leicht. Nach einem Entdeckungsstopp nur bis zum Haltefeld.
- **Anspielen aus der Ferne:** Ball/Stein fliegt auf einem Bogen zum Ziel (Golf hoch, Tennis/Fußball flacher, Hockey flach, Bergsteiger-Stein).
- **Daneben:** der Ball fliegt, über dem Ziel steht weiß „daneben“; beim Tennis vorher gelb „2. Aufschlag“ über dem Spieler. **Nachlaufen:** gleitet wie eine Bewegung.
- **Anspielen von nebenan:** kurzer Ausfallschritt zum Ziel und zurück.
- **Treffer:** Ziel blinkt rot und wackelt, Schreckszahl („−3“) steigt auf. Konter folgt sichtbar danach.
- **Tackling:** Anlauf, dann schiebt der Rugbyspieler das Ziel ein Feld weiter (oder prallt ab, wenn es nicht ausweichen kann).
- **Behandeln:** kurzer Schritt zum Patienten, grünes „+3“ steigt auf.
- **Zusammenlegen/Aufsteigen:** die erste Einheit gleitet auf die zweite, darüber 🛶 bzw. ⬆️.
- **Trillerpfeife:** gelbes 📣 über dem Ziel. **Ein-/Aussteigen:** die Einheit gleitet auf den Rettungsschwimmer bzw. von ihm herunter.
- Markierungen (Reichweite, Ziele, Weg) sind während der Animation ausgeblendet.

## 11. Offen / geplant

- Sportstätten bauen, Wirtschaft.
- Online-Multiplayer über Server (Aktionen sind bereits als `apply(state, action)` gekapselt).
- Weitere Einheiten (Ideen: Trainer, Radfahrer, Schiedsrichter).
- Startpunkte beim neuen Spiel von Hand wählen; eigene Maps löschen.
- Computer-Gegner: Wege bauen; Übersetzen auch als Abkürzung.
- Levels: Abläufe (Wegpunkte nacheinander, Wellen halten); mehrere Ziele hintereinander.
- Kampagne über Level 20 hinaus (Wasser, Manndeckung, weitere Einheiten, Ränge).
