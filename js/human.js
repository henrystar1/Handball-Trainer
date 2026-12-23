// Spielerfigur: geskinntes Körpermodell (assets/figur.bin, erzeugt aus CC0-Daten von MakeHuman mit tools/figur/bake.py).
// Die Figur blickt lokal nach +Z, links = +X, oben = +Y. Ursprung = Boden unter dem Becken.
// Die Bewegung (Pose) wird in motion.js berechnet; hier werden Gelenke (Zwei-Knochen-IK) und Knochenmatrizen bestimmt.
import * as THREE from 'three';
import { clothTexture, clothNormal, skinTexture, hairTexture } from './kit.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M4 = THREE.Matrix4, Q = THREE.Quaternion;
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _q = new Q(), _q2 = new Q(), _q3 = new Q(), _m = new M4(), _m2 = new M4(), _s1 = V(1, 1, 1);

// Körpermaße des Modells (Meter, Figur 1,80 m)
export const BODY = { hipW: 0.113, thigh: 0.440, shin: 0.449, ankleH: 0.076, ball: 0.13, spine: 0.169, shoulderH: 0.478, shoulderW: 0.193, upper: 0.260, fore: 0.286, headY: 0.73 };
export const STAND_Y = 0.955;
export const PALM = 0.088; // Handgelenk → Handfläche

// ------------------------------------------------------------------ Modell laden
let DATA = null;
export async function loadFigure(base = new URL('../assets/', import.meta.url)) {
  if (DATA) return DATA;
  const [info, bin] = await Promise.all([fetch(new URL('figur.json', base)).then(r => r.json()), fetch(new URL('figur.bin', base)).then(r => r.arrayBuffer())]);
  const j = Object.fromEntries(Object.entries(info.joints).map(([k, v]) => [k, V(...v)]));
  const idx = Object.fromEntries(info.bones.map((b, i) => [b, i]));
  DATA = { info, bin, j, idx, geo: new Map(), bind: bindFrames(j) };
  return DATA;
}
export const figureReady = () => !!DATA;

/** Bezugsrahmen der Knochen in der Ruhepose (Drehmatrizen als Quaternion) */
function bindFrames(j) {
  const B = {};
  for (const [s, sg] of [['L', 1], ['R', -1]]) {
    const up = V().subVectors(j['farm' + s], j['uarm' + s]).normalize(), fo = V().subVectors(j['hand' + s], j['farm' + s]).normalize();
    const n = V().crossVectors(up, fo).normalize(); // Beugeachse Ellbogen
    B['uarm' + s] = frame(up, n, new Q()); B['farm' + s] = frame(fo, n, new Q());
    const hd = V().subVectors(j['fing' + s], j['hand' + s]).normalize(), acr = V().subVectors(j['pinky' + s], j['index' + s]);
    const pn = V().crossVectors(hd, acr).normalize(); if (pn.y > 0) pn.negate(); // Handfläche zeigt in der Ruhepose nach unten
    B['hand' + s] = frame(hd, pn, new Q()); B['palm' + s] = pn;
    B['curl' + s] = V().crossVectors(hd, pn).normalize();
    // Verdrehung der Hand gegenüber dem Unterarm in Ruhe
    const a = V().crossVectors(j['shin' + s].clone().sub(j['thigh' + s]).normalize(), V(1, 0, 0));
    B['thigh' + s] = frame(V().subVectors(j['shin' + s], j['thigh' + s]).normalize(), V(0, 0, 1), new Q()); B['shin' + s] = frame(V().subVectors(j['foot' + s], j['shin' + s]).normalize(), V(0, 0, 1), new Q());
    void a; void sg;
  }
  for (const k of Object.keys(B)) if (B[k].isQuaternion) B[k].invert();
  return B;
}
/** Rahmen: -Y = dir, Z ≈ ref (senkrecht gemacht) */
const _x = V(), _y = V(), _z = V();
function frame(dir, ref, out) {
  _y.copy(dir).negate(); _z.copy(ref).addScaledVector(_y, -ref.dot(_y)); if (_z.lengthSq() < 1e-8) _z.set(0.01, 0, 1).addScaledVector(_y, -_y.z); _z.normalize();
  _x.crossVectors(_y, _z).normalize(); _m2.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_m2);
}

