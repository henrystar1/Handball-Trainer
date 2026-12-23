// Zentrale Maße und Konstanten (alle Angaben in Metern, Sekunden)
// Koordinaten: x = Spielfeldlänge (-20 … +20), z = Breite (-10 … +10), y = oben.
// Die angreifende Mannschaft spielt immer auf das Tor bei x = +20.
// Blickrichtung des Angriffs = +x, links (aus Sicht des Angriffs) = -z, rechts = +z.

export const HALL = { L: 47, W: 25, H: 10.6, court: { L: 40, W: 20 } };

export const GOAL = { x: 20, w: 3, h: 2, d: 1.0, post: 0.08 };

export const LINE_COLOR = '#f6f6f2';

export const BALL_R = 0.093; // Größe 2 (Jugend 13-16)

export const SPEED = {
  jog: 3.2, run: 5.6, sprint: 7.2,        // Angreifer
  defShuffle: 3.6, defRun: 5.5,           // Abwehr
  defAccel: 14, attAccel: 9,
  pass: 13.5, shot: 22,                    // Ball
};

// Grafikstufen
export const QUALITY = {
  low:    { label: 'Niedrig', pr: 1,    shadow: 0,    aa: false, detail: 0, lights: false },
  medium: { label: 'Mittel',  pr: 1.5,  shadow: 1024, aa: true,  detail: 1, lights: true },
  high:   { label: 'Hoch',    pr: 2,    shadow: 2048, aa: true,  detail: 2, lights: true },
};

// Positionen der Angreifer (Grundaufstellung gegen das Tor bei x=+20)
export const ATT_ROLES = ['LA', 'RL', 'RM', 'RR', 'RA', 'KM'];
export const ROLE_NAMES = {
  LA: 'Linksaußen', RL: 'Rückraum links', RM: 'Rückraum Mitte', RR: 'Rückraum rechts', RA: 'Rechtsaußen', KM: 'Kreismitte',
  KM2: 'zweiter Kreis', TW: 'Torwart', SP: 'Feldspieler (7.)',
};
export const BASE_POS = {
  LA: [18.6, -8.4], RL: [10.6, -5.4], RM: [9.6, 0], RR: [10.6, 5.4], RA: [18.6, 8.4], KM: [13.75, 0.4],
};

