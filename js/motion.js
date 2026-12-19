// Pose-Berechnung aus der Zeitachse: Gang mit festen Fußaufsätzen (kein Rutschen), Abwehrhaltung,
// Pass, Fangen, Sprungwurf, Dreher, Heber, Fallwurf, 7 m, Torwartparaden, Sperre.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './config.js';
import { STAND_Y, BODY } from './human.js';
import { flightPos, stepLength, dutyFactor, gaitDir } from './sim.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const bell = (t, a, b) => (t <= a || t >= b) ? 0 : Math.sin(Math.PI * (t - a) / (b - a));
const ramp = (t, a, b) => smooth((t - a) / (b - a));
const env = (t, a, b, c, d) => Math.min(ramp(t, a, b), 1 - ramp(t, c, d));
const lerpV = (out, a, b, t) => out.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));

export function makePose() {
  return {
    pelvis: { x: 0, y: STAND_Y, z: 0, pitch: 0, roll: 0, yaw: 0 }, chest: { pitch: 0, roll: 0, yaw: 0 }, head: { yaw: 0, pitch: 0 },
    feet: [{ pos: V(), yaw: 0, pitch: 0, roll: 0 }, { pos: V(), yaw: 0, pitch: 0, roll: 0 }],
    hands: [{ pos: V(), pole: V(), palm: null, bend: 0 }, { pos: V(), pole: V(), palm: null, bend: 0 }],
    ballLocal: null, ballMode: null,
  };
}

/** Rechnet Weltpunkt in den Lokalraum der Figur (Blick +Z) */
function toLocal(s, wx, wz, out) {
  const dx = wx - s.x, dz = wz - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  out[0] = dx * c - dz * n; out[1] = dx * n + dz * c; return out;
}

export class Motion {
  constructor(tl) { this.tl = tl; this.cache = tl.ents.map(() => new Map()); this.s = {}; this._l = [0, 0]; }
  reset(tl) { this.tl = tl; this.cache = tl.ents.map(() => new Map()); }

  /** Fußaufsatzpunkt k (Welt) – gecacht, solange in der Vergangenheit der Aufzeichnung */
  plant(i, k, off, side) {
    const key = k * 2 + (side > 0 ? 0 : 1);
    const c = this.cache[i].get(key);
    if (c) return c;
    const tl = this.tl;
    const tP = tl.timeAtPhase(i, k + off);
    const sp = tl.sample(i, tP, {});
    const v = Math.hypot(sp.vx, sp.vz);
    let dx, dz;
    if (v > 0.25) { dx = sp.vx / v; dz = sp.vz / v; } else { dx = Math.sin(sp.yaw); dz = Math.cos(sp.yaw); }
    // Fuß landet so vor dem Körper, dass die Stützphase mittig unter dem Becken liegt
    const [lat, back] = gaitDir(sp.vx, sp.vz, sp.yaw);
    const cyc = 2 * stepLength(sp.spd, lat, back, sp.stance), D = dutyFactor(sp.spd) * cyc;
    const fo = clamp(D * 0.45, 0.03, 0.5);
    const w = 0.1 + 0.09 * sp.stance;
    // links (+X lokal) in Weltkoordinaten
    const lx = Math.cos(sp.yaw), lz = -Math.sin(sp.yaw);
    // Abwehr: vorderer Fuß leicht versetzt (Schrittstellung)
    const stag = sp.stance * 0.08 * side;
    const r = {
      x: sp.x + dx * fo * (v > 0.25 ? 1 : 0) + lx * side * w + Math.sin(sp.yaw) * stag,
      z: sp.z + dz * fo * (v > 0.25 ? 1 : 0) + lz * side * w + Math.cos(sp.yaw) * stag,
      yaw: sp.yaw + side * 0.1,
      t: tP,
    };
    if (tP < tl.duration - 0.05) this.cache[i].set(key, r);
    return r;
  }

