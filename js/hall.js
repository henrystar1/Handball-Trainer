// Halle: Spielfeld mit Handball-Linien, Tribünen mit Publikum, LED-Banden, Dachtragwerk, Licht, zwei Handballtore, Bänke
import * as THREE from 'three';
import { GOAL } from './config.js';
import * as TX from './textures.js';
import { buildCrowd } from './crowd.js';

const M = (o) => new THREE.MeshStandardMaterial(o);
/** Innenmaße: Wände bei x = ±EX, Nordwand (hinter der Haupttribüne) NZ, Südwand SZ, Dachunterkante RH */
export const ARENA = { EX: 27, NZ: -23.5, SZ: 18, RH: 11.5 };

/** Sammelt viele Quader/Geometrien je Material und fasst sie zu einem Zeichenaufruf zusammen */
class Batch {
  constructor(parent) { this.parent = parent; this.map = new Map(); }
  geo(g, mat, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)), n = g.index ? g.toNonIndexed() : g; n.applyMatrix4(m);
    if (!this.map.has(mat)) this.map.set(mat, []); this.map.get(mat).push(n); return this;
  }
  /** Quader; uv: Meter pro Texturkachel (sonst 0…1 je Fläche) */
  box(w, h, d, mat, x, y, z, { ry = 0, rx = 0, rz = 0, uv = 0 } = {}) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (uv) { const u = g.attributes.uv, S = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) { const f = S[i >> 2]; u.setXY(i, u.getX(i) * f[0] / uv, u.getY(i) * f[1] / uv); } }
    return this.geo(g, mat, x, y, z, ry, rx, rz);
  }
  flush({ cast = false, receive = true } = {}) {
    const out = [];
    for (const [mat, L] of this.map) {
      let n = 0; for (const g of L) n += g.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
      for (const g of L) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      const m = new THREE.Mesh(g, mat); m.castShadow = cast && !mat.isMeshBasicMaterial; m.receiveShadow = receive; this.parent.add(m); out.push(m);
    }
    this.map.clear(); return out;
  }
}

