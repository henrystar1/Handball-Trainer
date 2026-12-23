# Handball Taktik

3D-Lernprogramm für Spielzüge und Abwehrformationen im Handball (Jugend 13–16). Läuft im Browser auf iPad, iPhone und PC, auch offline.

## Funktionen
- **Spielzüge**: Jugo (hohles Kreuz), Schub, Kreuzen, Körpertäuschung, Überzieher, Sperre und Absetzen, Einlaufen zum 2. Kreis, Stoßen, Kempa-Trick, Parallelstoß, Überzahl/Unterzahl, 7 gegen 6, Freiwurf nach Abpfiff, 7 m, Gegenstoß 1. und 2. Welle. Abspielen, Zeitlupe, Schritt für Schritt, Laufwege auf dem Boden.
- **Perspektiven**: von oben, Tribüne, Trainerbank, hinter dem Angriff, hinter dem Tor, Torwart, hinter einem Spieler, mit den Augen eines Spielers, Ball folgen, frei drehen.
- **Abwehr**: 6:0, 5:1, 3:2:1, 4:2, 3:3, Manndeckung, 5:0. Feste, nachvollziehbare Regeln (Verschieben, Heraustreten, Helfen, Kreis übernehmen, gesperrt = bleibt hängen), Reaktionszeit ca. 0,3 s.
- **Abwehr-Trainer**: Angreifer antippen = Pass, aufs Feld tippen = Ballführer läuft dorthin, „Durchspielen“, Wurf mit Torwart. Die Aufgaben der Abwehr werden farbig markiert und erklärt.
- **Entscheidungstraining**: Situation stoppt beim Ballempfang – werfen, passen oder an den Kreis? Mit Begründung.
- **Schiedsrichter**: auf dem Feld selbst laufen oder von der Tribüne zuschauen, pfeifen, entscheiden, Zeitlupe; dazwischen Regelfragen.
- **Quiz**: Laufwege antippen, Passempfänger, wer tritt heraus, Wissensfragen.
- **Editor**: eigene Spielzüge auf einer Taktiktafel zeichnen (Laufen, Pass, Sperre, Wurf), in 3D ansehen, speichern, per Link teilen.
- **Video**: MP4 aus jeder Perspektive, 720p bis 4K, Quer-/Hochformat/Quadrat, auf Wunsch in Zeitlupe.
- **Offline-App**: zum Home-Bildschirm hinzufügen, eigene Spielzüge bleiben im Gerätespeicher (Sicherung als Datei möglich).
- **Grafik**: Niedrig / Mittel / Hoch (Einstellungen).

## Veröffentlichen auf GitHub Pages
1. Neues Repository anlegen (hier: `Handball-Trainer`) und **alle Dateien dieses Ordners** hochladen (Ordnerstruktur beibehalten).
2. Repository → *Settings* → *Pages* → Source: *Deploy from a branch*, Branch `main`, Ordner `/ (root)` → *Save*.
3. Nach ca. 1 Minute erreichbar unter `https://henrystar1.github.io/Handball-Trainer/`.

Nach Änderungen an Dateien: `python3 tools/build-sw.py` ausführen (aktualisiert den Offline-Cache), dann hochladen.

## Lokal starten
Die App braucht einen kleinen Webserver (nicht per Doppelklick auf `index.html`):
- Windows: `start.bat` doppelklicken, dann http://localhost:8000 öffnen
- sonst: `python3 -m http.server 8000` im Projektordner

## Steuerung
| | Touch | PC |
|---|---|---|
| Kamera drehen | ein Finger ziehen | linke Maustaste ziehen |
| Zoomen | zwei Finger | Mausrad |
| Verschieben | zwei Finger ziehen | rechte Maustaste ziehen |
| Abspielen/Pause | ▶ | Leertaste |
| Schritt vor/zurück | ⏭ ⏮ | → ← |

## Aufbau
```
index.html, css/app.css   Oberfläche
js/app.js                 Navigation, Viewer, Dialoge, Einstellungen
js/stage.js               3D-Szene (three.js), Ball, Markierungen
js/hall.js, textures.js   Halle, Spielfeld 40 x 20 m, feste Tore
js/human.js               Spielerfiguren (3 Detailstufen), Zwei-Knochen-IK
js/motion.js              Bewegungen: Laufen mit festen Fußaufsätzen, Abwehrhaltung, Pass, Fangen,
                          Sprungwurf, Dreher, Heber, Fallwurf, Kempa, 7 m, Torwartparaden, Sperre
js/sim.js                 Simulation (60 Hz) → Zeitachse; Pässe, Würfe, Sperren, Torwart
js/defense.js             Abwehrsysteme und Verschieberegeln
js/plays.js               Spielzug-Bibliothek (hier neue Spielzüge ergänzen)
js/trainer.js, decision.js, quiz.js, editor.js, video.js
js/storage.js             Speicher, Teilen per Link
sw.js, manifest.webmanifest  Offline / Home-Bildschirm
vendor/                   three.js 0.187, mp4-muxer (MIT)
```

## Koordinaten (für eigene Spielzüge in plays.js)
Der Angriff spielt auf das Tor bei x = +20. x = Länge (9-m-Linie bei ca. x = 11), z = Breite; links aus Sicht des Angriffs = negatives z.

## Dokumentation
- [Spezifikation](docs/SPEZIFIKATION.md) – alle besprochenen Anforderungen
- [Architektur](docs/ARCHITEKTUR.md) – wie das Programm aufgebaut ist
- [Änderungen](docs/CHANGELOG.md)
