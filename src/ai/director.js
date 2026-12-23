// Режиссёр: когда и где ходит Существо, передышки, уровень страха, музыка, мерцание фонаря.
import { Vector3 } from 'three';
import { clamp, damp } from '../core/util.js';
import { F } from '../world/layout.js';

const V = (x, y, z) => new Vector3(x, y, z);
const RING = [
  [-8, 0],
  [-7.5, 7.5],
  [2.8, 8.2],
  [8.2, 3],
  [8.2, -4],
  [2.5, -7.4],
  [-4, -7.6],
].map(p => V(p[0], 0, p[1]));
const ROOMS = { hall: V(-1.4, F, 2.6), kitchen: V(1.6, F, 0.9), bedroom: V(1.6, F, -1.9), study: V(-3.2, F, -1.7) };
const FAR = [V(-20.5, 0, -8), V(-15, 0, -30), V(24, 0, 6), V(14, 0, -18), V(4, 0, 34), V(-24, 0, 14), V(30, 0, -14)];
export class Director {
  constructor(g) {
    this.g = g;
    this.calm = 0;
    this.fear = 0;
    this.visit = 0;
    this.hold = 0;
    this.fl = 0;
    this.since = 0;
  }
  get cr() {
    return this.g.creature;
  }
  reset(calm = 25) {
    this.calm = calm;
    this.fear = 0;
    this.visit = 70;
    this.rooms = null;
    this.g.player.fear = 0;
    this.g.player.flick = 1;
  }
  on() {
    const f = this.g.S.flags;
    return f.power && !f.final && !this.hold && !this.g.cut;
  }
  // пока в подвале горит лампа, оно туда не спускается
  allowed(p) {
    const L = this.g.nav.layerOf(p);
    return !(L === 'base' && this.g.furnish.lamps.cellar.on);
  }
  outside() {
    return V(-3.4, F, 0.4);
  }
  onState(s, old) {
    const g = this.g;
    if (s === 'chase') {
      g.chaseStamina = true;
      g.S.flags.chased = true;
      g.ui?.hint(g.S.chases ? null : 'Беги. Потеряет из виду — прячься: шкаф, под кровать.', 6);
      g.S.chases = (g.S.chases || 0) + 1;
    }
    if (old === 'chase' && s !== 'attack') {
      g.chaseStamina = false;
    }
    if (s === 'leave') this.calm = 40;
  }
  // выбор следующей точки патруля
  next(c) {
    const g = this.g,
      N = g.nav,
      p = g.player.pos,
      L = N.layerOf(p),
      my = N.layerOf(c.pos);
    let t;
    if (this.rooms?.length && my !== 'out') {
      t = ROOMS[this.rooms.shift()];
    } else if (this.calm > 0) {
      t = this.pickFar(p);
    } else if (L === 'out') {
      const a = Math.atan2(c.pos.x - p.x, c.pos.z - p.z) + (Math.random() - 0.5) * 2.2,
        r = 9 + Math.random() * 12;
      t = N.near(V(p.x + Math.sin(a) * r, 0, p.z + Math.cos(a) * r));
      if (N.layerOf(t) !== 'out') t = RING[(Math.random() * RING.length) | 0];
    } else if (this.visit <= 0) {
      this.visit = 130 + Math.random() * 60;
      const d = g.house.doors;
      this.rooms = ['hall', 'kitchen', 'bedroom', 'study']
        .filter(r => r === 'hall' || !d[r].locked)
        .sort((a, b) => (a === 'hall' ? -1 : b === 'hall' ? 1 : Math.random() - 0.5))
        .slice(0, 3);
      t = ROOMS[this.rooms.shift()];
    } else t = RING.filter(r => r.distanceTo(c.pos) > 5)[(Math.random() * 5) | 0] || RING[0];
    c.goTo(t);
  }
  pickFar(p) {
    const a = FAR.filter(f => f.distanceTo(p) > 22);
    return a[(Math.random() * a.length) | 0] || FAR[0];
  }
  away(c) {
    this.calm = 32 + Math.random() * 18;
    this.rooms = null;
    c.goTo(this.pickFar(this.g.player.pos));
  }
  // подманивает чужим голосом
  lure(pos) {
    if (this.g.time - (this.lured || -99) < 75) return;
    this.lured = this.g.time;
    const id = ['c_light', 'c_alive', 'c_out2'][(Math.random() * 3) | 0];
    this.g.audio?.say(id, { pos: pos.clone(), v: 0.85 });
  }
  tick(dt) {
    const g = this.g,
      c = this.cr,
      p = g.player;
    this.calm = Math.max(0, this.calm - dt);
    if (g.nav.layerOf(p.pos) !== 'out') this.visit -= dt;
    else this.visit = Math.max(this.visit, 25);
    if (this.on()) {
      if (!c.active && this.calm <= 0) {
        const s = this.pickFar(p.pos);
        c.spawn(g.nav.near(s), 0, 'patrol');
        this.next(c);
      }
    } else if (c.active && !c.script && c.state !== 'attack') c.vanish();
    // страх
    let f = 0;
    if (c.active && c.a.root.visible) {
      const d = c.dist(),
        same = g.nav.layerOf(c.pos) === g.nav.layerOf(p.pos);
      f = clamp(1 - (d - 1.5) / 13) * (same ? 1 : 0.55);
      f *= c.state === 'chase' ? 1.15 : c.state === 'search' ? 0.85 : 0.62;
      if (c.state === 'chase') f = Math.max(f, 0.62);
    }
    f = Math.max(f, this.extra || 0);
    this.extra = Math.max(0, (this.extra || 0) - dt * 0.14);
    this.fear = damp(this.fear, clamp(f), f > this.fear ? 1.8 : 0.45, dt);
    p.fear = this.fear;
    // фонарь мигает, когда оно рядом
    const near = c.active && c.a.root.visible ? clamp(1 - c.dist() / 9) : 0;
    if (near > 0.05 && (this.fl -= dt) < 0) {
      this.dip = 0.05 + Math.random() * 0.12;
      this.fl = 0.25 + Math.random() * 2.2 * (1.2 - near);
    }
    this.dip = Math.max(0, (this.dip || 0) - dt);
    p.flick = this.dip > 0 ? 0.25 : 1;
    this.musicT = (this.musicT || 0) - dt;
    if (this.musicT < 0 && !g.cut) {
      this.musicT = 0.4;
      this.mood();
    }
  }
  mood() {
    const g = this.g,
      a = g.audio,
      c = this.cr;
    if (!a) return;
    if (this.song) return a.music(this.song, 2.5, this.songV ?? 0.8);
    if (c.active && c.state === 'chase') {
      this.since = 6;
      return a.music('chase', 0.6, 0.95);
    }
    if (c.active && (c.state === 'search' || c.state === 'investigate')) return a.music('tension', 1.5, 0.75);
    if (this.fear > 0.22 || this.since > 0) {
      this.since -= 0.4;
      return a.music('tension', 2.5, 0.35 + this.fear * 0.6);
    }
    a.music('calm', 5, g.zone ? 0.34 : 0.42);
  }
}
