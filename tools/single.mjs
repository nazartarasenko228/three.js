// Игра одним файлом: npm run single → dist-file/dom-lesnika.html. Открывается двойным щелчком, без сервера и без интернета.
// Берёт готовую лёгкую сборку (npm run web) и зашивает её файлы прямо в страницу.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  src = path.join(root, 'dist-web'),
  out = path.join(root, 'dist-file');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('Сначала собери лёгкую версию: npm run web');
  process.exit(1);
}
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const read = f => fs.readFileSync(path.join(src, f)),
  data = f => `data:${MIME[path.extname(f)]};base64,${read(f).toString('base64')}`,
  list = d => fs.readdirSync(path.join(src, d)).map(n => (d ? d + '/' : '') + n);

let css = '',
  js = '';
let html = read('index.html')
  .toString()
  .replace(/\s*<meta\s+name="claude:search"[\s\S]*?\/>/, '')
  .replace(/\s*<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, f) => ((css = f), ''))
  .replace(/\s*<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, f) => ((js = f), ''))
  .replace(/src="\.\/(art\/[^"]+)"/g, (_, f) => `src="${data(f)}"`);
if (!css || !js) throw new Error('не узнаю index.html лёгкой сборки');

// стили: картинки и шрифты внутрь, старый woff не нужен ни одному браузеру с WebGL2
const style = read(css)
  .toString()
  .replace(/,\s*url\([^)]+\.woff\)\s*format\(["']?woff["']?\)/g, '')
  .replace(/url\(([^)]+)\)/g, (_, u) => `url(${data(path.posix.join('assets', u.replace(/["']/g, '')))})`);

// ресурсы лежат текстом в <script type="text/plain">: браузер их не исполняет, а игра забирает по имени
const text = n => n.endsWith('.json'),
  files = [...list('').filter(n => /\.(json|ogg|mp3)$/.test(n)), ...list('basis'), ...list('photos'), ...list('textures')],
  body = files.map(n => `<script type="text/plain" data-file="${n}">${text(n) ? read(n) : read(n).toString('base64')}</script>`);

// игра по-прежнему просит файлы по адресу, а отвечает ей эта прослойка
const shim = `
const el = u => {
  const s = String(u.url || u);
  for (const e of document.querySelectorAll('script[data-file]')) if (s === e.dataset.file || s.endsWith('/' + e.dataset.file)) return e;
};
const MIME = ${JSON.stringify(MIME)};
const net = window.fetch;
window.fetch = async (u, o) => {
  const e = el(u);
  if (!e) return net.call(window, u, o);
  const n = e.dataset.file, t = e.textContent;
  if (n.startsWith('pack-') || n.startsWith('sounds')) e.remove();
  if (n.endsWith('.json')) return new Response(t, { headers: { 'content-type': 'application/json' } });
  const s = atob(t), b = new Uint8Array(s.length);
  for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  return new Response(b);
};
const img = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
Object.defineProperty(HTMLImageElement.prototype, 'src', {
  ...img,
  set(u) {
    const e = /^(data|blob):/.test(u) ? null : el(u);
    img.set.call(this, e ? 'data:' + MIME[e.dataset.file.match(/\\.\\w+$/)[0]] + ';base64,' + e.textContent : u);
  },
});`;
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
html = html
  .replace('</head>', () => `  <style>${style}</style>\n  </head>`)
  .replace(
    '</body>',
    () => `${body.join('\n')}\n<script>${safe(shim)}</script>\n<script type="module">${safe(read(js).toString())}</script>\n  </body>`
  );
fs.mkdirSync(out, { recursive: true });
const to = path.join(out, 'dom-lesnika.html');
fs.writeFileSync(to, html);
console.log(`${path.relative(root, to)}: ${(fs.statSync(to).size / 1e6).toFixed(1)} МБ`);
