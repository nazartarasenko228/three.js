// Бумага, фотографии и рисунок: текстуры рисуются на холсте, снимки сделаны моделями игры.
import * as T from 'three';
import { patch } from '../core/materials.js';
import { NOTES, FONT } from './texts.js';
import { rng } from '../core/util.js';

const PHOTOS = ['p78', 'p81', 'p83', 'p84', 'missing', 'bandage', 'pcar'];
const PX = 3600; // пикселей на метр
export async function loadFonts() {
  await Promise.all(Object.values(FONT).map(f => document.fonts.load('40px ' + f, 'Привет 123').catch(() => {})));
}
function sheet(x, w, h, seed, tone = '#d8ccab') {
  const r = rng(seed);
  x.fillStyle = tone;
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const a = r() * w,
      b = r() * h,
      R = (0.05 + r() * 0.4) * w,
      g = x.createRadialGradient(a, b, 0, a, b, R);
    g.addColorStop(0, `rgba(${(90 + r() * 40) | 0},${(64 + r() * 26) | 0},28,${0.03 + r() * 0.06})`);
    g.addColorStop(1, 'rgba(90,60,20,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 700; i++) {
    x.fillStyle = `rgba(60,42,18,${r() * 0.1})`;
    x.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r());
  }
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(255,250,230,.10)');
  g.addColorStop(1, 'rgba(60,38,10,.24)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.strokeStyle = 'rgba(70,46,18,.30)';
  x.lineWidth = 2;
  const fy = h * (0.46 + r() * 0.08);
  x.beginPath();
  x.moveTo(0, fy);
  x.lineTo(w, fy + r() * 4 - 2);
  x.stroke();
  x.strokeStyle = 'rgba(255,250,235,.22)';
  x.beginPath();
  x.moveTo(0, fy + 2);
  x.lineTo(w, fy + 2);
  x.stroke();
}
function write(x, w, h, text, font, size, y0, color, seed) {
  const r = rng(seed);
  x.fillStyle = color;
  x.textBaseline = 'alphabetic';
  x.font = `${size}px ${font}`;
  let k = 1;
  for (const l of text.split('\n')) k = Math.min(k, (w * 0.86) / (x.measureText(l).width || 1));
  x.font = `${size * k}px ${font}`;
  let y = y0;
  for (const l of text.split('\n')) {
    x.save();
    x.translate(w * 0.075 + r() * 4, y);
    x.rotate((r() - 0.5) * 0.012);
    x.globalAlpha = 0.86 + r() * 0.14;
    x.fillText(l, 0, 0);
    x.restore();
    y += size * k * 1.36;
  }
}
function drawing(x, w, h) {
  sheet(x, w, h, 5, '#e2dcc6');
  const r = rng(8),
    line = (c, lw, pts) => {
      x.strokeStyle = c;
      x.lineWidth = lw;
      x.lineCap = x.lineJoin = 'round';
      for (let k = 0; k < 2; k++) {
        x.globalAlpha = 0.75;
        x.beginPath();
        pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a * w + (r() - 0.5) * 6, b * h + (r() - 0.5) * 6));
        x.stroke();
      }
      x.globalAlpha = 1;
    };
  const scrib = (c, x0, y0, x1, y1, n = 26, lw = 7) => {
    const p = [];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      p.push([x0 + (x1 - x0) * t, i % 2 ? y0 : y1]);
    }
    line(c, lw, p);
  };
  const sun = '#d99a12',
    gr = '#2f7a3a',
    bl = '#2c63a8',
    rd = '#b52f24',
    bk = '#4a3b2e';
  const sx = 0.125,
    sy = 0.3,
    sr = 0.062;
  const c = [];
  for (let i = 0; i <= 40; i++) {
    const a = i * 0.9,
      q = sr * (1 - i / 60);
    c.push([sx + Math.cos(a) * q * 0.72, sy + Math.sin(a) * q * 1.1]);
  }
  line(sun, 10, c);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28;
    line(sun, 7, [
      [sx + Math.cos(a) * 0.066, sy + Math.sin(a) * 0.1],
      [sx + Math.cos(a) * 0.1, sy + Math.sin(a) * 0.155],
    ]);
  }
  for (const [y, q] of [
    [0.24, 0.05],
    [0.38, 0.075],
    [0.53, 0.1],
  ]) {
    line(gr, 9, [
      [0.355 - q, y + 0.13],
      [0.355, y - 0.03],
      [0.355 + q, y + 0.13],
      [0.355 - q, y + 0.13],
    ]);
    scrib(gr, 0.355 - q * 0.6, y + 0.05, 0.355 + q * 0.6, y + 0.12, 14, 6);
  }
  line(bk, 10, [
    [0.355, 0.66],
    [0.355, 0.78],
  ]);
  for (let k = 0; k < 4; k++) {
    const p = [];
    for (let i = 0; i <= 16; i++) p.push([0.49 + (i / 16) * 0.17, 0.6 + k * 0.052 + Math.sin(i * 0.9 + k) * 0.016]);
    line(bl, 10, p);
  }
  line(bk, 8, [
    [0.73, 0.79],
    [0.73, 0.47],
    [0.93, 0.47],
    [0.93, 0.79],
    [0.73, 0.79],
  ]);
  line(rd, 11, [
    [0.7, 0.48],
    [0.83, 0.25],
    [0.96, 0.48],
    [0.7, 0.48],
  ]);
  scrib(rd, 0.745, 0.46, 0.915, 0.36, 22, 9);
  line(bk, 7, [
    [0.8, 0.62],
    [0.86, 0.62],
    [0.86, 0.56],
    [0.8, 0.56],
    [0.8, 0.62],
  ]);
  line('#7b8b52', 6, [
    [0.04, 0.8],
    [0.3, 0.785],
    [0.5, 0.8],
    [0.97, 0.79],
  ]);
  x.fillStyle = '#3a3440';
  x.font = `${h * 0.088}px ${FONT.kid}`;
  x.fillText('Папа зажигает свет. Настя, 7 лет', w * 0.12, h * 0.93);
  x.font = `${h * 0.1}px ${FONT.kid}`;
  ['1', '2', '3', '4'].forEach((t, i) => {
    x.globalAlpha = 0.5;
    x.fillText(t, w * [0.115, 0.345, 0.565, 0.82][i], h * 0.15);
    x.globalAlpha = 1;
  });
}
export class Papers {
  constructor(g) {
    this.g = g;
    this.cache = {};
    this.photos = {};
  }
  tex(cv) {
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.round(w);
    c.height = Math.round(h);
    return [c, c.getContext('2d'), c.width, c.height];
  }
  face(id, back) {
    const n = NOTES[id],
      seed = id.split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) >>> 0,
      [c, x, w, h] = this.canvas(n.w * PX, n.h * PX),
      ink = n.by === 'egor' ? '#1f2340' : n.by === 'print' ? '#1c1712' : n.by === 'kid' ? '#453a50' : '#2a2f63',
      font = FONT[n.by];
    if (n.photo && !back) {
      const ph = this.photos[n.photo];
      if (n.pola) {
        x.fillStyle = '#d9d4c4';
        x.fillRect(0, 0, w, h);
        const m = w * 0.065,
          s = w - m * 2;
        if (ph) x.drawImage(ph, (ph.width - ph.height) / 2, 0, ph.height, ph.height, m, m, s, s);
        const g = x.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, 'rgba(255,255,255,.10)');
        g.addColorStop(1, 'rgba(60,40,10,.25)');
        x.fillStyle = g;
        x.fillRect(0, 0, w, h);
      } else if (n.frame) {
        x.fillStyle = '#c9bd9c';
        x.fillRect(0, 0, w, h);
        const m = w * 0.045,
          b = h * (n.text.includes('\n') ? 0.27 : 0.19);
        if (ph) x.drawImage(ph, m, m, w - m * 2, h - m - b);
        write(x, w, h, n.text, font, h * 0.105, h - b + h * 0.105, '#2b2118', seed);
      } else {
        sheet(x, w, h, seed, '#ded8c6');
        x.fillStyle = '#16120e';
        x.textAlign = 'center';
        x.font = `bold ${w * 0.098}px ${font}`;
        x.fillText(n.head, w / 2, h * 0.115);
        x.textAlign = 'left';
        if (ph) x.drawImage(ph, (ph.width - ph.height * 0.95) / 2, 0, ph.height * 0.95, ph.height, w * 0.2, h * 0.15, w * 0.6, h * 0.45);
        write(x, w, h, n.text, font, w * 0.062, h * 0.68, ink, seed);
      }
    } else if (n.draw && !back) drawing(x, w, h);
    else {
      sheet(x, w, h, seed + (back ? 9 : 0), n.pola ? '#b9b3a2' : undefined);
      const t = back ? n.back : n.text;
      if (t) {
        const size = (n.size * w) / 540;
        write(x, w, h, t, font, size, h * 0.09 + size, ink, seed + (back ? 3 : 0));
      }
    }
    return c;
  }
  // лист, который берут в руки: делается один раз
  hand(id) {
    return ((this.held ||= {})[id] ||= this.mesh(id, 0.13));
  }
  // лист с двумя сторонами; материал слегка светится, чтобы текст читался в темноте
  mesh(id, glow = 0) {
    const n = NOTES[id],
      k = (this.cache[id] ||= { f: this.tex(this.face(id, false)), b: this.tex(this.face(id, true)) });
    const G = new T.Group(),
      mk = t =>
        patch(
          new T.MeshStandardMaterial({
            map: t,
            color: glow ? new T.Color(0.5, 0.5, 0.5) : 0xffffff, // вплотную под лампой белый лист выгорал бы вместе с текстом
            roughness: n.pola || n.frame ? 0.45 : 0.9,
            emissiveMap: glow ? t : null,
            emissive: glow ? 0xffffff : 0x000000,
            emissiveIntensity: glow,
          }),
          { wet: 0 }
        );
    const geo = new T.PlaneGeometry(n.w, n.h, 6, 6),
      p = geo.attributes.position;
    if (!n.frame)
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / n.w) * 2.4 + 1) * n.w * 0.012 + (p.getY(i) / n.h) ** 2 * n.h * 0.02);
    geo.computeVertexNormals();
    const f = new T.Mesh(geo, mk(k.f)),
      b = new T.Mesh(geo, mk(k.b));
    b.material.side = T.BackSide;
    b.scale.x = 1;
    if (k.b) {
      k.b.wrapS = T.RepeatWrapping;
      k.b.repeat.x = -1;
      k.b.offset.x = 1;
    }
    G.add(f, b);
    if (n.frame) {
      b.visible = !glow;
      const fm = patch(new T.MeshStandardMaterial({ color: 0x3a281a, roughness: 0.6 }), { wet: 0 });
      const t = 0.014;
      for (const [w, h, x, y] of [
        [n.w + t * 2, t, 0, n.h / 2 + t / 2],
        [n.w + t * 2, t, 0, -n.h / 2 - t / 2],
        [t, n.h, n.w / 2 + t / 2, 0],
        [t, n.h, -n.w / 2 - t / 2, 0],
      ]) {
        const q = new T.Mesh(new T.BoxGeometry(w, h, 0.02), fm);
        q.position.set(x, y, 0.004);
        G.add(q);
      }
      const bk = new T.Mesh(new T.BoxGeometry(n.w, n.h, 0.006), fm);
      bk.position.z = -0.005;
      G.add(bk);
    }
    G.traverse(o => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = true;
        o.layers.enable(2);
      }
    });
    return G;
  }
  // снимки сделаны моделями игры заранее (npm run photos) и лежат в public/photos
  async load(track) {
    await Promise.all(
      PHOTOS.map(n =>
        track(
          new Promise((ok, no) => {
            const i = new Image();
            i.onload = () => {
              this.photos[n] = i;
              ok();
            };
            i.onerror = () => no(new Error('нет снимка ' + n));
            i.src = `${import.meta.env.BASE_URL}photos/${n}.jpg`;
          })
        )
      )
    );
  }
  // бинт на левом предплечье
  bandage(lera) {
    const m = new T.Mesh(
      new T.CylinderGeometry(0.066, 0.056, 0.13, 16, 1, true),
      patch(new T.MeshStandardMaterial({ color: 0xb8ae98, roughness: 0.95, side: T.DoubleSide }), { wet: 0 })
    );
    m.castShadow = true;
    m.layers.enable(2);
    const b = lera.bone('lowerarm_l'),
      h = lera.bone('hand_l');
    b.updateWorldMatrix(true, true);
    const s = b.getWorldScale(new T.Vector3()).x,
      v = h.position.clone();
    m.scale.setScalar(1 / s);
    m.position.copy(v).multiplyScalar(0.8);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), v.normalize());
    b.add(m);
    return m;
  }
}
