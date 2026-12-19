// Spielerfigur: Geometrie (3 Detailstufen) + Zwei-Knochen-IK für Arme und Beine.
// Die Figur blickt lokal nach +Z, links = +X, oben = +Y. Ursprung = Boden unter dem Becken.
// Die Bewegung (Pose) wird in motion.js berechnet; hier wird sie nur angewendet.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0);
const _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

export const BODY = {
  hipW: 0.092, thigh: 0.445, shin: 0.43, ankleH: 0.075, footL: 0.26,
  spine: 0.13, chestH: 0.36, shoulderW: 0.185, upper: 0.29, fore: 0.255, handL: 0.17,
  neck: 0.1, headR: 0.105,
};
export const STAND_Y = BODY.thigh + BODY.shin + BODY.ankleH; // ~0.95

/** Zwei-Knochen-IK: Gelenkposition (Knie/Ellbogen) */
export function solveTwoBone(root, target, l1, l2, pole, out) {
  _a.subVectors(target, root);
  let dist = _a.length();
  const dir = _a.divideScalar(dist || 1);
  dist = Math.min(Math.max(dist, Math.abs(l1 - l2) + 0.01), (l1 + l2) * 0.9995);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (_b.lengthSq() < 1e-8) _b.set(0, 0, 1).addScaledVector(dir, -dir.z);
  _b.normalize();
  out.copy(root).addScaledVector(dir, a).addScaledVector(_b, h);
  // tatsächliches Ende (falls Ziel nicht erreichbar)
  return dist;
}

/** Profil-Lathe entlang -Y (0 … -len), Radien rs an Stellen ts (0..1), elliptisch skaliert */
function limbGeo(len, prof, seg, sx = 1, sz = 1) {
  const pts = prof.map(([t, r]) => new THREE.Vector2(Math.max(r, 0.0005), -t * len));
  const g = new THREE.LatheGeometry(pts, seg);
  if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}

function capsuleProfile(r0, r1, len, n = 8) {
  // abgerundete Enden + leichte Muskelwölbung
  const p = [];
  const e0 = r0 / len, e1 = r1 / len;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; p.push([e0 - Math.cos(a) * e0, Math.sin(a) * r0]); }
  p.push([0.35, Math.max(r0, r1) * 1.06]);
  for (let i = n; i >= 0; i--) { const a = (i / n) * Math.PI / 2; p.push([1 - e1 + Math.cos(a) * e1, Math.sin(a) * r1]); }
  return p;
}

/** Radius eines Profils an Stelle t (lineare Interpolation) */
function rAt(prof, t) {
  if (t <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) if (t <= prof[i][0]) { const [t0, r0] = prof[i - 1], [t1, r1] = prof[i]; return r0 + (r1 - r0) * (t - t0) / (t1 - t0 || 1); }
  return prof[prof.length - 1][1];
}
/** Gebogene Fläche, die genau auf einem elliptischen Lathe-Körper liegt (für Nummern/Aufdrucke).
 *  yToT: lokale Höhe → Profilstelle t; side: +1 vorne, -1 hinten */
