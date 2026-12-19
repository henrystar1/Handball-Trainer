// Quiz: Laufwege, Passempfänger, Abwehraufgaben (antippen im 3D-Bild) und Wissensfragen
import { compilePlay, Sim } from './sim.js';
import { PLAYS } from './plays.js';
import { SYSTEMS } from './defense.js';
import { BASE_POS, ROLE_NAMES } from './config.js';
import { $ } from './app.js';

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const KNOWLEDGE = [
  { q: 'Wie viele Abwehrspieler stehen bei einer 5:1-Abwehr auf der 6-m-Linie?', o: ['5', '4', '6', '3'], a: 0, sys: '5:1', why: 'Fünf stehen hinten, einer ist als „Spitze“ vorgezogen.' },
  { q: 'Was macht der zuständige Abwehrspieler, wenn sein Gegenspieler den Ball bekommt?', o: ['Er tritt heraus und stört', 'Er bleibt auf der Linie', 'Er läuft zum Kreisläufer', 'Er geht zurück ins Tor'], a: 0, sys: '6:0', why: 'Heraustreten: Druck auf den Ballbesitzer, damit er nicht frei werfen kann.' },
  { q: 'Was müssen die Nachbarn tun, wenn ein Abwehrspieler heraustritt?', o: ['Helfen und die Lücke schließen', 'Ebenfalls heraustreten', 'Stehen bleiben', 'Den Außen decken'], a: 0, sys: '6:0', why: 'Die Nachbarn „sichern“: sie rücken ein, damit hinter dem Heraustretenden keine Lücke entsteht.' },
  { q: 'Bei welcher Abwehr ist die Gefahr am größten, dass der Kreisläufer frei wird?', o: ['3:3', '6:0', '5:1', '5:0'], a: 0, sys: '3:3', why: 'In der 3:3 stehen nur drei Spieler hinten – am Kreis ist viel Platz.' },
  { q: 'Wie heißt der Trick, bei dem ein Spieler den Ball in der Luft fängt und vor der Landung wirft?', o: ['Kempa-Trick', 'Dreher', 'Heber', 'Aufsetzer'], a: 0, why: 'Benannt nach Bernhard Kempa.' },
  { q: 'Ein Wurf, der auf den Boden aufsetzt und dann seitlich wegspringt, heißt …', o: ['Dreher', 'Heber', 'Kempa', 'Schlagwurf'], a: 0, why: 'Beim Dreher bekommt der Ball Effet und springt nach dem Aufsetzen zur Seite.' },
  { q: 'Wann ist ein Heber die beste Wahl?', o: ['Wenn der Torwart weit herauskommt', 'Bei einem Wurf aus 12 m', 'Wenn der Torwart auf der Linie steht', 'Bei einem Pass zum Kreis'], a: 0, why: 'Kommt der Torwart weit heraus, ist über ihm Platz.' },
  { q: 'Was passiert bei einer Zeitstrafe gegen die Abwehr?', o: ['Sie spielt 2 Minuten mit einem Spieler weniger', 'Der Angriff bekommt 7 m', 'Der Torwart muss raus', 'Nichts'], a: 0, sys: '5:0', why: '2 Minuten Unterzahl – im Programm: Abwehr 5:0.' },
  { q: 'Was bedeutet „Sperre“?', o: ['Ein Angreifer blockiert mit dem Körper den Laufweg eines Abwehrspielers', 'Der Ball wird festgehalten', 'Die Abwehr stellt eine Mauer', 'Ein Pass hinter dem Rücken'], a: 0, why: 'Der gesperrte Abwehrspieler kann nicht mehr helfen – dort entsteht eine Lücke.' },
  { q: 'Wohin wirft man, wenn der Torwart zur kurzen Ecke steht?', o: ['In die lange Ecke', 'In die kurze Ecke', 'Auf den Torwart', 'Über das Tor'], a: 0, why: 'Die Ecke, die der Torwart nicht abdeckt, ist frei.' },
  { q: 'Welche Abwehr hat zwei vorgezogene Spieler gegen RL und RR?', o: ['4:2', '5:1', '6:0', '3:2:1'], a: 0, sys: '4:2', why: 'In der 4:2 stehen vier hinten und zwei vorne gegen die Halbpositionen.' },
  { q: 'Wie weit ist die Freiwurflinie vom Tor entfernt?', o: ['9 m', '7 m', '6 m', '10 m'], a: 0, why: 'Die gestrichelte Linie ist die 9-m-Freiwurflinie.' },
  { q: 'Bei 7 gegen 6 ohne Torwart: Welches Risiko gibt es?', o: ['Bei Ballverlust ist das Tor leer', 'Man darf nicht werfen', 'Der Kreisläufer muss raus', 'Keins'], a: 0, why: 'Ein Ballverlust kann sofort ein Gegentor ins leere Tor bedeuten.' },
  { q: 'Was ist die 1. Welle beim Gegenstoß?', o: ['Ein Spieler sprintet sofort nach vorn und bekommt den langen Pass', 'Alle laufen gemeinsam nach vorn', 'Der Torwart wirft selbst aufs Tor', 'Die Abwehr läuft zurück'], a: 0, why: 'Meist starten die Außen sofort – der Torwart spielt den langen Pass.' },
];

