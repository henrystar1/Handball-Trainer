// Pose-Berechnung aus der Zeitachse. Grundlage ist ein Gangzyklus aus echten Bewegungsaufnahmen (gang.js) mit festen
// Fußaufsätzen in der Welt (kein Rutschen); darüber liegen Abwehrhaltung, Pass, Fangen, Prellen, Täuschungen, Würfe,
// Zweikampf, Torwartparaden und Schiedsrichterzeichen. Zuerst wird der Rumpf bestimmt, dann Arme im Brust-Koordinatensystem.
import * as THREE from 'three';
import { clamp, lerp, smooth, BALL_R } from './config.js';
import { STAND_Y, BODY, PALM } from './human.js';
import { stepLength, gaitDir } from './sim.js';
import { GANG } from './gang.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const bell = (t, a, b) => (t <= a || t >= b) ? 0 : Math.sin(Math.PI * (t - a) / (b - a));
const ramp = (t, a, b) => smooth((t - a) / (b - a));
const env = (t, a, b, c, d) => Math.min(ramp(t, a, b), 1 - ramp(t, c, d));

export function makePose() {
  const hand = () => ({ pos: V(), pole: V(), pn: null, bend: 0, grip: 0.4 }), foot = () => ({ pos: V(), yaw: 0, pitch: 0, roll: 0, toe: 0, out: 0 });
  return { pelvis: { x: 0, y: STAND_Y, z: 0, pitch: 0, roll: 0, yaw: 0 }, chest: { pitch: 0, roll: 0, yaw: 0 }, head: { yaw: 0, pitch: 0, roll: 0 }, feet: [foot(), foot()], hands: [hand(), hand()], ballLocal: null, ballMode: null, ballHand: 1, ballOne: 0 };
}
/** Rechnet Weltpunkt in den Lokalraum der Figur (Blick +Z) */
function toLocal(s, wx, wz, out) { const dx = wx - s.x, dz = wz - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); out[0] = dx * c - dz * n; out[1] = dx * n + dz * c; return out; }

// ------------------------------------------------------------------ Gangzyklus
const NG = 32;
const tab = (a, p) => { const u = ((p % 1) + 1) % 1 * NG, i = Math.floor(u) % NG, f = u - Math.floor(u); return a[i] + (a[(i + 1) % NG] - a[i]) * f; };
for (const g of GANG) { // Vorschub des Schwungfußes (0…1) aus den Aufnahmen
  const cyc = g.v * g.period, at = (f) => cyc * f + (f >= 1 ? g.fz[0] : tab(g.fz, f)), a0 = at(g.duty), a1 = at(1); g.cyc = cyc; g.adv = [];
  for (let k = 0; k <= 20; k++) g.adv.push(clamp((at(g.duty + (1 - g.duty) * k / 20) - a0) / (a1 - a0), 0, 1.04)); g.adv[0] = 0; g.adv[20] = 1;
}
const mixG = (v) => { const [a, b, c] = GANG; return v <= a.v ? [0, 0, 0] : v < b.v ? [0, 1, (v - a.v) / (b.v - a.v)] : [1, 2, clamp((v - b.v) / 1.6, 0, 1)]; };
const GT = (m, k, p) => { const x = tab(GANG[m[0]][k], p); return m[2] ? x + (tab(GANG[m[1]][k], p) - x) * m[2] : x; };
const Gn = (m, k) => GANG[m[0]][k] + (GANG[m[1]][k] - GANG[m[0]][k]) * m[2];
const advAt = (m, a) => { const u = clamp(a, 0, 1) * 20, i = Math.min(19, Math.floor(u)), f = u - i, q = (g) => g.adv[i] + (g.adv[i + 1] - g.adv[i]) * f; return lerp(q(GANG[m[0]]), q(GANG[m[1]]), m[2]); };
/** Anteil der Standphase: vorwärts nach Aufnahme, seitwärts/Abwehr länger */
export function dutyOf(v, side) { return lerp(Gn(mixG(v), 'duty'), 0.56, clamp(side + (v < 1 ? 1 - v : 0), 0, 1)); }

const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _e = new THREE.Euler(), _t = V();

export class Motion {
  constructor(tl) { this.reset(tl); this.s = {}; this._l = [0, 0]; this.a = {}; this.b = {}; }
  reset(tl) { this.tl = tl; this.cache = tl.ents.map(() => new Map()); }

  /** Fußaufsatzpunkt k (Welt) – gecacht, solange in der Vergangenheit der Aufzeichnung */
  plant(i, k, off, side) {
    const key = k * 2 + (side > 0 ? 0 : 1), c = this.cache[i].get(key); if (c) return c;
    const tl = this.tl, tP = tl.timeAtPhase(i, k + off), sp = tl.sample(i, tP, {}), v = Math.hypot(sp.vx, sp.vz);
    const dx = v > 0.25 ? sp.vx / v : Math.sin(sp.yaw), dz = v > 0.25 ? sp.vz / v : Math.cos(sp.yaw);
    const [lat, back] = gaitDir(sp.vx, sp.vz, sp.yaw), sd = clamp(lat + back, 0, 1), cyc = 2 * stepLength(sp.spd, lat, back, sp.stance), m = mixG(sp.spd);
    const fwd = GT(m, 'fz', 0) * cyc / Gn(m, 'cyc'), fo = v > 0.25 ? lerp(clamp(fwd, 0.02, 0.42), clamp(dutyOf(sp.spd, 1) * cyc * 0.45, 0.03, 0.3), sd) * clamp(v / 0.8, 0, 1) : 0;
    const gk = tl.ents[i].gk, w = lerp(lerp(0.115, 0.05, clamp((sp.spd - 1.5) / 2.5, 0, 1) * (1 - sd)), gk ? 0.23 : 0.21, sp.stance), stag = sp.stance * 0.06 * side;
    const lx = Math.cos(sp.yaw), lz = -Math.sin(sp.yaw), sy = Math.sin(sp.yaw), cy = Math.cos(sp.yaw);
    const r = { x: sp.x + dx * fo + lx * side * w + sy * stag, z: sp.z + dz * fo + lz * side * w + cy * stag, yaw: sp.yaw + side * lerp(0.10, 0.28, sp.stance), t: tP };
    if (tP < tl.duration - 0.05) this.cache[i].set(key, r);
    return r;
  }

  /** Pose der Figur i zur Zeit t. ctx: { holder, ballPos:[x,y,z]|null } */
  compute(i, t, pose, ctx, human) {
    const tl = this.tl, ent = tl.ents[i], s = tl.sample(i, t, this.s), h = human.s, tmp = this._l;
    const stance = clamp(s.stance, 0, 1), lefty = !!ent.lefty, th = lefty ? 0 : 1, ts = lefty ? 1 : -1, ot = 1 - th;
    const [lat, back] = gaitDir(s.vx, s.vz, s.yaw), sd = clamp(lat + back, 0, 1), v = s.spd, m = mixG(v);
    const fw = 1 - sd, amt = clamp(v / 1.3, 0, 1), run = clamp((v - 1.8) / 2.2, 0, 1) * fw, amp = 1 + clamp(v - 3.7, 0, 3) * 0.10;
    // Beschleunigung → Körperneigung
    const d = 0.09, a = tl.sample(i, Math.max(0, t - d), this.a), b = tl.sample(i, Math.min(tl.duration, t + d), this.b);
    const ax = clamp((b.vx - a.vx) / (2 * d), -14, 14), az = clamp((b.vz - a.vz) / (2 * d), -14, 14), sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), af = ax * sy + az * cy, as = ax * cy - az * sy;

