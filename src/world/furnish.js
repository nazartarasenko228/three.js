// Обстановка: предметы по комнатам, лампы, укрытия, машина и всё, что стоит снаружи.
import * as T from 'three';
import { Props } from './props.js';
import { ROOM } from './house.js';
import { F, CAR } from './layout.js';
import { plain, mat, patch } from '../core/materials.js';
import { box } from './build.js';
import { Mirror } from './mirror.js';
import { Yard } from './yard.js';

const D = Math.PI / 180;
export class Furnish {
  constructor(g) {
    this.g = g;
    this.p = new Props(g);
    this.lamps = {};
    this.hides = [];
    this.hall();
    this.kitchen();
    this.bedroom();
    this.study();
    this.attic();
    this.cellar();
    this.outside();
    this.yard = new Yard(g, this);
  }
  bulb(name, x, y, z, room, o = {}) {
    // голая лампочка на проводе
    const g = this.g,
      m = this.p.put('bulb', x, y - 0.25, z, { h: 0.15, own: true, shadow: false });
    const em = [];
    m.traverse(k => {
      if (k.isMesh)
        for (const q of [k.material].flat()) {
          q.emissive = new T.Color(1, 0.72, 0.4);
          q.emissiveIntensity = 0;
          em.push(q);
        }
    });
    const w = box(0.008, 0.25, 0.008, plain(0x0a0a0a));
    w.position.set(x, y - 0.12, z);
    w.castShadow = false;
    g.scene.add(w);
    return (this.lamps[name] = g.lights.lamp({
      name,
      pos: [x, y - 0.27, z],
      color: 0xffd09a,
      I: o.I ?? 5.5,
      R: o.R ?? 7,
      box: ROOM[room],
      flick: o.flick ?? -0.45,
      bounce: o.bounce ?? 0.005,
      em,
      emI: 6,
      on: false,
      spot: { dir: new T.Vector3(0.02, -1, 0.01), angle: 1.28, pen: 0.6, I: o.S ?? 16, R: 8, fill: 0.5, vol: 0.14 },
    }));
  }
  kero(name, x, y, z, room, o = {}) {
    // керосиновая лампа
    const m = this.p.put('kerolamp', x, y, z, { h: 0.36, own: true, r: o.r || 0 });
    m.traverse(k => {
      if (k.isMesh) {
        k.castShadow = false;
      }
    });
    const fl = new T.Mesh(
      new T.SphereGeometry(0.016, 10, 8),
      patch(new T.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa040, emissiveIntensity: 0 }), { wet: 0 })
    );
    fl.scale.set(0.8, 2.1, 0.8);
    fl.position.set(0, 0.185, 0);
    fl.castShadow = false;
    m.add(fl);
    const d = o.dir ? new T.Vector3(...o.dir) : new T.Vector3(0, -0.2, 1);
    const l = (this.lamps[name] = this.g.lights.lamp({
      name,
      pos: [x, y + 0.24, z],
      color: 0xffc58c,
      I: o.I ?? 5,
      R: o.R ?? 6,
      box: ROOM[room],
      flick: 0.2,
      bounce: o.bounce ?? 0.0042,
      em: [fl.material],
      emI: 9,
      on: o.on ?? true,
      spot: { dir: d.normalize(), angle: 1.25, pen: 0.5, I: o.S ?? 11, R: 9, fill: 0.55, vol: 0.12 },
    }));
    l.mesh = m;
    return l;
  }
  // свет, падающий из окна наружу, и светящееся стекло
  spill(room, lamp, w, k = 1) {
    const g = this.g,
      o = 0.9 * w.out,
      x = w.ax === 'x' ? w.m : w.c + o,
      z = w.ax === 'x' ? w.c + o : w.m,
      y = (w.y0 + w.y1) / 2;
    const L = g.lights.lamp({
      name: 'spill_' + room,
      pos: [x, y - 0.1, z],
      color: 0xffa050,
      I: 2.6 * k,
      R: 7.5,
      box: null,
      flick: 0.12,
      bounce: 0,
      em: [w.mesh.material],
      emI: 0.55 * k,
      on: false,
    });
    (lamp.kids ||= []).push(L);
    g.updaters.push(() => {
      L.on = lamp.on && !lamp.dead;
    });
    return L;
  }
  hall() {
    const p = this.p,
      g = this.g;
    p.put('grandclock', -4.12, F, 1.35, { h: 2.15, r: 90, col: true, id: 'clockHall', tint: 0x77806a });
    const dl = p.dial(0.285, true);
    dl.position.set(-3.915, F + 1.665, 1.35);
    dl.rotation.y = 90 * D;
    g.scene.add(dl);
    p.put('chestcab', -3.3, F, 4.05, { w: 1.15, r: 180, col: true, id: 'hallChest' });
    this.kero('hall', -3.55, F + 0.535, 4.02, 'hall', { dir: [0.35, -0.15, -1] });
    p.put('coatrack', 0.5, F + 1.45, 3.3, { d: 1.25, r: 180 });
    p.put('coat', 0.4, F + 0.52, 3.55, { h: 1.12, r: -90, own: true, tint: 0x8a8f7c });
    p.put('boots', 0.3, F, 2.85, { h: 0.34, r: -100 });
    p.put('chair', -0.45, F, 3.95, { h: 0.95, r: 200, col: [0.22, 0.22, 0.95], id: 'hallChair', see: 1 });
    p.put('carpet', -1.25, F + 0.002, 2.0, { d: 1.35, r: 90, id: 'hallRug', shadow: false });
    p.put('bucket', -4.05, F, 2.35, { h: 0.3 });
    p.put('axe', 0.42, F + 0.32, 4.18, { h: 0.64, r: 90, tilt: [0, 0.22] });
    // зеркало на северной стене, занавешено
    const fr = mat('paint', { color: 0x8a6a48 }),
      M = new T.Group();
    M.position.set(-1.48, F + 1.22, -0.49);
    for (const [w, h, x, y] of [
      [0.09, 1.62, -0.4, 0],
      [0.09, 1.62, 0.4, 0],
      [0.89, 0.1, 0, 0.8],
      [0.89, 0.1, 0, -0.8],
    ]) {
      const b = box(w, h, 0.05, fr);
      b.position.set(x, y, 0);
      M.add(b);
    }
    g.scene.add(M);
    this.mirrorAt = M.position.clone();
    this.mirror = new Mirror(g, M.position.clone(), 0.72, 1.54);
    g.phys.addBox(-1.9, F, -0.53, -1.06, F + 2, -0.45, 'mirror');
    this.spill('hall', this.lamps.hall, g.house.windows[0], 1);
    this.bulb('hallE', -1.3, 2.98, 1.9, 'hall', {});
  }
  candle(name, x, y, z, room, o = {}) {
    const m = this.p.put(o.many ? 'candles' : 'candle', x, y, z, { h: o.h ?? 0.2, own: true, shadow: false, r: o.r || 0 });
    const fl = new T.Mesh(
      new T.SphereGeometry(0.009, 8, 6),
      patch(new T.MeshStandardMaterial({ color: 0, emissive: 0xffa848, emissiveIntensity: 0 }), { wet: 0 })
    );
    fl.scale.set(0.8, 2.3, 0.8);
    fl.position.set(0, (o.h ?? 0.2) + 0.012, 0);
    m.add(fl);
    const l = (this.lamps[name] = this.g.lights.lamp({
      name,
      pos: [x, y + (o.h ?? 0.2) + 0.06, z],
      color: 0xffb878,
      I: o.I ?? 2.2,
      R: o.R ?? 5,
      box: room ? ROOM[room] : null,
      flick: 0.3,
      bounce: room ? 0.0028 : 0,
      em: [fl.material],
      emI: 9,
      on: o.on ?? true,
      ...(o.dir
        ? { spot: { dir: new T.Vector3(...o.dir).normalize(), angle: 1.25, pen: 0.5, I: (o.I ?? 2.2) * 2.4, R: 7, fill: 0.6, vol: 0.12 } }
        : {}),
    }));
    l.mesh = m;
    return l;
  }
  // укрытие: точка глаза, направление взгляда, место выхода
  hide(name, eye, yaw, exit, range = 0.55, kind = 'wardrobe') {
    this.hides.push({ name, kind, eye: new T.Vector3(...eye), yaw, range, exit: new T.Vector3(...exit), at: new T.Vector3(eye[0], exit[1], eye[2]) });
  }
  kitchen() {
    const p = this.p,
      g = this.g,
      P = g.phys;
    p.put('cupboard', 1.28, F, -0.24, { h: 2.05, r: -90, col: true });
    p.put('gasstove', 2.25, F, -0.17, { w: 0.62, col: true, tint: 0xb8b0a0 });
    p.put('sink', 3.02, F + 0.58, -0.27, { w: 0.58 });
    const br = box(0.5, 0.05, 0.42, mat('beam'));
    br.position.set(3.02, F + 0.58, -0.3);
    g.scene.add(br);
    P.addBox(2.72, F, -0.53, 3.32, F + 0.9, -0.02, 'sink');
    p.put('bucket', 3.02, F, -0.26, { h: 0.32, r: 70 });
    p.put('potbelly', 4.35, F, -0.14, { h: 2.0, own: true });
    P.addBox(4.72, F, -0.5, 5.35, F + 1.9, 0.22, 'stove');
    p.put('firewood', 4.95, F, 0.55, { h: 0.2, r: 80 });
    p.put('fridge', 1.02, F, 3.98, { h: 1.42, r: 180, col: true, tint: 0xa8a89c });
    p.put('table', 3.05, F, 2.35, { h: 0.76, r: 90, col: true, id: 'kitchenTable', see: 1 });
    p.put('chair', 4.42, F, 2.35, { h: 0.95, r: -90, col: [0.2, 0.2, 0.9], id: 'egorChair', see: 1 });
    this.chairs = [
      p.put('chair', 2.55, F, 3.25, { h: 0.95, r: 172, col: [0.2, 0.2, 0.9], id: 'chairA', see: 1 }),
      p.put('chair', 2.5, F, 1.42, { h: 0.95, r: 12, col: [0.2, 0.2, 0.9], id: 'chairB', see: 1 }),
    ];
    const t = F + 0.76;
    p.put('samovar', 3.45, t, 2.12, { h: 0.42, r: 200, id: 'samovar' });
    p.put('mug', 3.78, t, 2.5, { h: 0.085, r: 40 });
    p.put('mug', 2.5, t, 2.35, { h: 0.085, r: 190 });
    this.candle('kitchen', 2.95, t, 2.55, 'kitchen', { dir: [-0.6, 0.1, -0.7], I: 2.6 });
    p.put('crock', 1.2, F + 0.98, -0.16, { h: 0.2 });
    p.put('pan', 2.2, F + 0.905, -0.12, { w: 0.42, r: 30 });
    p.put('kettle', 2.42, F + 0.905, -0.28, { h: 0.24, r: 140 });
    p.put('dresser', 5.08, F, 3.55, { w: 1.35, r: -90, col: true, id: 'kitchenDresser' });
    p.put('radio', 5.08, F + 0.7, 3.3, { w: 0.42, r: -80, id: 'kitchenRadio' });
    p.put('crock', 5.05, F + 0.7, 3.85, { h: 0.24 });
    p.put('wallclock', 1.95, F + 1.22, 4.23, { h: 0.78, id: 'clockKitchen' });
    const d = p.dial(0.21, true);
    d.position.set(1.95, F + 1.75, 4.076);
    d.rotation.y = Math.PI;
    g.scene.add(d);
    p.put('curtains', 3.1, F + 0.55, 4.26, { w: 1.75, r: 180, shadow: false, own: true, tint: 0x9a8c78 });
    this.bulb('kitchenE', 3.05, 2.98, 2.0, 'kitchen');
    this.spill('kitchen', this.lamps.kitchen, g.house.windows[1], 0.5);
    this.spill('kitchen', this.lamps.kitchen, g.house.windows[2], 0.4);
  }
  bedroom() {
    const p = this.p,
      g = this.g;
    p.put('bed', 4.62, F, -3.22, { d: 2.02, id: 'bed', tint: 0xb4aca0 });
    g.phys.addBox(3.98, F + 0.42, -4.3, 5.3, F + 0.95, -2.2, 'bed');
    g.phys.addBox(3.98, F, -4.3, 5.3, F + 0.42, -2.2, 'underbed').noSight = true;
    this.hide('bed', [4.55, F + 0.2, -3.05], Math.PI - 0.62, [3.4, F, -2.5], 0.6, 'bed');
    p.put('wardrobe', 3.95, F, -0.97, { h: 2.0, id: 'wardrobe', col: true, own: true, tint: 0xb0a090 });
    this.hide('wardrobe', [3.75, F + 1.5, -1.1], 0.1, [3.75, F, -1.85], 0.45);
    p.put('secretary', -0.36, F, -3.35, { h: 1.75, col: true, tint: 0xa09080 });
    p.put('rocking', 0.75, F, -3.55, { h: 1.12, r: 38, col: [0.28, 0.3, 1.0], id: 'rocking', see: 1 });
    p.put('table2', 2.6, F, -3.95, { h: 0.56, r: 90, col: true, see: 1 });
    const t = F + 0.56;
    p.put('matryoshka', 2.35, t, -3.92, { h: 0.24, r: 12, id: 'matryoshka' });
    p.put('teddy', 3.0, t, -4.05, { h: 0.34, r: -18 });
    p.put('mug', 2.72, t, -3.8, { h: 0.075 });
    p.put('chair', 2.55, F, -3.2, { h: 0.66, r: 186, col: [0.16, 0.16, 0.6], see: 1, id: 'kidChair' });
    p.put('crate', 3.62, F, -4.05, { h: 0.42, r: 90, col: true });
    p.put('alarm', 3.62, F + 0.42, -3.98, { h: 0.17, r: 90, id: 'clockBed' });
    const d = p.dial(0.098);
    d.position.set(3.625, F + 0.4995, -3.915);
    g.scene.add(d);
    p.put('curtains', 2.6, F + 0.62, -4.27, { w: 1.7, shadow: false, own: true, tint: 0x8c90a0 });
    p.put('carpet', 1.75, F + 0.002, -2.3, { w: 2.1, r: 4, shadow: false });
    p.put('books', -0.34, F + 0.8, -3.1, { h: 0.2, r: 100 });
    this.bulb('bedroomE', 2.1, 2.98, -2.45, 'bedroom');
  }
  study() {
    const p = this.p,
      g = this.g;
    p.put('desk', -3.2, F, -3.78, { w: 1.5, col: true, id: 'desk', see: 1 });
    const t = F + 0.957;
    p.put('desklamp', -3.72, t, -3.88, { h: 0.4, r: 14, own: true });
    p.put('chair', -3.05, F, -3.0, { h: 0.95, r: 168, col: [0.2, 0.2, 0.9], id: 'studyChair', see: 1 });
    p.put('bookcase', -5.14, F, -2.5, { h: 2.25, r: 90, col: true, tint: 0x9a8a7a });
    p.put('safe', -1.22, F, -3.98, { h: 0.98, col: true, id: 'safe' });
    p.put('sofa', -1.18, F, -1.75, { w: 1.65, r: -90, col: [0.38, 0.8, 0.8], see: 1, tint: 0x9a8878 });
    p.put('shotgun', -0.82, F + 1.62, -1.8, { w: 1.15, r: 90 });
    p.put('books', -2.72, t, -3.92, { h: 0.19, r: 20 });
    p.put('mug', -2.62, t, -3.6, { h: 0.085 });
    p.put('carpet', -3.2, F + 0.002, -2.3, { w: 1.9, r: 92, shadow: false });
    p.put('crate', -4.9, F, -4.0, { h: 0.5, r: 8, col: true });
    p.put('crock', -4.95, F + 0.5, -4.0, { h: 0.26 });
    p.put('barrels', -5.0, F, -1.0, { h: 0.55, r: 90 });
    const em = plain(0xffd9a0, { emissive: 0xffb060, emissiveIntensity: 0, patch: { wet: 0 } });
    const gl = box(0.17, 0.012, 0.05, em);
    gl.position.set(-3.7, t + 0.325, -3.82);
    gl.castShadow = false;
    g.scene.add(gl);
    this.lamps.studyE = g.lights.lamp({
      name: 'studyE',
      pos: [-3.7, t + 0.3, -3.8],
      color: 0xffcf98,
      I: 3.4,
      R: 6,
      box: ROOM.study,
      flick: -0.4,
      bounce: 0.0042,
      em: [em],
      emI: 7,
      on: false,
      spot: { dir: new T.Vector3(0.15, -1, 0.42).normalize(), angle: 1.15, pen: 0.7, I: 15, R: 7, fill: 0.7, vol: 0.12 },
    });
  }
  attic() {
    const p = this.p,
      g = this.g,
      y = 3.25;
    p.put('carpets', 3.5, y + 0.004, 0.9, { w: 1.5, r: 92, shadow: false });
    const mt = box(0.85, 0.13, 1.85, mat('fabric', { color: 0x6c6a5c }));
    mt.position.set(3.75, y + 0.07, 1.25);
    g.scene.add(mt);
    p.put('cloth', 3.7, y + 0.12, 1.75, { d: 1.0, r: 95, own: true, tint: 0x7c8890, tilt: [1.45, 0] });
    p.put('jacket', 4.55, y + 0.42, -0.72, { h: 0.62, r: -70, id: 'leraJacket' });
    p.put('crate', 4.6, y, -0.75, { h: 0.42, r: 14, col: true });
    p.put('crate', 2.95, y, -0.15, { h: 0.36, r: 80, col: true });
    p.put('boombox', 2.95, y + 0.36, -0.12, { w: 0.46, r: 28, id: 'boombox' });
    this.candle('attic', 3.05, y, 0.62, 'attic', { many: 1, h: 0.16, I: 2.6, dir: [-0.4, 0.35, -0.6], on: false });
    p.put('books', 4.35, y, 0.35, { h: 0.2, r: 70 });
    p.put('tarpcrate', -1.2, y, -1.85, { h: 0.85, r: 82, col: true });
    p.put('crate', 0.35, y, 2.2, { h: 0.5, r: 100, col: true });
    p.put('crate', 0.42, y + 0.5, 2.25, { h: 0.34, r: 70 });
    p.put('chair', -1.0, y, 1.9, { h: 0.95, r: 60, col: [0.2, 0.2, 0.9], see: 1 });
    p.put('teddy', -1.0, y + 0.44, 1.9, { h: 0.3, r: 70 });
    p.put('barrels', -3.3, y, 2.3, { h: 0.85, r: 20, col: true });
    p.put('tv', -2.9, y, -2.2, { w: 0.62, r: 20, col: true });
    p.put('crock', 0.9, y, -2.3, { h: 0.3 });
    p.put('kerolamp', 0.42, y + 0.84, 2.2, { h: 0.3 });
  }
  cellar() {
    const p = this.p,
      g = this.g,
      y = -2.25;
    for (const x of [-3.1, -1.5]) {
      p.put('shelf', x, y, 0.2, { h: 1.9, r: -90, col: true });
      for (const [dx, dy] of [
        [-0.45, 0.24],
        [-0.2, 0.24],
        [0.1, 0.24],
        [0.4, 0.24],
        [-0.4, 0.93],
        [-0.05, 0.93],
        [0.3, 0.93],
      ])
        p.put('crock', x + dx, y + dy, 0.2 + dx * 0.05, { h: 0.2 + 0.05 * Math.abs(dx), r: dx * 300 });
    }
    p.put('barrels', 0.2, y, 3.72, { h: 1.0, r: 176, col: true });
    p.put('firewood', -2.4, y, 3.85, { h: 0.3, r: 10, col: [0.4, 0.3, 0.3] });
    p.put('shovel', -0.62, y, 0.12, { h: 1.3, tilt: [-0.16, 0] });
    p.put('crate', 4.45, y, 0.55, { h: 0.55, r: 90, col: true, id: 'batteryCrate' });
    p.put('battery', 4.42, y + 0.55, 0.52, { w: 0.27, id: 'battery' });
    p.put('wardrobe', 3.7, y, 4.02, { h: 1.95, w: undefined, col: true, own: true, tint: 0x8a8478 });
    this.hide('cellar', [3.5, y + 1.48, 3.88], 0.05, [3.5, y, 3.1], 0.45);
    p.put('tarpcrate', 4.9, y, 2.3, { h: 0.9, r: 0, col: true });
    p.put('bucket', 1.5, y, 0.35, { h: 0.31 });
    const em = plain(0xfff0d0, { emissive: 0xffc880, emissiveIntensity: 0, patch: { wet: 0 } }),
      b = new T.Mesh(new T.SphereGeometry(0.035, 12, 10), em);
    b.castShadow = false;
    b.position.set(3.35, y + 2.12, 0.95);
    g.scene.add(b);
    const w = box(0.008, 0.34, 0.008, plain(0x0a0a0a));
    w.position.set(3.35, y + 2.31, 0.95);
    g.scene.add(w);
    this.lamps.cellar = g.lights.lamp({
      name: 'cellar',
      pos: [3.35, y + 2.08, 0.95],
      color: 0xffd6a0,
      I: 4.6,
      R: 6.5,
      box: ROOM.cellar,
      flick: -0.2,
      bounce: 0.0034,
      em: [em],
      emI: 9,
      on: true,
      spot: { dir: new T.Vector3(-0.05, -1, 0.02), angle: 1.3, pen: 0.6, I: 13, R: 8, fill: 0.55, vol: 0.2 },
    });
    // камера
    p.put('bed', 4.65, y, -3.15, { d: 1.95, tint: 0x8c8880 });
    g.phys.addBox(4.0, y, -4.2, 5.3, y + 0.9, -2.1, 'bed2');
    p.put('bucket', 1.55, y, -3.9, { h: 0.31 });
    p.put('crate', 3.3, y, -4.0, { h: 0.4, r: 90, col: true });
    p.put('mug', 3.2, y + 0.4, -3.95, { h: 0.085 });
    this.candle('cell', 3.45, y + 0.4, -4.0, 'cell', { h: 0.13, I: 2.0, dir: [-0.3, 0.1, 0.8] });
  }
  outside() {
    const p = this.p,
      g = this.g,
      y = g.terrain.y(CAR.x, CAR.z);
    const c = (this.car = p.put('car', CAR.x, y + 0.02, CAR.z, { d: 4.05, r: CAR.yaw / D, own: true }));
    c.rotation.order = 'YXZ';
    c.rotation.z = 0.1;
    c.rotation.x = -0.07;
    g.phys.addObb(CAR.x, CAR.z, 0.82, 1.98, -CAR.yaw, -2, y + 3, 'car');
    for (const [x, z, r] of [
      [-7.6, 12.6, 20],
      [-9.6, 10.9, 72],
      [6.2, 12.9, -10],
      [8.1, 12.6, -5],
    ]) {
      const h = g.terrain.y(x, z);
      p.put('fence', x, h - 0.1, z, { d: 2.4, r: r + 90, col: [0.1, 1.2, 1.1], see: 1 });
    }
    p.put('logpile', 7.4, g.terrain.y(7.4, 1.5) - 0.04, 1.6, { h: 0.95, r: 90, col: true });
    p.put('barrels', -6.9, g.terrain.y(-6.9, 2.6), 2.4, { h: 0.95, r: 12, col: true });
    p.put('stump', 5.2, g.terrain.y(5.2, 8.4) - 0.02, 8.4, { h: 0.5, col: [0.4, 0.4, 0.5] });
    p.put('axe', 5.15, g.terrain.y(5.2, 8.4) + 0.42, 8.35, { h: 0.62, tilt: [2.7, 0.2], r: 40 });
    p.put('bucket', -2.9, 0.02, 5.6, { h: 0.31, r: 40 });
  }
}
