// Навигация: слои (улица, дом, чердак, подвал), переходы между ними, поиск пути A* и спрямление.
import { Vector3 } from 'three';
import { F, HOUSE } from '../world/layout.js';

const A = HOUSE.attic,
  B = HOUSE.base;
const V = (x, y, z) => new Vector3(x, y, z);
class Layer {
  constructor(name, x0, z0, x1, z1, s, r) {
    Object.assign(this, { name, x0, z0, s, r, w: Math.round((x1 - x0) / s), h: Math.round((z1 - z0) / s) });
    const n = this.w * this.h;
    this.ok = new Uint8Array(n);
    this.gate = new Map();
    this.cost = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.done = new Uint32Array(n);
    this.stamp = 0;
  }
  idx(x, z) {
    const i = Math.floor((x - this.x0) / this.s),
      j = Math.floor((z - this.z0) / this.s);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  cx(k) {
    return this.x0 + ((k % this.w) + 0.5) * this.s;
  }
  cz(k) {
    return this.z0 + (Math.floor(k / this.w) + 0.5) * this.s;
  }
  free(k) {
    return k >= 0 && this.ok[k] && !(this.gate.size && this.gate.get(k)?.locked);
  }
  // ближайшая свободная клетка
  snap(x, z, max = 14) {
    const c = this.idx(x, z);
    if (this.free(c)) return c;
    const i0 = Math.floor((x - this.x0) / this.s),
      j0 = Math.floor((z - this.z0) / this.s);
    for (let R = 1; R <= max; R++) {
      let best = -1,
        bd = 1e9;
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== R) continue;
          const a = i0 + i,
            b = j0 + j;
          if (a < 0 || b < 0 || a >= this.w || b >= this.h) continue;
          const k = b * this.w + a;
          if (this.free(k)) {
            const d = i * i + j * j;
            if (d < bd) {
              bd = d;
              best = k;
            }
          }
        }
      if (best >= 0) return best;
    }
    return -1;
  }
  // свободна ли прямая
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(d / (this.s * 0.5)) || 1;
    for (let i = 0; i <= n; i++) if (!this.free(this.idx(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n))) return false;
    return true;
  }
  find(a, b, limit = 60000) {
    if (a < 0 || b < 0) return null;
    if (a === b) return [a];
    const st = ++this.stamp,
      w = this.w,
      bx = b % w,
      bz = Math.floor(b / w),
      H = k => {
        const dx = Math.abs((k % w) - bx),
          dz = Math.abs(Math.floor(k / w) - bz);
        return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
      };
    const hk = [],
      hf = [];
    const push = (k, f) => {
      let i = hk.length;
      hk.push(k);
      hf.push(f);
      while (i) {
        const p = (i - 1) >> 1;
        if (hf[p] <= f) break;
        hk[i] = hk[p];
        hf[i] = hf[p];
        i = p;
      }
      hk[i] = k;
      hf[i] = f;
    };
    const pop = () => {
      const r = hk[0],
        k = hk.pop(),
        f = hf.pop(),
        n = hk.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && hf[c + 1] < hf[c]) c++;
          if (hf[c] >= f) break;
          hk[i] = hk[c];
          hf[i] = hf[c];
          i = c;
        }
        hk[i] = k;
        hf[i] = f;
      }
      return r;
    };
    this.cost[a] = 0;
    this.seen[a] = st;
    this.from[a] = -1;
    push(a, H(a));
    let near = a,
      nd = H(a);
    while (hk.length && limit-- > 0) {
      const k = pop();
      if (k === b) {
        near = b;
        break;
      }
      if (this.done[k] === st) continue;
      this.done[k] = st;
      const h0 = H(k);
      if (h0 < nd) {
        nd = h0;
        near = k;
      }
      const x = k % w,
        z = Math.floor(k / w);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const X = x + dx,
            Z = z + dz;
          if (X < 0 || Z < 0 || X >= w || Z >= this.h) continue;
          const n = Z * w + X;
          if (this.done[n] === st || !this.free(n)) continue;
          if (dx && dz && (!this.free(z * w + X) || !this.free(Z * w + x))) continue;
          const c = this.cost[k] + (dx && dz ? 1.414 : 1);
          if (this.seen[n] !== st || c < this.cost[n]) {
            this.seen[n] = st;
            this.cost[n] = c;
            this.from[n] = k;
            push(n, c + H(n));
          }
        }
    }
    const out = [];
    for (let k = near; k >= 0; k = this.from[k]) out.push(k);
    return out.reverse();
  }
}
export class Nav {
  constructor(g) {
    this.g = g;
    this.L = {
      out: new Layer('out', -48, -81, 48, 77, 0.5, 0.33),
      ground: new Layer('ground', -5.5, -4.5, 5.5, 4.5, 0.25, 0.25),
      attic: new Layer('attic', -5.5, -4.5, 5.5, 4.5, 0.25, 0.25),
      base: new Layer('base', -5.5, -4.5, 5.5, 4.5, 0.25, 0.25),
    };
    const { out, attic, base } = this.L;
    this.scan(out, (x, z) => (Math.abs(x) < 5.75 && Math.abs(z) < 4.75 ? null : g.terrain.y(x, z)));
    this.ground();
    this.scan(attic, (x, z) => (x < -4.45 && z > -0.6 ? null : Math.abs(z) > 2.85 ? null : A));
    this.scan(base, (x, z) => (x < -4.5 && z < 3.7 ? null : B));
    // переходы: слой a → слой b через цепочку точек
    this.links = [
      { a: 'out', b: 'ground', pts: [V(-1.25, 0.2, 7.0), V(-1.25, F, 5.5), V(-1.25, F, 3.7)], door: 'front' },
      { a: 'ground', b: 'attic', pts: [V(-4.92, F, 3.95), V(-4.92, F, 3.1), V(-4.92, A, -0.6), V(-4.92, A, -1.15)], door: 'attic' },
      { a: 'ground', b: 'base', pts: [V(-4.0, F, 0), V(-4.92, F, 0), V(-4.92, F, 0.45), V(-4.92, B, 3.7), V(-4.75, B, 3.95)], door: 'basement' },
    ];
  }
  // полотна распахнутых дверей: через них нельзя прокладывать путь
  leaves() {
    return (this.lv ||= this.g.doors.flatMap(d =>
      (d.both ? [1, -1] : [1]).map(k => {
        const an = d.base + k * d.sgn * d.ang,
          x = d.root.position.x,
          z = d.root.position.z;
        return { y: d.y, x, z, ex: Math.cos(an) * d.s * d.w, ez: -Math.sin(an) * d.s * d.w, l2: d.w * d.w };
      })
    ));
  }
  leafAt(x, z, y, r) {
    for (const v of this.leaves()) {
      if (Math.abs(v.y - y) > 1) continue;
      const t = Math.max(0, Math.min(1, ((x - v.x) * v.ex + (z - v.z) * v.ez) / v.l2));
      if (Math.hypot(x - v.x - v.ex * t, z - v.z - v.ez * t) < r) return true;
    }
    return false;
  }
  scan(L, floor) {
    const P = this.g.phys,
      skip = c => c.tag === 'door' || c.tag === 'glass' || c.noNav;
    for (let k = 0; k < L.ok.length; k++) {
      const x = L.cx(k),
        z = L.cz(k),
        y = floor(x, z);
      if (y === null) {
        L.ok[k] = 0;
        continue;
      }
      const fy = L.name === 'out' ? P.floorAt(x, z, y + 0.3).y : y;
      L.ok[k] = P.blocked(x, z, fy, L.r, 1.7, 0.42, skip) || this.leafAt(x, z, fy, L.r + 0.02) ? 0 : 1;
      if (L.name !== 'out') L.gate.delete(k);
      if (L.ok[k] && L.name !== 'out') {
        const d = P.blocked(x, z, fy, 0.1, 1.7, 0.42, c => c.tag !== 'door');
        if (d?.door) L.gate.set(k, d.door);
      }
    }
    L.floor = floor;
  }
  // первый этаж пересчитывается, когда в доме двигается мебель
  ground() {
    this.scan(this.L.ground, (x, z) => (x < -4.45 && z > 0.4 && z < 3.25 ? null : F));
  }
  layerOf(p) {
    if (Math.abs(p.x) < 5.6 && p.z > -4.6 && p.z < 4.6) return p.y < -0.9 ? 'base' : p.y > 2.4 ? 'attic' : 'ground';
    return 'out';
  }
  // цепочка слоёв между двумя слоями
  route(a, b) {
    const q = [[a]],
      seen = new Set([a]);
    while (q.length) {
      const p = q.shift(),
        l = p.at(-1);
      if (l === b) return p;
      for (const k of this.links) {
        const n = k.a === l ? k.b : k.b === l ? k.a : null;
        if (n && !seen.has(n)) {
          seen.add(n);
          q.push([...p, n]);
        }
      }
    }
    return null;
  }
  segment(L, ax, az, bx, bz) {
    const a = L.snap(ax, az),
      b = L.snap(bx, bz);
    const ks = L.find(a, b);
    if (!ks) return [];
    const y = (x, z) => (L.name === 'out' ? this.g.phys.floorAt(x, z, this.g.terrain.y(x, z) + 0.5).y : (L.floor(x, z) ?? 0));
    const pts = ks.map(k => [L.cx(k), L.cz(k)]);
    if (L.free(L.idx(bx, bz)) && ks.at(-1) === b) pts.push([bx, bz]);
    const out = [];
    let i = 0;
    while (i < pts.length) {
      out.push(pts[i]);
      if (i === pts.length - 1) break;
      let j = i + 1;
      const far = Math.min(pts.length - 1, i + 40);
      for (let t = far; t > i + 1; t -= Math.max(1, (t - i) >> 2))
        if (L.clear(...pts[i], ...pts[t])) {
          j = t;
          break;
        }
      i = j;
    }
    return out.map(([x, z]) => V(x, y(x, z), z));
  }
  path(from, to) {
    const la = this.layerOf(from),
      lb = this.layerOf(to),
      r = this.route(la, lb);
    if (!r) return [];
    let cur = from;
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const L = this.L[r[i]];
      if (i < r.length - 1) {
        const k = this.links.find(l => (l.a === r[i] && l.b === r[i + 1]) || (l.b === r[i] && l.a === r[i + 1]));
        const pts = k.a === r[i] ? k.pts : [...k.pts].reverse();
        out.push(...this.segment(L, cur.x, cur.z, pts[0].x, pts[0].z));
        if (this.g.house.doors[k.door].locked) {
          out.blocked = true;
          return out;
        }
        out.push(...pts.map(p => p.clone()));
        cur = pts.at(-1);
      } else out.push(...this.segment(L, cur.x, cur.z, to.x, to.z));
    }
    return out;
  }
  near(p) {
    const L = this.L[this.layerOf(p)],
      k = L.snap(p.x, p.z, 24);
    if (k < 0) return p.clone();
    const x = L.cx(k),
      z = L.cz(k);
    return V(x, L.name === 'out' ? this.g.terrain.y(x, z) : L.floor(x, z), z);
  }
}