    // ---------------- Aktionen
    const A = {};
    for (const x of tl.actions[i]) { if (x.t0 > t + 0.6) continue; const w = WIN[x.type]; if (w && t >= x.t0 - w[0] && t <= (x.land ?? x.release ?? x.t1) + w[1] && !(A[x.type] && A[x.type].t0 > x.t0)) A[x.type] = x; }
    if (A.catch && t < A.catch.t1 - 0.5) A.catch = null;
    const { shot, pass, save, block, foul, fouled, fall, fallF } = A;

    // ---------------- Rumpf: Gang
    const phase = s.phase, P = pose.pelvis, C = pose.chest, Hd = pose.head, idle = 1 - amt, br = t * 1.7 + i * 2.1;
    const crouch = stance * (ent.gk ? 0.15 : 0.155) + run * 0.035;
    const base = STAND_Y * h;
    P.x = 0.018 * Math.sin(t * 0.55 + i) * idle; P.z = 0;
    P.y = base - 0.012 - crouch + GT(m, 'py', phase) * amt * fw * lerp(1, 0.8, stance) + 0.010 * sd * amt * Math.cos(phase * TAU * 2) + 0.003 * Math.sin(br) * idle;
    P.pitch = 0.03 + run * 0.10 + stance * (ent.gk ? 0.14 : 0.24) + GT(m, 'pp', phase) * amt * fw + clamp(af * 0.022, -0.16, 0.24);
    P.roll = GT(m, 'pr', phase) * amt * fw * 0.8 - clamp(as * 0.020, -0.20, 0.20);
    P.yaw = GT(m, 'pyaw', phase) * amt * fw * amp;
    C.pitch = 0.04 + run * 0.05 + stance * 0.08 + GT(m, 'cp', phase) * amt * fw + 0.008 * Math.sin(br) * idle + clamp(af * 0.012, -0.10, 0.12);
    C.yaw = GT(m, 'cyaw', phase) * amt * fw * amp; C.roll = GT(m, 'cr', phase) * amt * fw * 0.8 - clamp(as * 0.010, -0.10, 0.10);
    Hd.roll = 0;

    // ---------------- Flugphasen
    let airY = 0, airW = 0;
    if (block && !block.low) { const u = (t - block.t0) / (block.t1 - block.t0); if (u > 0 && u < 1) { airY = 4 * 0.34 * u * (1 - u); airW = clamp(Math.min(u * 6, (1 - u) * 6), 0, 1); } }
    if (shot && shot.jump) {
      const u = (t - shot.t0) / (shot.land - shot.t0), H = shot.H ?? 0.45;
      if (u > 0 && u < 1) { airY = 4 * H * u * (1 - u); airW = clamp(Math.min(u * 7, (1 - u) * 7), 0, 1); }
      P.y -= bell(t, shot.t0 - 0.22, shot.t0 + 0.03) * 0.10 + bell(t, shot.land - 0.02, shot.land + 0.36) * 0.17; P.pitch += bell(t, shot.land - 0.02, shot.land + 0.40) * 0.22;
    }
    if (save && save.jump) { const u = (t - save.t0) / (save.t1 + 0.24 - save.t0); if (u > 0 && u < 1) { airY = 4 * save.jump * u * (1 - u); airW = clamp(Math.min(u * 5, (1 - u) * 5), 0, 1) * 0.6; } }

    // ---------------- Füße
    const duty = dutyOf(v, sd);
    for (let f = 0; f < 2; f++) {
      const side = f === 0 ? 1 : -1, off = f === 0 ? 0 : 0.5, u = phase - off, k = Math.floor(u), fr = u - k, foot = pose.feet[f], K = this.plant(i, k, off, side);
      let wx = K.x, wz = K.z, yaw = K.yaw;
      const liftF = GT(m, 'fy', fr) * amt * amp, pf = GT(m, 'fp', fr) * amt; let liftS = 0, ps = 0;
      if (fr >= duty) {
        const N = this.plant(i, k + 1, off, side), a2 = (fr - duty) / (1 - duty), e = lerp(advAt(m, a2), smooth(a2), sd), dst = Math.hypot(N.x - K.x, N.z - K.z);
        wx = lerp(K.x, N.x, e); wz = lerp(K.z, N.z, e); yaw = K.yaw + wrap(N.yaw - K.yaw) * smooth(a2);
        liftS = Math.sin(Math.PI * Math.pow(a2, 0.85)) * Math.min(0.075, 0.02 + dst * 0.10); ps = 0.35 * Math.sin(Math.PI * a2) * (1 - a2);
      }
      toLocal(s, wx, wz, tmp);
      const lift = Math.max(0, lerp(liftF, liftS, sd)) * (fr < duty && v < 0.4 ? 0 : 1);
      foot.pos.set(tmp[0], BODY.ankleH * h + lift, tmp[1]); foot.pitch = lerp(pf, ps, sd); foot.yaw = wrap(yaw - s.yaw); foot.roll = 0; foot.out = stance * 0.22;
      foot.toe = Math.max(0, foot.pitch) * (fr < duty + 0.10 ? 0.95 : 0.25);
    }
    if (shot && (shot.variant === '7m' || shot.variant === 'stand')) { // Standwurf: Füße fest, Schrittstellung, hinterer Fuß dreht ein
      const w = env(t, shot.t0 - 0.35, shot.t0 - 0.05, shot.land + 0.2, shot.land + 0.6), f0 = pose.feet[ot], f1 = pose.feet[th], go = ramp(t, shot.release - 0.12, shot.release + 0.12);
      f0.pos.lerp(V(-ts * 0.10, BODY.ankleH * h, 0.30), w); f1.pos.lerp(V(ts * 0.16, BODY.ankleH * h + 0.07 * go, -0.36 + 0.06 * go), w); f0.yaw = lerp(f0.yaw, 0, w); f1.yaw = lerp(f1.yaw, ts * 0.8 * (1 - go), w); f1.pitch = lerp(f1.pitch, 0.7 * go, w); f1.toe = f1.pitch;
      P.z += lerp(-0.12, 0.14, go) * w; P.y -= 0.05 * w;
    }

