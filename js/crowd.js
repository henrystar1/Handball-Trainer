// Publikum: echte (stark vereinfachte) Figuren als Instanzen. Sitzende und jubelnde Haltung stecken beide in der Geometrie,
// die Bewegung (Atmen, Schauen, Aufspringen, Klatschen) rechnet die Grafikkarte. Kostet pro Bild fast nichts.
import * as THREE from 'three';
import { Human } from './human.js';
import { makePose, sitPose } from './motion.js';

const SHIRTS = [0xb3262c, 0x2a4f94, 0xd9d8d3, 0x2a2d33, 0xc09a34, 0x35593f, 0x9a5a36, 0x4c3d63, 0x868c94, 0x2f3f5c, 0x7e2f38, 0xaab3bb, 0x4d5842, 0x1a1c20, 0x5d6673, 0xc9c2b4, 0x3c4654], PANTS = [0x23324f, 0x1c1d22, 0x3f4a5c, 0x2f3b2f, 0x5a5348, 0x34425e], SKINS = [0xe6b795, 0xd9a27c, 0xc58d66, 0x9c6846, 0x6e4730], HAIRS = [0x2a1d14, 0x4a3220, 0xa98448, 0x14110f, 0x6e4c2a, 0x9a9a9a, 0x3a2616];

/** Figur in einer Haltung „einfrieren“: verformte Punkte aus dem Knochengerüst */
function freeze(human) {
  human.root.updateMatrixWorld(true); const P = []; const v = new THREE.Vector3();
  human.root.traverse(o => { if (!o.isSkinnedMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); o.applyBoneTransform(i, v); P.push(v.x, v.y, v.z); } });
  return P;
}
function variant(k) {
  let s = 91 + k * 977; const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const h = new Human({ kit: { shirt: 0x888888, shorts: 0x444444, trim: 0x888888 }, detail: -1, gk: true, coach: true, height: 1, rand });
  const sit = makePose(); sitPose(sit, k % 3, 1); h.apply(sit); const A = freeze(h);
  const up = makePose(); up.pelvis.y = 0.93; up.pelvis.z = 0.1; up.chest.pitch = -0.08; up.head.pitch = -0.05;
  for (let f = 0; f < 2; f++) { const g = f ? -1 : 1; up.feet[f].pos.set(g * 0.12, 0.076, 0.12); const hd = up.hands[f]; if (k % 2) { hd.pos.set(g * 0.30, 1.92 - f * 0.08, 0.12); hd.pole.set(g, -0.4, 0); } else { hd.pos.set(g * 0.06, 1.42, 0.40); hd.pole.set(g, -0.7, 0); } hd.grip = 0.2; hd.pn = k % 2 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-g, 0, 0); }
  h.apply(up); const Bp = freeze(h);
  const part = [], shade = [], idx = []; let off = 0;
  h.root.traverse(o => { if (!o.isSkinnedMesh) return; const g = o.geometry, u = g.attributes.uv, c = g.attributes.color, kind = o.material === h.mats.skin ? 2 : o.material === h.mats.hair ? 3 : 0; for (let i = 0; i < u.count; i++) { part.push(kind || (u.getY(i) > 0.5 ? 0 : u.getY(i) > 0.25 ? 1 : 4)); shade.push(c.getX(i)); } for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); off += u.count; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('aUp', new THREE.Float32BufferAttribute(Bp, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1)); g.setIndex(idx); g.computeVertexNormals(); h.dispose(); return g;
}

export function buildCrowd(hall, q, seats) {
  let seed = 777; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const occ = [0.22, 0.55, 0.72][q.detail], U = { uTime: { value: 0 }, uExc: { value: 0 } }, NV = q.detail ? 4 : 2, lists = Array.from({ length: NV }, () => []);
  for (const s of seats) { const clump = 0.75 + 0.35 * Math.sin(s.x * 0.55 + s.r * 1.3 + s.st * 2); if (rnd() < occ * clump) lists[Math.floor(rnd() * NV)].push(s); }
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aUp; attribute float aPart; attribute float aShade; attribute vec3 iShirt; attribute vec3 iPants; attribute vec3 iSkin; attribute vec3 iHair; attribute vec4 iRnd; uniform float uTime; uniform float uExc; varying vec3 vCol;`)
      .replace('#include <begin_vertex>', `float w=smoothstep(iRnd.y*.55,iRnd.y*.55+.25,uExc); vec3 transformed=mix(position,aUp,w);
      float t=uTime*(.7+iRnd.z*.6)+iRnd.x*40.; float up=smoothstep(.75,1.15,transformed.y);
      transformed.x+=sin(t*.6)*.022*up*(1.-w); transformed.z+=sin(t*.43+1.)*.018*up*(1.-w); transformed.y+=sin(t*1.5)*.004*up;
      transformed.y+=w*abs(sin(uTime*(6.5+iRnd.z*2.)+iRnd.x*6.3))*.075; if(aPart>1.5&&aPart<2.5&&transformed.y>1.6) transformed.x+=w*sin(uTime*9.+iRnd.x*9.)*.05;
      vCol=(aPart<.5?iShirt:aPart<1.5?iPants:aPart<2.5?iSkin:aPart<3.5?iHair:vec3(.05))*(aShade*aShade*1.15);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vCol;');
  };
  const m4 = new THREE.Matrix4(), c = new THREE.Color(), e = new THREE.Euler(), qt = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  lists.forEach((L, k) => {
    if (!L.length) return; const g = variant(k), n = L.length, im = new THREE.InstancedMesh(g, mat, n), F = { iShirt: SHIRTS, iPants: PANTS, iSkin: SKINS, iHair: HAIRS };
    for (const [nm, set] of Object.entries(F)) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = rnd(); c.set(set[Math.floor(r * set.length)]); if (nm === 'iShirt') c.multiplyScalar(0.8 + rnd() * 0.3); c.toArray(a, i * 3); } g.setAttribute(nm, new THREE.InstancedBufferAttribute(a, 3)); }
    const R = new Float32Array(n * 4); for (let i = 0; i < R.length; i++) R[i] = rnd(); g.setAttribute('iRnd', new THREE.InstancedBufferAttribute(R, 4));
    L.forEach((s, i) => { const h = 0.9 + rnd() * 0.12, tow = Math.atan2(s.x * 0.5 - s.x, -s.z) * 0.35; e.set(0, s.ry + (s.ry ? -1 : 1) * tow * (s.z < 0 ? 1 : 1) + (rnd() - 0.5) * 0.3, 0); qt.setFromEuler(e); m4.compose(p.set(s.x + (rnd() - 0.5) * 0.05, s.y - 0.02, s.z + (s.ry ? -1 : 1) * -0.02), qt, sc.setScalar(h)); im.setMatrixAt(i, m4); });
    im.frustumCulled = false; im.receiveShadow = false; im.castShadow = false; hall.add(im);
  });
  let excite = 0, last = -1, lvl = 0;
  return {
    count: lists.reduce((a, L) => a + L.length, 0),
    cheer(s = 1) { excite = Math.max(excite, s); },
    update(t) { const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last)); last = t; excite = Math.max(0, excite - dt * 0.24); lvl += (Math.min(1, excite * 1.5) - lvl) * Math.min(1, dt * 5); U.uTime.value = t % 1000; U.uExc.value = lvl; },
  };
}
