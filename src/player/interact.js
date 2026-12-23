// Взаимодействие: поиск предмета под прицелом, плавный наезд камеры, осмотр предметов в руках.
import * as T from 'three';
import { clamp, damp, smooth } from '../core/util.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export class Interact {
  constructor(g) {
    this.g = g;
    this.list = new Map();
    this.cur = null;
  }
  // o: pos | () => pos, r — размер цели, d — дальность, label, on(), use()
  add(id, o) {
    this.list.set(id, { id, r: 0.22, d: 2.05, ...o });
    return o;
  }
  del(id) {
    this.list.delete(id);
    if (this.cur?.id === id) this.cur = null;
  }
  posOf(o) {
    const p = typeof o.pos === 'function' ? o.pos() : o.pos;
    return p;
  }
  find() {
    const g = this.g,
      p = g.player;
    if (p.mode === 'hide')
      return {
        id: 'leave',
        label: 'Выйти',
        use: () => {
          if (p.hideT > 0.9) g.story.unhide();
        },
      };
    if (p.mode !== 'play' || g.cut) return null;
    const e = g.engine.cam.getWorldPosition((this.e ||= V())),
      f = g.engine.cam.getWorldDirection((this.f ||= V()));
    let best = null,
      bs = 1e9;
    for (const o of this.list.values()) {
      if (o.on && !o.on()) continue;
      const q = this.posOf(o);
      if (!q) continue;
      const dx = q.x - e.x,
        dy = q.y - e.y,
        dz = q.z - e.z,
        d = Math.hypot(dx, dy, dz);
      if (d > o.d + 0.35 || Math.hypot(dx, dz) > o.d) continue;
      const c = (dx * f.x + dy * f.y + dz * f.z) / (d || 1),
        a = Math.acos(clamp(c, -1, 1)),
        lim = Math.atan2(o.r, Math.max(0.2, d)) + 0.05;
      if (a > lim) continue;
      const s = a / lim + d * 0.18 - (o.pri || 0);
      if (s < bs) {
        if (
          !o.free &&
          g.phys.ray(
            e.x,
            e.y,
            e.z,
            e.x + dx * 0.96,
            e.y + dy * 0.96,
            e.z + dz * 0.96,
            k =>
              k.noSight ||
              k.tag === 'door' ||
              (o.self && k.tag === o.self) ||
              (k.t === 0 ? Math.hypot(q.x - k.x, q.z - k.z) < k.r + 0.12 : this.contains(k, q))
          ) < 1
        )
          continue;
        bs = s;
        best = o;
      }
    }
    return best;
  }
  contains(k, q) {
    const dx = q.x - k.x,
      dz = q.z - k.z;
    return Math.abs(dx * k.c + dz * k.s) < k.hx + 0.14 && Math.abs(-dx * k.s + dz * k.c) < k.hz + 0.14 && q.y > k.y0 - 0.1 && q.y < k.y1 + 0.2;
  }
  tick() {
    this.cur = this.find();
    const l = this.cur && (typeof this.cur.label === 'function' ? this.cur.label() : this.cur.label);
    this.g.ui?.prompt(l || null);
  }
  use() {
    const o = this.cur;
    if (!o) return false;
    if (!o.noHand && o.id !== 'leave') this.g.player.hands.play(o.grab ? 'grab' : 'reach', 0.7);
    this.cur = null;
    o.use();
    return true;
  }
}

// Наезд камеры на механизм: игрок остаётся на месте, взгляд приближается к панели.
export class Focus {
  constructor(g) {
    this.g = g;
    this.k = 0;
    this.on = null;
    this.p = V();
    this.q = new T.Quaternion();
  }
  open(o) {
    this.on = o;
    this.from = null;
    const pl = this.g.player;
    if (!pl.torchOn && pl.hasTorch) pl.toggleTorch(true, true);
    this.g.player.mode = 'ui';
    this.g.player.vel.set(0, 0, 0);
    this.g.ui?.prompt(null);
    this.g.ui?.keys(o.keys || null);
    const m = new T.Matrix4().lookAt(V(...o.eye), V(...o.look), V(0, 1, 0));
    this.p.set(...o.eye);
    this.at = o.light ? V(...o.look) : null;
    this.light = o.light || 0;
    this.q.setFromRotationMatrix(m);
    this.fov = o.fov || 50;
    this.t = 0;
  }
  close() {
    const o = this.on;
    if (!o) return;
    this.on = null;
    this.g.ui?.keys(null);
    this.g.ui?.slots(null);
    if (this.g.player.mode === 'ui') this.g.player.mode = 'play';
    o.onClose?.();
  }
  // подмешивается к камере игрока после её расчёта
  apply(dt) {
    this.t += dt;
    this.k = damp(this.k, this.on ? 1 : 0, this.on ? 5 : 8, dt);
    if (this.k < 0.002) {
      if (this.k) {
        this.k = 0;
        this.g.engine.cam.fov = this.g.player.fov;
        this.g.engine.cam.updateProjectionMatrix();
      }
      return;
    }
    const c = this.g.engine.cam,
      k = smooth(0, 1, this.k);
    c.position.lerp(this.p, k);
    c.quaternion.slerp(this.q, k);
    c.fov = this.g.player.fov + (this.fov - this.g.player.fov) * k;
    c.updateProjectionMatrix();
  }
  look(dx, dy) {
    this.on?.onLook?.(dx, dy);
  }
  key(k) {
    if (!this.on) return false;
    if (k === 'pause' || k === 'back2') {
      this.close();
      return true;
    }
    this.on.onKey?.(k);
    return true;
  }
  tick(dt) {
    this.on?.onTick?.(dt);
  }
}

