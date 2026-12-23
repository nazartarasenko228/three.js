// Конструктор зданий: коробки с развёрткой в метрах, стены с проёмами, слияние по материалам.
import * as T from 'three';
import { mat, scaleOf } from '../core/materials.js';

export class Builder {
  constructor(game, parent) {
    this.g = game;
    this.parent = parent || game.scene;
    this.b = {};
    this.seed = 0;
  }
  buf(k) {
    return (this.b[k] ||= { p: [], n: [], u: [], i: [] });
  }
  // коробка; rot=1 — рисунок поперёк; skip — строка пропускаемых граней из "xXyYzZ" (строчная — минимум)
  box(k, x0, y0, z0, x1, y1, z1, o = {}) {
    const b = this.buf(k),
      s = 1 / scaleOf(k.split('|')[0]),
      skip = o.skip || '',
      ou = o.ou ?? (this.seed = (this.seed * 1.37 + 0.31) % 7),
      ov = o.ov ?? ou * 0.37,
      m = o.m;
    const f = (id, a, bb, c, d, n, U, V) => {
      if (skip.includes(id)) return;
      const q = b.p.length / 3;
      for (const v of [a, bb, c, d]) {
        let p = v,
          nn = n;
        if (m) {
          p = new T.Vector3(...v).applyMatrix4(m).toArray();
          nn = new T.Vector3(...n).transformDirection(m).toArray();
        }
        b.p.push(...p);
        b.n.push(...nn);
        let u = v[U] * s + ou,
          w = v[V] * s + ov;
        if (o.rot) [u, w] = [w, u];
        b.u.push(u, w);
      }
      b.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
    };
    f('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], 2, 1);
    f('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], 2, 1);
    f('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], 0, 2);
    f('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], 0, 2);
    f('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], 0, 1);
    f('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], 0, 1);
    return this;
  }
  // четырёхугольник по точкам против часовой стрелки
  quad(k, P, o = {}) {
    const b = this.buf(k),
      s = 1 / scaleOf(k.split('|')[0]),
      q = b.p.length / 3,
      v = P.map(p => new T.Vector3(...p)),
      e = v[1].clone().sub(v[0]).normalize(),
      n = v[1].clone().sub(v[0]).cross(v[3].clone().sub(v[0])).normalize(),
      t = n.clone().cross(e);
    for (const p of v) {
      const d = p.clone().sub(v[0]);
      let u = d.dot(e) * s,
        w = d.dot(t) * s;
      if (o.rot) [u, w] = [w, u];
      b.p.push(p.x, p.y, p.z);
      b.n.push(n.x, n.y, n.z);
      b.u.push(u + (o.ou || 0), w + (o.ov || 0));
    }
    b.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
    if (o.double) {
      const c = b.p.length / 3;
      for (const p of v) {
        const d = p.clone().sub(v[0]);
        let u = d.dot(e) * s,
          w = d.dot(t) * s;
        if (o.rot) [u, w] = [w, u];
        b.p.push(p.x, p.y, p.z);
        b.n.push(-n.x, -n.y, -n.z);
        b.u.push(u, w);
      }
      b.i.push(c, c + 2, c + 1, c, c + 3, c + 2);
    }
    return this;
  }
  tri(k, P) {
    const b = this.buf(k),
      s = 1 / scaleOf(k.split('|')[0]),
      q = b.p.length / 3,
      v = P.map(p => new T.Vector3(...p)),
      n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
    for (const p of v) {
      b.p.push(p.x, p.y, p.z);
      b.n.push(n.x, n.y, n.z);
      b.u.push((Math.abs(n.x) > 0.5 ? p.z : p.x) * s, p.y * s);
    }
    b.i.push(q, q + 1, q + 2);
    return this;
  }
  // стена вдоль оси ax ('x'|'z') на координате c, толщиной t; A — материал со стороны минуса, B — плюса.
  // op: [{a,b,y0,y1}] проёмы; o.col=false — без столкновений
  wall(ax, c, t, from, to, y0, y1, A, B, op = [], o = {}) {
    const h = t / 2,
      seg = (a, b, ya, yb) => {
        if (b - a < 1e-3 || yb - ya < 1e-3) return;
        if (ax === 'x') {
          if (A) this.box(A, a, ya, c - h, b, yb, c, { skip: 'Z', ou: 0, ov: 0, rot: o.rotA });
          if (B) this.box(B, a, ya, c, b, yb, c + h, { skip: 'z', ou: 0, ov: 0, rot: o.rotB });
          if (o.col !== false) this.g.phys.addBox(a, ya, c - h, b, yb, c + h, o.tag || 'wall');
        } else {
          if (A) this.box(A, c - h, ya, a, c, yb, b, { skip: 'X', ou: 0, ov: 0, rot: o.rotA });
          if (B) this.box(B, c, ya, a, c + h, yb, b, { skip: 'x', ou: 0, ov: 0, rot: o.rotB });
          if (o.col !== false) this.g.phys.addBox(c - h, ya, a, c + h, yb, b, o.tag || 'wall');
        }
      };
    let p = from;
    for (const w of op.filter(w => w.b > from && w.a < to).sort((m, n) => m.a - n.a)) {
      seg(p, w.a, y0, y1);
      seg(w.a, w.b, y0, w.y0);
      seg(w.a, w.b, w.y1, y1);
      p = w.b;
    }
    seg(p, to, y0, y1);
    return this;
  }
  // наличник проёма
  frame(ax, c, t, w, k = 'paint|frame', d = 0.09, o = {}) {
    const e = t / 2 + 0.025,
      B = (a, b, ya, yb, dd = e) =>
        ax === 'x'
          ? this.box(k, a, ya, c - dd, b, yb, c + dd, { rot: b - a < yb - ya })
          : this.box(k, c - dd, ya, a, c + dd, yb, b, { rot: b - a < yb - ya });
    B(w.a - d, w.a + 0.02, w.y0 - (o.sill ? d : 0), w.y1 + d);
    B(w.b - 0.02, w.b + d, w.y0 - (o.sill ? d : 0), w.y1 + d);
    B(w.a, w.b, w.y1 - 0.02, w.y1 + d);
    if (o.sill) B(w.a - d * 1.3, w.b + d * 1.3, w.y0 - d * 0.7, w.y0 + 0.02, e + 0.07);
    return this;
  }
  done(defs = {}) {
    const out = {};
    for (const k in this.b) {
      const b = this.b[k];
      if (!b.i.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
      g.setIndex(b.i);
      const [n] = k.split('|');
      const m = new T.Mesh(g, defs[k] || mat(n));
      m.castShadow = m.receiveShadow = true;
      m.name = 'b_' + k;
      m.matrixAutoUpdate = false;
      if (!/cellar/.test(k)) m.layers.enable(2);
      this.parent.add(m);
      out[k] = m;
    }
    this.b = {};
    return out;
  }
}
// отдельная доска: волокно идёт вдоль длинной стороны, у каждой доски свой кусок рисунка
let shift = 0;
export function box(w, h, d, m, uv = 1, along = null) {
  const g = new T.BoxGeometry(w, h, d);
  // у досок и брусьев волокно на картинке вертикальное, у остального дерева горизонтальное
  grain(g, uv, along ?? h > w !== /planks|beam/.test(m.name));
  const x = new T.Mesh(g, m);
  x.castShadow = x.receiveShadow = true;
  return x;
}
export function grain(g, uv, up) {
  const u = g.attributes.uv,
    n = g.attributes.normal,
    p = g.attributes.position,
    o = (shift = (shift * 1.37 + 0.31) % 7);
  for (let i = 0; i < u.count; i++) {
    const X = Math.abs(n.getX(i)),
      Y = Math.abs(n.getY(i)),
      a = X > 0.7 ? [p.getZ(i), p.getY(i)] : Y > 0.7 ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    if (up) a.reverse();
    u.setXY(i, a[0] / uv + o, a[1] / uv + o * 0.37);
  }
  return g;
}
