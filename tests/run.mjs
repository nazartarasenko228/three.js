// Автотест: npm test -- [сценарий ...] [--log] [--url=http://...]. Нужны Playwright, Chromium и запущенный «npm run dev» (или preview).
//   одна, двое             обе концовки обычным путём        колодец_первым, без_записок, случайно_1…6   другой порядок находок
//   с_погоней              всё с живым Существом, смертями   меню   меню, вступление, пауза, сохранение настоящими клавишами
//   стены                  десять часов случайной ходьбы: никто не проходит сквозь стены и не застревает
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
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
const NOTES = ['kitchen', 'drawing', 'flyer', 'photo78', 'photo81', 'photo83', 'fusenote'].map(n => 'n_' + n).concat('letter'),
  LATE = ['n_diary', 'n_safenote', 'n_radiolog', 'n_photo84', 'n_egorletter', 'n_towerlog', 'n_tags', 'n_photocar'];
const END = ['inBattery', 'inFuel', 'drive'];
export const RUNS = {
  одна: {
    opt: { look: 1 },
    want: 'A',
    order: [
      'hood',
      'enter',
      ...NOTES,
      'clock',
      'fuses',
      'egor',
      'studyKey',
      'tape',
      'matr',
      'n_diary',
      'n_safenote',
      'safe',
      'battery',
      'cellLook',
      'radio',
      'lock',
      'canister',
      ...END,
    ],
  },
  двое: {
    opt: { lera: 1, wrong: 1 },
    want: 'B',
    order: [
      'hood',
      'enter',
      ...NOTES,
      'clock',
      'fuses',
      'egor',
      'studyKey',
      'tape',
      ...LATE,
      'safe',
      'matr',
      'battery',
      'radio',
      'lock',
      'canister',
      'ask',
      ...END,
    ],
  },
  колодец_первым: { opt: { knows: 1 }, want: 'A', order: ['lock', 'canister', 'fuses', 'matr', 'battery', 'studyKey', 'safe', ...END] },
  без_записок: { opt: { run: 1 }, want: 'A', order: ['enter', 'matr', 'fuses', 'battery', 'radio', 'lock', 'canister', 'studyKey', 'safe', ...END] },
  с_погоней: {
    opt: { ai: 1, lera: 1 },
    want: 'B',
    order: [
      'hood',
      'enter',
      ...NOTES,
      'fuses',
      'egor',
      'studyKey',
      'tape',
      'matr',
      ...LATE,
      'safe',
      'battery',
      'radio',
      'lock',
      'canister',
      'ask',
      ...END,
    ],
  },
};
for (let i = 1; i <= 6; i++)
  RUNS['случайно_' + i] = {
    opt: { seed: i, shuffle: 1, knows: i % 2, lera: i % 3 === 0 ? 1 : 0 },
    want: i % 3 === 0 ? 'B' : 'A',
    order: [
      ...NOTES,
      ...LATE,
      'hood',
      'enter',
      'clock',
      'fuses',
      'egor',
      'studyKey',
      'tape',
      'matr',
      'safe',
      'battery',
      'radio',
      'lock',
      'canister',
      'ask',
      ...END,
    ],
  };
// настоящий запуск: кнопки, клавиши, пауза, перезагрузка страницы
const click = (p, sel) => p.evaluate(q => document.querySelector(q).click(), sel),
  state = p =>
    p.evaluate(() => {
      const g = window.__game;
      return {
        on: g.scenes.on,
        menu: !!g.scenes.menu,
        mode: g.player.mode,
        cut: !!g.cut,
        paused: !!g.paused,
        z: g.player.pos.z,
        save: g.story.hasSave(),
        shown: [...document.querySelectorAll('.lay.on')].map(e => e.id).join(),
      };
    });