function geometry(name, variant = 0) {
  const key = name + '/' + variant; if (DATA.geo.has(key)) return DATA.geo.get(key);
  const e = DATA.info.meshes[name], b = DATA.bin, v = Math.min(variant, e.pos.length - 1), g = new THREE.BufferGeometry();
  const p = new Int16Array(b, e.pos[v], e.n * 3), pf = new Float32Array(e.n * 3); for (let i = 0; i < pf.length; i++) pf[i] = p[i] / 10000;
  g.setAttribute('position', new THREE.BufferAttribute(pf, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, e.nor[v], e.n * 4), 4, true));
  const u = new Uint16Array(b, e.uv, e.n * 2), uf = new Float32Array(e.n * 2); for (let i = 0; i < uf.length; i++) uf[i] = u[i] / 65535 * 4;
  g.setAttribute('uv', new THREE.BufferAttribute(uf, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(b, e.skin, e.n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(b, e.weight, e.n * 4), 4, true));
  const ao = new Uint8Array(b, e.ao, e.n), col = new Uint8Array(e.n * 4); for (let i = 0; i < e.n; i++) { const a = Math.max(26, 90 + (ao[i] * 1.5 / 255 - 0.5) * 165); col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = a; col[i * 4 + 3] = 255; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, e.index, e.tri * 3), 1));
  g.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 2.4);
  DATA.geo.set(key, g); return g;
}

/** Zwei-Knochen-IK: Gelenkposition (Knie/Ellbogen) */
export function solveTwoBone(root, target, l1, l2, pole, out) {
  _a.subVectors(target, root);
  let dist = _a.length();
  const dir = _a.divideScalar(dist || 1);
  dist = Math.min(Math.max(dist, Math.abs(l1 - l2) + 0.05), (l1 + l2) * 0.9985);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (_b.lengthSq() < 1e-8) _b.set(0, 0, 1).addScaledVector(dir, -dir.z);
  _b.normalize();
  out.copy(root).addScaledVector(dir, a).addScaledVector(_b, h);
  target.copy(root).addScaledVector(dir, dist);
  return _b;
}

const SKIN = [0xdba583, 0xcf9670, 0xd69f7a, 0xb9805a, 0x94623f, 0x65402a];
const HAIR = [0x2a1b10, 0x3a2616, 0x59391d, 0x7d5930, 0xb08a4e, 0x120e0c, 0x6b341a];
const LODS = [2, 1, 0];

