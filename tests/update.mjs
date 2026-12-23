// Prüft den Update-Knopf mit echtem Service Worker auf einer Kopie: node tests/update.mjs
import { createRequire } from 'module'; import { execSync, spawn } from 'child_process'; import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
const req = createRequire(execSync('npm root -g').toString().trim() + '/'); const { chromium } = req('playwright');
const d = mkdtempSync('/tmp/upd-'); execSync(`cp -r index.html manifest.webmanifest sw.js css js icons assets vendor tools ${d}/`); const srv = spawn('python3', ['-m', 'http.server', '8790'], { cwd: d, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
let ok = false; const b = await chromium.launch(); try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('FEHLER', e.message)); const U = 'http://localhost:8790/index.html';
  await p.addInitScript(() => localStorage.setItem('hbt.settings', JSON.stringify({ menuBg: false }))); await p.goto(U); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }); await p.evaluate(() => localStorage.setItem('probe', '1'));
  const f = d + '/js/update.js'; writeFileSync(f, readFileSync(f, 'utf8').replace(/APP_VERSION = '[^']+'/, "APP_VERSION = '9.9.9'")); execSync('python3 tools/build-sw.py', { cwd: d });
  await p.click('#home [data-go=settings]'); const v0 = await p.textContent('#app-ver'); await p.click('#settings .upd-btn'); await p.waitForFunction(() => /9\.9\.9/.test(document.getElementById('app-ver')?.textContent), null, { timeout: 25000 });
  await p.waitForTimeout(900); console.log(v0, '->', await p.textContent('#app-ver'), '|', await p.textContent('#toast'), '| Daten da:', await p.evaluate(() => localStorage.getItem('probe'))); ok = true;
} catch (e) { console.log(e.message.slice(0, 400)); } await b.close(); srv.kill(); process.exit(ok ? 0 : 1);
