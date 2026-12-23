// Катсцены: живое меню, дорога и авария, отъезд, две концовки.
import * as T from 'three';
import { ROAD_Z, heightAt } from '../world/layout.js';
import { clamp, damp, lerp, smooth } from '../core/util.js';
import { plain, patch } from '../core/materials.js';
import { box } from '../world/build.js';
import { fresh } from './story.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  UP = V(0, 1, 0);
const roadZ = x => ROAD_Z - Math.sin(x * 0.02) * 0.6;
export class Scenes {
  constructor(g) {
    this.g = g;
    this.on = null;
    this.menu = false;
    const c = (this.car = g.furnish.car);
    this.home = { p: c.position.clone(), r: c.rotation.clone() };
    g.set.restoreCar = () => {
      c.position.copy(this.home.p);
      c.rotation.copy(this.home.r);
      this.dash(false);
      this.wipe(0);
      this.inside(false);
      g.set.car.userData.hidden = false;
      this.noTrees = false;
    };
    // фары: один теневой прожектор вместо двух
    this.head = g.lights.lamp({
      name: 'headlights',
      pos: [0, 0, 0],
      color: 0xffe2b4,
      I: 0,
      R: 4,
      box: null,
      flick: 0,
      bounce: 0,
      on: false,
      spot: { dir: V(0, 0, 1), angle: 0.62, pen: 0.55, I: 210, R: 58, decay: 1.35, only: 1, vol: 0.3, rain: 1 },
    });
    this.dl = g.lights.lamp({ name: 'dash', pos: [0, 0, 0], color: 0xffb468, I: 0.42, R: 1.7, box: null, flick: 0.04, bounce: 0, on: false });
    const lampM = (this.lampM = plain(0x2a2620, { emissive: 0xffe0a8, emissiveIntensity: 0 }));
    for (const s of [-0.58, 0.58]) {
      const l = new T.Mesh(new T.CircleGeometry(0.085, 24), lampM);
      l.position.set(s, 0.66, 2.0);
      l.castShadow = false;
      c.add(l);
    }
    // шкала приборов и дворники
    const gl = (this.gauge = patch(
      new T.MeshStandardMaterial({ map: g.papers.tex(this.gauges()), roughness: 0.4, emissiveMap: null, emissive: 0xff9a4a, emissiveIntensity: 0 }),
      { wet: 0 }
    ));
    gl.emissiveMap = gl.map;
    const gm = (this.gm = new T.Mesh(new T.PlaneGeometry(0.34, 0.115), gl));
    gm.castShadow = false;
    c.add(gm);
    this.wheel();
    this.glassMat = patch(
      new T.MeshStandardMaterial({ color: 0x060a0b, roughness: 0.08, transparent: true, depthWrite: false, side: T.DoubleSide }),
      {
        key: 'carglass',
        wet: 0,
        fragPars: 'uniform float uRain; uniform float uIn; vec2 gGl;',
        fragN: 'normal = normalize( normal + vec3( gGl * 2.5, 0. ) );',
        extra: { uIn: { value: 0 } },
        frag: `{ vec3 lp = vWPos * 9.; vec2 q = vec2( lp.x + lp.z, lp.y * 1.4 ); vec2 id = floor( q * 2.2 ); vec2 h = fract( sin( vec2( dot( id, vec2( 12.98, 78.23 ) ), dot( id, vec2( 39.34, 11.13 ) ) ) ) * 43758.5 ); vec2 f = fract( q * 2.2 ) - h * .7 - .15; float life = fract( uTimeF * ( .35 + h.x * .5 ) + h.y ); float dr = smoothstep( .16 * ( 1. - life * .5 ), .02, length( f ) ) * step( .35, h.x ) * uRain; float dirt = texture2D( uNoise, vWPos.xy * .8 + vWPos.z ).r; diffuseColor.a = mix( .62, .05 + dirt * .07, uIn ) + dr * .22; diffuseColor.rgb = mix( vec3( .012, .018, .02 ), vec3( .20, .24, .25 ), dr * .55 + dirt * .06 ); gGl = f * dr; roughnessFactor = .08 + dirt * .2; }`,
      }
    );
    for (const m of g.set.glassCar) m.material = this.glassMat;
    const st = this.seatRig(g.actors.lera);
    this.seat = st;
    g.updaters.push(dt => this.tick(dt));
    this.camK = V();
  }
  // руль; кисти держатся за обод, даже когда водитель поворачивает голову
  wheel() {
    const W = (this.rul = new T.Group()),
      bk = plain(0x0d0c0b, { roughness: 0.38 }),
      mt = plain(0x2b2a28, { roughness: 0.35, metalness: 0.6 }),
      R = 0.182;
    const add = (g, m, x, y, z, rx = 0, rz = 0) => {
      const k = new T.Mesh(g, m);
      k.position.set(x, y, z);
      k.rotation.set(rx, 0, rz);
      k.castShadow = k.receiveShadow = true;
      W.add(k);
      return k;
    };
    add(new T.TorusGeometry(R, 0.0125, 14, 64), bk, 0, 0, 0);
    add(new T.CylinderGeometry(0.036, 0.046, 0.03, 28), bk, 0, -0.01, -0.012, Math.PI / 2);
    for (const s of [-1, 1]) add(box(R, 0.024, 0.01, mt).geometry, mt, s * R * 0.52, -0.028, -0.004, 0, s * 0.22);
    add(new T.CylinderGeometry(0.022, 0.026, 0.42, 16), bk, 0, -0.02, 0.21, Math.PI / 2);
    W.position.set(0.36, 0.845, 0.41);
    W.rotation.set(0.5, 0, 0);
    W.rotation.order = 'YXZ';
    this.car.add(W);
    this.R = R;
  }
  // позы кистей в системе камеры для хвата руля
  grip() {
    const cam = this.g.engine.cam,
      H = this.g.player.hands,
      inv = cam.matrixWorld.clone().invert(),
      qi = cam
        .getWorldQuaternion(new T.Quaternion())
        .invert()
        .multiply(this.car.getWorldQuaternion(new T.Quaternion()).multiply(new T.Quaternion().setFromAxisAngle(UP, Math.PI)));
    const out = {};
    this.rul.updateWorldMatrix(true, false);
    for (const [k, s] of [
      ['wheelL', 1],
      ['wheelR', -1],
    ]) {
      const a = 0.42,
        rim = V(s * Math.cos(a) * this.R, Math.sin(a) * this.R, 0)
          .applyMatrix4(this.rul.matrixWorld)
          .applyMatrix4(inv),
        f = V(-s * -0.3, 0.52, -0.8)
          .normalize()
          .applyQuaternion(qi),
        b = V(s * -0.66, 0.62, 0.42)
          .normalize()
          .applyQuaternion(qi);
      const p = rim.addScaledVector(f, -0.086).addScaledVector(b, 0.03);
      out[k] = { p: p.toArray(), f: f.toArray(), b: b.toArray(), c: [1.15, 1.2, 1.25, 1.25], th: 0.8 };
    }
    H.over = out;
  }
  gauges() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 172;
    const x = c.getContext('2d');
    x.fillStyle = '#050403';
    x.fillRect(0, 0, 512, 172);
    x.strokeStyle = x.fillStyle = '#d8a060';
    x.textAlign = 'center';
    x.font = '15px Arial';
    for (const [cx, n, st, u] of [
      [130, 9, 20, 'км/ч'],
      [382, 8, 10, 'об/мин'],
    ]) {
      for (let i = 0; i < n; i++) {
        const a = -2.2 + (i / (n - 1)) * 4.4;
        x.lineWidth = 3;
        x.beginPath();
        x.moveTo(cx + Math.sin(a) * 74, 88 - Math.cos(a) * 74);
        x.lineTo(cx + Math.sin(a) * 62, 88 - Math.cos(a) * 62);
        x.stroke();
        x.fillText(String(i * st), cx + Math.sin(a) * 48, 93 - Math.cos(a) * 48);
      }
      x.fillText(u, cx, 140);
      x.strokeStyle = '#ff5a28';
      x.lineWidth = 4;
      const a = -0.7;
      x.beginPath();
      x.moveTo(cx, 88);
      x.lineTo(cx + Math.sin(a) * 62, 88 - Math.cos(a) * 62);
      x.stroke();
      x.strokeStyle = '#d8a060';
    }
    return c;
  }
  // сидячая поза Леры поверх клипа
  seatRig(L) {
    const b = n => L.bone(n),
      legs = [
        ['thigh_l', 'calf_l'],
        ['thigh_r', 'calf_r'],
      ].map(p => p.map(b));
    const rot = (bone, ax, a) => {
      if (!bone) return;
      bone.parent.updateWorldMatrix(true, false);
      const w = bone.getWorldQuaternion(new T.Quaternion()),
        p = bone.parent.getWorldQuaternion(new T.Quaternion());
      bone.quaternion.copy(p.invert().multiply(new T.Quaternion().setFromAxisAngle(ax, a).multiply(w)));
      bone.updateMatrixWorld(true);
    };
    L.post = () => {
      if (!L.sit) return;
      const ax = V(1, 0, 0).applyQuaternion(L.root.getWorldQuaternion(new T.Quaternion()));
      for (const [t, c] of legs) {
        rot(t, ax, -1.45);
        rot(c, ax, 1.25);
      }
    };
    return L;
  }
  inside(v) {
    const e = this.glassMat.userData.opts?.extra;
    if (e) e.uIn.value = v ? 1 : 0;
  }
  dash(v) {
    this.dl.on = v;
    this.gauge.emissiveIntensity = v ? 0.85 : 0;
    this.lampM.emissiveIntensity = v ? 6 : 0;
    this.head.on = v;
    this.g.lights.keyOverride = v ? this.head : null;
  }
  wipe(v) {
    this.wv = v;
    if (!v) this.swing(0);
  }
  swing(a) {
    for (const w of this.g.set.wipers) w.quaternion.setFromAxisAngle(w.userData.axis, a);
  }
  // машина стоит на дороге в точке x; dir: +1 на восток, −1 на запад
  drive(x, dir, side = 1.55, yaw = 0, roll = 0) {
    const c = this.car,
      z = roadZ(x) + side * dir,
      a = (dir * Math.PI) / 2 + Math.atan2(Math.cos(x * 0.02) * 0.012, 1) * 1 + yaw;
    const t = this.g.time;
    c.position.set(x, heightAt(x, z) + 0.02 + Math.sin(t * 11.3) * 0.004 + Math.sin(t * 4.1) * 0.008, z);
    c.rotation.set(Math.sin(t * 3.7) * 0.004, a, roll + Math.sin(t * 2.9) * 0.005);
  }
  // глаза водителя; look — смещение взгляда [вправо, вверх]
  eye(dt, look = [0, 0], shake = 0, pos = [0.36, 1.165, -0.1]) {
    const c = this.car,
      cam = this.g.engine.cam,
      t = this.g.time;
    c.updateMatrixWorld(true);
    cam.position.set(...pos).applyMatrix4(c.matrixWorld);
    this.lk ||= [0, 0];
    this.lk[0] = damp(this.lk[0], look[0], 3.2, dt);
    this.lk[1] = damp(this.lk[1], look[1], 3.2, dt);
    const q = c.quaternion.clone().multiply(new T.Quaternion().setFromAxisAngle(UP, Math.PI));
    q.multiply(
      new T.Quaternion().setFromEuler(
        new T.Euler(
          this.lk[1] - 0.1 + Math.sin(t * 1.1) * 0.006 + Math.sin(t * 43) * 0.02 * shake,
          -this.lk[0] + Math.sin(t * 0.7) * 0.01 + Math.sin(t * 37) * 0.02 * shake,
          Math.sin(t * 31) * 0.015 * shake,
          'YXZ'
        )
      )
    );
    cam.quaternion.copy(q);
    if (Math.abs(cam.fov - 62) > 0.01) {
      cam.fov = 62;
      cam.updateProjectionMatrix();
    }
    const f = V(0, 0.68, 2.15).applyMatrix4(c.matrixWorld),
      d = V(0, -0.075, 1).transformDirection(c.matrixWorld);
    this.head.pos.copy(f);
    this.head.spot.dir.copy(d);
    this.dl.pos.copy(V(...(this.near ? [0.02, 1.1, 1.02] : [0.36, 0.93, 0.42])).applyMatrix4(c.matrixWorld));
    this.g.engine.hold = 2.3;
    this.dl.I = this.near ? 1.3 : 0.42;
    this.gm.position.set(0.36, 0.875, 0.7);
    this.gm.rotation.set(-0.35, Math.PI, 0);
    cam.updateMatrixWorld(true);
    this.grip();
  }
  tick(dt) {
    if (this.wv) {
      const t = (this.wt = (this.wt || 0) + dt * this.wv);
      this.swing(0.86 - Math.cos(t * 4.2) * 0.86);
    }
  }
  begin(name) {
    const g = this.g;
    this.on = name;
    g.cut = name;
    g.player.mode = 'cut';
    g.ui?.hud(false);
    g.ui?.prompt(null);
    g.player.hands.show = true;
    g.input.unlockOk = true;
    this.lk = [0, 0];
    g.creature.vanish();
    g.focus.close();
    g.inspect.close();
  }
  end() {
    const g = this.g;
    this.on = null;
    g.cut = null;
    g.cutCam = null;
    g.player.hands.wantL = 'downL';
    g.player.hands.wantR = 'downR';
    g.player.hands.item.clear();
    g.player.hands.over = null;
    g.player.hands.hasTorch = true;
    g.player.hasTorch = true;
    for (const l of this.snd || []) l?.stop(6);
    this.snd = [];
    g.set.restoreCar();
    g.ui?.skip(null);
  }
  loop(n, o) {
    const l = this.g.audio?.loop(n, { bus: this.g.audio.amb, k: 2, ...o });
    (this.snd ||= []).push(l);
    return l;
  }
  // ---- меню: дом под дождём, окно горит, у стены кто-то стоит
  startMenu() {
    const g = this.g,
      s = g.story;
    s.begin(fresh());
    s.stop();
    this.menu = true;
    this.on = 'menu';
    g.cut = 'menu';
    g.player.mode = 'menu';
    g.director.song = 'menu';
    g.director.songV = 0.8;
    g.audio?.music('menu', 3, 0.8);
    g.audio?.startWorld();
    g.ui?.hud(false);
    g.weather.next = 6;
    let t = 0,
      seen = 0;
    const cam = g.engine.cam,
      c = g.actors.creature;
    cam.fov = 46;
    cam.updateProjectionMatrix();
    g.engine.fx.fade = 0;
    g.cutCam = dt => {
      t += dt;
      const a = t * 0.05;
      cam.position.set(-7.4 + Math.sin(a) * 1.5, g.terrain.y(-7.4, 17) + 1.45 + Math.sin(a * 1.7) * 0.12, 17.6 + Math.cos(a * 0.8) * 0.8);
      cam.rotation.set(0, 0, 0);
      cam.lookAt(-3.6 + Math.sin(a * 0.6) * 0.5, 2.15, 3);
      if (g.weather.flash > 0.3 && t - seen > 9) {
        seen = t;
        const x = Math.random() < 0.5 ? 6.9 : -7.2,
          z = 5.6;
        c.show();
        c.play('idle', 0);
        c.place(x, g.phys.floorAt(x, z, 1).y, z, -0.4);
        c.lookAt(cam.position.clone());
        this.mv = 0.9;
      }
      if (this.mv > 0 && (this.mv -= dt) <= 0) {
        c.show(false);
        c.lookAt(null);
      }
    };
  }
  stopMenu() {
    this.menu = false;
    this.on = null;
    this.g.cut = null;
    this.g.cutCam = null;
    this.g.actors.creature.show(false);
    this.g.director.song = null;
  }
  // ---- вступление
  intro(done) {
    const g = this.g,
      s = g.story,
      H = g.player.hands,
      fx = g.engine.fx,
      S = V(-395, 0, 0);
    this.begin('intro');
    fx.fade = 1;
    g.player.torchOn = false;
    g.player.hasTorch = false;
    H.hasTorch = false;
    H.wantL = 'wheelL';
    H.wantR = 'wheelR';
    this.dash(true);
    this.wipe(1);
    this.inside(true);
    g.weather.auto = false;
    g.audio?.startWorld();
    const drv = this.loop('engine_drive', { v: 0.55 }),
      rn = this.loop('car_night', { v: 0.5 }),
      wp = this.loop('wipers', { v: 0.28 });
    g.director.song = 'none';
    g.audio?.music(null);
    g.ui?.skip('<kbd>Пробел</kbd>Пропустить');
    let x = S.x,
      look = [0, 0],
      v = 10.5,
      mode = 0,
      st = 0,
      yaw = 0,
      sh = 0.12,
      side = 1.55;
    const c = g.creature;
    g.cutCam = dt => {
      if (mode === 0) {
        x += v * dt;
        this.drive(x, 1, side);
      } else {
        st += dt;
        const k = clamp(st / 1.35);
        x += v * dt * (1 - k * 0.55);
        yaw = smooth(0, 1, k) * 0.95;
        side = lerp(1.55, -5.4, k * k);
        const cc = this.car;
        this.drive(x, 1, side, yaw, -0.1 * Math.sin(k * 3));
        cc.position.y = Math.max(cc.position.y, heightAt(cc.position.x, cc.position.z));
      }
      this.eye(dt, look, sh);
    };
    const seq = function* () {
      yield 0.6;
      g.ui?.title('Октябрь 1998 года');
      yield 2.6;
      g.ui?.title(null);
      yield* this.story_fade(0, 2.2);
      const mu = this.loop('mus_calm', { v: 0.5 });
      yield 0.6;
      const p = g.papers.mesh('letter', 0.1);
      p.scale.setScalar(0.9);
      p.rotation.set(-0.5, 0.25, 0.1);
      H.item.add(p);
      H.wantL = 'letterL';
      look = [-0.1, -0.2];
      yield 1.0;
      yield s.say('letter') + 0.7;
      look = [0, 0];
      H.wantL = 'wheelL';
      yield 0.5;
      H.item.clear();
      yield s.say('i_year') + 1.2;
      g.weather.strike(0.8, 1.2);
      yield 1.4;
      yield s.say('i_road') + 1.0;
      mu?.set(0);
      const hs = this.loop('hiss', { v: 0.25 });
      look = [-0.45, -0.22];
      yield 0.9;
      g.audio?.say('c_out2', { v: 0.35, radio: true, sub: false, rate: 0.92 });
      yield 1.7;
      // фигура на дороге
      const fx_ = x + 41,
        fz = roadZ(fx_) + 1.0;
      c.spawn(V(fx_, heightAt(fx_, fz), fz), -Math.PI / 2, 'hold');
      c.script = true;
      c.wantHunch = 0;
      c.hunch = 0;
      look = [0, 0];
      hs?.set(0);
      yield 1.25;
      g.audio?.ui('sting', 0.55);
      s.say('i_hit');
      look = [0.02, 0.02];
      yield 0.75;
      g.audio?.ui('skid', 0.9);
      mode = 1;
      sh = 1;
      yield 1.15;
      g.audio?.ui('crash', 1);
      fx.fade = 1;
      drv?.stop(20);
      rn?.stop(20);
      wp?.stop(20);
      c.vanish();
      this.wipe(0);
      this.dash(false);
      g.audio && (g.audio.ambK = 0.25);
      yield 3.2;
      // очнулся в кювете
      this.car.position.copy(this.home.p);
      this.car.rotation.copy(this.home.r);
      mode = 2;
      sh = 0;
      let wt = 0;
      look = [0.25, -0.35];
      H.wantL = 'downL';
      H.wantR = 'downR';
      let lit = null;
      g.cutCam = dt => {
        wt += dt;
        this.eye(dt, look, 0);
        fx.blur = Math.max(0, 0.9 - wt * 0.16);
        const on = wt < 9.5 && Math.sin(wt * 9.1) + Math.sin(wt * 23.7) * 0.6 + Math.sin(wt * 2.3) > -0.9 + smooth(6, 9.5, wt) * 1.6;
        if (on !== lit) this.dash((lit = on));
      };
      g.audio && (g.audio.ambK = 1);
      g.audio?.ui('gasp', 0.4);
      for (const [a, b, t] of [
        [1, 0.45, 0.9],
        [0.45, 0.95, 0.5],
        [0.95, 0.15, 1.1],
        [0.15, 0.7, 0.25],
        [0.7, 0, 0.5],
      ]) {
        for (let q = 0; q < t; q += 1 / 60) {
          fx.fade = lerp(a, b, q / t);
          yield 0;
        }
      }
      g.weather.strike(0.9, 1.0);
      look = [-0.2, 0];
      yield s.say('wake') + 0.6;
      look = [0.5, 0.02];
      yield 1.5;
      g.audio?.ui('latch', 0.7);
      yield* this.story_fade(1, 0.7);
      g.audio?.ui('metal2', 0.4);
      yield 0.6;
      this.finishIntro(done);
    };
    this.done = done;
    s.run(seq.call(this), 'scene');
  }
  *story_fade(to, sec) {
    const fx = this.g.engine.fx,
      a = fx.fade;
    for (let t = 0; t < sec; t += 1 / 60) {
      fx.fade = lerp(a, to, t / sec);
      yield 0;
    }
    fx.fade = to;
  }
  finishIntro(done) {
    const g = this.g;
    this.dash(false);
    this.wipe(0);
    this.inside(false);
    this.end();
    g.engine.fx.blur = 0;
    if (g.audio) g.audio.ambK = 1;
    g.audio?.hush();
    g.ui?.title(null);
    done();
  }
  skip() {
    if (this.on === 'intro') {
      const g = this.g;
      g.story.stop('scene');
      g.engine.fx.fade = 1;
      this.finishIntro(this.done);
      return true;
    }
    if (this.on === 'credits') {
      this.g.ui.endRoll();
      return true;
    }
    return false;
  }
  // ---- отъезд
  finale() {
    const g = this.g,
      s = g.story,
      S = g.S,
      H = g.player.hands,
      fx = g.engine.fx,
      both = !!S.flags.lera,
      c = g.creature;
    s.stop();
    this.begin('finale');
    g.set.carry(false);
    g.actors.egor.show(false);
    g.player.torchOn = false;
    this.inside(true);
    H.wantL = 'wheelL';
    H.wantR = 'wheelR';
    g.player.hasTorch = false;
    H.hasTorch = false;
    const L = g.actors.lera,
      car = this.car;
    let look = [0, 0],
      sh = 0,
      back = 0;
    fx.fade = 1;
    g.director.song = 'tension';
    g.director.songV = 0.8;
    g.audio?.music('tension', 1, 0.8);
    if (both) this.sitLera(true);
    else L.show(false);
    g.weather.auto = false;
    const base = this.home;
    g.cutCam = dt => {
      if (back) {
        const a = back * back * 0.9;
        car.position.copy(base.p).add(V(-Math.sin(base.r.y) * a, a * 0.1, -Math.cos(base.r.y) * a));
      }
      this.eye(dt, look, sh);
      if (both) this.sitLera();
    };
    s.run(
      function* () {
        yield 0.2;
        g.audio?.ui('metal2', 0.8);
        yield* this.story_fade(0, 0.7);
        look = [0.05, -0.25];
        g.audio?.ui('keyin', 0.7);
        yield 0.9;
        this.dash(true);
        look = [0, 0];
        g.audio?.ui('starter', 0.8);
        yield 1.9;
        s.say('start1');
        yield 1.4;
        if (both) {
          look = [0.75, 0];
          yield s.say('l_car', { v: 1 }) + 0.2;
          look = [0, 0];
        }
        yield 0.5;
        this.dash(false);
        g.audio?.ui('starter', 0.8);
        yield 1.6;
        // удар в стекло
        const at = V(0.05, 0, 5.4).applyMatrix4(car.matrixWorld);
        at.y = g.phys.floorAt(at.x, at.z, at.y + 1).y;
        const A = g.actors.creature;
        c.spawn(at, base.r.y + Math.PI, 'hold');
        c.script = true;
        c.wantHunch = 0.45;
        c.hunch = 0.45;
        A.lookAt(g.engine.cam.getWorldPosition(V()));
        yield 0.35;
        this.dash(true);
        g.weather.strike(1.1, 0.1);
        g.audio?.ui('sting', 0.85);
        g.audio?.at('cr_scream', V(at.x, at.y + 2, at.z), { v: 1.1, ref: 5 });
        g.director.extra = 1;
        yield 0.75;
        A.play('run', 0.08, 1.7);
        const from = c.pos.clone(),
          to = V(0.26, 0, this.hz ?? 1.42).applyMatrix4(car.matrixWorld);
        to.y = g.phys.floorAt(to.x, to.z, to.y + 1).y - (this.hy ?? 0.6);
        c.wantHunch = this.hk ?? 1.2;
        this.near = true;
        for (let t = 0; t < 0.42; t += 1 / 60) {
          c.pos.lerpVectors(from, to, t / 0.42);
          c.hunch += (c.wantHunch - c.hunch) * 0.12;
          c.sync();
          yield 0;
        }
        c.pos.copy(to);
        c.hunch = c.wantHunch;
        c.sync();
        A.play('attack', 0.08, 1.1, true);
        yield 0.12;
        g.audio?.ui('slap', 1);
        g.audio?.ui('metal1', 0.8);
        sh = 1.2;
        g.weather.strike(1.2, 0.2);
        yield 0.95;
        g.audio?.ui('slap', 1);
        sh = 1.4;
        g.audio?.ui('engine_start', 0.95);
        yield 0.9;
        g.audio?.ui('engine_rev', 0.9);
        sh = 0.8;
        for (let t = 0; t < 1.7; t += 1 / 60) {
          back = t * 1.7;
          if (t > 0.35) {
            c.vanish();
            this.near = false;
          }
          yield 0;
        }
        g.audio?.ui('skid', 0.5);
        yield* this.story_fade(1, 0.5);
        back = 0;
        yield 1.2;
        this.leave(both);
      }.call(this),
      'scene'
    );
  }
  sitLera(first) {
    const L = this.g.actors.lera;
    if (first) {
      L.show();
      L.sit = 1;
      L.play('idle', 0);
      L.lookAt(null);
      L.root.scale.setScalar(0.94);
    }
    const c = this.car;
    c.updateMatrixWorld(true);
    const p = V(-0.36, this.ly_ ?? -0.2, this.lz_ ?? -0.12).applyMatrix4(c.matrixWorld);
    L.place(p.x, p.y, p.z, c.rotation.y);
    if (this.leraLook) L.lookAt(this.g.engine.cam.getWorldPosition(V()), 0.8);
    else L.lookAt(null);
  }
  // дорога на рассвете
  leave(both) {
    const g = this.g,
      s = g.story,
      H = g.player.hands,
      S = g.S;
    let x = -92,
      look = [0, 0];
    g.audio?.music(null, 0.5);
    g.director.song = 'dawn';
    g.director.songV = both ? 0.75 : 0.5;
    this.dash(true);
    this.wipe(0.6);
    this.leraLook = false;
    g.weather.sky.material.uniforms.uDawn.value = 0.62;
    g.weather.skyK = 4.2;
    g.weather.fogBase = [0.092, 0.108, 0.118];
    g.weather.rain = 0;
    g.weather.level = 0;
    g.weather.wind = 0.25;
    g.lights.moonI = 0.22;
    this.loop('engine_drive', { v: 0.5 });
    this.loop('car_night', { v: 0.3 });
    H.wantL = 'wheelL';
    H.wantR = 'wheelR';
    g.cutCam = dt => {
      x -= 9.5 * dt;
      this.drive(x, -1);
      this.eye(dt, look, 0.1);
      if (both) this.sitLera();
    };
    s.run(
      function* () {
        yield 0.8;
        g.audio?.music('dawn', 3, both ? 0.75 : 0.5);
        yield* this.story_fade(0, 3);
        yield 2.4;
        if (both) {
          look = [0.8, -0.03];
          this.leraLook = true;
          yield 3;
          look = [0, 0];
          this.leraLook = false;
          yield 2.4;
          const h = this.loop('hiss', { v: 0.4 });
          g.audio?.ui('click', 0.6);
          look = [0.38, -0.26];
          yield 1.3;
          yield s.say('c_end', { radio: true, who: 'Радио' }) + 0.9;
          look = [0.8, -0.02];
          this.leraLook = true;
          yield 0.7;
          yield s.say('l_end') + 0.4;
          look = [0.38, -0.26];
          H.wantR = 'reach';
          yield 0.6;
          h?.set(0);
          g.audio?.ui('click', 0.9);
          H.wantR = 'wheelR';
          look = [0, 0];
          yield 4;
          g.weather.skyK = 6;
          yield* this.story_fade(1, 3);
          g.ui?.title('Двое', true);
          yield 4.5;
          g.ui?.title(null);
          yield 1.2;
          g.ui?.title('Лера заговорила вслух только через месяц.\nКогда лес остался за двести километров.');
          yield 6.5;
          g.ui?.title(null);
        } else {
          look = [0.75, -0.05];
          yield 2.6;
          look = [0, 0];
          yield 2.6;
          const h = this.loop('hiss', { v: 0.4 });
          g.audio?.ui('click', 0.6);
          look = [0.38, -0.26];
          yield 1.5;
          yield s.say(S.flags.cellSeen ? 'end_a' : 'end_a2', { radio: true, who: 'Радио' }) + 1.8;
          look = [0, 0.02];
          h?.set(0.15);
          yield 3.4;
          yield* this.story_fade(1, 3);
          h?.set(0);
          g.ui?.title('Один', true);
          yield 4.5;
          g.ui?.title(null);
          yield 1.2;
          g.ui?.title(
            S.flags.cellSeen
              ? 'Железную дверь нашли в ноябре. Изнутри на ней было\nтриста шестьдесят девять зарубок. За дверью никого.'
              : 'В ноябре дом сгорел. В подвале нашли железную дверь.\nАндрей узнал о ней из газеты.'
          );
          yield 7.5;
          g.ui?.title(null);
        }
        yield 1.6;
        g.S.flags.end = both ? 'B' : 'A';
        this.ended = both ? 'B' : 'A';
        s.clearSave();
        this.end();
        g.lights.moonI = 0.55;
        const L = g.actors.lera;
        L.sit = 0;
        L.root.scale.setScalar(1);
        L.show(false);
        this.on = 'credits';
        g.cut = 'credits';
        g.audio?.music('sorrow', 2, 0.8);
        g.director.song = 'sorrow';
        g.ui
          ? g.ui.roll(() => {
              this.on = null;
              g.toMenu();
            })
          : null;
      }.call(this),
      'scene'
    );
  }
}