export function buildHall(scene, q) {
  const hall = new THREE.Group(); hall.name = 'hall'; scene.add(hall);
  const { EX, NZ, SZ, RH } = ARENA, midZ = (NZ + SZ) / 2, D = SZ - NZ;
  const add = (geo, mat, x, y, z, { cast = false, receive = true, parent = hall } = {}) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), B = new Batch(hall);

  // ---- Boden: lackierter Schwingboden (Spiegelung der Hallenlichter), außen dunkler Umlauf
  const ft = TX.floorTextures(q);
  const floorMat = M({ map: ft.map, roughnessMap: ft.rough, roughness: 1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(TX.FLOOR.L, TX.FLOOR.W), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; hall.add(floor);
  const around = M({ color: 0x2a3038, roughness: 0.55 });
  const ar = new THREE.Mesh(new THREE.PlaneGeometry(EX * 2, D), around); ar.rotation.x = -Math.PI / 2; ar.position.set(0, -0.012, midZ); ar.receiveShadow = true; hall.add(ar);

  // ---- Wände
  const slat = TX.slatTexture(), wood = M({ map: slat, roughness: 0.55 }), concreteT = TX.concreteTexture(), white = M({ map: concreteT, color: 0xf2f0ea, roughness: 0.92 }), dark = M({ color: 0x23282f, roughness: 0.85 });
  const conc = M({ map: concreteT, color: 0xa9adb2, roughness: 0.9 }), steel = M({ color: 0x737c87, roughness: 0.42, metalness: 0.75 }), black = M({ color: 0x15181d, roughness: 0.6 });
  for (const s of [-1, 1]) { // Stirnwände: Holzlamellen, heller Putz, Fensterband
    B.box(0.3, 3.4, D, wood, s * (EX + 0.15), 1.7, midZ, { uv: 2 }); B.box(0.3, 0.1, D, steel, s * (EX + 0.13), 3.45, midZ);
    B.box(0.3, RH - 3.4, D, white, s * (EX + 0.15), 3.4 + (RH - 3.4) / 2, midZ, { uv: 5 });
  }
  B.box(EX * 2, RH, 0.3, white, 0, RH / 2, NZ - 0.15, { uv: 5 }); B.box(EX * 2, RH, 0.3, white, 0, RH / 2, SZ + 0.15, { uv: 5 });
  // Fensterbänder hoch oben (Milchglas, Tageslicht)
  const winT = TX.windowTexture(), win = new THREE.MeshBasicMaterial({ map: winT, color: 0xdfeaf5 });
  for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) B.box(0.05, 1.7, 4.4, win, s * (EX - 0.02), 9.4, midZ + k * 5.2);
  for (let x = -22.5; x <= 22.5; x += 5) { B.box(4.4, 1.5, 0.05, win, x, 9.7, NZ + 0.03); B.box(4.4, 1.5, 0.05, win, x, 9.7, SZ - 0.03); }

  // ---- Dach: Trapezblech, Fachwerkbinder, Lichtbänder, Lüftungsrohre (wird in der Ansicht von oben ausgeblendet)
  const ceiling = new THREE.Group(); ceiling.name = 'ceiling'; hall.add(ceiling);
  const C = new Batch(ceiling), roofT = TX.roofTexture(), roof = M({ map: roofT, color: 0xc9cfd6, roughness: 0.8, metalness: 0.1 }), truss = M({ color: 0xe4e7ea, roughness: 0.5, metalness: 0.35 });
  C.box(EX * 2, 0.2, D, roof, 0, RH + 1.7, midZ, { uv: 2 });
  const zA = NZ, zB = SZ, yb = RH - 0.3, yt = RH + 1.45;
  for (let x = -24; x <= 24; x += 6) {
    C.box(0.22, 0.2, D, truss, x, yb, midZ); C.box(0.22, 0.2, D, truss, x, yt, midZ);
    const n = 14, dz = (zB - zA) / n; for (let k = 0; k < n; k++) { const L = Math.hypot(dz, yt - yb), a = Math.atan2(yt - yb, dz) * (k % 2 ? 1 : -1); C.box(0.11, 0.11, L, truss, x, (yb + yt) / 2, zA + (k + 0.5) * dz, { rx: a }); }
  }
  for (let z = NZ + 3; z < SZ; z += 5.4) C.box(EX * 2, 0.16, 0.12, truss, 0, yt - 0.05, z);
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.86, 1.75) }); const rows = [-8.4, -2.8, 2.8, 8.4];
  for (const z of rows) for (let x = -21; x <= 21; x += 6) { C.box(3.0, 0.05, 0.62, lamp, x, RH - 0.62, z); C.box(3.16, 0.10, 0.78, steel, x, RH - 0.54, z); for (const s of [-1.3, 1.3]) C.box(0.02, 0.5, 0.02, steel, x + s, RH - 0.28, z); }
  for (const z of [-15.5, 13.5]) { const g = new THREE.CylinderGeometry(0.42, 0.42, EX * 2 - 2, 14); C.geo(g, steel, 0, RH - 0.1, z, 0, 0, Math.PI / 2); for (let x = -23; x < 24; x += 5) C.box(0.5, 0.3, 0.5, black, x, RH - 0.55, z); }
  C.flush({ receive: false });

  // ---- Tribünen
  const stands = [];
  const seatRows = []; // {x,y,z,ry}
  const stand = (z0, dir, y0, n, X, { rowD = 0.86, rise = 0.42, aisles = [-12, 0, 12] } = {}) => { // dir = -1 nach Norden, +1 nach Süden ansteigend
    for (let r = 0; r < n; r++) {
      const z = z0 + dir * (r + 0.5) * rowD, y = y0 + r * rise;
      B.box(X * 2, 0.42, rowD, conc, 0, y - 0.21, z, { uv: 3 }); B.box(X * 2, 0.025, 0.05, M_edge, 0, y + 0.005, z - dir * (rowD / 2 - 0.03));
      for (const a of aisles) { B.box(1.1, 0.21, rowD * 0.5, conc, a, y + 0.105, z + dir * rowD * 0.25, { uv: 3 }); B.box(1.1, 0.02, 0.05, yellow, a, y + 0.215, z + dir * 0.02); }
      for (let x = -X + 0.4; x <= X - 0.35; x += 0.54) if (!aisles.some(a => Math.abs(a - x) < 0.82)) seatRows.push({ x, y, z: z + dir * 0.10, ry: dir < 0 ? 0 : Math.PI, r, st: stands.length });
    }
    stands.push({ z0, dir, y0, n });
  };
  const M_edge = M({ color: 0x4b525b, roughness: 0.7 }), yellow = M({ color: 0xe7b928, roughness: 0.7 });
  stand(-12.9, -1, 0.75, 11, 24.5);                         // Haupttribüne Nord
  stand(13.4, 1, 3.55, 5, 24.5, { aisles: [-14, 0, 14] });  // Oberrang Süd über den Kabinen
  // Haupttribüne: Front, Geländer
  B.box(49, 0.75, 0.12, dark, 0, 0.375, -12.86);
  const glassM = new THREE.MeshStandardMaterial({ color: 0xbfd6e2, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false });
  const railing = (z, y) => { add(box(49, 0.85, 0.02), glassM, 0, y + 0.47, z, { receive: false }); B.box(49, 0.05, 0.06, steel, 0, y + 0.95, z); for (let x = -24.5; x <= 24.6; x += 1.75) B.box(0.045, 0.95, 0.045, steel, x, y + 0.47, z); };
  railing(-12.86, 0.75); railing(13.3, 3.55);
  for (const x of [-24.5, 24.5]) { const len = 11 * 0.86; B.box(0.08, 5.4, len, dark, x + Math.sign(x) * 0.06, 2.4, -12.9 - len / 2); }
  // Südseite: Wand mit Kabinen unter dem Oberrang
  B.box(EX * 2, 3.13, 0.2, wood, 0, 1.56, 13.1, { uv: 2 }); B.box(EX * 2, 0.55, 0.35, dark, 0, 3.32, 13.14);
  // Sitzschalen
  const seatG = seatGeometry(), nS = seatRows.length, seats = new THREE.InstancedMesh(seatG, M({ color: 0xffffff, roughness: 0.45 }), nS), m4 = new THREE.Matrix4(), col = new THREE.Color();
  seatRows.forEach((s, k) => { m4.makeRotationY(s.ry).setPosition(s.x, s.y, s.z); seats.setMatrixAt(k, m4); const v = Math.sin(s.x * 12.9 + s.r * 78.2) * 0.5 + 0.5; col.set(s.r % 5 === 4 || Math.abs(Math.abs(s.x) - 6 - s.r * 0.4) < 0.6 ? 0xcfd6de : 0x1c4fa8).multiplyScalar(0.86 + v * 0.16); seats.setColorAt(k, col); });
  seats.receiveShadow = false; hall.add(seats);
  const crowd = buildCrowd(hall, q, seatRows);

  // ---- LED-Banden rund ums Feld
  const led = buildLed(hall, B, black);

  // ---- Videowände (Spielstand)
  const sb = scoreboardTexture(), sbMat = new THREE.MeshBasicMaterial({ map: sb.tex, toneMapped: false });
  for (const s of [-1, 1]) { add(box(0.3, 3.1, 6.3), black, s * (EX - 0.2), 6.35, 0); const p = add(new THREE.PlaneGeometry(6.0, 2.8), sbMat, s * (EX - 0.36), 6.35, 0); p.rotation.y = -s * Math.PI / 2; }
  add(box(6.3, 3.1, 0.3), black, 0, 7.6, NZ + 0.2); add(new THREE.PlaneGeometry(6.0, 2.8), sbMat, 0, 7.6, NZ + 0.37);

  // ---- Fangnetze hinter den Toren
  const netT = TX.netTexture(); for (const s of [-1, 1]) { const t = netT.clone(); t.repeat.set(16 / 0.24, 5 / 0.24); t.needsUpdate = true; const n = add(new THREE.PlaneGeometry(16, 5), new THREE.MeshBasicMaterial({ map: t, color: 0x9aa3ad, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }), s * 24.2, 3.4, 0, { receive: false }); n.rotation.y = Math.PI / 2; B.box(0.05, 0.05, 16, steel, s * 24.2, 5.9, 0); for (const z of [-8, 8]) B.box(0.08, 5.9, 0.08, steel, s * 24.2, 2.95, z); }

  // ---- Auswechselbänke, Zeitnehmertisch
  const seatB = M({ color: 0x1d242e, roughness: 0.5 }), cush = M({ color: 0x1f4f9a, roughness: 0.6 });
  for (const s of [-1, 1]) for (let k = 0; k < 9; k++) { const x = s * 7.5 + (k - 4) * 0.62; B.box(0.5, 0.09, 0.44, cush, x, 0.42, 11.14); B.box(0.5, 0.55, 0.07, cush, x, 0.78, 11.40, { rx: 0.14 }); B.box(0.44, 0.05, 0.38, seatB, x, 0.355, 11.14); }
  for (const s of [-1, 1]) { B.box(5.6, 0.06, 0.08, steel, s * 7.5, 0.31, 11.14); for (const dx of [-2.6, 0, 2.6]) B.box(0.06, 0.31, 0.42, steel, s * 7.5 + dx, 0.155, 11.14); }
  B.box(3.4, 0.05, 0.75, white, 0, 0.76, 11.3); B.box(3.4, 0.72, 0.05, cush, 0, 0.39, 10.95); for (const x of [-0.9, 0.1, 1.0]) { B.box(0.36, 0.24, 0.02, black, x, 0.91, 11.25, { rx: -0.25 }); B.box(0.36, 0.015, 0.24, black, x, 0.79, 11.42); }

  const goals = [makeGoal(1, q), makeGoal(-1, q)]; for (const g of goals) hall.add(g);

  // ---- Licht: weiches Deckenlicht aus vielen Leuchten, eine Schattenlichtquelle
  scene.add(new THREE.HemisphereLight(0xf2f5fa, 0x9c7f58, q.detail ? 0.34 : 1.1));
  const sun = new THREE.DirectionalLight(0xfff6e8, q.detail ? 2.7 : 2.1); sun.position.set(7, 24, 9); sun.target.position.set(4, 0, 0);
  if (q.shadow) { sun.castShadow = true; sun.shadow.mapSize.set(q.shadow, q.shadow); const sc = sun.shadow.camera; sc.left = -25; sc.right = 25; sc.top = 13.5; sc.bottom = -13.5; sc.near = 6; sc.far = 40; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 4; sun.shadow.intensity = 0.8; }
  scene.add(sun, sun.target);
  if (q.detail) { const rim = new THREE.DirectionalLight(0xdfeaff, 0.75); rim.position.set(-14, 12, -10); scene.add(rim); }

  const banners = buildBanners(hall, led);
  buildExtras(hall, B, q);
  B.flush({ cast: false });
  return { group: hall, floor, goals, sun, ceiling, scoreboard: sb, crowd, banners, led };
}

