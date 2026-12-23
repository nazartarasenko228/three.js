// Склейка мелких деталей: сетки одного предмета с общим материалом становятся одной, видеокарта рисует их за один вызов.
import * as T from 'three';

const plainMesh = o =>
  o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !Array.isArray(o.material) && !o.children.length && o.visible && !o.customDepthMaterial;
const shape = g => {
  if (g.isInstancedBufferGeometry || g.morphAttributes.position) return null;
  if (g.drawRange.start || g.drawRange.count !== Infinity) return null;
  const n = Object.keys(g.attributes)
    .filter(k => k !== 'tangent')
    .sort();
  return n.includes('position') && n.includes('normal') ? n : null;
};
const lay = o => o.layers.mask;

// keep — сетки, которые живут своей жизнью (двигаются или меняют вид) и в склейку не идут
export function fuse(root, keep = []) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(),
    sets = new Map(),
    walk = o => {
      if (o !== root && (keep.includes(o) || !o.visible)) return;
      if (plainMesh(o)) {
        const n = shape(o.geometry);
        if (n) {
          const k = [o.material.uuid, n, o.castShadow, o.receiveShadow, lay(o), o.renderOrder].join();
          (sets.get(k) || sets.set(k, []).get(k)).push(o);
        }
      }
      for (const c of o.children) walk(c);
    };
  walk(root);
  let cut = 0;
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const names = shape(list[0].geometry),
      sizes = Object.fromEntries(names.map(n => [n, list[0].geometry.attributes[n].itemSize])),
      nv = list.reduce((s, o) => s + o.geometry.attributes.position.count, 0),
      ni = list.reduce((s, o) => s + (o.geometry.index?.count ?? o.geometry.attributes.position.count), 0),
      out = Object.fromEntries(names.map(n => [n, new Float32Array(nv * sizes[n])])),
      idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni),
      m = new T.Matrix4(),
      nm = new T.Matrix3(),
      v = new T.Vector3();
    let v0 = 0,
      i0 = 0;
    for (const o of list) {
      const g = o.geometry,
        c = g.attributes.position.count;
      m.multiplyMatrices(inv, o.matrixWorld);
      nm.getNormalMatrix(m);
      for (const n of names) {
        const a = g.attributes[n],
          z = sizes[n],
          t = out[n];
        for (let i = 0; i < c; i++) {
          if (n === 'position')
            v.fromBufferAttribute(a, i)
              .applyMatrix4(m)
              .toArray(t, (v0 + i) * 3);
          else if (n === 'normal')
            v.fromBufferAttribute(a, i)
              .applyMatrix3(nm)
              .normalize()
              .toArray(t, (v0 + i) * 3);
          else for (let k = 0; k < z; k++) t[(v0 + i) * z + k] = a.getComponent(i, k);
        }
      }
      const q = g.index,
        q0 = i0,
        qn = q ? q.count : c;
      for (let i = 0; i < qn; i++) idx[i0++] = v0 + (q ? q.getX(i) : i);
      // зеркально отражённая деталь выворачивает треугольники
      if (m.determinant() < 0)
        for (let i = q0; i + 2 < q0 + qn; i += 3) {
          const x = idx[i];
          idx[i] = idx[i + 2];
          idx[i + 2] = x;
        }
      v0 += c;
    }
    const g = new T.BufferGeometry();
    for (const n of names) g.setAttribute(n, new T.BufferAttribute(out[n], sizes[n]));
    g.setIndex(new T.BufferAttribute(idx, 1));
    const a = list[0],
      x = new T.Mesh(g, a.material);
    x.name = a.name;
    x.castShadow = a.castShadow;
    x.receiveShadow = a.receiveShadow;
    x.layers.mask = a.layers.mask;
    x.renderOrder = a.renderOrder;
    for (const o of list) o.removeFromParent();
    root.add(x);
    cut += list.length - 1;
  }
  return cut;
}