    // ================ Rumpf der Aktionen (vor den Armen)
    const bel = (x, y, z) => V(x, y, z);
    if (pass) {
      const u0 = (t - pass.t0) / (pass.release - pass.t0), u1 = (t - pass.release) / 0.32, w = ramp(t, pass.t0, pass.t0 + 0.1) * (1 - ramp(u1, 0.55, 1.05));
      C.yaw += (u0 < 1 ? ts * 0.55 * smooth(u0 * 1.4) : lerp(ts * 0.55, -ts * 0.40, smooth(u1 * 2.4))) * w; P.yaw += (u0 < 1 ? ts * 0.16 * smooth(u0) : -ts * 0.14 * smooth(u1 * 2)) * w; C.pitch += (u0 < 1 ? -0.06 : 0.16 * Math.min(1, u1 * 2)) * w;
    }
    let su0 = 0, su1 = 0, sw = 0;
    if (shot) {
      const vr = shot.variant, tR = shot.release; su0 = clamp((t - (shot.t0 - 0.26)) / (tR - shot.t0 + 0.26), 0, 1); su1 = clamp((t - tR) / 0.30, 0, 1);
      sw = ramp(t, shot.t0 - 0.28, shot.t0 - 0.05) * (1 - ramp(t, Math.max(shot.land, tR + 0.2), Math.max(shot.land, tR + 0.2) + 0.45));
      const K = SHOTS[vr] || SHOTS.sprung, tw = t < tR ? lerp(0, K.tA, smooth(su0 * 1.25)) : lerp(K.tA, K.tB, smooth(su1 * 1.9));
      C.yaw += ts * tw * sw; P.yaw += ts * (t < tR ? 0.30 * smooth(su0) - 0.12 * ramp(su0, 0.75, 1) : lerp(0.18, -0.32, smooth(su1 * 1.6))) * sw;
      const arch = t < tR ? -K.arch * smooth(su0 * 1.2) : lerp(-K.arch, K.arch * 1.25, smooth(su1 * 2)); C.pitch += arch * sw; P.pitch += arch * 0.35 * sw;
      C.roll += -ts * K.roll * sw * (t < tR ? smooth(su0) : 1 - 0.5 * su1); P.roll += -ts * K.roll * 0.45 * sw;
      if (vr === 'fallwurf') { const f = ramp(t, tR - 0.14, shot.land) * (1 - ramp(t, shot.land + 0.15, shot.land + 0.6)); P.pitch += 0.75 * f; C.pitch += 0.25 * f; P.y -= 0.42 * f * ramp(t, shot.land - 0.18, shot.land + 0.06); }
      if (vr === 'unterarm') P.y -= 0.11 * sw;
      if (vr === 'flieger') { const f = bell(t, shot.t0, shot.land + 0.12); P.pitch += 0.20 * f; }
    }
    if (block) { const w = env(t, block.t0 - 0.15, block.t0 + 0.05, block.t1, block.t1 + 0.3); P.pitch -= 0.20 * w; C.pitch -= 0.10 * w; }
    if (A.reach) { const w = env(t, A.reach.t0 - 0.12, A.reach.t0 + 0.15, A.reach.t1, A.reach.t1 + 0.28); toLocal(s, A.reach.p[0], A.reach.p[2], tmp); const dr = Math.sign(tmp[0]) || 1; P.x += dr * 0.14 * w; P.roll -= dr * 0.18 * w; C.roll -= dr * 0.20 * w; C.pitch += 0.10 * w; }
    // Täuschungen: Schritt und Oberkörper zur Täuschseite, dann explosiver Gegenzug
    let cutU = 0, cutW = 0, cs = 1;
    if (A.bodyfeint) {
      const x = A.bodyfeint; cutU = clamp((t - x.t0) / (x.t1 - x.t0), 0, 1); cutW = env(t, x.t0, x.t0 + 0.12, x.t1 - 0.05, x.t1 + 0.22);
      toLocal(s, s.x, s.z + x.side, tmp); cs = Math.sign(tmp[0]) || 1; const go = lerp(1, -0.85, ramp(cutU, 0.46, 0.80));
      P.x += cs * 0.13 * go * cutW; P.roll -= cs * 0.20 * go * cutW; C.roll -= cs * 0.16 * go * cutW; C.yaw += cs * 0.42 * go * cutW; P.yaw += cs * 0.18 * go * cutW; P.y -= 0.115 * bell(cutU, 0, 0.98) * cutW; P.pitch += 0.12 * cutW;
      // Stemmschritt: Fuß der Täuschseite weit außen, drückt ab
      const fi = cs > 0 ? 0 : 1, f = pose.feet[fi], w = bell(cutU, 0.08, 0.72) * cutW; f.pos.x += cs * 0.24 * w; f.pos.y = lerp(f.pos.y, BODY.ankleH * h, w * 0.8); f.pitch *= 1 - w; f.yaw += cs * 0.30 * w;
    }
    if (A.passfeint) { const x = A.passfeint, w = env(t, x.t0, x.t0 + 0.12, x.t1 - 0.06, x.t1 + 0.18), u = (t - x.t0) / (x.t1 - x.t0), o = tl.sample(x.to, t, {}); toLocal(s, o.x, o.z, tmp); const dy = clamp(Math.atan2(tmp[0], tmp[1]), -1.1, 1.1); C.yaw += (dy * 0.5 * ramp(u, 0.1, 0.5) + ts * 0.35 * (1 - ramp(u, 0.25, 0.55))) * w; P.yaw += dy * 0.15 * w; }
    if (A.feint) { const x = A.feint, w = env(t, x.t0, x.t0 + 0.12, x.t1 - 0.05, x.t1 + 0.16); C.yaw += ts * 0.6 * w * (1 - 0.8 * ramp(t, x.t0 + (x.t1 - x.t0) * 0.55, x.t1)); C.pitch -= 0.10 * w; }
    // Zweikampf
    if (foul) { const w = env(t, foul.t0 - 0.22, foul.t0 + 0.12, foul.t1 - 0.35, foul.t1), jl = Math.sin((t - foul.t0) * 15) * Math.exp(-(t - foul.t0) * 2.6); P.y -= 0.07 * w; P.pitch += (0.20 + 0.05 * jl) * w; C.pitch += 0.12 * w; if (foul.mode === 'reissen') { P.pitch -= 0.30 * ramp(t, foul.t0 + 0.1, foul.t0 + 0.4) * w; P.y -= 0.10 * ramp(t, foul.t0 + 0.15, foul.t0 + 0.6) * w; } }
    if (fouled) { const w = env(t, fouled.t0, fouled.t0 + 0.14, fouled.t1 - 0.35, fouled.t1), k = t - fouled.t0, jl = Math.sin(k * 15) * Math.exp(-k * 2.6); P.pitch += (-0.24 + 0.08 * jl) * w; C.pitch += (-0.20 + 0.08 * jl) * w; C.roll += ts * -0.16 * w; C.yaw += ts * 0.35 * w; P.y -= 0.06 * w; }
    if (A.jubel) { const w = env(t, A.jubel.t0, A.jubel.t0 + 0.3, A.jubel.t1 - 0.4, A.jubel.t1); C.pitch -= 0.16 * w; P.pitch -= 0.06 * w; }
    // Torwartparade: Rumpf neigt sich zum Ball
    let sv = null;
    if (ent.gk && save) {
      const w = env(t, save.t0 - 0.03, save.t0 + 0.15, save.t1 + 0.32, save.t1 + 0.78); toLocal(s, s.x, save.p[2], tmp);
      const l = tmp[0], dir = Math.sign(l) || 1, e = clamp(Math.abs(l), 0, 1.5), y = save.p[1]; sv = { w, l, dir, e, y, kind: save.kind };
      P.roll -= dir * w * clamp(e * 0.52, 0, 0.62) * (y > 1.25 ? 1 : 0.75); C.roll -= dir * w * clamp(e * 0.30, 0, 0.36); P.x += dir * w * Math.min(0.30, e * 0.28);
      if (y < 0.9) { P.y -= w * clamp(0.16 + e * 0.24, 0, 0.44); P.pitch += 0.16 * w; } else if (y < 1.25) P.y -= 0.08 * w;
      if (save.kind === 'kreuz') { P.pitch -= 0.20 * w; C.pitch -= 0.10 * w; }
    }

    // ---------------- Becken nie höher, als die Beine reichen
    // (höchstens 10 cm absenken; was dann noch fehlt, holt der Fuß nach: Ferse hoch, Fuß näher heran)
    if (!airW) {
      const reach = (BODY.thigh + BODY.shin) * h * 0.988, hip = (f) => { const sg = f === 0 ? 1 : -1; return [P.x + sg * BODY.hipW * h * Math.cos(P.yaw), P.z - sg * BODY.hipW * h * Math.sin(P.yaw), -sg * Math.sin(P.roll) * BODY.hipW]; };
      const y0 = P.y; for (let f = 0; f < 2; f++) { const q = pose.feet[f].pos, [hx, hz, hy] = hip(f), r2 = reach * reach - (q.x - hx) ** 2 - (q.z - hz) ** 2; P.y = Math.min(P.y, q.y + (r2 > 0 ? Math.sqrt(r2) : 0.25) + hy); }
      P.y = Math.max(P.y, y0 - 0.10);
      for (let f = 0; f < 2; f++) { const F = pose.feet[f], q = F.pos, [hx, hz, hy] = hip(f), dy = P.y - hy - q.y, L2 = reach * reach - dy * dy, L = Math.hypot(q.x - hx, q.z - hz), m = L2 > 0.01 ? Math.sqrt(L2) : 0.1; if (L > m) { const k = m / L, ex = L - m; q.x = hx + (q.x - hx) * k; q.z = hz + (q.z - hz) * k; q.y += Math.min(0.10, ex * 0.5); F.pitch = Math.max(F.pitch, Math.min(0.9, ex * 4)); F.toe = F.pitch; } }
    }
    P.y = Math.max(0.3, P.y) + airY;
    const py = P.y;

