// Небо, луна, дождь, брызги, ветер и молнии.
import * as T from 'three';
import { U } from '../core/materials.js';
import { damp, clamp } from '../core/util.js';
import { q, settings } from '../core/settings.js';
import { AREA } from './layout.js';

export class Weather {
  constructor(game) {
    this.g = game;
    const { scene } = game;
    this.rain = 1;
    this.level = 1;
    this.wind = 0.6;
    this.next = 9;
    this.flash = 0;
    this.seq = [];
    this.auto = true;
    const sky = (this.sky = new T.Mesh(
      new T.SphereGeometry(230, 24, 16),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: U.uTime,
          uMoon: { value: game.lights.moonDir },
          uFlash: { value: 0 },
          uNoise: U.uNoise,
          uFogCol: U.uFogCol,
          uDawn: { value: 0 },
        },
        vertexShader:
          'varying vec3 vD; void main(){ vD=position; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w*.99999; }',
        fragmentShader: `varying vec3 vD; uniform vec3 uMoon,uFogCol; uniform float uTime,uFlash,uDawn; uniform sampler2D uNoise;
      void main(){ vec3 d=normalize(vD); float h=max(d.y,0.); vec2 p=d.xz/(h+.18); float a=texture2D(uNoise,p*.045+uTime*.0011).r, b=texture2D(uNoise,p*.12+uTime*.0023+a*.12).g, c=texture2D(uNoise,p*.33-uTime*.002).b; float cl=smoothstep(.30,.78,a*.55+b*.32+c*.13);
        float m=max(dot(d,uMoon),0.); vec3 col=mix(vec3(.010,.017,.022),vec3(.022,.034,.042),cl); col+=vec3(.42,.56,.60)*(pow(m,900.)*9.*(1.-cl*.86)+pow(m,60.)*.26*(1.-cl*.3)+pow(m,9.)*.055)*(.6+.8*(1.-cl));
        col+=uFlash*vec3(.55,.72,.95)*(.25+.9*cl)*(.35+pow(max(dot(d,normalize(vec3(.6,.35,-.5))),0.),3.)); col=mix(uFogCol*1.2,col,smoothstep(-.02,.35,d.y));
        vec3 dw=mix(vec3(.30,.26,.25),vec3(.11,.16,.22),smoothstep(0.,.6,d.y))*(.7+.5*cl); col=mix(col,dw,uDawn); gl_FragColor=vec4(col,1.); }`,
      })
    ));
    sky.frustumCulled = false;
    sky.renderOrder = 50;
    sky.layers.enable(2);
    scene.add(sky);
    // дождь
    const N = 4200,
      g = new T.InstancedBufferGeometry(),
      a = new Float32Array(N * 4);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    g.setAttribute('aR', new T.InstancedBufferAttribute(a, 4));
    this.ru = {
      uTime: U.uTime,
      uEye: U.uEye,
      uK: { value: 1 },
      uSP: { value: new T.Vector3() },
      uSD: { value: new T.Vector3(0, 0, 1) },
      uSI: { value: 0 },
      uKP: { value: new T.Vector3() },
      uKD: { value: new T.Vector3(0, 0, 1) },
      uKI: { value: 0 },
      uAmb: { value: 1 },
      uVel: { value: new T.Vector3() },
      uBMin: { value: game.engine.fogBoxes.map(b => b[0]) },
      uBMax: { value: game.engine.fogBoxes.map(b => b[1]) },
    };
    this.drops = new T.Mesh(
      g,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: this.ru,
        vertexShader: `attribute vec4 aR; uniform float uTime,uK; uniform vec3 uEye,uSP,uSD,uVel,uKP,uKD,uBMin[4],uBMax[4]; uniform float uSI,uKI,uAmb; varying float vA; varying vec2 vU;
      void main(){ vec3 S=vec3(17.,11.,17.); float sp=8.5+aR.w*2.5; vec3 w=vec3(1.1,-sp,.5); vec3 p=fract(aR.xyz-(uEye-w*uTime)/S)*S-S*.5+uEye+vec3(0.,1.2,0.); vec3 dir=normalize(w-uVel); float L=.20+.22*aR.w; vec3 toC=p-cameraPosition; float d=length(toC); vec3 sd=normalize(cross(dir,toC)); p+=dir*L*position.y+sd*position.x*(.0011+.00065*d);
        vec3 v=p-uSP; float r=length(v); float c=dot(v/r,uSD); float lit=uSI*smoothstep(.88,.965,c)/(1.+r*r*.30); vec3 k=p-uKP; float kr=length(k); lit+=uKI*smoothstep(.72,.95,dot(k/kr,uKD))/(1.+kr*kr*.12); float ins=0.; for(int i=0;i<4;i++) if(all(greaterThan(p,uBMin[i]))&&all(lessThan(p,uBMax[i]))) ins=1.; float eyeIn=0.;
        vA=(uAmb*.034+lit*.10)*step(aR.w,uK)*(1.-ins)*smoothstep(.25,1.2,d)*(1.-smoothstep(6.,8.5,d)); vU=vec2(position.x,position.y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
        fragmentShader:
          'varying float vA; varying vec2 vU; void main(){ float a=vA*(1.-vU.x*vU.x)*smoothstep(0.,.3,vU.y)*smoothstep(1.,.5,vU.y); gl_FragColor=vec4(vec3(.72,.86,.95)*a,a); }',
      })
    );
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 60;
    game.engine.over.add(this.drops);
    // брызги от земли
    const M = 420,
      s = new T.InstancedBufferGeometry(),
      sa = new Float32Array(M * 3);
    for (let i = 0; i < sa.length; i++) sa[i] = Math.random();
    s.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    s.setIndex([0, 1, 2, 1, 3, 2]);
    s.setAttribute('aR', new T.InstancedBufferAttribute(sa, 3));
    this.splash = new T.Mesh(
      s,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { ...this.ru, uHMap: U.uHMap, uArea: U.uArea },
        vertexShader: `attribute vec3 aR; uniform float uTime,uK,uSI,uAmb; uniform vec3 uEye,uSP,uSD,uBMin[4],uBMax[4]; uniform sampler2D uHMap; uniform vec4 uArea; varying vec2 vU; varying float vA; varying float vT;
      void main(){ float cyc=uTime*(2.6+aR.z)+aR.x*17.; float k=floor(cyc); vT=fract(cyc); vec2 h=fract(sin(vec2(aR.x*91.7+k*1.37,aR.y*57.3+k*2.11))*4375.5); vec2 c=fract(h-uEye.xz/13.)*13.-6.5+uEye.xz; float y=texture2D(uHMap,(c-uArea.xy)*uArea.zw).r; vec3 p=vec3(c.x,y+.01,c.y); float ins=0.; for(int i=0;i<4;i++) if(all(greaterThan(p+vec3(0.,1.,0.),uBMin[i]))&&all(lessThan(p+vec3(0.,1.,0.),uBMax[i]))) ins=1.; vec3 v=p-uSP; float r=length(v); float lit=uSI*smoothstep(.88,.965,dot(v/r,uSD))/(1.+r*r*.3); vec3 sd=normalize(cross(vec3(0.,1.,0.),p-cameraPosition)); float s=.018+.045*vT; p+=sd*position.x*s+vec3(0.,position.y*s*1.5,0.); vU=position.xy; vA=(uAmb*.10+lit*.30)*(1.-vT)*(1.-ins)*step(aR.z,uK)*(1.-smoothstep(4.5,6.5,distance(c,uEye.xz))); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
        fragmentShader:
          'varying vec2 vU; varying float vA,vT; void main(){ float y=vU.y-vT*.55; float a=smoothstep(.22,.0,abs(length(vec2(vU.x,y*1.4))-.45)); a*=smoothstep(0.,.1,vU.y); gl_FragColor=vec4(vec3(.7,.85,.95)*vA*a,vA*a); }',
      })
    );
    this.splash.frustumCulled = false;
    this.splash.renderOrder = 61;
    game.engine.over.add(this.splash);
  }
  strike(power = 1, delay = 0.7 + Math.random() * 2.4) {
    const s = this.seq;
    let t = 0;
    for (let i = 0, n = 2 + ((Math.random() * 3) | 0); i < n; i++) {
      s.push([t, power * (0.45 + Math.random() * 0.55)]);
      t += 0.05 + Math.random() * 0.13;
    }
    this.st = 0;
    this.g.audio?.thunder?.(delay, power);
    this.last = this.g.time;
  }
  update(dt, eye) {
    U.uTime.value += dt;
    U.uWind.value.z = damp(U.uWind.value.z, this.wind, 0.5, dt);
    this.level = damp(this.level, this.rain, 0.4, dt);
    U.uRain.value = this.level;
    U.uWet.value = clamp(0.55 + this.level * 0.6);
    if (this.auto && (this.next -= dt) < 0) {
      this.next = 16 + Math.random() * 30;
      this.strike(0.5 + Math.random() * 0.5);
    }
    let f = 0;
    if (this.seq.length) {
      this.st += dt;
      while (this.seq.length && this.st >= this.seq[0][0]) {
        this.pulse = this.seq.shift()[1];
      }
    }
    this.pulse = (this.pulse || 0) * Math.exp(-dt * 9);
    f = this.pulse;
    if (!settings.flashes) f *= 0.22;
    this.flash = f;
    const L = this.g.lights;
    L.boost = f;
    U.uSky.value
      .set(0.02, 0.031, 0.038)
      .multiplyScalar(this.skyK ?? 1)
      .addScalar(f * 0.1);
    U.uGround.value
      .set(0.0075, 0.0105, 0.011)
      .multiplyScalar(this.skyK ?? 1)
      .addScalar(f * 0.03);
    const fc = this.fogBase || [0.021, 0.031, 0.036];
    U.uFogCol.value.set(fc[0] + f * 0.045, fc[1] + f * 0.06, fc[2] + f * 0.078);
    this.sky.material.uniforms.uFlash.value = f;
    this.sky.position.copy(eye);
    const u = this.ru,
      Q = q(),
      t = L.torch,
      k = L.key;
    u.uK.value = this.level;
    u.uAmb.value = 1 + f * 5;
    this.drops.geometry.instanceCount = this.level > 0.02 ? Q.rain : 0;
    this.drops.visible = this.splash.visible = this.level > 0.02 && eye.y > -0.5 && eye.x > AREA.x0 - 460;
    this.splash.geometry.instanceCount = 420;
    u.uSP.value.copy(t.position);
    u.uSD.value.copy(t.target.position).sub(t.position).normalize();
    u.uSI.value = t.intensity * 0.5;
    u.uKP.value.copy(k.position);
    u.uKD.value.copy(k.target.position).sub(k.position).normalize();
    u.uKI.value = L.keyLamp?.spot.rain ? k.intensity * 0.25 : 0;
  }
}
