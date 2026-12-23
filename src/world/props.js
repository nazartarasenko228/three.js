// Расстановка предметов: модель, размер, поворот, столкновения; а также рисованные таблички, циферблаты, фотографии.
import * as T from 'three';
import { patch } from '../core/materials.js';

export class Props {
  constructor(g) {
    this.g = g;
    this.named = {};
    this.list = [];
  }
  // name — модель; o: h|w|d|max размер, r — поворот в градусах, col — столкновение (true|'low'|[hx,hz,h]), id — имя для сюжета
  put(name, x, y, z, o = {}) {
    const g = this.g,
      m = g.assets.get(name, { ...o, own: o.own || !!o.tint });
    const w = new T.Group();
    w.add(m);
    w.position.set(x, y, z);
    const a = ((o.r || 0) * Math.PI) / 180;
    w.rotation.y = a;
    if (o.tilt) {
      w.rotation.order = 'YXZ';
      w.rotation.x = o.tilt[0] || 0;
      w.rotation.z = o.tilt[1] || 0;
    }
    (o.parent || g.scene).add(w);
    w.userData.size = m.userData.size;
    if (o.refl !== false) w.traverse(k => k.layers.enable(2));
    if (o.shadow === false)
      w.traverse(k => {
        k.castShadow = false;
      });
    if (o.col) {
      const s = m.userData.size,
        c = Array.isArray(o.col) ? o.col : [s.x / 2, s.z / 2, s.y];
      w.userData.col = g.phys.addObb(x, z, c[0], c[1], -a, y, y + c[2], o.tag || name);
      if (o.see) w.userData.col.noSight = true;
    }
    w.name = o.id || name;
    if (!o.parent) this.list.push(w);
    if (o.id) this.named[o.id] = w;
    return w;
  }
  canvas(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    draw(x, w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  paper(tex, w, h, o = {}) {
    const m = new T.Mesh(
      new T.PlaneGeometry(w, h),
      patch(
        new T.MeshStandardMaterial({
          map: tex,
          roughness: o.rough ?? 0.85,
          side: T.DoubleSide,
          transparent: !!o.alpha,
          alphaTest: o.alpha ? 0.4 : 0,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
        { wet: o.wet ?? 0 }
      )
    );
    m.receiveShadow = true;
    m.castShadow = false;
    m.layers.enable(2);
    return m;
  }
  // циферблат, остановившийся на 4:17
  dial(d, roman = false, dark = false) {
    const t = this.canvas(256, 256, (x, w) => {
      const c = w / 2;
      x.clearRect(0, 0, w, w);
      x.fillStyle = dark ? '#cfc4a4' : '#d9d2ba';
      x.beginPath();
      x.arc(c, c, c - 3, 0, 7);
      x.fill();
      x.strokeStyle = '#2a2018';
      x.lineWidth = 5;
      x.stroke();
      const gr = x.createRadialGradient(c * 0.8, c * 0.7, 10, c, c, c);
      gr.addColorStop(0, 'rgba(255,255,240,.12)');
      gr.addColorStop(1, 'rgba(70,45,15,.42)');
      x.fillStyle = gr;
      x.fill();
      x.fillStyle = '#17120d';
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = 'bold 26px Georgia, serif';
      const R = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        x.fillText(roman ? R[i] : String(i || 12), c + Math.sin(a) * 90, c - Math.cos(a) * 90);
      }
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2,
          r = i % 5 ? 114 : 109;
        x.lineWidth = i % 5 ? 1.5 : 4;
        x.strokeStyle = '#17120d';
        x.beginPath();
        x.moveTo(c + Math.sin(a) * r, c - Math.cos(a) * r);
        x.lineTo(c + Math.sin(a) * 119, c - Math.cos(a) * 119);
        x.stroke();
      }
      const hand = (a, L, wd) => {
        x.save();
        x.translate(c, c);
        x.rotate(a);
        x.fillStyle = '#0c0907';
        x.beginPath();
        x.moveTo(-wd, 14);
        x.lineTo(-wd * 0.7, -L * 0.7);
        x.lineTo(0, -L);
        x.lineTo(wd * 0.7, -L * 0.7);
        x.lineTo(wd, 14);
        x.fill();
        x.restore();
      };
      hand(((4 + 17 / 60) / 12) * Math.PI * 2, 58, 6.5);
      hand((17 / 60) * Math.PI * 2, 92, 4.5);
      x.beginPath();
      x.arc(c, c, 7, 0, 7);
      x.fill();
    });
    const m = this.paper(t, d, d, { alpha: 1, rough: 0.4 });
    m.geometry = new T.CircleGeometry(d / 2, 40);
    return m;
  }
}
