// Oberflächen der Spielerfigur: Trikot-Atlas (Trikot, Hose, Stutzen, Schuhe, Augen), Haut/Gesicht, Haare, Stofffalten.
// Atlas (1×1, v nach oben): Trikot vorn [0,.5]×[.5,1] · hinten [.5,1]×[.5,1] · Ärmel [0,.5]×[.25,.5] · Hose [.5,1]×[.25,.5]
//                           Stutzen [0,.25]×[0,.25] · Schuhe [.25,.75]×[0,.25] · Auge [.75,1]×[0,.25]
import * as THREE from 'three';

const css = (h) => '#' + h.toString(16).padStart(6, '0');
export const lum = (h) => ((h >> 16 & 255) * 0.299 + (h >> 8 & 255) * 0.587 + (h & 255) * 0.114) / 255;
const mixHex = (a, b, t) => { const f = (s) => Math.round((a >> s & 255) * (1 - t) + (b >> s & 255) * t); return f(16) << 16 | f(8) << 8 | f(0); };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rng = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; }

export const IRIS = ['#5b3a1e', '#3b2413', '#4f7391', '#5f7a4a', '#7a5a30', '#6f8aa0'];
const SHOES = [[0xf1f2f4, 0x1f63d6], [0x16181d, 0xe8e8ea], [0x1e52c8, 0xffffff], [0xe9482b, 0x16181d], [0xdfe83a, 0x16181d]];

