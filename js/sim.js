// Simulation: Spielzug-Kommandos → aufgezeichnete Zeitachse (60 Hz).
// Angreifer folgen geplanten Laufwegen, Abwehr und Torwart reagieren nach festen Regeln (defense.js).
import { GOAL, BASE_POS, SPEED, goalDist, keepOutOfZone, clamp, lerp, smooth, pointAtDist } from './config.js';
import { SYSTEMS, defenseTargets, keeperTarget } from './defense.js';

export const FPS = 60;
const DT = 1 / FPS;
const NF = 10; // x z yaw speed phase stance vx vz lookX lookZ

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const yawTo = (dx, dz) => Math.atan2(dx, dz);

// ----------------------------------------------------------------------------- Aufzeichnung
export class Timeline {
  constructor(ents) {
    this.ents = ents; this.n = ents.length; this.frames = 0;
    this.cap = 64 * 60; this.data = ents.map(() => new Float32Array(this.cap * NF));
    this.roles = new Int8Array(this.cap * ents.length); this.curRoles = new Int8Array(ents.length);
    this.actions = ents.map(() => []);
    this.ball = [];      // Segmente
    this.markers = [];   // Schritt-Anfänge {t, i, text}
    this.passes = []; this.shots = []; this.screens = []; this.texts = []; this.events = []; this.noDribble = [];
    this.idx = Object.fromEntries(ents.map((e, i) => [e.id, i]));
    this.end = 0;
  }
  push(states) {
    if (this.frames >= this.cap) { this.cap *= 2; this.data = this.data.map(d => { const n = new Float32Array(this.cap * NF); n.set(d); return n; }); const r = new Int8Array(this.cap * this.n); r.set(this.roles); this.roles = r; }
    this.roles.set(this.curRoles, this.frames * this.n);
    const o = this.frames * NF;
    for (let i = 0; i < this.n; i++) { const s = states[i], d = this.data[i]; d[o] = s.x; d[o + 1] = s.z; d[o + 2] = s.yaw; d[o + 3] = s.spd; d[o + 4] = s.phase; d[o + 5] = s.stance; d[o + 6] = s.vx; d[o + 7] = s.vz; d[o + 8] = s.lookX; d[o + 9] = s.lookZ; }
    this.frames++;
  }
  get duration() { return (this.frames - 1) / FPS; }
  /** Aufgabe eines Spielers: 0 Grund, 1 tritt heraus, 2 hilft, 3 Kreis, 4 gesperrt, 5 Mann, 6 Mauer */
  roleAt(i, t) { const f = clamp(Math.round(t * FPS), 0, this.frames - 1); return this.roles[f * this.n + i]; }
  sample(i, t, out = {}) {
    const d = this.data[i];
    let f = clamp(t * FPS, 0, this.frames - 1);
    const f0 = Math.floor(f), f1 = Math.min(f0 + 1, this.frames - 1), u = f - f0;
    const a = f0 * NF, b = f1 * NF;
    out.x = d[a] + (d[b] - d[a]) * u; out.z = d[a + 1] + (d[b + 1] - d[a + 1]) * u;
    out.yaw = d[a + 2] + wrap(d[b + 2] - d[a + 2]) * u;
    out.spd = d[a + 3] + (d[b + 3] - d[a + 3]) * u; out.phase = d[a + 4] + (d[b + 4] - d[a + 4]) * u;
    out.stance = d[a + 5] + (d[b + 5] - d[a + 5]) * u; out.vx = d[a + 6] + (d[b + 6] - d[a + 6]) * u; out.vz = d[a + 7] + (d[b + 7] - d[a + 7]) * u;
    out.lookX = d[a + 8] + (d[b + 8] - d[a + 8]) * u; out.lookZ = d[a + 9] + (d[b + 9] - d[a + 9]) * u;
    return out;
  }
  /** Zeitpunkt, an dem die Schrittphase p erreicht wird (binäre Suche) */
  timeAtPhase(i, p) {
    const d = this.data[i], n = this.frames;
    if (n === 0) return 0;
    if (p <= d[4]) return 0;
    const last = d[(n - 1) * NF + 4];
    if (p >= last) { // in die Zukunft extrapolieren
      const prev = d[Math.max(0, n - 31) * NF + 4];
      const rate = Math.max((last - prev) / (Math.min(30, n - 1) / FPS || 1), 1.2);
      return (n - 1) / FPS + (p - last) / rate;
    }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m * NF + 4] < p) lo = m; else hi = m; }
    const p0 = d[lo * NF + 4], p1 = d[hi * NF + 4];
    return (lo + (p1 > p0 ? (p - p0) / (p1 - p0) : 0)) / FPS;
  }
  /** Ballzustand zu Zeit t */
  ballAt(t) {
    let seg = null;
    for (let k = this.ball.length - 1; k >= 0; k--) if (this.ball[k].t0 <= t) { seg = this.ball[k]; break; }
    return seg || this.ball[0];
  }
  /** Sekunden bis zum nächsten Pass oder Wurf des Spielers (für Prellen/Ballaufnahme) */
  nextRelease(i, t) { let b = 99; for (const a of this.actions[i]) if ((a.type === 'pass' || a.type === 'shot' || a.type === 'bodyfeint' || a.type === 'feint' || a.type === 'passfeint') && a.t0 > t && a.t0 - t < b) b = a.t0 - t; return b; }
  holderAt(t) { const s = this.ballAt(t); return s && s.type === 'held' ? s.who : -1; }
}

// ----------------------------------------------------------------------------- Ballflug
/** Scheitelhöhe der Wurfparabel über der Verbindungslinie bei Flugzeit T (freier Fall: g·T²/8) */
export const arcOf = (T) => 1.226 * T * T;
/** Harte Pässe und Würfe: fast gerade Linie mit nur wenig Fall (gewollt flacher als die reine Parabel) */
const flatArc = (T) => Math.min(0.45 * arcOf(T), 0.16);
/** Position im Flugsegment (Parabel / Aufsetzer / Heber); liefert [x,y,z] */
export function flightPos(seg, t, out = [0, 0, 0]) {
  let u = clamp((t - seg.t0) / (seg.t1 - seg.t0), 0, 1); if (seg.drag) u += seg.drag * u * (1 - u); // Luftwiderstand: vorn schneller als hinten
  const [x0, y0, z0] = seg.from, [x1, y1, z1] = seg.to;
  if (seg.bounce) { // Aufsetzer/Dreher: erst Boden, dann zum Ziel
    const ub = seg.bounce.u;
    if (u < ub) {
      const v = u / ub, [bx, bz] = seg.bounce.p;
      out[0] = lerp(x0, bx, v); out[2] = lerp(z0, bz, v);
      out[1] = lerp(y0, 0.093, v) + seg.arc1 * 4 * v * (1 - v);
    } else {
      const v = (u - ub) / (1 - ub), [bx, bz] = seg.bounce.p;
      const curve = seg.bounce.curve || 0; // Dreher: seitlicher Effet
      out[0] = lerp(bx, x1, v); out[2] = lerp(bz, z1, v) + curve * Math.sin(v * Math.PI) * 0.5 * (1 - v) + curve * v * 0;
      out[1] = lerp(0.093, y1, v) + seg.arc2 * 4 * v * (1 - v);
    }
    return out;
  }
  out[0] = lerp(x0, x1, u); out[2] = lerp(z0, z1, u);
  out[1] = lerp(y0, y1, u) + (seg.arc || 0) * 4 * u * (1 - u);
  if (seg.corr) { const w = u * u * (3 - 2 * u); out[0] += seg.corr[0] * w; out[2] += seg.corr[1] * w; }
  return out;
}

// ----------------------------------------------------------------------------- Simulation
const LEFTY = { RA: true, RR: true };

