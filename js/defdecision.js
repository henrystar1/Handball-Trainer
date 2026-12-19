// Abwehr-Entscheidungen: Du bist ein Abwehrspieler. Die Situation stoppt – auf den Ball, auf den Mann,
// Passweg zumachen oder aushelfen? Danach läuft die Szene mit deiner Entscheidung weiter.
import * as THREE from 'three';
import { Sim } from './sim.js';
import { BASE_POS } from './config.js';
import { $, toast } from './app.js';

const OPTS = [
  { id: 'ball', label: '🎯 Auf den Ball', short: 'Auf den Ball' },
  { id: 'man', label: '👤 Auf den Mann', short: 'Auf den Mann' },
  { id: 'lane', label: '🚧 Passweg zumachen', short: 'Passweg zumachen' },
  { id: 'help', label: '🤝 Aushelfen', short: 'Aushelfen' },
];
const FLIP = { LA: 'RA', RA: 'LA', RL: 'RR', RR: 'RL', RM: 'RM', KM: 'KM' };
const DFLIP = { AR: 'AL', AL: 'AR', HR: 'HL', HL: 'HR', IR: 'IL', IL: 'IR' };
const DNAME = { AR: 'Außenverteidiger rechts', AL: 'Außenverteidiger links', HR: 'Halbverteidiger rechts', HL: 'Halbverteidiger links', IR: 'Innenverteidiger rechts', IL: 'Innenverteidiger links' };

