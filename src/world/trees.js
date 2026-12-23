// Процедурные деревья: ствол и ветви трубками, хвоя и листва — изогнутыми карточками с текстурой веток.
import * as T from 'three';
import { rng, lerp, clamp, TAU } from '../core/util.js';

class Buf {
  constructor() {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.i = [];
  }
  v(p, n, u, v, c) {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.u.push(u, v);
    this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  }
  geo() {
    if (!this.i.length) return null;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

function tube(b, pts, rad, seg, flex, ph, ao = 1, vs = 1, us = 2) {
  let len = 0,
    prev = null;
  const N = V(),
    B = V(),
    D = V(),
    P = V(),
    M = V();
  pts.forEach((p, k) => {
    D.copy(pts[Math.min(k + 1, pts.length - 1)])
      .sub(pts[Math.max(0, k - 1)])
      .normalize();
    if (k) len += p.distanceTo(pts[k - 1]);
    N.set(Math.abs(D.y) > 0.95 ? 1 : 0, Math.abs(D.y) > 0.95 ? 0 : 1, 0)
      .cross(D)
      .normalize();
    B.crossVectors(D, N);
    const row = [];
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * TAU;
      M.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      P.copy(p).addScaledVector(M, rad[k]);
      row.push(b.v(P, M, (s / seg) * us, len * vs, [ph, flex[k], ao]));
    }
    if (prev) for (let s = 0; s < seg; s++) b.i.push(prev[s], prev[s + 1], row[s], prev[s + 1], row[s + 1], row[s]);
    prev = row;
  });
}
// карточка-ветка: основание o, направление d, длина L, ширина W, наклон roll, провисание
function card(b, o, d, L, W, roll, droop, segs, ph, f0, f1, ao, nrm) {
  const side = V().crossVectors(d, V(0, 1, 0));
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const up = V().crossVectors(side, d).normalize();
  const s = side.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
  let prev = null;
  for (let k = 0; k <= segs; k++) {
    const t = k / segs,
      c = V()
        .copy(o)
        .addScaledVector(d, L * t);
    c.y -= droop * t * t * L;
    const row = [];
    for (const e of [-1, 1]) {
      const p = c.clone().addScaledVector(s, e * W * 0.5);
      p.y -= Math.abs(e) * droop * 0.12 * W;
      const n = nrm ? nrm(p) : up;
      row.push(b.v(p, n, e * 0.5 + 0.5, 1 - t * 0.98, [ph, lerp(f0, f1, t), lerp(ao, 1, t * 0.8)]));
    }
    if (prev) b.i.push(prev[0], prev[1], row[0], prev[1], row[1], row[0]);
    prev = row;
  }
}
const flexAt = (y, H, k = 0.3) => k * Math.pow(clamp(y / H), 2.2);

function trunkLine(r, H, bend, n) {
  const pts = [],
    a = r() * TAU;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(
      V(
        Math.cos(a) * bend * Math.sin(t * 2.2) + (r() - 0.5) * 0.05 * H * 0.1 * t,
        t * H - (i ? 0 : 0.4),
        Math.sin(a) * bend * Math.sin(t * 2.2 + 0.4) * t
      )
    );
  }
  return pts;
}
const at = (pts, y, H) => {
  const f = clamp(y / H) * (pts.length - 1),
    i = Math.min(pts.length - 2, Math.floor(f));
  return pts[i].clone().lerp(pts[i + 1], f - i);
};

