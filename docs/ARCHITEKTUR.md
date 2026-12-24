# Architektur

Reines Browser-Projekt ohne Build-Schritt (ES-Module, three.js lokal in `vendor/`).

## Ablauf
1. **Spielzug** (`js/plays.js`, oder eigener Spielzug aus dem Editor) = Startaufstellung + Schritte mit Laufwegen, Pässen, Sperren und Wurf.
2. **Simulation** (`js/sim.js`, `compilePlay`) rechnet den Spielzug einmal mit 60 Hz durch und speichert eine **Zeitachse**: Position, Blickrichtung, Tempo und Schrittphase je Spieler, dazu Aktionen (Pass, Fangen, Wurf, Parade), Ballflug, Abwehraufgaben.
   - Angreifer folgen ihren Laufwegen mit begrenzter Beschleunigung.
   - Die Abwehr (`js/defense.js`) berechnet jedes Bild ihre Zielpositionen nach festen Regeln und sieht die Angreifer mit 0,3 s Verzögerung.
   - Spieler stoßen sich ab (keine Durchdringung); Feldspieler dürfen nur im Sprung in den Torraum.
3. **Darstellung** (`js/stage.js`) zeigt die Zeitachse zum Zeitpunkt t. Dadurch sind Vor- und Zurückspulen, Zeitlupe und Video-Export ohne Neuberechnung möglich.
   - `js/motion.js` berechnet die Pose: Fußaufsatzpunkte aus der Schrittphase (Füße rutschen nicht), Arme und Rumpf je nach Aktion.
   - `js/human.js` lädt die Figur (`assets/figur.bin`, erzeugt von `tools/figur/bake.py`) und löst Arme/Beine mit Zwei-Knochen-IK. `await loadFigure()` muss vor `new Stage` laufen.
   - `js/gang.js` enthält Gangkurven aus Bewegungsaufnahmen, `js/kit.js` Trikots, `js/crowd.js` das Publikum (Instanzen, Bewegung im Shader), `js/reflect.js` die Bodenspiegelung (nur „Hoch“).
   - `js/overlay.js` zeichnet Laufwege als Bänder auf den Boden (Vergangenes abgedunkelt).
   - `js/camera.js` enthält die Perspektiven und die freie Kamera.
4. **Interaktive Modi** (Trainer, Entscheidungen) erweitern die Simulation während der Anzeige Bild für Bild und schicken Kommandos (`pass`, `move`, `shot`).

## Spielmodus (`js/game.js`)
- Ein Spiel besteht aus **Abschnitten** (Anwurf, Aufbau, Konter, Freiwurf, 7 m). Jeder Abschnitt ist ein automatisch erzeugter Spielzug und wird wie alle Spielzüge mit `compilePlay` simuliert.
- Jede Simulation ist **kanonisch** (Angriff auf x = +20). Greift die Gastmannschaft an, dreht `Stage` die Gruppe `dyn` um 180° (`setMirror`).
- Spieler haben eine feste **Personen-ID** (`pid`, z. B. `H3` = Rückraum Mitte Heim, `G7` = Torwart Gast). `Stage` hält einen Figuren-Pool pro Person, damit dieselbe Figur in Angriff und Abwehr auftritt.
- Der Endzustand eines Abschnitts (Position, Tempo, Blick, Schrittphase je Person) ist der Start des nächsten (`setup.init`).
- Ergebnis → nächster Abschnitt: Tor → Anwurf Gegner; gehalten → Aufbau oder Konter Gegner; Block → Ballbesitz offen; Foul → Freiwurf; Foul bei klarer Chance → 7 m.

## Schiedsrichter, Bank, Trainer
- Schiedsrichter `SR1` (Feld) und `SR2` (Tor) sind Teil jeder Simulation (`team: 'R'`) und folgen dem Ball. Pfiffe sind Aktionen (`whistle`).
- Bankspieler und Trainer sind Deko in `Stage.buildDecor` (Posen aus `motion.js`: `sitPose`, `coachPose`).

## Module
| Datei | Aufgabe |
|---|---|
| `app.js` | Navigation, Viewer, Dialoge, Einstellungen, geteilte Links |
| `game.js` | Ganzes Spiel (Abschnitte, Spielstand, Uhr) |
| `trainer.js` | Abwehr-Trainer |
| `decision.js` | Entscheidungstraining, Bewertung der Optionen |
| `referee.js`, `szenen.js` | Schiedsrichter-Modus (Steuerung, Auswertung, Regelfragen) und seine Szenen |
| `update.js` | Versionsnummer (`APP_VERSION`, bei jeder Version erhöhen), Service Worker, Update-Knopf |
| `ton.js` | Pfiff und Jubel (Web Audio) |
| `quiz.js` | Quizfragen (aus Spielzügen erzeugt + Wissensfragen) |
| `editor.js` | 2D-Taktiktafel |
| `video.js` | MP4 per WebCodecs + mp4-muxer, Rückfall MediaRecorder |
| `storage.js` | localStorage, Teilen (deflate + base64url im URL-Hash `#p=`) |
| `config.js` | Maße, Positionen, Trikotfarben, Geometrie-Helfer |

## Koordinaten
Angriff spielt auf das Tor bei x = +20. x = Länge, z = Breite, y = oben. Links aus Sicht des Angriffs = −z. Figuren blicken lokal nach +Z, Drehwinkel `yaw` mit Blickrichtung (sin yaw, cos yaw).

## Offline
`sw.js` wird von `tools/build-sw.py` erzeugt (Dateiliste + Versions-Hash). **Nach jeder Änderung neu erzeugen**, sonst sehen installierte Apps die neue Version nicht.

## Tests
Ohne Browser: `node tests/sim.mjs` (alle Spielzüge × Abwehrsysteme), `node tests/szenen.mjs` (alle Schiri-Szenen), `node tests/passung.mjs` (Abstände beim Wurf, Laufwege je Spielzug), `node tests/haufen.mjs` (stehen zu viele auf einem Fleck?), `node tests/update.mjs` (Update-Knopf). Mit Server auf 8765: `node tests/app.mjs <ordner> ipad|pc|handy` (Bedienung aller Modi), `node tests/shot.mjs`, `node tests/reihe.mjs` (Bewegungsreihen).

`tests/` enthält Playwright-Skripte (Python) für Screenshots im Browser: `python3 -m http.server 8765` starten, dann z. B. `python3 tests/shot.py out.png "play=jugo&cam=tribune" 1280 720 0.5 2.5`.