// Trikotfarben (zufällig je Sitzung, Gegner immer klar unterscheidbar)
export const KIT_COLORS = [
  { name: 'Rot', shirt: 0xc8202b, shorts: 0x1a1a1f, trim: 0xffffff, line: '#ff4d58', h: 355 },
  { name: 'Blau', shirt: 0x1f4fb8, shorts: 0x13254f, trim: 0xffffff, line: '#4d8bff', h: 222 },
  { name: 'Grün', shirt: 0x178a46, shorts: 0x0f2a19, trim: 0xffffff, line: '#3ddc7c', h: 145 },
  { name: 'Gelb', shirt: 0xf2c418, shorts: 0x1b1b1b, trim: 0x1b1b1b, line: '#ffd83a', h: 48 },
  { name: 'Orange', shirt: 0xee6a12, shorts: 0x2a1a10, trim: 0xffffff, line: '#ff8a3a', h: 25 },
  { name: 'Weiß', shirt: 0xf2f2f2, shorts: 0x22324f, trim: 0x22324f, line: '#ffffff', h: -1 },
  { name: 'Schwarz', shirt: 0x1c1d22, shorts: 0x1c1d22, trim: 0xe0b22a, line: '#b8bcc8', h: -2 },
  { name: 'Lila', shirt: 0x6a2fb0, shorts: 0x221338, trim: 0xffffff, line: '#a66bff', h: 270 },
  { name: 'Türkis', shirt: 0x0f9aa6, shorts: 0x0c2a33, trim: 0xffffff, line: '#3fe0ec', h: 185 },
];
// Vereine (Farben in den Einstellungen anpassbar, eigenes Logo ladbar)
export const CLUBS = [
  { id: 'hcme', name: 'HC Metter-Enz', short: 'HCME', shirt: 0xc8202b, shorts: 0x1a1a1f, trim: 0xffffff, line: '#ff4d58', placeholder: true },
  { id: 'sgbbm', name: 'SG BBM Bietigheim', short: 'SG BBM', shirt: 0x1b2a5c, shorts: 0x1b2a5c, trim: 0xffffff, line: '#5b8cff' },
];
/** Farbton (0–360) eines Farbwerts, -1 für sehr helle/dunkle/graue Farben */
export function hueOf(hex) {
  const r = (hex >> 16 & 255) / 255, g = (hex >> 8 & 255) / 255, b = (hex & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.18) return mx > 0.7 ? -1 : -2;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
export function lineColorOf(hex) {
  const c = [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
  const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  const k = l < 90 ? 1.9 : 1.15;
  return '#' + c.map(v => Math.min(255, Math.round(v * k + (l < 40 ? 60 : 0))).toString(16).padStart(2, '0')).join('');
}
export const REF_KITS = [
  { name: 'Schiri', shirt: 0x2b2f36, shorts: 0x15171b, trim: 0xf5d90a, line: '#d8dde6', h: -5 },
  { name: 'Schiri', shirt: 0x14b8a6, shorts: 0x15171b, trim: 0x15171b, line: '#5eead4', h: 172 },
];
export const GK_COLORS = [
  { name: 'Neongrün', shirt: 0x9be22b, shorts: 0x1b1b1b, trim: 0x1b1b1b, line: '#b6ff4a', h: 85 },
  { name: 'Pink', shirt: 0xe23b9a, shorts: 0x1b1b1b, trim: 0xffffff, line: '#ff6ac0', h: 320 },
  { name: 'Neongelb', shirt: 0xe8f02a, shorts: 0x1b1b1b, trim: 0x1b1b1b, line: '#f4ff5a', h: 62 },
  { name: 'Grau', shirt: 0x5b6470, shorts: 0x22252b, trim: 0xffffff, line: '#c9d0da', h: -3 },
];

function hueDist(a, b) {
  if (a < 0 || b < 0) return a === b ? 0 : 180;
  const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d);
}

/** Wählt zufällig zwei gut unterscheidbare Trikots + zwei Torwarttrikots */
export { hueDist };
export function pickKits(rand = Math.random) {
  const att = KIT_COLORS[Math.floor(rand() * KIT_COLORS.length)];
  const options = KIT_COLORS.filter(k => k !== att && hueDist(k.h, att.h) > 70 && !(att.h <= -1 && k.h <= -1 && Math.abs(att.h - k.h) < 1));
  const def = options[Math.floor(rand() * options.length)];
  const gks = GK_COLORS.filter(g => hueDist(g.h, att.h) > 45 && hueDist(g.h, def.h) > 45);
  const gA = gks[Math.floor(rand() * gks.length)] || GK_COLORS[0];
  const gD = gks.filter(g => g !== gA)[0] || GK_COLORS[3];
  return { att, def, attGK: gA, defGK: gD };
}

// ----------------------------------------------------------------------------- Geometrie-Helfer
/** Abstand eines Punktes (x,z) zur Torlinie zwischen den Pfosten (= Maß der 6-m-/9-m-Linie) */
export function goalDist(x, z, gx = GOAL.x) {
  const dz = Math.max(0, Math.abs(z) - GOAL.w / 2);
  const dx = (gx - x) * Math.sign(gx);
  return Math.hypot(Math.max(0, dx), dz) + (dx < 0 ? -dx : 0) * 0;
}

/** Punkt mit seitlicher Lage z, der den Abstand d zur Torlinie hat (vor dem Tor bei +20) */
export function pointAtDist(z, d) {
  const az = Math.abs(z), s = Math.sign(z) || 1;
  if (az <= GOAL.w / 2) return [GOAL.x - d, z];
  const dz = az - GOAL.w / 2;
  if (dz >= d - 0.05) return [GOAL.x - 0.3, s * (GOAL.w / 2 + d - 0.05)];
  return [GOAL.x - Math.sqrt(d * d - dz * dz), z];
}

/** Schiebt einen Punkt aus dem Torraum heraus (Mindestabstand d zur Torlinie) */
export function keepOutOfZone(p, d = 6.05) {
  const [x, z] = p;
  if (goalDist(x, z) >= d) return p;
  const az = Math.abs(z), s = Math.sign(z) || 1;
  if (az <= GOAL.w / 2) return [GOAL.x - d, z];
  const cx = GOAL.x, cz = s * GOAL.w / 2;
  let vx = x - cx, vz = z - cz; const L = Math.hypot(vx, vz) || 1;
  return [cx + vx / L * d, cz + vz / L * d];
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
