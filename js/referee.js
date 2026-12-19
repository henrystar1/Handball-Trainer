// Schiri-Simulator (frei laufen, WASD/Maus oder Joystick) und Regel-Quiz (feste Kamera).
// Jede Situation enthält höchstens einen Regelverstoß; der Nutzer pfeift die passende Entscheidung.
import * as THREE from 'three';
import { Sim } from './sim.js';
import { BASE_POS, GOAL, clamp, pointAtDist } from './config.js';
import { $, toast } from './app.js';
import { saveSettings } from './storage.js';

const CALLS = [
  { id: 'weiter', label: '▶ Weiterspielen', short: 'Weiter' },
  { id: 'tor', label: '⚽ Tor', short: 'Tor' },
  { id: 'freiwurf', label: '✋ Foul → Freiwurf', short: 'Freiwurf' },
  { id: '7m', label: '7 m', short: '7 m' },
  { id: 'stuermer', label: '⛔ Stürmerfoul', short: 'Stürmerfoul' },
  { id: 'schritte', label: '👣 Schritte', short: 'Schritte' },
  { id: 'fuss', label: '🦶 Fuß', short: 'Fuß' },
  { id: 'kreis', label: '⭕ Kreis (Angreifer)', short: 'Kreis' },
];
const WHY = {
  weiter: 'Kein Regelverstoß – der Torwart hat gehalten, das Spiel läuft weiter. Nicht pfeifen!',
  tor: 'Der Ball war mit vollem Umfang hinter der Torlinie, ohne dass vorher etwas Regelwidriges passiert ist. Tor – danach Anwurf für die andere Mannschaft.',
  freiwurf: 'Der Abwehrspieler hat den Angreifer festgehalten bzw. geklammert. Das ist ein Foul – aber ohne klare Torchance, also Freiwurf für den Angriff.',
  '7m': 'Eine klare Torchance wurde regelwidrig verhindert (Foul in der Wurfbewegung nah am Tor bzw. Abwehrspieler im Torraum). Dafür gibt es einen 7-m-Wurf.',
  stuermer: 'Der Angreifer ist mit dem Ball in einen Abwehrspieler gelaufen, der schon richtig stand. Das ist ein Stürmerfoul – Freiwurf für die Abwehr.',
  schritte: 'Mit dem Ball in der Hand sind höchstens drei Schritte erlaubt. Der Spieler ist weitergelaufen, ohne zu prellen – Schrittfehler, Ball für die Abwehr.',
  fuss: 'Ein Feldspieler darf den Ball nicht mit Fuß oder Unterschenkel spielen. Der Pass ist am Fuß des Abwehrspielers abgeprallt – Freiwurf für den Angriff.',
  kreis: 'Der Angreifer hat mit dem Ball den Torraum betreten, ohne vorher abzuspringen. Das ist nicht erlaubt – Ball für die Abwehr.',
};
const DEF7 = 'Der Abwehrspieler hat den Torraum betreten, um den Angreifer zu stoppen. Dadurch wurde eine klare Torchance verhindert – 7 m!';

