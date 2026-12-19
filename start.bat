@echo off
cd /d "%~dp0"
echo Handball Taktik laeuft auf http://localhost:8000  (Fenster offen lassen)
start http://localhost:8000
python -m http.server 8000 || py -m http.server 8000
pause
