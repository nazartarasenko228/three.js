// Переснять фотографии для записок моделями игры: запустить «npm run dev», затем «npm run photos». Нужен Playwright.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/photos');
let pw;
for (const from of [import.meta.url, '/opt/']) {
  try {
    pw = createRequire(from)('playwright');
    break;
  } catch {
    /* другой путь */
  }
}
if (!pw) {
  console.error('Нужен Playwright: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }),
  p = await b.newPage({ viewport: { width: 320, height: 200 } });
p.on('pageerror', e => console.error(String(e)));
await p.addInitScript(() => localStorage.setItem('dom-lesnika.settings', JSON.stringify({ quality: 'medium' })));
await p.goto((process.argv[2] || 'http://127.0.0.1:5173/') + '?manual=1&nophotos=1');
await p.waitForFunction('window.__err || window.__game?.ready', null, { timeout: 120000 });
p.setDefaultTimeout(0);
const r = await p.evaluate(async () => (await import('/src/dev/shoot.js')).shoot(window.__game));
for (const k in r) fs.writeFileSync(path.join(out, k + '.jpg'), Buffer.from(r[k].split(',')[1], 'base64'));
console.log(Object.keys(r).join(' '));
await b.close();