// Jede Situation (für s = 1 auf der Seite z < 0): me = Startpunkt deines Abwehrspielers, tD = Entscheidungszeit.
// grade: best / ok / bad je Antwort; good/mid/bad: wie der Angriff danach weiterspielt.
const SCEN_DEF = [
  {
    id: 'wurf', me: [13.7, -2.8], pos: 'HR', mine: 'RL', recv: 'LA', help: [13.2, -1.3], markD: 1.7, tD: 2.15,
    intro: 'Dein Gegenspieler (RL) bekommt den Ball und kommt auf 9 m Richtung Tor.',
    setup(sim, R, P) { sim.pass(R('RL'), 0.8); sim.move(R('RL'), [P([11.2, -4.3])], 1.4, 0.9); },
    grade: { ball: 'best', man: 'ok', lane: 'bad', help: 'bad' },
    good(sim, t, R) { sim.pass('RM', t + 0.75); sim.add({ type: 'end', t: t + 2.8 }); },
    mid(sim, t) { sim.shot(t + 0.55, { result: 'save', shotType: 'sprung' }); },
    bad(sim, t) { sim.shot(t + 0.5, { result: 'goal', shotType: 'sprung' }); },
    why: {
      best: 'Richtig! Dein Gegenspieler hat den Ball in Wurfdistanz – du trittst heraus, gehst auf den Ball und störst den Wurfarm. Er muss abspielen.',
      ok: 'Du bleibst zwar bei deinem Mann, aber zu weit weg – er kann ungestört über dich werfen. Hier musst du heraustreten und auf den Ball gehen.',
      bad: 'Dein Gegenspieler hat den Ball in Wurfdistanz und niemand stört ihn – freier Wurf. Wer den Ball vor sich hat, tritt heraus und geht auf den Ball.',
    },
  },
  {
    id: 'aussen', me: [16.2, -6.8], pos: 'AR', mine: 'LA', recv: 'LA', help: [14.2, -4.2], tD: 2.05,
    intro: 'RL hat den Ball, dein Nebenmann ist schon auf ihn herausgetreten. Dein Außen (LA) bietet sich für den Pass an.',
    setup(sim, R, P) { sim.pass(R('RL'), 0.8); sim.move(R('RL'), [P([11.4, -4.8])], 1.3, 0.8); sim.move(R('LA'), [P([17.8, -8.2]), P([16.4, -8.4])], 1.5, 1.0); },
    grade: { lane: 'best', man: 'ok', ball: 'bad', help: 'bad' },
    good(sim, t, R) { sim.add({ type: 'pass', to: R('LA'), t: t + 0.55, intercept: true }); sim.add({ type: 'end', t: t + 3 }); },
    mid(sim, t, R) { sim.pass(R('LA'), t + 0.55); sim.shot(t + 1.55, { result: 'save' }); },
    bad(sim, t, R) { sim.pass(R('LA'), t + 0.55); sim.shot(t + 1.5, { result: 'goal' }); },
    why: {
      best: 'Richtig! Der Ballführer ist schon gedeckt. Du stellst dich in den Passweg zum Außen und fängst den Pass ab – Gegenstoß!',
      ok: 'Du bleibst bei deinem Außen, der Pass kommt aber an. Besser: einen Schritt in den Passweg, dann kannst du den Ball abfangen.',
      bad: 'Auf den Ballführer ist schon dein Nebenmann herausgetreten. Wenn du auch hingehst, steht dein Außen frei – Pass, Tor. Passweg zum Außen zumachen!',
    },
  },
  {
    id: 'kreis', me: [13.7, -2.8], pos: 'HR', mine: 'KM', recv: 'KM', help: [12.4, -0.8], tD: 2.0,
    intro: 'Der Kreisläufer läuft hinter dir in deinen Bereich. RM zieht mit Ball an.',
    setup(sim, R, P) { sim.move('KM', [P([14.4, -1.6]), P([14.2, -2.4])], 0.8, 1.1); sim.move('RM', [P([10.6, -1.0])], 1.0, 0.8); },
    grade: { lane: 'best', man: 'ok', ball: 'bad', help: 'bad' },
    good(sim, t) { sim.add({ type: 'pass', to: 'KM', t: t + 0.55, intercept: true }); sim.add({ type: 'end', t: t + 3 }); },
    mid(sim, t) { sim.pass('KM', t + 0.55); sim.shot(t + 1.5, { result: 'save', shotType: 'fallwurf' }); },
    bad(sim, t) { sim.pass('KM', t + 0.55); sim.shot(t + 1.45, { result: 'goal', shotType: 'fallwurf' }); },
    why: {
      best: 'Richtig! Du stellst dich vor bzw. neben den Kreisläufer in den Passweg. Der Pass an den Kreis kommt nicht durch.',
      ok: 'Du hast Kontakt zum Kreisläufer, stehst aber hinter ihm – der Pass kommt an. Besser: vor den Kreisläufer in den Passweg.',
      bad: 'Der Kreisläufer steht frei in deinem Rücken – ein Pass, ein Tor. Den Passweg zum Kreis zumachen!',
    },
  },
  {
    id: 'einlaeufer', me: [16.2, -6.8], pos: 'AR', mine: 'LA', recv: 'LA', help: [14.2, -4.2], markD: 0.6, tD: 1.75,
    intro: 'Dein Außen (LA) läuft ohne Ball an der Abwehr entlang zum Kreis ein. RL hat den Ball.',
    setup(sim, R, P) { sim.pass(R('RL'), 0.6); sim.move(R('LA'), [P([17.6, -6.6]), P([15.6, -4.6]), P([14.6, -2.8])], 1.2, 1.6); },
    grade: { man: 'best', lane: 'ok', ball: 'bad', help: 'bad' },
    good(sim, t) { sim.pass('RM', t + 0.8); sim.add({ type: 'end', t: t + 2.8 }); },
    mid(sim, t) { sim.pass('RM', t + 0.8); sim.add({ type: 'end', t: t + 2.8 }); },
    bad(sim, t, R) { sim.pass(R('LA'), t + 0.85); sim.shot(t + 1.8, { result: 'goal', shotType: 'fallwurf' }); },
    why: {
      best: 'Richtig! Du gehst mit deinem Einläufer mit und bleibst zwischen ihm und dem Tor, bis ein Mitspieler ihn übernimmt. Der Pass kommt nicht.',
      ok: 'Der Passweg ist zu, das klappt hier. Sicherer ist aber, mit dem Einläufer mitzugehen – sonst steht er am Kreis frei, sobald der Ball von woanders kommt.',
      bad: 'Dein Außen läuft ein und keiner geht mit – er steht frei am Kreis. Einläufer immer begleiten (auf den Mann), bis er übergeben ist.',
    },
  },
  {
    id: 'durchbruch', me: [13.7, -2.8], pos: 'HR', mine: 'RL', recv: 'RL', help: [13.2, -1.2], tD: 1.75,
    intro: 'RM hat deinen Nebenmann überlaufen und bricht in die Lücke neben dir durch.',
    setup(sim, R, P) { sim.move('RM', [P([11.2, -0.6])], 0.8, 0.6); sim.move('RM', [P([12.4, -1.1])], 1.4, 0.5); },
    grade: { help: 'best', ball: 'ok', man: 'bad', lane: 'bad' },
    good(sim, t, R) { sim.pass(R('RL'), t + 0.55); sim.add({ type: 'end', t: t + 2.6 }); },
    mid(sim, t, R) { sim.pass(R('RL'), t + 0.55); sim.add({ type: 'end', t: t + 2.6 }); },
    bad(sim, t) { sim.shot(t + 0.45, { result: 'goal' }); },
    why: {
      best: 'Richtig! Dein Nebenmann ist geschlagen – du hilfst aus und schließt die Lücke vor dem Durchbrechenden. Danach sofort zurück zu deinem Mann.',
      ok: 'Zum Ball gehen ist hier richtig gedacht. Beim Aushelfen schließt du aber die Lücke Richtung Tor, statt frontal herauszulaufen – sonst rutscht er an dir vorbei.',
      bad: 'Der Durchbrechende ist frei vor dem Tor, weil du bei deinem Mann bleibst. Wenn der Nebenmann geschlagen ist, hat der Ball Vorrang: aushelfen!',
    },
  },
  {
    id: 'stossen', me: [13.7, -2.8], pos: 'HR', mine: 'RL', recv: 'RL', help: [13.0, -0.8], markD: 0.7, tD: 1.85,
    intro: 'RM hat den Ball. Dein Gegenspieler (RL) stößt ohne Ball in die Lücke.',
    setup(sim, R, P) { sim.move(R('RL'), [P([11.8, -3.2]), P([12.6, -2.4])], 1.1, 1.2); },
    grade: { man: 'best', lane: 'ok', ball: 'bad', help: 'bad' },
    good(sim, t, R) { sim.pass(R('RR'), t + 0.7); sim.add({ type: 'end', t: t + 2.8 }); },
    mid(sim, t, R) { sim.pass(R('RR'), t + 0.7); sim.add({ type: 'end', t: t + 2.8 }); },
    bad(sim, t, R) { sim.pass(R('RL'), t + 0.5); sim.shot(t + 1.3, { result: 'goal' }); },
    why: {
      best: 'Richtig! Dein Gegenspieler stößt in die Lücke – du bleibst an ihm dran (Kontakt, zwischen ihm und dem Tor). RM findet keinen Pass.',
      ok: 'Passweg zumachen klappt hier. Wichtiger ist aber, an deinem Gegenspieler zu bleiben – stößt er weiter, ist er sonst frei.',
      bad: 'RM wird schon von deinem Nebenmann gedeckt. Du hast deinen Mann losgelassen – er bekommt den Ball frei in der Lücke.',
    },
  },
];

