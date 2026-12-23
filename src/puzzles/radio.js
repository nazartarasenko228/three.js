// Рация на вышке: ловим частоту. Три голоса, один из них живой.
import * as T from 'three';
import { plain } from '../core/materials.js';
import { box } from '../world/build.js';
import { clamp, damp } from '../core/util.js';

const LO = 66,
  HI = 73,
  ST = [
    { f: 66.2, ids: ['n_count', 'r_dead', 'n_papa'] },
    { f: 69.5, ids: ['c_out1', 'c_tea', 'c_out3'] },
    { f: 71.8, ids: ['l_num', 'l_num2'] },
  ];
export class Radio {
  constructor(g) {
    this.g = g;
    const p = g.furnish.p.named.p305.position,
      s = g.furnish.p.named.p305.userData.size,
      z = p.z + s.z / 2;
    this.c = new T.Vector3(p.x + 0.038, p.y + 0.165, z);
    const N = (this.needle = new T.Group());
    N.position.set(this.c.x, this.c.y, z + 0.006);
    const b = box(0.0028, 0.055, 0.002, plain(0xc22a14, { emissive: 0xc22a14, emissiveIntensity: 0.5 }));
    b.position.y = 0.098;
    N.add(b);
    g.scene.add(N);
    const K = (this.knob = new T.Group());
    K.position.set(this.c.x, this.c.y, z + 0.016);
    const m = box(0.005, 0.022, 0.003, plain(0xd8d2be, { roughness: 0.5 }));
    m.position.y = 0.026;
    K.add(m);
    g.scene.add(K);
    this.f = 67.4;
    this.show = this.f;
    this.idx = {};
    this.quiet = 0;
    this.held = 0;
    this.glow = plain(0x2a2414, { emissive: 0xffb050, emissiveIntensity: 0 });
    const l = new T.Mesh(new T.SphereGeometry(0.008, 12, 8), this.glow);
    l.position.set(this.c.x + 0.1, this.c.y + 0.065, z + 0.01);
    g.scene.add(l);
    g.vis.add(N, 'out');
    g.vis.add(K, 'out');
  }
  open() {
    const c = this.c,
      g = this.g;
    this.on = true;
    this.held = 0;
    this.quiet = 0;
    g.audio?.ui('click', 0.6);
    this.noise = g.audio?.loop('static', { v: 0.5, bus: g.audio.sfx, k: 8 });
    this.hiss = g.audio?.loop('hiss', { v: 0.2, bus: g.audio.sfx, k: 6 });
    g.focus.open({
      eye: [c.x - 0.02, c.y + 0.1, c.z + 0.4],
      look: [c.x - 0.01, c.y + 0.02, c.z],
      fov: 46,
      keys: [
        ['Мышь', 'Настройка'],
        ['A D', 'Точнее'],
        ['Esc', 'Отойти'],
      ],
      onLook: dx => this.tune(dx * 0.0042),
      onKey: k => {
        if (k === 'left' || k === 'right') this.tune(Math.round(this.f * 10) / 10 + (k === 'left' ? -0.1 : 0.1) - this.f);
      },
      onTick: dt => this.listen(dt),
      onClose: () => {
        this.on = false;
        this.noise?.stop(9);
        this.hiss?.stop(9);
        g.audio?.hush();
      },
    });
    this.label();
  }
  label() {
    this.g.ui.slots(`<i>${this.f.toFixed(1).replace('.', ',')}</i> МГц`);
  }
  tune(d) {
    const a = Math.round(this.f * 10);
    this.f = clamp(this.f + d, LO, HI);
    if (Math.round(this.f * 10) !== a) {
      this.label();
      if (a % 5 === 0) this.g.audio?.ui('tick', 0.12);
    }
  }
  listen(dt) {
    const g = this.g;
    let best = null,
      k = 0;
    for (const s of ST) {
      const q = clamp(1 - Math.abs(this.f - s.f) / 0.55);
      if (q > k) {
        k = q;
        best = s;
      }
    }
    const lock = best && Math.abs(this.f - best.f) < 0.13;
    this.noise?.set(0.55 * (1 - k * 0.93));
    this.hiss?.set(0.12 + 0.22 * k);
    this.sig = damp(this.sig || 0, k, 6, dt);
    this.glow.emissiveIntensity = 1 + this.sig * 8;
    if (!lock) {
      this.held = 0;
      if (this.cur) {
        g.audio?.hush();
        this.cur = null;
        this.quiet = 0;
      }
      return;
    }
    this.held += dt;
    if (this.cur && this.cur !== best) {
      g.audio?.hush();
      this.cur = null;
      this.quiet = 0;
    }
    this.quiet -= dt;
    if (this.held > 0.45 && this.quiet <= 0) {
      const i = (this.idx[best.f] = ((this.idx[best.f] ?? -1) + 1) % best.ids.length),
        id = best.ids[i];
      this.cur = best;
      const d = g.say(id, { radio: true, who: best.f === 71.8 ? 'Рация' : best.f === 69.5 ? 'Рация' : id === 'r_dead' ? 'Егор' : 'Рация' });
      this.quiet = d + 1.4;
      if (best.f === 71.8)
        g.run(
          function* () {
            yield d * 0.55;
            if (this.cur === best || !this.on) g.story.digits();
          }.bind(this)
        );
      if (best.f === 69.5) {
        g.director.extra = 0.35;
      }
    }
  }
  update(dt) {
    this.show = damp(this.show, this.f, 12, dt);
    const t = (this.show - LO) / (HI - LO);
    this.needle.rotation.z = 0.62 - t * 1.24;
    this.knob.rotation.z = -t * 9;
    if (!this.on) this.glow.emissiveIntensity = damp(this.glow.emissiveIntensity, this.g.S.flags.power ? 2.5 : 0, 4, dt);
  }
}
