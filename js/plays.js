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
    id: 'jugo', name: 'Jugo (hohles Kreuz)', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Kreuzen', 'Rückraum'],
    desc: 'Kreuzung ohne Ball: RM spielt auf RL und läuft danach ohne Ball nach rechts, die Abwehr geht mit. RR kreuzt hinter RM in die Mitte, bekommt den Ball von RL mit vollem Tempo und stößt in die Lücke.',
    setup: { att: { ...B, RM: [9.8, 0.2] }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'RM spielt auf RL. RL stößt in die Lücke zwischen Halb- und Innenverteidiger und bindet beide.', pass: { to: 'RL', at: 0.05 }, moves: { RL: { path: [[11.4, -3.3]], delay: 0.3 } } },
      { dur: 1.0, text: 'Hohles Kreuz: RM läuft ohne Ball schräg nach rechts und zieht den Innenverteidiger mit. RR startet und kreuzt hinter ihm zur Mitte.', moves: { RM: [[11.0, 1.8], [11.9, 3.6]], RR: { path: [[9.6, 4.2], [9.9, 2.0]], delay: 0.2 }, KM: [[13.9, 2.2]] } },
      { dur: 0.85, text: 'RL spielt den Ball in den Lauf von RR. Die Mitte ist offen, weil der Block RM gefolgt ist.', pass: { to: 'RR', at: 0.05 }, moves: { RR: [[10.8, 0.6], [11.7, -0.4]], RM: [[12.4, 4.6]], KM: [[13.9, 2.5]] } },
      { dur: 0.8, text: 'RR stößt mit Tempo durch die Lücke und schließt im Sprung ab.', moves: { RR: [[12.65, -1.6]], KM: [[13.9, 2.7]] }, shot: { at: 0.42, type: 'sprung' } },
    ],
  },
  {
    id: 'schub', name: 'Schub', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Verlagern', 'Sperre', 'Außen'],
    desc: 'Der ganze Angriff schiebt auf die rechte Seite und zieht die Abwehr mit. Der Rechtsaußen läuft ein und sperrt den Halbverteidiger von außen, RR stößt außen an der Sperre vorbei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.5, text: 'Schub: Alle schieben nach rechts. LA rückt in den Rückraum ein, RL nimmt die Mitte.', moves: { RL: [[10.2, -1.4]], RM: [[10.3, 2.0]], RR: [[10.9, 6.0]], LA: [[14.5, -7.5], [11.2, -4.8]], KM: [[13.95, -0.6]] } },
      { dur: 1.1, text: 'Der Rechtsaußen läuft ein und sperrt den Halbverteidiger von außen. Pass auf RR.', screens: [{ by: 'RA', on: [13.9, 3.8], side: 1 }], pass: { to: 'RR', at: 0.3 } },
      { dur: 0.95, text: 'RR stößt außen an der Sperre vorbei. Der Halbverteidiger hängt fest, der Außenverteidiger steht allein.', moves: { RR: [[12.0, 7.0], [13.2, 6.6]], RM: [[11.4, 1.9]] } },
      { dur: 0.7, text: 'Abschluss aus kurzer Distanz.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'kreuzen', name: 'Kreuzen RM – RL', cat: 'ausloese', sys: '6:0', level: 1,
    desc: 'RM stößt schräg nach links und zieht die Abwehr mit. RL kreuzt mit Abstand hinter ihm, bekommt den Ball im Lauf und stößt in die frei gewordene Mitte. RM läuft auf die Position von RL weiter, damit das Feld breit bleibt.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'RM stößt mit Ball schräg nach links in die Lücke zwischen Halb- und Innenverteidiger. RL startet erst, wenn RM auf ihn zukommt. Der Kreisläufer räumt die Mitte und bindet rechts.', moves: { RM: [[10.6, -1.6], [11.5, -3.3]], RL: { path: [[9.9, -5.2]], delay: 0.1, dur: 0.5 }, KM: [[13.95, 2.7]] } },
      { dur: 1.0, text: 'Kreuzung: RL läuft mit Abstand hinter RM durch und bekommt den Ball im Lauf. RM zieht den Innenverteidiger mit und läuft weiter nach außen auf die Position von RL.', moves: { RL: [[9.5, -3.4], [10.1, -1.0]], RM: { path: [[11.0, -4.8], [10.4, -5.8]], delay: 0.42 } }, pass: { to: 'RL', at: 0.16 } },
      { dur: 0.95, text: 'RL stößt mit Tempo in die frei gewordene Mitte und wirft im Sprung.', moves: { RL: [[11.4, 0.1], [12.7, 0.3]] }, shot: { at: 0.68 } },
    ],
  },
  {
    id: 'sperre', name: 'Sperre und Absetzen', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'Der Kreisläufer sperrt den Halbverteidiger von innen. RL zieht an der Sperre vorbei, der Innenverteidiger muss heraus – der Kreis rollt in genau diese Lücke ab und wird angespielt.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'Pass auf RL. Der Kreisläufer läuft zum Halbverteidiger und stellt die Sperre auf dessen Innenseite.', pass: { to: 'RL', at: 0 }, screens: [{ by: 'KM', on: [13.9, -4.3], side: 1 }] },
      { dur: 1.0, text: 'RL zieht innen an der Sperre vorbei Richtung Mitte. Der Halbverteidiger hängt fest, der Innenverteidiger muss heraustreten.', moves: { RL: [[11.0, -3.6], [11.7, -1.7]] } },
      { dur: 0.9, text: 'Absetzen: Der Kreisläufer dreht sich ab und rollt in die Lücke hinter dem Innenverteidiger. Bodenpass.', moves: { KM: { path: [[14.1, -3.0]], dur: 0.6 } }, pass: { to: 'KM', at: 0.4, bounce: true } },
      { dur: 0.8, text: 'Abschluss vom Kreis – Sprung in den Torraum.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'einlaufen', name: 'Einlaufen LA zum 2. Kreis', cat: 'ausloese', sys: '6:0', level: 1,
    desc: 'Linksaußen läuft entlang der 6-m-Linie ein und wird zweiter Kreisläufer. Zwei Kreisläufer binden den Mittelblock, RM stößt in die Lücke.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.2, text: 'Pass auf RL. Linksaußen startet seinen Einlauf an der Linie.', pass: { to: 'RL', at: 0 }, moves: { LA: { path: [[16.2, -6.4], [14.4, -3.6]], delay: 0.25 }, RL: [[11.6, -4.8]] } },
      { dur: 1.1, text: 'LA und KM sperren die beiden Innenverteidiger von außen – dazwischen öffnet sich die Mitte. Rückpass auf RM.', screens: [{ by: 'LA', on: [13.8, -1.6], side: -1 }, { by: 'KM', on: [13.8, 1.6], side: 1 }], moves: { RL: [[10.6, -5.2]] }, pass: { to: 'RM', at: 0.2 } },
      { dur: 1.0, text: 'RM stößt in die Lücke – die Mittelblocker sind durch zwei Kreisläufer gebunden.', moves: { RM: [[12.4, 0.2]] }, shot: { at: 0.72 } },
    ],
  },
  {
    id: 'stossen', name: 'Stoßen (Kettenreaktion)', cat: 'ausloese', sys: '6:0', level: 1,
    desc: 'Jeder Rückraumspieler stößt in die Lücke zwischen zwei Abwehrspielern und bindet beide, dann Pass nach außen. Am Ende ist der Rechtsaußen frei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL, RL stößt zwischen Außen- und Halbverteidiger.', pass: { to: 'RL', at: 0 }, moves: { RL: { path: [[12.2, -5.7]], delay: 0.2 } } },
      { dur: 1.0, text: 'RL bindet zwei Verteidiger und spielt zurück auf RM, der ebenfalls stößt.', pass: { to: 'RM', at: 0.05 }, moves: { RL: { path: [[10.6, -5.4]], delay: 0.3 }, RM: [[11.9, -0.1]] } },
      { dur: 1.0, text: 'RM bindet den Mittelblock, Pass auf RR – RR stößt.', pass: { to: 'RR', at: 0.1 }, moves: { RM: { path: [[9.8, 0]], delay: 0.35 }, RR: [[12.2, 4.4]] } },
      { dur: 1.0, text: 'RR bindet den Halbverteidiger, Pass auf den Rechtsaußen, der in den Wurfwinkel läuft.', pass: { to: 'RA', at: 0.15 }, moves: { RR: { path: [[10.8, 5.4]], delay: 0.4 }, RA: [[18.2, 8.6], [17.2, 7.8]] } },
      { dur: 0.7, text: 'Abschluss von Außen: RA springt neben dem Außenverteidiger in den Torraum.', shot: { at: 0.12, type: 'flieger' } },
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
      { dur: 0.7, text: 'RL geht mit Tempo an den Halbverteidiger heran.', moves: { RL: [[12.0, -4.6]] } },
      { dur: 1.0, text: 'Körpertäuschung: großer Schritt nach außen, Oberkörper und Ball gehen mit. Der Gegenspieler fällt darauf herein, RL drückt sich ab und zieht innen vorbei.', bodyfeint: { at: 0.05, side: -1 } },
      { dur: 1.0, text: 'Der Innenverteidiger muss aushelfen und verlässt RM. Pass auf den freien RM.', pass: { to: 'RM', at: 0.1 } },
      { dur: 0.8, text: 'RM wirft aus dem Rückraum.', shot: { at: 0.25 } },
    ],
  },
  {
    id: 'passtaeuschung', name: 'Passtäuschung', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'RM täuscht einen Pass nach rechts an. Die Abwehr verschiebt sich mit – in der Mitte entsteht eine Lücke, durch die RM selbst geht.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 0.9, text: 'RM geht mit Ball Richtung Abwehr.', moves: { RM: [[10.6, 0.3]], KM: [[13.95, 2.0]] } },
      { dur: 0.8, text: 'Passtäuschung nach rechts: Die Abwehr verschiebt sich zu RR.', passfeint: { to: 'RR', at: 0.05 } },
      { dur: 0.9, text: 'Die Mitte ist offen – RM zieht durch die Lücke.', moves: { RM: [[11.6, 0.1], [12.4, -0.1]] } },
      { dur: 0.7, text: 'Abschluss mit Sprung in den Kreis.', shot: { at: 0.05 } },
    ],
  },
  {
    id: 'parallel', name: 'Parallelstoß', cat: 'ausloese', sys: '6:0', level: 2,
    desc: 'RL, RM und RR stoßen gleichzeitig in ihre Lücken. Wer nicht gedeckt wird, bekommt den Ball.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'Alle drei Rückraumspieler stoßen gleichzeitig in ihre Lücken.', moves: { RL: [[12.1, -3.9]], RM: [[11.6, 0.6]], RR: [[12.1, 3.7]], KM: [[13.95, 1.4]] } },
      { dur: 0.8, text: 'Der Mittelblock tritt gegen RM heraus – RL ist frei.', pass: { to: 'RL', at: 0.15 }, moves: { RL: [[12.9, -2.0]] } },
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
      { dur: 1.0, text: 'Zwei Kreisläufer stehen breit und binden je einen Innenverteidiger. Pass auf RR, der stößt.', pass: { to: 'RR', at: 0.05 }, moves: { RR: [[11.4, 5.0]], KM: [[13.95, -2.4]], KM2: [[13.95, 2.4]] } },
      { dur: 1.0, text: 'RR spielt zurück, RM stößt genau zwischen die beiden Kreisläufer.', pass: { to: 'RM', at: 0.15 }, moves: { RM: [[11.6, -0.2]], RR: [[10.6, 5.6]] } },
      { dur: 0.9, text: 'Der Innenverteidiger tritt heraus – Anspiel an den frei gewordenen Kreisläufer.', pass: { to: 'KM2', at: 0.2, bounce: true } },
      { dur: 0.6, text: 'Abschluss vom Kreis.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'freiwurf', name: 'Freiwurf nach Abpfiff', cat: 'sonder', sys: 'Mauer', fixedSys: true, level: 1,
    desc: 'Direkter Freiwurf von der 9-m-Linie nach dem Schlusspfiff. Die Abwehr stellt eine Mauer.',
    setup: { att: { LA: [11.2, -6.6], RL: [11.4, -2.8], RM: [10.9, 0.6], RR: [11.4, 4.2], RA: [11.4, 6.6], KM: [10.8, 2.3] }, ball: 'RM', offBall: false },
    steps: [
      { dur: 1.5, text: 'Alle Mitspieler stehen hinter der 9-m-Linie. RM stellt sich an den Ball – ein Fuß muss beim Wurf am Boden bleiben.', moves: { RM: [[10.7, 0.45]] } },
      { dur: 1.0, text: 'Standwurf über die Mauer – kein Absprung erlaubt (direkter Freiwurf nach Abpfiff).', shot: { at: 0.3, type: 'stand' } },
    ],
  },
  {
    id: 'siebenmeter', name: '7-m-Strafwurf', cat: 'sonder', sys: '6:0', fixedSys: true, level: 1,
    desc: 'Strafwurf von der 7-m-Linie. Die anderen Spieler stehen außerhalb der 9-m-Linie.',
    setup: { att: { LA: [10.6, -6.4], RL: [10.4, -3.4], RM: [13.0, 0.25], RR: [10.4, 3.4], RA: [10.6, 6.4], KM: [10.6, 1.2] }, ball: 'RM', offBall: false,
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
      { dur: 1.6, text: 'RM treibt den Ball nach vorn, RL und RR laufen breit mit.', moves: { RM: [[7, -0.2]], RL: [[6.5, -4.6]], RR: [[6.5, 4.4]], LA: [[15, -8.2], [17.8, -8.2]], RA: [[17.8, 8.2]], KM: [[6, 2.2], [11.5, 2.0]] } },
      { dur: 1.0, text: 'Pass auf RL, der Tempo aufnimmt – die Abwehr ist noch nicht sortiert.', pass: { to: 'RL', at: 0.05 }, moves: { RL: [[10.8, -3.6]], RM: [[9.4, 0]], RR: [[9.6, 4.4]], KM: [[13.9, 1.6]] } },
      { dur: 0.7, text: 'Sprungwurf aus dem Lauf.', moves: { RL: [[11.6, -3.2]] }, shot: { at: 0.1 } },
    ],
  },
];


