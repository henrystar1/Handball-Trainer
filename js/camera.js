// Kameraperspektiven + freie Kamera (Maus / Touch), Antippen-Erkennung
import * as THREE from 'three';
import { clamp, lerp } from './config.js';

export const VIEWS = [
  { id: 'tv', name: 'TV-Kamera (folgt dem Ball)', icon: '📺' },
  { id: 'top', name: 'Von oben', icon: '⬇' },
  { id: 'tribune', name: 'Seitlich erhöht', icon: '📐' },
  { id: 'stand', name: 'Von der Tribüne (Zuschauer)', icon: '🏟' },
  { id: 'coach', name: 'Trainerbank', icon: '🧑‍🏫' },
  { id: 'attack', name: 'Hinter dem Angriff', icon: '➡' },
  { id: 'behind', name: 'Hinter dem Tor', icon: '🥅' },
  { id: 'gk', name: 'Torwart-Sicht', icon: '🧤' },
  { id: 'player', name: 'Hinter einem Spieler', icon: '👤' },
  { id: 'eyes', name: 'Mit den Augen eines Spielers', icon: '👁' },
  { id: 'ball', name: 'Ball folgen', icon: '⚽' },
  { id: 'free', name: 'Frei drehen', icon: '✋' },
];

export class CameraRig {
  constructor(camera, dom) {
    this.cam = camera; this.dom = dom;
    this.mode = 'tribune'; this.playerIdx = -1;
    this.pos = new THREE.Vector3(10, 8, -16); this.tgt = new THREE.Vector3(12, 0, 0);
    this.orbit = { az: -0.9, el: 0.55, r: 18, target: new THREE.Vector3(12, 0, 0) };
    this.snap = true;
    this.onTap = null; this.onUserMove = null;
    this._ptrs = new Map(); this._moved = 0;
    this.bind();
  }
  setMode(m, playerIdx) {
    if (m === 'free' && this.mode !== 'free') this.toOrbitFromCurrent();
    this.mode = m; if (playerIdx != null) this.playerIdx = playerIdx;
  }
  toOrbitFromCurrent() {
    const o = this.orbit; const d = new THREE.Vector3().subVectors(this.pos, this.tgt);
    o.target.copy(this.tgt); if (o.target.y > 3) o.target.y = 0.5;
    o.r = clamp(d.length(), 3, 45); o.az = Math.atan2(d.x, d.z); o.el = clamp(Math.asin(d.y / (d.length() || 1)), 0.05, 1.5);
  }

