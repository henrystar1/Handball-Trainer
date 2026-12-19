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
  const sbFrame = add(box(4.4, 1.7, 0.2), M({ color: 0x15181d, roughness: 0.5 }), 0, 6.7, -hz + 0.12);
  const sbScreen = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 1.54), new THREE.MeshBasicMaterial({ map: sbTex, toneMapped: false }));
  sbScreen.position.set(0, 6.7, -hz + 0.23); hall.add(sbScreen);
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
  const crowd = buildStand(hall, q, hz);
  const banners = buildBanners(hall, hx, hz);
  buildExtras(hall, hx, hz, q);
  return { group: hall, floor, goals, sun, ceiling, scoreboard, crowd, banners };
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

/** Wandbanner mit Vereinsnamen (und ggf. selbst geladenem Logo) */
/** Schild als Textur (Kabinen, Notausgang, Hallenname) */
function signTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Hallen-Details: Kabinengänge mit Schildern, Notausgänge, Uhr, Hallenname, Ballwagen, Trinkflaschen, Feuerlöscher */
function buildExtras(hall, hx, hz, q) {
  const add = (geo, mat, x, y, z, parent = hall) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const zIn = hz - 0.02; // Innenseite Südwand
  const frameMat = M({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.6 });
  const handle = M({ color: 0xcfd5db, roughness: 0.25, metalness: 0.9 });
  // ---- Kabinengänge (Südwand, in den Ecken): Rahmen, offener Gang mit Licht, Tür halb offen, Schild
  [[-17.6, 'KABINE HEIM', '#ff4d58'], [17.6, 'KABINE GAST', '#4d8bff'], [-12.4, 'KABINEN 3 – 4', '#9aa6b5'], [12.4, 'SCHIEDSRICHTER', '#ffb020']].forEach(([x, label, col], k) => {
    const g = new THREE.Group(); g.position.set(x, 0, zIn); g.rotation.y = Math.PI; hall.add(g);
    const W = k < 2 ? 1.9 : 1.05, H = 2.3;
    // Gang: dunkle Nische mit hellem Ende (wirkt wie ein Flur dahinter)
    const corr = add(box(W, H, 0.02), new THREE.MeshBasicMaterial({ map: signTex(128, 160, (x2, w, h) => { const gr = x2.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3a3f47'); gr.addColorStop(0.55, '#6b717a'); gr.addColorStop(1, '#2a2d33'); x2.fillStyle = gr; x2.fillRect(0, 0, w, h); const r = x2.createRadialGradient(w / 2, h * 0.5, 2, w / 2, h * 0.5, w * 0.45); r.addColorStop(0, 'rgba(255,244,220,.85)'); r.addColorStop(1, 'rgba(255,244,220,0)'); x2.fillStyle = r; x2.fillRect(0, 0, w, h); x2.fillStyle = 'rgba(0,0,0,.35)'; x2.fillRect(0, h * 0.9, w, h * 0.1); }) }), 0, H / 2, 0.012, g);
    corr.material.toneMapped = false;
    // Zarge
    for (const sx of [-1, 1]) add(box(0.08, H + 0.08, 0.14), frameMat, sx * (W / 2 + 0.04), (H + 0.08) / 2, 0.07, g);
    add(box(W + 0.16, 0.08, 0.14), frameMat, 0, H + 0.04, 0.07, g);
    // Türflügel halb geöffnet (nach außen in die Halle)
    const leafMat = M({ color: k < 2 ? 0x37404c : 0x4a5361, roughness: 0.5, metalness: 0.15 });
    const leafW = k < 2 ? W / 2 : W;
    const piv = new THREE.Group(); piv.position.set(-W / 2, 0, 0.1); piv.rotation.y = -0.95; g.add(piv);
    add(box(leafW, H - 0.02, 0.05), leafMat, leafW / 2, H / 2, 0, piv);
    add(box(leafW * 0.35, 0.5, 0.055), new THREE.MeshStandardMaterial({ color: 0x9fc4e6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.55 }), leafW / 2, 1.55, 0, piv);
    add(box(0.18, 0.03, 0.05), handle, leafW - 0.15, 1.05, 0.05, piv);
    if (k < 2) { add(box(leafW, H - 0.02, 0.05), leafMat, W / 2 - leafW / 2, H / 2, 0.1, g); add(box(0.18, 0.03, 0.05), handle, 0.12, 1.05, 0.15, g); }
    // Schild über der Tür
    const sw = Math.max(1.3, W + 0.2), sh = 0.32;
    const sign = add(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: signTex(512, 128, (x2, w, h) => { x2.fillStyle = '#15181d'; x2.fillRect(0, 0, w, h); x2.fillStyle = col; x2.fillRect(0, 0, 14, h); x2.fillStyle = '#f2f4f7'; x2.font = '800 56px system-ui, Arial, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(label, w / 2 + 7, h / 2 + 2); }) }), 0, H + 0.38, 0.12, g);
    sign.material.toneMapped = false;
    // Fußmatte
    add(box(W * 0.9, 0.012, 0.8), M({ color: 0x24282e, roughness: 1 }), 0, 0.006, 0.55, g);
    // Notausgang-Leuchte über den großen Gängen
    if (k < 2) {
      const ex = add(new THREE.PlaneGeometry(0.5, 0.18), new THREE.MeshBasicMaterial({ map: signTex(256, 92, (x2, w, h) => { x2.fillStyle = '#0d9b4a'; x2.fillRect(0, 0, w, h); x2.fillStyle = '#fff'; x2.fillRect(18, 18, 46, 56); x2.fillStyle = '#0d9b4a'; x2.fillRect(28, 26, 26, 48); x2.fillStyle = '#fff'; x2.beginPath(); x2.arc(98, 28, 9, 0, 7); x2.fill(); x2.fillRect(90, 40, 14, 26); x2.fillRect(104, 44, 22, 8); x2.fillRect(84, 62, 10, 20); x2.fillRect(102, 62, 22, 9); x2.beginPath(); x2.moveTo(160, 30); x2.lineTo(230, 30); x2.lineTo(230, 20); x2.lineTo(248, 46); x2.lineTo(230, 72); x2.lineTo(230, 62); x2.lineTo(160, 62); x2.fill(); }) }), 0, H + 0.82, 0.12, g);
      ex.material.toneMapped = false;
    }
  });
  // ---- Hallenuhr (Westwand)
  const clock = new THREE.Group(); clock.position.set(-hx + 0.02, 3.6, -7.5); clock.rotation.y = Math.PI / 2; hall.add(clock);
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 40), M({ color: 0x20242a, roughness: 0.4, metalness: 0.5 }), 0, 0, 0.04, clock).rotation.x = Math.PI / 2;
  const face = add(new THREE.CircleGeometry(0.37, 40), new THREE.MeshBasicMaterial({ map: signTex(256, 256, (x2, w) => { x2.fillStyle = '#f6f6f2'; x2.fillRect(0, 0, w, w); x2.fillStyle = '#111'; for (let i = 0; i < 60; i++) { x2.save(); x2.translate(128, 128); x2.rotate(i * Math.PI / 30); x2.fillRect(-(i % 5 ? 1.5 : 4), -118, i % 5 ? 3 : 8, i % 5 ? 10 : 22); x2.restore(); } x2.save(); x2.translate(128, 128); x2.rotate(-0.6); x2.fillRect(-5, -70, 10, 78); x2.rotate(2.4); x2.fillRect(-3.5, -100, 7, 108); x2.fillStyle = '#d22'; x2.rotate(1.3); x2.fillRect(-1, -105, 2, 120); x2.restore(); }) }), 0, 0, 0.085, clock);
  face.material.toneMapped = false;
  // ---- Hallenname (Ostwand, über den Bannern)
  const nm = add(new THREE.PlaneGeometry(7.5, 0.9), new THREE.MeshBasicMaterial({ transparent: true, map: signTex(1024, 128, (x2, w, h) => { x2.fillStyle = '#1d2a44'; x2.font = '900 84px system-ui, Arial, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText('SPORTHALLE', w / 2, h / 2 + 4); }) }), hx - 0.17, 5.4, 0);
  nm.rotation.y = -Math.PI / 2;
  // ---- Ballwagen mit Bällen (Südwest-Ecke)
  const cart = new THREE.Group(); cart.position.set(-20.2, 0, 10.7); hall.add(cart);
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
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) add(box(0.32, 0.02, 0.38), M({ color: [0xf4f4f4, 0xd9e6f5, 0xf0e2c9][k], roughness: 1 }), s * 7.5 - 1.5 + k * 1.4, 0.48, 11.1);
  // ---- Feuerlöscher (an den Wänden)
  const red = M({ color: 0xc81e1e, roughness: 0.35, metalness: 0.2 });
  for (const [x, z, ry] of [[-hx + 0.15, 9, 0], [hx - 0.15, -9, 0]]) { add(new THREE.CylinderGeometry(0.085, 0.085, 0.5, 14), red, x, 0.95, z); add(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), cap, x, 1.24, z); }
}

function buildBanners(hall, hx, hz) {
  const spots = [
    { pos: [-7.5, 3.45, hz - 0.02], rot: Math.PI, w: 6.2, team: 0 }, { pos: [7.5, 3.45, hz - 0.02], rot: Math.PI, w: 6.2, team: 1 },
    { pos: [-hx + 0.02, 3.35, 0], rot: Math.PI / 2, w: 7.5, team: 0 }, { pos: [hx - 0.02, 3.35, 0], rot: -Math.PI / 2, w: 7.5, team: 1 },
  ];
  const meshes = spots.map(sp => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 / sp.w * 1.0);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sp.w, 1.0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    m.position.set(...sp.pos); m.rotation.y = sp.rot; hall.add(m);
    return { m, c, tex, sp };
  });
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  let sig = '';
  return {
    set(kits) {
      const teams = [kits.att, kits.def];
      const s2 = teams.map(k => (k.club || k.name) + k.shirt + k.trim + (k.logo ? k.logo.length : 0)).join('|');
      if (s2 === sig) return; sig = s2;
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

/** Tribüne (Empore über den Geräteraumtoren) mit Zuschauern als Instanzen */
function buildStand(hall, q, hz) {
  const g = new THREE.Group(); g.name = 'stand'; hall.add(g);
  const concrete = M({ color: 0x8b9098, roughness: 0.9 }), steel = M({ color: 0x59616b, roughness: 0.5, metalness: 0.6 });
  const X0 = -16.8, X1 = 16.8, W = X1 - X0, y0 = 3.05;
  const rows = 3, rowD = 0.46, rise = 0.36, zFront = -hz + 0.2 + rows * rowD; // Vorderkante
  // Plattform + Stufen
  const plat = new THREE.Mesh(new THREE.BoxGeometry(W, 0.28, rows * rowD + 0.35), concrete); plat.position.set(0, y0 - 0.14, -hz + 0.2 + (rows * rowD + 0.35) / 2 - 0.15); g.add(plat);
  for (let r = 1; r < rows; r++) { const st = new THREE.Mesh(new THREE.BoxGeometry(W, rise * r, rowD), concrete); st.position.set(0, y0 + rise * r / 2, zFront - (r + 0.5) * rowD); g.add(st); }
  // Brüstung: Glas + Handlauf
  const glass = new THREE.Mesh(new THREE.BoxGeometry(W, 0.95, 0.03), new THREE.MeshStandardMaterial({ color: 0xcfe3ef, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25 }));
  glass.position.set(0, y0 + 0.47, zFront + 0.12); g.add(glass);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, 0.08), steel); rail.position.set(0, y0 + 0.97, zFront + 0.12); g.add(rail);
  const band = new THREE.Mesh(new THREE.BoxGeometry(W, 0.28, 0.05), M({ color: 0x1f4f9a, roughness: 0.6 })); band.position.set(0, y0 - 0.14, zFront + 0.16); g.add(band);
  for (let x = X0; x <= X1 + 0.01; x += W / 12) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.98, 0.05), steel); post.position.set(x, y0 + 0.49, zFront + 0.12); g.add(post); }
  // Sitze
  const seatsX = []; for (let x = X0 + 0.35; x < X1 - 0.3; x += 0.56) seatsX.push(x);
  const nSeats = seatsX.length * rows;
  const seatGeo = new THREE.BoxGeometry(0.44, 0.06, 0.38); const backGeo = new THREE.BoxGeometry(0.44, 0.34, 0.05);
  const seatMat = M({ color: 0xffffff, roughness: 0.6 });
  const seats = new THREE.InstancedMesh(seatGeo, seatMat, nSeats), backs = new THREE.InstancedMesh(backGeo, seatMat, nSeats);
  const m = new THREE.Matrix4(), c = new THREE.Color(); let k = 0;
  const places = [];
  for (let r = 0; r < rows; r++) for (const x of seatsX) {
    const y = y0 + rise * r + 0.42, z = zFront - (r + 0.5) * rowD;
    m.makeTranslation(x, y, z); seats.setMatrixAt(k, m); m.makeTranslation(x, y + 0.2, z - 0.2); backs.setMatrixAt(k, m);
    c.set([0x1f5fd0, 0x1f5fd0, 0xd62828][r % 3]); seats.setColorAt(k, c); backs.setColorAt(k, c);
    places.push([x, y, z, r]); k++;
  }
  g.add(seats, backs);
  // Zuschauer
  let seed = 777; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const occ = q.detail === 0 ? 0.35 : 0.6;
  const people = places.filter(() => rnd() < occ).map(p => ({ x: p[0] + (rnd() - 0.5) * 0.06, y: p[1], z: p[2], ph: rnd() * 6.28, sp: 0.6 + rnd() * 0.8, fan: rnd() }));
  const n = people.length;
  const seg = q.detail === 2 ? 10 : 6;
  const torso = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.16, 0.32, 3, seg), M({ color: 0xffffff, roughness: 0.85 }), n);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, seg, seg - 2), M({ color: 0xffffff, roughness: 0.65 }), n);
  const hair = new THREE.InstancedMesh(new THREE.SphereGeometry(0.104, seg, seg - 2, 0, Math.PI * 2, 0, Math.PI * 0.5), M({ color: 0xffffff, roughness: 0.9 }), n);
  const arms = q.detail > 0 ? new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.045, 0.42, 2, 5), M({ color: 0xffffff, roughness: 0.8 }), n * 2) : null;
  const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.14, 0.42), M({ color: 0xffffff, roughness: 0.9 }), n);
  const shirts = [0xd62828, 0x1f5fd0, 0xf2f2f2, 0x222428, 0xf2c418, 0x178a46, 0xee6a12, 0x6a2fb0, 0x8a9098], skins = [0xf1c8a8, 0xe0ac86, 0xc98e66, 0xa8714d, 0x7a4e33], hairs = [0x2a1d14, 0x5a3d22, 0xc9a35c, 0x14110f, 0x8a6236, 0xb8b8b8];
  people.forEach((p, i) => {
    torso.setColorAt(i, c.set(shirts[Math.floor(rnd() * shirts.length)]));
    head.setColorAt(i, c.set(skins[Math.floor(rnd() * skins.length)]));
    hair.setColorAt(i, c.set(hairs[Math.floor(rnd() * hairs.length)]));
    legs.setColorAt(i, c.set([0x23324f, 0x1c1d22, 0x4a5568, 0x2f3b2f][Math.floor(rnd() * 4)]));
    if (arms) { arms.setColorAt(i * 2, torso.instanceColor.array.length ? c.fromArray(torso.instanceColor.array, i * 3) : c); arms.setColorAt(i * 2 + 1, c); }
  });
  for (const im of [torso, head, hair, legs, arms]) if (im) { im.frustumCulled = false; g.add(im); }
  const q4 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  let excite = 0, last = -1;
  const crowd = {
    cheer(strength = 1) { excite = Math.max(excite, strength); },
    update(t) {
      const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, t - last)); last = t;
      excite = Math.max(0, excite - dt * 0.28);
      const E = Math.min(1, excite * 1.4);
      for (let i = 0; i < n; i++) {
        const p = people[i];
        const fanE = E * (0.55 + p.fan * 0.45);
        const stand = fanE > 0.15 ? Math.min(1, fanE * 1.6) : 0;
        const jump = stand * Math.max(0, Math.sin(t * 9 * p.sp + p.ph)) * 0.09;
        const bob = 0.012 * Math.sin(t * p.sp * 1.3 + p.ph);
        const ty = p.y + 0.3 + stand * 0.42 + jump + bob, tz = p.z + 0.02 + stand * 0.1;
        const lean = 0.12 * Math.sin(t * 0.3 * p.sp + p.ph) * (1 - stand);
        e.set(-0.08 + stand * 0.08, lean, 0); q4.setFromEuler(e);
        m.compose(v.set(p.x, ty, tz), q4, sc); torso.setMatrixAt(i, m);
        m.compose(v.set(p.x + lean * 0.2, ty + 0.38, tz + 0.03), q4, sc); head.setMatrixAt(i, m);
        m.compose(v.set(p.x + lean * 0.2, ty + 0.4, tz + 0.01), q4, sc); hair.setMatrixAt(i, m);
        m.compose(v.set(p.x, p.y + 0.12 + stand * 0.25, p.z + 0.2 - stand * 0.15), q4.identity(), v.clone().set(1, 1 + stand * 2.6, 1)); legs.setMatrixAt(i, m);
        if (arms) for (let a = 0; a < 2; a++) {
          const side = a ? 1 : -1;
          const up = stand * (0.75 + 0.25 * Math.sin(t * 7 + p.ph + a));
          e.set(lerp(-0.9, 0.15, up) + 0, 0, side * lerp(0.15, 0.35, up)); q4.setFromEuler(e);
          m.compose(v.set(p.x + side * 0.2, ty + 0.05 + up * 0.3, tz + 0.12 - up * 0.08), q4, sc); arms.setMatrixAt(i * 2 + a, m);
        }
      }
      for (const im of [torso, head, hair, legs, arms]) if (im) im.instanceMatrix.needsUpdate = true;
    },
  };
  crowd.update(0);
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = q.detail > 0; } });
  return crowd;
}
const lerp = (a, b, t) => a + (b - a) * t;
