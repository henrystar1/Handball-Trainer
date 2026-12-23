// Schiedsrichter: ein Modus für alles. Szene auf dem Feld (selbst laufen) oder von der Tribüne ansehen, pfeifen, entscheiden;
// dazwischen kurze Regelfragen. Jede Szene enthält höchstens einen Regelverstoß.
import * as THREE from 'three';
import { Sim } from './sim.js';
import { BASE_POS, clamp } from './config.js';
import { SCEN, WHY } from './szenen.js';
import { $, toast } from './app.js';
import { saveSettings } from './storage.js';
import { whistleSound, unlockSound } from './ton.js';

const CALLS = [
  { id: 'freiwurf', label: 'Freiwurf', hint: 'Foul', short: 'Freiwurf' },
  { id: '7m', label: '7 m', hint: 'klare Torchance', short: '7 m' },
  { id: 'stuermer', label: 'Stürmerfoul', hint: 'Ball zur Abwehr', short: 'Stürmerfoul' },
  { id: 'schritte', label: 'Schritte', hint: 'mehr als drei', short: 'Schritte' },
  { id: 'fuss', label: 'Fuß', hint: 'Ball am Fuß', short: 'Fuß' },
  { id: 'kreis', label: 'Kreis', hint: 'Angreifer drin', short: 'Kreis' },
  { id: 'tor', label: 'Tor', hint: 'regelgerecht', short: 'Tor' },
  { id: 'weiter', label: 'Weiterspielen', hint: 'kein Pfiff', short: 'Weiterspielen' },
];
// Tempo-Stufen: Spielgeschwindigkeit und Bedenkzeit nach der Szene (Sekunden)
const LEVELS = [{ name: 'Leicht', speed: 0.6, win: 15 }, { name: 'Mittel', speed: 0.8, win: 8 }, { name: 'Profi', speed: 1, win: 4 }];

// Regelfragen (kommen nach jeder vierten Szene)
const RULES = [
  { q: 'Wie viele Schritte darf man mit dem Ball in der Hand machen?', o: ['3', '2', '4', '5'], a: 0, why: 'Drei Schritte, dann prellen, passen oder werfen.' },
  { q: 'Wie lange darf man den Ball halten, ohne zu prellen oder zu passen?', o: ['3 Sekunden', '5 Sekunden', '1 Sekunde', 'beliebig lange'], a: 0, why: 'Nach drei Sekunden gibt es Freiwurf für den Gegner.' },
  { q: 'Wer darf den Torraum betreten?', o: ['Nur der Torwart', 'Alle Abwehrspieler', 'Der Kreisläufer', 'Alle, wenn der Ball draußen ist'], a: 0, why: 'Feldspieler dürfen über dem Torraum in der Luft sein, aber nicht darin stehen.' },
  { q: 'Der Außen springt vor dem Torraum ab, wirft in der Luft und landet im Torraum. Tor?', o: ['Ja, das ist erlaubt', 'Nein, Kreis', 'Nein, Schritte', 'Nur vom Kreisläufer'], a: 0, why: 'Entscheidend ist, dass der Ball vor der Landung die Hand verlassen hat.' },
  { q: 'Wann gibt es einen 7-m-Wurf?', o: ['Wenn eine klare Torchance regelwidrig verhindert wird', 'Bei jedem Foul am Kreis', 'Bei drei Freiwürfen nacheinander', 'Wenn der Torwart den Ball hält'], a: 0, why: 'Entscheidend ist die klare Torchance, nicht der Ort des Fouls.' },
  { q: 'Ein Foul passiert innerhalb der Freiwurflinie. Wo wird der Freiwurf ausgeführt?', o: ['An der 9-m-Linie', 'Am Tatort', 'An der 7-m-Linie', 'An der Mittellinie'], a: 0, why: 'Näher als 9 m am Tor darf der Angriff keinen Freiwurf ausführen.' },
  { q: 'Wie viel Abstand muss die Abwehr beim Freiwurf halten?', o: ['3 m', '1 m', '5 m', '9 m'], a: 0, why: 'Drei Meter. Direkt am Torraum darf die Abwehr aber an der 6-m-Linie stehen.' },
  { q: 'Wie lange dauert eine Zeitstrafe?', o: ['2 Minuten', '1 Minute', '5 Minuten', 'bis zum nächsten Tor'], a: 0, why: 'Die Mannschaft spielt zwei Minuten mit einem Spieler weniger.' },
  { q: 'Ein Spieler bekommt seine dritte Zeitstrafe. Was passiert?', o: ['Rote Karte', 'Weitere 2 Minuten', '7 m', 'Nichts'], a: 0, why: 'Drei Zeitstrafen gegen denselben Spieler führen zur Disqualifikation.' },
  { q: 'Wann zählt ein Tor?', o: ['Wenn der Ball ganz hinter der Linie ist', 'Wenn der Ball die Linie berührt', 'Wenn der Ball die Latte trifft', 'Wenn der Torwart im Tor steht'], a: 0, why: 'Der Ball muss die Torlinie mit vollem Umfang überquert haben.' },
  { q: 'Der Abwehrspieler steht schon ruhig da, der Angreifer rennt ihn mit Ball um. Entscheidung?', o: ['Stürmerfoul', 'Freiwurf für den Angriff', '7 m', 'Weiterspielen'], a: 0, why: 'Wer zuerst richtig steht, hat das Recht auf seinen Platz.' },
  { q: 'Darf ein Abwehrspieler den Gegner mit angewinkelten Armen vor dem Körper aufnehmen?', o: ['Ja, von vorn ist das erlaubt', 'Nein, niemals', 'Nur im Torraum', 'Nur der Torwart'], a: 0, why: 'Von vorn begleiten ist erlaubt. Festhalten, stoßen, reißen und Angriffe von hinten oder der Seite sind verboten.' },
  { q: 'Welche Stelle darf den Ball bei einem Feldspieler nicht berühren?', o: ['Unterschenkel und Fuß', 'Knie', 'Oberschenkel', 'Kopf'], a: 0, why: 'Unterhalb des Knies ist verboten, außer der Gegner wirft den Spieler an und es bringt keinen Vorteil.' },
  { q: 'Wo muss der Werfer beim 7-m stehen?', o: ['Hinter der 7-m-Linie', 'Auf der 6-m-Linie', 'Hinter der 9-m-Linie', 'Beliebig'], a: 0, why: 'Er darf die Linie vor dem Abwurf weder berühren noch überschreiten.' },
];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const TRUTHS = ['schritte', 'fuss', 'kreis', '7m', 'stuermer', 'freiwurf', 'tor'];

