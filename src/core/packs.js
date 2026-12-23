// Ресурсы лёгкой сборки (npm run web): страница в Claude отдаёт JSON, но не GLB и KTX2, поэтому они лежат в JSON как base64.
// В обычной сборке этот модуль не используется: файлы читаются как есть.
export const WEB = import.meta.env.MODE === 'web';
const BASE = import.meta.env.BASE_URL;
const json = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};
const bytes = s => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const t = atob(s),
    n = t.length,
    b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = t.charCodeAt(i);
  return b;
};
let index = null;
const open = new Map();
export async function packed(name) {
  const at = (await (index ||= json(BASE + 'packs.json')))[name];
  if (!open.has(at)) open.set(at, json(`${BASE}pack-${at}.json`));
  const p = await open.get(at),
    s = p[name];
  delete p[name]; // строка больше не нужна, память отдаём сразу
  return bytes(s).buffer;
}
