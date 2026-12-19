// Spielzug-Editor: 2D-Taktiktafel. Spieler ziehen = Laufweg, Pass/Sperre/Wurf per Werkzeug.
import { compilePlay } from './sim.js';
import { SYSTEMS } from './defense.js';
import { BASE_POS, GOAL, LINE_COLOR, keepOutOfZone, clamp, ROLE_NAMES } from './config.js';
import { app, $, show, toast, openSheet, closeSheet, systemSheet, openPlay, sharePlay } from './app.js';
import * as store from './storage.js';

const ALL = ['LA', 'RL', 'RM', 'RR', 'RA', 'KM', 'KM2'];
const EXTRA_POS = { KM2: [13.8, 2.2] };
let ed = null;

export function openEditor(play) {
  if (!ed) ed = window.__ed = new Editor();
  ed.load(play);
  show('editor');
  requestAnimationFrame(() => ed.resize());
}
app.onShowEditor = () => ed && requestAnimationFrame(() => { ed.resize(); });

class Editor {
  constructor() {
    this.cv = $('board'); this.ctx = this.cv.getContext('2d');
    this.tool = 'move'; this.step = 0; this.sel = null; this.drag = null;
    addEventListener('resize', () => { if (app.screen === 'editor') this.resize(); });
    document.querySelectorAll('.tool[data-tool]').forEach(b => b.onclick = () => this.setTool(b.dataset.tool));
    $('ed-undo').onclick = () => this.undo();
    addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName) && document.getElementById('editor').classList.contains('on')) { e.preventDefault(); this.undo(); } });
    const cv = this.cv;
    cv.addEventListener('pointerdown', (e) => this.down(e));
    cv.addEventListener('pointermove', (e) => this.move(e));
    cv.addEventListener('pointerup', (e) => this.up(e));
    cv.addEventListener('pointercancel', (e) => this.up(e));
    $('ed-back').onclick = () => { if (this.dirty && this.play.steps.length) { this.save(true); } this.dirty = false; show('home'); app.stack = []; };
    $('ed-name').oninput = (e) => { this.play.name = e.target.value; this.dirty = true; };
    $('ed-sys').onclick = () => systemSheet(this.play.sys, (v) => { this.play.sys = v; if (v === '5:0') this.play.setup.defCount = 5; else delete this.play.setup.defCount; this.dirty = true; this.refresh(); }, { allow5: true });
    $('ed-dur').oninput = (e) => { const s = this.cur(); if (!s) return; s.dur = +e.target.value; $('ed-dur-v').textContent = s.dur.toFixed(1) + ' s'; this.dirty = true; this.schedulePreview(); };
    $('ed-text').oninput = (e) => { const s = this.cur(); if (s) s.text = e.target.value; else this.play.intro = e.target.value; this.dirty = true; };
    $('ed-del-step').onclick = () => { this.snap(); this.deleteStep(); this.commit(); };
    $('ed-roster').onclick = () => this.roster();
    $('ed-save').onclick = () => this.save();
    $('ed-play').onclick = () => { if (!this.play.steps.length) { toast('Erst mit ＋ einen Schritt anlegen'); return; } openPlay(JSON.parse(JSON.stringify(this.play)), { cam: 'tribune' }); };
    $('ed-more').onclick = () => this.more();
  }

  load(play) {
    this.play = play ? JSON.parse(JSON.stringify(play)) : {
      id: store.newId(), name: 'Mein Spielzug', custom: true, sys: app.sys || '6:0', desc: '',
      setup: { att: { ...BASE_POS }, ball: 'RM' }, steps: [],
    };
    this.play.custom = true; this.hist = []; $('ed-undo').disabled = true;
    this.step = this.play.steps.length ? 1 : 0; this.sel = null; this.dirty = !play;
    $('ed-name').value = this.play.name;
    this.refresh();
  }
  cur() { return this.step > 0 ? this.play.steps[this.step - 1] : null; }
  setTool(t) { this.tool = t; this.sel = null; document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); this.hint(); this.draw(); }

  hint() {
    const s = this.step;
    const H = {
      move: s === 0 ? 'Startaufstellung: Spieler an ihre Startposition ziehen.' : 'Laufweg zeichnen: Spieler antippen und den Weg mit dem Finger/der Maus nachfahren – auch in Kurven.',
      pass: s === 0 ? 'Tippe auf den Spieler, der am Anfang den Ball hat.' : 'Tippe auf den Spieler, der den Ball bekommen soll.',
      screen: this.sel ? 'Jetzt auf den Abwehrspieler tippen, der gesperrt wird.' : 'Tippe zuerst auf den Spieler, der sperrt.',
      shot: 'Tippe irgendwo: Der Ballbesitzer wirft am Ende dieses Schritts.',
      erase: 'Tippe auf einen Spieler, um seinen Laufweg, Pass oder seine Sperre in diesem Schritt zu löschen.',
    };
    $('ed-hint').textContent = (s === 0 && this.tool !== 'move' && this.tool !== 'pass') ? 'Wähle zuerst einen Schritt (＋ unten).' : H[this.tool];
  }

  // ---------------------------------------------------------------- Zustand berechnen
  posAt(stepIdx) { // Positionen am Anfang von Schritt stepIdx (1-basiert), 0 = Aufstellung
    const pos = {}; for (const [k, v] of Object.entries(this.play.setup.att)) pos[k] = v.slice();
    for (let i = 0; i < stepIdx - 1; i++) {
      const s = this.play.steps[i];
      for (const [id, m] of Object.entries(s.moves || {})) { const p = Array.isArray(m) ? m : m.path; if (pos[id]) pos[id] = p[p.length - 1].slice(); }
    }
    return pos;
  }
  endPos(stepIdx) { return stepIdx === 0 ? this.posAt(0) : this.posAt(stepIdx + 1); }
  holderAt(stepIdx) { let h = this.play.setup.ball; for (let i = 0; i < stepIdx - 1; i++) { const p = this.play.steps[i].pass; if (p) h = [].concat(p).slice(-1)[0].to; } return h; }

  refresh() {
    const p = this.play;
    $('ed-sys').textContent = 'Abwehr ' + (SYSTEMS[p.sys]?.name || p.sys).replace(' (Unterzahl)', '');
    const st = $('ed-steps');
    st.innerHTML = `<button data-s="0" class="${this.step === 0 ? 'on' : ''}">Start</button>` + p.steps.map((s, i) => `<button data-s="${i + 1}" class="${this.step === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('') + '<button class="add" data-s="add">＋ Schritt</button>';
    st.onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'add') this.addStep(); else { this.step = +b.dataset.s; this.sel = null; this.refresh(); } };
    const s = this.cur();
    $('ed-dur').disabled = !s; $('ed-dur').value = s ? s.dur : 1.2; $('ed-dur-v').textContent = s ? s.dur.toFixed(1) + ' s' : '';
    $('ed-text').value = s ? (s.text || '') : (p.intro || '');
    $('ed-text').placeholder = s ? 'Erklärung zu Schritt ' + this.step + ' (optional)' : 'Beschreibung der Aufstellung (optional)';
    $('ed-del-step').disabled = !s;
    this.hint();
    this.schedulePreview(true);
    this.draw();
  }
  addStep() { this.snap(); this.play.steps.push({ dur: 1.2, moves: {}, text: '' }); this.step = this.play.steps.length; this.dirty = true; if (this.tool === 'pass' && this.step === 1) this.setTool('move'); this.refresh(); this.commit(); }
  deleteStep() { if (!this.cur()) return; this.play.steps.splice(this.step - 1, 1); this.step = Math.min(this.step, this.play.steps.length); this.dirty = true; this.refresh(); }

  // Vorschau der Abwehr (Simulation)
  schedulePreview(now) { clearTimeout(this._pt); this._pt = setTimeout(() => this.preview(), now ? 0 : 120); }
  preview() {
    try {
      const play = this.play;
      const sim = compilePlay(play.steps.length ? play : { ...play, steps: [{ dur: 0.5 }] }, play.sys, { demo: true });
      const tl = sim.tl;
      const m = tl.markers.find(x => x.i === Math.max(1, this.step)) || tl.markers[0];
      const t = this.step === 0 ? 0.3 : m.t;
      this.defs = tl.ents.map((e, i) => ({ e, i })).filter(x => x.e.team === 'D').map(x => { const s = tl.sample(x.i, t); return { x: s.x, z: s.z, label: x.e.label, gk: x.e.gk }; });
      this.tl = tl;
    } catch (err) { console.warn(err); this.defs = []; }
    this.draw();
  }

  // ---------------------------------------------------------------- Zeichnen
  resize() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d); this.dpr = d;
    const W = r.width, H = r.height, pad = 16, left = Math.min(90, W * 0.2);
    // Weltausschnitt: x 5..21.2 (16.2 m), z -10.6..10.6 (21.2 m). Ausrichtung mit dem größeren Maßstab wählen.
    const aw = W - left - pad, ah = H - 2 * pad - 24;
    const sP = Math.min(aw / 21.2, ah / 16.2), sL = Math.min(aw / 16.2, ah / 21.2);
    this.portrait = sP >= sL;
    const s = this.S = Math.max(sP, sL);
    if (this.portrait) { this.ox = left + (aw - 21.2 * s) / 2; this.oy = pad + (ah - 16.2 * s) / 2; }
    else { this.ox = left + (aw - 16.2 * s) / 2; this.oy = pad + (ah - 21.2 * s) / 2; }
    this.draw();
  }
  w2s(x, z) { const s = this.S; return this.portrait ? [this.ox + (z + 10.6) * s, this.oy + (21.2 - x) * s] : [this.ox + (x - 5) * s, this.oy + (z + 10.6) * s]; }
  s2w(px, py) { const s = this.S; return this.portrait ? [21.2 - (py - this.oy) / s, (px - this.ox) / s - 10.6] : [(px - this.ox) / s + 5, (py - this.oy) / s - 10.6]; }

  draw() {
    const c = this.ctx, d = this.dpr || 1; if (!this.S) return;
    c.setTransform(d, 0, 0, d, 0, 0);
    const W = this.cv.width / d, H = this.cv.height / d;
    c.fillStyle = '#12161c'; c.fillRect(0, 0, W, H);
    // Boden
    const a = this.w2s(5, -10.6), b = this.w2s(21.2, 10.6);
    c.fillStyle = '#c69a62'; c.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    const line = (pts, dash, col = LINE_COLOR, w = 2) => { c.beginPath(); c.setLineDash(dash || []); c.strokeStyle = col; c.lineWidth = w; pts.forEach((p, i) => { const q = this.w2s(p[0], p[1]); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }); c.stroke(); c.setLineDash([]); };
    // Seitenlinien, Torlinie, Mittellinie (unten)
    line([[5, -10], [20, -10], [20, 10], [5, 10]]);
    for (const [r, dash] of [[6, null], [9, [7, 6]]]) {
      const pts = [];
      for (let k = 0; k <= 24; k++) { const th = Math.PI / 2 * k / 24; pts.push([20 - r * Math.sin(th), -1.5 - r * Math.cos(th)]); }
      for (let k = 24; k >= 0; k--) { const th = Math.PI / 2 * k / 24; pts.push([20 - r * Math.sin(th), 1.5 + r * Math.cos(th)]); }
      line(pts.filter(p => Math.abs(p[1]) <= 10), dash);
    }
    line([[13, -0.5], [13, 0.5]]); line([[16, -0.15], [16, 0.15]]);
    // Tor
    line([[20, -1.5], [20.9, -1.5], [20.9, 1.5], [20, 1.5]], null, '#e8e8e8', 3);
    line([[20, -1.5], [20, 1.5]], null, '#d62828', 5);
    const S = this.S, R = Math.max(14, S * 0.5);
    // Abwehr (Vorschau)
    for (const D of this.defs || []) {
      const [px, py] = this.w2s(D.x, D.z);
      c.globalAlpha = 0.85; c.fillStyle = D.gk ? '#9be22b' : '#e9edf2'; c.beginPath(); c.arc(px, py, R * 0.9, 0, 7); c.fill();
      c.globalAlpha = 1; c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#1b2230'; c.font = `700 ${Math.round(R * 0.72)}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(D.label, px, py + 0.5);
      if (this.tool === 'screen' && this.sel) { c.strokeStyle = '#ffd60a'; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(px, py, R * 1.25, 0, 7); c.stroke(); c.setLineDash([]); }
    }
    const team = app.kits.att.line;
    // frühere Schritte (blass)
    for (let k = 1; k < this.step; k++) this.drawStep(k, 0.25, R);
    // aktueller Schritt
    if (this.step > 0) this.drawStep(this.step, 1, R);
    // Angreifer
    const pos = this.posAt(this.step === 0 ? 0 : this.step), endp = this.endPos(this.step);
    const holder = this.step === 0 ? this.play.setup.ball : this.holderAt(this.step);
    for (const [id, p] of Object.entries(pos)) {
      const e = endp[id];
      if (this.step > 0 && e && Math.hypot(e[0] - p[0], e[1] - p[1]) > 0.05) { // Startposition blass
        const [sx, sy] = this.w2s(p[0], p[1]); c.globalAlpha = 0.35; c.fillStyle = team; c.beginPath(); c.arc(sx, sy, R * 0.85, 0, 7); c.fill(); c.globalAlpha = 1;
      }
      const q = this.step === 0 ? p : e;
      const [px, py] = this.w2s(q[0], q[1]);
      c.fillStyle = team; c.beginPath(); c.arc(px, py, R, 0, 7); c.fill();
      c.strokeStyle = this.sel === id ? '#ffd60a' : 'rgba(0,0,0,.45)'; c.lineWidth = this.sel === id ? 3 : 1.5; c.stroke();
      c.fillStyle = ['#ffffff', '#ffd83a', '#3fe0ec', '#3ddc7c'].includes(team) ? '#111' : '#fff'; c.font = `800 ${Math.round(R * 0.75)}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(id === 'KM2' ? 'K2' : id, px, py + 0.5);
      if (id === holder) { // Ball
        const bp = this.step === 0 ? [px, py] : this.w2s(p[0], p[1]);
        c.fillStyle = '#f4f1e8'; c.beginPath(); c.arc(bp[0] + R * 0.8, bp[1] - R * 0.8, R * 0.42, 0, 7); c.fill(); c.strokeStyle = '#2459b8'; c.lineWidth = 2; c.stroke();
      }
    }
    // Hinweis unten
    c.fillStyle = 'rgba(255,255,255,.45)'; c.font = '12px system-ui'; c.textAlign = 'right'; c.textBaseline = 'bottom';
    c.fillText(this.step === 0 ? 'Startaufstellung' : `Schritt ${this.step} von ${this.play.steps.length}`, W - 10, H - 6);
  }
  drawStep(k, alpha, R) {
    const c = this.ctx, s = this.play.steps[k - 1]; if (!s) return;
    const start = this.posAt(k), team = app.kits.att.line;
    c.globalAlpha = alpha;
    const arrow = (a, b, col, dash, w = 3) => {
      const [x0, y0] = this.w2s(a[0], a[1]), [x1, y1] = this.w2s(b[0], b[1]);
      const L = Math.hypot(x1 - x0, y1 - y0); if (L < 4) return;
      const ux = (x1 - x0) / L, uy = (y1 - y0) / L, e = Math.max(0, L - R * 1.05);
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = w; c.setLineDash(dash || []);
      c.beginPath(); c.moveTo(x0 + ux * R * 0.9, y0 + uy * R * 0.9); c.lineTo(x0 + ux * e, y0 + uy * e); c.stroke(); c.setLineDash([]);
      const hx = x0 + ux * e, hy = y0 + uy * e, h = 10;
      c.beginPath(); c.moveTo(hx + ux * h, hy + uy * h); c.lineTo(hx - uy * h * 0.6, hy + ux * h * 0.6); c.lineTo(hx + uy * h * 0.6, hy - ux * h * 0.6); c.fill();
    };
    for (const [id, m] of Object.entries(s.moves || {})) { const p = Array.isArray(m) ? m : m.path; if (start[id]) this.curve([start[id], ...p], team, R, 4); }
    const end = this.posAt(k + 1);
    const holder = this.holderAt(k);
    if (s.pass) { const to = [].concat(s.pass)[0].to; if (start[holder] && end[to]) arrow(start[holder], end[to], '#ffffff', [7, 6], 2.5); }
    for (const sc of s.screens || []) {
      const p = end[sc.by] || start[sc.by]; if (!p) continue;
      const [x0, y0] = this.w2s(p[0], p[1]), [x1, y1] = this.w2s(sc.on[0], sc.on[1]);
      c.strokeStyle = '#ffd60a'; c.lineWidth = 3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L;
      c.lineWidth = 5; c.beginPath(); c.moveTo(x1 - ux * R - uy * R * 0.9, y1 - uy * R + ux * R * 0.9); c.lineTo(x1 - ux * R + uy * R * 0.9, y1 - uy * R - ux * R * 0.9); c.stroke();
    }
    if (s.shot) { const sh = s.pass ? [].concat(s.pass)[0].to : holder; const p = end[sh]; if (p) arrow(p, [20.2, -p[1] * 0.25], '#ff453a', null, 3); }
    c.globalAlpha = 1;
  }

  /** Laufweg als geglättete Kurve mit Pfeilspitze (wie in der 3D-Ansicht) */
  curve(pts, col, R, w) {
    const c = this.ctx, P = smoothPts(pts).map(p => this.w2s(p[0], p[1]));
    if (P.length < 2) return;
    let tot = 0; for (let i = 1; i < P.length; i++) tot += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (tot < 4) return;
    // Anfang und Ende um den Spielerkreis kürzen
    const cut = (arr, d) => { let acc = 0; for (let i = 1; i < arr.length; i++) { const L = Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]); if (acc + L >= d) { const u = (d - acc) / L; return [[arr[i - 1][0] + (arr[i][0] - arr[i - 1][0]) * u, arr[i - 1][1] + (arr[i][1] - arr[i - 1][1]) * u], ...arr.slice(i)]; } acc += L; } return arr.slice(-1); };
    let Q = cut(P, R * 0.9); Q = cut(Q.slice().reverse(), R * 1.05 + 9).reverse();
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); Q.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke();
    const e = Q[Q.length - 1], f = Q[Math.max(0, Q.length - 3)], L = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1, ux = (e[0] - f[0]) / L, uy = (e[1] - f[1]) / L, h = 11;
    c.beginPath(); c.moveTo(e[0] + ux * h, e[1] + uy * h); c.lineTo(e[0] - uy * h * 0.6, e[1] + ux * h * 0.6); c.lineTo(e[0] + uy * h * 0.6, e[1] - ux * h * 0.6); c.fill();
  }

  // ---------------------------------------------------------------- Eingabe
  hit(px, py) {
    const pos = this.step === 0 ? this.posAt(0) : this.endPos(this.step);
    let best = null, bd = Math.max(22, this.S * 0.75);
    for (const [id, p] of Object.entries(pos)) { const [x, y] = this.w2s(p[0], p[1]); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = id; } }
    return best;
  }
  hitDef(px, py) {
    let best = null, bd = Math.max(26, this.S * 0.9);
    for (const D of this.defs || []) { if (D.gk) continue; const [x, y] = this.w2s(D.x, D.z); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = D; } }
    return best;
  }
  local(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  /** Rückgängig: Zustand vor jeder Änderung merken */
  snap() { this.hist = this.hist || []; this.snapJSON = JSON.stringify(this.play); }
  commit() { if (this.snapJSON && this.snapJSON !== JSON.stringify(this.play)) { this.hist.push(this.snapJSON); if (this.hist.length > 50) this.hist.shift(); } this.snapJSON = null; $('ed-undo').disabled = !this.hist?.length; }
  undo() {
    if (!this.hist?.length) return;
    const id = this.play.id; this.play = JSON.parse(this.hist.pop()); this.play.id = id;
    this.step = Math.min(this.step, this.play.steps.length); this.dirty = true; this.sel = null;
    $('ed-undo').disabled = !this.hist.length; this.refresh(); this.schedulePreview?.();
  }
  down(e) {
    const [px, py] = this.local(e); this.cv.setPointerCapture?.(e.pointerId);
    this.snap();
    const id = this.hit(px, py);
    if (this.tool === 'move') { if (id) { this.drag = { id }; this.sel = id; this.draw(); } return; }
    this.tap = { px, py, id };
  }
  move(e) {
    if (!this.drag) return;
    const [px, py] = this.local(e); let [x, z] = this.s2w(px, py);
    x = clamp(x, 5.3, 21); z = clamp(z, -9.9, 9.9);
    [x, z] = keepOutOfZone([x, z], 6.05);
    const id = this.drag.id;
    if (this.step === 0) this.play.setup.att[id] = [r2(x), r2(z)];
    else {
      // Laufweg so aufzeichnen, wie er gezogen wird (Kurven bleiben erhalten)
      const s = this.cur(); s.moves = s.moves || {};
      const st = this.posAt(this.step)[id];
      const raw = this.drag.raw || (this.drag.raw = [st.slice()]);
      const last = raw[raw.length - 1];
      if (Math.hypot(last[0] - x, last[1] - z) > 0.25) raw.push([x, z]); else raw[raw.length - 1] = raw.length > 1 ? [x, z] : raw[0];
      if (Math.hypot(st[0] - x, st[1] - z) < 0.3 && raw.length < 4) delete s.moves[id];
      else s.moves[id] = simplify(raw, 0.22).slice(1).map(p => [r2(p[0]), r2(p[1])]);
    }
    this.dirty = true; this.draw();
  }
  up(e) {
    try { this.up2(e); } finally { this.commit(); }
  }
  up2(e) {
    if (this.drag) { this.drag = null; this.schedulePreview(); return; }
    const t = this.tap; this.tap = null; if (!t) return;
    const s = this.cur(), id = t.id;
    if (this.tool === 'pass') {
      if (!id) return;
      if (this.step === 0) { this.play.setup.ball = id; this.dirty = true; this.refresh(); return; }
      const h = this.holderAt(this.step);
      if (id === h) { toast(id + ' hat den Ball schon'); return; }
      if (s.pass && [].concat(s.pass)[0].to === id) delete s.pass; else s.pass = { to: id, at: 0.15 };
      this.dirty = true; this.refresh(); return;
    }
    if (!s) { toast('Erst mit ＋ einen Schritt anlegen'); return; }
    if (this.tool === 'screen') {
      if (!this.sel) { if (id) { if ((s.screens || []).some(x => x.by === id)) { s.screens = s.screens.filter(x => x.by !== id); this.dirty = true; this.refresh(); return; } this.sel = id; this.hint(); this.draw(); } return; }
      const D = this.hitDef(t.px, t.py);
      if (D) { s.screens = (s.screens || []).filter(x => x.by !== this.sel); s.screens.push({ by: this.sel, on: [r2(D.x), r2(D.z)] }); this.dirty = true; }
      this.sel = null; this.refresh(); return;
    }
    if (this.tool === 'shot') { if (s.shot) delete s.shot; else s.shot = { at: 0.6 }; this.dirty = true; this.refresh(); return; }
    if (this.tool === 'erase' && id) {
      if (s.moves) delete s.moves[id];
      if (s.pass && [].concat(s.pass)[0].to === id) delete s.pass;
      if (s.screens) s.screens = s.screens.filter(x => x.by !== id);
      this.dirty = true; this.refresh();
    }
  }

  // ---------------------------------------------------------------- Dialoge
  roster() {
    const p = this.play, on = new Set(Object.keys(p.setup.att));
    const html = `<p class="dlabel">Angreifer auf dem Feld</p><div class="grid2">${ALL.map(id => `<button class="li ${on.has(id) ? 'on' : ''}" data-v="p:${id}">${id === 'KM2' ? '2. Kreis' : id}</button>`).join('')}</div>
      <p class="dlabel">Sonderlagen</p><div class="list">
      <button class="li ${p.setup.noGK ? 'on' : ''}" data-v="nogk"><span class="ic">🥅</span><span>Torwart raus (7 gegen 6)<small>Eigener Torwart wird durch einen Feldspieler ersetzt</small></span></button>
      <button class="li ${p.setup.defCount === 5 ? 'on' : ''}" data-v="def5"><span class="ic">⏱</span><span>Gegner in Unterzahl (Abwehr mit 5)</span></button></div>`;
    openSheet('Spieler', html, (v) => {
      if (v.startsWith('p:')) {
        const id = v.slice(2);
        if (on.has(id)) { if (Object.keys(p.setup.att).length <= 3) { toast('Mindestens 3 Angreifer'); return; } delete p.setup.att[id]; if (p.setup.ball === id) p.setup.ball = Object.keys(p.setup.att)[0]; for (const s of p.steps) { if (s.moves) delete s.moves[id]; if (s.pass && [].concat(s.pass)[0].to === id) delete s.pass; } }
        else p.setup.att[id] = (BASE_POS[id] || EXTRA_POS[id]).slice();
      }
      if (v === 'nogk') p.setup.noGK = !p.setup.noGK;
      if (v === 'def5') { if (p.setup.defCount === 5) { delete p.setup.defCount; if (p.sys === '5:0') p.sys = '6:0'; } else { p.setup.defCount = 5; p.sys = '5:0'; } }
      this.dirty = true; this.roster(); this.refresh();
    });
  }
  save(silent) {
    if (!this.play.name.trim()) this.play.name = 'Mein Spielzug';
    this.play.desc = this.play.steps.map(s => s.text).filter(Boolean)[0] || this.play.desc || '';
    const ok = store.savePlay(JSON.parse(JSON.stringify(this.play)));
    this.dirty = false;
    toast(ok ? (silent ? 'Automatisch gespeichert' : 'Gespeichert in „Meine Spielzüge“') : 'Speichern fehlgeschlagen (Speicher voll?)');
  }
  more() {
    openSheet('Spielzug', `<div class="list">
      <button class="li" data-v="share"><span class="ic">🔗</span><span>Teilen (Link)</span></button>
      <button class="li" data-v="dup"><span class="ic">📄</span><span>Kopie anlegen</span></button>
      <button class="li" data-v="clear"><span class="ic">↺</span><span>Alle Schritte löschen</span></button>
      <button class="li" data-v="del"><span class="ic">🗑</span><span>Spielzug löschen</span></button></div>`, (v) => {
      closeSheet();
      if (v === 'share') { this.save(true); sharePlay(this.play); }
      if (v === 'dup') { const c = JSON.parse(JSON.stringify(this.play)); c.id = store.newId(); c.name += ' (Kopie)'; store.savePlay(c); this.load(c); toast('Kopie angelegt'); }
      if (v === 'clear') { if (confirm('Alle Schritte löschen?')) { this.play.steps = []; this.step = 0; this.dirty = true; this.refresh(); } }
      if (v === 'del') { if (confirm('Diesen Spielzug löschen?')) { store.deletePlay(this.play.id); this.dirty = false; show('mine'); } }
    });
  }
}
const r2 = (v) => Math.round(v * 100) / 100;
/** Ramer-Douglas-Peucker: gezeichnete Linie auf wenige Stützpunkte reduzieren */
function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const [a, b] = [pts[0], pts[pts.length - 1]], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1e-9;
  let md = -1, mi = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((pts[i][0] - a[0]) * dz - (pts[i][1] - a[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
  if (md <= eps) return [a, b];
  return simplify(pts.slice(0, mi + 1), eps).slice(0, -1).concat(simplify(pts.slice(mi), eps));
}
/** Chaikin-Glättung wie in der Simulation */
function smoothPts(pts) {
  if (pts.length < 3) return pts;
  let p = pts;
  for (let it = 0; it < 2; it++) {
    const q = [p[0]];
    for (let k = 0; k < p.length - 1; k++) { const a = p[k], b = p[k + 1]; if (k > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]); if (k < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

