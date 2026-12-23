// Сюжет: состояние, сохранения, события, реакции на действия игрока. Порядок находок не важен.
import * as T from 'three';
import { NOTES, objective } from './texts.js';
import { VO } from './voices.js';
import { F, HOUSE, WELL, pathDist } from '../world/layout.js';
import { clamp } from '../core/util.js';

const KEY = 'dom-lesnika.save',
  B = HOUSE.base,
  A = HOUSE.attic,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const fresh = () => ({ v: 1, items: ['torch'], notes: ['letter'], ev: [], flags: {}, done: {}, deaths: 0, chases: 0, time: 0, pos: null });
export class Story {
  constructor(g) {
    this.g = g;
    this.co = [];
    this.S = g.S = fresh();
    this.interactions();
    this.triggers = this.makeTriggers();
  }
  // ---- сопрограммы: yield секунды | yield () => условие
  run(gen, tag = '') {
    const it = typeof gen === 'function' ? gen.call(this) : gen;
    const c = { it, w: 0, tag };
    this.co.push(c);
    return c;
  }
  stop(tag) {
    this.co = tag ? this.co.filter(c => c.tag !== tag) : [];
  }
  running(tag) {
    return this.co.some(c => c.tag === tag);
  }
  step(dt) {
    for (const c of [...this.co]) {
      if (!this.co.includes(c)) continue;
      if (typeof c.w === 'function') {
        if (!c.w()) continue;
        c.w = 0;
      } else if ((c.w -= dt) > 0) continue;
      const r = c.it.next();
      if (r.done) this.co = this.co.filter(x => x !== c);
      else c.w = r.value ?? 0;
    }
  }
  say(id, o) {
    const d = this.g.audio?.say(id, o) ?? VO[id][1];
    this.spoke = this.g.time + d;
    return d;
  }
  *line(id, o, gap = 0.35) {
    yield () => this.g.time > (this.spoke || 0);
    yield this.say(id, o) + gap;
  }
  once(k) {
    if (this.S.done[k]) return false;
    this.S.done[k] = 1;
    return true;
  }
  mind(id, k = id) {
    if (this.once('vo_' + k)) this.run(this.line(id), 'mind');
  }
  // ---- сохранение
  hasSave() {
    try {
      return !!localStorage.getItem(KEY);
    } catch {
      return !!this.mem;
    }
  }
  save(force) {
    const g = this.g,
      c = g.creature;
    if (!force && (c.state === 'chase' || c.state === 'attack' || g.player.mode === 'cut')) {
      this.pend = true;
      return;
    }
    this.pend = false;
    const p = g.player;
    if (p.mode !== 'hide') this.S.pos = [p.pos.x, p.pos.y, p.pos.z, p.yaw].map(v => +v.toFixed(3));
    this.S.torch = p.torchOn;
    this.mem = JSON.stringify(this.S);
    try {
      localStorage.setItem(KEY, this.mem);
    } catch {
      /* приватный режим: держим в памяти */
    }
    g.ui?.saved();
  }
  read_() {
    let s = null;
    try {
      s = localStorage.getItem(KEY);
    } catch {
      /* нет доступа */
    }
    try {
      return JSON.parse(s || this.mem || 'null');
    } catch {
      return null;
    }
  }
  clearSave() {
    this.mem = null;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* память */
    }
  }
  // начать с состояния S
  begin(S) {
    const g = this.g;
    this.stop();
    g.audio?.hush();
    this.S = g.S = Object.assign(fresh(), S);
    g.creature.vanish();
    g.director.reset(30);
    g.director.hold = 0;
    g.director.song = null;
    g.cut = null;
    g.cutCam = null;
    g.chaseStamina = false;
    g.lights.keyOverride = null;
    const p = g.player;
    p.leaveHide();
    g.focus.close();
    g.inspect.close();
    p.hands.wantL = 'downL';
    p.hands.wantR = 'downR';
    p.hands.show = true;
    p.lookK = 1;
    p.slow = 1;
    p.crouch = 0;
    p.stamina = 1;
    p.shake = 0;
    g.engine.fx.red = 0;
    g.engine.fx.blur = 0;
    g.engine.fx.sepia = 0;
    g.weather.sky.material.uniforms.uDawn.value = 0;
    g.weather.skyK = 1;
    g.weather.fogBase = null;
    g.weather.rain = 1;
    g.weather.wind = 0.6;
    g.weather.auto = true;
    this.pend = false;
    this.spoke = 0;
    this.gone = 0;
    g.set.restoreCar();
    g.set.sync(this.S);
    g.ui?.dead(false);
    g.ui?.title(null);
    g.ui?.ask(null);
    this.asking = null;
    g.ui?.goal(null);
    this.goal = null;
    const q = this.S.pos || [0.35, g.phys.floorAt(0.35, 61.3, 3).y, 61.3, 0.35];
    p.teleport(q[0], q[1], q[2], q[3]);
    p.torchOn = false;
    if (this.S.torch) p.toggleTorch(true, true);
    p.mode = 'play';
    g.zone = g.lights.zoneAt(V(q[0], q[1] + 1.6, q[2]));
    if (this.S.flags.final) this.run(this.finalRoad, 'final');
  }
  // ---- поймали
  caught() {
    const g = this.g,
      p = g.player,
      c = g.creature;
    if (this.dying) return;
    this.dying = true;
    this.stop();
    g.focus.close();
    g.inspect.close();
    g.ui?.ask(null);
    this.asking = null;
    if (p.hidden) p.leaveHide();
    p.mode = 'cut';
    p.hands.show = false;
    g.audio?.hush();
    g.audio?.at('cr_scream', c.head, { v: 1.2, ref: 6 });
    g.audio?.ui('sting', 0.7);
    g.director.extra = 1;
    const L = p.light,
      cam = g.engine.cam,
      from = cam.quaternion.clone(),
      pos = cam.position.clone();
    let t = 0;
    {
      const d = V().copy(p.pos).sub(c.pos).setY(0);
      const l = d.length() || 1;
      c.pos.copy(p.pos).addScaledVector(d, -1.05 / l);
      c.pos.y = p.pos.y;
      c.yaw = Math.atan2(d.x, d.z);
      c.wantHunch = 0.9;
      c.hunch = 0.9;
      c.sync();
      c.a.play('attack', 0.08, 0.9, true);
      c.a.lookAt(g.engine.cam.getWorldPosition(V()));
      c.a.lookW = 1;
    }
    p.torchOn = true;
    g.cutCam = dt => {
      t += dt;
      const h = c.a.headPos();
      p.aimAt = h.clone().setY(h.y + 0.1);
      L.I = 5;
      const m = new T.Matrix4().lookAt(pos, h, V(0, 1, 0));
      const q = new T.Quaternion().setFromRotationMatrix(m);
      const k = clamp(t / 0.22);
      cam.quaternion.copy(from).slerp(q, k * k * (3 - 2 * k));
      cam.position.copy(pos).add(V(Math.sin(t * 61) * 0.02, -clamp(t - 0.35, 0, 1) * 0.6 + Math.sin(t * 47) * 0.02, 0));
    };
    this.run(function* () {
      yield 0.42;
      p.aimAt = null;
      g.audio?.ui('slap', 0.9);
      g.engine.fx.red = 1;
      yield 0.28;
      g.engine.fx.fade = 1;
      g.audio?.ui('gasp', 0.6);
      g.ui?.dead(true);
      yield 2.8;
      const s = this.read_() || fresh();
      s.deaths = (this.S.deaths || 0) + 1;
      this.S.deaths = s.deaths;
      this.dying = false;
      this.mem = JSON.stringify(s);
      try {
        localStorage.setItem(KEY, this.mem);
      } catch {
        /* память */
      }
      this.begin(s);
      this.run(function* () {
        yield* this.fadeIn(1.2);
      });
    });
  }
  *fadeIn(sec) {
    const fx = this.g.engine.fx;
    fx.fade = 1;
    for (let t = 0; t < sec; t += 1 / 60) {
      fx.fade = 1 - t / sec;
      yield 0;
    }
    fx.fade = 0;
  }
  *fadeOut(sec) {
    const fx = this.g.engine.fx;
    for (let t = 0; t < sec; t += 1 / 60) {
      fx.fade = t / sec;
      yield 0;
    }
    fx.fade = 1;
  }
  // ---- вещи и записки
  has(k) {
    return this.S.items.includes(k) || !!this.S.flags['in_' + k];
  }
  give(k, snd = 'keys') {
    if (this.S.items.includes(k)) return;
    this.S.items.push(k);
    this.g.audio?.ui(snd, 0.7);
    this.mainCheck();
  }
  take(k) {
    this.S.items = this.S.items.filter(i => i !== k);
  }
  evidence(k) {
    if (this.S.ev.includes(k)) return;
    this.S.ev.push(k);
    this.g.audio?.ui('sting_soft', 0.18);
    this.g.ui?.hint('Улика записана. [Tab]', 3.5);
  }
  read(id, again) {
    const n = NOTES[id],
      g = this.g,
      S = this.S,
      was = S.notes.includes(id);
    if (!was) S.notes.push(id);
    const w = g.set.paper[id];
    const keep = n.frame || ['drawing', 'flyer', 'radiolog', 'egorletter', 'fusenote', 'diary', 'towerlog'].includes(id);
    if (w && !again) {
      w.userData.hidden = true;
      w.visible = false;
    }
    if (n.ev && !n.evBack) this.evidence(n.ev);
    g.inspect.open({
      title: n.title,
      text: n.text,
      back: n.back,
      obj: g.papers.mesh(id, 0.13),
      flat: true,
      dist: Math.max(0.2, n.h * 1.32, n.w * 1.2),
      start: [-0.35, 0.1, 0],
      onBack: () => {
        if (n.ev && n.evBack) this.evidence(n.ev);
      },
      onClose: () => {
        if (w && !again && keep) {
          w.userData.hidden = false;
        }
        if (!was || id === 'letter') this.afterRead(id, was);
      },
    });
  }
  afterRead(id, was) {
    if (was) return;
    if (id === 'flyer') this.mind('flyer');
    if (id === 'drawing') this.mind('drawing');
    if (id === 'photo84') this.mind('photo84');
    if (id === 'letter') return;
    if (NOTES[id].ev) this.save();
  }
  mainCheck() {
    const f = this.S.flags,
      all = ['carkeys', 'battery', 'canister'].every(k => this.has(k));
    const n = ['carkeys', 'battery', 'canister'].filter(k => this.has(k)).length;
    if (n >= 2 && !f.photocar) {
      f.photocar = true;
      this.wantCarPhoto = true;
    }
    if (all && !f.final) {
      f.final = true;
      this.run(function* () {
        yield* this.line('allitems');
        this.save();
      });
      this.run(this.finalRoad, 'final');
    }
  }
  // ---- двери
  door(d) {
    const g = this.g,
      S = this.S;
    if (d.locked) {
      const k = d.locked;
      if (S.items.includes(k)) {
        d.locked = null;
        this.take(k);
        g.audio?.at('keyin', d.pos, { v: 0.8 });
        g.audio?.at('unlock', d.pos, { v: 0.9, delay: 0.45 });
        if (k === 'studyKey') S.flags.study = true;
        if (k === 'basementKey') S.flags.basement = true;
        this.run(function* () {
          yield 0.8;
          d.swing(1, 3);
          yield 0.6;
          this.save();
        });
        return;
      }
      g.audio?.at('locked', d.pos, { v: 0.9 });
      g.noise(d.pos, 3, 'door');
      this.mind('locked');
      g.ui?.hint(
        k === 'power'
          ? 'Держат изнутри'
          : k === 'basementKey'
            ? 'Заперто. Замочная скважина маленькая, под детский ключ'
            : k === 'cellKey'
              ? 'Железо. Нужен ключ хозяина'
              : 'Заперто',
        3
      );
      return;
    }
    if (d.name === 'cell') {
      d.swing(d.t > 0.5 ? 0 : 1, 2.4);
      return;
    }
    d.swing(d.t > 0.5 ? 0 : 1, 4.2);
    if (d.name === 'front' && this.once('front'))
      this.run(function* () {
        yield 0.9;
        yield* this.line('door');
      });
  }
  unhide() {
    const p = this.g.player,
      h = p.hidden;
    if (!h) return;
    p.leaveHide();
    this.g.audio?.at(h.kind === 'bed' ? 'cloth' : 'cupboard', h.exit, { v: 0.7 });
    this.g.noise(h.exit, 2.5, 'door');
  }
  interactions() {
    const g = this.g,
      I = g.interact,
      S = () => this.S,
      f = () => this.S.flags,
      N = g.furnish.p.named,
      set = g.set;
    for (const d of g.doors)
      I.add('door_' + d.name, {
        pos: () => d.pos,
        r: 0.42,
        d: 1.9,
        free: false,
        label: () =>
          d.name === 'cell' && d.locked ? (S().items.includes('cellKey') ? 'Заглянуть в щель' : 'Железная дверь') : d.t > 0.5 ? 'Закрыть' : 'Открыть',
        on: () => !(d.name === 'cell' && f().lera),
        use: () => (d.name === 'cell' && d.locked ? this.cell() : this.door(d)),
      });
    for (const h of g.furnish.hides)
      I.add('hide_' + h.name, {
        pos: h.kind === 'bed' ? V(4.15, F + 0.42, -2.75) : V(h.eye.x, h.exit.y + 1.15, h.eye.z),
        r: h.kind === 'bed' ? 0.55 : 0.5,
        d: 1.9,
        free: h.kind === 'bed',
        label: h.kind === 'bed' ? 'Залезть под кровать' : 'Спрятаться в шкаф',
        use: () => {
          g.player.enterHide(h);
          g.audio?.ui(h.kind === 'bed' ? 'cloth' : 'cupboard', 0.7);
          if (g.creature.active && g.creature.dist() < 14) this.mind('hide');
        },
      });
    for (const id in set.paper) {
      const m = set.paper[id],
        n = NOTES[id];
      I.add('note_' + id, {
        pos: m.position,
        r: 0.16,
        pri: 0.25,
        on: () => !m.userData.hidden,
        label: n.frame || n.pola ? 'Посмотреть' : n.draw ? 'Посмотреть рисунок' : 'Прочитать',
        use: () => this.read(id),
      });
    }
    // машина
    const C = g.furnish.car,
      cp = (x, y, z) => {
        C.updateMatrixWorld(true);
        return V(x, y, z).applyMatrix4(C.matrixWorld);
      },
      hoodP = cp(0, 0.8, 1.75),
      doorP = cp(0.86, 0.85, 0.05),
      tankP = cp(-0.86, 0.85, -1.35);
    this.carP = { hoodP, doorP, tankP };
    I.add('hood', {
      pos: hoodP,
      r: 0.55,
      d: 2.0,
      self: 'car',
      on: () => !f().hood || S().items.includes('battery'),
      label: () => (S().items.includes('battery') ? 'Поставить аккумулятор' : 'Поднять капот'),
      use: () => this.hood(),
    });
    I.add('tank', {
      pos: tankP,
      r: 0.35,
      d: 2.0,
      self: 'car',
      on: () => S().items.includes('canister'),
      label: 'Залить бензин',
      use: () => this.fuel(),
    });
    I.add('car', {
      pos: doorP,
      r: 0.55,
      d: 2.0,
      self: 'car',
      label: () => (this.ready() ? 'Сесть за руль' : 'Осмотреть салон'),
      use: () => this.carDoor(),
    });
    // предметы и механизмы
    I.add('studyKey', {
      pos: set.studyKey.position,
      r: 0.14,
      pri: 0.3,
      grab: 1,
      on: () => !set.studyKey.userData.hidden,
      label: 'Взять ключ',
      use: () => {
        set.studyKey.userData.hidden = true;
        this.give('studyKey', 'keys2');
        g.ui?.hint('Ключ с биркой «кабинет»', 3.5);
        this.save();
      },
    });
    I.add('boombox', {
      pos: () =>
        V()
          .copy(N.boombox.position)
          .setY(N.boombox.position.y + 0.14),
      r: 0.24,
      on: () => !this.running('tape'),
      label: 'Включить кассету',
      use: () => this.run(this.tape, 'tape'),
    });
    I.add('matryoshka', {
      pos: V(N.matryoshka.position.x, N.matryoshka.position.y + 0.12, N.matryoshka.position.z),
      r: 0.16,
      pri: 0.2,
      grab: 1,
      on: () => !f().matr,
      label: 'Осмотреть матрёшку',
      use: () => g.puz.matr.open(),
    });
    I.add('safe', {
      pos: () => V(N.safe.position.x + 0.08, F + 0.58, N.safe.position.z + 0.42),
      r: 0.34,
      on: () => !f().safe,
      label: 'Набрать код',
      use: () => g.puz.safe.open(),
    });
    I.add('loot', {
      pos: () => g.puz.safe.loot.position,
      r: 0.2,
      pri: 0.3,
      grab: 1,
      free: true,
      on: () => f().safe && !this.has('carkeys') && g.puz.safe.a > 0.6,
      label: 'Взять ключи от машины',
      use: () => this.carKeys(),
    });
    I.add('bunch', {
      pos: () => g.puz.safe.keys.position,
      r: 0.16,
      free: true,
      on: () => f().safe && g.puz.safe.a > 0.6,
      label: 'Прочитать бирки',
      use: () => this.read('tags'),
    });
    I.add('fuses', {
      pos: () => g.puz.fuses.G.position,
      r: 0.28,
      on: () => !f().power,
      label: 'Щиток',
      use: () => {
        g.puz.fuses.open();
        if (!S().notes.includes('drawing') && this.once('fusehint')) g.ui?.hint('Порядок на рисунке в детской', 4);
      },
    });
    I.add('p305', {
      pos: () => g.puz.radio.c,
      r: 0.3,
      label: () => (f().power ? 'Рация' : 'Рация молчит'),
      use: () => {
        if (f().power) g.puz.radio.open();
        else {
          g.audio?.ui('click', 0.5);
          g.ui?.hint('Нет тока. Кабель тянется от сарая', 3.5);
        }
      },
    });
    I.add('lock', {
      pos: () => g.puz.padlock.G.position,
      r: 0.24,
      self: 'well',
      on: () => !f().well,
      label: 'Кодовый замок',
      use: () => g.puz.padlock.open(),
    });
    const wy = g.furnish.yard.wellY;
    I.add('winch', {
      pos: V(WELL.x, wy + 1.55, WELL.z),
      r: 0.62,
      d: 2.2,
      self: 'well',
      free: true,
      on: () => !!f().well && !f().winch && !this.running('winch'),
      label: 'Крутить ворот',
      use: () => this.run(this.winch, 'winch'),
    });
    I.add('can', {
      pos: () =>
        V()
          .copy(set.can.position)
          .setY(set.can.position.y + 0.2),
      r: 0.4,
      d: 2.2,
      self: 'well',
      free: true,
      pri: 0.3,
      grab: 1,
      on: () => f().winch && !this.has('canister'),
      label: 'Взять канистру',
      use: () => this.canister(),
    });
    I.add('battery', {
      pos: () =>
        V()
          .copy(N.battery.position)
          .setY(N.battery.position.y + 0.1),
      r: 0.28,
      grab: 1,
      on: () => !this.has('battery'),
      label: 'Снять аккумулятор',
      use: () => this.battery(),
    });
    I.add('clockH', { pos: V(-3.92, F + 1.6, 1.35), r: 0.24, label: 'Часы', use: () => this.clock('hall') });
    I.add('clockK', { pos: V(1.95, F + 1.72, 4.1), r: 0.26, label: 'Часы', use: () => this.clock('kitchen') });
    I.add('clockB', { pos: V(3.62, F + 0.5, -3.95), r: 0.14, label: 'Будильник', use: () => this.clock('bed') });
    I.add('egor', {
      pos: () => V(4.3, F + 1.15, 2.35),
      r: 0.5,
      d: 2.4,
      free: true,
      on: () => f().power && !f().egor && !this.running('egor'),
      label: 'Заговорить',
      noHand: 1,
      use: () => this.run(this.egorTalk, 'egor'),
    });
    I.add('samovar', {
      pos: () =>
        V()
          .copy(N.samovar.position)
          .setY(F + 0.98),
      r: 0.16,
      label: 'Самовар',
      use: () => g.ui?.hint(S().notes.includes('diary') ? 'В боку отражаюсь я. Один' : 'Начищен до блеска. В боку видно всю кухню', 3.5),
    });
    I.add('jacket', {
      pos: () => N.leraJacket.position,
      r: 0.3,
      label: 'Куртка',
      use: () => g.ui?.hint('Леркина куртка. Сухая. Она ушла отсюда не сама', 4),
    });
    I.add('kradio', {
      pos: () =>
        V()
          .copy(N.kitchenRadio.position)
          .setY(F + 0.85),
      r: 0.24,
      on: () => f().power && !this.running('kr'),
      label: 'Радиоприёмник',
      use: () => this.run(this.kitchenRadio, 'kr'),
    });
  }
  // ---- действия
  hood() {
    const g = this.g,
      f = this.S.flags;
    if (this.S.items.includes('battery')) {
      this.run(function* () {
        g.cut = 1;
        g.player.mode = 'ui';
        g.set.lidTo = 1;
        g.audio?.ui('metal1', 0.5);
        yield 0.7;
        g.player.hands.play('grab', 1.2);
        this.take('battery');
        f.in_battery = true;
        g.set.batCar.visible = true;
        g.audio?.ui('clunk', 0.8);
        yield 0.9;
        g.audio?.ui('zap', 0.25);
        yield 0.3;
        f.hood = true;
        g.set.lidTo = 0;
        yield 0.4;
        g.audio?.ui('metal2', 0.6);
        g.cut = null;
        g.player.mode = 'play';
        this.save(true);
        this.next();
      }, 'act');
      return;
    }
    this.run(function* () {
      g.audio?.ui('metal1', 0.6);
      g.set.lidTo = 1;
      f.hood = true;
      yield 1.0;
      yield* this.line('hood');
      this.save();
    });
  }
  fuel() {
    const g = this.g;
    this.run(function* () {
      g.cut = 1;
      g.player.mode = 'ui';
      g.player.hands.play('grab', 1.6);
      g.audio?.ui('pour', 0.8);
      yield 2.6;
      this.take('canister');
      this.S.flags.in_canister = true;
      g.audio?.ui('clunk', 0.4);
      g.cut = null;
      g.player.mode = 'play';
      this.save(true);
      this.next();
    }, 'act');
  }
  ready() {
    const f = this.S.flags;
    return f.in_battery && f.in_canister && this.S.items.includes('carkeys');
  }
  next() {
    const f = this.S.flags,
      n = [];
    if (!f.in_battery && this.S.items.includes('battery')) n.push('аккумулятор под капот');
    if (!f.in_canister && this.S.items.includes('canister')) n.push('бензин в бак, справа сзади');
    if (this.ready()) n.push('за руль');
    if (n.length) this.g.ui?.hint('Теперь: ' + n.join(', '), 5);
  }
  carDoor() {
    const g = this.g;
    if (this.ready()) {
      g.scenes.finale();
      return;
    }
    g.audio?.ui('latch', 0.6);
    if (!this.S.items.includes('carkeys')) {
      this.mind('nokeys');
      if (this.S.done.vo_nokeys) g.ui?.hint('Замок зажигания пуст', 3);
    } else this.next();
  }
  safeOpened() {
    const g = this.g;
    this.S.flags.safe = true;
    g.puz.safe.to = 1;
    g.audio?.at('safe_open', V(-1.2, F + 0.6, -3.5), { v: 1 });
    this.run(function* () {
      yield 1.0;
      yield* this.line('safe');
      this.save();
    });
  }
  carKeys() {
    const g = this.g;
    g.puz.safe.loot.userData.hidden = true;
    this.give('carkeys', 'keys');
    this.run(function* () {
      yield 0.4;
      yield* this.line('mykeys');
      this.save();
      if (!this.S.flags.final && this.once('knock')) this.run(this.knocks, 'knock');
    });
  }
  gotCellarKey() {
    this.S.flags.matr = true;
    this.give('basementKey', 'keys2');
    this.mind('matr');
    this.g.ui?.hint('Ключ от подвала. Низкая дверь в прихожей', 4);
    this.save();
  }
  digits() {
    if (this.S.flags.digits) return;
    this.S.flags.digits = true;
    this.g.ui?.hint('Замок на колодце: 4-1-9. [Tab]', 5);
    this.save(true);
  }
  wellOpened() {
    this.S.flags.well = true;
    this.g.puz.padlock.sync(true);
    this.g.ui?.hint('Цепь снята. Теперь ворот', 3.5);
    this.save();
  }
  *winch() {
    const g = this.g,
      p = g.player;
    p.mode = 'ui';
    g.cut = 1;
    const l = g.audio?.loop('winch', { v: 0.7, bus: g.audio.sfx, k: 8 });
    g.noise(p.pos, 11, 'winch');
    for (let t = 0; t < 4.2; t += 1 / 60) {
      g.set.canAt(-1.6 + 2.52 * Math.min(1, t / 4));
      p.shake = Math.max(p.shake, 0.05);
      yield 0;
    }
    l?.stop(8);
    g.set.canAt(0.92);
    this.S.flags.winch = true;
    p.mode = 'play';
    g.cut = null;
    g.audio?.ui('clunk', 0.5);
    this.save();
  }
  canister() {
    const g = this.g;
    g.set.can.userData.hidden = true;
    g.set.can.visible = false;
    g.set.rope.visible = false;
    this.give('canister', 'metal1');
    this.S.done.pola = 1;
    this.run(function* () {
      yield* this.line('canister');
      this.read('polaroid');
      yield () => !g.inspect.o;
      this.save();
    });
  }
  clock(k) {
    const g = this.g,
      S = this.S;
    S.done['clk_' + k] = 1;
    g.audio?.ui('tick', 0.5);
    const n = ['hall', 'kitchen', 'bed'].filter(q => S.done['clk_' + q]).length;
    if (n >= 2 && this.once('vo_clock')) this.run(this.line('clock'));
    else g.ui?.hint('Часы стоят. 4:17', 3.5);
  }
  fuseWrong() {
    const g = this.g;
    g.noise(g.player.pos, 60, 'bang');
    this.run(function* () {
      yield 0.5;
      yield* this.line('fusewrong');
    });
    g.director.extra = 0.6;
    g.audio?.at('cr_far', V(g.player.pos.x + 20, 2, g.player.pos.z + 14), { v: 0.9, ref: 8 });
  }
  // ---- свет загорается: первая встреча
  powerOn() {
    const g = this.g,
      S = this.S,
      set = g.set;
    if (S.flags.power) return;
    S.flags.power = true;
    set.sync(S);
    for (const d of ['front']) g.house.doors[d].set(0);
    this.run(function* () {
      g.audio?.ui('gen_start', 0.9);
      this.genLoop();
      for (const k of [1, 0, 1, 0, 1]) {
        g.furnish.lamps.shedE.mul = k;
        yield k ? 0.1 : 0.14;
      }
      g.furnish.lamps.shedE.mul = 1;
      yield 0.5;
      yield* this.line('fuseok', undefined, 0.1);
      // оно стоит в воротах сарая, пока игрок не обернётся
      const c = g.creature,
        at = V(25.2, 0, 1.6);
      at.y = g.phys.floorAt(at.x, at.z, 1).y;
      c.script = true;
      c.spawn(at, Math.PI, 'hold');
      c.script = true;
      c.wantHunch = 0.55;
      let t = 0;
      const seen = () => {
        const e = g.engine.cam,
          d = V(at.x, at.y + 2, at.z)
            .sub(e.getWorldPosition(V()))
            .normalize();
        return d.dot(e.getWorldDirection(V())) > 0.8;
      };
      yield () => (t += 1 / 60) > 14 || seen() || g.player.pos.z > -1.9;
      g.audio?.ui('sting', 0.85);
      g.weather.strike(1.1, 0.02);
      g.director.extra = 0.9;
      c.a.lookAt(g.engine.cam.getWorldPosition(V()));
      yield 0.75;
      const L = g.furnish.lamps.shedE,
        tk = g.player.torchOn;
      L.mul = 0;
      g.furnish.lamps.shed.mul = 0;
      if (tk) g.player.toggleTorch(false, true);
      g.audio?.ui('zap', 0.5);
      g.audio?.at('cr_bones', at, { v: 1 });
      yield 0.7;
      c.vanish();
      yield 0.35;
      L.mul = 1;
      g.furnish.lamps.shed.mul = 1;
      if (tk) g.player.toggleTorch(true, true);
      this.goalNow();
      g.director.reset(38);
      this.save(true);
      yield 2;
      g.ui?.hint('Оно слышит бег и видит свет. [Ctrl] — тихо, [F] — погасить фонарь', 7);
    }, 'power');
  }
  genLoop() {
    const g = this.g;
    if (this.gen || !g.audio) return;
    this.gen = g.audio.loop('gen_loop', { pos: V(27.5, 0.9, -5.3), v: 0.8, ref: 2.4, bus: g.audio.sfx });
  }
  // ---- аккумулятор: лампа гаснет, шёпот голосом Андрея
  battery() {
    const g = this.g,
      p = g.player;
    if (this.running('dark')) return;
    this.run(function* () {
      if (this.once('vo_battery')) {
        yield* this.line('battery', undefined, 0.05);
      }
      g.cut = 1;
      g.audio?.ui('clunk', 0.8);
      g.audio?.ui('zap', 0.4);
      g.furnish.p.named.battery.userData.hidden = true;
      const tk = p.torchOn;
      if (tk) p.toggleTorch(false, true);
      g.furnish.lamps.cellar.on = false;
      g.furnish.lamps.cell.on = false;
      g.director.extra = 0.8;
      yield 1.6;
      g.audio?.at('step_big2', V(p.pos.x - 3, B, p.pos.z + 1.5), { v: 0.8 });
      yield 1.0;
      const back = V(p.pos.x + Math.sin(p.yaw) * 0.55, p.pos.y + 1.7, p.pos.z + Math.cos(p.yaw) * 0.55);
      g.audio?.at('cr_breath', back, { v: 0.8, occl: false });
      yield 0.7;
      this.say('c_light', { pos: back, v: 0.8, occl: false });
      yield 2.4;
      const c = g.creature,
        q = V(-4.0, B, 3.6);
      c.spawn(q, 1.4, 'hold');
      c.script = true;
      c.wantHunch = 1;
      c.hunch = 1;
      c.a.lookAt(g.engine.cam.getWorldPosition(V()));
      g.furnish.lamps.cell.on = true;
      p.toggleTorch(true, true);
      p.flick = 0.4;
      g.audio?.ui('sting', 0.6);
      yield 0.55;
      p.toggleTorch(false, true);
      yield 0.4;
      c.vanish();
      g.audio?.stepAt('stair', V(-4.9, F - 1, 1.5), 0.8, true);
      yield 0.35;
      g.audio?.stepAt('stair', V(-4.9, F, 0.6), 0.8, true);
      yield 0.4;
      p.toggleTorch(true, true);
      g.cut = null;
      this.give('battery', 'metal2');
      g.director.reset(45);
      this.save(true);
      this.dark = true;
    }, 'dark');
  }
  *tape() {
    const g = this.g,
      N = g.furnish.p.named.boombox.position,
      at = V(N.x, N.y + 0.15, N.z),
      o = { pos: at, ref: 3, radio: true, occl: false };
    g.audio?.at('tape_on', at, { v: 1 });
    const h = g.audio?.loop('hiss', { pos: at, v: 0.35, ref: 1.5, bus: g.audio.sfx });
    yield 1.1;
    for (const [id, gap] of [
      ['l_tape1', 0.7],
      ['l_tape2', 1.3],
      ['c_tea', 1.2],
      ['l_tape3', 0.4],
    ])
      yield this.say(id, { ...o, who: id === 'c_tea' ? 'Из леса' : 'Лера' }) + gap;
    h?.stop(6);
    g.audio?.at('click', at, { v: 0.8 });
    this.evidence('tape');
    this.S.flags.tape = true;
    this.save();
  }
  *kitchenRadio() {
    const g = this.g,
      N = g.furnish.p.named.kitchenRadio.position,
      at = V(N.x, N.y + 0.12, N.z);
    g.audio?.at('click', at, { v: 0.8 });
    const h = g.audio?.loop('static', { pos: at, v: 0.35, ref: 1.2, bus: g.audio.sfx });
    yield 1.4;
    yield this.say(this.once('kr1') ? 'n_count' : 'n_papa', { pos: at, radio: true, who: 'Радио', occl: false }) + 0.6;
    h?.stop(6);
    g.audio?.at('click', at, { v: 0.6 });
  }
  // ---- Егор на кухне
  *egorTalk() {
    const g = this.g,
      E = g.actors.egor,
      eye = g.engine.cam,
      o = { pos: V(4.2, F + 1.25, 2.35), ref: 3.5, occl: false };
    g.cut = 1;
    g.director.song = 'sorrow';
    g.director.songV = 0.45;
    E.lookAt(eye.getWorldPosition(V()));
    const live = () => E.lookAt(eye.getWorldPosition(V()));
    yield 0.7;
    E.play('sittalk', 0.5);
    yield this.say('e_1', o) + 0.5;
    live();
    yield this.say('a_where') + 0.5;
    yield this.say('e_2', o) + 0.6;
    live();
    yield this.say('e_3', o) + 0.5;
    g.audio?.at('keys2', o.pos, { v: 0.8 });
    yield this.say('e_4', o) + 0.3;
    this.give('cellKey', 'keys2');
    live();
    yield this.say('e_5', o) + 0.4;
    E.play('sit', 0.6);
    this.S.flags.egor = true;
    g.cut = null;
    g.director.song = null;
    this.goalNow();
    this.save();
  }
  *knocks() {
    const g = this.g,
      d = g.house.doors.front,
      at = V(-1.25, F + 1.2, 4.9);
    yield 7;
    yield () => g.zone && ['hall', 'study', 'kitchen', 'bedroom'].includes(g.zone.name) && g.creature.state !== 'chase' && !g.cut;
    if (d.t > 0.5) d.slam();
    yield 1.2;
    g.audio?.at('knock', at, { v: 1, ref: 2.4 });
    yield 3;
    yield this.say('n_papa', { pos: at, v: 1 }) + 1.5;
    g.audio?.at('knock_soft', at, { v: 1, ref: 2.4 });
    yield 2.2;
    this.say('c_out2', { pos: at, v: 0.9 });
  }
  // ---- железная дверь
  cell() {
    const g = this.g,
      S = this.S,
      d = g.house.doors.cell,
      x = 2.65,
      L = g.actors.lera;
    S.flags.cellSeen = true;
    const eye = [x, B + 1.51, 0.42];
    g.focus.open({
      eye,
      look: [x + 0.02, B + 1.49, -0.8],
      fov: 40,
      keys: [
        ['W S', 'Выбрать'],
        ['E', 'Сказать'],
        ['Esc', 'Отойти'],
      ],
      onLook: (dx, dy) => {
        this.askY = (this.askY || 0) + dy;
        if (Math.abs(this.askY) > 46) {
          this.pickAsk(Math.sign(this.askY));
          this.askY = 0;
        }
      },
      onKey: k => {
        if (k === 'forward' || k === 'back') this.pickAsk(k === 'forward' ? -1 : 1);
        else if (k === 'use') this.doAsk();
        else if (/^\d$/.test(k)) {
          this.sel = clamp(+k - 1, 0, (this.asking?.length || 1) - 1);
          this.doAsk();
        }
      },
      onClose: () => {
        g.ui?.ask(null);
        this.asking = null;
        this.stop('cell');
        d.slot.position.y = 1.5;
        g.director.song = null;
        L.lookAt(null);
        L.play('idle2', 0.6);
      },
    });
    g.director.song = 'sorrow';
    g.director.songV = 0.5;
    g.audio?.at('metal1', V(x, B + 1.5, 0), { v: 0.6 });
    this.run(function* () {
      for (let t = 0; t < 0.4; t += 1 / 60) {
        d.slot.position.y = 1.5 + (t / 0.4) * 0.155;
        yield 0;
      }
      L.place(2.72, B, -0.95, 0.05);
      L.play('idle', 0.5);
      L.lookAt(V(...eye));
      const o = { pos: V(x, B + 1.45, -0.7), ref: 3, occl: false, who: 'Голос за дверью' };
      if (this.once('cell1')) {
        yield this.say('l_cell1', o) + 0.3;
        yield this.say('celldoor') + 0.3;
        yield this.say('l_cell2', o) + 0.3;
        yield this.say('l_cell3', o) + 0.3;
      }
      this.menuAsk(o);
    }, 'cell');
  }
  proof() {
    return this.S.ev.length >= 4 && this.S.ev.includes('apple');
  }
  menuAsk(o) {
    const S = this.S,
      ok = this.proof();
    this.askO = o;
    this.asking = [
      { id: 'name', t: 'Как тебя зовут?' },
      { id: 'song', t: 'Спой колыбельную' },
      {
        id: 'apple',
        t: 'Что лежит под яблоней?',
        off: S.ev.includes('apple') ? (ok ? null : `улик мало: ${S.ev.length} из 4`) : 'о чём её спросить?',
      },
    ];
    if (S.done.proved)
      this.asking.push(
        S.items.includes('cellKey') ? { id: 'open', t: 'Открыть дверь' } : { id: 'open', t: 'Открыть дверь', off: 'нужен ключ Егора' }
      );
    this.asking.push({ id: 'go', t: 'Уйти' });
    this.sel = S.done.proved ? 3 : ok ? 2 : 0;
    this.g.ui?.ask(this.asking, this.sel);
  }
  pickAsk(d) {
    if (!this.asking) return;
    this.sel = clamp(this.sel + d, 0, this.asking.length - 1);
    this.g.audio?.ui('tick', 0.2);
    this.g.ui?.ask(this.asking, this.sel);
  }
  doAsk() {
    const a = this.asking?.[this.sel],
      g = this.g,
      o = this.askO;
    if (!a) return;
    if (a.off) {
      g.audio?.ui('locked', 0.4);
      if (a.id === 'apple') {
        this.mind('notsure');
        g.ui?.hint('Нужно знать, как отличить её голос от чужого. Улики в доме, у колодца, на чердаке', 4.5);
      }
      return;
    }
    if (a.id === 'go') {
      g.focus.close();
      return;
    }
    this.asking = null;
    g.ui?.ask(null);
    g.audio?.ui('tick', 0.3);
    if (a.id === 'open') {
      g.focus.close();
      this.run(this.freeLera, 'free');
      return;
    }
    this.run(function* () {
      if (a.id === 'apple') {
        yield this.say('ask') + 1.1;
        yield this.say('l_apple', o) + 0.9;
        this.S.done.proved = 1;
        g.ui?.hint('Этого оно слышать не могло', 4);
        this.save(true);
      } else {
        yield this.say(a.id === 'name' ? 'l_name' : 'l_song', o) + 0.6;
        if (this.once('ns_' + a.id)) yield this.say('notsure') + 0.2;
      }
      this.menuAsk(o);
    }, 'cell');
  }
  *freeLera() {
    const g = this.g,
      d = g.house.doors.cell,
      L = g.actors.lera,
      S = this.S;
    g.cut = 1;
    g.director.hold = 1;
    d.slot.position.y = 1.655;
    g.director.song = 'sorrow';
    g.director.songV = 0.7;
    g.audio?.at('keyin', d.pos, { v: 0.9 });
    yield 0.5;
    g.audio?.at('unlock', d.pos, { v: 1 });
    yield 0.6;
    d.locked = null;
    S.flags.lera = true;
    this.take('cellKey');
    d.swing(1, 1.8);
    const at = () => L.headPos(V());
    const say = id => this.say(id, { pos: at(), ref: 3, occl: false, who: 'Лера' });
    L.show();
    L.place(2.75, B, -1.6, 0.05);
    L.play('idle', 0.4);
    yield 1.3;
    L.lookAt(g.engine.cam.getWorldPosition(V()));
    yield say('l_free') + 0.7;
    yield this.say('cometocar') + 0.4;
    yield say('l_free2') + 0.4;
    this.save(true);
    g.cut = null;
    L.lookAt(null);
    const path = g.nav.path(V(2.65, B, -1.0), V(-1.25, 0, 9));
    L.play('walk', 0.4, 1.15);
    g.director.song = null;
    let i = 0;
    const p = V(2.75, B, -1.6);
    while (i < path.length) {
      const n = path[i],
        e = V(n.x - p.x, 0, n.z - p.z),
        l = e.length(),
        st = 1.75 / 60;
      if (l < 0.1) {
        i++;
        continue;
      }
      p.addScaledVector(e, Math.min(1, st / l));
      p.y += (n.y - p.y) * Math.min(1, st / l);
      const y = Math.atan2(e.x, e.z);
      this.ly = (this.ly ?? 0) + Math.atan2(Math.sin(y - (this.ly ?? 0)), Math.cos(y - (this.ly ?? 0))) * 0.14;
      L.place(p.x, p.y, p.z, this.ly);
      for (const q of g.doors) if (q.t < 0.5 && !q.locked && Math.abs(q.y - p.y) < 1.5 && Math.hypot(q.c[0] - p.x, q.c[1] - p.z) < 1.1) q.swing(1, 4);
      if ((this.lst = (this.lst || 0) + st) > 0.72) {
        this.lst = 0;
        g.audio?.stepAt(p.y < -0.5 ? 'stone' : 'wood', p, 0.4);
      }
      if (p.distanceTo(g.player.pos) > 11 || g.nav.layerOf(p) === 'out') break;
      yield 0;
    }
    L.show(false);
    g.director.hold = 0;
    g.director.reset(40);
  }
  // ---- события мира
  makeTriggers() {
    const g = this.g,
      P = g.player,
      zone = n => g.zone?.name === n,
      S = () => this.S,
      f = () => this.S.flags,
      look = (p, c = 0.86) => {
        const e = g.engine.cam;
        return V().copy(p).sub(e.getWorldPosition(V())).normalize().dot(e.getWorldDirection(V())) > c;
      };
    const play = () => P.mode === 'play' && !g.cut;
    return [
      [
        'tut1',
        () => play() && !f().entered,
        function* () {
          yield 1.2;
          g.ui?.hint('[W][A][S][D] — идти, мышь — смотреть', 5);
          yield 5.5;
          if (!P.torchOn) g.ui?.hint('[F] — фонарик', 5);
          let t = 0;
          yield () => P.torchOn || (t += 1 / 60) > 9;
          if (P.torchOn) this.mind('flash');
          yield 3;
          if (!f().hood) g.ui?.hint('[E] — взаимодействие. Осмотри машину: капот, салон', 6);
          yield () => f().hood || P.pos.z < 52;
          yield 6;
          g.ui?.hint('[Tab] — вещи, записки и что делать дальше', 5);
          yield 9;
          g.ui?.hint('[Shift] — бежать, [Ctrl] — присесть', 5);
        },
      ],
      [
        'light',
        () => play() && P.pos.z < 49 && !f().entered,
        function* () {
          yield* this.line('light');
        },
      ],
      [
        'glimpse',
        () => play() && P.pos.z < 39 && P.pos.z > 24 && !f().entered,
        function* () {
          const c = g.creature,
            a = V(-3.5, 0, P.pos.z - 19),
            b = V(10, 0, P.pos.z - 23);
          a.y = g.terrain.y(a.x, a.z);
          g.audio?.at('step_leaf3', a, { v: 1, ref: 6 });
          g.audio?.at('cr_bones2', a, { v: 0.7, ref: 6 });
          c.spawn(g.nav.near(a), 1.6, 'hold');
          c.script = true;
          c.goTo(b);
          g.director.extra = 0.35;
          let t = 0;
          while ((t += 1 / 60) < 8 && c.path.length && c.dist() > 9) {
            c.move(1 / 60, 2.6);
            yield 0;
          }
          c.vanish();
        },
      ],
      [
        'enter',
        () => play() && zone('hall'),
        function* () {
          f().entered = true;
          this.goalNow();
          this.save();
          yield 4;
          if (!f().power) yield* this.line('nopower');
        },
      ],
      [
        'whisper1',
        () => play() && zone('bedroom') && !f().power,
        function* () {
          yield 5;
          g.audio?.at('creak3', V(-1, A + 0.2, 1), { v: 0.9, occl: false });
          yield 1.4;
          g.audio?.stepAt('wood', V(0.5, A, 0.5), 0.6, true);
          yield 0.8;
          g.audio?.stepAt('wood', V(1.6, A, 0.2), 0.6, true);
        },
      ],
      [
        'back',
        () => play() && f().power && zone('hall'),
        function* () {
          this.goalNow();
          g.audio?.at('whisper', V(-1.5, F + 1.4, -0.3), { v: 0.6, occl: false });
          yield 1.5;
          if (!f().chairs && !zone('kitchen')) g.set.chairsMoved();
        },
      ],
      [
        'mirror',
        () =>
          play() &&
          f().power &&
          zone('hall') &&
          !this.running('power') &&
          this.S.done.back &&
          P.pos.distanceTo(V(-1.48, F, 0)) < 2.5 &&
          look(g.furnish.mirrorAt, 0.9) &&
          !g.creature.active,
        function* () {
          const c = g.actors.creature,
            m = P.pos;
          yield 0.5;
          const mx = g.furnish.mirrorAt.x,
            d = m.z + 0.49,
            z = Math.min(3.7, m.z + 1.35),
            side = m.x > mx ? -0.2 : 0.2,
            at = V(clamp(m.x + (mx + side - m.x) * (1 + (z + 0.49) / d), -3.7, 0), F, z);
          /* точка, которую из этого места видно в зеркале сбоку от себя */ g.furnish.mirror.before = () => {
            c.show();
            c.a_ = 1;
            g.creature.hunch = 0.75;
            c.place(at.x, at.y, at.z, Math.PI);
            c.m.traverse(o => {
              if (o.isMesh) o.layers.set(3);
            });
            return 1;
          };
          c.show();
          c.play('idle', 0);
          c.lookAt(V(m.x, F + 1.5, m.z));
          g.furnish.mirror.after = () => {};
          c.m.traverse(o => {
            if (o.isMesh) {
              o.layers.set(3);
              o.castShadow = false;
            }
          });
          g.audio?.ui('sting', 0.7);
          g.director.extra = 0.75;
          yield 1.15;
          c.m.traverse(o => {
            if (o.isMesh) {
              o.layers.set(0);
              o.layers.enable(2);
              o.castShadow = true;
            }
          });
          c.show(false);
          c.lookAt(null);
          g.furnish.mirror.before = g.furnish.mirror.after = null;
          g.furnish.lamps.hallE.mul = 0.1;
          yield 0.15;
          g.furnish.lamps.hallE.mul = 1;
          yield 1.6;
          yield* this.line('mirror');
        },
      ],
      [
        'window',
        () =>
          play() &&
          f().power &&
          zone('kitchen') &&
          f().egor &&
          S().done.egorleft &&
          P.pos.x < 4.2 &&
          look(V(5.5, F + 1.45, 2.1), 0.8) &&
          !g.creature.active,
        function* () {
          const c = g.creature,
            at = V(6.45, 0, 2.15);
          at.y = g.phys.floorAt(at.x, at.z, 1).y;
          c.spawn(at, -Math.PI / 2, 'hold');
          c.script = true;
          c.wantHunch = 0.72;
          c.hunch = 0.72;
          c.a.lookAt(g.engine.cam.getWorldPosition(V()));
          yield 0.2;
          g.weather.strike(1.15, 0.1);
          g.audio?.ui('sting', 0.65);
          g.director.extra = 0.8;
          yield 0.8;
          g.weather.strike(0.9, 1.2);
          yield 0.35;
          c.vanish();
          g.director.reset(25);
        },
      ],
      [
        'egorleft',
        () => play() && f().egor && !zone('kitchen') && P.pos.distanceTo(V(3, F, 2)) > 5.5,
        function* () {
          f().egorGone = true;
          g.actors.egor.show(false);
          g.furnish.lamps.egorTable.on = false;
          g.furnish.lamps.egorTable.mesh.userData.hidden = true;
          g.house.doors.kitchen.set(0.15);
          yield 0;
        },
      ],
      [
        'rock',
        () => play() && f().power && zone('bedroom'),
        function* () {
          g.set.rockA = 1.4;
          const r = g.furnish.p.named.rocking.position;
          for (let i = 0; i < 4; i++) {
            g.audio?.at('creak' + (1 + (i % 3)), r, { v: 0.5 });
            yield 1.2;
          }
          g.audio?.at('laugh', V(2.4, F + 0.6, -5.4), { v: 0.5 });
        },
      ],
      [
        'frontopen',
        () => f().power && zone('attic') && P.mode !== 'cut',
        function* () {
          yield 6;
          if (g.creature.state === 'chase') return;
          const d = g.house.doors.front;
          if (d.t < 0.5) {
            g.audio?.at('door_open1', d.pos, { v: 1 });
            d.swing(1, 1.4, true);
          }
          yield 6;
          const at = V(2.5, 1.4, 8.5);
          yield this.say('c_out1', { pos: at, v: 1, ref: 4 });
        },
      ],
      [
        'cellar',
        () => play() && zone('cellar') && P.pos.y < -1.6 && !f().lera,
        function* () {
          yield 2.5;
          const at = V(2.65, B + 1.1, -0.2);
          g.audio?.at('knock_soft', at, { v: 1, ref: 2.2 });
          yield 2.6;
          if (!f().cellSeen) g.audio?.at('knock_soft', at, { v: 1, ref: 2.2 });
        },
      ],
      [
        'tower',
        () => play() && P.pos.z < -24 && P.pos.z > -46 && f().power && !f().final,
        function* () {
          if (!f().egorGone && !f().egor) return;
          const E = g.actors.egor,
            { x, y, z } = this.seen(P.pos, Math.atan2(-10 - P.pos.x, P.pos.z - 14 - P.pos.z), 15, 2.2);
          E.show();
          E.play('lantern', 0);
          E.place(x, y, z, Math.atan2(P.pos.x - x, P.pos.z - z));
          g.set.carry(true);
          yield 0.8;
          yield this.say('e_far', { pos: V(x, y + 1.6, z), ref: 9, v: 1.1, occl: false }) + 1.2;
          g.set.hand.on = false;
          yield 0.5;
          g.set.carry(false);
          E.show(false);
        },
      ],
      [
        'wellkid',
        () => play() && f().power && Math.hypot(P.pos.x - WELL.x, P.pos.z - WELL.z) < 5 && !f().well,
        function* () {
          yield 1.5;
          g.audio?.at('laugh', V(WELL.x, g.furnish.yard.wellY - 1.2, WELL.z), { v: 0.8, ref: 2.2, occl: false });
        },
      ],
      [
        'smell',
        () => play() && f().egor && zone('hall') && S().time > 0 && S().done.window && g.creature.state !== 'chase',
        function* () {
          yield 20;
          if (zone('hall') || zone('study')) this.say(['c_alive', 'c_out2'][0], { pos: V(-2.2, A + 0.6, 1.5), v: 0.9 });
        },
      ],
    ].map(([id, when, run]) => ({ id, when, run }));
  }
  goalNow() {
    const o = objective(this.S);
    if (o !== this.goal) {
      this.goal = o;
      this.g.ui?.goal(o);
    }
  }
  bounds() {
    const g = this.g,
      z = g.player.pos.z;
    if (z > 60 && this.once('vo_road')) this.run(this.line('road_back'));
    else if ((this.bT || 0) < g.time) {
      this.bT = g.time + 8;
      g.ui?.hint(z > 60 ? 'Дорога пустая. Без машины не уйти' : 'Дальше бурелом. Не пройти', 3);
    }
  }
  // ---- последняя дорога: погоня, Егор держит Существо
  *finalRoad() {
    const g = this.g,
      P = g.player,
      c = g.creature,
      E = g.actors.egor;
    g.director.hold = 1;
    if (c.active && c.state !== 'attack') c.vanish();
    this.goalNow();
    yield 0.5;
    const f = this.S.flags;
    if (g.actors.lera.root.visible && f.lera && !this.running('free')) g.actors.lera.show(false);
    yield () => P.pos.z > 13 && g.nav.layerOf(P.pos) === 'out' && !g.cut && P.mode === 'play';
    if (P.pos.z < 40) {
      const { x: ex, y: ey, z: ez } = this.seen(P.pos, 0, 10.5, 1.3);
      E.root.scale.setScalar(1);
      E.show();
      E.play('lantern', 0);
      E.place(ex, ey, ez, Math.atan2(P.pos.x - ex, P.pos.z - ez));
      g.set.carry(true);
      g.director.song = 'tension';
      g.director.songV = 0.7;
      const dE = this.say('e_nastya', { pos: V(ex, ey + 1.6, ez), ref: 9, v: 1.2, occl: false });
      yield dE * 0.7;
      const s = g.nav.near(P.pos.z > 26 ? V(P.pos.x + 1, 0, P.pos.z - 19) : V(8.6, 0, -0.5));
      c.spawn(s, 0, 'chase');
      c.script = true;
      g.chaseStamina = true;
      g.audio?.at('cr_scream', c.head, { v: 1.3, ref: 9 });
      g.director.song = 'chase';
      g.director.songV = 1;
      g.ui?.hint('Беги к машине!', 4);
      let t = 0;
      while (true) {
        const d = c.dist();
        if ((t += 1 / 60) > 0.35) {
          t = 0;
          const sp = c.speed;
          c.goTo(P.pos);
          c.speed = sp;
        }
        c.move(1 / 60, clamp(3.5 + (d - 8) * 0.3, 3.0, 6.2));
        c.a.lookAt(g.engine.cam.getWorldPosition((this.lp ||= V())));
        if (d < 1.15 && P.mode !== 'ui') {
          c.grab();
          return;
        }
        if (P.pos.z > 47 || (P.pos.z > 40 && d > 26)) break;
        yield 0;
      }
      // Егор выходит между ними
      const k = this.seen(P.pos, Math.atan2(c.pos.x - P.pos.x, c.pos.z - P.pos.z), 7.5, 0);
      E.place(k.x, k.y, k.z, Math.atan2(c.pos.x - k.x, c.pos.z - k.z));
      this.say('e_nastya2', { pos: V(k.x, k.y + 1.6, k.z), ref: 9, v: 1.2, occl: false });
      let w = 0;
      while ((w += 1 / 60) < 3 && c.pos.distanceTo(k) > 2.1) {
        if (Math.floor(w * 60) % 20 === 0) c.goTo(k);
        c.move(1 / 60, 3.4);
        yield 0;
      }
      c.path = [];
      c.speed = 0;
      c.anim(0);
      c.a.lookAt(V(k.x, k.y + 1.7, k.z));
      g.director.song = 'tension';
      g.director.songV = 0.8;
      this.save(true);
      f.held = true;
    }
    this.goalNow();
    this.next();
    if (f.lera) this.leraAtCar();
    let t = 0;
    const slow = 1 + Math.min(2, this.S.deaths || 0) * 0.3;
    const lim = 62 * slow;
    let half = false;
    yield () => {
      t += 1 / 60;
      if (!half && t > 9 && P.pos.z > 50 && !f.lera) {
        half = true;
        this.say('c_out3', { pos: V(P.pos.x - 6, 2, P.pos.z - 16), ref: 8, v: 1 });
      }
      return t > lim || g.scenes.on;
    };
    if (g.scenes.on) return;
    // время вышло: оно идёт к машине
    if (g.set.carrying) {
      g.audio?.at('cr_growl1', c.active ? c.head : V(P.pos.x, 2, P.pos.z - 20), { v: 1.2, ref: 9 });
      yield 1;
      E.play('death', 0.2, 1, true);
      g.set.hand.on = false;
      yield 1.6;
      g.set.carry(false);
    }
    if (!c.active) c.spawn(g.nav.near(V(P.pos.x, 0, P.pos.z - 26)), 0, 'chase');
    c.script = true;
    c.set('chase');
    g.director.song = 'chase';
    g.audio?.at('cr_scream', c.head, { v: 1.2, ref: 9 });
    let u = 1;
    while (!g.scenes.on) {
      const d = c.dist();
      if ((u += 1 / 60) > 0.35) {
        u = 0;
        const sp = c.speed;
        c.goTo(P.pos);
        c.speed = sp;
      }
      c.move(1 / 60, 3.1);
      if (d < 1.2 && !this.running('act')) {
        c.grab();
        return;
      }
      yield 0;
    }
  }
  // место, которое игрок видит целиком: без стволов и крон на линии взгляда. dir — куда смотреть, want — желаемое расстояние
  seen(from, dir, want, off) {
    const g = this.g,
      ex = from.x,
      ey = from.y + 1.6,
      ez = from.z;
    let best = null,
      bs = -1e9;
    for (let d = want - 2.5; d <= want + 3.5; d += 0.75)
      for (let a = -0.6; a <= 0.6; a += 0.08) {
        const dx = Math.sin(dir + a) * d,
          dz = Math.cos(dir + a) * d,
          x = ex + dx,
          z = ez + dz,
          y = g.terrain.y(x, z),
          pd = pathDist(x, z);
        if (pd < off || g.phys.blocked(x, z, y, 0.5, 1.8, 0.3)) continue;
        let sc = -Math.abs(d - want) * 0.2 - Math.abs(pd - off) * 0.6 - Math.abs(a) * 1.5;
        for (const [ox, h] of [
          [0, 0.5],
          [0, 1.6],
          [-0.4, 1.1],
          [0.4, 1.1],
        ])
          if (g.phys.ray(ex, ey, ez, x + ox, y + h, z) < 0.99) sc -= 4;
        for (const t of g.forest.list) {
          const vx = t.x - ex,
            vz = t.z - ez,
            k = clamp((vx * dx + vz * dz) / (d * d));
          if (k > 0.1 && Math.hypot(vx - k * dx, vz - k * dz) < 2.3) sc -= 2;
        }
        if (sc > bs) {
          bs = sc;
          best = V(x, y, z);
        }
      }
    return best || g.nav.near(V(ex + Math.sin(dir) * want, 0, ez + Math.cos(dir) * want));
  }
  leraAtCar() {
    const g = this.g,
      L = g.actors.lera,
      p = V(-1.35, 0, 0.35).applyMatrix4(g.furnish.car.matrixWorld);
    p.y = g.phys.floorAt(p.x, p.z, p.y + 1.5).y;
    L.root.scale.setScalar(1);
    L.show();
    L.play('idle', 0);
    L.place(p.x, p.y, p.z, Math.atan2(g.player.pos.x - p.x, g.player.pos.z - p.z));
    L.lookAt(g.engine.cam.getWorldPosition(V()));
  }
  // ---- каждый шаг
  tick(dt) {
    const g = this.g,
      S = this.S;
    if (!g.scenes?.menu) S.time += dt;
    this.step(dt);
    if (this.dying || g.scenes?.on || g.scenes?.menu) return;
    for (const t of this.triggers)
      if (!S.done[t.id] && t.when()) {
        S.done[t.id] = 1;
        this.run(t.run, 't_' + t.id);
      }
    if (this.wantCarPhoto && g.zone?.name !== 'hall') {
      this.wantCarPhoto = false;
      const m = g.set.paper.photocar;
      m.userData.hidden = false;
    }
    if (this.pend && g.creature.state !== 'chase' && g.player.mode === 'play') this.save();
    this.goalNow();
    if (S.flags.power) this.genLoop();
    else if (this.gen) {
      this.gen.stop(4);
      this.gen = null;
    }
    if ((this.auto = (this.auto ?? 45) - dt) < 0) {
      this.auto = 45;
      if (
        g.creature.state !== 'chase' &&
        g.player.mode === 'play' &&
        !g.cut &&
        !this.running('power') &&
        !this.running('dark') &&
        !S.flags.final &&
        (!g.creature.active || g.creature.dist() > 12)
      )
        this.save();
    }
  }
}