export class Sim {
  /**
   * setup: { sys:'6:0', att:{LA:[x,z],...}, ball:'RM', defPos?:[[x,z]...], noGK?:bool, gkBall?:bool, defCount?, seed? }
   */
  constructor(setup) {
    this.setup = setup;
    this.sys = setup.sys || '6:0';
    const sys = SYSTEMS[this.sys] || SYSTEMS['6:0'];
    const ents = [];
    const attPos = setup.att || BASE_POS;
    const attIds = Object.keys(attPos);
    for (const id of attIds) ents.push({ id, team: 'A', role: id.replace(/\d$/, '') === 'KM' ? (id === 'KM2' ? 'KM2' : 'KM') : id, lefty: !!LEFTY[id] || (setup.lefty || []).includes(id), gk: false, label: id });
    const nDef = Math.min(setup.defCount || sys.slots.length, sys.slots.length);
    for (let i = 0; i < nDef; i++) ents.push({ id: 'D' + (i + 1), team: 'D', role: sys.slots[i][3], slot: i, gk: false, label: sys.slots[i][3] });
    ents.push({ id: 'TWD', team: 'D', role: 'TW', gk: true, label: 'TW' });
    if (!setup.noGK) ents.push({ id: 'TWA', team: 'A', role: 'TW', gk: true, label: 'TW' });
    if (!setup.noRefs) { ents.push({ id: 'SR1', team: 'R', role: 'SR', label: 'SR', ref: true }); ents.push({ id: 'SR2', team: 'R', role: 'SR', label: 'SR', ref: true }); }
    if (setup.pids) for (const e of ents) e.pid = setup.pids[e.id];
    this.ents = ents;
    this.tl = new Timeline(ents);
    this.t = 0;
    this.att = ents.map((e, i) => i).filter(i => ents[i].team === 'A' && !ents[i].gk);
    this.def = ents.map((e, i) => i).filter(i => ents[i].team === 'D' && !ents[i].gk);
    this.gkD = this.tl.idx.TWD; this.gkA = this.tl.idx.TWA ?? -1;
    this.refs = ents.map((e, i) => i).filter(i => ents[i].ref);
    // Startzustände
    const st = this.st = ents.map(() => ({ x: 0, z: 0, yaw: 0, spd: 0, phase: 0, stance: 0, vx: 0, vz: 0, lookX: 20, lookZ: 0, yawRate: 0, air: 0 }));
    for (const i of this.att) { const p = attPos[ents[i].id]; st[i].x = p[0]; st[i].z = p[1]; st[i].yaw = Math.PI / 2; }
    this.defState = this.def.map((i, k) => ({ slot: ents[i].slot, pinned: false, pinPos: null, mark: ['LA', 'RL', 'RM', 'RR', 'RA', 'KM'][k] }));
    this.def.forEach((i, k) => {
      const sl = sys.slots[k];
      const p = setup.defPos?.[k] || pointAtDist(sl[0], sl[1]);
      st[i].x = p[0]; st[i].z = p[1]; st[i].yaw = -Math.PI / 2; st[i].stance = setup.defPos ? 0 : 1;
    });
    if (setup.freezeDef) this.defState.forEach((d, k) => { const i = this.def[k]; d.pinned = true; d.pinPos = [st[i].x, st[i].z]; d.pinFace = [st[i].x - 3, st[i].z]; });
    st[this.gkD].x = GOAL.x - 0.5; st[this.gkD].z = 0; st[this.gkD].yaw = -Math.PI / 2; st[this.gkD].stance = 1;
    if (this.gkA >= 0) { const p = setup.gkAPos || [-GOAL.x + 0.6, 0]; st[this.gkA].x = p[0]; st[this.gkA].z = p[1]; st[this.gkA].yaw = Math.PI / 2; }
    if (setup.gkDPos) { st[this.gkD].x = setup.gkDPos[0]; st[this.gkD].z = setup.gkDPos[1]; }
    for (const i of this.refs) { const r = ents[i].id === 'SR1'; st[i].x = r ? 3.5 : GOAL.x - 0.6; st[i].z = r ? 4.5 : -10.4; st[i].yaw = r ? Math.PI / 2 : 0; }
    if (setup.refPos) for (const i of this.refs) { const q = setup.refPos[ents[i].id]; if (q) { st[i].x = q[0]; st[i].z = q[1]; } }
    // Fortsetzung aus vorherigem Abschnitt (Spielmodus): Geschwindigkeit, Blick, Schrittphase übernehmen
    if (setup.init) ents.forEach((e, i) => { const o = setup.init[e.id]; if (o) { st[i].vx = o.vx || 0; st[i].vz = o.vz || 0; if (o.yaw != null) st[i].yaw = o.yaw; st[i].spd = Math.hypot(st[i].vx, st[i].vz); if (o.phase != null) st[i].phase = o.phase; } });
    // Pläne der Angreifer
    this.plans = ents.map(() => []);
    // Heimposition und aktueller Anker (wo ein Spieler ohne Laufauftrag steht)
    this.home = st.map(q => [q.x, q.z]); this.anchor = st.map(q => [q.x, q.z]);
    // Wer weit weg vom Tor startet (Anwurf, Aufbau aus der eigenen Hälfte), hat als Heimposition seine Grundposition im Angriff –
    // sonst läuft er nach jedem Pass zurück Richtung Mittellinie
    for (const i of this.att) { const id = ents[i].id, q = st[i]; if (BASE_POS[id] && goalDist(q.x, q.z) > 12.5) this.home[i] = depthPoint(BASE_POS[id], this.sys); }
    this.inBall = setup.inBall ?? true; this.offBall = setup.offBall ?? true;
    this.dyn = !!setup.dyn; this.allowSteal = !!setup.allowSteal; this.foulRate = setup.foulRate ?? 0.55;
    this.contactT = 0; this.contactDone = false; this.fake = null;
    this.zoneWatch = -1; this.charger = -1; this.chargeDone = false; this.defZoneK = -1; this.freeRun = -1;
    // Ball
    const holderId = setup.ball || 'RM';
    this.holder = this.tl.idx[holderId] ?? this.att[0];
    this.holdStart = -1;
    this.flight = null;
    this.tl.ball.push({ type: 'held', who: this.holder, t0: 0 });
    this.cmds = []; this.pending = [];
    this.result = null; this.endAt = Infinity;
    this.screenBy = new Map(); // attacker idx -> {defK, side}
    this.seed = setup.seed || 7;
    this.reaction = setup.reaction ?? 0.32; this.keepResp = null;
    this.feintUntil = 0; this.feintSide = 0; this.events = [];
    this.done = false;
  }
  rand() { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  // ------------------------------------------------------------------ Kommandos
  add(cmd) { this.cmds.push(cmd); this.cmds.sort((a, b) => a.t - b.t); }
  move(id, pts, t, dur) { this.add({ type: 'move', id, pts, t, dur }); }
  pass(to, t, from) { this.add({ type: 'pass', to, from, t }); }
  shot(t, opts = {}) { this.add({ type: 'shot', t, ...opts }); }
  screen(by, on, t, side = 0) { this.add({ type: 'screen', by, on, t, side }); }
  marker(t, i, text) { this.tl.markers.push({ t, i, text }); }

  idOf(i) { return this.ents[i].id; }
  planPos(i, t, out = [0, 0], vel) {
    const plan = this.plans[i];
    const s = this.st[i];
    let seg = null;
    for (let k = plan.length - 1; k >= 0; k--) if (plan[k].t0 <= t) { seg = plan[k]; break; }
    if (!seg) { out[0] = s.x; out[1] = s.z; if (vel) vel[0] = vel[1] = 0; return out; }
    const u = clamp((t - seg.t0) / seg.dur, 0, 1);
    polyAt(seg.pts, seg.len, easeSeg(seg, u), out);
    if (vel) {
      if (u >= 1 || u <= 0) { vel[0] = vel[1] = 0; }
      else { const p2 = polyAt(seg.pts, seg.len, easeSeg(seg, Math.min(1, u + 0.01)), [0, 0]); vel[0] = (p2[0] - out[0]) / (0.01 * seg.dur); vel[1] = (p2[1] - out[1]) / (0.01 * seg.dur); }
    }
    return out;
  }

  // ------------------------------------------------------------------ Hauptschleife
  runUntil(tEnd) { while (this.t < tEnd - 1e-9 && !this.done) this.step(); }
  runAll(maxT = 60) { while (!this.done && this.t < maxT) this.step(); this.finish(); }
  finish() { this.tl.end = this.tl.duration; }

  step() {
    const t = this.t, st = this.st, E = this.ents;
    if (this.tl.frames === 0) this.tl.push(st);
    // Kommandos aktivieren
    while (this.cmds.length && this.cmds[0].t <= t + 1e-9) this.exec(this.cmds.shift(), t);
    // ausstehende Pässe / Würfe (warten bis Ball in der Hand)
    for (let k = this.pending.length - 1; k >= 0; k--) { const c = this.pending[k]; if (this.tryPending(c, t)) this.pending.splice(k, 1); }
    // Ballankunft
    if (this.flight && t >= this.flight.t1 - 1e-9) this.arrive(t);

    // Ballposition (für Abwehr)
    const bp = this.ballXZ(t);
    // Angreifer
    const pp = [0, 0], pv = [0, 0];
    for (const i of this.att) {
      const s = st[i];
      if (s.air > 0) { this.airborne(i, t); continue; }
      if (s.zoneT > 0) s.zoneT -= DT;
      const sc = this.screenBy.get(i);
      if (sc) { const d = this.defState[sc.defK].pinPos || [st[this.def[sc.defK]].x, st[this.def[sc.defK]].z]; pp[0] = d[0] - 0.42; pp[1] = d[1] + sc.side * 0.5; pv[0] = pv[1] = 0; }
      else if (this.offBall && this.idle(i, t)) { this.offBallTarget(i, t, bp, pp); pv[0] = pv[1] = 0; this.steerToCatch(i, t, pp); this.follow(i, pp, pv, 9, 4.5, 2.6); }
      else { this.planPos(i, t + DT, pp, pv); this.steerToCatch(i, t, pp); }
      if (this.down?.i === i && t > this.down.t1 - 2.9 && t < this.down.t1) { s.vx = s.vz = s.spd = 0; continue; } // liegt still
      if (!sc) this.seekGap(i, t, pp);
      if (!(this.offBall && !sc && this.idle(i, t))) { if (!sc && E[i].role !== 'KM' && E[i].role !== 'KM2' && i !== this.charger && i !== this.zoneWatch && i !== this.freeRun) this.blockPath(i, pp, pv); this.follow(i, pp, pv, SPEED.attAccel * 1.3, 7.3); }
      // Blickrichtung
      let fx, fz;
      const sp = Math.hypot(s.vx, s.vz);
      const hasBall = this.holder === i;
      const ballToMe = this.flight && this.flight.rcv === i;
      if (this.windup?.who === i) { const r = st[this.windup.to] || null; if (r) { fx = r.x - s.x; fz = r.z - s.z; } else { fx = GOAL.x - s.x; fz = -s.z * 0.3; } }
      else if (sc) { const d = st[this.def[sc.defK]]; fx = d.x - s.x; fz = d.z - s.z; }
      else if (ballToMe && sp < 4.5) { fx = bp[0] - s.x; fz = bp[1] - s.z; }
      else if (sp > 2.2) { fx = s.vx; fz = s.vz; if (hasBall) { fx += (GOAL.x - s.x) * 0.05; } }
      else if (hasBall) { fx = GOAL.x - s.x; fz = -s.z * 0.5; }
      else { fx = lerp(bp[0], GOAL.x, 0.3) - s.x; fz = lerp(bp[1], 0, 0.3) - s.z; }
      this.turn(i, yawTo(fx, fz), hasBall || sp < 1 ? 7 : 9);
      s.lookX = bp[0]; s.lookZ = bp[1];
      if (hasBall) { s.lookX = GOAL.x; s.lookZ = 0; }
      s.stance = lerp(s.stance, sc ? 0.7 : 0, 0.1);
    }

    // Abwehr
    // Wahrnehmung mit Reaktionszeit: Abwehr sieht die Angreifer-Positionen von vor ~0,3 s
    const lag = Math.min(this.tl.frames - 1, Math.round(this.reaction * FPS));
    const fr = (this.tl.frames - 1 - lag) * 10;
    if (!this.defMem) this.defMem = this.def.map((_, k) => ({ next: 0, x: st[this.def[k]].x, z: st[this.def[k]].z, role: 'base', face: null, slow: ((k * 7 + this.setup.seed || 0) % 5) / 5 }));
    const seen = (i) => lag > 0 ? [this.tl.data[i][fr], this.tl.data[i][fr + 1]] : [st[i].x, st[i].z];
    const defInput = {
      sys: this.sys, keep: this.keepResp,
      def: this.def.map((i, k) => ({ x: st[i].x, z: st[i].z, slot: this.defState[k].slot, pinned: this.defState[k].pinned, pinPos: this.defState[k].pinPos, pinFace: this.defState[k].pinFace, mark: this.defState[k].mark })),
      att: this.att.map(i => { const p = seen(i); return { id: E[i].id, role: E[i].role, x: p[0], z: p[1] }; }),
      ball: { x: bp[0], z: bp[1], holderIdx: this.att.indexOf(this.holder) }, slideZ: this.slideZ = lerp(this.slideZ ?? bp[1], clamp(bp[1], -7.5, 7.5), 1 - Math.exp(-DT * 3.2)),
    };
    // Während eines Passes: Abwehr orientiert sich schon am Empfänger (antizipiert)
    if (this.flight && this.flight.kind === 'pass') { const r = this.att.indexOf(this.flight.rcv); if (r >= 0 && (t - this.flight.t0) > this.reaction * 0.6) { defInput.ball.holderIdx = r; const rr = defInput.att[r]; defInput.ball.x = rr.x; defInput.ball.z = rr.z; } else defInput.ball.holderIdx = -1; }
    else if (this.holder >= 0) { const h = this.att.indexOf(this.holder); if (h >= 0) { defInput.ball.x = defInput.att[h].x; defInput.ball.z = defInput.att[h].z; } }
    if (this.flight && this.flight.kind === 'shot') defInput.ball.holderIdx = -1;
    if (this.fake && t >= this.fake.t0 && t <= this.fake.t1 && this.holder >= 0) { const r = this.att.indexOf(this.fake.rcv); if (r >= 0) { defInput.ball.holderIdx = r; defInput.ball.x = defInput.att[r].x; defInput.ball.z = defInput.att[r].z; defInput.keep = null; } }
    const T = this.defT = defenseTargets(defInput);
    this.keepResp = T.resp;
    const RC = { base: 0, step: 1, help: 2, km: 3, pin: 4, man: 5, wall: 6 };
    this.def.forEach((i, k) => { this.tl.curRoles[i] = RC[T[k].role] ?? 0; });
    this.def.forEach((i, k) => {
      const s = st[i], raw = T[k], M = this.defMem[k];
      // Jeder Abwehrspieler schaut, entscheidet und bewegt sich für sich: neue Entscheidung nur alle 0,1–0,3 s, kleine Abweichungen
      // werden stehend abgewartet. So hängt niemand starr an seinem Gegenspieler.
      if (t >= M.next || raw.role === 'pin') {
        const near = Math.hypot(raw.x - s.x, raw.z - s.z), move = near > (raw.role === 'step' ? 0.12 : 0.34) || raw.role !== M.role;
        if (move) { M.x = raw.x; M.z = raw.z; } M.role = raw.role;
        if (M.role0 === 'step' && raw.role !== 'step') { M.next = t + 0.22 + 0.2 * M.slow; M.x = s.x + clamp(raw.x - s.x, -0.2, 0.6); M.z = s.z + (raw.z - s.z) * 0.3; } // nach dem Abspiel erst schauen, dann absinken
        else M.next = t + (raw.role === 'step' ? 0.12 : 0.18) + 0.16 * M.slow;
        M.role0 = raw.role;
      }
      // nach dem Pfiff laufen die Mitspieler aus und bleiben stehen, statt über den Gefoulten zu laufen
      if (this.foulT != null && (this.result === 'foul' || this.result === '7m' || this.chargeDone) && i !== this.chargeDef && t > this.foulT + 0.45 && !(this.clinch && this.clinch.d === i)) { this.follow(i, [s.x, s.z], [0, 0], 7, 2.5, 3); this.turn(i, yawTo(this.foulPos[0] - s.x, this.foulPos[1] - s.z), 4); s.stance = lerp(s.stance, 0.15, 0.05); s.lookX = this.foulPos[0]; s.lookZ = this.foulPos[1]; return; }
      const tg = { ...raw, x: M.x, z: M.z };
      const show = this.charger >= 0 ? this.charger : this.freeRun; if (show >= 0 && i !== this.chargeDef && k !== this.defZoneK) { const a = st[show], dx = tg.x - a.x, dz = tg.z - a.z, L = Math.hypot(dx, dz) || 1; if (L < 2) { tg.x = a.x + dx / L * 2; tg.z = a.z + dz / L * 2; } } // Stürmerfoul gut sichtbar lassen
      if (this.clinch && this.clinch.d === i) { this.clinchStep(i, s, t); return; }
      if (this.fooled && this.fooled.d === i && t < this.fooled.t1) { // fällt auf die Täuschung herein: Gewicht auf dem falschen Bein
        const f = this.fooled, u = (t - f.t0) / (f.t1 - f.t0); if (u > 0.12) { this.follow(i, u < 0.62 ? [s.x - 0.05, f.z + f.side * 1.05] : [s.x, s.z], [0, 0], u < 0.62 ? 15 : 7, 3.4, 5); this.turn(i, yawTo(raw.face[0] - s.x, raw.face[1] - s.z), 4); s.stance = lerp(s.stance, 1, 0.1); s.lookX = bp[0]; s.lookZ = bp[1]; this.tl.curRoles[i] = 1; return; }
      }
      if (this.defState[k].ctrl) { this.ctrlStep(k, i, s, bp); return; }
      if (this.defState[k].pinned) { this.follow(i, this.defState[k].pinPos, [0, 0], 9, 2.6, 3.5); this.turn(i, yawTo(tg.face[0] - s.x, tg.face[1] - s.z), 6); s.stance = lerp(s.stance, 1, 0.1); s.lookX = bp[0]; s.lookZ = bp[1]; return; }
      if (tg.role === 'step' && this.holder >= 0) {
        const h = st[this.holder], dh = Math.hypot(h.x - s.x, h.z - s.z);
        // Ballführer kommt auf ihn zu: stehen bleiben und Kontakt suchen statt zurückweichen
        if (dh < 1.25 && goalDist(tg.x, tg.z) < goalDist(s.x, s.z)) { const hold = keepOutOfZone([s.x + (tg.x - s.x) * 0.15, s.z + (tg.z - s.z) * 0.6], 6.15); tg.x = hold[0]; tg.z = hold[1]; }
      }
      const dist = Math.hypot(tg.x - s.x, tg.z - s.z);
      // Tempo: seitlich im Nachstellschritt, heraus mit Druck, zurück ruhig absinken – nur beim Gegenstoß wird zurückgesprintet
      const run = dist > 4.5 || goalDist(s.x, s.z) > 12.5, sink = goalDist(tg.x, tg.z) < goalDist(s.x, s.z) - 0.25, out = tg.role === 'step';
      const vmax = run ? 5.8 : out ? 3.7 : sink ? 2.3 : dist > 1.6 ? 3.1 : 2.4;
      // Feedforward: weich auf Ziel zusteuern (kritisch gedämpft)
      this.follow(i, [tg.x, tg.z], [0, 0], run ? 8.5 : out ? 8 : 6 - M.slow, vmax, run ? 3.0 : 2.4);
      const sp = Math.hypot(s.vx, s.vz);
      const back = s.x < tg.x - 3; // Rücklauf
      if (sp > 4.5 && back) this.turn(i, yawTo(s.vx, s.vz), 9);
      else this.turn(i, yawTo(tg.face[0] - s.x, tg.face[1] - s.z), 7);
      s.stance = lerp(s.stance, sp > 4.6 ? 0 : tg.role === 'step' ? 1 : Math.hypot(bp[0] - s.x, bp[1] - s.z) > 9 ? 0.45 : 0.78, 0.07);
      s.lookX = bp[0]; s.lookZ = bp[1];
      tg.vx = s.vx;
    });

    // Torwart (Abwehr)
    {
      const g = st[this.gkD];
      let tgt;
      let ga = 9, gv = 3.0;
      if (this.flight?.kind === 'shot' || this.saveT > t) { const q = this.savePlan; tgt = q && t >= q.t0 ? [g.x + 0.02, q.z] : [g.x, g.z]; ga = 24; gv = 4.6; }
      else tgt = keeperTarget(bp[0], bp[1]);
      if (t < this.feintUntil) tgt = [tgt[0] + 0.25, clamp(tgt[1] + this.feintSide * 0.75, -1.2, 1.2)];
      this.follow(this.gkD, tgt, [0, 0], ga, gv, ga > 20 ? 9 : 3.2);
      // Beim Wurf und nach dem Tor nicht mehr drehen: Torwart bleibt dem Werfer zugewandt und reagiert mit der Parade
      if (this.flight?.kind !== 'shot' && this.result !== 'goal') this.turn(this.gkD, gkYaw(g, bp, -1), 3.2);
      g.stance = 1; g.lookX = bp[0]; g.lookZ = bp[1];
    }
    // Torwart (Angriff) bleibt im eigenen Tor, außer er hat einen Plan
    if (this.gkA >= 0) {
      const g = st[this.gkA];
      this.planPos(this.gkA, t + DT, pp, pv);
      this.follow(this.gkA, pp, pv, 8, 5, 3);
      const run = Math.hypot(g.vx, g.vz) > 2.5;
      this.turn(this.gkA, run ? yawTo(g.vx, g.vz) : gkYaw(g, bp, 1), 6);
      g.stance = 0.4; g.lookX = bp[0]; g.lookZ = bp[1];
    }
    if (this.dyn && !this.result) this.dynamics(t);
    if (this.zoneWatch >= 0 && !this.zoneSeen) { const a = st[this.zoneWatch]; if (a.air <= 0 && goalDist(a.x, a.z) < 5.95 && this.holder === this.zoneWatch) { this.zoneSeen = true; if (this.dyn && !this.result) this.violation('kreis', t, [a.x, a.z]); else this.tl.events.push({ t, kind: 'kreis', pos: [a.x, a.z] }); } }
    if (this.defZoneK >= 0 && !this.defZoneSeen) { const d = st[this.def[this.defZoneK]]; if (goalDist(d.x, d.z) < 5.9) { this.defZoneSeen = true; if (this.dyn && !this.result) this.violation('7m', t, [d.x, d.z]); else this.tl.events.push({ t, kind: '7m', pos: [d.x, d.z] }); } }
    if (this.charger >= 0 && !this.chargeDone) { const a = st[this.charger], d = st[this.chargeDef]; if (Math.hypot(a.x - d.x, a.z - d.z) < 0.7) { this.chargeDone = true; this.foulT = t; this.foulPos = [d.x, d.z]; this.tl.events.push({ t, kind: 'stuermer', pos: [d.x, d.z] });
      // Abwehrspieler wird umgerannt und fällt nach hinten, Angreifer prallt ab
      const dx = d.x - a.x, dz = d.z - a.z, L = Math.hypot(dx, dz) || 1;
      this.tl.actions[this.chargeDef].push({ type: 'fall', t0: t, t1: t + 2.6 });
      this.tl.actions[this.charger].push({ type: 'fouled', t0: t, t1: t + 0.8 });
      const ds = this.defState[this.def.indexOf(this.chargeDef)]; ds.pinPos = [d.x + dx / L * 0.55, d.z + dz / L * 0.55]; ds.pinFace = [a.x, a.z];
      this.plans[this.charger] = [{ t0: t + 0.05, dur: 0.6, pts: [[a.x, a.z], [a.x - dx / L * 0.5, a.z - dz / L * 0.5]], len: 0.5, easeIn: false }]; } }
    // Schiedsrichter: folgen einem geglätteten Spielschwerpunkt (nicht jedem Pass), gehen meist, sprinten nur beim Gegenstoß
    {
      const k = 1 - Math.exp(-DT / 0.9);
      if (!this.refC) this.refC = [bp[0], bp[1]];
      let ax = 0, n = 0; for (const j of this.att) { ax += st[j].x; n++; }
      const front = n ? ax / n : bp[0];
      this.refC[0] = lerp(this.refC[0], Math.min(bp[0], front + 1), k); this.refC[1] = lerp(this.refC[1], bp[1], k);
      const c = this.refC, pos = c[0] > 6; // Positionsangriff vor dem Tor
      for (const i of this.refs) {
        const r = st[i], field = E[i].id === 'SR1';
        // Feldschiedsrichter: hinter dem Rückraum, diagonal zum Torschiedsrichter (Seite +z), leicht mit dem Ball seitlich
        // Torschiedsrichter: an der Torlinie, Seite -z; beim Gegenstoß läuft er mit
        const tg = field
          ? [clamp(c[0] - (pos ? 5.2 : 7.5), -16, 9.5), clamp(c[1] * 0.25 + 3.4, 1.2, 6.2)]
          : (pos ? [GOAL.x - 0.7, -10.45] : [clamp(c[0] + 7, -6, GOAL.x - 0.7), -10.45]);
        const far = Math.hypot(tg[0] - r.x, tg[1] - r.z);
        this.follow(i, tg, [0, 0], 5, far > 4 ? 6.2 : far > 1.5 ? 3.2 : 1.6, 2.4);
        // Blick zum Ball, aber ruhig (max. Drehgeschwindigkeit gering)
        this.turn(i, yawTo(bp[0] - r.x, bp[1] - r.z), 3);
        r.lookX = bp[0]; r.lookZ = bp[1]; r.stance = 0;
      }
    }
    this.separatePlayers();
    for (let i = 0; i < E.length; i++) if (st[i].air <= 0) this.phaseUpdate(i);
    this.t = Math.round((t + DT) * FPS) / FPS;
    this.tl.push(st);
    if (this.t >= this.endAt) { this.done = true; }
  }

  /** Körper dürfen sich nicht durchdringen (einfacher Abstoß) */
  separatePlayers() {
    const st = this.st, ids = [...this.att, ...this.def];
    const fixed = (i) => { const k = this.def.indexOf(i); return (k >= 0 && this.defState[k].pinned) || this.screenBy.has(i); };
    for (let it = 0; it < 2; it++) for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const i = ids[a], j = ids[b], A = st[i], Bs = st[j];
      if (A.air > 0 || Bs.air > 0) { // wer steht, weicht dem Springenden seitlich aus (niemand steckt im anderen)
        if (A.air > 0 && Bs.air > 0) continue; const F = A.air > 0 ? A : Bs, G = A.air > 0 ? Bs : A, ex = G.x - F.x, ez = G.z - F.z, e = Math.hypot(ex, ez) || 0.01; if (e < 0.58) { const m = Math.min(0.58 - e, 0.05); G.x += ex / e * m; G.z += ez / e * m; } continue;
      }
      const dx = Bs.x - A.x, dz = Bs.z - A.z, d = Math.hypot(dx, dz), cl = this.clinch && (i === this.clinch.a && j === this.clinch.d || j === this.clinch.a && i === this.clinch.d), min = cl ? 0.36 : 0.60;
      if (d >= min) continue;
      const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0;
      const push = min - d;
      const fa = fixed(i), fb = fixed(j);
      const ta = this.ents[i].team, tb = this.ents[j].team;
      // Abwehr steht fest (Körperkontakt): der Angreifer wird gebremst, nicht der Verteidiger verschoben
      let wa = 0.5;
      if (fa && fb) wa = 0.5; else if (fa) wa = 0; else if (fb) wa = 1;
      else if (ta === 'A' && tb === 'D') wa = 0.88; else if (ta === 'D' && tb === 'A') wa = 0.12;
      if (i === this.charger || j === this.charger) wa = i === this.charger ? (fb ? 0.6 : 0.4) : (fa ? 0.4 : 0.6);
      if (i === this.zoneWatch || j === this.zoneWatch) wa = i === this.zoneWatch ? 0.15 : 0.85;
      if (this.down && this.t < this.down.t1 && (i === this.down.i || j === this.down.i)) wa = i === this.down.i ? 0 : 1; // wer am Boden liegt, wird nicht weggeschoben
      if (this.fooled && this.t < this.fooled.t1 + 0.3 && (i === this.fooled.d || j === this.fooled.d)) wa = i === this.fooled.d ? 0.75 : 0.25;
      const wb = 1 - wa;
      A.x -= nx * push * wa; A.z -= nz * push * wa; Bs.x += nx * push * wb; Bs.z += nz * push * wb;
      // Geschwindigkeit in Richtung des Gegenspielers wegnehmen (kein Durchschieben)
      const va = A.vx * nx + A.vz * nz; if (va > 0 && wa > 0.5) { A.vx -= nx * va * 0.85; A.vz -= nz * va * 0.85; }
      const vb = -(Bs.vx * nx + Bs.vz * nz); if (vb > 0 && wb > 0.5) { Bs.vx += nx * vb * 0.85; Bs.vz += nz * vb * 0.85; }
    }
  }

