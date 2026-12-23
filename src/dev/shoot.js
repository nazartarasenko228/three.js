// Фотостудия: снимает фотографии для записок моделями игры. Запускается командой «npm run photos» при включённом «npm run dev», в сборку не входит.
import * as T from 'three';
import { U } from '../core/materials.js';
import { rng } from '../core/util.js';

export function shoot(g) {
  const P = g.papers,
    { egor, lera, creature } = g.actors,
    W = 640,
    H = 460,
    rt = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType, colorSpace: T.LinearSRGBColorSpace }),
    cam = new T.PerspectiveCamera(42, W / H, 0.05, 120);
  cam.layers.enable(2);
  const L = g.lights,
    old = { boost: L.boost, I: L.moonI, dir: L.moonDir.clone() };
  const keep = [U.uSky, U.uGround, U.uFogCol].map(u => u.value.clone()),
    dawn = g.weather.sky.material.uniforms.uDawn;
  const show = (a, x, z, yaw, clip, t, h = 1, y = null) => {
    a.show();
    a.play(clip, 0);
    a.mix.setTime(t);
    a.place(x, y ?? g.phys.floorAt(x, z, 2).y, z, yaw);
    a.root.scale.setScalar(h);
    a.lookAt(null);
  };
  const eyeV = new T.Vector3();
  const snap = (name, p, t, o = {}) => {
    cam.position.set(...p);
    cam.up.set(o.tilt || 0, 1, 0);
    cam.lookAt(...t);
    cam.fov = o.fov || 42;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    eyeV.set(...p);
    const day = o.day ?? 1;
    U.uSky.value.set(0.3, 0.33, 0.35).multiplyScalar(day * 1.5);
    U.uGround.value.set(0.14, 0.13, 0.11).multiplyScalar(day);
    U.uFogCol.value.set(0.42, 0.45, 0.46).multiplyScalar(day);
    dawn.value = day > 0.4 ? 1 : 0;
    L.moonDir.set(...(o.sun || [0.5, 0.75, 0.6])).normalize();
    L.moonI = 1.4 * day;
    L.boost = 0;
    g.engine.frame = 1;
    U.uEye.value.copy(eyeV);
    L.update(
      0.001,
      eyeV,
      o.flash ? { k: 1, I: 5.5, pos: eyeV.clone(), dir: new T.Vector3(...t).sub(eyeV).normalize(), angle: 0.9, hit: null, hitD: 3, box: null } : null
    );
    if (o.flash) L.torch.angle = 0.95;
    g.forest.update(cam);
    g.vis.update(eyeV);
    g.weather.sky.position.copy(eyeV);
    for (const a of [egor, lera, creature]) a.root.updateMatrixWorld(true);
    g.scene.updateMatrixWorld(true);
    g.engine.auxEye = eyeV;
    g.engine.r.shadowMap.needsUpdate = true;
    const au = g.engine.r.shadowMap.autoUpdate;
    g.engine.shadowPass?.();
    g.engine.aux(rt, cam, day > 0.4 ? 0.35 : 1);
    g.engine.r.shadowMap.autoUpdate = au;
    g.engine.auxEye = null;
    const buf = new Uint16Array(W * H * 4);
    g.engine.r.readRenderTargetPixels(rt, 0, 0, W, H, buf);
    const [c, x] = P.canvas(W, H),
      im = x.createImageData(W, H),
      hf = T.DataUtils.fromHalfFloat,
      r = rng(name.length * 77 + 3),
      ex = o.ex ?? 1.15;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = ((H - 1 - j) * W + i) * 4,
          q = (j * W + i) * 4;
        let R = hf(buf[k]) * ex,
          G = hf(buf[k + 1]) * ex,
          B = hf(buf[k + 2]) * ex;
        const tn = v => Math.pow(Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)), 1 / 2.2);
        R = tn(R);
        G = tn(G);
        B = tn(B);
        const v = 1 - 0.55 * (((i / W - 0.5) ** 2 + (j / H - 0.5) ** 2) * 2.2),
          n = (r() - 0.5) * 0.09;
        if (o.color) {
          im.data[q] = (R * 1.04 * 0.94 + 0.05 + n) * v * 255;
          im.data[q + 1] = (G * 0.94 + 0.04 + n) * v * 255;
          im.data[q + 2] = (B * 0.84 + 0.05 + n) * v * 255;
        } else {
          let l = R * 0.35 + G * 0.52 + B * 0.13;
          l = (0.1 + l * 0.86 + n) * v;
          im.data[q] = l * 250;
          im.data[q + 1] = l * 222;
          im.data[q + 2] = l * 178;
        }
        im.data[q + 3] = 255;
      }
    x.putImageData(im, 0, 0);
    if (o.smear) {
      // лицо поплыло: вертикальная протяжка с мягким краем
      const h = lera
          .headPos()
          .add(new T.Vector3(0, 0.06, 0))
          .project(cam),
        sx = (h.x * 0.5 + 0.5) * W,
        sy = (0.5 - h.y * 0.5) * H,
        R = o.smear,
        [t, y] = P.canvas(W, H);
      for (let k = 0; k < 40; k++) {
        y.globalAlpha = 1 / (k + 1);
        y.drawImage(c, (r() - 0.5) * 10, (r() - 0.35) * R * 1.5);
      }
      y.globalAlpha = 1;
      y.globalCompositeOperation = 'destination-in';
      y.setTransform(1, 0, 0, 1.45, sx, sy);
      const m = y.createRadialGradient(0, 0, R * 0.45, 0, 0, R);
      m.addColorStop(0, '#000');
      m.addColorStop(1, 'rgba(0,0,0,0)');
      y.fillStyle = m;
      y.fillRect(-W, -H, W * 2, H * 2);
      x.drawImage(t, 0, 0);
    }
    for (let k = 0; k < 14; k++) {
      x.strokeStyle = `rgba(235,225,200,${r() * 0.3})`;
      x.lineWidth = r() * 1.6;
      const a = r() * W,
        b = r() * H;
      x.beginPath();
      x.moveTo(a, b);
      x.lineTo(a + r() * 90 - 45, b + r() * 60 - 30);
      x.stroke();
    }
    P.photos[name] = c;
  };
  const off = () => {
    for (const a of [egor, lera, creature]) {
      a.show(false);
      a.root.scale.setScalar(1);
    }
  };
  const kid = (x, z, yaw, h, clip = 'StandingPose', t = 0.4) => {
    show(lera, x, z, yaw, clip, t, h);
    lera.bone('neck_01').scale.setScalar(1.3);
    lera.hood.visible = true;
  };
  const unkid = () => {
    lera.bone('neck_01').scale.setScalar(1);
    lera.hood.visible = false;
  };
  P.band.visible = false;
  kid(-1.0, 8.2, 0.1, 0.56);
  snap('p78', [-0.4, 0.95, 10.4], [-0.95, 0.62, 8.2], { fov: 38 });
  off();
  kid(-16.4 + 2.6, 8.6, 0.5, 0.68, 'Idle', 2);
  snap('p81', [-12.9, 1.15, 11.3], [-13.7, 0.75, 8.6], { fov: 36, sun: [0.3, 0.8, 0.8] });
  off();
  kid(-0.75, 7.6, 0.15, 0.76);
  show(egor, -1.45, 7.5, 0.1, 'stand', 0.3);
  snap('p83', [-0.9, 1.35, 11.0], [-1.05, 1.0, 7.5], { fov: 38 });
  off();
  kid(-0.75, 7.6, 0.15, 0.76);
  show(egor, -1.75, 7.35, 0.25, 'stand', 0.8);
  snap('p84', [-0.9, 1.35, 11.0], [-1.05, 1.0, 7.5], { fov: 38, ex: 0.72, smear: 30 });
  off();
  unkid();
  show(lera, 6.8, 12.0, 0.2, 'StandingPose', 0.3);
  snap('missing', [7.2, 1.52, 13.5], [6.8, 1.46, 12.0], { fov: 30, sun: [0.2, 0.6, 0.9] });
  off();
  const band = P.band;
  band.visible = true;
  show(lera, -14.6, 7.6, 0.55, 'Idle', 3);
  snap('bandage', [-13.9, 1.35, 9.4], [-14.55, 1.05, 7.6], { fov: 44, color: 1, day: 0.1, flash: 1, ex: 1.6 });
  off();
  band.visible = false;
  {
    const c = g.furnish.car,
      a = new T.Vector3(1.75, 1.35, 0.9).applyMatrix4(c.matrixWorld),
      b = new T.Vector3(0.2, 0.85, 0.05).applyMatrix4(c.matrixWorld);
    snap('pcar', a.toArray(), b.toArray(), { fov: 50, color: 1, day: 0.05, flash: 1, ex: 1.5, tilt: 0.12 });
  }
  L.moonDir.copy(old.dir);
  L.moonI = old.I;
  L.boost = 0;
  [U.uSky, U.uGround, U.uFogCol].forEach((u, i) => u.value.copy(keep[i]));
  dawn.value = 0;
  g.engine.frame = 0;
  rt.dispose();
  L.keyLamp = null;
  return Object.fromEntries(Object.entries(P.photos).map(([k, c]) => [k, c.toDataURL('image/jpeg', 0.88)]));
}
