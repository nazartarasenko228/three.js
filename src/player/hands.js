// Руки Андрея: скелет с обратной кинематикой, позы пальцев, фонарик и анимации взаимодействия.
import * as T from 'three';
import { damp, clamp, lerp, smooth } from '../core/util.js';
import { U } from '../core/materials.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const basis = (x, y) => {
  const z = x.clone().cross(y).normalize(),
    yy = z.clone().cross(x).normalize();
  return new T.Matrix4().makeBasis(x.clone().normalize(), yy, z);
};
// позы: рука в системе камеры — p: кисть, f: куда смотрят пальцы, b: тыльная сторона, c: сгиб пальцев, th: большой палец, op: он же под ладонь,
// s: плечо, e: куда смотрит локоть (у левой руки x зеркально)
const LOW = { s: [0.215, -0.42, 0.06], e: [0.6, -0.8, 0.25] };
export const POSE = {
  torch: {
    p: [0.215, -0.15, -0.33],
    f: [0.05, -0.42, -0.9],
    b: [0.85, 0.5, -0.1],
    c: [0.95, 1.1, 1.15, 1.2],
    th: 0.7,
    op: 0.5,
    s: [0.34, -0.45, 0.05],
    e: [1, -0.3, 0],
  },
  torchRun: {
    p: [0.235, -0.17, -0.29],
    f: [0.0, -0.28, -0.96],
    b: [0.86, 0.48, -0.1],
    c: [0.95, 1.1, 1.15, 1.2],
    th: 0.7,
    op: 0.5,
    s: [0.34, -0.45, 0.05],
    e: [1, -0.3, 0],
  },
  downR: { p: [0.28, -0.62, -0.2], f: [-0.2, -0.2, -0.95], b: [0.4, 0.9, 0], c: [0.5, 0.5, 0.5, 0.5], th: 0.3 },
  downL: { p: [-0.3, -0.66, -0.18], f: [0.2, -0.2, -0.95], b: [-0.4, 0.9, 0], c: [0.5, 0.55, 0.6, 0.6], th: 0.3 },
  walkL: { p: [-0.29, -0.47, -0.3], f: [0.3, 0.1, -0.95], b: [-0.75, 0.62, 0], c: [0.55, 0.62, 0.68, 0.7], th: 0.4 },
  reach: {
    p: [-0.12, -0.15, -0.4],
    f: [0.2, 0.34, -0.92],
    b: [-0.3, 0.88, 0.36],
    c: [0.16, 0.22, 0.3, 0.38],
    th: 0.15,
    op: 0.15,
    s: [0.24, -0.42, 0.02],
  },
  grab: {
    p: [-0.1, -0.16, -0.43],
    f: [0.18, 0.22, -0.96],
    b: [-0.5, 0.82, 0.26],
    c: [0.75, 0.85, 0.95, 1.0],
    th: 0.6,
    op: 0.6,
    s: [0.24, -0.42, 0.02],
  },
  hold: { p: [-0.17, -0.2, -0.34], f: [0.45, 0.45, -0.75], b: [-0.75, 0.15, -0.6], c: [0.75, 0.8, 0.85, 0.9], th: 0.5 },
  face: { p: [-0.13, -0.06, -0.26], f: [0.55, 0.8, -0.25], b: [-0.15, 0.2, -0.95], c: [0.25, 0.3, 0.35, 0.4], th: 0.2 },
  wheelL: { p: [-0.19, -0.27, -0.44], f: [0.28, 0.62, -0.72], b: [-0.62, 0.55, 0.5], c: [1.1, 1.1, 1.15, 1.15], th: 0.7 },
  wheelR: { p: [0.17, -0.27, -0.44], f: [-0.28, 0.62, -0.72], b: [0.62, 0.55, 0.5], c: [1.1, 1.1, 1.15, 1.15], th: 0.7 },
  // письмо: пальцы за листом, большой палец спереди; it — середина листа относительно запястья
  letterL: {
    p: [-0.235, -0.22, -0.36],
    f: [0.8, 0.3, -0.37],
    b: [-0.21, -0.48, -0.85],
    c: [0.02, 0.02, 0.03, 0.05],
    th: 0.42,
    op: 0.25,
    it: [0.134, 0.08, -0.02],
  },
};
// фонарик в кулаке: смещение от запястья вдоль ладони и от неё, наклон рукоятки к пальцам
export const GRIP = { f: 0.082, b: -0.034, tilt: 0.9, slide: 0.02 };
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
      q = b => b.getWorldQuaternion(new T.Quaternion()),
      dir = (a, b) => w(b).sub(w(a)).normalize();
    this.L1 = w(this.up).distanceTo(w(this.lo));
    this.L2 = w(this.lo).distanceTo(w(this.hand));
    this.rUp = q(this.up);
    this.rLo = q(this.lo);
    this.rHand = q(this.hand);
    // оси покоя берутся из самого скелета: f — вдоль ладони, side — к большому пальцу, back — тыльная сторона
    const f = dir(this.hand, this.fg[1][0]),
      side = dir(this.fg[3][0], this.fg[0][0]);
    side.addScaledVector(f, -side.dot(f)).normalize();
    const back = s > 0 ? f.clone().cross(side) : side.clone().cross(f);
    const u = dir(this.up, this.lo),
      l = dir(this.lo, this.hand),
      reach = dir(this.up, this.hand),
      pole = w(this.lo).sub(w(this.up));
    pole.addScaledVector(reach, -pole.dot(reach)).normalize();
    this.iUp = basis(u, pole.clone().negate()).invert();
    this.iLo = basis(l, back).invert();
    this.iHand = basis(f, back).invert();
    this.palm = { f, side, back };
    this.rest = new Map();
    for (const b of [...this.fg.flat(), ...this.tb]) this.rest.set(b, { r: b.quaternion.clone(), P: q(b.parent) });
    this.curl = back.clone().cross(f); // вокруг этой оси палец сгибается к ладони
    // насколько каждый палец отведён в сторону: в кулаке пальцы сходятся
    this.splay = this.fg.map(b => {
      const d = dir(b[0], b[1]);
      d.addScaledVector(back, -d.dot(back)).normalize();
      return Math.atan2(d.clone().cross(f).dot(back), d.dot(f));
    });
    const to = side.clone().multiplyScalar(-0.8).addScaledVector(back, -0.5);
    this.thumb = [
      dir(this.tb[0], this.tb[1]).cross(to).normalize(),
      dir(this.tb[1], this.tb[2]).cross(to).normalize(),
      dir(this.tb[1], this.tb[2]).cross(to).normalize(),
    ];
    this.oppose = back.clone().cross(side).normalize();
  }
  // S, t — плечо и кисть в системе корня рук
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
    const setQ = (bone, dir, ref, inv, rest, parentQ) => {
      const wq = new T.Quaternion().setFromRotationMatrix(basis(dir, ref).multiply(inv)).multiply(rest);
      bone.quaternion.copy(parentQ.clone().invert().multiply(wq));
      return wq;
    };
    const toRoot = new T.Matrix4().copy(this.root.matrixWorld).invert().multiply(this.up.parent.matrixWorld),
      parQ = new T.Quaternion();
    toRoot.decompose(V(), parQ, V());
    this.up.position.copy(S).applyMatrix4(toRoot.invert());
    // предплечье крутится вместе с кистью, поэтому запястье и рукав не перекручиваются
    const wu = setQ(this.up, E.clone().sub(S).normalize(), pp.clone().negate(), this.iUp, this.rUp, parQ),
      wl = setQ(this.lo, t.clone().sub(E).normalize(), b, this.iLo, this.rLo, wu);
    setQ(this.hand, f, b, this.iHand, this.rHand, wl);
  }
  turn(b, ...rot) {
    const { r, P } = this.rest.get(b),
      q = P.clone().invert();
    for (const [axis, a] of rot) q.multiply(new T.Quaternion().setFromAxisAngle(axis, a));
    b.quaternion.copy(q.multiply(P).multiply(r));
  }
  // c — сгиб четырёх пальцев, th — сгиб большого, op — насколько он уведён под ладонь
  fingers(c, th, op) {
    this.fg.forEach((f, i) => {
      const close = clamp(c[i] * 1.2) * this.splay[i];
      this.turn(f[0], [this.curl, c[i] * 0.85], [this.palm.back, close]);
      this.turn(f[1], [this.curl, c[i] * 1.15]);
      this.turn(f[2], [this.curl, c[i] * 0.75]);
    });
    this.turn(this.tb[0], [this.oppose, op], [this.thumb[0], th * 0.35]);
    this.turn(this.tb[1], [this.thumb[1], th * 0.6]);
    this.turn(this.tb[2], [this.thumb[2], th * 0.8]);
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
      }
    });
    this.torch = g.assets.get('flashlight', { d: 0.21, center: true, cast: false, own: true, patch: { hand: 1 } });
    this.tg = new T.Group();
    this.tg.add(this.torch);
    this.root.add(this.tg);
    this.item = new T.Group();
    this.root.add(this.item);
    this.pl = { ...POSE.downL };
    this.pr = { ...POSE.downR };
    this.curL = this.norm(POSE.downL, -1);
    this.curR = this.norm(POSE.downR);
    this.act = null;
    this.hasTorch = true;
    this.sway = V(0, 0, 0);
    this.wantL = 'downL';
    this.wantR = 'downR';
    this.hang = [1, 1]; // насколько рука опущена вдоль тела
    this.kick = 0;
    this.show = true;
  }
  norm(p, side = 1) {
    const m = a => V(a[0] * side, a[1], a[2]);
    return {
      p: V(...p.p),
      f: V(...p.f).normalize(),
      b: V(...p.b).normalize(),
      c: [...p.c],
      th: p.th,
      op: p.op ?? 0.3,
      s: m(p.s || LOW.s),
      e: m(p.e || LOW.e).normalize(),
    };
  }
  mix(c, n, k, dt, side) {
    const t = 1 - Math.exp(-k * dt),
      q = this.norm(n, side);
    c.s.lerp(q.s, t);
    c.e.lerp(q.e, t).normalize();
    c.p.lerp(q.p, t);
    c.f.lerp(q.f, t).normalize();
    c.b.lerp(q.b, t).normalize();
    c.c = c.c.map((v, i) => lerp(v, q.c[i], t));
    c.th = lerp(c.th, q.th, t);
    c.op = lerp(c.op, q.op, t);
  }
  // рука крепится к плечу тела, когда игрок смотрит вниз; иначе всё как в позе перед камерой
  bind(cur, p, i, st) {
    const B = st.body,
      o = { s: cur.s, p, f: cur.f, b: cur.b, e: cur.e };
    if (!B?.on || st.mode !== 'play') return o;
    const h = B.arm(i),
      w = smooth(0, 1, this.hang[i]),
      k = Math.max(w, B.k);
    o.s = cur.s.clone().lerp(h.s, k);
    o.e = cur.e
      .clone()
      .lerp(h.e, Math.max(w, B.k * 0.5))
      .normalize();
    o.p = p.clone().lerp(h.p, w);
    o.f = cur.f.clone().lerp(h.f, w).normalize();
    o.b = cur.b.clone().lerp(h.b, w).normalize();
    return o;
  }
  // короткое действие левой рукой: 'reach' (кнопка, дверь), 'grab' (взять)
  play(name, dur = 0.75, off = null) {
    this.act = { name, t: 0, dur, off };
  }
  update(dt, st) {
    this.root.visible = this.show && this.show2 !== false && !st.hideHands;
    if (!this.root.visible) return;
    // пока игрок ходит сам, руки рисуются поверх мира и не проваливаются в стены; в сценах они держат руль и письма, там глубина настоящая
    // при взгляде вниз — тоже: рукава уходят под куртку
    U.uHand.value = st.mode === 'play' && !(st.body?.k > 0.5) ? 0.3 : 1;
    const t = st.t,
      run = st.run,
      bob = st.bob;
    let L = this.wantL,
      R = this.wantR,
      kL = 9,
      kR = 8;
    if (st.mode === 'play') {
      L = st.speed > 0.4 && run > 0.5 && !(st.body?.k > 0.3) ? 'walkL' : 'downL';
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
    this.hang[0] = damp(this.hang[0], L === 'downL' ? 1 : 0, L === 'downL' ? 7 : 12, dt);
    this.hang[1] = damp(this.hang[1], R === 'downR' ? 1 : 0, R === 'downR' ? 7 : 12, dt);
    const ov = this.over || {};
    if (ov[L]) kL = 16;
    if (ov[R]) kR = 16;
    this.mix(this.curL, ov[L] || POSE[L], kL, dt, -1);
    this.mix(this.curR, ov[R] || POSE[R], kR, dt, 1);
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
    this.root.updateMatrixWorld(true);
    const l = this.bind(this.curL, pL, 0, st),
      r = this.bind(this.curR, pR, 1, st),
      fist = this.hasTorch ? this.hang[1] : 0; // выключенный фонарик остаётся в опущенной руке
    this.L.solve(l.s, l.p, l.f, l.b, l.e);
    this.R.solve(r.s, r.p, r.f, r.b, r.e);
    this.L.fingers(this.curL.c, this.curL.th, this.curL.op);
    this.R.fingers(
      this.curR.c.map((c, i) => lerp(c, POSE.torch.c[i], fist)),
      lerp(this.curR.th, POSE.torch.th, fist),
      lerp(this.curR.op, POSE.torch.op, fist)
    );
    // фонарик зажат в кулаке и поворачивается вместе с кистью
    const f = r.f,
      b = r.b.clone().addScaledVector(f, -r.b.dot(f)).normalize(),
      side = b.clone().cross(f),
      aim = side.multiplyScalar(Math.cos(GRIP.tilt)).addScaledVector(f, Math.sin(GRIP.tilt)).normalize();
    this.tg.position.copy(r.p).addScaledVector(f, GRIP.f).addScaledVector(b, GRIP.b).addScaledVector(aim, GRIP.slide);
    this.tg.quaternion.setFromUnitVectors(V(0, 0, -1), aim);
    this.tg.visible = this.hasTorch && (this.curR.p.y > -0.55 || !!st.body?.on);
    this.tip = this.tg.position.clone().addScaledVector(aim, 0.115);
    // предмет в левой руке
    if (this.item.children.length) {
      const it = (ov[L] || POSE[L]).it;
      if (it) this.item.position.copy(pL).add(V(...it));
      else this.item.position.copy(pL).addScaledVector(this.curL.f, 0.09).addScaledVector(this.curL.b, -0.04);
    }
  }
}