function spruce(seed, lod, H, R, start) {
  const r = rng(seed),
    bark = new Buf(),
    leaf = new Buf(),
    n = lod ? 4 : 9,
    pts = trunkLine(r, H, H * 0.012, n),
    rb = H * 0.0155 + 0.05;
  tube(
    bark,
    pts,
    pts.map((_, i) => (i === 0 ? rb * 1.5 : rb * Math.pow(1 - i / n, 0.85) + 0.012)),
    lod ? 5 : 9,
    pts.map(p => flexAt(p.y, H)),
    0.3,
    0.9,
    0.55
  );
  const nrm = o => p => V(p.x - o.x, 0.35 * Math.hypot(p.x - o.x, p.z - o.z) + 0.25, p.z - o.z).normalize();
  if (!lod)
    for (let i = 0; i < 16; i++) {
      const y = r.range(0.7, start + 1.2),
        a = r() * TAU,
        o = at(pts, y, H),
        L = r.range(0.35, 1.1);
      tube(
        bark,
        [
          o,
          o.clone().add(V(Math.cos(a) * L * 0.6, -0.05 * L, Math.sin(a) * L * 0.6)),
          o.clone().add(V(Math.cos(a + 0.2) * L, -0.28 * L, Math.sin(a + 0.2) * L)),
        ],
        [0.022, 0.012, 0.004],
        3,
        [0, 0, 0.02],
        r(),
        0.6,
        1,
        1
      );
    }
  let y = start,
    step = lod ? 0.86 : 0.4;
  while (y < H - 0.25) {
    const t = (y - start) / (H - start),
      L0 = R * Math.pow(1 - t, 0.82) + 0.22,
      cnt = lod ? (t > 0.8 ? 3 : 5) : t > 0.85 ? 4 : 7,
      a0 = r() * TAU;
    for (let k = 0; k < cnt; k++) {
      const a = a0 + (k / cnt) * TAU + r.range(-0.25, 0.25),
        L = L0 * r.range(0.72, 1.12),
        o = at(pts, y + r.range(-0.15, 0.15), H),
        d = V(Math.cos(a), lerp(-0.22, 0.75, Math.pow(t, 1.6)), Math.sin(a)).normalize(),
        f = flexAt(y, H),
        ph = r();
      const ao = lerp(0.35, 0.65, t);
      if (lod) card(leaf, o, d, L * 1.05, L * 1.05, r.range(-0.3, 0.3), 0.32, 1, ph, f, f + 0.05, ao, nrm(o));
      else {
        card(leaf, o, d, L, L * 0.92, r.range(-0.25, 0.25), 0.34, 3, ph, f, f + 0.07, ao, nrm(o));
        const o2 = o.clone().addScaledVector(d, L * 0.18);
        card(
          leaf,
          o2,
          d
            .clone()
            .add(V(0, -0.1, 0))
            .normalize(),
          L * 0.8,
          L * 0.62,
          1.15 + r.range(-0.3, 0.3),
          0.4,
          2,
          ph,
          f,
          f + 0.08,
          ao,
          nrm(o)
        );
        if (L > 1)
          tube(
            bark,
            [
              o,
              o
                .clone()
                .addScaledVector(d, L * 0.5)
                .add(V(0, -0.08 * L, 0)),
            ],
            [0.026, 0.008],
            3,
            [f, f + 0.03],
            ph,
            0.5,
            1,
            1
          );
      }
    }
    y += step * lerp(1.15, 0.72, t);
  }
  card(leaf, at(pts, H - 0.9, H), V(0.02, 1, 0.02).normalize(), 1.15, 0.7, 0, 0, 1, 0.5, 0.3, 0.33, 0.8);
  card(leaf, at(pts, H - 0.9, H), V(0.02, 1, 0.02).normalize(), 1.15, 0.7, 1.57, 0, 1, 0.5, 0.3, 0.33, 0.8);
  return { bark: bark.geo(), leaf: leaf.geo() };
}
function pine(seed, lod, H) {
  const r = rng(seed),
    bark = new Buf(),
    leaf = new Buf(),
    n = lod ? 4 : 10,
    pts = trunkLine(r, H, H * 0.03, n),
    rb = 0.24;
  tube(
    bark,
    pts,
    pts.map((_, i) => (i === 0 ? rb * 1.35 : rb * Math.pow(1 - (i / n) * 0.93, 0.7))),
    lod ? 6 : 11,
    pts.map(p => flexAt(p.y, H, 0.4)),
    0.4,
    0.95,
    0.5
  );
  const cnt = lod ? 15 : 24;
  if (!lod)
    for (let i = 0; i < 9; i++) {
      const y = r.range(H * 0.25, H * 0.6),
        a = r() * TAU,
        o = at(pts, y, H),
        L = r.range(0.4, 1.4);
      tube(bark, [o, o.clone().add(V(Math.cos(a) * L, 0.1 * L, Math.sin(a) * L))], [0.03, 0.006], 4, [0.03, 0.06], r(), 0.7, 1, 1);
    }
  for (let i = 0; i < cnt; i++) {
    const t = i / cnt,
      y = lerp(H * 0.6, H * 0.98, t),
      a = i * 2.4 + r(),
      o = at(pts, y, H),
      L = lerp(2.7, 0.8, t * t) * r.range(0.7, 1.15),
      d = V(Math.cos(a), r.range(0.15, 0.55), Math.sin(a)).normalize(),
      e = o.clone().addScaledVector(d, L),
      f = flexAt(y, H, 0.4),
      ph = r();
    if (!lod)
      tube(
        bark,
        [
          o,
          o
            .clone()
            .addScaledVector(d, L * 0.5)
            .add(V(0, -0.08, 0)),
          e,
        ],
        [0.06, 0.035, 0.012],
        4,
        [f, f + 0.02, f + 0.05],
        ph,
        0.7,
        1,
        1
      );
    const m = lod ? 2 : 5;
    for (let k = 0; k < m; k++) {
      const q = d
          .clone()
          .add(V(r.range(-0.8, 0.8), r.range(-0.15, 0.7), r.range(-0.8, 0.8)))
          .normalize(),
        s = lod ? 2.1 : r.range(1.1, 1.7);
      card(leaf, o.clone().addScaledVector(d, L * r.range(0.35, 0.9)), q, s, s, r() * 3, 0.12, lod ? 1 : 2, ph, f + 0.03, f + 0.09, 0.5, p =>
        V(p.x, 1.2 + (p.y - H * 0.8) * 0.3, p.z).normalize()
      );
    }
  }
  return { bark: bark.geo(), leaf: leaf.geo() };
}
function birch(seed, lod, H, leafy = 1) {
  const r = rng(seed),
    bark = new Buf(),
    leaf = new Buf(),
    n = lod ? 4 : 10,
    pts = trunkLine(r, H, H * 0.045, n),
    rb = 0.085 + H * 0.005;
  tube(
    bark,
    pts,
    pts.map((_, i) => (i === 0 ? rb * 1.35 : rb * Math.pow(1 - (i / n) * 0.95, 0.8))),
    lod ? 5 : 9,
    pts.map(p => flexAt(p.y, H, 0.6)),
    0.5,
    1,
    0.6
  );
  const cnt = lod ? 10 : 22;
  for (let i = 0; i < cnt; i++) {
    const t = i / cnt,
      y = lerp(H * 0.3, H * 0.96, t),
      a = i * 2.4 + r() * 0.8,
      o = at(pts, y, H),
      L = lerp(2.4, 0.7, t) * r.range(0.7, 1.2),
      d = V(Math.cos(a) * 0.75, 0.75, Math.sin(a) * 0.75).normalize(),
      f = flexAt(y, H, 0.6),
      ph = r();
    const m = o.clone().addScaledVector(d, L * 0.55),
      e = o
        .clone()
        .addScaledVector(d, L)
        .add(V(Math.cos(a) * 0.25 * L, -0.3 * L, Math.sin(a) * 0.25 * L));
    if (!lod) {
      tube(bark, [o, m, e], [0.035, 0.02, 0.006], 4, [f, f + 0.03, f + 0.08], ph, 0.75, 1, 1);
      for (let k = 0; k < 3; k++) {
        const g = m.clone().lerp(e, r());
        tube(
          bark,
          [g, g.clone().add(V(r.range(-0.3, 0.3), -r.range(0.3, 0.8), r.range(-0.3, 0.3)))],
          [0.008, 0.002],
          3,
          [f + 0.05, f + 0.12],
          ph,
          0.7,
          1,
          1
        );
      }
    }
    const q = Math.round((lod ? 1 : 3) * leafy + r() * 0.6);
    for (let k = 0; k < q; k++) {
      const s = lod ? 1.7 : r.range(0.8, 1.3);
      card(
        leaf,
        m.clone().lerp(e, r()),
        V(r.range(-0.6, 0.6), -r.range(0.4, 1), r.range(-0.6, 0.6)).normalize(),
        s,
        s * 0.8,
        r() * 3,
        0.1,
        1,
        ph,
        f + 0.05,
        f + 0.14,
        0.75,
        p => V(p.x, 0.8, p.z).normalize()
      );
    }
  }
  return { bark: bark.geo(), leaf: leaf.geo() };
}
function dead(seed, lod, H) {
  const r = rng(seed),
    bark = new Buf();
  const seg = lod ? 4 : 7;
  const grow = (o, d, L, rad, lvl) => {
    const n = lod ? 2 : 4,
      pts = [o.clone()],
      q = d.clone();
    for (let i = 1; i <= n; i++) {
      q.add(V(r.range(-0.28, 0.28), r.range(-0.08, 0.16), r.range(-0.28, 0.28))).normalize();
      pts.push(pts[i - 1].clone().addScaledVector(q, L / n));
    }
    tube(
      bark,
      pts,
      pts.map((_, i) => rad * (1 - (0.72 * i) / n) * (i === 0 && !lvl ? 1.35 : 1)),
      Math.max(3, seg - lvl * 2),
      pts.map(p => flexAt(p.y, H, 0.18) + lvl * 0.012),
      r(),
      0.8,
      0.6,
      lvl ? 1 : 2
    );
    if (lvl < (lod ? 1 : 2)) {
      const m = lvl ? 3 : lod ? 5 : 9;
      for (let i = 0; i < m; i++) {
        const t = r.range(lvl ? 0.35 : 0.35, 0.97),
          p = pts[Math.min(n - 1, Math.floor(t * n))].clone().lerp(pts[Math.min(n, Math.floor(t * n) + 1)], (t * n) % 1),
          a = r() * TAU;
        grow(p, V(Math.cos(a), r.range(0.1, 0.9), Math.sin(a)).normalize(), L * r.range(0.22, 0.42), rad * (1 - 0.7 * t) * 0.55, lvl + 1);
      }
    }
  };
  grow(V(0, -0.4, 0), V(0.04, 1, 0.02).normalize(), H, 0.17, 0);
  return { bark: bark.geo(), leaf: null };
}
function bushy(seed, lod) {
  const r = rng(seed),
    bark = new Buf(),
    leaf = new Buf(),
    n = lod ? 6 : 15;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU,
      d = V(Math.cos(a) * r.range(0.2, 0.8), 1, Math.sin(a) * r.range(0.2, 0.8)).normalize(),
      L = r.range(0.8, 1.7),
      ph = r(),
      o = V(Math.cos(a) * 0.12, -0.1, Math.sin(a) * 0.12);
    if (!lod) tube(bark, [o, o.clone().addScaledVector(d, L)], [0.014, 0.004], 3, [0, 0.1], ph, 0.6, 1, 1);
    for (let k = 0; k < (lod ? 1 : 3); k++) {
      const s = lod ? 1.2 : r.range(0.5, 0.85);
      card(
        leaf,
        o.clone().addScaledVector(d, L * r.range(0.25, 0.8)),
        d
          .clone()
          .add(V(r.range(-0.6, 0.6), r.range(-0.4, 0.3), r.range(-0.6, 0.6)))
          .normalize(),
        s,
        s * 0.8,
        r() * 3,
        0.15,
        1,
        ph,
        0.05,
        0.13,
        0.55,
        p => V(p.x, 0.7, p.z).normalize()
      );
    }
  }
  return { bark: bark.geo(), leaf: leaf.geo() };
}
// variant: [имя, строитель, кора, листва, радиус ствола для столкновений, радиус кроны]
export const TREES = [
  { k: 'spruce1', f: l => spruce(11, l, 17, 2.9, 1.5), bark: 'bark_spruce', leaf: 'leaf_spruce', col: 0.33, H: 17, W: 6.6, w: 26 },
  { k: 'spruce2', f: l => spruce(23, l, 12.5, 2.35, 0.9), bark: 'bark_spruce', leaf: 'leaf_spruce', col: 0.27, H: 12.5, W: 5.4, w: 24 },
  { k: 'pine', f: l => pine(5, l, 19), bark: 'bark_pine', leaf: 'leaf_spruce', col: 0.32, H: 19.5, W: 7.4, w: 18 },
  { k: 'birch1', f: l => birch(7, l, 13.5, 1), bark: 'bark_birch', leaf: 'leaf_birch', col: 0.2, H: 13.8, W: 6.4, w: 11 },
  { k: 'birch2', f: l => birch(19, l, 10.5, 0.45), bark: 'bark_birch', leaf: 'leaf_birch', col: 0.17, H: 10.8, W: 5.8, w: 8 },
  { k: 'dead', f: l => dead(3, l, 9.5), bark: 'bark_spruce', leaf: null, col: 0.22, H: 10.5, W: 7, w: 9 },
  { k: 'young', f: l => spruce(41, l, 3.6, 1.15, 0.22), bark: 'bark_spruce', leaf: 'leaf_spruce', col: 0, H: 3.6, W: 2.7, w: 20 },
  { k: 'bush', f: l => bushy(9, l), bark: 'bark_spruce', leaf: 'leaf_oak', col: 0, H: 2.2, W: 3, w: 16 },
];
