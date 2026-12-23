// Единая модель освещения и поверхности: все PBR-материалы игры проходят через patch().
// Добавляет: окружающий свет по помещениям, маски ламп по комнатам, намокание, ветер, лужи.
import * as T from 'three';

export const NZ = 9; // зоны (помещения) со своим рассеянным светом
export const NP = 6; // пул точечных источников; нулевой — отражённый свет фонарика

// Массивы векторов лежат одним куском: движок отдаёт их видеокарте как есть, а не собирает заново для каждого предмета.
// list — обычные векторы поверх этого куска, с ними работает остальной код.
const AXES = ['x', 'y', 'z', 'w'];
function flat(n, size, fill = 0) {
  const a = new Float32Array(n * size).fill(fill),
    list = Array.from({ length: n }, (_, i) => {
      const v = size === 3 ? new T.Vector3() : new T.Vector4();
      for (let k = 0; k < size; k++)
        Object.defineProperty(v, AXES[k], {
          get: () => a[i * size + k],
          set(x) {
            a[i * size + k] = x;
          },
        });
      return v;
    });
  return { value: a, list };
}
export const U = {
  uTime: { value: 0 },
  uWet: { value: 1 },
  uRain: { value: 1 },
  uZMin: flat(NZ, 3, 1e5),
  uZMax: flat(NZ, 3, 1e5),
  uZAmb: flat(NZ, 3),
  uPLMin: flat(NP, 4),
  uPLMax: flat(NP, 3, 1e5),
  uSky: { value: new T.Vector3(0.02, 0.03, 0.04) },
  uGround: { value: new T.Vector3(0.008, 0.011, 0.012) },
  uWind: { value: new T.Vector3(1, 0.4, 0.6) },
  uEye: { value: new T.Vector3() },
  uRefl: { value: null },
  uReflOn: { value: 0 },
  uRes: { value: new T.Vector2(1, 1) },
  uFogOn: { value: 0 },
  uFogCol: { value: new T.Vector3(0.02, 0.03, 0.035) },
  uFogDen: { value: 0.03 },
  uNoise: { value: null },
  uGC: { value: null },
  uGN: { value: null },
  uHMap: { value: null },
  uMix: { value: null },
  uArea: { value: new T.Vector4() },
  uClipY: { value: -1e4 },
  uHand: { value: 1 },
  uDet: { value: null },
  uJit: { value: 0 }, // сдвиг шума от кадра к кадру: временное сглаживание превращает его в ровный полутон
};
for (const v of U.uPLMin.list) v.set(-1e5, -1e5, -1e5, 0);

{
  const k = 'shadowmap_pars_fragment',
    a = 'interleavedGradientNoise( gl_FragCoord.xy )',
    c = T.ShaderChunk[k];
  if (!c.includes(a)) throw new Error('three.js: неожиданный вид ' + k);
  T.ShaderChunk[k] = 'uniform float uJit;\n' + c.replaceAll(a, 'interleavedGradientNoise( gl_FragCoord.xy + uJit )');
}

