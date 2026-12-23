// Кодовый замок на вороте колодца: три колеса.
import * as T from 'three';
import { plain, patch } from '../core/materials.js';
import { WELL } from '../world/layout.js';
import { LOCK } from '../story/texts.js';
import { damp } from '../core/util.js';
import { fuse } from '../core/fuse.js';

export class Padlock {
  constructor(g) {
    this.g = g;
    const y = g.furnish.yard.wellY,
      d = new T.Vector2(0.885, 0.466),
      R = 0.86,
      G = (this.G = new T.Group());
    G.position.set(WELL.x + d.x * R, y + 0.6, WELL.z + d.y * R);
    G.rotation.y = Math.atan2(d.x, d.y);
    g.scene.add(G);
    const iron = plain(0x4a3b30, { roughness: 0.7, metalness: 0.5 }),
      pl = new T.Mesh(new T.BoxGeometry(0.16, 0.16, 0.012), iron);
    pl.position.set(0, 0.1, -0.01);
    G.add(pl);
    const L = (this.L = g.assets.get('padlock', { h: 0.17, own: true }));
    L.position.set(0, -0.09, 0.03);
    G.add(L);
    const sz = L.userData.size;
    const zf = 0.03 + sz.z / 2;
    this.w = [];
    this.n = [0, 0, 0];
    this.sel = 0;
    const tex = g.papers.tex(this.ring()),
      brass = patch(new T.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.5 }), { wet: 0 });
    const plate = new T.Mesh(new T.BoxGeometry(0.098, 0.036, 0.012), plain(0x17140f, { roughness: 0.5, metalness: 0.4 }));
    plate.position.set(0, -0.045, zf - 0.002);
    G.add(plate);
    this.wy = -0.045;
    for (let i = 0; i < 3; i++) {
      const h = new T.Group();
      h.position.set(-0.029 + i * 0.029, this.wy, zf - 0.01);
      const c = new T.Mesh(new T.CylinderGeometry(0.024, 0.024, 0.0235, 40, 1), [brass, iron, iron]);
      c.rotation.z = -Math.PI / 2;
      h.add(c);
      G.add(h);
      this.w.push(h);
      h.userData.a = 0;
    }
    const mk = (this.mark = new T.Mesh(new T.ConeGeometry(0.005, 0.01, 3), plain(0xd0622a, { emissive: 0xff7020, emissiveIntensity: 1.6 })));
    mk.position.set(0, this.wy + 0.028, zf + 0.012);
    mk.rotation.z = Math.PI;
    G.add(mk);
    mk.visible = false;
    // цепь держит ворот
    const C = (this.chain = new T.Group()),
      a = new T.Vector3(WELL.x + 0.1, y + 1.76, WELL.z + 0.05),
      b = new T.Vector3(G.position.x, y + 0.74, G.position.z),
      n = 26,
      tg = new T.TorusGeometry(0.021, 0.006, 6, 12);
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        m = new T.Mesh(tg, iron);
      m.position.lerpVectors(a, b, t);
      m.position.y -= Math.sin(t * Math.PI) * 0.1;
      m.scale.set(0.8, 1.35, 1);
      m.lookAt(b);
      m.rotateY(Math.PI / 2);
      m.rotateX(Math.PI / 2 + (i % 2) * 0.02);
      if (i % 2) m.rotateY(Math.PI / 2);
      m.castShadow = true;
      C.add(m);
    }
    fuse(C);
    g.scene.add(C);
    G.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    g.vis.add(C, 'out', 24);
    g.vis.add(G, 'out', 12);
  }
  ring() {
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#8a733c';
    x.fillRect(0, 0, 1280, 128);
    x.fillStyle = '#120e08';
    x.font = 'bold 104px Arial, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) {
      x.save();
      x.translate(64 + i * 128, 66);
      x.rotate(-Math.PI / 2);
      x.fillText(String(i), 0, 0);
      x.restore();
      x.fillRect(i * 128 - 2, 0, 4, 128);
    }
    return c;
  }
  open() {
    const G = this.G,
      o = new T.Vector3(0, 0.03, 0.3).applyEuler(G.rotation).add(G.position),
      l = new T.Vector3(0, this.wy, 0).applyEuler(G.rotation).add(G.position);
    this.acc = [0, 0];
    this.mark.visible = true;
    this.g.focus.open({
      eye: o.toArray(),
      look: l.toArray(),
      fov: 44,
      keys: [
        ['A D', 'Колесо'],
        ['W S', 'Цифра'],
        ['E', 'Дёрнуть'],
        ['Esc', 'Отойти'],
      ],
      onLook: (dx, dy) => {
        this.acc[0] += dx;
        this.acc[1] += dy;
        if (Math.abs(this.acc[0]) > 90) {
          this.pick(Math.sign(this.acc[0]));
          this.acc = [0, 0];
        } else if (Math.abs(this.acc[1]) > 45) {
          this.roll(-Math.sign(this.acc[1]));
          this.acc = [0, 0];
        }
      },
      onKey: k => {
        if (k === 'left' || k === 'right') this.pick(k === 'left' ? -1 : 1);
        else if (k === 'forward' || k === 'back') this.roll(k === 'forward' ? 1 : -1);
        else if (k === 'use') this.pull();
      },
      onClose: () => {
        this.mark.visible = false;
      },
    });
    this.label();
  }
  label() {
    this.g.ui.slots(this.n.map((v, i) => (i === this.sel ? `<i>${v}</i>` : v)).join(' '));
  }
  pick(d) {
    this.sel = Math.min(2, Math.max(0, this.sel + d));
    this.g.audio?.ui('tick', 0.2);
    this.label();
  }
  roll(d) {
    this.n[this.sel] = (this.n[this.sel] + d + 10) % 10;
    this.w[this.sel].userData.a += d;
    this.g.audio?.ui('tick', 0.45);
    this.label();
  }
  pull() {
    const g = this.g;
    if (this.n.join('') === LOCK) {
      g.audio?.ui('unlock', 0.9);
      g.audio?.ui('chain', 0.7, { delay: 0.25 });
      g.focus.close();
      g.story.wellOpened();
    } else {
      g.audio?.ui('locked', 0.7);
      g.noise(this.G.position, 5, 'clank');
      g.player.shake = 0.1;
    }
  }
  sync(open) {
    this.G.userData.hidden = !!open;
    this.chain.userData.hidden = !!open;
  }
  update(dt) {
    this.w.forEach(h => {
      h.userData.c = damp(h.userData.c || 0, h.userData.a, 14, dt);
      h.rotation.x = (-h.userData.c / 10) * Math.PI * 2 + this.zero;
    });
    if (this.mark.visible) this.mark.position.x = damp(this.mark.position.x, -0.029 + this.sel * 0.029, 14, dt);
  }
  get zero() {
    return this.z0 ?? -Math.PI / 5;
  }
}
