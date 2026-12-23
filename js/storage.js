// Einstellungen + eigene Spielzüge im Gerätespeicher (localStorage), Teilen per Link
import { pickKits, KIT_COLORS, GK_COLORS, CLUBS, hueOf, hueDist, lineColorOf } from './config.js';

const K = { settings: 'hbt.settings', plays: 'hbt.plays', kits: 'hbt.kits', clubs: 'hbt.clubs' };
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const settings = Object.assign({
  quality: matchMedia('(pointer: coarse)').matches ? 'medium' : 'high',
  paths: true, defPaths: false, labels: true, roles: false, cam: 'tribune', speed: 1, home: 'random', away: 'random', slowShots: true, menuBg: true, sound: true, refView: 'feld', refLevel: 0,
}, read(K.settings, {}));
export function saveSettings() { write(K.settings, settings); }

// Trikots: pro Sitzung zufällig, aber gleichbleibend bis "neu würfeln"
// ---------------------------------------------------------------- Vereine
export function getClubs() {
  const saved = read(K.clubs, {});
  return CLUBS.map(c => { const o = { ...c, ...(saved[c.id] || {}) }; return clubKit(o); });
}
export function saveClub(id, patch) { const all = read(K.clubs, {}); all[id] = { ...(all[id] || {}), ...patch }; if (patch.shirt != null) all[id].placeholder = false; return write(K.clubs, all); }
function clubKit(c) { return { ...c, name: c.short, fullName: c.name, line: lineColorOf(c.shirt), h: hueOf(c.shirt), club: c.id }; }
/** Auswahl → Trikot: 'random', Vereins-ID oder Farbname */
function kitFor(sel) {
  if (!sel || sel === 'random') return null;
  const c = getClubs().find(x => x.id === sel); if (c) return c;
  return KIT_COLORS.find(k => k.name === sel) || null;
}
export function kitOptions() { return [['random', '🎲 Zufall'], ...getClubs().map(c => [c.id, '🏟 ' + c.fullName]), ...KIT_COLORS.map(k => [k.name, k.name])]; }

export function getKits() {
  const fixedA = kitFor(settings.home), fixedB = kitFor(settings.away);
  if (fixedA || fixedB) return withGK(fixedA || null, fixedB || null);
  let k = null; try { k = sessionStorage.getItem(K.kits); } catch {}
  if (k) { try { const o = JSON.parse(k); return { att: KIT_COLORS[o[0]], def: KIT_COLORS[o[1]], attGK: GK_COLORS[o[2]], defGK: GK_COLORS[o[3]] }; } catch {} }
  return newKits();
}
function withGK(a, b) {
  const base = pickKits();
  if (!a) a = KIT_COLORS.find(k => hueDist(k.h, b.h) > 80 && !(k.h < 0 && b.h < 0)) || base.att;
  if (!b) b = KIT_COLORS.find(k => k !== a && hueDist(k.h, a.h) > 80 && !(k.h < 0 && a.h < 0)) || base.def;
  if (a.shirt === b.shirt) b = KIT_COLORS.find(k => hueDist(k.h, a.h) > 80) || base.def;
  const gks = GK_COLORS.filter(g => hueDist(g.h, a.h) > 45 && hueDist(g.h, b.h) > 45);
  return { att: a, def: b, attGK: gks[0] || GK_COLORS[0], defGK: gks[1] || GK_COLORS[3] };
}
export function newKits() {
  if (kitFor(settings.home) || kitFor(settings.away)) return getKits();
  const kits = pickKits();
  try { sessionStorage.setItem(K.kits, JSON.stringify([KIT_COLORS.indexOf(kits.att), KIT_COLORS.indexOf(kits.def), GK_COLORS.indexOf(kits.attGK), GK_COLORS.indexOf(kits.defGK)])); } catch {}
  return kits;
}

// Eigene Spielzüge
export function listPlays() { return read(K.plays, []); }
export function getPlay(id) { return listPlays().find(p => p.id === id); }
export function savePlay(play) {
  const all = listPlays(); play.custom = true; play.updated = Date.now();
  const i = all.findIndex(p => p.id === play.id);
  if (i >= 0) all[i] = play; else all.unshift(play);
  return write(K.plays, all);
}
export function deletePlay(id) { write(K.plays, listPlays().filter(p => p.id !== id)); }
export function newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
export function storageInfo() {
  let bytes = 0; try { bytes = (localStorage.getItem(K.plays) || '').length * 2; } catch {}
  return { count: listPlays().length, kb: Math.round(bytes / 1024) };
}
export async function requestPersistence() { try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {} return false; }

// ---------------------------------------------------------------- Teilen
const b64u = (buf) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };

/** Spielzug → kompakter Text für die URL */
export async function encodePlay(play) {
  const clean = JSON.parse(JSON.stringify(play, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)));
  delete clean.updated;
  const json = JSON.stringify(clean);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const buf = await new Response(cs).arrayBuffer();
      return 'z' + b64u(buf);
    } catch {}
  }
  return 'j' + b64u(new TextEncoder().encode(json));
}
export async function decodePlay(code) {
  const kind = code[0], data = unb64u(code.slice(1));
  let json;
  if (kind === 'z') {
    const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    json = await new Response(ds).text();
  } else json = new TextDecoder().decode(data);
  const p = JSON.parse(json);
  if (!p || !Array.isArray(p.steps) || !p.setup) throw new Error('Ungültiger Spielzug');
  return p;
}
export async function shareLink(play) {
  const code = await encodePlay(play);
  const url = location.origin + location.pathname + '#p=' + code;
  return url;
}

export function exportAll() {
  const blob = new Blob([JSON.stringify({ app: 'handball-taktik', version: 1, plays: listPlays() }, null, 1)], { type: 'application/json' });
  return blob;
}
export function importAll(text) {
  const o = JSON.parse(text); const arr = Array.isArray(o) ? o : o.plays;
  if (!Array.isArray(arr)) throw new Error('Keine Spielzüge in der Datei');
  let n = 0; for (const p of arr) { if (p && p.steps && p.setup) { if (!p.id) p.id = newId(); savePlay(p); n++; } }
  return n;
}
