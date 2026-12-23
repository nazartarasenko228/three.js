// Отсечение по помещениям: рисуем только комнаты, видимые через открытые двери и окна.
import { ROOM } from './house.js';

const LINK = [
  ['hall', 'study', 'study'],
  ['hall', 'bedroom', 'bedroom'],
  ['hall', 'kitchen', 'kitchen'],
  ['hall', 'cellar', 'basement'],
  ['hall', 'attic', 'attic'],
  ['cellar', 'cell', 'cell'],
  ['hall', 'out', 'front'],
];
const WINDOWS = new Set(['hall', 'kitchen', 'bedroom', 'study', 'attic']);
export class Visibility {
  constructor(g) {
    this.g = g;
    this.items = [];
    for (const o of g.furnish.p.list) this.add(o);
    const h = g.house;
    this.cellarParts = Object.entries(h.parts)
      .filter(([k]) => /cellar/.test(k))
      .map(e => e[1]);
  }
  roomOf(p) {
    for (const k of ['cell', 'cellar', 'attic', 'hall', 'kitchen', 'bedroom', 'study']) {
      const b = ROOM[k];
      if (p.x > b[0] && p.x < b[3] && p.y > b[1] - 0.1 && p.y < b[4] && p.z > b[2] && p.z < b[5]) return k;
    }
    if (p.x > -5.5 && p.x < 5.5 && Math.abs(p.z) < 4.5) return p.y < 0.4 ? 'cellar' : p.y > 3.1 ? 'attic' : 'hall';
    return 'out';
  }
  // far — с какого расстояния предмет уже не разглядеть
  add(o, room, far) {
    const s = o.userData.size,
      r = s ? Math.max(s.x, s.y, s.z) : 1;
    this.items.push({ o, room: room || this.roomOf(o.position), far: far || Math.min(75, 9 + r * 26), want: true });
  }
  update(eye) {
    const g = this.g,
      D = g.house.doors,
      cur = this.roomOf(eye),
      see = new Set([cur]);
    const q = [cur];
    while (q.length) {
      const r = q.pop();
      for (const [a, b, d] of LINK) {
        const o = a === r ? b : b === r ? a : null;
        if (!o || see.has(o) || !(D[d].a > 0.015 || o === 'cell')) continue;
        see.add(o);
        if (o !== 'out') q.push(o);
      }
    }
    if (cur === 'hall' && eye.x < -4.4) see.add('attic');
    const outside = cur === 'out',
      near = Math.max(Math.abs(eye.x) - 5.5, Math.abs(eye.z) - 4.5);
    if (outside && near < 13) for (const w of WINDOWS) if (w !== 'attic') see.add(w);
    if (outside && near >= 13) {
      see.clear();
      see.add('out');
    }
    const under = cur === 'cellar' || cur === 'cell';
    const views = WINDOWS.has(cur) || see.has('out') || outside;
    this.see = see;
    this.under = under;
    if (see.has('attic') && cur !== 'attic' && cur !== 'hall') see.delete('attic');
    for (const it of this.items) {
      let v = it.room === 'out' ? !under && views : see.has(it.room);
      if (v) {
        const p = it.o.position;
        v = Math.hypot(p.x - eye.x, p.z - eye.z) < it.far;
      }
      it.vis = v;
      it.o.visible = v && it.o.userData.hidden !== true;
    }
    // персонаж за стеной живёт своей жизнью, но не рисуется
    for (const k in g.actors) {
      const A = g.actors[k],
        r = A.root.visible ? this.roomOf(A.root.position) : null;
      A.inner.visible = k === 'andrei' || (r === 'out' ? !under && views : see.has(r));
    }
    for (const d of g.doors) d.root.visible = d.name === 'cell' || d.name === 'basement' || !under;
    const f = !under;
    g.forest.root.visible = f;
    g.terrain.root.visible = f;
    g.terrain.strip.visible = f && eye.x < -20;
    g.weather.sky.visible = f;
    const cel = see.has('cellar') || under;
    for (const m of this.cellarParts) m.visible = cel;
    g.house.doors.cell.root.visible = cel;
  }
}
