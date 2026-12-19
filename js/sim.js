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
    this.passes = []; this.shots = []; this.screens = []; this.texts = [];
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
  holderAt(t) { const s = this.ballAt(t); return s && s.type === 'held' ? s.who : -1; }
}

// ----------------------------------------------------------------------------- Ballflug
/** Position im Flugsegment (Parabel / Aufsetzer / Heber); liefert [x,y,z] */
export function flightPos(seg, t, out = [0, 0, 0]) {
  const u = clamp((t - seg.t0) / (seg.t1 - seg.t0), 0, 1);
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
    this.ents = ents;
    this.tl = new Timeline(ents);
    this.t = 0;
    this.att = ents.map((e, i) => i).filter(i => ents[i].team === 'A' && !ents[i].gk);
    this.def = ents.map((e, i) => i).filter(i => ents[i].team === 'D' && !ents[i].gk);
    this.gkD = this.tl.idx.TWD; this.gkA = this.tl.idx.TWA ?? -1;
    // Startzustände
    const st = this.st = ents.map(() => ({ x: 0, z: 0, yaw: 0, spd: 0, phase: 0, stance: 0, vx: 0, vz: 0, lookX: 20, lookZ: 0, yawRate: 0, air: 0 }));
    for (const i of this.att) { const p = attPos[ents[i].id]; st[i].x = p[0]; st[i].z = p[1]; st[i].yaw = Math.PI / 2; }
    this.defState = this.def.map((i, k) => ({ slot: ents[i].slot, pinned: false, pinPos: null, mark: ['LA', 'RL', 'RM', 'RR', 'RA', 'KM'][k] }));
    this.def.forEach((i, k) => {
      const sl = sys.slots[k];
      const p = setup.defPos?.[k] || pointAtDist(sl[0], sl[1]);
      st[i].x = p[0]; st[i].z = p[1]; st[i].yaw = -Math.PI / 2; st[i].stance = setup.defPos ? 0 : 1;
    });
    st[this.gkD].x = GOAL.x - 0.5; st[this.gkD].z = 0; st[this.gkD].yaw = -Math.PI / 2; st[this.gkD].stance = 1;
    if (this.gkA >= 0) { const p = setup.gkAPos || [-GOAL.x + 0.6, 0]; st[this.gkA].x = p[0]; st[this.gkA].z = p[1]; st[this.gkA].yaw = Math.PI / 2; }
    // Pläne der Angreifer
    this.plans = ents.map(() => []);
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
    const e = seg.ease === 'lin' ? u : smooth(u);
    polyAt(seg.pts, seg.len, e, out);
    if (vel) {
      if (u >= 1 || u <= 0) { vel[0] = vel[1] = 0; }
      else { const p2 = polyAt(seg.pts, seg.len, seg.ease === 'lin' ? Math.min(1, u + 0.01) : smooth(Math.min(1, u + 0.01)), [0, 0]); vel[0] = (p2[0] - out[0]) / (0.01 * seg.dur); vel[1] = (p2[1] - out[1]) / (0.01 * seg.dur); }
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
      const sc = this.screenBy.get(i);
      if (sc) { const d = st[this.def[sc.defK]]; pp[0] = d.x - 0.42; pp[1] = d.z + sc.side * 0.5; pv[0] = pv[1] = 0; }
      else this.planPos(i, t + DT, pp, pv);
      this.follow(i, pp, pv, SPEED.attAccel * 1.3, 7.3);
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
    const seen = (i) => lag > 0 ? [this.tl.data[i][fr], this.tl.data[i][fr + 1]] : [st[i].x, st[i].z];
    const defInput = {
      sys: this.sys, keep: this.keepResp,
      def: this.def.map((i, k) => ({ x: st[i].x, z: st[i].z, slot: this.defState[k].slot, pinned: this.defState[k].pinned, pinPos: this.defState[k].pinPos, pinFace: this.defState[k].pinFace, mark: this.defState[k].mark })),
      att: this.att.map(i => { const p = seen(i); return { id: E[i].id, role: E[i].role, x: p[0], z: p[1] }; }),
      ball: { x: bp[0], z: bp[1], holderIdx: this.att.indexOf(this.holder) },
    };
    // Während eines Passes: Abwehr orientiert sich schon am Empfänger (antizipiert)
    if (this.flight && this.flight.kind === 'pass') { const r = this.att.indexOf(this.flight.rcv); if (r >= 0 && (t - this.flight.t0) > this.reaction * 0.6) { defInput.ball.holderIdx = r; const rr = defInput.att[r]; defInput.ball.x = rr.x; defInput.ball.z = rr.z; } else defInput.ball.holderIdx = -1; }
    else if (this.holder >= 0) { const h = this.att.indexOf(this.holder); if (h >= 0) { defInput.ball.x = defInput.att[h].x; defInput.ball.z = defInput.att[h].z; } }
    if (this.flight && this.flight.kind === 'shot') defInput.ball.holderIdx = -1;
    const T = this.defT = defenseTargets(defInput);
    this.keepResp = T.resp;
    const RC = { base: 0, step: 1, help: 2, km: 3, pin: 4, man: 5, wall: 6 };
    this.def.forEach((i, k) => { this.tl.curRoles[i] = RC[T[k].role] ?? 0; });
    this.def.forEach((i, k) => {
      const s = st[i], tg = T[k];
      if (this.defState[k].pinned) { s.vx *= 0.8; s.vz *= 0.8; s.x += s.vx * DT; s.z += s.vz * DT; this.phaseUpdate(i); this.turn(i, yawTo(tg.face[0] - s.x, tg.face[1] - s.z), 6); s.stance = lerp(s.stance, 1, 0.1); s.lookX = bp[0]; s.lookZ = bp[1]; return; }
      const dist = Math.hypot(tg.x - s.x, tg.z - s.z);
      const vmax = dist > 3 ? 6.0 : dist > 1.2 ? 4.0 : 3.2;
      // Feedforward: weich auf Ziel zusteuern (kritisch gedämpft)
      this.follow(i, [tg.x, tg.z], [0, 0], SPEED.defAccel, vmax, 3.2);
      const sp = Math.hypot(s.vx, s.vz);
      const back = s.x < tg.x - 3; // Rücklauf
      if (sp > 4.5 && back) this.turn(i, yawTo(s.vx, s.vz), 9);
      else this.turn(i, yawTo(tg.face[0] - s.x, tg.face[1] - s.z), 7);
      s.stance = lerp(s.stance, sp > 4.8 ? 0 : (tg.role === 'step' ? 1 : 0.85), 0.08);
      s.lookX = bp[0]; s.lookZ = bp[1];
      tg.vx = s.vx;
    });

    // Torwart (Abwehr)
    {
      const g = st[this.gkD];
      let tgt;
      if (this.flight?.kind === 'shot') tgt = [g.x, g.z];
      else tgt = keeperTarget(bp[0], bp[1]);
      this.follow(this.gkD, tgt, [0, 0], 10, 3.2, 3.5);
      this.turn(this.gkD, yawTo(bp[0] - g.x, bp[1] - g.z), 8);
      g.stance = 1; g.lookX = bp[0]; g.lookZ = bp[1];
    }
    // Torwart (Angriff) bleibt im eigenen Tor, außer er hat einen Plan
    if (this.gkA >= 0) {
      const g = st[this.gkA];
      this.planPos(this.gkA, t + DT, pp, pv);
      this.follow(this.gkA, pp, pv, 8, 5, 3);
      this.turn(this.gkA, yawTo(bp[0] - g.x, bp[1] - g.z), 6);
      g.stance = 0.4; g.lookX = bp[0]; g.lookZ = bp[1];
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
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const i = ids[a], j = ids[b], A = st[i], Bs = st[j];
      if (A.air > 0 || Bs.air > 0) continue;
      const dx = Bs.x - A.x, dz = Bs.z - A.z, d = Math.hypot(dx, dz), min = 0.58;
      if (d >= min || d < 1e-5) continue;
      const fa = fixed(i), fb = fixed(j);
      if (fa && fb) continue;
      const push = min - d, nx = dx / d, nz = dz / d;
      const wa = fa ? 0 : fb ? 1 : 0.5, wb = 1 - wa;
      A.x -= nx * push * wa; A.z -= nz * push * wa; Bs.x += nx * push * wb; Bs.z += nz * push * wb;
    }
  }

  /** Beschleunigungsbegrenztes Nachführen (Feedforward + P-Regler) */
  follow(i, p, v, acc, vmax, k = 4.5) {
    const s = this.st[i];
    let dvx = v[0] + (p[0] - s.x) * k - s.vx, dvz = v[1] + (p[1] - s.z) * k - s.vz;
    const dl = Math.hypot(dvx, dvz), lim = acc * DT;
    if (dl > lim) { dvx *= lim / dl; dvz *= lim / dl; }
    s.vx += dvx; s.vz += dvz;
    const sp = Math.hypot(s.vx, s.vz);
    if (sp > vmax) { s.vx *= vmax / sp; s.vz *= vmax / sp; }
    if (sp < 0.03 && Math.hypot(p[0] - s.x, p[1] - s.z) < 0.02) { s.vx = s.vz = 0; }
    s.x += s.vx * DT; s.z += s.vz * DT;
    // Feldspieler nicht in den Torraum (außer im Sprung)
    if (!this.ents[i].gk && s.air <= 0) {
      const q = keepOutOfZone([s.x, s.z], 6.0);
      if (q[0] !== s.x || q[1] !== s.z) { s.x = q[0]; s.z = q[1]; }
      s.x = clamp(s.x, -21.5, 21.5); s.z = clamp(s.z, -10.6, 10.6);
    }
  }
  turn(i, yaw, rate) {
    const s = this.st[i];
    const d = wrap(yaw - s.yaw), m = rate * DT;
    const dy = clamp(d, -m, m);
    s.yaw = wrap(s.yaw + dy); s.yawRate = dy / DT;
  }
  phaseUpdate(i) {
    const s = this.st[i];
    const sp = Math.hypot(s.vx, s.vz);
    s.spd = lerp(s.spd, sp, 0.18);
    const v = s.spd;
    const stepLen = stepLength(v);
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
      this.plans[i].push({ t0: t, dur: Math.max(0.05, c.dur), pts, len: polyLen(pts), ease: c.ease });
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
      this.tl.screens.push({ t0: t, by: i, def: this.def[best] });
    } else if (c.type === 'kempa') {
      const i = idx[c.by]; if (i == null) return;
      const s = this.st[i];
      const act = { type: 'shot', variant: 'kempa', t0: t, release: t + 0.42, land: t + 0.78, lefty: this.ents[i].lefty, jump: true };
      this.tl.actions[i].push(act);
      s.air = 0.78; s.airT0 = t;
      const dir = [GOAL.x - s.x, -s.z * 0.6]; const L = Math.hypot(...dir) || 1;
      s.airV = [s.vx * 0.5 + dir[0] / L * 1.8, s.vz * 0.5 + dir[1] / L * 1.8];
      this.kempa = { i, act };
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
    const from3 = [s.x + Math.sin(s.yaw) * 0.25 + rx, 1.75, s.z + Math.cos(s.yaw) * 0.25 + rz];
    // Zielpunkt = geplante Position des Empfängers bei Ankunft
    let T = 0.5, p = [r.x, r.z];
    for (let k = 0; k < 3; k++) {
      p = this.screenBy.get(to) ? [r.x, r.z] : this.planPos(to, t + T, [0, 0]);
      if (this.ents[to].gk || to === this.gkA) p = [r.x + r.vx * T, r.z + r.vz * T];
      if (c.kempaAt != null && t + T > c.kempaAt) { const pv = [0, 0]; const q = this.planPos(to, c.kempaAt, [0, 0], pv); const dtj = t + T - c.kempaAt; const dir = [GOAL.x - q[0], -q[1] * 0.6]; const L = Math.hypot(...dir) || 1; p = [q[0] + (pv[0] * 0.5 + dir[0] / L * 1.8) * dtj, q[1] + (pv[1] * 0.5 + dir[1] / L * 1.8) * dtj]; }
      const d = Math.hypot(p[0] - from3[0], p[1] - from3[2]);
      T = d / (c.lob ? 9 : SPEED.pass) + 0.06;
    }
    const d = Math.hypot(p[0] - from3[0], p[1] - from3[2]);
    const to3 = [p[0] + (from3[0] - p[0]) / (d || 1) * 0.35, c.kempaAt != null ? 2.45 : 1.3, p[1] + (from3[2] - p[1]) / (d || 1) * 0.35];
    const seg = { type: 'flight', kind: 'pass', t0: t, t1: t + T, from: from3, to: to3, arc: c.lob ? 2.2 : 0.12 + d * 0.025, who: from, toWho: to };
    if (c.bounce) { seg.bounce = { u: 0.55, p: [lerp(from3[0], to3[0], 0.55), lerp(from3[2], to3[2], 0.55)] }; seg.arc1 = 0.05; seg.arc2 = 0.2; }
    this.flight = { ...seg, rcv: to, kind: 'pass' };
    this.tl.ball.push(seg);
    this.tl.actions[to].push({ type: 'catch', t0: t, t1: t + T, from: from3, to: to3 });
    this.tl.passes.push({ t0: t, t1: t + T, from: [from3[0], from3[2]], to: [to3[0], to3[2]], fromId: from, toId: to });
    this.holder = -1; this.windup = null;
  }

  arrive(t) {
    const f = this.flight; this.flight = null;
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
    if (type === 'auto') {
      if (c.sevenM) type = '7m';
      else if (Math.abs(s.z) > 6 && dist < 8.5) type = this.rand() < 0.5 ? 'dreher' : 'sprung';
      else if (dist < 7.8 && Math.hypot(gk.x - GOAL.x, gk.z) > 0.9) type = 'heber';
      else if (E.role === 'KM' || E.role === 'KM2') type = 'fallwurf';
      else type = this.rand() < 0.3 ? 'aufsetzer' : 'sprung';
    }
    const jump = type !== '7m' && type !== 'stand';
    const air = type === 'fallwurf' ? 0.68 : type === 'dreher' ? 0.66 : 0.62;
    const release = t + (jump ? (type === 'heber' ? 0.36 : 0.33) : 0.36);
    const act = { type: 'shot', variant: type, t0: t, release, land: t + (jump ? air : 0.5), lefty: E.lefty, jump };
    this.tl.actions[by].push(act);
    if (jump) {
      s.air = air; s.airT0 = t; s.airV = [s.vx * 0.85 + Math.sin(s.yaw) * 0.6, s.vz * 0.85 + Math.cos(s.yaw) * 0.6];
      if (type === 'fallwurf') { const dir = [GOAL.x - s.x, -s.z]; const L = Math.hypot(...dir); s.airV = [dir[0] / L * 2.6, dir[1] / L * 2.6]; }
    }
    this.windup = { who: by, to: -1, t0: t };
    this.add({ type: 'fn', t: release, fn: (sim, tt) => sim.releaseShot(by, tt, type, c) });
  }

  airborne(i, t) {
    const s = this.st[i];
    s.x += s.airV[0] * DT; s.z += s.airV[1] * DT;
    s.vx = s.airV[0]; s.vz = s.airV[1];
    s.air -= DT;
    if (s.air <= 0) {
      s.air = 0; s.airV = null;
      s.vx *= 0.5; s.vz *= 0.5;
      // nach der Landung kurz auslaufen, dann stehen bleiben
      const end = [s.x + s.vx * 0.35, s.z + s.vz * 0.35];
      this.plans[i].push({ t0: t, dur: 0.6, pts: [[s.x, s.z], end], len: polyLen([[s.x, s.z], end]) });
    }
  }

  releaseShot(by, t, type, c) {
    const s = this.st[by], g = this.st[this.gkD], E = this.ents[by];
    if (this.holder !== by) return;
    this.windup = null;
    const lefty = E.lefty;
    const hand = lefty ? 1 : -1;
    const jumpH = type === '7m' || type === 'stand' ? 0 : 0.42;
    const from3 = [s.x + Math.sin(s.yaw) * 0.3 + Math.cos(s.yaw) * hand * -0.2, 2.05 + jumpH, s.z + Math.cos(s.yaw) * 0.3 - Math.sin(s.yaw) * hand * -0.2];
    // Ecke wählen: dorthin, wo der Torwart NICHT steht
    const gkOff = g.z; // seitliche Lage des Torwarts
    const nearSide = Math.sign(s.z) || 1;
    let side;
    if (Math.abs(gkOff) > 0.2) side = -Math.sign(gkOff);
    else side = -nearSide; // lange Ecke
    if (type === 'dreher') side = -nearSide * -1 * -1; // Dreher springt Richtung lange Ecke ab
    let tz = side * (GOAL.w / 2 - 0.28);
    let ty;
    if (type === 'heber') { ty = 1.55; tz = clamp(gkOff * 0.3 + side * 0.4, -1.1, 1.1); }
    else if (type === 'aufsetzer' || type === 'dreher' || type === 'fallwurf') ty = 0.35 + this.rand() * 0.25;
    else ty = this.rand() < 0.55 ? 1.62 : 0.4;
    if (type === '7m') { ty = this.rand() < 0.5 ? 1.6 : 0.35; }
    const to3 = [GOAL.x + 0.05, ty, tz];
    const d = Math.hypot(to3[0] - from3[0], to3[2] - from3[2]);
    const speed = type === 'kempa' ? 17 : type === 'heber' ? 9.5 : type === 'dreher' ? 15 : SPEED.shot;
    let T = d / speed + 0.02;
    const result = c.result || (this.demo ? 'goal' : this.shotResult(by, type));
    const seg = { type: 'flight', kind: 'shot', variant: type, t0: t, t1: t + T, from: from3, to: to3, arc: type === 'heber' ? 1.3 : 0.15, who: by, result };
    if (type === 'aufsetzer' || type === 'dreher') {
      const bu = type === 'dreher' ? 0.72 : 0.65;
      const bp = [lerp(from3[0], to3[0], bu + 0.08), lerp(from3[2], to3[2], bu) - (type === 'dreher' ? side * 0.5 : 0)];
      seg.bounce = { u: bu, p: bp, curve: 0 };
      seg.arc1 = 0.05; seg.arc2 = type === 'dreher' ? 0.25 : 0.2;
      if (type === 'dreher') { seg.to = [GOAL.x + 0.05, 0.55, side * (GOAL.w / 2 - 0.3)]; }
    }
    // Gehalten: Ball endet am Torwart
    if (result === 'save') {
      const sp = [g.x + 0.15, clamp(ty, 0.25, 1.9), clamp(lerp(g.z, tz, 0.55), -1.3, 1.3)];
      seg.to = sp; seg.t1 = t + Math.hypot(sp[0] - from3[0], sp[2] - from3[2]) / speed + 0.02;
      if (seg.bounce) seg.bounce.p = [lerp(from3[0], sp[0], seg.bounce.u + 0.05), lerp(from3[2], sp[2], seg.bounce.u)];
    }
    this.flight = { ...seg, kind: 'shot' };
    this.tl.ball.push(seg);
    this.holder = -1;
    this.tl.shots.push({ t0: t, t1: seg.t1, from: [from3[0], from3[2]], to: [seg.to[0], seg.to[2]], by, type, result });
    // Torwartaktion
    const reach = result === 'save' ? 1 : 0.62;
    const gl = [seg.to[2] - g.z, seg.to[1]];
    this.tl.actions[this.gkD].push({ type: 'save', t0: Math.max(t + 0.05, seg.t1 - 0.32), t1: seg.t1, dz: gl[0] * reach, h: gl[1], success: result === 'save', lateral: Math.sign(gl[0]) });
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
    this.lastShotQuality = q;
    return q >= 0.55 ? 'goal' : 'save';
  }

  afterShot(seg, t) {
    this.flight = null;
    const g = this.st[this.gkD];
    if (seg.result === 'goal') {
      const p = seg.to;
      const net = [GOAL.x + 0.85, Math.min(p[1], 1.4), p[2] * 0.95];
      const s1 = { type: 'flight', kind: 'net', t0: t, t1: t + 0.12, from: p, to: net, arc: 0 };
      const s2 = { type: 'flight', kind: 'drop', t0: t + 0.12, t1: t + 0.7, from: net, to: [GOAL.x + 0.55, 0.093, p[2] * 0.9], arc: 0.05 };
      this.tl.ball.push(s1, s2);
      this.result = 'goal';
    } else {
      const p = seg.to;
      const away = [p[0] - 3.2, 0.093, clamp(p[2] + Math.sign(p[2] || 1) * 2.5, -6, 6)];
      this.tl.ball.push({ type: 'flight', kind: 'rebound', t0: t, t1: t + 0.6, from: p, to: away, arc: 0.6 });
      this.tl.ball.push({ type: 'flight', kind: 'roll', t0: t + 0.6, t1: t + 1.6, from: away, to: [away[0] - 1.2, 0.093, away[2] + Math.sign(away[2] || 1) * 0.5], arc: 0.12 });
      this.result = 'save';
    }
    this.tl.ball.push({ type: 'dead', t0: t + 1.6 });
    this.add({ type: 'end', t, hold: 2.0 });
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
export function stepLength(v) { return clamp(0.42 + 0.22 * v, 0.5, 1.7); }
export function dutyFactor(v) { return lerp(0.62, 0.27, clamp((v - 1.4) / 4.4, 0, 1)); }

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
  const setup = { ...play.setup, sys: sys || play.setup.sys || play.sys || '6:0', seed: hash(play.id || play.name || 'x') };
  if (setup.sys === '5:0') setup.defCount = 5;
  if (play.setup.defCount) setup.defCount = play.setup.defCount;
  const sim = new Sim(setup);
  sim.demo = opts.demo ?? !play.custom;
  let t = 0.6; // kurz stehen, dann geht es los
  sim.marker(0, 0, play.intro || 'Grundaufstellung');
  play.steps.forEach((s, k) => {
    const dur = s.dur || 1.4;
    sim.marker(t, k + 1, s.text || '');
    for (const [id, m] of Object.entries(s.moves || {})) {
      const o = Array.isArray(m) ? { path: m } : m;
      const delay = (o.delay || 0) * dur;
      sim.move(id, o.path, t + delay, o.dur ? o.dur * dur : dur - delay);
    }
    for (const sc of s.screens || []) sim.screen(sc.by, sc.on, t + (sc.at || 0) * dur, sc.side);
    if (s.pass) for (const p of [].concat(s.pass)) sim.add({ type: 'pass', to: p.to, from: p.from, t: t + (p.at || 0) * dur, lob: p.lob, bounce: p.bounce, kempaAt: s.kempa ? t + (s.kempa.at || 0) * dur : undefined });
    if (s.kempa) { sim.add({ type: 'kempa', by: s.kempa.by, t: t + (s.kempa.at || 0) * dur }); }
    if (s.shot) sim.shot(t + (s.shot.at || 0) * dur, { by: s.shot.by, shotType: s.shot.type || 'auto', result: s.shot.result, sevenM: s.shot.type === '7m' });
    t += dur;
  });
  const hasShot = play.steps.some(s => s.shot || s.kempa);
  if (!hasShot) sim.add({ type: 'end', t: t + 0.5, hold: 2.0 });
  sim.runAll(t + 14);
  sim.tl.markers.push({ t: sim.tl.duration, i: play.steps.length + 1, text: sim.result === 'goal' ? 'Tor!' : sim.result === 'save' ? 'Gehalten' : 'Ende' });
  sim.tl.result = sim.result;
  sim.tl.sys = setup.sys;
  return sim;
}

export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (Math.abs(h) % 2147483646) + 1; }
