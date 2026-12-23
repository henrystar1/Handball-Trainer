# Hinweise für Claude

- Projekt: Handball-Taktik-Lernprogramm (3D, Browser, ohne Build-Schritt). Sprache der App und der Doku: Deutsch.
- Vor Änderungen `docs/SPEZIFIKATION.md` und `docs/ARCHITEKTUR.md` lesen; neue Absprachen mit Henry dort eintragen, Änderungen in `docs/CHANGELOG.md`.
- Nach jeder Code-Änderung `python3 tools/build-sw.py` ausführen (Offline-Cache).
- Simulation prüfen: alle Spielzüge × alle Abwehrsysteme ohne NaN, jeder Spielzug hat einen Wurf.
- Optik im Browser prüfen (tests/app.mjs, tests/shot.mjs, tests/reihe.mjs mit Playwright + Chrome); Logik mit tests/sim.mjs und tests/szenen.mjs.
- Ziel-Geräte: iPad/iPhone (Touch) und PC; Grafikstufe „Niedrig“ muss auf schwächeren Geräten laufen.
