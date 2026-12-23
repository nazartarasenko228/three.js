// Звук: объёмные источники (HRTF), помещения, заслоны, погода, голоса с субтитрами и слои музыки.
import * as T from 'three';
import { settings, onSettings } from '../core/settings.js';
import { WEB } from '../core/packs.js';
import { clamp, damp, rng } from '../core/util.js';
import { VO, WHO } from '../story/voices.js';

const BASE = import.meta.env.BASE_URL + 'audio/';
const N = (p, n) => Array.from({ length: n }, (_, i) => p + (i + 1));
const SFX = [
  'boom',
  'breath_calm',
  'breath_scared',
  'car_night',
  'chain',
  'chime',
  'click',
  'cloth',
  'clunk',
  'cr_bones',
  'cr_bones2',
  'cr_breath',
  'cr_click',
  'cr_far',
  'cr_growl1',
  'cr_growl2',
  'cr_scream',
  'crash',
  ...N('creak', 5),
  'crow1',
  'crow2',
  'cupboard',
  'dead_hum',
  'door_close',
  'door_open1',
  'door_open2',
  'door_slam',
  ...N('drip', 3),
  'engine_drive',
  'engine_idle',
  'engine_rev',
  'engine_start',
  'fuse',
  'gasp',
  'gate',
  'gen_loop',
  'gen_start',
  'gen_stop',
  'gutter',
  'heart',
  'hiss',
  'hum',
  'keyin',
  'keys',
  'keys2',
  'knock',
  'knock_soft',
  'latch',
  'laugh',
  'locked',
  'metal1',
  'metal2',
  'metal_door',
  'owl',
  'paper',
  'paper2',
  'pour',
  'rain',
  'rain_roof',
  'rain_window',
  'safe_open',
  'skid',
  'slap',
  'starter',
  'static',
  ...N('step_big', 5),
  ...N('step_leaf', 6),
  ...N('step_mud', 6),
  ...N('step_stair', 5),
  ...N('step_stone', 5),
  ...N('step_wet', 5),
  ...N('step_wood', 6),
  'sting',
  'sting_soft',
  'tape_on',
  ...N('thunder', 4),
  'tick',
  'unlock',
  'whisper1',
  'whisper2',
  'winch',
  'wind',
  'wind_in',
  'wipers',
  'wood_pop',
  'wood_twist',
  'zap',
  'zip',
];
const MUSIC = ['calm', 'tension', 'chase', 'sorrow', 'menu', 'dawn'];
const GROUP = {
  door_open: N('door_open', 2),
  creak: N('creak', 5),
  drip: N('drip', 3),
  growl: N('cr_growl', 2),
  whisper: N('whisper', 2),
  thunder: N('thunder', 4),
  crow: N('crow', 2),
};

