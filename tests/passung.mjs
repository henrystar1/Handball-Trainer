// Passt der Spielzug zur Abwehr? Kennzahlen je Spielzug: node tests/passung.mjs [id …] [--alle] (alle Systeme zusammengefasst)
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { compilePlay } = await import('../js/sim.js'); const { PLAYS } = await import('../js/plays.js'); const { SYSTEM_ORDER } = await import('../js/defense.js'); const { goalDist, GOAL } = await import('../js/config.js');
const arg = process.argv.slice(2), alle = arg.includes('--alle'), ids = arg.filter(a => a[0] !== '-'); const T = { n: 0, luft: 0, zu: 0, weg: 0 }; let ret = [], pf = [];
for (const p of PLAYS) { if (p.mirrorOf || (ids.length && !ids.includes(p.id))) continue;
  for (const sys of alle && !p.fixedSys ? SYSTEM_ORDER : [p.sys]) {
    const sim = compilePlay(p, sys, {}), tl = sim.tl, D = tl.ents.map((e, i) => i).filter(i => tl.ents[i].team === 'D' && !tl.ents[i].gk), sh = tl.shots[0]; if (!sh) { console.log(p.id, sys, 'kein Wurf'); continue; }
    const at = (i, t) => tl.sample(i, t, {}), act = tl.actions[sh.by].filter(a => a.type === 'shot' || a.type === 'kempa').pop(), t0 = act?.t0 ?? sh.t0, land = act?.land ?? sh.t0 + .3;
    // Abstand des Werfers zu Abwehrspielern beim Absprung und kleinster Abstand in der Luft
    const near = (t) => { const a = at(sh.by, t); return Math.min(...D.map(d => { const q = at(d, t); return Math.hypot(q.x - a.x, q.z - a.z); })); }; let mn = 9; for (let t = t0; t <= land; t += .02) mn = Math.min(mn, near(t));
    // freie Wurfbahn: seitlicher Abstand der Abwehrspieler zur Linie Werfer – Tormitte auf den ersten 2 m
    const a = at(sh.by, t0), gx = GOAL.x - a.x, gz = -a.z * .8, L = Math.hypot(gx, gz); let lane = 9; for (const d of D) { const q = at(d, t0), u = ((q.x - a.x) * gx + (q.z - a.z) * gz) / L; if (u > 0 && u < 2.2) lane = Math.min(lane, Math.abs((q.x - a.x) * gz - (q.z - a.z) * gx) / L); }
    // erreicht jeder seinen Laufweg? größte Abweichung am Ende
    let dev = 0, who = ''; for (const pl of p.steps.keys()) { const m = p.steps[pl].moves || {}; const mk = tl.markers.find(x => x.i === pl + 2), te = mk ? mk.t : tl.duration; for (const id in m) { const path = Array.isArray(m[id]) ? m[id] : m[id].path, e = path[path.length - 1], s = at(tl.idx[id], te); const q = sys === '6:0' || p.fixedSys ? e : null; if (!q) continue; const w = Math.hypot(s.x - q[0], s.z - q[1]); if (w > dev) { dev = w; who = id + (pl + 1); } } }
    for (const d of D) for (let k = 0; k < tl.frames; k++) { const v = tl.data[d][k * 10 + 6]; if (v > .5) ret.push(v); }
    for (const x of tl.passes) pf.push(x.t1 - x.t0);
    const ws = tl.ents[sh.by].id; T.n++; if (mn < .62) T.luft++; if (lane < .55) T.zu++; if (dev > 1.2) T.weg++;
    if (!alle || ids.length) console.log(p.id.padEnd(17), sys.padEnd(6), 'Wurf', ws.padEnd(3), 'v. Tor', goalDist(a.x, a.z).toFixed(1), 'Absprung', near(t0).toFixed(2), 'Luft min', mn.toFixed(2), 'Bahn', lane.toFixed(2), 'Tempo', a.speed?.toFixed(1), 'Weg', dev.toFixed(1), who, mn < .62 ? '<< berührt' : '', lane < .55 ? '<< zu' : '');
  } }
ret.sort((a, b) => a - b); console.log(T, 'Rücklauf 90%/max', ret[ret.length * .9 | 0]?.toFixed(1), ret[ret.length - 1]?.toFixed(1), 'Pass Ø', (pf.reduce((a, b) => a + b, 0) / pf.length).toFixed(2));