const WIND = /* glsl */ `
uniform float uTime; uniform vec3 uWind; uniform vec3 uEye;
vec3 windOff(vec3 wp, float phase, float flex){
  float g = .55 + .45*sin(uTime*.55 + wp.x*.045 + wp.z*.03) + .25*sin(uTime*1.37 + wp.x*.11);
  float s = sin(uTime*1.15 + phase*6.28 + wp.x*.25) * .6 + sin(uTime*2.3 + phase*12. + wp.z*.4) * .3;
  float f = sin(uTime*7.1 + phase*40. + wp.x*3. + wp.y*2.) ;
  return vec3(uWind.x*(g*.7+s*.5), -.12*abs(s) + f*.03, uWind.y*(g*.7+s*.5)) * uWind.z * flex + vec3(f, f*.5, -f) * .012 * uWind.z * step(.02, flex);
}`;
// мелкие детали: поверхность вблизи не мылится, потому что поверх основной текстуры лежит частый рисунок в масштабе предмета
const DETV = /* glsl */ `vDN = normal; vDP = gWP.xyz * vec3( length( modelMatrix[0].xyz ), length( modelMatrix[1].xyz ), length( modelMatrix[2].xyz ) );`;
const DETF = /* glsl */ `
varying vec3 vDP, vDN; uniform highp sampler2DArray uDet; uniform mat3 normalMatrix; vec3 gDet = vec3( .5 ); float gDetK = 0.; vec3 gDetT, gDetB;
void detail( float layer, float size, vec2 uvw, float useUv ){
  gDetK = 1. - smoothstep( 1.2, 5., distance( vWPos, uEyeF ) );
  vec3 a = abs( vDN ); vec2 q; 
  if ( a.y > a.x && a.y > a.z ) { q = vDP.xz; gDetT = vec3( 1., 0., 0. ); gDetB = vec3( 0., 0., 1. ); }
  else if ( a.x > a.z ) { q = vDP.zy; gDetT = vec3( 0., 0., 1. ); gDetB = vec3( 0., 1., 0. ); }
  else { q = vDP.xy; gDetT = vec3( 1., 0., 0. ); gDetB = vec3( 0., 1., 0. ); }
  gDet = mix( vec3( .5 ), texture( uDet, vec3( mix( q / size, uvw, useUv ), layer ) ).xyz, gDetK );
}`;
const COMMON_FRAG = /* glsl */ `
varying vec3 vWPos;
uniform float uTimeF, uWet, uReflOn, uFogOn, uFogDen, uClipY; uniform vec3 uZMin[${NZ}], uZMax[${NZ}], uZAmb[${NZ}]; uniform vec4 uPLMin[${NP}]; uniform vec3 uPLMax[${NP}];
uniform vec3 uSky, uGround, uEyeF, uFogCol; uniform sampler2D uRefl, uNoise; uniform vec2 uRes;
float gIn = 0.; vec3 gAmb = vec3(0.); vec3 gBounce = vec3(0.); float gWet = 0.; float gPud = 0.; vec3 gReflN = vec3(0.,1.,0.);
void zones(vec3 p){ for(int i=0;i<${NZ};i++){ if(all(greaterThan(p,uZMin[i]))&&all(lessThan(p,uZMax[i]))){ gIn=1.; gAmb=uZAmb[i]; } } }
float inBox(vec3 p, vec3 a, vec3 b){ vec3 d=max(a-p,p-b); return step(max(d.x,max(d.y,d.z)),0.); }
`;
const POINT = /* glsl */ `
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
  PointLight pointLight;
  #pragma unroll_loop_start
  for ( int i = 0; i < PLN; i ++ ) {
    pointLight = pointLights[ i ];
    { float ib = inBox( gLP, uPLMin[ i ].xyz, uPLMax[ i ] );
      if ( ib > 0. ) {
        getPointLightInfo( pointLight, geometryPosition, directLight );
        gBounce += pointLight.color * uPLMin[ i ].w;
        if ( max( directLight.color.r, directLight.color.g ) > .0004 ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      } }
  }
  #pragma unroll_loop_end
#endif
`;

let chunk = null;
function lightsBegin(pln, self) {
  if (!chunk) {
    chunk = T.ShaderChunk.lights_fragment_begin;
    const a = chunk.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'),
      b = chunk.indexOf('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
    if (a < 0 || b < 0) throw new Error('three.js: неожиданный вид lights_fragment_begin');
    chunk = chunk.slice(0, a) + '@@POINT@@' + chunk.slice(b);
    const re = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
    chunk = chunk.split(re).join('if ( max( directLight.color.r, directLight.color.b ) > .0004 ) ' + re);
    // луна не светит внутрь помещений, которые лежат за границей её карты теней
    chunk = chunk.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n if ( gIn > .5 && distance( vWPos.xz, uEyeF.xz ) > 15. ) directLight.color = vec3( 0. );'
    );
  }
  // отражение стоит там же, где игрок: собственный фонарь не должен выжигать ему капюшон и руки
  const base = self
    ? chunk.replace(
        'getSpotLightInfo( spotLight, geometryPosition, directLight );',
        'getSpotLightInfo( spotLight, geometryPosition, directLight );\n if ( distance( spotLight.position, geometryPosition ) < 1.3 ) directLight.color *= ' +
          self.toFixed(3) +
          ';'
      )
    : chunk;
  return base.replace('@@POINT@@', POINT.replace('PLN', pln ? String(pln) : 'NUM_POINT_LIGHTS'));
}

