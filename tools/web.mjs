// Лёгкая сборка для публикации одной страницей: npm run web → dist-web (около 110 МБ в текстовой упаковке).
// Карты нормалей теряют верхний уровень детализации, GLB и KTX2 упакованы в JSON (src/core/packs.js),
// звуки склеены в один OGG и один MP3 для старых Safari. Нужен ffmpeg.
import fs from 'fs';
import path from 'path';
import os from 'os';
import { createHash } from 'crypto';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  out = path.join(root, 'dist-web');
execFileSync(path.join(root, 'node_modules/.bin/vite'), ['build', '--mode', 'web', '--outDir', 'dist-web', '--logLevel', 'warn'], {
  cwd: root,
  stdio: 'inherit',
});

// KTX2: заголовок 80 байт, дальше по 24 байта на уровень (смещение, длина, длина без сжатия). Уровни UASTC сжаты отдельно, верхний можно выбросить.
function slim(b) {
  const w = b.readUInt32LE(20),
    n = b.readUInt32LE(40);
  if (b.readUInt32LE(44) !== 2 || n < 3 || w < 512) return b;
  const lv = Array.from({ length: n }, (_, i) => [0, 8, 16].map(k => Number(b.readBigUInt64LE(80 + i * 24 + k)))).slice(1);
  const dfd = [b.readUInt32LE(48), b.readUInt32LE(52)],
    kvd = [b.readUInt32LE(56), b.readUInt32LE(60)];
  const head = Buffer.from(b.subarray(0, 80));
  head.writeUInt32LE(w >> 1, 20);
  head.writeUInt32LE(b.readUInt32LE(24) >> 1, 24);
  head.writeUInt32LE(n - 1, 40);
  let at = 80 + 24 * (n - 1);
  const parts = [],
    put = p => {
      const o = at;
      parts.push(p);
      at += p.length;
      return o;
    };
  head.writeUInt32LE(put(b.subarray(dfd[0], dfd[0] + dfd[1])), 48);
  head.writeUInt32LE(kvd[1] ? put(b.subarray(kvd[0], kvd[0] + kvd[1])) : 0, 56);
  const idx = Buffer.alloc(24 * (n - 1));
  for (let i = lv.length - 1; i >= 0; i--) {
    const [o, l, u] = lv[i];
    [put(b.subarray(o, o + l)), l, u].forEach((v, k) => idx.writeBigUInt64LE(BigInt(v), i * 24 + k * 8));
  }
  return Buffer.concat([head, idx, ...parts]);
}
function glb(b) {
  const jl = b.readUInt32LE(12),
    j = JSON.parse(b.subarray(20, 20 + jl)),
    bin = b.subarray(28 + jl),
    pics = new Set((j.images || []).filter(i => i.mimeType === 'image/ktx2').map(i => i.bufferView));
  const parts = [];
  let at = 0;
  const put = p => {
    const o = at,
      pad = (16 - (p.length % 16)) % 16;
    parts.push(p, Buffer.alloc(pad));
    at += p.length + pad;
    return o;
  };
  j.bufferViews.forEach((v, i) => {
    const m = v.extensions?.EXT_meshopt_compression;
    if (m) {
      m.byteOffset = put(bin.subarray(m.byteOffset || 0, (m.byteOffset || 0) + m.byteLength));
      return;
    }
    if (v.buffer) return;
    let p = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
    if (pics.has(i)) p = slim(p);
    v.byteOffset = put(p);
    v.byteLength = p.length;
  });
  j.buffers[0].byteLength = at;
  let t = Buffer.from(JSON.stringify(j));
  t = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20),
    c = Buffer.alloc(8);
  h.write('glTF');
  h.writeUInt32LE(2, 4);
  h.writeUInt32LE(28 + t.length + at, 8);
  h.writeUInt32LE(t.length, 12);
  h.write('JSON', 16);
  c.writeUInt32LE(at, 0);
  c.write('BIN\0', 4);
  return Buffer.concat([h, t, c, ...parts]);
}
// там, куда игрок не смотрит в упор, рельефа 512 хватает: вблизи его дополняет слой мелких деталей
const COARSE = /^(roof|rust|beam|concrete|concrete2|planks)_n/,
  tex = (b, n) => (COARSE.test(n) ? slim(slim(b)) : slim(b));
const packs = [],
  where = {};
let pack = null,
  weight = 0;
for (const [dir, ext, f] of [
  ['textures', '.ktx2', tex],
  ['models', '.glb', glb],
])
  for (const n of fs.readdirSync(path.join(out, dir)))
    if (n.endsWith(ext)) {
      const p = path.join(out, dir, n),
        b = f(fs.readFileSync(p), n);
      if (!pack || weight + b.length > 5e6) {
        packs.push((pack = {}));
        weight = 0;
      }
      pack[`${dir}/${n}`] = b.toString('base64');
      where[`${dir}/${n}`] = packs.length - 1;
      weight += b.length;
      fs.rmSync(p);
    }
// имя файла — отпечаток содержимого: новая версия страницы не подхватит старые ресурсы из кэша
const save = (n, o) => {
  const t = JSON.stringify(o),
    f = `${n}-${createHash('sha256').update(t).digest('hex').slice(0, 10)}.json`;
  fs.writeFileSync(path.join(out, f), t);
  return f;
};
const files = packs.map(p => save('pack', p));
for (const n in where) where[n] = files[where[n]];
const html = path.join(out, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('</head>', `  <meta name="packs" content="${save('packs', where)}" />\n  </head>`));
fs.rmdirSync(path.join(out, 'models'));

// звуки
const run = promisify(execFile),
  A = path.join(out, 'audio'),
  list = ['sfx', 'vo', 'music'].flatMap(d => fs.readdirSync(path.join(A, d)).map(n => `${d}/${n.replace(/\.ogg$/, '')}`)),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
let i = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (i < list.length) {
      const n = list[i++];
      await run('ffmpeg', ['-v', 'error', '-i', path.join(A, n + '.ogg'), '-q:a', '5', path.join(tmp, n.replace('/', '_') + '.mp3')]);
    }
  })
);
const index = {};
for (const e of ['ogg', 'mp3']) {
  let at = 0;
  const parts = list.map(n => {
    const b = fs.readFileSync(e === 'ogg' ? path.join(A, n + '.ogg') : path.join(tmp, n.replace('/', '_') + '.mp3'));
    (index[n] ||= {})[e] = [at, b.length];
    at += b.length;
    return b;
  });
  fs.writeFileSync(path.join(out, `sounds.${e}`), Buffer.concat(parts));
}
fs.writeFileSync(path.join(out, 'audio.json'), JSON.stringify(index));
fs.rmSync(A, { recursive: true });
fs.rmSync(tmp, { recursive: true });
fs.rmSync(path.join(out, 'basis/README.md'), { force: true });
let size = 0,
  count = 0;
const walk = d => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else {
      size += fs.statSync(p).size;
      count++;
    }
  }
};
walk(out);
console.log(`dist-web: ${count} файлов, ${(size / 1e6).toFixed(1)} МБ`);