// ------------------------------------------------------------------ Situationen
const SCEN = [
  { id: 'schritte', truth: 'schritte', build(sim, t) { sim.pass('RL', t); sim.add({ type: 'noDribble', by: 'RL', t }); sim.move('RL', [[10.2, -1.0], [9.8, 2.6]], t + 0.55, 1.55); sim.add({ type: 'event', kind: 'schritte', t: t + 1.45 }); sim.pass('RR', t + 2.4); sim.add({ type: 'end', t: t + 4.2 }); } },
  { id: 'fuss', truth: 'fuss', build(sim, t) { sim.pass('RL', t); sim.add({ type: 'pass', to: 'LA', t: t + 1.0, foot: true }); } },
  { id: 'kreis', truth: 'kreis', build(sim, t) { sim.pass('RL', t); sim.pass('LA', t + 1.0); sim.add({ type: 'enterZone', by: 'LA', to: [16.4, -5.4], t: t + 1.9, dur: 1.0 }); sim.shot(t + 3.1, { shotType: 'stand' }); } },
  { id: 'def7', truth: '7m', build(sim, t) { sim.move('RM', [[11.4, 0.2]], t, 0.9); sim.move('RM', [[13.2, -0.4]], t + 0.9, 0.7); sim.add({ type: 'defZone', near: [13.8, -1.4], to: [15.1, -0.5], t: t + 0.95 }); sim.add({ type: 'end', t: t + 3.2 }); } },
  { id: 'stuermer', truth: 'stuermer', build(sim, t) { sim.pass('RL', t); sim.add({ type: 'charge', by: 'RL', near: [12.6, -3.6], to: [14.2, -3.3], t: t + 1.2, dur: 0.9 }); sim.add({ type: 'end', t: t + 3.6 }); } },
  { id: 'foulFW', truth: 'freiwurf', build(sim, t) { sim.pass('RR', t); sim.move('RR', [[11.6, 4.2]], t + 0.7, 0.8); sim.add({ type: 'foul', t: t + 1.4, forceFree: true }); } },
  { id: 'foul7', truth: '7m', build(sim, t) { sim.pass('RL', t); sim.move('RL', [[12.0, -3.2], [13.4, -2.2]], t + 0.6, 1.1); sim.add({ type: 'foul', t: t + 1.6, force7m: true }); } },
  { id: 'tor', truth: 'tor', build(sim, t) { sim.pass('RR', t); sim.move('RR', [[11.0, 4.0]], t + 0.6, 0.9); sim.shot(t + 1.4, { result: 'goal' }); } },
  { id: 'gehalten', truth: 'weiter', build(sim, t) { sim.pass('RL', t); sim.move('RL', [[10.8, -4.4]], t + 0.6, 0.9); sim.shot(t + 1.45, { result: 'save' }); } },
  { id: 'tor2', truth: 'tor', build(sim, t) { sim.pass('RL', t); sim.pass('LA', t + 1.0); sim.move('LA', [[17.6, -7.4], [16.6, -6.4]], t + 1.6, 0.8); sim.shot(t + 2.3, { result: 'goal' }); } },
];

// Tempo-Stufen: Spielgeschwindigkeit und Bedenkzeit nach der Szene (Sekunden)
const LEVELS = [
  { name: 'Leicht', speed: 0.55, win: 12 },
  { name: 'Mittel', speed: 0.75, win: 7 },
  { name: 'Profi', speed: 1, win: 3.5 },
];

export class Referee {
  constructor(app, opts = {}) { this.app = app; this.quiz = !!opts.quiz; this.n = 0; this.right = 0; this.keys = {}; }