/** Umgebungslicht für Spiegelungen: vereinfachte Halle (heller Boden, dunkles Dach mit Lichtbändern, Fenster) */
export function arenaEnvironment() {
  const s = new THREE.Scene(), W = 54, H = 13, D = 42, mb = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  const pl = (w, h, m, x, y, z, rx, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.set(rx, ry, 0); s.add(p); };
  pl(W, D, mb(0xb48a55, 0.55), 0, -1.2, 0, -Math.PI / 2, 0); pl(W, D, mb(0x59616b, 0.55), 0, H, 0, Math.PI / 2, 0);
  pl(W, 6, mb(0x2c4a7a, 0.5), 0, 1.5, -D / 2, 0, 0); pl(W, 8, mb(0xe8e6e0, 0.55), 0, 8.5, -D / 2, 0, 0); pl(W, 14, mb(0xc9b48f, 0.45), 0, 6, D / 2, 0, 0);
  for (const x of [-1, 1]) { pl(D, 4, mb(0x9a6f42, 0.5), x * W / 2, 1, 0, 0, Math.PI / 2); pl(D, 10, mb(0xe8e6e0, 0.55), x * W / 2, 8, 0, 0, Math.PI / 2); pl(D * 0.8, 1.8, mb(0xdfeaf5, 2.4), x * (W / 2 - 0.1), 8.6, 0, 0, Math.PI / 2); }
  for (const z of [-8.4, -2.8, 2.8, 8.4]) for (let x = -21; x <= 21; x += 6) pl(3.4, 1.0, mb(0xfff4e2, 17), x, H - 0.8, z, Math.PI / 2, 0);
  return s;
}

