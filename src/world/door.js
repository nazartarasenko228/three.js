// Двери: полотно с филёнками, петли, замок, плавное открывание, столкновения.
import * as T from 'three';
import { box, grain } from './build.js';
import { mat, plain } from '../core/materials.js';
import { damp } from '../core/util.js';
import { fuse } from '../core/fuse.js';

// филёнка с двух сторон: калёвка спускается от обвязки, дальше ровное поле, скос и плоская середина
function panel(w, h, th) {
  const X = w / 2,
    Y = h / 2,
    a = th / 2,
    steps = [
      [0, a - 0.001],
      [0.006, a - 0.002],
      [0.018, a - 0.013],
      [0.03, a - 0.014],
      [0.062, a - 0.005],
    ],
    pos = [],
    tri = (...p) => pos.push(...p.flat());
  for (const s of [1, -1]) {
    const ring = ([i, z]) => [
        [-X + i, -Y + i, z * s],
        [X - i, -Y + i, z * s],
        [X - i, Y - i, z * s],
        [-X + i, Y - i, z * s],
      ],
      quad = (p, q, r, t) => (s > 0 ? (tri(p, q, r), tri(p, r, t)) : (tri(p, r, q), tri(p, t, r)));
    for (let k = 1; k < steps.length; k++) {
      const A = ring(steps[k - 1]),
        B = ring(steps[k]);
      for (let i = 0; i < 4; i++) quad(A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i]);
    }
    quad(...ring(steps.at(-1)));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return grain(g, 1.6, h > w * 0.8);
}
export class Door {
  // ax: вдоль какой оси стоит закрытая дверь; (x,z) — петля; dir — куда распахивается; flip — петля на дальнем конце
  constructor(g, o) {
    this.g = g;
    Object.assign(this, {
      name: o.name,
      w: o.w,
      h: o.h,
      locked: o.locked || null,
      a: 0,
      t: 0,
      open: false,
      ang: o.ang ?? 1.75,
      iron: o.style === 'iron',
      both: !!o.both,
    });
    const W = o.w - 0.02,
      H = o.h - 0.02,
      th = o.t || 0.045,
      r = (this.root = new T.Group());
    const s = o.flip ? -1 : 1;
    r.position.set(o.x, o.y + 0.01, o.z);
    this.base = o.ax === 'x' ? 0 : -Math.PI / 2;
    this.sgn = (o.ax === 'x' ? -o.dir : -o.dir) * s * (o.ax === 'x' ? 1 : -1) * (o.ax === 'x' ? 1 : 1);
    if (o.ax === 'z') this.sgn = o.dir * s;
    const add = (w, h, d, x, y, z, m) => {
      const b = box(w, h, d, m, this.uv || 1.3);
      b.position.set(x * s, y, z);
      b.layers.enable(2);
      r.add(b);
      if (o.style === 'iron') {
        // цельный лист: рисунок ржавчины не рвётся на стыках вокруг окошка
        const { uv, position: p, normal: n } = b.geometry.attributes;
        for (let i = 0; i < uv.count; i++) if (Math.abs(n.getZ(i)) > 0.7) uv.setXY(i, (p.getX(i) + x * s) / 1.3, (p.getY(i) + y) / 1.3);
      }
      return b;
    };
    if (o.style === 'iron') {
      const m = mat('rust'),
        m2 = mat('greenmetal');
      {
        const a = W / 2 - 0.13,
          b = W / 2 + 0.13,
          y0 = 1.44,
          y1 = 1.56;
        add(W, y0, 0.05, W / 2, y0 / 2, 0, m);
        add(W, H - y1, 0.05, W / 2, (H + y1) / 2, 0, m);
        add(a, y1 - y0, 0.05, a / 2, (y0 + y1) / 2, 0, m);
        add(W - b, y1 - y0, 0.05, (W + b) / 2, (y0 + y1) / 2, 0, m);
      }
      for (const y of [0.25, 0.95, 1.7]) add(W - 0.02, 0.07, 0.075, W / 2, y, 0, m2);
      for (const x of [0.05, W - 0.05]) add(0.07, H, 0.07, x, H / 2, 0, m2);
      this.slot = add(0.3, 0.15, 0.02, W / 2, 1.5, 0.036, m2);
      add(0.12, 0.2, 0.11, W - 0.14, 1.0, 0, m);
    } else if (o.style === 'plank') {
      const m = mat('planks', { color: 0xc9b8a0 }),
        k = 5;
      for (let i = 0; i < k; i++) add(W / k - 0.006, H, th, (W * (i + 0.5)) / k, H / 2, (i % 2) * 0.004, m);
      for (const y of [0.28, H - 0.32]) add(W - 0.08, 0.13, th + 0.05, W / 2, y, 0, m);
      const br = add(0.1, H * 0.62, th + 0.035, W / 2, H / 2, 0, m);
      br.rotation.z = 0.5 * s;
      for (const y of [0.28, H - 0.32]) add(0.42, 0.045, th + 0.07, 0.22, y, 0, mat('rust'));
    } else {
      this.uv = 1.6;
      const m = mat('paint', { color: 0xf0e6d0, n: 0.6 }),
        st = 0.12;
      add(st, H, th, st / 2, H / 2, 0, m);
      add(st, H, th, W - st / 2, H / 2, 0, m);
      for (const [y, h] of [
        [0.1, 0.2],
        [0.93, 0.14],
        [H - 0.07, 0.14],
      ])
        add(W - st * 2, h, th, W / 2, y, 0, m);
      // филёнки: тонкий щит и выпуклая середина со скосами, вокруг калёвка
      for (const [y0, y1] of [
        [0.2, 0.86],
        [1.0, H - 0.14],
      ]) {
        const pw = W - st * 2,
          ph = y1 - y0,
          p = new T.Mesh(panel(pw, ph, th), m);
        p.position.set((W / 2) * s, (y0 + y1) / 2, 0);
        p.castShadow = p.receiveShadow = true;
        p.layers.enable(2);
        r.add(p);
      }
    }
    // ручка и накладка
    const br = plain(0x8a7a52, { metalness: 0.6, roughness: 0.42 }),
      hy = o.style === 'iron' ? 1.0 : 0.98;
    for (const z of [-1, 1]) {
      const p = add(0.035, 0.17, 0.008, W - 0.065, hy, z * (th / 2 + 0.008), br);
      p.castShadow = false;
      const k = add(0.014, 0.014, 0.05, W - 0.065, hy + 0.03, z * (th / 2 + 0.03), br);
      k.castShadow = false;
      const l = add(0.11, 0.017, 0.016, W - 0.115, hy + 0.03, z * (th / 2 + 0.053), br);
      l.castShadow = false;
    }
    fuse(r, this.slot ? [this.slot] : []);
    g.scene.add(r);
    this.c = o.ax === 'x' ? [o.x + (s * o.w) / 2, o.z] : [o.x, o.z + (s * o.w) / 2];
    this.len = o.w / 2;
    this.s = s;
    this.pos = new T.Vector3(this.c[0], o.y + 1.0, this.c[1]);
    this.y = o.y;
    this.th = th;
    this.col = g.phys.addObb(this.c[0], this.c[1], o.w / 2, 0.045, 0, o.y, o.y + o.h, 'door');
    this.col.door = this;
    this.set(0);
    (g.doors ||= []).push(this);
  }
  get isOpen() {
    return this.a > 0.5;
  }
  set(a) {
    this.a = this.t = a;
    this.apply();
  }
  apply() {
    const an = this.base + this.sgn * this.a * this.ang;
    this.root.rotation.y = an;
    const dx = Math.cos(an) * this.s,
      dz = -Math.sin(an) * this.s;
    this.g.phys.move(this.col, this.root.position.x + dx * this.len, this.root.position.z + dz * this.len, Math.atan2(dz, dx));
    this.pos.set(this.root.position.x + dx * this.len * 1.5, this.y + 1.0, this.root.position.z + dz * this.len * 1.5);
    this.moved = true;
  }
  swing(t, speed = 5, quiet = false) {
    if (Math.abs(t - this.t) < 0.01) return;
    if (this.both && t > 0.5 && this.a < 0.02) this.sgn = (this.g.player.pos.z > this.root.position.z ? 1 : -1) * this.s;
    this.t = t;
    this.k = speed;
    if (!quiet)
      this.g.audio?.at(t > this.a ? (this.iron ? 'metal_door' : 'door_open') : this.iron ? 'metal_door' : 'door_close', this.pos, { v: 0.75 });
    if (!quiet) this.g.noise?.(this.pos, 5);
  }
  slam() {
    this.t = 0;
    this.k = 16;
    this.g.audio?.at('door_slam', this.pos, { v: 1 });
  }
  // полотно упёрлось в игрока, а отодвинуть его некуда: дверь останавливается
  pinned(p) {
    const q = (this.q_ ||= { x: 0, y: 0, z: 0 }),
      P = this.g.phys;
    q.x = p.x;
    q.y = p.y;
    q.z = p.z;
    P.resolve(q, 0.27, 1.7, 0.42);
    return !!P.blocked(q.x, q.z, q.y, 0.24, 1.7, 0.42) || Math.hypot(q.x - p.x, q.z - p.z) > 0.25;
  }
  update(dt) {
    if (Math.abs(this.a - this.t) < 0.002) {
      if (this.a !== this.t) {
        this.a = this.t;
        this.apply();
      }
      return;
    }
    const old = this.a,
      n = damp(this.a, this.t, this.k || 5, dt),
      p = this.g.player?.pos;
    this.a = n;
    this.apply();
    if (p && Math.abs(p.y - this.y) < 1.5 && Math.hypot(p.x - this.col.x, p.z - this.col.z) < this.len + 0.6 && this.pinned(p)) {
      this.a = old;
      this.apply();
      this.stuck = (this.stuck || 0) + dt;
      if (this.stuck > 0.5) {
        this.t = this.t > 0.5 ? 0 : 1;
        this.stuck = 0;
      }
    } else this.stuck = 0;
  }
}
