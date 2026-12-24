// Updates: neue Version suchen, alle Dateien frisch vom Server holen und neu laden.
// Eigene Spielzüge und Einstellungen liegen im localStorage und bleiben unberührt.
export const APP_VERSION = '1.2.0';
const parse = (txt) => ({ ver: /VERSION = '([^']+)'/.exec(txt)?.[1], files: JSON.parse(/FILES = (\[[\s\S]*?\]);/.exec(txt)?.[1] || '[]') });

/** Holt alles neu (am Browser-Cache vorbei) und lädt die Seite. report(text, fertig) zeigt den Stand an. */
export async function forceUpdate(report) {
  report('Suche nach Updates …');
  let info = null;
  try { const r = await fetch('sw.js?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) info = parse(await r.text()); } catch { /* offline */ }
  if (!info?.ver) { if (!navigator.onLine) { report('Keine Internetverbindung. Bitte später noch einmal versuchen.', true); return; } location.reload(); return; }
  const neu = !('caches' in window) || !(await caches.has(info.ver));
  // erst alles laden, dann den alten Stand löschen: bricht die Verbindung ab, läuft die bisherige Version weiter
  let n = 0; const bad = [];
  const load = async (f) => { try { const r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw 0; await r.arrayBuffer(); } catch { bad.push(f); } report(`${neu ? 'Neue Version' : 'Lade alles neu'}: ${++n} von ${info.files.length}`); };
  const q = info.files.slice(), run = async () => { while (q.length) await load(q.shift()); }; await Promise.all([run(), run(), run(), run()]);
  if (bad.length) { report('Nicht alles konnte geladen werden. Bitte Internetverbindung prüfen und noch einmal versuchen.', true); return; }
  if ('serviceWorker' in navigator) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('hbt-')) await caches.delete(k);
  try { sessionStorage.setItem('hbt.updated', neu ? 'neu' : 'gleich'); } catch { /* egal */ }
  location.replace(location.pathname + '?v=' + Date.now() + location.hash);
}

/** Beim Start: Service Worker anmelden, im Hintergrund nach Updates sehen, neue Version melden */
export function initUpdates(onReady, toast) {
  try { const u = sessionStorage.getItem('hbt.updated'); if (u) { sessionStorage.removeItem('hbt.updated'); setTimeout(() => toast(u === 'neu' ? `Neue Version ${APP_VERSION} geladen` : `Alles frisch geladen. Du hast die neueste Version (${APP_VERSION}).`, 3500), 600); } } catch { /* egal */ }
  if (new URLSearchParams(location.search).has('v')) history.replaceState(null, '', location.pathname + location.hash);
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const had = !!navigator.serviceWorker.controller; let told = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !told) { told = true; onReady(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
