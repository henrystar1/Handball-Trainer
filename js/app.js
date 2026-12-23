// Haupt-App: Navigation, 3D-Bühne, Spielzug-Viewer, Dialoge, Einstellungen
import { Stage } from './stage.js';
import { compilePlay } from './sim.js';
import { PLAYS, CATEGORIES, playById, searchPlays, TAG_LIST } from './plays.js';
import { SYSTEMS, SYSTEM_ORDER } from './defense.js';
import { VIEWS } from './camera.js';
import { QUALITY, ROLE_NAMES } from './config.js';
import { loadFigure } from './human.js';
import { unlockSound, cheerSound } from './ton.js';
import { APP_VERSION, forceUpdate, initUpdates } from './update.js';
import * as store from './storage.js';

export const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ============================================================================ App-Grundgerüst
export const app = {
  stage: null, kits: store.getKits(), settings: store.settings, mode: null, screen: 'home', stack: [],
  sys: null, // vom Nutzer gewähltes Abwehrsystem (Sitzung)
};
window.__app = app;

export function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('on'), ms);
}
app.toast = toast;

// ---------------------------------------------------------------- Dialog (Sheet)
export function openSheet(title, html, onClick) {
  $('sheet-title').textContent = title; $('sheet-body').innerHTML = html;
  $('sheet').hidden = false; $('sheet-bg').hidden = false;
  $('sheet-body').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b && onClick) onClick(b.dataset.v, b, e); };
  return $('sheet-body');
}
export function closeSheet() { $('sheet').hidden = true; $('sheet-bg').hidden = true; $('sheet-body').onclick = null; app.onSheetClose?.(); app.onSheetClose = null; }
$('sheet-close').onclick = closeSheet; $('sheet-bg').onclick = closeSheet;
app.openSheet = openSheet; app.closeSheet = closeSheet;

// ---------------------------------------------------------------- Navigation
const SCREENS = ['home', 'library', 'mine', 'stage-ui', 'editor', 'settings', 'help'];
export function show(id, push = true) {
  if (push && app.screen && app.screen !== id) app.stack.push(app.screen);
  for (const s of SCREENS) $(s).classList.toggle('on', s === id);
  app.screen = id; for (const b of document.querySelectorAll('[data-tabgo]')) b.classList.toggle('on', b.dataset.tabgo === id);
  $('view').style.visibility = id === 'stage-ui' || (id === 'home' && app.bg) ? 'visible' : 'hidden';
  if (id === 'home') bgStart(); else if (id !== 'stage-ui') bgStop();
  if (id !== 'stage-ui' && app.mode) { app.mode.close?.(); app.mode = null; }
  if (id === 'home') renderHome();
  if (id === 'mine') renderMine();
  if (id === 'settings') renderSettings();
  if (id === 'editor') app.onShowEditor?.();
}
app.show = show;
export function back() {
  const prev = app.stack.pop() || 'home';
  show(prev, false);
}
app.back = back;
document.addEventListener('click', (e) => {
  const tb = e.target.closest('[data-tabgo]'); if (tb) { if (tb.dataset.tabgo !== app.screen) { if (tb.dataset.tabgo === 'library') renderLibrary(); show(tb.dataset.tabgo, false); } return; }
  const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
  if (e.target.closest('[data-back]')) back();
});
async function go(where) {
  if (where === 'editor-new') { const { openEditor } = await import('./editor.js'); openEditor(null); return; }
  if (where === 'trainer') { await ensureStage(); const { Trainer } = await import('./trainer.js'); startMode(new Trainer(app)); return; }
  if (where === 'decision') { await ensureStage(); const { Decision } = await import('./decision.js'); startMode(new Decision(app)); return; }
  if (where === 'defdecision') { await ensureStage(); const { DefDecision } = await import('./defdecision.js'); startMode(new DefDecision(app)); return; }
  if (['referee', 'rulequiz', 'ref-field', 'ref-stand'].includes(where)) { await ensureStage(); const { Referee } = await import('./referee.js'); startMode(new Referee(app, { view: where === 'ref-field' ? 'feld' : where === 'referee' ? undefined : 'tribuene' })); return; }
  if (where === 'game') { await ensureStage(); const { Game } = await import('./game.js'); startMode(new Game(app)); return; }
  if (where === 'quiz') { await ensureStage(); const { Quiz } = await import('./quiz.js'); startMode(new Quiz(app)); return; }
  if (where === 'library') renderLibrary();
  show(where);
}
app.go = go;

