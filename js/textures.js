// Prozedurale Texturen (Canvas): Hallenboden mit Handball-Linien, Wände, Ball
import * as THREE from 'three';
import { LINE_COLOR } from './config.js';

let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTex(c, { repeat, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Textur-Klon mit eigener Wiederholung (teilt das Bild) */
export function tiled(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- Spielfeldlinien
function arcPath(ctx, cx, cy, r, a0, a1, ccw) { ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1, ccw); ctx.stroke(); }
function seg(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
function rectLine(ctx, x0, y0, x1, y1) { ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); }

function drawHandball(ctx) {
  ctx.strokeStyle = ctx.fillStyle = LINE_COLOR;
  ctx.lineWidth = 0.06;
  rectLine(ctx, -20, -10, 20, 10);
  seg(ctx, 0, -10, 0, 10);
  for (const s of [-1, 1]) {
    const gx = 20 * s;
    // 6-m-Torraumlinie: zwei Viertelkreise um die Pfosten + 3 m Gerade
    ctx.setLineDash([]);
    if (s === 1) {
      arcPath(ctx, gx, -1.5, 6, -Math.PI / 2, -Math.PI, true);
      arcPath(ctx, gx, 1.5, 6, Math.PI, Math.PI / 2, true);
    } else {
      arcPath(ctx, gx, -1.5, 6, -Math.PI / 2, 0, false);
      arcPath(ctx, gx, 1.5, 6, 0, Math.PI / 2, false);
    }
    seg(ctx, gx - 6 * s, -1.5, gx - 6 * s, 1.5);
    // 9-m-Freiwurflinie gestrichelt
    ctx.setLineDash([0.15, 0.15]);
    if (s === 1) {
      arcPath(ctx, gx, -1.5, 9, -Math.PI / 2, -Math.PI, true);
      arcPath(ctx, gx, 1.5, 9, Math.PI, Math.PI / 2, true);
    } else {
      arcPath(ctx, gx, -1.5, 9, -Math.PI / 2, 0, false);
      arcPath(ctx, gx, 1.5, 9, 0, Math.PI / 2, false);
    }
    seg(ctx, gx - 9 * s, -1.5, gx - 9 * s, 1.5);
    ctx.setLineDash([]);
    // 7-m-Marke, 4-m-Marke
    seg(ctx, gx - 7 * s, -0.5, gx - 7 * s, 0.5);
    seg(ctx, gx - 4 * s, -0.15, gx - 4 * s, 0.15);
  }
  // Auswechsellinien (4,5 m von der Mitte)
  for (const s of [-1, 1]) for (const z of [-10, 10]) seg(ctx, 4.5 * s, z - 0.15, 4.5 * s, z + 0.15);
}

/** Bodenfläche in Metern (Spielfeld 40 × 20 m plus Auslauf) */
export const FLOOR = { L: 47, W: 25 };
/** Form des Torraums (6 m) bzw. der Freiwurflinie als Pfad */
function zonePath(ctx, s, r) { const g = 20 * s; ctx.beginPath(); ctx.moveTo(g, -1.5 - r); if (s > 0) { ctx.arc(g, -1.5, r, -Math.PI / 2, -Math.PI, true); ctx.arc(g, 1.5, r, Math.PI, Math.PI / 2, true); } else { ctx.arc(g, -1.5, r, -Math.PI / 2, 0, false); ctx.arc(g, 1.5, r, 0, Math.PI / 2, false); } ctx.closePath(); }

/** Hallenboden: versiegeltes Parkett (Schiffsverband), Torräume und Auslauf blau lackiert, weiße Handball-Linien; dazu Rauheit (Lack, Laufspuren) */
export function floorTextures(q = { detail: 1 }) {
  const ppm = [44, 66, 86][q.detail] ?? 66, W = Math.round(FLOOR.L * ppm), H = Math.round(FLOOR.W * ppm), rs = 0.5;
  const c = canvas(W, H), b = canvas(W * rs, H * rs), ctx = c.getContext('2d'), bx = b.getContext('2d');
  ctx.fillStyle = '#c4935a'; ctx.fillRect(0, 0, W, H); bx.fillStyle = '#5c5c5c'; bx.fillRect(0, 0, W, H);
  // Parkettstäbe: 7 cm breit, 0,5 m lang, je drei Stäbe pro Element, leicht verschiedene Hölzer
  const pw = 0.07 * ppm, cols = [[190, 138, 82], [182, 130, 75], [197, 147, 92], [174, 122, 69], [187, 135, 80], [200, 152, 98]];
  for (let k = 0, y = 0; y < H; y += pw, k++) {
    let x = -rnd() * 0.5 * ppm;
    while (x < W) {
      const len = (0.42 + rnd() * 0.16) * ppm, q0 = cols[Math.floor(rnd() * 6)], v = (rnd() - 0.5) * 10;
      ctx.fillStyle = `rgb(${q0[0] + v | 0},${q0[1] + v | 0},${q0[2] + v | 0})`; ctx.fillRect(x, y, len + 1, pw + 1);
      if (q.detail > 0) { ctx.globalAlpha = 0.10; for (let g = 0; g < 2; g++) { ctx.fillStyle = rnd() > 0.45 ? '#6b431c' : '#fff0cc'; ctx.fillRect(x, y + rnd() * pw, len, 0.6 + rnd() * 0.8); } ctx.globalAlpha = 1; }
      ctx.fillStyle = 'rgba(70,40,14,.30)'; ctx.fillRect(x, y, Math.max(0.6, ppm * 0.004), pw);
      const r = 86 + (rnd() - 0.5) * 16 | 0; bx.fillStyle = `rgb(${r},${r},${r})`; bx.fillRect(x * rs, y * rs, len * rs + 1, pw * rs + 1);
      x += len;
    }
    ctx.fillStyle = 'rgba(70,40,14,.22)'; ctx.fillRect(0, y, W, Math.max(0.5, ppm * 0.003));
  }
  // große weiche Farbwolken: alter Boden ist nie ganz gleichmäßig
  for (let k = 0; k < 60; k++) { const x = rnd() * W, y = rnd() * H, r = (1 + rnd() * 4) * ppm, g = ctx.createRadialGradient(x, y, 0, x, y, r), d = rnd() > 0.5; g.addColorStop(0, d ? 'rgba(90,50,15,.05)' : 'rgba(255,240,210,.05)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); }
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(ppm, ppm);
  // lackierte Flächen (Holz schimmert durch)
  const blue = 'rgba(13,58,122,.90)';
  ctx.fillStyle = blue; ctx.beginPath(); ctx.rect(-FLOOR.L / 2, -FLOOR.W / 2, FLOOR.L, FLOOR.W); ctx.rect(20, -10, -40, 20); ctx.fill('evenodd');
  for (const s of [-1, 1]) { zonePath(ctx, s, 6); ctx.fill(); }
  ctx.fillStyle = 'rgba(13,58,122,.34)'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, 7); ctx.fill();
  // Laufspuren und Harzflecken vor den Toren
  ctx.lineCap = 'round'; for (let k = 0; k < 420; k++) { const s = rnd() > 0.5 ? 1 : -1, a = (rnd() - 0.5) * 2.8, r = 6.2 + rnd() * 3.6, x = s * (20 - Math.cos(a) * r), z = Math.sin(a) * r * 1.1, l = 0.08 + rnd() * 0.35, t = rnd() * 3.1; ctx.strokeStyle = `rgba(35,25,18,${0.05 + rnd() * 0.10})`; ctx.lineWidth = 0.015 + rnd() * 0.03; ctx.beginPath(); ctx.moveTo(x, z); ctx.lineTo(x + Math.cos(t) * l, z + Math.sin(t) * l); ctx.stroke(); }
  ctx.lineCap = 'butt'; drawHandball(ctx); ctx.restore();
  bx.save(); bx.translate(W * rs / 2, H * rs / 2); bx.scale(ppm * rs, ppm * rs);
  for (let k = 0; k < 160; k++) { const s = rnd() > 0.5 ? 1 : -1, x = s * (8 + rnd() * 10), z = (rnd() - 0.5) * 17, r = 0.3 + rnd() * 1.6, g = bx.createRadialGradient(x, z, 0, x, z, r); g.addColorStop(0, `rgba(170,170,170,${0.10 + rnd() * 0.12})`); g.addColorStop(1, 'rgba(170,170,170,0)'); bx.fillStyle = g; bx.fillRect(x - r, z - r, 2 * r, 2 * r); }
  bx.restore();
  return { map: toTex(c, { aniso: 16 }), rough: toTex(b, { srgb: false, aniso: 8 }) };
}

/** Sichtbeton/Putz mit feiner Körnung und Schlieren */
export function concreteTexture() {
  const c = canvas(512, 512), x = c.getContext('2d'); x.fillStyle = '#e4e2dd'; x.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 70; k++) { const px = rnd() * 512, py = rnd() * 512, r = 30 + rnd() * 120, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, rnd() > 0.5 ? 'rgba(120,115,105,.022)' : 'rgba(255,255,255,.03)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r); }
  for (let i = 0; i < 9000; i++) { const v = rnd() > 0.5 ? 0 : 255; x.fillStyle = `rgba(${v},${v},${v},0.04)`; x.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2); }
  x.fillStyle = 'rgba(80,76,70,.22)'; x.fillRect(0, 0, 512, 2); x.fillRect(0, 0, 2, 512); return toTex(c);
}
export function windowTexture() { // Milchglasfenster mit Rahmen und Himmelsverlauf
  const c = canvas(256, 128), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bfd3e4'); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#5b646e'; for (const v of [0, 62, 126, 190, 250]) x.fillRect(v, 0, 6, 128); x.fillRect(0, 0, 256, 6); x.fillRect(0, 122, 256, 6); return toTex(c);
}
export function roofTexture() { // Trapezblech
  const c = canvas(128, 128), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 32, 0); g.addColorStop(0, '#8d949c'); g.addColorStop(0.3, '#d6dade'); g.addColorStop(0.6, '#d6dade'); g.addColorStop(0.75, '#747b84'); g.addColorStop(1, '#8d949c');
  for (let k = 0; k < 4; k++) { x.save(); x.translate(k * 32, 0); x.fillStyle = g; x.fillRect(0, 0, 32, 128); x.restore(); } return toTex(c);
}
export function netTexture() { // Netzmaschen auf der Spitze, mit Knoten
  const c = canvas(128, 128), x = c.getContext('2d'); x.strokeStyle = 'rgba(255,255,255,1)'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 128); x.moveTo(128, 0); x.lineTo(0, 128); x.stroke(); x.fillStyle = '#fff'; for (const [a, b] of [[64, 64], [0, 0], [128, 0], [0, 128], [128, 128]]) { x.beginPath(); x.arc(a, b, 7, 0, 7); x.fill(); } return toTex(c);
}