    // ================ Beine in der Luft
    if (airW > 0) {
      const lf = (f, x, y, z, pitch, yaw = 0) => { const q = pose.feet[f]; q.pos.lerp(_t.set(P.x + x, py - y * h, P.z + z), airW); q.pitch = lerp(q.pitch, pitch, airW); q.yaw = lerp(q.yaw, yaw, airW); q.toe = lerp(q.toe, 0, airW); };
      if (block || save) { lf(0, 0.17, 0.80, -0.10, 0.7); lf(1, -0.17, 0.80, -0.10, 0.7); }
      else if (shot) {
        const vr = shot.variant, so = ot === 0 ? 1 : -1, ex = ramp(t, shot.release - 0.05, shot.release + 0.22); // Schere: Schwungbein geht beim Abwurf nach hinten
        if (vr === 'fallwurf') { lf(ot, so * 0.13, 0.76, -0.40, 1.1); lf(th, -so * 0.14, 0.70, -0.46, 1.2); }
        else if (vr === 'flieger') { lf(ot, so * 0.12, lerp(0.80, 0.72, ex), lerp(-0.34, -0.44, ex), 0.9); lf(th, -so * 0.24, lerp(0.44, 0.66, ex), lerp(0.12, -0.22, ex), 0.6, -so * 0.3); }
        else { lf(ot, so * 0.10, lerp(0.83, 0.80, ex), lerp(-0.24, 0.02, ex), lerp(0.9, 0.3, ex)); lf(th, -so * 0.20, lerp(0.47, 0.74, ex), lerp(0.02, -0.24, ex), 0.7, -so * 0.35); }
      }
    }
    if (sv && sv.w > 0) { // Bein zur Ballseite
      const ai = sv.dir > 0 ? 0 : 1, f = pose.feet[ai], o = pose.feet[1 - ai];
      if (sv.kind === 'kreuz') { for (let q = 0; q < 2; q++) { const g = q ? -1 : 1; pose.feet[q].pos.lerp(V(g * 0.52, BODY.ankleH * h + 0.16 + airY, 0.14), sv.w); pose.feet[q].yaw = lerp(pose.feet[q].yaw, g * 0.8, sv.w); } }
      else if (sv.y < 1.25) { const lo = clamp((1.25 - sv.y) / 0.9, 0, 1); f.pos.lerp(V(sv.dir * (0.38 + sv.e * 0.62), BODY.ankleH * h + clamp(sv.y - 0.12, 0.02, 0.55) * lo, 0.16), sv.w); f.yaw = lerp(f.yaw, sv.dir * 1.0, sv.w); f.pitch = lerp(f.pitch, -0.25, sv.w); }
      else { f.pos.lerp(V(sv.dir * (0.26 + sv.e * 0.40), BODY.ankleH * h + 0.05 + airY, 0.04), sv.w * 0.9); o.pitch = lerp(o.pitch, 0.7, sv.w); o.toe = o.pitch; }
    }
    if (A.footblock) { const x = A.footblock, w = env(t, x.t0 - 0.1, x.t0 + 0.12, x.t1, x.t1 + 0.2); toLocal(s, x.p[0], x.p[2], tmp); const f = pose.feet[tmp[0] >= 0 ? 0 : 1]; f.pos.lerp(V(clamp(tmp[0], -0.6, 0.6), BODY.ankleH * h + 0.12, clamp(tmp[1], 0.15, 0.6)), w); f.pitch = lerp(f.pitch, -0.3, w); }

    // ---------------- Stürze
    if (fall) { // nach hinten umgerannt
      const k = t - fall.t0, D = fall.t1 - fall.t0, w = k < 0.55 ? smooth(k / 0.55) : k > D - 0.9 ? smooth((D - k) / 0.9) : 1, lie = env(k, 0.5, 0.75, D - 1.1, D - 0.8) * 0.25;
      P.y = lerp(P.y, 0.15 * h, w); P.z = lerp(P.z, -0.36, w); P.pitch = lerp(P.pitch, -0.60 - lie, w); C.pitch = lerp(C.pitch, -0.25 + lie * 0.6, w); P.roll *= 1 - w; C.roll *= 1 - w; C.yaw *= 1 - w;
      for (let f = 0; f < 2; f++) { const g = f ? -1 : 1, q = pose.feet[f]; q.pos.lerp(V(g * 0.20, BODY.ankleH * h + bell(k, 0.15, 0.7) * 0.25, 0.42 + f * 0.13), w); q.pitch = lerp(q.pitch, -0.35, w); q.toe = 0; }
    }
    if (fallF) { // nach vorn zu Boden gerissen, abstützen, wieder hoch
      const k = t - fallF.t0, D = fallF.t1 - fallF.t0, w = k < 0.6 ? smooth(k / 0.6) : k > D - 1.0 ? smooth((D - k) / 1.0) : 1;
      P.y = lerp(P.y, 0.26 * h, w); P.z = lerp(P.z, 0.10, w); P.pitch = lerp(P.pitch, 1.18, w); C.pitch = lerp(C.pitch, -0.10, w); P.roll = lerp(P.roll, ts * 0.12, w); C.roll *= 1 - w; C.yaw *= 1 - w * 0.7;
      for (let f = 0; f < 2; f++) { const g = f ? -1 : 1, q = pose.feet[f]; q.pos.lerp(V(g * 0.15, 0.11 * h + f * 0.05, -0.62 - f * 0.12), w); q.pitch = lerp(q.pitch, 1.25, w); q.toe = lerp(q.toe, 0.5, w); }
    }

    // ================ Arme
    _qp.setFromEuler(_e.set(P.pitch, P.yaw, P.roll, 'YXZ')); _qc.copy(_qp).multiply(_q.setFromEuler(_e.set(C.pitch, C.yaw, C.roll, 'YXZ')));
    const qs = _q.copy(_qp).slerp(_qc, 0.5), sc = V(0, BODY.spine * h, -0.013).applyQuaternion(_qp).add(V(0, 0.063 * h, -0.008).applyQuaternion(qs)).add(V(P.x, P.y, P.z)); // Brustgelenk
    const qc = _qc.clone(), up = 0.246 * h;
    const ch = (x, y, z) => V(x, y + up, z + 0.02).applyQuaternion(qc).add(sc);   // Punkt relativ zur Schultermitte im Brustraum
    const cd = (x, y, z) => V(x, y, z).applyQuaternion(qc).normalize();
    const S = [ch(BODY.shoulderW * h, 0, 0), ch(-BODY.shoulderW * h, 0, 0)], H = pose.hands;
    for (let q = 0; q < 2; q++) {
      const g = q === 0 ? 1 : -1, ph = phase + (q ? 0.5 : 0), hd = H[q], k = amt * fw;
      const rx = g * lerp(0.075, GT(m, 'wx', ph) + 0.02, k), ry = lerp(-0.535, GT(m, 'wy', ph), k) * h, rz = lerp(0.05, GT(m, 'wz', ph) * amp, k);
      hd.pos.set(S[q].x + rx, S[q].y + ry, S[q].z + rz);
      hd.pole.set(g * lerp(0.35, GT(m, 'ex', ph), k), lerp(-0.2, GT(m, 'ey', ph), k), lerp(-1, GT(m, 'ez', ph), k)).normalize(); hd.pn = null; hd.bend = 0.05; hd.grip = lerp(0.45, 0.75, run);
      if (stance > 0) { // Abwehr- bzw. Torwarthaltung: Hände offen vor/neben dem Körper, federn mit
        const bo = 0.025 * Math.sin(phase * TAU * 2 + q) * amt + 0.012 * Math.sin(br * 1.3 + q * 2);
        const p = ent.gk ? V(g * 0.52, S[q].y + 0.10 + bo, S[q].z + 0.20) : ent.team === 'A' ? V(g * 0.10, S[q].y - 0.17, S[q].z + 0.24) : V(g * (0.43 + 0.03 * Math.sin(br + q)), S[q].y - 0.13 + bo + (q === (i & 1) ? 0.06 : 0), S[q].z + 0.33);
        hd.pos.lerp(p, stance); hd.pole.lerp(V(g * 0.8, -1, -0.35), stance).normalize(); if (stance > 0.4) hd.pn = V(-g * 0.25, 0.1, 1); hd.grip = lerp(hd.grip, 0.18, stance); hd.bend = lerp(hd.bend, -0.35, stance);
      }
    }
    const put = (q, p, w, pole, pn, grip, bend) => { const x = H[q]; x.pos.lerp(p, w); if (pole) x.pole.lerp(pole, w).normalize(); if (w > 0.4 && pn !== undefined) x.pn = pn; if (grip != null) x.grip = lerp(x.grip, grip, w); if (bend != null) x.bend = lerp(x.bend, bend, w); };
    const sg = (q) => q === 0 ? 1 : -1;