// ---------------------------------------------------------------- 3D-Bühne
let lastT = 0;
let stageP = null;
export function ensureStage(quiet) { if (app.stage) return Promise.resolve(app.stage); if (!quiet) $('loading').classList.add('on'); return stageP = stageP || buildStage(); }
async function buildStage() {
  try { await loadFigure(); } catch (e) { stageP = null; $('loading').classList.remove('on'); toast('Die Spielerfiguren konnten nicht geladen werden. Bitte Internetverbindung prüfen und neu laden.', 6000); throw e; }
  await new Promise(r => setTimeout(r, 30));
  app.stage = new Stage($('view'), app.settings.quality);
  app.stage.setLabels(app.settings.labels);
  addEventListener('resize', () => app.stage.resize());
  app.stage.rig.onTap = (x, y) => app.mode?.onTap?.(x, y);
  app.stage.rig.onUserMove = () => { $('cam-btn').textContent = '✋'; };
  $('loading').classList.remove('on');
  requestAnimationFrame(loop);
  return app.stage;
}
app.ensureStage = ensureStage;
// Legende und Joystick immer über der sichtbaren unteren Leiste platzieren
let layoutT = 0, loopT = 0;
function layoutOverlays() {
  let top = innerHeight;
  for (const id of ['player-bar', 'trainer-bar']) { const el = $(id); if (el && !el.hidden && el.offsetParent) top = Math.min(top, el.getBoundingClientRect().top); }
  const gap = innerHeight - top + 12;
  $('role-legend').style.bottom = gap + 'px';
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016); lastT = now;
  if (app.screen === 'home' && app.bg && !app.exporting) { bgUpdate(dt); return; }
  if (app.screen !== 'stage-ui' || !app.mode || app.exporting) return;
  if ((layoutT -= dt) < 0) { layoutT = 0.4; layoutOverlays(); }
  app.mode.update(dt);
  app.stage.render(dt); app.stage.adapt(now - loopT); loopT = now;
}
// ---------------------------------------------------------------- Menü-Hintergrund
function bgStart() {
  if (!app.settings.menuBg || app.settings.quality === 'low' || app.bgStarting) return;
  app.bgStarting = true;
  setTimeout(async () => {
    await ensureStage(true);
    app.bgStarting = false;
    if (app.screen !== 'home') return;
    const pool = PLAYS.filter(p => p.cat !== 'sonder');
    const play = pool[Math.floor(Math.random() * pool.length)];
    const sim = compilePlay(play, ['6:0', '5:1', '3:2:1', '4:2'][Math.floor(Math.random() * 4)]);
    app.bg = { tl: sim.tl, t: 0, az: -0.9 + Math.random() * 0.6 };
    const st = app.stage; st.setTimeline(sim.tl, app.kits, {}); st.overlay.setVisible(false); st.setLabels(false);
    st.rig.setMode('free'); Object.assign(st.rig.orbit, { az: app.bg.az, el: 0.32, r: 17 }); st.rig.orbit.target.set(13.5, 0.6, 0);
    $('view').style.visibility = 'visible'; document.body.classList.add('bg3d');
  }, 250);
}
function bgUpdate(dt) {
  const b = app.bg, st = app.stage;
  b.t += dt * 0.85; if (b.t > b.tl.duration + 0.5) { app.bg = null; bgStart(); return; }
  b.az += dt * 0.05; st.rig.orbit.az = b.az;
  st.update(Math.min(b.t, b.tl.duration)); st.render(dt);
}
function bgStop() { if (app.bg) { app.bg = null; app.stage?.setLabels(app.settings.labels); } document.body.classList.remove('bg3d'); }

export function startMode(m) {
  bgStop();
  if (app.mode && app.mode !== m) app.mode.close?.();
  app.mode = m;
  // Standard-Oberfläche
  $('player-bar').hidden = true; $('trainer-bar').hidden = true; $('question').hidden = true; $('ref-ui').hidden = true; $('cam-btn').hidden = false; $('coach').classList.remove('hide'); $('score').hidden = true;
  $('sys-btn').hidden = false; $('more-btn').hidden = false; $('stage-sub').textContent = ''; clearSysRow();
  show('stage-ui');
  m.open();
  syncToggles();
  $('cam-btn').textContent = '🎥';
}
app.startMode = startMode;
$('stage-back').onclick = () => back();

