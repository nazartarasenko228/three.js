// Тело Андрея, каким он сам его видит: куртка, брюки и сапоги под камерой. Ноги шагают в такт звуку шагов,
// ступни ложатся на пол и ступени, в приседе колени сгибаются. Руки рисует hands.js, плечи для них берутся отсюда.
import * as T from 'three';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/util.js';
import { makeAndrei } from '../ai/actor.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  UP = V(0, 1, 0);
const at = b => V().setFromMatrixPosition(b.matrixWorld);
// поворот кости в мире: направление from должно стать направлением to
function swing(b, from, to) {
  const q = new T.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()).multiply(b.getWorldQuaternion(new T.Quaternion()));
  b.quaternion.copy(b.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(q));
  b.updateMatrixWorld(true);
}
export class Body {
  constructor(g) {
    this.g = g;
    const a = (this.a = makeAndrei(g, true));
    g.engine.cam.layers.enable(4); // отражения и чужие камеры этот слой не видят
    a.mix.stopAllAction();
    this.act = ['stand', 'walk', 'run'].map(n => {
      const c = a.clips[n];
      c.enabled = true;
      c.setLoop(T.LoopRepeat, Infinity);
      c.play();
      return c;
    });
    this.legs = ['_l', '_r'].map((s, i) => ({
      s: i ? 1 : -1,
      th: a.bone('thigh' + s),
      ca: a.bone('calf' + s),
      ft: a.bone('foot' + s),
      arm: a.bone('upperarm' + s),
      dy: 0,
    }));
    this.spine = a.bone('spine_01');
    this.neck = a.bone('neck_01');
    this.yaw = 0;
    this.extra = 0;
    this.k = 0; // насколько опущен взгляд: 0 — тела не видно, 1 — смотрит под ноги
    this.root = a.root;
    this.on = false;
  }
  update(dt) {
    const g = this.g,
      P = g.player,
      ok = (P.mode === 'play' || P.mode === 'ui') && !(g.focus?.k > 0.3) && !P.hidden;
    this.turnTo(dt, ok);
    this.k = ok ? smooth(0.3, 0.8, -P.pitch) : 0;
    this.on = this.root.visible = ok && P.pitch < -0.12;
    if (this.on) this.pose(dt);
  }
  // корпус идёт туда, куда шагает игрок, а стоя поворачивается за взглядом с задержкой
  turnTo(dt, ok) {
    const P = this.g.player,
      sp = P.speed || 0;
    if (!ok) {
      this.yaw = P.yaw;
      this.turn = false;
      return;
    }
    let want = P.yaw;
    const go = sp > 0.3 && P.mode === 'play';
    if (go) {
      const sn = Math.sin(P.yaw),
        cs = Math.cos(P.yaw),
        f = -sn * P.vel.x - cs * P.vel.z,
        s = cs * P.vel.x - sn * P.vel.z;
      this.rev = f < -0.25 * Math.hypot(f, s);
      const a = this.rev ? Math.atan2(-s, -f) : Math.atan2(s, Math.max(f, 0));
      want -= clamp(a, -0.6, 0.6);
      this.turn = false;
    } else {
      const d = Math.abs(wrapAngle(P.yaw - this.yaw));
      if (d > 0.8) this.turn = true;
      if (d < 0.06) this.turn = false;
    }
    const d = wrapAngle(want - this.yaw);
    if (go || this.turn) this.yaw += d * (1 - Math.exp(-(go ? 9 : 6) * dt));
    this.yaw = P.yaw - clamp(wrapAngle(P.yaw - this.yaw), -1.25, 1.25);
    // на месте переступает ногами
    if (this.turn && !go) this.extra += dt * 2.6;
    else this.extra = damp(this.extra, Math.round(this.extra / 2) * 2, 6, dt);
    this.step = damp(this.step || 0, go ? clamp(sp / 1.5) : this.turn ? 0.45 : 0, 9, dt);
  }
  pose(dt) {
    const g = this.g,
      P = g.player,
      a = this.a,
      c = P.crouch,
      m = this.step,
      r = clamp(P.run),
      ph = (((P.bob + this.extra) / 2) % 1) * (this.rev ? -1 : 1);
    this.act.forEach((x, i) => {
      const d = x.getClip().duration;
      x.time = i ? ((ph + 1) % 1) * d : g.time % d;
      x.setEffectiveWeight(i === 0 ? 1 - m : i === 1 ? m * (1 - r) : m * r);
    });
    a.mix.update(0);
    const fw = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)),
      rt = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.fw = fw;
    this.rt = rt;
    const y = P.sy ?? P.pos.y;
    a.place(P.pos.x, y - 0.5 * c, P.pos.z, this.yaw + Math.PI);
    this.root.updateMatrixWorld(true);
    if (c > 0.01) {
      const q = new T.Quaternion().setFromAxisAngle(rt, -0.42 * c);
      swing(this.spine, UP.clone(), UP.clone().applyQuaternion(q));
    }
    // глаза впереди шеи, а при взгляде вниз голова уходит ещё дальше: ворот никогда не попадает в кадр
    const n = at(this.neck).sub(P.pos),
      o = this.root.position;
    o.addScaledVector(fw, -n.dot(fw) - 0.17 - 0.09 * this.k).addScaledVector(rt, -n.dot(rt) * 0.8);
    this.root.updateMatrixWorld(true);
    for (const l of this.legs) this.leg(l, fw, rt, y, m, c, dt);
  }
  leg(l, fw, rt, y, m, c, dt) {
    const H = at(l.th),
      K = at(l.ca),
      F = at(l.ft),
      q = l.ft.getWorldQuaternion(new T.Quaternion()),
      L1 = H.distanceTo(K),
      L2 = K.distanceTo(F);
    const P = this.g.player;
    // куда поставить ступню: на ходу — как в шаге, стоя — рядом с другой
    const t = F.clone();
    t.y += 0.5 * c; // таз опущен, а ступни остаются на полу
    t.addScaledVector(fw, 0.12 * c * m);
    const rest = V(P.pos.x, 0, P.pos.z)
      .addScaledVector(rt, l.s * 0.13)
      .addScaledVector(fw, (l.s < 0 ? -0.05 : -0.14) + 0.1 * c);
    rest.y = y + 0.1;
    t.lerp(rest, 1 - m);
    const fl = this.g.phys.floorAt(t.x + fw.x * 0.08, t.z + fw.z * 0.08, y + 0.05, 0.35).y - y;
    l.dy = damp(l.dy, clamp(fl, -0.4, 0.34), 18, dt);
    t.y += l.dy;
    const d = t.clone().sub(H),
      L = clamp(d.length(), Math.abs(L1 - L2) + 0.03, (L1 + L2) * 0.998);
    d.normalize();
    const pole = fw.clone().addScaledVector(rt, l.s * (0.12 + 0.25 * c));
    pole.addScaledVector(d, -pole.dot(d)).normalize();
    const A = Math.acos(clamp((L1 * L1 + L * L - L2 * L2) / (2 * L1 * L), -1, 1)),
      E = H.clone()
        .addScaledVector(d, Math.cos(A) * L1)
        .addScaledVector(pole, Math.sin(A) * L1),
      G = H.clone().addScaledVector(d, L);
    swing(l.th, K.sub(H), E.clone().sub(H));
    swing(l.ca, at(l.ft).sub(at(l.ca)), G.sub(at(l.ca)));
    l.ft.quaternion.copy(l.ca.getWorldQuaternion(new T.Quaternion()).invert().multiply(q));
    l.ft.updateMatrixWorld(true);
  }
  // рука в системе камеры: плечо у тела; опущенная рука висит вдоль бока и качается в такт шагам
  arm(i) {
    const l = this.legs[i],
      P = this.g.player,
      c = P.cam,
      inv = (this.inv ||= new T.Matrix4()).copy(c.matrixWorld).invert(),
      s = l.s,
      r = clamp(P.run) * this.step,
      w = Math.cos((P.bob + this.extra) * Math.PI) * s * this.step,
      S = at(l.arm)
        .addScaledVector(this.rt, s * 0.015)
        .addScaledVector(this.fw, 0.01),
      dir = (x, y, z) => V().addScaledVector(this.rt, x).addScaledVector(UP, y).addScaledVector(this.fw, z).normalize().transformDirection(inv),
      p = S.clone()
        .addScaledVector(this.rt, s * (0.1 - 0.05 * r))
        .addScaledVector(UP, lerp(-0.45, -0.25, r) + 0.03 * Math.abs(w))
        .addScaledVector(this.fw, 0.06 + 0.2 * r + w * lerp(0.13, 0.19, r) + 0.16 * P.crouch);
    return {
      s: S.applyMatrix4(inv),
      p: p.applyMatrix4(inv),
      f: dir(-s * 0.12, lerp(-1, -0.1, r), 0.22 + r + w * 0.25),
      b: dir(s, 0.05, 0.12),
      e: dir(s * 0.25, -0.2, -1),
    };
  }
}