// ---------------------------------------------------------------- Weitere Spielzüge
PLAYS.push(
  {
    id: 'kreuzen_aussen', name: 'Kreuzen Außen – Rückraum', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Kreuzen', 'Außen'],
    desc: 'RL zieht diagonal Richtung Außen, der Linksaußen kreuzt hinter ihm in den Rückraum und bekommt den Ball in die Lücke.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.5, text: 'Pass auf RL, der diagonal Richtung Außen zieht. LA startet hinter ihm nach innen.', pass: { to: 'RL', at: 0.05 }, moves: { RL: { path: [[12.0, -6.8]], delay: 0.2 }, LA: { path: [[15.8, -7.6], [11.6, -4.4]], delay: 0.12 }, KM: [[13.95, 1.2]] } },
      { dur: 0.9, text: 'Kreuzpass: RL legt den Ball kurz für LA ab und läuft weiter nach außen.', pass: { to: 'LA', at: 0.3 }, moves: { RL: [[15.2, -7.8]] } },
      { dur: 0.8, text: 'LA greift die Lücke zwischen Halb- und Innenverteidiger an und wirft.', moves: { LA: [[12.6, -2.3]] }, shot: { at: 0.55 } },
    ],
  },
  {
    id: 'einlaufen_rl', name: 'Rückraum läuft zum 2. Kreis ein', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Kreis', 'Einlaufen'],
    desc: 'RL läuft als zweiter Kreisläufer ein, LA rückt auf die Rückraumposition nach. Zwei Kreisläufer binden die Innenblocker.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.2, text: 'RL läuft zum Kreis ein, LA rückt in den Rückraum nach, KM weicht nach rechts aus.', moves: { RL: [[12.4, -4.0], [14.0, -2.0]], LA: [[14.6, -7.4], [11.2, -5.3]], KM: [[14.0, 2.7]] } },
      { dur: 1.0, text: 'Pass auf RR, der stößt und die rechte Abwehrseite bindet.', pass: { to: 'RR', at: 0.1 }, moves: { RR: [[11.9, 4.5]] } },
      { dur: 1.0, text: 'Rückpass auf RM, der in die Mitte stößt.', pass: { to: 'RM', at: 0.1 }, moves: { RM: [[11.4, 0.4]], RR: { path: [[10.8, 5.2]], delay: 0.4 } } },
      { dur: 0.9, text: 'Bodenpass auf den eingelaufenen RL am Kreis.', pass: { to: 'RL', at: 0.25, bounce: true } },
      { dur: 0.7, text: 'Abschluss vom Kreis.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'doppelpass_km', name: 'Doppelpass mit dem Kreis', cat: 'ausloese', sys: '6:0', level: 1, tags: ['Kreis', 'Doppelpass'],
    desc: 'RM spielt den Kreisläufer an und bekommt den Ball sofort zurück – die Abwehr ist auf den Kreis fixiert, RM ist frei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 0.9, text: 'RM geht an und spielt den Kreisläufer mit einem Bodenpass an.', moves: { RM: [[10.9, -0.6]], KM: { path: [[13.9, 2.5]], dur: 0.5 } }, pass: { to: 'KM', at: 0.45, bounce: true } },
      { dur: 0.9, text: 'Die Abwehr zieht zum Kreis – der KM spielt sofort zurück, RM läuft in den Ball.', pass: { to: 'RM', at: 0.25 }, moves: { RM: [[12.3, -1.2]] } },
      { dur: 0.7, text: 'RM wirft aus der Lücke.', shot: { at: 0.25 } },
    ],
  },
  {
    id: 'mittelsperre', name: 'Sperre in der Mitte', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Sperre', 'Kreis'],
    desc: 'RR stößt und zieht einen Innenverteidiger nach rechts, der Kreisläufer sperrt den anderen. RM bekommt den Rückpass und zieht durch die offene Mitte.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RR, der in die Lücke zwischen Innen- und Halbverteidiger stößt und beide bindet.', pass: { to: 'RR', at: 0.05 }, moves: { RR: { path: [[11.7, 3.4]], delay: 0.25 } } },
      { dur: 1.0, text: 'Der Kreisläufer sperrt den anderen Innenverteidiger von außen. Rückpass auf RM, der Anlauf nimmt.', screens: [{ by: 'KM', on: [13.8, -1.6], side: -1 }], pass: { to: 'RM', at: 0.2 }, moves: { RM: { path: [[10.6, 0]], delay: 0.3 }, RR: { path: [[10.6, 5.2]], delay: 0.4 } } },
      { dur: 0.9, text: 'RM zieht innen an der Sperre vorbei durch die offene Mitte.', moves: { RM: [[12.8, 0.1]] } },
      { dur: 0.7, text: 'Wurf aus der Mitte.', shot: { at: 0.05 } },
    ],
  },
  {
    id: 'rueckpass', name: 'Stoßen und Rückpass', cat: 'ausloese', sys: '6:0', level: 1, tags: ['Stoßen', 'Rückraum'],
    desc: 'RL stößt und bindet zwei Abwehrspieler. RM läuft hinter ihm nach und bekommt den Rückpass für einen Wurf aus dem Rückraum.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL, der zwischen Halb- und Innenverteidiger stößt.', pass: { to: 'RL', at: 0.05 }, moves: { RL: { path: [[12.0, -4.0]], delay: 0.2 } } },
      { dur: 1.0, text: 'RM läuft hinter RL nach, Rückpass in den Lauf.', moves: { RM: [[10.2, -2.0]], RL: { path: [[10.8, -5.0]], delay: 0.5 } }, pass: { to: 'RM', at: 0.4 } },
      { dur: 0.8, text: 'Sprungwurf aus dem Rückraum.', moves: { RM: [[10.9, -2.2]] }, shot: { at: 0.5 } },
    ],
  },
  {
    id: 'rueckraumwurf', name: 'Rückraumwurf über den Block', cat: 'ausloese', sys: '6:0', level: 1, tags: ['Wurf', 'Rückraum', 'Block'],
    desc: 'RR nimmt Anlauf und wirft aus 9–10 m im Sprung über den Block der Abwehr.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RR.', pass: { to: 'RR', at: 0.05 } },
      { dur: 1.0, text: 'Drei Schritte Anlauf, Absprung vor der 9-m-Linie – die Abwehr springt zum Block.', moves: { RR: [[10.4, 4.6]] }, shot: { at: 0.62, type: 'sprung' } },
    ],
  },
  {
    id: 'unterarmwurf', name: 'Unterarmwurf am Block vorbei', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Wurf', 'Rückraum', 'Block'],
    desc: 'RL täuscht den hohen Wurf an und wirft dann von unten seitlich am Block vorbei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL.', pass: { to: 'RL', at: 0.05 } },
      { dur: 1.0, text: 'Unterarmwurf: Der Ball kommt flach von der Seite – am hohen Block vorbei.', moves: { RL: [[10.6, -4.6]] }, shot: { at: 0.58, type: 'unterarm' } },
    ],
  },
  {
    id: 'aussensperre', name: 'Sperre für den Außen', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Sperre', 'Außen'],
    desc: 'Der Kreisläufer sperrt den Außenverteidiger. Der Linksaußen zieht mit Ball nach innen und zwingt den Halbverteidiger zum Aushelfen – dadurch wird RL frei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.2, text: 'Pass auf RL, der Kreisläufer läuft zum Außenverteidiger und sperrt ihn von innen.', pass: { to: 'RL', at: 0.05 }, screens: [{ by: 'KM', on: [17.4, -7.0], side: 1 }] },
      { dur: 1.0, text: 'RL spielt den Linksaußen an und stößt ohne Ball nach innen – der Halbverteidiger muss mit.', pass: { to: 'LA', at: 0.15 }, moves: { RL: { path: [[10.9, -3.9]], delay: 0.35 } } },
      { dur: 1.1, text: 'LA zieht vor der Sperre nach innen. Der Außenverteidiger hängt fest, also muss der Halbverteidiger aushelfen – Rückpass auf RL.', moves: { LA: [[16.4, -8.2], [14.4, -7.0]], RL: [[11.3, -3.6]] }, pass: { to: 'RL', at: 0.62 } },
      { dur: 0.9, text: 'RL stößt in die Lücke, die der Halbverteidiger verlassen hat, und wirft im Sprung.', moves: { RL: [[12.8, -2.6]] }, shot: { at: 0.6 } },
    ],
  },
  {
    id: 'durchbruch_rm', name: '1 gegen 1 durch die Mitte', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Täuschung', '1 gegen 1'],
    desc: 'RM täuscht nach rechts an und bricht links am Innenverteidiger vorbei durch.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 0.9, text: 'RM geht mit Tempo auf den Innenverteidiger zu.', moves: { RM: [[11.6, -0.9]], KM: [[13.95, 2.0]] } },
      { dur: 1.0, text: 'Körpertäuschung: Stemmschritt nach rechts, der Abwehrspieler geht mit – und mit einem explosiven Schritt links an ihm vorbei.', bodyfeint: { at: 0.02, side: 1 } },
      { dur: 0.7, text: 'Sprungwurf in den Kreis.', shot: { at: 0.02 } },
    ],
  },
  {
    id: 'ueberzieher', name: 'Überzieher (1 gegen 1)', cat: 'ausloese', sys: '6:0', level: 3, tags: ['Täuschung', '1 gegen 1'],
    desc: 'RL geht an den Halbverteidiger heran, täuscht nach außen an und zieht den Ball in der Wurfhand im Bogen über den Kopf des Gegners auf die andere Seite. Der Abwehrarm greift ins Leere.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL, der Tempo aufnimmt.', pass: { to: 'RL', at: 0.05 } },
      { dur: 0.7, text: 'RL geht eng an den Halbverteidiger heran.', moves: { RL: [[12.1, -4.5]] } },
      { dur: 1.0, text: 'Überzieher: Auftakt nach außen, dann führt RL den Ball hoch über den Gegner und setzt den Schritt innen an ihm vorbei.', bodyfeint: { at: 0.05, side: -1, kind: 'ueber' } },
      { dur: 0.7, text: 'Frei vor dem Tor: Sprungwurf in den Kreis.', shot: { at: 0.02 } },
    ],
  },
  {
    id: 'kempa_rr', name: 'Kempa Rückraum – Außen', cat: 'ausloese', sys: '6:0', level: 3, tags: ['Kempa', 'Außen'],
    desc: 'RR lupft den Ball über den Torraum, der Rechtsaußen springt erst ab, als der Ball schon in der Luft ist.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RR, der Richtung 9 m stößt.', pass: { to: 'RR', at: 0 }, moves: { RR: [[11.9, 4.4]] } },
      { dur: 1.5, text: 'RR lupft den Ball, RA läuft an und springt von außen in den Torraum.', pass: { to: 'RA', at: 0.05, lob: true, kempa: true }, moves: { RA: { path: [[18.9, 8.7], [18.0, 8.0], [16.95, 7.15]], delay: 0.22, dur: 0.6 } } },
    ],
  },
  {
    id: 'kreuzen_fake', name: 'Angetäuschtes Kreuzen', cat: 'ausloese', sys: '6:0', level: 3, tags: ['Kreuzen', 'Täuschung'],
    desc: 'RM und RL beginnen ein Kreuzen. RM täuscht den Pass an, die Abwehr übergibt – RM geht selbst durch.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'RM stößt schräg nach links, RL startet hinter ihm zur Mitte – alles sieht nach Kreuzen aus. Der Kreisläufer räumt die Mitte.', moves: { RM: [[10.4, -1.2], [11.0, -2.8]], RL: { path: [[9.7, -4.9]], delay: 0.2, dur: 0.6 }, KM: [[13.95, 2.7]] } },
      { dur: 0.9, text: 'Passtäuschung auf RL, der mit Abstand hinter RM durchläuft: Die Abwehr übergibt und geht mit RL zur Mitte.', passfeint: { to: 'RL', at: 0.05 }, moves: { RL: [[9.3, -2.6], [9.8, 0.8]] } },
      { dur: 0.9, text: 'RM behält den Ball und zieht selbst durch die Lücke zwischen Halb- und Innenverteidiger. RL sichert auf der freien Position hinten ab.', moves: { RM: [[12.8, -3.4]], RL: [[9.4, 0.6]] } },
      { dur: 0.7, text: 'Abschluss.', shot: { at: 0.05 } },
    ],
  },
  {
    id: 'bodenpass_km', name: 'Absetzen und Bodenpass', cat: 'ausloese', sys: '6:0', level: 1, tags: ['Kreis'],
    desc: 'RL stößt in die Lücke, der Kreisläufer setzt sich ab und bekommt einen Bodenpass am Abwehrspieler vorbei.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.0, text: 'Pass auf RL, der Richtung Mitte stößt. Der Kreisläufer setzt sich zur Ballseite ab.', pass: { to: 'RL', at: 0.05 }, moves: { RL: { path: [[11.6, -3.6]], delay: 0.2 }, KM: [[14.05, -1.7]] } },
      { dur: 0.8, text: 'Bodenpass am Abwehrspieler vorbei an den Kreis.', pass: { to: 'KM', at: 0.3, bounce: true } },
      { dur: 0.7, text: 'Abschluss vom Kreis.', shot: { at: 0.1 } },
    ],
  },
  {
    id: 'rm_kreis', name: 'RM läuft zum 2. Kreis ein', cat: 'ausloese', sys: '6:0', level: 2, tags: ['Kreis', 'Einlaufen'],
    desc: 'RM gibt den Ball ab und läuft als zweiter Kreisläufer ein. RR stößt und spielt ihn am Kreis an.',
    setup: { att: { ...B }, ball: 'RM' },
    steps: [
      { dur: 1.1, text: 'RM passt auf RL und läuft sofort zum Kreis ein. KM weicht nach rechts aus.', pass: { to: 'RL', at: 0.05 }, moves: { RM: { path: [[12.3, -0.4], [13.95, -0.9]], delay: 0.25 }, KM: [[14.0, 2.5]], RL: { path: [[10.4, -3.0]], delay: 0.3 } } },
      { dur: 1.0, text: 'RL spielt quer auf RR.', pass: { to: 'RR', at: 0.1 } },
      { dur: 1.0, text: 'RR stößt und spielt den eingelaufenen RM am Kreis an.', moves: { RR: [[12.0, 4.0]] }, pass: { to: 'RM', at: 0.55, bounce: true } },
      { dur: 0.7, text: 'Abschluss vom Kreis.', shot: { at: 0.1 } },
    ],
  },
);
// Tags der bisherigen Spielzüge
const TAGS = { kreuzen: ['Kreuzen'], sperre: ['Sperre', 'Kreis'], einlaufen: ['Einlaufen', 'Kreis', 'Außen'], stossen: ['Stoßen', 'Außen'], kempa: ['Kempa', 'Außen'], koerper: ['Täuschung', '1 gegen 1'], passtaeuschung: ['Täuschung'], parallel: ['Stoßen'], ueberzahl: ['Überzahl'], unterzahl: ['Unterzahl'], siebengegensechs: ['7 gegen 6', 'Kreis'], freiwurf: ['Freiwurf'], siebenmeter: ['7 m'], welle1: ['Gegenstoß', 'Konter'], welle2: ['Gegenstoß', 'Konter'] };
for (const p of PLAYS) if (!p.tags) p.tags = TAGS[p.id] || [];

