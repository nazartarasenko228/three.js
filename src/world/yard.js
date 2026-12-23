// Двор и лес: сарай с генератором, колодец, радиовышка с будкой, дорожные указатели, фонари-ориентиры.
import * as T from 'three';
import { Builder, box } from './build.js';
import { SHED, WELL, TOWER } from './layout.js';
import { mat, plain } from '../core/materials.js';

export class Yard {
  constructor(g, f) {
    this.g = g;
    this.f = f;
    this.p = f.p;
    this.shed();
    this.well();
    this.tower();
    this.road();
  }
  lantern(name, x, y, z, o = {}) {
    const m = this.p.put('lantern', x, y - 0.34, z, { h: 0.34, own: true, r: o.r || 0 });
    m.traverse(k => {
      if (k.isMesh) k.castShadow = false;
    });
    const em = plain(0x000000, { emissive: 0xffa850, emissiveIntensity: 0, patch: { wet: 0 }, name });
    const b = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), em);
    b.scale.y = 1.7;
    b.position.set(0, 0.15, 0);
    b.castShadow = false;
    m.add(b);
    const l = (this.f.lamps[name] = this.g.lights.lamp({
      name,
      pos: [x, y - 0.18, z],
      color: 0xffb870,
      I: o.I ?? 4.5,
      R: o.R ?? 8,
      box: o.box || null,
      flick: 0.16,
      bounce: o.box ? 0.004 : 0,
      em: [em],
      emI: 10,
      on: o.on ?? true,
      ...(o.spot ? { spot: { dir: new T.Vector3(...o.spot).normalize(), angle: 1.2, pen: 0.6, I: 13, R: 10, fill: 0.6, vol: 0.2 } } : {}),
    }));
    l.mesh = m;
    return l;
  }
  shed() {
    const g = this.g,
      P = g.phys,
      { x: cx, z: cz, w, d, y } = SHED,
      x0 = cx - w / 2,
      x1 = cx + w / 2,
      z0 = cz - d / 2,
      z1 = cz + d / 2,
      H = y + 2.35;
    const b = new Builder(g);
    const door = { a: 24.3, b: 26.1, y0: y, y1: y + 2.05 };
    this.box = [x0 - 0.1, y - 0.1, z0 - 0.1, x1 + 0.1, y + 3.6, z1 + 0.1];
    const W = (ax, c, f, t, op = []) => b.wall(ax, c, 0.09, f, t, y - 0.5, H, 'planks|shed', 'planks|shed', op, { rotA: 1, rotB: 1, tag: 'wall' });
    W('x', z0, x0, x1);
    W('x', z1, x0, x1, [{ ...door, y0: y - 0.5 }]);
    W('z', x0, z0, z1);
    W('z', x1, z0, z1, [{ a: -5.6, b: -4.7, y0: y + 1.1, y1: y + 1.75 }]);
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x0, z1],
      [x1, z1],
    ])
      b.box('beam|shed', x - 0.08, y - 0.5, z - 0.08, x + 0.08, H, z + 0.08, { rot: 1 });
    b.box('beam|shed', door.a - 0.09, y, z1 - 0.07, door.a, door.y1 + 0.1, z1 + 0.07, { rot: 1 });
    b.box('beam|shed', door.b, y, z1 - 0.07, door.b + 0.09, door.y1 + 0.1, z1 + 0.07, { rot: 1 });
    b.box('beam|shed', door.a - 0.2, door.y1, z1 - 0.07, door.b + 0.2, door.y1 + 0.12, z1 + 0.07);
    b.box('floor|shed', x0, y - 0.12, z0, x1, y, z1, { rot: 1 });
    b.box('beam|shed', door.a, y - 0.3, z1, door.b, y - 0.02, z1 + 0.4);
    P.addFloor(x0, z0, x1, z1 + 0.1, y, 'wood');
    P.addFloor(door.a, z1, door.b, z1 + 0.45, y - 0.02, 'wood');
    const R = H + 1.05,
      e = 0.4,
      zz = d / 2 + e;
    for (const s of [1, -1]) {
      const q = [
        [x0 - e, H - 0.12, cz + s * zz],
        [x1 + e, H - 0.12, cz + s * zz],
        [x1 + e, R, cz],
        [x0 - e, R, cz],
      ];
      b.quad('rust|out', s > 0 ? q : [q[1], q[0], q[3], q[2]]);
      b.quad(
        'planks|shed',
        (s > 0 ? [q[1], q[0], q[3], q[2]] : q).map(v => [v[0], v[1] - 0.05, v[2]])
      );
      for (const x of [x0, x1]) {
        b.tri(
          'planks|shed',
          s > 0
            ? [
                [x, H, cz],
                [x, H, z1],
                [x, R - 0.05, cz],
              ]
            : [
                [x, H, z0],
                [x, H, cz],
                [x, R - 0.05, cz],
              ]
        );
        b.tri(
          'planks|shed',
          s > 0
            ? [
                [x, H, z1],
                [x, H, cz],
                [x, R - 0.05, cz],
              ]
            : [
                [x, H, cz],
                [x, H, z0],
                [x, R - 0.05, cz],
              ]
        );
      }
    }
    for (const x of [x0 + 1.6, cx, x1 - 1.6]) b.box('beam|shed', x - 0.06, H - 0.14, z0, x + 0.06, H, z1, { rot: 1 });
    b.done({ 'rust|out': mat('rust', { side: T.DoubleSide, patch: { outdoor: 1 } }) }); // распахнутые створки
    for (const [hx, s] of [
      [door.a, -1],
      [door.b, 1],
    ]) {
      const G = new T.Group();
      G.position.set(hx, y, z1 + 0.06);
      G.rotation.y = s * -0.35 + (s > 0 ? 0 : 0);
      for (let i = 0; i < 4; i++) {
        const k = box(0.215, 2.0, 0.035, mat('planks'), 1.6);
        k.position.set(s * (0.115 + i * 0.225), 1.02, 0);
        G.add(k);
      }
      for (const yy of [0.35, 1.7]) {
        const k = box(0.86, 0.11, 0.06, mat('planks'), 1.6);
        k.position.set(s * 0.44, yy, 0.03);
        G.add(k);
      }
      g.scene.add(G);
      const a = G.rotation.y,
        ox = Math.cos(a) * s * 0.45,
        oz = -Math.sin(a) * s * 0.45;
      P.addObb(hx + ox, z1 + 0.06 + oz, 0.45, 0.05, -a, y - 0.5, y + 2, 'gate');
    }
    const p = this.p;
    p.put('generator', 27.55, y, -5.35, { h: 1.15, r: 0, col: [0.5, 0.62, 1.1], id: 'generator', see: 1 });
    {
      const f = p.put('fusebox', 25.95, y + 1.02, z0 + 0.1, { h: 0.8, id: 'fusebox' });
      f.position.z = z0 + 0.045 + f.userData.size.z / 2;
    }
    p.put('table2', 23.75, y, -4.3, { h: 0.82, col: true, see: 1, id: 'bench' });
    p.put('axe', 23.7, y + 0.86, -4.9, { h: 0.55, tilt: [1.5, 0.3], r: 70 });
    p.put('kerolamp', 23.65, y + 0.82, -3.55, { h: 0.32 });
    p.put('mug', 23.95, y + 0.82, -4.35, { h: 0.08 });
    p.put('barrels', 28.4, y, -2.4, { h: 1.0, r: 95, col: true });
    p.put('shovel', 26.72, y, z0 + 0.12, { h: 1.35, tilt: [-0.12, 0] });
    p.put('firewood', 27.1, y, -1.85, { h: 0.34, r: 5, col: [0.42, 0.34, 0.3] });
    p.put('wardrobe', 23.95, y, z0 + 0.34, { h: 1.98, r: 180, col: true, own: true, tint: 0x8f9088 });
    this.f.hide('shed', [24.15, y + 1.5, z0 + 0.42], Math.PI + 0.02, [24.15, y, z0 + 1.35], 0.45);
    p.put('stump', 22.0, g.terrain.y(22, 0.4) - 0.03, 0.4, { h: 0.45, col: [0.35, 0.35, 0.4] });
    this.lantern('shed', 24.05, y + 1.98, z1 + 0.3, { I: 5, R: 9 });
    g.lights.zone('shed', [x0 - 0.02, y - 0.12, z0 - 0.02], [x1 + 0.02, y + 3.4, z1 + 0.02], [0.007, 0.0082, 0.0085]);
    const m = p.put('bulb', cx - 0.2, H - 0.32, cz, { h: 0.15, own: true, shadow: false }),
      em = [];
    m.traverse(k => {
      if (k.isMesh)
        for (const q of [k.material].flat()) {
          q.emissive = new T.Color(1, 0.72, 0.4);
          q.emissiveIntensity = 0;
          em.push(q);
        }
    });
    this.f.lamps.shedE = g.lights.lamp({
      name: 'shedE',
      pos: [cx - 0.2, H - 0.34, cz],
      color: 0xffd09a,
      I: 5.5,
      R: 7,
      box: this.box,
      flick: -0.35,
      bounce: 0.004,
      em,
      emI: 6,
      on: false,
      spot: { dir: new T.Vector3(0.02, -1, 0.02), angle: 1.28, pen: 0.6, I: 16, R: 9, fill: 0.5, vol: 0.2 },
    });
    const fb = g.engine.fogBoxes[2];
    fb[0].set(x0, y - 0.2, z0);
    fb[1].set(x1, H + 0.4, z1);
  }
  well() {
    const g = this.g,
      { x, z } = WELL,
      y = g.terrain.y(x, z);
    this.wellY = y;
    this.p.put('well', x, y - 0.06, z, { h: 2.5, r: 25, id: 'well' });
    g.phys.addCircle(x, z, 0.8, y - 1, y + 1.1, 'well');
    const px = x + 1.75,
      pz = z - 0.55,
      py = g.terrain.y(px, pz);
    const post = box(0.12, 2.1, 0.12, mat('beam'), 1.2);
    post.position.set(px, py + 0.95, pz);
    g.scene.add(post);
    const arm = box(0.55, 0.07, 0.07, mat('beam'), 1.2);
    arm.position.set(px - 0.2, py + 1.9, pz);
    g.scene.add(arm);
    g.phys.addCircle(px, pz, 0.1, y - 1, y + 2, 'post');
    this.lantern('well', px - 0.38, py + 1.84, pz, { I: 5, R: 8 });
    this.p.put('bucket', x + 0.9, y + 0.0, z + 1.0, { h: 0.33, r: 20, tilt: [1.4, 0] });
  }
  tower() {
    const g = this.g,
      P = g.phys,
      t = TOWER,
      y = 1.5;
    this.mast(t.x, y, t.z);
    const { x: cx, z: cz, w, d } = t.booth,
      x0 = cx - w / 2,
      x1 = cx + w / 2,
      z0 = cz - d / 2,
      z1 = cz + d / 2,
      H = y + 2.35,
      b = new Builder(g),
      dr = { a: cx - 1.0, b: cx - 0.1, y0: y, y1: y + 2.0 };
    const W = (ax, c, f, tt, op = [], A = 'greenmetal|booth', B = 'panel|booth') => b.wall(ax, c, 0.09, f, tt, y - 0.4, H, A, B, op);
    W('x', z0, x0, x1, [{ a: cx - 0.6, b: cx + 0.6, y0: y + 1.05, y1: y + 1.8 }]);
    W('x', z1, x0, x1, [{ ...dr, y0: y - 0.4 }], 'panel|booth', 'greenmetal|booth');
    W('z', x0, z0, z1);
    W('z', x1, z0, z1, [], 'panel|booth', 'greenmetal|booth');
    b.box('floor2|booth', x0, y - 0.1, z0, x1, y, z1);
    b.box('rust|out', x0 - 0.25, H, z0 - 0.25, x1 + 0.25, H + 0.07, z1 + 0.4);
    b.box('planks|booth', x0, H - 0.04, z0, x1, H, z1);
    b.box('beam|booth', dr.a, y - 0.35, z1, dr.b, y - 0.03, z1 + 0.42);
    b.frame('x', z1, 0.09, dr, 'rust|booth', 0.06);
    b.done({ 'rust|out': mat('rust', { patch: { outdoor: 1 } }) });
    P.addFloor(x0, z0, x1, z1 + 0.05, y, 'wood');
    P.addFloor(dr.a, z1, dr.b, z1 + 0.45, y - 0.03, 'wood');
    const p = this.p;
    p.put('table2', cx + 0.35, y, z0 + 0.42, { h: 0.78, r: 90, col: true, see: 1 });
    p.put('p305', cx + 0.42, y + 0.78, z0 + 0.37, { w: 0.62, id: 'p305' });
    p.put('chair', cx + 0.45, y, cz + 0.28, { h: 0.95, r: 175, col: [0.2, 0.2, 0.9], see: 1, id: 'boothChair' });
    p.put('mug', cx - 0.12, y + 0.78, z0 + 0.5, { h: 0.08 });
    p.put('crate', x1 - 0.3, y, z1 - 0.45, { h: 0.45, r: 0, col: true });
    p.put('kerolamp', x1 - 0.3, y + 0.45, z1 - 0.45, { h: 0.32 });
    const bx = [x0 - 0.06, y - 0.1, z0 - 0.06, x1 + 0.06, H + 0.02, z1 + 0.06];
    const m2 = p.put('bulb', cx, H - 0.3, cz, { h: 0.14, own: true, shadow: false }),
      em = [];
    m2.traverse(k => {
      if (k.isMesh)
        for (const q of [k.material].flat()) {
          q.emissive = new T.Color(1, 0.72, 0.4);
          q.emissiveIntensity = 0;
          em.push(q);
        }
    });
    this.f.lamps.boothE = g.lights.lamp({
      name: 'boothE',
      pos: [cx, H - 0.32, cz],
      color: 0xffcf98,
      I: 3.6,
      R: 5,
      box: bx,
      flick: -0.35,
      bounce: 0.0055,
      em,
      emI: 6,
      on: false,
      spot: { dir: new T.Vector3(0.05, -1, 0.05), angle: 1.25, pen: 0.6, I: 10, R: 7, fill: 0.55, vol: 0.2 },
    });
    g.lights.zone('booth', bx.slice(0, 3), bx.slice(3), [0.0075, 0.0088, 0.009]);
    const fb = g.engine.fogBoxes[3];
    fb[0].set(bx[0], bx[1], bx[2]);
    fb[1].set(bx[3], bx[4], bx[5]);
    // красный маяк на вершине: ориентир над лесом
    const re = plain(0x200000, { emissive: 0xff1804, emissiveIntensity: 0, patch: { wet: 0 }, name: 'beacon' }),
      bb = new T.Mesh(new T.SphereGeometry(0.2, 12, 10), re);
    bb.position.set(t.x, y + 29.4, t.z);
    g.scene.add(bb);
    this.beacon = re;
    this.beaconOn = false;
    const halo = new T.Sprite(
      new T.SpriteMaterial({
        map: p.canvas(64, 64, (c, q) => {
          const gr = c.createRadialGradient(q / 2, q / 2, 0, q / 2, q / 2, q / 2);
          gr.addColorStop(0, 'rgba(255,255,255,1)');
          gr.addColorStop(0.25, 'rgba(255,255,255,.3)');
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = gr;
          c.fillRect(0, 0, q, q);
        }),
        color: 0xff2a10,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        opacity: 0,
      })
    );
    halo.scale.setScalar(9);
    halo.position.copy(bb.position);
    g.scene.add(halo);
    g.updaters.push(() => {
      const k = this.beaconOn ? Math.pow(Math.max(0, Math.sin(g.time * 1.9)), 3) : 0;
      re.emissiveIntensity = k * 60;
      halo.material.opacity = k * 0.8;
    });
  }
  // решётчатая мачта: пояса, раскосы, площадка, антенны, растяжки
  mast(x, y, z) {
    const g = this.g,
      b = new Builder(g),
      H = 26,
      V = (a, c, e) => new T.Vector3(a, c, e),
      up = V(0, 1, 0),
      bar = (p, q, r = 0.035, k = 'rust|out') => {
        const d = q.clone().sub(p),
          L = d.length(),
          m = new T.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(up, d.normalize()), V(1, 1, 1));
        b.box(k, -r, -L / 2, -r, r, L / 2, r, { m, rot: 1 });
      };
    const at = (h, i) => {
      const w = 1.55 * (1 - (h / H) * 0.8);
      return V(x + (i === 0 || i === 3 ? -w : w), y - 0.3 + h, z + (i < 2 ? -w : w));
    };
    const lv = [0, 3.0, 5.8, 8.4, 10.8, 13.0, 15.0, 16.9, 18.7, 20.4, 22, 23.5, 25, 26];
    for (let k = 0; k + 1 < lv.length; k++)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        bar(at(lv[k], i), at(lv[k + 1], i), 0.055 - k * 0.0025);
        bar(at(lv[k + 1], i), at(lv[k + 1], j), 0.026);
        bar(at(lv[k], i), at(lv[k + 1], j), 0.024);
        if (k < 7) bar(at(lv[k], j), at(lv[k + 1], i), 0.024);
      }
    for (let i = 0; i < 62; i++) {
      const h = 0.6 + i * 0.4,
        w = 1.55 * (1 - (h / H) * 0.8);
      bar(V(x - 0.2, y + h, z + w - 0.03), V(x + 0.2, y + h, z + w - 0.03), 0.012);
    }
    for (const s of [-0.2, 0.2]) bar(V(x + s, y, z + 1.52), V(x + s, y + 25, z + 0.4), 0.016);
    bar(V(x, y + H - 0.5, z), V(x, y + H + 3.4, z), 0.04);
    for (const [h, l] of [
      [1.2, 1.5],
      [2.0, 1.2],
      [2.7, 0.8],
    ])
      bar(V(x - l, y + H + h, z), V(x + l, y + H + h, z), 0.02);
    bar(V(x + 0.6, y + 18, z), V(x + 1.7, y + 18.2, z), 0.03);
    for (let i = 0; i < 4; i++) {
      const p = at(0, i);
      b.box('concrete2|foot', p.x - 0.38, y - 0.6, p.z - 0.38, p.x + 0.38, y + 0.14, p.z + 0.38);
      g.phys.addBox(p.x - 0.38, y - 1, p.z - 0.38, p.x + 0.38, y + 0.9, p.z + 0.38, 'post');
      const e = V(x + (i === 0 || i === 3 ? -10 : 10), 0, z + (i < 2 ? -8.5 : 8.5));
      e.y = g.terrain.y(e.x, e.z);
      if (!(e.x > -12 && e.z > -56)) bar(at(18.7, i), e, 0.011);
    }
    for (const s of [-1, 1]) {
      g.phys.addBox(x - 1.7, y - 1, z + s * 1.55 - 0.08, x + 1.7, y + 0.9, z + s * 1.55 + 0.08, 'rail');
      g.phys.addBox(x + s * 1.55 - 0.08, y - 1, z - 1.7, x + s * 1.55 + 0.08, y + 0.9, z + 1.7, 'rail');
    }
    b.done({ 'rust|out': mat('rust', { side: T.DoubleSide, patch: { outdoor: 1 } }) });
  }
  road() {
    const g = this.g,
      p = this.p;
    const sign = (x, z, r, t1, t2, w = 0.95) => {
      const y = g.terrain.y(x, z),
        G = new T.Group();
      G.position.set(x, y, z);
      G.rotation.y = r;
      const post = box(0.09, 1.75, 0.09, mat('beam'), 1.2);
      post.position.y = 0.8;
      G.add(post);
      const bd = box(w, 0.34, 0.035, mat('planks', { color: 0xb8ac98 }), 1.3);
      bd.position.set(0.06, 1.45, 0.06);
      G.add(bd);
      const tx = p.canvas(512, 184, (c, W_, H_) => {
        c.clearRect(0, 0, W_, H_);
        c.fillStyle = 'rgba(240,234,210,1)';
        c.textAlign = 'center';
        c.font = 'bold 82px "Arial Narrow", Arial, sans-serif';
        c.fillText(t1, W_ / 2, t2 ? 86 : 118, W_ - 56);
        if (t2) {
          c.font = '44px "Arial Narrow", Arial, sans-serif';
          c.fillText(t2, W_ / 2, 146);
        }
        c.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 120; i++) {
          c.fillStyle = `rgba(0,0,0,${Math.random() * 0.7})`;
          c.fillRect(Math.random() * W_, Math.random() * H_, 2 + Math.random() * 14, 1 + Math.random() * 2.5);
        }
      });
      const m = p.paper(tx, w * 0.96, 0.34, { alpha: 1, wet: 0.6 });
      m.position.set(0.06, 1.45, 0.082);
      G.add(m);
      g.scene.add(G);
      g.phys.addCircle(x, z, 0.09, y - 1, y + 1.6, 'post');
      return G;
    };
    this.sign = sign(0.35, 58.2, 0.25, 'ЛЕСНИЧЕСТВО', '80 м  ↑');
    sign(-3.4, 9.6, 0.5, '← КОЛОДЕЦ');
    sign(3.4, 10.6, -0.2, 'САРАЙ →');
    sign(-13.4, 5.1, 0.9, 'ВЫШКА ↑');
  }
}
