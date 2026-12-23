// Рендер: HDR-сцена → SSAO → объёмный туман → bloom → цветокоррекция, зерно, виньетка, хроматические искажения, FXAA.
import * as T from 'three';
import { U } from './materials.js';
import { settings, onSettings, q, TOUCH } from './settings.js';
import { clamp, damp } from './util.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth; uniform mat4 uInvProj, uInvView; uniform vec2 uNF;
float linZ(float d){ return uNF.x*uNF.y / ( uNF.y - d*(uNF.y-uNF.x) ); }
vec3 viewPos(vec2 uv, float d){ vec4 p = uInvProj * vec4( uv*2.-1., d*2.-1., 1. ); return p.xyz/p.w; }
float ign(vec2 p){ return fract( 52.9829189*fract( dot( p, vec2(.06711056,.00583715) ) ) ); }`;

const AO = /* glsl */ `${DEPTH} varying vec2 vUv; uniform vec2 uTexel; uniform float uProjY;
void main(){
  float d = texture2D(tDepth,vUv).r; if(d>=.99999){ gl_FragColor=vec4(1.); return; }
  vec3 p = viewPos(vUv,d);
  vec3 r = viewPos(vUv+vec2(uTexel.x,0.),texture2D(tDepth,vUv+vec2(uTexel.x,0.)).r)-p, l = p-viewPos(vUv-vec2(uTexel.x,0.),texture2D(tDepth,vUv-vec2(uTexel.x,0.)).r);
  vec3 u = viewPos(vUv+vec2(0.,uTexel.y),texture2D(tDepth,vUv+vec2(0.,uTexel.y)).r)-p, b = p-viewPos(vUv-vec2(0.,uTexel.y),texture2D(tDepth,vUv-vec2(0.,uTexel.y)).r);
  vec3 n = normalize( cross( abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b ) );
  float R = .55, rs = clamp( R*uProjY/-p.z*.5, .004, .16 ), a0 = ign(gl_FragCoord.xy)*6.283, s=0.;
  for(int i=0;i<AOS;i++){ float k=(float(i)+.5)/float(AOS), a=a0+float(i)*2.39996; vec2 o=vec2(cos(a)*uTexel.y/uTexel.x*uTexel.x/uTexel.y,sin(a))*rs*sqrt(k); o.x*=uTexel.x/uTexel.y;
    vec2 uv=vUv+o; vec3 q=viewPos(uv,texture2D(tDepth,uv).r)-p; float dd=dot(q,q); float v=max(dot(q,n)-.02+p.z*.0012,0.); s+= v/(dd+.012) * max(0.,1.-dd/(R*R*2.)) ; }
  gl_FragColor=vec4( pow( clamp( 1. - s*2.1/float(AOS)*R, 0., 1. ), 1.35 ) );
}`;

const FOG = /* glsl */ `${DEPTH} varying vec2 vUv;
uniform vec3 uCam; uniform float uTime, uFogDen, uInside, uDust, uRain, uMaxD, uSeed; uniform vec3 uFogCol, uMoonDir, uMoonCol; uniform highp sampler2DShadow tMoon; uniform mat4 uMoonMat; uniform sampler2D uNoise;
uniform highp sampler2DShadow tSpot[2]; uniform mat4 uSpotMat[2]; uniform vec3 uSP[2], uSD[2], uSC[2]; uniform vec3 uSA[2];
uniform vec3 uPP[5], uPC[5], uPMin[5], uPMax[5]; uniform vec3 uHMin[4], uHMax[4]; uniform sampler2D uHMap; uniform vec4 uArea;
float shade(sampler2DShadow m, mat4 M, vec3 p){ vec4 c=M*vec4(p,1.); c.xyz/=c.w; if(any(greaterThan(abs(c.xyz-.5),vec3(.5)))) return 1.; return texture(m,vec3(c.xy,c.z-.0006)); }
float hg(float c,float g){ float k=1.+g*g-2.*g*c; return .0796*(1.-g*g)/(k*sqrt(k)); }
bool inside(vec3 p){ for(int i=0;i<4;i++) if(all(greaterThan(p,uHMin[i]))&&all(lessThan(p,uHMax[i]))) return true; return false; }
void main(){
  float d=texture2D(tDepth,vUv).r; vec3 vp=viewPos(vUv,d); float L=length(vp); vec3 rd=normalize((uInvView*vec4(vp/L,0.)).xyz); float far=min(L,uMaxD);
  float j=ign(gl_FragCoord.xy+uSeed*5.588); vec3 acc=vec3(0.); float tr=1.; float t0=0.;
  float mph=hg(dot(rd,uMoonDir),.55)*1.3+.03;
  for(int i=0;i<FS;i++){
    float a=(float(i)+1.)/float(FS); float t1=far*a*(.35+.65*a); float dt=t1-t0; float t=t0+dt*j; t0=t1; vec3 p=uCam+rd*t; bool in_=inside(p);
    float den; vec3 li=vec3(0.);
    if(in_){ den=uDust; li+=uFogCol*.05; }
    else { float gy=texture2D(uHMap,(p.xz-uArea.xy)*uArea.zw).r; float h=max(p.y-gy,0.); vec3 w=vec3(uTime*.35,0.,uTime*.12);
      float n=texture2D(uNoise,(p.xz+w.xz)*.021+p.y*.02).r*.65+texture2D(uNoise,(p.xz+w.xz*1.7)*.067-p.y*.05).g*.35;
      den=uFogDen*(.30+1.05*exp(-h*.42)*smoothstep(.22,.8,n)*1.9+.35*n); li+=uFogCol*(.6+.4*exp(-h*.15));
      li+=uMoonCol*mph*shade(tMoon,uMoonMat,p); }
    for(int k=0;k<2;k++){ if(uSC[k].r+uSC[k].b<.001) continue; vec3 v=p-uSP[k]; float r=length(v); vec3 vn=v/max(r,.05); float c=dot(vn,uSD[k]);
      float cone=smoothstep(uSA[k].x,uSA[k].y,c); if(cone<=0.) continue; float at=cone*(k==0?smoothstep(.15,1.6,r):1.)/max(r*r,.18)*pow(clamp(1.-pow(r/uSA[k].z,4.),0.,1.),2.);
      float s=k==0?shade(tSpot[0],uSpotMat[0],p):shade(tSpot[1],uSpotMat[1],p);
      float mo=in_?.55+.9*texture2D(uNoise,p.xz*.9+p.y*.7+uTime*.013).b:1.; li+=uSC[k]*at*s*(hg(dot(rd,-vn),.5)*1.2+.05)*mo; }
    for(int k=0;k<5;k++){ if(uPC[k].r+uPC[k].g<.001) continue; vec3 v=p-uPP[k]; if(any(lessThan(p,uPMin[k]))||any(greaterThan(p,uPMax[k]))) continue; float r2=dot(v,v); li+=uPC[k]*.08/(r2+.10); }
    float e=exp(-den*dt); acc+=tr*li*(1.-e); tr*=e;
  }
  if(L>uMaxD){ float e=inside(uCam)?1.:exp(-uFogDen*.75*min(L-uMaxD,60.)); acc+=tr*(1.-e)*uFogCol*.75; tr*=e; }
  gl_FragColor=vec4(acc,tr);
}`;

const BLUR = /* glsl */ `${DEPTH} varying vec2 vUv; uniform sampler2D tFog, tAO; uniform vec2 uDir, uAoDir; uniform float uAoOn;
layout(location=1) out vec4 oAO;
void main(){ float z0=linZ(texture2D(tDepth,vUv).r); vec4 f=vec4(0.); float a=0., w=0.;
  for(int i=-3;i<=3;i++){ float fi=float(i); vec2 uv=vUv+uDir*fi; float z=linZ(texture2D(tDepth,uv).r); float k=exp(-fi*fi*.14)*(1./(1.+abs(z-z0)*4./max(z0*.12,.05))); f+=texture2D(tFog,uv)*k; a+=(uAoOn>.5?texture2D(tAO,vUv+uAoDir*fi).r:1.)*k; w+=k; }
  gl_FragColor=f/w; oAO=vec4(a/w); }`;

const COMP = /* glsl */ `${DEPTH} varying vec2 vUv; uniform sampler2D tScene, tFog, tAO; uniform vec2 uFogTexel;
void main(){ vec3 c=texture2D(tScene,vUv).rgb; if(any(isnan(c))||any(isinf(c))) c=vec3(0.); c=min(c,vec3(40.)); float z0=linZ(texture2D(tDepth,vUv).r);
  vec4 f=vec4(0.); float ao=0., w=0.; vec2 base=(floor(vUv/uFogTexel-.5)+.5)*uFogTexel; vec2 fr=(vUv-base)/uFogTexel;
  for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1),float(i>>1)); vec2 uv=base+o*uFogTexel; float z=linZ(texture2D(tDepth,uv).r); vec2 b=mix(1.-fr,fr,o); float k=(b.x*b.y+.002)/(.02+abs(z-z0)/max(z0*.08,.04)); f+=texture2D(tFog,uv)*k; ao+=texture2D(tAO,uv).r*k; w+=k; }
  f/=w; ao/=w; float lum=dot(c,vec3(.3,.5,.2)); ao=mix(ao,1.,clamp(lum*.9,0.,.6));
  gl_FragColor=vec4(c*ao*f.a+f.rgb,1.); }`;

const DOWN = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 g(vec2 o){ vec3 c=texture2D(tSrc,vUv+o*uTexel).rgb; if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.12,1.1,l); c/=1.+l*.12; } return c; }
void main(){ vec3 c=g(vec2(0.))*4.+g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)); gl_FragColor=vec4(c/8.,1.); }`;
const UP = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; uniform float uK;
void main(){ vec2 t=uTexel; vec3 c=(texture2D(tSrc,vUv+vec2(-2.,0.)*t).rgb+texture2D(tSrc,vUv+vec2(2.,0.)*t).rgb+texture2D(tSrc,vUv+vec2(0.,2.)*t).rgb+texture2D(tSrc,vUv+vec2(0.,-2.)*t).rgb
 +2.*(texture2D(tSrc,vUv+vec2(-1.,1.)*t).rgb+texture2D(tSrc,vUv+vec2(1.,1.)*t).rgb+texture2D(tSrc,vUv+vec2(1.,-1.)*t).rgb+texture2D(tSrc,vUv+vec2(-1.,-1.)*t).rgb))/12.; gl_FragColor=vec4(texture2D(tAdd,vUv).rgb+c*uK,1.); }`;

const FINAL = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tBloom; uniform vec2 uTexel; uniform float uTime, uExp, uBright, uFear, uFade, uWarm, uFlash, uBlur, uSat, uRed, uGrain, uSepia; uniform vec3 uFadeCol;
vec3 tone(vec3 x){ x*=.72; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float lm(vec3 c){ return dot(tone(c*uExp),vec3(.3,.59,.11)); }
vec3 aa(vec2 uv){ vec3 c=texture2D(tSrc,uv).rgb;
  #ifdef FXAA
  float m=lm(c), n=lm(texture2D(tSrc,uv+vec2(0.,uTexel.y)).rgb), s=lm(texture2D(tSrc,uv-vec2(0.,uTexel.y)).rgb), e=lm(texture2D(tSrc,uv+vec2(uTexel.x,0.)).rgb), w=lm(texture2D(tSrc,uv-vec2(uTexel.x,0.)).rgb);
  float hi=max(m,max(max(n,s),max(e,w))), lo=min(m,min(min(n,s),min(e,w))); if(hi-lo<max(.02,hi*.13)) return c;
  vec2 d=vec2(n-s,-(e-w)); d=vec2((s-n),(e-w)); d=vec2(d.x,d.y); float l=1./(min(abs(d.x),abs(d.y))+.03); d=clamp(d*l,-4.,4.)*uTexel;
  vec3 a=.5*(texture2D(tSrc,uv+d*-.166).rgb+texture2D(tSrc,uv+d*.166).rgb), b=a*.5+.25*(texture2D(tSrc,uv-d*.5).rgb+texture2D(tSrc,uv+d*.5).rgb); float lb=lm(b); return (lb<lo||lb>hi)?a:b;
  #else
  return c;
  #endif
}
void main(){ vec2 uv=vUv, c=uv-.5; float r2=dot(c,c);
  float wob=uFear*uFear*.0035; uv+=vec2(sin(uv.y*9.+uTime*2.1),cos(uv.x*8.+uTime*1.7))*wob; float ca=(.0006+uFear*.0075)*(r2*3.2+.08);
  vec3 col=aa(uv); if(ca>.0004){ vec2 o=normalize(c+1e-5)*ca; col.r=mix(col.r,texture2D(tSrc,uv+o).r,.9); col.b=mix(col.b,texture2D(tSrc,uv-o).b,.9); }
  vec3 bl=texture2D(tBloom,uv).rgb; col+=bl*.085; if(uBlur>.001) col=mix(col,bl*.17+col*.2,uBlur);
  col*=uExp; col+=uFlash*vec3(.55,.68,.85)*.25;
  col=tone(col);
  // холодные тени снаружи, тёплый полумрак внутри
  float l=dot(col,vec3(.3,.59,.11)); vec3 cold=mix(vec3(.82,1.05,1.05),vec3(1.02,1.,.96),smoothstep(.0,.55,l)), warm=mix(vec3(.90,1.0,1.02),vec3(1.0,1.,.93),smoothstep(.0,.35,l));
  col*=mix(cold,warm,uWarm); col=mix(vec3(l),col,uSat*(1.-.45*uFear)); col=col+vec3(.0,.0022,.0032)*(1.-uWarm);
  col=pow(max(col,0.),vec3(1./(1.0+.22*(uBright-1.)*2.))); col*=1.+.35*(uBright-1.);
  col=mix(col,vec3(l*1.08,l*.93,l*.70),uSepia);
  float vg=1.-smoothstep(.16,.62+.10*(1.-uFear),r2*(1.15+uFear*.9)); col*=mix(.42,1.,vg); col=mix(col,col*vec3(1.1,.25,.2)+vec3(.06,0.,0.)*r2*2.,uRed*smoothstep(.05,.5,r2));
  col=pow(col,vec3(1./2.2)); 
  float g=hash(gl_FragCoord.xy+fract(uTime*13.7)*431.)-.5; float g2=hash(floor(gl_FragCoord.xy*.5)+fract(uTime*11.3)*171.)-.5; col+=(g*.6+g2*.4)*(.040+.03*uFear)*uGrain*(1.-l*.7);
  col=mix(col,uFadeCol,uFade); gl_FragColor=vec4(col,1.); }`;

