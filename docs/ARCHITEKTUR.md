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
   - `js/human.js` baut die Figur und löst Arme/Beine mit Zwei-Knochen-IK.
   - `js/overlay.js` zeichnet Laufwege als Bänder auf den Boden (Vergangenes abgedunkelt).
   - `js/camera.js` enthält die Perspektiven und die freie Kamera.
4. **Interaktive Modi** (Trainer, Entscheidungen) erweitern die Simulation während der Anzeige Bild für Bild und schicken Kommandos (`pass`, `move`, `shot`).

## Module
| Datei | Aufgabe |
|---|---|
| `app.js` | Navigation, Viewer, Dialoge, Einstellungen, geteilte Links |
| `trainer.js` | Abwehr-Trainer |
| `decision.js` | Entscheidungstraining, Bewertung der Optionen |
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
`tests/` enthält Playwright-Skripte (Python) für Screenshots im Browser: `python3 -m http.server 8765` starten, dann z. B. `python3 tests/shot.py out.png "play=jugo&cam=tribune" 1280 720 0.5 2.5`.
