// Offline-Cache (automatisch erzeugt von tools/build-sw.py)
const VERSION = 'hbt-3bf8ecb596';
const FILES = [
"./",
"./index.html",
"./manifest.webmanifest",
"./css/app.css",
"./js/app.js",
"./js/camera.js",
"./js/config.js",
"./js/crowd.js",
"./js/decision.js",
"./js/defdecision.js",
"./js/defense.js",
"./js/editor.js",
"./js/game.js",
"./js/gang.js",
"./js/hall.js",
"./js/human.js",
"./js/kit.js",
"./js/motion.js",
"./js/overlay.js",
"./js/plays.js",
"./js/quiz.js",
"./js/referee.js",
"./js/reflect.js",
"./js/sim.js",
"./js/stage.js",
"./js/storage.js",
"./js/szenen.js",
"./js/textures.js",
"./js/ton.js",
"./js/trainer.js",
"./js/update.js",
"./js/video.js",
"./icons/icon-180.png",
"./icons/icon-192.png",
"./icons/icon-512.png",
"./icons/maskable-512.png",
"./assets/figur.bin",
"./assets/figur.json",
"./vendor/LIZENZEN.txt",
"./vendor/mp4-muxer.mjs",
"./vendor/three/three.core.js",
"./vendor/three/three.module.js"
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match('./index.html'))));
});