// Umschalter rechts
function syncToggles() {
  const s = app.settings, st = app.stage; if (!st) return;
  if (app.mode?.ownView) return;
  const paths = s.paths && !app.mode?.noPaths;
  $('paths-btn').classList.toggle('on', paths); st.overlay.setVisible(paths);
  $('labels-btn').classList.toggle('on', s.labels); st.setLabels(s.labels);
  $('roles-btn').classList.toggle('on', s.roles); st.showRoles = s.roles; $('role-legend').hidden = !s.roles;
}
app.syncToggles = syncToggles;
$('paths-btn').onclick = () => { if (app.mode?.noPaths) { app.mode.noPaths = false; app.settings.paths = true; } else app.settings.paths = !app.settings.paths; store.saveSettings(); syncToggles(); toast(app.settings.paths ? 'Laufwege an' : 'Laufwege aus', 1200); };
$('labels-btn').onclick = () => { app.settings.labels = !app.settings.labels; store.saveSettings(); syncToggles(); };
$('roles-btn').onclick = () => { app.settings.roles = !app.settings.roles; store.saveSettings(); syncToggles(); toast(app.settings.roles ? 'Aufgaben der Abwehr werden farbig markiert' : 'Markierung aus', 1600); };

// Kamera-Auswahl
$('cam-btn').onclick = () => openCameraSheet();
export function openCameraSheet(onPick) {
  const st = app.stage; const tl = st.tl;
  const cur = st.rig.mode;
  let html = '<div class="list">' + VIEWS.map(v => `<button class="li ${v.id === cur ? 'on' : ''}" data-v="${v.id}"><span class="ic">${v.icon}</span><span>${v.name}</span></button>`).join('') + '</div>';
  openSheet('Perspektive', html, (v) => {
    if (v === 'player' || v === 'eyes') {
      const ents = tl.ents.map((e, i) => ({ e, i })).filter(x => !(x.e.gk && x.e.team === 'D'));
      const att = ents.filter(x => x.e.team === 'A'), def = ents.filter(x => x.e.team === 'D');
      const btn = (x) => `<button class="li ${st.rig.playerIdx === x.i && cur === v ? 'on' : ''}" data-v="${x.i}">${esc(x.e.label)}</button>`;
      openSheet(v === 'eyes' ? 'Mit wessen Augen?' : 'Hinter welchem Spieler?', `<p class="dlabel">Angriff</p><div class="grid2">${att.map(btn).join('')}</div><p class="dlabel">Abwehr</p><div class="grid2">${def.map(btn).join('')}</div>`, (i) => {
        st.rig.setMode(v, +i); st.rig.snap = true; closeSheet(); $('cam-btn').textContent = v === 'eyes' ? '👁' : '👤'; onPick?.(v, +i);
      });
      return;
    }
    st.rig.setMode(v); if (v !== 'free') st.rig.snap = false; closeSheet();
    $('cam-btn').textContent = VIEWS.find(x => x.id === v)?.icon || '🎥'; onPick?.(v);
    if (v === 'free') toast('Ziehen zum Drehen, zwei Finger zum Zoomen', 2000);
  });
}
app.openCameraSheet = openCameraSheet;