export class Engine {
  constructor(canvas) {
    const r = (this.r = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: false,
      alpha: false,
    }));
    r.outputColorSpace = T.LinearSRGBColorSpace;
    r.toneMapping = T.NoToneMapping;
    r.info.autoReset = false;
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.shadowMap.autoUpdate = true;
    r.setPixelRatio(1);
    r.autoClear = false;
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(68, 1, 0.045, 260);
    this.cam.rotation.order = 'YXZ';
    this.scene.add(this.cam);
    this.scene.matrixWorldAutoUpdate = true;
    this.fx = { exposure: 2.35, fear: 0, fade: 1, fadeCol: new T.Color(0, 0, 0), warm: 0, flash: 0, blur: 0, sat: 0.92, red: 0, sepia: 0, inside: 0 };
    this.dyn = 1;
    this.frame = 0;
    this.ms = 16;
    this.t = 0;
    this.hooks = [];
    this.fogBoxes = Array.from({ length: 4 }, () => [new T.Vector3(1e5, 1e5, 1e5), new T.Vector3(1e5, 1e5, 1e5)]);
    this.quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qs = new T.Scene();
    this.qs.add(this.quad);
    this.qs.matrixWorldAutoUpdate = false;
    this.rt = {};
    this.u = {};
    onSettings((s, k) => {
      if (!k || k === 'quality') this.dirty = true;
    });
    addEventListener('resize', () => {
      this.dirty = true;
    });
  }
  mat(name, fs, uniforms, defines = {}, extra = {}) {
    const m = new T.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false, ...extra });
    m.toneMapped = false;
    return (this.u[name] = m);
  }
  build() {
    this.dirty = false;
    const Q = q(),
      c = this.r.domElement,
      W = Math.max(2, c.clientWidth || innerWidth),
      H = Math.max(2, c.clientHeight || innerHeight);
    const lim = Math.min(1, 1500 / H),
      // у телефона мало точек CSS и много настоящих: без поправки картинка была бы мыльной
      base = this.forceScale ?? Q.scale * Math.min(1, lim) * (TOUCH ? Math.max(1, Math.min(1.5, devicePixelRatio * 0.6)) : 1);
    const s = base * this.dyn;
    this.r.setSize(W, H, false);
    const w = (this.w = Math.max(2, Math.round(W * s))),
      h = (this.h = Math.max(2, Math.round(H * s)));
    this.cam.aspect = W / H;
    this.cam.updateProjectionMatrix();
    for (const k in this.rt) {
      this.rt[k].depthTexture?.dispose();
      this.rt[k].dispose();
    }
    this.rt = {};
    const mk = (n, ww, hh, o = {}) =>
      (this.rt[n] = new T.WebGLRenderTarget(Math.max(1, ww | 0), Math.max(1, hh | 0), {
        type: T.HalfFloatType,
        depthBuffer: false,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        generateMipmaps: false,
        ...o,
      }));
    const dt = new T.DepthTexture(w, h, T.UnsignedIntType);
    dt.minFilter = dt.magFilter = T.NearestFilter;
    mk('main', w, h, { depthBuffer: true, depthTexture: dt, samples: Q.msaa });
    const fw = w / Q.fogDiv,
      fh = h / Q.fogDiv;
    mk('fog', fw, fh);
    mk('ao', w / 2, h / 2, { type: T.UnsignedByteType, format: T.RedFormat });
    mk('b1', fw, fh, { count: 2 });
    mk('b2', fw, fh, { count: 2 });
    mk('comp', w, h);
    this.nb = Q.bloom;
    for (let i = 0; i < this.nb; i++) {
      mk('d' + i, w >> (i + 1), h >> (i + 1));
      mk('u' + i, w >> (i + 1), h >> (i + 1));
    }
    if (Q.refl) {
      mk('refl', w * Q.refl, h * Q.refl, { depthBuffer: true });
    }
    for (const k in this.u) this.u[k].dispose();
    this.u = {};
    const D = {
      tDepth: { value: dt },
      uInvProj: { value: new T.Matrix4() },
      uInvView: { value: new T.Matrix4() },
      uNF: { value: new T.Vector2(this.cam.near, this.cam.far) },
    };
    this.D = D;
    if (Q.ao) this.mat('ao', AO, { ...D, uTexel: { value: new T.Vector2(1 / w, 1 / h) }, uProjY: { value: 1 } }, { AOS: Q.ao });
    const A = (n, f) => ({ value: Array.from({ length: n }, f) }),
      V = () => new T.Vector3();
    this.mat(
      'fog',
      FOG,
      {
        ...D,
        uCam: { value: V() },
        uTime: U.uTime,
        uFogDen: { value: 0.03 },
        uInside: { value: 0 },
        uDust: { value: 0.012 },
        uRain: { value: 1 },
        uMaxD: { value: 46 },
        uSeed: { value: 0 },
        uFogCol: U.uFogCol,
        uMoonDir: { value: V() },
        uMoonCol: { value: V() },
        tMoon: { value: null },
        uMoonMat: { value: new T.Matrix4() },
        uNoise: U.uNoise,
        tSpot: { value: [null, null] },
        uSpotMat: A(2, () => new T.Matrix4()),
        uSP: A(2, V),
        uSD: A(2, V),
        uSC: A(2, V),
        uSA: A(2, V),
        uPP: A(5, V),
        uPC: A(5, V),
        uPMin: A(5, V),
        uPMax: A(5, V),
        uHMin: { value: this.fogBoxes.map(b => b[0]) },
        uHMax: { value: this.fogBoxes.map(b => b[1]) },
        uHMap: U.uHMap,
        uArea: U.uArea,
      },
      { FS: Q.fogSteps }
    );
    this.mat(
      'blur',
      BLUR,
      {
        ...D,
        tFog: { value: null },
        tAO: { value: null },
        uDir: { value: new T.Vector2() },
        uAoDir: { value: new T.Vector2() },
        uAoOn: { value: Q.ao ? 1 : 0 },
      },
      {},
      {
        glslVersion: T.GLSL3,
        fragmentShader: BLUR.replace('varying vec2 vUv;', 'in vec2 vUv; layout(location=0) out vec4 oC;')
          .replace('gl_FragColor', 'oC')
          .replace(/texture2D/g, 'texture'),
        vertexShader: VS.replace('varying', 'out'),
      }
    );
    this.mat('comp', COMP, {
      ...D,
      tScene: { value: this.rt.main.texture },
      tFog: { value: null },
      tAO: { value: null },
      uFogTexel: { value: new T.Vector2(1 / this.rt.fog.width, 1 / this.rt.fog.height) },
    });
    this.mat('down', DOWN, { tSrc: { value: null }, uTexel: { value: new T.Vector2() }, uFirst: { value: 0 } });
    this.mat('up', UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new T.Vector2() }, uK: { value: 1 } });
    this.mat(
      'final',
      FINAL,
      {
        tSrc: { value: this.rt.comp.texture },
        tBloom: { value: this.rt.u0.texture },
        uTexel: { value: new T.Vector2(1 / w, 1 / h) },
        uTime: U.uTime,
        uExp: { value: 1 },
        uBright: { value: 1 },
        uFear: { value: 0 },
        uFade: { value: 0 },
        uFadeCol: { value: this.fx.fadeCol },
        uWarm: { value: 0 },
        uFlash: { value: 0 },
        uBlur: { value: 0 },
        uSat: { value: 1 },
        uRed: { value: 0 },
        uGrain: { value: 1 },
        uSepia: { value: 0 },
      },
      Q.msaa ? {} : { FXAA: 1 }
    );
    this.onQuality?.(Q);
  }
  pass(name, target) {
    this.quad.material = this.u[name];
    this.r.setRenderTarget(target);
    this.r.render(this.qs, this.quadCam);
  }

  // отражение в плоскости y = h (лужи)
  renderReflection(h) {
    const rt = this.rt.refl;
    if (!rt) return;
    const c = this.cam,
      v = (this.vc ||= new T.PerspectiveCamera());
    const p = c.getWorldPosition(new T.Vector3()),
      d = c.getWorldDirection(new T.Vector3()),
      up = new T.Vector3(0, 1, 0).applyQuaternion(c.getWorldQuaternion(new T.Quaternion()));
    v.position.set(p.x, 2 * h - p.y, p.z);
    d.y *= -1;
    up.y *= -1;
    v.up.copy(up);
    v.lookAt(v.position.clone().add(d));
    v.projectionMatrix.copy(c.projectionMatrix);
    v.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    v.updateMatrixWorld();
    v.layers.set(2);
    U.uClipY.value = h - 0.02;
    this.aux(rt, v, 1);
    U.uClipY.value = -1e4;
  }
  aux(rt, cam, fog) {
    const r = this.r,
      a = r.shadowMap.enabled;
    const au = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const ro = U.uReflOn.value;
    U.uReflOn.value = 0;
    U.uFogOn.value = fog;
    const eye = U.uEye.value.clone();
    if (this.auxEye) U.uEye.value.copy(this.auxEye);
    r.setRenderTarget(rt);
    r.setClearColor(new T.Color().setRGB(U.uFogCol.value.x, U.uFogCol.value.y, U.uFogCol.value.z), 1);
    r.clear();
    r.render(this.scene, cam);
    U.uFogOn.value = 0;
    U.uReflOn.value = ro;
    r.shadowMap.autoUpdate = au;
    r.shadowMap.enabled = a;
    U.uEye.value.copy(eye);
  }
  render(dt) {
    if (this.dirty) this.build();
    const r = this.r,
      rt = this.rt,
      fx = this.fx,
      Q = q();
    this.frame++;
    r.info.reset();
    this.cam.updateMatrixWorld();
    this.cam.getWorldPosition(U.uEye.value);
    U.uRes.value.set(this.w, this.h);
    U.uReflOn.value = 0;
    for (const f of this.hooks) f(dt); // отражения и зеркало до основного кадра
    r.setRenderTarget(rt.main);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(this.scene, this.cam);
    this.mainInfo = { calls: r.info.render.calls, tris: r.info.render.triangles };
    const D = this.D;
    D.uInvProj.value.copy(this.cam.projectionMatrixInverse);
    D.uInvView.value.copy(this.cam.matrixWorld);
    D.uNF.value.set(this.cam.near, this.cam.far);
    if (Q.ao) {
      this.u.ao.uniforms.uProjY.value = this.cam.projectionMatrix.elements[5];
      this.pass('ao', rt.ao);
    }
    this.fogUniforms?.(this.u.fog.uniforms);
    this.u.fog.uniforms.uSeed.value = this.frame % 8;
    this.u.fog.uniforms.uFogDen.value = U.uFogDen.value;
    this.u.fog.uniforms.uCam.value.copy(U.uEye.value);
    this.pass('fog', rt.fog);
    const b = this.u.blur.uniforms,
      fw = rt.fog.width,
      fh = rt.fog.height;
    b.tFog.value = rt.fog.texture;
    b.tAO.value = rt.ao.texture;
    b.uDir.value.set(1 / fw, 0);
    b.uAoDir.value.set(1 / rt.ao.width, 0);
    this.pass('blur', rt.b1);
    b.tFog.value = rt.b1.textures[0];
    b.tAO.value = rt.b1.textures[1];
    b.uDir.value.set(0, 1 / fh);
    b.uAoDir.value.set(0, 1 / fh);
    b.uAoOn.value = 1;
    this.pass('blur', rt.b2);
    b.uAoOn.value = Q.ao ? 1 : 0;
    this.u.comp.uniforms.tFog.value = rt.b2.textures[0];
    this.u.comp.uniforms.tAO.value = rt.b2.textures[1];
    this.pass('comp', rt.comp);
    const d = this.u.down.uniforms,
      up = this.u.up.uniforms;
    let src = rt.comp;
    for (let i = 0; i < this.nb; i++) {
      d.tSrc.value = src.texture;
      d.uTexel.value.set(1 / src.width, 1 / src.height);
      d.uFirst.value = i ? 0 : 1;
      this.pass('down', rt['d' + i]);
      src = rt['d' + i];
    }
    for (let i = this.nb - 2; i >= 0; i--) {
      up.tSrc.value = (i === this.nb - 2 ? rt['d' + (i + 1)] : rt['u' + (i + 1)]).texture;
      up.tAdd.value = rt['d' + i].texture;
      up.uTexel.value.set(1 / rt['d' + (i + 1)].width, 1 / rt['d' + (i + 1)].height);
      this.pass('up', rt['u' + i]);
    }
    const f = this.u.final.uniforms;
    f.uExp.value = fx.exposure;
    f.uBright.value = settings.bright;
    f.uFear.value = fx.fear;
    f.uFade.value = fx.fade;
    f.uWarm.value = fx.warm;
    f.uFlash.value = fx.flash;
    f.uBlur.value = fx.blur;
    f.uSat.value = fx.sat;
    f.uRed.value = fx.red;
    f.uSepia.value = fx.sepia;
    this.pass('final', null);
  }
  // Динамическое разрешение: держим 60 кадров на слабых машинах.
  adapt(ms) {
    if (this.noAdapt || document.hidden || ms > 250) return;
    this.ms = damp(this.ms, ms, 1.2, ms / 1000);
    this.adT = (this.adT || 0) + ms / 1000;
    if (this.adT < 2.5) return;
    if (this.ms > 19.5 && this.dyn > 0.55) {
      this.dyn = clamp(this.dyn - (this.ms > 28 ? 0.15 : 0.08), 0.55, 1);
      this.dirty = true;
      this.adT = 0;
      this.low = (this.low || 0) + 1;
    } else if (this.ms < 17.2 && this.dyn < 1 && (this.low || 0) < 4 && this.adT > 14) {
      this.dyn = clamp(this.dyn + 0.08, 0.55, 1);
      this.dirty = true;
      this.adT = 0;
    }
  }
}
