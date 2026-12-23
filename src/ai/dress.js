// Переодевание: пальто с одного скелета пересаживается на другой. Обе фигуры ставятся в похожую позу,
// кости сопоставляются по имени, вершины переносятся через системы координат суставов в метрах.
import * as T from 'three';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  FWD = V(0, 0, 1);
const CHILD = {
  pelvis: 'spine_01',
  spine_01: 'spine_02',
  spine_02: 'spine_03',
  spine_03: 'neck_01',
  neck_01: 'head',
  clavicle: 'upperarm',
  upperarm: 'lowerarm',
  lowerarm: 'hand',
  hand: 'middle_01',
  thigh: 'calf',
  calf: 'foot',
  foot: 'ball',
};
const part = n => {
  const s = /_(l|r)$/.exec(n);
  return [s ? n.slice(0, -2) : n, s ? s[0] : ''];
};
// если у кости нет пары, берётся ближайшая старшая
function parent(n) {
  const [b, s] = part(n);
  if (b === 'head') return 'neck_01';
  if (b === 'ball' || b === 'ball_leaf') return 'foot' + s;
  return /^(thumb|index|middle|ring|pinky)/.test(b) ? 'hand' + s : 'pelvis';
}
function rig(actor) {
  let skeleton;
  actor.m.traverse(m => {
    if (!skeleton && m.isSkinnedMesh) skeleton = m.skeleton;
  });
  const strip = skeleton.bones.some(b => /^pelvis_\d+$/.test(b.name)),
    by = {};
  for (const b of skeleton.bones) {
    const n = (strip ? b.name.replace(/_\d+$/, '') : b.name).toLowerCase();
    by[n] ??= b;
    b.clean = n;
  }
  const at = n => V().setFromMatrixPosition(by[n].matrixWorld);
  const frame = n => {
    const [b, s] = part(n),
      c = CHILD[b],
      ch = c && (by[c + s] ? c + s : by[c] ? c : null);
    if (!by[n] || !ch) return null;
    const o = at(n),
      a = at(ch).sub(o),
      len = a.length();
    a.normalize();
    const f = FWD.clone().addScaledVector(a, -FWD.dot(a)).normalize();
    return { o, a, f, s: V().crossVectors(a, f), len };
  };
  return { by, frame };
}
function pose(actor, clip, t) {
  const vis = actor.root.visible;
  actor.show(true);
  actor.play(clip, 0);
  actor.mix.setTime(t);
  actor.place(0, 0, 0, 0);
  actor.root.updateMatrixWorld(true);
  return () => actor.show(vis);
}

// girth — обхват, long — длина подола, front — запас спереди по костям (м); возвращает новые меши на скелете dst
// убирает части тела и одежды, закрытые пальто: ниже ворота остаются только кисти, голени и ступни
export function strip(actor, pick, y0, clip) {
  const undo = pose(actor, clip, 0),
    v = V();
  actor.m.traverse(m => {
    if (!m.isSkinnedMesh || !pick.test(m.name)) return;
    m.updateMatrixWorld(true);
    m.skeleton.update();
    const g = (m.geometry = m.geometry.clone()),
      n = g.attributes.position.count,
      hide = new Uint8Array(n),
      si = g.attributes.skinIndex,
      sw = g.attributes.skinWeight;
    for (let i = 0; i < n; i++) {
      let b = 0,
        w = 0;
      for (let k = 0; k < 4; k++)
        if (sw.getComponent(i, k) > w) {
          w = sw.getComponent(i, k);
          b = si.getComponent(i, k);
        }
      const name = m.skeleton.bones[b].name;
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld);
      hide[i] = v.y < y0 && !/hand|thumb|index|middle|ring|pinky|calf|foot|ball/.test(name) ? 1 : 0;
    }
    const ix = g.index.array,
      keep = [];
    for (let i = 0; i < ix.length; i += 3) if (!(hide[ix[i]] && hide[ix[i + 1]] && hide[ix[i + 2]])) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    g.setIndex(keep);
  });
  undo();
}
export function wear(src, dst, pick, { girth = 0.9, long = 1, front = {}, uv = 1, clipS, clipD, tS = 0, tD = 0 }) {
  const undoS = pose(src, clipS, tS),
    undoD = pose(dst, clipD, tD),
    A = rig(src),
    B = rig(dst),
    bones = Object.values(B.by),
    index = new Map(bones.map((b, i) => [b, i]));
  const skeleton = new T.Skeleton(
    bones,
    bones.map(b => b.matrixWorld.clone().invert())
  );
  const cache = {},
    pair = n =>
      (cache[n] ??= (() => {
        const a = A.frame(n),
          b = B.frame(n);
        return a && b ? { a, b, k: b.len / a.len, i: index.get(B.by[n]) } : 0;
      })());
  const fit = (n, f) => f * girth + (f > 0 ? front[n] || 0 : 0) * Math.min(1, f / 0.08);
  const out = [],
    v = V(),
    q = V(),
    sum = V(),
    list = [];
  src.m.traverse(m => {
    if (m.isSkinnedMesh && pick.test(m.name)) list.push(m);
  });
  for (const m of list) {
    m.updateMatrixWorld(true);
    m.skeleton.update();
    const g = new T.BufferGeometry(),
      old = m.geometry,
      n = old.attributes.position.count,
      pos = new Float32Array(n * 3),
      si = new Uint16Array(n * 4),
      sw = new Float32Array(n * 4),
      oi = old.attributes.skinIndex,
      ow = old.attributes.skinWeight;
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld);
      sum.set(0, 0, 0);
      let W = 0;
      for (let k = 0; k < 4; k++) {
        const w = ow.getComponent(i, k);
        if (w <= 0) continue;
        let name = m.skeleton.bones[oi.getComponent(i, k)].name.toLowerCase(),
          t = pair(name);
        for (let j = 0; !t && j < 3; j++) {
          name = parent(name);
          t = pair(name);
        }
        if (!t) continue;
        q.copy(v).sub(t.a.o);
        sum
          .addScaledVector(t.b.o, w)
          .addScaledVector(t.b.a, q.dot(t.a.a) * t.k * (/thigh|calf/.test(name) ? long : 1) * w)
          .addScaledVector(t.b.f, fit(name, q.dot(t.a.f)) * w)
          .addScaledVector(t.b.s, q.dot(t.a.s) * girth * w);
        si[i * 4 + k] = t.i;
        sw[i * 4 + k] = w;
        W += w;
      }
      sum.multiplyScalar(1 / (W || 1)).toArray(pos, i * 3);
      for (let k = 0; k < 4; k++) sw[i * 4 + k] /= W || 1;
    }
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const U = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      U[i * 2] = old.attributes.uv.getX(i) * uv;
      U[i * 2 + 1] = old.attributes.uv.getY(i) * uv;
    }
    g.setAttribute('uv', new T.BufferAttribute(U, 2));
    g.setAttribute('skinIndex', new T.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
    g.setIndex(old.index);
    g.computeVertexNormals();
    const c = new T.SkinnedMesh(g, m.material.clone());
    c.name = 'wear_' + m.name;
    c.frustumCulled = false;
    c.castShadow = c.receiveShadow = true;
    c.layers.enable(2);
    dst.m.add(c);
    c.updateMatrixWorld(true);
    c.bind(skeleton, new T.Matrix4());
    out.push(c);
  }
  undoS();
  undoD();
  return out;
}