function surfacePatch(prof, yToT, sx, sz, side, w, y0, y1, lift = 0.003, nx = 10, ny = 8) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= ny; j++) {
    const y = y0 + (y1 - y0) * j / ny, r = rAt(prof, yToT(y)), rx = r * sx, rz = r * sz;
    for (let i = 0; i <= nx; i++) {
      const x = -w / 2 + w * i / nx, q = Math.min(0.97, Math.abs(x) / rx);
      pos.push(x, y, side * (rz * Math.sqrt(1 - q * q) + lift));
      uv.push(side > 0 ? i / nx : 1 - i / nx, j / ny);
    }
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; if (side > 0) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Trikotnummer als Textur (wird je Nummer/Farbe nur einmal erzeugt) */
const numTex = new Map();
function numberTexture(n, fill, stroke, res) {
  const key = n + fill + stroke + res; if (numTex.has(key)) return numTex.get(key);
  const c = document.createElement('canvas'); c.width = c.height = res; const g = c.getContext('2d');
  const txt = String(n), fs = res * (txt.length > 1 ? 0.78 : 0.9);
  g.font = `900 ${fs}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (txt.length > 1) { g.save(); g.translate(res / 2, res / 2); g.scale(0.8, 1); g.translate(-res / 2, -res / 2); }
  g.lineJoin = 'round'; g.lineWidth = res * 0.07; g.strokeStyle = stroke; g.strokeText(txt, res / 2, res * 0.54);
  g.fillStyle = fill; g.fillText(txt, res / 2, res * 0.54);
  if (txt.length > 1) g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  numTex.set(key, t); return t;
}
const hexCss = (h) => '#' + h.toString(16).padStart(6, '0');
const lum = (h) => ((h >> 16 & 255) * 0.299 + (h >> 8 & 255) * 0.587 + (h & 255) * 0.114) / 255;

const SKIN = [0xf1c8a8, 0xe0ac86, 0xc98e66, 0xa8714d, 0x7a4e33, 0x5a3a26];
const HAIR = [0x2a1d14, 0x3c2a1c, 0x5a3d22, 0x8a6236, 0xc9a35c, 0x14110f, 0x6b2f1a];

export class Human {
  constructor({ kit, detail = 1, lefty = false, gk = false, height = 1, rand = Math.random, number = null }) {
    this.detail = detail; this.lefty = lefty; this.gk = gk; this.s = height;
    const seg = [8, 14, 26][detail];
    const root = this.root = new THREE.Group();
    const scaleG = this.body = new THREE.Group(); scaleG.scale.setScalar(height); root.add(scaleG);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const skinC = SKIN[Math.floor(rand() * SKIN.length)];
    const mats = this.mats = {
      skin: detail >= 2 ? new THREE.MeshPhysicalMaterial({ color: skinC, roughness: 0.52, sheen: 0.25, sheenRoughness: 0.6, sheenColor: 0xffe0d0 }) : std({ color: skinC, roughness: 0.62 }),
      shirt: detail >= 2 ? new THREE.MeshPhysicalMaterial({ color: kit.shirt, roughness: 0.7, sheen: 0.35, sheenRoughness: 0.8, sheenColor: new THREE.Color(kit.shirt).lerp(new THREE.Color(0xffffff), 0.35), side: THREE.DoubleSide }) : std({ color: kit.shirt, roughness: 0.78, side: THREE.DoubleSide }),
      trim: std({ color: kit.trim, roughness: 0.7 }),
      shorts: std({ color: kit.shorts, roughness: 0.82, side: THREE.DoubleSide }),
      sock: std({ color: gk ? kit.shorts : kit.trim === 0xffffff ? 0xf2f2f2 : kit.shirt, roughness: 0.9, side: THREE.DoubleSide }),
      shoe: std({ color: [0xf4f4f6, 0x1d1f24, 0x2a5bd7, 0xe2e4e8][Math.floor(rand() * 4)], roughness: 0.5 }),
      sole: std({ color: 0xd9d2c4, roughness: 0.9 }),
      hair: std({ color: HAIR[Math.floor(rand() * HAIR.length)], roughness: 0.85 }),
      dark: std({ color: 0x1b1410, roughness: 0.5 }),
    };
    const mk = (geo, mat, parent = scaleG) => { const m = new THREE.Mesh(geo, mat); m.castShadow = detail > 0; m.receiveShadow = false; parent.add(m); return m; };
    const B = BODY;

    // ---- Becken + Hose
    this.pelvis = new THREE.Group(); scaleG.add(this.pelvis);
    const shortsLen = gk ? 0.42 : 0.24;
    mk(limbGeo(0.27, detail ? [[0, 0.118], [0.25, 0.156], [0.65, 0.168], [1, 0.17]] : [[0, 0.13], [1, 0.165]], seg, 1.0, 0.74), mats.shorts, this.pelvis).position.y = 0.17;
    // ---- Rumpf (Brustkorb) als Kind des Beckens
    this.chest = new THREE.Group(); this.chest.position.y = B.spine; this.pelvis.add(this.chest);
    const torsoProf = detail
      ? [[0, 0.135], [0.1, 0.142], [0.35, 0.158], [0.6, 0.176], [0.8, 0.188], [0.9, 0.19], [0.95, 0.165], [0.985, 0.11], [1, 0.05]]
      : [[0, 0.14], [0.8, 0.18], [1, 0.08]];
    const torso = mk(limbGeo(0.46, torsoProf, seg, 1.0, 0.62), mats.shirt, this.chest); torso.rotation.x = Math.PI; torso.position.y = -0.06;
    // Schulterpartie (Trapez/Deltamuskel unter dem Trikot): verbindet Rumpf und Schultern, keine „Kugelgelenke“ mehr
    if (detail >= 1) {
      const yoke = mk(new THREE.CapsuleGeometry(0.062, 0.25, 6, seg), mats.shirt, this.chest);
      yoke.rotation.z = Math.PI / 2; yoke.scale.set(1, 1, 0.78); yoke.position.set(0, 0.318, -0.008);
    }
    if (detail >= 1) { // Kragen + Seitenstreifen
      const col = mk(new THREE.TorusGeometry(0.052, 0.011, 6, seg), mats.trim, this.chest); col.rotation.x = Math.PI / 2; col.position.set(0, 0.395, 0.004); col.scale.set(1.1, 0.9, 1);
    }
    // Trikotnummer: groß auf dem Rücken, klein auf der Brust (ab Mittel), auf der Hose (Hoch)
    if (number != null) {
      const light = lum(kit.shirt) > 0.55, fill = light ? '#15181d' : '#ffffff';
      const stroke = Math.abs(lum(kit.trim) - lum(kit.shirt)) > 0.25 ? hexCss(kit.trim) : (light ? '#ffffff' : '#15181d');
      const res = detail >= 2 ? 256 : 128;
      const nm = new THREE.MeshStandardMaterial({ map: numberTexture(number, fill, stroke, res), transparent: true, alphaTest: 0.35, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
      this.mats.num = nm;
      const yToT = (y) => (y + 0.06) / 0.46;
      const back = new THREE.Mesh(surfacePatch(torsoProf, yToT, 1.0, 0.62, -1, 0.2, 0.09, 0.3), nm); back.renderOrder = 2; this.chest.add(back);
      if (detail >= 1) { const fr = new THREE.Mesh(surfacePatch(torsoProf, yToT, 1.0, 0.62, 1, 0.085, 0.2, 0.285, 0.003, 6, 4), nm); fr.position.x = -0.055; fr.renderOrder = 2; this.chest.add(fr); }
    }
    if (detail >= 2 && number == null) { const lg = mk(new THREE.CircleGeometry(0.03, 12), mats.trim, this.chest); lg.position.set(-0.07, 0.26, 0.115); }

    // ---- Kopf
    this.neckG = new THREE.Group(); this.neckG.position.y = 0.38; this.chest.add(this.neckG);
    mk(limbGeo(0.12, [[0, 0.05], [1, 0.047]], Math.max(8, seg - 6)), mats.skin, this.neckG).rotation.x = Math.PI;
    this.head = new THREE.Group(); this.head.position.y = 0.12; this.neckG.add(this.head);
    const headGeo = new THREE.SphereGeometry(B.headR, seg, Math.max(6, seg - 4)); headGeo.scale(0.9, 1.12, 1.0);
    const headM = mk(headGeo, mats.skin, this.head); headM.position.y = 0.055;
    const hairGeo = new THREE.SphereGeometry(B.headR * 1.04, seg, Math.max(6, seg - 4), 0, Math.PI * 2, 0, Math.PI * 0.52); hairGeo.scale(0.92, 1.12, 1.04);
    const hairM = mk(hairGeo, mats.hair, this.head); hairM.position.set(0, 0.066, -0.008); hairM.rotation.x = -0.25;
    // Frisur-Varianten (hohe Detailstufe): Zopf, Haarband, kurzer Schnitt
    const hairStyle = rand();
    if (detail >= 1 && hairStyle < 0.3) {
      const tail = mk(new THREE.CapsuleGeometry(0.03, 0.12, 4, 8), mats.hair, this.head); tail.position.set(0, 0.02, -0.11); tail.rotation.x = 0.5;
      const band = mk(new THREE.TorusGeometry(0.03, 0.008, 5, 10), mats.trim, this.head); band.position.set(0, 0.07, -0.095); band.rotation.x = 0.4;
    } else if (detail >= 1 && hairStyle < 0.5) {
      const hb = mk(new THREE.TorusGeometry(0.1, 0.011, 6, seg), mats.trim, this.head); hb.position.set(0, 0.105, 0); hb.rotation.x = Math.PI / 2 - 0.25; hb.scale.set(0.93, 1.05, 1);
    }
    if (detail >= 1) {
      // Nase, Ohren, Augen
      const nose = mk(new THREE.ConeGeometry(0.016, 0.04, 6), mats.skin, this.head); nose.position.set(0, 0.045, 0.1); nose.rotation.x = Math.PI / 2 + 0.25;
      for (const s of [-1, 1]) {
        const ear = mk(new THREE.SphereGeometry(0.022, 8, 6), mats.skin, this.head); ear.scale.set(0.45, 1, 0.8); ear.position.set(s * 0.093, 0.055, -0.005);
        if (detail >= 2) {
          const eye = mk(new THREE.SphereGeometry(0.011, 8, 6), mats.dark, this.head); eye.position.set(s * 0.034, 0.075, 0.094);
          const brow = mk(new THREE.BoxGeometry(0.03, 0.006, 0.01), mats.hair, this.head); brow.position.set(s * 0.035, 0.094, 0.097);
        }
      }
      if (detail >= 2) { const mouth = mk(new THREE.BoxGeometry(0.034, 0.005, 0.01), std({ color: 0x8a4a3a }), this.head); mouth.position.set(0, 0.005, 0.098); }
    }
    // Torwart: Hose lang, Ärmel lang
    // ---- Arme
    const armSleeve = gk ? 1 : 0.42;
    this.arms = [1, -1].map((side) => {
      const upper = mk(limbGeo(B.upper, capsuleProfile(0.052, 0.04, B.upper), seg), mats.skin);
      const sleeve = mk(limbGeo(B.upper * armSleeve, [[0, 0.064], [0.2, 0.066], [1, gk ? 0.05 : 0.06]], seg), mats.shirt, upper);
      sleeve.position.y = 0.005;
      if (detail >= 1 && !gk) { const cuff = mk(new THREE.TorusGeometry(0.061, 0.0065, 6, seg), mats.trim, upper); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.005 - B.upper * armSleeve + 0.006; }
      const fore = mk(limbGeo(B.fore, capsuleProfile(0.04, 0.03, B.fore), seg), gk ? mats.shirt : mats.skin);
      const hand = new THREE.Group(); scaleG.add(hand);
      const palmG = new THREE.SphereGeometry(0.048, Math.max(8, seg - 4), 8); palmG.scale(0.82, 1.15, 0.4);
      const palm = mk(palmG, mats.skin, hand); palm.position.y = -0.052;
      if (detail >= 1) {
        const fg = new THREE.CapsuleGeometry(0.028, 0.05, 4, Math.max(8, seg - 6)); fg.scale(1.25, 1, 0.5);
        const fing = mk(fg, mats.skin, hand); fing.position.set(0, -0.115, 0.006); fing.rotation.x = 0.3;
        const tg = new THREE.CapsuleGeometry(0.012, 0.035, 3, 6);
        const th = mk(tg, mats.skin, hand); th.position.set(side * 0.035, -0.06, 0.018); th.rotation.z = -side * 0.55; th.rotation.x = 0.4;
      }
      const sh = mk(new THREE.SphereGeometry(0.049, seg, Math.max(6, seg - 6)), mats.shirt); sh.scale.set(0.95, 1, 1);
      // Ellbogen-Gelenk (verdeckt den Übergang Ober-/Unterarm)
      const el = detail >= 1 ? mk(new THREE.SphereGeometry(0.037, Math.max(8, seg - 6), 8), gk ? mats.shirt : mats.skin) : null;
      if (detail >= 2) { // Bizeps-Wölbung
        const bi = mk(new THREE.SphereGeometry(0.036, 10, 8), mats.skin, upper); bi.scale.set(1, 2.2, 1); bi.position.set(0, -B.upper * 0.55, 0.014);
      }
      return { side, upper, fore, hand, sh, el, elbow: V(), shoulder: V(), wrist: V() };
    });
    // ---- Beine
    this.legs = [1, -1].map((side) => {
      const thigh = mk(limbGeo(B.thigh, capsuleProfile(0.078, 0.055, B.thigh), seg), mats.skin);
      const shortLeg = mk(limbGeo(B.thigh * (gk ? 1 : 0.52), gk ? [[0, 0.092], [0.5, 0.086], [1, 0.064]] : [[0, 0.098], [0.5, 0.099], [0.92, 0.097], [1, 0.094]], seg), mats.shorts, thigh);
      const shin = mk(limbGeo(B.shin, [[0, 0.05], [0.04, 0.054], [0.3, 0.056], [0.75, 0.038], [1, 0.033]], seg), mats.skin);
      const sock = mk(limbGeo(B.shin * 0.64, [[0, 0.06], [0.08, 0.062], [0.3, 0.061], [0.7, 0.047], [1, 0.042]], seg), mats.sock, shin); sock.position.y = -B.shin * 0.36;
      if (detail >= 1 && !gk) { const band = mk(new THREE.TorusGeometry(0.0605, 0.0055, 6, seg), kit.trim === 0xffffff ? mats.shirt : mats.trim, shin); band.rotation.x = Math.PI / 2; band.position.y = -B.shin * 0.36 - 0.022; }
      if (gk) shortLeg.material = mats.shorts;
      const foot = new THREE.Group(); scaleG.add(foot);
      const up = mk(detail ? limbGeo(0.25, [[0, 0.03], [0.15, 0.048], [0.6, 0.05], [0.9, 0.04], [1, 0.012]], seg, 1, 0.75) : new THREE.BoxGeometry(0.1, 0.08, 0.26), mats.shoe, foot);
      if (detail) { up.rotation.x = -Math.PI / 2; up.position.set(0, -0.035, -0.06); up.scale.set(1, 1, 0.9); } else up.position.set(0, -0.03, 0.06);
      const sole = mk(new THREE.BoxGeometry(0.1, 0.025, 0.27), mats.sole, foot); sole.position.set(0, -0.0625, 0.065);
      // Knie-Gelenk und Wade
      const kn = detail >= 1 ? mk(new THREE.SphereGeometry(0.05, Math.max(8, seg - 6), 8), gk ? mats.shorts : mats.skin) : null;
      if (kn) kn.scale.set(0.95, 1.05, 0.9);
      if (detail >= 2) { const calf = mk(new THREE.SphereGeometry(0.045, 10, 8), mats.skin, shin); calf.scale.set(1, 2.4, 1); calf.position.set(0, -B.shin * 0.3, -0.016); }
      return { side, thigh, shin, foot, kn, hip: V(), knee: V(), ankle: V() };
    });
    this.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    this._ballLocal = V();
  }

  setVisible(v) { this.root.visible = v; }

  /**
   * Wendet eine Pose an. Alle Vektoren im Körper-Lokalraum (ohne Skalierung, Meter):
   *  pose.pelvis {y, pitch, roll, yaw}, pose.chest {pitch, roll, yaw}, pose.head {yaw, pitch}
   *  pose.feet[0|1] {pos: Vector3 (Knöchel), yaw, pitch}, pose.hands[0|1] {pos: Vector3 (Handgelenk), pole: Vector3}
   *  Index 0 = links (+X), 1 = rechts (-X)
   */
  apply(pose) {
    const s = this.s, B = BODY;
    const pel = this.pelvis;
    pel.position.set(pose.pelvis.x || 0, pose.pelvis.y / s, pose.pelvis.z || 0);
    pel.rotation.set(pose.pelvis.pitch, pose.pelvis.yaw, pose.pelvis.roll, 'YXZ');
    this.chest.rotation.set(pose.chest.pitch, pose.chest.yaw, pose.chest.roll, 'YXZ');
    this.neckG.rotation.set(pose.head.pitch * 0.35, pose.head.yaw * 0.35, 0, 'YXZ');
    this.head.rotation.set(pose.head.pitch * 0.65, pose.head.yaw * 0.65, 0, 'YXZ');
    this.root.updateMatrixWorld(true);
    // Body-Gruppe hat Skalierung s; Lokalraum der Gruppe = Meter / s.
    const bodyInv = _inv.copy(this.body.matrixWorld).invert();

    // Beine
    for (let i = 0; i < 2; i++) {
      const L = this.legs[i], f = pose.feet[i];
      L.hip.set(L.side * B.hipW, 0, 0); pel.localToWorld(L.hip).applyMatrix4(bodyInv);
      L.ankle.copy(f.pos).divideScalar(s);
      // Kniepol: nach vorn (Fußrichtung) + leicht nach außen
      _c.set(Math.sin(f.yaw) + L.side * 0.12, 0.1, Math.cos(f.yaw)).normalize();
      solveTwoBone(L.hip, L.ankle, B.thigh, B.shin, _c, L.knee);
      // Knöchel ggf. auf reale Beinlänge kürzen
      _d.subVectors(L.ankle, L.knee); const dl = _d.length(); if (dl > B.shin) L.ankle.copy(L.knee).addScaledVector(_d, B.shin / dl);
      orient(L.thigh, L.hip, L.knee, f.yaw);
      orient(L.shin, L.knee, L.ankle, f.yaw);
      L.foot.position.copy(L.ankle);
      if (L.kn) L.kn.position.copy(L.knee);
      L.foot.rotation.set(f.pitch || 0, f.yaw, f.roll || 0, 'YXZ');
    }
    // Arme
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], h = pose.hands[i];
      A.shoulder.set(A.side * B.shoulderW, 0.33, 0); this.chest.localToWorld(A.shoulder).applyMatrix4(bodyInv);
      A.wrist.copy(h.pos).divideScalar(s);
      solveTwoBone(A.shoulder, A.wrist, B.upper, B.fore, h.pole, A.elbow);
      _d.subVectors(A.wrist, A.elbow); const dl = _d.length(); if (dl > B.fore) A.wrist.copy(A.elbow).addScaledVector(_d, B.fore / dl);
      A.sh.position.copy(A.shoulder);
      if (A.el) A.el.position.copy(A.elbow);
      orient(A.upper, A.shoulder, A.elbow, 0);
      orient(A.fore, A.elbow, A.wrist, 0);
      A.hand.position.copy(A.wrist);
      // Handausrichtung: entlang Unterarm, Handfläche zeigt nach innen bzw. zur gewünschten Richtung
      _d.subVectors(A.wrist, A.elbow).normalize();
      _q.setFromUnitVectors(DOWN, _d);
      A.hand.quaternion.copy(_q);
      if (h.palm != null) { _q2.setFromAxisAngle(DOWN, h.palm); A.hand.quaternion.multiply(_q2); }
      else { _q2.setFromAxisAngle(DOWN, -A.side * 1.3); A.hand.quaternion.multiply(_q2); }
      if (h.bend) { _q2.setFromAxisAngle(V(1, 0, 0), h.bend); A.hand.quaternion.multiply(_q2); }
    }
  }

  /** Weltposition des Handgelenks (für den Ball) */
  handWorld(i, out) {
    const A = this.arms[i];
    out.copy(A.wrist); return this.body.localToWorld(out);
  }
  /** Welt-Punkt in der Handfläche (Ballmitte bei Einhandhaltung) */
  palmWorld(i, out, r = 0.093) {
    const A = this.arms[i];
    _a.set(0, -0.09, 0.012 + r); _a.applyQuaternion(A.hand.quaternion).add(A.wrist);
    out.copy(_a); return this.body.localToWorld(out);
  }
}

const _dir = V(), _up = V(), _x = V();
/** Mesh von a nach b ausrichten (Mesh zeigt lokal nach -Y), Drehung um die Achse über yaw stabilisiert */
function orient(mesh, a, b, yaw) {
  mesh.position.copy(a);
  _dir.subVectors(b, a).normalize();
  // stabile Basis: -Y = dir, Z ungefähr = Blickrichtung (yaw)
  _x.set(Math.sin(yaw), 0, Math.cos(yaw)); // gewünschtes Z
  _up.copy(_dir).negate(); // lokales +Y
  const zAxis = _x.addScaledVector(_up, -_x.dot(_up));
  if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1).addScaledVector(_up, -_up.z);
  zAxis.normalize();
  const xAxis = _a.crossVectors(_up, zAxis).normalize();
  _m.makeBasis(xAxis, _up, zAxis);
  mesh.quaternion.setFromRotationMatrix(_m);
}
