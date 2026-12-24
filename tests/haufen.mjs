// Wo stehen zu viele auf einem Haufen? node tests/haufen.mjs [id …] [--alle]
// Haufen = mindestens 4 Feldspieler in einem Kreis mit 1,3 m Radius; eng = zwei Angreifer unter 1,1 m
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { compilePlay } = await import('../js/sim.js'); const { PLAYS } = await import('../js/plays.js'); const { SYSTEM_ORDER } = await import('../js/defense.js');
const arg = process.argv.slice(2), alle = arg.includes('--alle'), ids = arg.filter(a => a[0] !== '-'); let S = 0, E = 0, n = 0; const per = {};
for (const p of PLAYS) { if (p.mirrorOf || (ids.length && !ids.includes(p.id))) continue; for (const sys of alle && !p.fixedSys ? SYSTEM_ORDER : [p.sys]) {
  const tl = compilePlay(p, sys, {}).tl, I = tl.ents.map((e, i) => i).filter(i => !tl.ents[i].gk && tl.ents[i].team !== 'R'), end = tl.shots[0]?.t1 ?? tl.duration; let h = 0, e = 0; const wh = {}, we = {};
  for (let t = 0.4; t < end; t += .05) { const q = I.map(i => ({ i, ...tl.sample(i, t, {}) })); let best = null;
    for (const a of q) for (const b of q) { const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, k = q.filter(o => Math.hypot(o.x - cx, o.z - cz) < 1.3); if (k.length >= 4 && k.length > (best?.length || 0)) best = k; }
    if (best) { h += .05; const s = best.map(o => tl.ents[o.i].label).sort().join('+'); (wh[s] ||= [t, 0])[1] += .05; }
    let c = 0; for (const a of q) for (const b of q) if (a.i < b.i && tl.ents[a.i].team === 'A' && tl.ents[b.i].team === 'A' && Math.hypot(a.x - b.x, a.z - b.z) < 1.1) { c = 1; const s = tl.ents[a.i].label + '/' + tl.ents[b.i].label; (we[s] ||= [t, 0])[1] += .05; } e += c * .05; }
  S += h; E += e; n++; const f = (o) => Object.entries(o).sort((a, b) => b[1][1] - a[1][1]).slice(0, 3).map(([k, v]) => `${k} ab ${v[0].toFixed(1)} (${v[1].toFixed(1)}s)`).join(', '); (per[p.id] ||= []).push(h); if (!alle || ids.length) console.log(p.id.padEnd(17), sys.padEnd(6), 'Haufen', h.toFixed(2), 'eng', e.toFixed(2), '|', f(wh), '|', f(we));
} }
if (alle && !ids.length) console.log(Object.entries(per).map(([k, v]) => k + ' ' + v.map(x => x.toFixed(1)).join('/')).join('\n')); console.log('Schnitt Haufen', (S / n).toFixed(2), 'eng', (E / n).toFixed(2));