function seatGeometry() { // Schalensitz aus wenigen Flächen: Sitzfläche, Lehne, Fuß
  const b = new Batch({ add() {} }), m = {}; b.box(0.44, 0.05, 0.40, m, 0, 0.42, 0.02); b.box(0.44, 0.40, 0.045, m, 0, 0.64, -0.19, { rx: -0.14 }); b.box(0.08, 0.40, 0.10, m, 0, 0.2, -0.05);
  let g; b.parent = { add(x) { g = x.geometry; } }; b.flush(); return g;
}

/** LED-Banden: leuchtende Laufschrift in Vereinsfarben */
function buildLed(hall, B, black) {
  const mk = () => { const c = document.createElement('canvas'); c.width = 2048; c.height = 96; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return { c, t }; };
  const A = mk(), h = 0.82, W = 17.5, mats = [];
  const panel = (len, x, z, ry, off) => {
    const t = A.t.clone(); t.repeat.set(len / W, 1); t.offset.x = off; const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xd8d8d8 }); mats.push({ m, t, off });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, h), m); p.position.set(x, h / 2 + 0.06, z); p.rotation.y = ry; p.rotation.order = 'YXZ'; hall.add(p);
    const bx = Math.sin(ry), bz = Math.cos(ry); B.box(ry % Math.PI ? 0.14 : len + 0.06, h + 0.10, ry % Math.PI ? len + 0.06 : 0.14, black, x - bx * 0.08, (h + 0.10) / 2, z - bz * 0.08);
  };
  panel(43.4, 0, -11.95, 0, 0); for (const s of [-1, 1]) { panel(8.6, s * 22.9, -7.4, -s * Math.PI / 2, 0.2); panel(8.6, s * 22.9, 7.4, -s * Math.PI / 2, 0.6); panel(5.6, s * 23.3, 0, -s * Math.PI / 2, 0.4); }
  for (const s of [-1, 1]) panel(8.4, s * 17.2, 12.1, Math.PI, 0.3);
  return { A, mats, update(t) { for (const m of mats) m.t.offset.x = (m.off + t * 0.012) % 1; }, refresh() { A.t.needsUpdate = true; for (const m of mats) m.t.needsUpdate = true; } };
}

function scoreboardTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 478; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sb = { tex, set(o = {}) {
    const x = c.getContext('2d'), W = 1024, H = 478, g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0c1420'); g.addColorStop(1, '#05080d'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = o.colA || '#ff4d58'; x.fillRect(0, 118, 14, 330); x.fillStyle = o.colB || '#4d8bff'; x.fillRect(W - 14, 118, 14, 330);
    x.fillStyle = '#ffc24a'; x.font = '800 92px system-ui, sans-serif'; x.fillText(o.time || '00:00', W / 2, 66);
    const fit = (t, px, max) => { let f = px; do { x.font = `800 ${f}px system-ui, sans-serif`; f -= 3; } while (x.measureText(t).width > max && f > 18); };
    x.fillStyle = '#dfe5ee'; const a = (o.nameA || 'Heim').toUpperCase(), b = (o.nameB || 'Gast').toUpperCase(); fit(a, 52, 420); x.fillText(a, 250, 165); fit(b, 52, 420); x.fillText(b, W - 250, 165);
    x.fillStyle = '#fff'; x.font = '900 230px system-ui, sans-serif'; x.fillText(String(o.a ?? 0), 250, 335); x.fillText(String(o.b ?? 0), W - 250, 335); x.fillStyle = '#5d6b7e'; x.font = '900 130px system-ui, sans-serif'; x.fillText(':', W / 2, 320);
    tex.needsUpdate = true;
  } }; sb.set(); return sb;
}