// Abwehrsystem-Auswahl
$('sys-btn').onclick = () => app.mode?.chooseSystem ? app.mode.chooseSystem() : null;
export function systemSheet(current, onPick, opts = {}) {
  const list = SYSTEM_ORDER.filter(k => !SYSTEMS[k].hidden && (opts.allow5 || k !== '5:0'));
  openSheet('Abwehrsystem', '<div class="list">' + list.map(k => `<button class="li ${k === current ? 'on' : ''}" data-v="${k}"><span class="ic">🛡️</span><span><b>${SYSTEMS[k].name}</b><small>${SYSTEMS[k].desc}</small></span></button>`).join('') + '</div>', (v) => { closeSheet(); onPick(v); });
}
app.systemSheet = systemSheet;
export function setSysLabel(sys) { $('sys-btn').textContent = '🛡 Abwehr ' + (SYSTEMS[sys]?.name || sys).replace(' (Unterzahl)', '').replace(' (Freiwurf)', '') + ' ▾'; }
/** Abwehr-Leiste in der Bedienleiste: alle Systeme als Knöpfe, ein Tipp wechselt */
export function sysRow(current, onPick, opts = {}) {
  const list = SYSTEM_ORDER.filter(k => !SYSTEMS[k].hidden && (opts.allow5 || k !== '5:0'));
  const html = opts.fixed
    ? `<span class="lbl">🛡 Abwehr</span><span class="fixed">${esc(SYSTEMS[current]?.name || current)} – bei diesem Spielzug fest vorgegeben</span>`
    : `<span class="lbl">🛡 Abwehr</span>` + list.map(k => `<button data-sys="${k}" class="${k === current ? 'on' : ''}" title="${esc(SYSTEMS[k].desc)}">${k === 'Mann' ? 'Mann' : SYSTEMS[k].name.replace(' (Unterzahl)', '')}</button>`).join('');
  document.querySelectorAll('[data-sysrow]').forEach(el => {
    el.innerHTML = html;
    el.onclick = (e) => { const b = e.target.closest('[data-sys]'); if (!b || b.classList.contains('on')) return; onPick(b.dataset.sys); };
  });
}
export function clearSysRow() { document.querySelectorAll('[data-sysrow]').forEach(el => { el.innerHTML = ''; el.onclick = null; }); }
app.sysRow = sysRow;
app.setSysLabel = setSysLabel;

export function setCoach(step, text) {
  $('coach-step').textContent = step || ''; $('coach-text').textContent = text || '';
  $('coach').classList.toggle('hide', !step && !text);
}
app.setCoach = setCoach;