async function menu(p) {
  const need = async (what, fn, arg, ms = 90000) => {
    await p.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).catch(async () => {
      throw new Error('не дождались: ' + what + ' ' + JSON.stringify(await state(p)));
    });
  };
  await p.goto(url);
  await need('предупреждение', () => document.querySelector('#warn.on'));
  await click(p, '#warn button');
  await need('меню', () => window.__game.ready && document.querySelector('#menu.on'));
  if ((await p.evaluate(() => getComputedStyle(document.querySelector('[data-a=cont]')).display)) !== 'none')
    throw new Error('«Продолжить» без сохранения');
  await click(p, '[data-a=set]');
  await need('настройки', () => document.querySelector('#set.on'));
  await click(p, '#s-quality button');
  await click(p, '#set [data-a=back]');
  await click(p, '[data-a=cred]');
  await need('авторы', () => document.querySelector('#cred.on'));
  await click(p, '#cred [data-a=back]');
  await click(p, '[data-a=new]');
  await need('вступление', () => window.__game.scenes.on === 'intro');
  await p.waitForTimeout(1500);
  await p.keyboard.press('Space');
  await need('игра', () => window.__game.player.mode === 'play' && !window.__game.cut);
  await need('сохранение', () => window.__game.story.hasSave());
  const a = await state(p);
  await p.keyboard.down('KeyW');
  await need('шаг вперёд', z => Math.abs(window.__game.player.pos.z - z) > 0.6, a.z);
  await p.keyboard.up('KeyW');
  await p.keyboard.press('Tab');
  await need('сумка', () => document.querySelector('#bag.on'));
  await p.keyboard.press('Tab');
  await need('сумка закрыта', () => !document.querySelector('#bag.on') && !window.__game.paused);
  await p.waitForTimeout(600);
  await p.keyboard.press('Escape');
  await need('пауза', () => window.__game.paused && document.querySelector('#pause.on'));
  const t = await p.evaluate(() => window.__game.time);
  await p.waitForTimeout(500);
  if ((await p.evaluate(() => window.__game.time)) !== t) throw new Error('время идёт на паузе');
  await click(p, '[data-a=res]');
  await need('снова игра', () => !window.__game.paused);
  await p.evaluate(() => {
    const g = window.__game;
    g.player.teleport(1.5, g.terrain.y(1.5, 40), 40, 0, 0);
    g.S.flags.hood = true;
    g.story.save();
  });
  await p.keyboard.press('Escape');
  await need('пауза 2', () => window.__game.paused);
  await click(p, '#pause [data-a=quit]');
  await need('главное меню', () => window.__game.scenes.menu && document.querySelector('#menu.on'));
  await p.reload();
  await need('предупреждение 2', () => document.querySelector('#warn.on'));
  await click(p, '#warn button');
  await need('меню 2', () => window.__game.ready);
  await click(p, '[data-a=cont]');
  await need(
    'продолжение',
    () => window.__game.player.mode === 'play' && window.__game.S.flags.hood && Math.abs(window.__game.player.pos.z - 40) < 1.5
  );
  await p.evaluate(() => window.__game.story.caught?.());
  await need('смерть и возврат', () => window.__game.S.deaths > 0 && window.__game.player.mode === 'play' && !window.__game.story.dying);
  return 'всё на месте';
}
const names = process.argv.slice(2).filter(a => !a.startsWith('--')),
  url = process.argv.find(a => a.startsWith('--url='))?.slice(6) || 'http://127.0.0.1:5173/';
const list = names.length ? names : [...Object.keys(RUNS), 'меню', 'стены'];
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
for (const name of list) {
  const r = RUNS[name];
  if (!r && name !== 'меню' && name !== 'стены') {
    console.error('Нет сценария: ' + name);
    bad++;
    continue;
  }
  if (r && process.argv.includes('--trace')) r.opt.trace = 5;
  const p = await b.newPage({ viewport: { width: 320, height: 200 } }),
    errs = [];
  p.on('console', m => {
    if (process.argv.includes('--live') && m.text()[0] === '#') console.log(name, m.text().slice(1));
    if (m.type() === 'error') errs.push(m.text().slice(0, 300));
  });
  p.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 500)));
  await p.addInitScript(() => localStorage.setItem('dom-lesnika.settings', JSON.stringify({ quality: 'low' })));
  await p.addInitScript({ content: fs.readFileSync(path.join(here, 'bot.js'), 'utf8') + fs.readFileSync(path.join(here, 'fuzz.js'), 'utf8') });
  if (name === 'меню') {
    let e = null;
    const r = await menu(p).catch(x => {
      e = x;
    });
    const ok = !e && !errs.length;
    if (!ok) bad++;
    console.log(`${ok ? 'ОК  ' : 'СБОЙ'} меню: ${r || e}`);
    if (errs.length) console.log('   консоль: ' + [...new Set(errs)].slice(0, 5).join('\n   '));
    await p.close();
    continue;
  }
  await p.goto(url + '?manual=1');
  await p.waitForFunction('window.__err || window.__game?.ready', null, { timeout: 120000 });
  const t0 = Date.now();
  if (name === 'стены') {
    p.setDefaultTimeout(0);
    const r = await p.evaluate(() => window.fuzz(window.__game, { seed: 11, minutes: 600, legs: 400 })),
      ok = !r.bad.length && !errs.length;
    if (!ok) bad++;
    console.log(
      `${ok ? 'ОК  ' : 'СБОЙ'} стены: ${r.minutes} мин ходьбы, ${(r.walked / 1000).toFixed(0)} км, дверей ${r.doors}${r.bad.length ? '\n   ' + r.bad.join('\n   ') : ''}`
    );
    await p.close();
    continue;
  }
  p.setDefaultTimeout(0);
  const res = await p
    .evaluate(
      async ([opt, order]) => {
        const g = window.__game;
        window.__bot = window.makeBot(g, opt);
        const T = window.__bot.T;
        return window.__bot.play(order.filter(k => T[k]));
      },
      [r.opt, r.order]
    )
    .catch(e => ({ end: null, log: [String(e).slice(0, 500)] }));
  const ok = res.end === r.want && !errs.length;
  if (!ok) bad++;
  console.log(
    `${ok ? 'ОК  ' : 'СБОЙ'} ${name}: концовка ${res.end}, ждали ${r.want}; игрового времени ${res.min} мин, смертей ${res.deaths}, записок ${res.notes}, улик ${res.ev?.length}; проверка шла ${((Date.now() - t0) / 1000).toFixed(0)} с`
  );
  if (!ok || process.argv.includes('--log')) console.log('   ' + res.log.join('\n   '));
  if (errs.length) console.log('   консоль: ' + [...new Set(errs)].slice(0, 5).join('\n   '));
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
