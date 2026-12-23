// Netzvereinfachung mit meshoptimizer (Hilfsskript für bake.py)
import fs from 'fs'; import { createRequire } from 'module'; import { pathToFileURL } from 'url';
const [nm, d, ratio] = process.argv.slice(2);
const { MeshoptSimplifier: S } = await import(pathToFileURL(nm + '/meshoptimizer/index.js').href);
await S.ready;
const rd = (f, T) => { const b = fs.readFileSync(d + '/' + f); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const p = rd('p', Float32Array), a = rd('a', Float32Array), i = rd('i', Uint32Array);
const target = Math.floor(i.length / 3 * +ratio) * 3;
const [o] = S.simplifyWithAttributes(i, p, 3, a, 5, [1, 1, 1, 1, 1], null, target, 0.05, []);
fs.writeFileSync(d + '/o', Buffer.from(o.buffer, o.byteOffset, o.byteLength));