  /** Beschleunigungsbegrenztes Nachführen (Feedforward + P-Regler) */
  /** Foul: Abwehrspieler hat vollen Körperkontakt – vorn Brust an Brust, beim 7-m-Foul reißt er von hinten/der Seite */
  clinchStep(i, s, t) {
    const c = this.clinch, a = this.st[c.a]; let dx, dz, d;
    if (c.mode === 'reissen') { const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); dx = -fx * 0.34 + c.sx * 0.24; dz = -fz * 0.34 + c.sz * 0.24; d = 1; }
    else { dx = s.x - a.x; dz = s.z - a.z; const L = Math.hypot(dx, dz) || 1; d = 0.46 / L; }
    s.zoneT = Math.max(s.zoneT || 0, 1.2); this.follow(i, [a.x + dx * d, a.z + dz * d], [a.vx * 0.9, a.vz * 0.9], 26, 6.5, 8);
    this.turn(i, yawTo(a.x - s.x, a.z - s.z), 11); s.stance = lerp(s.stance, 0.35, 0.12); s.lookX = a.x; s.lookZ = a.z;
  }
  /** Vom Nutzer gesteuerter Abwehrspieler (Abwehr-Entscheidungen): Ziel je nach gewählter Aktion */
  ctrlStep(k, i, s, bp) {
    const ds = this.defState[k], c = ds.ctrl, st = this.st, idx = this.tl.idx;
    let p = ds.pinPos || [s.x, s.z], face = bp, sp = 5.2;
    const toGoal = (x, z, d) => { const dx = GOAL.x - x, dz = -z, L = Math.hypot(dx, dz) || 1; return [x + dx / L * d, z + dz / L * d]; };
    const holder = this.holder >= 0 && this.ents[this.holder].team === 'A' ? st[this.holder] : null;
    if (c.mode === 'ball' && holder) { p = toGoal(holder.x, holder.z, 0.85); face = [holder.x, holder.z]; }
    else if (c.mode === 'mark' && idx[c.id] != null) { const a = st[idx[c.id]]; p = toGoal(a.x, a.z, c.d ?? 0.7); }
    else if (c.mode === 'lane' && idx[c.b] != null) {
      const b = st[idx[c.b]], a = holder || (idx[c.a] != null ? st[idx[c.a]] : null);
      if (a) { const dx = a.x - b.x, dz = a.z - b.z, L = Math.hypot(dx, dz) || 1, u = clamp(1.7 / L, 0.22, 0.5); p = [b.x + dx * u, b.z + dz * u]; face = [a.x, a.z]; }
    } else if (c.mode === 'pt' && c.p) { p = c.p; }
    else if (c.mode === 'hold') { p = c.at || (c.at = [s.x, s.z]); sp = 2.6; }
    p = keepOutOfZone(p, 6.15); ds.pinPos = p;
    this.follow(i, p, [0, 0], 11, sp, 4);
    this.turn(i, yawTo(face[0] - s.x, face[1] - s.z), 7); s.stance = lerp(s.stance, 1, 0.12); s.lookX = bp[0]; s.lookZ = bp[1];
  }

  follow(i, p, v, acc, vmax, k = 4.5) {
    const s = this.st[i];
    // Wunschgeschwindigkeit, begrenzt auf rechtzeitiges Abbremsen (kein Überschießen)
    let wx = v[0] + (p[0] - s.x) * k, wz = v[1] + (p[1] - s.z) * k;
    const dist = Math.hypot(p[0] - s.x, p[1] - s.z), wl = Math.hypot(wx, wz);
    const brake = Math.sqrt(2 * acc * 0.75 * dist) + Math.hypot(v[0], v[1]);
    if (wl > brake) { wx *= brake / wl; wz *= brake / wl; }
    let dvx = wx - s.vx, dvz = wz - s.vz;
    const dl = Math.hypot(dvx, dvz), lim = acc * DT;
    if (dl > lim) { dvx *= lim / dl; dvz *= lim / dl; }
    s.vx += dvx; s.vz += dvz;
    const sp = Math.hypot(s.vx, s.vz);
    if (sp > vmax) { s.vx *= vmax / sp; s.vz *= vmax / sp; }
    if (sp < 0.03 && Math.hypot(p[0] - s.x, p[1] - s.z) < 0.02) { s.vx = s.vz = 0; }
    s.x += s.vx * DT; s.z += s.vz * DT;
    // Feldspieler nicht in den Torraum (außer im Sprung)
    if (!this.ents[i].gk && !this.ents[i].ref && s.air <= 0 && !(s.zoneT > 0)) {
      const q = keepOutOfZone([s.x, s.z], 6.0);
      if (q[0] !== s.x || q[1] !== s.z) { s.x = q[0]; s.z = q[1]; }
      s.x = clamp(s.x, -21.5, 21.5); s.z = clamp(s.z, -10.6, 10.6);
    }
  }
  turn(i, yaw, rate) {
    const s = this.st[i]; if (this.down?.i === i && this.t < this.down.t1) { s.yawRate = 0; return; } // liegt am Boden: Körper dreht sich nicht
    const d = wrap(yaw - s.yaw), m = rate * DT;
    const dy = clamp(d, -m, m);
    s.yaw = wrap(s.yaw + dy); s.yawRate = dy / DT;
  }
  phaseUpdate(i) {
    const s = this.st[i];
    const sp = Math.hypot(s.vx, s.vz);
    s.spd = lerp(s.spd, sp, 0.18);
    const v = s.spd;
    const [lat, back] = gaitDir(s.vx, s.vz, s.yaw);
    const stepLen = stepLength(v, lat, back, s.stance);
    let rate = v / (2 * stepLen);
    const turning = Math.abs(s.yawRate) > 0.9;
    if (v > 0.12 || turning) rate = Math.max(rate, 1.35);
    else {
      // Ruhe: Schritt zu Ende führen, bis beide Füße stehen
      const m = ((s.phase % 0.5) + 0.5) % 0.5;
      rate = m < 0.06 ? 0 : 1.6;
    }
    s.phase += rate * DT;
  }

  ballXZ(t) {
    if (this.flight) {
      const f = this.flight, u = clamp((t - f.t0) / (f.t1 - f.t0), 0, 1);
      return [lerp(f.from[0], f.to[0], u), lerp(f.from[2], f.to[2], u)];
    }
    if (this.holder < 0 && this.refBall) return this.refBall;
    const h = this.st[this.holder] || this.st[0];
    return [h.x, h.z];
  }

  exec(c, t) {
    const idx = this.tl.idx;
    if (c.type === 'move') {
      const i = idx[c.id]; if (i == null) return;
      // Start = aktueller Planpunkt (nahtlos)
      let start = this.planPos(i, t, [0, 0]);
      const cur = this.st[i];
      if (Math.hypot(start[0] - cur.x, start[1] - cur.z) > 0.6 || this.screenBy.has(i)) start = [cur.x, cur.z];
      this.screenBy.delete(i);
      const pts = [start, ...c.pts];
      if (/^KM/.test(c.id) && c.pts.length === 1 && Math.abs(c.pts[0][1] - start[1]) > 1.0) pts.splice(1, 0, [Math.min(start[0], c.pts[0][0]) - 0.8, (start[1] + c.pts[0][1]) / 2]); // Kreisläufer läuft vor den Abwehrspielern herum
      const dur = Math.max(0.05, c.dur);
      // Nahtlos: folgt direkt ein weiterer Laufweg, nicht abbremsen; schließt einer direkt an, nicht neu anfahren
      const prev = this.plans[i][this.plans[i].length - 1];
      const easeIn = !(prev && Math.abs(prev.t0 + prev.dur - t) < 0.08 && prev.len > 0.3 && prev.easeOut === false);
      const next = this.cmds.find(x => x.type === 'move' && x.id === c.id && Math.abs(x.t - (t + dur)) < 0.08);
      const easeOut = !(next && polyLen([pts[pts.length - 1], ...next.pts]) > 0.3);
      this.plans[i].push({ t0: t, dur, pts: smoothPath(pts), len: 0, easeIn, easeOut });
      const sg = this.plans[i][this.plans[i].length - 1]; sg.len = polyLen(sg.pts);
      this.anchor[i] = pts[pts.length - 1].slice(); if (goalDist(...this.anchor[i]) < 8) this.st[i].keepT = t + dur + 3.5; // am Kreis eingenommene Position halten
    } else if (c.type === 'pass' || c.type === 'shot') {
      this.pending.push({ ...c, t });
    } else if (c.type === 'screen') {
      const i = idx[c.by]; if (i == null) return;
      // nächstgelegenen Abwehrspieler zum Sperrpunkt finden
      let best = -1, bd = 1e9;
      this.def.forEach((di, k) => { const d = Math.hypot(this.st[di].x - c.on[0], this.st[di].z - c.on[1]); if (d < bd && !this.defState[k].pinned) { bd = d; best = k; } });
      if (best < 0) return;
      const ds = this.st[this.def[best]];
      const side = c.side || (Math.sign(this.st[i].z - ds.z) || 1);
      // Sperre wird aktiv, sobald der Sperrende ankommt → Abwehrspieler einfrieren
      this.pendingScreen = this.pendingScreen || [];
      this.pendingScreen.push({ i, k: best, side, t0: t });
      this.screenBy.set(i, { defK: best, side, t0: t });
      // gesperrter Abwehrspieler bleibt sofort an seiner Stelle (zum Zeigen)
      const dsk = this.defState[best]; dsk.pinned = true; dsk.pinPos = c.hold === false ? [ds.x, ds.z] : keepOutOfZone([c.on[0], c.on[1]], 6.2); dsk.pinFace = [this.st[i].x, this.st[i].z];
      this.tl.screens.push({ t0: t, by: i, def: this.def[best] });
    } else if (c.type === 'kempa') {
      const i = idx[c.by]; if (i == null) return;
      const s = this.st[i];
      const act = { type: 'shot', variant: 'kempa', t0: t, release: t + 0.45, land: t + 0.82, lefty: this.ents[i].lefty, jump: true, into: true };
      this.tl.actions[i].push(act);
      s.air = 0.82; s.airT0 = t;
      s.airV = kempaVel(s.x, s.z, s.vx, s.vz);
      this.kempa = { i, act };
    } else if (c.type === 'feint') {
      // Wurfantäuschung: Ballbesitzer holt aus, wirft aber nicht – der Torwart reagiert
      const i = this.holder; if (i < 0 || this.ents[i].team !== 'A') return;
      const side = c.side || (this.rand() < 0.5 ? -1 : 1);
      this.tl.actions[i].push({ type: 'feint', t0: t, t1: t + 0.45, lefty: this.ents[i].lefty, side });
      this.feintUntil = t + 0.75; this.feintSide = side;
    } else if (c.type === 'passfeint') {
      const i = this.holder, r = this.tl.idx[c.to]; if (i < 0 || r == null || this.ents[i].team !== 'A') return;
      this.tl.actions[i].push({ type: 'passfeint', t0: t, t1: t + 0.5, to: r, lefty: this.ents[i].lefty });
      this.fake = { rcv: r, t0: t + 0.12, t1: t + 0.95 };
    } else if (c.type === 'bodyfeint') {
      const i = this.holder; if (i < 0 || this.ents[i].gk) return;
      // Auftaktschritt zur Täuschseite, Stemmschritt, dann explosiv auf der anderen Seite am Gegenspieler vorbei
      const a = this.st[i], side = c.side || 1, ueber = c.kind === 'ueber', T1 = 0.40, T2 = 0.58;
      this.tl.actions[i].push({ type: 'bodyfeint', t0: t, t1: t + 0.84, side, kind: c.kind });
      let D = -1, bd = 2.6; for (const di of this.def) { const q = this.st[di], dd = Math.hypot(q.x - a.x, q.z - a.z); if (q.x > a.x - 0.2 && dd < bd) { bd = dd; D = di; } }
      const p1 = [a.x + 0.42 + a.vx * 0.08, a.z + side * 0.62]; let p2 = [a.x + 2.0, a.z - side * 0.95], via = null;
      if (D >= 0) { const q = this.st[D]; p2 = [Math.max(q.x + 0.75, a.x + 1.6), q.z - side * (ueber ? 0.75 : 0.95)]; via = [q.x - 0.15, q.z - side * (ueber ? 0.72 : 0.92)]; this.fooled = { d: D, t0: t, t1: t + T1 + T2 + 0.15, side, z: q.z }; }
      p2 = keepOutOfZone(p2, 6.35); a.noGap = t + T1 + T2 + 0.8; this.noFoul = t + T1 + T2 + 0.5;
      if (c.move !== false) { this.plans[i].push({ t0: t, dur: T1, pts: [[a.x, a.z], p1], len: polyLen([[a.x, a.z], p1]), easeIn: false }, { t0: t + T1, dur: T2, pts: via ? [p1, via, p2] : [p1, p2], len: polyLen(via ? [p1, via, p2] : [p1, p2]), easeIn: true, easeOut: false }); this.anchor[i] = p2.slice(); }
    } else if (c.type === 'enterZone') { // Regelverstoß: Angreifer läuft mit Ball in den Torraum
      const i = idx[c.by]; if (i == null) return;
      this.st[i].zoneT = 99; this.zoneWatch = i;
      this.plans[i].push({ t0: t, dur: c.dur || 0.9, pts: [[this.st[i].x, this.st[i].z], c.to], len: polyLen([[this.st[i].x, this.st[i].z], c.to]), easeIn: false });
    } else if (c.type === 'defZone') { // Regelverstoß: Abwehrspieler betritt den Torraum
      let best = -1, bd = 1e9; this.def.forEach((di, k) => { const d = Math.hypot(this.st[di].x - c.near[0], this.st[di].z - c.near[1]); if (d < bd) { bd = d; best = k; } });
      if (best < 0) return; const ds = this.defState[best], di = this.def[best];
      ds.pinned = true; ds.pinPos = c.to; ds.pinFace = [c.to[0] - 3, c.to[1]]; this.st[di].zoneT = 99; this.defZoneK = best;
    } else if (c.type === 'free') { this.freeRun = idx[c.by] ?? -1; // Angreifer ist durchgebrochen: Mitspieler der Abwehr kommen zu spät
    } else if (c.type === 'charge') { // Regelverstoß: Angreifer rennt in einen stehenden Abwehrspieler
      const i = idx[c.by]; if (i == null) return;
      let best = -1, bd = 1e9; this.def.forEach((di, k) => { const d = Math.hypot(this.st[di].x - c.near[0], this.st[di].z - c.near[1]); if (d < bd) { bd = d; best = k; } });
      const ds = this.defState[best]; ds.pinned = true; ds.pinPos = c.near; ds.pinFace = [c.near[0] - 3, c.near[1]];
      this.charger = i; this.chargeDef = this.def[best];
      // Abwehrspieler steht schon (Position eingenommen), erst dann läuft der Angreifer frontal hinein
      const tgo = t + (c.wait ?? 0.6), a0 = [this.st[i].x, this.st[i].z], dx = c.near[0] - a0[0], dz = c.near[1] - a0[1], L = Math.hypot(dx, dz) || 1;
      c.to = [c.near[0] + dx / L * 1.2, c.near[1] + dz / L * 1.2]; ds.pinFace = [a0[0], a0[1]];
      this.plans[i].push({ t0: tgo, dur: c.dur || 0.9, pts: [[this.st[i].x, this.st[i].z], c.to], len: polyLen([[this.st[i].x, this.st[i].z], c.to]), easeIn: false });
    } else if (c.type === 'ctrl') { // Abwehrspieler wird vom Nutzer gesteuert
      if (this.ctrlK == null || c.near) { let best = -1, bd = 1e9; this.def.forEach((di, k) => { if (di === this.gkD) return; const d = Math.hypot(this.st[di].x - c.near[0], this.st[di].z - c.near[1]); if (d < bd) { bd = d; best = k; } }); this.ctrlK = best; }
      const ds = this.defState[this.ctrlK], q = this.st[this.def[this.ctrlK]]; ds.pinned = true; ds.ctrl = { ...c }; if (!ds.pinPos) ds.pinPos = [q.x, q.z]; this.tl.ctrl = this.def[this.ctrlK];
    } else if (c.type === 'violation') { // Schrittfehler o. ä.: Pfiff, Ballverlust
      if (this.result) return;
      const h = this.holder; const p = h >= 0 ? [this.st[h].x, this.st[h].z] : this.ballXZ(t);
      this.violation(c.kind, t, p);
    } else if (c.type === 'calm') { this.calm = true; // geplanter Fehler folgt: keine zufälligen Fouls/Würfe/Abfangversuche dazwischen
    } else if (c.type === 'noDribble') { const i = idx[c.by]; if (i != null) this.tl.noDribble.push(i);
    } else if (c.type === 'event') { this.tl.events.push({ t, kind: c.kind, pos: c.pos || this.ballXZ(t) });
    } else if (c.type === 'foul') { this.pending.push({ ...c, t });
    } else if (c.type === 'doFoul') {
      const h = this.holder; if (h < 0 || this.ents[h].team !== 'A' || this.result) return;
      const a = this.st[h];
      let best = -1, bd = 9; for (const i of this.def) { const d = Math.hypot(this.st[i].x - a.x, this.st[i].z - a.z); if (d < bd) { bd = d; best = i; } }
      const inZone = c.force7m && this.defZoneK >= 0; if (inZone) best = this.def[this.defZoneK]; // der Abwehrspieler im Torraum begeht das Foul
      if (best < 0) return;
      this.result = c.force7m ? '7m' : c.forceFree ? 'foul' : goalDist(a.x, a.z) < 7.4 && this.rand() < 0.6 ? '7m' : 'foul';
      const seven = this.result === '7m', gdx = GOAL.x - a.x, gdz = -a.z * 0.7, gl = Math.hypot(gdx, gdz) || 1;
      this.foulPos = [a.x, a.z]; this.fouler = best; this.foulT = t; if (this.result === '7m') this.down = { i: h, t1: t + 3.6 };
      if (seven) { // klare Torchance: Angreifer springt zum Wurf ab, Abwehrspieler reißt ihn von hinten am Wurfarm zu Boden, Ball fällt weg
        const yaw = yawTo(gdx, gdz), l = this.ents[h].lefty ? 1 : -1, th = t + 0.30; a.yaw = yaw;
        this.clinch = { a: h, d: best, mode: inZone ? 'fest' : 'reissen', yaw, sx: Math.cos(yaw) * l, sz: -Math.sin(yaw) * l };
        this.tl.actions[h].push({ type: 'shot', variant: 'sprung', t0: t, release: t + 0.42, land: t + 0.50, lefty: this.ents[h].lefty, jump: true, into: true, H: 0.30 }, { type: inZone ? 'fall' : 'fallF', t0: th, t1: t + 3.6 });
        this.tl.actions[best].push({ type: 'foul', t0: t + 0.16, t1: t + 1.5, on: h, mode: inZone ? undefined : 'reissen' });
        const go = inZone ? 1.1 : 2.6; a.zoneT = 9; const vx = gdx / gl * go, vz = gdz / gl * go; a.vx = vx; a.vz = vz; a.noGap = 1e9;
        this.plans[h].push({ t0: t, dur: 0.75, pts: [[a.x, a.z], [a.x + vx * 0.55, a.z + vz * 0.55]], len: Math.hypot(vx, vz) * 0.55, easeIn: false });
        const b0 = [a.x + vx * 0.22, 1.95, a.z + vz * 0.22 + l * 0.3], b1 = [a.x + 1.9, 0.093, a.z + vz * 0.3 + (Math.sign(a.z) || 1) * -1.1];
        this.add({ type: 'fn', t: t + 0.34, fn: (sim, tt) => { sim.tl.ball.push({ type: 'flight', kind: 'rebound', t0: tt, t1: tt + 0.62, from: b0, to: b1, arc: arcOf(0.62), who: h }, { type: 'flight', kind: 'roll', t0: tt + 0.62, t1: tt + 1.5, from: b1, to: [b1[0] + 0.8, 0.093, b1[2] - 0.3], arc: 0.10 }, { type: 'dead', t0: tt + 1.5 }); sim.holder = -1; sim.windup = null; sim.refBall = [b1[0], b1[2]]; }, keep: true });
      } else {
        this.clinch = { a: h, d: best, mode: 'fest' };
        this.tl.actions[best].push({ type: 'foul', t0: t, t1: t + 1.5, on: h }); this.tl.actions[h].push({ type: 'fouled', t0: t, t1: t + 1.4 });
      }
      this.tl.events.push({ t: seven ? t + 0.3 : t, kind: seven ? '7m' : 'freiwurf', pos: [a.x, a.z] });
      this.whistle(t + (seven ? 0.55 : 0.4), this.result);
      for (const i of this.att) { if (seven && i === h) continue; const q = this.st[i]; this.plans[i].push({ t0: t, dur: 0.8, pts: [[q.x, q.z], [q.x + q.vx * 0.3, q.z + q.vz * 0.3]], len: Math.hypot(q.vx, q.vz) * 0.3 }); }
      this.cmds = this.cmds.filter(x => x.type === 'end' || x.keep); this.pending = [];
      this.endAt = Math.max(Math.min(this.endAt, t + (seven ? 3.0 : 2.0)), t + (seven ? 2.6 : 1.6));
    } else if (c.type === 'end') {
      this.endAt = Math.min(this.endAt, t + (c.hold ?? 0.6));
    } else if (c.type === 'text') this.tl.texts.push({ t, text: c.text });
    else if (c.type === 'fn') c.fn(this, t);
  }

  tryPending(c, t) {
    const idx = this.tl.idx;
    if (c.type === 'pass') {
      const from = c.from != null ? idx[c.from] : this.holder;
      const to = idx[c.to];
      if (to == null || from !== this.holder || this.flight || this.windup) return false;
      if (t - this.holdStart < 0.12) return false;
      this.windup = { who: from, to, t0: t, release: t + 0.26 };
      const s = this.st[from];
      this.tl.actions[from].push({ type: 'pass', t0: t, release: t + 0.26, lefty: this.ents[from].lefty, to, lob: !!c.lob, bounce: !!c.bounce });
      // Abwurf nach Ausholphase
      this.add({ type: 'fn', t: t + 0.26, fn: (sim, tt) => sim.releasePass(from, to, tt, c) });
      return true;
    }
    if (c.type === 'foul') {
      if (this.result) return true;
      if (this.holder < 0 || this.flight || this.windup || this.ents[this.holder].team !== 'A' || t - this.holdStart < 0.25) return t - c.t > 3;
      this.exec({ type: 'doFoul', force7m: c.force7m, forceFree: c.forceFree }, t); return true;
    }
    if (c.type === 'shot') {
      const by = c.by != null ? idx[c.by] : this.holder;
      if (by !== this.holder || this.flight || this.windup) return false;
      if (t - this.holdStart < 0.1) return false;
      this.takeShot(by, t, c);
      return true;
    }
    return true;
  }

  releasePass(from, to, t, c) {
    const s = this.st[from], r = this.st[to];
    if (this.holder !== from) { this.windup = null; return; }
    const hand = this.ents[from].lefty ? 1 : -1; // links=+X lokal; Rechtshänder wirft mit -X Seite
    const rx = Math.cos(s.yaw) * hand * -0.22, rz = -Math.sin(s.yaw) * hand * -0.22;
    const from3 = [s.x + Math.sin(s.yaw) * 0.25 + rx, c.lob ? 2.0 : 1.75, s.z + Math.cos(s.yaw) * 0.25 + rz];
    const E = this.ents[to], d00 = Math.hypot(r.x - s.x, r.z - s.z), speed = c.lob ? clamp(6.5 + d00 * 0.42, 9, 18) : clamp(13 + d00 * 0.75, 15, 22);
    const kempa = c.kempa && !E.gk;
    // In den Ball gehen: Empfänger läuft kurz vor der Ankunft Richtung Tor an (Fangen in der Bewegung)
    if (this.inBall && !kempa && E.team === 'A' && !E.gk && E.role !== 'KM' && E.role !== 'KM2' && !this.screenBy.get(to) && !this.planBusy(to, t, t + 1.3)) {
      const d0 = Math.hypot(r.x - from3[0], r.z - from3[2]), T0 = d0 / speed + 0.06;
      const t0 = t + Math.max(0, T0 - 0.45);
      const q = [r.x + r.vx * (t0 - t), r.z + r.vz * (t0 - t)];
      const wing = E.role === 'LA' || E.role === 'RA';
      const gx = GOAL.x - q[0], gz = (wing ? q[1] * 0.85 : q[1] * 0.5) - q[1], L = Math.hypot(gx, gz) || 1;
      let tgt = [q[0] + gx / L * (wing ? 0.9 : 1.9), q[1] + gz / L * (wing ? 0.9 : 1.9)];
      if (!wing && goalDist(tgt[0], tgt[1]) < 8.2 && goalDist(q[0], q[1]) >= 8.2) tgt = keepOutOfZone(tgt, 8.2);
      if (wing) tgt = keepOutOfZone(tgt, 6.4);
      const pts = [q, tgt];
      this.plans[to].push({ t0, dur: 1.0, pts, len: polyLen(pts), easeIn: true, easeOut: true, auto: true });
    }
    // Zurücksetzen: Passgeber geht nach dem Abspiel wieder auf seine Position
    const fe = this.ents[from];
    if (fe.team === 'A' && !fe.gk && fe.role !== 'KM' && !this.planBusy(from, t, t + 1.5)) {
      const h = this.home[from];
      if (goalDist(s.x, s.z) < goalDist(h[0], h[1]) - 0.6) this.anchor[from] = h.slice();
    }
    // Zielpunkt = geplante Position des Empfängers bei Ankunft
    let T = 0.5, p = [r.x, r.z], tj = null;
    for (let k = 0; k < 4; k++) {
      p = this.screenBy.get(to) ? [r.x, r.z] : this.planPos(to, t + T, [0, 0]); if (!this.screenBy.get(to) && !kempa) p[1] += r.gap || 0;
      if (E.gk || to === this.gkA) p = [r.x + r.vx * T, r.z + r.vz * T];
      if (kempa) { tj = t + Math.max(0.35, T - 0.4); const pv = [0, 0]; const q = this.planPos(to, tj, [0, 0], pv); const v = kempaVel(q[0], q[1], pv[0], pv[1]); p = [q[0] + v[0] * (t + T - tj), q[1] + v[1] * (t + T - tj)]; }
      else if (c.kempaAt != null && t + T > c.kempaAt) { const pv = [0, 0]; const q = this.planPos(to, c.kempaAt, [0, 0], pv); const dtj = t + T - c.kempaAt; const v = kempaVel(q[0], q[1], pv[0], pv[1]); p = [q[0] + v[0] * dtj, q[1] + v[1] * dtj]; }
      const d = Math.hypot(p[0] - from3[0], p[1] - from3[2]);
      T = d / speed + 0.06;
    }
    if (kempa) this.add({ type: 'kempa', by: E.id, t: tj });
    const d = Math.hypot(p[0] - from3[0], p[1] - from3[2]);
    const high = kempa || c.kempaAt != null;
    const to3 = [p[0] + (from3[0] - p[0]) / (d || 1) * 0.35, high ? 2.45 : 1.3, p[1] + (from3[2] - p[1]) / (d || 1) * 0.35];
    const seg = { type: 'flight', kind: 'pass', t0: t, t1: t + T, from: from3, to: to3, arc: high || c.lob ? arcOf(T) : flatArc(T), drag: 0.05, who: from, toWho: to };
    if (c.bounce) { seg.bounce = { u: 0.55, p: [lerp(from3[0], to3[0], 0.55), lerp(from3[2], to3[2], 0.55)] }; seg.arc1 = flatArc(T * 0.55); seg.arc2 = flatArc(T * 0.45); seg.drag = 0; }
    // Regelverstoß „Fuß“: Ball prallt vom Fuß eines Abwehrspielers ab
    if (c.foot) {
      let bd = 1e9, fd = -1; for (const di of this.def) { const D = this.st[di]; const ax = to3[0] - from3[0], az = to3[2] - from3[2], L2 = ax * ax + az * az || 1; const u = clamp(((D.x - from3[0]) * ax + (D.z - from3[2]) * az) / L2, 0.2, 0.85); const dd = Math.hypot(D.x - (from3[0] + ax * u), D.z - (from3[2] + az * u)); if (dd < bd) { bd = dd; fd = di; } }
      const D = this.st[fd], fp = [D.x - 0.25, 0.12, D.z];
      const T2 = Math.hypot(fp[0] - from3[0], fp[2] - from3[2]) / SPEED.pass + 0.05;
      const sg = { type: 'flight', kind: 'pass', t0: t, t1: t + T2, from: from3, to: fp, arc: 0.05, who: from };
      this.tl.ball.push(sg); this.tl.actions[fd].push({ type: 'footblock', t0: t + T2 - 0.3, t1: t + T2 + 0.35, p: fp });
      const away = [fp[0] - 2.2, 0.093, fp[2] + 2.0 * (Math.sign(fp[2] || 1))];
      this.tl.ball.push({ type: 'flight', kind: 'rebound', t0: t + T2, t1: t + T2 + 0.7, from: fp, to: away, arc: 0.35 }, { type: 'dead', t0: t + T2 + 0.7 });
      this.tl.events.push({ t: t + T2, kind: 'fuss', pos: [fp[0], fp[2]] });
      this.flight = null; this.holder = -1; this.windup = null; this.result = 'fuss'; if (this.dyn) this.whistle(t + T2 + 0.2, 'fuss');
      this.cmds = this.cmds.filter(x => x.type === 'end'); this.pending = [];
      this.endAt = Math.min(this.endAt, t + T2 + 1.6);
      return;
    }
    // Abwehr versucht den Pass abzufangen
    let steal = -1;
    if (c.bad === 'aus') { // Fehlpass ins Seitenaus
      const side = Math.sign(to3[2] || 1), out = [lerp(from3[0], to3[0], 0.8) + 1.5, 0.5, side * 11.2];
      seg.to = out; seg.t1 = t + Math.hypot(out[0] - from3[0], out[2] - from3[2]) / SPEED.pass + 0.1; seg.arc = arcOf(seg.t1 - t);
      this.tl.ball.push(seg, { type: 'flight', kind: 'rebound', t0: seg.t1, t1: seg.t1 + 0.6, from: out, to: [out[0] + 1.2, 0.093, side * 12.0], arc: 0.25 }, { type: 'dead', t0: seg.t1 + 0.6 });
      this.flight = null; this.holder = -1; this.windup = null;
      this.violation('aus', seg.t1, [out[0], out[2]]);
      return;
    }
    if (c.bad === 'steal') { // ungenauer Pass: der nächste Abwehrspieler am Passweg fängt ihn ab
      let best = -1, bd = 1e9, bu = 0.5;
      for (const di of this.def) { if (di === this.gkD) continue; const D = this.st[di], ax = to3[0] - from3[0], az = to3[2] - from3[2], L2 = ax * ax + az * az || 1; const u = clamp(((D.x - from3[0]) * ax + (D.z - from3[2]) * az) / L2, 0.2, 0.9); const dd = Math.hypot(D.x - (from3[0] + ax * u), D.z - (from3[2] + az * u)); if (dd < bd) { bd = dd; best = di; bu = u; } }
      if (best >= 0) { const D = this.st[best]; steal = best; seg.to = [D.x - 0.3, 1.2, D.z]; seg.t1 = t + Math.max(0.3, Math.hypot(D.x - from3[0], D.z - from3[2]) / SPEED.pass); seg.steal = best; this.tl.actions[best].push({ type: 'reach', t0: seg.t1 - 0.35, t1: seg.t1 + 0.2, p: seg.to }); }
    }
    if (steal < 0 && c.intercept && this.ctrlK != null) { // gewählter Abwehrspieler steht im Passweg und fängt ab
      const di = this.def[this.ctrlK], D = this.st[di], ax = to3[0] - from3[0], az = to3[2] - from3[2], L2 = ax * ax + az * az || 1;
      const u = clamp(((D.x - from3[0]) * ax + (D.z - from3[2]) * az) / L2, 0.15, 0.92);
      const cx = from3[0] + ax * u, cz = from3[2] + az * u, y = lerp(from3[1], to3[1], u) + seg.arc * 4 * u * (1 - u);
      if (Math.hypot(D.x - cx, D.z - cz) < 1.6) { steal = di; seg.to = [D.x - 0.25, Math.min(y, 1.5), D.z]; seg.t1 = t + Math.max(0.25, u * T); seg.steal = di; this.tl.actions[di].push({ type: 'reach', t0: seg.t1 - 0.35, t1: seg.t1 + 0.2, p: seg.to }); }
    }
    if (!seg.bounce && steal < 0) for (const di of this.def) {
      const D = this.st[di]; const ax = to3[0] - from3[0], az = to3[2] - from3[2], L2 = ax * ax + az * az || 1;
      const u = clamp(((D.x - from3[0]) * ax + (D.z - from3[2]) * az) / L2, 0, 1);
      if (u < 0.12 || u > 0.9) continue;
      const cx = from3[0] + ax * u, cz = from3[2] + az * u, dist = Math.hypot(D.x - cx, D.z - cz);
      const y = lerp(from3[1], to3[1], u) + seg.arc * 4 * u * (1 - u);
      if (dist < 1.35 && y < 2.5) {
        this.tl.actions[di].push({ type: 'reach', t0: t + u * T - 0.32, t1: t + u * T + 0.25, p: [cx, y, cz] });
        if (this.allowSteal && !this.calm && steal < 0 && dist < 0.55 && this.rand() < 0.45) { steal = di; seg.to = [cx, y, cz]; seg.t1 = t + u * T; seg.steal = di; }
      }
    }
    this.flight = { ...seg, rcv: to, kind: 'pass', steal: steal >= 0 ? steal : null, pc: [p[0], p[1]], seg };
    this.tl.ball.push(seg);
    if (steal < 0) this.tl.actions[to].push({ type: 'catch', t0: t, t1: t + T, from: from3, to: to3 });
    this.tl.passes.push({ t0: t, t1: seg.t1, from: [from3[0], from3[2]], to: [seg.to[0], seg.to[2]], fromId: from, toId: steal >= 0 ? steal : to });
    this.holder = -1; this.windup = null;
  }

  /** In die Lücke stoßen: der Laufweg wird seitlich auf die Mitte zwischen zwei benachbarte Abwehrspieler gezogen,
   *  damit der Angreifer nicht auf den Mann läuft, sondern zwei Abwehrspieler bindet. */
  seekGap(i, t, pp) {
    const s = this.st[i], role = this.ents[i].role; s.gap = s.gap || 0;
    let want = 0; const gd = goalDist(pp[0], pp[1]), hasBall = this.holder === i || (this.flight && this.flight.rcv === i);
    const ok = this.gapOn !== false && this.sys !== 'Mauer' && role !== 'KM' && role !== 'KM2' && Math.abs(pp[1]) < 6.4 && gd < 11.6 && gd > 6.2 && i !== this.charger && i !== this.zoneWatch && i !== this.freeRun && !(s.noGap > t) && !this.idle(i, t) && !this.st[i].air && !this.result;
    if (ok) {
      const L = this.def.filter(d => goalDist(this.st[d].x, this.st[d].z) < Math.max(9, gd + 0.4) && this.st[d].x > pp[0] - 0.6).sort((a, b) => this.st[a].z - this.st[b].z);
      let best = null, bs = 1e9;
      for (let k = 0; k + 1 < L.length; k++) {
        const a = this.st[L[k]].z, b = this.st[L[k + 1]].z, w = b - a, mid = (a + b) / 2; if (w < 1.0) continue;
        const sc = Math.abs(mid - pp[1]) - 0.30 * Math.min(w, 3.2) - (s.gapKey === L[k] + ':' + L[k + 1] ? 0.7 : 0);
        if (sc < bs) { bs = sc; best = [L[k] + ':' + L[k + 1], clamp(pp[1], mid - Math.max(0, w / 2 - 0.85), mid + Math.max(0, w / 2 - 0.85))]; }
      }
      if (best) { s.gapKey = best[0]; want = clamp(best[1] - pp[1], -1.25, 1.25) * smooth((11.6 - gd) / 1.6) * (hasBall ? 1 : 0.6); }
    } else s.gapKey = null;
    if (s.gap !== want) { const m = (s.noGap > t ? 6 : 2.6) * DT; s.gap += clamp(want - s.gap, -m, m); }
    pp[1] += s.gap;
  }

  /** Steht ein Abwehrspieler im Laufweg, endet der Weg vor ihm (Kontakt statt Durchlaufen) */
  blockPath(i, pp, pv) {
    const A = this.st[i];
    let dx = pp[0] - A.x, dz = pp[1] - A.z; const L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    dx /= L; dz /= L;
    let maxU = L;
    for (const d of this.def) {
      const D = this.st[d]; if (D.air > 0 || (this.fooled && this.fooled.d === d && A.noGap > this.t)) continue; // ausgespielter Gegner bremst nicht mehr
      const rx = D.x - A.x, rz = D.z - A.z;
      const u = rx * dx + rz * dz; if (u <= 0 || u > L + 0.7) continue;
      const lat = Math.abs(rx * dz - rz * dx);
      if (lat < 0.62) maxU = Math.min(maxU, u - Math.sqrt(0.64 * 0.64 - Math.min(lat * lat, 0.4)));
    }
    if (maxU < L) { const m = Math.max(0, maxU); pp[0] = A.x + dx * m; pp[1] = A.z + dz * m; pv[0] *= 0.2; pv[1] *= 0.2; }
  }

  /** Hat der Spieler im Zeitfenster einen (geplanten) Laufweg? */
  planBusy(i, t0, t1) {
    for (const sg of this.plans[i]) if (sg.t0 < t1 && sg.t0 + sg.dur > t0 && sg.len > 0.3) return true;
    const id = this.ents[i].id;
    return this.cmds.some(c => c.type === 'move' && c.id === id && c.t >= t0 - 0.05 && c.t <= t1);
  }
  /** Kein aktiver Laufauftrag */
  idle(i, t) {
    const pl = this.plans[i], sg = pl[pl.length - 1];
    if (this.holder === i || (this.flight && this.flight.rcv === i) || this.screenBy.has(i) || this.ents[i].gk) return false;
    return !sg || t > sg.t0 + sg.dur + 0.15;
  }
  /** Bewegung ohne Ball: Gegenbewegung, Kreisläufer läuft mit, kleine Bewegungen statt Stillstand */
  offBallTarget(i, t, bp, out) {
    const E = this.ents[i], a = this.anchor[i];
    const sway = 0.18 * Math.sin(t * 1.6 + i * 1.7);
    if (E.role === 'KM' || E.role === 'KM2') {
      if (this.st[i].keepT > t) { out[0] = a[0]; out[1] = a[1] + sway * 0.4; return out; }
      let z = clamp(bp[1] * 0.45 + (E.role === 'KM2' ? 2 : 0), -4.4, 4.4); // nicht in den Laufweg des Ballführers stellen, sondern daneben den Abwehrspieler binden
      if (this.holder >= 0 || this.flight) { const s = this.st[i], d = z - bp[1]; if (Math.abs(d) < 1.7) { const sd = this.tl.idx.KM2 != null ? (E.role === 'KM2' ? 1 : -1) : Math.abs(s.z - bp[1]) > 0.25 ? Math.sign(s.z - bp[1]) : (Math.sign(d) || 1); z = clamp(bp[1] + sd * 1.7, -4.8, 4.8); } }
      const q = keepOutOfZone([13.8 - (Math.abs(this.st[i].z - z) > 0.9 ? 0.8 : 0), z], 6.25);
      out[0] = q[0]; out[1] = q[1]; return out;
    }
    const chain = ['LA', 'RL', 'RM', 'RR', 'RA'];
    const h = this.holder >= 0 ? this.holder : this.flight?.rcv ?? -1;
    const hk = h >= 0 ? chain.indexOf(this.ents[h].role) : -1, mk = chain.indexOf(E.role);
    const wing = E.role === 'LA' || E.role === 'RA';
    let back = 0.25;
    if (hk >= 0 && Math.abs(hk - mk) === 1) back = wing ? 0.5 : 1.0;     // Nachbar hat den Ball: Gegenbewegung, bereit zum Anlaufen
    else if (hk >= 0 && Math.abs(hk - mk) >= 3) back = 0.1;
    out[0] = a[0] - back + (wing ? 0 : sway * 0.5); out[1] = a[1] + (wing ? 0 : sway);
    const q = keepOutOfZone(out, wing ? 6.2 : 7.6); out[0] = q[0]; out[1] = q[1];
    return out;
  }
  /** Spielmodus: frei → selbst werfen; Körperkontakt → Foul */
  dynamics(t) {
    if (this.calm || this.noFoul > t) return;
    const h = this.holder;
    if (h < 0 || this.flight || this.windup || this.kempa || this.ents[h].team !== 'A' || this.ents[h].gk) { this.contactT = 0; return; }
    const s = this.st[h]; if (s.air > 0) return;
    const gd = goalDist(s.x, s.z);
    const gx = GOAL.x - s.x, gz = -s.z * 0.8, gl = Math.hypot(gx, gz) || 1;
    let lane = 9, front = 9;
    for (const di of this.def) { const D = this.st[di]; const dx = D.x - s.x, dz = D.z - s.z, dl = Math.hypot(dx, dz) || 0.01; const cos = (dx * gx + dz * gz) / (dl * gl); if (cos > 0.8) lane = Math.min(lane, dl); if (cos > 0.25) front = Math.min(front, dl); }
    // frei durch → werfen
    if (gd < 9.2 && lane > 2.6 && t - this.holdStart > 0.22 && !this.pending.some(c => c.type === 'shot')) {
      this.cmds = this.cmds.filter(c => !['pass', 'shot', 'kempa', 'feint', 'passfeint', 'foul'].includes(c.type)); this.pending = [];
      this.takeShot(h, t, {}); this.freeShot = true; return;
    }
    // Körperkontakt: Abwehrspieler macht fest
    const sp = Math.hypot(s.vx, s.vz);
    if (front < 0.80 && gd < 11 && sp > 0.8) {
      this.contactT += DT;
      if (this.contactT > 0.2 && !this.contactDone) { this.contactDone = true; if (this.rand() < this.foulRate) this.exec({ type: 'doFoul' }, t); }
    } else { this.contactT = Math.max(0, this.contactT - DT); if (this.contactT === 0) this.contactDone = false; }
  }

  /** Passempfänger: in den letzten 0,5 s zum Punkt laufen, auf den der Pass gespielt wurde */
  steerToCatch(i, t, pp) {
    const f = this.flight;
    if (!f || f.kind !== 'pass' || f.rcv !== i || f.steal != null || !f.pc) return;
    const rem = f.t1 - t; if (rem > 0.5) return;
    const w = clamp(1 - rem / 0.5, 0, 1) * 0.9;
    pp[0] = lerp(pp[0], f.pc[0], w); pp[1] = lerp(pp[1], f.pc[1], w);
  }
  arrive(t) {
    const f = this.flight; this.flight = null;
    // Flugbahn nachträglich genau auf den Fänger richten: der Ball fliegt gerade dorthin, wo er wirklich gefangen wird
    // (vorher flog er zum vorausberechneten Punkt und sprang dann zur Hand)
    if (f.kind === 'pass' && f.steal == null && f.seg) {
      const r = this.st[f.rcv], s = f.seg, fx = s.from[0] - r.x, fz = s.from[2] - r.z, L = Math.hypot(fx, fz) || 1;
      const air = r.air > 0 ? r.y || 0 : 0;
      s.to = [r.x + fx / L * 0.35, s.to[1] + air * 0.6, r.z + fz / L * 0.35];
      const ca = this.tl.actions[f.rcv].filter(a => a.type === 'catch').pop(); if (ca) ca.to = s.to;
    }
    if (f.kind === 'pass' && f.steal != null) {
      this.holder = f.steal; this.holdStart = t;
      this.tl.ball.push({ type: 'held', who: f.steal, t0: t });
      this.result = 'steal'; this.tl.texts.push({ t, text: 'steal' });
      this.cmds = this.cmds.filter(c => c.type === 'fn' && false); this.pending = [];
      this.endAt = Math.min(this.endAt, t + 1.1);
      return;
    }
    if (f.kind === 'pass') {
      this.holder = f.rcv; this.holdStart = t;
      this.tl.ball.push({ type: 'held', who: f.rcv, t0: t });
      if (this.kempa && this.kempa.i === f.rcv) {
        const k = this.kempa; this.kempa = null;
        k.act.release = t + 0.08;
        this.windup = { who: f.rcv, to: -1, t0: t };
        this.add({ type: 'fn', t: t + 0.08, fn: (sim, tt) => sim.releaseShot(f.rcv, tt, 'kempa', { result: k.result }) });
      }
    }
  }

  // ------------------------------------------------------------------ Torwurf
  takeShot(by, t, c) {
    const s = this.st[by], E = this.ents[by];
    const dist = goalDist(s.x, s.z);
    let type = c.shotType || 'auto';
    const gk = this.st[this.gkD];
    const wing = Math.abs(s.z) > 5.2 && s.x > 14.5;
    const r = this.rand();
    if (type === 'auto') {
      if (c.sevenM) type = '7m';
      else if (c.counter) type = r < 0.6 ? 'flieger' : 'heber';
      else if (wing) type = r < 0.55 ? 'flieger' : 'sprung';
      else if (E.role === 'KM' || E.role === 'KM2') type = 'fallwurf';
      else if (dist < 7.8 && Math.hypot(gk.x - GOAL.x, gk.z) > 0.9) type = 'heber';
      else if (dist > 8.6) type = r < 0.55 ? 'sprung' : r < 0.8 ? 'unterarm' : 'aufsetzer';
      else type = r < 0.25 ? 'aufsetzer' : 'sprung';
    }
    const jump = !['7m', 'stand', 'unterarm'].includes(type);
    // Flugzeit und -richtung: nah am Kreis wird in den Torraum gesprungen
    const into = jump && (dist < 8.8 || type === 'flieger' || type === 'fallwurf');
    let air = type === 'flieger' ? 0.82 : type === 'fallwurf' ? 0.7 : type === 'dreher' ? 0.7 : into ? 0.68 : 0.62;
    const release = t + (type === 'unterarm' ? 0.3 : !jump ? 0.36 : type === 'flieger' ? 0.4 : type === 'heber' ? 0.38 : 0.34);
    const act = { type: 'shot', variant: type, t0: t, release, land: t + (jump ? air : 0.55), lefty: E.lefty, jump, into };
    this.tl.actions[by].push(act);
    if (jump) {
      s.air = air; s.airT0 = t;
      const sp = Math.hypot(s.vx, s.vz);
      if (into) {
        // Richtung Tor (Außen: schräg zur Tormitte), Tempo aus dem Anlauf
        const gz = wing ? s.z * 0.45 : s.z * 0.6;
        const dx = GOAL.x - s.x, dz = gz - s.z, L = Math.hypot(dx, dz) || 1;
        const h = clamp(sp * 0.55 + (type === 'flieger' ? 2.6 : 1.8), 2.0, type === 'flieger' ? 5.0 : 4.0);
        s.airV = this.freeJump(s, [dx / L * h * 0.8 + s.vx * 0.2, dz / L * h * 0.8 + s.vz * 0.2], air);
      } else s.airV = [s.vx * 0.6 + Math.sin(s.yaw) * 0.5, s.vz * 0.6 + Math.cos(s.yaw) * 0.5];
    }
    // Block: Rückraumwurf aus der Distanz, Abwehrspieler direkt vor dem Werfer springt mit hohen Armen
    if (dist > 8.2 && (type === 'sprung' || type === 'unterarm')) {
      const gx = GOAL.x - s.x, gz2 = -s.z * 0.8, gl = Math.hypot(gx, gz2) || 1;
      let best = -1, bd = 2.2;
      for (const i of this.def) { const d = this.st[i]; const dx = d.x - s.x, dz = d.z - s.z, dl = Math.hypot(dx, dz); if (dl < bd && (dx * gx + dz * gz2) / (dl * gl) > 0.7) { bd = dl; best = i; } }
      if (best >= 0) { act.blocker = best; this.tl.actions[best].push({ type: 'block', t0: t + 0.1, t1: t + 0.72, low: type === 'unterarm' }); }
    }
    this.windup = { who: by, to: -1, t0: t };
    this.add({ type: 'fn', t: release, fn: (sim, tt) => sim.releaseShot(by, tt, type, c, act) });
  }

  /** Absprungrichtung: neben den Abwehrspielern vorbei in den freien Raum, nie durch sie hindurch */
  freeJump(s, v, air) {
    const sp = Math.hypot(v[0], v[1]), a0 = Math.atan2(v[1], v[0]); let best = v, bs = 1e9;
    for (let k = -14; k <= 14; k++) {
      const a = a0 + k * 0.07, vx = Math.cos(a) * sp, vz = Math.sin(a) * sp; let m = 9; if (Math.cos(a) < 0.12) continue;
      for (const d of this.def) { const q = this.st[d]; for (let u = 0.1; u <= air; u += 0.1) m = Math.min(m, Math.hypot(s.x + vx * u - q.x - q.vx * u * 0.5, s.z + vz * u - q.z - q.vz * u * 0.5)); }
      const sc = Math.abs(k) * 0.07 + Math.max(0, 0.95 - m) * 4; if (sc < bs) { bs = sc; best = [vx, vz]; }
    }
    return best;
  }

  airborne(i, t) {
    const s = this.st[i];
    s.x += s.airV[0] * DT; s.z += s.airV[1] * DT;
    s.vx = s.airV[0]; s.vz = s.airV[1];
    s.air -= DT;
    if (s.air <= 0) {
      s.air = 0; s.airV = null; s.phase = Math.floor(s.phase) + 1.02; // neue Fußaufsätze am Landepunkt
      s.vx *= 0.5; s.vz *= 0.5;
      // nach der Landung auslaufen; im Torraum gelandet → in Ruhe wieder hinaus
      let end = [s.x + s.vx * 0.35, s.z + s.vz * 0.35];
      if (goalDist(s.x, s.z) < 6.0) { s.zoneT = 1.6; end = keepOutOfZone([s.x - 0.6 + s.vx * 0.25, s.z + s.vz * 0.25], 6.3); }
      this.plans[i].push({ t0: t, dur: goalDist(s.x, s.z) < 6.0 ? 1.5 : 0.6, pts: [[s.x, s.z], end], len: polyLen([[s.x, s.z], end]) });
    }
  }

  releaseShot(by, t, type, c, act) {
    const s = this.st[by], g = this.st[this.gkD], E = this.ents[by];
    if (this.holder !== by) return;
    this.windup = null;
    const lefty = E.lefty;
    const hand = lefty ? 1 : -1;
    const jumpH = type === '7m' || type === 'stand' || type === 'unterarm' ? 0 : 0.42;
    const relH = type === 'unterarm' ? 1.0 : type === 'stand' ? 2.1 : 2.05;
    const sideOff = type === 'unterarm' ? 0.45 : 0.2;
    const from3 = [s.x + Math.sin(s.yaw) * 0.3 + Math.cos(s.yaw) * hand * -sideOff, relH + jumpH, s.z + Math.cos(s.yaw) * 0.3 - Math.sin(s.yaw) * hand * -sideOff];
    // Ziel wählen: Ecken des Tores nach Abstand zur Reichweite des Torwarts bewerten (mit etwas Streuung, damit nicht jeder Wurf gleich ist)
    const nearSide = Math.sign(s.z) || 1, W2 = GOAL.w / 2;
    const flat = type === 'aufsetzer' || type === 'dreher' || type === 'fallwurf' || type === 'unterarm';
    let best = null, bs = -1e9;
    for (const sd of [-1, 1]) for (const [y, m, w] of [[1.78, 0.17, flat ? -9 : 0.36], [0.20, 0.17, 0.32], [1.05, 0.14, flat ? -9 : -0.05]]) {
      const z = sd * (W2 - m), kz = lerp(from3[2], z, clamp((g.x - from3[0]) / (GOAL.x - from3[0]), 0, 1)), e = Math.hypot((kz - g.z), (y - 1.0) * 0.6);
      const sc = Math.min(e, 1.6) + w + (sd !== nearSide ? 0.10 : 0) + this.rand() * 0.42; if (sc > bs) { bs = sc; best = [z, y, sd]; }
    }
    let [tz, ty, side] = best;
    if (type === 'dreher') { side = -nearSide; tz = side * (W2 - 0.3); ty = 0.55; }
    if (type === 'heber') { ty = 1.45; tz = clamp(g.z * 0.3 + side * 0.4, -1.1, 1.1); }
    if (type === 'stand') { ty = 1.75; tz = side * (W2 - 0.2); }
    ty += (this.rand() - 0.5) * 0.10; tz += (this.rand() - 0.5) * 0.10;
    const to3 = [GOAL.x + 0.05, ty, tz];
    const d = Math.hypot(to3[0] - from3[0], to3[2] - from3[2]);
    const speed = type === 'kempa' ? 17 : type === 'heber' ? 7.2 : type === 'dreher' ? 14 : type === 'unterarm' ? 20 : type === '7m' ? 21 : SPEED.shot;
    let T = d / speed + 0.02;
    let result = c.result || (this.demo ? 'goal' : this.shotResult(by, type));
    if (result === 'save' && act?.blocker != null && !c.result && this.rand() < 0.55) result = 'block';
    if (result === 'block' && act?.blocker == null) { // erzwungener Block: nächster Abwehrspieler vor dem Werfer blockt
      let best = -1, bd = 1e9; for (const di of this.def) { if (di === this.gkD) continue; const q = this.st[di], dd = Math.hypot(q.x - from3[0], q.z - from3[2]); if (q.x > from3[0] - 0.3 && dd < bd) { bd = dd; best = di; } }
      if (best < 0 || bd > 3.5) result = 'save'; else { if (act) act.blocker = best; else act = { blocker: best }; this.tl.actions[best].push({ type: 'block', t0: t - 0.25, t1: t + 0.6 }); }
    }
    const seg = { type: 'flight', kind: 'shot', variant: type, t0: t, t1: t + T, from: from3, to: to3, arc: type === 'heber' ? arcOf(T) : flatArc(T), drag: 0.04, who: by, result };
    if (type === 'aufsetzer' || type === 'dreher') {
      const bu = type === 'dreher' ? 0.72 : 0.65;
      const bp = [lerp(from3[0], to3[0], bu), lerp(from3[2], to3[2], bu) - (type === 'dreher' ? side * 0.3 : 0)];
      seg.bounce = { u: bu, p: bp, curve: 0 };
      seg.drag = 0; seg.arc1 = flatArc(T * bu); seg.arc2 = type === 'dreher' ? 0.08 : 0.03;
      if (type === 'dreher') { seg.to = [GOAL.x + 0.05, 0.55, side * (GOAL.w / 2 - 0.3)]; }
    }
    // Geblockt: Ball endet an den Händen des Blockspielers
    if (result === 'block') {
      const b = this.st[act.blocker];
      const bp2 = [b.x - 0.1, type === 'unterarm' ? 0.9 : 2.55, b.z];
      seg.to = bp2; seg.t1 = t + Math.hypot(bp2[0] - from3[0], bp2[2] - from3[2]) / speed + 0.02; seg.bounce = null; seg.arc = 0.05;
    }
    // Torwart: wo kreuzt der Ball seine Ebene? Er macht den Abdruckschritt dorthin und geht mit Hand, Bein oder beidem zum Ball.
    const uk = clamp((g.x - 0.25 - from3[0]) / (GOAL.x + 0.05 - from3[0]), 0.1, 0.98); let kp = flightPos(seg, t + (seg.t1 - t) * uk, [0, 0, 0]);
    let hold = false;
    if (result === 'save') { // haltbar: der Wurf kommt in seine Reichweite; mittige Bälle hält er fest, scharfe Eckbälle wehrt er ab
      const e = kp[2] - g.z, cat = this.rand(), E2 = clamp(Math.abs(e), 0.15, cat < 0.4 ? 0.45 : 1.25);
      kp = [g.x - 0.30, clamp(kp[1], 0.16, 1.95), clamp(g.z + Math.sign(e || 1) * E2, -1.42, 1.42)];
      hold = E2 < 0.62 && kp[1] > 0.45 && this.rand() < 0.8; if (hold) kp[1] = clamp(kp[1], 0.9, 1.6);
      seg.to = kp.slice(); seg.t1 = t + Math.hypot(kp[0] - from3[0], kp[2] - from3[2]) / speed + 0.02; seg.hold = hold; seg.arc = seg.bounce ? seg.arc : type === 'heber' ? arcOf(seg.t1 - t) : flatArc(seg.t1 - t);
      if (seg.bounce) seg.bounce.p = [lerp(from3[0], kp[0], seg.bounce.u), lerp(from3[2], kp[2], seg.bounce.u)];
    }
    this.flight = { ...seg, kind: 'shot' };
    this.tl.ball.push(seg);
    this.holder = -1;
    this.tl.shots.push({ t0: t, t1: seg.t1, from: [from3[0], from3[2]], to: [seg.to[0], seg.to[2]], by, type, result });
    // Torwartaktion
    if (result !== 'block') {
      const e = kp[2] - g.z, dir = Math.sign(e) || 1, ae = Math.abs(e), y = kp[1], near = goalDist(from3[0], from3[2]) < 7.4;
      const rt = result === 'save' ? 0.10 : 0.20, tArr = result === 'save' ? seg.t1 : t + (seg.t1 - t) * uk; // beim Tor reagiert er zu spät bzw. kommt nicht hin
      const reach = result === 'save' ? ae : Math.min(ae - 0.24, 1.45), p = [g.x - 0.3, y + (result === 'save' ? 0 : y > 1.2 ? -0.12 : 0.18), g.z + dir * Math.max(0.1, reach)];
      const kind = near && y < 1.5 && !hold && ae < 0.95 && this.rand() < 0.5 ? 'kreuz' : y < 1.25 ? 'bein' : 'hand', t0 = Math.max(t + rt, tArr - 0.34);
      this.savePlan = { t0, z: g.z + dir * clamp(ae - 0.62, 0, 0.75) }; this.saveT = tArr + 0.45;
      this.tl.actions[this.gkD].push({ type: 'save', t0, t1: tArr, p, kind, hold, jump: hold ? 0 : type === 'heber' ? 0.34 : y > 1.5 && ae > 0.35 ? 0.16 + 0.10 * Math.min(ae, 1) : kind === 'kreuz' ? 0.10 : 0, success: result === 'save' });
    }
    // Ende: Ball im Netz / abgewehrt
    this.add({ type: 'fn', t: seg.t1, fn: (sim, tt) => sim.afterShot(seg, tt) });
  }

  shotResult(by, type) {
    // Wurfqualität: Abstand des nächsten Abwehrspielers vor dem Werfer, Entfernung, Winkel
    const s = this.st[by];
    let block = 9;
    const gx = GOAL.x - s.x, gz = -s.z * 0.8, gl = Math.hypot(gx, gz) || 1;
    for (const i of this.def) {
      const d = this.st[i]; const dx = d.x - s.x, dz = d.z - s.z, dl = Math.hypot(dx, dz);
      if (dl < 0.01) { block = 0; continue; }
      const cos = (dx * gx + dz * gz) / (dl * gl);
      if (cos > 0.8) block = Math.min(block, dl); // Abwehrspieler in der Wurfbahn
    }
    const dist = goalDist(s.x, s.z);
    const angle = Math.abs(Math.atan2(Math.abs(s.z) - 1.5, GOAL.x - s.x));
    let q = 0.25 + clamp((block - 0.9) / 2.2, 0, 1) * 0.45 + clamp((11 - dist) / 5, 0, 1) * 0.3 - clamp((angle - 0.9) * 0.6, 0, 0.35);
    if (this.dyn) q += (this.rand() - 0.5) * 0.3; // Tagesform: auch gute Chancen werden mal gehalten
    this.lastShotQuality = q;
    return q >= (this.dyn ? 0.74 : 0.7) ? 'goal' : 'save';
  }

  afterShot(seg, t) {
    this.flight = null;
    const g = this.st[this.gkD];
    if (seg.result === 'goal') {
      const p = seg.to;
      const h = Math.max(0.2, p[1] - 0.15), net = [GOAL.x + 1.02 - h * 0.12, h, p[2] * 0.97], T1 = 0.055, fz = p[2] * 0.93;
      const Tf = Math.sqrt(2 * Math.max(0.05, h - 0.093) / 9.81) * 1.1;
      const s1 = { type: 'flight', kind: 'net', t0: t, t1: t + T1, from: p, to: net, arc: 0 };
      const s2 = { type: 'flight', kind: 'drop', t0: t + T1, t1: t + T1 + Tf, from: net, to: [GOAL.x + 0.72, 0.093, fz], arc: arcOf(Tf) };
      const s3 = { type: 'flight', kind: 'drop', t0: t + T1 + Tf, t1: t + T1 + Tf + 0.34, from: s2.to, to: [GOAL.x + 0.60, 0.093, fz * 0.98], arc: arcOf(0.34) };
      const s4 = { type: 'flight', kind: 'roll', t0: s3.t1, t1: s3.t1 + 0.9, from: s3.to, to: [GOAL.x + 0.42, 0.093, fz * 0.95], arc: 0.01 };
      this.tl.ball.push(s1, s2, s3, s4); this.tl.nets = this.tl.nets || []; this.tl.nets.push({ t: t + T1, y: h, z: p[2] });
      // Jubel: Werfer reißt die Arme hoch, Mitspieler jubeln mit
      if (seg.who != null) for (const j of this.att) if (j === seg.who || Math.hypot(this.st[j].x - this.st[seg.who].x, this.st[j].z - this.st[seg.who].z) < 7) this.tl.actions[j].push({ type: 'jubel', t0: t + (j === seg.who ? 0.55 : 0.4 + this.rand() * 0.4), t1: t + 2.4, big: j === seg.who || this.rand() < 0.5 });
      this.result = 'goal';
      this.tl.events.push({ t, kind: 'tor', pos: [GOAL.x, p[2]] });
      this.whistle(t + 0.15, 'goal');
    } else if (seg.hold) { // festgehalten
      this.tl.ball.push({ type: 'held', who: this.gkD, t0: t }); this.result = 'save'; this.holder = this.gkD; this.holdStart = t;
      this.add({ type: 'end', t, hold: 2.0 }); return;
    } else {
      const p = seg.to;
      const away = [p[0] - 3.2, 0.093, clamp(p[2] + Math.sign(p[2] || 1) * 2.5, -6, 6)];
      this.tl.ball.push({ type: 'flight', kind: 'rebound', t0: t, t1: t + 0.6, from: p, to: away, arc: arcOf(0.6) });
      this.tl.ball.push({ type: 'flight', kind: 'roll', t0: t + 0.6, t1: t + 1.6, from: away, to: [away[0] - 1.2, 0.093, away[2] + Math.sign(away[2] || 1) * 0.5], arc: 0.12 });
      this.result = seg.result === 'block' ? 'block' : 'save';
    }
    this.tl.ball.push({ type: 'dead', t0: t + 1.6 });
    this.add({ type: 'end', t, hold: 2.0 });
  }

  violation(kind, t, pos) {
    this.tl.events.push({ t, kind, pos });
    if (!this.dyn) return;
    this.result = kind; this.whistle(t + 0.15, kind);
    this.cmds = this.cmds.filter(x => x.type === 'end'); this.pending = [];
    this.endAt = Math.min(this.endAt, t + 1.5);
  }
  whistle(t, kind) {
    const i = kind === 'goal' ? this.tl.idx.SR2 : this.tl.idx.SR1;
    if (i != null) this.tl.actions[i].push({ type: 'whistle', t0: t, t1: t + 1.4, kind });
    this.tl.texts.push({ t, text: kind });
  }

  /** Abwehrspieler einfrieren, sobald Sperre steht (Abstand < 0.8 m) */
  updateScreens() {
    for (const [i, sc] of this.screenBy) {
      const k = sc.defK, ds = this.defState[k];
      if (ds.pinned) continue;
      const a = this.st[i], d = this.st[this.def[k]];
      if (Math.hypot(a.x - d.x, a.z - d.z) < 0.85) { ds.pinned = true; ds.pinPos = [d.x, d.z]; ds.pinFace = [a.x, a.z]; }
    }
  }
}