    // ---------------- Aktive Abwehr: am Ballführer ein Arm am Wurfarm, die andere Hand an der Hüfte
    if (ent.team === 'D' && !ent.gk && ctx.holder >= 0 && tl.ents[ctx.holder].team === 'A' && stance > 0.3 && !block && !foul) {
      const o = tl.sample(ctx.holder, t, this.o || (this.o = {})); toLocal(s, o.x, o.z, tmp); const lx = tmp[0], lz = tmp[1], dd = Math.hypot(lx, lz), w = stance * ramp(2.3 - dd, 0, 1.1) * ramp(lz, 0, 0.4);
      if (w > 0.01) {
        const l2 = tl.ents[ctx.holder].lefty ? 1 : -1; toLocal(s, o.x + l2 * Math.cos(o.yaw) * 0.32, o.z - l2 * Math.sin(o.yaw) * 0.32, tmp);
        const bi = tmp[0] >= 0 ? 0 : 1, gb = sg(bi), oi = 1 - bi, cl = clamp(lz - 0.12, 0.28, 0.56);
        put(bi, V(clamp(tmp[0], -0.45, 0.45) * 0.6 + gb * 0.16, S[bi].y + 0.26, S[bi].z + cl * 0.72), w, V(gb, -0.7, -0.2), V(0, 0.1, 1), 0.12, -0.4);
        put(oi, V(clamp(lx * 0.7, -0.3, 0.3) - gb * 0.18, S[oi].y - 0.36, S[oi].z + cl), w * 0.9, V(-gb, -0.8, -0.2), V(0, 0, 1), 0.3, -0.6);
      }
    }

    // ---------------- Ball halten / prellen
    const holding = ctx.holder === i; pose.ballLocal = null; pose.ballMode = null; pose.ballOne = 0; pose.ballHand = th;
    if (holding && !shot && !pass) {
      const seg = ctx.seg, since = seg ? t - seg.t0 : 1, gd = Math.hypot(Math.max(0, 20 - s.x), Math.max(0, Math.abs(s.z) - 1.5));
      const canDrib = v > 3.1 && since > 0.42 && !tl.noDribble.includes(i) && !cutW && !A.feint && !A.passfeint && !ent.gk && fw > 0.6 && !fouled;
      const next = tl.nextRelease ? tl.nextRelease(i, t) : 9; // Sekunden bis zum nächsten Pass/Wurf
      if (canDrib && next > 0.75) {
        const ph = ((since - 0.42) / 0.52) % 1, by = BALL_R + (0.90 * h - BALL_R) * Math.abs(Math.cos(Math.PI * clamp(ph, 0, 1))), w = ramp(since, 0.42, 0.6), bx = ts * 0.27, bz = 0.40 + v * 0.02;
        const bp = V(bx, by, bz), near = V(0, S[0].y - 0.2, S[0].z + 0.32).lerp(bp, w); pose.ballLocal = near; pose.ballMode = 'free';
        put(th, V(bx, Math.max(by + 0.12, 0.80 * h), bz - 0.05), w, V(ts, -0.4, -0.8), V(0, -1, 0.1), 0.15, 0.25);
        put(ot, H[ot].pos.clone().lerp(V(-ts * 0.32, S[ot].y - 0.25, 0.30), 0.5), w);
      } else {
        // Ball in beiden Händen; nah am Tor und in Bewegung in der Wurfhand hoch (Torgefahr)
        const aus = ent.team === 'A' && !ent.gk ? ramp(11.2 - gd, 0, 1.6) * ramp(v, 0.6, 1.6) * (1 - cutW) * ramp(since, 0.12, 0.4) : 0;
        const bob = 0.02 * Math.sin(phase * TAU * 2) * amt, bc = ch(ts * 0.07, -0.21 + bob, 0.36);
        for (let q = 0; q < 2; q++) { const g = sg(q), p = bc.clone().add(V(g * 0.115, -0.015, -0.055).applyQuaternion(qc)); put(q, p, 1, cd(g * 0.9, -0.8, -0.25), bc.clone().sub(p), 0.22, 0.1); }
        pose.ballLocal = bc; pose.ballMode = 'two';
        if (aus > 0) { put(th, ch(ts * 0.42, 0.20, -0.10), aus, cd(ts, -0.5, -0.35), cd(ts * -0.2, 0.25, 1), 0.3, -0.35); put(ot, ch(-ts * 0.18, -0.06, 0.38), aus, cd(-ts, -0.6, -0.3), null, 0.3, 0); pose.ballOne = smooth(aus); }
      }
    } else if (ent.team === 'A' && !ent.gk && stance < 0.3 && ctx.holder >= 0 && ctx.holder !== i && v < 3.4 && s.x > 5) {
      const w = 0.75 * (1 - ramp(v, 2.2, 3.4)); // Fangbereitschaft
      for (let q = 0; q < 2; q++) { const g = sg(q); put(q, V(g * 0.17, S[q].y - 0.17 + 0.012 * Math.sin(br + q), S[q].z + 0.33), w, V(g * 0.8, -1, -0.3), V(-g * 0.4, 0, 1), 0.2, -0.2); }
    }

    // ---------------- Täuschung mit Ball
    if (cutW > 0 && holding) {
      const over = A.bodyfeint.kind === 'ueber', sw2 = ramp(cutU, over ? 0.34 : 0.44, over ? 0.92 : 0.82);
      // Körpertäuschung: Ball tief zur Täuschseite, dann eng am Körper auf die andere Seite. Überzieher: Ball in der Wurfhand im Bogen über den Kopf des Gegners.
      let bc;
      if (over) { const an = lerp(-0.35, Math.PI + 0.25, sw2); bc = ch(cs * Math.cos(an) * 0.42, -0.10 + Math.sin(clamp(an, 0, Math.PI)) * 0.68, 0.36 + 0.10 * Math.sin(clamp(an, 0, Math.PI))); }
      else bc = ch(cs * lerp(0.34, -0.30, sw2), -0.26 - 0.07 * Math.sin(Math.PI * sw2), 0.33 - 0.05 * Math.sin(Math.PI * sw2));
      const cur = pose.ballLocal || bc.clone(); cur.lerp(bc, cutW);
      if (over) { const one = env(cutU, 0.22, 0.38, 0.86, 1); for (let q = 0; q < 2; q++) { const g = sg(q), p = cur.clone().add(V(g * 0.115, -0.01, -0.05).applyQuaternion(qc)); if (q === th) p.lerp(cur.clone().add(V(0, -0.10, -0.06)), one); put(q, p, cutW, cd(g, -0.6, -0.2), cur.clone().sub(p), 0.22, 0.1); } put(ot, ch(-ts * 0.34, 0.02, 0.46), one * cutW, cd(-ts, -0.4, -0.2), V(0, 0, 1), 0.3, -0.4); }
      else for (let q = 0; q < 2; q++) { const g = sg(q), p = cur.clone().add(V(g * 0.115, -0.01, -0.05).applyQuaternion(qc)); put(q, p, cutW, cd(g, -0.7, -0.2), cur.clone().sub(p), 0.22, 0.1); }
      pose.ballLocal = cur; pose.ballMode = 'two'; pose.ballOne *= 1 - cutW; Hd.yaw += 0;
    }

