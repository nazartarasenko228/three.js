// Игрок: движение, камера, приседание, бег, шаги по поверхностям, фонарик, укрытия.
import * as T from 'three';
import { clamp, damp, lerp } from '../core/util.js';
import { settings } from '../core/settings.js';
import { groundMix, BOUNDS } from '../world/layout.js';
import { Hands } from './hands.js';
import { Body } from './body.js';

const R = 0.27;
export class Player {
  constructor(g) {
    this.g = g;
    this.cam = g.engine.cam;
    this.pos = new T.Vector3(0, 0, 0);
    this.vel = new T.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.eye = 1.64;
    this.crouch = 0;
    this.stamina = 1;
    this.run = 0;
    this.bob = 0;
    this.stepAt = 0;
    this.mode = 'menu';
    this.torchOn = false;
    this.torchK = 0;
    this.hasTorch = true;
    this.shake = 0;
    this.fear = 0;
    this.dy = 0;
    this.dp = 0;
    this.hidden = null;
    this.roll = 0;
    this.fov = 68;
    this.flick = 1;
    this.light = { k: 0, I: 26, pos: new T.Vector3(), dir: new T.Vector3(0, 0, -1), angle: 0.5, hit: null, hitD: 9, box: null };
    this.hands = new Hands(g);
    this.surf = 'ground';
    this.off = new T.Vector3();
    this.breathT = 0;
    this.air = 0;
  }
  // тело строится из моделей персонажей, поэтому позже самого игрока
  dress() {
    this.body = new Body(this.g);
  }
  teleport(x, y, z, yaw = this.yaw, pitch = 0) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.sy = y;
  }
  look(dx, dy) {
    if (this.mode !== 'play' && this.mode !== 'hide' && !this.freeLook) return;
    const k = 0.00205 * settings.sens * (this.lookK ?? 1);
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, -1.45, 1.4);
    this.dy += dx * k;
    this.dp += dy * k;
    if (this.mode === 'hide') this.yaw = clamp(this.yaw, this.hidden.yaw - this.hidden.range, this.hidden.yaw + this.hidden.range);
  }
  toggleTorch(v = !this.torchOn, quiet) {
    if (!this.hasTorch) return;
    this.torchOn = v;
    if (!quiet) this.g.audio?.ui('click', 0.5);
    this.g.onTorch?.(v);
  }
  surface() {
    if (this.surf !== 'ground') return this.surf;
    const m = groundMix(this.pos.x, this.pos.z);
    return m[3] > 0.5 ? 'stone' : m[0] > 0.45 ? 'mud' : 'leaf';
  }
  // положение между шагами логики, см. core/smooth.js
  before() {
    const b = (this.was ||= { p: new T.Vector3(), q: new T.Vector3() });
    b.p.copy(this.pos);
    b.bob = this.bob;
    b.crouch = this.crouch;
  }
  after() {
    const b = this.was;
    b.q.copy(this.pos);
    b.b1 = this.bob;
    b.c1 = this.crouch;
  }
  between(k) {
    const b = this.was;
    if (!b || this.hidden || !this.pos.equals(b.q)) return;
    b.on = true;
    if (b.p.distanceToSquared(b.q) < 0.09) this.pos.lerpVectors(b.p, b.q, k);
    this.bob = lerp(b.bob, b.b1, k);
    this.crouch = lerp(b.crouch, b.c1, k);
  }
  restore() {
    const b = this.was;
    if (!b?.on) return;
    b.on = false;
    this.pos.copy(b.q);
    this.bob = b.b1;
    this.crouch = b.c1;
  }
  tick(dt, input) {
    const g = this.g,
      P = g.phys,
      p = this.pos;
    if (this.mode === 'play') {
      const f = input.axis('forward', 'back'),
        s = input.axis('right', 'left'),
        l = Math.hypot(f, s) || 1,
        push = input.stick ? Math.min(1, 0.35 + l * 0.65) : 1,
        moving = Math.abs(f) + Math.abs(s) > 0;
      let wantC = input.held('crouch') ? 1 : 0;
      if (!wantC && this.crouch > 0.3 && P.blocked(p.x, p.z, p.y, R * 0.8, 1.72, 1.15)) wantC = 1;
      this.crouch = damp(this.crouch, wantC, 9, dt);
      const canRun = this.stamina > (this.run > 0.5 ? 0.01 : 0.22) && this.crouch < 0.4 && f > 0;
      const wr = input.held('run') && moving && canRun ? 1 : 0;
      this.run = damp(this.run, wr, 8, dt);
      this.stamina = clamp(this.stamina + (wr ? -dt / (this.g.chaseStamina ? 13 : 7.5) : dt / 6.5));
      const sp = lerp(lerp(1.95, 4.15, this.run), 0.98, this.crouch) * (f < 0 ? 0.75 : 1) * push * (this.slow ?? 1),
        sn = Math.sin(this.yaw),
        cs = Math.cos(this.yaw),
        tx = ((-sn * f + cs * s) / l) * sp * (moving ? 1 : 0),
        tz = ((-cs * f - sn * s) / l) * sp * (moving ? 1 : 0);
      this.vel.x = damp(this.vel.x, tx, moving ? 11 : 13, dt);
      this.vel.z = damp(this.vel.z, tz, moving ? 11 : 13, dt);
      const ox = p.x,
        oz = p.z;
      p.x += this.vel.x * dt;
      p.z += this.vel.z * dt;
      const B = BOUNDS;
      if (p.x < B.x0 || p.x > B.x1 || p.z < B.z0 || p.z > B.z1) {
        p.x = clamp(p.x, B.x0, B.x1);
        p.z = clamp(p.z, B.z0, B.z1);
        g.onBounds?.();
      }
      P.resolve(p, R, lerp(1.72, 1.05, this.crouch), 0.42);
      let fl = P.floorAt(p.x, p.z, p.y);
      if (fl.y > p.y + 0.55 || fl.y < p.y - 2.2) {
        p.x = ox;
        p.z = oz;
        fl = P.floorAt(p.x, p.z, p.y);
      }
      this.surf = fl.surf;
      if (p.y > fl.y + 0.02) {
        this.air += dt * 9.8;
        p.y = Math.max(fl.y, p.y - this.air * dt - 1.2 * dt);
      } else {
        p.y = fl.y;
        this.air = 0;
      }
      const real = Math.hypot(p.x - ox, p.z - oz) / dt;
      this.speed = damp(this.speed || 0, real, 12, dt);
      this.bob += this.speed * dt * lerp(1.42, 0.98, this.run) * lerp(1, 1.3, this.crouch);
      if (this.bob - this.stepAt >= 1) {
        this.stepAt = Math.floor(this.bob);
        if (this.speed > 0.35) this.step();
      }
    } else {
      this.speed = damp(this.speed || 0, 0, 10, dt);
      this.run = damp(this.run, 0, 6, dt);
      this.stamina = clamp(this.stamina + dt / 6);
    }
    this.breath(dt);
  }
  step() {
    const s = this.surface(),
      run = this.run,
      v = lerp(lerp(0.3, 0.62, run), 0.1, this.crouch);
    this.g.audio?.step(s, v);
    this.g.noise?.(this.pos, lerp(lerp(4.2, 13, run), 1.2, this.crouch) * (s === 'stair' ? 1.15 : 1), 'step');
    if (s === 'wood' && Math.random() < 0.08) this.g.audio?.at('creak' + (1 + ((Math.random() * 5) | 0)), this.pos, { v: 0.25 });
    this.g.onStep?.(s);
  }
  breath(dt) {
    const a = this.g.audio;
    if (!a) return;
    this.breathT -= dt;
    const need = Math.max(1 - this.stamina * 1.7, this.fear * 0.9);
    if (this.breathT < 0 && need > 0.18) {
      a.ui(need > 0.55 ? 'breath_scared' : 'breath_calm', 0.1 + need * 0.34);
      this.breathT = need > 0.55 ? 3.0 : 4.2;
    }
  }
  enterHide(h) {
    this.hidden = h;
    this.mode = 'hide';
    this.back = this.pos.clone();
    this.hideT = 0;
    this.from = this.cam.position.clone();
    this.fromYaw = this.yaw;
    this.vel.set(0, 0, 0);
    this.torchWas = this.torchOn;
    if (this.torchOn) this.toggleTorch(false);
  }
  leaveHide() {
    const h = this.hidden;
    if (!h) return;
    this.hidden = null;
    this.mode = 'play';
    this.pos.copy(h.exit);
    this.yaw = h.yaw;
    this.from = null;
  }
  update(dt) {
    const c = this.cam,
      g = this.g;
    this.eyeNow = lerp(1.64, 0.92, this.crouch);
    this.sy = damp(this.sy ?? this.pos.y, this.pos.y, 16, dt);
    if (Math.abs(this.sy - this.pos.y) > 0.6) this.sy = this.pos.y;
    const mv = clamp((this.speed || 0) / 1.9);
    this.mv = damp(this.mv || 0, mv, 7, dt);
    this.shake = damp(this.shake, 0, 2.6, dt);
    if (this.mode === 'play' || this.mode === 'hide' || this.mode === 'ui') {
      const b = this.bob * Math.PI,
        amp = lerp(0.016, 0.04, this.run) * this.mv;
      let x = Math.sin(b) * amp * 0.7,
        y = -Math.abs(Math.cos(b)) * amp + amp * 0.5;
      const t = g.time;
      y += Math.sin(t * 1.4) * 0.004;
      const cs = Math.cos(this.yaw),
        sn = Math.sin(this.yaw);
      if (this.hidden) {
        this.hideT = Math.min(1, this.hideT + dt * 1.8);
        const k = this.hideT * this.hideT * (3 - 2 * this.hideT),
          e = this.hidden.eye;
        c.position.lerpVectors(this.from, e, k);
        if (this.hideT < 1)
          this.yaw = this.fromYaw + Math.atan2(Math.sin(this.hidden.yaw - this.fromYaw), Math.cos(this.hidden.yaw - this.fromYaw)) * k;
        this.pos.set(this.hidden.at.x, this.hidden.at.y, this.hidden.at.z);
        this.sy = this.pos.y;
      } else c.position.set(this.pos.x + cs * x, this.sy + this.eyeNow + y, this.pos.z - sn * x);
      this.roll = damp(this.roll, Math.sin(b) * amp * 0.12 - clamp(this.dy * 0.25, -0.02, 0.02), 9, dt);
      const s = this.shake;
      c.rotation.set(
        this.pitch + Math.sin(t * 31) * s * 0.03,
        this.yaw + Math.sin(t * 27 + 2) * s * 0.03,
        this.roll + Math.sin(t * 23 + 4) * s * 0.02
      );
      const fv = this.fov + this.run * 5 + this.fear * 3;
      if (Math.abs(c.fov - fv) > 0.02) {
        c.fov = damp(c.fov, fv, 5, dt);
        c.updateProjectionMatrix();
      }
    }
    c.updateMatrixWorld();
    const wall = this.mode === 'play' ? clamp(1 - (this.wallD ?? 9) / 0.75) : 0;
    this.wallK = damp(this.wallK || 0, wall, 8, dt);
    const inHide = this.mode === 'hide';
    this.body?.update(dt);
    this.hands.update(dt, {
      mode: this.mode === 'ui' ? 'play' : this.mode,
      t: g.time,
      run: this.run,
      bob: this.bob,
      speed: this.speed || 0,
      move: this.mv,
      dyaw: this.dy,
      dpitch: this.dp,
      torch: this.torchOn,
      fear: this.fear,
      wall: this.wallK,
      body: this.body,
      hideHands: inHide || this.mode === 'menu',
    });
    this.dy = this.dp = 0;
    this.beam(dt);
  }
  beam(dt) {
    const L = this.light,
      c = this.cam,
      g = this.g;
    this.torchK = damp(this.torchK, this.torchOn && this.hasTorch ? 1 : 0, 22, dt);
    L.k = this.torchK * this.flick;
    {
      const d = g.inspect?.o ? 0.5 : (this.litD ?? 12);
      const fk = g.focus?.k || 0,
        I = clamp(6.2 * Math.pow(d, 1.18), g.inspect?.o ? 1 : 2.6, 74) * (1 - 0.62 * fk) * (g.inspect?.o ? 0.28 : 1);
      L.I = damp(L.I, Math.max(I, (g.focus?.light || 0) * fk), 6, dt);
    }
    const tip = (this.mode === 'play' || this.mode === 'ui' ? this.hands.tip : null) || new T.Vector3(0.12, -0.12, -0.3);
    {
      // у самой стены и над предметом в руках источник отходит к глазам, иначе пятно выгорает
      const near = g.inspect?.o ? 1 : clamp((1.05 - (this.wallD ?? 9)) / 0.6);
      this.nearK = damp(this.nearK || 0, near, 9, dt);
      L.pos
        .copy(tip)
        // записку в руках фонарь освещает целиком: он за плечом, а не вплотную к бумаге
        .lerp((this.eyeL ||= new T.Vector3()).set(...(g.inspect?.o ? [g.inspect.h.position.x, 0.03, 0.18] : [0.05, 0.05, 0.02])), this.nearK)
        .applyMatrix4(c.matrixWorld);
    }
    const aim = new T.Vector3(
      Math.sin(g.time * 0.9) * 0.004 + (g.inspect?.o ? g.inspect.h.position.x / 9 : 0),
      -0.015 + Math.sin(g.time * 1.3) * 0.004 - this.run * 0.1 * (0.5 + 0.5 * Math.sin(this.bob * Math.PI * 2)),
      -1
    );
    const w = aim.multiplyScalar(9).applyMatrix4(c.matrixWorld);
    this.lagDir ||= new T.Vector3(0, 0, -1);
    const d = w.sub(L.pos).normalize();
    this.lagDir.lerp(d, 1 - Math.exp(-15 * dt)).normalize();
    {
      const an = this.lagDir.angleTo(d);
      if (an > 0.42) this.lagDir.lerp(d, 1 - 0.42 / an).normalize();
    }
    L.dir.copy(this.lagDir);
    // у тёмного механизма луч держится на панели, откуда бы игрок ни подошёл
    if (g.focus?.k > 0.01 && g.focus.at) L.dir.lerp(d.copy(g.focus.at).sub(L.pos).normalize(), g.focus.k).normalize();
    if (this.aimAt) {
      L.pos.set(0.16, -0.14, 0.12).applyMatrix4(c.matrixWorld);
      L.dir.copy(this.aimAt).sub(L.pos).normalize();
    }
    const e = c.getWorldPosition((this.ep ||= new T.Vector3())),
      fw = c.getWorldDirection((this.fw ||= new T.Vector3()));
    const a = g.phys.ray(e.x, e.y, e.z, e.x + fw.x * 12, e.y + fw.y * 12, e.z + fw.z * 12, k => k.tag === 'glass', true);
    this.wallD = this.litD = a * 12;
    for (const k of ['egor', 'lera']) {
      const A = g.actors?.[k];
      if (!A?.root.visible) continue;
      const h = A.headPos((this.hp ||= new T.Vector3())).sub(e),
        l = h.length();
      if (l < this.litD && h.dot(fw) / l > 0.86) this.litD = Math.max(0.6, l);
    }
    if (a < 1 && !g.inspect?.o) {
      L.hitD = a * 12;
      const h = Math.max(0.12, a * 12 - 0.55);
      (L.hit ||= new T.Vector3()).copy(e).addScaledVector(fw, h);
    } else L.hit = null;
    const z = g.lights.zoneAt(L.hit || L.pos),
      z2 = g.lights.zoneAt(e);
    const zz = z || null;
    L.box = zz ? [zz.min.x - 0.08, zz.min.y - 0.05, zz.min.z - 0.08, zz.max.x + 0.08, zz.max.y + 0.05, zz.max.z + 0.08] : null;
    if (!z && z2) L.box = null;
    g.zone = z2;
  }
}