  open() {
    const a = this.app;
    $('stage-title').textContent = this.quiz ? 'Regel-Quiz' : 'Schiri-Simulator';
    $('stage-sub').textContent = this.quiz ? 'Situation ansehen, dann entscheiden' : (matchMedia('(pointer: coarse)').matches ? 'Links: Joystick zum Laufen · Rechts wischen: umsehen' : 'WASD/Pfeiltasten laufen · Maus ziehen: umsehen · Shift: sprinten');
    $('sys-btn').hidden = true; $('more-btn').hidden = true; $('ref-bar').hidden = false;
    const touch = matchMedia('(pointer: coarse)').matches;
    $('ref-calls').innerHTML = CALLS.map((c, i) => `<button class="btn" data-call="${c.id}">${touch ? '' : `<kbd>${i + 1}</kbd> `}${c.label}</button>`).join('')
      + `<button class="btn ghost" id="ref-level"></button>`;
    $('ref-calls').onclick = (e) => {
      if (e.target.closest('#ref-level')) { this.app.settings.refLevel = ((this.app.settings.refLevel ?? 0) + 1) % LEVELS.length; saveSettings(); this.showLevel(); return; }
      const b = e.target.closest('[data-call]'); if (b && !b.disabled) this.call(b.dataset.call);
    };
    this.showLevel();
    this.numKeys = (e) => { const n = +e.key; if (n >= 1 && n <= CALLS.length) { const b = $('ref-calls').querySelector(`[data-call="${CALLS[n - 1].id}"]`); if (b && !b.disabled) this.call(CALLS[n - 1].id); } else if (e.key === 'Enter' && !$('q-next').hidden && !$('question').hidden) $('q-next').click(); };
    addEventListener('keydown', this.numKeys);
    $('ref-stick').hidden = this.quiz || !matchMedia('(pointer: coarse)').matches;
    a.stage.overlay.setVisible(false); this.noPaths = true;
    if (!this.quiz) {
      this.ref = { x: 4, z: 5.5, yaw: Math.PI / 2 - 0.25, pitch: -0.12 };
      a.stage.rig.setMode('manual');
      a.stage.rig.onManualDrag = (dx, dy) => { this.ref.yaw -= dx * 0.005; this.ref.pitch = clamp(this.ref.pitch - dy * 0.004, -0.8, 0.5); };
      this.kd = (e) => { if (e.target.tagName === 'INPUT') return; this.keys[e.code] = true; if (/^(Arrow|Key[WASD])/.test(e.code)) e.preventDefault(); };
      this.ku = (e) => { this.keys[e.code] = false; };
      addEventListener('keydown', this.kd); addEventListener('keyup', this.ku);
      this.bindStick();
    } else { a.stage.rig.setMode('tribune'); }
    a.stage.rig.snap = true;
    this.next();
  }
  close() {
    $('ref-bar').hidden = true; $('ref-stick').hidden = true; $('question').hidden = true;
    removeEventListener('keydown', this.kd); removeEventListener('keyup', this.ku); removeEventListener('keydown', this.numKeys);
    this.app.stage.rig.onManualDrag = null;
    if (this.app.stage.rig.mode === 'manual') this.app.stage.rig.setMode(this.app.settings.cam);
  }
  chooseSystem() {}
  get level() { return LEVELS[this.app.settings.refLevel ?? 0] || LEVELS[0]; }
  showLevel() { const b = $('ref-level'); if (b) b.textContent = `⏱ Tempo: ${this.level.name}`; }
  setCalls(on, weiter = on) { for (const b of $('ref-calls').querySelectorAll('[data-call]')) b.disabled = b.dataset.call === 'weiter' ? !weiter : !on; }

  bindStick() {
    const el = $('ref-stick'), knob = el.firstElementChild;
    this.stick = { x: 0, y: 0 };
    let id = null, cx = 0, cy = 0;
    el.onpointerdown = (e) => { id = e.pointerId; el.setPointerCapture(id); const r = el.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e); };
    const move = (e) => { if (e.pointerId !== id) return; let dx = e.clientX - cx, dy = e.clientY - cy; const L = Math.hypot(dx, dy), m = 48; if (L > m) { dx *= m / L; dy *= m / L; } this.stick.x = dx / m; this.stick.y = dy / m; knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
    el.onpointermove = move;
    el.onpointerup = el.onpointercancel = () => { id = null; this.stick.x = this.stick.y = 0; knob.style.transform = 'translate(-50%, -50%)'; };
  }