/** Handballtor 3 x 2 m, rot-weiß, mit Netz. side=+1 → Tor bei x=+20 (Öffnung zeigt nach -x) */
function makeGoal(side, q) {
  const g = new THREE.Group(); g.name = 'goal' + side;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4f4f4' : '#d62828'; x.fillRect(0, i * 8, 4, 8); }
  const stripe = new THREE.CanvasTexture(c); stripe.colorSpace = THREE.SRGBColorSpace; stripe.wrapS = stripe.wrapT = THREE.RepeatWrapping;
  const matFor = (len) => { const t = stripe.clone(); t.repeat.set(1, len / 0.4); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.15 }); };
  const hw = GOAL.w / 2 + 0.04, h = GOAL.h + 0.04, d = GOAL.d;
  const P = GOAL.post / 2;
  const bar = (w, hh, dd, px, py, pz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), mat); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  // Pfosten (quadratisch 8x8 cm) – Koordinaten lokal: Torlinie bei x=0, Netz nach +x
  bar(GOAL.post, h, GOAL.post, P, h / 2, -hw, matFor(h));
  bar(GOAL.post, h, GOAL.post, P, h / 2, hw, matFor(h));
  const cb = bar(GOAL.post, GOAL.post, hw * 2 + GOAL.post, P, h - P, 0, matFor(hw * 2)); // Latte
  const frame = new THREE.MeshStandardMaterial({ color: 0x8a9098, roughness: 0.5, metalness: 0.6 });
  bar(d, 0.03, 0.03, d / 2 + P, 0.015, -hw, frame); bar(d, 0.03, 0.03, d / 2 + P, 0.015, hw, frame);
  bar(0.03, 0.03, hw * 2, d + P, 0.015, 0, frame);
  // Netz
  const nc = document.createElement('canvas'); nc.width = nc.height = 64; const nx = nc.getContext('2d');
  nx.strokeStyle = 'rgba(245,245,245,0.95)'; nx.lineWidth = 3; nx.strokeRect(0, 0, 64, 64);
  const netTex = new THREE.CanvasTexture(nc); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.colorSpace = THREE.SRGBColorSpace;
  const netMat = (rx, ry) => { const t = netTex.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, opacity: 0.9 }); };
  const mesh = (geo, mat, px, py, pz, ry = 0, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.set(rx, ry, 0); g.add(m); return m; };
  const hb = h * 0.8;
  mesh(new THREE.PlaneGeometry(hw * 2, hb), netMat(hw * 2 / 0.1, hb / 0.1), d + P, hb / 2, 0, Math.PI / 2);
  const topLen = Math.hypot(d, h - hb);
  const top = mesh(new THREE.PlaneGeometry(topLen, hw * 2), netMat(topLen / 0.1, hw * 2 / 0.1), P + d / 2, (h + hb) / 2, 0, 0, -Math.PI / 2);
  top.rotation.set(-Math.PI / 2, 0, 0); top.rotateY(Math.atan2(h - hb, d));
  for (const s of [-1, 1]) {
    const shp = new THREE.Shape(); shp.moveTo(0, 0); shp.lineTo(d, 0); shp.lineTo(d, hb); shp.lineTo(0, h); shp.closePath();
    const sg = new THREE.ShapeGeometry(shp); const uv = sg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.1, uv.getY(i) / 0.1);
    mesh(sg, netMat(1, 1), P, 0, s * hw);
  }
  g.position.set(side * GOAL.x, 0, 0);
  if (side < 0) g.rotation.y = Math.PI;
  g.userData.net = { hb, h, d };
  return g;
}

