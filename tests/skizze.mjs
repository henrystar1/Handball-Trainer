// 2D-Skizzen (Draufsicht) als JSON für die Prüfung der Spielzüge: node tests/skizze.mjs <n> [id …] > skizze.json
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { compilePlay } = await import('../js/sim.js'); const { PLAYS } = await import('../js/plays.js'); const { ballPosAt } = { }; const [n, ...ids] = process.argv.slice(2), sys0 = process.env.SYS; const out = [];
for (const id of ids) { const p = PLAYS.find(p => p.id === id), sim = compilePlay(p, sys0 || p.sys, {}), tl = sim.tl, sh = tl.shots[0], t1 = sh.t0 + .25, F = [];
  for (let k = 0; k < +n; k++) { const t = .5 + (t1 - .5) * k / (n - 1); const h = tl.holderAt(t), P = []; tl.ents.forEach((e, i) => { if (e.team === 'R' || (e.gk && e.team === 'A')) return; const tr = []; for (let u = Math.max(0, t - (t1 - .5) / (n - 1)); u <= t + 1e-6; u += .06) { const s = tl.sample(i, u, {}); tr.push([s.x, s.z]); } P.push({ id: e.label, team: e.team, tr, ball: i === h }); }); const f = tl.passes.find(x => t >= x.t0 && t <= x.t1); F.push({ t, P, pass: f ? [f.from, f.to] : null }); } out.push({ id, F }); }
console.log(JSON.stringify(out));
