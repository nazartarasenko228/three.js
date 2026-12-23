// Фиксированный пул источников: шейдеры не перекомпилируются, ближайшие лампы занимают слоты.
import * as T from 'three';
import { U, NP, NZ } from './materials.js';
import { damp, clamp } from './util.js';
import { q } from './settings.js';

export class Lights {
  constructor(engine) {
    this.e = engine;
    const s = engine.scene,
      on = l => {
        l.layers.enableAll();
        s.add(l);
        if (l.target) s.add(l.target);
        return l;
      };
    this.moon = on(new T.DirectionalLight(0x9fc4d8, 0.5));
    this.moon.castShadow = true;
    const c = this.moon.shadow.camera;
    c.left = c.bottom = -21;
    c.right = c.top = 21;
    c.near = 1;
    c.far = 95;
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.05;
    this.moon.shadow.radius = 2.2;
    this.moonDir = new T.Vector3(-0.42, 0.66, -0.52).normalize();
    this.moonI = 0.55;
    this.boost = 0; // вспышка молнии
    this.torch = on(new T.SpotLight(0xffe6c2, 0, 38, 0.46, 0.85, 1.55));
    this.torch.castShadow = true;
    this.torch.shadow.camera.near = 0.12;
    this.torch.shadow.bias = -0.0012;
    this.torch.shadow.normalBias = 0.012;
    this.torch.shadow.radius = 1.6;
    this.key = on(new T.SpotLight(0xffc58a, 0, 12, 1.15, 0.8, 1.6));
    this.key.castShadow = true;
    this.key.shadow.camera.near = 0.08;
    this.key.shadow.bias = -0.0015;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 2.5;
    this.pts = Array.from({ length: NP }, () => on(new T.PointLight(0xffffff, 0, 6, 1.7)));
    this.lamps = [];
    this.zones = [];
    this.keyLamp = null;
    this.kp = new T.Vector3(); // где стояла лампа, когда её тень рисовали в прошлый раз
    this.keyOverride = null;
    this.t = 0;
    for (const l of [this.moon, this.torch, this.key]) l.shadow.autoUpdate = false;
    engine.fogUniforms = u => this.fog(u);
  }
  setQuality(Q) {
    const f = (l, n) => {
      if (l.shadow.mapSize.x !== n) {
        l.shadow.mapSize.set(n, n);
        l.shadow.map?.depthTexture?.dispose();
        l.shadow.map?.dispose();
        l.shadow.map = null;
        l.shadow.needsUpdate = true;
      }
    };
    f(this.moon, Q.moon);
    f(this.torch, Q.spot);
    f(this.key, Q.spot);
  }
  // помещение: границы и базовый рассеянный свет; on(k) — доля включённых ламп
  zone(name, min, max, amb) {
    const z = { name, min: new T.Vector3(...min), max: new T.Vector3(...max), amb: new T.Vector3(...amb), extra: new T.Vector3() };
    const i = this.zones.push(z) - 1;
    if (i >= NZ) throw new Error('слишком много зон');
    U.uZMin.list[i].copy(z.min);
    U.uZMax.list[i].copy(z.max);
    U.uZAmb.list[i].copy(z.amb);
    return z;
  }
  zoneAt(p) {
    let r = null;
    for (const z of this.zones) if (p.x > z.min.x && p.x < z.max.x && p.y > z.min.y && p.y < z.max.y && p.z > z.min.z && p.z < z.max.z) r = z;
    return r;
  }
  // лампа: положение, цвет, яркость, радиус, коробка комнаты, мерцание, отражение от стен
  lamp(o) {
    const l = {
      on: true,
      k: 0,
      pos: new T.Vector3(...o.pos),
      color: new T.Color(o.color ?? 0xffb066),
      I: o.I ?? 2,
      R: o.R ?? 6,
      box: o.box,
      flick: o.flick ?? 0,
      bounce: o.bounce ?? 0.004,
      spot: o.spot,
      em: o.em || [],
      emI: o.emI ?? 1,
      seed: Math.random() * 100,
      mul: 1,
      ...('on' in o ? { on: o.on } : {}),
      name: o.name,
    };
    this.lamps.push(l);
    return l;
  }
  flicker(l, t) {
    if (!l.flick) return 1;
    const s = l.seed;
    if (l.flick < 0) {
      // электрическая лампа с плохим контактом
      const n = Math.sin(t * 1.3 + s) * Math.sin(t * 0.37 + s * 2) + Math.sin(t * 2.9 + s * 3) * 0.4;
      return n > 1.05 + l.flick ? 0.25 + 0.6 * (Math.sin(t * 61 + s) + Math.sin(t * 37) > 0 ? 1 : 0.1) : 0.96 + 0.04 * Math.sin(t * 50);
    }
    return 1 - l.flick * (0.5 + 0.28 * Math.sin(t * 9.1 + s) + 0.17 * Math.sin(t * 17.3 + s * 1.7) + 0.12 * Math.sin(t * 31 + s * 2.3));
  }
  update(dt, eye, torch) {
    this.t += dt;
    const t = this.t,
      m = this.moon,
      Q = q();
    const f = this.e.frame;
    // луна следует за игроком с привязкой к текселю
    const tx = 42 / m.shadow.mapSize.x;
    const ax = Math.round(eye.x / tx / 8) * tx * 8,
      az = Math.round(eye.z / tx / 8) * tx * 8;
    m.target.position.set(ax, 0, az);
    m.position.copy(m.target.position).addScaledVector(this.moonDir, 48);
    m.intensity = this.moonI + this.boost * 5.5;
    const deep = eye.y < -0.4,
      inside = !!this.zoneAt(eye);
    // из дома луна видна только в окна: её тени обновляются реже
    m.shadow.needsUpdate = f < 5 || (!deep && f % (inside ? Q.moonEvery * 3 : Q.moonEvery) === 0);
    // лампы
    const act = [];
    for (const l of this.lamps) {
      l.k = damp(l.k, l.on ? 1 : 0, l.on ? 9 : 16, dt);
      l.now = l.k < 0.004 ? 0 : l.k * this.flicker(l, t) * l.mul;
      for (const e of l.em) {
        const v = l.now * l.emI;
        if (e.emissiveIntensity !== v) e.emissiveIntensity = v;
      }
      if (l.now <= 0) continue;
      const d = l.pos.distanceTo(eye);
      const b = l.box;
      const inb = b && eye.x > b[0] && eye.x < b[3] && eye.y > b[1] && eye.y < b[4] && eye.z > b[2] && eye.z < b[5];
      l.d = d - (inb ? 30 : 0);
      if (d < l.R + 32) act.push(l);
    }
    act.sort((a, b) => a.d - b.d);
    // теневая лампа — главная лампа комнаты
    let kl = this.keyOverride;
    if (!kl) {
      kl = act.find(l => l.spot) || null;
    }
    const K = this.key;
    if (kl !== this.keyLamp) {
      this.keyLamp = kl;
      this.kFade = 0;
    }
    this.kFade = damp(this.kFade || 0, 1, 8, dt);
    if (kl) {
      const s = kl.spot;
      K.position.copy(kl.pos);
      K.target.position.copy(kl.pos).add(s.dir);
      K.angle = s.angle;
      K.penumbra = s.pen ?? 0.7;
      K.distance = s.R ?? kl.R * 1.5;
      K.decay = s.decay ?? 1.6;
      K.color.copy(kl.color);
      K.intensity = (s.I ?? kl.I * 2) * kl.now * this.kFade;
      K.shadow.needsUpdate = this.kFade < 0.5 || f % (this.live || kl.pos.distanceToSquared(this.kp) > 1e-6 ? 2 : 12) === 1; // не в тот же кадр, что луна
      this.kp.copy(kl.pos);
    } else K.intensity = 0;
    let i = 1;
    for (const l of act) {
      if (i >= NP) break;
      if (l.spot && l.spot.only) continue;
      this.slot(i++, l.pos, l.color, l.I * l.now * (l === kl ? (l.spot.fill ?? 0.45) : 1), l.R, l.box, l.bounce);
    }
    for (; i < NP; i++) {
      this.pts[i].intensity = 0;
      U.uPLMin.list[i].w = 0;
    }
    // фонарик и его отражение от стен
    const L = this.torch;
    if (torch && torch.k > 0.01) {
      L.intensity = torch.I * torch.k;
      L.position.copy(torch.pos);
      L.target.position.copy(torch.pos).add(torch.dir);
      L.angle = torch.angle;
      L.shadow.needsUpdate = true;
      if (torch.hit)
        this.slot(0, torch.hit, L.color, 0.42 * torch.k * clamp(1.4 - torch.hitD * 0.07, 0.15, 1.2), 5.5, torch.box, torch.box ? 0.008 : 0.0);
      else {
        this.pts[0].intensity = 0;
        U.uPLMin.list[0].w = 0;
      }
    } else {
      L.intensity = 0;
      this.pts[0].intensity = 0;
      U.uPLMin.list[0].w = 0;
    }
    // глаза привыкают к темноте: без фонарика в комнате постепенно проступают очертания
    this.eyes = damp(this.eyes || 0, torch?.k > 0.05 ? 0 : 1, torch?.k > 0.05 ? 4 : 0.7, dt);
    this.zones.forEach((z, k) => {
      const c = U.uZAmb.list[k]
        .copy(z.amb)
        .add(z.extra)
        .multiplyScalar(1 + this.boost * 0.4 + this.eyes * 1.3);
      c.x += 0.03 * this.eyes;
      c.y += 0.036 * this.eyes;
      c.z += 0.046 * this.eyes;
    });
  }
  slot(i, pos, col, I, R, box, bounce) {
    const p = this.pts[i];
    p.position.copy(pos);
    p.color.copy(col);
    p.intensity = I;
    p.distance = R;
    const a = U.uPLMin.list[i],
      b = U.uPLMax.list[i];
    if (box) {
      a.set(box[0], box[1], box[2], bounce);
      b.set(box[3], box[4], box[5]);
    } else {
      a.set(-1e5, -1e5, -1e5, 0);
      b.set(1e5, 1e5, 1e5);
    }
  }
  fog(u) {
    const g = (l, k) => {
      const sh = l.shadow.map?.depthTexture;
      u.tSpot.value[k] = sh || null;
      u.uSpotMat.value[k].copy(l.shadow.matrix);
      u.uSP.value[k].copy(l.position);
      u.uSD.value[k].copy(l.target.position).sub(l.position).normalize();
      u.uSC.value[k]
        .set(l.color.r, l.color.g, l.color.b)
        .multiplyScalar(sh ? l.intensity * (l === this.key ? (this.keyLamp?.spot.vol ?? 0.5) : 0.3) : 0);
      u.uSA.value[k].set(Math.cos(l.angle), Math.cos(l.angle * (1 - l.penumbra)), l.distance);
    };
    g(this.torch, 0);
    g(this.key, 1);
    const m = this.moon;
    u.tMoon.value = m.shadow.map?.depthTexture || null;
    u.uMoonMat.value.copy(m.shadow.matrix);
    u.uMoonDir.value.copy(this.moonDir);
    u.uMoonCol.value.set(m.color.r, m.color.g, m.color.b).multiplyScalar(m.intensity * 1.15);
    for (let k = 0; k < 5; k++) {
      const p = this.pts[k + 1];
      u.uPP.value[k].copy(p.position);
      u.uPC.value[k].set(p.color.r, p.color.g, p.color.b).multiplyScalar(p.intensity);
      const a = U.uPLMin.list[k + 1];
      u.uPMin.value[k].set(a.x, a.y, a.z);
      u.uPMax.value[k].copy(U.uPLMax.list[k + 1]);
    }
  }
}