/** Schild als Textur (Kabinen, Notausgang, Hallenname) */
function signTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Hallen-Details: Kabinen mit Schildern, Notausgänge, Ballwagen, Trinkflaschen */
function buildExtras(hall, B, q) {
  const add = (geo, mat, x, y, z, parent = hall) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), zW = 12.98;
  const frame = M({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.6 }), leaf = M({ color: 0x39434f, roughness: 0.5, metalness: 0.15 }), handle = M({ color: 0xcfd5db, roughness: 0.25, metalness: 0.9 });
  const gang = M({ color: 0x0d0f12, roughness: 1 });
  [[-13.2, 'KABINE HEIM', '#ff4d58', 2], [13.2, 'KABINE GAST', '#4d8bff', 2], [-3.4, 'KAMPFGERICHT', '#9aa6b5', 1.05], [3.4, 'SCHIEDSRICHTER', '#ffb020', 1.05]].forEach(([x, label, col, w]) => {
    const H = 2.25; B.box(w, H, 0.03, w > 1.5 ? gang : leaf, x, H / 2, zW); for (const s of [-1, 1]) B.box(0.08, H + 0.08, 0.14, frame, x + s * (w / 2 + 0.04), (H + 0.08) / 2, zW - 0.05); B.box(w + 0.16, 0.08, 0.14, frame, x, H + 0.04, zW - 0.05);
    if (w > 1.5) for (const s of [-1, 1]) B.box(0.95, H - 0.04, 0.05, leaf, x + s * (w / 2 + 0.36), H / 2, zW - 0.42, { ry: s * 0.95 }); else B.box(0.16, 0.03, 0.05, handle, x - 0.38, 1.05, zW - 0.05);
    const sg = add(new THREE.PlaneGeometry(Math.max(1.5, w), 0.34), new THREE.MeshBasicMaterial({ toneMapped: false, map: signTex(512, 112, (c, W2, h) => { c.fillStyle = '#11151b'; c.fillRect(0, 0, W2, h); c.fillStyle = col; c.fillRect(0, 0, 14, h); c.fillStyle = '#f2f4f7'; c.font = '800 50px system-ui, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, W2 / 2 + 7, h / 2 + 2); }) }), x, H + 0.36, zW - 0.02); sg.rotation.y = Math.PI;
  });
  // ---- Ballwagen mit Bällen (Südwest-Ecke)
  const cart = new THREE.Group(); cart.position.set(-20.6, 0, 11.9); hall.add(cart);
  const wire = M({ color: 0x8b939d, roughness: 0.35, metalness: 0.8 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(box(0.025, 0.85, 0.025), wire, sx * 0.4, 0.5, sz * 0.3, cart);
  for (const y of [0.18, 0.92]) { add(box(0.82, 0.025, 0.025), wire, 0, y, -0.3, cart); add(box(0.82, 0.025, 0.025), wire, 0, y, 0.3, cart); add(box(0.025, 0.025, 0.62), wire, -0.4, y, 0, cart); add(box(0.025, 0.025, 0.62), wire, 0.4, y, 0, cart); }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.SphereGeometry(0.04, 8, 6), M({ color: 0x15181d }), sx * 0.38, 0.04, sz * 0.28, cart);
  const ballMats = [M({ color: 0xf2f0ea, roughness: 0.55 }), M({ color: 0x2459b8, roughness: 0.55 }), M({ color: 0xd8342c, roughness: 0.55 })];
  let bi = 0; for (let ly = 0; ly < 3; ly++) for (let ix = 0; ix < 4; ix++) for (let iz = 0; iz < 3; iz++) { if (ly === 2 && (ix + iz) % 2) continue; const b = add(new THREE.SphereGeometry(0.093, 14, 10), ballMats[bi++ % 3], -0.28 + ix * 0.19, 0.3 + ly * 0.18, -0.19 + iz * 0.19, cart); b.castShadow = !!q.shadow; }
  // ---- Trinkflaschen vor den Bänken, Handtücher
  const bottle = [M({ color: 0x2f7fd8, roughness: 0.3, transparent: true, opacity: 0.85 }), M({ color: 0x23a35a, roughness: 0.3, transparent: true, opacity: 0.85 })];
  const cap = M({ color: 0x15181d, roughness: 0.5 });
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const x = s * 7.5 - 2.2 + k * 0.85 + (k % 2) * 0.12, z = 10.72 + (k % 3) * 0.05;
    add(new THREE.CylinderGeometry(0.035, 0.038, 0.22, 10), bottle[s > 0 ? 1 : 0], x, 0.11, z);
    add(new THREE.CylinderGeometry(0.018, 0.022, 0.04, 8), cap, x, 0.24, z);
  }
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) add(box(0.32, 0.02, 0.38), M({ color: [0xf4f4f4, 0xd9e6f5, 0xf0e2c9][k], roughness: 1 }), s * 7.5 - 1.5 + k * 1.4, 0.48, 11.16);
}

/** Vereinsbanner an Tribüne und Stirnwänden, dazu die Laufschrift der LED-Banden */
function buildBanners(hall, led) {
  const E = ARENA.EX;
  const spots = [
    { pos: [-13, 3.36, 12.95], rot: Math.PI, w: 7, h: 0.5, team: 0 }, { pos: [13, 3.36, 12.95], rot: Math.PI, w: 7, h: 0.5, team: 1 },
    { pos: [-E + 0.02, 5.6, -9.5], rot: Math.PI / 2, w: 5.4, h: 1.6, team: 0 }, { pos: [E - 0.02, 5.6, -9.5], rot: -Math.PI / 2, w: 5.4, h: 1.6, team: 0 },
    { pos: [-E + 0.02, 5.6, 9], rot: Math.PI / 2, w: 5.4, h: 1.6, team: 1 }, { pos: [E - 0.02, 5.6, 9], rot: -Math.PI / 2, w: 5.4, h: 1.6, team: 1 },
    { pos: [-14, 7.6, ARENA.NZ + 0.06], rot: 0, w: 8, h: 1.7, team: 0 }, { pos: [14, 7.6, ARENA.NZ + 0.06], rot: 0, w: 8, h: 1.7, team: 1 },
  ];
  const meshes = spots.map(sp => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 / sp.w * sp.h);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sp.w, sp.h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })); m.position.set(...sp.pos); m.rotation.y = sp.rot; hall.add(m);
    return { m, c, tex, sp };
  });
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  let sig = '';
  return {
    set(kits) {
      const teams = [kits.att, kits.def];
      const s2 = teams.map(k => (k.club || k.name) + k.shirt + k.trim + (k.logo ? k.logo.length : 0)).join('|');
      if (s2 === sig) return; sig = s2;
      { // LED-Bande
        const x = led.A.c.getContext('2d'), W = led.A.c.width, H = led.A.c.height, n = [teams[0], null, teams[1], null];
        n.forEach((k, i) => { const X = i * W / 4, w = W / 4, g = x.createLinearGradient(X, 0, X + w, 0); if (k) { g.addColorStop(0, hex(k.shirt)); g.addColorStop(0.5, hex(k.shorts ?? k.shirt)); g.addColorStop(1, hex(k.shirt)); } else { g.addColorStop(0, '#0b1220'); g.addColorStop(0.5, '#16325e'); g.addColorStop(1, '#0b1220'); }
          x.fillStyle = g; x.fillRect(X, 0, w, H); const lt = k && ((k.shorts ?? k.shirt) >> 8 & 255) > 150; x.fillStyle = lt ? '#111' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; const tx = (k ? k.fullName || 'Team ' + k.name : i === 1 ? 'Handball Trainer' : 'Fair Play').toUpperCase(); let f = 58; do { x.font = `900 ${f}px system-ui, sans-serif`; f -= 3; } while (x.measureText(tx).width > w * 0.86); x.fillText(tx, X + w / 2, H / 2 + 3); });
        led.refresh();
      }
      for (const B of meshes) {
        const k = teams[B.sp.team], x = B.c.getContext('2d'), W = B.c.width, H = B.c.height;
        const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, hex(k.shirt)); g.addColorStop(1, hex(k.shorts ?? k.shirt));
        x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.fillStyle = hex(k.trim); x.fillRect(0, 0, W, H * 0.07); x.fillRect(0, H * 0.93, W, H * 0.07);
        const name = (k.fullName || 'Handball Trainer').toUpperCase();
        const draw = (img) => {
          let tx = W / 2;
          if (img) { const ih = H * 0.72, iw = img.width / img.height * ih; x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.roundRect(H * 0.12, H * 0.1, iw + H * 0.08, H * 0.8, 12); x.fill(); x.drawImage(img, H * 0.16, H * 0.14, iw, ih); tx = W / 2 + (iw + H * 0.2) / 2; }
          const light = ((k.shirt >> 16 & 255) * 0.3 + (k.shirt >> 8 & 255) * 0.59 + (k.shirt & 255) * 0.11) > 150;
          x.fillStyle = light ? '#15181d' : '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
          let fs = H * 0.42; x.font = `800 ${fs}px system-ui, sans-serif`;
          while (x.measureText(name).width > W - (img ? H * 1.6 : H * 0.6) && fs > 20) { fs -= 4; x.font = `800 ${fs}px system-ui, sans-serif`; }
          x.fillText(name, tx, H * 0.53); B.tex.needsUpdate = true;
        };
        if (k.logo) { const im = new Image(); im.onload = () => draw(im); im.src = k.logo; } else draw(null);
      }
    },
  };
}

