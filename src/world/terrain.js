// Рельеф: сетка высот, смешивание пяти грунтов по высоте, лужи с рябью и отражением.
import * as T from 'three';
import { AREA, heightAt, groundMix, pathDist, ROAD_Z } from './layout.js';
import { patch, U } from '../core/materials.js';
import { clamp } from '../core/util.js';

const C = 0.75;
export class Terrain {
  constructor(scene, assets) {
    const A = AREA,
      nx = (this.nx = Math.round((A.x1 - A.x0) / C)),
      nz = (this.nz = Math.round((A.z1 - A.z0) / C));
    this.h = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) this.h[j * (nx + 1) + i] = heightAt(A.x0 + i * C, A.z0 + j * C);
    const m = (this.mat = this.material(assets));
    this.root = new T.Group();
    scene.add(this.root);
    const ch = 26;
    for (let cj = 0; cj < nz; cj += ch) for (let ci = 0; ci < nx; ci += ch) this.chunk(ci, cj, Math.min(ch, nx - ci), Math.min(ch, nz - cj), m);
    // дорога вступления, уходящая на запад
    this.strip = this.road(-476, A.x0, m);
    this.root.add(this.strip);
    // карты высот и состава для травы и тумана
    const S = 512,
      H = new Float32Array(S * S),
      M = new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const x = A.x0 + ((i + 0.5) / S) * (A.x1 - A.x0),
          z = A.z0 + ((j + 0.5) / S) * (A.z1 - A.z0);
        H[j * S + i] = this.y(x, z);
        const g = groundMix(x, z),
          o = (j * S + i) * 4,
          inHouse =
            (Math.abs(x) < 5.8 && Math.abs(z) < 4.8) ||
            (Math.abs(x + 1.2) < 1.4 && z > 4 && z < 6.4) ||
            (Math.abs(x - 26) < 3.4 && Math.abs(z + 4) < 2.8) ||
            (Math.abs(x + 9.2) < 1.6 && Math.abs(z + 58.5) < 1.45);
        for (let k = 0; k < 4; k++) M[o + k] = g[k] * 255;
        if (inHouse) M[o + 3] = 255;
      }
    const hf = new Uint16Array(S * S);
    for (let i = 0; i < hf.length; i++) hf[i] = T.DataUtils.toHalfFloat(H[i]);
    const ht = new T.DataTexture(hf, S, S, T.RedFormat, T.HalfFloatType);
    ht.minFilter = ht.magFilter = T.LinearFilter;
    ht.needsUpdate = true;
    U.uHMap.value = ht;
    const mt = new T.DataTexture(M, S, S);
    mt.minFilter = mt.magFilter = T.LinearFilter;
    mt.needsUpdate = true;
    U.uMix.value = mt;
    U.uArea.value.set(A.x0, A.z0, 1 / (A.x1 - A.x0), 1 / (A.z1 - A.z0));
  }
  y(x, z) {
    const A = AREA;
    if (x < A.x0) return heightAt(x, z);
    const fx = clamp((x - A.x0) / C, 0, this.nx - 0.001),
      fz = clamp((z - A.z0) / C, 0, this.nz - 0.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      w = this.nx + 1,
      h = this.h,
      a = h[j * w + i],
      b = h[j * w + i + 1],
      c = h[(j + 1) * w + i],
      d = h[(j + 1) * w + i + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  mesh(pos, mix, idx, m) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('aMix', new T.Float32BufferAttribute(mix, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    const me = new T.Mesh(g, m);
    me.receiveShadow = true;
    me.castShadow = false;
    return me;
  }
  chunk(ci, cj, w, h, m) {
    const p = [],
      mx = [],
      id = [],
      n = [];
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const x = AREA.x0 + (ci + i) * C,
          z = AREA.z0 + (cj + j) * C,
          y = this.h[(cj + j) * (this.nx + 1) + ci + i];
        p.push(x, y, z);
        mx.push(...groundMix(x, z));
        const e = 0.4;
        n.push(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
      }
    // дыра под подвал: внутри дома земли нет
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = AREA.x0 + (ci + i + 0.5) * C,
          z = AREA.z0 + (cj + j + 0.5) * C;
        if (Math.abs(x) < 4.9 && Math.abs(z) < 3.9) continue;
        const a = j * (w + 1) + i,
          b = a + 1,
          c = a + w + 1,
          d = c + 1;
        id.push(a, c, b, b, c, d);
      }
    if (!id.length) return;
    const me = this.mesh(p, mx, id, m);
    me.geometry.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    me.geometry.normalizeNormals();
    this.root.add(me);
  }
  road(x0, x1, m) {
    const p = [],
      mx = [],
      id = [],
      zs = [];
    for (let z = ROAD_Z - 26; z <= ROAD_Z + 26; z += Math.abs(z - ROAD_Z) < 8 ? 0.8 : 2.6) zs.push(z);
    const n = Math.ceil((x1 - x0) / 2.6),
      w = zs.length;
    for (let i = 0; i <= n; i++)
      for (const z of zs) {
        const x = x0 + ((x1 - x0) * i) / n;
        p.push(x, heightAt(x, z), z);
        mx.push(...groundMix(x, z, 50));
      }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < w - 1; j++) {
        const a = i * w + j,
          b = a + 1,
          c = a + w,
          d = c + 1;
        id.push(a, b, c, b, d, c);
      }
    const g = this.mesh(p, mx, id, m);
    g.frustumCulled = true;
    return g;
  }
  material(assets) {
    U.uGC.value = assets.tex.ground_c;
    U.uGN.value = assets.tex.ground_n;
    const m = new T.MeshStandardMaterial({ roughness: 1 });
    patch(m, {
      key: 'terrain',
      reflect: 1,
      points: 4,
      wet: 0,
      zonePush: '0.',
      vertPars: 'attribute vec4 aMix; varying vec4 vMix; varying vec3 vNW;',
      vert: 'vMix = aMix; vNW = normal;',
      fragPars: /* glsl */ `varying vec4 vMix; varying vec3 vNW; uniform highp sampler2DArray uGC, uGN; uniform float uRain;
        vec3 gNs; float gR;
        vec2 ripple( vec2 p, float t ){ vec2 s = vec2( 0. ); for ( int k = 0; k < 2; k ++ ) { vec2 q = p * ( 2.3 + float( k ) * 1.4 ) + float( k ) * 7.3; vec2 c = floor( q ); vec2 f = fract( q ) - .5; vec2 h = fract( sin( vec2( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ) ) ) * 43758.5 ); float ph = fract( t * ( .9 + h.x * .4 ) + h.y ); vec2 d = f - ( h - .5 ) * .5; float r = length( d ); float w = sin( ( r - ph * .42 ) * 46. ) * smoothstep( .07, .0, abs( r - ph * .42 ) ) * ( 1. - ph ); s += d / max( r, .01 ) * w; } return s; }`,
      frag: /* glsl */ `{ vec4 mx = vMix; vec2 P = vWPos.xz; float nz = texture2D( uNoise, P * .037 ).r, n2 = texture2D( uNoise, P * .21 ).g; mx.x = clamp( mx.x + ( n2 - .5 ) * .5 * step( .05, mx.x ), 0., 1. );
        float rest = max( 0., 1. - mx.x - mx.y - mx.z - mx.w ); float w[5]; w[0] = rest; w[1] = mx.y; w[2] = mx.z; w[3] = mx.x; w[4] = mx.w; float sc[5]; sc[0] = .62; sc[1] = .55; sc[2] = .72; sc[3] = .42; sc[4] = .36;
        vec4 col = vec4( 0. ); vec3 nn = vec3( 0. ); float ws = 0.; vec4 cs[5]; float mxh = 0.;
        for ( int i = 0; i < 5; i ++ ) if ( w[i] > .02 ) { cs[i] = texture( uGC, vec3( P * sc[i], float( i ) ) ); w[i] = w[i] + cs[i].a * .55 * smoothstep( 0., .15, w[i] ); mxh = max( mxh, w[i] ); }
        for ( int i = 0; i < 5; i ++ ) if ( w[i] > .02 ) { float k = max( 0., w[i] - mxh + .22 ); if ( k <= 0. ) continue; col += cs[i] * k; nn += texture( uGN, vec3( P * sc[i], float( i ) ) ).xyz * k; ws += k; }
        col /= ws; nn /= ws; diffuseColor.rgb = col.rgb * ( .62 + .65 * nz ); gR = nn.z; vec2 nt = ( nn.xy * 2. - 1. ) * 1.15; vec3 N = normalize( vNW );
        float lowd = 1. - col.a; float pud = smoothstep( .47, .60, ( mx.x * .62 + mx.w * .33 ) * ( .35 + .65 * lowd ) + ( texture2D( uNoise, P * .083 + .37 ).b - .5 ) * .62 ) * smoothstep( .965, .992, N.y ) * uWet; gPud = pud;
        float dist = distance( vWPos, uEyeF ); vec2 rp = pud > .02 && dist < 16. ? ripple( P, uTimeF ) * uRain * ( 1. - dist / 16. ) : vec2( 0. );
        nt = mix( nt, rp * .55 + ( texture2D( uNoise, P * .9 + uTimeF * .04 ).rg - .5 ) * .05, pud ); gNs = normalize( N + vec3( nt.x, 0., -nt.y ) ); gReflN = vec3( nt.x, 1., nt.y );
        float damp_ = uWet * .85; diffuseColor.rgb *= mix( 1., .50, damp_ * ( .55 + .45 * lowd ) ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * .38 + vec3( .004, .004, .003 ), pud );
        roughnessFactor = mix( mix( gR, gR * .55 + .10, damp_ ), .045, pud ); }`,
      normalEnd: 'normal = normalize( ( viewMatrix * vec4( gNs, 0. ) ).xyz );',
    });
    const obc = m.onBeforeCompile;
    m.onBeforeCompile = s => {
      obc(s);
      s.fragmentShader = s.fragmentShader.replace('uniform float uTimeF', 'uniform float uTimeF');
    };
    return m;
  }
}
export { pathDist };
