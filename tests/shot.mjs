// Screenshots einer Testseite: node tests/shot.mjs <seite.html?query> <out.jpg> [breite höhe] [zeiten…]
import { createRequire } from 'module'; import { execSync } from 'child_process';
const req = createRequire(execSync('npm root -g').toString().trim() + '/'); const { chromium } = req('playwright');
const [page, out, w = 1280, h = 720, ...times] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: +w, height: +h } });
pg.on('console', m => { if (!/GPU stall|GL Driver|PCFSoft/.test(m.text())) console.log(m.type(), m.text().slice(0, 600)); }); pg.on('pageerror', e => { console.log('FEHLER', e.message, (e.stack || '').split('\n')[1]); setTimeout(() => process.exit(1), 300); });
await pg.goto('http://localhost:8765/tests/' + page);
await pg.waitForFunction('window.ready===true', null, { timeout: 60000 }).catch(e => console.log('TIMEOUT'));
console.log(JSON.stringify(await pg.evaluate('window.info'))?.slice(0, 900));
if (!times.length) await pg.screenshot({ path: out, type: 'jpeg', quality: 90 });
for (let k = 0; k < times.length; k++) { await pg.evaluate(`show(${times[k]})`); await pg.screenshot({ path: out.replace('.jpg', `_${k}.jpg`), type: 'jpeg', quality: 90 }); }
await b.close();