export class Audio {
  constructor(g) {
    this.g = g;
    this.buf = {};
    this.loops = new Set();
    this.voices = [];
    this.level = {};
    this.mood = null;
    this.t = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    const c = (this.c = new AC({ latencyHint: 'interactive' }));
    const gain = (v, to) => {
      const n = c.createGain();
      n.gain.value = v;
      n.connect(to);
      return n;
    };
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 5;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.22;
    this.comp.connect(c.destination);
    this.master = gain(0, this.comp);
    this.sfx = gain(1, this.master); // всё звучащее в мире
    this.amb = gain(1, this.master); // погода и фон
    this.vo = gain(1.15, this.master);
    this.mus = gain(0.8, this.master);
    this.muffle = c.createBiquadFilter(); // глушим мир во время обмороков
    // реверберация трёх видов помещений
    this.rev = { room: this.reverb(0.55, 5200, 1.7), cellar: this.reverb(1.7, 3000, 2.2), forest: this.reverb(2.3, 1900, 3.4) };
    this.send = gain(1, this.master);
    this.send.disconnect();
    this.wet = {};
    for (const k in this.rev) {
      this.wet[k] = gain(0, this.rev[k]);
      this.send.connect(this.wet[k]);
      this.rev[k].connect(this.master);
    }
    this.sfx.connect(this.send);
    this.vo.connect(this.send);
    onSettings(s => {
      this.master.gain.setTargetAtTime(this.muted ? 0 : s.volume * s.volume * 1.15, c.currentTime, 0.05);
    });
    const wake = () => {
      if (c.state !== 'running') c.resume().catch(() => {});
    };
    for (const e of ['pointerdown', 'keydown', 'touchstart']) addEventListener(e, wake, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) c.suspend().catch(() => {});
      else wake();
    });
  }
  reverb(sec, cut, pow) {
    const c = this.c,
      n = c.createConvolver(),
      L = Math.floor(c.sampleRate * sec),
      b = c.createBuffer(2, L, c.sampleRate),
      r = rng(91);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < L; i++) {
        const k = i / L,
          a = 1 - Math.exp((-2 * Math.PI * cut * (1 - k * 0.7)) / c.sampleRate);
        y += (r() * 2 - 1 - y) * a;
        d[i] = y * Math.pow(1 - k, pow) * (i < 200 ? i / 200 : 1);
      }
    }
    n.buffer = b;
    return n;
  }
  async load(track) {
    const file = async url => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    };
    let get = file;
    if (WEB) {
      // в лёгкой сборке все звуки лежат в одном файле, см. tools/web.mjs
      const e = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
      const root = import.meta.env.BASE_URL,
        pack = track(Promise.all([fetch(root + 'audio.json').then(r => r.json()), file(`${root}sounds.${e}`)]));
      get = async url => {
        const [index, all] = await pack,
          [at, n] = index[url.slice(BASE.length, -4)][e];
        return all.slice(at, at + n);
      };
    }
    const one = async (key, url) => {
      try {
        this.buf[key] = await this.c.decodeAudioData(await get(url));
      } catch (e) {
        console.error('звук не загрузился: ' + url, e);
      }
    };
    await Promise.all([
      ...SFX.map(n => track(one(n, `${BASE}sfx/${n}.ogg`))),
      ...Object.keys(VO).map(n => track(one('vo_' + n, `${BASE}vo/${n}.ogg`))),
      ...MUSIC.map(n => track(one('mus_' + n, `${BASE}music/${n}.ogg`))),
    ]);
  }
  pick(name) {
    const a = GROUP[name];
    return a ? a[(Math.random() * a.length) | 0] : name;
  }
  source(name, { rate = 1, loop = false } = {}) {
    const b = this.buf[this.pick(name)];
    if (!b) return null;
    const s = this.c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    s.loop = loop;
    return s;
  }
  // звук без места в пространстве
  ui(name, v = 1, o = {}) {
    if (this.muted) return null;
    const s = this.source(name, o);
    if (!s) return null;
    const g = this.c.createGain();
    g.gain.value = v;
    s.connect(g);
    g.connect(o.bus || this.sfx);
    s.start(this.c.currentTime + (o.delay || 0));
    return s;
  }
  chain(pos, o) {
    const c = this.c,
      p = c.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = o.ref ?? 1.6;
    p.rolloffFactor = o.roll ?? 1.25;
    p.maxDistance = 200;
    this.put(p, pos);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    const g = c.createGain();
    g.gain.value = o.v ?? 1;
    f.connect(g);
    g.connect(p);
    p.connect(o.bus || this.sfx);
    const block = o.occl === false ? 0 : this.block(pos);
    f.frequency.value = block ? (block > 1 ? 480 : 1100) : 19000;
    return { p, f, g, block };
  }
  put(p, v) {
    if (p.positionX) {
      p.positionX.value = v.x;
      p.positionY.value = v.y;
      p.positionZ.value = v.z;
    } else p.setPosition(v.x, v.y, v.z);
  }
  // 0 — слышно прямо, 1 — через стену, 2 — через этаж
  block(pos) {
    const e = this.ear,
      P = this.g.phys;
    if (!e || !P) return 0;
    const inA = this.g.lights.zoneAt(e),
      inB = this.g.lights.zoneAt(pos);
    if (inA === inB && !inA) return 0;
    const t = P.ray(e.x, e.y, e.z, pos.x, pos.y + 0.05, pos.z, k => k.noSight || k.tag === 'post');
    if (t > 0.97) return 0;
    return Math.abs(e.y - pos.y) > 1.9 && (inA || inB) ? 2 : 1;
  }
  at(name, pos, o = {}) {
    if (this.muted) return null;
    const s = this.source(name, { rate: (o.rate ?? 1) * (o.fix ? 1 : 0.95 + Math.random() * 0.1) });
    if (!s) return null;
    const h = this.chain(pos, o);
    if (h.block) h.g.gain.value *= h.block > 1 ? 0.5 : 0.72;
    s.connect(h.f);
    s.onended = () => h.p.disconnect();
    s.start(this.c.currentTime + (o.delay || 0));
    h.s = s;
    return h;
  }
  // длящийся звук: set(громкость), move(позиция), stop()
  loop(name, o = {}) {
    const c = this.c,
      L = { name, v: o.v ?? 1, cur: 0, pos: o.pos || null, k: o.k ?? 2.5, rate: o.rate ?? 1, dead: false };
    const s = this.source(name, { loop: true, rate: L.rate });
    if (!s) return { set() {}, move() {}, stop() {}, rateTo() {} };
    const g = c.createGain();
    g.gain.value = 0;
    s.connect(g);
    if (L.pos) {
      L.ch = this.chain(L.pos, { ...o, v: 1 });
      g.connect(L.ch.f);
    } else g.connect(o.bus || this.amb);
    s.start(0, Math.random() * s.buffer.duration * 0.9);
    L.set = v => {
      L.v = v;
    };
    L.move = p => {
      L.pos = p;
    };
    L.rateTo = r => {
      s.playbackRate.setTargetAtTime(r, c.currentTime, 0.15);
    };
    L.stop = (k = 3) => {
      L.v = 0;
      L.k = k;
      L.dead = true;
    };
    L.step = dt => {
      L.cur = damp(L.cur, L.v, L.k, dt);
      g.gain.setTargetAtTime(L.cur, c.currentTime, 0.03);
      if (L.ch) {
        this.put(L.ch.p, L.pos);
        if ((L.ot = (L.ot || 0) - dt) < 0) {
          L.ot = 0.25 + Math.random() * 0.1;
          const b = o.occl === false ? 0 : this.block(L.pos);
          L.ch.f.frequency.setTargetAtTime(b ? (b > 1 ? 420 : 1000) : 19000, c.currentTime, 0.12);
        }
      }
      if (L.dead && L.cur < 0.002) {
        s.stop();
        g.disconnect();
        L.ch?.p.disconnect();
        this.loops.delete(L);
      }
    };
    this.loops.add(L);
    return L;
  }
  step(surf, v) {
    const n = { wood: 6, stair: 5, leaf: 6, mud: 6, stone: 5 }[surf] || 6;
    const last = this.lastStep;
    let i;
    do i = 1 + ((Math.random() * n) | 0);
    while (i === last);
    this.lastStep = i;
    this.ui('step_' + surf + i, v, { rate: 0.94 + Math.random() * 0.12 });
    if ((surf === 'mud' || surf === 'stone') && this.g.zone == null && Math.random() < 0.3)
      this.ui('step_wet' + (1 + ((Math.random() * 5) | 0)), v * 0.5);
  }
  stepAt(surf, pos, v, big) {
    this.at((big ? 'step_big' : 'step_' + surf) + (1 + ((Math.random() * 5) | 0)), pos, { v, ref: 2.2 });
    if (big) this.at('step_' + surf + (1 + ((Math.random() * 5) | 0)), pos, { v: v * 0.8, ref: 2 });
  }
  thunder(delay, p) {
    this.ui('thunder', 0.35 + p * 0.55, { delay, bus: this.amb, rate: 0.85 + Math.random() * 0.25 });
  }
  // реплика: возвращает длительность; субтитр показывает интерфейс
  say(id, o = {}) {
    const [who, dur, text] = VO[id];
    const b = this.buf['vo_' + id];
    if (b && !this.muted) {
      const s = this.c.createBufferSource();
      s.buffer = b;
      s.playbackRate.value = o.rate ?? 1;
      const at = this.c.currentTime + (o.delay || 0);
      if (o.pos) {
        const h = this.chain(o.pos, { v: (o.v ?? 1) * 1.7, ref: o.ref ?? 2.6, roll: 1, bus: this.vo, occl: o.occl });
        let from = h.f;
        if (o.radio) from = this.tin(h.f);
        s.connect(from);
        s.onended = () => h.p.disconnect();
        this.voices.push({ s, h, pos: o.pos });
      } else {
        const g = this.c.createGain();
        g.gain.value = o.v ?? 1;
        s.connect(o.radio ? this.tin(g) : g);
        g.connect(this.vo);
        this.voices.push({ s });
      }
      s.start(at);
      const v = this.voices.at(-1);
      const end = s.onended;
      s.onended = () => {
        end?.();
        this.voices = this.voices.filter(x => x !== v);
      };
    }
    if (o.sub !== false) this.g.ui?.sub(o.who || WHO[who], text, dur + 0.5, who);
    this.duck = dur;
    return dur;
  }
  // узкая полоса старого динамика
  tin(to) {
    const c = this.c,
      h = c.createBiquadFilter(),
      l = c.createBiquadFilter(),
      w = c.createWaveShaper();
    h.type = 'highpass';
    h.frequency.value = 420;
    h.Q.value = 0.9;
    l.type = 'lowpass';
    l.frequency.value = 2700;
    l.Q.value = 1.1;
    const k = new Float32Array(257);
    for (let i = 0; i < 257; i++) {
      const x = i / 128 - 1;
      k[i] = Math.tanh(x * 2.6) * 0.8;
    }
    w.curve = k;
    h.connect(w);
    w.connect(l);
    l.connect(to);
    return h;
  }
  hush() {
    for (const v of this.voices)
      try {
        v.s.stop();
      } catch {
        /* уже доиграла */
      }
    this.voices = [];
    this.g.ui?.sub(null);
  }
  // музыка: смена дорожки по уровню опасности
  music(name, fade = 2.2, v = 1) {
    if (this.mood === name) {
      if (this.mu) this.mu.set(v);
      return;
    }
    this.mood = name;
    this.mu?.stop((1 / Math.max(0.3, fade)) * 2.4);
    this.mu = name ? this.loop('mus_' + name, { bus: this.mus, v, k: (1 / Math.max(0.3, fade)) * 2.2 }) : null;
  }
  // погода и воздух комнат; громкость зависит от того, где стоит игрок
  startWorld() {
    if (this.w) return;
    const w = (this.w = {});
    for (const n of ['rain', 'rain_roof', 'rain_window', 'wind', 'wind_in', 'dead_hum', 'hum']) w[n] = this.loop(n, { v: 0, k: 1.6 });
    w.gutter = this.loop('gutter', { pos: new T.Vector3(2.4, 0.4, 5.3), v: 0, ref: 1.4 });
    w.heart = this.loop('heart', { v: 0, bus: this.sfx, k: 3 });
    this.drip = 4;
    this.crow = 20;
  }
  stopWorld() {
    for (const k in this.w) this.w[k].stop(4);
    this.w = null;
  }
  update(dt) {
    const g = this.g,
      c = this.c,
      L = c.listener,
      e = g.engine.cam.getWorldPosition((this.ear ||= new T.Vector3())),
      f = g.engine.cam.getWorldDirection((this.fw ||= new T.Vector3()));
    this.t += dt;
    if (L.positionX) {
      const t = c.currentTime + 0.03;
      L.positionX.setTargetAtTime(e.x, t, 0.02);
      L.positionY.setTargetAtTime(e.y, t, 0.02);
      L.positionZ.setTargetAtTime(e.z, t, 0.02);
      L.forwardX.setTargetAtTime(f.x, t, 0.02);
      L.forwardY.setTargetAtTime(f.y, t, 0.02);
      L.forwardZ.setTargetAtTime(f.z, t, 0.02);
      L.upX.value = 0;
      L.upY.value = 1;
      L.upZ.value = 0;
    } else {
      L.setPosition(e.x, e.y, e.z);
      L.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
    for (const l of [...this.loops]) l.step(dt);
    for (const v of this.voices) if (v.h) this.put(v.h.p, v.pos);
    this.duck = Math.max(0, (this.duck || 0) - dt);
    const now = c.currentTime;
    this.mus.gain.setTargetAtTime(this.duck > 0 ? 0.42 : 0.8, now, 0.35);
    this.amb.gain.setTargetAtTime((this.duck > 0 ? 0.66 : 1) * (this.ambK ?? 1), now, 0.3);
    const z = g.zone?.name,
      wet = z === 'cellar' ? [0.04, 0.34, 0] : z ? [0.22, 0, 0] : [0, 0, 0.12];
    ['room', 'cellar', 'forest'].forEach((k, i) => this.wet[k].gain.setTargetAtTime(wet[i], now, 0.3));
    const w = this.w;
    if (!w) return;
    const r = g.weather.level,
      wi = clamp(g.weather.wind);
    let door = 0;
    if (z && z !== 'cellar') {
      const d = g.house?.doors.front;
      if (d && z === 'hall') door = d.a * clamp(1.2 - Math.hypot(e.x + 1.25, e.z - 4.5) / 6);
    }
    const out = z ? 0 : 1,
      small = z === 'shed' || z === 'booth';
    w.rain.set(r * (out * 0.62 + door * 0.4 + (small ? 0.32 : 0)));
    w.rain_roof.set(r * (z === 'attic' ? 0.85 : small ? 0.55 : z && z !== 'cellar' ? 0.22 : 0));
    w.rain_window.set(r * (z && z !== 'cellar' && z !== 'attic' && !small ? 0.26 : 0));
    w.wind.set(out * (0.24 + wi * 0.3) + door * 0.12);
    w.wind_in.set(z && z !== 'cellar' ? (z === 'attic' ? 0.3 : 0.14) : 0);
    w.dead_hum.set(z === 'cellar' ? 0.3 : 0);
    w.hum.set(g.S?.flags.power && z && z !== 'attic' ? 0.05 : 0);
    w.gutter.set(r * 0.5);
    w.heart.set(clamp(g.player.fear * 1.15 - 0.12) * 0.85);
    w.heart.rateTo(0.85 + g.player.fear * 0.55);
    if ((this.drip -= dt) < 0) {
      this.drip = 1.6 + Math.random() * 5;
      if (z === 'cellar')
        this.at('drip', new T.Vector3(e.x + Math.random() * 6 - 3, -2.2, clamp(e.z + Math.random() * 6 - 3, -4, 4)), { v: 0.55, occl: false });
    }
    if ((this.crow -= dt) < 0) {
      this.crow = 35 + Math.random() * 60;
      if (!z && g.player.fear < 0.2) {
        const a = Math.random() * 6.28;
        this.at(Math.random() < 0.6 ? 'owl' : 'crow', new T.Vector3(e.x + Math.cos(a) * 28, 9, e.z + Math.sin(a) * 28), { v: 0.55, ref: 9 });
      } else if (z && z !== 'cellar')
        this.at('creak', new T.Vector3(e.x + Math.random() * 6 - 3, e.y + 1.8, e.z + Math.random() * 6 - 3), { v: 0.35, occl: false });
    }
  }
  silence(v) {
    this.muted = v;
    this.master.gain.setTargetAtTime(v ? 0 : settings.volume ** 2 * 1.15, this.c.currentTime, 0.1);
  }
}
