// Bildreihen (Bewegungsablauf eines Spielers): node tests/reihe.mjs <out.jpg> <spalten> <view-query>#<Spieler>@<t0>,<t1>,<n>,<az>,<Abstand> …
import { createRequire } from 'module'; import { execSync } from 'child_process'; import { writeFileSync } from 'fs';
const req = createRequire(execSync('npm root -g').toString().trim() + '/'); const { chromium } = req('playwright');
const [out, cols, ...jobs] = process.argv.slice(2), W = +(process.env.W || 300), H = +(process.env.H || 340);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rows = await Promise.all(jobs.map(async (job) => {
  const [q, r] = job.split('#'), [who, par] = r.split('@'), [t0, t1, n, az = 0.6, dist = 3.2] = par.split(',').map(Number);
  const pg = await b.newPage({ viewport: { width: W, height: H } });
  pg.on('console', m => { if (!/GPU stall|GL Driver|PCFSoft/.test(m.text())) console.log(m.text().slice(0, 500)); }); pg.on('pageerror', e => { console.log('FEHLER', e.message, e.stack?.slice(0, 300)); setTimeout(() => process.exit(1), 300); });
  await pg.goto('http://localhost:8765/tests/view.html?' + q); await pg.waitForFunction('window.ready===true', null, { timeout: 50000 });
  return pg.evaluate(({ who, t0, t1, n, az, dist, W, H }) => {
    const c = document.createElement('canvas'); c.width = W * n; c.height = H; const x = c.getContext('2d'); stage.setLabels(false); stage.rig.mode = 'free'; Object.assign(stage.rig.orbit, { az, el: 0.16, r: dist }); if (stage.overlay?.group) stage.overlay.group.visible = false;
    for (let k = 0; k < n; k++) { const t = t0 + (t1 - t0) * k / Math.max(1, n - 1); stage.update(t - 1 / 60); stage.update(t); const P = stage.people[stage.tl.idx[who]]; stage.rig.orbit.target.set(P.world.x, 1.0, P.world.z); stage.render(0, true); x.drawImage(stage.renderer.domElement, k * W, 0, W, H); x.fillStyle = '#fff'; x.font = '14px sans-serif'; x.fillText(who + ' ' + t.toFixed(2), k * W + 6, 16); }
    return [c.toDataURL('image/jpeg', 0.88), n];
  }, { who, t0, t1, n, az, dist, W, H });
}));
const pg = await b.newPage(); const data = await pg.evaluate(async ({ rows, W, H }) => { const im = await Promise.all(rows.map(r => new Promise(f => { const i = new Image(); i.onload = () => f(i); i.src = r[0]; }))); const c = document.createElement('canvas'); c.width = Math.max(...im.map(i => i.width)); c.height = H * im.length; const x = c.getContext('2d'); im.forEach((i, k) => x.drawImage(i, 0, k * H)); return c.toDataURL('image/jpeg', 0.88); }, { rows, W, H });
writeFileSync(out, Buffer.from(data.split(',')[1], 'base64')); await b.close(); void cols;