let uid = 0;
export function patch(m, o = {}) {
  if (m.userData.patched) return m;
  m.userData.patched = true;
  m.userData.opts = o;
  const key = 'p' + JSON.stringify({ ...o, extra: undefined, vert: undefined, frag: undefined }) + (o.frag || o.vert ? o.key || 'u' + uid++ : '');
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = s => {
    for (const k in U) s.uniforms[k] = U[k];
    s.uniforms.uTimeF = U.uTime;
    s.uniforms.uEyeF = U.uEye;
    if (o.extra) Object.assign(s.uniforms, o.extra);
    // ---- вершины
    let v = s.vertexShader;
    v = v.replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vWPos; vec4 gWP;\n${o.det != null ? 'varying vec3 vDP, vDN;' : ''}\n${o.hand ? 'uniform float uHand;' : ''}\n${o.wind || o.vert ? WIND : ''}\n${o.vertPars || ''}`
    );
    const wind =
      o.wind === 'tree'
        ? 'gWP.xyz += windOff( vec3(gWP.x*.2,transformed.y,gWP.z*.2), color.r + instanceMatrix[3].x, color.g );'
        : o.wind === 'plant'
          ? 'gWP.xyz += windOff( gWP.xyz, gWP.x*.3, max(0., transformed.y) * PLANT );'.replace('PLANT', o.flex ?? 0.25)
          : o.wind === 'cloth'
            ? 'gWP.xyz += windOff( gWP.xyz, gWP.x*.3, (1.-smoothstep(CL0,CL1,gWP.y))*.06 );'
                .replace('CL0', (o.cloth?.[0] ?? 0).toFixed(2))
                .replace('CL1', (o.cloth?.[1] ?? 1).toFixed(2))
            : '';
    v = v.replace(
      '#include <project_vertex>',
      `
      gWP = vec4( transformed, 1. );
      #ifdef USE_INSTANCING
        gWP = instanceMatrix * gWP;
      #endif
      ${o.det != null ? DETV : ''}
      gWP = modelMatrix * gWP; ${wind} ${o.vert || ''}
      vWPos = gWP.xyz; vec4 mvPosition = viewMatrix * gWP; gl_Position = projectionMatrix * mvPosition;
      ${o.hand ? 'gl_Position.z = ( gl_Position.z + gl_Position.w ) * uHand - gl_Position.w;' : ''}`
    );
    v = v.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0\n worldPosition = gWP;\n#endif'
    );
    s.vertexShader = v;
    // ---- пиксели
    let f = s.fragmentShader;
    if (o.basic) {
      s.fragmentShader = f;
      return;
    }
    // обои: три сдвига одной картинки, кратные рисунку, сменяют друг друга пятнами, и дыры с подтёками не повторяются через каждый метр
    const pick = (tex, uv) =>
      o.vary
        ? `mix( mix( texture2D( ${tex}, ${uv} ), texture2D( ${tex}, ${uv} + vec2( ${o.vary[0].toFixed(5)}, ${o.vary[1].toFixed(5)} ) ), gVar.x ), texture2D( ${tex}, ${uv} + vec2( ${o.vary[2].toFixed(5)}, ${o.vary[3].toFixed(5)} ) ), gVar.y )`
        : `texture2D( ${tex}, ${uv} )`;
    if (o.vary)
      f = f.replace(
        '#include <map_fragment>',
        `float vn = texture2D( uNoise, vMapUv * .11 + .37 ).x; vec2 gVar = vec2( smoothstep( .36, .42, vn ), smoothstep( .62, .68, vn ) );\ndiffuseColor *= ${pick('map', 'vMapUv')};`
      );
    f = f.replace('#include <common>', `#include <common>\n${COMMON_FRAG}\n${o.det != null ? DETF : ''}\n${o.fragPars || ''}`);
    f = f.replace(
      '#include <logdepthbuf_fragment>',
      `#include <logdepthbuf_fragment>
      if ( vWPos.y < uClipY ) discard;
      { vec3 fn = normalize( cross( dFdx( vWPos ), dFdy( vWPos ) ) ); ${o.outdoor ? '' : `zones( vWPos + fn * ${o.zonePush ?? '.06'} );`} }
      vec3 gLP = vWPos + normalize( uEyeF - vWPos ) * .05;`
    );
    if (o.leaf)
      f = f
        .replace(
          '#include <map_fragment>',
          `
      #ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv ); diffuseColor.rgb *= sampledDiffuseColor.rgb;
        float la = sampledDiffuseColor.a; float fw = max( fwidth( la ), .0001 );
        ${o.a2c ? 'diffuseColor.a = clamp( ( la - .5 ) / fw + .5, 0., 1. );' : 'if ( la < .5 ) discard;'}
      #endif
      // ветка у самых глаз редеет, иначе ёлка закрывает весь экран
      if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uJit, vec2( .06711056, .00583715 ) ) ) ) > smoothstep( .7, 2.1, distance( vWPos, uEyeF ) ) ) discard;`
        )
        .replace('#include <alphatest_fragment>', o.a2c ? 'if ( diffuseColor.a < .02 ) discard;' : '');
    if (o.instTint)
      f = f.replace(
        '#include <color_fragment>',
        'diffuseColor.rgb *= vColor.b * mix( vec3(1.), vec3(1.12,.92,.7), fract( vWPos.x*.013 + vWPos.z*.017 ) * .5 );'
      );
    if (o.vao) f = f.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.b;');
    if (o.det != null) {
      const [layer, size, amp = 0.55, bump = 0.5] = o.det;
      const call = o.packed
        ? `detail( ${layer.toFixed(1)}, 1., ${o.det[4] ? 'vMapUv.yx' : 'vMapUv'} * ${(1 / size).toFixed(3)}, 1. );`
        : `detail( ${layer.toFixed(1)}, ${size.toFixed(3)}, vec2( 0. ), 0. );`;
      f = f.replace(
        '#include <alphatest_fragment>',
        `#include <alphatest_fragment>\n${call}\ndiffuseColor.rgb *= 1. + ( gDet.z - .5 ) * ${(amp * 2).toFixed(2)};`
      );
      if (!o.packed)
        f = f.replace(
          '#include <emissivemap_fragment>',
          `normal = normalize( normal + normalMatrix * ( gDetT * ( gDet.x * 2. - 1. ) + gDetB * ( gDet.y * 2. - 1. ) ) * ${bump.toFixed(2)} * gDetK );\nroughnessFactor = clamp( roughnessFactor - ( gDet.z - .5 ) * .35, .05, 1. );\n#include <emissivemap_fragment>`
        );
      else o = { ...o, bump };
    }
    if (o.frag) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.frag);
    if (o.fragN) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.fragN);
    if (o.packed) {
      // нормаль в RG, шероховатость в B одной текстурой
      f = f.replace(
        '#include <roughnessmap_fragment>',
        `vec3 pk = ${pick('normalMap', 'vNormalMapUv')}.xyz;\nfloat roughnessFactor = roughness * pk.z${o.det != null ? ' * ( 1.15 - gDet.z * .3 )' : ''};\n` +
          (o.frag || '')
      );
      f = f.replace(
        '#include <normal_fragment_maps>',
        `vec3 mapN = vec3( ( pk.xy*2.-1. ) * normalScale${o.det != null ? ` + ( gDet.xy * 2. - 1. ) * gDetK * ${o.bump.toFixed(2)}` : ''}, 0. ); mapN.z = sqrt( max( .05, 1. - dot( mapN.xy, mapN.xy ) ) ); normal = normalize( tbn * mapN );`
      );
    }
    if (o.wet !== 0)
      f = f.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      { vec3 nW = normalize( ( vec4( normal, 0. ) * viewMatrix ).xyz ); gWet = uWet * ( 1. - gIn ) * ${(o.wet ?? 1).toFixed(2)};
        float up = smoothstep( -.25, .6, nW.y ); float ww = gWet * ( .45 + .55 * up );
        diffuseColor.rgb *= 1. - .42 * ww; roughnessFactor = mix( roughnessFactor, roughnessFactor * .42 + .06, ww ); }`
      );
    if (o.normalEnd) f = f.replace('#include <emissivemap_fragment>', o.normalEnd + '\n#include <emissivemap_fragment>');
    f = f.replace(
      '#include <lights_fragment_begin>',
      lightsBegin(o.points, o.self) +
        `
      { vec3 nW = normalize( ( vec4( normal, 0. ) * viewMatrix ).xyz ), vW = normalize( vWPos - uEyeF ), rW = reflect( vW, nW );
        vec3 out1 = mix( uGround, uSky, nW.y * .5 + .5 ), in1 = gAmb * ( .72 + .28 * nW.y ) + gBounce;
        irradiance += mix( out1, in1, gIn ) * 3.1416;
        vec3 skyR = mix( uGround, uSky * 1.7, smoothstep( -.15, .5, rW.y ) ); vec3 rad = mix( skyR, in1 * .8, gIn );
        ${o.reflect ? 'if ( gPud > .01 && uReflOn > .5 ) rad = mix( rad, texture2D( uRefl, vec2( 1. - gl_FragCoord.x / uRes.x, gl_FragCoord.y / uRes.y ) + gReflN.xz * .06 ).rgb * 1.35, gPud );' : ''}
        radiance += rad * ${(o.refl ?? 1).toFixed(2)}; }`
    );
    // хвоя и листья рассеивают свет во все стороны: луч ложится на всю ветку, а вблизи не выжигает её добела
    if (o.leaf)
      f = f
        .replace(
          '#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\nnormal = normalize( normalize( vNormal ) + normalize( vViewPosition ) * 1.2 );'
        )
        .replace(
          '#include <lights_fragment_end>',
          '#include <lights_fragment_end>\nfloat le = 1. + .9 * reflectedLight.directDiffuse.g / max( diffuseColor.g, .004 ); reflectedLight.directDiffuse *= 1.6 / le; reflectedLight.directSpecular *= .12 / le;'
        );
    if (o.leaf)
      f = f.replace(
        '#include <opaque_fragment>',
        `
      #if NUM_DIR_LIGHTS > 0
        outgoingLight += diffuseColor.rgb * directionalLights[0].color * .10 * pow( saturate( dot( normalize( vViewPosition ), -directionalLights[0].direction ) ), 3. );
      #endif
      #include <opaque_fragment>`
      );
    f = f.replace(
      '#include <fog_fragment>',
      'if ( uFogOn > .5 ) { float fd = distance( vWPos, uEyeF ); gl_FragColor.rgb = mix( uFogCol, gl_FragColor.rgb, mix( exp( -fd * uFogDen ), 1., gIn * step( fd, 12. ) ) ); }' +
        // метка для временного сглаживания: руки едут вместе с камерой, тело — вместе с игроком
        (o.hand ? '\ngl_FragColor.a = .25;' : o.me ? '\ngl_FragColor.a = .5;' : '')
    );
    s.fragmentShader = f;
  };
  return m;
}
export function depthMat(o = {}, map = null) {
  const m = new T.MeshDepthMaterial({ side: o.side ?? T.DoubleSide });
  if (map) {
    m.map = map;
    m.alphaTest = 0.5;
  }
  if (o.wind === 'tree') m.vertexColors = true;
  m.customProgramCacheKey = () => 'd' + JSON.stringify(o) + !!map;
  m.onBeforeCompile = s => {
    for (const k in U) s.uniforms[k] = U[k];
    if (o.extra) Object.assign(s.uniforms, o.extra);
    let v = s.vertexShader.replace(
      '#include <common>',
      `#include <common>\nvec4 gWP;\n${o.wind === 'tree' ? 'attribute vec3 color;' : ''}\n${WIND}\n${o.vertPars || ''}`
    );
    const wind =
      o.wind === 'tree'
        ? 'gWP.xyz += windOff( vec3(gWP.x*.2,transformed.y,gWP.z*.2), color.r + instanceMatrix[3].x, color.g );'
        : o.wind === 'plant'
          ? `gWP.xyz += windOff( gWP.xyz, gWP.x*.3, max(0., transformed.y) * ${o.flex ?? 0.25} );`
          : '';
    v = v.replace(
      '#include <project_vertex>',
      `gWP = vec4( transformed, 1. );
      #ifdef USE_INSTANCING
        gWP = instanceMatrix * gWP;
      #endif
      gWP = modelMatrix * gWP; ${wind} ${o.vert || ''} vec4 mvPosition = viewMatrix * gWP; gl_Position = projectionMatrix * mvPosition;`
    );
    if (o.near) {
      // лапа вплотную к фонарю тени не даёт, иначе за ней чернота
      v = v
        .replace('#include <common>', '#include <common>\nvarying float vNear;')
        .replace(/}\s*$/, 'vNear = distance( gWP.xyz, cameraPosition );\n}');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vNear;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif ( vNear < 2.2 ) discard;');
    }
    s.vertexShader = v;
  };
  m.vertexColors = false;
  return m;
}

