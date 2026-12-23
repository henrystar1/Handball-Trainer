// Schiedsrichter-Szenen: Aufbau, richtige Entscheidung und Begründung
export const WHY = {
  weiter: 'Kein Regelverstoß – der Torwart hat gehalten, das Spiel läuft weiter. Nicht pfeifen!',
  tor: 'Der Ball war mit vollem Umfang hinter der Torlinie, ohne dass vorher etwas Regelwidriges passiert ist. Tor – danach Anwurf für die andere Mannschaft.',
  freiwurf: 'Der Abwehrspieler hat den Angreifer festgehalten bzw. geklammert. Das ist ein Foul – aber ohne klare Torchance, also Freiwurf für den Angriff.',
  '7m': 'Der Werfer war frei vor dem Tor und schon im Sprung. Der Abwehrspieler reißt ihn von hinten am Wurfarm zu Boden: klare Torchance regelwidrig verhindert – 7 m.',
  stuermer: 'Der Angreifer ist mit dem Ball in einen Abwehrspieler gelaufen, der schon richtig stand. Das ist ein Stürmerfoul – Freiwurf für die Abwehr.',
  schritte: 'Mit dem Ball in der Hand sind höchstens drei Schritte erlaubt. Der Spieler ist weitergelaufen, ohne zu prellen – Schrittfehler, Ball für die Abwehr.',
  fuss: 'Ein Feldspieler darf den Ball nicht mit Fuß oder Unterschenkel spielen. Der Pass ist am Fuß des Abwehrspielers abgeprallt – Freiwurf für den Angriff.',
  kreis: 'Der Angreifer hat mit dem Ball den Torraum betreten, ohne vorher abzuspringen. Das ist nicht erlaubt – Ball für die Abwehr.',
};
const DEF7 = 'Der Abwehrspieler steht im Torraum (blaue Fläche) und stoppt dort den freien Werfer. Abwehren im eigenen Torraum bei klarer Torchance – 7 m!';

// ------------------------------------------------------------------ Situationen
// Jede Situation gibt es meist für beide Seiten (s = 1: links aus Sicht des Angriffs, s = -1: gespiegelt).
const FLIP = { LA: 'RA', RA: 'LA', RL: 'RR', RR: 'RL', RM: 'RM', KM: 'KM' };
const BOTH = [1, -1];
const WHY_WING = 'Der Außen ist vor dem Torraum abgesprungen und hat den Ball vor der Landung geworfen. In den Kreis springen ist erlaubt – Tor!';
const WHY_BLOCK = 'Der Abwehrspieler hat den Wurf mit den Armen geblockt – erlaubt. Kein Pfiff, das Spiel läuft weiter.';
const WHY_KM7 = 'Der Kreisläufer hatte den Ball frei am Kreis und wurde von hinten festgehalten. Klare Torchance regelwidrig verhindert – 7 m!';
const WHY_KMSCHRITTE = 'Der Kreisläufer hat nach dem Fangen mehr als drei Schritte gemacht, ohne zu prellen – Schrittfehler.';
const WHY_KMKREIS = 'Der Kreisläufer ist nach dem Fangen mit dem Ball auf die Torraumlinie bzw. in den Torraum getreten, ohne abzuspringen – Ball für die Abwehr.';

