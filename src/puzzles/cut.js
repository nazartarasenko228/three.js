// Разрезание модели плоскостями: дверца сейфа, половинки матрёшки, капот машины.
import * as T from 'three';

// Собирает геометрию группы в её собственных координатах, по материалам.
export function flatten(group) {
  group.updateWorldMatrix(true, true);
  const inv = group.matrixWorld.clone().invert(),
    out = [];
  group.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry,
      m = inv.clone().multiply(o.matrixWorld),
      nm = new T.Matrix3().getNormalMatrix(m),
      P = g.attributes.position,
      N = g.attributes.normal,
      U = g.attributes.uv,
      v = new T.Vector3(),
      n = new T.Vector3();
    const flip = m.determinant() < 0;
    const t = [];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      t.push([v.x, v.y, v.z, n.x, n.y, n.z, U ? U.getX(i) : 0, U ? U.getY(i) : 0]);
    }
    if (flip) for (let i = 0; i < t.length; i += 3) [t[i + 1], t[i + 2]] = [t[i + 2], t[i + 1]];
    out.push({ mat: o.material, tri: t });
  });
  return out;
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
// режет треугольники плоскостью n·p = d: [перед, зад]
function plane(tri, n, d) {
  const A = [],
    B = [];
  for (let i = 0; i < tri.length; i += 3) {
    const p = [tri[i], tri[i + 1], tri[i + 2]],
      s = p.map(v => v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - d);
    if (s.every(v => v >= 0)) {
      A.push(...p);
      continue;
    }
    if (s.every(v => v <= 0)) {
      B.push(...p);
      continue;
    }
    const a = [],
      b = [];
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      (s[k] >= 0 ? a : b).push(p[k]);
      if (s[k] >= 0 !== s[j] >= 0) {
        const x = mix(p[k], p[j], s[k] / (s[k] - s[j]));
        a.push(x);
        b.push(x);
      }
    }
    for (const [q, o] of [
      [a, A],
      [b, B],
    ])
      for (let k = 1; k + 1 < q.length; k++) o.push(q[0], q[k], q[k + 1]);
  }
  return [A, B];
}
function mesh(parts) {
  const G = new T.Group();
  for (const { mat, tri } of parts) {
    if (!tri.length) continue;
    const g = new T.BufferGeometry();
    const c = (o, n) => {
      const a = new Float32Array(tri.length * n);
      tri.forEach((v, i) => {
        for (let k = 0; k < n; k++) a[i * n + k] = v[o + k];
      });
      return new T.BufferAttribute(a, n);
    };
    g.setAttribute('position', c(0, 3));
    g.setAttribute('normal', c(3, 3));
    g.setAttribute('uv', c(6, 2));
    const m = new T.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    m.layers.enable(2);
    G.add(m);
  }
  return G;
}
// planes: список [n, d]; возвращает { inside, outside }
export function cut(group, planes) {
  const inn = [],
    out = [];
  for (const { mat, tri } of flatten(group)) {
    let cur = tri;
    const rest = [];
    for (const [n, d] of planes) {
      const [a, b] = plane(cur, n, d);
      cur = a;
      rest.push(...b);
    }
    inn.push({ mat, tri: cur });
    out.push({ mat, tri: rest });
  }
  return { inside: mesh(inn), outside: mesh(out) };
}
export const boxPlanes = (x0, y0, z0, x1, y1, z1) => [
  [[1, 0, 0], x0],
  [[-1, 0, 0], -x1],
  [[0, 1, 0], y0],
  [[0, -1, 0], -y1],
  [[0, 0, 1], z0],
  [[0, 0, -1], -z1],
];
