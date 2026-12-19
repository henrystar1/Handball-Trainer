# Hinweise für Claude

- Projekt: Handball-Taktik-Lernprogramm (3D, Browser, ohne Build-Schritt). Sprache der App und der Doku: Deutsch.
- Vor Änderungen `docs/SPEZIFIKATION.md` und `docs/ARCHITEKTUR.md` lesen; neue Absprachen mit Henry dort eintragen, Änderungen in `docs/CHANGELOG.md`.
- Nach jeder Code-Änderung `python3 tools/build-sw.py` ausführen (Offline-Cache).
- Simulation prüfen: alle Spielzüge × alle Abwehrsysteme ohne NaN, jeder Spielzug hat einen Wurf.
- Optik im Browser prüfen (tests/shot.py, tests/app.py mit Playwright + Chrome).
- Ziel-Geräte: iPad/iPhone (Touch) und PC; Grafikstufe „Niedrig“ muss auf schwächeren Geräten laufen.