  /**
   * Pose der Figur i zur Zeit t berechnen.
   * ctx: { holder, ballSeg, ballPos (Welt [x,y,z] bei Flug) }
   */
  compute(i, t, pose, ctx, human) {
    const tl = this.tl, ent = tl.ents[i];
    const s = tl.sample(i, t, this.s);
    const h = human.s; // Körpergröße
    const run = clamp((s.spd - 1.6) / 3.2, 0, 1);
    const moving = clamp(s.spd / 1.2, 0, 1);
    const stance = clamp(s.stance, 0, 1);
    const lefty = !!ent.lefty;
    const throwSide = lefty ? 0 : 1; // Index der Wurfhand (0 = links, 1 = rechts)
    const ts = throwSide === 0 ? 1 : -1; // Vorzeichen der Wurfseite in lokal X

    // ---------------- Aktionen ermitteln
    let fall = null, foot = null, shot = null, pass = null, catchA = null, save = null, block = null, feint = null, foul = null, fouled = null, whistle = null, reach = null, pfeint = null, bfeint = null;
    for (const a of tl.actions[i]) {
      if (a.t0 > t + 0.5) continue;
      if (a.type === 'reach' && t >= a.t0 - 0.1 && t <= a.t1 + 0.25) reach = a;
      else if (a.type === 'footblock' && t >= a.t0 - 0.1 && t <= a.t1 + 0.2) foot = a;
      else if (a.type === 'passfeint' && t >= a.t0 && t <= a.t1 + 0.15) pfeint = a;
      else if (a.type === 'bodyfeint' && t >= a.t0 && t <= a.t1 + 0.1) bfeint = a;
      else
      if (a.type === 'block' && t >= a.t0 - 0.15 && t <= a.t1 + 0.3) block = a;
      else if (a.type === 'feint' && t >= a.t0 && t <= a.t1 + 0.15) feint = a;
      else if (a.type === 'foul' && t >= a.t0 - 0.1 && t <= a.t1) foul = a;
      else if (a.type === 'fouled' && t >= a.t0 && t <= a.t1) fouled = a;
      else if (a.type === 'fall' && t >= a.t0 && t <= a.t1) fall = a;
      else if (a.type === 'whistle' && t >= a.t0 - 0.1 && t <= a.t1) whistle = a;
      else
      if (a.type === 'shot' && t >= a.t0 - 0.25 && t <= a.land + 0.6) shot = a;
      else if (a.type === 'pass' && t >= a.t0 && t <= a.release + 0.35) pass = a;
      else if (a.type === 'catch' && t >= a.t1 - 0.45 && t <= a.t1 + 0.25) catchA = a;
      else if (a.type === 'save' && t >= a.t0 - 0.05 && t <= a.t1 + 0.7) save = a;
    }

    // ---------------- Becken
    const phase = s.phase;
    const gaitAmt = moving;
    const bob = (0.012 + 0.03 * run) * Math.cos(phase * TAU * 2) * gaitAmt;
    let airY = 0, airW = 0;
    if (block && !block.low) { const u = (t - block.t0) / (block.t1 - block.t0); if (u > 0 && u < 1) { airY = 4 * 0.32 * u * (1 - u); airW = clamp(Math.min(u * 6, (1 - u) * 6), 0, 1); } }
    if (shot && shot.jump) {
      const T = shot.land - shot.t0, u = (t - shot.t0) / T;
      const H = shot.variant === 'fallwurf' ? 0.34 : shot.variant === 'heber' ? 0.4 : shot.variant === 'flieger' ? 0.55 : shot.into ? 0.44 : 0.48;
      if (u > 0 && u < 1) { airY = 4 * H * u * (1 - u); airW = clamp(Math.min(u * 6, (1 - u) * 6), 0, 1); }
    }
    const crouchPre = shot && shot.jump ? bell(t, shot.t0 - 0.18, shot.t0 + 0.04) * 0.1 + bell(t, shot.land - 0.03, shot.land + 0.3) * 0.16 : 0;
    const base = STAND_Y * h;
    let pelY = base - 0.015 - stance * (ent.gk ? 0.14 : 0.17) - run * 0.06 + bob - crouchPre + airY;
    const P = pose.pelvis;
    P.x = 0; P.z = 0;
    P.pitch = 0.04 + run * 0.13 + stance * (ent.gk ? 0.12 : 0.22);
    P.roll = 0.035 * Math.sin(phase * TAU) * gaitAmt * (1 - run * 0.5);
    P.yaw = 0.13 * Math.sin(phase * TAU) * gaitAmt;
    const C = pose.chest;
    C.pitch = 0.03 + run * 0.06 + stance * 0.08;
    C.yaw = -P.yaw * 1.5; C.roll = -P.roll * 0.6;

    // ---------------- Füße (Gang)
    const duty = dutyFactor(s.spd);
    const tmp = this._l;
    for (let f = 0; f < 2; f++) {
      const side = f === 0 ? 1 : -1, off = f === 0 ? 0 : 0.5;
      const u = phase - off, k = Math.floor(u), fr = u - k;
      const A = this.plant(i, k, off, side);
      const foot = pose.feet[f];
      let wx, wz, y = BODY.ankleH * h, yaw, pitch = 0;
      if (fr < duty) {
        wx = A.x; wz = A.z; yaw = A.yaw;
        // Ferse heben gegen Ende der Stützphase
        pitch = -0.55 * run * ramp(fr, duty * 0.55, duty);
        y += 0.04 * run * ramp(fr, duty * 0.6, duty);
      } else {
        const B = this.plant(i, k + 1, off, side);
        const a = (fr - duty) / (1 - duty), e = smooth(a);
        wx = lerp(A.x, B.x, e); wz = lerp(A.z, B.z, e); yaw = A.yaw + wrap(B.yaw - A.yaw) * e;
        y += (0.05 + 0.17 * run) * Math.sin(Math.PI * Math.pow(a, 0.8)) * Math.min(1, Math.hypot(B.x - A.x, B.z - A.z) * 4);
        pitch = lerp(-0.6 * run, 0.15 * run, a);
      }
      toLocal(s, wx, wz, tmp);
      foot.pos.set(tmp[0], y, tmp[1]);
      foot.yaw = wrap(yaw - s.yaw); foot.pitch = pitch; foot.roll = 0;
    }
    // Abstand Hüfte–Fuß begrenzen: Becken absenken, falls Füße zu weit weg
    {
      const reach = (BODY.thigh + BODY.shin) * h * 0.985;
      let maxY = pelY;
      for (let f = 0; f < 2; f++) {
        const ft = pose.feet[f].pos, hx = (f === 0 ? 1 : -1) * BODY.hipW * h;
        const dx = ft.x - hx, dz = ft.z;
        const dy2 = reach * reach - dx * dx - dz * dz;
        const yMax = ft.y + (dy2 > 0 ? Math.sqrt(dy2) : 0);
        if (!airW) maxY = Math.min(maxY, yMax);
      }
      if (!airW) pelY = Math.min(pelY, maxY);
    }
    P.y = pelY;

    // ---------------- Schulterpunkte (genähert, Körper-lokal)
    const shY = pelY + (BODY.spine + 0.33) * h * Math.cos(P.pitch + C.pitch);
    const shZ = (BODY.spine + 0.33) * h * Math.sin(P.pitch + C.pitch);
    const S = [V(BODY.shoulderW * h, shY, shZ), V(-BODY.shoulderW * h, shY, shZ)];
    const H = pose.hands;
    // Grundhaltung der Arme
    for (let a = 0; a < 2; a++) {
      const side = a === 0 ? 1 : -1;
      const sw = -Math.cos(phase * TAU) * side; // Arm gegengleich zum Bein
      const hand = H[a];
      // Gehen: gestreckt, Laufen: angewinkelt
      const walk = V(side * 0.06, -0.52 * h + Math.abs(sw) * 0.03, sw * 0.2 * moving + 0.03);
      const runP = V(side * 0.07, -0.31 * h + 0.13 * Math.max(0, sw), 0.06 + sw * 0.22);
      const def = V(side * (ent.gk ? 0.46 : 0.27), ent.gk ? 0.12 : 0.02, ent.gk ? 0.18 : 0.3);
      const p = lerpV(V(), walk, runP, run);
      lerpV(p, p, def, stance * (ent.gk ? 1 : 0.9));
      hand.pos.copy(S[a]).add(p);
      hand.pole.set(side * 0.25, -0.35, -1).normalize();
      if (stance > 0.5) hand.pole.set(side * 1, -0.8, -0.3).normalize();
      hand.palm = null; hand.bend = 0;
      if (stance > 0.4 && !ent.gk) { hand.palm = -side * 0.2; }
      if (ent.gk) { hand.palm = Math.PI * 0.0 - side * 0.2; hand.bend = -0.3; }
    }

    // ---------------- Aktive Abwehr: am Ballführer Blockarm hoch (auf seiner Wurfseite), andere Hand am Gegner
    if (ent.team === 'B' && !ent.gk && ctx.holder >= 0 && tl.ents[ctx.holder]?.team === 'A' && stance > 0.3) {
      const o = tl.sample(ctx.holder, t, this.o || (this.o = {}));
      toLocal(s, o.x, o.z, tmp);
      const lx = tmp[0], lz = tmp[1], d = Math.hypot(lx, lz);
      const w = stance * clamp((2.1 - d) / 0.8, 0, 1) * clamp((lz - 0.1) / 0.3, 0, 1);
      if (w > 0.01) {
        const lefty2 = !!tl.ents[ctx.holder].lefty, c = Math.cos(o.yaw), n = Math.sin(o.yaw), sg = lefty2 ? 1 : -1;
        toLocal(s, o.x + sg * c * 0.3, o.z - sg * n * 0.3, tmp);
        const bi = tmp[0] >= 0 ? 0 : 1, bsd = bi === 0 ? 1 : -1, oi = 1 - bi;
        H[bi].pos.lerp(V(bsd * 0.24, shY + 0.52, shZ + 0.26), w); H[bi].pole.set(bsd, -0.3, -0.4).normalize(); H[bi].palm = -bsd * 0.1;
        const reachZ = clamp(lz - 0.3, 0.25, 0.55);
        H[oi].pos.lerp(V(clamp(lx * 0.5, -0.25, 0.25) - bsd * 0.12, shY - 0.38, shZ + reachZ), w * 0.85); H[oi].pole.set(-bsd, -0.7, -0.3).normalize();
      }
    }

    // ---------------- Ball halten
    const holding = ctx.holder === i;
    pose.ballLocal = null; pose.ballMode = null; pose.ballOne = 0;
    if (holding && !shot && !pass) {
      const oneW = ramp(s.spd, 2.1, 3.1);
      const B = V(0, shY - 0.15, shZ + 0.34);
      for (let a = 0; a < 2; a++) {
        const side = a === 0 ? 1 : -1;
        const two = V(B.x + side * 0.115, B.y - 0.02, B.z - 0.02);
        if (a === throwSide) { const one = V(ts * 0.14, -0.2, 0.25).add(S[throwSide]); H[a].pos.lerpVectors(two, one, oneW); H[a].palm = lerp(side * 1.4, ts * 1.4, oneW); H[a].bend = lerp(0.1, 0.2, oneW); H[a].pole.set(side, -0.7, -0.4).normalize(); }
        else { H[a].pos.lerpVectors(two, H[a].pos, oneW); if (oneW < 0.5) { H[a].pole.set(side, -0.7, -0.4).normalize(); H[a].palm = side * 1.4; } }
      }
      pose.ballLocal = B; pose.ballMode = 'two'; pose.ballOne = oneW; pose.ballHand = throwSide;
      // Wurfauslage: nah am Tor und in Bewegung → Ball hoch in der Wurfhand (Torgefahr)
      const gd = Math.hypot(Math.max(0, 20 - s.x), Math.max(0, Math.abs(s.z) - 1.5));
      const aus = ramp(10.8 - gd, 0, 1.4) * ramp(s.spd, 0.7, 1.6);
      if (aus > 0 && ent.team === 'A') {
        const hp = H[throwSide];
        hp.pos.lerp(V(ts * 0.2, 0.26, -0.06).add(S[throwSide]), aus); hp.pole.set(ts, -0.4, -0.7).normalize(); hp.palm = lerp(hp.palm ?? 0, ts * 0.3, aus); hp.bend = lerp(hp.bend, -0.45, aus);
        pose.ballOne = Math.max(pose.ballOne, aus);
        C.yaw += ts * 0.25 * aus;
      }
    } else if (ent.team === 'A' && !ent.gk && ctx.holder >= 0 && ctx.holder !== i && s.spd < 3) {
      // Fangbereitschaft: Hände leicht vor der Brust, wenn ein Mitspieler den Ball hat
      const w = 0.55 * (1 - ramp(s.spd, 1.8, 3));
      for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; H[a].pos.lerp(V(side * 0.17, -0.12, 0.26).add(S[a]), w); }
    }

