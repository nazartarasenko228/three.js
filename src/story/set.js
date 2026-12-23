// Сюжетные предметы в мире и их состояние. sync(S) приводит мир к сохранению при любом порядке действий.
import { fuse } from '../core/fuse.js';
import * as T from 'three';
import { F, HOUSE, WELL } from '../world/layout.js';
import { box } from '../world/build.js';
import { mat, plain, patch } from '../core/materials.js';
import { cut, boxPlanes } from '../puzzles/cut.js';
import { damp } from '../core/util.js';

const B = HOUSE.base,
  A = HOUSE.attic,
  D = Math.PI / 180,
  V = (x, y, z) => new T.Vector3(x, y, z);
export class StorySet {
  constructor(g) {
    this.g = g;
    this.paper = {};
    const y = (x, z) => g.terrain.y(x, z),
      t = F + 0.76;
    // доска с объявлением у тропы
    {
      const x = -5.3,
        z = 51.4,
        h = y(x, z),
        G = new T.Group();
      G.position.set(x, h, z);
      G.rotation.y = 0.75;
      for (const s of [-0.42, 0.42]) {
        const p = box(0.08, 1.9, 0.08, mat('beam'), 1.2);
        p.position.set(s, 0.85, 0);
        G.add(p);
      }
      for (let i = 0; i < 4; i++) {
        const p = box(1.0, 0.2, 0.03, mat('planks', { color: 0xc4b8a4 }), 1.3);
        p.position.set(0, 1.02 + i * 0.205, 0.05);
        G.add(p);
      }
      const rf = box(1.16, 0.03, 0.34, mat('planks'), 1.3);
      rf.position.set(0, 1.86, 0.06);
      rf.rotation.x = 0.22;
      G.add(rf);
      g.scene.add(G);
      g.phys.addObb(x, z, 0.5, 0.08, -0.75, h - 1, h + 1.9, 'post');
      const o = V(0.03, 1.36, 0.071)
        .applyAxisAngle(V(0, 1, 0), 0.75)
        .add(G.position);
      this.put('flyer', o, [0, 0.75, 0.03]);
    }
    this.put('kitchen', V(3.32, t + 0.004, 2.36), [-Math.PI / 2, 0, 0.35]);
    this.put('drawing', V(1.52, F + 1.48, -4.338), [0, 0, 0.02]);
    this.put('photo78', V(-4.375, F + 1.55, 2.12), [0, 90 * D, 0.01]);
    this.put('photo84', V(-4.375, F + 1.5, 2.72), [0, 90 * D, -0.05]);
    this.put('photo81', V(0.685, F + 1.55, 2.98), [0, 90 * D, -0.02]);
    this.put('photo83', V(-0.612, F + 1.52, -1.95), [0, 90 * D, 0.02]);
    const d = F + 0.961;
    this.put('safenote', V(-3.38, d, -3.62), [-Math.PI / 2, 0, 0.12]);
    this.put('diary', V(-3.05, d, -3.7), [-Math.PI / 2, 0, -0.1]);
    this.put('radiolog', V(-2.28, F + 1.52, -4.338), [0, 0, -0.03]);
    this.put('fusenote', V(25.28, 1.8, -6.545), [0, 0, 0.03]);
    this.put('towerlog', V(-9.28, 2.285, -59.14), [-Math.PI / 2, 0, 0.22]);
    this.put('egorletter', V(3.42, B + 1.42, -0.058), [0, 0, 0.02]);
    this.put('photocar', V(-3.0, F + 0.541, 3.98), [-Math.PI / 2, 0, 2.7]);
    this.studyKey = g.furnish.p.put('key', 2.78, A + 0.364, -0.3, { max: 0.09, r: 40 });
    g.vis.add(this.studyKey);
    for (const k in this.paper) g.vis.add(this.paper[k]);
    this.cloths();
    this.hood();
    this.steps();
    this.well();
    this.egorSet();
    for (const w of [g.puz.safe.loot, g.puz.safe.keys]) g.vis.add(w);
  }
  put(id, p, r) {
    const m = this.g.papers.mesh(id);
    m.position.copy(p);
    m.rotation.set(...r);
    this.g.scene.add(m);
    m.userData.size = V(0.3, 0.3, 0.3);
    this.paper[id] = m;
    return m;
  }
  // ткань на зеркале и упавшая на пол
  cloths() {
    const g = this.g,
      M = g.furnish.mirrorAt,
      geo = new T.PlaneGeometry(0.98, 1.78, 30, 24),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        v = 0.5 - p.getY(i) / 1.78;
      p.setZ(i, Math.sin(x * 21 + v * 1.4) * 0.02 * (0.35 + v) + Math.sin(x * 47) * 0.007 + 0.02);
      p.setX(i, x * (1 - 0.06 * Math.sin(v * 3)));
      p.setY(i, p.getY(i) - Math.abs(Math.sin(x * 5)) * 0.03 * (1 - v));
    }
    geo.computeVertexNormals();
    const m = (this.cover = new T.Mesh(geo, mat('fabric', { color: 0x8f8a7a, side: T.DoubleSide })));
    m.position.set(M.x, M.y - 0.03, M.z + 0.045);
    m.castShadow = m.receiveShadow = true;
    g.scene.add(m);
    const q = new T.PlaneGeometry(1.0, 0.75, 34, 26),
      a = q.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        z = a.getY(i),
        r = Math.hypot(x / 0.5, z / 0.375);
      a.setZ(
        i,
        Math.max(
          0.002,
          (0.085 * (1 - r * r) + Math.abs(Math.sin(x * 17 + Math.sin(z * 9) * 2)) * 0.05 + Math.sin(z * 23 + x * 8) * 0.018) * Math.max(0, 1.15 - r)
        )
      );
      a.setX(i, x * (0.9 + 0.14 * Math.sin(z * 12)));
      a.setY(i, z * (0.9 + 0.16 * Math.sin(x * 9)));
    }
    q.computeVertexNormals();
    const h = (this.heap = new T.Mesh(q, m.material));
    h.rotation.x = -Math.PI / 2;
    h.position.set(M.x + 0.05, F + 0.003, M.z + 0.5);
    h.castShadow = h.receiveShadow = true;
    g.scene.add(h);
  }
  // капот открывается, под ним пустая полка аккумулятора; дворники отделяются от кузова, чтобы двигаться
  hood() {
    const g = this.g,
      c = (this.car = g.furnish.car),
      old = c.children[0],
      z0 = 1.2,
      { inside, outside } = cut(c, boxPlanes(-0.66, 0.7, z0, 0.66, 2, 1.8));
    c.remove(old);
    c.add(outside);
    const h = (this.lid = new T.Group());
    h.position.set(0, 0.92, z0);
    inside.position.set(0, -0.92, -z0);
    h.add(inside);
    c.add(h);
    this.wipers = [];
    const N = V(0, 0.69, 0.724);
    for (const [x0, x1, px] of [
      [0.11, 0.6, 0.15],
      [-0.37, 0.108, -0.33],
    ]) {
      const det = outside.children.find(k => k.material.name === 'Details'),
        t = new T.Group();
      outside.remove(det);
      t.add(det);
      const q = cut(t, boxPlanes(x0, 0.955, 0.86, x1, 1.12, 1.065));
      outside.add(...q.outside.children);
      const w = new T.Group();
      w.position.set(px, 0.985, 1.015);
      q.inside.position.copy(w.position).negate();
      w.add(q.inside);
      w.userData.axis = N;
      c.add(w);
      this.wipers.push(w);
    }
    // передние кресла стоят слишком близко к рулю: отодвигаем их назад
    {
      const p = outside.children.find(k => k.material.name === 'Interior').geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        let ok = true;
        for (let k = i; k < i + 3; k++) {
          const x = p.getX(k),
            y = p.getY(k),
            z = p.getZ(k);
          if (Math.abs(x) > 0.64 || y < 0.47 || z < -0.215 || z > 0.5 || (y < 0.67 && z < -0.185)) ok = false;
        }
        if (ok) for (let k = i; k < i + 3; k++) p.setZ(k, p.getZ(k) - 0.27);
      }
    }
    this.glassCar = [];
    for (const k of [...outside.children, ...inside.children])
      if (/Windows|Transparent/i.test(k.material.name)) {
        k.castShadow = false;
        k.renderOrder = 31;
        this.glassCar.push(k);
      }
    const dk = plain(0x14120f, { roughness: 0.75, metalness: 0.3 }),
      bay = (w, hh, d, x, y, z, m = dk) => {
        const b = box(w, hh, d, m);
        b.position.set(x, y, z);
        c.add(b);
        return b;
      };
    bay(1.3, 0.02, 0.6, 0, 0.42, 1.5);
    bay(0.02, 0.36, 0.6, -0.66, 0.58, 1.5);
    bay(0.02, 0.36, 0.6, 0.66, 0.58, 1.5);
    bay(1.3, 0.4, 0.02, 0, 0.6, 1.2);
    bay(1.3, 0.34, 0.02, 0, 0.58, 1.79);
    const e = g.assets.get('generator', { h: 0.36 });
    e.position.set(0.12, 0.42, 1.48);
    e.rotation.y = Math.PI / 2;
    c.add(e);
    this.tray = bay(0.3, 0.02, 0.22, -0.44, 0.55, 1.5, plain(0x3a2a20, { roughness: 0.9 }));
    const bt = (this.batCar = g.assets.get('battery', { w: 0.26 }));
    bt.position.set(-0.44, 0.56, 1.5);
    c.add(bt);
    this.lidA = 0;
    this.lidTo = 0;
    g.updaters.push(dt => {
      if (Math.abs(this.lidA - this.lidTo) > 0.001) {
        this.lidA = damp(this.lidA, this.lidTo, 3.5, dt);
        h.rotation.x = -this.lidA * 1.05;
      }
    });
  }
  // мокрые следы от двери в спальню
  steps() {
    const g = this.g,
      tx = g.furnish.p.canvas(64, 128, (x, w, h) => {
        x.clearRect(0, 0, w, h);
        x.fillStyle = 'rgba(10,8,6,.9)';
        x.beginPath();
        x.ellipse(32, 42, 17, 28, 0, 0, 7);
        x.fill();
        x.beginPath();
        x.ellipse(33, 100, 12, 17, 0, 0, 7);
        x.fill();
        x.fillRect(23, 60, 17, 32);
        for (let i = 0; i < 5; i++) {
          x.beginPath();
          x.ellipse(15 + i * 9, 12 - Math.sin(i * 0.8) * 4, 4.5, 10, 0, 0, 7);
          x.fill();
        }
      });
    const G = (this.prints = new T.Group()),
      m = patch(
        new T.MeshStandardMaterial({
          map: tx,
          transparent: true,
          depthWrite: false,
          roughness: 0.12,
          color: 0x555049,
          opacity: 0.75,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
        { wet: 0 }
      );
    const path = [
      [-1.25, 4.1],
      [-1.25, 3.3],
      [-1.1, 2.4],
      [-0.8, 1.5],
      [-0.35, 0.6],
      [-0.05, -0.2],
      [0.1, -1.0],
      [0.6, -1.7],
      [1.4, -2.2],
      [2.2, -2.5],
    ];
    const L = [];
    for (let i = 0; i + 1 < path.length; i++) L.push([path[i], path[i + 1]]);
    let k = 0;
    for (const [a, b] of L) {
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]),
        s = k++ % 2 ? 0.11 : -0.11;
      const q = new T.Mesh(new T.PlaneGeometry(0.115, 0.31), m);
      q.rotation.set(-Math.PI / 2, 0, yaw + Math.PI);
      q.position.set(a[0] + Math.cos(yaw) * s, F + 0.006, a[1] - Math.sin(yaw) * s);
      q.receiveShadow = true;
      q.renderOrder = 4;
      G.add(q);
    }
    fuse(G);
    g.scene.add(G);
  }
  well() {
    const g = this.g,
      y = g.furnish.yard.wellY;
    this.can = g.furnish.p.put('jerrycan', WELL.x + 0.3, y - 1.6, WELL.z + 0.22, { h: 0.44, r: 30, id: 'canister' });
    this.rope = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 1, 8), plain(0x6e5a3a));
    this.rope.castShadow = true;
    g.scene.add(this.rope);
    g.vis.add(this.can, 'out');
    this.canY = -1.6;
  }
  canAt(h) {
    const y = this.g.furnish.yard.wellY;
    this.canY = h;
    this.can.position.y = y + h;
    const a = y + h + 0.4,
      b = y + 1.74;
    this.rope.position.set(this.can.position.x, (a + b) / 2, this.can.position.z);
    this.rope.scale.y = Math.max(0.05, b - a);
  }
  egorSet() {
    const g = this.g,
      l = (this.egorLamp = g.furnish.yard.lantern('egorTable', 3.95, F + 0.76 + 0.34, 2.1, {
        box: g.furnish.lamps.kitchenE.box,
        I: 3.4,
        R: 5.5,
        on: false,
      }));
    this.lanternE = l;
    const m = g.assets.get('lantern', { h: 0.34, own: true }),
      em = plain(0x000000, { emissive: 0xffa850, emissiveIntensity: 0, patch: { wet: 0 }, name: 'egorHand' }),
      b = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), em);
    b.scale.y = 1.7;
    b.position.y = 0.15;
    m.add(b);
    m.traverse(k => {
      k.castShadow = false;
    });
    const h = (this.handLamp = new T.Group());
    m.position.y = -0.34;
    h.add(m);
    g.scene.add(h);
    h.visible = false;
    this.hand = g.lights.lamp({
      name: 'egorHand',
      pos: [0, 0, 0],
      color: 0xffb870,
      I: 6,
      R: 11,
      box: null,
      flick: 0.18,
      bounce: 0,
      em: [em],
      emI: 12,
      on: false,
      spot: { dir: V(0, -0.25, 1), angle: 1.25, pen: 0.6, I: 20, R: 15, fill: 1.5, vol: 0.35 },
    });
  }
  // фонарь в руке идущего Егора
  carry(on) {
    this.carrying = on;
    this.handLamp.visible = on;
    this.hand.on = on;
  }
  update(dt) {
    const g = this.g;
    if (this.carrying) {
      const e = g.actors.egor,
        h = e.bone('hand_r').getWorldPosition(V());
      this.handLamp.position.copy(h).y -= 0.03;
      this.handLamp.rotation.set(Math.sin(g.time * 2.3) * 0.12, e.root.rotation.y, Math.sin(g.time * 1.9) * 0.1);
      this.hand.pos.copy(h).y -= 0.22;
      this.hand.spot.dir.set(Math.sin(e.root.rotation.y), -0.18, Math.cos(e.root.rotation.y)).normalize();
      this.hand.pos.addScaledVector(this.hand.spot.dir, 0.12);
    }
    const r = g.furnish.p.named.rocking,
      a = (this.rockA = damp(this.rockA || 0, 0, 0.12, dt));
    r.rotation.order = 'YXZ';
    r.rotation.x = Math.sin(g.time * 2.6) * 0.13 * Math.min(1, a);
  }
  // ---- состояние мира из сохранения
  sync(S) {
    const g = this.g,
      f = S.flags,
      L = g.furnish.lamps,
      has = k => S.items.includes(k) || f['in_' + k],
      hide = (o, v) => {
        o.userData.hidden = !!v;
        o.visible = !v;
      },
      N = g.furnish.p.named,
      D_ = g.house.doors;
    for (const k of ['hallE', 'kitchenE', 'bedroomE', 'studyE', 'shedE', 'boothE']) L[k].on = !!f.power;
    g.furnish.yard.beaconOn = !!f.power;
    L.cellar.on = !has('battery');
    L.attic.on = !!f.power;
    L.egorTable.on = !!f.power && !f.egorGone;
    L.egorTable.mesh.userData.hidden = !L.egorTable.on;
    for (const k in this.paper)
      hide(
        this.paper[k],
        S.notes.includes(k) &&
          !['photo78', 'photo81', 'photo83', 'photo84', 'drawing', 'flyer', 'radiolog', 'egorletter', 'fusenote', 'diary', 'towerlog'].includes(k)
      );
    hide(this.paper.photo84, !f.power);
    hide(this.paper.photocar, !f.photocar || S.notes.includes('photocar'));
    hide(this.studyKey, S.items.includes('studyKey') || f.study);
    hide(N.battery, has('battery'));
    hide(g.puz.safe.loot, has('carkeys'));
    this.batCar.visible = !!f.in_battery;
    this.cover.visible = !f.power;
    this.heap.visible = !!f.power;
    this.prints.visible = !!f.power;
    g.furnish.mirror.on = !!f.power;
    g.puz.safe.sync(f.safe);
    g.puz.fuses.sync(f.power);
    g.puz.padlock.sync(f.well);
    this.canAt(f.winch ? 0.92 : -1.6);
    hide(this.can, has('canister'));
    this.rope.visible = !has('canister');
    this.lidA = -1;
    this.lidTo = f.hood && !f.in_battery ? 1 : 0;
    D_.study.locked = f.study ? null : 'studyKey';
    D_.basement.locked = f.basement ? null : 'basementKey';
    D_.attic.locked = f.power ? null : 'power';
    D_.cell.locked = f.lera ? null : 'cellKey';
    const a = {
      front: 0,
      study: f.study ? 0.6 : 0,
      bedroom: 0.45,
      kitchen: 0.9,
      basement: f.basement ? 0.95 : 0,
      attic: f.power ? 1 : 0,
      cell: f.lera ? 1 : 0,
    };
    for (const k in a) {
      D_[k].set(a[k]);
      D_[k].stuck = 0;
    }
    // стулья, переставленные за спиной
    const ch = (o, x, z, r) => {
      o.position.x = x;
      o.position.z = z;
      o.rotation.y = r * D;
      g.phys.move(o.userData.col, x, z, -r * D);
    };
    const [ca, cb] = g.furnish.chairs;
    if (f.chairs) {
      ch(ca, 1.75, 3.25, 200);
      ch(cb, 1.95, 0.7, 45);
      ch(N.hallChair, -2.55, 0.9, 195);
    } else {
      ch(ca, 2.55, 3.25, 172);
      ch(cb, 2.5, 1.42, 12);
      ch(N.hallChair, -0.45, 3.95, 200);
    }
    const E = g.actors.egor;
    this.carry(false);
    if (f.power && !f.egorGone) {
      E.root.scale.setScalar(1);
      E.show();
      E.play('sit', 0);
      E.place(4.34, F, 2.35, -Math.PI / 2);
    } else E.show(false);
    if (g.papers.band) g.papers.band.visible = true;
    const Lr = g.actors.lera;
    if (!f.lera) {
      Lr.show();
      Lr.play('idle2', 0);
      Lr.place(2.75, B, -1.15, 0.06);
      Lr.lookAt(null);
    } else Lr.show(false);
  }
  chairsMoved() {
    const S = this.g.S;
    S.flags.chairs = true;
    const g = this.g,
      [a, b] = g.furnish.chairs,
      ch = (o, x, z, r) => {
        o.position.x = x;
        o.position.z = z;
        o.rotation.y = r * D;
        g.phys.move(o.userData.col, x, z, -r * D);
      };
    ch(a, 1.75, 3.25, 200);
    ch(b, 1.95, 0.7, 45);
    g.nav?.ground();
  }
}
