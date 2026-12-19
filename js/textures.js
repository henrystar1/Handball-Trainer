// Prozedurale Texturen (Canvas): Hallenboden mit Handball-Linien, Wände, Ball
import * as THREE from 'three';
import { HALL, LINE_COLOR } from './config.js';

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
  ctx.lineWidth = 0.075;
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

/** Hallenboden (Schwingboden aus Ahorn mit überlappenden Linien) + Bump/Roughness */
export function floorTextures() {
  const ppm = window.__ppm || 93;                       // Pixel pro Meter
  const W = HALL.L * ppm, H = HALL.W * ppm;
  const c = canvas(W, H), b = canvas(W, H);
  const ctx = c.getContext('2d'), bx = b.getContext('2d');
  ctx.fillStyle = '#b98f58'; ctx.fillRect(0, 0, W, H);
  bx.fillStyle = '#9a9a9a'; bx.fillRect(0, 0, W, H);

  // Dielenmuster
  const pw = Math.round(0.115 * ppm);
  for (let y = 0; y < H; y += pw) {
    let x = -Math.floor(rnd() * 2 * ppm);
    while (x < W) {
      const len = (0.9 + rnd() * 1.4) * ppm;
      const v = (rnd() - 0.5) * 26;
      ctx.fillStyle = `rgb(${186 + v | 0},${146 + v * 0.9 | 0},${92 + v * 0.7 | 0})`;
      ctx.fillRect(x, y, len, pw);
      // feine Maserung
      ctx.globalAlpha = 0.06;
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = rnd() > 0.5 ? '#5a3c18' : '#fff2cf';
        ctx.fillRect(x, y + rnd() * pw, len, 1);
      }
      ctx.globalAlpha = 1;
      bx.fillStyle = '#4a4a4a';
      bx.fillRect(x, y, len, 1);            // Fuge längs
      bx.fillRect(x, y, 1, pw);             // Fuge quer
      x += len;
    }
  }
  // Linien (Meterkoordinaten)
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(ppm, ppm);
  ctx.lineCap = 'butt'; ctx.globalAlpha = 0.97;
  drawHandball(ctx);
  ctx.restore();

  // leichter Glanz-/Abnutzungsverlauf
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.6);
  g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.10)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  const map = toTex(c, { aniso: 16 });
  const bump = toTex(b, { srgb: false, aniso: 8 });
  return { map, bump };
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

export function plasterTexture() {
  const c = canvas(512, 512), x = c.getContext('2d');
  x.fillStyle = '#e6e3dc'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = rnd() > 0.5 ? 0 : 255; x.fillStyle = `rgba(${v},${v},${v},0.035)`; x.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 3, 2 + rnd() * 3); }
  return toTex(c);
}

export function feltTexture() { // Akustikpaneel (Filz mit Rahmen)
  const c = canvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#3d4a56'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},0.06)`; x.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  x.strokeStyle = '#1f2830'; x.lineWidth = 6; x.strokeRect(3, 3, 250, 250);
  return toTex(c);
}

// ---------------------------------------------------------------- Geräte
export function ballTexture() {
  const c = canvas(512, 256), x = c.getContext('2d');
  const W = 512, H = 256;
  x.fillStyle = '#e9e4d8'; x.fillRect(0, 0, W, H);
  const cols = ['#1f5fd0', '#e23434', '#1f5fd0', '#e23434'];
  for (let i = 0; i < 4; i++) { x.fillStyle = cols[i]; x.beginPath(); x.ellipse((i + 0.5) * W / 4, H / 2, W / 11, H * 0.36, 0, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 3;
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(i * W / 4, 0); x.lineTo(i * W / 4, H); x.stroke(); }
  x.beginPath(); x.moveTo(0, H / 2); x.lineTo(W, H / 2); x.stroke();
  for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.07})`; x.fillRect(rnd() * W, rnd() * H, 1, 1); }
  return toTex(c, { aniso: 4 });
}