// Sperren nach jedem Schritt prüfen
const _step = Sim.prototype.step;
Sim.prototype.step = function () { _step.call(this); this.updateScreens(); };

/** Schrittlänge (ein Schritt = halber Zyklus) abhängig vom Tempo */
/** Schrittlänge: seitwärts (Abwehr-Sidestep) und rückwärts deutlich kürzere, schnellere Schritte */
export function stepLength(v, lat = 0, back = 0, stance = 0) { return clamp(0.40 + 0.245 * v, 0.45, 1.75) * (1 - 0.42 * lat) * (1 - 0.3 * back) * (1 - 0.14 * clamp(stance, 0, 1)); }
export function gaitDir(vx, vz, yaw) { const sp = Math.hypot(vx, vz); if (sp < 0.2) return [0, 0]; const f = (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / sp; return [Math.abs(vx * Math.cos(yaw) - vz * Math.sin(yaw)) / sp, Math.max(0, -f)]; }
export function dutyFactor(v) { return lerp(0.62, 0.3, clamp((v - 1.4) / 4.4, 0, 1)); }
function easeSeg(seg, u) {
  if (seg.ease === 'lin') return u;
  const i = seg.easeIn !== false, o = seg.easeOut !== false;
  if (i && o) return smooth(u);
  if (i) return 1.5 * u * u - 0.5 * u * u * u;            // weich anfahren, mit Tempo enden
  if (o) { const w = 1 - u; return 1 - (1.5 * w * w - 0.5 * w * w * w); } // mit Tempo starten, weich bremsen
  return u;
}
/** Ecken eines Laufwegs abrunden (Chaikin), damit Kurven flüssig wirken */
function smoothPath(pts) {
  if (pts.length < 3) return pts;
  let p = pts;
  for (let it = 0; it < 2; it++) {
    const q = [p[0]];
    for (let k = 0; k < p.length - 1; k++) { const a = p[k], b = p[k + 1]; if (k > 0) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]); if (k < p.length - 2) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

/** Angreifer stehen je nach Abwehrsystem weiter weg (offensive Abwehr → mehr Abstand) */
export const DEPTH = { '6:0': 0, '5:1': 0.9, '3:2:1': 2.1, '4:2': 1.5, '3:3': 2.3, 'Mann': 0.6, '5:0': 0, 'Mauer': 0 };
export function depthPoint(p, sys) { const sh = DEPTH[sys] || 0; if (!sh) return p; return [p[0] - sh * clamp((12.6 - p[0]) / 2.6, 0, 1), p[1]]; }

function kempaVel(x, z, vx, vz) { const dx = GOAL.x - x, dz = z * 0.35 - z, L = Math.hypot(dx, dz) || 1; return [vx * 0.35 + dx / L * 2.4, vz * 0.35 + dz / L * 2.4]; }

/** Blickrichtung des Torwarts: zum Ball, aber immer Richtung Spielfeld (nie zum eigenen Tor drehen).
 *  Ist der Ball sehr nah (er hält ihn selbst) oder hinter ihm, schaut er geradeaus ins Feld – sonst dreht er sich im Kreis. */
function gkYaw(g, bp, dir) {
  const fwd = Math.atan2(dir, 0); // dir -1: Blick nach -x, +1: nach +x
  const dx = bp[0] - g.x, dz = bp[1] - g.z;
  if (Math.hypot(dx, dz) < 1.2 || dx * dir < 0.3) return fwd;
  const d = clamp(wrap(Math.atan2(dx, dz) - fwd), -0.95, 0.95);
  return wrap(fwd + d);
}
function polyLen(pts) { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); return L; }
function polyAt(pts, len, u, out) {
  if (pts.length === 1 || len < 1e-6) { out[0] = pts[pts.length - 1][0]; out[1] = pts[pts.length - 1][1]; return out; }
  let target = u * len;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (target <= l || k === pts.length - 1) { const v = l > 0 ? Math.min(1, target / l) : 1; out[0] = lerp(a[0], b[0], v); out[1] = lerp(a[1], b[1], v); return out; }
    target -= l;
  }
  return out;
}