// ---------------------------------------------------------------- Gespiegelte Varianten (andere Seite)
const SWAP = { LA: 'RA', RA: 'LA', RL: 'RR', RR: 'RL', HL: 'HR', HR: 'HL', IL: 'IR', IR: 'IL', AL: 'AR', AR: 'AL', VL: 'VR', VR: 'VL' };
const R = (id) => SWAP[id] && !['HL', 'HR', 'IL', 'IR', 'AL', 'AR', 'VL', 'VR'].includes(id) ? SWAP[id] : id;
const mz = (p) => [p[0], -p[1]];
function swapText(t) {
  if (!t) return t;
  return t.replace(/\b(LA|RA|RL|RR|HL|HR|IL|IR|AL|AR|VL|VR)\b|Linksaußen|Rechtsaußen|links|rechts|Links|Rechts|linken|rechten/g, (m) => SWAP[m] || ({ Linksaußen: 'Rechtsaußen', Rechtsaußen: 'Linksaußen', links: 'rechts', rechts: 'links', Links: 'Rechts', Rechts: 'Links', linken: 'rechten', rechten: 'linken' })[m] || m);
}
export function mirrorPlay(p) {
  const q = JSON.parse(JSON.stringify(p));
  q.id = p.id + '_m'; q.mirrorOf = p.id;
  q.name = swapText(p.name); if (q.name === p.name) q.name = p.name + ' (andere Seite)';
  q.desc = swapText(p.desc);
  q.setup.att = Object.fromEntries(Object.entries(p.setup.att).map(([k, v]) => [R(k), mz(v)]));
  if (q.setup.ball) q.setup.ball = R(p.setup.ball);
  if (q.setup.defPos) q.setup.defPos = p.setup.defPos.map(mz).reverse();
  q.steps = p.steps.map(s0 => {
    const s = JSON.parse(JSON.stringify(s0));
    s.text = swapText(s0.text);
    if (s0.moves) s.moves = Object.fromEntries(Object.entries(s0.moves).map(([k, m]) => [R(k), Array.isArray(m) ? m.map(mz) : { ...m, path: m.path.map(mz) }]));
    if (s0.pass) s.pass = [].concat(s0.pass).map(x => ({ ...x, to: R(x.to), from: x.from ? R(x.from) : undefined }));
    if (s0.screens) s.screens = s0.screens.map(x => ({ ...x, by: R(x.by), on: mz(x.on), side: x.side ? -x.side : x.side }));
    if (s0.shot?.by) s.shot.by = R(s0.shot.by);
    if (s0.kempa) s.kempa = { ...s0.kempa, by: R(s0.kempa.by) };
    if (s0.feint) s.feint = { ...s0.feint, side: -(s0.feint.side || 1) };
    if (s0.bodyfeint) s.bodyfeint = { ...s0.bodyfeint, side: -(s0.bodyfeint.side || 1) };
    if (s0.passfeint) s.passfeint = { ...s0.passfeint, to: R(s0.passfeint.to) };
    return s;
  });
  return q;
}
for (const p of PLAYS.filter(p => p.cat === 'ausloese' || p.cat === 'gegenstoss').slice()) PLAYS.push(mirrorPlay(p));

export const playById = (id) => PLAYS.find(p => p.id === id);
/** Suche über Name, Beschreibung, Stichworte */
export function searchPlays(q, tag) {
  const words = (q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return PLAYS.filter(p => {
    if (tag && tag !== 'Alle' && !(p.tags || []).includes(tag) && !(tag === 'Sonderlage' && p.cat === 'sonder') && !(tag === 'Gegenstoß' && p.cat === 'gegenstoss')) return false;
    const hay = (p.name + ' ' + p.desc + ' ' + (p.tags || []).join(' ') + ' ' + p.sys).toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
export const TAG_LIST = ['Alle', 'Kreuzen', 'Sperre', 'Kreis', 'Einlaufen', 'Außen', 'Stoßen', 'Täuschung', 'Kempa', 'Wurf', 'Sonderlage', 'Gegenstoß'];
