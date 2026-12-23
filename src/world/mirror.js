// Зеркало в прихожей: настоящее отражение комнаты в отдельную текстуру, грязь и трещина поверх.
import * as T from 'three';
import { U } from '../core/materials.js';
import { settings, q } from '../core/settings.js';

export class Mirror {
  constructor(g, pos, w, h) {
    this.g = g;
    this.n = new T.Vector3(0, 0, 1);
    this.pos = pos.clone();
    this.vc = new T.PerspectiveCamera();
    this.vc.layers.set(0);
    this.vc.layers.enable(3);
    this.M = new T.Matrix4();
    this.on = true;
    this.w = w;
    this.h = h;
    this.mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.ShaderMaterial({
        uniforms: { tR: { value: null }, uM: { value: this.M }, uNoise: U.uNoise, uK: { value: 1 } },
        vertexShader:
          'varying vec4 vP; varying vec2 vU; uniform mat4 uM; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vP=uM*w; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: `varying vec4 vP; varying vec2 vU; uniform sampler2D tR,uNoise; uniform float uK;
      void main(){ vec2 p=vP.xy/vP.w; float n=texture2D(uNoise,vU*vec2(.9,1.6)).r, n2=texture2D(uNoise,vU*vec2(3.1,5.)).g; vec2 q=vU-vec2(.63,.71); float a=atan(q.y,q.x), r=length(q*vec2(1.,1.9)); float cd=abs(sin(a*2.5+n2*.35)*r), cw=max(.0022,fwidth(r)*1.1); float cr=smoothstep(cw,cw*.2,cd)*min(1.,.0032/cw)*smoothstep(.46,.05,r)*step(.012,r); p+=(n2-.5)*.004+cr*.02; vec3 c=texture2D(tR,p).rgb;
        float e=min(min(vU.x,1.-vU.x)*.62,min(vU.y,1.-vU.y)*1.5); float old=smoothstep(.10,.0,e+n2*.06-.03); float d=smoothstep(.35,.9,n)*.45+old*.8; c=c*vec3(.74,.80,.74)*(1.-d*.75)+vec3(.010,.010,.008)*d*uK; c=c*(1.-cr*.35)+cr*.035; gl_FragColor=vec4(c,1.); }`,
      })
    );
    this.mesh.position.copy(pos);
    g.scene.add(this.mesh);
    g.engine.hooks.push(() => this.render());
  }
  // фонарик в руке отражения
  torch() {
    const g = this.g;
    const t = (this.lamp = new T.Group());
    t.add(g.assets.get('flashlight', { d: 0.21, center: true, cast: false }));
    const eye = new T.Mesh(new T.CircleGeometry(0.021, 20), new T.MeshBasicMaterial({ color: new T.Color(9, 8, 6) }));
    eye.position.z = -0.107;
    eye.rotation.y = Math.PI;
    t.add(eye);
    this.lens = eye;
    t.traverse(o => o.layers.set(3));
    t.visible = false;
    g.scene.add(t);
  }
  // Андрей в отражении: повторяет шаг, поворот и фонарь игрока, виден только камере зеркала
  self(show) {
    const g = this.g,
      A = g.actors?.andrei,
      P = g.player;
    if (!A) return;
    if (!show) {
      if (A.root.visible) {
        A.show(false);
        this.lamp.visible = false;
      }
      return;
    }
    if (!this.lamp) this.torch();
    A.show();
    const mv = P.speed > 0.35,
      lit = P.torchOn && P.hasTorch;
    A.play(mv ? (P.run > 0.5 ? 'run' : lit ? 'walkcarry' : 'walk') : lit ? 'lantern' : 'idle', 0.25);
    A.place(P.pos.x + Math.sin(P.yaw) * 0.1, P.pos.y - P.crouch * 0.55, P.pos.z + Math.cos(P.yaw) * 0.1, P.yaw + Math.PI);
    const L = P.light,
      h = A.bone('hand_r');
    this.lamp.visible = P.hasTorch;
    if (h) {
      h.getWorldPosition(this.lamp.position).addScaledVector(L.dir, 0.06);
      this.lamp.quaternion.setFromUnitVectors(new T.Vector3(0, 0, -1), L.dir);
    }
    this.lens.visible = lit && L.k > 0.2;
    A.root.updateMatrixWorld(true);
    this.lamp.updateMatrixWorld(true);
  }
  render() {
    const e = this.g.engine,
      c = e.cam,
      p = U.uEye.value,
      d = p.z - this.pos.z;
    const fw = c.getWorldDirection(new T.Vector3());
    if (!this.on || d < 0.05 || d > 6 || Math.abs(p.y - this.pos.y) > 1.6 || this.g.zone?.name !== 'hall' || fw.z > 0.35) return this.self(false);
    this.self(true);
    const Q = q();
    if (settings.quality === 'low' && e.frame % 2) return;
    const S = Q.mirror;
    if (!this.rt || this.rt.height !== S) {
      this.rt?.dispose();
      this.rt = new T.WebGLRenderTarget(Math.round(((S * this.w) / this.h) * 1.6), S, { type: T.HalfFloatType });
      this.mesh.material.uniforms.tR.value = this.rt.texture;
    }
    // камера за зеркалом, усечённая ровно по его раме
    const v = this.vc,
      x = p.x,
      y = p.y,
      z = this.pos.z - d;
    v.position.set(x, y, z);
    v.up.set(0, 1, 0);
    v.lookAt(x, y, z + 1);
    v.updateMatrixWorld();
    const n = d + 0.03,
      l = this.pos.x - this.w / 2 - x,
      r = l + this.w,
      b = this.pos.y - this.h / 2 - y,
      t = b + this.h,
      k = n / d;
    v.projectionMatrix.makePerspective(-r * k, -l * k, t * k, b * k, n, 14, v.coordinateSystem);
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    this.M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    this.mesh.visible = false;
    const b0 = this.before?.(),
      H = this.g.player.hands.root,
      hv = H.visible;
    H.visible = false;
    e.aux(this.rt, v, 0);
    H.visible = hv;
    this.after?.(b0);
    this.mesh.visible = true;
  }
}
