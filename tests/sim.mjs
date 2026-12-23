// Prüft alle Spielzüge gegen alle Abwehrsysteme ohne Browser: node tests/sim.mjs
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { compilePlay } = await import('../js/sim.js'); const { PLAYS } = await import('../js/plays.js'); const { SYSTEM_ORDER } = await import('../js/defense.js'); const { goalDist } = await import('../js/config.js');
let n = 0, bad = 0; const res = {}, zones = {}; let two = 0, push = 0, maxV = 0;
for (const p of PLAYS) for (const sys of p.fixedSys ? [p.sys] : SYSTEM_ORDER) for (const demo of [true, false]) {
  n++; let sim; try { sim = compilePlay(p, sys, { demo }); } catch (e) { bad++; console.log('FEHLER', p.id, sys, e.stack.split('\n').slice(0, 3).join(' | ')); continue; }
  const tl = sim.tl; res[sim.result] = (res[sim.result] || 0) + 1;
  for (const d of tl.data) for (let k = 0; k < tl.frames * 10; k++) if (!Number.isFinite(d[k])) { bad++; console.log('NaN', p.id, sys); break; }
  if (demo && sim.result !== 'goal') { bad++; console.log('KEIN TOR', p.id, sys, sim.result); }
  if (!demo && !tl.shots.length) { bad++; console.log('KEIN WURF', p.id, sys, sim.result); }
  for (const s of tl.shots) { const seg = tl.ball.find(b => b.kind === 'shot'); if (seg.result === 'goal') { const k = (seg.to[1] > 1.3 ? 'oben' : seg.to[1] < .6 ? 'unten' : 'mitte') + (Math.abs(seg.to[2]) > .9 ? 'Ecke' : 'innen'); zones[k] = (zones[k] || 0) + 1; } }
  // Stoßen: wie viele Abwehrspieler sind beim tiefsten Punkt des Ballführers (<9,5 m) in 1,9 m Nähe?
  for (let t = 0; t < tl.duration; t += .1) { const h = tl.holderAt(t); if (h < 0 || tl.ents[h].team !== 'A' || tl.ents[h].gk || ['KM', 'LA', 'RA', 'KM2'].includes(tl.ents[h].role)) continue; const a = tl.sample(h, t, {}); if (goalDist(a.x, a.z) > 9.3) continue; push++; let c = 0; tl.ents.forEach((e, i) => { if (e.team === 'D' && !e.gk) { const d = tl.sample(i, t, {}); if (Math.hypot(d.x - a.x, d.z - a.z) < 2.1) c++; } }); if (c >= 2) two++; }
  tl.ents.forEach((e, i) => { for (let k = 0; k < tl.frames; k++) maxV = Math.max(maxV, tl.data[i][k * 10 + 3]); });
}
console.log(n, 'Läufe,', bad, 'Fehler', res, zones, 'zwei gebunden:', (two / push * 100).toFixed(0) + '%', 'vmax', maxV.toFixed(1)); process.exit(bad ? 1 : 0);