    // ---------------- Fangen
    if (catchA && ctx.ballPos) {
      const w = ramp(t, catchA.t1 - 0.42, catchA.t1 - 0.12) * (1 - ramp(t, catchA.t1 + 0.05, catchA.t1 + 0.25));
      if (w > 0) {
        toLocal(s, ctx.ballPos[0], ctx.ballPos[2], tmp);
        const bl = V(tmp[0], ctx.ballPos[1], tmp[1]);
        // Hände nur bis Armlänge vor die Brust
        const cen = V(0, shY - 0.05, shZ + 0.1);
        const d = bl.clone().sub(cen); const L = d.length(); if (L > 0.6) d.multiplyScalar(0.6 / L);
        const tgt = cen.add(d);
        for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; const p = V(tgt.x + side * 0.11, tgt.y, tgt.z); lerpV(H[a].pos, H[a].pos, p, w); H[a].pole.set(side, -0.8, -0.3).normalize(); H[a].palm = side * 1.4; }
        C.yaw += clamp(Math.atan2(tmp[0], tmp[1]) * 0.4, -0.5, 0.5) * w;
      }
    }

    // ---------------- Pass
    if (pass) {
      const u0 = (t - pass.t0) / (pass.release - pass.t0); // 0..1 Ausholen
      const u1 = (t - pass.release) / 0.3;                  // 0..1 Nachschwung
      const hp = H[throwSide], other = H[1 - throwSide];
      const cock = V(ts * 0.26, 0.2, -0.26), rel = V(ts * 0.1, 0.22, 0.42), fol = V(-ts * 0.08, -0.2, 0.33);
      const p = V();
      if (u0 < 1) { const holdP = V(ts * 0.12, -0.15, 0.3); lerpV(p, holdP, cock, smooth(u0 * 1.25)); if (u0 > 0.8) lerpV(p, cock, rel, (u0 - 0.8) / 0.2 * 0.5); }
      else lerpV(p, lerpV(V(), cock, rel, 0.5), u1 < 0.35 ? rel : fol, u1 < 0.35 ? u1 / 0.35 : (u1 - 0.35) / 0.65);
      const w = (1 - ramp(u1, 0.6, 1)) * ramp(t, pass.t0, pass.t0 + 0.1);
      lerpV(hp.pos, hp.pos, p.add(S[throwSide]), w);
      hp.pole.set(ts * 1, -0.5, -0.6).normalize(); hp.palm = ts * 0.3; hp.bend = u0 < 1 ? -0.4 : 0.5;
      const op = V(-ts * 0.08, -0.1, 0.32).add(S[1 - throwSide]);
      lerpV(other.pos, other.pos, op, w * 0.7);
      const twist = u0 < 1 ? ts * 0.45 * smooth(u0 * 1.3) : lerp(ts * 0.45, -ts * 0.35, smooth(Math.min(1, u1 * 2.5)));
      C.yaw += twist * w;
      if (u0 < 1 && holding !== false) { pose.ballMode = 'one'; pose.ballHand = throwSide; }
    }

    // ---------------- Torwurf
    if (shot && shot.variant === 'kempa' && ctx.holder !== i && t < shot.release) {
      // Kempa: in der Luft beide Hände dem Ball entgegen
      const w = ramp(t, shot.t0 - 0.1, shot.t0 + 0.15);
      for (let a2 = 0; a2 < 2; a2++) { const side = a2 === 0 ? 1 : -1; H[a2].pos.lerp(V(side * 0.14, shY + 0.42, shZ + 0.25), w); H[a2].pole.set(side, -0.6, -0.4).normalize(); H[a2].palm = side * 1.4; }
      if (airW > 0) { const ft = pose.feet[0], fs = pose.feet[1]; lerpV(ft.pos, ft.pos, V(0.1, pelY - 0.82 * h, -0.15), airW); lerpV(fs.pos, fs.pos, V(-0.13, pelY - 0.55 * h, 0.2), airW); }
    } else if (shot) {
      const v = shot.variant;
      const tR = shot.release;
      const u0 = clamp((t - (shot.t0 - 0.25)) / (tR - shot.t0 + 0.25), 0, 1); // Ausholen
      const u1 = clamp((t - tR) / 0.28, 0, 1);
      const hp = H[throwSide], other = H[1 - throwSide];
      let cock, rel, fol, twistA = 0.75, twistB = -0.5;
      if (v === 'dreher') { cock = V(ts * 0.5, -0.05, -0.15); rel = V(ts * 0.25, 0.1, 0.45); fol = V(-ts * 0.25, -0.15, 0.3); twistA = 0.9; twistB = -0.9; }
      else if (v === 'heber') { cock = V(ts * 0.2, 0.3, -0.1); rel = V(ts * 0.08, 0.32, 0.4); fol = V(ts * 0.02, 0.25, 0.45); twistA = 0.35; twistB = -0.1; }
      else if (v === 'aufsetzer') { cock = V(ts * 0.3, 0.25, -0.32); rel = V(ts * 0.12, 0.05, 0.45); fol = V(-ts * 0.1, -0.35, 0.3); }
      else if (v === 'unterarm') { cock = V(ts * 0.55, -0.32, -0.3); rel = V(ts * 0.38, -0.38, 0.4); fol = V(-ts * 0.15, -0.3, 0.38); twistA = 0.95; twistB = -0.7; }
      else if (v === 'flieger') { cock = V(ts * 0.3, 0.38, -0.3); rel = V(ts * 0.12, 0.3, 0.48); fol = V(-ts * 0.15, -0.15, 0.35); twistA = 0.8; twistB = -0.6; }
      else { cock = V(ts * 0.27, 0.42, -0.4); rel = V(ts * 0.1, 0.34, 0.48); fol = V(-ts * 0.16, -0.28, 0.36); }
      const p = V();
      if (t < tR) lerpV(p, V(ts * 0.12, -0.12, 0.3), cock, smooth(u0 * 1.15));
      else if (u1 < 0.3) lerpV(p, cock, rel, smooth(u1 / 0.3));
      else lerpV(p, rel, fol, smooth((u1 - 0.3) / 0.7));
      const after = t > shot.land ? 1 - ramp(t, shot.land, shot.land + 0.5) : 1;
      lerpV(hp.pos, hp.pos, p.add(S[throwSide]), after);
      hp.pole.set(ts, -0.35, -0.7).normalize(); hp.palm = ts * 0.25; hp.bend = t < tR ? -0.5 : 0.6;
      // Balance-Arm nach vorn oben
      lerpV(other.pos, other.pos, V(-ts * 0.05, 0.05, 0.35).add(S[1 - throwSide]), after * 0.85);
      other.pole.set(-ts, -0.5, -0.5).normalize();
      const tw = t < tR ? ts * twistA * smooth(u0 * 1.2) : lerp(ts * twistA, ts * twistB, smooth(u1 * 1.6));
      // Bogenspannung: beim Ausholen Oberkörper nach hinten gespannt, beim Abwurf peitschend nach vorn
      if (['sprung', 'flieger', 'kempa', 'aufsetzer', 'stand', '7m'].includes(v)) {
        const arch = t < tR ? -0.3 * smooth(u0 * 1.3) : lerp(-0.3, 0.32, smooth(Math.min(1, u1 * 2.2))) * (1 - ramp(u1, 0.6, 1) * 0.6);
        C.pitch += arch * after; P.pitch += arch * 0.25 * after;
        // Hüfte dreht vor der Schulter (Verwringung)
        P.yaw += (t < tR ? ts * 0.18 * smooth(u0) : lerp(ts * 0.18, -ts * 0.3, smooth(u1 * 2))) * after;
        // Handgelenk peitscht beim Abwurf
        if (t >= tR && u1 < 0.4) hp.bend = lerp(-0.6, 0.9, u1 / 0.4);
      }
      C.yaw += tw * after; P.yaw += tw * 0.35 * after;
      C.roll += -ts * 0.12 * after * (t < tR ? smooth(u0) : 1 - u1);
      if (v === 'fallwurf') { const fw = ramp(t, tR - 0.1, shot.land) * (1 - ramp(t, shot.land, shot.land + 0.45)); P.pitch += 0.4 * fw; C.pitch += 0.2 * fw; }
      if (v === 'dreher') { P.yaw += ts * 0.5 * bell(t, shot.t0, shot.land); }
      if (v === 'flieger') { const fw = bell(t, shot.t0, shot.land + 0.1); P.roll += -ts * 0.35 * fw; C.roll += -ts * 0.25 * fw; P.pitch += 0.15 * fw; }
      if (v === 'unterarm') { const uw = bell(t, shot.t0 - 0.25, shot.land + 0.2); C.roll += ts * 0.35 * uw; P.roll += ts * 0.12 * uw; P.y -= 0.08 * uw; C.pitch += 0.12 * uw; }
      // Beine im Sprung: Absprungbein (gegenüber der Wurfhand) gestreckt nach hinten, Schwungbein Knie hoch
      if (airW > 0) {
        const take = 1 - throwSide, swing = throwSide;
        const ft = pose.feet[take], fs = pose.feet[swing];
        const tl0 = V((take === 0 ? 1 : -1) * 0.1, pelY - 0.86 * h, -0.22);
        const sl0 = V((swing === 0 ? 1 : -1) * 0.13, pelY - 0.52 * h, 0.22);
        if (v === 'fallwurf') { tl0.z = -0.45; tl0.y = pelY - 0.75; sl0.z = -0.3; sl0.y = pelY - 0.75; }
        if (v === 'flieger') { tl0.set((take === 0 ? 1 : -1) * 0.28, pelY - 0.8 * h, -0.32); sl0.set((swing === 0 ? 1 : -1) * 0.35, pelY - 0.42 * h, 0.3); }
        lerpV(ft.pos, ft.pos, tl0, airW); lerpV(fs.pos, fs.pos, sl0, airW);
        ft.pitch = lerp(ft.pitch, -0.8, airW); fs.pitch = lerp(fs.pitch, 0.2, airW);
        ft.yaw *= 1 - airW; fs.yaw *= 1 - airW;
      }
      if (t < tR) { pose.ballMode = 'one'; pose.ballHand = throwSide; }
      if (v === '7m' || v === 'stand') { // Standwurf: Füße fest, Schritt nach vorn
        const f0 = pose.feet[1 - throwSide], f1 = pose.feet[throwSide];
        f0.pos.set((throwSide === 1 ? 1 : -1) * 0.14, BODY.ankleH * h, 0.38); f1.pos.set(ts * 0.16, BODY.ankleH * h, -0.32);
        P.y = Math.min(P.y, base - 0.06);
      }
    }

    // ---------------- Torwartparade
    if (ent.gk && save) {
      const w = env(t, save.t0 - 0.05, save.t0 + 0.12, save.t1 + 0.35, save.t1 + 0.7);
      // Zielpunkt Welt → lokal (seitlich)
      const wz = s.z + save.dz, wx = s.x - 0.1;
      toLocal(s, wx, wz, tmp);
      const lat = tmp[0], high = save.h > 1.0;
      const dir = Math.sign(lat) || 1, ai = dir > 0 ? 0 : 1, oi = 1 - ai;
      const ext = clamp(Math.abs(lat), 0.2, 1.4);
      P.x = lat * 0.35 * w; P.roll = -dir * 0.35 * w * (high ? 1 : 0.6);
      if (high) {
        P.y += 0.22 * w * clamp(ext - 0.4, 0, 1);
        H[ai].pos.lerp(V(lat * 0.85 + dir * 0.1, save.h, 0.25), w); H[ai].pole.set(dir, -0.5, -0.5).normalize();
        H[oi].pos.lerp(V(lat * 0.45, save.h - 0.05, 0.25), w);
        pose.feet[ai].pos.lerp(V(dir * (0.25 + ext * 0.35), BODY.ankleH * h + 0.12 * ext, 0.05), w);
      } else {
        // Bein zur Seite raus (Spagat-Abwehr), Hand nach unten
        pose.feet[ai].pos.lerp(V(dir * (0.45 + ext * 0.55), BODY.ankleH * h + 0.05, 0.12), w);
        pose.feet[ai].yaw = lerp(pose.feet[ai].yaw, dir * 0.9, w);
        P.y -= 0.2 * w * ext;
        H[ai].pos.lerp(V(lat * 0.8, Math.max(0.3, save.h), 0.3), w); H[ai].pole.set(dir, 0, -1).normalize();
        H[oi].pos.lerp(V(-dir * 0.35, P.y + 0.6, 0.25), w);
      }
      C.roll += -dir * 0.2 * w;
    }

    // ---------------- Sperre: breiter Stand, Arme vor der Brust
    if (s.stance > 0.3 && ent.team === 'A' && !ent.gk) {
      const w = clamp((s.stance - 0.3) / 0.4, 0, 1);
      for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; H[a].pos.lerp(V(side * 0.06, shY - 0.18, shZ + 0.2), w); H[a].pole.set(side, -1, 0).normalize(); }
      P.y -= 0.05 * w;
    }

    // ---------------- Ball mit dem Fuß abwehren (Regelverstoß „Fuß“)
    if (foot) {
      const w = env(t, foot.t0 - 0.1, foot.t0 + 0.12, foot.t1, foot.t1 + 0.2);
      toLocal(s, foot.p[0], foot.p[2], tmp);
      const f = tmp[0] >= 0 ? 0 : 1;
      pose.feet[f].pos.lerp(V(clamp(tmp[0], -0.6, 0.6), BODY.ankleH * h + 0.12, clamp(tmp[1], 0.15, 0.6)), w);
      pose.feet[f].pitch = lerp(pose.feet[f].pitch, 0.3, w);
      P.y -= 0.06 * w; P.roll += (f === 0 ? 1 : -1) * 0.12 * w;
    }
    // ---------------- Abfangversuch: Arm zum Ball strecken
    if (reach) {
      const w = env(t, reach.t0 - 0.1, reach.t0 + 0.15, reach.t1, reach.t1 + 0.25);
      toLocal(s, reach.p[0], reach.p[2], tmp);
      const dir = Math.sign(tmp[0]) || 1, a = dir > 0 ? 0 : 1;
      const tgt = V(tmp[0], clamp(reach.p[1], 0.8, 2.5), Math.max(0.15, tmp[1]));
      const off = tgt.clone().sub(S[a]); const L = off.length(); if (L > 0.62) off.multiplyScalar(0.62 / L);
      H[a].pos.lerp(off.add(S[a]), w); H[a].pole.set(dir, -0.4, -0.5).normalize(); H[a].palm = 0;
      P.x += dir * 0.12 * w; P.roll += -dir * 0.15 * w; C.roll += -dir * 0.15 * w;
    }
    // ---------------- Passtäuschung: Passbewegung Richtung Mitspieler, Ball bleibt in der Hand
    if (pfeint) {
      const u = (t - pfeint.t0) / (pfeint.t1 - pfeint.t0), w = bell(t, pfeint.t0 - 0.02, pfeint.t1 + 0.12);
      const o = tl.sample(pfeint.to, t, {}); toLocal(s, o.x, o.z, tmp);
      const sd = Math.sign(tmp[0]) || 1, hp = H[throwSide];
      const cock = V(ts * 0.25, 0.18, -0.25).add(S[throwSide]), fake = V(sd * 0.25, 0.12, 0.35).add(S[throwSide]);
      hp.pos.lerp(V().lerpVectors(cock, fake, Math.sin(Math.min(1, u * 1.4) * Math.PI)), w); hp.pole.set(ts, -0.5, -0.5).normalize();
      C.yaw += sd * 0.45 * w * Math.sin(Math.min(1, u * 1.4) * Math.PI); pose.head.yaw += sd * 0.4 * w;
      pose.ballMode = 'one'; pose.ballHand = throwSide; pose.ballOne = 1;
    }
    // ---------------- Körpertäuschung: Oberkörper und Becken kurz zur Täuschseite
    if (bfeint) {
      const w = bell(t, bfeint.t0, bfeint.t1 + 0.1), sd = Math.sign(-bfeint.side * Math.sin(s.yaw) + bfeint.side * 0 ) || 1;
      P.x += sd * 0.16 * w; P.roll += -sd * 0.22 * w; C.roll += -sd * 0.18 * w; C.yaw += sd * 0.35 * w; P.y -= 0.06 * w;
      pose.head.yaw += sd * 0.3 * w;
    }

    // ---------------- Block: beide Arme hoch (Rückraumwurf) bzw. tief (Unterarmwurf)
    if (block) {
      const w = env(t, block.t0 - 0.15, block.t0 + 0.05, block.t1, block.t1 + 0.3);
      for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; const tgt = block.low ? V(side * 0.35, shY - 0.55, shZ + 0.35) : V(side * 0.16, shY + 0.6, shZ + 0.18); H[a].pos.lerp(tgt, w); H[a].pole.set(side, -0.3, -0.6).normalize(); H[a].palm = 0; H[a].bend = -0.2; }
      if (airW > 0) { for (let f = 0; f < 2; f++) { const side = f === 0 ? 1 : -1; pose.feet[f].pos.lerp(V(side * 0.14, pelY - 0.88 * h, 0.02), airW); pose.feet[f].pitch = lerp(pose.feet[f].pitch, -0.5, airW); } }
      P.pitch -= 0.1 * w; C.pitch -= 0.08 * w;
    }
    // ---------------- Antäuschen: Ausholen wie zum Wurf, dann Ball zurücknehmen
    if (feint) {
      const u = (t - feint.t0) / (feint.t1 - feint.t0);
      const w = bell(t, feint.t0 - 0.02, feint.t1 + 0.12);
      const hp = H[throwSide];
      const cock = V(ts * 0.24, 0.34, -0.3).add(S[throwSide]), half = V(ts * 0.12, 0.3, 0.22).add(S[throwSide]);
      const p = u < 0.55 ? cock : V().lerpVectors(cock, half, Math.sin(Math.min(1, (u - 0.55) / 0.45) * Math.PI));
      hp.pos.lerp(p, w); hp.pole.set(ts, -0.35, -0.7).normalize(); hp.palm = ts * 0.3;
      C.yaw += ts * 0.55 * w; P.roll += feint.side * 0.12 * w; P.x += feint.side * 0.08 * w;
      pose.ballMode = 'one'; pose.ballHand = throwSide;
    }
    // ---------------- Foul: Abwehrspieler klammert, Angreifer wird gebremst
    if (foul) {
      const w = env(t, foul.t0 - 0.1, foul.t0 + 0.12, foul.t1 - 0.3, foul.t1);
      const o = this.tl.sample(foul.on, t, {});
      toLocal(s, o.x, o.z, tmp);
      for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; const tgt = V(tmp[0] * 0.9 + side * 0.2, shY - 0.15, Math.max(0.25, tmp[1] - 0.2)); H[a].pos.lerp(tgt, w); H[a].pole.set(side, -0.6, -0.4).normalize(); }
      P.pitch += 0.25 * w; C.pitch += 0.15 * w;
    }
    if (fouled) {
      const w = env(t, fouled.t0, fouled.t0 + 0.15, fouled.t1 - 0.3, fouled.t1);
      P.pitch -= 0.2 * w; C.pitch -= 0.25 * w; C.roll += 0.15 * w;
      for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; H[a].pos.lerp(V(side * 0.55, shY + 0.05, shZ + 0.1), w * 0.8); }
    }
    // ---------------- Umgerannt: nach hinten auf den Boden fallen, abstützen, wieder aufstehen
    if (fall) {
      const k = t - fall.t0, d = fall.t1 - fall.t0;
      const w = k < 0.5 ? smooth(k / 0.5) : k > d - 0.7 ? smooth((d - k) / 0.7) : 1;
      const lie = k < 0.5 ? 0 : k > d - 0.7 ? 0 : Math.min(1, (k - 0.5) / 0.3) * 0.25;
      P.y = lerp(P.y, 0.16 * h, w); P.z = lerp(P.z, -0.32, w); P.x = lerp(P.x, 0, w);
      P.pitch = lerp(P.pitch, -0.55 - lie, w); C.pitch = lerp(C.pitch, -0.35 - lie, w); P.roll *= 1 - w; C.roll *= 1 - w;
      for (let f = 0; f < 2; f++) { const side = f === 0 ? 1 : -1; pose.feet[f].pos.lerp(V(side * 0.2, BODY.ankleH * h, 0.38 + (f ? 0.1 : 0)), w); pose.feet[f].pitch = lerp(pose.feet[f].pitch, -0.3, w); }
      for (let a = 0; a < 2; a++) { const side = a === 0 ? 1 : -1; H[a].pos.lerp(V(side * 0.34, 0.06, -0.62), w); H[a].pole.set(side, 0.2, 0.6).normalize(); }
      pose.head.pitch = lerp(pose.head.pitch, -0.2, w);
    }
    // ---------------- Schiedsrichter: Pfiff, Arm hoch
    if (whistle) {
      const w = env(t, whistle.t0 - 0.1, whistle.t0 + 0.12, whistle.t1 - 0.3, whistle.t1);
      H[1].pos.lerp(V(-0.05, shY + 0.2, shZ + 0.12), w); H[1].pole.set(-1, -0.6, 0).normalize();
      const up = whistle.kind === 'goal' ? V(0.2, shY + 0.55, shZ + 0.35) : V(0.25, shY + 0.62, shZ + 0.05);
      H[0].pos.lerp(up, w); H[0].pole.set(1, -0.2, -0.5).normalize();
    }

    // ---------------- Kopf: Blick zum Ball
    toLocal(s, s.lookX, s.lookZ, tmp);
    let hy = Math.atan2(tmp[0], tmp[1]) - P.yaw - C.yaw;
    pose.head.yaw = clamp(wrap(hy), -1.2, 1.2);
    pose.head.pitch = clamp(0.12 + stance * 0.1 - P.pitch * 0.6 - C.pitch * 0.5, -0.4, 0.5);
    return s;
  }
}