// ============================================================================ Viewer
export class Viewer {
  constructor(play, opts = {}) { this.play = play; this.opts = opts; this.t = 0; this.playing = false; this.speed = app.settings.speed || 1; }
  open() {
    const p = this.play;
    $('player-bar').hidden = false;
    $('stage-title').textContent = p.name; $('stage-sub').textContent = p.desc || '';
    this.sys = p.fixedSys ? p.sys : (app.sys && !p.custom ? app.sys : (p.sys || '6:0'));
    this.build();
    app.stage.rig.setMode(this.opts.cam || app.settings.cam); app.stage.rig.snap = true;
    $('pb-speed').textContent = this.speed + '×';
    this.playing = false; this.t = 0; this.wait = 0.6; this.autoplay = true;
    this.bind();
  }
  build() {
    const sim = compilePlay(this.play, this.sys);
    this.tl = sim.tl; this.result = sim.result;
    app.stage.setTimeline(this.tl, app.kits, { defPaths: app.settings.defPaths });
    syncToggles();
    setSysLabel(this.sys);
    sysRow(this.sys, (v) => this.setSystem(v), { fixed: this.play.fixedSys });
    // Schrittmarken
    const ticks = $('pb-ticks'); ticks.innerHTML = '';
    for (const m of this.tl.markers) if (m.i > 0 && m.t < this.tl.duration) { const i = document.createElement('i'); i.style.left = (m.t / this.tl.duration * 100) + '%'; ticks.appendChild(i); }
    this.dur = this.tl.duration;
    this.lastMarker = -1;
  }
  bind() {
    $('pb-play').onclick = () => this.toggle();
    $('pb-prev').onclick = () => this.stepJump(-1);
    $('pb-next').onclick = () => this.stepJump(1);
    $('pb-speed').onclick = () => { const s = [1, 0.5, 0.25]; this.speed = s[(s.indexOf(this.speed) + 1) % s.length]; $('pb-speed').textContent = this.speed + '×'; app.settings.speed = this.speed; store.saveSettings(); };
    const r = $('pb-time');
    r.oninput = () => { this.playing = false; this.autoplay = false; this.t = r.value / 1000 * this.dur; this.syncPlay(); };
    $('more-btn').onclick = () => this.more();
    this.key = (e) => {
      if (e.target.tagName === 'INPUT' || app.screen !== 'stage-ui') return;
      if (e.code === 'Space') { e.preventDefault(); this.toggle(); }
      if (e.code === 'ArrowRight') this.stepJump(1);
      if (e.code === 'ArrowLeft') this.stepJump(-1);
    };
    addEventListener('keydown', this.key);
  }
  close() { removeEventListener('keydown', this.key); }
  chooseSystem() {
    if (this.play.fixedSys) { toast('Bei diesem Spielzug ist die Abwehr vorgegeben.'); return; }
    systemSheet(this.sys, (v) => this.setSystem(v));
  }
  setSystem(v) { this.sys = v; if (!this.play.custom) app.sys = v; const keep = this.t; this.build(); this.t = Math.min(keep, this.dur); toast('Abwehr: ' + SYSTEMS[v].name, 1400); }
  toggle() { if (this.t >= this.dur - 0.01) this.t = 0; this.playing = !this.playing; this.autoplay = false; this.syncPlay(); }
  syncPlay() { $('pb-play').textContent = this.playing ? '❚❚' : (this.t >= this.dur - 0.01 ? '↺' : '▶'); }
  stepJump(d) {
    const ms = this.tl.markers;
    let idx = ms.findIndex(m => m.t > this.t + 0.05) - 1; if (idx < -1) idx = ms.length - 1;
    if (idx < 0) idx = ms.length - 1;
    let target = d > 0 ? ms[Math.min(ms.length - 1, idx + 1)] : (this.t - ms[idx].t > 0.4 ? ms[idx] : ms[Math.max(0, idx - 1)]);
    this.t = Math.min(target.t, this.dur); this.playing = d > 0; this.autoplay = false; this.syncPlay();
  }
  update(dt) {
    if (this.autoplay) { this.wait -= dt; if (this.wait <= 0) { this.autoplay = false; this.playing = true; this.syncPlay(); } }
    if (this.playing) {
      let sp = this.speed;
      if (app.settings.slowShots) for (const s of this.tl.shots) { const a = s.t0 - 0.35, b = s.t1 + 0.15; if (this.t > a - 0.3 && this.t < b + 0.3) { const w = Math.min(1, (this.t - (a - 0.3)) / 0.3, ((b + 0.3) - this.t) / 0.3); sp *= 1 - 0.62 * Math.max(0, w); } }
      this.t += dt * sp;
      if (this.t >= this.dur) { this.t = this.dur; this.playing = false; this.syncPlay(); }
    }
    app.stage.update(this.t);
    if (!this._drag) $('pb-time').value = Math.round(this.t / this.dur * 1000);
    // Coaching-Text
    const ms = this.tl.markers; let k = 0;
    for (let i = 0; i < ms.length; i++) if (ms[i].t <= this.t + 1e-3) k = i;
    if (k !== this.lastMarker) {
      this.lastMarker = k; const m = ms[k];
      const total = this.play.steps.length;
      const label = m.i === 0 ? 'Aufstellung' : m.i > total ? (this.result === 'goal' ? 'Ergebnis' : 'Ergebnis') : `Schritt ${m.i} von ${total}`;
      setCoach(label, m.text);
    }
  }
  more() {
    const custom = !!this.play.custom;
    openSheet('Mehr', `<div class="list">
      <button class="li" data-v="video"><span class="ic">🎬</span><span>Video erstellen (MP4)<small>Perspektive und Auflösung wählen</small></span></button>
      <button class="li" data-v="share"><span class="ic">🔗</span><span>Spielzug teilen<small>Link verschicken – öffnet sich direkt in der App</small></span></button>
      <button class="li" data-v="png"><span class="ic">🖼️</span><span>Standbild speichern</span></button>
      <button class="li" data-v="edit"><span class="ic">✏️</span><span>${custom ? 'Im Editor bearbeiten' : 'Als Vorlage im Editor öffnen'}</span></button>
      ${custom ? '' : '<button class="li" data-v="save"><span class="ic">💾</span><span>In „Meine Spielzüge“ kopieren</span></button>'}
    </div>`, async (v) => {
      closeSheet();
      if (v === 'video') { const { openVideoDialog } = await import('./video.js'); openVideoDialog(app, this); }
      if (v === 'share') sharePlay(this.play);
      if (v === 'png') snapshot(this.play.name);
      if (v === 'edit') { const { openEditor } = await import('./editor.js'); openEditor(custom ? this.play : asCustom(this.play)); }
      if (v === 'save') { const c = asCustom(this.play); store.savePlay(c); toast('Gespeichert in „Meine Spielzüge“'); }
    });
  }
}
function asCustom(p) { const c = JSON.parse(JSON.stringify(p)); c.id = store.newId(); c.custom = true; c.name = p.name + ' (Kopie)'; delete c.fixedSys; return c; }