export class Referee {
  constructor(app, opts = {}) { this.app = app; this.view = opts.view || app.settings.refView || 'feld'; this.n = 0; this.right = 0; this.streak = 0; this.keys = {}; }
  get field() { return this.view === 'feld'; }
  get level() { return LEVELS[this.app.settings.refLevel ?? 0] || LEVELS[0]; }

  open() {
    const a = this.app; document.body.classList.add('refmode');
    this.touch = matchMedia('(pointer: coarse)').matches;
    $('stage-title').textContent = 'Schiedsrichter'; $('sys-btn').hidden = true; $('more-btn').hidden = true; $('ref-ui').hidden = false;
    this.ownView = true;
    $('ref-view').onclick = () => { this.view = this.field ? 'tribuene' : 'feld'; a.settings.refView = this.view; saveSettings(); this.applyView(); toast(this.field ? 'Du stehst als Schiri auf dem Feld' : 'Du schaust von der Tribüne zu', 1500); };
    $('ref-level').onclick = () => { a.settings.refLevel = ((a.settings.refLevel ?? 0) + 1) % LEVELS.length; saveSettings(); this.labels(); toast('Tempo: ' + this.level.name, 1200); };
    $('ref-whistle').onclick = () => this.whistle();
    $('ref-calls').innerHTML = CALLS.map((c, i) => `<button class="call c-${c.id}" data-call="${c.id}">${this.touch ? '' : `<kbd>${i + 1}</kbd>`}<b>${c.label}</b><small>${c.hint}</small></button>`).join('');
    $('ref-calls').onclick = (e) => { const b = e.target.closest('[data-call]'); if (b) this.call(b.dataset.call); };
    this.kd = (e) => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName) || !$('sheet').hidden) return; this.keys[e.code] = true;
      if (/^(Arrow|Key[WASD]|Space)/.test(e.code)) e.preventDefault(); if (e.repeat) return;
      const n = +e.key;
      if (this.mc) { const b = $('ref-opts').children[n - 1]; if (b && !this.answered) b.click(); else if ((e.code === 'Enter' || e.code === 'Space') && this.answered) this.next(); return; }
      if (e.code === 'Space' || e.code === 'Enter') { if (this.done) this.next(); else if (!this.choosing) this.whistle(); }
      else if (n >= 1 && n <= CALLS.length && !this.done) { if (!this.choosing) this.whistle(); this.call(CALLS[n - 1].id); }
      else if (e.code === 'KeyR' && this.done) this.replay();
    };
    this.ku = (e) => { this.keys[e.code] = false; }; this.blur = () => { this.keys = {}; };
    addEventListener('keydown', this.kd); addEventListener('keyup', this.ku); addEventListener('blur', this.blur);
    this.ref = { x: 6.5, z: 4.8, yaw: Math.PI / 2 - 0.2, pitch: -0.10 }; this.lookIdle = 9; this.bindPad(); this.labels(); this.next();
    if (!a.settings.refTip) { a.settings.refTip = 1; saveSettings(); toast(this.touch ? 'Linker Daumen: laufen · rechter Daumen: umsehen · Pfeife: anhalten und entscheiden' : 'WASD laufen · Maus ziehen (oder Klick ins Bild) umsehen · Leertaste pfeifen · 1–8 entscheiden', 5200); }
  }
  close() {
    document.body.classList.remove('refmode'); $('ref-ui').hidden = true; if (document.pointerLockElement) document.exitPointerLock();
    removeEventListener('keydown', this.kd); removeEventListener('keyup', this.ku); removeEventListener('blur', this.blur); document.removeEventListener('mousemove', this.mm);
    this.app.stage.hiddenIdx = -1; this.app.stage.clearMarks(); this.app.stage.rig.setMode(this.app.settings.cam); this.app.stage.rig.snap = true;
  }
  chooseSystem() {}
  labels() { $('ref-view').textContent = this.field ? 'Auf dem Feld' : 'Von der Tribüne'; $('ref-level').textContent = 'Tempo: ' + this.level.name; $('ref-score').textContent = this.n ? `${this.right} von ${this.n}` + (innerWidth < 620 ? '' : ' richtig') : 'Los geht’s'; $('ref-streak').textContent = this.streak > 1 ? `${this.streak} in Folge` : ''; }

  // ------------------------------------------------------------------ Steuerung
  /** Touch: Joystick erscheint unter dem linken Daumen, rechts wischen dreht den Blick. PC: ziehen oder Maus einfangen. */
  bindPad() {
    const el = $('ref-pad'), base = $('ref-stick'), knob = base.firstElementChild; this.stick = { x: 0, y: 0 }; let walk = null, look = null, cx = 0, cy = 0, lx = 0, ly = 0, moved = 0; const R = 56;
    const turn = (dx, dy, k) => { this.ref.yaw -= dx * k; this.ref.pitch = clamp(this.ref.pitch - dy * k * 0.8, -0.7, 0.45); this.lookIdle = 0; };
    const place = (dx, dy) => { knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
    el.onpointerdown = (e) => {
      if (!this.field || this.rep) return; try { el.setPointerCapture(e.pointerId); } catch {}
      if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && walk == null) { walk = e.pointerId; cx = clamp(e.clientX, R + 12, innerWidth); cy = clamp(e.clientY, R + 12, innerHeight - R - 12); base.style.left = cx + 'px'; base.style.top = cy + 'px'; base.classList.add('on'); place(0, 0); }
      else if (look == null) { look = e.pointerId; lx = e.clientX; ly = e.clientY; moved = 0; }
    };
    el.onpointermove = (e) => {
      if (e.pointerId === walk) { let dx = e.clientX - cx, dy = e.clientY - cy; const L = Math.hypot(dx, dy); if (L > R) { dx *= R / L; dy *= R / L; } const m = Math.hypot(dx, dy) / R, g = m < 0.12 ? 0 : (m - 0.12) / 0.88; this.stick.x = dx / R * (m ? g / m : 0); this.stick.y = dy / R * (m ? g / m : 0); place(dx, dy); }
      else if (e.pointerId === look) { const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy); turn(dx, dy, e.pointerType === 'mouse' ? 0.0042 : 0.0062); }
    };
    const up = (e) => {
      if (e.pointerId === walk) { walk = null; this.stick.x = this.stick.y = 0; base.classList.remove('on'); }
      if (e.pointerId === look) { look = null; if (e.pointerType === 'mouse' && moved < 5 && !this.choosing && !this.done && !this.mc) el.requestPointerLock?.()?.catch?.(() => {}); }
    };
    el.onpointerup = el.onpointercancel = up;
    this.mm = (e) => { if (document.pointerLockElement === el) turn(e.movementX, e.movementY, 0.0024); }; document.addEventListener('mousemove', this.mm);
  }
  free() { if (document.pointerLockElement) document.exitPointerLock(); }
  moveRef(dt) {
    const k = this.keys, R = this.ref, st = this.stick, still = this.paused; this.lookIdle += dt;
    let f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - st.y, s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + st.x;
    if (k.KeyQ) { R.yaw += dt * 2; this.lookIdle = 0; } if (k.KeyE) { R.yaw -= dt * 2; this.lookIdle = 0; }
    const L = Math.hypot(f, s); if (L > 1) { f /= L; s /= L; }
    // Blickhilfe: wer gerade nicht selbst schaut, behält den Ball automatisch im Bild
    const b = this.app.stage.ballW; if (b && this.lookIdle > 0.9 && !document.pointerLockElement) { const want = Math.atan2(b[0] - R.x, b[2] - R.z), D = Math.hypot(b[0] - R.x, b[2] - R.z); let d = want - R.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const g = 1 - Math.exp(-dt * 2.4 * Math.min(1, this.lookIdle - 0.9)); if (Math.abs(d) > 0.10) R.yaw += (d - Math.sign(d) * 0.10) * g; R.pitch += (clamp(-0.55 / Math.max(2, D), -0.25, 0) - 0.03 - R.pitch) * g; }
    const sp = (k.ShiftLeft || k.ShiftRight || Math.hypot(st.x, st.y) > 0.92 ? 6.4 : 3.8), fx = Math.sin(R.yaw), fz = Math.cos(R.yaw);
    const wx = (fx * f - fz * s) * sp, wz = (fz * f + fx * s) * sp, a = 1 - Math.exp(-dt * 9); R.vx = (R.vx || 0) + (wx - (R.vx || 0)) * a; R.vz = (R.vz || 0) + (wz - (R.vz || 0)) * a;
    if (!still) { R.x += R.vx * dt; R.z += R.vz * dt; // nicht durch Spieler laufen
      this.app.stage.people.forEach((P, i) => { if (i === this.hideRef || !P.world) return; const dx = R.x - P.world.x, dz = R.z - P.world.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 0.01) { R.x += dx / d * (0.75 - d); R.z += dz / d * (0.75 - d); } }); }
    R.x = clamp(R.x, -22, 22); R.z = clamp(R.z, -11.2, 10.4); const v = Math.hypot(R.vx, R.vz); R.ph = (R.ph || 0) + dt * (2.2 + v * 0.9) * (v > 0.3 ? 1 : 0);
    const bob = Math.sin(R.ph * 5) * 0.018 * Math.min(1, v / 3), rig = this.app.stage.rig; rig.manual = rig.manual || { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
    rig.manual.pos.set(R.x, 1.74 + bob, R.z); rig.manual.tgt.set(R.x + fx * Math.cos(R.pitch) * 5, 1.74 + bob + Math.sin(R.pitch) * 5, R.z + fz * Math.cos(R.pitch) * 5);
  }
  applyView() {
    const st = this.app.stage; st.rig.setMode(this.field ? 'manual' : this.trib || 'tribune'); st.rig.snap = true; if (this.field) this.moveRef(0); $('ref-pad').hidden = !this.field; $('cam-btn').hidden = this.field; this.labels();
  }
  hideSelf() { this.app.stage.hiddenIdx = this.field ? this.hideRef : -1; }

  // ------------------------------------------------------------------ Ablauf
  next() {
    const a = this.app, r = Math.random; this.free(); this.endReplay(); a.stage.clearMarks(); $('ref-result').hidden = true; this.choose(false);
    if (this.n && this.n % 4 === 0 && this.askedAt !== this.n) { this.askedAt = this.n; this.rule(); return; }
    if (!this.deck?.length) { this.deck = shuffle(SCEN.slice()); if (this.deck[0] === this.sc) this.deck.push(this.deck.shift()); }
    const sc = this.sc = (this.force && SCEN.find(x => x.key === this.force)) || this.deck.shift();
    const sim = this.sim = new Sim({ sys: '6:0', att: { ...BASE_POS }, ball: 'RM', seed: (r() * 1e6) | 1, reaction: 0.3 }); sim.demo = false; sim.calm = true;
    sc.build(sim, 0.9); sim.runUntil(0.05);
    this.hideRef = sim.tl.idx.SR1; a.stage.setTimeline(sim.tl, a.kits, {}); a.stage.setLabels(false); a.stage.showRoles = false; a.stage.overlay.setVisible(false); a.setCoach('', '');
    this.called = null; this.done = false; this.paused = false; this.freeze = null; this.mc = false; this.trib = r() < 0.5 ? 'tribune' : 'tv';
    $('ref-whistle').hidden = false; $('ref-msg').hidden = true; this.applyView();
  }
  choose(on) { this.choosing = on; $('ref-calls').hidden = !on; $('ref-whistle').hidden = on || this.done; document.body.classList.toggle('refchoose', on); if (on) this.free(); }
  whistle() { if (this.done || this.choosing || this.mc) return; unlockSound(); whistleSound(); this.called = { t: this.sim.t }; this.paused = true; this.msg('Pfiff! Was entscheidest du?'); this.choose(true); }
  msg(t) { $('ref-msg').hidden = !t; $('ref-msg').textContent = t || ''; }

  update(dt) {
    const a = this.app, sim = this.sim; if (this.mc) { a.stage.update(this.tMc = Math.min((this.tMc || 0) + dt, 1.4)); return; }
    if (this.rep) {
      this.rep.t += dt * 0.38; a.stage.update(Math.min(this.rep.t, this.rep.t1)); if (this.rep.t >= this.rep.t1 + 0.5) { if (this.rep.loops++ < 1) this.rep.t = this.rep.t0; else { this.endReplay(); this.applyView(); } }
      this.hideSelf(); return;
    }
    if (!this.paused) sim.runUntil(sim.t + dt * this.level.speed);
    a.stage.update(Math.max(0, sim.t - 1 / 60)); this.hideSelf(); if (this.field) this.moveRef(dt);
    if (this.done) return;
    // kurz nach der Szene hält das Spiel an: Bedenkzeit je nach Tempo-Stufe
    const ev = sim.tl.events.find(e => TRUTHS.includes(e.kind)), wait = ev?.kind === '7m' ? 1.5 : 0.9;
    if (!this.freeze && !this.choosing && (sim.done || (ev && sim.t > ev.t + wait))) { this.freeze = { left: this.level.win }; this.paused = true; this.choose(true); }
    if (this.freeze) { this.freeze.left -= dt; this.msg(`Deine Entscheidung? ${Math.max(0, Math.ceil(this.freeze.left))} s`); if (this.freeze.left <= 0) this.evaluate(null); }
  }
  call(id) { if (this.done || !this.choosing) return; if (id !== 'weiter' && !this.called) { unlockSound(); whistleSound(); } this.evaluate({ id, t: this.called ? this.called.t : this.sim.t }); }

  evaluate(c) {
    this.done = true; this.paused = true; this.freeze = null; this.n++; this.choose(false); this.msg('');
    const sim = this.sim, truth = this.sc.truth, why = this.sc.why || WHY[truth], nm = (id) => CALLS.find(x => x.id === id).short;
    if (c && !sim.tl.events.some(e => TRUTHS.includes(e.kind)) && !sim.done) { const t = sim.t; sim.runUntil(t + 6); void t; } // Rest der Szene berechnen, damit die Wiederholung alles zeigt
    const ev = this.ev = sim.tl.events.find(e => TRUTHS.includes(e.kind)); let ok = false, head;
    if (!c) head = `Zeit um – richtig: ${nm(truth)}`;
    else if (c.id !== 'weiter' && ev && c.t < ev.t - 0.5) head = 'Zu früh gepfiffen';
    else { ok = c.id === truth; head = ok ? `Richtig: ${nm(truth)}` : `Richtig wäre: ${nm(truth)}`; }
    let pos = ''; if (this.field && ev) { const d = Math.hypot(this.ref.x - ev.pos[0], this.ref.z - ev.pos[1]); pos = `Stellung: ${d.toFixed(0)} m entfernt${d > 13 ? ', geh näher ran' : d < 2.5 ? ', etwas zu nah' : ', gut'}.`; }
    if (ok) { this.right++; this.streak++; } else this.streak = 0; this.labels(); this.result(ok, head, why, pos, true);
    if (ev) this.mark(ev, truth);
  }
  /** kleine Karte am Rand statt Vollbild: Ergebnis in einer Zeile, Begründung darunter */
  result(ok, head, why, pos, replay) {
    const el = $('ref-result'); el.className = 'glass refcard ' + (ok ? 'ok' : 'no'); el.hidden = false; $('ref-head').textContent = head; $('ref-why').textContent = why; $('ref-pos').textContent = pos || ''; $('ref-pos').hidden = !pos; $('ref-opts').innerHTML = '';
    $('ref-replay').hidden = !replay; $('ref-replay').onclick = () => this.replay(); $('ref-next').hidden = false; $('ref-next').onclick = () => this.next();
  }
  mark(ev, truth) { const st = this.app.stage, col = { '7m': 0xff453a, freiwurf: 0xffb020, stuermer: 0xffb020, tor: 0x30d158 }[truth] || 0x3d8bff; if (truth !== 'tor') { st.ring(ev.pos[0], ev.pos[1], col, 0.95, 0.09); if (truth === '7m') st.ring(13, 0, 0xff453a, 0.4, 0.07); } }
  rule() {
    const a = this.app, q = this.pool?.length ? this.pool.pop() : (this.pool = shuffle(RULES.slice())).pop(); this.mc = true; this.answered = false; this.done = true; this.tMc = 0; $('ref-whistle').hidden = true; this.msg('');
    const sim = new Sim({ sys: '6:0', att: { ...BASE_POS }, ball: 'RM' }); sim.runUntil(1.5); this.hideRef = -1; a.stage.setTimeline(sim.tl, a.kits, {}); a.stage.overlay.setVisible(false); a.stage.setLabels(true); a.stage.rig.setMode('tribune'); $('ref-pad').hidden = true;
    const el = $('ref-result'); el.className = 'glass refcard rule'; el.hidden = false; $('ref-head').textContent = q.q; $('ref-why').textContent = ''; $('ref-pos').hidden = true; $('ref-replay').hidden = true; $('ref-next').hidden = true; $('ref-next').onclick = () => this.next();
    const od = shuffle(q.o.map((_, i) => i)); $('ref-opts').innerHTML = od.map((i, k) => `<button class="opt" data-i="${i}">${this.touch ? '' : `<kbd>${k + 1}</kbd> `}${q.o[i]}</button>`).join('');
    $('ref-opts').onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b || this.answered) return; this.answered = true; const ok = +b.dataset.i === q.a; for (const x of $('ref-opts').children) if (+x.dataset.i === q.a) x.classList.add('good'); else if (x === b) x.classList.add('bad'); el.classList.add(ok ? 'ok' : 'no'); this.n++; this.askedAt = this.n; if (ok) { this.right++; this.streak++; } else this.streak = 0; $('ref-why').textContent = (ok ? 'Richtig. ' : '') + q.why; $('ref-next').hidden = false; this.labels(); };
  }

  /** Wiederholung des Ereignisses aus der Nähe in Zeitlupe */
  replay() {
    const sim = this.sim, ev = this.ev, rig = this.app.stage.rig, te = ev ? ev.t : Math.max(0, sim.t - 1.2), h = ev ? ev.pos : [14, 0]; const seven = ev?.kind === '7m';
    this.rep = { t0: Math.max(0, te - (seven ? 1.3 : 2.0)), t1: Math.min(sim.tl.duration, te + (seven ? 1.7 : 1.0)), loops: 0 }; this.rep.t = this.rep.t0; $('ref-pad').hidden = true;
    rig.setMode('free'); Object.assign(rig.orbit, { az: h[1] > 0 ? 2.5 : 0.65, el: 0.20, r: seven ? 5.6 : 7 }); rig.orbit.target.set(Math.min(17.5, h[0] + (seven ? 0.6 : 0)), 1.0, h[1]); rig.snap = true;
  }
  endReplay() { this.rep = null; }
  onTap() {}
}
