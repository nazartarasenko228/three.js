// Загрузка моделей (GLB + meshopt + KTX2), текстур и подготовка материалов.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skelClone } from 'three/addons/utils/SkeletonUtils.js';
import { patch } from './materials.js';
import { fuse } from './fuse.js';
import { TOUCH } from './settings.js';
import { WEB, packed } from './packs.js';

const BASE = import.meta.env.BASE_URL,
  LIVE = /^(egor|lera|creature|arms)$/;
// телефону полный размер ни к чему: память видеочипа там быстро кончается
const fit = (t, max) => {
  if (!TOUCH || !t?.isCompressedTexture) return t;
  while (t.image.width > max && t.mipmaps.length > 3) {
    t.mipmaps.shift();
    t.image.width >>= 1;
    t.image.height >>= 1;
  }
  return t;
};
export class Assets {
  constructor(renderer) {
    this.ktx = new KTX2Loader().setTranscoderPath(BASE + 'basis/').detectSupport(renderer);
    this.ktx.setWorkerLimit(3);
    this.gl = new GLTFLoader().setKTX2Loader(this.ktx).setMeshoptDecoder(MeshoptDecoder);
    this.models = {};
    this.tex = {};
    this.total = 0;
    this.done = 0;
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  async ktx2(path) {
    if (!WEB) return this.ktx.loadAsync(BASE + path);
    const b = await packed(path);
    return new Promise((ok, no) => this.ktx.parse(b, ok, no));
  }
  async glb(path) {
    return WEB ? this.gl.parseAsync(await packed(path), '') : this.gl.loadAsync(BASE + path);
  }
  async track(p) {
    this.total++;
    try {
      return await p;
    } finally {
      this.done++;
      this.onProgress?.(this.done / this.total);
    }
  }
  texture(name) {
    return this.track(
      this.ktx2(`textures/${name}.ktx2`).then(t => {
        fit(t, 1024);
        t.wrapS = t.wrapT = T.RepeatWrapping;
        t.anisotropy = this.aniso;
        t.needsUpdate = true;
        t.name = name;
        return (this.tex[name] = t);
      })
    );
  }
  png(name) {
    return this.track(
      new T.TextureLoader().loadAsync(`${BASE}textures/${name}`).then(t => {
        t.wrapS = t.wrapT = T.RepeatWrapping;
        return (this.tex[name] = t);
      })
    );
  }
  model(name) {
    return this.track(
      this.glb(`models/${name}.glb`).then(g => {
        if (!LIVE.test(name)) this.still(g);
        g.scene.updateMatrixWorld(true);
        g.scene.traverse(o => {
          if (o.isMesh)
            for (const m of [o.material].flat())
              this.prep(
                m,
                name === 'arms'
                  ? { wet: 0.3, hand: 1 }
                  : { wet: 1, ...(/^(egor|lera|creature|flashlight)$/.test(name) ? {} : { det: [2, 0.32, 0.32, 0.14] }) },
                name
              );
        });
        if (!LIVE.test(name)) fuse(g.scene);
        this.models[name] = g;
        g.box = new T.Box3().setFromObject(g.scene);
        return g;
      })
    );
  }
  // предмету скелет не нужен: поза запекается в обычную геометрию, иначе копии остались бы в начале координат
  still(g) {
    g.scene.updateMatrixWorld(true);
    const list = [];
    g.scene.traverse(o => {
      if (o.isSkinnedMesh) list.push(o);
    });
    const v = new T.Vector3();
    for (const o of list) {
      const e = o.geometry.clone(),
        n = e.attributes.position.count,
        p = new Float32Array(n * 3);
      o.skeleton.update();
      for (let i = 0; i < n; i++) o.getVertexPosition(i, v).toArray(p, i * 3);
      e.setAttribute('position', new T.BufferAttribute(p, 3));
      e.deleteAttribute('skinIndex');
      e.deleteAttribute('skinWeight');
      e.boundingBox = e.boundingSphere = null;
      e.computeVertexNormals();
      const m = new T.Mesh(e, o.material);
      m.name = o.name;
      m.position.copy(o.position);
      m.quaternion.copy(o.quaternion);
      m.scale.copy(o.scale);
      o.parent.add(m);
      o.parent.remove(o);
    }
  }
  prep(m, opts, name) {
    if (m.userData.patched) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap'])
      if (m[k]) fit(m[k], k === 'map' || opts.hand ? 1024 : 512).anisotropy = this.aniso;
    m.metalness = Math.min(m.metalness, 0.65);
    m.envMap = null;
    if (m.transmission > 0) {
      // настоящее преломление заставляет движок рисовать весь мир дважды, даже ради линзы фонарика
      m.transmission = 0;
      if (name !== 'flashlight') {
        m.transparent = true;
        m.depthWrite = false;
        m.opacity = Math.min(m.opacity, 0.3);
        m.userData.glass = true;
      }
    }
    if (m.transparent && !m.userData.glass && !m.alphaTest && m.opacity >= 0.99 && !/Beard|Eyebrows|Eyelashes|Windows|Scene/i.test(m.name)) {
      m.transparent = false;
      m.depthWrite = true;
      if (m.map) m.alphaTest = 0.35;
    } // лишняя прозрачность ломает порядок отрисовки
    if (m.isMeshStandardMaterial) patch(m, opts);
  }
  // копия модели, приведённая к нужному размеру и поставленная основанием в ноль
  get(name, o = {}) {
    const g = this.models[name];
    if (!g) throw new Error('нет модели ' + name);
    const s = o.skinned ? skelClone(g.scene) : g.scene.clone(true);
    const w = new T.Group();
    w.add(s);
    const b = g.box,
      z = b.getSize(new T.Vector3());
    const k = o.h ? o.h / z.y : o.w ? o.w / z.x : o.d ? o.d / z.z : o.max ? o.max / Math.max(z.x, z.y, z.z) : o.scale || 1;
    s.scale.multiplyScalar(k);
    const c = b.getCenter(new T.Vector3());
    if (!o.raw) s.position.set(-c.x * k, (o.center ? -c.y : -b.min.y) * k, -c.z * k);
    else s.position.multiplyScalar(k);
    w.userData.size = z.multiplyScalar(k);
    w.name = name;
    const own = new Map(),
      mine = m => own.get(m) || own.set(m, this.own(m, o)).get(m);
    w.traverse(x => {
      if (x.isMesh) {
        x.castShadow = o.cast !== false && !x.material.userData?.glass;
        x.receiveShadow = true;
        if (o.own) x.material = Array.isArray(x.material) ? x.material.map(mine) : mine(x.material);
      }
    });
    w.updateMatrixWorld(true);
    // детали предмета друг относительно друга не двигаются, двигается весь предмет
    if (!o.skinned)
      s.traverse(x => {
        if (x !== s) x.matrixAutoUpdate = false;
      });
    return w;
  }
  own(m, o) {
    const c = m.clone();
    c.userData = { ...m.userData, patched: false };
    if (o.tint) c.color.multiply(new T.Color(o.tint));
    if (o.rough) c.roughness = o.rough;
    return patch(c, { ...(m.userData.opts || {}), ...(o.patch || {}) });
  }
}