// Осмотр предмета в руках: мышь вращает, колесо приближает, E — действие, если оно найдено.
export class Inspect {
  constructor(g) {
    this.g = g;
    this.h = new T.Group();
    this.r = new T.Group();
    this.h.add(this.r);
    g.engine.cam.add(this.h);
    this.o = null;
    this.rot = new T.Quaternion();
  }
  open(o) {
    this.o = o;
    this.r.clear();
    this.r.add(o.obj);
    this.rot.identity();
    if (o.start) this.rot.setFromEuler(new T.Euler(...o.start));
    this.vx = this.vy = 0;
    this.z = o.dist || 0.42;
    this.k = 0;
    this.side = 1;
    this.done = false;
    this.g.player.mode = 'ui';
    this.g.player.vel.set(0, 0, 0);
    this.h.visible = true;
    this.g.ui?.prompt(null);
    this.g.audio?.ui(o.sound || 'paper', 0.55);
    this.text();
    this.t = 0;
  }
  text() {
    const o = this.o;
    this.g.ui?.doc({ title: o.title, text: this.side > 0 ? o.text : o.back || o.text, flip: !!o.back, act: this.act?.label });
  }
  close() {
    const o = this.o;
    if (!o) return;
    this.o = null;
    this.h.visible = false;
    this.r.clear();
    this.act = null;
    this.g.ui?.doc(null);
    if (this.g.player.mode === 'ui') this.g.player.mode = 'play';
    this.g.audio?.ui(o.sound || 'paper2', 0.35);
    o.onClose?.();
  }
  look(dx, dy) {
    if (!this.o) return;
    this.vx += dx * 0.0052;
    this.vy += dy * 0.0052;
  }
  wheel(d) {
    if (this.o) this.z = clamp(this.z + d * 0.04, (this.o.dist || 0.42) * 0.7, (this.o.dist || 0.42) * 1.35);
  }
  flip() {
    const o = this.o;
    if (!o || !o.back) return;
    this.spin = Math.PI;
  }
  key(k) {
    if (!this.o) return false;
    if (k === 'use') {
      if (this.act) this.act.use();
      else this.close();
    } else if (k === 'pause') this.close();
    else if (k === 'run' || k === 'forward' || k === 'back' || k === 'left' || k === 'right') {
      if (this.o.back && (k === 'left' || k === 'right')) this.flip();
      else {
        this.vx += k === 'left' ? -0.6 : k === 'right' ? 0.6 : 0;
        this.vy += k === 'forward' ? -0.6 : k === 'back' ? 0.6 : 0;
      }
    }
    return true;
  }
  update(dt) {
    const o = this.o;
    if (!o) return;
    this.t += dt;
    this.k = damp(this.k, 1, 9, dt);
    const s = Math.min(1, dt * 14),
      ax = this.vx * s,
      ay = this.vy * s;
    this.vx -= ax;
    this.vy -= ay;
    let sp = 0;
    if (this.spin) {
      sp = Math.min(this.spin, dt * 7);
      this.spin -= sp;
    }
    const q = new T.Quaternion().setFromEuler(new T.Euler(ay, ax + sp, 0));
    this.rot.premultiply(q);
    if ((o.back || o.flat) && Math.abs(this.vx) + Math.abs(this.vy) < 0.02 && !this.spin) {
      const e = new T.Euler().setFromQuaternion(this.rot, 'YXZ');
      const ty = Math.abs(e.y) > Math.PI / 2 ? Math.PI * Math.sign(e.y || 1) : 0;
      const t = new T.Quaternion().setFromEuler(new T.Euler(0, ty, 0));
      this.rot.slerp(t, 1 - Math.exp(-2.6 * dt));
    }
    this.r.quaternion.copy(this.rot);
    const asp = this.g.engine.cam.aspect;
    this.h.position.set(asp > 1.2 ? (-0.085 * this.z) / 0.42 : 0, -0.02 - (1 - this.k) * 0.25, -this.z);
    const f = V(0, 0, 1).applyQuaternion(this.rot).z,
      side = f >= 0 ? 1 : -1;
    if (side !== this.side && o.back) {
      this.side = side;
      this.text();
      if (side < 0) o.onBack?.();
    }
    const a = o.action?.(this.rot) || null;
    if ((a && a.label) !== (this.act && this.act.label)) {
      this.act = a;
      this.text();
    }
    o.onTick?.(dt, this);
  }
}
