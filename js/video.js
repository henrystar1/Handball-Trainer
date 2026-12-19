// MP4-Export: Bild für Bild rendern (WebCodecs H.264 + mp4-muxer). Rückfall: MediaRecorder in Echtzeit.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { VIEWS } from './camera.js';
import { $, openSheet, closeSheet, toast } from './app.js';

const SIZES = { '720': [1280, 720], '1080': [1920, 1080], '1440': [2560, 1440], '2160': [3840, 2160] };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let last = { view: 'tribune', fmt: 'land', res: '1080', speed: 1, paths: true, labels: true, text: true, player: -1 };

export function openVideoDialog(app, viewer) {
  const tl = viewer.tl;
  const views = VIEWS.filter(v => v.id !== 'free');
  const opt = (arr, cur) => arr.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('');
  const players = tl.ents.map((e, i) => [i, `${e.team === 'A' ? 'Angriff' : 'Abwehr'}: ${e.label}`]);
  if (last.player < 0) last.player = tl.idx.RM ?? 0;
  const html = `
    <div class="form">
      <label class="row">Perspektive <select id="v-view">${opt(views.map(v => [v.id, v.name]), last.view)}<option value="current" ${last.view === 'current' ? 'selected' : ''}>Aktuelle Ansicht</option></select></label>
      <label class="row" id="v-player-row">Spieler <select id="v-player">${opt(players, last.player)}</select></label>
      <label class="row">Format <select id="v-fmt">${opt([['land', 'Querformat 16:9'], ['port', 'Hochformat 9:16 (Handy/Status)'], ['square', 'Quadratisch 1:1']], last.fmt)}</select></label>
      <label class="row">Auflösung <select id="v-res">${opt([['720', '720p (klein, schnell)'], ['1080', '1080p Full HD'], ['1440', '1440p (2K)'], ['2160', '2160p (4K, langsam)']], last.res)}</select></label>
      <label class="row">Tempo <select id="v-speed">${opt([[1, 'Normal'], [0.5, 'Zeitlupe (½)'], [0.25, 'Starke Zeitlupe (¼)']], last.speed)}</select></label>
      <label class="sw"><input type="checkbox" id="v-paths" ${last.paths ? 'checked' : ''}><span>Laufwege einblenden</span></label>
      <label class="sw"><input type="checkbox" id="v-labels" ${last.labels ? 'checked' : ''}><span>Positionen einblenden</span></label>
      <label class="sw"><input type="checkbox" id="v-text" ${last.text ? 'checked' : ''}><span>Name und Erklärungen einblenden</span></label>
      <div class="progress" id="v-prog" hidden><i></i></div>
      <p class="note" id="v-status">Dauer: ${(tl.duration).toFixed(1)} s</p>
      <div class="row end"><button class="btn primary" id="v-go">🎬 Video erstellen</button></div>
    </div>`;
  openSheet('Video erstellen', html);
  const syncP = () => { $('v-player-row').hidden = !['player', 'eyes'].includes($('v-view').value); };
  $('v-view').onchange = syncP; syncP();
  $('v-go').onclick = async () => {
    last = { view: $('v-view').value, fmt: $('v-fmt').value, res: $('v-res').value, speed: +$('v-speed').value, paths: $('v-paths').checked, labels: $('v-labels').checked, text: $('v-text').checked, player: +$('v-player').value };
    $('v-go').disabled = true; $('v-prog').hidden = false;
    let cancel = false; app.onSheetClose = () => { cancel = true; };
    try {
      const file = await renderVideo(app, viewer, last, (p, msg) => { $('v-prog').firstElementChild.style.width = (p * 100).toFixed(1) + '%'; if (msg) $('v-status').textContent = msg; }, () => cancel);
      if (!file) return;
      showResult(file);
    } catch (e) {
      console.error(e); $('v-status').textContent = 'Fehler: ' + (e.message || e); $('v-go').disabled = false;
    }
  };
}

function dims(o) {
  let [w, h] = SIZES[o.res];
  if (o.fmt === 'port') [w, h] = [h, w];
  if (o.fmt === 'square') w = h = Math.min(w, h);
  return [w & ~1, h & ~1];
}

async function pickCodec(w, h, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  const br = Math.round(Math.min(40e6, w * h * fps * 0.14));
  const cands = ['avc1.640034', 'avc1.640033', 'avc1.640032', 'avc1.64002A', 'avc1.640028', 'avc1.4D0034', 'avc1.4D0028', 'avc1.42E034', 'avc1.42E028', 'avc1.42E01F'];
  for (const codec of cands) {
    const cfg = { codec, width: w, height: h, bitrate: br, framerate: fps, avc: { format: 'avc' } };
    try { const s = await VideoEncoder.isConfigSupported(cfg); if (s.supported) return cfg; } catch {}
  }
  return null;
}

