// Kleine Klänge ohne Dateien: Schiedsrichterpfiff und Torjubel (Web Audio)
import { settings } from './storage.js';
let ac = null;
export function unlockSound() { if (settings.sound === false) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; } }
export function whistleSound(len = 0.42) {
  if (!ac || settings.sound === false) return; const t = ac.currentTime + 0.01, g = ac.createGain(), trill = ac.createOscillator(), tg = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11, t + 0.025); g.gain.setValueAtTime(0.11, t + len - 0.06); g.gain.linearRampToValueAtTime(0, t + len); g.connect(ac.destination);
  trill.frequency.value = 34; tg.gain.value = 130; trill.connect(tg); for (const f of [2850, 3010]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; tg.connect(o.frequency); o.connect(g); o.start(t); o.stop(t + len); } trill.start(t); trill.stop(t + len);
}
export function cheerSound() {
  if (!ac || settings.sound === false) return; const n = ac.sampleRate * 2.6 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (0.7 + 0.3 * Math.sin(i / ac.sampleRate * 40));
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = b; f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 0.6; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.10, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + 2.5); s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
