// Руки Андрея: скелет с обратной кинематикой, позы пальцев, фонарик и анимации взаимодействия.
import * as T from 'three';
import { damp, clamp, lerp } from '../core/util.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const basis = (x, y) => {
  const z = x.clone().cross(y).normalize(),
    yy = z.clone().cross(x).normalize();
  return new T.Matrix4().makeBasis(x.clone().normalize(), yy, z);
};
// позы: рука в системе камеры — p: кисть, f: куда смотрят пальцы, b: тыльная сторона, c: сгиб пальцев, th: большой палец, sp: разведение
export const POSE = {
  torch: { p: [0.265, -0.245, -0.36], f: [-0.74, 0.34, -0.55], b: [0.3, -0.88, 0.3], c: [1.05, 1.15, 1.2, 1.2], th: 0.75 },
  torchRun: { p: [0.29, -0.27, -0.31], f: [-0.66, 0.5, -0.5], b: [0.4, -0.8, 0.3], c: [1.05, 1.15, 1.2, 1.2], th: 0.75 },
  downR: { p: [0.28, -0.62, -0.2], f: [-0.2, -0.2, -0.95], b: [0.4, 0.9, 0], c: [0.5, 0.5, 0.5, 0.5], th: 0.3 },
  downL: { p: [-0.3, -0.66, -0.18], f: [0.2, -0.2, -0.95], b: [-0.4, 0.9, 0], c: [0.5, 0.55, 0.6, 0.6], th: 0.3 },
  walkL: { p: [-0.29, -0.47, -0.3], f: [0.3, 0.1, -0.95], b: [-0.75, 0.62, 0], c: [0.55, 0.62, 0.68, 0.7], th: 0.4 },
  reach: { p: [-0.1, -0.16, -0.52], f: [0.18, 0.12, -0.97], b: [-0.45, 0.88, 0], c: [0.22, 0.28, 0.35, 0.4], th: 0.15 },
  grab: { p: [-0.09, -0.15, -0.56], f: [0.16, 0.05, -0.98], b: [-0.55, 0.82, 0], c: [0.9, 0.95, 1.0, 1.0], th: 0.7 },
  hold: { p: [-0.17, -0.2, -0.38], f: [0.45, 0.45, -0.75], b: [-0.75, 0.15, -0.6], c: [0.75, 0.8, 0.85, 0.9], th: 0.5 },
  face: { p: [-0.13, -0.06, -0.26], f: [0.55, 0.8, -0.25], b: [-0.15, 0.2, -0.95], c: [0.25, 0.3, 0.35, 0.4], th: 0.2 },
  wheelL: { p: [-0.19, -0.27, -0.44], f: [0.28, 0.62, -0.72], b: [-0.62, 0.55, 0.5], c: [1.1, 1.1, 1.15, 1.15], th: 0.7 },
  wheelR: { p: [0.17, -0.27, -0.44], f: [-0.28, 0.62, -0.72], b: [0.62, 0.55, 0.5], c: [1.1, 1.1, 1.15, 1.15], th: 0.7 },
  letterL: { p: [-0.13, -0.2, -0.33], f: [0.55, 0.42, -0.7], b: [-0.55, -0.25, -0.75], c: [0.5, 0.55, 0.6, 0.65], th: 0.15 },
};
class Arm {
  constructor(root, s) {
    this.s = s;
    const n = s < 0 ? '_l' : '_r',
      B = {};
    root.traverse(o => {
      if (o.isBone) B[o.name] = o;
    });
    this.up = B['upperarm' + n];
    this.lo = B['lowerarm' + n];
    this.hand = B['hand' + n];
    this.fg = ['index', 'middle', 'ring', 'pinky'].map(f => [1, 2, 3].map(k => B[`${f}_0${k}${n}`]));
    this.tb = [1, 2, 3].map(k => B[`thumb_0${k}${n}`]);
    const w = b => b.getWorldPosition(V()),
      q = b => b.getWorldQuaternion(new T.Quaternion());
    this.S0 = w(this.up);
    this.L1 = w(this.up).distanceTo(w(this.lo));
    this.L2 = w(this.lo).distanceTo(w(this.hand));
    const ax = V(-s, 0, 0); // в T-позе левая рука смотрит на +x
    this.rUp = q(this.up);
    this.rLo = q(this.lo);
    this.rHand = q(this.hand);
    this.pUp = q(this.up.parent);
    this.B0 = basis(ax, V(0, 0, -1));
    this.H0 = basis(ax, V(0, 1, 0));
    this.fr = new Map();
    for (const b of [...this.fg.flat(), ...this.tb]) if (b) this.fr.set(b, { r: b.quaternion.clone(), P: q(b.parent) });
    this.par = this.up.parent;
    this.ax = ax;
    this.cur = null;
  }
  // S,T — плечо и кисть в системе корня рук
  solve(S, t, f, b, pole) {
    const d = t.clone().sub(S);
    let L = d.length();
    const max = (this.L1 + this.L2) * 0.995;
    if (L > max) {
      S = S.clone().addScaledVector(d, (L - max) / L);
      L = max;
    }
    d.normalize();
    const a = Math.acos(clamp((this.L1 ** 2 + L * L - this.L2 ** 2) / (2 * this.L1 * L), -1, 1)),
      pp = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(),
      E = S.clone()
        .addScaledVector(d, Math.cos(a) * this.L1)
        .addScaledVector(pp, Math.sin(a) * this.L1);
    const inv = this.B0.clone().invert(),
      setQ = (bone, dir, ref, B0inv, rest, parentQ) => {
        const D = new T.Quaternion().setFromRotationMatrix(basis(dir, ref).multiply(B0inv));
        const wq = D.multiply(rest);
        bone.quaternion.copy(parentQ.clone().invert().multiply(wq));
        return wq;
      };
    const pInv = (this.parMat ||= new T.Matrix4());
    pInv.copy(this.root.matrixWorld).invert().multiply(this.par.matrixWorld).invert();
    const parQ = new T.Quaternion(),
      tmp = V(),
      sc = V();
    pInv.clone().invert().decompose(tmp, parQ, sc);
    this.up.position.copy(S).applyMatrix4(pInv);
    const u = E.clone().sub(S).normalize(),
      l = t.clone().sub(E).normalize(),
      rf = pp.clone().negate();
    const wu = setQ(this.up, u, rf, inv, this.rUp, parQ),
      wl = setQ(this.lo, l, rf, inv, this.rLo, wu);
    setQ(this.hand, f, b, this.H0.clone().invert(), this.rHand, wl);
  }
  fingers(c, th) {
    const R = new T.Quaternion(),
      ax = V(0, 0, -1).multiplyScalar(-this.s);
    const ap = (b, axis, a) => {
      if (!b) return;
      const { r, P } = this.fr.get(b);
      R.setFromAxisAngle(axis, a);
      b.quaternion.copy(P.clone().invert().multiply(R).multiply(P).multiply(r));
    };
    this.fg.forEach((f, i) => f.forEach((b, k) => ap(b, ax, c[i] * [0.85, 1.15, 0.75][k])));
    this.tb.forEach((b, k) => ap(b, V(-this.s * -0.35, -this.s * 0.8 * (k ? 1 : 0.8), -this.s * -0.15).normalize(), th * [0.55, 0.5, 0.45][k]));
  }
}
export class Hands {
  constructor(g) {
    this.g = g;
    const m = g.assets.models.arms.scene;
    this.root = new T.Group();
    this.root.add(m);
    this.root.updateMatrixWorld(true);
    this.L = new Arm(m, -1);
    this.R = new Arm(m, 1);
    this.L.root = this.R.root = this.root;
    g.engine.cam.add(this.root);
    m.traverse(o => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = true;
        for (const x of [o.material].flat()) {
          if (/hand|skin/i.test(o.name)) x.color.setRGB(0.5, 0.47, 0.44);
        }
      }
    });
    // от куртки нужны только рукава: всё, что держится за плечи и корпус, вытягивалось бы перед камерой
    m.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const e = o.geometry,
        si = e.attributes.skinIndex,
        sw = e.attributes.skinWeight,
        ok = new Uint8Array(si.count);
      for (let i = 0; i < si.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++)
          if (/^(lowerarm|hand|thumb|index|middle|ring|pinky)/.test(o.skeleton.bones[si.getComponent(i, k)].name)) w += sw.getComponent(i, k);
        ok[i] = w > 0.35 ? 1 : 0;
      }
      const ix = e.index.array,
        keep = [];
      for (let i = 0; i < ix.length; i += 3) if (ok[ix[i]] && ok[ix[i + 1]] && ok[ix[i + 2]]) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      e.setIndex(keep);
    });
    this.torch = g.assets.get('flashlight', { d: 0.21, center: true, cast: false });
    this.tg = new T.Group();
    this.tg.add(this.torch);
    this.root.add(this.tg);
    this.item = new T.Group();
    this.root.add(this.item);
    this.pl = { ...POSE.downL };
    this.pr = { ...POSE.downR };
    this.curL = this.norm(POSE.downL);
    this.curR = this.norm(POSE.downR);
    this.act = null;
    this.hasTorch = true;
    this.sway = V(0, 0, 0);
    this.wantL = 'downL';
    this.wantR = 'downR';
    this.kick = 0;
    this.show = true;
  }
  norm(p) {
    return { p: V(...p.p), f: V(...p.f).normalize(), b: V(...p.b).normalize(), c: [...p.c], th: p.th };
  }
  mix(c, n, k, dt) {
    const t = 1 - Math.exp(-k * dt),
      q = this.norm(n);
    c.p.lerp(q.p, t);
    c.f.lerp(q.f, t).normalize();
    c.b.lerp(q.b, t).normalize();
    c.c = c.c.map((v, i) => lerp(v, q.c[i], t));
    c.th = lerp(c.th, q.th, t);
  }
  // короткое действие левой рукой: 'reach' (кнопка, дверь), 'grab' (взять)
  play(name, dur = 0.75, off = null) {
    this.act = { name, t: 0, dur, off };
  }
  update(dt, st) {
    this.root.visible = this.show && this.show2 !== false && !st.hideHands;
    if (!this.root.visible) return;
    const t = st.t,
      run = st.run,
      bob = st.bob;
    let L = this.wantL,
      R = this.wantR,
      kL = 9,
      kR = 8;
    if (st.mode === 'play') {
      L = st.speed > 0.4 && run > 0.5 ? 'walkL' : 'downL';
      R = this.hasTorch && st.torch ? (run > 0.5 ? 'torchRun' : 'torch') : 'downR';
    }
    if (this.act) {
      const a = this.act;
      a.t += dt;
      const u = a.t / a.dur;
      if (u >= 1) this.act = null;
      else {
        L = u < 0.42 ? 'reach' : u < 0.72 ? (a.name === 'grab' ? 'grab' : 'reach') : 'downL';
        kL = u < 0.42 ? 11 : 13;
      }
    }
    const ov = this.over || {};
    if (ov[L]) kL = 16;
    if (ov[R]) kR = 16;
    this.mix(this.curL, ov[L] || POSE[L], kL, dt);
    this.mix(this.curR, ov[R] || POSE[R], kR, dt);
    this.sway.x = damp(this.sway.x, clamp(st.dyaw * 0.9, -0.05, 0.05), 8, dt);
    this.sway.y = damp(this.sway.y, clamp(-st.dpitch * 0.9, -0.05, 0.05), 8, dt);
    this.kick = damp(this.kick, 0, 7, dt);
    const amp = 0.007 + 0.017 * run,
      bx = Math.sin(bob * Math.PI) * amp * st.move,
      by = -Math.abs(Math.cos(bob * Math.PI)) * amp * 0.9 * st.move + Math.sin(t * 1.5) * 0.0025,
      wallK = st.wall || 0,
      tr = st.fear * 0.0028;
    const jit = i => Math.sin(t * (21 + i * 5) + i * 9) * tr;
    const pR = this.curR.p.clone().add(V(this.sway.x + bx + jit(1), this.sway.y + by + jit(2) - wallK * 0.05, wallK * 0.14 + this.kick)),
      pL = this.curL.p.clone().add(V(this.sway.x + bx * 0.7 + jit(3), this.sway.y - by * 0.6 + jit(4), wallK * 0.05));
    const SL = V(-0.215, -0.3, 0.06),
      SR = V(0.215, -0.3, 0.06);
    if (this.curL.p.y > -0.12) SL.y += 0.02;
    this.root.updateMatrixWorld(true);
    this.L.solve(SL, pL, this.curL.f, this.curL.b, V(-0.6, -0.8, 0.25));
    this.R.solve(SR, pR, this.curR.f, this.curR.b, V(0.6, -0.8, 0.25));
    this.L.fingers(this.curL.c, this.curL.th);
    this.R.fingers(this.curR.c, this.curR.th);
    // фонарик лежит в кулаке поперёк ладони
    const palm = pR.clone().addScaledVector(this.curR.f, 0.088).addScaledVector(this.curR.b, -0.036);
    this.tg.position.copy(palm);
    const aim = V(-palm.x * 0.55, -palm.y * 0.35 + 0.02, -1).normalize();
    this.tg.quaternion.setFromUnitVectors(V(0, 0, -1), aim);
    this.tg.visible = this.hasTorch && this.curR.p.y > -0.55;
    this.tip = palm.clone().addScaledVector(aim, 0.115);
    // предмет в левой руке
    if (this.item.children.length) {
      this.item.position.copy(pL).addScaledVector(this.curL.f, 0.09).addScaledVector(this.curL.b, -0.04);
    }
  }
}