    // ---------------- Fangen: beide Hände gehen dem Ball entgegen und geben nach
    if (A.catch && ctx.ballPos) {
      const w = ramp(t, A.catch.t1 - 0.42, A.catch.t1 - 0.12); toLocal(s, ctx.ballPos[0], ctx.ballPos[2], tmp);
      const cen = V(0, S[0].y - 0.05, S[0].z + 0.08), dl = V(tmp[0], ctx.ballPos[1], tmp[1]).sub(cen), L = dl.length() || 1; dl.multiplyScalar(Math.min(1, 0.52 / L)); const tg = cen.add(dl), dir = dl.clone().normalize(), sd2 = V(0, 1, 0).cross(dir).normalize();
      for (let q = 0; q < 2; q++) { const g = sg(q); put(q, tg.clone().addScaledVector(sd2, g * 0.10), w, V(g * 0.8, -1, -0.2), dir.clone().addScaledVector(sd2, -g * 0.5), 0.12, -0.25); }
    }

    // ---------------- Pass
    if (pass) {
      const u0 = (t - pass.t0) / (pass.release - pass.t0), u1 = (t - pass.release) / 0.32, w = ramp(t, pass.t0, pass.t0 + 0.09) * (1 - ramp(u1, 0.6, 1.05));
      const hold = [ts * 0.10, -0.14, 0.34], cock = pass.bounce ? [ts * 0.42, -0.10, -0.08] : [ts * 0.40, 0.17, -0.20], rel = pass.bounce ? [ts * 0.26, -0.18, 0.48] : pass.lob ? [ts * 0.20, 0.44, 0.30] : [ts * 0.17, 0.27, 0.45], fol = [-ts * 0.10, -0.14, 0.46];
      const p = u0 < 1 ? key3(hold, cock, rel, u0, 0.68, 0.72) : lerp3(key3(hold, cock, rel, 1, 0.68, 0.72), u1 < 0.25 ? rel : fol, smooth(u1 < 0.25 ? u1 / 0.25 : (u1 - 0.25) / 0.75), u1 < 0.25 ? null : rel);
      put(th, ch(...p), w, cd(ts, -0.45, -0.45), cd(-ts * 0.15, u0 < 1 ? 0.2 : -0.6, 1), u0 < 1 ? 0.28 : 0.15, u0 < 0.95 ? -0.45 : 0.55);
      put(ot, ch(-ts * 0.16, -0.10, 0.36), w * 0.85, cd(-ts, -0.7, -0.3), null, 0.3, 0);
      if (u0 < 1) { pose.ballMode = 'one'; pose.ballHand = th; }
    }

    // ---------------- Torwurf
    if (shot && shot.variant === 'kempa' && ctx.holder !== i && t < shot.release) {
      const w = ramp(t, shot.t0 - 0.12, shot.t0 + 0.14); for (let q = 0; q < 2; q++) { const g = sg(q); put(q, V(g * 0.13, S[q].y + 0.44, S[q].z + 0.22), w, V(g, -0.6, -0.3), V(-g * 0.3, 0, 1), 0.12, -0.3); }
    } else if (shot) {
      const vr = shot.variant, K = SHOTS[vr] || SHOTS.sprung, tR = shot.release, sc3 = (q) => [ts * q[0], q[1], q[2]], hold = [ts * 0.10, -0.12, 0.34];
      const p = t < tR ? key3(hold, sc3(K.cock), sc3(K.rel), su0, 0.62, 0.80) : lerp3(sc3(K.rel), sc3(K.fol), smooth(su1), null);
      put(th, ch(...p), sw, cd(ts, K.el ?? -0.25, -0.5), cd(-ts * 0.12, t < tR ? 0.25 : -0.5, 1), t < tR ? 0.28 : 0.12, t < tR ? -0.55 : lerp(-0.1, 0.8, su1));
      put(ot, t < tR ? ch(-ts * 0.24, 0.10, 0.44) : ch(-ts * 0.38, -0.18, 0.10), sw * 0.9, cd(-ts, -0.7, -0.3), null, 0.3, 0);
      if (t < tR) { pose.ballMode = 'one'; pose.ballHand = th; }
    }

    // ---------------- Torwart: Hände zum Ball
    if (sv && sv.w > 0) {
      const ai = sv.dir > 0 ? 0 : 1, oi = 1 - ai, tx = sv.l, ty = sv.y, w = sv.w, g = sv.dir;
      if (save.hold) { for (let q = 0; q < 2; q++) { const e = sg(q); put(q, V(tx + e * 0.11, ty, 0.34), w * (1 - ramp(t, save.t1 + 0.12, save.t1 + 0.4)), V(e, -0.8, -0.2), V(-e * 0.4, 0, 1), 0.2, -0.2); } }
      else if (sv.kind === 'kreuz') { for (let q = 0; q < 2; q++) { const e = sg(q); put(q, V(e * 0.62, S[q].y + 0.14, S[q].z + 0.20), w, V(e, -0.5, -0.2), V(0, 0, 1), 0.05, -0.1); } }
      else { put(ai, V(tx, Math.max(0.16, ty), 0.26), w, V(g * 0.3, ty > 1.2 ? -0.8 : 0.6, -0.6), V(0, 0, 1), 0.05, -0.1); if (ty > 1.3 && sv.e < 0.75) put(oi, V(tx - g * 0.20, ty, 0.28), w, V(-g, -0.6, -0.2), V(0, 0, 1), 0.05, -0.1); else put(oi, V(P.x - g * 0.50, S[oi].y + 0.05, S[oi].z + 0.22), w, V(-g, -0.6, -0.2), V(0, 0, 1), 0.1, 0); }
    }

