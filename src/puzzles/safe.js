// Сейф в кабинете: наборный диск, три числа, дверца открывается по-настоящему.
import * as T from 'three';
import { cut, boxPlanes } from './cut.js';
import { plain, patch } from '../core/materials.js';
import { box } from '../world/build.js';
import { CODE } from '../story/texts.js';
import { damp } from '../core/util.js';

export class Safe {
  constructor(g) {
    this.g = g;
    const w = (this.w = g.furnish.p.named.safe),
      s = w.userData.size,
      zf = s.z / 2;
    const src = w.children[0],
      { inside, outside } = cut(w, boxPlanes(-0.235, 0.075, zf - 0.17, 0.25, 0.935, 9));
    w.remove(src);
    w.add(outside);
    const door = (this.door = new T.Group());
    door.position.set(0.25, 0, zf - 0.1);
    inside.position.set(-0.25, 0, -(zf - 0.1));
    door.add(inside);
    w.add(door);
    const slab = box(0.47, 0.84, 0.05, plain(0x1a1c1b, { roughness: 0.6, metalness: 0.4 }));
    slab.position.set(-0.243, 0.505, -0.045);
    door.add(slab);
    const dark = plain(0x23221f, { roughness: 0.8, side: T.DoubleSide });
    const wall = (a, b, c, x, y, z) => {
      const m = box(a, b, c, dark);
      m.position.set(x, y, z);
      w.add(m);
    };
    wall(0.5, 0.88, 0.01, 0, 0.5, -0.18);
    wall(0.01, 0.88, 0.5, -0.24, 0.5, 0.05);
    wall(0.01, 0.88, 0.5, 0.255, 0.5, 0.05);
    wall(0.5, 0.01, 0.5, 0, 0.07, 0.05);
    wall(0.5, 0.01, 0.5, 0, 0.94, 0.05);
    wall(0.49, 0.012, 0.46, 0, 0.46, 0.05);
    const t = g.papers.tex(this.face());
    const D = (this.dial = new T.Group());
    const rim = new T.Mesh(new T.CylinderGeometry(0.066, 0.07, 0.022, 48), plain(0x15161a, { roughness: 0.4, metalness: 0.6 }));
    rim.rotation.x = Math.PI / 2;
    const f = new T.Mesh(new T.CircleGeometry(0.063, 48), patch(new T.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.2 }), { wet: 0 }));
    f.position.z = 0.0115;
    const kn = new T.Mesh(new T.CylinderGeometry(0.017, 0.021, 0.026, 24), plain(0x8b8678, { roughness: 0.35, metalness: 0.65 }));
    kn.rotation.x = Math.PI / 2;
    kn.position.z = 0.022;
    D.add(rim, f, kn);
    D.position.set(0.097 - 0.25, 0.58, 0.1 + 0.034);
    door.add(D);
    const mk = new T.Mesh(new T.ConeGeometry(0.007, 0.018, 3), plain(0xb33a22, { emissive: 0x7a1c0c, emissiveIntensity: 0.6 }));
    mk.rotation.z = Math.PI;
    mk.position.set(0.097 - 0.25, 0.58 + 0.084, 0.1 + 0.03);
    door.add(mk);
    this.loot = g.furnish.p.put('carkeys', w.position.x + 0.05, w.position.y + 0.466, w.position.z + 0.14, { w: 0.09, r: 25 });
    this.keys = g.furnish.p.put('keys18', w.position.x - 0.04, w.position.y + 0.076, w.position.z + 0.1, { w: 0.24, r: 10 });
    this.ang = 0;
    this.v = 0;
    this.a = 0;
    this.to = 0;
    this.got = [];
  }
  face() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#17181a';
    x.fillRect(0, 0, 512, 512);
    x.translate(256, 256);
    x.fillStyle = x.strokeStyle = '#d8d2bf';
    x.textAlign = 'center';
    x.font = 'bold 34px Georgia, serif';
    for (let i = 0; i < 100; i++) {
      x.save();
      x.rotate((i / 100) * Math.PI * 2);
      x.lineWidth = i % 5 ? 2.2 : 4.5;
      x.beginPath();
      x.moveTo(0, -244);
      x.lineTo(0, i % 10 ? (i % 5 ? -226 : -216) : -210);
      x.stroke();
      if (i % 10 === 0) x.fillText(String(i).padStart(2, '0'), 0, -172);
      x.restore();
    }
    return c;
  }
  get num() {
    return ((Math.round(this.v) % 100) + 100) % 100;
  }
  slots() {
    const p = n => String(n).padStart(2, '0');
    this.g.ui.slots([0, 1, 2].map(i => (i < this.got.length ? p(this.got[i]) : i === this.got.length ? `<i>${p(this.num)}</i>` : '··')).join(' – '));
  }
  open() {
    const g = this.g,
      p = this.w.position,
      z = p.z + this.w.userData.size.z / 2;
    this.got = [];
    g.focus.open({
      eye: [p.x + 0.1, p.y + 0.63, z + 0.42],
      look: [p.x + 0.045, p.y + 0.58, z],
      fov: 42,
      light: 4.4,
      keys: [
        ['Мышь', 'Крутить диск'],
        ['A D', 'По одному'],
        ['E', 'Закрепить число'],
        ['Esc', 'Отойти'],
      ],
      onLook: dx => {
        this.turn(dx * 0.055);
      },
      onKey: k => {
        if (k === 'left' || k === 'right') this.turn(Math.round(this.v) + (k === 'left' ? -1 : 1) - this.v);
        else if (k === 'use') this.set();
      },
      onClose: () => {
        this.v = 0;
      },
    });
    this.slots();
  }
  turn(d) {
    const a = this.num;
    this.v += d;
    if (this.num !== a) {
      this.g.audio?.ui('tick', 0.3, { rate: 1 + Math.random() * 0.1 });
      this.slots();
    }
  }
  set() {
    const g = this.g;
    this.got.push(this.num);
    g.audio?.ui('clunk', 0.5);
    if (this.got.length < 3) {
      this.slots();
      return;
    }
    if (this.got.every((v, i) => v === CODE[i])) {
      g.ui.slots(this.got.map(v => String(v).padStart(2, '0')).join(' – '));
      g.focus.close();
      g.story.safeOpened();
    } else {
      g.audio?.ui('locked', 0.8);
      g.noise(this.w.position, 6, 'clank');
      g.ui.hint('Не подошло. Подсказка в кабинете, а цифры на часах и фотографиях.', 4);
      this.got = [];
      this.slots();
    }
  }
  // прямой ввод чисел для автотеста через те же методы
  sync(open) {
    this.to = open ? 1 : 0;
    this.a = this.to;
    this.apply();
  }
  apply() {
    this.door.rotation.y = this.a * 1.9;
  }
  update(dt) {
    this.dial.rotation.z = damp(this.dial.rotation.z, (this.v / 100) * Math.PI * 2, 14, dt);
    if (Math.abs(this.a - this.to) > 0.001) {
      this.a = damp(this.a, this.to, 2.2, dt);
      this.apply();
    }
  }
}
