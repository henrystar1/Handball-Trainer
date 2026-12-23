// Ganzes Spiel: Angriffe beider Mannschaften als Abschnitte (Anwurf, Aufbau, Spielzug, Konter, Freiwurf, 7 m).
// Jeder Abschnitt wird kanonisch (Angriff auf x=+20) simuliert; Angriffe der Gäste werden gespiegelt dargestellt.
import { compilePlay } from './sim.js';
import { PLAYS } from './plays.js';
import { SYSTEMS } from './defense.js';
import { BASE_POS, keepOutOfZone, pointAtDist, goalDist, clamp } from './config.js';
import { $, toast, openSheet, closeSheet, setCoach } from './app.js';

const ROLES = ['LA', 'RL', 'RM', 'RR', 'RA', 'KM'];
const PLAYBOOK = ['jugo', 'schub', 'kreuzen', 'sperre', 'einlaufen', 'stossen', 'parallel', 'kempa', 'koerper', 'ueberzieher', 'kreuzen', 'stossen', 'parallel'];
const pick = (a, r) => a[Math.floor(r() * a.length)];
const DEF_SYS = ['6:0', '6:0', '5:1', '3:2:1', '4:2'];

export class Game {
  constructor(app) {
    this.app = app;
    let seed = (Math.random() * 1e9) | 1;
    this.rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    this.speed = 1;
  }
  open() {
    const a = this.app;
    $('player-bar').hidden = false; $('pb-prev').hidden = true; $('pb-next').hidden = true; $('pb-time').parentElement.hidden = true;
    $('stage-title').textContent = 'Spiel';
    this.noPaths = true;
    a.stage.rig.setMode('tv'); a.stage.rig.snap = true; $('cam-btn').textContent = '📺';
    $('pb-play').onclick = () => { this.playing = !this.playing; this.sync(); };
    $('pb-speed').onclick = () => { const s = [1, 2, 0.5]; this.speed = s[(s.indexOf(this.speed) + 1) % s.length]; $('pb-speed').textContent = this.speed + '×'; };
    $('pb-speed').textContent = this.speed + '×';
    $('more-btn').onclick = () => this.more();
    this.newGame();
  }
  close() { $('pb-prev').hidden = false; $('pb-next').hidden = false; $('pb-time').parentElement.hidden = false; $('score').hidden = true; this.app.stage.hall.scoreboard.set(); }
  sync() { $('pb-play').textContent = this.playing ? '❚❚' : '▶'; }
  chooseSystem() {
    const names = { H: this.teams.H.name, G: this.teams.G.name };
    openSheet('Abwehrsysteme', `<p class="dlabel">${names.H} verteidigt mit</p><div class="grid2">${DEF_SYS.filter((v, i, a) => a.indexOf(v) === i).concat(['3:3', 'Mann']).map(s => `<button class="li ${this.teams.H.sys === s ? 'on' : ''}" data-v="H:${s}">${SYSTEMS[s].name}</button>`).join('')}</div>
      <p class="dlabel">${names.G} verteidigt mit</p><div class="grid2">${DEF_SYS.filter((v, i, a) => a.indexOf(v) === i).concat(['3:3', 'Mann']).map(s => `<button class="li ${this.teams.G.sys === s ? 'on' : ''}" data-v="G:${s}">${SYSTEMS[s].name}</button>`).join('')}</div>`, (v) => {
      const [t, s] = v.split(':'); this.teams[t].sys = s; this.next = null; closeSheet(); toast(`${this.teams[t].name} verteidigt jetzt ${SYSTEMS[s].name}`); this.updateSysLabel();
    });
  }
  updateSysLabel() { $('sys-btn').textContent = `Abwehr ${this.teams.H.sys} / ${this.teams.G.sys}`; }
  more() {
    openSheet('Spiel', `<div class="list">
      <button class="li" data-v="new"><span class="ic">↺</span><span>Neues Spiel</span></button>
      <button class="li" data-v="len"><span class="ic">⏱</span><span>Spielzeit: ${this.len ? this.len + ' Minuten' : 'ohne Ende'}<small>tippen zum Ändern</small></span></button></div>`, (v) => {
      if (v === 'new') { closeSheet(); this.newGame(); }
      if (v === 'len') { const L = [10, 20, 0, 5]; this.len = L[(L.indexOf(this.len) + 1) % L.length]; this.more(); }
    });
  }