    // ---------------- Block, Abfangen, Antäuschen, Passtäuschung
    if (block) { const w = env(t, block.t0 - 0.15, block.t0 + 0.05, block.t1, block.t1 + 0.3); for (let q = 0; q < 2; q++) { const g = sg(q); put(q, block.low ? V(g * 0.34, S[q].y - 0.50, S[q].z + 0.36) : V(g * 0.13, S[q].y + 0.53, S[q].z + 0.16), w, V(g, -0.3, -0.5), V(0, 0, 1), 0.05, -0.05); } }
    if (A.reach) { const x = A.reach, w = env(t, x.t0 - 0.12, x.t0 + 0.15, x.t1, x.t1 + 0.28); toLocal(s, x.p[0], x.p[2], tmp); const q = tmp[0] >= 0 ? 0 : 1, dl = V(tmp[0], clamp(x.p[1], 0.6, 2.6), Math.max(0.12, tmp[1])).sub(S[q]); dl.setLength(Math.min(0.54, dl.length())); put(q, dl.add(S[q]), w, V(sg(q), -0.4, -0.4), V(0, 0.1, 1), 0.08, -0.1); }
    if (A.passfeint && holding) { const x = A.passfeint, w = env(t, x.t0, x.t0 + 0.12, x.t1 - 0.06, x.t1 + 0.18), u = clamp((t - x.t0) / (x.t1 - x.t0), 0, 1), p = key3([ts * 0.40, 0.17, -0.18], [ts * 0.16, 0.24, 0.40], [ts * 0.34, 0.08, 0.02], u, 0.45, 0.60); put(th, ch(...p), w, cd(ts, -0.45, -0.4), cd(0, 0.1, 1), 0.5, u < 0.4 ? -0.4 : 0.25); put(ot, ch(-ts * 0.12, 0.02, 0.40), w * 0.8); pose.ballMode = 'one'; pose.ballHand = th; pose.ballOne = 1; }
    if (A.feint && holding) { const x = A.feint, w = env(t, x.t0, x.t0 + 0.12, x.t1 - 0.05, x.t1 + 0.16), u = clamp((t - x.t0) / (x.t1 - x.t0), 0, 1), p = key3([ts * 0.42, 0.24, -0.22], [ts * 0.28, 0.42, 0.12], [ts * 0.40, 0.20, -0.16], u, 0.55, 0.72); put(th, ch(...p), w, cd(ts, -0.3, -0.4), cd(0, 0.2, 1), 0.4, -0.4); pose.ballMode = 'one'; pose.ballHand = th; pose.ballOne = 1; }

    // ---------------- Foul: richtig zupacken – ein Arm um Hüfte/Brust, die andere Hand am Wurfarm
    if (foul) {
      const w = env(t, foul.t0 - 0.22, foul.t0 + 0.12, foul.t1 - 0.35, foul.t1), o = tl.sample(foul.on, t, {}), l2 = tl.ents[foul.on].lefty ? 1 : -1; toLocal(s, o.x, o.z, tmp); const ox = tmp[0], oz = tmp[1];
      toLocal(s, o.x + l2 * Math.cos(o.yaw) * 0.30, o.z - l2 * Math.sin(o.yaw) * 0.30, tmp); const bi = tmp[0] >= ox ? 0 : 1, gb = sg(bi), oi = 1 - bi, dn = foul.mode === 'reissen' ? ramp(t, foul.t0 + 0.12, foul.t0 + 0.55) * 0.40 : 0;
      put(bi, V(tmp[0] * 0.95, S[bi].y + (foul.mode === 'reissen' ? 0.12 : -0.04) - dn, Math.max(0.24, tmp[1])), w, V(gb, -0.5, -0.1), V(-gb * 0.6, 0, 0.8), 0.7, -0.1);
      put(oi, V(ox + gb * 0.05, S[oi].y - 0.30 - dn, Math.max(0.26, oz + 0.10)), w, V(-gb, -0.5, 0), V(gb, 0, 0.2), 0.7, 0.3);
    }
    if (fouled && !fallF) { const w = env(t, fouled.t0, fouled.t0 + 0.14, fouled.t1 - 0.35, fouled.t1); if (!holding) put(th, ch(ts * 0.50, 0.16, -0.12), w * 0.8, null, null, 0.2); put(ot, ch(-ts * 0.52, 0.02, 0.18), w * 0.8, null, null, 0.2); }
    if (fall) { const k = t - fall.t0, D = fall.t1 - fall.t0, w = k < 0.55 ? smooth(k / 0.5) : k > D - 0.9 ? smooth((D - k) / 0.9) : 1; for (let q = 0; q < 2; q++) { const g = sg(q); put(q, V(g * 0.36, 0.05, -0.62), w, V(g, 0.4, -0.5), V(0, -1, 0.1), 0.1, -1.1); } }
    if (fallF) { const k = t - fallF.t0, D = fallF.t1 - fallF.t0, w = k < 0.6 ? smooth(k / 0.5) : k > D - 1.0 ? smooth((D - k) / 1.0) : 1; for (let q = 0; q < 2; q++) { const g = sg(q); put(q, V(g * 0.30, 0.05, 0.72), w, V(g, 0.6, -0.3), V(0, -1, 0.1), 0.1, -0.9); } }

    // ---------------- Jubel
    if (A.jubel) { const x = A.jubel, w = env(t, x.t0, x.t0 + 0.3, x.t1 - 0.4, x.t1), pu = 0.06 * Math.sin((t - x.t0) * 9); for (let q = 0; q < 2; q++) { const g = sg(q); if (x.big || q === th) put(q, V(g * 0.32, S[q].y + 0.40 + pu, S[q].z + 0.10), w, V(g, -0.4, 0), V(0, 0, 1), 1.1, 0); } }

    // ---------------- Schiedsrichter: Pfiff und Handzeichen
    if (A.whistle) {
      const x = A.whistle, k = t - x.t0, w1 = env(t, x.t0 - 0.12, x.t0 + 0.06, x.t0 + 0.5, x.t0 + 0.7), w2 = env(t, x.t0 + 0.35, x.t0 + 0.7, x.t1 - 0.3, x.t1);
      put(1, V(-0.03, S[1].y + 0.13, S[1].z + 0.15), w1, V(-1, -0.6, 0), V(0, 0, -1), 0.9, 0.2);
      if (x.kind === 'goal') { put(0, V(0.20, S[0].y + 0.53, S[0].z + 0.06), w2, V(1, -0.2, 0), V(0, 0, 1), 0.05, 0); }
      else if (x.kind === '7m') put(1, V(-0.10, S[1].y - 0.22, S[1].z + 0.50), w2, V(-1, -0.3, 0), V(0, -1, 0), 0.05, 0);         // zeigt auf die 7-m-Linie
      else if (x.kind === 'schritte') for (let q = 0; q < 2; q++) { const an = k * 9 + q * Math.PI; put(q, V(sg(q) * 0.05, S[q].y - 0.15 + Math.sin(an) * 0.10, S[q].z + 0.34 + Math.cos(an) * 0.10), w2, V(sg(q), -0.4, 0), null, 1, 0); } // Unterarme drehen
      else if (x.kind === 'stuermer') { put(0, V(0.02, S[0].y - 0.10, S[0].z + 0.30), w2, V(1, 0, 0), null, 0.1); put(1, V(-0.12, S[1].y - 0.12, S[1].z + 0.36 + 0.06 * Math.sin(k * 12)), w2, V(-1, 0, 0), null, 1.2); }
      else if (x.kind === 'fuss') { put(1, V(-0.14, S[1].y - 0.62, 0.20), w2, V(-1, 0, -0.4), V(1, 0, 0), 0.1); P.pitch += 0.15 * w2; }
      else put(0, V(0.66, S[0].y + 0.03, S[0].z + 0.10), w2, V(0, -1, -0.4), V(0, -1, 0), 0.05, 0);                              // Richtung Freiwurf
    }