export class Human {
  /** detail 0..2 (-1 = Zuschauer), gk = lange Kleidung (Torwart/Trainer) */
  constructor({ kit, detail = 1, lefty = false, gk = false, height = 1, rand = Math.random, number = null, coach = false, text = '' }) {
    if (!DATA) throw new Error('Figur noch nicht geladen');
    this.detail = detail; this.lefty = lefty; this.gk = gk; this.s = height;
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.body.scale.setScalar(height); this.root.add(this.body);
    const L = detail < 0 ? 3 : LODS[detail], fit = gk || coach ? 'lang' : 'feld';
    const dark = rand() < 0.16, variant = dark ? 2 : [0, 1, 3, 0][Math.floor(rand() * 4)];
    const skinC = dark ? SKIN[4 + Math.floor(rand() * 2)] : SKIN[Math.floor(rand() * 4)];
    const hc = HAIR[dark ? 5 : Math.floor(rand() * HAIR.length)], style = dark ? 1 : Math.floor(rand() * 3), iris = dark ? 1 : Math.floor(rand() * 6), shoe = Math.floor(rand() * 5);
    const res = [256, 512, 1024][detail] || 64, browC = '#' + new THREE.Color(hc).multiplyScalar(0.75).getHexString();
    const std = (o) => new THREE.MeshStandardMaterial(o), nm = detail > 0 ? clothNormal(detail > 1 ? 1024 : 512) : null;
    this.mats = {
      cloth: std({ map: clothTexture(kit, { number, gk: gk || coach, coach, iris, shoe, res, text }), normalMap: nm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.82, vertexColors: true, side: THREE.DoubleSide }),
      skin: std({ color: skinC, map: skinTexture({ brow: browC, beard: rand() < 0.4 || coach ? 1 : 0, res: detail > 1 ? 512 : 256 }), roughness: 0.56, vertexColors: true }),
      hair: std({ color: new THREE.Color(hc).multiplyScalar(1.7), map: hairTexture(), alphaTest: 0.42, roughness: 0.62, vertexColors: true, side: THREE.DoubleSide }),
    };
    if (detail > 0) this.mats.skin.onBeforeCompile = skinShader;
    const nb = DATA.info.bones.length;
    this.bones = DATA.info.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    const inv = DATA.info.bones.map(b => new M4().makeTranslation(-DATA.j[bj(b)].x, -DATA.j[bj(b)].y, -DATA.j[bj(b)].z));
    this.skeleton = new THREE.Skeleton(this.bones, inv);
    this.meshes = [[`${fit}.cloth.${L}`, 'cloth'], [`${fit}.skin.${L}`, 'skin'], [`haar${style}.${L}`, 'hair']].map(([n, m]) => {
      const me = new THREE.SkinnedMesh(geometry(n, variant), this.mats[m]); me.bindMode = THREE.DetachedBindMode; me.bind(this.skeleton, new M4());
      me.castShadow = true; me.receiveShadow = detail > 1; me.frustumCulled = false; this.body.add(me); return me;
    });
    this.head = new THREE.Object3D(); this.body.add(this.head); // Kopfmitte (für Kamera und Schilder)
    this.arms = [1, -1].map(side => ({ side, S: side > 0 ? 'L' : 'R', shoulder: V(), elbow: V(), wrist: V(), q: new Q() }));
    this.legs = [1, -1].map(side => ({ side, S: side > 0 ? 'L' : 'R', hip: V(), knee: V(), ankle: V() }));
    this._qp = new Q(); this._qc = new Q(); this._qs = new Q(); this._pp = V(); this._cp = V(); this._sp = V(); this._np = V(); this._hp = V();
    void nb;
  }
  setVisible(v) { this.root.visible = v; }
  dispose() { this.skeleton.dispose(); for (const m of Object.values(this.mats)) m.dispose(); }

  bone(name, pos, quat) { this.bones[DATA.idx[name]].matrixWorld.compose(pos, quat, _s1); }

