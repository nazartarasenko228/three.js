// Существо: чувства (слух, зрение, свет фонарика), состояния, движение по навигации, дёрганая походка.
import { Vector3, Quaternion } from 'three';
import { clamp, damp, wrapAngle, lerp } from '../core/util.js';
import { F } from '../world/layout.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const UP = V(0, 1, 0);
export class Creature {
  constructor(g) {
    this.g = g;
    this.a = g.actors.creature;
    this.pos = V(0, 0, -60);
    this.yaw = 0;
    this.state = 'dormant';
    this.speed = 0;
    this.path = [];
    this.t = 0;
    this.alert = 0;
    this.lost = 0;
    this.last = V();
    this.hunch = 0;
    this.wantHunch = 0;
    this.stepD = 0;
    this.noiseT = 3;
    this.look = null;
    this.script = false;
    this.spine = ['Bone.001', 'Bone.003', 'Bone.002'].map(n => this.a.bone(n));
    this.a.post = dt => this.pose(dt);
    this.jerkT = 0;
    this.jerk = 1;
  }
  get active() {
    return this.state !== 'dormant';
  }
  get head() {
    return V(this.pos.x, this.pos.y + lerp(2.35, 1.65, this.hunch), this.pos.z);
  }
  dist() {
    return this.pos.distanceTo(this.g.player.pos);
  }
  set(state) {
    if (this.state === state) return;
    const old = this.state;
    this.state = state;
    this.t = 0;
    this.g.director?.onState(state, old);
  }
  spawn(p, yaw = 0, state = 'patrol') {
    this.pos.copy(p);
    this.yaw = yaw;
    this.path = [];
    this.goal = null;
    this.alert = 0;
    this.lost = 0;
    this.speed = 0;
    this.wantHunch = this.hunch = 0;
    this.a.show();
    this.a.place(p.x, p.y, p.z, yaw);
    this.a.play('idle', 0);
    this.set(state);
  }
  vanish() {
    this.a.show(false);
    this.a.lookAt(null);
    this.path = [];
    this.goal = null;
    this.alert = 0;
    this.script = false;
    this.a.freeze = false;
    this.set('dormant');
    this.breath?.stop(5);
    this.breath = null;
  }
  // наклон корпуса в дверях и низких комнатах; поверх клипа
  pose(dt) {
    this.hunch = damp(this.hunch, this.wantHunch, 4.5, dt);
    const h = this.hunch;
    this.a.lean = h * 0.36 * this.spine.length;
    if (h < 0.01) return;
    this.a.root.updateMatrixWorld(true);
    const side = V(1, 0, 0).applyAxisAngle(UP, this.a.root.rotation.y),
      q = new Quaternion().setFromAxisAngle(side, h * 0.36);
    for (const b of this.spine) {
      const w = b.getWorldQuaternion(new Quaternion()),
        p = b.parent.getWorldQuaternion(new Quaternion());
      b.quaternion.copy(p.invert().multiply(q.clone().multiply(w)));
      b.updateMatrixWorld(true);
    }
  }
  // ---- чувства
  sees() {
    const g = this.g,
      p = g.player,
      e = this.head,
      t = V(p.pos.x, p.pos.y + (p.eyeNow || 1.6), p.pos.z),
      d = e.distanceTo(t);
    if (p.hidden) return 0;
    const lit = p.torchOn ? 21 : g.zone && g.S.flags.power && g.zone.name !== 'cellar' ? 11 : 8.5;
    const range = lit * (p.crouch > 0.5 && !p.torchOn ? 0.52 : 1) * (g.weather.flash > 0.25 && !g.zone ? 1.6 : 1);
    if (d > range) return 0;
    const dx = t.x - e.x,
      dz = t.z - e.z,
      a = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.yaw)),
      near = p.crouch > 0.5 ? 1.3 : 2.4;
    if (a > (this.state === 'chase' ? 1.9 : 1.15) && d > near) return 0;
    if (!this.los(e, t)) return 0;
    return clamp(1.25 - d / range, 0.12, 1);
  }
  los(e, t) {
    const P = this.g.phys,
      f = c => c.noSight || c.tag === 'glass' || c.tag === 'post' || c.tag === 'fence';
    if (P.ray(e.x, e.y, e.z, t.x, t.y, t.z, f) > 0.985) return true;
    return P.ray(e.x, e.y, e.z, t.x, t.y - 0.45, t.z, f) > 0.985;
  }
  hear(pos, r, type) {
    if (!this.active || this.script || this.state === 'attack' || this.g.player.mode === 'cut') return;
    const N = this.g.nav,
      same = N.layerOf(pos) === N.layerOf(this.pos);
    let d = this.pos.distanceTo(pos) + (same ? 0 : 3.5);
    if (!same || !this.g.zone) d *= 1.12;
    if (d > r) return;
    if (this.state === 'chase') {
      if (this.lost > 0.6) this.last.copy(pos);
      return;
    }
    const loud = type === 'bang' || type === 'fuse';
    this.alert = Math.min(0.95, this.alert + (loud ? 0.5 : 0.1 + 0.3 * (1 - d / r)));
    if (this.state !== 'investigate' || loud || this.t > 1.2) this.investigate(pos);
  }
  investigate(pos) {
    if (!this.g.director.allowed(pos)) pos = this.g.director.outside(pos);
    this.last.copy(pos);
    this.goTo(pos);
    if (this.state !== 'investigate') {
      this.set('investigate');
      if (Math.random() < 0.6) this.voice('cr_click', 0.7);
    } else this.t = 0;
  }
  voice(n, v = 0.8, ref = 3) {
    this.g.audio?.at(n, this.head, { v, ref });
  }
  // ---- движение
  goTo(p) {
    this.goal = p.clone();
    this.path = this.g.nav.path(this.pos, p);
    this.pathT = 0;
    if (this.path.length > 1 && this.path[0].distanceTo(this.pos) < 0.6) this.path.shift();
    return this.path.length;
  }
  move(dt, sp) {
    const g = this.g;
    if (this.waitDoor > 0) {
      this.waitDoor -= dt;
      this.speed = damp(this.speed, 0, 12, dt);
      if (this.waitDoor <= 0) {
        this.door.k = 7;
        this.door.swing(1, 7);
        this.voice('cr_breath', 0.4);
      }
      this.anim(0);
      return true;
    }
    const n = this.path[0];
    if (!n) {
      this.speed = damp(this.speed, 0, 7, dt);
      this.anim(0);
      return false;
    }
    const dx = n.x - this.pos.x,
      dz = n.z - this.pos.z,
      d = Math.hypot(dx, dz),
      y = Math.atan2(dx, dz),
      da = wrapAngle(y - this.yaw);
    const turn = (sp > 3 ? 7.5 : 4.2) * dt;
    this.yaw = wrapAngle(this.yaw + clamp(da, -turn, turn));
    const k = clamp(1.25 - Math.abs(da) * 0.9, 0.12, 1);
    this.speed = damp(this.speed, sp * k, 6, dt);
    // дверь на пути
    if (this.g.nav.layerOf(this.pos) !== 'out' || Math.abs(this.pos.z - 4.5) < 2.5)
      for (const D of g.doors) {
        if (D.a > 0.6 || D.t > 0.5 || Math.abs(D.y - this.pos.y) > 1.6) continue;
        const ex = D.c[0] - this.pos.x,
          ez = D.c[1] - this.pos.z;
        if (ex * ex + ez * ez < 1.1 && ex * dx + ez * dz > 0) {
          if (D.locked) {
            this.path = [];
            return false;
          }
          this.door = D;
          this.waitDoor = sp > 3 ? 0.35 : 0.9 + Math.random() * 0.8;
          g.audio?.at('latch', D.pos, { v: 0.8 });
          return true;
        }
      }
    const st = Math.min(d, this.speed * dt);
    if (d > 1e-4) {
      this.pos.x += (dx / d) * st;
      this.pos.z += (dz / d) * st;
    }
    const rem = d - st;
    if (d > 1e-4) this.pos.y = lerp(this.pos.y, n.y, clamp(st / d));
    if (rem < 0.12) this.path.shift();
    if (g.nav.layerOf(this.pos) === 'out') this.pos.y = g.phys.floorAt(this.pos.x, this.pos.z, this.pos.y + 0.3).y;
    this.stepD += st;
    const L = sp > 3 ? 1.35 : 0.98;
    if (this.stepD > L) {
      this.stepD = 0;
      const s = g.nav.layerOf(this.pos),
        surf = s === 'out' ? (g.phys.floorAt(this.pos.x, this.pos.z, this.pos.y).surf === 'wood' ? 'wood' : 'leaf') : s === 'base' ? 'stone' : 'wood';
      g.audio?.stepAt(surf, this.pos, sp > 3 ? 0.95 : 0.62, true);
      if (surf === 'wood' && Math.random() < 0.3) g.audio?.at('creak', this.pos, { v: 0.45 });
      if (sp > 3 && this.dist() < 5) g.player.shake = Math.max(g.player.shake, 0.25);
    }
    this.anim(this.speed, sp);
    return true;
  }
  anim(v, sp = 0) {
    const a = this.a;
    if (v < 0.25) a.play('idle', 0.35, 0.8);
    else if (sp > 3) a.play('run', 0.22, clamp(v / 4.2, 0.6, 1.25));
    else a.play('walk', 0.35, clamp(v / 1.45, 0.5, 1.5));
  }
  // ---- состояния
  tick(dt) {
    if (!this.active) return;
    const g = this.g,
      p = g.player;
    this.t += dt;
    const L = g.nav.layerOf(this.pos);
    const doorNear = g.doors.some(D => Math.abs(D.y - this.pos.y) < 1.6 && (D.c[0] - this.pos.x) ** 2 + (D.c[1] - this.pos.z) ** 2 < 2.6);
    if (!this.script || this.state === 'chase')
      this.wantHunch = L === 'out' ? (doorNear ? 1 : 0) : L === 'attic' || L === 'base' || doorNear ? 1 : 0.42;
    if (!this.breath && g.audio) this.breath = g.audio.loop('cr_breath', { pos: this.pos, v: 0, ref: 1.8, roll: 1.6 });
    this.breath?.move(this.head);
    this.breath?.set(this.a.root.visible ? (this.state === 'chase' ? 0.9 : 0.6) : 0);
    if (!this.script) this.think(dt, p);
    this.sync();
    if ((this.noiseT -= dt) < 0) {
      this.noiseT = this.state === 'chase' ? 2.2 + Math.random() * 1.6 : 7 + Math.random() * 11;
      if (this.state === 'chase') this.voice('growl', 0.9, 4);
      else if (Math.random() < 0.55) this.voice(['cr_bones', 'cr_bones2', 'cr_click'][(Math.random() * 3) | 0], 0.55, 3);
    }
  }
  sync() {
    const p = this.pos;
    this.a.place(p.x, p.y, p.z, this.yaw);
  }
  think(dt, p) {
    const g = this.g,
      D = g.director,
      paused = p.mode === 'ui' && this.state !== 'chase';
    if (paused) {
      this.speed = damp(this.speed, 0, 6, dt);
      this.anim(0);
      return;
    }
    if (this.state === 'attack') return;
    const s = this.sees(),
      chase = this.state === 'chase';
    const beam = p.torchOn && !p.hidden && this.inBeam(p);
    this.alert = clamp(this.alert + (s ? s * 1.55 + (beam ? 0.5 : 0) : beam ? 0.4 : -0.16) * dt);
    this.a.lookAt(s || this.alert > 0.3 || chase ? g.engine.cam.getWorldPosition((this.lookP ||= V())) : null, 1);
    if (!chase && this.alert >= 1 && (s || beam) && D.allowed(p.pos)) {
      this.set('chase');
      this.lost = 0;
      this.voice('cr_scream', 1, 6);
    }
    const slow = 1 - 0.05 * Math.min(3, g.S.deaths || 0),
      inn = g.nav.layerOf(this.pos) !== 'out';
    if (this.state === 'patrol' || this.state === 'leave') {
      if (this.alert > 0.45 && s) {
        this.speed = damp(this.speed, 0, 6, dt);
        this.anim(0);
        this.face(p.pos, dt);
        if (this.alert > 0.75) this.investigate(p.pos);
        return;
      }
      if (!this.move(dt, this.state === 'leave' ? 1.9 : 1.25)) {
        this.rest = (this.rest ?? 2) - dt;
        if (this.rest < 0) {
          this.rest = 1.5 + Math.random() * 4;
          D.next(this);
        }
      }
    } else if (this.state === 'investigate') {
      if (!this.move(dt, inn ? 1.55 : 2.2)) {
        this.yaw += Math.sin(this.t * 1.7) * 0.9 * dt;
        this.rest = (this.rest ?? 3.5) - dt;
        if (this.rest < 0) {
          this.rest = 2;
          if (Math.random() < 0.5 && this.dist() > 5) D.lure(this.head);
          this.set('patrol');
          D.next(this);
        }
      } else if (this.t > 26) this.set('patrol');
    } else if (chase) {
      const d = this.dist();
      if (s) {
        this.lost = 0;
        this.last.copy(p.pos);
      } else {
        this.lost += dt;
        if (this.lost < 1.1 && !p.hidden) this.last.copy(p.pos);
      }
      if (!D.allowed(p.pos)) {
        this.set('search');
        this.searchN = 1;
        this.goTo(D.outside(p.pos));
        return;
      }
      if (p.hidden) {
        if (!this.knows) {
          this.knows = this.lost < 0.55 && d < 6 ? 'yes' : 'no';
        }
        if (this.knows === 'yes') {
          this.last.copy(p.hidden.exit);
          if (this.pos.distanceTo(p.hidden.exit) < 1.0) {
            g.audio?.at('cupboard', p.hidden.exit, { v: 1 });
            this.grab();
            return;
          }
        } else {
          this.set('search');
          this.searchN = 3;
          this.plan();
          return;
        }
      } else this.knows = null;
      this.pathT -= dt;
      if (this.pathT <= 0 || !this.path.length) {
        const y = this.speed;
        this.goTo(this.last);
        this.speed = y;
        this.pathT = 0.32;
      }
      const near = clamp((d - 1) / 7);
      this.move(dt, (inn ? 3.35 : 4.0 + near * 0.75) * slow);
      if (d < 1.18 && Math.abs(this.pos.y - p.pos.y) < 1 && (s || d < 0.8) && !p.hidden) {
        this.grab();
        return;
      }
      if (this.lost > 5.5 || (this.lost > 2 && !this.path.length)) {
        this.set('search');
        this.searchN = 3;
        this.plan();
      }
    } else if (this.state === 'search') {
      if (!this.move(dt, 1.7)) {
        this.rest = (this.rest ?? 2) - dt;
        this.yaw += Math.sin(this.t * 2.1) * 1.1 * dt;
        if (this.rest < 0) {
          this.rest = 1.6 + Math.random() * 1.8;
          if (this.searchN-- > 0) this.plan();
          else {
            this.set('leave');
            D.away(this);
          }
        }
      }
      if (this.t > 40) {
        this.set('leave');
        D.away(this);
      }
    }
  }
  face(p, dt) {
    const y = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    this.yaw = wrapAngle(this.yaw + clamp(wrapAngle(y - this.yaw), -3.5 * dt, 3.5 * dt));
  }
  // поиск: осматривает окрестности и подходит к укрытиям, но не заглядывает внутрь
  plan() {
    const g = this.g,
      N = g.nav,
      H = g.furnish.hides.filter(h => h.exit.distanceTo(this.last) < 7 && N.layerOf(h.exit) === N.layerOf(this.pos));
    let t;
    if (H.length && Math.random() < 0.55) {
      t = H[(Math.random() * H.length) | 0].exit.clone();
    } else {
      const a = Math.random() * 6.28,
        r = 1.5 + Math.random() * 4.5;
      t = N.near(V(this.last.x + Math.cos(a) * r, this.last.y, this.last.z + Math.sin(a) * r));
    }
    this.goTo(t);
    if (Math.random() < 0.4) this.g.director.lure(this.head);
  }
  inBeam(p) {
    const L = p.light,
      h = this.head,
      d = V().copy(h).sub(L.pos),
      r = d.length();
    return r < 19 && d.multiplyScalar(1 / r).dot(L.dir) > 0.93 && this.los(h, L.pos);
  }
  grab() {
    this.set('attack');
    this.path = [];
    this.g.story.caught();
  }
  onFloor() {
    return Math.abs(this.pos.y - F) < 1;
  }
}
