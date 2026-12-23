// Прогрев перед стартом: видеокарта заранее получает все текстуры и собирает все шейдеры.
// Без него каждая новая комната или предмет останавливали бы игру на долю секунды.
import * as T from 'three';
import { U } from './materials.js';

// Движок держит один материал на все карты теней и собирает его варианты в том порядке, в каком встретились предметы.
// Здесь перебираются все сочетания, иначе недостающее собралось бы при первой встрече с Существом.
function shadowKinds(sc) {
  const G = new T.Group(),
    map = new T.DataTexture(new Uint8Array(4), 1, 1),
    geo = new T.PlaneGeometry(0.01, 0.01);
  let sk;
  sc.traverse(o => (sk ||= o.isSkinnedMesh ? o : null));
  for (const side of [T.FrontSide, T.BackSide, T.DoubleSide])
    for (const m of [null, map]) {
      const mat = new T.MeshBasicMaterial({ side, map: m }),
        a = new T.SkinnedMesh(sk.geometry, mat);
      a.bind(sk.skeleton, sk.bindMatrix);
      for (const o of [
        new T.Mesh(geo, mat),
        a,
        new T.InstancedMesh(geo, mat, 1),
        new T.Mesh(geo, mat),
        new T.InstancedMesh(geo, mat, 1),
        a.clone(),
      ]) {
        o.castShadow = true;
        G.add(o);
      }
    }
  return G;
}
const pause = () => new Promise(r => setTimeout(r));
// held — вещи, которые появятся в руках позже
export async function warm(e, held, onP = () => {}) {
  const r = e.r,
    sc = e.scene,
    tex = new Set(),
    box = new T.Group(),
    see = v => {
      if (v?.isTexture && !v.isRenderTargetTexture && !v.isDepthTexture) tex.add(v);
    };
  box.add(...held);
  e.cam.add(box);
  const kinds = shadowKinds(sc);
  sc.add(kinds);
  sc.traverse(o => {
    if (o.isMesh)
      for (const m of [o.material, o.customDepthMaterial].flat())
        if (m) {
          for (const k in m) see(m[k]);
          for (const u of [m.uniforms, m.userData.opts?.extra]) for (const k in u || {}) see(u[k].value);
        }
  });
  for (const k in U) see(U[k].value);
  let t = performance.now(),
    i = 0;
  const breathe = async p => {
    if (performance.now() - t < 24) return;
    onP(p);
    await pause();
    t = performance.now();
  };
  for (const x of tex) {
    r.initTexture(x);
    await breathe((0.35 * i++) / tex.size);
  }
  e.build();
  // шейдеры: браузер собирает их параллельно, пока крутится экран загрузки
  r.setRenderTarget(e.rt.main);
  const jobs = [r.compileAsync(sc, e.cam), r.compileAsync(e.over, e.cam)];
  const qs = new T.Scene();
  for (const k in e.u) qs.add(new T.Mesh(e.quad.geometry, e.u[k]));
  r.setRenderTarget(e.rt.comp);
  jobs.push(r.compileAsync(qs, e.quadCam));
  r.setRenderTarget(null);
  let done = false,
    p = 0.35;
  Promise.all(jobs)
    .catch(x => console.warn('прогрев шейдеров', x))
    .then(() => (done = true));
  for (const t0 = performance.now(); !done && performance.now() - t0 < 60000;) {
    onP((p += (0.7 - p) * 0.04));
    await new Promise(r => setTimeout(r, 50));
  }
  // один настоящий проход по всему миру: геометрия и карты теней. От каждой сетки рисуется один треугольник,
  // этого хватает, чтобы всё попало в видеопамять
  const rt = new T.WebGLRenderTarget(64, 64, { type: T.HalfFloatType }),
    kids = [...sc.children],
    was = new Map(),
    range = new Map(),
    lights = [];
  sc.traverse(o => {
    was.set(o, [o.visible, o.frustumCulled]);
    if (o.isLight) return o.castShadow && lights.push(o);
    o.frustumCulled = false;
    const g = o.geometry;
    if (g && !range.has(g)) {
      range.set(g, { ...g.drawRange });
      g.setDrawRange(0, 3);
    }
    if (o.isInstancedMesh) {
      was.get(o).push(o.count);
      o.count = Math.min(1, o.count);
    }
  });
  const mask = e.cam.layers.mask,
    inCam = o => {
      for (; o; o = o.parent) if (o === e.cam) return true;
      return false;
    };
  e.cam.layers.enableAll();
  sc.updateMatrixWorld(true);
  const world = kids.filter(o => !o.isLight && o !== e.cam && !lights.some(l => l.target === o)),
    batch = 24;
  for (const o of was.keys()) if (!o.isLight) o.visible = !world.includes(o) || inCam(o);
  t = 0;
  for (let i = 0; i < world.length; i += batch) {
    const part = world.slice(i, i + batch);
    for (const o of part) o.visible = true;
    for (const l of lights) l.shadow.needsUpdate = true;
    r.setRenderTarget(rt);
    r.clear();
    r.render(sc, e.cam);
    for (const o of part) o.visible = false;
    await breathe(0.7 + (0.3 * i) / world.length);
  }
  for (const [o, [v, f, n]] of was) {
    o.visible = v;
    o.frustumCulled = f;
    if (n !== undefined) o.count = n;
  }
  e.cam.remove(box);
  sc.remove(kinds);
  kinds.traverse(o => o.isInstancedMesh && o.dispose());
  box.clear();
  for (const [g, d] of range) g.setDrawRange(d.start, d.count);
  e.cam.layers.mask = mask;
  r.setRenderTarget(null);
  rt.dispose();
  for (const l of lights) l.shadow.needsUpdate = true;
  onP(1);
}