const SCEN_DEF = [
  { id: 'schritte', truth: 'schritte', sides: BOTH, build(sim, t, R, P) {
    sim.pass(R('RL'), t); sim.add({ type: 'noDribble', by: R('RL'), t });
    sim.move(R('RL'), [P([10.2, -1.6]), P([9.6, 2.2])], t + 0.55, 1.6);
    sim.add({ type: 'event', kind: 'schritte', t: t + 1.5 }); sim.pass(R('RR'), t + 2.5); sim.add({ type: 'end', t: t + 4.2 }); } },
  { id: 'schritteKM', truth: 'schritte', why: WHY_KMSCHRITTE, sides: BOTH, build(sim, t, R, P) {
    sim.move('KM', [P([13.4, -2.2])], t, 0.8); sim.pass('KM', t + 0.7); sim.add({ type: 'noDribble', by: 'KM', t });
    sim.move('KM', [P([13.2, 0.2]), P([13.0, 2.4])], t + 1.5, 1.6);
    sim.add({ type: 'event', kind: 'schritte', t: t + 2.5 }); sim.add({ type: 'end', t: t + 4.6 }); } },
  { id: 'fuss', truth: 'fuss', sides: BOTH, build(sim, t, R) { sim.pass(R('RL'), t); sim.add({ type: 'pass', to: R('LA'), t: t + 1.0, foot: true }); } },
  { id: 'fussRM', truth: 'fuss', sides: BOTH, build(sim, t, R) { sim.add({ type: 'pass', to: R('RL'), t, foot: true }); } },
  { id: 'kreis', truth: 'kreis', sides: BOTH, build(sim, t, R, P) {
    sim.pass(R('RL'), t); sim.pass(R('LA'), t + 1.0); sim.add({ type: 'enterZone', by: R('LA'), to: P([16.4, -5.4]), t: t + 1.9, dur: 1.0 }); sim.shot(t + 3.1, { shotType: 'stand' }); } },
  { id: 'kreisKM', truth: 'kreis', why: WHY_KMKREIS, sides: BOTH, build(sim, t, R, P) {
    sim.move('KM', [P([13.6, -1.6])], t, 0.7); sim.pass('KM', t + 0.6);
    sim.add({ type: 'enterZone', by: 'KM', to: P([15.2, -1.2]), t: t + 1.5, dur: 0.8 }); sim.shot(t + 2.5, { shotType: 'stand' }); } },
  { id: 'kreisRL', truth: 'kreis', sides: BOTH, build(sim, t, R, P) {
    sim.pass(R('RL'), t); sim.move(R('RL'), [P([12.2, -2.6])], t + 0.6, 0.9);
    sim.add({ type: 'enterZone', by: R('RL'), to: P([14.6, -2.0]), t: t + 1.5, dur: 0.8 }); sim.shot(t + 2.5, { shotType: 'stand' }); } },
  { id: 'def7', truth: '7m', why: DEF7, sides: [1], build(sim, t) {
    sim.add({ type: 'free', by: 'RM', t }); sim.move('RM', [[11.4, 0.2]], t, 0.9); sim.move('RM', [[13.6, -0.5]], t + 0.9, 0.8);
    sim.add({ type: 'defZone', near: [13.8, -1.4], to: [14.7, -0.6], t: t + 0.85 }); sim.add({ type: 'foul', t: t + 1.75, force7m: true }); sim.add({ type: 'end', t: t + 5.6 }); } },
  { id: 'def7RL', truth: '7m', why: DEF7, sides: BOTH, build(sim, t, R, P) {
    sim.pass(R('RL'), t); sim.add({ type: 'free', by: R('RL'), t }); sim.move(R('RL'), [P([12.0, -3.0]), P([13.5, -2.3])], t + 0.6, 1.1);
    sim.add({ type: 'defZone', near: P([13.6, -3.2]), to: P([14.75, -2.0]), t: t + 1.1 }); sim.add({ type: 'foul', t: t + 1.95, force7m: true }); sim.add({ type: 'end', t: t + 5.8 }); } },
  { id: 'stuermer', truth: 'stuermer', sides: BOTH, build(sim, t, R, P) {
    sim.pass(R('RL'), t); sim.add({ type: 'charge', by: R('RL'), near: P([12.4, -3.4]), to: P([14.0, -3.2]), t: t + 0.9, dur: 1.0 }); sim.add({ type: 'end', t: t + 4.2 }); } },
  { id: 'stuermerRM', truth: 'stuermer', sides: [1], build(sim, t) {
    sim.add({ type: 'charge', by: 'RM', near: [12.3, 0.9], to: [14.0, 1.1], t: t + 0.3, dur: 1.1 }); sim.add({ type: 'end', t: t + 4.0 }); } },
  { id: 'foulFW', truth: 'freiwurf', sides: BOTH, build(sim, t, R, P) { sim.pass(R('RR'), t); sim.move(R('RR'), [P([11.6, 4.2])], t + 0.7, 0.8); sim.add({ type: 'foul', t: t + 1.4, forceFree: true }); } },
  { id: 'foulFWRM', truth: 'freiwurf', sides: [1], build(sim, t) { sim.move('RM', [[11.4, -0.6]], t + 0.2, 0.9); sim.add({ type: 'foul', t: t + 1.0, forceFree: true }); } },
  { id: 'foul7', truth: '7m', sides: BOTH, build(sim, t, R, P) { sim.pass(R('RL'), t); sim.move(R('RL'), [P([12.0, -3.2]), P([13.4, -2.2])], t + 0.6, 1.1); sim.add({ type: 'foul', t: t + 1.6, force7m: true }); } },
  { id: 'foul7KM', truth: '7m', why: WHY_KM7, sides: BOTH, build(sim, t, R, P) { sim.move('KM', [P([13.8, -1.2])], t, 0.7); sim.pass('KM', t + 0.6); sim.add({ type: 'foul', t: t + 1.5, force7m: true }); } },
  { id: 'tor', truth: 'tor', sides: BOTH, build(sim, t, R, P) { sim.pass(R('RR'), t); sim.move(R('RR'), [P([11.0, 4.0])], t + 0.6, 0.9); sim.shot(t + 1.4, { result: 'goal' }); } },
  { id: 'torAussen', truth: 'tor', why: WHY_WING, sides: BOTH, build(sim, t, R, P) { sim.pass(R('RL'), t); sim.pass(R('LA'), t + 1.0); sim.move(R('LA'), [P([17.6, -7.4]), P([16.6, -6.4])], t + 1.6, 0.8); sim.shot(t + 2.3, { result: 'goal' }); } },
  { id: 'torKM', truth: 'tor', sides: BOTH, build(sim, t, R, P) { sim.move('KM', [P([13.9, -1.0])], t, 0.7); sim.pass('KM', t + 0.6); sim.shot(t + 1.5, { result: 'goal' }); } },
  { id: 'gehalten', truth: 'weiter', sides: BOTH, build(sim, t, R, P) { sim.pass(R('RL'), t); sim.move(R('RL'), [P([10.8, -4.4])], t + 0.6, 0.9); sim.shot(t + 1.45, { result: 'save' }); } },
  { id: 'gehaltenAussen', truth: 'weiter', sides: BOTH, build(sim, t, R, P) { sim.pass(R('RR'), t); sim.pass(R('RA'), t + 1.0); sim.move(R('RA'), [P([17.6, 7.4]), P([16.6, 6.4])], t + 1.6, 0.8); sim.shot(t + 2.3, { result: 'save' }); } },
  { id: 'block', truth: 'weiter', why: WHY_BLOCK, sides: BOTH, build(sim, t, R, P) { sim.pass(R('RL'), t); sim.move(R('RL'), [P([11.4, -3.6])], t + 0.6, 0.8); sim.shot(t + 1.4, { result: 'block', shotType: 'sprung' }); } },
];
// alle Varianten (Situation × Seite)
export const SCEN = SCEN_DEF.flatMap(d => d.sides.map(s => ({ ...d, s, key: d.id + (s < 0 ? '-r' : ''),
  build: (sim, t) => d.build(sim, t, (r) => s > 0 ? r : FLIP[r], (p) => [p[0], p[1] * s]) })));
export const SCEN_COUNT = SCEN.length;