export async function renderVideo(app, viewer, o, progress, cancelled) {
  const st = app.stage, tl = viewer.tl, fps = 30;
  const [w, h] = dims(o);
  const cfg = await pickCodec(w, h, fps);
  // Zustand sichern
  const r = st.renderer, oldPR = r.getPixelRatio(), oldMode = st.rig.mode, oldPI = st.rig.playerIdx;
  const oldPaths = st.overlay.visible, oldLabels = st.labels;
  app.exporting = true;
  r.setPixelRatio(1); r.setSize(w, h, false); st.camera.aspect = w / h; st.camera.updateProjectionMatrix();
  st.overlay.setVisible(o.paths); st.setLabels(o.labels);
  if (o.view !== 'current') st.rig.setMode(o.view, ['player', 'eyes'].includes(o.view) ? o.player : undefined);
  st.rig.snap = true;
  const comp = document.createElement('canvas'); comp.width = w; comp.height = h; const cx = comp.getContext('2d');
  const dur = tl.duration, total = Math.ceil(dur / o.speed * fps) + fps; // + 1 s Standbild
  const drawFrame = (i) => {
    const t = Math.min(dur, i / fps * o.speed);
    st.update(t); st.render(1 / fps * o.speed, false);
    cx.drawImage(r.domElement, 0, 0, w, h);
    if (o.text) overlayText(cx, w, h, viewer, t);
  };
  const restore = () => {
    app.exporting = false; r.setPixelRatio(oldPR); st.resize(); st.overlay.setVisible(oldPaths); st.setLabels(oldLabels);
    st.rig.setMode(oldMode, oldPI); st.rig.snap = true;
  };
  const name = (viewer.play.name || 'Spielzug').replace(/[\\/:*?"<>|#&']/g, '').trim();
  const viewName = o.view === 'current' ? 'Ansicht' : (VIEWS.find(v => v.id === o.view)?.name || o.view);
  try {
    if (cfg) {
      const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: w, height: h, frameRate: fps }, fastStart: 'in-memory' });
      let err = null;
      const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { err = e; } });
      enc.configure(cfg);
      for (let i = 0; i < total; i++) {
        if (cancelled()) { enc.close(); return null; }
        if (err) throw err;
        drawFrame(i);
        const frame = new VideoFrame(comp, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
        enc.encode(frame, { keyFrame: i % (fps * 2) === 0 }); frame.close();
        while (enc.encodeQueueSize > 6) await new Promise(res => setTimeout(res, 2));
        if (i % 6 === 0) { progress(i / total, `Bild ${i} von ${total} …`); await new Promise(res => setTimeout(res, 0)); }
      }
      await enc.flush(); enc.close(); muxer.finalize();
      progress(1, 'Fertig');
      return new File([muxer.target.buffer], `${name} - ${viewName}.mp4`, { type: 'video/mp4' });
    }
    // Rückfall: Echtzeit-Aufnahme
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const type = types.find(t => window.MediaRecorder?.isTypeSupported?.(t));
    if (!type) throw new Error('Dieser Browser kann keine Videos erzeugen. Bitte Safari (iOS 16.4+) oder Chrome verwenden.');
    const stream = comp.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.min(25e6, w * h * 4) });
    const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise(res => rec.onstop = res);
    rec.start(250);
    const t0 = performance.now();
    for (let i = 0; i < total; i++) {
      if (cancelled()) { rec.stop(); return null; }
      drawFrame(i);
      progress(i / total, 'Aufnahme läuft (Echtzeit) …');
      const wait = t0 + (i + 1) * 1000 / fps - performance.now();
      await new Promise(res => setTimeout(res, Math.max(0, wait)));
    }
    rec.stop(); await done;
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    progress(1, ext === 'mp4' ? 'Fertig' : 'Fertig (WebM – dieser Browser kann kein MP4 aufnehmen)');
    return new File(chunks, `${name} - ${viewName}.${ext}`, { type: type.split(';')[0] });
  } finally { restore(); }
}

function overlayText(cx, w, h, viewer, t) {
  const s = Math.min(w, h) / 1080;
  const pad = 36 * s;
  cx.save();
  cx.font = `700 ${Math.round(34 * s)}px -apple-system, Segoe UI, Roboto, sans-serif`;
  const title = viewer.play.name;
  const tw = cx.measureText(title).width;
  roundRect(cx, pad, pad, tw + 40 * s, 58 * s, 14 * s, 'rgba(15,19,24,.72)');
  cx.fillStyle = '#fff'; cx.textBaseline = 'middle'; cx.fillText(title, pad + 20 * s, pad + 30 * s);
  const ms = viewer.tl.markers; let m = ms[0]; for (const x of ms) if (x.t <= t + 1e-3) m = x;
  if (m && m.text) {
    cx.font = `500 ${Math.round(30 * s)}px -apple-system, Segoe UI, Roboto, sans-serif`;
    const maxW = w - 2 * pad - 40 * s; const lines = wrap(cx, m.text, maxW);
    const lh = 40 * s, bh = lines.length * lh + 28 * s;
    roundRect(cx, pad, h - pad - bh, Math.min(maxW, Math.max(...lines.map(l => cx.measureText(l).width))) + 40 * s, bh, 14 * s, 'rgba(15,19,24,.72)');
    cx.fillStyle = '#fff'; lines.forEach((l, i) => cx.fillText(l, pad + 20 * s, h - pad - bh + 14 * s + lh * (i + 0.5)));
  }
  cx.restore();
}
function wrap(cx, text, maxW) { const words = text.split(' '); const out = []; let cur = ''; for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (cx.measureText(t).width > maxW && cur) { out.push(cur); cur = wd; } else cur = t; } if (cur) out.push(cur); return out.slice(0, 3); }
function roundRect(cx, x, y, w, h, r, fill) { cx.fillStyle = fill; cx.beginPath(); cx.roundRect(x, y, w, h, r); cx.fill(); }

function showResult(file) {
  const url = URL.createObjectURL(file);
  const canShare = navigator.canShare?.({ files: [file] });
  openSheet('Video fertig', `<video src="${url}" controls playsinline style="width:100%;border-radius:12px;max-height:50vh;background:#000"></video>
    <p class="note">${esc(file.name)} · ${(file.size / 1e6).toFixed(1)} MB</p>
    <div class="row end wrapr">${canShare ? '<button class="btn primary" data-v="share">📤 Teilen</button>' : ''}<button class="btn" data-v="dl">⬇ Speichern</button></div>`, async (v) => {
    if (v === 'share') { try { await navigator.share({ files: [file], title: file.name }); } catch {} }
    if (v === 'dl') { const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); toast('Video wird gespeichert'); }
  });
}
