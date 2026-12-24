// Abwehrsysteme und feste Verschieberegeln (gut nachvollziehbar, ohne Zufall).
// Lateralkoordinate z: aus Sicht des Angriffs links = -z, rechts = +z. Tiefe d = Abstand zur Torlinie (6 m = Torraumlinie).
import { pointAtDist, goalDist, keepOutOfZone, clamp, lerp, GOAL } from './config.js';

// row: 0 = hinten (6 m), 1 = Mitte (8 m), 2 = vorne (10 m)
export const SYSTEMS = {
  '6:0': { name: '6:0', desc: 'Alle sechs Abwehrspieler auf der 6-m-Linie. Kompakt, stark gegen Kreisspiel, Rückraum hat Platz.',
    slots: [[-7.5, 6.5, 0, 'AR'], [-4.4, 6.4, 0, 'HR'], [-1.4, 6.3, 0, 'IR'], [1.4, 6.3, 0, 'IL'], [4.4, 6.4, 0, 'HL'], [7.5, 6.5, 0, 'AL']] },
  '5:1': { name: '5:1', desc: 'Fünf auf der 6-m-Linie, ein vorgezogener Spieler (Spitze) stört den Rückraum Mitte.',
    slots: [[-7.5, 6.5, 0, 'AR'], [-4.0, 6.4, 0, 'HR'], [0, 6.3, 0, 'IM'], [4.0, 6.4, 0, 'HL'], [7.5, 6.5, 0, 'AL'], [0, 9.2, 2, 'VM']] },
  '3:2:1': { name: '3:2:1', desc: 'Drei hinten, zwei Halbverteidiger auf ca. 8 m, eine Spitze vorne. Offensiv, viel Druck auf den Rückraum.',
    slots: [[-6.8, 6.5, 0, 'AR'], [0, 6.3, 0, 'IM'], [6.8, 6.5, 0, 'AL'], [-4.2, 8.4, 1, 'HR'], [4.2, 8.4, 1, 'HL'], [0, 10.0, 2, 'VM']] },
  '4:2': { name: '4:2', desc: 'Vier hinten, zwei Vorgezogene gegen die Halbpositionen (RL/RR).',
    slots: [[-7.4, 6.5, 0, 'AR'], [-2.4, 6.3, 0, 'IR'], [2.4, 6.3, 0, 'IL'], [7.4, 6.5, 0, 'AL'], [-4.8, 8.8, 2, 'VR'], [4.8, 8.8, 2, 'VL']] },
  '3:3': { name: '3:3', desc: 'Drei hinten, drei vorne. Sehr offensiv, deckt den Rückraum eng, Lücken hinten.',
    slots: [[-5.2, 6.5, 0, 'HR'], [0, 6.3, 0, 'IM'], [5.2, 6.5, 0, 'HL'], [-6.8, 8.6, 2, 'VR'], [0, 9.2, 2, 'VM'], [6.8, 8.6, 2, 'VL']] },
  'Mann': { name: 'Manndeckung', desc: 'Jeder Abwehrspieler deckt einen festen Gegenspieler über das ganze Feld.', man: true,
    slots: [[-7.5, 6.5, 0, '1'], [-4.4, 7.5, 0, '2'], [0, 7.5, 0, '3'], [4.4, 7.5, 0, '4'], [7.5, 6.5, 0, '5'], [0, 6.3, 0, '6']] },
  'Mauer': { name: 'Mauer (Freiwurf)', desc: 'Abwehr bildet beim Freiwurf eine Mauer vor dem Werfer.', wall: true, hidden: true,
    slots: [[-2.4, 6.3, 0, '1'], [-1.5, 6.3, 0, '2'], [-0.55, 6.3, 0, '3'], [0.4, 6.3, 0, '4'], [1.35, 6.3, 0, '5'], [7.2, 6.5, 0, '6']] },
  '5:0': { name: '5:0 (Unterzahl)', desc: 'Nur fünf Abwehrspieler (Zeitstrafe). Alle auf der 6-m-Linie, große Abstände.',
    slots: [[-7.0, 6.5, 0, 'AR'], [-3.6, 6.4, 0, 'HR'], [0, 6.3, 0, 'IM'], [3.6, 6.4, 0, 'HL'], [7.0, 6.5, 0, 'AL']] },
};
export const SYSTEM_ORDER = ['6:0', '5:1', '3:2:1', '4:2', '3:3', 'Mann', '5:0'];