  newGame() {
    const a = this.app, k = a.kits;
    this.teams = {
      H: { name: k.att.name, kit: k.att, gk: k.attGK, sys: pick(DEF_SYS, this.rand), score: 0 },
      G: { name: k.def.name, kit: k.def, gk: k.defGK, sys: pick(DEF_SYS, this.rand), score: 0 },
    };
    if (this.teams.G.name === this.teams.H.name) this.teams.G.name += ' 2';
    this.len = this.len ?? 10; this.clock = 0; this.over = false;
    this.updateSysLabel();
    this.cur = this.makeSegment({ kind: 'anwurf', team: 'H', state: null });
    this.next = null; this.t = 0; this.playing = true; this.sync();
    this.show(this.cur, true);
    $('score').hidden = false; this.drawScore();
  }

  // ------------------------------------------------------------------ Abschnitte bauen
  /** Personen-ID für eine Rolle der angreifenden bzw. verteidigenden Mannschaft */
  pidsFor(att, sys, defCount) {
    const def = att === 'H' ? 'G' : 'H';
    const pids = { TWA: att + '7', TWD: def + '7', SR1: 'SR1', SR2: 'SR2' };
    ROLES.forEach((r, i) => pids[r] = att + (i + 1));
    // Abwehr: Positionen von links nach rechts (Sicht Angriff) ↔ RA, RR, KM, RM, RL, LA der verteidigenden Mannschaft
    const slots = SYSTEMS[sys].slots.slice(0, defCount).map((s, k) => ({ k, z: s[0] + (s[2] ? 0.01 : 0) })).sort((a, b) => a.z - b.z);
    const order = defCount === 5 ? [5, 4, 3, 2, 1] : [5, 4, 6, 3, 2, 1];
    slots.forEach((s, n) => pids['D' + (s.k + 1)] = def + order[n]);
    return pids;
  }

  /** Weltzustand (nach pid) in den kanonischen Raum der angreifenden Mannschaft umrechnen */
  canon(state, att) {
    if (!state) return null;
    const m = att === 'G', out = {};
    for (const [pid, s] of Object.entries(state)) out[pid] = m ? { x: -s.x, z: -s.z, vx: -s.vx, vz: -s.vz, yaw: s.yaw + Math.PI, phase: s.phase } : { ...s };
    return out;
  }

