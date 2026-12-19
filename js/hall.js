// Halle: Boden mit Handball-Linien, Wände, Decke, Licht, zwei feste Handballtore, Auswechselbänke
import * as THREE from 'three';
import { HALL, GOAL } from './config.js';
import * as TX from './textures.js';

const M = (o) => new THREE.MeshStandardMaterial(o);

export function buildHall(scene, q) {
  const hall = new THREE.Group(); hall.name = 'hall'; scene.add(hall);
  const { L, W, H } = HALL; const hx = L / 2, hz = W / 2;
  const add = (geo, mat, x, y, z, { cast = false, receive = true, parent = hall } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // Boden
  const ft = TX.floorTextures();
  const floorMat = M({ map: ft.map, bumpMap: ft.bump, bumpScale: 0.3, roughness: 0.5 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; hall.add(floor);
  const baseMat = M({ color: 0x2c3138, roughness: 0.7 });

  // Wände
  const plaster = TX.plasterTexture(); plaster.repeat.set(10, 3);
  const plasterMat = M({ map: plaster, roughness: 0.92 });
  const slat = TX.slatTexture();
  const slatMat = (rx, ry) => M({ map: TX.tiled(slat, rx, ry), roughness: 0.62 });
  const felt = TX.feltTexture();
  const feltMat = M({ map: felt, roughness: 1 });
  function wall(len, x, z, rotY, panels = true, doors = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; hall.add(g);
    add(box(len, 2.6, 0.2), slatMat(len / 2, 1.6), 0, 1.3, 0, { parent: g });
    add(box(len, H - 2.6, 0.2), plasterMat, 0, 2.6 + (H - 2.6) / 2, 0, { parent: g });
    if (panels) {
      const n = Math.max(1, Math.floor(len / 2.8));
      for (let i = 0; i < n; i++) for (const y of [4.4, 6.4]) add(box(1.8, 1.5, 0.06), feltMat, -len / 2 + len / n * (i + 0.5), y, 0.13, { parent: g });
    }
    if (doors) { // geschlossene Geräteraumtore (nur optisch)
      const dm = M({ color: 0xd4d8dc, roughness: 0.45, metalness: 0.25 });
      for (const dx of [-13, 0, 13]) {
        add(box(6, 3, 0.06), dm, dx, 1.5, 0.13, { parent: g });
        for (let k = 1; k < 8; k++) add(box(6, 0.025, 0.08), baseMat, dx, k * 3 / 8, 0.14, { parent: g });
      }
    }
    return g;
  }
  wall(L, 0, hz + 0.1, Math.PI);
  wall(L, 0, -hz - 0.1, 0, true, 1);
  wall(W + 0.4, hx + 0.1, 0, -Math.PI / 2);
  wall(W + 0.4, -hx - 0.1, 0, Math.PI / 2);
  // Prallschutz hinter den Toren
  const pad = M({ color: 0x1f4f9a, roughness: 0.85 });
  add(box(0.06, 2.2, 8), pad, hx - 0.12, 1.1, 0); add(box(0.06, 2.2, 8), pad, -hx + 0.12, 1.1, 0);

  // Decke (eigene Gruppe, wird in der Ansicht von oben ausgeblendet)
  const ceiling = new THREE.Group(); ceiling.name = 'ceiling'; hall.add(ceiling);
  const ceilMat = M({ color: 0xdedcd6, roughness: 0.95 });
  const sky = [-15, -5, 5, 15], sw = 3.2; let prev = -hx; const stripes = [];
  for (const sx of sky) { stripes.push([prev, sx - sw / 2]); prev = sx + sw / 2; } stripes.push([prev, hx]);
  for (const [a, b] of stripes) add(box(b - a, 0.2, W + 0.4), ceilMat, (a + b) / 2, H + 0.1, 0, { parent: ceiling });
  const skyMat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff });
  for (const sx of sky) { const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, W - 4), skyMat); m.rotation.x = Math.PI / 2; m.position.set(sx, H + 0.15, 0); ceiling.add(m); }
  const steel = M({ color: 0x59616b, roughness: 0.55, metalness: 0.7 });
  for (let x = -hx + 2; x <= hx - 1; x += 4.4) add(box(0.35, 0.55, W), steel, x, H - 0.45, 0, { parent: ceiling });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3dd });
  for (const z of [-7, 0, 7]) for (let x = -18; x <= 18; x += 6) { add(box(2.4, 0.08, 0.35), lampMat, x, H - 0.78, z, { receive: false, parent: ceiling }); add(box(2.5, 0.06, 0.45), steel, x, H - 0.72, z, { receive: false, parent: ceiling }); }

  // Anzeigetafel an der Nordwand
  const sbCanvas = document.createElement('canvas'); sbCanvas.width = 512; sbCanvas.height = 192;
  const sbTex = new THREE.CanvasTexture(sbCanvas); sbTex.colorSpace = THREE.SRGBColorSpace; sbTex.anisotropy = 4;
  const sbFrame = add(box(4.4, 1.7, 0.2), M({ color: 0x15181d, roughness: 0.5 }), 0, 5.6, -hz + 0.12);
  const sbScreen = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 1.54), new THREE.MeshBasicMaterial({ map: sbTex, toneMapped: false }));
  sbScreen.position.set(0, 5.6, -hz + 0.23); hall.add(sbScreen);
  const scoreboard = {
    set(o = {}) {
      const x = sbCanvas.getContext('2d'); x.fillStyle = '#05070a'; x.fillRect(0, 0, 512, 192);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#ffb020'; x.font = '700 44px system-ui, sans-serif'; x.fillText(o.time || '00:00', 256, 42);
      x.font = '700 30px system-ui, sans-serif';
      x.fillStyle = o.colA || '#ff4d58'; x.fillText((o.nameA || 'HEIM').toUpperCase(), 110, 90);
      x.fillStyle = o.colB || '#4d8bff'; x.fillText((o.nameB || 'GAST').toUpperCase(), 402, 90);
      x.fillStyle = '#f2f4f7'; x.font = '800 70px system-ui, sans-serif'; x.fillText(String(o.a ?? 0), 110, 148); x.fillText(String(o.b ?? 0), 402, 148);
      x.fillStyle = '#5a6270'; x.fillText(':', 256, 142);
      sbTex.needsUpdate = true;
    },
  };
  scoreboard.set();

  // Auswechselbänke + Zeitnehmertisch (Südseite, außerhalb des Feldes)
  const benchMat = M({ color: 0x3a4250, roughness: 0.6 }), seatMat = M({ color: 0xb98b52, roughness: 0.6 });
  for (const s of [-1, 1]) {
    const bx = s * 7.5, bz = 11.1;
    add(box(5, 0.06, 0.42), seatMat, bx, 0.45, bz, { cast: true });
    for (const dx of [-2.2, 0, 2.2]) add(box(0.06, 0.45, 0.38), benchMat, bx + dx, 0.22, bz, { cast: true });
  }
  add(box(3, 0.75, 0.7), benchMat, 0, 0.375, 11.2, { cast: true });

  // Tore
  const goals = [makeGoal(1, q), makeGoal(-1, q)];
  for (const g of goals) hall.add(g);

  // Licht
  const hemi = new THREE.HemisphereLight(0xe8f1ff, 0xb59a74, 0.95); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.0);
  sun.position.set(4, 24, 6); sun.target.position.set(4, 0, 0);
  if (q.shadow) {
    sun.castShadow = true; sun.shadow.mapSize.set(q.shadow, q.shadow);
    const sc = sun.shadow.camera; sc.left = -24; sc.right = 24; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 50;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  }
  scene.add(sun, sun.target);
  if (q.lights) { const fill = new THREE.PointLight(0xfff0dd, 60, 40, 1.4); fill.position.set(0, H - 1.2, 0); scene.add(fill); }
  return { group: hall, floor, goals, sun, ceiling, scoreboard };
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