export function openPlay(play, opts) { ensureStage().then(() => startMode(new Viewer(play, opts))); }
app.openPlay = openPlay;

export async function sharePlay(play) {
  const url = await store.shareLink(play.custom ? play : { ...play, custom: true });
  const text = `Handball-Spielzug „${play.name}“`;
  if (navigator.share) { try { await navigator.share({ title: text, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Link kopiert – jetzt z. B. in WhatsApp einfügen'); }
  catch { openSheet('Link zum Teilen', `<p class="note">Diesen Link kopieren und verschicken:</p><textarea style="width:100%;height:120px" readonly>${esc(url)}</textarea>`); }
}
app.sharePlay = sharePlay;

function snapshot(name) {
  const st = app.stage; st.render(0, true);
  st.renderer.domElement.toBlob(async (b) => {
    const file = new File([b], (name || 'Spielzug').replace(/[^\wäöüÄÖÜß -]/g, '') + '.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch {} }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

// ============================================================================ Listen
function playCard(p, actions = '') {
  const sysTag = p.fixedSys ? (SYSTEMS[p.sys]?.name || p.sys) : 'gegen ' + (SYSTEMS[p.sys]?.name || p.sys || '6:0');
  const lvl = p.level ? '●'.repeat(p.level) + '○'.repeat(3 - p.level) : '';
  return `<div class="card" data-play="${esc(p.id)}" role="button" tabindex="0">
    <div style="flex:1;min-width:0"><b>${esc(p.name)}</b><p>${esc(p.desc || (p.steps.length + ' Schritte'))}</p>
    <div class="meta"><span class="tag">${esc(sysTag)}</span><span class="tag">${p.steps.length} Schritte</span>${lvl ? `<span class="tag" title="Schwierigkeit">${lvl}</span>` : ''}${(p.tags || []).slice(0, 3).map(t => `<span class="tag">#${esc(t)}</span>`).join('')}</div>${actions}</div></div>`;
}
let libTag = 'Alle';
function renderLibrary() {
  const el = $('library-list'), q = $('lib-search').value.trim();
  $('lib-tags').innerHTML = TAG_LIST.map(t => `<button class="chip ${t === libTag ? 'on' : ''}" data-tag="${t}">${t}</button>`).join('');
  $('lib-tags').onclick = (e) => { const b = e.target.closest('[data-tag]'); if (!b) return; libTag = b.dataset.tag; renderLibrary(); };
  $('lib-search').oninput = () => renderLibrary();
  const found = searchPlays(q, libTag);
  $('lib-count').textContent = `${found.length} von ${PLAYS.length} Spielzügen`;
  el.innerHTML = found.length ? CATEGORIES.map(c => { const list = found.filter(p => p.cat === c.id); return list.length ? `<div class="cat"><h3>${c.name}</h3><p>${c.desc}</p></div><div class="cards">${list.map(p => playCard(p)).join('')}</div>` : ''; }).join('') : '<p class="empty">Nichts gefunden. Anderes Stichwort probieren.</p>';
  el.onclick = (e) => { const c = e.target.closest('[data-play]'); if (c) openPlay(playById(c.dataset.play)); };
}
function renderMine() {
  const el = $('mine-list'); const list = store.listPlays();
  if (!list.length) { el.innerHTML = `<p class="empty">Noch keine eigenen Spielzüge.<br><br><button class="btn primary" data-go="editor-new">✏️ Ersten Spielzug zeichnen</button></p>`; return; }
  el.innerHTML = '<div class="cards" style="margin-top:14px">' + list.map(p => playCard(p, `<div class="card-actions"><button class="btn" data-act="play">▶ Ansehen</button><button class="btn" data-act="edit">✏️ Bearbeiten</button><button class="btn" data-act="share">🔗 Teilen</button><button class="btn ghost" data-act="del">🗑</button></div>`)).join('') + '</div>';
  el.onclick = async (e) => {
    const c = e.target.closest('[data-play]'); if (!c) return;
    const p = store.getPlay(c.dataset.play); if (!p) return;
    const act = e.target.closest('[data-act]')?.dataset.act || 'play';
    if (act === 'play') openPlay(p);
    if (act === 'edit') { const { openEditor } = await import('./editor.js'); openEditor(p); }
    if (act === 'share') sharePlay(p);
    if (act === 'del') { if (confirm(`„${p.name}“ löschen?`)) { store.deletePlay(p.id); renderMine(); } }
  };
}
function renderHome() {
  const n = store.listPlays().length;
  $('lib-n').textContent = `${PLAYS.length} Spielzüge aus jeder Perspektive`;
  $('mine-count').textContent = n ? `${n} gespeichert` : 'Noch keine';
}

// ============================================================================ Einstellungen
function renderSettings() {
  const s = app.settings;
  for (const b of $('set-quality').children) b.classList.toggle('on', b.dataset.v === s.quality);
  $('set-quality').onclick = (e) => {
    const v = e.target.dataset.v; if (!v || v === s.quality) return;
    s.quality = v; store.saveSettings();
    if (app.stage) { toast('Grafik wird umgestellt …'); setTimeout(() => location.reload(), 500); } else renderSettings();
  };
  $('set-paths').checked = s.paths; $('set-paths').onchange = (e) => { s.paths = e.target.checked; store.saveSettings(); };
  $('set-defpaths').checked = s.defPaths; $('set-defpaths').onchange = (e) => { s.defPaths = e.target.checked; store.saveSettings(); };
  $('set-labels').checked = s.labels; $('set-labels').onchange = (e) => { s.labels = e.target.checked; store.saveSettings(); };
  $('set-roles').checked = s.roles; $('set-roles').onchange = (e) => { s.roles = e.target.checked; store.saveSettings(); };
  $('set-slow').checked = s.slowShots; $('set-slow').onchange = (e) => { s.slowShots = e.target.checked; store.saveSettings(); };
  $('set-sound').checked = s.sound !== false; $('set-sound').onchange = (e) => { s.sound = e.target.checked; store.saveSettings(); };
  $('set-bg').checked = s.menuBg; $('set-bg').onchange = (e) => { s.menuBg = e.target.checked; store.saveSettings(); };
  $('set-cam').innerHTML = VIEWS.filter(v => !['player', 'eyes', 'gk', 'free'].includes(v.id)).map(v => `<option value="${v.id}" ${v.id === s.cam ? 'selected' : ''}>${v.name}</option>`).join('');
  $('set-cam').onchange = (e) => { s.cam = e.target.value; store.saveSettings(); };
  const kitPrev = () => { const k = app.kits; $('kit-preview').innerHTML = [k.att, k.def, k.attGK, k.defGK].map(c => `<i style="background:#${c.shirt.toString(16).padStart(6, '0')}" title="${esc(c.fullName || c.name)}"></i>`).join(''); };
  kitPrev();
  const opts = store.kitOptions();
  for (const id of ['home', 'away']) {
    const el = $('set-' + id); el.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}" ${s[id] === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
    el.onchange = () => { s[id] = el.value; store.saveSettings(); app.kits = store.getKits(); kitPrev(); app.stage?.setBanners?.(app.kits); };
  }
  $('set-kits').onclick = () => { app.kits = store.newKits(); kitPrev(); toast('Trikots: ' + (app.kits.att.fullName || app.kits.att.name) + ' gegen ' + (app.kits.def.fullName || app.kits.def.name)); };
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  $('club-edit').innerHTML = store.getClubs().map(c => `<div class="clubrow" data-club="${c.id}">
    <b>${esc(c.fullName)}</b>${c.placeholder ? '<small class="note"> – Farben bitte anpassen</small>' : ''}
    <div class="row wrapr">
      <label>Trikot <input type="color" data-f="shirt" value="${hex(c.shirt)}"></label>
      <label>Hose <input type="color" data-f="shorts" value="${hex(c.shorts)}"></label>
      <label>Akzent <input type="color" data-f="trim" value="${hex(c.trim)}"></label>
      <button class="btn ghost" data-logo>🖼 Logo laden</button>${c.logo ? '<button class="btn ghost" data-nologo>✕ Logo</button>' : ''}
      ${c.logo ? `<img src="${c.logo}" alt="" class="logo-prev">` : ''}
    </div></div>`).join('');
  $('club-edit').oninput = (e) => {
    const inp = e.target.closest('input[type=color]'); if (!inp) return;
    const id = e.target.closest('[data-club]').dataset.club;
    store.saveClub(id, { [inp.dataset.f]: parseInt(inp.value.slice(1), 16) });
    app.kits = store.getKits(); kitPrev(); app.stage?.setBanners?.(app.kits);
  };
  $('club-edit').onclick = (e) => {
    const row = e.target.closest('[data-club]'); if (!row) return; const id = row.dataset.club;
    if (e.target.closest('[data-nologo]')) { store.saveClub(id, { logo: null }); app.kits = store.getKits(); app.stage?.setBanners?.(app.kits); renderSettings(); return; }
    if (!e.target.closest('[data-logo]')) return;
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
    f.onchange = async () => {
      const file = f.files[0]; if (!file) return;
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
      const c = document.createElement('canvas'), sc = Math.min(1, 256 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      store.saveClub(id, { logo: c.toDataURL('image/png') }); app.kits = store.getKits(); app.stage?.setBanners?.(app.kits); toast('Logo gespeichert'); renderSettings();
    };
    f.click();
  };
  $('set-export').onclick = () => {
    const b = store.exportAll(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'handball-spielzuege.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  $('set-import').onclick = () => $('set-file').click();
  $('set-file').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const n = store.importAll(await f.text()); toast(n + ' Spielzüge geladen'); } catch (err) { toast('Datei konnte nicht gelesen werden'); } e.target.value = ''; };
  const si = store.storageInfo();
  $('storage-note').textContent = `${si.count} eigene Spielzüge auf diesem Gerät gespeichert (${si.kb} KB). Tipp: Gelegentlich sichern – beim Löschen der Browserdaten gehen sie sonst verloren.`;
}

// ============================================================================ Start, geteilte Links, Offline
async function handleHash() {
  const m = location.hash.match(/#p=([\w-]+)/); if (!m) return;
  try {
    const p = await store.decodePlay(m[1]);
    history.replaceState(null, '', location.pathname);
    p.custom = true;
    const exists = store.listPlays().find(x => x.id === p.id);
    openSheet('Spielzug erhalten', `<p style="margin:4px 0 14px">„<b>${esc(p.name)}</b>“ – ${p.steps.length} Schritte</p><div class="list">
      <button class="li" data-v="view"><span class="ic">▶️</span><span>Ansehen</span></button>
      <button class="li" data-v="save"><span class="ic">💾</span><span>${exists ? 'Gespeicherte Version ersetzen' : 'In „Meine Spielzüge“ speichern'}</span></button></div>`, (v) => {
      if (v === 'save') { if (!p.id) p.id = store.newId(); store.savePlay(p); toast('Gespeichert'); closeSheet(); renderHome(); }
      if (v === 'view') { closeSheet(); openPlay(p); }
    });
  } catch (e) { toast('Der geteilte Spielzug konnte nicht gelesen werden'); }
}
addEventListener('hashchange', handleHash);

let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('install-btn').hidden = false; });
$('install-btn').onclick = async () => {
  if (installEvt) { installEvt.prompt(); installEvt = null; $('install-btn').hidden = true; }
  else go('settings');
};
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (!isStandalone && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) $('install-btn').hidden = false;

initUpdates(() => { // neue Version liegt bereit: im Menü sofort neu laden, sonst Knopf anbieten
  if (app.screen === 'home' && !app.mode) location.reload(); else for (const b of document.querySelectorAll('.upd-btn')) { b.textContent = 'Neue Version laden'; b.classList.add('primary'); }
}, toast);
for (const b of document.querySelectorAll('.upd-btn')) b.onclick = async () => { const old = b.textContent; b.disabled = true; try { await forceUpdate((t, end) => { b.textContent = t; if (end) { toast(t, 4500); b.textContent = old; b.disabled = false; } }); } catch { location.reload(); } };
$('app-ver').textContent = 'Version ' + APP_VERSION;
addEventListener('pointerdown', unlockSound, { passive: true }); app.onGoal = cheerSound;
store.requestPersistence();
show('home', false);
handleHash();
// Für Tests: ?play=id öffnet direkt
const qp = new URLSearchParams(location.search);
if (qp.get('play')) { const p = playById(qp.get('play')); if (p) openPlay(p, { cam: qp.get('cam') || undefined }); }
if (qp.get('mode')) go(qp.get('mode'));
