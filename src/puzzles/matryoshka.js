// Матрёшка: надо покрутить в руках, увидеть царапины на дне и развернуть половинки.
import * as T from 'three';
import { cut } from './cut.js';
import { patch } from '../core/materials.js';
import { damp } from '../core/util.js';

export class Matryoshka {
  constructor(g) {
    this.g = g;
    const w = (this.w = g.furnish.p.named.matryoshka),
      h = w.userData.size.y,
      seam = h * 0.3;
    const G = (this.G = new T.Group()),
      { inside: top, outside: bot } = cut(w, [[[0, 1, 0], seam]]);
    this.top = new T.Group();
    top.position.y = -h / 2;
    this.top.add(top);
    bot.position.y = -h / 2;
    G.add(this.top, bot);
    this.h = h;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#6d4b2a';
    x.beginPath();
    x.arc(128, 128, 126, 0, 7);
    x.fill();
    for (let i = 0; i < 60; i++) {
      x.strokeStyle = `rgba(40,22,8,${Math.random() * 0.25})`;
      x.beginPath();
      x.arc(128 + Math.random() * 10, 128, i * 2.2, 0, 7);
      x.stroke();
    }
    x.fillStyle = '#e8d8b8';
    x.font = '50px "Caveat"';
    x.textAlign = 'center';
    x.fillText('крути', 128, 118);
    x.font = '40px "Caveat"';
    x.fillText('от темноты', 128, 164);
    x.strokeStyle = '#e8d8b8';
    x.lineWidth = 5;
    x.beginPath();
    x.arc(128, 128, 100, 0.4, 2.6);
    x.stroke();
    x.beginPath();
    x.moveTo(34, 172);
    x.lineTo(42, 180);
    x.lineTo(56, 170);
    x.stroke();
    const d = new T.Mesh(
      new T.CircleGeometry(h * 0.165, 40),
      patch(new T.MeshStandardMaterial({ map: g.papers.tex(c), roughness: 0.8 }), { wet: 0 })
    );
    d.rotation.x = Math.PI / 2;
    d.position.y = -h / 2 - 0.001;
    G.add(d);
    const wood = patch(new T.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.85, side: T.DoubleSide }), { wet: 0 });
    const cap = new T.Mesh(new T.CircleGeometry(h * 0.21, 40), wood);
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = seam - h / 2 - 0.012;
    G.add(cap);
    const cup = new T.Mesh(new T.CircleGeometry(h * 0.21, 40), wood);
    cup.rotation.x = Math.PI / 2;
    cup.position.y = seam - h / 2 + 0.002;
    this.top.add(cup);
    this.key = g.assets.get('key', { max: 0.075, own: true });
    this.key.position.set(-0.01, seam - h / 2 - 0.005, 0);
    this.key.rotation.set(0, 0.7, 0);
    this.key.visible = false;
    G.add(this.key);
    G.traverse(o => {
      o.castShadow = false;
    });
  }
  open() {
    const g = this.g;
    this.seen = false;
    this.op = 0;
    this.tw = 0;
    this.done = false;
    this.top.position.set(0, 0, 0);
    this.top.rotation.set(0, 0, 0);
    this.top.visible = true;
    this.key.visible = false;
    this.w.userData.hidden = true;
    const text = () =>
      this.op === 2
        ? 'Внутри маленький ключ.'
        : this.seen
          ? 'На дне нацарапано: «крути, от темноты». Половинки поддаются.'
          : 'Тяжелее, чем должна быть. Внутри что-то стучит. Надо осмотреть со всех сторон.';
    const o = {
      title: 'Матрёшка',
      text: text(),
      obj: this.G,
      dist: 0.52,
      sound: 'wood_twist',
      start: [0.15, -0.35, 0],
      action: q => {
        const dn = new T.Vector3(0, -1, 0).applyQuaternion(q).z;
        if (!this.seen && dn > 0.55) {
          this.seen = true;
          o.text = text();
          g.inspect.text();
        }
        if (this.op === 2)
          return (this.takeA ||= {
            label: 'Взять ключ',
            use: () => {
              this.done = true;
              g.inspect.close();
              g.story.gotCellarKey();
            },
          });
        if (this.seen && !this.op)
          return (this.twA ||= {
            label: 'Повернуть половинки',
            use: () => {
              this.op = 1;
              g.audio?.ui('wood_twist', 0.8);
            },
          });
        return null;
      },
      onTick: dt => {
        if (this.op === 1) {
          this.tw += dt;
          this.top.rotation.y = this.tw * 2.4;
          if (this.tw > 1.1) {
            this.op = 2;
            g.audio?.ui('wood_pop', 0.9);
            g.audio?.ui('keys2', 0.4, { delay: 0.1 });
            this.key.visible = true;
            o.text = text();
            g.inspect.text();
          }
        }
        if (this.op === 2) {
          this.top.position.y = damp(this.top.position.y, this.h * 0.36, 6, dt);
          this.top.position.x = damp(this.top.position.x, this.h * 0.32, 5, dt);
          this.top.rotation.z = damp(this.top.rotation.z, -0.7, 5, dt);
        }
      },
      onClose: () => {
        this.w.userData.hidden = false;
      },
    };
    g.inspect.open(o);
  }
}
