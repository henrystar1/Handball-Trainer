// Laufwege, Passwege, Wurf, Sperren als Bänder auf dem Boden. Vergangenes wird abgedunkelt.
import * as THREE from 'three';
import { flightPos } from './sim.js';

const VS = `
attribute float aTime; attribute float aDist; attribute vec3 aColor; attribute float aKind;
varying float vTime; varying float vDist; varying vec3 vColor; varying float vKind; varying vec2 vUv;
void main(){ vTime=aTime; vDist=aDist; vColor=aColor; vKind=aKind; vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const FS = `
uniform float uT; uniform float uShowAll; uniform float uOpacity;
varying float vTime; varying float vDist; varying vec3 vColor; varying float vKind; varying vec2 vUv;
void main(){
  float a = 1.0;
  // kind 1 = gestrichelt (Pass)
  if (vKind > 0.5 && vKind < 1.5) { if (fract(vDist*2.2) > 0.55) discard; }
  float past = step(vTime, uT);
  a = mix(0.95, 0.28, past);
  if (uShowAll < 0.5 && vTime > uT + 2.2) a *= 0.0;
  // weicher Rand
  float edge = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
  a *= mix(0.55, 1.0, edge) * uOpacity;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a);
}`;

export class Overlay {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.renderOrder = 5; scene.add(this.group);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uShowAll: { value: 1 }, uOpacity: { value: 1 } }, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mesh = null; this.visible = true; this.showDef = false;
  }
  setVisible(v) { this.visible = v; this.group.visible = v; }

  build(tl, kits, opts = {}) {
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); }
    const P = [], UV = [], T = [], D = [], C = [], K = [], I = [];
    const colA = new THREE.Color(kits.att.line), colD = new THREE.Color(kits.def.line), white = new THREE.Color('#ffffff'), red = new THREE.Color('#ff3b30'), yellow = new THREE.Color('#ffd60a');
    const ribbon = (pts, times, width, color, kind, y = 0.014, arrow = true) => {
      if (pts.length < 2) return;
      let dist = 0;
      const base = P.length / 3;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
        let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const nx = -dz * width / 2, nz = dx * width / 2;
        if (k > 0) dist += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        P.push(pts[k][0] + nx, y, pts[k][1] + nz, pts[k][0] - nx, y, pts[k][1] - nz);
        UV.push(0, 0, 0, 1);
        T.push(times[k], times[k]); D.push(dist, dist); C.push(color.r, color.g, color.b, color.r, color.g, color.b); K.push(kind, kind);
        if (k > 0) { const i0 = base + (k - 1) * 2; I.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2); }
      }
      if (arrow) {
        const n = pts.length, e = pts[n - 1], p = pts[Math.max(0, n - 4)];
        let dx = e[0] - p[0], dz = e[1] - p[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        const s = width * 2.6, b0 = P.length / 3, tt = times[n - 1];
        const tip = [e[0] + dx * s * 0.9, e[1] + dz * s * 0.9];
        P.push(tip[0], y, tip[1], e[0] - dz * s * 0.7, y, e[1] + dx * s * 0.7, e[0] + dz * s * 0.7, y, e[1] - dx * s * 0.7);
        UV.push(0.5, 0.5, 0, 0.5, 0, 0.5); T.push(tt, tt, tt); D.push(0, 0, 0); for (let q = 0; q < 3; q++) C.push(color.r, color.g, color.b); K.push(0, 0, 0);
        I.push(b0, b0 + 1, b0 + 2);
      }
    };
    const dur0 = tl.duration, from = Math.max(0, opts.from || 0);
    // Laufwege nach dem Wurf (Landung, Zurücklaufen) nicht mehr zeichnen
    const dur = tl.shots.length && !opts.from ? Math.min(dur0, tl.shots[0].t0 + 0.75) : dur0;
    // Laufwege der Angreifer (nur Bewegungsabschnitte)
    const teams = [{ team: 'A', col: colA, w: 0.13 }];
    if (opts.defPaths) teams.push({ team: 'D', col: colD, w: 0.07 });
    for (const { team, col, w } of teams) {
      tl.ents.forEach((e, i) => {
        if (e.team !== team) return;
        if (e.gk && team === 'A' && !opts.gkPaths) return;
        let seg = [], times = [], s = {};
        let still = 0;
        const flush = () => { if (seg.length > 3) { const len = seg.reduce((L, p, k) => k ? L + Math.hypot(p[0] - seg[k - 1][0], p[1] - seg[k - 1][1]) : 0, 0); if (len > 1.3) ribbon(seg, times, w, col, 0); } seg = []; times = []; };
        for (let t = from; t <= dur; t += 1 / 15) {
          tl.sample(i, t, s);
          const v = Math.hypot(s.vx, s.vz);
          if (v > 0.6) { still = 0; seg.push([s.x, s.z]); times.push(t); }
          else { still += 1 / 15; if (seg.length) { seg.push([s.x, s.z]); times.push(t); } if (still > 0.25) flush(); }
        }
        flush();
      });
    }
    // Pässe (gestrichelt, weiß)
    for (const p of tl.passes) {
      if (p.t1 < from) continue;
      const pts = [], times = [];
      for (let k = 0; k <= 12; k++) { const u = k / 12; pts.push([p.from[0] + (p.to[0] - p.from[0]) * u, p.from[1] + (p.to[1] - p.from[1]) * u]); times.push(p.t0 + (p.t1 - p.t0) * u); }
      ribbon(pts, times, 0.1, white, 1, 0.018);
    }
    // Würfe (rot)
    for (const s of tl.shots) {
      if (s.t1 < from) continue;
      const pts = [s.from, s.to], times = [s.t0, s.t1];
      ribbon(pts, times, 0.12, red, 0, 0.02);
    }
    // Sperren: Querbalken (gelb)
    for (const sc of tl.screens) {
      if (sc.t0 < from - 4) continue;
      const s = {}; const tt = Math.min(sc.t0 + 1.2, dur);
      tl.sample(sc.by, tt, s); const d = tl.sample(sc.def, tt, {});
      let dx = d.x - s.x, dz = d.z - s.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const mx = s.x + dx * 0.35, mz = s.z + dz * 0.35;
      ribbon([[mx - dz * 0.45, mz + dx * 0.45], [mx + dz * 0.45, mz - dx * 0.45]], [sc.t0, sc.t0], 0.12, yellow, 0, 0.022, false);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g.setAttribute('aTime', new THREE.Float32BufferAttribute(T, 1));
    g.setAttribute('aDist', new THREE.Float32BufferAttribute(D, 1));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(K, 1));
    g.setIndex(I);
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.group.add(this.mesh);
  }
  update(t) { this.mat.uniforms.uT.value = t; }
}

/** Positions-Schild (Sprite) über dem Spieler */
export function labelSprite(text, bg, fg = '#fff') {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = bg; const r = 26;
  x.beginPath(); x.roundRect(8, 10, 112, 44, r); x.fill();
  x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,0.35)'; x.stroke();
  x.fillStyle = fg; x.font = '700 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 64, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true });
  const s = new THREE.Sprite(m); s.scale.set(0.07, 0.035, 1); s.renderOrder = 20; s.center.set(0.5, 0);
  return s;
}