export class Quiz {
  constructor(app) { this.app = app; }
  open() {
    $('stage-title').textContent = 'Quiz'; $('more-btn').hidden = true; $('sys-btn').hidden = true;
    this.newRound();
  }
  close() { $('sys-btn').hidden = false; this.app.stage.clearMarks(); this.app.stage.rig.setMode(this.app.settings.cam); }

  newRound() {
    const qs = [];
    const plays = PLAYS.filter(p => p.cat === 'ausloese' || p.id === 'ueberzahl' || p.id === 'siebengegensechs');
    for (let i = 0; i < 3; i++) { const q = this.makeWhere(pick(plays)); if (q) qs.push(q); }
    for (let i = 0; i < 2; i++) { const q = this.makePass(pick(plays)); if (q) qs.push(q); }
    for (let i = 0; i < 2; i++) { const q = this.makeDefense(pick(plays)); if (q) qs.push(q); }
    for (const k of shuffle([...KNOWLEDGE]).slice(0, 3)) qs.push({ type: 'mc', ...k });
    this.qs = shuffle(qs).slice(0, 8); this.i = 0; this.score = 0;
    this.show();
  }

  // ---------------- Fragetypen
  makeWhere(play) {
    const sim = compilePlay(play, play.sys); const tl = sim.tl;
    const cands = [];
    for (let k = 1; k < tl.markers.length - 1; k++) {
      const m0 = tl.markers[k], m1 = tl.markers[k + 1];
      tl.ents.forEach((e, i) => {
        if (e.team !== 'A' || e.gk) return;
        const a = tl.sample(i, m0.t), b = tl.sample(i, m1.t);
        if (Math.hypot(b.x - a.x, b.z - a.z) > 2.2) cands.push({ i, k, t0: m0.t, t1: m1.t, end: [b.x, b.z] });
      });
    }
    if (!cands.length) return null;
    const c = pick(cands);
    return { type: 'where', play, tl, ...c, q: `„${play.name}“: Wohin läuft ${ROLE_NAMES[tl.ents[c.i].id] || tl.ents[c.i].id} (${tl.ents[c.i].id}) im nächsten Schritt? Tippe auf die Stelle.` };
  }
  makePass(play) {
    const sim = compilePlay(play, play.sys); const tl = sim.tl;
    const ps = tl.passes.filter(p => tl.ents[p.toId].team === 'A' && !tl.ents[p.fromId].gk);
    if (!ps.length) return null;
    const p = pick(ps);
    return { type: 'pass', play, tl, t0: Math.max(0, p.t0 - 1.0), t1: p.t1 + 0.3, ans: p.toId, q: `„${play.name}“: ${tl.ents[p.fromId].id} hat den Ball. Wen spielt er gleich an? Tippe auf den Spieler.` };
  }
  makeDefense(play) {
    const sys = pick(['6:0', '6:0', '5:1', '4:2', '3:2:1']);
    const sim = compilePlay(play, play.sys === '6:0' ? sys : play.sys); const tl = sim.tl;
    const ps = tl.passes.filter(p => tl.ents[p.toId].team === 'A' && tl.ents[p.toId].role !== 'KM');
    if (!ps.length) return null;
    const p = pick(ps);
    const tq = p.t1 + 0.8;
    let ans = -1; tl.ents.forEach((e, i) => { if (e.team === 'D' && !e.gk && tl.roleAt(i, tq) === 1) ans = i; });
    if (ans < 0) return null;
    return { type: 'defense', play, tl, t0: p.t0, tq, t1: p.t1 + 1.2, ans, q: `Abwehr ${SYSTEMS[tl.sys].name}: ${tl.ents[p.toId].id} bekommt gleich den Ball. Welcher Abwehrspieler tritt heraus? Tippe auf ihn.` };
  }