/**
 * Berechnet für jeden Abwehrspieler die Zielposition.
 * st = { def:[{x,z,slot,pinned,pinPos}], att:[{id,role,x,z}], ball:{x,z,holderIdx|-1}, sys }
 * liefert Array [{x,z,role:'step'|'help'|'km'|'base'|'pin', face:[x,z]}]
 */
export function defenseTargets(st) {
  const sys = SYSTEMS[st.sys] || SYSTEMS['6:0'];
  const D = st.def, A = st.att;
  const bx = st.ball.x, bz = st.ball.z;
  const holder = st.ball.holderIdx >= 0 ? A[st.ball.holderIdx] : null;
  const out = D.map(() => ({ x: 0, z: 0, role: 'base', face: [bx, bz] }));

  if (sys.wall) {
    D.forEach((d, i) => { const sl = sys.slots[d.slot]; const p = pointAtDist(sl[0] + bz * 0.6 * (i < 5 ? 1 : 0), sl[1]); out[i] = { x: p[0], z: p[1], role: 'wall', face: [bx, bz] }; });
    return out;
  }
  if (sys.man) {
    D.forEach((d, i) => {
      const a = A.find(a => a.id === d.mark) || A[i % A.length];
      if (!a) return;
      const tight = holder === a ? 0.85 : 1.3;
      const gx = GOAL.x, gz = clamp(a.z * 0.6, -1.2, 1.2);
      const vx = gx - a.x, vz = gz - a.z, L = Math.hypot(vx, vz) || 1;
      let p = keepOutOfZone([a.x + vx / L * tight, a.z + vz / L * tight], 6.2);
      // Seite zum Ball etwas abdecken
      out[i] = { x: p[0], z: p[1], role: holder === a ? 'step' : 'man', face: [a.x, a.z] };
    });
    return separate(out, D);
  }

  // 1) Grundverschiebung zum Ball (ballorientiert)
  const ballZ = clamp(st.slideZ ?? bz, -9, 9); // die Kette rutscht gemeinsam und etwas verzögert mit
  const threat = goalDist(bx, bz); // Entfernung Ball zum Tor
  const pushUp = clamp((13 - threat) / 4, 0, 1); // je näher, desto mehr Druck
  const lat = D.map((d) => {
    const [z0, d0, row] = sys.slots[d.slot];
    const k = row === 0 ? 0.38 : 0.44;
    const m = row === 0 ? 6.9 : 8.6; return clamp(z0 * 0.9 + ballZ * k, -m, m); // außen nicht in die Ecke schieben lassen
  });
  D.forEach((d, i) => {
    const [z0, d0, row] = sys.slots[d.slot];
    let depth = d0;
    if (row > 0) depth = lerp(d0, d0 - 0.6, 1 - pushUp); // Vorgezogene fallen etwas ab, wenn Ball weit weg
    const p = pointAtDist(lat[i], depth);
    out[i] = { x: p[0], z: p[1], role: 'base', face: [bx, bz], lat: lat[i], depth, row };
  });

  // 2) Vorgezogene Spieler orientieren sich an ihrem Rückraumspieler
  const backcourt = A.filter(a => a.role === 'RL' || a.role === 'RM' || a.role === 'RR' || a.role === 'SP');
  D.forEach((d, i) => {
    const o = out[i]; if (o.row === 0 || d.pinned) return;
    let best = null, bd = 3.8;
    for (const a of backcourt) { const dd = Math.abs(a.z - sys.slots[d.slot][0] - ballZ * 0.25); if (dd < bd) { bd = dd; best = a; } }
    if (best) {
      const ad = goalDist(best.x, best.z);
      const depth = clamp(Math.min(o.depth + 0.6, ad - 1.3), 7.2, 10.5);
      const p = pointAtDist(lerp(o.lat, best.z, 0.6), depth);
      o.x = p[0]; o.z = p[1]; o.lat = p[1]; o.depth = depth;
    }
  });

  const free = D.map((d) => !d.pinned);
  // 3) Heraustreten gegen den Ballbesitzer
  let resp = -1;
  if (holder && threat < 13.5) {
    const kp = st.keep && st.keep.holder === holder.id && free[st.keep.k] ? st.keep.k : -1;
    // Zuständig bleibt, wer angefangen hat – aber nur in seinem Raum. Läuft der Angreifer weiter, wird er an den Nachbarn übergeben.
    if (kp >= 0 && Math.abs(out[kp].lat - holder.z) < 2.1) resp = kp;
    else {
      let best = 1e9;
      D.forEach((d, i) => {
        if (!free[i]) return;
        const o = out[i];
        const latD = Math.abs(o.lat - holder.z);
        const rowBonus = o.row > 0 ? -0.9 : 0; // vorne stehende übernehmen zuerst
        const dist = Math.hypot(d.x - holder.x, d.z - holder.z) * 0.35;
        // ein gesperrter Mitspieler dazwischen: der Weg ist zu, dann bleibt die Lücke wirklich offen
        const blocked = D.some((q, j) => j !== i && q.pinned && (q.pinPos[1] - holder.z) * (o.lat - holder.z) > 0 && Math.abs(q.pinPos[1] - holder.z) < latD); if (blocked && latD > 1.6) return;
        const score = latD + rowBonus + dist;
        if (score < best) { best = score; resp = i; }
      });
    }
    if (resp >= 0) {
      const gz = clamp(holder.z * 0.5, -1.3, 1.3);
      const vx = GOAL.x - holder.x, vz = gz - holder.z, L = Math.hypot(vx, vz) || 1;
      const wing = holder.role === 'LA' || holder.role === 'RA' || Math.abs(holder.z) > 6.8;
      const hd = goalDist(holder.x, holder.z), gap = holder.role === 'KM' ? 0.6 : wing ? 1.35 : lerp(0.85, 2.1, clamp((hd - 8.2) / 3.2, 0, 1));
      let p = [holder.x + vx / L * gap, holder.z + vz / L * gap];
      // Außen: der Abwehrspieler nimmt den Weg zur Mitte weg, lässt aber Platz zum Absprung Richtung Tor (Winkel bleibt eng)
      if (wing) { const sz = Math.sign(holder.z) || 1; p = pointAtDist(sz * Math.max(4.2, Math.abs(holder.z) - 1.75), 6.35); }
      // etwas zur eigenen Seite versetzt: Wurfarm stören, nicht spiegelbildlich am Mann kleben
      if (!wing && holder.role !== 'KM') p[1] += clamp(out[resp].lat - holder.z, -1.1, 1.1) * 0.62;
      if (!wing && out[resp].row === 0 && hd > 9.9) { const q = pointAtDist(lerp(out[resp].lat, p[1], 0.45), 7.0); p = q; }
      const dd = goalDist(p[0], p[1]);
      if (dd > 10.2) p = pointAtDist(clamp(p[1], -8.8, 8.8), 10.2);
      p = keepOutOfZone(p, 6.15);
      out[resp] = { ...out[resp], x: p[0], z: p[1], role: 'step', face: [holder.x, holder.z] };
    }
  }

  // 4) Kreisläufer und Einläufer (Spieler nah am Torraum) werden von der hinteren Reihe gebunden
  // wer gerade eine Sperre stellt, ist schon beim gesperrten Abwehrspieler – kein zweiter läuft dorthin
  const screening = (a) => D.some(d => d.pinned && Math.hypot(d.pinPos[0] - a.x, d.pinPos[1] - a.z) < 1.0);
  const inside = A.filter(a => a !== holder && !screening(a) && (a.role === 'KM' || a.role === 'KM2' || goalDist(a.x, a.z) < 7.6) && Math.abs(a.z) < 7.2);
  const used = new Set(resp >= 0 ? [resp] : []);
  for (const a of inside) {
    let bi = -1, bd = 1e9;
    D.forEach((d, i) => {
      if (!free[i] || used.has(i) || out[i].row > 0) return;
      const dd = Math.abs(out[i].lat - a.z) + Math.hypot(d.x - a.x, d.z - a.z) * 0.15;
      if (dd < bd) { bd = dd; bi = i; }
    });
    if (bi >= 0 && bd < 4.2) {
      used.add(bi);
      // torseitig neben dem Kreisläufer, leicht zur Ballseite versetzt
      const side = Math.sign(bz - a.z) || 1;
      const zz = a.z + side * 0.5;
      const p = keepOutOfZone([Math.min(a.x + 0.35, GOAL.x - 6.15), zz], 6.15);
      out[bi] = { ...out[bi], x: p[0], z: p[1], role: 'km', face: [a.x, a.z] };
    }
  }

  // 5) Helfen/Sichern: Nachbarn des Heraustretenden rücken zur Mitte der Lücke
  if (resp >= 0) {
    const order = D.map((d, i) => i).filter(i => out[i].row === 0 || i === resp).sort((a, b) => out[a].lat - out[b].lat);
    const k = order.indexOf(resp);
    for (const n of [order[k - 1], order[k + 1]]) {
      if (n == null || !free[n] || used.has(n)) continue;
      const o = out[n];
      const towards = holder.z - o.lat, hd = goalDist(holder.x, holder.z), mine = Math.sign(o.lat - holder.z) !== Math.sign(out[resp].lat - holder.z);
      if (mine && Math.abs(towards) < 2.4 && hd < 9.6 && holder.role !== 'KM') { // Angreifer stößt in die Lücke: auch der Nachbar muss zumachen – zwei sind gebunden
        const side = Math.sign(o.lat - holder.z) || 1, p = keepOutOfZone(pointAtDist(holder.z + side * 0.95, clamp(hd - 0.75, 6.4, 8.4)), 6.15); out[n] = { ...o, x: p[0], z: p[1], role: 'help', face: [holder.x, holder.z] }; continue;
      }
      const nz = o.lat + clamp(towards * 0.32, -1.0, 1.0);
      const p = pointAtDist(nz, 6.45);
      out[n] = { ...o, x: p[0], z: p[1], role: 'help' };
    }
  }

  // Kette hält Abstand: hintere Reihe steht nie zu dritt auf einem Fleck, Nachbarn lassen mindestens 1,45 m
  const row = D.map((d, i) => i).filter(i => i !== resp && out[i].row === 0).sort((a, b) => out[a].z - out[b].z), G = 1.45;
  for (let it = 0; it < 4; it++) for (let k = 0; k + 1 < row.length; k++) {
    const a = row[k], b = row[k + 1], A0 = out[a], B0 = out[b], az = D[a].pinned ? D[a].pinPos[1] : A0.z, bz2 = D[b].pinned ? D[b].pinPos[1] : B0.z, m = G - (bz2 - az); if (m <= 0) continue;
    const fa = D[a].pinned || A0.role === 'km', fb = D[b].pinned || B0.role === 'km'; if (fa && fb) continue; const wa = fa ? 0 : fb ? 1 : 0.5;
    if (wa) { const p = keepOutOfZone(pointAtDist(clamp(A0.z - m * wa, -7.6, 7.6), Math.max(6.35, goalDist(A0.x, A0.z))), 6.15); A0.x = p[0]; A0.z = p[1]; }
    if (wa < 1) { const p = keepOutOfZone(pointAtDist(clamp(B0.z + m * (1 - wa), -7.6, 7.6), Math.max(6.35, goalDist(B0.x, B0.z))), 6.15); B0.x = p[0]; B0.z = p[1]; }
  }

  out.resp = resp >= 0 ? { holder: holder.id, k: resp } : null;
  // 6) Gesperrte Spieler bleiben stehen
  D.forEach((d, i) => { if (d.pinned) out[i] = { ...out[i], x: d.pinPos[0], z: d.pinPos[1], role: 'pin', face: d.pinFace || [bx, bz] }; });
  const r = separate(out, D); r.resp = out.resp; return r;
}

