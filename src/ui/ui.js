// Интерфейс: загрузка, предупреждение, меню, настройки, пауза, сумка с записками, субтитры, подсказки, титры.
import { settings, setSetting, QUALITY } from '../core/settings.js';
import { WEB } from '../core/packs.js';
import { NOTES, ITEMS, EVIDENCE, objective, thoughts } from '../story/texts.js';
import { CREDITS } from '../story/credits.js';

const el = html => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstChild;
};
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
// подсказки и клавиши в словах сенсорного экрана
const TOUCH_HINT = [
  ['[W][A][S][D] — идти, мышь — смотреть', 'Слева веди пальцем — идти, справа — смотреть'],
  ['[Shift] — бежать, [Ctrl] — присесть', 'Веди левым пальцем дальше круга — бежать. Кнопка со стрелкой — присесть'],
  ['[Ctrl] — тихо, [F] — погасить фонарь', 'Присядь и погаси фонарь'],
  ['[F] — фонарик', 'Фонарик — кнопка справа'],
  ['[E] — взаимодействие. Осмотри', 'Рука или короткое касание — взять, открыть. Осмотри'],
  ['[Tab] — вещи', 'Сумка справа вверху — вещи'],
  [/ ?\[Tab\]/, ' Смотри в сумке.'],
];
const STAGES = [
  [0, 'Въезжаем в лес'],
  [0.2, 'Сажаем деревья'],
  [0.45, 'Расставляем мебель'],
  [0.7, 'Зажигаем лампы'],
  [0.82, 'Прогреваем видеокарту'],
  [0.94, 'Прислушиваемся'],
  [1, 'Оно уже знает, что ты здесь'],
];
const ARROWS = { 'A D': ['left', 'right', '‹', '›'], 'W S': ['forward', 'back', '↑', '↓'] };
const touchKey = (a, b) => {
  const w = ARROWS[a];
  if (w)
    return `<span><button data-k="${w[0]}" aria-label="${esc(b)}: назад">${w[2]}</button>${esc(b)}&ensp;<button data-k="${w[1]}" aria-label="${esc(b)}: вперёд">${w[3]}</button></span>`;
  if (a === 'Мышь') return `<span>Веди пальцем: ${esc(b.toLowerCase())}</span>`;
  return `<button data-k="${a === 'Esc' ? 'pause' : 'use'}">${esc(b)}</button>`;
};
export class UI {
  constructor(g) {
    this.g = g;
    const r = (this.root = el('<div id="ui"></div>'));
    (this.app = document.getElementById('app')).append(r);
    r.innerHTML = `
      <div id="hud"><div id="dot"></div><div id="prompt"></div><div id="goal"></div><div id="hint"></div><div id="save">Сохранено</div><div id="keys"></div><div id="slots"></div><div id="doc"></div><div id="ask" role="listbox"></div></div>
      <div id="fps"></div><div id="subs" aria-live="polite"></div><div id="skip"></div>
      <div id="title" class="lay"><div></div></div>
      <div id="dead" class="lay"><p>Оно запомнило твой голос</p></div>
      <div id="roll" class="lay"><div class="mv"></div></div>
      <div id="menu" class="lay"><div class="in"><h1>Дом лесника</h1><p class="sub">Осень 1998 года</p><nav><button data-a="cont">Продолжить</button><button data-a="new">Новая игра</button><button data-a="set">Настройки</button><button data-a="cred">Авторы</button>${WEB ? '<claude-share></claude-share>' : ''}</nav></div><div class="ver">Лучше в наушниках и в темноте</div></div>
      <div id="pause" class="lay"><div class="in"><h2>Пауза</h2><nav><button data-a="res">Вернуться</button><button data-a="last">Загрузить сохранение</button><button data-a="set">Настройки</button><button data-a="quit">В главное меню</button></nav></div></div>
      <div id="bag" class="lay"><div class="in"><section class="a"></section><section class="b"></section><section class="c"></section></div><div class="cl" data-k="inv"><kbd>Tab</kbd>Закрыть</div></div>
      <div id="set" class="lay"><div class="in"><h2>Настройки</h2>
        <label>Громкость<input type="range" id="s-volume" min="0" max="1" step="0.05"><output></output></label>
        <label>Мышь<input type="range" id="s-sens" min="0.2" max="2.5" step="0.05"><output></output></label>
        <label>Яркость<input type="range" id="s-bright" min="0.6" max="1.8" step="0.05"><output></output></label>
        <label>Графика<span class="seg" id="s-quality"></span></label>
        <label>Чёткость<span class="seg" id="s-sharp"></span></label>
        <label>Счётчик кадров<span class="seg" id="s-fps"></span></label>
        <label>Субтитры<span class="seg" id="s-subs"></span></label>
        <label>Вспышки молний<span class="seg" id="s-flashes"></span></label>
        <p class="note">«Авто» снижает чёткость, только если видеокарта долго не справляется. Рывки остались — выбери графику «Низкое».</p><p class="note gpu"></p><button data-a="back">Назад</button></div></div>
      <div id="cred" class="lay"><div class="in"><h2>Авторы</h2><div class="list"></div><button data-a="back">Назад</button></div></div>
      <div id="warn" class="lay"><div><h2>Предупреждение</h2><p>В игре есть вспышки света, резкие громкие звуки и внезапные появления. Вспышки можно ослабить в настройках.</p><p class="how">Игра сохраняется сама. Нужны клавиатура и мышь.</p><button data-a="ok">Понятно, дальше</button></div></div>`;
    this.$ = {};
    for (const e of r.querySelectorAll('[id]')) this.$[e.id] = e;
    this.loading();
    r.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a) {
        this.g.audio?.ui('click', 0.35);
        this.act(a);
      }
    });
    this.settingsUI();
    this.stack = [];
    this.$.cred.querySelector('.list').innerHTML = CREDITS.map(([h, t]) => `<b>${esc(h)}</b>${esc(t).replace(/\n/g, '<br>')}`).join('');
  }
  on(id, v = true) {
    this.$[id].classList.toggle('on', !!v);
  }
  show(id, v) {
    const s = this.$[id].style;
    s.opacity = v ? 1 : 0;
  }
  // ---- загрузка и предупреждение
  loading() {
    const l = (this.$.load = document.getElementById('load')),
      beam = l.querySelector('.beam');
    this.part = 0;
    // пятно фонаря бродит само, а за мышью или пальцем идёт следом
    l.addEventListener('pointermove', e => {
      const r = l.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width - 0.5) * 100,
        y = ((e.clientY - r.top) / r.height - 0.5) * 100;
      beam.classList.add('led');
      beam.style.transform = `translate(${x}cqw, ${y}cqh)`;
      beam.firstElementChild.style.transform = `translate(${-x}cqw, ${-y}cqh)`;
    });
  }
  progress(p) {
    const l = this.$.load;
    this.part = Math.max(this.part, p); // часть файлов добавляется по ходу, полоса назад не едет
    l.querySelector('i').style.transform = `scaleX(${this.part})`;
    l.querySelector('b').textContent = Math.round(this.part * 100) + '%';
    l.querySelector('span').textContent = STAGES.findLast(([a]) => this.part >= a)[1];
  }
  loaded() {
    const l = this.$.load;
    l.classList.add('off');
    setTimeout(() => l.remove(), 1600);
  }
  fail(t) {
    const l = this.$.load;
    l.classList.add('fail');
    l.querySelector('.what').textContent = t;
  }
  warning() {
    this.loaded();
    const kind = this.gpu();
    if (kind === 'soft' || (kind === 'weak' && !this.touchOn)) {
      const p = document.createElement('p');
      p.className = 'slow';
      p.textContent = this.$.set.querySelector('.gpu').textContent;
      this.$.warn.querySelector('button').before(p);
    }
    this.on('warn');
    this.$.warn.querySelector('button').focus();
    return new Promise(r => {
      this.okay = () => {
        this.on('warn', false);
        r();
      };
    });
  }
  // ---- палец вместо мыши
  touchMode() {
    this.touchOn = true;
    this.$.warn.querySelector('.how').textContent =
      'Игра сохраняется сама. Держи телефон боком. Слева веди пальцем, чтобы идти, до упора — бежать. Справа веди, чтобы смотреть.';
    this.$['s-sens'].parentElement.firstChild.textContent = 'Взгляд';
  }
  // ---- кнопки
  act(a) {
    const g = this.g,
      s = g.story;
    if (/^(ok|new|cont|res)$/.test(a)) g.touch?.full();
    if (a === 'ok') this.okay?.();
    else if (a === 'new') {
      if (s.hasSave() && !this.sure) {
        this.sure = true;
        const b = this.$.menu.querySelector('[data-a=new]');
        b.textContent = 'Начать заново? Сохранение сотрётся';
        setTimeout(() => {
          b.textContent = 'Новая игра';
          this.sure = false;
        }, 4000);
        return;
      }
      this.menu(false);
      g.newGame();
    } else if (a === 'cont') {
      this.menu(false);
      g.continueGame();
    } else if (a === 'set' || a === 'cred') {
      this.sub_ = a;
      this.on(a);
      this.$[a].querySelector('input,button')?.focus();
    } else if (a === 'back') {
      this.on(this.sub_, false);
      this.sub_ = null;
      (this.$.pause.classList.contains('on') ? this.$.pause : this.$.menu).querySelector('button:not(:disabled)').focus();
    } else if (a === 'res') g.resume();
    else if (a === 'last') {
      this.on('pause', false);
      g.continueGame();
    } else if (a === 'quit') {
      this.on('pause', false);
      g.toMenu();
    }
  }
  menu(v) {
    this.on('menu', v);
    if (v) {
      const c = this.$.menu.querySelector('[data-a=cont]'),
        has = this.g.story.hasSave();
      c.style.display = has ? '' : 'none';
      this.hud(false);
      setTimeout(() => (has ? c : this.$.menu.querySelector('[data-a=new]')).focus(), 60);
    }
  }
  pause(v) {
    this.on('pause', v);
    if (v) {
      this.$.pause.querySelector('[data-a=last]').disabled = !this.g.story.hasSave();
      this.$.pause.querySelector('button').focus();
    } else {
      this.on('set', false);
      this.sub_ = null;
    }
  }
  settingsUI() {
    for (const k of ['volume', 'sens', 'bright']) {
      const i = this.$['s-' + k],
        o = i.nextElementSibling,
        f = () => {
          o.textContent = Math.round(settings[k] * 100) + '%';
        };
      i.value = settings[k];
      f();
      i.addEventListener('input', () => {
        setSetting(k, +i.value);
        f();
      });
    }
    const seg = (k, opts) => {
      const b = this.$['s-' + k];
      b.innerHTML = opts.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('');
      const f = () => {
        for (const x of b.children) x.setAttribute('aria-pressed', String(settings[k]) === x.dataset.v);
      };
      b.addEventListener('click', e => {
        const v = e.target.dataset?.v;
        if (v === undefined) return;
        e.preventDefault();
        setSetting(k, v === 'true' ? true : v === 'false' ? false : v);
        f();
      });
      f();
    };
    seg(
      'quality',
      Object.entries(QUALITY).map(([k, q]) => [k, q.name])
    );
    seg('sharp', [
      ['auto', 'Авто'],
      ['0.75', '75%'],
      ['1', '100%'],
      ['1.5', '150%'],
    ]);
    seg('fps', [
      [true, 'Есть'],
      [false, 'Нет'],
    ]);
    seg('subs', [
      [true, 'Есть'],
      [false, 'Нет'],
    ]);
    seg('flashes', [
      [true, 'Обычные'],
      [false, 'Слабые'],
    ]);
  }
  // ---- игровой слой
  hud(v) {
    this.show('hud', v);
    this.hudOn = v;
  }
  prompt(t) {
    if (t === this.pt) return;
    this.pt = t;
    if (t) this.$.prompt.innerHTML = `<kbd>E</kbd>${esc(t)}`;
    this.show('prompt', !!t);
    this.$.dot.classList.toggle('hit', !!t);
  }
  sub(who, text, sec, code) {
    if (!who) {
      this.show('subs', 0);
      this.subT = 0;
      return;
    }
    if (!settings.subs) return;
    const s = this.$.subs;
    s.innerHTML = `<b>${esc(who)}</b>${esc(text)}`;
    s.classList.toggle('it', 'CDN'.includes(code));
    this.show('subs', 1);
    this.subT = sec;
    this.lastSub = text;
  }
  goal(t) {
    if (!t || t === this.gt) return;
    this.gt = t;
    this.$.goal.innerHTML = `<small>Цель</small>${esc(t)}`;
    this.show('goal', 1);
    this.goalT = 7;
  }
  hint(t, sec = 5) {
    if (!t) return;
    if (this.touchOn) t = TOUCH_HINT.reduce((s, [a, b]) => s.replace(a, b), t);
    this.$.hint.innerHTML = t.replace(/\[(.+?)\]/g, '<kbd>$1</kbd>');
    this.show('hint', 1);
    this.hintT = sec;
    this.lastHint = t;
  }
  saved() {
    this.show('save', 1);
    this.saveT = 1.8;
  }
  keys(list) {
    const k = this.$.keys;
    if (list && this.touchOn) k.innerHTML = list.map(([a, b]) => touchKey(a, b)).join('');
    else if (list) k.innerHTML = list.map(([a, b]) => `<span><kbd>${esc(a)}</kbd>${esc(b)}</span>`).join('');
    this.show('keys', !!list);
  }
  slots(html) {
    if (html !== null) this.$.slots.innerHTML = html;
    this.show('slots', html !== null);
  }
  doc(d) {
    if (d && this.touchOn)
      this.$.doc.innerHTML = `<h3>${esc(d.title || '')}</h3><p>${esc(d.text || '')}</p><div class="k">${d.act ? `<button data-k="use">${esc(d.act)}</button>` : ''}${d.flip ? '<button data-k="right">Перевернуть</button>' : '<span>Вращай пальцем</span>'}<button data-k="pause">Убрать</button></div>`;
    else if (d)
      this.$.doc.innerHTML = `<h3>${esc(d.title || '')}</h3><p>${esc(d.text || '')}</p><div class="k">${d.act ? `<span><kbd>E</kbd>${esc(d.act)}</span>` : ''}${d.flip ? '<span><kbd>A</kbd><kbd>D</kbd>Перевернуть</span>' : '<span>Мышь: вращать</span>'}${d.act ? '' : '<span><kbd>E</kbd>Убрать</span>'}</div>`;
    this.docOn = d;
    this.show('doc', !!d);
  }
  ask(list, sel) {
    if (list)
      this.$.ask.innerHTML = list
        .map(
          (o, i) =>
            `<div role="option" data-k="${i + 1}" class="${i === sel ? 'sel' : ''} ${o.off ? 'no' : ''}">${i + 1}. ${esc(o.t)}${o.off ? ' <small>(' + esc(o.off) + ')</small>' : ''}</div>`
        )
        .join('');
    this.show('ask', !!list);
  }
  title(t, big) {
    const d = this.$.title.firstChild;
    if (t) {
      d.textContent = t;
      d.className = big ? 'big' : '';
      this.on('title');
      requestAnimationFrame(() => {
        d.style.opacity = 1;
      });
    } else {
      d.style.opacity = 0;
      this.on('title', false);
    }
    this.lastTitle = t || this.lastTitle;
  }
  dead(v) {
    this.on('dead', v);
  }
  skip(t) {
    if (t) this.$.skip.innerHTML = t;
    if (t) this.$.skip.dataset.k = 'skip';
    this.show('skip', !!t);
  }
  // счётчик кадров: среднее за полсекунды и самый долгий кадр
  fps(ms) {
    const f = (this.f ||= { n: 0, t: 0, top: 0 });
    f.n++;
    f.t += ms;
    f.top = Math.max(f.top, ms);
    if (f.t < 500) return;
    if (settings.fps) {
      const e = this.g.engine;
      this.$.fps.textContent = `${Math.round((f.n * 1000) / f.t)} FPS, дольше всего ${Math.round(f.top)} мс, ${e.w}×${e.h}`;
    }
    this.$.fps.hidden = !settings.fps;
    f.n = f.t = f.top = 0;
  }
  // какая видеокарта досталась браузеру: на ноутбуках он часто берёт встроенную
  gpu() {
    const { name, kind } = this.g.engine.gpu(),
      n = this.$.set.querySelector('.gpu'),
      how = 'Windows: Параметры → Система → Дисплей → Графика → добавь браузер → «Высокая производительность», потом перезапусти его.';
    n.textContent = !name
      ? ''
      : kind === 'soft'
        ? `Браузер рисует процессором (${name}), поэтому всё тормозит. Включи в его настройках «Использовать аппаратное ускорение» и перезапусти.`
        : kind === 'weak'
          ? `Видеокарта: ${name}. Это встроенная. Если в компьютере есть мощная, отдай её браузеру. ${how}`
          : `Видеокарта: ${name}`;
    return kind;
  }
  tick(dt) {
    this.g.touch?.tick();
    const g = this.g,
      busy = !!(g.inspect?.o || g.focus?.on || g.bagOpen || g.paused);
    if (busy !== this.busy) this.root.classList.toggle('busy', (this.busy = busy));
    for (const [k, id] of [
      ['subT', 'subs'],
      ['goalT', 'goal'],
      ['hintT', 'hint'],
      ['saveT', 'save'],
    ])
      if (this[k] > 0 && (this[k] -= dt) <= 0) this.show(id, 0);
    if (this.rolling) {
      this.ry -= dt * this.app.clientHeight * 0.055;
      const m = this.$.roll.firstChild;
      m.style.transform = `translate(-50%, ${this.ry}px)`;
      if (this.ry < -m.offsetHeight - 40) this.endRoll();
    }
  }
  // ---- сумка: вещи, записки, улики и мысли
  bag(v) {
    if (v) {
      const S = this.g.S,
        [a, b, c] = ['a', 'b', 'c'].map(k => this.$.bag.querySelector('.' + k));
      a.innerHTML =
        '<h3>Вещи</h3>' +
        (S.items.length
          ? S.items
              .map(
                i =>
                  `<div class="it ${ITEMS[i].main ? 'main' : ''}">${esc(ITEMS[i].name)}<small>${esc(this.touchOn ? ITEMS[i].text.replace('F — включить', 'Кнопка справа') : ITEMS[i].text)}</small></div>`
              )
              .join('')
          : '<p class="ev">Пусто</p>');
      b.innerHTML =
        '<h3>Записки и снимки</h3>' +
        S.notes
          .map(n => `<button data-n="${n}">${esc(NOTES[n].title)}${NOTES[n].frame ? ': ' + esc(NOTES[n].text.split('\n')[0]) : ''}</button>`)
          .join('');
      c.innerHTML =
        `<h3>Что известно</h3><p>${esc(objective(S))}</p>` +
        thoughts(S)
          .map(t => `<p class="ev">${esc(t)}</p>`)
          .join('') +
        `<h3>Улики: ${S.ev.length} из 6</h3>` +
        (S.ev.length
          ? S.ev.map(k => `<p class="cnt">${esc(EVIDENCE[k])}</p>`).join('')
          : '<p class="ev">Чем настоящая Лера отличается от той, что зовёт из леса?</p>');
      b.onclick = e => {
        const n = e.target.closest('[data-n]')?.dataset.n;
        if (n) {
          this.g.closeBag();
          this.g.story.read(n, true);
        }
      };
    }
    this.on('bag', v);
  }
  roll(onEnd) {
    const m = this.$.roll.firstChild;
    m.innerHTML = '<h2>Дом лесника</h2>' + CREDITS.map(([h, t]) => `<b>${esc(h)}</b>${esc(t)}`).join('') + '<b>Спасибо, что дошёл до дороги</b>';
    this.on('roll');
    this.ry = this.app.clientHeight;
    this.rolling = true;
    this.rollEnd = onEnd;
    this.skip('<kbd>Пробел</kbd>В меню');
  }
  endRoll() {
    if (!this.rolling) return;
    this.rolling = false;
    this.on('roll', false);
    this.skip(null);
    const f = this.rollEnd;
    this.rollEnd = null;
    f?.();
  }
}