const SCEN = SCEN_DEF.flatMap(d => [1, -1].map(s => ({ ...d, s, key: d.id + (s < 0 ? '-r' : ''),
  R: (r) => s > 0 ? r : FLIP[r], P: (p) => [p[0], p[1] * s] })));

export class DefDecision {
  constructor(app) { this.app = app; this.n = 0; this.pts = 0; this.view = 'def'; }
  open() {
    $('stage-title').textContent = 'Abwehr-Entscheidungen';
    $('stage-sub').textContent = 'Du bist der markierte Abwehrspieler';
    $('more-btn').hidden = true; $('sys-btn').hidden = true;
    this.mark = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color: 0xffd60a, transparent: true, opacity: 0.95, depthWrite: false }));
    this.mark.rotation.x = -Math.PI / 2; this.mark.renderOrder = 9; this.app.stage.scene.add(this.mark);
    this.next();
  }
  close() { this.app.stage.scene.remove(this.mark); $('question').hidden = true; this.app.stage.rig.setMode(this.app.settings.cam); }
  chooseSystem() { toast('Hier spielt die Abwehr immer 6:0.'); }

  build(choice) {
    const sc = this.sc, sim = new Sim({ sys: '6:0', att: { ...BASE_POS }, ball: 'RM', seed: this.seed, reaction: 0.3 });
    sim.demo = false;
    sim.add({ type: 'ctrl', near: sc.P(sc.me), mode: 'hold', t: 0.02 });
    sc.setup(sim, sc.R, sc.P);
    if (choice) {
      const m = { ball: { mode: 'ball' }, man: { mode: 'mark', id: sc.R(sc.mine), d: sc.markD ?? 0.7 }, lane: { mode: 'lane', b: sc.R(sc.recv) }, help: { mode: 'pt', p: sc.P(sc.help) } }[choice];
      sim.add({ type: 'ctrl', ...m, t: sc.tD });
      const g = sc.grade[choice];
      (g === 'best' ? sc.good : g === 'ok' ? (sc.mid || sc.good) : sc.bad)(sim, sc.tD, sc.R);
    } else sim.add({ type: 'end', t: sc.tD + 0.5 });
    return sim;
  }

  next() {
    const a = this.app, r = Math.random;
    if (!this.deck?.length) { this.deck = SCEN.slice().sort(() => r() - 0.5); if (this.deck[0] === this.sc) this.deck.push(this.deck.shift()); }
    this.sc = this.deck.shift(); this.seed = (r() * 1e6) | 1;
    this.sim = this.build(null); this.sim.runAll(this.sc.tD + 2);
    this.t = 0; this.phase = 'run'; this.choice = null;
    a.stage.setTimeline(this.sim.tl, a.kits, {}); a.stage.overlay.setVisible(false); a.syncToggles?.(); a.stage.overlay.setVisible(false);
    this.me = this.sim.tl.ctrl;
    a.stage.rig.setMode(this.view, this.me); a.stage.rig.snap = true;
    $('question').hidden = true;
    const pos = this.sc.s > 0 ? this.sc.pos : DFLIP[this.sc.pos];
    a.setCoach(`Situation ${this.n + 1} · Du bist ${DNAME[pos]} (${pos})`, this.sc.intro);
  }

  update(dt) {
    const a = this.app;
    if (this.phase === 'run' || this.phase === 'result') {
      const sp = this.phase === 'run' ? 0.8 : 0.85;
      this.t = Math.min(this.t + dt * sp, this.phase === 'run' ? this.sc.tD : this.sim.tl.duration);
      if (this.phase === 'run' && this.t >= this.sc.tD) this.ask();
      if (this.phase === 'result' && this.t >= this.sim.tl.duration - 1e-6) this.feedback();
    }
    a.stage.update(this.t);
    const P = a.stage.people[this.me]?.state; if (P) this.mark.position.set(P.x, 0.035, P.z);
  }

  ask() {
    this.phase = 'ask';
    $('question').hidden = false;
    $('q-progress').textContent = `Situation ${this.n + 1}`; $('q-score').textContent = `${this.pts} Punkte`;
    $('q-text').textContent = 'Was machst du jetzt?';
    $('q-options').innerHTML = OPTS.map(o => `<button class="opt" data-o="${o.id}">${o.label}</button>`).join('');
    $('q-options').onclick = (e) => { const b = e.target.closest('[data-o]'); if (b) this.choose(b.dataset.o); };
    $('q-feedback').hidden = true; $('q-next').hidden = true;
    this.app.setCoach('⏸ Deine Entscheidung', this.sc.intro);
  }

  choose(id) {
    if (this.phase !== 'ask') return;
    this.choice = id; this.phase = 'result';
    const t = this.t;
    this.sim = this.build(id); this.sim.runAll(this.sc.tD + 8);
    this.app.stage.setTimeline(this.sim.tl, this.app.kits, {}); this.app.stage.overlay.setVisible(false);
    this.t = t;
    $('question').hidden = true;
    setTimeout(() => { if (this.app.mode === this && this.phase === 'result') { this.app.stage.rig.setMode('tribune'); this.app.stage.rig.snap = false; } }, 900);
    this.app.setCoach('Deine Entscheidung: ' + OPTS.find(o => o.id === id).short, 'So geht die Szene weiter …');
  }

  feedback() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    if (this.replaying) { this.replaying = false; $('question').hidden = false; $('q-options').innerHTML = this.optHTML; return; }
    this.n++;
    const g = this.sc.grade[this.choice], best = Object.keys(this.sc.grade).find(k => this.sc.grade[k] === 'best');
    this.pts += g === 'best' ? 2 : g === 'ok' ? 1 : 0;
    const res = this.sim.result;
    const resTxt = res === 'goal' ? 'Tor für den Angriff.' : res === 'steal' ? 'Ball erobert!' : res === 'save' ? 'Der Torwart hält.' : 'Angriff gestoppt.';
    $('question').hidden = false;
    $('q-progress').textContent = `Situation ${this.n}`; $('q-score').textContent = `${this.pts} Punkte`;
    $('q-text').textContent = (g === 'best' ? '✔ Sehr gut – ' : g === 'ok' ? '◐ Geht so – ' : '✘ Nicht gut – ') + resTxt;
    $('q-options').innerHTML = `<button class="opt" data-r="again">🔁 Nochmal ansehen</button>` + (g !== 'best' ? `<button class="opt" data-r="best">✔ Beste Lösung zeigen: ${OPTS.find(o => o.id === best).short}</button>` : '');
    this.optHTML = $('q-options').innerHTML;
    $('q-options').onclick = (e) => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      if (b.dataset.r === 'best') {
        this.sim = this.build(best); this.sim.runAll(this.sc.tD + 8);
        this.app.stage.setTimeline(this.sim.tl, this.app.kits, {}); this.app.stage.overlay.setVisible(false);
        this.app.setCoach('Beste Lösung: ' + OPTS.find(o => o.id === best).short, this.sc.why.best);
      }
      this.replaying = true; this.t = Math.max(0, this.sc.tD - 1.4); this.phase = 'result'; $('question').hidden = true;
    };
    const fb = $('q-feedback'); fb.hidden = false; fb.innerHTML = `<b class="${g === 'best' ? 'ok' : 'no'}">${g === 'best' ? '✔' : g === 'ok' ? '◐' : '✘'}</b> ${this.sc.why[g]}`;
    $('q-next').hidden = false; $('q-next').textContent = 'Nächste Situation ›'; $('q-next').onclick = () => this.next();
    this.app.setCoach(g === 'best' ? 'Richtig' : g === 'ok' ? 'Teilweise richtig' : 'Falsch', `Beste Lösung: ${OPTS.find(o => o.id === best).short}`);
  }
  onTap() {}
}