  /**
   * Wendet eine Pose an. Alle Vektoren im Körper-Lokalraum (Meter, ohne Skalierung):
   *  pelvis {x,y,z,pitch,roll,yaw}, chest {pitch,roll,yaw}, head {yaw,pitch}
   *  feet[0|1] {pos: Knöchel, yaw, pitch (+ = Zehen nach unten), roll, toe}, hands[0|1] {pos: Handgelenk, pole, pn: Richtung der Handfläche|null, bend, grip}
   *  Index 0 = links (+X), 1 = rechts (-X)
   */
  apply(pose) {
    const s = this.s, B = BODY, J = DATA.j, F = DATA.bind, P = pose.pelvis, C = pose.chest;
    const qp = this._qp.setFromEuler(_eu.set(P.pitch, P.yaw, P.roll, 'YXZ')), qrel = _q.setFromEuler(_eu.set(C.pitch, C.yaw, C.roll, 'YXZ'));
    const qc = this._qc.copy(qp).multiply(qrel), qs = this._qs.copy(qp).slerp(qc, 0.5);
    const pp = this._pp.set(P.x || 0, P.y / s, P.z || 0);
    this.bone('pelvis', pp, qp);
    const sp = this._sp.subVectors(J.spine, J.pelvis).applyQuaternion(qp).add(pp); this.bone('spine', sp, qs);
    const cp = this._cp.subVectors(J.chest, J.spine).applyQuaternion(qs).add(sp); this.bone('chest', cp, qc);
    // Hals und Kopf
    const H = pose.head, np = this._np.subVectors(J.neck, J.chest).applyQuaternion(qc).add(cp);
    _q2.setFromEuler(_eu.set(H.pitch * 0.4, H.yaw * 0.4, (H.roll || 0) * 0.4, 'YXZ')); const qn = _q3.copy(qc).multiply(_q2); this.bone('neck', np, qn);
    const hp = this._hp.subVectors(J.head, J.neck).applyQuaternion(qn).add(np);
    _q2.setFromEuler(_eu.set(H.pitch * 0.6, H.yaw * 0.6, (H.roll || 0) * 0.6, 'YXZ')); qn.multiply(_q2); this.bone('head', hp, qn);
    this.head.position.set(0, 0.08, 0.02).applyQuaternion(qn).add(hp); this.head.quaternion.copy(qn);

    // Beine
    for (let i = 0; i < 2; i++) {
      const L = this.legs[i], f = pose.feet[i], S = L.S;
      L.hip.set(L.side * B.hipW, 0, 0).applyQuaternion(qp).add(pp);
      L.ankle.copy(f.pos).divideScalar(s);
      // Knie zeigt nach vorn: Mischung aus Fuß- und Beckenrichtung, leicht nach außen
      _c.set(Math.sin(f.yaw * 0.6 + P.yaw * 0.4) + L.side * (0.10 + (f.out || 0)), 0.12, Math.cos(f.yaw * 0.6 + P.yaw * 0.4)).normalize();
      const pole = solveTwoBone(L.hip, L.ankle, B.thigh, B.shin, _c, L.knee); _d.copy(pole);
      _e.subVectors(L.knee, L.hip).normalize(); this.bone('thigh' + S, L.hip, frame(_e, _d, _q).multiply(F['thigh' + S]));
      _e.subVectors(L.ankle, L.knee).normalize(); this.bone('shin' + S, L.knee, frame(_e, _d, _q).multiply(F['shin' + S]));
      _q.setFromEuler(_eu.set(f.pitch || 0, f.yaw, f.roll || 0, 'YXZ')); this.bone('foot' + S, L.ankle, _q);
      _f.subVectors(J['toe' + S], J['foot' + S]).applyQuaternion(_q).add(L.ankle);
      _q2.setFromAxisAngle(XA, -(f.toe != null ? f.toe : Math.max(0, f.pitch || 0) * 0.85)); this.bone('toe' + S, _f, _q.multiply(_q2));
    }
    // Arme
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], h = pose.hands[i], S = A.S;
      A.wrist.copy(h.pos).divideScalar(s);
      // Schulterblatt hebt und schiebt mit
      _a.set(A.side * B.shoulderW, B.shoulderH, 0.012); _b.subVectors(J['uarm' + S], J.chest).applyQuaternion(qc).add(cp);
      _c.subVectors(A.wrist, _b); const cl = _c.length() || 1; _c.divideScalar(cl).applyQuaternion(_q.copy(qc).invert());
      const ext = Math.min(1, cl / 0.5), up = Math.max(0, _c.y + 0.25) * 0.42 * ext, fw = _c.z * 0.28 * ext, cr = Math.max(0, -_c.x * A.side) * 0.22 * ext;
      _q.setFromEuler(_eu.set(0, -A.side * (fw + cr), A.side * up, 'YXZ')); const qcl = _q2.copy(qc).multiply(_q);
      _d.subVectors(J['clav' + S], J.chest).applyQuaternion(qc).add(cp); this.bone('clav' + S, _d, qcl);
      A.shoulder.subVectors(J['uarm' + S], J['clav' + S]).applyQuaternion(qcl).add(_d);
      const pole = solveTwoBone(A.shoulder, A.wrist, B.upper, B.fore, h.pole, A.elbow); _d.copy(pole);
      _e.subVectors(A.wrist, A.shoulder).normalize(); const n = _f.crossVectors(_d, _e).normalize(); // Beugeachse
      _e.subVectors(A.elbow, A.shoulder).normalize(); this.bone('uarm' + S, A.shoulder, frame(_e, n, _q).multiply(F['uarm' + S]));
      _e.subVectors(A.wrist, A.elbow).normalize(); const qf = _q.copy(frame(_e, n, _q3)).multiply(F['farm' + S]); this.bone('farm' + S, A.elbow, qf);
      // Hand: folgt dem Unterarm, Handfläche wird höchstens ~100° verdreht
      const nat = _a.copy(F['palm' + S]).applyQuaternion(qf); nat.addScaledVector(_e, -nat.dot(_e)).normalize();
      let tw = 0;
      if (h.pn) { _b.copy(h.pn).addScaledVector(_e, -h.pn.dot(_e)); if (_b.lengthSq() > 1e-4) { _b.normalize(); tw = Math.atan2(_c.crossVectors(nat, _b).dot(_e), nat.dot(_b)); if (Math.abs(tw) > 2.6) tw = 1.75 * Math.sign(tw); tw = Math.max(-1.75, Math.min(1.75, tw)); } }
      _q2.setFromAxisAngle(_e, tw * 0.5).multiply(qf); this.bone('twist' + S, A.elbow, _q2);
      _q3.setFromAxisAngle(_e, tw); nat.applyQuaternion(_q3);
      // Beugung im Handgelenk (+ = zur Handfläche)
      _c.crossVectors(_e, nat).normalize(); _q3.setFromAxisAngle(_c, h.bend || 0); _e.applyQuaternion(_q3); nat.applyQuaternion(_q3);
      const qh = A.q; frame(_e, nat, qh); _q2.copy(qh).multiply(F['hand' + S]); this.bone('hand' + S, A.wrist, _q2);
      // Finger
      const g = h.grip == null ? 0.35 : h.grip, ax = F['curl' + S];
      _q3.setFromAxisAngle(ax, g * 0.95 - 0.1); _d.subVectors(J['fing' + S], J['hand' + S]).applyQuaternion(_q2).add(A.wrist); const q1 = _q.copy(_q2).multiply(_q3); this.bone('fing' + S, _d, q1);
      _d.add(_a.subVectors(J['tip' + S], J['fing' + S]).applyQuaternion(q1)); _q3.setFromAxisAngle(ax, g * 1.3 - 0.15); this.bone('tip' + S, _d, q1.multiply(_q3));
      _d.subVectors(J['thumb' + S], J['hand' + S]).applyQuaternion(_q2).add(A.wrist); this.bone('thumb' + S, _d, _q2);
    }
  }

  /** Welt-Punkt der Ballmitte bei Einhandhaltung */
  palmWorld(i, out, r = 0.093) {
    const A = this.arms[i]; out.set(0, -PALM, r + 0.022).applyQuaternion(A.q).add(A.wrist); return this.body.localToWorld(out);
  }
  handWorld(i, out) { out.copy(this.arms[i].wrist); return this.body.localToWorld(out); }
}
const _eu = new THREE.Euler(), XA = V(1, 0, 0);
const bj = (b) => b.startsWith('twist') ? 'farm' + b.slice(-1) : b;

/** Haut: Licht dringt leicht ein (rötlicher Übergang zum Schatten) */
function skinShader(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
    float sssF = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.5);
    outgoingLight += diffuseColor.rgb * vec3(0.20, 0.055, 0.03) * (0.35 + sssF) * 0.55;
    #include <opaque_fragment>`);
}
