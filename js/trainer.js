// Abwehr-Trainer: Angriff wird per Antippen gesteuert, die Abwehr verschiebt sich live nach festen Regeln.
import { Sim } from './sim.js';
import { SYSTEMS } from './defense.js';
import { BASE_POS, GOAL, goalDist, keepOutOfZone, clamp, ROLE_NAMES } from './config.js';
import { $ } from './app.js';

const CHAIN = ['LA', 'RL', 'RM', 'RR', 'RA'];

export class Trainer {
  constructor(app) { this.app = app; this.sys = app.sys || '6:0'; this.speed = 1; this.push = true; this.auto = false; }
  open() {
    const a = this.app;
    $('trainer-bar').hidden = false; $('more-btn').hidden = true;
    $('stage-title').textContent = 'Abwehr-Trainer';
    $('trainer-hint').textContent = 'Tippe auf einen Angreifer = Pass. Tippe aufs Feld = Ballführer läuft dorthin.';
    $('tr-auto').onclick = () => { this.auto = !this.auto; this.autoT = 0.3; this.autoPasses = 0; this.syncBtns(); };
    $('tr-shot').onclick = () => this.shoot();
    $('tr-push').onclick = () => { this.push = !this.push; this.syncBtns(); a.toast(this.push ? 'Nach dem Fangen stößt der Spieler Richtung Tor' : 'Spieler bleiben nach dem Fangen stehen', 1800); };
    $('tr-reset').onclick = () => this.reset();
    $('tr-speed').onclick = () => { const s = [1, 0.5, 0.25]; this.speed = s[(s.indexOf(this.speed) + 1) % s.length]; $('tr-speed').textContent = this.speed + '×'; };
    $('tr-speed').textContent = this.speed + '×';
    a.stage.rig.setMode(a.settings.cam === 'top' ? 'top' : 'tribune'); a.stage.rig.snap = true;
    this.reset();
    if (!a.settings.roles) { a.settings.roles = true; a.syncToggles(); }
    this.syncBtns();
  }
  close() { }
  syncBtns() {
    $('tr-auto').textContent = this.auto ? '⏸ Stopp' : '▶ Durchspielen';
    $('tr-auto').classList.toggle('on', this.auto);
    $('tr-push').textContent = this.push ? '⬆ Stoßen: an' : '⬆ Stoßen: aus';
  }
  chooseSystem() { this.app.systemSheet(this.sys, (v) => { this.sys = v; this.app.sys = v === '5:0' ? this.app.sys : v; this.reset(); }, { allow5: true }); }

  reset() {
    const a = this.app;
    this.sim = new Sim({ sys: this.sys, att: { ...BASE_POS }, ball: 'RM', seed: (Math.random() * 1e6) | 1, defCount: this.sys === '5:0' ? 5 : undefined });
    this.sim.demo = false;
    this.sim.runUntil(0.05);
    a.stage.setTimeline(this.sim.tl, a.kits, {});
    a.syncToggles();
    a.setSysLabel(this.sys);
    a.sysRow(this.sys, (v) => { this.sys = v; if (v !== '5:0') this.app.sys = v; this.reset(); this.app.toast('Abwehr: ' + SYSTEMS[v].name, 1400); }, { allow5: true });
    $('stage-sub').textContent = SYSTEMS[this.sys].desc;
    this.lastHolder = this.sim.holder; this.resultShown = false; this.overlayT = 0; this.autoPasses = 0; this.autoT = 0.8;
    this.lastCoach = '';
  }

  update(dt) {
    const sim = this.sim, a = this.app;
    sim.runUntil(sim.t + dt * this.speed);
    const t = sim.t;
    a.stage.update(Math.max(0, t - 1 / 60));
    // Fangen erkannt → Stoßen / Rückweg
    if (sim.holder !== this.lastHolder && sim.holder >= 0) {
      const prev = this.lastHolder; this.lastHolder = sim.holder;
      this.onCatch(sim.holder, prev, t);
    }
    // Überblendung der Laufwege: letzte 6 s
    this.overlayT -= dt;
    if (this.overlayT <= 0) { this.overlayT = 0.4; a.stage.overlay.build(sim.tl, a.kits, { from: t - 6 }); a.stage.overlay.setVisible(a.settings.paths); }
    // Automatisch durchspielen
    if (this.auto && !sim.result) this.autoPlay(dt * this.speed);
    // Ergebnis
    if (sim.result && !this.resultShown && sim.tl.shots.length && t > sim.tl.shots[0].t1) {
      this.resultShown = true;
      const q = sim.lastShotQuality;
      const why = q == null ? '' : q >= 0.55 ? ' Der Werfer hatte freie Wurfbahn.' : ' Die Abwehr stand in der Wurfbahn.';
      a.toast((sim.result === 'goal' ? '⚽ Tor!' : '🧤 Gehalten!') + why, 3000);
      setTimeout(() => { if (this.app.mode === this && this.sim === sim) this.reset(); }, 3800);
    }
    this.coach();
  }

