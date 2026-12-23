// 3D-Bühne: Renderer, Halle, Spieler, Ball, Overlays, Kamera. Zeigt eine Zeitachse zum Zeitpunkt t.
import * as THREE from 'three';
import { QUALITY, BALL_R, lerp, clamp, REF_KITS, HALL } from './config.js';
import { buildHall, arenaEnvironment } from './hall.js';
import { Human, STAND_Y, BODY } from './human.js';
import { Motion, makePose, sitPose, coachPose } from './motion.js';
import { flightPos } from './sim.js';
import { Overlay, labelSprite } from './overlay.js';
import { FloorReflection } from './reflect.js';
import { CameraRig } from './camera.js';
import { ballTexture } from './textures.js';

const ROLE_COLORS = { 1: 0xff453a, 2: 0xffd60a, 3: 0x0a84ff, 4: 0xbf5af2 };

export class Stage {
  constructor(canvas, qname = 'medium') {
    const q = this.q = QUALITY[qname] || QUALITY.medium; this.qname = qname;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(devicePixelRatio, q.pr));
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = !!q.shadow; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1f26);
    { const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(arenaEnvironment(), 0.012).texture; scene.environmentIntensity = q.detail ? 0.62 : 0.4; pm.dispose(); }
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 120);
    this.hall = buildHall(scene, q);
    this.mirrorFloor = q.detail === 2 ? new FloorReflection(r, scene, this.hall.floor) : null;
    this.rig = new CameraRig(this.camera, canvas);
    // Alles Bewegliche liegt in "dyn": für Angriffe auf das andere Tor wird die Gruppe um 180° gedreht
    this.dyn = new THREE.Group(); scene.add(this.dyn); this.mirror = false;
    this.overlay = new Overlay(this.dyn);
    this.pool = new Map(); this.decor = [];
    // Ball
    const bt = ballTexture();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshStandardMaterial({ map: bt, bumpMap: bt.userData.bump, bumpScale: 1.2, roughness: 0.6 }));
    this.ball.castShadow = !!q.shadow; scene.add(this.ball);
    // Bodenschatten-Kleckse (auch ohne Schattenkarte gut lesbar)
    this.blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    this.ballBlob = this.blob(0.25); scene.add(this.ballBlob);
    this.people = []; this.tl = null; this.motion = null;
    this.labels = true; this.highlight = null;
    this.markers = new THREE.Group(); this.dyn.add(this.markers);
    this._v = new THREE.Vector3(); this._sq = new THREE.Quaternion(); this._sa = new THREE.Vector3();
    this.resize();
  }
  blob(size) { const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.renderOrder = 1; return m; }

  /** Bleibt die Bildrate zu niedrig, wird die Auflösung stufenweise gesenkt (und nie wieder hektisch erhöht) */
  adapt(ms) {
    if (!(ms > 0) || ms > 400 || document.hidden) return; const A = this._ad = this._ad || { n: 0, s: 0, k: 1, skip: 60 }; if (A.skip-- > 0) return; A.s += ms; if (++A.n < 75) return; const avg = A.s / A.n; A.n = A.s = 0;
    if (avg > 27 && A.k > 0.5) { A.k = Math.max(0.5, A.k * 0.82); this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.q.pr) * A.k); this.resize(); A.skip = 30; }
  }
  resize(w = innerWidth, h = innerHeight) {
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /** Zeitachse + Trikots setzen. Figuren werden pro Person wiederverwendet (gleiches Aussehen). */
  setTimeline(tl, kits, opts = {}) {
    this.tl = tl; this.kits = kits; this.hiddenIdx = -1;
    this.motion = new Motion(tl);
    this.setMirror(!!opts.mirror);
    const refKit = this.refKit(kits);
    const used = new Set();
    this.people = tl.ents.map((e, i) => {
      const kit = opts.kitOf?.(e) || (e.ref ? refKit : e.team === 'A' ? (e.gk ? kits.attGK : kits.att) : (e.gk ? kits.defGK : kits.def));
      const key = (e.pid || (e.ref ? e.id : e.team + ':' + (e.gk ? 'TW' : e.team === 'A' ? e.id : 'D' + (e.slot ?? i)))) + '|' + kit.shirt + '|' + (e.gk ? 1 : 0);
      used.add(key);
      let P = this.pool.get(key);
      if (!P) {
        let seed = hash(key.split('|')[0]) || 1;
        const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        const human = new Human({ kit, detail: this.q.detail, lefty: e.lefty, gk: e.gk, height: e.ref ? 1.0 : 0.95 + rand() * 0.1, rand, number: jerseyNumber(e, i) });
        this.dyn.add(human.root);
        const blob = this.blob(0.9); this.dyn.add(blob);
        const roleRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
        roleRing.rotation.x = -Math.PI / 2; roleRing.renderOrder = 7; roleRing.visible = false; this.dyn.add(roleRing);
        P = { human, blob, roleRing, kit, pose: makePose(), label: null, labelText: null };
        this.pool.set(key, P);
      }
      P.human.lefty = e.lefty;
      const text = e.label;
      if (P.labelText !== text) {
        if (P.label) { P.human.root.remove(P.label); P.label.material.map.dispose(); }
        const hex = '#' + kit.shirt.toString(16).padStart(6, '0');
        const light = ((kit.shirt >> 16 & 255) * 0.3 + (kit.shirt >> 8 & 255) * 0.59 + (kit.shirt & 255) * 0.11) > 150;
        P.label = labelSprite(text, hex, light ? '#111' : '#fff'); P.label.position.y = 2.0; P.human.root.add(P.label); P.labelText = text;
      }
      P.ent = e; P.human.root.visible = true; P.blob.visible = true;
      P.roleRing.visible = false; P.hasRing = e.team === 'D' && !e.gk;
      return P;
    });
    for (const [k, P] of this.pool) if (!used.has(k)) { P.human.root.visible = false; P.blob.visible = false; P.roleRing.visible = false; }
    // Pool begrenzen (z. B. nach vielen Trikotwechseln)
    if (this.pool.size > 60) for (const [k, P] of this.pool) if (!used.has(k)) { this.dyn.remove(P.human.root, P.blob, P.roleRing); this.pool.delete(k); }
    this.overlay.build(tl, kits, opts);
    this.setLabels(this.labels);
    this.buildDecor(kits, opts.benchKits);
    this.setBanners(opts.benchKits ? { att: opts.benchKits[0], def: opts.benchKits[1] } : kits);
  }
  setBanners(kits) { this.hall.banners.set(kits); }
  setMirror(m) { this.mirror = m; this.dyn.rotation.y = m ? Math.PI : 0; this.dyn.updateMatrixWorld(true); }
  refKit(kits) { const a = kits.att.h, b = kits.def.h; return (a <= -2 || b <= -2 || a === -1 && b === -1) ? REF_KITS[1] : REF_KITS[0]; }
  setLabels(v) { this.labels = v; for (const p of this.people) if (p.label) p.label.visible = v && !(p.ent?.ref); }
  /** kanonisch (x,z) → Welt */
  W(x, z) { return this.mirror ? [-x, -z] : [x, z]; }

  /** Auswechselbänke mit Spielern und Trainern (Deko) */
  buildDecor(kits, benchKits) {
    const bk = benchKits || [kits.att, kits.def];
    const sig = bk.map(k => k.shirt).join(',') + this.q.detail;
    if (this.decorSig === sig) return;
    this.decorSig = sig;
    for (const d of this.decor) this.scene.remove(d.human.root);
    this.decor = [];
    const subs = this.q.detail === 0 ? 2 : 4;
    bk.forEach((kit, ti) => {
      const s = ti === 0 ? -1 : 1, bx = s * 7.5;
      for (let k = 0; k < subs; k++) {
        let seed = 7919 * (ti * 10 + k + 3); const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        const human = new Human({ kit, detail: Math.min(this.q.detail, 1), height: 0.95 + rand() * 0.08, rand, number: [13, 15, 19, 20, 22, 24][k] });
        human.root.position.set(bx + (k - (subs - 1) / 2) * 1.24, 0, 11.16); human.root.rotation.y = Math.PI;
        const pose = makePose(); sitPose(pose, k % 3, human.s);
        human.apply(pose); this.scene.add(human.root);
        this.decor.push({ human, pose, kind: 'sit', v: k % 3 });
      }
      let seed = 4241 * (ti + 5); const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      const coachKit = { shirt: ti === 0 ? 0x2a2e36 : 0x3b4250, shorts: 0x1d2027, trim: kit.shirt, line: kit.line, h: -9 };
      const human = new Human({ kit: coachKit, detail: Math.min(this.q.detail, 1), height: 1.04, rand, coach: true });
      human.root.position.set(s * 4.4, 0, 10.75); human.root.rotation.y = Math.PI + s * 0.35;
      this.scene.add(human.root);
      this.decor.push({ human, pose: makePose(), kind: 'coach', side: s, seed: ti * 3.7 });
    });
  }
  updateDecor(time) {
    for (const d of this.decor) if (d.kind === 'coach') { coachPose(d.pose, time + d.seed, d.human.s); d.human.apply(d.pose); }
  }

  /** Szene auf Zeitpunkt t setzen */
  update(t) {
    const tl = this.tl; if (!tl) return;
    const seg = tl.ballAt(t);
    const holder = seg && seg.type === 'held' ? seg.who : -1;
    const ballPos = [0, 0, 0];
    let flightSeg = seg && seg.type === 'flight' ? seg : null;
    if (flightSeg) flightPos(flightSeg, t, ballPos);
    // Für Fangbewegungen: nächster Flug, der auf diesen Spieler zukommt
    const ctx = { holder, seg, ballPos: flightSeg ? ballPos : null, ballY: flightSeg ? ballPos[1] : 1.2 };
    for (let i = 0; i < this.people.length; i++) {
      const P = this.people[i];
      const s = this.motion.compute(i, t, P.pose, ctx, P.human);
      P.human.root.position.set(s.x, 0, s.z);
      P.human.root.rotation.y = s.yaw;
      P.human.apply(P.pose);
      P.state = Object.assign(P.state || {}, s);
      const w = this.W(s.x, s.z); P.world = { x: w[0], z: w[1], yaw: s.yaw + (this.mirror ? Math.PI : 0) };
      P.blob.position.set(s.x, 0.006, s.z);
      if (P.hasRing) {
        const r = this.showRoles ? tl.roleAt(i, t) : 0;
        const col = ROLE_COLORS[r];
        P.roleRing.visible = !!col; if (col) { P.roleRing.material.color.setHex(col); P.roleRing.position.set(s.x, 0.025, s.z); }
      }
    }
    // Ball
    const b = this._v;
    if (seg && seg.type === 'held' && this.people[seg.who]) {
      const P = this.people[seg.who];
      this.ballHeldPos(P, b);
      // Übergang vom Flug in die Hand
      const prev = tl.ball[tl.ball.indexOf(seg) - 1];
      const bl = clamp((t - seg.t0) / 0.1, 0, 1);
      if (prev && prev.type === 'flight' && bl < 1) { const pw = this.W(prev.to[0], prev.to[2]); b.set(lerp(pw[0], b.x, bl), lerp(prev.to[1], b.y, bl), lerp(pw[1], b.z, bl)); }
    } else if (flightSeg) {
      // kurze Überblendung von der Hand in die Flugbahn
      const bw = this.W(ballPos[0], ballPos[2]); b.set(bw[0], ballPos[1], bw[1]);
      const u = (t - flightSeg.t0) / 0.07;
      if (u < 1 && flightSeg.who != null && this.people[flightSeg.who]) {
        const hp = this.ballHeldPos(this.people[flightSeg.who], new THREE.Vector3());
        b.lerpVectors(hp, b, clamp(u, 0, 1));
      }
    } else if (seg && seg.type === 'dead') {
      const last = tl.ball[tl.ball.indexOf(seg) - 1];
      if (last?.to) { const lw = this.W(last.to[0], last.to[2]); b.set(lw[0], last.to[1], lw[1]); }
    }
    this.spinBall(b, seg, t);
    this.ballBlob.position.set(b.x, 0.007, b.z); this.ballBlob.scale.setScalar(clamp(1.2 - b.y * 0.25, 0.4, 1.2));
    this.ballW = [b.x, b.y, b.z];
    // Publikum: Jubel bei Toren
    for (const x of tl.texts) if (x.text === 'goal' && this.t != null && this.t < x.t && t >= x.t) { this.hall.crowd.cheer(1); window.__app?.onGoal?.(); }
    const now = performance.now() / 1000; this.hall.crowd.update(now); this.hall.led.update(now);
    this.overlay.update(t);
    this.t = t;
  }
  /** Ball drehen: im Flug Rückwärtsdrall quer zur Flugrichtung, am Boden rollt er, in der Hand ruht er */
  spinBall(b, seg, t) {
    const o = this.ball.position, dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz), dt = Math.abs(t - (this.t ?? t));
    if (d > 1e-4 && d < 3 && dt < 0.2 && seg) {
      const roll = b.y < BALL_R * 1.8, w = seg.type === 'held' ? 0 : roll ? d / BALL_R : -(seg.kind === 'shot' ? 34 : 15) * dt;
      if (w) this.ball.quaternion.premultiply(this._sq.setFromAxisAngle(this._sa.set(dz / d, 0, -dx / d), w));
    }
    o.copy(b);
  }
  ballHeldPos(P, out) {
    const pose = P.pose;
    if ((pose.ballMode === 'two' || pose.ballMode === 'free') && pose.ballLocal) {
      out.copy(pose.ballLocal); P.human.root.localToWorld(out);
      if (pose.ballOne > 0) { const o = P.human.palmWorld(pose.ballHand, this._v2 || (this._v2 = new THREE.Vector3()), BALL_R); out.lerp(o, pose.ballOne); }
      return out;
    }
    const hand = pose.ballMode === 'one' ? pose.ballHand : (P.ent.lefty ? 0 : 1);
    return P.human.palmWorld(hand, out, BALL_R);
  }

  render(dt = 0, instant = false) {
    const rigCtx = {
      ball: this.ballW || [12, 1, 0],
      gk: this.tl ? this.tl.idx.TWD : 0,
      getEnt: (i) => { const P = this.people[i]; if (!P || !P.world) return null; const hw = P.human.head.getWorldPosition(this._v); return { x: P.world.x, z: P.world.z, yaw: P.world.yaw + P.pose.head.yaw * 0.6, headY: hw.y }; },
      attackDir: this.mirror ? -1 : 1,
    };
    this.rig.update(rigCtx, dt, instant);
    this.hall.ceiling.visible = this.camera.position.y < HALL.H - 0.2;
    this.updateDecor(this.t || 0);
    // eigenes Schild in Spieler-Sicht ausblenden
    const pov = this.rig.mode === 'eyes' ? this.rig.playerIdx : -1, hid = this.hiddenIdx ?? -1;
    this.people.forEach((P, i) => { P.human.root.visible = i !== pov && i !== hid; if (i === hid) P.blob.visible = false; });
    this.dyn.updateMatrixWorld();
    if (this.mirrorFloor) { // Laufwege, Ringe und Schilder spiegeln sich nicht
      this.camera.updateMatrixWorld(); const H = this.mirrorFloor.hide; H.length = 0; H.push(this.overlay.group, this.markers, this.ballBlob); for (const P of this.people) { H.push(P.blob, P.roleRing); if (P.label) H.push(P.label); }
      this.mirrorFloor.render(this.camera);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** Bildschirmpunkt → Bodenpunkt (x,z) */
  pickFloor(cx, cy) {
    const rc = new THREE.Raycaster(); const r = this.renderer.domElement.getBoundingClientRect();
    rc.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const t = -rc.ray.origin.y / rc.ray.direction.y; if (!(t > 0)) return null;
    const p = rc.ray.origin.clone().addScaledVector(rc.ray.direction, t); return [p.x, p.z];
  }
  /** Bildschirmpunkt → nächster Spieler (Index) */
  pickPlayer(cx, cy, filter = () => true) {
    const r = this.renderer.domElement.getBoundingClientRect();
    let best = -1, bd = 60;
    const v = new THREE.Vector3();
    this.people.forEach((P, i) => {
      if (!filter(P.ent, i) || !P.world) return;
      for (const y of [0.4, 1.0, 1.6]) {
        v.set(P.world.x, y, P.world.z).project(this.camera);
        if (v.z > 1) continue;
        const sx = (v.x + 1) / 2 * r.width + r.left, sy = (1 - v.y) / 2 * r.height + r.top;
        const d = Math.hypot(sx - cx, sy - cy);
        if (d < bd) { bd = d; best = i; }
      }
    });
    if (best < 0) { // Fallback: Bodenpunkt
      const f = this.pickFloor(cx, cy); if (!f) return -1;
      let b2 = 1.4; this.people.forEach((P, i) => { if (!filter(P.ent, i) || !P.world) return; const d = Math.hypot(P.world.x - f[0], P.world.z - f[1]); if (d < b2) { b2 = d; best = i; } });
    }
    return best;
  }

  /** Markierungen (Ringe) für Quiz/Trainer */
  clearMarks() { while (this.markers.children.length) { const m = this.markers.children.pop(); m.geometry.dispose(); } }
  ring(x, z, color = 0xffffff, r = 0.55, w = 0.08) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); m.renderOrder = 8; this.markers.add(m); return m;
  }
}

/** Rückennummern: feste Nummern je Position, damit dieselbe Figur immer dieselbe Nummer trägt */
const NUM_A = { TW: 1, LA: 6, RL: 9, RM: 10, RR: 23, RA: 17, KM: 4, KM2: 18 };
const NUM_D = [3, 8, 11, 14, 21, 25], NUM_TEAM = { H: [6, 9, 10, 23, 17, 4, 1], G: [3, 8, 11, 14, 21, 25, 16] };
function jerseyNumber(e, i) {
  if (e.ref) return null;
  const m = /^([HG])(\d)$/.exec(e.pid || ''); if (m) return NUM_TEAM[m[1]][+m[2] - 1] ?? null;
  if (e.team === 'A') return e.gk ? 1 : NUM_A[e.id] ?? 7;
  return e.gk ? 16 : NUM_D[(e.slot ?? i) % 6];
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return Math.abs(h) % 2147483646 + 1; }