/** Kompletter Kleidungs-Atlas für ein Trikot + Nummer */
export function clothTexture(kit, { number = null, gk = false, coach = false, iris = 0, shoe = 0, res = 1024, text = '' }) {
  const key = ['c', kit.shirt, kit.shorts, kit.trim, number, gk, coach, iris, shoe, res, text].join('|');
  return memo(key, () => {
    const c = canvas(res, res), x = c.getContext('2d'); x.scale(res / 1024, res / 1024);
    const shirt = css(kit.shirt), trim = css(kit.trim), light = lum(kit.shirt) > 0.55;
    const dark = css(mixHex(kit.shirt, 0x000000, 0.28)), hi = css(mixHex(kit.shirt, 0xffffff, 0.14));
    const Y = (v) => 1024 - v * 1024; // v (0 unten) → Pixelzeile
    // ---- Trikot vorn/hinten
    for (const s of [0, 1]) {
      const X0 = s * 512, mid = X0 + 256;
      x.save(); x.beginPath(); x.rect(X0, 0, 512, 512); x.clip();
      x.fillStyle = shirt; x.fillRect(X0, 0, 512, 512);
      if (!coach) {
        // modernes Trikot: Farbverlauf-Streifen, Seitenteile, Schulterstreifen
        x.globalAlpha = 0.5; x.fillStyle = hi;
        for (let k = -8; k < 16; k += 2) { x.beginPath(); x.moveTo(X0 + k * 40, 512); x.lineTo(X0 + k * 40 + 26, 512); x.lineTo(X0 + k * 40 + 250, 0); x.lineTo(X0 + k * 40 + 224, 0); x.fill(); }
        x.globalAlpha = 1; x.fillStyle = dark;
        for (const e of [-1, 1]) { x.beginPath(); x.moveTo(mid + e * 118, 512); x.lineTo(mid + e * 256, 512); x.lineTo(mid + e * 256, 130); x.lineTo(mid + e * 146, 220); x.fill(); }
        x.strokeStyle = trim; x.lineWidth = 7;
        for (const e of [-1, 1]) { x.beginPath(); x.moveTo(mid + e * 118, 512); x.lineTo(mid + e * 146, 220); x.lineTo(mid + e * 230, 150); x.stroke(); }
      } else { x.strokeStyle = trim; x.lineWidth = 5; x.beginPath(); x.moveTo(mid, 0); x.lineTo(mid, 512); if (!s) x.stroke(); for (const e of [-1, 1]) { x.beginPath(); x.moveTo(mid + e * 150, 512); x.lineTo(mid + e * 150, 60); x.stroke(); } }
      // Kragen
      x.fillStyle = trim; x.beginPath(); x.ellipse(mid, s ? 14 : 30, 88, s ? 30 : 59, 0, 0, 7); x.fill();
      x.restore();
    }
    const fill = light ? '#12151a' : '#ffffff', stroke = Math.abs(lum(kit.trim) - lum(kit.shirt)) > 0.25 && kit.trim !== 0xffffff ? trim : (light ? '#ffffff' : 'rgba(0,0,0,.55)');
    const num = (cx, cy, fs) => { x.font = `900 ${fs}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = fs * 0.09; x.strokeStyle = stroke; x.strokeText(String(number), cx, cy); x.fillStyle = fill; x.fillText(String(number), cx, cy); };
    if (number != null) { num(768, 255, 178); num(256, 262, 84); }
    x.fillStyle = fill; x.font = '800 25px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center';
    if (text && !coach) { x.fillText(text.toUpperCase().slice(0, 18), 768, 130); }
    if (!coach) { x.beginPath(); x.moveTo(318, 158); x.lineTo(344, 158); x.lineTo(344, 176); x.quadraticCurveTo(331, 194, 331, 194); x.quadraticCurveTo(318, 176, 318, 176); x.fill(); } // Wappen
    // ---- Ärmel (oben = Schulter)
    x.fillStyle = shirt; x.fillRect(0, 512, 512, 256);
    const cuffV = gk ? 0.965 : 0.317; const cy = 512 + 256 * (0.02 + 0.96 * cuffV * (gk ? 0.99 : 1));
    x.fillStyle = trim; x.fillRect(0, cy - 13, 512, 26);
    if (!coach) { x.fillStyle = dark; x.fillRect(0, 512, 60, 256); }
    // ---- Hose
    x.fillStyle = css(kit.shorts); x.fillRect(512, 512, 512, 256);
    x.fillStyle = css(kit.trim); x.globalAlpha = 0.9; x.fillRect(518, 512, 14, 256); x.globalAlpha = 1;
    x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(512, 512, 512, 16);
    // ---- Stutzen
    const sock = kit.trim === 0xffffff || lum(kit.trim) > 0.8 ? 0xf3f3f3 : kit.shirt;
    x.fillStyle = css(sock); x.fillRect(0, 768, 256, 256);
    x.fillStyle = sock === kit.shirt ? trim : shirt; x.fillRect(0, 786, 256, 12); x.fillRect(0, 806, 256, 12);
    x.fillStyle = 'rgba(0,0,0,.05)'; for (let k = 0; k < 256; k += 6) x.fillRect(k, 768, 2, 256);
    // ---- Schuhe: Obermaterial, Streifen, Schnürung, Sohle
    const [s1, s2] = SHOES[shoe % SHOES.length];
    x.fillStyle = css(s1); x.fillRect(256, 768, 512, 256);
    x.fillStyle = css(s2); for (const k of [0, 1, 2]) { x.beginPath(); x.moveTo(430 + k * 34, 984); x.lineTo(446 + k * 34, 984); x.lineTo(400 + k * 34, 850); x.lineTo(384 + k * 34, 850); x.fill(); }
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(640, 768, 6, 210);
    x.fillStyle = '#e9e4d8'; x.fillRect(256, 975, 512, 49); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(256, 973, 512, 3); x.fillStyle = '#b5713a'; x.fillRect(256, 1004, 512, 20);
    // ---- Auge
    x.fillStyle = '#efece8'; x.fillRect(768, 768, 256, 256);
    const g = x.createRadialGradient(896, 896, 10, 896, 896, 60); g.addColorStop(0, '#120c08'); g.addColorStop(0.42, '#120c08'); g.addColorStop(0.5, IRIS[iris % IRIS.length]); g.addColorStop(0.88, IRIS[iris % IRIS.length]); g.addColorStop(1, '#1b1310');
    x.fillStyle = g; x.beginPath(); x.arc(896, 896, 58, 0, 7); x.fill();
    // feines Gewebe
    const r = rng(77); x.globalAlpha = 0.02; for (let k = 0; k < 5000; k++) { x.fillStyle = r() < 0.5 ? '#000' : '#fff'; x.fillRect(r() * 1024, r() * 768, 2, 2); } x.globalAlpha = 1;
    return tex(c);
  });
}

/** Stofffalten als Normalen-Karte im selben Atlas (einmal für alle) */
export function clothNormal(res = 1024) {
  return memo('cn' + res, () => {
    const c = canvas(res, res), x = c.getContext('2d'), k = res / 1024; x.fillStyle = '#808080'; x.fillRect(0, 0, res, res); x.scale(k, k);
    const r = rng(4242);
    // Falten: weiche helle/dunkle Bögen
    const fold = (x0, y0, x1, y1, bend, w, a) => {
      const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2 + Math.abs(bend) * 0.4;
      for (const [d, col] of [[0, 255], [w * 0.9, 0]]) { x.strokeStyle = `rgba(${col},${col},${col},${a})`; x.lineCap = 'round'; for (let q = 3; q > 0; q--) { x.lineWidth = w * q / 2.2; x.globalAlpha = 0.33; x.beginPath(); x.moveTo(x0, y0 + d); x.quadraticCurveTo(mx, my + d, x1, y1 + d); x.stroke(); } }
      x.globalAlpha = 1;
    };
    x.filter = `blur(${3 * k}px)`;
    for (const X0 of [0, 512]) {
      x.save(); x.beginPath(); x.rect(X0, 0, 512, 512); x.clip();
      for (const e of [-1, 1]) for (let q = 0; q < 6; q++) { const sx = X0 + 256 + e * 150, sy = 175 + q * 12; fold(sx, sy, X0 + 256 + e * (30 + r() * 60), 230 + q * 46 + r() * 30, e * 25, 9 + r() * 6, 0.34); }
      for (let q = 0; q < 10; q++) { const y = 380 + r() * 120, w = 60 + r() * 120, sx = X0 + 90 + r() * 240; fold(sx, y, sx + w, y + (r() - 0.5) * 60, (r() - 0.5) * 30, 8 + r() * 7, 0.3); }
      for (let q = 0; q < 6; q++) { const sx = X0 + 140 + r() * 230; fold(sx, 480, sx + (r() - 0.5) * 60, 360 + r() * 40, (r() - 0.5) * 20, 9, 0.28); }
      x.restore();
    }
    x.save(); x.beginPath(); x.rect(0, 512, 512, 256); x.clip(); for (let q = 0; q < 26; q++) { const y = 520 + r() * 240, sx = r() * 420; fold(sx, y, sx + 60 + r() * 140, y + (r() - 0.5) * 50, (r() - 0.5) * 30, 8 + r() * 5, 0.32); } x.restore();
    x.save(); x.beginPath(); x.rect(512, 512, 512, 256); x.clip(); for (let q = 0; q < 26; q++) { const y = 530 + r() * 220, sx = 512 + r() * 400; fold(sx, y, sx + (r() - 0.3) * 160, y + 40 + r() * 70, (r() - 0.5) * 30, 9 + r() * 6, 0.32); } x.restore();
    x.filter = 'none';
    // Stutzenrippen, Schnürsenkel
    x.fillStyle = 'rgba(255,255,255,.35)'; for (let q = 0; q < 256; q += 6) x.fillRect(q, 768, 3, 256);
    x.fillStyle = 'rgba(255,255,255,.6)'; for (let q = 0; q < 5; q++) x.fillRect(520 + q * 22, 768, 10, 26);
    // Höhe → Normale
    const src = x.getImageData(0, 0, res, res), d = src.data, out = x.createImageData(res, res), o = out.data, H = (i, j) => d[((j + res) % res * res + (i + res) % res) * 4];
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const dx = (H(i - 1, j) - H(i + 1, j)) / 255 * 3.2 * k, dy = (H(i, j + 1) - H(i, j - 1)) / 255 * 3.2 * k, L = Math.hypot(dx, dy, 1), q = (j * res + i) * 4;
      o[q] = (dx / L * 0.5 + 0.5) * 255; o[q + 1] = (dy / L * 0.5 + 0.5) * 255; o[q + 2] = (1 / L * 0.5 + 0.5) * 255; o[q + 3] = 255;
    }
    x.putImageData(out, 0, 0); return tex(c, false);
  });
}

/** Gesicht (frontal projiziert): Brauen, Lippen, Wangen, Bartschatten. Rand = neutrale Haut, wird auf den Körper fortgesetzt. */
const FU = [0.34, 0.32], FV = [0.34, 0.60]; // UV-Fenster: Start, Größe
export function skinTexture({ brow = '#2a1d14', beard = 0, tone = 0.8, res = 512 }) {
  return memo(['s', brow, beard, tone > 0.5, res].join('|'), () => {
    const c = canvas(res, res), x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, res, res);
    // Meter relativ zur Kopfmitte → Pixel
    const X = (m) => (0.5 + m / 0.26 * 0.5 - FU[0]) / FU[1] * res, Y = (m) => res - (0.62 + m / 0.30 * 0.5 - FV[0]) / FV[1] * res, sx = 0.5 / 0.26 / FU[1] * res, sy = 0.5 / 0.30 / FV[1] * res;
    const blob = (mx, my, rx, ry, col, a) => { x.save(); x.translate(X(mx), Y(my)); x.scale(rx * sx, ry * sy); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0)); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
    const r = rng(9);
    for (const e of [-1, 1]) {
      blob(e * 0.045, -0.072, 0.03, 0.026, 'rgba(214,92,78,A)', 0.30);   // Wangen
      blob(e * 0.031, -0.040, 0.026, 0.020, 'rgba(120,60,50,A)', 0.34);  // Augenhöhlen
      blob(e * 0.013, -0.078, 0.008, 0.006, 'rgba(120,40,30,A)', 0.55);  // Nasenflügel
    }
    blob(0, -0.070, 0.013, 0.014, 'rgba(214,92,78,A)', 0.30);
    if (beard > 0) { blob(0, -0.128, 0.052, 0.036, 'rgba(60,45,40,A)', 0.42 * beard); blob(0, -0.098, 0.028, 0.010, 'rgba(60,45,40,A)', 0.40 * beard); }
    // Lippen
    const M = -0.1135; x.fillStyle = 'rgba(178,84,78,.50)'; x.beginPath(); x.moveTo(X(-0.0205), Y(M)); x.quadraticCurveTo(X(-0.011), Y(M + 0.0068), X(-0.0035), Y(M + 0.0066)); x.lineTo(X(0), Y(M + 0.0056)); x.lineTo(X(0.0035), Y(M + 0.0066)); x.quadraticCurveTo(X(0.011), Y(M + 0.0068), X(0.0205), Y(M)); x.quadraticCurveTo(X(0), Y(M - 0.0165), X(-0.0205), Y(M)); x.fill();
    x.strokeStyle = 'rgba(70,24,22,.6)'; x.lineWidth = 0.0013 * sy; x.beginPath(); x.moveTo(X(-0.020), Y(M)); x.quadraticCurveTo(X(0), Y(M - 0.0008), X(0.020), Y(M)); x.stroke();
    // Augenbrauen aus einzelnen Haaren, Wimpernrand
    x.strokeStyle = brow; x.lineCap = 'round';
    for (const e of [-1, 1]) for (let k = 0; k < 150; k++) {
      const t = r(), bx = 0.013 + t * 0.036, by = -0.0235 + Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.55) * 0.0042 - Math.max(0, t - 0.7) * 0.014 + (r() - 0.5) * 0.0075 * (1 - t * 0.65);
      x.globalAlpha = 0.6; x.lineWidth = 0.0009 * sx; x.beginPath(); x.moveTo(X(e * bx), Y(by)); x.lineTo(X(e * (bx + 0.0055)), Y(by + 0.0024 - t * 0.003)); x.stroke();
    }
    x.globalAlpha = 0.8; x.strokeStyle = '#1a100c'; x.lineWidth = 0.0016 * sx;
    for (const e of [-1, 1]) { x.beginPath(); x.moveTo(X(e * 0.0185), Y(-0.0405)); x.quadraticCurveTo(X(e * 0.031), Y(-0.0285), X(e * 0.0445), Y(-0.0385)); x.stroke(); }
    x.globalAlpha = 1;
    const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1 / FU[1], 1 / FV[1]); t.offset.set(-FU[0] / FU[1], -FV[0] / FV[1]); return t;
  });
}

/** Haarsträhnen mit ausgefranstem Haaransatz (v=0 Ansatz) */
export function hairTexture() {
  return memo('h', () => {
    const c = canvas(512, 512), x = c.getContext('2d'), r = rng(31); x.clearRect(0, 0, 512, 512); x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, 512, 488);
    for (let k = 0; k < 5200; k++) { const v = 70 + r() * 185, px = r() * 512, y1 = 512 - r() * r() * 34, len = 60 + r() * 380; x.strokeStyle = `rgba(${v},${v},${v},.55)`; x.lineWidth = 0.8 + r() * 1.6; x.beginPath(); x.moveTo(px, y1); x.quadraticCurveTo(px + (r() - 0.5) * 18, y1 - len / 2, px + (r() - 0.5) * 34, y1 - len); x.stroke(); }
    const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; return t;
  });
}