  makeSegment(o) {
    const r = this.rand;
    const att = o.team, def = att === 'H' ? 'G' : 'H';
    const sys = this.teams[def].sys;
    const defCount = SYSTEMS[sys].slots.length;
    const pids = this.pidsFor(att, sys, defCount);
    const C = this.canon(o.state, att);
    const by = (id) => C?.[pids[id]];
    const setup = { att: {}, ball: 'RM', pids, sys, reaction: 0.28 + r() * 0.08, init: {}, dyn: true, allowSteal: true, foulRate: 0.5 };
    // Startpositionen
    if (C && o.kind !== 'anwurf' && o.kind !== '7m') {
      for (const id of ROLES) { const s = by(id); setup.att[id] = s ? [s.x, s.z] : BASE_POS[id]; }
      setup.defPos = []; for (let k = 0; k < defCount; k++) { const s = by('D' + (k + 1)); setup.defPos.push(s ? [s.x, s.z] : pointAtDist(SYSTEMS[sys].slots[k][0], 7)); }
      const ga = by('TWA'), gd = by('TWD');
      if (ga) setup.gkAPos = [ga.x, ga.z]; if (gd) setup.gkDPos = [gd.x, gd.z];
      setup.refPos = {}; for (const id of ['SR1', 'SR2']) { const s = by(id); if (s) setup.refPos[id] = [s.x, s.z]; }
      for (const [id, pid] of Object.entries(pids)) { const s = C[pid]; if (s) setup.init[id] = s; }
    }
    const steps = [];
    let name = '', fade = false;
    const toBase = (dur, except = []) => { const m = {}; for (const id of ROLES) if (!except.includes(id)) m[id] = [[BASE_POS[id][0] + (r() - 0.5) * 0.5, BASE_POS[id][1] + (r() - 0.5) * 0.5]]; return m; };
    const maxDist = () => Math.max(...ROLES.map(id => Math.hypot(setup.att[id][0] - BASE_POS[id][0], setup.att[id][1] - BASE_POS[id][1])));

    if (o.kind === 'anwurf') {
      fade = !!o.state;
      Object.assign(setup.att, { RM: [-0.35, 0.2], LA: [-1.3, -8.6], RL: [-2.8, -4.2], RR: [-2.8, 4.2], RA: [-1.3, 8.6], KM: [-1.1, 1.8] });
      setup.defPos = SYSTEMS[sys].slots.slice(0, defCount).map(s => [7.5 + r() * 3, s[0] * 0.8]);
      setup.refPos = { SR1: [-3, 5.5], SR2: [GOALX - 1, -10.45] };
      name = 'Anwurf';
      steps.push({ dur: 0.9, text: `Anwurf ${this.teams[att].name}` });
      steps.push({ dur: 3.4, text: `${this.teams[att].name} läuft sich in die Grundaufstellung.`, pass: [{ to: 'RL', at: 0.02 }, { to: 'RM', at: 0.55 }], moves: toBase(3.4) });
    } else if (o.kind === '7m') {
      fade = true;
      const shooter = 'RM';
      Object.assign(setup.att, { LA: [10.6, -6.4], RL: [10.4, -3.4], RM: [13.0, 0.25], RR: [10.4, 3.4], RA: [10.6, 6.4], KM: [10.6, 1.2] });
      setup.defPos = [[10.7, -5.2], [10.6, -2.4], [10.5, -0.9], [10.5, 2.4], [10.7, 5.2], [10.8, 4.0]].slice(0, defCount);
      setup.ball = shooter; setup.refPos = { SR1: [11.5, 3.5], SR2: [GOALX - 0.6, -10.45] }; setup.freezeDef = true;
      name = '7 m';
      steps.push({ dur: 1.8, text: `Siebenmeter für ${this.teams[att].name}` });
      steps.push({ dur: 0.8, text: 'Strafwurf', shot: { at: 0.05, type: '7m', result: r() < 0.72 ? 'goal' : 'save' } });
    } else if (o.kind === 'freiwurf') {
      const holder = o.holder || 'RM';
      const fp = o.foulPos ? (goalDist(o.foulPos[0], o.foulPos[1]) < 9.1 ? pointAtDist(clamp(o.foulPos[1], -8, 8), 9.15) : o.foulPos) : BASE_POS[holder];
      setup.ball = holder;
      const m = toBase(1.8, [holder]); m[holder] = [fp];
      for (const id of ROLES) if (id !== holder && id !== 'KM' && !['LA', 'RA'].includes(id)) { const p = m[id][0]; if (goalDist(p[0], p[1]) < 9.3) m[id] = [pointAtDist(p[1], 9.4)]; }
      name = 'Freiwurf';
      steps.push({ dur: 1.9, text: `Freiwurf für ${this.teams[att].name}`, moves: m });
      if (holder !== 'RM') steps.push({ dur: 1.0, text: 'Ball zur Mitte', pass: { to: 'RM', at: 0.05 }, moves: { RM: [[BASE_POS.RM[0], BASE_POS.RM[1]]] } });
    } else if (o.kind === 'konter') {
      setup.ball = (o.holderPid && Object.keys(pids).find(k => pids[k] === o.holderPid && ROLES.includes(k))) || 'TWA';
      let side = r() < 0.5 ? 'RA' : 'LA'; if (side === setup.ball) side = side === 'RA' ? 'LA' : 'RA';
      const sz = side === 'RA' ? 1 : -1;
      const w = setup.att[side];
      const run1 = [[Math.max(w[0] + 6, -4), sz * 8.6], [10.5, sz * 7.4]];
      const d1 = Math.hypot(run1[1][0] - w[0], run1[1][1] - w[1]);
      const mv = {}; for (const id of ROLES) if (id !== side) { const p = setup.att[id]; mv[id] = [[Math.min(p[0] + 10, BASE_POS[id][0] - 1), BASE_POS[id][1] * 0.8]]; }
      mv[side] = run1;
      name = 'Gegenstoß';
      steps.push({ dur: clamp(d1 / 6.9, 2.4, 4.6), text: `Gegenstoß ${this.teams[att].name}! ${side} sprintet sofort los.`, moves: mv, pass: { to: side, at: 0.35, lob: true } });
      const feint = r() < 0.6;
      steps.push({ dur: 0.9, text: feint ? `${side} täuscht den Wurf an – der Torwart reagiert.` : `${side} zieht Richtung Tor.`, moves: { [side]: [[13.4, sz * 5.2]] }, feint: feint ? { at: 0.2, side: sz } : undefined });
      steps.push({ dur: 0.8, text: 'Flieger in den Kreis!', moves: { [side]: { path: [[15.0, sz * 4.3]], dur: 0.3 } }, shot: { at: 0.12, counter: true } });
    } else { // aufbau
      setup.ball = o.holder || 'TWA';
      const defBack = setup.defPos ? Math.max(...setup.defPos.map((q, k) => { const sl = SYSTEMS[sys].slots[k]; const tg = pointAtDist(sl[0], sl[1]); return Math.hypot(q[0] - tg[0], q[1] - tg[1]); })) : 0;
      const d = clamp(Math.max(maxDist() / 5.6, defBack / 5.6 + 0.8), 1.6, 6.5);
      const mv = toBase(d);
      name = 'Aufbau';
      steps.push({ dur: d, text: `${this.teams[att].name} baut das Spiel auf.`, moves: mv, pass: setup.ball === 'RM' ? undefined : { to: 'RM', at: 0.12, lob: true } });
    }

    // Angriff: Ballzirkulation + Spielzug (nicht bei Konter/7 m)
    let playName = '';
    if (!['konter', '7m'].includes(o.kind)) {
      // Ballzirkulation wie im echten Spiel: 2–6 Pässe durch den Rückraum (manchmal bis auf Außen), zurück zu RM
      const CH = ['LA', 'RL', 'RM', 'RR', 'RA'];
      let at = 2; const seq = [];
      const out = 2 + Math.floor(r() * 3);
      for (let k = 0; k < out; k++) { const dir = at <= 1 ? 1 : at >= 3 ? -1 : (r() < 0.5 ? -1 : 1); at = clamp(at + dir, at === 2 ? 1 : 0, at === 2 ? 3 : 4); if (at === 0 || at === 4) { if (r() < 0.6) { at = at === 0 ? 1 : 3; } } seq.push(CH[at]); }
      while (at !== 2) { at += at < 2 ? 1 : -1; seq.push(CH[at]); }
      seq.forEach((to, k) => steps.push({ dur: ['LA', 'RA'].includes(to) ? 1.25 : 1.05, text: k === 0 ? 'Ball laufen lassen – die Abwehr soll sich bewegen.' : '', pass: { to, at: 0.1 } }));
      if (r() < 0.2) {
        const s = r() < 0.5 ? 'RL' : 'RR';
        playName = 'Rückraumwurf';
        steps.push({ dur: 1.0, text: `Pass auf ${s}, Wurf aus dem Rückraum.`, pass: { to: s, at: 0.05 }, moves: { [s]: [[10.0, BASE_POS[s][1] * 0.85]] } });
        steps.push({ dur: 0.9, text: 'Rückraumwurf!', moves: { [s]: { path: [[10.6, BASE_POS[s][1] * 0.82]], dur: 0.45 } }, shot: { at: 0.4 } });
      } else {
        const pid = pick(PLAYBOOK, r), play = PLAYS.find(p => p.id === pid);
        playName = play.name;
        const ps = JSON.parse(JSON.stringify(play.steps));
        ps[0].text = `${this.teams[att].name} spielt „${play.name}“ gegen ${SYSTEMS[sys].name}. ` + (ps[0].text || '');
        // Foul an einer Stelle, an der der Ballbesitzer Druck macht
        if (r() < 0.06 && ps.length > 1) {
          const k = 1 + Math.floor(r() * (ps.length - 1));
          ps.length = k + 1; delete ps[k].shot; delete ps[k].kempa; ps[k].foul = { at: 0.55 }; ps[k].text = (ps[k].text || '') + ' Foul!';
        }
        steps.push(...ps);
      }
      // Technische Fehler und Regelverstöße wie im echten Spiel (zusammen gut 20 % der Angriffe)
      const e = r();
      const kind = e < 0.05 ? 'schritte' : e < 0.09 ? 'fehlpass' : e < 0.11 ? 'aus' : e < 0.14 ? 'kreis' : e < 0.17 ? 'fuss' : e < 0.215 ? 'foul7' : e < 0.245 ? 'def7' : null;
      if (kind) {
        // Fehler passiert an einer zufälligen Stelle: Spielzug dort abschneiden
        const first = steps.findIndex(s => s.text && s.text.includes('spielt „')) ;
        const lo = Math.max(1, first < 0 ? steps.length - 1 : first), k = lo + Math.floor(r() * Math.max(1, steps.length - lo));
        steps.length = Math.min(steps.length, k); for (const s of steps) { delete s.shot; delete s.kempa; delete s.foul; }
        (steps[Math.max(0, steps.length - 1)].cmds ||= []).push({ type: 'calm', at: 0.5 });
        let h = setup.ball; for (const s of steps) if (s.pass) h = [].concat(s.pass).slice(-1)[0].to;
        if (!ROLES.includes(h) || h === 'TWA') h = 'RM';
        const bp = BASE_POS[h] || BASE_POS.RM, nb = { LA: 'RL', RL: 'RM', RM: r() < 0.5 ? 'RL' : 'RR', RR: 'RM', RA: 'RR', KM: 'RM' }[h] || 'RM';
        const toward = (d) => { const dx = bp[0] - GOALX, dz = bp[1], L = Math.hypot(dx, dz) || 1; return [GOALX + dx / L * d, dz / L * d]; };
        const T = this.teams[att].name;
        if (kind === 'schritte') steps.push({ dur: 1.7, text: `${h} zieht durch – und vergisst zu prellen.`, moves: { [h]: [toward(8.2), toward(7.4)] }, cmds: [{ type: 'noDribble', by: h, at: 0 }, { type: 'violation', kind: 'schritte', at: 0.9 }] });
        if (kind === 'fehlpass') steps.push({ dur: 1.2, text: `Ungenauer Pass von ${h}.`, pass: { to: nb, at: 0.15, bad: 'steal' } });
        if (kind === 'aus') steps.push({ dur: 1.3, text: `Pass von ${h} – viel zu weit!`, pass: { to: nb, at: 0.15, bad: 'aus' } });
        if (kind === 'kreis') steps.push({ dur: 1.6, text: `${h} setzt sich durch …`, moves: { [h]: [toward(7.4)] }, cmds: [{ type: 'enterZone', by: h, to: toward(5.2), at: 0.55, dur: 0.8 }] });
        if (kind === 'fuss') steps.push({ dur: 1.4, text: `${h} passt flach weiter.`, pass: { to: nb, at: 0.15, foot: true } });
        if (kind === 'foul7') steps.push({ dur: 1.5, text: `${h} bricht durch!`, moves: { [h]: [toward(7.6), toward(6.6)] }, foul: { at: 0.6, force7m: true } });
        if (kind === 'def7') steps.push({ dur: 1.6, text: `${h} bricht durch!`, moves: { [h]: [toward(7.8), toward(6.7)] }, cmds: [{ type: 'defZone', near: toward(6.6), to: toward(5.6), at: 0.35 }] });
        void T;
      }
    }
    // Gegenstoß ohne Torwartpass: der Ballgewinner spielt den Außen an
    const play = { id: 'game', name, setup, steps, custom: true };
    const sim = compilePlay(play, sys, { demo: false, seed: (r() * 1e9) | 1, lead: 0.15, depth: true, keepStart: true });
    const tl = sim.tl;
    // Ende des Abschnitts
    let cut = tl.duration, result = sim.result || 'lost';
    const sh = tl.shots[0];
    if (sh) cut = Math.min(tl.duration, sh.t1 + (result === 'goal' ? 1.9 : 0.7));
    if (['foul', '7m', 'schritte', 'kreis', 'fuss', 'aus'].includes(result)) cut = Math.min(tl.duration, sim.endAt - 0.2);
    // Zustand am Ende (Welt, nach Person)
    const m = att === 'G';
    const state = {};
    tl.ents.forEach((e, i) => { const s = tl.sample(i, cut, {}); state[e.pid || e.id] = m ? { x: -s.x, z: -s.z, vx: -s.vx, vz: -s.vz, yaw: s.yaw + Math.PI, phase: s.phase } : { x: s.x, z: s.z, vx: s.vx, vz: s.vz, yaw: s.yaw, phase: s.phase }; });
    let foulHolder = null;
    if (sim.foulPos) { const h = tl.holderAt(cut); foulHolder = h >= 0 ? tl.ents[h].id : 'RM'; }
    const stealPid = result === 'steal' && sim.holder >= 0 ? tl.ents[sim.holder].pid : null;
    return { tl, att, mirror: m, cut, result, state, kind: o.kind, fade, foulPos: sim.foulPos, foulHolder, playName, shotBy: sh ? tl.ents[sh.by].id : null, stealPid };
  }

