// Bedientest der ganzen App in drei Gerätegrößen: node tests/app.mjs <ausgabeordner> [ipad|pc|handy] [abschnitt …]
import { createRequire } from 'module'; import { execSync } from 'child_process'; import { mkdirSync } from 'fs';
const req = createRequire(execSync('npm root -g').toString().trim() + '/'); const { chromium } = req('playwright');
const [dir = '/tmp/app', dev = 'pc', ...only] = process.argv.slice(2); mkdirSync(dir, { recursive: true });
const D = { ipad: { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }, pc: { viewport: { width: 1366, height: 768 } }, handy: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }[dev];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const cx = await b.newContext({ ...D, serviceWorkers: 'block' }); const Q = process.env.Q || 'low';
let errs = 0; const run = async (name, mode, fn) => {
  if (only.length && !only.includes(name)) return; const pg = await cx.newPage(); pg.on('pageerror', e => { errs++; console.log(dev, name, 'FEHLER', e.message, (e.stack || '').split('\n')[1]); }); pg.on('console', m => { if (m.type() === 'error') { errs++; console.log(dev, name, m.text().slice(0, 300)); } });
  await pg.addInitScript((q) => { const k = 'hbt.settings'; try { const s = JSON.parse(localStorage.getItem(k) || '{}'); Object.assign(s, { quality: q, menuBg: false, refTip: 1 }); localStorage.setItem(k, JSON.stringify(s)); } catch {} }, Q);
  await pg.goto('http://localhost:8765/index.html' + (mode ? '?mode=' + mode : '')); await pg.waitForTimeout(300);
  if (mode) await pg.waitForFunction(() => window.__app.mode && window.__app.stage?.tl, null, { timeout: 40000 }).catch(() => { errs++; console.log(dev, name, 'startet nicht'); });
  const shot = (n) => pg.screenshot({ path: `${dir}/${dev}_${name}${n ? '_' + n : ''}.jpg`, type: 'jpeg', quality: 85 });
  // Klick ohne Warten auf Bilder (Software-Grafik ist langsam), prüft aber, dass nichts darüberliegt
  const tap = (sel) => pg.evaluate((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!r.width || !(h === e || e.contains(h))) throw new Error('verdeckt: ' + q); e.click(); }, sel);
  // Spiel ohne Bildschirm schnell weiterlaufen lassen
  const skip = (s) => pg.evaluate((s) => { const a = window.__app; for (let k = 0; k < s * 30; k++) a.mode.update(1 / 30); a.stage.render(0, true); }, s);
  try { await fn(pg, shot, skip, tap); } catch (e) { errs++; console.log(dev, name, 'ABBRUCH', e.message.slice(0, 300)); } await pg.close();
};
await Promise.all([
  run('home', '', async (p, s) => { await s(); }),
  run('lib', '', async (p, s) => { await p.click('[data-go=library]'); await s(); await p.click('#library [data-tabgo=mine]'); await s('mine'); }),
  run('settings', '', async (p, s) => { await p.click('[data-go=settings]'); await s(); }),
  run('ref', 'ref-field', async (p, s, skip, tap) => { await p.evaluate(() => { const m = window.__app.mode; m.force = 'tor'; m.next(); }); await skip(1); await s('spiel'); await tap('#ref-whistle'); await p.waitForTimeout(100); await s('wahl'); await tap('[data-call="7m"]'); await p.waitForTimeout(200); await s('ergebnis');
    await p.evaluate(() => { const m = window.__app.mode; m.force = 'foul7'; m.next(); }); await skip(7); await p.waitForTimeout(150); await s('7m'); await tap('[data-call="7m"]'); await tap('#ref-replay'); await skip(4.2); await s('zeitlupe'); }),
  run('stand', 'ref-stand', async (p, s, skip) => { await skip(3); await s(); await p.evaluate(() => { const m = window.__app.mode; m.n = 4; m.next(); }); await p.waitForTimeout(100); await s('regel'); await p.click('#ref-opts .opt'); await s('regel2'); }),
  run('decision', 'decision', async (p, s, skip) => { await skip(5); await s(); }), run('defdec', 'defdecision', async (p, s, skip) => { await skip(5); await s(); }), run('quiz', 'quiz', async (p, s, skip) => { await skip(3); await s(); }),
].map((x, i) => x));
await run('trainer', 'trainer', async (p, s, skip) => { await skip(3); await s(); await p.click('#tr-shot'); await skip(3); await s('wurf'); });
await run('game', 'game', async (p, s, skip) => { await skip(20); await s(); await skip(60); await s('spaeter'); });
await run('play', '', async (p, s, skip) => { await p.click('[data-go=library]'); await p.click('[data-play=ueberzieher]'); await p.waitForFunction(() => window.__app.mode?.tl); await skip(3); await s(); });
await run('editor', '', async (p, s) => { await p.click('[data-go=editor-new]'); await p.waitForTimeout(500); await s(); });
console.log(dev, errs ? errs + ' Fehler' : 'ohne Fehler'); await b.close(); process.exit(errs ? 1 : 0);