    // ---------------- Kopf: Blick zum Ball
    toLocal(s, s.lookX, s.lookZ, tmp);
    if (fall || fallF) { Hd.yaw = 0; Hd.pitch = fallF ? -0.6 : 0.5; }
    else {
      const hy = wrap(Math.atan2(tmp[0], tmp[1]) - P.yaw - C.yaw), dist = Math.hypot(tmp[0], tmp[1]), by = ctx.ballY ?? 1.2;
      Hd.yaw = clamp(Math.abs(hy) > 2.4 ? 0 : hy, -1.15, 1.15); Hd.pitch = clamp(-(P.pitch + C.pitch) * 0.92 + clamp(Math.atan2(1.65 - by, Math.max(0.8, dist)) * 0.7, -0.5, 0.5), -0.85, 0.7);
      if (cutW > 0) Hd.yaw = clamp(Hd.yaw + cs * 0.4 * (1 - ramp(cutU, 0.4, 0.6)) * cutW, -1.2, 1.2);
      if (holding && !shot && v > 2.5) Hd.yaw *= 0.7;
    }
    void bel; void PALM;
    return s;
  }
}
/** Zeitfenster der Aktionen: Vorlauf, Nachlauf */
const WIN = { reach: [0.12, 0.3], footblock: [0.1, 0.2], passfeint: [0, 0.2], bodyfeint: [0, 0.24], block: [0.15, 0.32], feint: [0, 0.18], foul: [0.25, 0], fouled: [0, 0], fall: [0, 0], fallF: [0, 0], whistle: [0.12, 0], shot: [0.3, 0.7], pass: [0, 0.36], catch: [0, 0.02], save: [0.05, 0.8], jubel: [0, 0] };
/** Wurfarten: Handgelenk relativ zur Schultermitte im Brustraum (x = zur Wurfseite), Rumpfdrehung, Bogenspannung, Seitneigung */
const SHOTS = {
  sprung:    { cock: [0.44, 0.24, -0.24], rel: [0.24, 0.50, 0.22], fol: [-0.10, -0.22, 0.44], tA: 0.95, tB: -0.55, arch: 0.26, roll: 0.10 },
  kempa:     { cock: [0.38, 0.32, -0.16], rel: [0.22, 0.50, 0.22], fol: [-0.06, -0.15, 0.44], tA: 0.6, tB: -0.5, arch: 0.22, roll: 0.08 },
  flieger:   { cock: [0.44, 0.27, -0.24], rel: [0.20, 0.44, 0.34], fol: [-0.12, -0.18, 0.44], tA: 0.95, tB: -0.6, arch: 0.24, roll: 0.26 },
  dreher:    { cock: [0.52, 0.06, -0.14], rel: [0.40, 0.10, 0.36], fol: [-0.18, -0.10, 0.40], tA: 0.95, tB: -0.75, arch: 0.10, roll: 0.30, el: -0.6 },
  heber:     { cock: [0.40, 0.22, -0.16], rel: [0.20, 0.46, 0.28], fol: [0.14, 0.40, 0.36], tA: 0.7, tB: -0.1, arch: 0.14, roll: 0.06 },
  aufsetzer: { cock: [0.44, 0.24, -0.24], rel: [0.26, 0.42, 0.32], fol: [-0.12, -0.30, 0.42], tA: 0.95, tB: -0.6, arch: 0.26, roll: 0.08 },
  unterarm:  { cock: [0.54, -0.16, -0.18], rel: [0.52, -0.26, 0.26], fol: [-0.12, -0.04, 0.44], tA: 1.05, tB: -0.75, arch: 0.02, roll: -0.42, el: -0.2 },
  fallwurf:  { cock: [0.42, 0.20, -0.18], rel: [0.24, 0.36, 0.38], fol: [0.0, -0.20, 0.44], tA: 0.75, tB: -0.45, arch: 0.10, roll: 0.05 },
  '7m':      { cock: [0.44, 0.22, -0.24], rel: [0.24, 0.47, 0.28], fol: [-0.12, -0.24, 0.42], tA: 0.95, tB: -0.6, arch: 0.20, roll: 0.08 },
  stand:     { cock: [0.44, 0.24, -0.24], rel: [0.24, 0.50, 0.24], fol: [-0.12, -0.20, 0.42], tA: 0.95, tB: -0.6, arch: 0.22, roll: 0.12 },
};
const mix = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
/** drei Stützstellen: bis u1 von a nach b, halten bis u2, dann nach c */
function key3(a, b, c, u, u1, u2) { return u < u1 ? mix(a, b, smooth(u / u1)) : u < u2 ? b : mix(b, c, Math.pow((u - u2) / (1 - u2), 1.6)); }
function lerp3(a, b, u, via) { if (via) a = via; return mix(a, b, u); }

// ----------------------------------------------------------------------------- Deko-Posen (Bank, Trainer)
/** Sitzende Haltung auf der Bank (variant 0 aufrecht, 1 nach vorn gebeugt, 2 zurückgelehnt) */
export function sitPose(p, variant = 0, h = 1) {
  const P = p.pelvis, C = p.chest;
  P.x = 0; P.z = 0; P.y = 0.5; P.yaw = 0; P.roll = 0;
  P.pitch = variant === 1 ? 0.38 : variant === 2 ? -0.12 : 0.06;
  C.pitch = variant === 1 ? 0.2 : 0.02; C.yaw = 0; C.roll = 0;
  p.head.yaw = (variant - 1) * 0.25; p.head.pitch = variant === 1 ? -0.25 : 0.05;
  const fz = variant === 1 ? 0.36 : variant === 2 ? 0.5 : 0.42;
  for (let f = 0; f < 2; f++) { const side = f === 0 ? 1 : -1; p.feet[f].pos.set(side * 0.14, BODY.ankleH * h, fz + (variant === 2 ? side * 0.06 : 0)); p.feet[f].yaw = side * 0.12; p.feet[f].pitch = 0; p.feet[f].toe = 0; p.feet[f].roll = 0; }
  for (let a = 0; a < 2; a++) {
    const side = a === 0 ? 1 : -1, H = p.hands[a];
    if (variant === 1) H.pos.set(side * 0.05, 0.66, 0.44);
    else if (variant === 2) H.pos.set(side * 0.3, 0.5, -0.06);
    else H.pos.set(side * 0.17, 0.6, 0.3);
    H.pole.set(side, -0.3, -1).normalize(); H.pn = null; H.bend = 0; H.grip = 0.45;
  }
  return p;
}

/** Stehender Trainer mit wechselnden Gesten (Arme verschränkt, zeigen, Hände in die Hüfte, klatschen) */
export function coachPose(p, t, h = 1) {
  const P = p.pelvis, C = p.chest;
  const cyc = t % 12;
  P.x = 0.03 * Math.sin(t * 0.7); P.z = 0; P.y = STAND_Y * h - 0.015 + 0.005 * Math.sin(t * 1.9); P.yaw = 0.06 * Math.sin(t * 0.5); P.roll = 0.02 * Math.sin(t * 0.7); P.pitch = 0.03;
  C.pitch = 0.02; C.yaw = 0.15 * Math.sin(t * 0.33); C.roll = 0;
  p.head.yaw = 0.5 * Math.sin(t * 0.4); p.head.pitch = 0.08;
  for (let f = 0; f < 2; f++) { const side = f === 0 ? 1 : -1; p.feet[f].pos.set(side * 0.15, BODY.ankleH * h, side * 0.05); p.feet[f].yaw = side * 0.15; p.feet[f].pitch = 0; p.feet[f].toe = 0; p.feet[f].roll = 0; }
  const sh = 1.41 * h;
  const w1 = env(cyc, 0, 0.6, 3.6, 4.2), w2 = env(cyc, 4.0, 4.4, 5.6, 6.1), w3 = env(cyc, 6.0, 6.5, 8.8, 9.3), w4 = env(cyc, 9.2, 9.5, 10.6, 11.0);
  for (let a = 0; a < 2; a++) {
    const side = a === 0 ? 1 : -1, H = p.hands[a];
    const rest = V(side * 0.24, sh - 0.6, 0.04);
    const crossed = V(-side * 0.11, sh - 0.25, 0.2);
    const point = a === 0 ? V(0.4, sh + 0.05, 0.5) : rest.clone();
    const hips = V(side * 0.24, sh - 0.43, -0.02);
    const clap = V(side * (0.03 + 0.06 * Math.abs(Math.sin(t * 9))), sh - 0.2, 0.32);
    const pos = rest.clone();
    pos.lerp(crossed, w1); pos.lerp(point, w2); pos.lerp(hips, w3); pos.lerp(clap, w4);
    H.pos.copy(pos);
    H.pole.set(side, -0.4, w3 > 0.5 ? 0.6 : -0.8).normalize(); H.pn = null; H.bend = 0; H.grip = 0.35;
  }
  return p;
}