function separate(out, D) {
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < 0.85 && d > 1e-4) {
        const push = (0.85 - d) / 2, nx = dx / d, nz = dz / d;
        if (!D[i].pinned) { a.x -= nx * push; a.z -= nz * push; }
        if (!D[j].pinned) { b.x += nx * push; b.z += nz * push; }
      }
    }
    for (let i = 0; i < out.length; i++) if (!D[i].pinned) { const p = keepOutOfZone([out[i].x, out[i].z], 6.1); out[i].x = p[0]; out[i].z = p[1]; }
  }
  return out;
}

/** Torwart-Position: auf dem Winkelhalbierenden zwischen Ball und Pfosten, leicht vor der Linie */
export function keeperTarget(bx, bz, gx = GOAL.x) {
  const s = Math.sign(gx);
  const dx = (gx - bx) * s; // Entfernung zur Torlinie
  const a1 = Math.atan2(-GOAL.w / 2 - bz, dx), a2 = Math.atan2(GOAL.w / 2 - bz, dx);
  const bis = (a1 + a2) / 2;
  const out = clamp(0.35 + 0.08 * Math.max(0, 14 - dx), 0.35, 1.2);
  // Punkt auf Linie vom Ball Richtung Tor (Winkelhalbierende), Abstand "out" vor der Linie
  const t = (dx - out) / Math.max(dx, 0.1);
  let z = bz + Math.tan(bis) * (dx - out);
  z = clamp(z, -GOAL.w / 2 + 0.25, GOAL.w / 2 - 0.25);
  return [gx - s * out, z];
}
