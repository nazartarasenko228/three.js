// Щиток в сарае: четыре пробки, вкручивать по порядку рисунка.
import * as T from 'three';
import { plain } from '../core/materials.js';
import { box } from '../world/build.js';
import { FUSES } from '../story/texts.js';
import { damp } from '../core/util.js';

const COL = { red: 0xb3261a, blue: 0x2057a8, yellow: 0xd39a14, green: 0x2c7d3c },
  NAME = { red: 'Красный', blue: 'Синий', yellow: 'Жёлтый', green: 'Зелёный' },
  ORDER = ['red', 'blue', 'yellow', 'green'];
export class Fuses {
  constructor(g) {
    this.g = g;
    const b = g.furnish.p.named.fusebox.position,
      G = (this.G = new T.Group());
    G.position.set(b.x + 0.013, b.y + 0.355, -6.6 + 0.045 + 0.19);
    g.scene.add(G);
    g.vis.add(G, 'out', 9);
    const pl = box(0.4, 0.25, 0.03, plain(0x1b1815, { roughness: 0.45 }));
    G.add(pl);
    this.f = {};
    this.set = [];
    this.sel = 0;
    ORDER.forEach((k, i) => {
      const x = -0.144 + i * 0.096,
        h = new T.Group();
      h.position.set(x, 0.022, 0.015);
      G.add(h);
      const por = plain(0xcfc8b6, { roughness: 0.3 });
      const base = new T.Mesh(new T.CylinderGeometry(0.036, 0.039, 0.022, 28), por);
      base.rotation.x = Math.PI / 2;
      base.position.z = 0.01;
      h.add(base);
      const f = new T.Group();
      const body = new T.Mesh(new T.CylinderGeometry(0.022, 0.025, 0.05, 24), por);
      body.rotation.x = Math.PI / 2;
      const cap = new T.Mesh(
        new T.CylinderGeometry(0.025, 0.028, 0.018, 28),
        plain(COL[k], { roughness: 0.38, emissive: COL[k], emissiveIntensity: 0.06 })
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.z = 0.03;
      const eye = new T.Mesh(new T.CircleGeometry(0.01, 16), plain(0x0d0c0b, { roughness: 0.15 }));
      eye.position.z = 0.0395;
      f.add(body, cap, eye);
      h.add(f);
      const led = new T.Mesh(new T.SphereGeometry(0.007, 12, 8), plain(0x2a0c06, { emissive: 0xff6a20, emissiveIntensity: 0, name: 'led-' + k }));
      led.position.set(x, -0.066, 0.02);
      G.add(led);
      const tag = box(0.055, 0.016, 0.004, plain(COL[k], { roughness: 0.7 }));
      tag.position.set(x, -0.095, 0.017);
      G.add(tag);
      for (const o of [base, body, cap]) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
      this.f[k] = { f, cap, led, on: false, z: 0.075 };
    });
  }
  names() {
    const k = ORDER[this.sel];
    this.g.ui.slots(`<i>${NAME[k]}</i>`);
  }
  open() {
    const p = this.G.position;
    this.sel = 0;
    this.acc = 0;
    this.g.focus.open({
      eye: [p.x, p.y + 0.06, p.z + 0.62],
      look: [p.x, p.y - 0.01, p.z],
      fov: 44,
      keys: [
        ['Мышь', 'Выбрать'],
        ['E', 'Вкрутить'],
        ['Esc', 'Отойти'],
      ],
      onLook: dx => {
        this.acc += dx;
        if (Math.abs(this.acc) > 55) {
          this.pick(Math.sign(this.acc));
          this.acc = 0;
        }
      },
      onKey: k => {
        if (k === 'left' || k === 'right') this.pick(k === 'left' ? -1 : 1);
        else if (k === 'use') this.screw(ORDER[this.sel]);
      },
      onClose: () => {
        this.active = false;
        if (this.set.length < 4) this.reset(true);
      },
    });
    this.active = true;
    this.names();
  }
  pick(d) {
    const n = Math.min(3, Math.max(0, this.sel + d));
    if (n !== this.sel) {
      this.sel = n;
      this.g.audio?.ui('tick', 0.25);
      this.names();
    }
  }
  screw(k) {
    const g = this.g,
      x = this.f[k];
    if (x.on || this.busy) return;
    x.on = true;
    this.set.push(k);
    g.audio?.ui('fuse', 0.7);
    const i = this.set.length - 1;
    if (this.set[i] !== FUSES[i]) {
      this.busy = 0.45;
      this.after = () => {
        g.audio?.ui('zap', 0.9);
        g.audio?.ui('boom', 0.55);
        g.player.shake = 0.5;
        this.reset();
        g.story.fuseWrong();
      };
    } else if (this.set.length === 4) {
      this.busy = 0.8;
      this.after = () => {
        g.focus.close();
        g.story.powerOn();
      };
    }
  }
  reset(quiet) {
    this.set = [];
    for (const k in this.f) this.f[k].on = false;
    if (!quiet) this.g.focus.close();
  }
  sync(on) {
    this.set = on ? [...FUSES] : [];
    for (const k in this.f) {
      const x = this.f[k];
      x.on = !!on;
      x.z = on ? 0.03 : 0.075;
    }
    this.busy = 0;
    this.after = null;
  }
  update(dt) {
    if (this.busy > 0 && (this.busy -= dt) <= 0) {
      this.busy = 0;
      const a = this.after;
      this.after = null;
      a?.();
    }
    ORDER.forEach((k, i) => {
      const x = this.f[k];
      x.z = damp(x.z, x.on ? 0.03 : 0.075, 7, dt);
      x.f.position.z = x.z;
      x.f.rotation.z = (x.z - 0.03) * 90;
      x.led.material.emissiveIntensity = damp(x.led.material.emissiveIntensity, x.on ? 7 : 0, 10, dt);
      x.cap.material.emissiveIntensity = this.active && this.sel === i ? 0.55 : 0.05;
    });
  }
}
