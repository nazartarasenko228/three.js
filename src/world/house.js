// Дом лесника: сруб, комнаты, чердак, подвал, двери, окна. Обстановка — в furnish.js.
import * as T from 'three';
import { Builder } from './build.js';
import { mat, patch } from '../core/materials.js';
import { F, HOUSE } from './layout.js';
import { Door } from './door.js';
import { rng } from '../core/util.js';

const C = HOUSE.ceil,
  A = HOUSE.attic,
  B = HOUSE.base;
export const ROOM = {
  // коробки комнат для масок света: x0,y0,z0,x1,y1,z1
  hall: [-4.52, 0.4, -0.68, 0.68, 3.08, 4.42],
  kitchen: [0.52, 0.4, -0.68, 5.42, 3.08, 4.42],
  bedroom: [-0.78, 0.4, -4.42, 5.42, 3.08, -0.52],
  study: [-5.42, 0.4, -4.42, -0.62, 3.08, -0.52],
  attic: [-5.45, 3.0, -4.6, 5.45, 6.6, 4.6],
  cellar: [-5.42, -2.4, -0.22, 5.42, 0.44, 4.42],
  cell: [0.95, -2.4, -4.42, 5.42, 0.44, -0.1],
  stairs: [-5.42, 0.4, -0.7, -4.38, 5.9, 3.25],
};
export const WIN = [
  // ось, координата, центр, ширина, низ, верх, комната
  { ax: 'x', c: 4.5, m: -3.3, w: 1.1, y0: F + 0.85, y1: F + 2.05, room: 'hall', out: 1 },
  { ax: 'x', c: 4.5, m: 3.1, w: 1.3, y0: F + 0.85, y1: F + 2.05, room: 'kitchen', out: 1 },
  { ax: 'z', c: 5.5, m: 2.1, w: 1.2, y0: F + 0.85, y1: F + 2.05, room: 'kitchen', out: 1 },
  { ax: 'x', c: -4.5, m: 2.6, w: 1.2, y0: F + 0.85, y1: F + 2.05, room: 'bedroom', out: -1 },
  { ax: 'z', c: 5.5, m: -2.6, w: 1.1, y0: F + 0.85, y1: F + 2.05, room: 'bedroom', out: 1 },
  { ax: 'x', c: -4.5, m: -3.2, w: 1.1, y0: F + 0.85, y1: F + 2.05, room: 'study', out: -1 },
  { ax: 'z', c: 5.5, m: 0, w: 0.9, y0: A + 0.7, y1: A + 1.7, room: 'attic', out: 1 },
];

export function glassMat() {
  return patch(
    new T.MeshStandardMaterial({
      color: 0x0c1412,
      roughness: 0.12,
      metalness: 0,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: T.DoubleSide,
      emissive: 0xffa24a,
      emissiveIntensity: 0,
    }),
    {
      key: 'glass',
      wet: 0,
      refl: 2.2,
      zonePush: '0.',
      fragPars: 'uniform float uRain; uniform vec4 uGlow;',
      extra: { uGlow: { value: new T.Vector4(0, 0, 0, 0) } },
      frag: `{ vec2 p = vec2( vWPos.x + vWPos.z, vWPos.y ); float d = texture2D( uNoise, p * .55 ).r * .6 + texture2D( uNoise, p * 1.9 ).g * .4; float edge = texture2D( uNoise, p * 4.3 ).b; float dirt = smoothstep( .35, .95, d ) * .55 + .14 * edge;
      vec2 q = vec2( p.x * 26., p.y * 5. ); float col = floor( q.x ); float sp = fract( sin( col * 91.7 ) * 4375.5 ); float run = fract( q.y * .22 + uTimeF * ( .05 + sp * .16 ) + sp * 7. ); float dx = abs( fract( q.x ) - .5 - .18 * sin( q.y * 2.4 + sp * 9. ) ); float drop = smoothstep( .13, .02, dx ) * smoothstep( .75, .98, run ) * uRain * step( .45, sp );
      diffuseColor.rgb = mix( vec3( .012, .018, .018 ), vec3( .16, .15, .12 ), dirt ); diffuseColor.a = clamp( .16 + dirt * .72 + drop * .35, 0., .92 ); totalEmissiveRadiance *= ( .30 + dirt * 1.6 ) * ( abs( uEyeF.x ) < 5.5 && abs( uEyeF.z ) < 4.5 ? .03 : 1. ); roughnessFactor = .10 + dirt * .6; diffuseColor.rgb += drop * .05; }`,
    }
  );
}

