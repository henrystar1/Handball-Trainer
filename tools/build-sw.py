# Erzeugt sw.js mit Dateiliste und Versionsnummer (nach Änderungen erneut ausführen: python3 tools/build-sw.py)
import os, hashlib, json
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files, h = ['./'], hashlib.sha1()
for d in ['', 'css', 'js', 'icons', 'assets', 'vendor', 'vendor/three']:
    p = os.path.join(root, d)
    for f in sorted(os.listdir(p)):
        fp = os.path.join(p, f)
        if os.path.isfile(fp) and not f.endswith(('.py', '.md', '.bat')) and f not in ('sw.js', '.gitignore', '.nojekyll', 'LICENSE'):
            rel = (d + '/' if d else '') + f
            files.append('./' + rel); h.update(open(fp, 'rb').read())
ver = h.hexdigest()[:10]
sw = f"""// Offline-Cache (automatisch erzeugt von tools/build-sw.py)
const VERSION = 'hbt-{ver}';
const FILES = {json.dumps(files, indent=0)};
self.addEventListener('install', (e) => {{
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {{ cache: 'reload' }})))).then(() => self.skipWaiting()));
}});
self.addEventListener('activate', (e) => {{
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
}});
self.addEventListener('fetch', (e) => {{
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, {{ ignoreSearch: true }}).then(hit => hit || fetch(req).then(res => {{
    if (res.ok) {{ const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }}
    return res;
  }}).catch(() => caches.match('./index.html'))));
}});
"""
open(os.path.join(root, 'sw.js'), 'w').write(sw)
print('sw.js', ver, len(files), 'Dateien')
