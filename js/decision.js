// Entscheidungstraining: Situation läuft an, stoppt beim Ballempfang – was ist die beste Lösung?
import { Sim, depthPoint } from './sim.js';
import { SYSTEMS } from './defense.js';
import { BASE_POS, GOAL, goalDist, keepOutOfZone, clamp, ROLE_NAMES } from './config.js';
import { $ } from './app.js';

const SYS = ['6:0', '6:0', '5:1', '3:2:1', '4:2', '3:3'];
const CHAIN = ['LA', 'RL', 'RM', 'RR', 'RA'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Decision {
  constructor(app) { this.app = app; this.n = 0; this.right = 0; this.view = 'player'; }
  open() {
    $('stage-title').textContent = 'Angriffs-Entscheidungen';
    $('more-btn').hidden = true;
    $('question').hidden = true;
    this.next();
  }
  close() { this.app.stage.rig.setMode(this.app.settings.cam); }
  chooseSystem() { this.app.toast('Das Abwehrsystem wechselt bei jeder Situation zufällig.'); }

  next() {
    const a = this.app;
    this.sys = pick(SYS);
    this.decider = pick(['RL', 'RM', 'RR', 'RL', 'RR', 'RM', 'LA', 'RA']);
    const att = {};
    for (const [k, p0] of Object.entries(BASE_POS)) { const p = depthPoint(p0, this.sys); att[k] = [p[0] + (Math.random() - 0.5) * 0.8, p[1] + (Math.random() - 0.5) * 0.8]; }
    att.KM = keepOutOfZone([13.8, (Math.random() - 0.5) * 5], 6.25);
    // Ball startet zwei Positionen entfernt
    const k = CHAIN.indexOf(this.decider);
    const dir = k <= 1 ? 1 : k >= 3 ? -1 : (Math.random() < 0.5 ? -1 : 1);
    const mid = CHAIN[k + dir], start = CHAIN[clamp(k + 2 * dir, 0, 4)];
    this.sim = new Sim({ sys: this.sys, att, ball: start === this.decider ? mid : start, seed: (Math.random() * 1e6) | 1, reaction: 0.22 + Math.random() * 0.3 });
    this.sim.demo = false;
    const sim = this.sim;
    let t = 0.5;
    if (start !== mid && start !== this.decider) { sim.pass(mid, t); t += 1.1; sim.move(mid, [keepOutOfZone([att[mid][0] + 1.2, att[mid][1] * 0.95], 7.4)], t - 0.6, 0.8); }
    sim.pass(this.decider, t);
    // Entscheider stößt beim Fangen an
    const dp = att[this.decider];
    const wing = ['LA', 'RA'].includes(this.decider);
    const tgt = wing ? [dp[0] - 0.6, dp[1] * 0.92] : keepOutOfZone([dp[0] + 1.8, dp[1] * 0.85], 7.3);
    sim.move(this.decider, [tgt], t + 0.35, 1.0);
    // manchmal: Kreisläufer sperrt den Gegenspieler des Entscheiders
    if (!wing && Math.random() < 0.35) sim.screen('KM', [14.0, dp[1] * 0.75], t - 0.2, 0);
    this.phase = 'run'; this.paused = false;
    sim.runUntil(0.05);
    a.stage.setTimeline(sim.tl, a.kits, {});
    a.syncToggles();
    a.setSysLabel(this.sys);
    $('stage-sub').textContent = `Du bist ${ROLE_NAMES[this.decider]} (${this.decider})`;
    a.setCoach('Situation ' + (this.n + 1), `Du spielst ${ROLE_NAMES[this.decider]}. Achte auf die Abwehr – gleich bekommst du den Ball.`);
    a.stage.rig.setMode(this.view === 'player' ? 'player' : this.view, sim.tl.idx[this.decider]); a.stage.rig.snap = true;
    $('question').hidden = true;
    this.overlayT = 0;
  }

  update(dt) {
    const sim = this.sim, a = this.app;
    if (!this.paused) sim.runUntil(sim.t + dt);
    a.stage.update(Math.max(0, sim.t - 1 / 60));
    this.overlayT -= dt;
    if (this.overlayT <= 0) { this.overlayT = 0.5; a.stage.overlay.build(sim.tl, a.kits, { from: sim.t - 5 }); a.stage.overlay.setVisible(a.settings.paths); }
    const di = sim.tl.idx[this.decider];
    if (this.phase === 'run' && sim.holder === di && sim.t - sim.holdStart > 0.45) { this.paused = true; this.phase = 'ask'; this.ask(); }
    if (this.phase === 'result' && sim.result && !this.shown && sim.tl.shots.length && sim.t > sim.tl.shots[0].t1) {
      this.shown = true; a.toast(sim.result === 'goal' ? '⚽ Tor!' : '🧤 Gehalten!', 1800);
    }
    if (this.phase === 'result' && this.followShot && sim.holder === this.followShot.i && sim.t - sim.holdStart > 0.35) { sim.shot(sim.t + 1e-6, {}); this.followShot = null; }
  }

  /** Optionen bewerten */
  evaluate() {
    const sim = this.sim, st = sim.st, di = sim.tl.idx[this.decider], me = st[di];
    const defs = sim.def.map(i => st[i]);
    const nearest = (p) => { let b = 9, who = -1; sim.def.forEach((i, k) => { const d = Math.hypot(st[i].x - p.x, st[i].z - p.z); if (d < b) { b = d; who = k; } }); return { d: b, k: who }; };
    const name = (k) => sim.ents[sim.def[k]].label;
    // Werfen
    const gx = GOAL.x - me.x, gz = -me.z * 0.8, gl = Math.hypot(gx, gz);
    let block = 9, bk = -1;
    sim.def.forEach((i, k) => { const D = st[i]; const dx = D.x - me.x, dz = D.z - me.z, dl = Math.hypot(dx, dz); if ((dx * gx + dz * gz) / (dl * gl) > 0.78 && dl < block) { block = dl; bk = k; } });
    const dist = goalDist(me.x, me.z);
    const opts = [];
    const shotScore = clamp((block - 0.9) / 2.2, 0, 1) * 0.6 + clamp((10.5 - dist) / 4.5, 0, 1) * 0.4 - (Math.abs(me.z) > 6 ? 0.1 : 0);
    opts.push({ id: 'shot', label: '🎯 Selbst werfen / durchbrechen', score: shotScore,
      why: block < 1.3 ? `${name(bk)} steht direkt vor dir (${block.toFixed(1)} m) in der Wurfbahn.` : `Vor dir ist Platz: der nächste Abwehrspieler in der Wurfbahn ist ${block > 8 ? 'weit weg' : block.toFixed(1) + ' m entfernt'}.` });
    // Pässe
    const k = CHAIN.indexOf(this.decider);
    const cands = [];
    if (k > 0) cands.push([CHAIN[k - 1], '⬅ Pass nach links zu ']);
    if (k < 4 && k >= 0) cands.push([CHAIN[k + 1], 'Pass nach rechts zu ', ' ➡']);
    if (sim.tl.idx.KM != null) cands.push(['KM', '⬇ Anspiel an den Kreis (', ')']);
    for (const [id, pre, post = ''] of cands) {
      const i = sim.tl.idx[id]; if (i == null) continue; const T = st[i];
      const n = nearest(T);
      // Passweg frei?
      let lane = 9;
      for (const D of defs) { const ax = T.x - me.x, az = T.z - me.z, L2 = ax * ax + az * az; const u = clamp(((D.x - me.x) * ax + (D.z - me.z) * az) / L2, 0.1, 0.9); lane = Math.min(lane, Math.hypot(me.x + ax * u - D.x, me.z + az * u - D.z)); }
      const gd = goalDist(T.x, T.z);
      let score = clamp((n.d - 0.7) / 2.3, 0, 1) * 0.75 + clamp((10.5 - gd) / 4.5, 0, 1) * 0.25;
      if (lane < 0.65) score *= 0.35;
      if (id === 'KM' && n.d > 1.1) score += 0.15;
      const why = lane < 0.65 ? `Der Passweg zu ${id} ist zu (ein Abwehrspieler steht dazwischen).` : n.d > 2 ? `${id} ist frei – der nächste Abwehrspieler (${name(n.k)}) ist ${n.d.toFixed(1)} m entfernt.` : `${id} wird von ${name(n.k)} eng gedeckt (${n.d.toFixed(1)} m).`;
      opts.push({ id, label: pre + id + post, score, why });
    }
    return opts;
  }

  ask() {
    const a = this.app, opts = this.opts = this.evaluate();
    const best = Math.max(...opts.map(o => o.score));
    $('question').hidden = false;
    $('q-progress').textContent = `Situation ${this.n + 1}`;
    $('q-score').textContent = this.n ? `${this.right} / ${this.n} richtig` : '';
    $('q-text').textContent = 'Du hast den Ball. Was machst du?';
    $('q-feedback').hidden = true; $('q-next').hidden = true;
    const box = $('q-options');
    box.innerHTML = opts.map((o, i) => `<button class="opt" data-i="${i}">${o.label}</button>`).join('');
    box.onclick = (e) => {
      const b = e.target.closest('[data-i]'); if (!b || this.phase !== 'ask') return;
      const o = opts[+b.dataset.i];
      const ok = o.score >= best - 0.08;
      this.n++; if (ok) this.right++;
      for (const el of box.children) { const oo = opts[+el.dataset.i]; if (oo.score >= best - 0.08) el.classList.add('good'); else if (el === b) el.classList.add('bad'); }
      const bestO = opts.find(x => x.score === best);
      const fb = $('q-feedback'); fb.hidden = false;
      fb.innerHTML = (ok ? '<b class="ok">Richtig!</b> ' : `<b class="no">Nicht ideal.</b> Besser: <b>${bestO.label.replace(/[⬅➡⬇🎯]/g, '').trim()}</b>. `) + (ok ? o.why : bestO.why + ' ' + o.why);
      $('q-score').textContent = `${this.right} / ${this.n} richtig`;
      $('q-next').hidden = false; $('q-next').textContent = 'Nächste Situation ›';
      $('q-next').onclick = () => this.next();
      this.execute(o);
    };
    a.setCoach('Entscheide!', 'Schau dir die Abwehr an. Du kannst mit 🎥 auch die Perspektive wechseln.');
  }

  execute(o) {
    const sim = this.sim; this.phase = 'result'; this.shown = false; this.paused = false;
    this.app.stage.rig.setMode('tribune'); this.app.stage.rig.snap = false;
    if (o.id === 'shot') {
      const di = sim.tl.idx[this.decider], s = sim.st[di];
      sim.move(this.decider, [keepOutOfZone([s.x + 0.8, s.z * 0.95], 6.6)], sim.t, 0.4);
      sim.shot(sim.t + 0.25, {});
    } else {
      sim.pass(o.id, sim.t + 1e-6);
      this.followShot = { i: sim.tl.idx[o.id] };
    }
  }
  onTap() {}
}
