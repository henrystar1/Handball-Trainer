// Prüft alle Schiri-Szenen: das erwartete Ereignis muss zuerst kommen. node tests/szenen.mjs
const { Sim } = await import('../js/sim.js'), { SCEN } = await import('../js/szenen.js'), { BASE_POS } = await import('../js/config.js'); let bad = 0, n = 0;
const T = ['schritte', 'fuss', 'kreis', '7m', 'stuermer', 'freiwurf', 'tor'];
for (const sc of SCEN) for (let seed = 1; seed <= 25; seed++) { n++; const s = new Sim({ sys: '6:0', att: { ...BASE_POS }, ball: 'RM', seed: seed * 7919, reaction: .3 }); s.demo = false; s.calm = true; sc.build(s, .9); s.runAll(14); const ev = s.tl.events.find(e => T.includes(e.kind)), k = ev ? ev.kind : 'weiter'; if (k !== sc.truth) { bad++; if (seed < 4) console.log(sc.key, 'erwartet', sc.truth, 'war', k, s.result); } if (s.tl.data.some(d => d.slice(0, s.tl.frames * 10).some(v => !Number.isFinite(v)))) { bad++; console.log('NaN', sc.key); } }
console.log(n, 'Szenen,', bad, 'Fehler'); process.exit(bad ? 1 : 0);
