// Лес: инстансинг с тремя уровнями детализации, трава вокруг игрока, подлесок, коряги.
import * as T from 'three';
import { TREES } from './trees.js';
import { patch, depthMat, U } from '../core/materials.js';
import { AREA, freeForTree, groundMix, heightAt, inSight, pathDist, ROAD_Z } from './layout.js';
import { rng, clamp, smooth, fbm2 } from '../core/util.js';
import { q } from '../core/settings.js';

const CELL = [256, 512];
export class Forest {
  constructor(game) {
    this.g = game;
    const { scene, assets, terrain } = game;
    this.list = [];
    this.root = new T.Group();
    scene.add(this.root);
    this.last = new T.Vector3(1e9, 0, 0);
    this.yaw = 9;
    const r = rng(77),
      W = TREES.reduce((a, t) => a + t.w, 0);
    const pick = () => {
      let k = r() * W;
      for (let i = 0; i < TREES.length; i++) if ((k -= TREES[i].w) < 0) return i;
      return 0;
    };
    const put = (x, z, v, s) => {
      const d = TREES[v];
      if (d.col && inSight(x, z)) return;
      this.list.push({ v, x, y: terrain.y(x, z) - 0.05, z, s, r: r() * 6.283, sy: s * r.range(0.9, 1.15), ph: r(), d2: 0 });
      if (d.col) game.phys.addCircle(x, z, d.col * s + 0.06, -5, 30, 'tree');
    };
    const st = 3.3; // плотность леса
    for (let gz = AREA.z0 + 2; gz < AREA.z1 - 2; gz += st)
      for (let gx = AREA.x0 + 2; gx < AREA.x1 - 2; gx += st) {
        const x = gx + r.range(0.1, 0.9) * st,
          z = gz + r.range(0.1, 0.9) * st,
          dn = fbm2(x * 0.05 + 3, z * 0.05 + 8, 2);
        if (r() > 0.62 + (dn - 0.5) * 0.9) continue;
        let v = pick();
        const small = !TREES[v].col;
        if (!freeForTree(x, z, small ? 0.25 : 0.9)) continue;
        put(x, z, v, small ? r.range(0.6, 1.25) : r.range(0.78, 1.16));
      }
    // опушка: деревья вдоль троп стоят стеной, чтобы дорогу было видно
    for (const e of [
      [-7.5, 7.8, 1],
      [9.4, 8.6, 0],
      [12.4, -2.5, 3],
      [-9.8, -7.2, 2],
      [4, -9.8, 0],
      [-4.4, -10.6, 1],
      [10.4, -7.5, 5],
    ])
      put(e[0], e[1], e[2], 1);
    // дорога из вступления: полоса леса к западу
    for (let x = -470; x < AREA.x0; x += 2.9)
      for (const sd of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const z = ROAD_Z + sd * (7.6 + k * 4.2 + r() * 3),
            v = r() < 0.75 ? r.pick([0, 1, 1, 2]) : pick();
          if (r() < 0.78)
            this.list.push({
              v,
              x: x + r() * 2.5,
              y: heightAt(x, z) - 0.05,
              z,
              s: r.range(0.75, 1.1),
              r: r() * 6.283,
              sy: 1,
              ph: r(),
              d2: 0,
              strip: 1,
            });
        }
    this.geo = TREES.map(t => [t.f(0), t.f(1)]);
    const cnt = TREES.map((_, v) => this.list.filter(t => t.v === v).length);
    this.mesh = [];
    const bm = {},
      lm = {},
      bd = depthMat({ wind: 'tree' });
    for (const n of ['bark_spruce', 'bark_pine', 'bark_birch']) {
      bm[n] = patch(new T.MeshStandardMaterial({ map: assets.tex[n + '_c'], normalMap: assets.tex[n + '_n'], vertexColors: true }), {
        packed: 1,
        wind: 'tree',
        vao: 1,
        points: 3,
        zonePush: '0.',
      });
      bm[n].normalScale.set(1.4, 1.4);
    }
    for (const n of ['leaf_spruce', 'leaf_birch', 'leaf_oak']) {
      const t = assets.tex[n];
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
      lm[n] = patch(new T.MeshStandardMaterial({ map: t, side: T.DoubleSide, vertexColors: true, roughness: 0.72 }), {
        leaf: 1,
        wind: 'tree',
        instTint: 1,
        points: 2,
        wet: 0.7,
        refl: 0.5,
        zonePush: '0.',
      });
      lm[n].userData.depth = depthMat({ wind: 'tree', near: 1 }, t);
    }
    this.leafMats = lm;
    TREES.forEach((t, v) => {
      this.mesh[v] = [0, 1].map(l => {
        const cap = Math.min(cnt[v], l ? 420 : 130),
          out = [];
        for (const [k, m, d] of [
          ['bark', bm[t.bark], bd],
          ['leaf', t.leaf && lm[t.leaf], t.leaf && lm[t.leaf].userData.depth],
        ]) {
          const g = this.geo[v][l][k];
          if (!g) continue;
          const im = new T.InstancedMesh(g, m, cap);
          im.count = 0;
          im.frustumCulled = false;
          im.castShadow = true;
          im.receiveShadow = true;
          im.customDepthMaterial = d;
          im.layers.enable(l ? 2 : 0);
          if (!l) im.layers.enable(2);
          im.instanceMatrix.setUsage(T.DynamicDrawUsage);
          this.root.add(im);
          out.push(im);
        }
        out.cap = cap;
        return out;
      });
    });
    this.under(assets, terrain);
    this.grass();
  }
  // снимки деревьев для дальнего плана
  bakeImpostors(renderer) {
    const n = TREES.length,
      rt = new T.WebGLRenderTarget(CELL[0] * n, CELL[1], {
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
        magFilter: T.LinearFilter,
        anisotropy: 4,
      });
    const sc = new T.Scene(),
      cam = new T.OrthographicCamera(-1, 1, 1, 0, 0.1, 100);
    cam.position.z = 50;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x141a14, 0);
    renderer.clear();
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    TREES.forEach((t, v) => {
      sc.clear();
      for (const [k, tx] of [
        ['bark', t.bark + '_c'],
        ['leaf', t.leaf],
      ]) {
        const g = this.geo[v][0][k];
        if (!g) continue;
        const m = new T.MeshBasicMaterial({ map: this.g.assets.tex[tx], side: T.DoubleSide, vertexColors: true, alphaTest: k === 'leaf' ? 0.45 : 0 });
        m.onBeforeCompile = s => {
          s.fragmentShader = s.fragmentShader
            .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.b;')
            .replace('#include <opaque_fragment>', 'outgoingLight = sqrt( outgoingLight ); gl_FragColor = vec4( outgoingLight, 1. );');
        };
        sc.add(new T.Mesh(g, m));
      }
      cam.left = -t.W / 2;
      cam.right = t.W / 2;
      cam.top = t.H * 1.02;
      cam.bottom = 0;
      cam.updateProjectionMatrix();
      rt.viewport.set(v * CELL[0], 0, CELL[0], CELL[1]);
      rt.scissor.copy(rt.viewport);
      rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.render(sc, cam);
    });
    renderer.autoClear = ac;
    renderer.setRenderTarget(null);
    this.atlas = rt;
    const g = new T.PlaneGeometry(1, 1);
    g.translate(0, 0.5, 0);
    const max = 1500;
    this.impCell = new T.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    g.setAttribute('aCell', this.impCell);
    const m = patch(new T.MeshStandardMaterial({ map: rt.texture, side: T.DoubleSide, roughness: 1 }), {
      key: 'imp',
      points: 1,
      wet: 0.5,
      refl: 0.2,
      zonePush: '0.',
      vertPars: 'attribute vec2 aCell; varying vec2 vCell;',
      vert: `{ vec3 o = instanceMatrix[3].xyz; vec2 dd = normalize( cameraPosition.xz - o.xz ); float w = length( instanceMatrix[0].xyz ), hh = length( instanceMatrix[1].xyz ); gWP.xyz = o + vec3( dd.y, 0., -dd.x ) * position.x * w + vec3( 0., position.y * hh, 0. ); gWP.xyz += windOff( o, aCell.y, .35 * position.y * position.y ); vCell = aCell; }`,
      fragPars: 'varying vec2 vCell;',
      frag: '',
    });
    const obc = m.onBeforeCompile;
    m.onBeforeCompile = s => {
      obc(s);
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `vec4 im = texture2D( map, vec2( ( vCell.x + clamp( vMapUv.x, .01, .99 ) ) / ${n}., vMapUv.y ) ); if ( im.a < .42 ) discard; diffuseColor.rgb = im.rgb * im.rgb * .9;`
        )
        .replace(
          '#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n normal = normalize( mix( normalize( vViewPosition ), ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz, .45 ) + ( viewMatrix * vec4( dFdx( vWPos ) * 0., 0. ) ).xyz );'
        );
    };
    this.imp = new T.InstancedMesh(g, m, max);
    this.imp.count = 0;
    this.imp.frustumCulled = false;
    this.imp.layers.enable(2);
    this.root.add(this.imp);
  }
  under(assets, terrain) {
    // папоротники, кусты, камни, пни, бурелом — готовые модели через инстансинг
    const r = rng(909),
      kinds = [
        ['fern', 330, 0.62, 'plant', 0.8, 0.22],
        ['bush', 60, 1.25, 'plant', 1.6, 0.05],
        ['rocks', 46, 0.42, null, 1, 0],
        ['stump', 34, 0.5, null, 0.9, 0],
        ['deadlog', 30, 0.42, null, 1.7, 0],
        ['deadtree', 14, 1.5, null, 1.6, 0],
      ];
    this.und = [];
    const Q = new T.Quaternion(),
      E = new T.Euler(),
      S = new T.Vector3(),
      P = new T.Vector3();
    for (const [name, n, h, wind, pad, flex] of kinds) {
      const src = assets.get(name, { h, own: true, patch: { points: 2, wet: 1, ...(wind ? { wind, flex: flex * 2 } : {}) } }),
        items = [];
      let tries = 0;
      while (items.length < n && tries++ < n * 30) {
        const near = r() < 0.6,
          x = near ? r.range(-34, 34) : r.range(AREA.x0 + 10, AREA.x1 - 10),
          z = near ? r.range(-68, 66) : r.range(AREA.z0 + 14, AREA.z1 - 14);
        if (!freeForTree(x, z, pad * 0.55) || pathDist(x, z) < 1.3 + pad) continue;
        const s = r.range(0.7, 1.35),
          a = r() * 6.283;
        if (Math.hypot(x - 25.2, z - 1.4) < 2.4) continue;
        E.set(r.range(-0.1, 0.1), a, r.range(-0.1, 0.1));
        P.set(x, terrain.y(x, z) - 0.06 * s, z);
        items.push({ m: new T.Matrix4().compose(P, Q.setFromEuler(E), S.setScalar(s)), x, z });
        if (name === 'stump') this.g.phys.addCircle(x, z, 0.42 * s, -5, P.y + 0.45 * s, 'stump');
        if (name === 'deadlog') this.g.phys.addObb(x, z, 0.66 * s, 0.22 * s, -a, -5, P.y + 0.4 * s, 'log');
        if (name === 'rocks') this.g.phys.addObb(x, z, 0.75 * s, 0.24 * s, -a, -5, P.y + 0.35 * s, 'rock');
      }
      src.updateMatrixWorld(true);
      src.traverse(o => {
        if (!o.isMesh) return;
        const ms = [o.material].flat();
        for (const m of ms)
          if (wind) {
            m.side = T.DoubleSide;
            if (m.map) m.alphaTest = m.alphaTest || 0.45;
            m.transparent = false;
          }
        const im = new T.InstancedMesh(o.geometry, o.material, items.length);
        im.frustumCulled = false;
        im.castShadow = name !== 'fern';
        im.receiveShadow = true;
        im.count = 0;
        this.root.add(im);
        this.und.push({ im, items, loc: o.matrixWorld.clone(), far: name === 'fern' ? 24 : 40 });
      });
    }
    this.g.phys.settle(['rock', 'stump', 'log']);
  }
  grass() {
    const r = rng(5),
      p = [],
      n = [],
      u = [],
      idx = [];
    const blades = 11;
    for (let b = 0; b < blades; b++) {
      const a = r() * 6.283,
        d = Math.sqrt(r()) * 0.17,
        h = r.range(0.16, 0.42),
        w = r.range(0.006, 0.012),
        ln = r.range(0.05, 0.22),
        bx = Math.cos(a) * d,
        bz = Math.sin(a) * d,
        fa = r() * 6.283,
        cx = Math.cos(fa),
        cz = Math.sin(fa),
        k0 = p.length / 3;
      for (let k = 0; k <= 2; k++) {
        const t = k / 2,
          ox = bx + cz * ln * t * t,
          oz = bz - cx * ln * t * t,
          ww = w * (1 - t * 0.9);
        for (const e of k === 2 ? [0] : [-1, 1]) {
          p.push(ox + cx * e * ww, h * t, oz + cz * e * ww);
          n.push(cz * 0.35, 0.9, -cx * 0.35);
          u.push(b / blades, t);
        }
      }
      idx.push(k0, k0 + 1, k0 + 2, k0 + 1, k0 + 3, k0 + 2, k0 + 2, k0 + 3, k0 + 4);
    }
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
    g.setIndex(idx);
    const N = 6000,
      base = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) base.set([r(), r(), r(), r()], i * 4);
    g.setAttribute('aB', new T.InstancedBufferAttribute(base, 4));
    this.gU = { uS: { value: 32 } };
    const m = patch(new T.MeshStandardMaterial({ color: 0xffffff, side: T.DoubleSide, roughness: 0.8 }), {
      key: 'grass',
      points: 2,
      wet: 0.8,
      refl: 0.35,
      zonePush: '0.',
      extra: this.gU,
      vertPars: 'attribute vec4 aB; uniform float uS; uniform sampler2D uHMap, uMix; uniform vec4 uArea; varying vec4 vG;',
      vert: `{ vec2 c = ( fract( aB.xy - uEye.xz / uS ) - .5 ) * uS + uEye.xz; vec2 h = ( c - uArea.xy ) * uArea.zw; vec4 mx = texture2D( uMix, h ); float bald = mx.r * 1.5 + mx.a * 3.; float keep = step( bald + .18 + mx.b * .25, aB.z * 1.15 ) * step( .0, h.x ) * step( h.x, 1. ); float fade = 1. - smoothstep( uS * .33, uS * .49, distance( c, uEye.xz ) ); float s = keep * fade * ( .65 + aB.w * .9 );
        float ca = cos( aB.w * 40. ), sa = sin( aB.w * 40. ); vec3 q = vec3( position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca ) * s; gWP = vec4( c.x + q.x, texture2D( uHMap, h ).r + q.y - .015, c.y + q.z, 1. ); gWP.xyz += windOff( gWP.xyz, aB.w, position.y * position.y * 1.1 * s ); vG = vec4( position.y, aB.w, aB.z, uv.x ); }`,
      fragPars: 'varying vec4 vG;',
      frag: 'diffuseColor.rgb = mix( vec3( .05,.06,.026 ), mix( vec3( .27,.29,.12 ), vec3( .46,.36,.17 ), fract( vG.y * 7.3 + vG.w * 3. ) ), clamp( vG.x * 3.2, 0., 1. ) );',
    });
    this.gm = new T.Mesh(g, m);
    this.gm.frustumCulled = false;
    this.gm.receiveShadow = true;
    this.gm.castShadow = false;
    this.root.add(this.gm);
  }
  // из дома лес нужен только теням луны: фонарю стены не дают до него достать
  shade(v) {
    if (v === this.cast) return;
    this.cast = v;
    this.casters ||= this.root.children.filter(o => o.castShadow);
    for (const o of this.casters) o.castShadow = v;
  }
  update(cam, force) {
    const Q = q(),
      e = U.uEye.value;
    const yaw = cam.rotation.y;
    this.gm.geometry.instanceCount = Q.grass;
    this.gU.uS.value = Q.grassR * 2;
    this.gm.visible = !this.hideGrass;
    if (!force && Math.hypot(e.x - this.last.x, e.z - this.last.z) < 0.9 && Math.abs(yaw - this.yaw) < 0.07 && this.lastQ === Q) return;
    this.last.copy(e);
    this.yaw = yaw;
    this.lastQ = Q;
    const fx = -Math.sin(yaw),
      fz = -Math.cos(yaw),
      half = Math.cos(Math.min(1.5, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) + 0.22)),
      m = this.M || (this.M = new T.Matrix4()),
      n0 = TREES.map(() => 0),
      n1 = TREES.map(() => 0);
    let ni = 0;
    const a = this.imp.instanceMatrix.array,
      c = this.impCell.array,
      near = [];
    for (const t of this.list) {
      const dx = t.x - e.x,
        dz = t.z - e.z,
        d2 = dx * dx + dz * dz;
      if (d2 > Q.far * Q.far) continue;
      const d = Math.sqrt(d2),
        vis = d < 26 || dx * fx + dz * fz > d * half - 5;
      if (!vis) continue;
      t.d2 = d;
      near.push(t);
    }
    near.sort((x, y) => x.d2 - y.d2);
    for (const t of near) {
      const d = t.d2,
        lv = d < Q.lod0 ? 0 : d < Q.lod1 ? 1 : 2,
        w = this.mesh[t.v];
      if (lv < 2) {
        const cnt = lv ? n1 : n0,
          L = w[lv];
        if (cnt[t.v] < L.cap) {
          const k = cnt[t.v]++,
            cs = Math.cos(t.r) * t.s,
            sn = Math.sin(t.r) * t.s;
          for (const im of L) {
            const A = im.instanceMatrix.array,
              o = k * 16;
            A[o] = cs;
            A[o + 1] = 0;
            A[o + 2] = -sn;
            A[o + 3] = 0;
            A[o + 4] = 0;
            A[o + 5] = t.sy;
            A[o + 6] = 0;
            A[o + 7] = 0;
            A[o + 8] = sn;
            A[o + 9] = 0;
            A[o + 10] = cs;
            A[o + 11] = 0;
            A[o + 12] = t.x;
            A[o + 13] = t.y;
            A[o + 14] = t.z;
            A[o + 15] = 1;
          }
          continue;
        }
      }
      if (ni < 1500) {
        const o = ni * 16,
          T_ = TREES[t.v];
        a.fill(0, o, o + 16);
        a[o] = T_.W * t.s;
        a[o + 5] = T_.H * 1.02 * t.sy;
        a[o + 10] = 1;
        a[o + 12] = t.x;
        a[o + 13] = t.y;
        a[o + 14] = t.z;
        a[o + 15] = 1;
        c[ni * 2] = t.v;
        c[ni * 2 + 1] = t.ph;
        ni++;
      }
    }
    TREES.forEach((_, v) => {
      for (const [l, n] of [
        [0, n0],
        [1, n1],
      ])
        for (const im of this.mesh[v][l]) {
          im.count = n[v];
          im.instanceMatrix.needsUpdate = true;
        }
    });
    this.imp.count = ni;
    this.imp.instanceMatrix.needsUpdate = true;
    this.impCell.needsUpdate = true;
    for (const u of this.und) {
      let k = 0;
      for (const it of u.items) {
        const dx = it.x - e.x,
          dz = it.z - e.z,
          d = Math.hypot(dx, dz);
        if (d > u.far || (d > 12 && dx * fx + dz * fz < d * half - 2)) continue;
        m.multiplyMatrices(it.m, u.loc);
        u.im.setMatrixAt(k++, m);
      }
      u.im.count = k;
      u.im.instanceMatrix.needsUpdate = true;
    }
  }
}
export { clamp, smooth, groundMix };