export class House {
  constructor(g) {
    this.g = g;
    const b = new Builder(g),
      P = g.phys;
    this.doors = {};
    this.windows = [];
    const Wn = WIN.map(w => ({ ...w, a: w.m - w.w / 2, b: w.m + w.w / 2 })),
      on = (ax, c) => Wn.filter(w => w.ax === ax && w.c === c);
    const front = { a: -1.75, b: -0.75, y0: F, y1: F + 2.05 };
    // ---- внутренние стены по комнатам и столкновения наружных
    const pap = 'wallpaper',
      pap2 = 'wallpaper2',
      kit = 'plaster',
      stu = 'panel';
    P.addBox;
    const S = on('x', 4.5),
      N = on('x', -4.5),
      E = on('z', 5.5).filter(w => w.room !== 'attic');
    b.wall('x', 4.425, 0.15, -5.35, -4.38, F, C, 'planks', null, [], { col: false });
    b.wall('x', 4.425, 0.15, -4.38, 0.55, F, C, pap, null, [front, ...S], { col: false });
    b.wall('x', 4.425, 0.15, 0.65, 5.35, F, C, kit, null, S, { col: false });
    b.wall('x', -4.425, 0.15, -5.35, -0.75, F, C, null, stu, N, { col: false });
    b.wall('x', -4.425, 0.15, -0.65, 5.35, F, C, null, pap2, N, { col: false });
    b.wall('z', -5.425, 0.15, -4.35, -0.65, F, C, null, stu, [], { col: false });
    b.wall('z', -5.425, 0.15, -0.55, 4.35, F, A, null, 'planks', [], { col: false });
    b.wall('z', 5.425, 0.15, -0.55, 4.35, F, C, kit, null, E, { col: false });
    b.wall('z', 5.425, 0.15, -4.35, -0.65, F, C, pap2, null, E, { col: false });
    const solid = (ax, c, f, t, op) => b.wall(ax, c, 0.3, f, t, -0.5, ax === 'z' ? 6.4 : A, null, null, op);
    solid('x', 4.5, -5.65, 5.65, [front, ...S]);
    solid('x', -4.5, -5.65, 5.65, N);
    solid('z', -5.5, -4.65, 4.65, []);
    solid('z', 5.5, -4.65, 4.65, on('z', 5.5));
    for (const w of Wn) {
      const r = w.ax === 'x' ? [w.a, w.y0, w.c - 0.05, w.b, w.y1, w.c + 0.05] : [w.c - 0.05, w.y0, w.a, w.c + 0.05, w.y1, w.b];
      const c = P.addBox(...r, 'glass');
      c.noSight = true;
    }
    // ---- перегородки
    const dS = { a: -3.35, b: -2.5, y0: F, y1: F + 2.0 },
      dB = { a: -0.47, b: 0.38, y0: F, y1: F + 2.0 },
      dK = { a: 1.45, b: 2.35, y0: F, y1: F + 2.0 },
      dC = { a: -0.42, b: 0.4, y0: F, y1: F + 1.85 },
      dA = { a: -5.33, b: -4.55, y0: F, y1: F + 1.95 };
    b.wall('x', -0.6, 0.14, -4.45, -0.7, F, C, stu, pap, [dS]);
    b.wall('x', -0.6, 0.14, -0.7, 0.6, F, C, pap2, pap, [dB]);
    b.wall('x', -0.6, 0.14, 0.6, 5.35, F, C, pap2, kit, []);
    b.wall('x', -0.6, 0.14, -5.35, -4.45, F, C, stu, 'planks', []);
    b.wall('z', 0.6, 0.14, -0.53, 4.35, F, C, pap, kit, [dK]);
    b.wall('z', -0.7, 0.14, -4.35, -0.67, F, C, stu, pap2, []);
    b.wall('z', -4.45, 0.12, -0.53, 4.35, F, C, 'planks', pap, [dC, { a: 3.26, b: 4.35, y0: F, y1: F + 2.1 }]);
    b.wall('x', 3.2, 0.1, -5.35, -4.5, F, C, 'planks', 'planks', [dA]);
    // ---- полы и потолки
    const T_ = 0.12;
    b.box('floor2', -4.4, F - T_, -0.6, 0.6, F, 4.4, { skip: 'y', rot: 1 });
    b.box('floor', 0.6, F - T_, -0.6, 5.4, F, 4.4, { skip: 'y' });
    b.box('floor2', -0.7, F - T_, -4.4, 5.4, F, -0.6, { skip: 'y' });
    b.box('floor', -5.4, F - T_, -4.4, -0.7, F, -0.6, { skip: 'y', rot: 1 });
    b.box('planks', -5.4, F - T_, -0.6, -4.4, F, 0.45);
    b.box('planks', -5.4, F - T_, 3.1, -4.4, F, 4.4);
    b.box('planks|ceil', -4.45, C, -4.4, 5.4, C + 0.1, 4.4, { rot: 1 });
    b.box('planks|ceil', -5.4, C, -4.4, -4.45, C + 0.1, -0.6, { rot: 1 });
    b.box('planks|ceil', -5.4, C, 3.1, -4.45, C + 0.1, 4.4, { rot: 1 });
    b.box('floor2|attic', -4.45, C + 0.1, -4.4, 5.4, A, 4.4);
    b.box('floor2|attic', -5.4, C + 0.1, -4.4, -4.45, A, -0.6);
    b.box('floor2|attic', -5.4, C + 0.1, 3.1, -4.45, A, 4.4);
    P.addFloor(-5.6, -4.6, 5.6, 4.6, 0, 'hole');
    P.addFloor(-5.5, -4.5, 5.5, 0.45, F, 'wood');
    P.addFloor(-4.45, 0.45, 5.5, 4.65, F, 'wood');
    P.addFloor(-5.5, 3.1, -4.45, 4.65, F, 'wood');
    P.addFloor(-5.5, -4.5, 5.5, -0.6, A, 'wood');
    P.addFloor(-4.45, -0.6, 5.5, 4.5, A, 'wood');
    P.addFloor(-5.5, 3.1, -4.45, 4.5, A, 'wood');
    P.addFloor(-5.5, -4.5, 5.5, 4.65, B, 'stone');
    P.addFloor(-5.36, -0.6, -4.5, 3.1, A, 'stair', { axis: 'z', y1: F });
    P.addFloor(-5.36, 0.45, -4.5, 3.7, F, 'stair', { axis: 'z', y1: B });
    // балки, плинтусы
    for (const z of [0.9, 2.4, 3.8]) b.box('beam', -4.4, C - 0.16, z - 0.08, 5.35, C, z + 0.08, { rot: 0, skip: 'Y' });
    for (const z of [-3.6, -2.2]) b.box('beam', -5.35, C - 0.16, z - 0.08, 5.35, C, z + 0.08, { skip: 'Y' });
    const pl = (x0, z0, x1, z1) => b.box('paint|plinth', x0, F, z0, x1, F + 0.11, z1);
    const base = (ax, c, f, t, op) => {
      let p = f;
      for (const w of [...op, { a: t, b: t }]) {
        if (w.a - p > 0.05) ax === 'x' ? pl(p, Math.min(c, c), w.a, c + 0.02) : pl(c, p, c + 0.02, w.a);
        p = w.b;
      }
    };
    const pad = w => ({ a: w.a - 0.09, b: w.b + 0.09 });
    base('x', -0.53, -4.39, 0.53, [pad(dS), pad(dB)]);
    base('x', 4.33, -4.39, 0.53, [pad(front)]);
    base('z', 0.51, -0.5, 4.35, [pad(dK)]);
    base('z', -4.39, -0.5, 3.2, [pad(dC)]);
    base('x', -0.53, 0.67, 5.35, []);
    base('x', 4.33, 0.67, 5.35, []);
    base('z', 5.33, -0.5, 4.35, []);
    base('z', 0.67, -0.5, 4.35, [pad(dK)]);
    base('x', -0.69, -0.63, 5.35, [pad(dB)]);
    base('x', -4.35, -0.63, 5.35, []);
    base('z', 5.33, -4.35, -0.67, []);
    base('x', -4.35, -5.35, -0.77, []);
    base('x', -0.69, -5.35, -0.77, [pad(dS)]);
    base('z', -5.35, -4.35, -0.67, []);
    // наличники
    b.frame('x', 4.5, 0.3, front);
    b.frame('x', -0.6, 0.14, dS);
    b.frame('x', -0.6, 0.14, dB);
    b.frame('z', 0.6, 0.14, dK);
    b.frame('z', -4.45, 0.12, dC);
    b.frame('x', 3.2, 0.1, dA);
    // ---- окна
    this.glass = glassMat();
    const gg = [];
    for (const w of Wn) {
      b.frame(w.ax, w.c, 0.34, w, 'paint|frame', 0.09, { sill: 1 });
      const d = 0.03,
        mid = w.m,
        yy = w.y0 + (w.y1 - w.y0) * 0.66,
        bar = (a, bb, y0, y1) =>
          w.ax === 'x'
            ? b.box('paint|frame', a, y0, w.c - d, bb, y1, w.c + d, { rot: bb - a < y1 - y0 })
            : b.box('paint|frame', w.c - d, y0, a, w.c + d, y1, bb, { rot: bb - a < y1 - y0 });
      bar(w.a, w.a + 0.05, w.y0, w.y1);
      bar(w.b - 0.05, w.b, w.y0, w.y1);
      bar(w.a, w.b, w.y0, w.y0 + 0.05);
      bar(w.a, w.b, w.y1 - 0.05, w.y1);
      bar(mid - 0.025, mid + 0.025, w.y0, w.y1);
      bar(w.a, w.b, yy - 0.02, yy + 0.02);
      const m = new T.Mesh(new T.PlaneGeometry(w.w, w.y1 - w.y0), this.glass.clone());
      m.material.userData = { patched: true };
      m.material.onBeforeCompile = this.glass.onBeforeCompile;
      m.material.customProgramCacheKey = this.glass.customProgramCacheKey;
      m.position.set(w.ax === 'x' ? mid : w.c, (w.y0 + w.y1) / 2, w.ax === 'x' ? w.c : mid);
      if (w.ax === 'z') m.rotation.y = Math.PI / 2;
      m.renderOrder = 30;
      m.layers.enable(2);
      g.scene.add(m);
      this.windows.push({ ...w, mesh: m });
      gg.push(m);
    }
    this.shell(b, Wn, front);
    this.atticRoom(b);
    this.cellar(b);
    this.stairs(b);
    this.porch(b);
    const out = b.done({ 'roof|out': mat('roof', { side: T.DoubleSide, patch: { outdoor: 1 } }) });
    this.parts = out;
    for (const k in out) if (/ceil/.test(k)) out[k].castShadow = true;
    // ---- двери
    const D = (n, o) => (this.doors[n] = new Door(g, { name: n, ...o }));
    D('front', { x: -1.75, z: 4.5, y: F, w: 1.0, h: 2.05, ax: 'x', dir: -1, style: 'plank', t: 0.07, both: true });
    D('study', { x: -3.35, z: -0.6, y: F, w: 0.85, h: 2.0, ax: 'x', dir: -1, locked: 'studyKey' });
    D('bedroom', { x: 0.38, z: -0.6, y: F, w: 0.85, h: 2.0, ax: 'x', flip: 1, dir: -1 });
    D('kitchen', { x: 0.6, z: 1.45, y: F, w: 0.9, h: 2.0, ax: 'z', dir: 1 });
    D('basement', { x: -4.45, z: -0.42, y: F, w: 0.82, h: 1.85, ax: 'z', dir: 1, style: 'plank', locked: 'basementKey' });
    D('attic', { x: -5.33, z: 3.2, y: F, w: 0.78, h: 1.95, ax: 'x', dir: 1, locked: 'power' });
    D('cell', { x: 2.2, z: -0.15, y: B, w: 0.9, h: 1.95, ax: 'x', dir: 1, style: 'iron', locked: 'cellKey' });
    this.zones(g.lights);
    const fb = g.engine.fogBoxes;
    fb[0][0].set(-5.5, B - 0.3, -4.5);
    fb[0][1].set(5.5, A, 4.5);
    fb[1][0].set(-5.4, A - 0.1, -2.5);
    fb[1][1].set(5.4, A + 1.45, 2.5);
  }
  zones(L) {
    const z = (n, b, a) => ((this.z ||= {}), (this.z[n] = L.zone(n, b.slice(0, 3), b.slice(3), a)));
    const dim = [0.0085, 0.0098, 0.01];
    z('hall', [-5.45, 0.38, -0.62, 0.6, 3.1, 4.45], dim);
    z('kitchen', [0.6, 0.38, -0.62, 5.45, 3.1, 4.45], dim);
    z('bedroom', [-0.7, 0.38, -4.45, 5.45, 3.1, -0.6], dim);
    z('study', [-5.45, 0.38, -4.45, -0.7, 3.1, -0.6], [0.0072, 0.0085, 0.009]);
    z('attic', [-5.45, 3.1, -4.6, 5.45, 6.3, 4.6], [0.0085, 0.0098, 0.0104]);
    z('cellar', [-5.45, -2.5, -4.45, 5.45, 0.4, 4.45], [0.0058, 0.007, 0.007]);
  }
  shell(b, Wn, front) {
    // сруб: брёвна полуцилиндрами, прерываются на проёмах, концы выпущены на углах
    const R = 0.155,
      step = 0.272,
      n = 13,
      y0 = -0.12,
      seg = 5,
      r = rng(3);
    const log = (ax, c, side, a, e, y, end) => {
      const B_ = b.buf('beam|log'),
        s = 1 / 1.6,
        ph = r() * 5;
      const vv = [];
      for (const x of [a, e])
        for (let k = 0; k <= seg; k++) {
          const t = -Math.PI / 2 + (k / seg) * Math.PI,
            dn = Math.cos(t),
            dy = Math.sin(t),
            o = c + side * dn * R;
          vv.push([
            ax === 'x' ? [x, y + dy * R, o] : [o, y + dy * R, x],
            ax === 'x' ? [0, dy, side * dn] : [side * dn, dy, 0],
            x * s + ph,
            (k / seg) * 0.36 + ph * 0.3,
          ]);
        }
      const q = B_.p.length / 3;
      for (const [p, nn, u, v] of vv) {
        B_.p.push(...p);
        B_.n.push(...nn);
        B_.u.push(v, u);
      }
      const fl = (ax === 'x' ? 1 : -1) * side > 0;
      for (let k = 0; k < seg; k++) {
        const i = q + k,
          j = i + seg + 1;
        fl ? B_.i.push(i, j, i + 1, i + 1, j, j + 1) : B_.i.push(i, i + 1, j, i + 1, j + 1, j);
      }
      if (end)
        for (const [x, sd] of [
          [a, -1],
          [e, 1],
        ]) {
          const q2 = B_.p.length / 3;
          B_.p.push(...(ax === 'x' ? [x, y, c] : [c, y, x]));
          B_.n.push(...(ax === 'x' ? [sd, 0, 0] : [0, 0, sd]));
          B_.u.push(0.5, 0.5);
          for (let k = 0; k <= 10; k++) {
            const t = (k / 10) * 6.283,
              p = c + Math.cos(t) * R;
            B_.p.push(...(ax === 'x' ? [x, y + Math.sin(t) * R, p] : [p, y + Math.sin(t) * R, x]));
            B_.n.push(...(ax === 'x' ? [sd, 0, 0] : [0, 0, sd]));
            B_.u.push(0.5 + Math.cos(t) * 0.1, 0.5 + Math.sin(t) * 0.1);
          }
          for (let k = 1; k <= 10; k++) (ax === 'x' ? -sd : sd) > 0 ? B_.i.push(q2, q2 + k, q2 + k + 1) : B_.i.push(q2, q2 + k + 1, q2 + k);
        }
    };
    for (const [ax, c, side, from, to] of [
      ['x', 4.5, 1, -5.9, 5.9],
      ['x', -4.5, -1, -5.9, 5.9],
      ['z', -5.5, -1, -4.9, 4.9],
      ['z', 5.5, 1, -4.9, 4.9],
    ]) {
      const op = Wn.filter(w => w.ax === ax && w.c === c && w.room !== 'attic').concat(ax === 'x' && c > 0 ? [front] : []);
      for (let i = 0; i < n; i++) {
        const y = y0 + i * step + (ax === 'z' ? step / 2 : 0);
        let p = from;
        const cut = op.filter(w => y + R * 0.6 > w.y0 - 0.02 && y - R * 0.6 < w.y1 + 0.02).sort((u, v) => u.a - v.a);
        for (const w of cut) {
          log(ax, c + side * 0.02, side, p, w.a - 0.06, y, p === from);
          p = w.b + 0.06;
        }
        log(ax, c + side * 0.02, side, p, to, y, true);
      }
      const bk = (a, e, ya, yb) =>
        ax === 'x'
          ? b.box('beam|log', a, ya, Math.min(c, c + side * 0.06), e, yb, Math.max(c, c + side * 0.06))
          : b.box('beam|log', Math.min(c, c + side * 0.06), ya, a, Math.max(c, c + side * 0.06), yb, e);
      let p = from + 0.4;
      const all = op.slice().sort((u, v) => u.a - v.a);
      for (const w of all) {
        bk(p, w.a, -0.4, A);
        bk(w.a, w.b, -0.4, w.y0);
        bk(w.a, w.b, w.y1, A);
        p = w.b;
      }
      bk(p, to - 0.4, -0.4, A);
    }
    // отмостка
    b.box('concrete2|skirt', -6.15, -0.6, 4.4, 6.15, 0.035, 5.05);
    b.box('concrete2|skirt', -6.15, -0.6, -5.05, 6.15, 0.035, -4.4);
    b.box('concrete2|skirt', -6.15, -0.6, -4.4, -5.45, 0.035, 4.4);
    b.box('concrete2|skirt', 5.45, -0.6, -4.4, 6.15, 0.035, 4.4);
    // крыша
    const Rg = HOUSE.ridge,
      ez = 5.25,
      ey = A - 0.28,
      ex = 6.15;
    const slope = s => {
      b.quad(
        'roof|out',
        s > 0
          ? [
              [-ex, ey, ez],
              [ex, ey, ez],
              [ex, Rg, 0],
              [-ex, Rg, 0],
            ]
          : [
              [ex, ey, -ez],
              [-ex, ey, -ez],
              [-ex, Rg, 0],
              [ex, Rg, 0],
            ]
      );
      const d = 0.09;
      b.quad(
        'planks|under',
        s > 0
          ? [
              [ex, ey - d, ez],
              [-ex, ey - d, ez],
              [-ex, Rg - d, 0],
              [ex, Rg - d, 0],
            ]
          : [
              [-ex, ey - d, -ez],
              [ex, ey - d, -ez],
              [ex, Rg - d, 0],
              [-ex, Rg - d, 0],
            ]
      );
      b.box('paint|fascia', -ex, ey - 0.16, s > 0 ? ez - 0.03 : -ez, ex, ey + 0.02, s > 0 ? ez : -ez + 0.03);
    };
    slope(1);
    slope(-1);
    const k = (Rg - ey) / ez;
    for (const x of [-5.62, 5.62])
      for (const s of [-1, 1]) {
        const z0 = 0,
          z1 = 4.72 * s,
          yT = Rg - 0.1,
          yB = Rg - 0.1 - k * 4.72;
        if (x > 0) {
          // фронтон с окном
          const w = 0.45,
            y0_ = A + 0.7,
            y1_ = A + 1.7;
          const P1 = [
            [x, 3.12, z1],
            [x, 3.12, w * s],
            [x, yT - k * w, w * s],
            [x, yB, z1],
          ];
          b.quad('planks|gable', s > 0 ? [P1[1], P1[0], P1[3], P1[2]].reverse() : [P1[1], P1[0], P1[3], P1[2]], { rot: 1, double: 1 });
          if (s > 0) {
            b.box('planks|gable', x - 0.02, 3.12, -w, x + 0.02, y0_, w, { rot: 1 });
            b.box('planks|gable', x - 0.02, y1_, -w, x + 0.02, yT - k * w, w, { rot: 1 });
            b.tri('planks|gable', [
              [x, yT - k * w, w],
              [x, yT - k * w, -w],
              [x, yT, 0],
            ]);
            b.tri('planks|gable', [
              [x, yT - k * w, -w],
              [x, yT - k * w, w],
              [x, yT, 0],
            ]);
          }
        } else
          b.quad(
            'planks|gable',
            s > 0
              ? [
                  [x, 3.12, z0],
                  [x, 3.12, z1],
                  [x, yB, z1],
                  [x, yT, z0],
                ]
              : [
                  [x, 3.12, z1],
                  [x, 3.12, z0],
                  [x, yT, z0],
                  [x, yB, z1],
                ],
            { rot: 1, double: 1 }
          );
        const e = x < 0 ? -ex : ex;
        b.quad(
          'paint|fascia',
          s > 0
            ? [
                [e, ey - 0.2, ez],
                [e, Rg - 0.2, 0],
                [e, Rg + 0.03, 0],
                [e, ey + 0.03, ez],
              ]
            : [
                [e, Rg - 0.2, 0],
                [e, ey - 0.2, -ez],
                [e, ey + 0.03, -ez],
                [e, Rg + 0.03, 0],
              ],
          { double: 1 }
        );
      }
    b.box('beam|ridge', -ex, Rg - 0.02, -0.12, ex, Rg + 0.05, 0.12);
    b.box('plaster|chimney', 1.6, A, -1.5, 2.25, Rg + 1.0, -0.85);
    b.box('concrete|chimney', 1.52, Rg + 1.0, -1.58, 2.33, Rg + 1.12, -0.77);
    this.g.phys.addBox(1.6, A, -1.5, 2.25, 6, -0.85, 'wall');
  }
  atticRoom(b) {
    const P = this.g.phys,
      Rg = HOUSE.ridge,
      ez = 5.25,
      ey = A - 0.28,
      k = (Rg - ey) / ez;
    for (const x of [-4.2, -2.4, -0.6, 1.2, 3.0, 4.6]) {
      for (const s of [-1, 1]) {
        const L = 4.5,
          a = Math.atan2(k, 1),
          m = new T.Matrix4().makeRotationX(s * a).setPosition(x, Rg - 0.17, 0);
        b.box('beam|rafter', -0.05, -0.13, s > 0 ? 0 : -L * 1.18, 0.05, 0, s > 0 ? L * 1.18 : 0, { m });
      }
      b.box('beam|rafter', x - 0.05, A + 1.93, -1.75, x + 0.05, A + 2.05, 1.75);
    }
    // низкие края чердака непроходимы
    P.addBox(-5.4, A, 2.95, 5.4, 6, 4.5, 'eave');
    P.addBox(-5.4, A, -4.5, 5.4, 6, -2.95, 'eave');
    // ограждение проёма
    P.addBox(-4.53, A, -0.45, -4.45, A + 0.9, 2.95, 'rail');
    for (const z of [-0.4, 0.7, 1.8, 2.9]) b.box('beam|rail', -4.52, A, z - 0.04, -4.44, A + 0.88, z + 0.04, { rot: 1 });
    b.box('beam|rail', -4.53, A + 0.84, -0.45, -4.43, A + 0.92, 2.95);
    b.box('beam|rail', -4.51, A + 0.42, -0.45, -4.45, A + 0.5, 2.95);
  }
  cellar(b) {
    const P = this.g.phys,
      y1 = F - 0.12;
    b.box('concrete2|cellar', -5.5, B - 0.15, -4.5, 5.5, B, 4.5, { skip: 'y' });
    const w = (ax, c, f, t, M1, M2, op = [], h = 0.16) => b.wall(ax, c, h, f, t, B, y1, M1, M2, op);
    w('x', 4.42, -5.45, 5.45, 'concrete|cellar', null);
    w('z', -5.42, -0.7, 4.45, null, 'concrete|cellar');
    w('z', 5.42, -4.45, 4.45, 'concrete|cellar', null);
    w('x', -0.62, -5.4, -4.4, null, 'concrete|cellar');
    w('z', -4.45, -0.65, 4.35, 'concrete|cellar', 'concrete|cellar', [{ a: 3.45, b: 4.35, y0: B, y1: B + 2.05 }]);
    w('x', -0.15, -4.4, 5.4, 'concrete|cellar', 'concrete|cellar', [{ a: 2.2, b: 3.1, y0: B, y1: B + 1.95 }]);
    w('z', 1.05, -4.4, -0.2, 'concrete|cellar', 'concrete|cellar');
    w('x', -4.42, 1.0, 5.4, null, 'concrete|cellar');
    b.box('planks|cellar', -4.45, y1 - 0.02, -4.4, 5.45, y1, 4.45, { skip: 'Y' });
    b.box('planks|cellar', -5.45, y1 - 0.02, 3.1, -4.45, y1, 4.45, { skip: 'Y' });
    for (const x of [-3.4, -1.7, 0, 1.7, 3.4, 4.9]) b.box('beam|cellar', x - 0.08, y1 - 0.18, x > 1.1 ? -4.4 : -0.1, x + 0.08, y1, 4.4, { rot: 1 });
    b.frame('x', -0.15, 0.16, { a: 2.2, b: 3.1, y0: B, y1: B + 1.95 }, 'rust|cellar', 0.07);
    for (const [x, z] of [
      [-1.6, 2.2],
      [2.0, 2.2],
    ]) {
      b.box('beam|cellar', x - 0.09, B, z - 0.09, x + 0.09, y1 - 0.16, z + 0.09, { rot: 1 });
      P.addBox(x - 0.09, B, z - 0.09, x + 0.09, y1, z + 0.09, 'post');
    }
    b.box('beam|cellar', -4.4, y1 - 0.34, 2.1, 5.4, y1 - 0.17, 2.3);
  }
  stairs(b) {
    const n = 11,
      z0 = 3.1,
      z1 = -0.6;
    for (let i = 0; i < n; i++) {
      const za = z0 + ((z1 - z0) * i) / n,
        zb = z0 + ((z1 - z0) * (i + 1)) / n,
        y = F + ((A - F) * (i + 1)) / n;
      b.box('floor2|stair', -5.35, y - 0.045, zb - 0.0, -4.5, y, za + 0.03);
      b.box('floor2|stair', -5.35, y - (A - F) / n - 0.02, za - 0.02, -4.5, y - 0.04, za, { rot: 0 });
    }
    const s = [
      [-5.35, F - 0.13, z0 + 0.05],
      [-4.5, F - 0.13, z0 + 0.05],
      [-4.5, A - 0.15, z1 + 0.02],
      [-5.35, A - 0.15, z1 + 0.02],
    ];
    b.quad('planks|cellar', [s[0], s[1], s[2], s[3]].reverse(), { double: 1 });
    const m = 11;
    for (let i = 0; i < m; i++) {
      const za = 0.45 + (3.25 * i) / m,
        zb = 0.45 + (3.25 * (i + 1)) / m,
        y = F + ((B - F) * (i + 1)) / m;
      b.box('beam|cellar', -5.34, y - 0.05, za - 0.02, -4.52, y, zb);
      b.box('beam|cellar', -5.34, y, za - 0.02, -4.52, y + (F - B) / m - 0.05, za + 0.005);
    }
    this.g.phys.addBox(-5.35, B, 0.45, -4.5, 0.2, 2.0, 'understair').noNav = true;
    this.g.phys.all.at(-1).on = false;
  }
  porch(b) {
    const P = this.g.phys,
      x0 = -2.35,
      x1 = -0.15,
      z1 = 6.05;
    b.box('floor|porch', x0, F - 0.1, 4.6, x1, F - 0.02, z1, { rot: 1 });
    b.box('beam|porch', x0, 0, z1 - 0.12, x1, F - 0.1, z1 - 0.02);
    b.box('beam|porch', x0, 0, 4.6, x0 + 0.1, F - 0.1, z1);
    b.box('beam|porch', x1 - 0.1, 0, 4.6, x1, F - 0.1, z1);
    b.box('floor|porch', x0 + 0.3, 0.12, z1, x1 - 0.3, 0.19, z1 + 0.34);
    b.box('beam|porch', x0 + 0.3, -0.2, z1 + 0.02, x1 - 0.3, 0.12, z1 + 0.3);
    P.addFloor(x0, 4.4, x1, z1, F - 0.02, 'wood');
    P.addFloor(x0 + 0.3, z1, x1 - 0.3, z1 + 0.36, 0.19, 'wood');
    for (const x of [x0 + 0.08, x1 - 0.08]) {
      b.box('beam|porch', x - 0.07, F - 0.1, z1 - 0.2, x + 0.07, 2.75, z1 - 0.06, { rot: 1 });
      P.addBox(x - 0.07, 0, z1 - 0.2, x + 0.07, 2.7, z1 - 0.06, 'post');
      b.box('beam|porch', x - 0.04, F + 0.78, 4.65, x + 0.04, F + 0.86, z1 - 0.15);
      b.box('beam|porch', x - 0.03, F + 0.38, 4.65, x + 0.03, F + 0.44, z1 - 0.15);
      P.addBox(x - 0.05, 0, 4.6, x + 0.05, F + 0.86, z1 - 0.1, 'rail');
    }
    const a = [
      [x0 - 0.3, 2.62, z1 + 0.35],
      [x1 + 0.3, 2.62, z1 + 0.35],
      [x1 + 0.3, 3.05, 4.62],
      [x0 - 0.3, 3.05, 4.62],
    ];
    b.quad('roof|out', a);
    b.quad('planks|porch', a.map(p => [p[0], p[1] - 0.05, p[2]]).reverse());
    b.box('beam|porch', x0 - 0.1, 2.58, z1 - 0.2, x1 + 0.1, 2.7, z1 - 0.06);
    this.g.engine.fogBoxes;
  }
}
