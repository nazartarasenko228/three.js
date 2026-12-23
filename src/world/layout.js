// План местности: тропы, поляны, высоты. Метры, x — восток, z — юг, y — вверх.
import { clamp, lerp, smooth, fbm2, noise2, polyDist, curve } from '../core/util.js';

export const F = 0.45; // уровень пола дома
export const HOUSE = { x0: -5.5, x1: 5.5, z0: -4.5, z1: 4.5, ceil: 3.0, attic: 3.25, ridge: 6.35, base: -2.25 };
export const ROAD_Z = 70;
export const CAR = { x: 2.2, z: 63.6, yaw: 2.35, y: 0 }; // машина в кювете, капотом к лесу
export const SHED = { x: 26, z: -4, w: 6.4, d: 5.2, y: 0.3 };
export const WELL = { x: -16.5, z: 6.5 };
export const TOWER = { x: -15.5, z: -63, booth: { x: -9.2, z: -58.5, w: 2.8, d: 2.5 } };
export const BOUNDS = { x0: -47, x1: 47, z0: -80, z1: 76 };
export const AREA = { x0: -78, x1: 78, z0: -108, z1: 104 }; // терраин с запасом под туман

export const PATHS = {
  main: curve([
    [2.5, 60.5],
    [-3.5, 53],
    [5.5, 42],
    [2.5, 29],
    [-4, 18],
    [-1.4, 9.5],
    [-1.2, 6.2],
  ]),
  shed: curve([
    [-1.4, 8.6],
    [8, 9.5],
    [16, 6.5],
    [21, 1.6],
    [25.2, 0.2],
  ]),
  well: curve([
    [-2, 8.8],
    [-8.5, 9.4],
    [-14.8, 7.4],
  ]),
  tower: curve([
    [-14.6, 7.6],
    [-20.5, 0],
    [-21.5, -14],
    [-13, -27],
    [-19, -41],
    [-13, -51],
    [-10, -55.8],
  ]),
};
const all = Object.values(PATHS);
export function pathDist(x, z) {
  let d = 1e9;
  for (const p of all) d = Math.min(d, polyDist(x, z, p));
  return d;
}

const FLAT = [
  [0, 0, 9.5, 17, 0],
  [SHED.x, SHED.z, 5.2, 10, SHED.y - 0.06],
  [WELL.x, WELL.z, 3, 7, -0.1],
  [-12.6, -61, 8, 14, 1.5],
];

export function heightAt(x, z) {
  // крупная форма: лёгкий подъём к вышке, склоны по краям карты
  let big = lerp(0, 1.5, smooth(-20, -56, z)) + lerp(0, 0.55, smooth(22, 62, z)) + (fbm2(x * 0.03 + 5, z * 0.03 + 2, 2) - 0.5) * 2.2;
  const edge = Math.max(smooth(40, 74, Math.abs(x)), smooth(-74, -104, z));
  const nearRoad = smooth(26, 10, Math.abs(z - ROAD_Z));
  big += edge * (1 - nearRoad) * (5 + 4 * noise2(x * 0.06, z * 0.06));
  let small = (fbm2(x * 0.22 + 40, z * 0.22 + 11, 3) - 0.5) * 1.15;
  const pd = pathDist(x, z),
    pw = smooth(3.6, 1.0, pd);
  small *= 1 - 0.85 * pw;
  let h = big + small - 0.1 * smooth(1.6, 0.4, pd);
  for (const [fx, fz, r0, r1, y] of FLAT) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < r1) h = lerp(h, y + (noise2(x * 0.8, z * 0.8) - 0.5) * 0.07 * smooth(r0 * 0.6, r0, d), smooth(r1, r0, d));
  }
  // дорога: насыпь, обочина, кюветы
  const r = Math.abs(z - ROAD_Z + Math.sin(x * 0.02) * 0.6),
    top = 0.95 + Math.sin(x * 0.013) * 0.25;
  if (r < 15) {
    const crown = top - 0.012 * r * r * 0.35,
      ditch = top - 1.35;
    let p = r < 3.6 ? crown : r < 6.6 ? lerp(crown, ditch, smooth(3.6, 6.6, r)) : lerp(ditch, h, smooth(6.8, 14, r));
    if (r >= 3.6) p += small * 0.35 * smooth(3.6, 6, r);
    h = p;
  }
  return h;
}

// Состав почвы: x — грязь/тропа, y — мох, z — листва, w — дорога; остальное хвоя.
export function groundMix(x, z, pd = pathDist(x, z)) {
  const n = fbm2(x * 0.35, z * 0.35, 3),
    r = Math.abs(z - ROAD_Z + Math.sin(x * 0.02) * 0.6);
  const road = smooth(3.7, 3.1, r + (n - 0.5) * 0.7);
  let mud = smooth(1.75, 0.55, pd + (n - 0.5) * 1.5);
  mud = Math.max(mud, smooth(7.0, 5.6, r) * smooth(4.4, 5.4, r) * 0.9 * smooth(0.35, 0.6, n + 0.1), smooth(4.8, 3.6, r) * (1 - road) * 0.8);
  mud = Math.max(mud, smooth(8.3, 6.6, Math.max(Math.abs(x) - 0.4, Math.abs(z) + 1.0)) * 0.75);
  mud = Math.max(mud, smooth(5.2, 3.2, Math.max(Math.abs(x - SHED.x), Math.abs(z - SHED.z))) * 0.9);
  mud = Math.max(mud, smooth(3.2, 1.6, Math.hypot(x - WELL.x, z - WELL.z)) * 0.9, smooth(4, 2, Math.hypot(x - CAR.x, z - CAR.z)) * 0.9);
  const moss = smooth(0.52, 0.66, fbm2(x * 0.13 + 9, z * 0.13 + 31, 3)) * (1 - mud),
    leaves = smooth(0.46, 0.62, fbm2(x * 0.19 + 70, z * 0.19 + 3, 3)) * (1 - moss) * (1 - mud * 0.6);
  return [mud * (1 - road), moss * (1 - road), leaves * (1 - road * 0.85), road];
}

// Просвет от ворот сарая к дому: после запуска генератора видно, что в окнах загорелся свет.
export const inSight = (x, z) => x > 6 && x < 25 && Math.abs(z - lerp(2.3, 1.4, (x - 6) / 19)) < 2.6;
// Можно ли здесь ставить дерево: pad — радиус свободного места.
export function freeForTree(x, z, pad) {
  if (Math.max(Math.abs(x) - 5.5, Math.abs(z) - 4.5) < 5.2 + pad) return false;
  if (z > 4 && z < 20 && Math.abs(x + 1.5) < 4 + pad) return false;
  if (Math.max(Math.abs(x - SHED.x) - 3.2, Math.abs(z - SHED.z) - 2.6) < 2.2 + pad) return false;
  if (Math.hypot(x - WELL.x, z - WELL.z) < 3.4 + pad) return false;
  if (Math.max(Math.abs(x + 12.6) - 7.5, Math.abs(z + 61) - 6) < pad + 0.5) return false;
  if (Math.abs(z - ROAD_Z) < 6.2 + pad) return false;
  if (Math.hypot(x - CAR.x, z - CAR.z) < 5 + pad) return false;
  return pathDist(x, z) > 1.7 + pad;
}
export { clamp };