// ----------------------------------------------------------------------------- Deko-Posen (Bank, Trainer)
/** Sitzende Haltung auf der Bank (variant 0 aufrecht, 1 nach vorn gebeugt, 2 zurückgelehnt) */
export function sitPose(p, variant = 0, h = 1) {
  const P = p.pelvis, C = p.chest;
  P.x = 0; P.z = 0; P.y = 0.5; P.yaw = 0; P.roll = 0;
  P.pitch = variant === 1 ? 0.38 : variant === 2 ? -0.12 : 0.06;
  C.pitch = variant === 1 ? 0.2 : 0.02; C.yaw = 0; C.roll = 0;
  p.head.yaw = (variant - 1) * 0.25; p.head.pitch = variant === 1 ? -0.25 : 0.05;
  const fz = variant === 1 ? 0.36 : variant === 2 ? 0.5 : 0.42;
  for (let f = 0; f < 2; f++) { const side = f === 0 ? 1 : -1; p.feet[f].pos.set(side * 0.14, BODY.ankleH * h, fz + (variant === 2 ? side * 0.06 : 0)); p.feet[f].yaw = side * 0.12; p.feet[f].pitch = 0; p.feet[f].roll = 0; }
  for (let a = 0; a < 2; a++) {
    const side = a === 0 ? 1 : -1, H = p.hands[a];
    if (variant === 1) H.pos.set(side * 0.05, 0.66, 0.44);
    else if (variant === 2) H.pos.set(side * 0.3, 0.5, -0.06);
    else H.pos.set(side * 0.17, 0.6, 0.3);
    H.pole.set(side, -0.3, -1).normalize(); H.palm = side * 1.2; H.bend = 0;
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
  for (let f = 0; f < 2; f++) { const side = f === 0 ? 1 : -1; p.feet[f].pos.set(side * 0.15, BODY.ankleH * h, side * 0.05); p.feet[f].yaw = side * 0.15; p.feet[f].pitch = 0; p.feet[f].roll = 0; }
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
    H.pole.set(side, -0.4, w3 > 0.5 ? 0.6 : -0.8).normalize(); H.palm = null; H.bend = 0;
  }
  return p;
}