// ----------------------------------------------------------------------------- Spielzug → Simulation
/**
 * play = { setup:{att, ball, sys?, defPos?, noGK?, defCount?}, steps:[{dur, moves:{ID:[[x,z],...]|{path,delay,dur}}, pass:{to, at, from?, lob?}, shot:{at, type, result}, screens:[{by,on,side}], text}] }
 */
export function compilePlay(play, sys, opts = {}) {
  const setup = { ...play.setup, sys: sys || play.setup.sys || play.sys || '6:0', seed: opts.seed || hash(play.id || play.name || 'x') };
  if (setup.sys === '5:0') setup.defCount = 5;
  if (play.setup.defCount) setup.defCount = play.setup.defCount;
  // Abstand je Abwehrsystem (nicht bei festen Sonderlagen)
  const useDepth = opts.depth ?? (!play.custom && !play.fixedSys);
  const D = (p) => useDepth ? depthPoint(p, setup.sys) : p;
  if (useDepth && !opts.keepStart) { setup.att = Object.fromEntries(Object.entries(setup.att).map(([k, v]) => [k, D(v)])); }
  const sim = new Sim(setup);
  sim.demo = opts.demo ?? !play.custom;
  let t = opts.lead ?? 0.6; // kurz stehen, dann geht es los
  sim.marker(0, 0, play.intro || 'Grundaufstellung');
  const cur = {}; for (const [k, v] of Object.entries(play.setup.att || {})) cur[k] = v;
  play.steps.forEach((s, k) => {
    let dur = s.dur || 1.4;
    // Eigene Spielzüge: lange (gezeichnete) Laufwege bekommen genug Zeit, damit niemand sprintet
    if (play.custom) for (const [id, m] of Object.entries(s.moves || {})) { const path = Array.isArray(m) ? m : m.path; if (!cur[id] || !path?.length) continue; const L = polyLen([cur[id], ...path]); dur = Math.max(dur, L / 5.2 + 0.25); }
    for (const [id, m] of Object.entries(s.moves || {})) { const path = Array.isArray(m) ? m : m.path; if (path?.length) cur[id] = path[path.length - 1]; }
    sim.marker(t, k + 1, s.text || '');
    for (const [id, m] of Object.entries(s.moves || {})) {
      const o = Array.isArray(m) ? { path: m } : m;
      const delay = (o.delay || 0) * dur;
      sim.move(id, o.path.map(D), t + delay, o.dur ? o.dur * dur : dur - delay);
    }
    for (const sc of s.screens || []) sim.screen(sc.by, sc.on, t + (sc.at || 0) * dur, sc.side);
    if (s.pass) for (const p of [].concat(s.pass)) sim.add({ type: 'pass', to: p.to, from: p.from, t: t + (p.at || 0) * dur, lob: p.lob, bounce: p.bounce, kempa: p.kempa, foot: p.foot, bad: p.bad, kempaAt: s.kempa ? t + (s.kempa.at || 0) * dur : undefined });
    if (s.passfeint) sim.add({ type: 'passfeint', to: s.passfeint.to, t: t + (s.passfeint.at || 0) * dur });
    if (s.bodyfeint) sim.add({ type: 'bodyfeint', side: s.bodyfeint.side, kind: s.bodyfeint.kind, move: s.bodyfeint.move, t: t + (s.bodyfeint.at || 0) * dur });
    if (s.kempa) { sim.add({ type: 'kempa', by: s.kempa.by, t: t + (s.kempa.at || 0) * dur }); }
    if (s.feint) sim.add({ type: 'feint', t: t + (s.feint.at || 0) * dur, side: s.feint.side });
    if (s.foul) sim.add({ type: 'foul', t: t + (s.foul.at || 0) * dur, force7m: s.foul.force7m, forceFree: s.foul.forceFree });
    for (const c of s.cmds || []) sim.add({ ...c, t: t + (c.at || 0) * dur });
    if (s.shot) sim.shot(t + (s.shot.at || 0) * dur, { by: s.shot.by, shotType: s.shot.type || 'auto', result: s.shot.result, sevenM: s.shot.type === '7m', counter: s.shot.counter });
    t += dur;
  });
  const hasShot = play.steps.some(s => s.shot || s.kempa || s.foul);
  if (!hasShot) sim.add({ type: 'end', t: t + 0.5, hold: 2.0 });
  sim.runAll(t + 14);
  sim.tl.markers.push({ t: sim.tl.duration, i: play.steps.length + 1, text: sim.result === 'goal' ? 'Tor!' : sim.result === 'save' ? 'Gehalten' : sim.result === 'block' ? 'Geblockt' : sim.result === 'steal' ? 'Ball abgefangen' : 'Ende' });
  sim.tl.result = sim.result;
  sim.tl.sys = setup.sys;
  return sim;
}

export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (Math.abs(h) % 2147483646) + 1; }
