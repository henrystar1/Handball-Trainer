// Spielzug-Bibliothek. Angriff spielt auf das Tor bei x = +20. Links (aus Angriffssicht) = -z.
// Schritt: dur (s), moves {ID: [[x,z],...] | {path, delay, dur}}, pass {to, at, lob}, shot {at, type}, screens [{by, on:[x,z], side}], text
import { BASE_POS } from './config.js';

const B = BASE_POS;
export const CATEGORIES = [
  { id: 'ausloese', name: 'Auslösehandlungen', desc: 'Spielzüge im Positionsangriff 6 gegen 6' },
  { id: 'sonder', name: 'Sonderlagen', desc: 'Über-/Unterzahl, 7 gegen 6, Freiwurf, 7 m' },
  { id: 'gegenstoss', name: 'Gegenstoß', desc: '1. und 2. Welle' },
];

export const PLAYS = [
  {
    id: 'jugo', name: 'Jugo (Schub)', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'Alle verlagern auf die rechte Seite, der Rechtsaußen sperrt den Halbverteidiger von außen. Rückraum rechts zieht außen an der Sperre vorbei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.6, text: 'Schub: Alle verlagern nach rechts. LA rückt in den Rückraum links ein.',
        moves: { RL: [[10.2, -1.4]], RM: [[10.4, 2.6]], RR: [[11.4, 5.9]], LA: [[14.5, -7.5], [11.4, -4.8]], KM: [[13.9, 2.4]] } },
      { dur: 1.1, text: 'Rechtsaußen läuft ein und sperrt den Halbverteidiger von außen.',
        screens: [{ by: 'RA', on: [13.9, 4.6], side: 1 }], pass: { to: 'RR', at: 0.25 } },
      { dur: 1.0, text: 'RR zieht außen an der Sperre vorbei – der Halbverteidiger bleibt hängen.',
        moves: { RR: [[12.7, 6.4], [13.7, 5.6]], RM: [[10.2, 1.6]] } },
      { dur: 0.7, text: 'Abschluss aus kurzer Distanz.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'kreuzen', name: 'Kreuzen RM – RL', cat: 'ausloese', sys: '6:0', level: 1,
    desc: 'Rückraum Mitte stößt diagonal nach links, Rückraum links kreuzt hinter ihm durch und bekommt den Ball in die Lücke.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'RM stößt diagonal nach links und bindet den Mittelblock.', moves: { RM: [[11.6, -2.2]], RL: { path: [[10.2, -4.6]], delay: 0.3 } } },
      { dur: 1.0, text: 'RL kreuzt hinter RM durch, RM spielt den Ball kurz ab.', moves: { RL: [[10.6, -2.9], [11.6, -0.6]], RM: { path: [[10.6, -3.6]], delay: 0.45 } }, pass: { to: 'RL', at: 0.45 } },
      { dur: 0.9, text: 'RL bricht in die Lücke zwischen den Mittelblockern ein und wirft.', moves: { RL: [[12.9, 0.3]] }, shot: { at: 0.55 } },
    ],
  },
  {
    id: 'sperre', name: 'Sperre und Absetzen', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'Der Kreisläufer sperrt den Halbverteidiger von innen. RL zieht an der Sperre vorbei, der Innenverteidiger muss heraus – der Kreis rollt in genau diese Lücke ab und wird angespielt.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'Pass auf RL. Der Kreisläufer läuft zum Halbverteidiger und stellt die Sperre auf dessen Innenseite.', pass: { to: 'RL', at: 0 }, screens: [{ by: 'KM', on: [13.9, -4.3], side: 1 }] },
      { dur: 1.0, text: 'RL zieht innen eng an der Sperre vorbei. Der Halbverteidiger hängt fest, der Innenverteidiger muss heraustreten.', moves: { RL: [[11.6, -3.5], [12.4, -2.4]] } },
      { dur: 0.9, text: 'Absetzen: Der Kreisläufer dreht sich ab und rollt direkt hinter dem heraustretenden Innenverteidiger in die Lücke.', moves: { KM: [[14.15, -3.0]] }, pass: { to: 'KM', at: 0.5, bounce: true } },
      { dur: 0.8, text: 'Abschluss vom Kreis – Sprung in den Torraum.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'einlaufen', name: 'Einlaufen LA zum 2. Kreis', cat: 'ausloese', sys: '6:0', level: 1,
    desc: 'Linksaußen läuft entlang der 6-m-Linie ein und wird zweiter Kreisläufer. Zwei Kreisläufer binden den Mittelblock, RM stößt in die Lücke.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.2, text: 'Pass auf RL. Linksaußen startet seinen Einlauf an der Linie.', pass: { to: 'RL', at: 0 }, moves: { LA: { path: [[16.2, -6.4], [14.4, -3.6]], delay: 0.25 }, RL: [[11.6, -4.8]] } },
      { dur: 1.1, text: 'LA steht als zweiter Kreisläufer, KM weicht nach rechts aus. Rückpass auf RM.', moves: { LA: [[14.1, -1.4]], KM: [[14.0, 2.0]], RL: [[10.6, -5.2]] }, pass: { to: 'RM', at: 0.2 } },
      { dur: 1.0, text: 'RM stößt in die Lücke – die Mittelblocker sind durch zwei Kreisläufer gebunden.', moves: { RM: [[12.4, 0.2]] }, shot: { at: 0.72 } },
    ],
  },
  {
    id: 'stossen', name: 'Stoßen (Kettenreaktion)', cat: 'ausloese', sys: '6:0', level: 1,
    desc: 'Jeder Rückraumspieler stößt in seine Lücke und bindet seinen Gegenspieler, dann Pass nach außen. Am Ende ist der Rechtsaußen frei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL, RL stößt zwischen Außen- und Halbverteidiger.', pass: { to: 'RL', at: 0 }, moves: { RL: { path: [[12.3, -4.4]], delay: 0.2 } } },
      { dur: 1.0, text: 'RL bindet zwei Verteidiger und spielt zurück auf RM, der ebenfalls stößt.', pass: { to: 'RM', at: 0.05 }, moves: { RL: { path: [[10.6, -5.4]], delay: 0.3 }, RM: [[11.9, 0.3]] } },
      { dur: 1.0, text: 'RM bindet den Mittelblock, Pass auf RR – RR stößt.', pass: { to: 'RR', at: 0.1 }, moves: { RM: { path: [[9.8, 0]], delay: 0.35 }, RR: [[12.2, 4.4]] } },
      { dur: 1.0, text: 'RR bindet den Halbverteidiger, Pass auf den Rechtsaußen, der in den Wurfwinkel läuft.', pass: { to: 'RA', at: 0.15 }, moves: { RR: { path: [[10.8, 5.4]], delay: 0.4 }, RA: [[17.9, 7.9], [16.7, 7.0]] } },
      { dur: 0.7, text: 'Abschluss von Außen (Dreher).', shot: { at: 0.12, type: 'dreher' } },
    ],
  },
  {
    id: 'kempa', name: 'Kempa Außen–Außen', cat: 'ausloese', sys: '6:0', level: 3,
    desc: 'Der Ball läuft zum Linksaußen. Er wirft ihn hoch über den Torraum zum Rechtsaußen – der Ball ist schon in der Luft, wenn RA abspringt. RA fängt im Flug und wirft vor der Landung.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Ball nach links: RM spielt RL an.', pass: { to: 'RL', at: 0.05 } },
      { dur: 1.0, text: 'RL spielt weiter auf den Linksaußen. Die Abwehr verschiebt sich nach links.', pass: { to: 'LA', at: 0.1 } },
      { dur: 1.8, text: 'Kempa: LA wirft den Ball hoch über den Torraum. Erst wenn der Ball unterwegs ist, läuft RA an und springt von außen ab.', pass: { to: 'RA', at: 0.08, lob: true, kempa: true }, moves: { RA: { path: [[18.9, 8.7], [17.9, 7.95], [16.95, 7.2]], delay: 0.3, dur: 0.6 } } },
    ],
  },
  {
    id: 'koerper', name: 'Körpertäuschung – Aushelfen', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'RL täuscht nach außen an und zieht innen vorbei. Der Innenverteidiger muss aushelfen – dadurch wird RM frei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL, der Tempo aufnimmt.', pass: { to: 'RL', at: 0.05 } },
      { dur: 0.9, text: 'Körpertäuschung: RL macht einen Schritt nach außen – sein Gegenspieler geht mit …', bodyfeint: { at: 0.0, side: -1 }, moves: { RL: [[11.9, -5.6]] } },
      { dur: 0.9, text: '… und RL zieht mit einem schnellen Schritt nach innen vorbei.', moves: { RL: [[12.6, -3.4]] } },
      { dur: 1.0, text: 'Der Innenverteidiger muss aushelfen und verlässt RM. Pass auf den freien RM.', pass: { to: 'RM', at: 0.1 } },
      { dur: 0.8, text: 'RM wirft aus dem Rückraum.', shot: { at: 0.25 } },
    ],
  },
  {
    id: 'passtaeuschung', name: 'Passtäuschung', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'RM täuscht einen Pass nach rechts an. Die Abwehr verschiebt sich mit – in der Mitte entsteht eine Lücke, durch die RM selbst geht.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 0.9, text: 'RM geht mit Ball Richtung Abwehr.', moves: { RM: [[10.6, 0.3]] } },
      { dur: 0.8, text: 'Passtäuschung nach rechts: Die Abwehr verschiebt sich zu RR.', passfeint: { to: 'RR', at: 0.05 } },
      { dur: 0.9, text: 'Die Mitte ist offen – RM zieht durch die Lücke.', moves: { RM: [[12.0, -0.5], [12.9, -0.8]] } },
      { dur: 0.7, text: 'Abschluss mit Sprung in den Kreis.', shot: { at: 0.05 } },
    ],
  },
  {
    id: 'parallel', name: 'Parallelstoß', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'RL, RM und RR stoßen gleichzeitig in ihre Lücken. Wer nicht gedeckt wird, bekommt den Ball.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'Alle drei Rückraumspieler stoßen gleichzeitig in ihre Lücken.', moves: { RL: [[12.1, -3.9]], RM: [[11.6, 0.6]], RR: [[12.1, 3.7]] } },
      { dur: 0.8, text: 'Der Mittelblock tritt gegen RM heraus – RL ist frei.', pass: { to: 'RL', at: 0.15 }, moves: { RL: [[12.9, -3.0]] } },
      { dur: 0.7, text: 'RL wirft aus dem Lauf.', shot: { at: 0.1 } },
    ],
  },
  // ---------------------------------------------------------------- Sonderlagen
  {
    id: 'ueberzahl', name: 'Überzahl 6 gegen 5', cat: 'sonder', sys: '5:0', fixedSys: true, level: 1,
    desc: 'Der Gegner hat eine Zeitstrafe. Schnelles Passspiel verlagert, bis ein Außen frei ist.',
    setup: { att: { ...B }, ball: 'RR', defCount: 5 },
    steps: [
      { dur: 1.0, text: 'Schnell weiterspielen: RR auf RM.', pass: { to: 'RM', at: 0.05 }, moves: { RM: [[10.4, 0]] } },
      { dur: 1.0, text: 'RM stößt kurz an und spielt auf RL.', pass: { to: 'RL', at: 0.35 }, moves: { RM: [[11.1, -0.6]], RL: [[11.4, -5.0]] } },
      { dur: 1.0, text: 'RL bindet den Halbverteidiger – Pass auf den freien Linksaußen.', pass: { to: 'LA', at: 0.3 }, moves: { RL: [[12.2, -5.0]], LA: [[17.6, -7.8], [16.8, -7.0]] } },
      { dur: 0.7, text: 'Linksaußen wirft aus freier Position.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'unterzahl', name: 'Unterzahl 5 gegen 6', cat: 'sonder', sys: '6:0', level: 1,
    desc: 'Eigene Zeitstrafe: ohne Kreisläufer, Ball sichern und einen Wurf aus dem Rückraum vorbereiten.',
    setup: { att: { LA: B.LA, RL: B.RL, RM: B.RM, RR: B.RR, RA: B.RA }, ball: 'RM' },
    steps: [
      { dur: 1.2, text: 'Ruhig aufbauen, Ball laufen lassen.', pass: { to: 'RL', at: 0.1 } },
      { dur: 1.2, text: 'Zurück zur Mitte, RR bereitet sich vor.', pass: { to: 'RM', at: 0.2 }, moves: { RR: [[10.2, 4.4]] } },
      { dur: 1.0, text: 'Pass auf RR, Sprungwurf über den Block.', pass: { to: 'RR', at: 0.1 }, moves: { RR: [[11.0, 4.0]] }, shot: { at: 0.75 } },
    ],
  },
  {
    id: 'siebengegensechs', name: '7 gegen 6 (leeres Tor)', cat: 'sonder', sys: '6:0', level: 2,
    desc: 'Der Torwart wird gegen einen siebten Feldspieler getauscht. Zwei Kreisläufer binden den Mittelblock.',
    setup: { att: { ...B, KM: [13.8, -1.4], KM2: [13.8, 1.8] }, ball: 'RM', noGK: true },
    steps: [
      { dur: 1.0, text: 'Mit zwei Kreisläufern sind die Mittelblocker gebunden.', pass: { to: 'RR', at: 0.05 }, moves: { RR: [[11.4, 4.2]] } },
      { dur: 1.0, text: 'RR spielt zurück, RM stößt zwischen die Kreisläufer.', pass: { to: 'RM', at: 0.15 }, moves: { RM: [[11.4, 0.2]], RR: [[10.6, 5.2]] } },
      { dur: 0.9, text: 'Der Mittelblock tritt heraus – Anspiel an den zweiten Kreis.', pass: { to: 'KM2', at: 0.2 }, moves: { KM2: [[14.0, 1.0]] } },
      { dur: 0.6, text: 'Abschluss vom Kreis.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'freiwurf', name: 'Freiwurf nach Abpfiff', cat: 'sonder', sys: 'Mauer', fixedSys: true, level: 1,
    desc: 'Direkter Freiwurf von der 9-m-Linie nach dem Schlusspfiff. Die Abwehr stellt eine Mauer.',
    setup: { att: { LA: [11.2, -6.6], RL: [11.4, -2.8], RM: [10.9, 0.6], RR: [11.4, 3.2], RA: [11.4, 6.6], KM: [11.6, 1.8] }, ball: 'RM' },
    steps: [
      { dur: 1.5, text: 'Alle Mitspieler stehen hinter der 9-m-Linie. RM stellt sich an den Ball – ein Fuß muss beim Wurf am Boden bleiben.', moves: { RM: [[10.7, 0.45]] } },
      { dur: 1.0, text: 'Standwurf über die Mauer – kein Absprung erlaubt (direkter Freiwurf nach Abpfiff).', shot: { at: 0.3, type: 'stand' } },
    ],
  },
  {
    id: 'siebenmeter', name: '7-m-Strafwurf', cat: 'sonder', sys: '6:0', fixedSys: true, level: 1,
    desc: 'Strafwurf von der 7-m-Linie. Die anderen Spieler stehen außerhalb der 9-m-Linie.',
    setup: { att: { LA: [10.6, -6.4], RL: [10.4, -3.4], RM: [13.0, 0.25], RR: [10.4, 3.4], RA: [10.6, 6.4], KM: [10.6, 1.2] }, ball: 'RM',
      defPos: [[10.7, -5.2], [10.6, -2.4], [10.5, -0.9], [10.5, 2.4], [10.7, 5.2], [10.8, 4.0]], freezeDef: true },
    steps: [
      { dur: 1.6, text: 'Werfer steht an der 7-m-Linie, der Torwart darf bis zur 4-m-Linie heraus.' },
      { dur: 0.8, text: 'Standwurf – der Torwart wird ausgeguckt.', shot: { at: 0.05, type: '7m' } },
    ],
  },
  // ---------------------------------------------------------------- Gegenstoß
  {
    id: 'welle1', name: 'Gegenstoß 1. Welle', cat: 'gegenstoss', sys: '6:0', fixedSys: true, level: 1,
    desc: 'Ballgewinn beim eigenen Torwart. Der Rechtsaußen sprintet sofort los und bekommt den langen Pass.',
    setup: {
      att: { LA: [-13.5, -7.6], RL: [-13.8, -4.2], RM: [-14, -1.2], RR: [-14, 1.4], RA: [-13.4, 7.4], KM: [-14.2, 4.3] }, ball: 'TWA', gkAPos: [-18.8, 0.4],
      defPos: [[-11.5, -8.6], [-10.4, -5.4], [-9.6, -0.2], [-10.8, 2.6], [-11.5, 8.4], [-13.4, 0.6]],
    },
    steps: [
      { dur: 1.0, text: 'Ballgewinn – der Torwart sucht sofort den Außen. RA sprintet los.', moves: { RA: [[-8, 8.4], [-2, 8.6]], LA: [[-6, -8.2]], RM: [[-9, -0.8]], RL: [[-10, -3.6]], RR: [[-10, 2.0]], KM: [[-11, 3.6]] } },
      { dur: 2.2, text: 'Langer Pass in den Lauf, RA prellt mit Tempo Richtung Tor.', pass: { to: 'RA', at: 0, lob: true }, moves: { RA: [[8, 7.2], [12.6, 5.6]], LA: [[8, -7.2]], RM: [[4, -0.5]], RL: [[2, -3.6]], RR: [[2, 3.0]], KM: [[0, 2.2]] } },
      { dur: 0.75, text: 'Antäuschen: RA deutet den Wurf an – der Torwart reagiert und geht in die kurze Ecke.', feint: { at: 0.05, side: 1 }, moves: { RA: [[14.6, 4.6]] } },
      { dur: 0.8, text: 'Flieger: RA springt weit in den Torraum und wirft in die freie Ecke.', moves: { RA: { path: [[15.5, 4.1]], dur: 0.3 } }, shot: { at: 0.12, type: 'flieger' } },
    ],
  },
  {
    id: 'welle2', name: 'Gegenstoß 2. Welle', cat: 'gegenstoss', sys: '6:0', fixedSys: true, level: 2,
    desc: 'Die Abwehr ist noch nicht formiert. Der Rückraum kommt mit Tempo nach und schließt aus dem Lauf ab.',
    setup: {
      att: { LA: [6, -8.4], RL: [-1, -4.4], RM: [-2, 0.2], RR: [-1, 4.2], RA: [8, 8.4], KM: [-3, 1.8] }, ball: 'RM',
      defPos: [[14.8, -6.8], [13.5, -2.6], [6.0, -1.0], [13.5, 2.6], [10.5, 6.0], [2.0, 4.0]],
    },
    steps: [
      { dur: 1.6, text: 'RM treibt den Ball nach vorn, RL und RR laufen breit mit.', moves: { RM: [[7, -0.2]], RL: [[6.5, -4.6]], RR: [[6.5, 4.4]], LA: [[15, -8.2], [17.8, -8.2]], RA: [[17.8, 8.2]], KM: [[6, 1.6], [11.5, 1.0]] } },
      { dur: 1.0, text: 'Pass auf RL, der Tempo aufnimmt – die Abwehr ist noch nicht sortiert.', pass: { to: 'RL', at: 0.05 }, moves: { RL: [[10.8, -3.6]], RM: [[9.4, 0]], RR: [[9.6, 4.4]], KM: [[13.9, 0.4]] } },
      { dur: 0.7, text: 'Sprungwurf aus dem Lauf.', moves: { RL: [[11.6, -3.2]] }, shot: { at: 0.1 } },
    ],
  },
];

export const playById = (id) => PLAYS.find(p => p.id === id);