  /** ctx: { getEnt(i) → {x,z,yaw,lookX,lookZ, headY}, ball:[x,y,z], gk: index, att:[], dt } */
  update(ctx, dt, instant) {
    const p = new THREE.Vector3(), t = new THREE.Vector3();
    const portrait = this.cam.aspect < 1;
    const ball = ctx.ball;
    let k = instant || this.snap ? 1 : 1 - Math.exp(-dt * 5.5);
    const D = ctx.attackDir || 1;
    switch (this.mode) {
      case 'manual': p.copy(this.manual?.pos || this.pos); t.copy(this.manual?.tgt || this.tgt); k = 1; break;
      case 'tv': {
        p.set(clamp(ball[0] * 0.72, -12, 12), 7.2, 11.6); t.set(clamp(ball[0] * 0.92, -15.5, 15.5), 0.3, -0.8);
        if (!instant && !this.snap) k = 1 - Math.exp(-dt * 2.2);
        break;
      }
      case 'top': p.set(11.5, portrait ? 34 : 26, 0.001); t.set(11.5, 0, 0); break;
      case 'tribune': p.set(7.5, 8.2, 11.4); t.set(13.5, 0, -1.0); if (portrait) { p.set(3, 10, 11.6); } break;
      case 'stand': p.set(8.0, 5.9, -18.3); t.set(13.6, 0.2, 0.5); break;
      case 'coach': p.set(6.6, 1.75, 10.3); t.set(15.2, 0.8, -1.2); break;
      case 'attack': p.set(portrait ? -2 : 1, 5.2, 0); t.set(15.5, 0.2, 0); break;
      case 'behind': p.set(23.6, 4.4, 0); t.set(12, 0, 0); break;
      case 'eyes': {
        const e = ctx.getEnt(this.playerIdx);
        if (!e) { p.copy(this.pos); t.copy(this.tgt); break; }
        p.set(e.x + Math.sin(e.yaw) * 0.12, e.headY + 0.06, e.z + Math.cos(e.yaw) * 0.12);
        // Blick: Mischung aus Körperrichtung und Ball
        const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
        const bx = ball[0] - e.x, bz = ball[2] - e.z, bl = Math.hypot(bx, bz) || 1;
        const mx = fx * 0.35 + bx / bl * 0.65, mz = fz * 0.35 + bz / bl * 0.65;
        t.set(e.x + mx * 6, Math.max(0.6, lerp(e.headY - 0.4, ball[1], 0.3)), e.z + mz * 6);
        if (!instant && !this.snap) k = 1 - Math.exp(-dt * 12);
        break;
      }
      case 'gk': case 'player': {
        const i = this.mode === 'gk' ? ctx.gk : this.playerIdx;
        const e = ctx.getEnt(i, true);
        if (!e) { p.copy(this.pos); t.copy(this.tgt); break; }
        // Schulterblick: hinter und über dem Spieler, Blick Richtung Tor bzw. Ball
        let fx, fz;
        if (this.mode === 'gk') { fx = -D; fz = 0; }
        else { const gx = 20 * D - e.x, gz = -e.z * 0.5, gl = Math.hypot(gx, gz) || 1; const bx = ball[0] - e.x, bz = ball[2] - e.z, bl = Math.hypot(bx, bz) || 1; fx = gx / gl * 0.6 + bx / bl * 0.4; fz = gz / gl * 0.6 + bz / bl * 0.4; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L; }
        const back = this.mode === 'gk' ? 1.1 : 2.3, up = this.mode === 'gk' ? 0.35 : 0.75;
        p.set(e.x - fx * back, e.headY + up, e.z - fz * back);
        t.set(e.x + fx * 7, this.mode === 'gk' ? 0.9 : 0.6, e.z + fz * 7);
        if (!instant && !this.snap) k = 1 - Math.exp(-dt * 6);
        break;
      }
      case 'def': { // Abwehrspieler: hinter ihm (torseitig), Blick zum Ball
        const e = ctx.getEnt(this.playerIdx, true);
        if (!e) { p.copy(this.pos); t.copy(this.tgt); break; }
        const gx = e.x - 20 * D, gz = e.z * 0.6, gl = Math.hypot(gx, gz) || 1, bx = ball[0] - e.x, bz = ball[2] - e.z, bl = Math.hypot(bx, bz) || 1;
        let fx = gx / gl * 0.45 + bx / bl * 0.55, fz = gz / gl * 0.45 + bz / bl * 0.55; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
        p.set(e.x - fx * 3.4, e.headY + 1.45, e.z - fz * 3.4);
        t.set(e.x + fx * 7, 0.7, e.z + fz * 7);
        if (!instant && !this.snap) k = 1 - Math.exp(-dt * 5);
        break;
      }
      case 'ball': {
        const gx = 20 * D;
        const dx = gx - ball[0], dz = -ball[2], L = Math.hypot(dx, dz) || 1;
        p.set(ball[0] - dx / L * 6.5, 3.4, ball[2] - dz / L * 6.5 + 1.5);
        t.set(lerp(ball[0], gx, 0.25), 0.8, ball[2] * 0.7);
        if (!instant && !this.snap) k = 1 - Math.exp(-dt * 3.5);
        break;
      }
      case 'free': default: {
        const o = this.orbit;
        p.set(o.target.x + o.r * Math.cos(o.el) * Math.sin(o.az), o.target.y + o.r * Math.sin(o.el), o.target.z + o.r * Math.cos(o.el) * Math.cos(o.az));
        t.copy(o.target); k = 1; break;
      }
    }
    if (D < 0 && ['top', 'tribune', 'stand', 'coach', 'attack', 'behind'].includes(this.mode)) { p.x = -p.x; t.x = -t.x; }
    p.x = clamp(p.x, -24.5, 24.5); p.z = clamp(p.z, -22, p.y > 6 ? 16 : 12.4); p.y = clamp(p.y, 0.3, 40);
    this.pos.lerp(p, k); this.tgt.lerp(t, k);
    this.cam.position.copy(this.pos); this.cam.up.set(0, 1, 0);
    if (this.mode === 'top') this.cam.up.set(portrait ? -D : 0, 0, portrait ? 0 : -1);
    this.cam.lookAt(this.tgt);
    const wantFov = this.mode === 'manual' ? 72 : this.mode === 'eyes' ? 78 : this.mode === 'player' || this.mode === 'gk' ? 62 : this.mode === 'top' ? 42 : this.mode === 'tv' ? 50 : 55;
    if (Math.abs(this.cam.fov - wantFov) > 0.1) { this.cam.fov = lerp(this.cam.fov, wantFov, k); this.cam.updateProjectionMatrix(); }
    this.snap = false;
  }

  bind() {
    const el = this.dom;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture?.(e.pointerId);
      this._ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button });
      this._moved = 0; this._downT = performance.now();
    });
    el.addEventListener('pointermove', (e) => {
      const p = this._ptrs.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      this._moved += Math.abs(dx) + Math.abs(dy);
      if (this._moved < 8) return;
      if (this.mode === 'manual') { this.onManualDrag?.(dx, dy, this._ptrs.size); return; }
      if (this.mode !== 'free') { this.setMode('free'); this.onUserMove?.(); }
      const o = this.orbit;
      if (this._ptrs.size === 1 && p.btn !== 2 && !e.shiftKey) {
        o.az -= dx * 0.006; o.el = clamp(o.el + dy * 0.005, 0.04, 1.52);
      } else if (this._ptrs.size === 1) {
        this.pan(dx, dy);
      } else if (this._ptrs.size === 2) {
        const [a, b] = [...this._ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this._pinch) { o.r = clamp(o.r * this._pinch / d, 2.5, 50); }
        this._pinch = d;
        this.pan(dx * 0.5, dy * 0.5);
      }
    });
    const up = (e) => {
      const p = this._ptrs.get(e.pointerId);
      this._ptrs.delete(e.pointerId);
      if (this._ptrs.size < 2) this._pinch = null;
      if (p && this._moved < 8 && performance.now() - this._downT < 600 && this._ptrs.size === 0) this.onTap?.(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.mode === 'manual') return;
      if (this.mode !== 'free') { this.setMode('free'); this.onUserMove?.(); }
      this.orbit.r = clamp(this.orbit.r * Math.exp(e.deltaY * 0.0012), 2.5, 50);
    }, { passive: false });
  }
  pan(dx, dy) {
    const o = this.orbit, s = o.r * 0.0016;
    const right = new THREE.Vector3(Math.cos(o.az), 0, -Math.sin(o.az));
    const fwd = new THREE.Vector3(-Math.sin(o.az), 0, -Math.cos(o.az));
    o.target.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s);
    o.target.x = clamp(o.target.x, -22, 22); o.target.z = clamp(o.target.z, -12, 12);
  }
}
