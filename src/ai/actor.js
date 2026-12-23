// Персонаж со скелетом: плавные переходы между клипами, поворот головы, привязка предметов к рукам.
import * as T from 'three';
import { patch } from '../core/materials.js';
import { clamp, damp, wrapAngle } from '../core/util.js';
import { strip, wear } from './dress.js';

const V = () => new T.Vector3();
export class Actor {
  // o: h — рост, map — имена клипов, head — кости шеи/головы, yaw — поправка поворота модели
  constructor(g, model, o) {
    this.g = g;
    this.o = o;
    const src = g.assets.models[model];
    const m = (this.m = g.assets.get(model, { skinned: true, raw: true, own: true, tint: o.tint }));
    this.root = new T.Group();
    this.inner = new T.Group();
    this.inner.add(m);
    this.root.add(this.inner);
    this.bones = {};
    m.traverse(k => {
      if (k.isBone) this.bones[k.name] = k;
      if (k.isMesh) {
        k.frustumCulled = false;
        k.castShadow = true;
        k.receiveShadow = true;
        k.layers.enable(2);
      }
    });
    this.mix = new T.AnimationMixer(m);
    this.clips = {};
    for (const a of src.animations) this.clips[a.name] = this.mix.clipAction(a);
    this.map = o.map || {};
    this.cur = null;
    this.dur = {};
    for (const k in this.clips) this.dur[k] = this.clips[k].getClip().duration;
    this.head = (o.head || []).map(n => this.bone(n)).filter(Boolean);
    this.lookW = 0;
    this.lookT = null;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.dmp = 6;
    g.scene.add(this.root);
    this.root.visible = false;
    this.base = V();
    // рост и опора: меряем позу покоя
    this.play(o.rest || Object.keys(this.clips)[0], 0);
    this.mix.update(0.01);
    m.updateMatrixWorld(true);
    const b = new T.Box3(),
      v = V();
    m.traverse(k => {
      if (k.isSkinnedMesh) {
        const p = k.geometry.attributes.position,
          st = Math.max(1, (p.count / 900) | 0);
        for (let i = 0; i < p.count; i += st) {
          k.getVertexPosition(i, v);
          v.applyMatrix4(k.matrixWorld);
          b.expandByPoint(v);
        }
      }
    });
    const s = b.getSize(V());
    this.k = o.h / s.y;
    this.inner.scale.setScalar(this.k);
    const c = b.getCenter(V());
    this.off = V().set(-c.x * this.k, -b.min.y * this.k, -c.z * this.k);
    this.inner.position.copy(this.off).applyAxisAngle(new T.Vector3(0, 1, 0), o.yaw || 0);
    this.inner.rotation.y = o.yaw || 0;
    this.size = s.multiplyScalar(this.k);
  }
  bone(n) {
    const c = n.replace(/[.:]/g, '');
    if (this.bones[c]) return this.bones[c];
    for (const k in this.bones) if (k.startsWith(c)) return this.bones[k];
    return null;
  }
  each(f) {
    this.m.traverse(k => {
      if (k.isMesh) for (const m of [k.material].flat()) f(m, k);
    });
  }
  play(name, fade = 0.3, speed = 1, once = false) {
    const n = this.map[name] || name,
      a = this.clips[n];
    if (!a) return null;
    a.timeScale = speed;
    if (this.cur === a && !once) return a;
    a.reset();
    a.setLoop(once ? T.LoopOnce : T.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.enabled = true;
    a.setEffectiveWeight(1);
    a.timeScale = speed;
    a.play();
    if (this.cur && this.cur !== a) {
      if (fade > 0) this.cur.crossFadeTo(a, fade, false);
      else this.cur.stop();
    }
    this.cur = a;
    this.curName = name;
    return a;
  }
  place(x, y, z, yaw) {
    this.root.position.set(x, y, z);
    if (yaw !== undefined) this.root.rotation.y = yaw;
    return this;
  }
  show(v = true) {
    this.root.visible = v;
    return this;
  }
  lookAt(p, w = 1) {
    this.lookT = p;
    this.lookW_ = p ? w : 0;
  }
  headPos(out = V()) {
    const h = this.head.at(-1);
    return h ? h.getWorldPosition(out) : out.copy(this.root.position).setY(this.root.position.y + this.o.h * 0.9);
  }
  attach(bone, obj, pos, rot, scale = 1) {
    const b = this.bone(bone);
    b.updateWorldMatrix(true, false);
    const s = b.getWorldScale(V()).x;
    obj.scale.multiplyScalar(scale / s);
    obj.position.set(...pos).divideScalar(s);
    obj.rotation.set(...rot);
    b.add(obj);
    return obj;
  }
  // клип считается поверх чистой позы: наклоны и повороты головы не должны копиться от кадра к кадру
  clip(dt) {
    this.pure ||= new Map();
    for (const [b, q] of this.pure) b.quaternion.copy(q);
    this.acc = (this.acc || 0) + dt;
    if (this.o.jerk) {
      this.jt = (this.jt || 0) - dt;
      if (this.jt > 0) return;
      this.jt = /run|leap|attack/.test(this.curName) ? 0.022 : Math.random() < 0.16 ? 0.16 : 0.045;
    } // рывки
    this.mix.update(this.acc);
    this.acc = 0;
    for (const k in this.bones) {
      const b = this.bones[k];
      let q = this.pure.get(b);
      if (!q) this.pure.set(b, (q = new T.Quaternion()));
      q.copy(b.quaternion);
    }
  }
  update(dt) {
    if (!this.root.visible) return;
    if (this.freeze) dt = 0;
    this.clip(dt);
    this.post?.(dt);
    if (!this.head.length) return;
    const w = (this.lookW = damp(this.lookW, this.lookT ? this.lookW_ : 0, this.dmp, dt));
    if (w < 0.01) return;
    this.root.updateMatrixWorld(true);
    const hp = this.headPos((this._h ||= V()));
    const t = this.lookT || this.lastT;
    if (!t) return;
    this.lastT = t;
    const d = (this._d ||= V()).copy(t).sub(hp);
    const raw = wrapAngle(Math.atan2(d.x, d.z) - this.root.rotation.y),
      my = this.o.maxYaw ?? 1.15,
      yaw = Math.abs(raw) > 2 && !this.o.jerk ? 0 : clamp(raw, -my, my),
      pit = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 0.7) + (this.lean || 0) * 0.92;
    this.lookYaw = damp(this.lookYaw, yaw, this.dmp, dt);
    this.lookPitch = damp(this.lookPitch, pit, this.dmp, dt);
    const n = this.head.length,
      up = new T.Vector3(0, 1, 0),
      side = new T.Vector3(1, 0, 0).applyAxisAngle(up, this.root.rotation.y + this.lookYaw);
    for (const b of this.head) {
      const q = new T.Quaternion()
        .setFromAxisAngle(side, (-this.lookPitch * w) / n)
        .multiply(new T.Quaternion().setFromAxisAngle(up, (this.lookYaw * w) / n));
      if (this.o.tiltHead)
        q.premultiply(
          new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1).applyAxisAngle(up, this.root.rotation.y), (this.o.tiltHead * w) / n)
        );
      const wq = b.getWorldQuaternion(new T.Quaternion()),
        pq = b.parent.getWorldQuaternion(new T.Quaternion());
      b.quaternion.copy(pq.invert().multiply(q.multiply(wq)));
      b.updateMatrixWorld(true);
    }
  }
}
// правка формы одежды; позиции в моделях сжаты до int16, поэтому сначала переводятся в float
function reshape(k, f) {
  const e = (k.geometry = k.geometry.clone()),
    p = e.attributes.position,
    a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) a.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  e.setAttribute('position', new T.BufferAttribute(a, 3));
  e.deleteAttribute('normal');
  e.computeVertexNormals();
}
// у капюшона сзади разрез от затылка до плеч: сшиваем его края
function sew(k) {
  const e = (k.geometry = k.geometry.clone()),
    p = e.attributes.position,
    near = (x, y, z) => {
      let b = 0,
        bd = 9;
      for (let i = 0; i < p.count; i++) {
        const d = Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z);
        if (d < bd) {
          bd = d;
          b = i;
        }
      }
      return b;
    };
  e.setIndex([...e.index.array, near(0.34, -0.96, -0.79), near(-0.01, -0.23, -0.87), near(-0.39, -1, -0.83)]);
}
export function makeEgor(g) {
  const a = new Actor(g, 'egor', { h: 1.8, rest: 'stand', head: ['neck_01', 'Head'], maxYaw: 0.85 });
  a.m.traverse(k => {
    if (k.name === 'hood') {
      sew(k);
      reshape(k, (x, y, z) => [x * 0.86, y, z + 0.34 * clamp((z + 0.75) / 1.1) - 0.1 * clamp((0.15 - z) / 0.5)]);
    }
  });
  a.each((m, k) => {
    if (/head_Object_8/.test(k.name)) {
      m.color.setRGB(0.62, 0.52, 0.44);
      m.roughness = 0.85;
    }
    if (/hand/.test(k.name)) m.color.setRGB(0.6, 0.5, 0.43);
    if (/beard/.test(k.name)) {
      m.transparent = true;
      m.depthWrite = false;
      k.castShadow = false;
      k.renderOrder = 5;
      m.color.setRGB(0.9, 0.88, 0.84);
    }
    if (/coat|hood/.test(k.name)) {
      const o = m.userData.opts,
        n = new T.MeshStandardMaterial().copy(m);
      n.userData = {};
      n.roughness = 1;
      n.color.setRGB(1.9, 1.95, 1.6);
      n.side = T.DoubleSide;
      k.material = patch(n, { ...o, wet: 0.4 });
    }
  });
  return a;
}
export function makeLera(g, egor) {
  const a = new Actor(g, 'lera', {
    h: 1.66,
    rest: 'StandingPose',
    map: { idle: 'Idle', idle2: 'Idle_2', walk: 'Walk', run: 'Run' },
    head: ['neck_01', 'head'],
    maxYaw: 1.1,
  });
  // серое пальто поверх домашнего платья; капюшон нужен только Насте
  const wool = patch(
    new T.MeshStandardMaterial({
      color: new T.Color(1.5, 1.55, 1.62),
      roughness: 0.96,
      side: T.DoubleSide,
      map: g.assets.tex.fabric_c,
      normalMap: g.assets.tex.fabric_n,
    }),
    { wet: 0.35, key: 'wool' }
  );
  a.coat = wear(egor, a, /^(coat|hood)$/, {
    girth: 0.84,
    long: 0.92,
    uv: 3.2,
    front: { spine_01: 0.03, spine_02: 0.05, spine_03: 0.075, clavicle_l: 0.05, clavicle_r: 0.05, neck_01: 0.02 },
    clipS: 'stand',
    clipD: 'StandingPose',
  });
  for (const m of a.coat) m.material = wool;
  a.hood = a.coat.find(m => /hood/.test(m.name));
  a.hood.visible = false;
  a.m.traverse(k => {
    if (/Object_(85|93)$/.test(k.name)) k.visible = false;
  });
  // под пальто ниже ворота остаются только кисти, голени и ступни
  strip(a, /Object_(83|87)$/, (n, v) => v.y < 1.37 && !/hand|thumb|index|middle|ring|pinky|calf|foot|ball/.test(n), 'StandingPose');
  return a;
}
export function makeCreature(g) {
  const a = new Actor(g, 'creature', { h: 2.62, rest: 'idle', head: ['Bone.004', 'Bone.005', 'Bone.006'], maxYaw: 1.3, jerk: 1 });
  a.each(m => {
    m.color.setRGB(0.25, 0.245, 0.225);
    m.metalness = 0;
    m.metalnessMap = null;
    m.roughness = 0.62;
    m.roughnessMap = null;
  });
  return a;
}
// Андрей: куртка до бёдер с поднятым капюшоном, лицо в тени. own — не отражение, а то, что он видит, опустив взгляд:
// без головы и рук, руки у него отдельные, см. player/hands.js
export function makeAndrei(g, own = false) {
  const a = new Actor(g, 'egor', { h: 1.8, rest: 'stand', head: ['neck_01', 'Head'] });
  const opts = own ? { wet: 0, self: 0.1, me: 1 } : { wet: 0, self: 1e-9 };
  a.m.traverse(k => {
    if (!k.isMesh) return;
    k.layers.set(own ? 4 : 3);
    k.castShadow = false;
    if (/beard/.test(k.name) || (own && /head|hand|hood/.test(k.name))) k.visible = false;
    if (k.name === 'coat') {
      k.geometry.computeBoundingBox();
      const { min, max } = k.geometry.boundingBox,
        hem = min.y + (max.y - min.y) * 0.5;
      reshape(k, (x, y, z) => [x, y < hem ? hem - (hem - y) * 0.2 : y, z]);
    }
    if (k.name === 'hood') {
      sew(k);
      reshape(k, (x, y, z) => [x * 0.9, y - 0.03, z + 0.075]);
    }
    // в доме он уже обсох: мокрый блеск на капюшоне и лице не нужен
    k.material = Array.isArray(k.material) ? k.material.map(m => g.assets.own(m, { patch: opts })) : g.assets.own(k.material, { patch: opts });
    for (const m of [k.material].flat()) {
      if (/head/.test(k.name)) {
        m.color.setRGB(0.012, 0.01, 0.009);
        m.roughness = 1;
        m.roughnessMap = null;
      }
      if (/hand/.test(k.name)) m.color.setRGB(0.5, 0.42, 0.36);
      if (/coat|hood/.test(k.name)) {
        // себя он видит вплотную и почти без света, поэтому ткань светлее
        if (own) m.color.setRGB(1.9, 2.6, 3);
        else m.color.setRGB(0.4, 0.44, 0.4);
        m.roughness = 1;
        m.roughnessMap = null;
        m.side = T.DoubleSide;
      }
      if (/trousers/.test(k.name)) {
        if (own) m.color.setRGB(0.026, 0.03, 0.04);
        else m.color.setRGB(0.1, 0.11, 0.14);
        m.roughness = 0.95;
      }
    }
  });
  if (own)
    strip(a, /^coat$/, (n, v) => /lowerarm|hand|thumb|index|middle|ring|pinky|neck|head/i.test(n) || (/upperarm/.test(n) && v.y < 1.25), 'stand');
  return a;
}
