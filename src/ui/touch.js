// Сенсорное управление: левая половина экрана — джойстик, правая — взгляд, короткое касание — действие.
import { TOUCH } from '../core/settings.js';

const R = 46,
  RUN = 1.45; // дальше этого радиуса — бег
const ICON = {
  use: 'M9 21c-2-2-4-5-5-7 1-1 2.500-.5 3.500 1V6c0-1.700 2.500-1.700 2.500 0V4.500c0-1.700 2.500-1.700 2.500 0V6c0-1.600 2.500-1.600 2.500 0v2c0-1.500 2.300-1.500 2.300 0v7c0 3-1.300 4.500-2.300 6z',
  torch: 'M8 3h8v3l-2 3v11h-4V9L8 6zM8 6h8M12 12v2',
  crouch: 'M12 3v11M7.500 10l4.500 4.500 4.500-4.500M5 20h14',
  inv: 'M5 9h14v11H5zM9 9V6c0-3 6-3 6 0v3M5 14h14',
  pause: 'M9 5v14M15 5v14',
};
const NAME = { use: 'Взять или открыть', torch: 'Фонарик', crouch: 'Присесть', inv: 'Вещи и записки', pause: 'Пауза' };

export class Touch {
  constructor(g, app) {
    this.g = g;
    this.app = app;
    const r = (this.root = document.createElement('div'));
    r.id = 'touch';
    r.innerHTML =
      '<div class="pad"></div><div class="stick"><i></i></div>' +
      Object.keys(ICON)
        .map(k => `<button class="b ${k}" data-t="${k}" aria-label="${NAME[k]}"><svg viewBox="0 0 24 24"><path d="${ICON[k]}"/></svg></button>`)
        .join('');
    app.querySelector('#ui').before(r);
    this.pad = r.firstChild;
    this.stick = r.children[1];
    this.fit();
    addEventListener('resize', () => this.fit());
    addEventListener('orientationchange', () => setTimeout(() => this.fit(), 250));
    if (TOUCH) this.enable();
    else addEventListener('touchstart', () => this.enable(), { once: true, passive: true });
  }
  enable() {
    if (this.on) return;
    this.on = true;
    const g = this.g,
      I = g.input;
    I.touch = true;
    this.app.classList.add('touch');
    this.fit();
    this.ptr = new Map();
    const p = this.pad;
    p.addEventListener('pointerdown', e => {
      e.preventDefault();
      p.setPointerCapture?.(e.pointerId);
      const [x, y] = this.at(e),
        calm = g.player.mode === 'play' && !g.inspect.o && !g.focus.on;
      const stick = calm && x < this.app.clientWidth * 0.42 && ![...this.ptr.values()].some(q => q.stick);
      this.ptr.set(e.pointerId, { x, y, x0: x, y0: y, t: performance.now(), far: 0, stick });
      if (stick) this.move(0, 0, x, y);
    });
    p.addEventListener('pointermove', e => {
      const q = this.ptr.get(e.pointerId);
      if (!q) return;
      const [x, y] = this.at(e);
      q.far = Math.max(q.far, Math.hypot(x - q.x0, y - q.y0));
      if (q.stick) this.move((x - q.x0) / R, (y - q.y0) / R, q.x0, q.y0);
      else {
        const k = g.inspect.o ? 1.3 : g.focus.on ? 1.5 : 2.5;
        I.on.look?.((x - q.x) * k, (y - q.y) * k);
      }
      q.x = x;
      q.y = y;
    });
    const up = e => {
      const q = this.ptr.get(e.pointerId);
      if (!q) return;
      this.ptr.delete(e.pointerId);
      if (q.stick) this.rest();
      // касание без движения — то же, что E; у панели и с вещью в руках для этого есть кнопки
      if (e.type === 'pointerup' && q.far < 9 && performance.now() - q.t < 260 && !g.inspect.o && !g.focus.on) I.on.use?.();
    };
    p.addEventListener('pointerup', up);
    p.addEventListener('pointercancel', up);
    // кнопки срабатывают сразу при касании: в погоне ждать, пока палец поднимется, некогда
    this.root.addEventListener('pointerdown', e => {
      const k = e.target.closest('[data-t]')?.dataset.t;
      if (!k) return;
      e.preventDefault();
      if (k === 'crouch') {
        if (I.down.has('crouch')) I.down.delete('crouch');
        else I.down.add('crouch');
      } else I.on[k]?.();
    });
    // подсказки в интерфейсе работают как кнопки
    g.ui.root.addEventListener('click', e => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (!k) return;
      if (k === 'skip') g.scenes.skip();
      else if (/^\d$/.test(k)) g.focus.key(k);
      else I.on[k]?.();
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      this.rest();
      if (g.ready && I.capture) g.pause();
    });
    for (const ev of ['gesturestart', 'dblclick']) addEventListener(ev, e => e.preventDefault());
    g.ui.touchMode();
  }
  // координаты касания в осях игры: при вертикальном телефоне картинка повёрнута на четверть
  at(e) {
    return this.rot ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY];
  }
  move(x, y, cx, cy) {
    const I = this.g.input,
      l = Math.hypot(x, y),
      run = l > RUN && y < -0.6,
      k = l > 1 ? 1 / l : 1;
    I.stick = l > 0.16 ? { x: x * k, y: y * k } : null;
    if (run) {
      I.down.add('run');
      I.down.delete('crouch');
    } else I.down.delete('run');
    const s = this.stick;
    s.style.cssText = `left:${cx}px;top:${cy}px;opacity:1`;
    s.classList.toggle('run', run);
    s.firstChild.style.transform = `translate(${x * k * R}px,${y * k * R}px)`;
  }
  rest() {
    this.g.input.stick = null;
    this.g.input.down.delete('run');
    this.stick.style.opacity = 0;
  }
  fit() {
    const w = innerWidth,
      h = innerHeight,
      s = this.app.style;
    this.rot = !!this.on && h > w;
    this.app.classList.toggle('rot', this.rot);
    s.width = this.rot ? h + 'px' : '';
    s.height = this.rot ? w + 'px' : '';
    this.g.engine.dirty = true;
  }
  // полный экран даётся только по нажатию, отказ не мешает
  full() {
    if (!this.on || document.fullscreenElement) return;
    try {
      document.documentElement
        .requestFullscreen?.({ navigationUI: 'hide' })
        ?.then(() => screen.orientation?.lock?.('landscape'))
        ?.catch(() => {});
    } catch {
      /* без полного экрана игра тоже работает */
    }
  }
  tick() {
    if (!this.on) return;
    const g = this.g,
      m = g.player.mode,
      play = g.ui.hudOn && !g.cut && (m === 'play' || m === 'hide') && !g.inspect.o && !g.focus.on && !g.paused;
    if (play !== this.play) {
      this.root.classList.toggle('play', (this.play = play));
      if (!play && this.g.input.stick) this.rest();
    }
    const c = g.input.down.has('crouch');
    if (c !== this.c) this.root.querySelector('.crouch').classList.toggle('sel', (this.c = c));
    const t = g.player.torchOn;
    if (t !== this.t) this.root.querySelector('.torch').classList.toggle('sel', (this.t = t));
    const h = !!g.ui.pt;
    if (h !== this.h) this.root.querySelector('.use').classList.toggle('sel', (this.h = h));
  }
}