  nextOf(seg) {
    const other = seg.att === 'H' ? 'G' : 'H';
    if (seg.result === 'goal') return { kind: 'anwurf', team: other, state: seg.state };
    if (seg.result === 'steal') return { kind: 'konter', team: other, state: seg.state, holderPid: seg.stealPid };
    if (seg.result === 'foul') return { kind: 'freiwurf', team: seg.att, state: seg.state, foulPos: seg.foulPos, holder: seg.foulHolder };
    if (seg.result === '7m') return { kind: '7m', team: seg.att, state: seg.state };
    if (seg.result === 'fuss') return { kind: 'freiwurf', team: seg.att, state: seg.state, holder: 'RM' };
    if (['schritte', 'kreis', 'aus'].includes(seg.result)) return { kind: 'aufbau', team: other, state: seg.state };
    if (seg.result === 'block' && this.rand() < 0.5) return { kind: 'aufbau', team: seg.att, state: seg.state, holder: 'RM' };
    if (seg.result === 'save' && seg.kind !== '7m' && this.rand() < 0.4) return { kind: 'konter', team: other, state: seg.state };
    return { kind: 'aufbau', team: other, state: seg.state };
  }

  // ------------------------------------------------------------------ Anzeige
  show(seg, instant) {
    const a = this.app, T = this.teams;
    const kitOf = (e) => { if (!e.pid || e.ref) return null; const tm = T[e.pid[0]]; return e.gk ? tm.gk : tm.kit; };
    a.stage.setTimeline(seg.tl, a.kits, { mirror: seg.mirror, kitOf, benchKits: [T.H.kit, T.G.kit] });
    a.syncToggles();
    if (seg.fade && !instant) this.fade();
    this.lastMarker = -1;
  }
  fade() { const f = $('fade'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 380); }