// ---------------------------------------------------------------- Wände
export function slatTexture() { // Akustik-Holzlamellen
  const c = canvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#2b2118'; x.fillRect(0, 0, 512, 512);
  const n = 16, w = 512 / n;
  for (let i = 0; i < n; i++) {
    const v = (rnd() - 0.5) * 22;
    x.fillStyle = `rgb(${186 + v | 0},${140 + v | 0},${88 + v | 0})`;
    x.fillRect(i * w + 2, 0, w - 4, 512);
    x.globalAlpha = 0.08;
    for (let k = 0; k < 14; k++) { x.fillStyle = '#3a2410'; x.fillRect(i * w + 3 + rnd() * (w - 8), 0, 1, 512); }
    x.globalAlpha = 1;
  }
  return toTex(c);
}



// ---------------------------------------------------------------- Geräte
/** Handball: 32 Felder (Fußball-Aufteilung) mit Nähten und griffiger Oberfläche, Farbe + Oberflächenrelief */
export function ballTexture() {
  const W = 512, H = 256, c = canvas(W, H), b = canvas(W, H), x = c.getContext('2d'), y = b.getContext('2d'), im = x.createImageData(W, H), bm = y.createImageData(W, H), f = (1 + Math.sqrt(5)) / 2;
  const C = []; for (const a of [-1, 1]) for (const d of [-f, f]) C.push([0, a, d], [a, d, 0], [d, 0, a]); const P = C.map(v => [...v, 1]); for (const a of [-1, 1]) for (const d of [-1, 1]) for (const e of [-1, 1]) P.push([a, d, e, 0]); for (const a of [-1 / f, 1 / f]) for (const d of [-f, f]) P.push([0, a, d, 0], [a, d, 0, 0], [d, 0, a, 0]);
  for (const p of P) { const l = Math.hypot(p[0], p[1], p[2]); p[0] /= l; p[1] /= l; p[2] /= l; }
  const cols = [[238, 236, 228], [26, 82, 170], [214, 50, 44]];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = (j + 0.5) / H * Math.PI, ph = (i + 0.5) / W * 2 * Math.PI, d = [-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)]; let b1 = -9, b2 = -9, k1 = 0;
    P.forEach((p, k) => { const v = d[0] * p[0] + d[1] * p[1] + d[2] * p[2] - (p[3] ? 0.026 : 0); if (v > b1) { b2 = b1; b1 = v; k1 = k; } else if (v > b2) b2 = v; });
    const e = Math.min(1, (b1 - b2) / 0.022), q = P[k1][3] ? cols[1] : k1 % 3 === 0 ? cols[2] : cols[0], g = 0.93 + rnd() * 0.10, s = (0.35 + 0.65 * e) * g, o = (j * W + i) * 4;
    im.data[o] = q[0] * s; im.data[o + 1] = q[1] * s; im.data[o + 2] = q[2] * s; im.data[o + 3] = 255; const h = 90 + 130 * e + (rnd() - 0.5) * 60; bm.data[o] = bm.data[o + 1] = bm.data[o + 2] = h; bm.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0); y.putImageData(bm, 0, 0); const t = toTex(c, { aniso: 4 }); t.userData.bump = toTex(b, { srgb: false }); return t;
}