  // ------------------------------------------------------------------ Ablauf
  next() {
    const a = this.app, r = Math.random;
    // ausgeglichen: nicht zweimal dieselbe Situation
    let sc; do { sc = SCEN[Math.floor(r() * SCEN.length)]; } while (sc === this.sc && SCEN.length > 1);
    this.sc = sc;
    const sim = this.sim = new Sim({ sys: '6:0', att: { ...BASE_POS }, ball: 'RM', seed: (r() * 1e6) | 1, reaction: 0.3, noRefs: false });
    sim.demo = false;
    sc.build(sim, 0.9);
    // Feld-Schiri ist der Nutzer: Figur SR1 ausblenden (im Simulator)
    sim.runUntil(0.05);
    a.stage.setTimeline(sim.tl, a.kits, {}); a.syncToggles(); a.stage.overlay.setVisible(false);
    if (!this.quiz) { const P = a.stage.people[sim.tl.idx.SR1]; if (P) P.human.root.visible = false; this.hideRef = sim.tl.idx.SR1; }
    this.called = null; this.done = false; this.paused = false; this.freeze = null;
    $('question').hidden = true;
    this.setCalls(!this.quiz, false);
    a.setCoach(`Situation ${this.n + 1}`, this.quiz ? 'Schau genau hin. Am Ende entscheidest du.' : 'Lauf mit und beobachte. Du kannst sofort pfeifen – oder nach der Szene in Ruhe entscheiden, das Spiel hält dann an.');
    if (this.quiz) { a.stage.rig.setMode(r() < 0.5 ? 'tribune' : 'stand'); a.stage.rig.snap = true; }
  }

  update(dt) {
    const a = this.app, sim = this.sim;
    if (this.rep) { // Wiederholung in Zeitlupe
      this.rep.t += dt * 0.4; a.stage.update(Math.min(this.rep.t, this.rep.t1));
      if (this.rep.t >= this.rep.t1 + 0.6) { a.stage.rig.setMode(this.rep.mode); this.rep = null; }
      if (this.hideRef != null && a.stage.people[this.hideRef]) a.stage.people[this.hideRef].human.root.visible = false;
      return;
    }
    if (!this.paused) sim.runUntil(sim.t + dt * this.level.speed);
    a.stage.update(Math.max(0, sim.t - 1 / 60));
    if (this.hideRef != null && a.stage.people[this.hideRef]) a.stage.people[this.hideRef].human.root.visible = false;
    if (!this.quiz) this.moveRef(dt);
    const ev = sim.tl.events[0];
    // Regel-Quiz: kurz nach dem Ereignis (oder am Ende) anhalten und fragen
    if (this.quiz && !this.paused && (ev && sim.t > ev.t + 0.9 || sim.done)) { this.paused = true; this.setCalls(true); a.setCoach('Deine Entscheidung', 'Was pfeifst du? Wähle unten.'); }
    // Simulator: kurz nach der Szene hält das Spiel an – Bedenkzeit je nach Tempo-Stufe
    if (!this.quiz && !this.called && !this.done) {
      if (!this.freeze && (sim.done || (ev && sim.t > ev.t + 0.8))) {
        this.freeze = { left: this.level.win }; this.paused = true; this.setCalls(true);
      }
      if (this.freeze) {
        this.freeze.left -= dt;
        a.setCoach('⏸ Pfeif jetzt!', `Was hast du gesehen? Noch ${Math.max(0, Math.ceil(this.freeze.left))} s – wenn alles regelgerecht war: „Weiterspielen“.`);
        if (this.freeze.left <= 0) this.evaluate(null);
      }
    }
  }

  moveRef(dt) {
    const k = this.keys, R = this.ref, st = this.stick || { x: 0, y: 0 };
    let f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - st.y;
    let s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + st.x;
    if (k.KeyQ) R.yaw += dt * 1.8; if (k.KeyE) R.yaw -= dt * 1.8;
    const L = Math.hypot(f, s); if (L > 1) { f /= L; s /= L; }
    const sp = (k.ShiftLeft || k.ShiftRight || L > 0.95 && st.x * st.x + st.y * st.y > 0.9 ? 6.2 : 3.4);
    const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw), rx = -Math.cos(R.yaw), rz = Math.sin(R.yaw);
    R.x = clamp(R.x + (fx * f + rx * s) * sp * dt, -21.5, 21.5); R.z = clamp(R.z + (fz * f + rz * s) * sp * dt, -11.6, 11.6);
    const bob = L > 0.1 ? Math.sin(performance.now() / 1000 * sp * 2.6) * 0.025 : 0;
    const rig = this.app.stage.rig;
    rig.manual = rig.manual || { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
    rig.manual.pos.set(R.x, 1.72 + bob, R.z);
    rig.manual.tgt.set(R.x + Math.sin(R.yaw) * Math.cos(R.pitch) * 5, 1.72 + Math.sin(R.pitch) * 5, R.z + Math.cos(R.yaw) * Math.cos(R.pitch) * 5);
  }