  update(dt) {
    const a = this.app;
    if (this.playing && !this.over) {
      this.t += dt * this.speed;
      if (!this.next) this.next = this.makeSegment(this.nextOf(this.cur));
      if (this.t >= this.cur.cut) {
        this.clock += this.cur.cut;
        this.scoreEvent(this.cur);
        if (this.len && this.clock >= this.len * 60) { this.over = true; this.playing = false; this.sync(); const H = this.teams.H, G = this.teams.G; setCoach('Abpfiff', `Endstand ${H.name} ${H.score} : ${G.score} ${G.name}`); toast('Abpfiff!', 2500); return; }
        this.cur = this.next; this.next = null; this.t = 0;
        this.show(this.cur);
      }
    }
    a.stage.update(this.t);
    // Kommentar
    const ms = this.cur.tl.markers; let k = 0;
    for (let i = 0; i < ms.length; i++) if (ms[i].t <= this.t + 1e-3 && ms[i].text) k = i;
    if (k !== this.lastMarker) { this.lastMarker = k; const tx = ms[k].text; if (tx && !/^(Tor!|Gehalten|Ende)$/.test(tx)) setCoach(this.teams[this.cur.att].name + ' im Angriff', tx); }
    // Wurfergebnis anzeigen
    const sh = this.cur.tl.shots[0];
    if (sh && this.t >= sh.t1 && !this.cur.shown) {
      this.cur.shown = true;
      const R = this.cur.result, nm = this.teams[this.cur.att].name;
      const txt = R === 'goal' ? `⚽ Tor für ${nm}!` : R === 'block' ? '🖐 Geblockt!' : '🧤 Gehalten!';
      setCoach(txt.replace(/^\S+ /, ''), `${this.cur.shotBy} wirft${this.cur.playName ? ' („' + this.cur.playName + '“)' : ''}.`); toast(txt, 1500);
      if (R === 'goal') { this.teams[this.cur.att].score++; this.cur.counted = true; this.drawScore(); }
    }
    if (this.cur.result === 'steal' && !this.cur.shown) { const ft = this.cur.tl.texts.find(x => x.text === 'steal'); if (ft && this.t >= ft.t) { this.cur.shown = true; setCoach('Ballgewinn', 'Die Abwehr fängt den Pass ab – Gegenstoß!'); toast('🖐 Abgefangen!', 1500); } }
    const MSG = {
      foul: ['Pfiff', 'Foul – Freiwurf.', '📣 Foul – Freiwurf'],
      '7m': ['Pfiff', 'Klare Torchance regelwidrig verhindert – Siebenmeter!', '📣 Siebenmeter!'],
      schritte: ['Pfiff', 'Schrittfehler – mehr als drei Schritte ohne Prellen. Ball für die Abwehr.', '📣 Schritte'],
      kreis: ['Pfiff', 'Angreifer mit Ball im Torraum – Abwurf für den Torwart.', '📣 Kreis'],
      fuss: ['Pfiff', 'Fuß der Abwehr – Freiwurf für den Angriff.', '📣 Fuß'],
      aus: ['Aus', 'Fehlpass ins Seitenaus – Ball für die Abwehr.', '🙈 Fehlpass ins Aus'],
    };
    if (MSG[this.cur.result] && !this.cur.shown) {
      const ft = this.cur.tl.texts.find(x => x.text === this.cur.result) || this.cur.tl.events.find(x => x.kind === this.cur.result);
      if (ft && this.t >= ft.t) { this.cur.shown = true; const m = MSG[this.cur.result]; const dz = this.cur.result === '7m' && this.cur.tl.events.some(x => x.kind === '7m'); setCoach(m[0], dz ? 'Abwehrspieler im Torraum verhindert die Torchance – Siebenmeter!' : m[1]); toast(m[2], 1500); }
    }
    this.drawClock();
  }
  scoreEvent(seg) { if (seg.result === 'goal' && !seg.counted) { this.teams[seg.att].score++; seg.counted = true; this.drawScore(); } }
  timeStr() { const s = Math.floor(this.clock + this.t); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  drawClock() { const ts = this.timeStr(); if (ts !== this._ts) { this._ts = ts; $('score-time').textContent = ts; this.boardDirty = true; } if (this.boardDirty) { this.boardDirty = false; this.board(); } }
  drawScore() {
    const H = this.teams.H, G = this.teams.G;
    $('score-a').textContent = H.score; $('score-b').textContent = G.score;
    $('score-na').textContent = H.name; $('score-nb').textContent = G.name;
    $('score-ca').style.background = '#' + H.kit.shirt.toString(16).padStart(6, '0'); $('score-cb').style.background = '#' + G.kit.shirt.toString(16).padStart(6, '0');
    this.board();
  }
  board() { const H = this.teams.H, G = this.teams.G; this.app.stage.hall.scoreboard.set({ time: this.timeStr(), nameA: H.name, nameB: G.name, a: H.score, b: G.score, colA: H.kit.line, colB: G.kit.line }); }
  onTap() {}
}
const GOALX = 20;