// ---- библиотека материалов стен, полов, металла
const lib = {};
export function setTextures(t) {
  lib.tex = t;
}
// s — размер узора в метрах, det — мелкие детали: [слой, размер в долях узора, яркость, рельеф, волокно поперёк]
const WOOD = 0,
  STONE = 1,
  WORN = 2;
const DEF = {
  logs: { s: 1.9, det: [WOOD, 0.22] },
  floor: { s: 1.9, det: [WOOD, 0.22] },
  floor2: { s: 1.8, det: [WOOD, 0.22] },
  paint: { s: 1.5, det: [WOOD, 0.25, 0.4] },
  planks: { s: 1.7, det: [WOOD, 0.24, 0.55, 0.5, 1] },
  beam: { s: 1.2, det: [WOOD, 0.3, 0.5, 0.5, 1] },
  plaster: { s: 2.2, det: [STONE, 0.14, 0.4] },
  concrete: { s: 2.4, det: [STONE, 0.14, 0.5] },
  concrete2: { s: 2.4, det: [STONE, 0.14, 0.5] },
  rust: { s: 1.2, metal: 0.45, det: [STONE, 0.24, 0.5] },
  greenmetal: { s: 1.4, metal: 0.4, det: [WORN, 0.4, 0.4] },
  roof: { s: 2.2 },
  fabric: { s: 0.7, refl: 0.3 },
  panel: { s: 1.8, det: [WOOD, 0.22, 0.4] },
  wallpaper: { s: 1.5, det: [STONE, 0.2, 0.22, 0.25], vary: [3 / 6, 2 / 5, 2 / 6, 4 / 5] },
  wallpaper2: { s: 1.55, det: [STONE, 0.2, 0.22, 0.25], vary: [3 / 7, 2 / 7, 5 / 7, 4 / 7] },
  bark_spruce: { s: 1.0 },
  bark_birch: { s: 1.0 },
  bark_pine: { s: 1.0 },
};
export function mat(name, o = {}) {
  const id = name + JSON.stringify(o);
  if (lib[id]) return lib[id];
  const d = DEF[name] || {},
    t = lib.tex;
  const m = new T.MeshStandardMaterial({
    map: t[name + '_c'],
    normalMap: t[name + '_n'],
    roughness: o.rough ?? 1,
    metalness: o.metal ?? d.metal ?? 0,
    color: o.color ?? 0xffffff,
    side: o.side ?? T.FrontSide,
  });
  m.normalScale.set(o.n ?? 1, o.n ?? 1);
  m.name = name;
  return (lib[id] = patch(m, {
    packed: 1,
    wet: o.wet ?? 1,
    refl: o.refl ?? d.refl ?? 0.8,
    ...(d.det ? { det: d.det } : {}),
    ...(d.vary ? { vary: d.vary } : {}),
    ...(o.patch || {}),
  }));
}
export const scaleOf = name => DEF[name]?.s ?? 1.5;
export function plain(color, o = {}) {
  const id = 'plain' + color + JSON.stringify(o);
  if (lib[id]) return lib[id];
  const { patch: p, ...rest } = o;
  return (lib[id] = patch(new T.MeshStandardMaterial({ color, roughness: 0.8, ...rest }), p || {}));
}
