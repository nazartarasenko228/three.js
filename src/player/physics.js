// Столкновения: вертикальный цилиндр против коробок (в том числе повёрнутых) и кругов, полы, пандусы, лучи.
import { clamp } from '../core/util.js';

const G = 4;
const key = (i, j) => (i + 512) * 2048 + (j + 512);
export class Physics {
  constructor(groundY) {
    this.ground = groundY;
    this.grid = new Map();
    this.floors = [];
    this.all = [];
    this.stamp = 0;
  }
  insert(c, x0, z0, x1, z1) {
    this.all.push(c);
    c.cells = [];
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++)
      for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) {
        const k = key(i, j);
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, (a = []));
        a.push(c);
        c.cells.push(a);
      }
    return c;
  }
  remove(c) {
    if (!c) return;
    for (const a of c.cells) {
      const i = a.indexOf(c);
      if (i >= 0) a.splice(i, 1);
    }
    const i = this.all.indexOf(c);
    if (i >= 0) this.all.splice(i, 1);
  }
  addCircle(x, z, r, y0, y1, tag) {
    return this.insert({ t: 0, x, z, r, y0, y1, tag, on: true, s: 0 }, x - r, z - r, x + r, z + r);
  }
  addObb(x, z, hx, hz, a, y0, y1, tag) {
    const c = Math.cos(a),
      s = Math.sin(a),
      ex = Math.abs(c) * hx + Math.abs(s) * hz,
      ez = Math.abs(s) * hx + Math.abs(c) * hz;
    return this.insert({ t: 1, x, z, hx, hz, c, s, y0, y1, tag, on: true }, x - ex, z - ez, x + ex, z + ez);
  }
  addBox(x0, y0, z0, x1, y1, z1, tag) {
    return this.addObb((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0, y0, y1, tag);
  }
  move(c, x, z, a) {
    const { hx, hz, y0, y1, tag, on, noSight } = c;
    this.remove(c);
    const n = this.addObb(x, z, hx, hz, a, y0, y1, tag);
    this.all.pop();
    Object.assign(c, { x, z, c: n.c, s: n.s, on, noSight });
    for (const cell of n.cells) cell[cell.indexOf(n)] = c;
    c.cells = n.cells;
    this.all.push(c);
    return c;
  }
  // камни, пни и коряги на склоне: низкие можно перешагнуть отовсюду, остальные не пускают ни с одной стороны
  settle(tags) {
    for (const c of this.all) {
      if (!tags.includes(c.tag)) continue;
      const r = (c.r ?? Math.hypot(c.hx, c.hz)) + 0.45;
      let lo = 1e9,
        hi = -1e9;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2,
          y = this.floorAt(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 50).y;
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      if (c.y1 < lo + 0.5) c.on = false;
      else {
        c.y1 = Math.max(c.y1, hi + 0.55);
        c.y0 = Math.min(c.y0, lo - 0.3);
      }
    }
  }
  // пол: прямоугольник; r — подъём вдоль оси ('x'|'z') от y к y1
  addFloor(x0, z0, x1, z1, y, surf = 'wood', ramp = null) {
    const f = { x0, z0, x1, z1, y, surf, ramp };
    this.floors.push(f);
    return f;
  }
  floorAt(x, z, y, step = 0.55) {
    let best = -1e9,
      surf = null,
      hole = false;
    for (const f of this.floors) {
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
      if (f.surf === 'hole') {
        hole = true;
        continue;
      }
      let h = f.y;
      if (f.ramp) {
        const t = f.ramp.axis === 'x' ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0);
        h = f.y + (f.ramp.y1 - f.y) * t;
      }
      if (h <= y + step && h > best) {
        best = h;
        surf = f.surf;
      }
    }
    if (!hole) {
      const g = this.ground(x, z);
      if (g > best && g <= y + 3) {
        best = g;
        surf = 'ground';
      }
    }
    return { y: best, surf: surf || 'ground' };
  }
  *near(x, z, r) {
    const st = ++this.stamp;
    for (let i = Math.floor((x - r) / G); i <= Math.floor((x + r) / G); i++)
      for (let j = Math.floor((z - r) / G); j <= Math.floor((z + r) / G); j++) {
        const a = this.grid.get(key(i, j));
        if (a)
          for (const c of a)
            if (c.st !== st) {
              c.st = st;
              yield c;
            }
      }
  }
  // выталкивание цилиндра радиуса r, занимающего [y+lo, y+h]
  resolve(p, r, h, lo = 0.42, filter = null) {
    let hit = null;
    for (let it = 0; it < 8; it++) {
      let any = false;
      for (const c of [...this.near(p.x, p.z, r)]) {
        if (!c.on || c.y1 < p.y + lo || c.y0 > p.y + h || (filter && filter(c))) continue;
        if (c.t === 0) {
          const dx = p.x - c.x,
            dz = p.z - c.z,
            d = Math.hypot(dx, dz),
            R = r + c.r;
          if (d < R - 1e-5) {
            const k = d > 1e-4 ? (R - d) / d : 0;
            p.x += d > 1e-4 ? dx * k : R;
            p.z += dz * k;
            any = true;
            hit = c;
          }
        } else {
          const dx = p.x - c.x,
            dz = p.z - c.z,
            lx = dx * c.c + dz * c.s,
            lz = -dx * c.s + dz * c.c,
            qx = clamp(lx, -c.hx, c.hx),
            qz = clamp(lz, -c.hz, c.hz);
          let nx = lx - qx,
            nz = lz - qz,
            d = Math.hypot(nx, nz),
            push;
          if (d > 1e-6) {
            if (d >= r - 1e-5) continue;
            push = r - d;
            nx /= d;
            nz /= d;
          } else {
            const ax = c.hx - Math.abs(lx),
              az = c.hz - Math.abs(lz);
            if (ax < az) {
              nx = Math.sign(lx) || 1;
              nz = 0;
              push = ax + r;
            } else {
              nx = 0;
              nz = Math.sign(lz) || 1;
              push = az + r;
            }
          }
          p.x += (nx * c.c - nz * c.s) * push;
          p.z += (nx * c.s + nz * c.c) * push;
          any = true;
          hit = c;
        }
      }
      if (!any) break;
    }
    return hit;
  }
  blocked(x, z, y, r, h, lo = 0.42, filter = null) {
    for (const c of this.near(x, z, r)) {
      if (!c.on || c.y1 < y + lo || c.y0 > y + h || (filter && filter(c))) continue;
      if (c.t === 0) {
        if (Math.hypot(x - c.x, z - c.z) < c.r + r) return c;
      } else {
        const dx = x - c.x,
          dz = z - c.z,
          lx = Math.abs(dx * c.c + dz * c.s) - c.hx,
          lz = Math.abs(-dx * c.s + dz * c.c) - c.hz;
        if (Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) < r) return c;
      }
    }
    return null;
  }
  // отрезок a→b: доля до первого препятствия (1 — свободно)
  ray(ax, ay, az, bx, by, bz, filter = null, ground = false) {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      L = Math.hypot(dx, dz),
      n = Math.max(1, Math.ceil((L / G) * 1.6));
    let best = 1,
      hit = null;
    const st = ++this.stamp;
    for (let k = 0; k <= n; k++) {
      const cx = Math.floor((ax + (dx * k) / n) / G),
        cz = Math.floor((az + (dz * k) / n) / G);
      for (let i = cx - 1; i <= cx + 1; i++)
        for (let j = cz - 1; j <= cz + 1; j++) {
          const a = this.grid.get(key(i, j));
          if (!a) continue;
          for (const c of a) {
            if (c.st === st) continue;
            c.st = st;
            if (!c.on || (filter && filter(c))) continue;
            const t = this.rayOne(c, ax, ay, az, dx, dy, dz);
            if (t < best) {
              best = t;
              hit = c;
            }
          }
        }
    }
    // полы и потолки между этажами
    for (const f of this.floors) {
      if (f.ramp || f.surf === 'hole' || !dy) continue;
      const t = (f.y - ay) / dy;
      if (t > 1e-4 && t < best) {
        const x = ax + dx * t,
          z = az + dz * t;
        if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) {
          best = t;
          hit = f;
        }
      }
    }
    if (ground)
      for (let k = 1; k <= 24; k++) {
        const t = k / 24;
        if (t >= best) break;
        const x = ax + dx * t,
          z = az + dz * t;
        if (ay + dy * t < this.ground(x, z) && !(Math.abs(x) < 5 && Math.abs(z) < 4)) {
          best = t;
          hit = null;
          break;
        }
      }
    this.hit = hit;
    return best;
  }
  rayOne(c, ax, ay, az, dx, dy, dz) {
    let t0 = 0,
      t1 = 1;
    const slab = (o, d, a, b) => {
      if (Math.abs(d) < 1e-9) return o >= a && o <= b;
      let p = (a - o) / d,
        q = (b - o) / d;
      if (p > q) [p, q] = [q, p];
      if (p > t0) t0 = p;
      if (q < t1) t1 = q;
      return t0 <= t1;
    };
    if (!slab(ay, dy, c.y0, c.y1)) return 2;
    if (c.t === 0) {
      const ox = ax - c.x,
        oz = az - c.z,
        a = dx * dx + dz * dz,
        b = ox * dx + oz * dz,
        q = ox * ox + oz * oz - c.r * c.r;
      if (a < 1e-9) return q < 0 ? t0 : 2;
      const D = b * b - a * q;
      if (D < 0) return 2;
      const s = Math.sqrt(D),
        u = (-b - s) / a,
        v = (-b + s) / a;
      t0 = Math.max(t0, u);
      t1 = Math.min(t1, v);
      return t0 <= t1 ? t0 : 2;
    }
    const ox = ax - c.x,
      oz = az - c.z;
    if (!slab(ox * c.c + oz * c.s, dx * c.c + dz * c.s, -c.hx, c.hx) || !slab(-ox * c.s + oz * c.c, -dx * c.s + dz * c.c, -c.hz, c.hz)) return 2;
    return t0;
  }
}