  call(id) {
    if (this.done || this.called) return;
    this.called = { id, t: this.sim.t };
    this.paused = true;
    toast('📣 Pfiff: ' + CALLS.find(c => c.id === id).short, 1300);
    this.evaluate(this.called);
  }

  evaluate(c) {
    this.done = true; this.paused = true; this.n++;
    const sim = this.sim, truth = this.sc.truth, ev = sim.tl.events.find(e => ['schritte', 'fuss', 'kreis', '7m', 'stuermer', 'freiwurf', 'tor'].includes(e.kind));
    let ok, head, text;
    const why = this.sc.id === 'def7' ? DEF7 : WHY[truth];
    const callName = (id) => CALLS.find(x => x.id === id).short;
    if (!c) {
      ok = false;
      head = `Zeit abgelaufen! Richtig wäre: ${callName(truth)}`;
      text = why;
    } else if (c.id === 'weiter') {
      ok = truth === 'weiter'; head = ok ? 'Richtig!' : `Falsch – richtig wäre: ${callName(truth)}`; text = why;
    } else if (ev && c.t < ev.t - 0.6 && !this.quiz) {
      ok = false; head = 'Zu früh gepfiffen!'; text = `In diesem Moment war noch nichts passiert. ${why}`;
    } else {
      ok = c.id === truth;
      head = ok ? 'Richtig gepfiffen!' : `Falsch – du hast „${callName(c.id)}“ gepfiffen, richtig wäre: ${callName(truth)}`;
      text = ok ? why : why;
    }
    // Stellungsspiel
    let pos = '';
    if (!this.quiz && ev) {
      const d = Math.hypot(this.ref.x - ev.pos[0], this.ref.z - ev.pos[1]);
      pos = d > 15 ? `<br><b>Stellung:</b> Du warst ${d.toFixed(0)} m entfernt – geh näher ran, seitlich hinter den Angriff.` : d < 3 ? '<br><b>Stellung:</b> Sehr nah dran – pass auf, dass du nicht im Weg stehst.' : `<br><b>Stellung:</b> Gut – ${d.toFixed(0)} m entfernt.`;
    }
    if (ok) this.right++;
    const a = this.app;
    $('question').hidden = false;
    $('q-progress').textContent = `Situation ${this.n}`; $('q-score').textContent = `${this.right} / ${this.n} richtig`;
    $('q-text').textContent = head;
    $('q-options').innerHTML = `<button class="opt" data-r="replay">🔁 Nochmal ansehen (Zeitlupe)</button>`;
    $('q-options').onclick = (e) => { if (e.target.closest('[data-r]')) this.replay(); };
    const fb = $('q-feedback'); fb.hidden = false; fb.innerHTML = `<b class="${ok ? 'ok' : 'no'}">${ok ? '✔' : '✘'}</b> ${text}${pos}`;
    $('q-next').hidden = false; $('q-next').textContent = 'Nächste Situation ›'; $('q-next').onclick = () => { this.replaying = false; this.next(); };
    this.setCalls(false);
    a.setCoach(ok ? 'Richtig' : 'Falsch', head);
  }

  /** Wiederholung des Ereignisses aus seitlicher Perspektive in Zeitlupe */
  replay() {
    const sim = this.sim, ev = sim.tl.events[0];
    const te = ev ? ev.t : sim.t;
    this.rep = { t: Math.max(0, te - 2.2), t1: Math.min(sim.t, te + 1.2), mode: this.app.stage.rig.mode };
    this.app.stage.rig.setMode(this.app.stage.rig.mode === 'stand' ? 'tribune' : 'stand'); this.app.stage.rig.snap = true;
  }
  onTap() {}
}