  coach() {
    const sim = this.sim, T = sim.defT; if (!T) return;
    const name = (i) => sim.ents[sim.def[i]].label;
    const holder = sim.holder >= 0 ? sim.ents[sim.holder].label : null;
    const by = (r) => T.map((x, i) => x.role === r ? name(i) : null).filter(Boolean);
    const step = by('step'), help = by('help'), km = by('km'), pin = by('pin');
    let txt = '';
    if (SYSTEMS[this.sys].man) txt = 'Manndeckung: Jeder bleibt an seinem Gegenspieler, torseitig.';
    else {
      const parts = [];
      if (step.length && holder) parts.push(`${step.join(', ')} tritt gegen ${holder} heraus`);
      if (help.length) parts.push(`${help.join(' und ')} ${help.length > 1 ? 'sichern' : 'sichert'} die Lücke`);
      if (km.length) parts.push(`${km.join(', ')} ${km.length > 1 ? 'decken' : 'deckt'} den Kreis`);
      if (pin.length) parts.push(`${pin.join(', ')} gesperrt`);
      txt = parts.length ? parts.join(' · ') : 'Die Abwehr verschiebt sich zur Ballseite.';
    }
    if (txt !== this.lastCoach) { this.lastCoach = txt; this.app.setCoach('Abwehr ' + SYSTEMS[this.sys].name, txt); }
  }

  onCatch(i, prev, t) {
    const sim = this.sim, id = sim.ents[i].id;
    if (sim.ents[i].team !== 'A') return;
    if (prev >= 0 && sim.ents[prev].team === 'A' && !sim.ents[prev].gk) {
      const pid = sim.ents[prev].id; const base = BASE_POS[pid];
      if (base) sim.move(pid, [base], t + 0.15, 1.2);
    }
    if (this.push && id !== 'KM') {
      const s = sim.st[i];
      const dir = [GOAL.x - s.x, -s.z * 0.55]; const L = Math.hypot(...dir) || 1;
      const len = ['LA', 'RA'].includes(id) ? 0.9 : 2.0;
      let p = [s.x + dir[0] / L * len, s.z + dir[1] / L * len];
      if (!['LA', 'RA'].includes(id) && goalDist(p[0], p[1]) < 7.4) p = keepOutOfZone(p, 7.4);
      sim.move(id, [p], t + 0.05, 0.9);
    }
    // Kreisläufer orientiert sich zur Ballseite
    const km = sim.tl.idx.KM;
    if (km != null && km !== i) {
      const z = clamp(sim.st[i].z * 0.4, -4.2, 4.2);
      sim.move('KM', [keepOutOfZone([13.8, z], 6.25)], t + 0.2, 1.0);
    }
  }

  onTap(x, y) {
    const sim = this.sim, st = this.app.stage;
    if (sim.result) return;
    const i = st.pickPlayer(x, y, (e) => e.team === 'A' && !e.gk);
    if (i >= 0) {
      if (i === sim.holder) { this.app.toast('Hat schon den Ball – tippe auf einen Mitspieler oder aufs Feld', 1800); return; }
      if (sim.holder < 0 || sim.flight || sim.windup) { this.app.toast('Ball ist unterwegs …', 1000); return; }
      this.auto = false; this.syncBtns();
      sim.pass(sim.ents[i].id, sim.t + 1e-6);
      return;
    }
    const f = st.pickFloor(x, y);
    if (f && sim.holder >= 0 && sim.ents[sim.holder].team === 'A') {
      const s = sim.st[sim.holder]; const id = sim.ents[sim.holder].id;
      const p = keepOutOfZone([clamp(f[0], -2, 19.5), clamp(f[1], -9.8, 9.8)], 6.3);
      const d = Math.hypot(p[0] - s.x, p[1] - s.z);
      sim.move(id, [p], sim.t + 1e-6, Math.max(0.5, d / 4.2));
      this.app.stage.ring(p[0], p[1], 0xffffff, 0.4, 0.06);
      setTimeout(() => this.app.stage.clearMarks(), 900);
    }
  }

  shoot() {
    const sim = this.sim;
    if (sim.holder < 0 || sim.flight || sim.result) return;
    this.auto = false; this.syncBtns();
    sim.shot(sim.t + 1e-6, {});
  }

  autoPlay(dt) {
    const sim = this.sim;
    if (sim.holder < 0 || sim.flight || sim.windup) return;
    this.autoT -= dt; if (this.autoT > 0) return;
    this.autoT = 1.25;
    const id = sim.ents[sim.holder].id;
    // Wurf, wenn freie Bahn und nah genug
    const q = this.quality(sim.holder);
    if ((this.autoPasses >= 3 && q > 0.62) || this.autoPasses >= 9) { sim.shot(sim.t + 1e-6, {}); this.auto = false; this.syncBtns(); return; }
    let k = CHAIN.indexOf(id); if (k < 0) k = 2;
    if (this.dir == null) this.dir = Math.random() < 0.5 ? -1 : 1;
    if (k + this.dir < 0 || k + this.dir >= CHAIN.length) this.dir *= -1;
    let to = CHAIN[k + this.dir];
    if (sim.tl.idx.KM != null && ['RL', 'RM', 'RR'].includes(id) && Math.random() < 0.15) to = 'KM';
    if (sim.tl.idx[to] == null) { this.dir *= -1; return; }
    sim.pass(to, sim.t + 1e-6); this.autoPasses++;
  }

  /** Wurfqualität ohne Seiteneffekt (für automatisches Spiel) */
  quality(i) {
    const sim = this.sim, s = sim.st[i];
    const gx = GOAL.x - s.x, gz = -s.z * 0.8, gl = Math.hypot(gx, gz) || 1;
    let block = 9;
    for (const d of sim.def) { const D = sim.st[d]; const dx = D.x - s.x, dz = D.z - s.z, dl = Math.hypot(dx, dz); if ((dx * gx + dz * gz) / (dl * gl) > 0.8) block = Math.min(block, dl); }
    const dist = goalDist(s.x, s.z);
    return 0.25 + clamp((block - 0.9) / 2.2, 0, 1) * 0.45 + clamp((11 - dist) / 5, 0, 1) * 0.3;
  }
}