  // ---------------- Ablauf
  show() {
    const a = this.app, q = this.q = this.qs[this.i];
    a.stage.clearMarks();
    this.answered = false; this.anim = null;
    $('question').hidden = false; $('q-feedback').hidden = true; $('q-next').hidden = true;
    $('q-progress').textContent = `Frage ${this.i + 1} von ${this.qs.length}`;
    $('q-score').textContent = `${this.score} Punkte`;
    $('q-text').textContent = q.q;
    $('q-options').innerHTML = '';
    if (q.type === 'mc') {
      const order = shuffle(q.o.map((t, i) => i));
      $('q-options').innerHTML = order.map(i => `<button class="opt" data-i="${i}">${q.o[i]}</button>`).join('');
      $('q-options').onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b || this.answered) return; this.answerMC(+b.dataset.i, b); };
      const sim = new Sim({ sys: q.sys || '6:0', att: { ...BASE_POS }, ball: 'RM', defCount: q.sys === '5:0' ? 5 : undefined }); sim.runUntil(1.5);
      a.stage.setTimeline(sim.tl, a.kits, {}); a.syncToggles(); this.tl = sim.tl; this.t = 1.4;
      a.stage.rig.setMode('tribune'); a.stage.rig.snap = true;
      a.setCoach('Wissensfrage', q.sys ? 'Im Bild: Abwehr ' + SYSTEMS[q.sys].name : '');
    } else {
      a.stage.setTimeline(q.tl, a.kits, {}); a.syncToggles(); this.tl = q.tl;
      a.stage.overlay.setVisible(false);
      this.t = q.type === 'pass' ? q.t0 : q.type === 'defense' ? q.t0 + 0.05 : q.t0;
      a.stage.rig.setMode(q.type === 'where' ? 'top' : 'tribune'); a.stage.rig.snap = true;
      a.setCoach(q.type === 'where' ? 'Laufweg' : q.type === 'pass' ? 'Passempfänger' : 'Abwehr', 'Antippen im Bild. Die Kamera kannst du mit 🎥 wechseln.');
      if (q.type === 'defense') a.stage.showRoles = false;
    }
    a.setSysLabel(this.tl.sys || '6:0');
  }

  update(dt) {
    const a = this.app;
    if (this.anim) {
      this.t += dt * 0.8;
      if (this.t >= this.anim.t1) { this.t = this.anim.t1; this.anim = null; }
    }
    a.stage.update(this.t);
  }

  onTap(x, y) {
    const q = this.q, a = this.app; if (this.answered || q.type === 'mc') return;
    if (q.type === 'where') {
      const f = a.stage.pickFloor(x, y); if (!f) return;
      const d = Math.hypot(f[0] - q.end[0], f[1] - q.end[1]);
      a.stage.ring(f[0], f[1], 0xffffff, 0.45, 0.07);
      a.stage.ring(q.end[0], q.end[1], 0x30d158, 0.6, 0.1);
      const pts = d < 1.6 ? 2 : d < 3 ? 1 : 0;
      this.finish(pts, pts === 2 ? `Sehr gut! Nur ${d.toFixed(1)} m daneben.` : pts === 1 ? `Fast – ${d.toFixed(1)} m daneben. Grün ist der richtige Zielpunkt.` : `Der richtige Zielpunkt ist grün markiert (${d.toFixed(1)} m entfernt).`);
      a.stage.overlay.setVisible(true);
      this.anim = { t1: q.t1 + 0.4 };
    } else {
      const filter = q.type === 'pass' ? (e) => e.team === 'A' && !e.gk : (e) => e.team === 'D' && !e.gk;
      const i = a.stage.pickPlayer(x, y, filter); if (i < 0) return;
      const ok = i === q.ans;
      const P = a.stage.people[q.ans].state;
      a.stage.ring(P.x, P.z, 0x30d158, 0.65, 0.1);
      if (!ok) { const W = a.stage.people[i].state; a.stage.ring(W.x, W.z, 0xff453a, 0.65, 0.1); }
      const nm = q.tl.ents[q.ans].label;
      this.finish(ok ? 2 : 0, ok ? `Richtig: ${nm}.` : `Richtig wäre ${nm} (grün).` + (q.type === 'defense' ? ' Er ist für diesen Raum zuständig und muss Druck machen.' : ''));
      if (q.type === 'defense') { a.stage.showRoles = true; }
      a.stage.overlay.setVisible(true);
      this.anim = { t1: q.t1 };
    }
  }
  answerMC(i, btn) {
    const q = this.q, ok = i === q.a;
    for (const b of $('q-options').children) { if (+b.dataset.i === q.a) b.classList.add('good'); else if (b === btn) b.classList.add('bad'); }
    this.finish(ok ? 2 : 0, (ok ? '' : 'Richtig: ' + q.o[q.a] + '. ') + (q.why || ''));
  }
  finish(pts, text) {
    this.answered = true; this.score += pts;
    const fb = $('q-feedback'); fb.hidden = false;
    fb.innerHTML = (pts === 2 ? '<b class="ok">Richtig! +2</b> ' : pts === 1 ? '<b class="ok">Fast! +1</b> ' : '<b class="no">Leider falsch.</b> ') + text;
    $('q-score').textContent = `${this.score} Punkte`;
    $('q-next').hidden = false;
    const last = this.i >= this.qs.length - 1;
    $('q-next').textContent = last ? 'Ergebnis ›' : 'Weiter ›';
    $('q-next').onclick = () => { if (last) this.result(); else { this.i++; this.show(); } };
  }
  result() {
    const max = this.qs.length * 2, p = this.score / max;
    $('q-progress').textContent = 'Ergebnis'; $('q-text').textContent = `${this.score} von ${max} Punkten`;
    $('q-options').innerHTML = '';
    const fb = $('q-feedback'); fb.hidden = false;
    fb.innerHTML = p >= 0.8 ? '🏆 Super! Du kennst dich richtig gut aus.' : p >= 0.5 ? '👍 Gut gemacht! Schau dir die Spielzüge noch einmal in Zeitlupe an.' : '💪 Weiter üben: Spielzüge mit Laufwegen ansehen und den Abwehr-Trainer ausprobieren.';
    $('q-next').textContent = 'Neue Runde ›'; $('q-next').onclick = () => this.newRound();
  }
}
