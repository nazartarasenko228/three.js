// Рендер: HDR-сцена → SSAO → объёмный туман → временное сглаживание → резкость → дождь → bloom → цветокоррекция и виньетка.
import * as T from 'three';
import { U } from './materials.js';
import { settings, onSettings, q, TOUCH } from './settings.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth; uniform mat4 uInvProj, uInvView; uniform vec2 uNF;
float linZ(float d){ return uNF.x*uNF.y / ( uNF.y - d*(uNF.y-uNF.x) ); }
vec3 viewPos(vec2 uv, float d){ vec4 p = uInvProj * vec4( uv*2.-1., d*2.-1., 1. ); return p.xyz/p.w; }
uniform float uJit; float ign(vec2 p){ p+=uJit; return fract( 52.9829189*fract( dot( p, vec2(.06711056,.00583715) ) ) ); }`;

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
uniform vec3 uCam; uniform float uTime, uFogDen, uInside, uDust, uRain, uMaxD; uniform vec3 uFogCol, uMoonDir, uMoonCol; uniform highp sampler2DShadow tMoon; uniform mat4 uMoonMat; uniform sampler2D uNoise;
uniform highp sampler2DShadow tSpot[2]; uniform mat4 uSpotMat[2]; uniform vec3 uSP[2], uSD[2], uSC[2]; uniform vec3 uSA[2];
uniform vec3 uPP[5], uPC[5], uPMin[5], uPMax[5]; uniform vec3 uHMin[4], uHMax[4]; uniform sampler2D uHMap; uniform vec4 uArea;
float shade(sampler2DShadow m, mat4 M, vec3 p){ vec4 c=M*vec4(p,1.); c.xyz/=c.w; if(any(greaterThan(abs(c.xyz-.5),vec3(.5)))) return 1.; return texture(m,vec3(c.xy,c.z-.0006)); }
float hg(float c,float g){ float k=1.+g*g-2.*g*c; return .0796*(1.-g*g)/(k*sqrt(k)); }
bool inside(vec3 p){ for(int i=0;i<4;i++) if(all(greaterThan(p,uHMin[i]))&&all(lessThan(p,uHMax[i]))) return true; return false; }
void main(){
  float d=texture2D(tDepth,vUv).r; vec3 vp=viewPos(vUv,d); float L=length(vp); vec3 rd=normalize((uInvView*vec4(vp/L,0.)).xyz); float far=min(L,uMaxD);
  float j=ign(gl_FragCoord.xy+17.); vec3 acc=vec3(0.); float tr=1.; float t0=0.;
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
  gl_FragColor=vec4(c*ao*f.a+f.rgb,texture2D(tScene,vUv).a); }`;

// Временное сглаживание: камера каждый кадр сдвинута на долю точки, прошлые кадры накладываются со своим движением.
// Края, листва, тени и туман получаются ровными без потери чёткости.
const TAA = /* glsl */ `varying vec2 vUv; uniform sampler2D tCur, tHist; uniform highp sampler2D tDepth; uniform mat4 uRe, uReT; uniform vec2 uTexel, uJ; uniform float uNew, uHold;
vec3 enc(vec3 c){ c/=1.+max(c.r,max(c.g,c.b)); return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
vec3 dec(vec3 y){ vec3 c=max(vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z),0.); return c/max(1.-max(c.r,max(c.g,c.b)),.004); }
vec3 past(vec2 uv){ vec2 p=uv/uTexel, c=floor(p-.5)+.5, f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f); vec2 w12=w1+w2, t0=(c-1.)*uTexel, t3=(c+2.)*uTexel, t12=(c+w2/w12)*uTexel;
  vec4 r=vec4(texture2D(tHist,vec2(t12.x,t0.y)).rgb,1.)*(w12.x*w0.y)+vec4(texture2D(tHist,vec2(t0.x,t12.y)).rgb,1.)*(w0.x*w12.y)+vec4(texture2D(tHist,t12).rgb,1.)*(w12.x*w12.y)+vec4(texture2D(tHist,vec2(t3.x,t12.y)).rgb,1.)*(w3.x*w12.y)+vec4(texture2D(tHist,vec2(t12.x,t3.y)).rgb,1.)*(w12.x*w3.y);
  return max(r.rgb/r.a,vec3(0.)); }
void main(){
  float d=1.; vec2 o=vec2(0.); vec3 m=vec3(0.), q=vec3(0.), cur=vec3(0.), lo=vec3(9.), hi=vec3(-9.); float ws=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 k=vec2(float(x),float(y)), uv=vUv+k*uTexel; float z=texture2D(tDepth,uv).r; if(z<d){ d=z; o=k; }
    vec3 c=enc(texture2D(tCur,uv).rgb); m+=c; q+=c*c; vec2 e=k-uJ; float w=exp(-2.29*dot(e,e)); cur+=c*w; ws+=w; if(abs(x)+abs(y)<2){ lo=min(lo,c); hi=max(hi,c); } }
  cur/=ws; m/=9.; vec3 s=sqrt(max(q/9.-m*m,vec3(0.)));
  float tag=texture2D(tCur,vUv+o*uTexel).a;
  vec2 v=vec2(0.); if(tag>.35&&d>=uHold){ vec2 n=(vUv+o*uTexel)*2.-1.; vec4 p=(tag<.75?uReT:uRe)*vec4(n,d*2.-1.,1.); if(p.w>0.) v=(p.xy/p.w-n)*.5+uJ*uTexel; }
  vec2 h=vUv+v; float mv=length(v/uTexel);
  vec3 a=max(min(lo,cur),m-1.25*s), b=min(max(hi,cur),m+1.25*s), c=enc(past(h)), g=clamp(c,min(a,b),max(a,b));
  float k=mix(.07,.16,clamp(mv*.12,0.,1.)); k=max(k,.35*smoothstep(.05,.4,abs(c.x-g.x)/max(.08,max(c.x,g.x))));
  if(uNew>.5||any(lessThan(h,vec2(0.)))||any(greaterThan(h,vec2(1.)))) k=1.;
  gl_FragColor=vec4(dec(mix(g,cur,k)),1.); }`;
// резкость: возвращает мелким деталям контраст, который съедает сглаживание; не даёт ореолов
const SHARP = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uK;
vec3 T(vec2 o){ vec3 c=texture2D(tSrc,vUv+o*uTexel).rgb; return c/(1.+max(c.r,max(c.g,c.b))); }
void main(){ vec3 e=T(vec2(0.)), b=T(vec2(0.,-1.)), d=T(vec2(-1.,0.)), f=T(vec2(1.,0.)), h=T(vec2(0.,1.)); vec3 lo=min(min(b,d),min(f,h)), hi=max(max(b,d),max(f,h));
  vec3 l=max(-min(lo,e)/max(4.*max(hi,e),1e-4),(1.-max(hi,e))/min(4.*min(lo,e)-4.,-1e-4)); float w=max(-.1875,min(max(l.r,max(l.g,l.b)),0.))*uK;
  vec3 c=clamp((w*(b+d+f+h)+e)/(4.*w+1.),0.,.996); gl_FragColor=vec4(c/(1.-max(c.r,max(c.g,c.b))),1.); }`;

const DOWN = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 g(vec2 o){ vec3 c=texture2D(tSrc,vUv+o*uTexel).rgb; if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.12,1.1,l); c/=1.+l*.12; } return c; }
void main(){ vec3 c=g(vec2(0.))*4.+g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)); gl_FragColor=vec4(c/8.,1.); }`;
const UP = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; uniform float uK;
void main(){ vec2 t=uTexel; vec3 c=(texture2D(tSrc,vUv+vec2(-2.,0.)*t).rgb+texture2D(tSrc,vUv+vec2(2.,0.)*t).rgb+texture2D(tSrc,vUv+vec2(0.,2.)*t).rgb+texture2D(tSrc,vUv+vec2(0.,-2.)*t).rgb
 +2.*(texture2D(tSrc,vUv+vec2(-1.,1.)*t).rgb+texture2D(tSrc,vUv+vec2(1.,1.)*t).rgb+texture2D(tSrc,vUv+vec2(1.,-1.)*t).rgb+texture2D(tSrc,vUv+vec2(-1.,-1.)*t).rgb))/12.; gl_FragColor=vec4(texture2D(tAdd,vUv).rgb+c*uK,1.); }`;

const FINAL = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc, tBloom; uniform vec2 uTexel; uniform float uTime, uExp, uBright, uFear, uFade, uWarm, uFlash, uBlur, uSat, uRed, uSepia, uUp; uniform vec3 uFadeCol;
vec3 tone(vec3 x){ x*=.72; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// картинка меньше экрана: растягиваем бикубически, а не ступеньками
vec3 tex(vec2 uv){
  if(uUp<.5) return texture2D(tSrc,uv).rgb;
  vec2 p=uv/uTexel, c=floor(p-.5)+.5, f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f); vec2 w12=w1+w2, t0=(c-1.)*uTexel, t3=(c+2.)*uTexel, t12=(c+w2/w12)*uTexel;
  vec4 r=vec4(texture2D(tSrc,vec2(t12.x,t0.y)).rgb,1.)*(w12.x*w0.y)+vec4(texture2D(tSrc,vec2(t0.x,t12.y)).rgb,1.)*(w0.x*w12.y)+vec4(texture2D(tSrc,t12).rgb,1.)*(w12.x*w12.y)+vec4(texture2D(tSrc,vec2(t3.x,t12.y)).rgb,1.)*(w3.x*w12.y)+vec4(texture2D(tSrc,vec2(t12.x,t3.y)).rgb,1.)*(w12.x*w3.y);
  return max(r.rgb/r.a,vec3(0.)); }
void main(){ vec2 uv=vUv, c=uv-.5; float r2=dot(c,c);
  float wob=uFear*uFear*.0035; uv+=vec2(sin(uv.y*9.+uTime*2.1),cos(uv.x*8.+uTime*1.7))*wob; float ca=uFear*uFear*.0075*(r2*3.2+.08);
  vec3 col=tex(uv); if(ca>.0004){ vec2 o=normalize(c+1e-5)*ca; col.r=mix(col.r,texture2D(tSrc,uv+o).r,.9); col.b=mix(col.b,texture2D(tSrc,uv-o).b,.9); }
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
  // едва заметная зернистость нужна, чтобы плавные тени не шли полосами; сильнее она только от страха
  float g=hash(gl_FragCoord.xy+fract(uTime*13.7)*431.)+hash(gl_FragCoord.xy+fract(uTime*11.3)*171.)-1.; col+=g*(.0045+.022*uFear*uFear)*(1.-l*.6);
  col=mix(col,uFadeCol,uFade); gl_FragColor=vec4(col,1.); }`;

function halton(i, b) {
  let f = 1,
    r = 0;
  for (; i > 0; i = (i / b) | 0) r += (f /= b) * (i % b);
  return r;
}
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
    this.fx = { exposure: 2.35, fear: 0, fade: 1, fadeCol: new T.Color(0, 0, 0), warm: 0, flash: 0, blur: 0, sat: 0.92, red: 0, sepia: 0, inside: 0 };
    this.over = new T.Scene(); // дождь и брызги: быстрые штрихи рисуются после временного сглаживания, иначе оно их съест
    this.over.matrixWorldAutoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false; // матрицы считаются один раз за кадр, а не перед каждым проходом
    this.dyn = 1;
    this.jit = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
    this.vp = new T.Matrix4();
    this.vp0 = new T.Matrix4();
    this.eyeP = new T.Vector3();
    this.times = [];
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
      if (!k || k === 'quality') this.fresh = true; // новые шейдеры нужны только новой графике
      if (!k || k === 'quality' || k === 'sharp') {
        this.dyn = 1;
        this.dirty = true;
      }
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
  // имя видеокарты, которую дал браузер; soft — рисует процессор, weak — встроенная
  gpu() {
    const gl = this.r.getContext(),
      x = gl.getExtension('WEBGL_debug_renderer_info'),
      raw = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''),
      name = (raw.match(/^ANGLE \([^,]*,\s*(.+?)(?:\s*\(0x[0-9a-f]+\))?(?:\s+Direct3D.*|,.*)?\)$/i)?.[1] || raw).slice(0, 70),
      kind = /swiftshader|llvmpipe|basic render|software/i.test(raw)
        ? 'soft'
        : /intel|radeon\(tm\) (graphics|vega)|radeon graphics|vega \d+ graphics/i.test(raw) && !/\barc\b.*\b[ab]\d{3}/i.test(raw)
          ? 'weak'
          : 'ok';
    return { name, kind };
  }
  // размер кадра в настоящих точках экрана: масштаб Windows и плотность экрана телефона учтены
  size() {
    const Q = q(),
      c = this.r.domElement,
      W = Math.max(2, c.clientWidth || innerWidth),
      H = Math.max(2, c.clientHeight || innerHeight),
      d = Math.max(0.5, devicePixelRatio || 1),
      own = settings.sharp === 'auto' ? 1 : +settings.sharp,
      side = Math.min(W, H) * d;
    const s = this.forceScale ? this.forceScale / d : Math.min(Q.scale, Q.lines / side) * own * this.dyn,
      // холст не больше экрана: лишние точки всё равно никто не увидит
      cw = Math.round(W * d),
      ch = Math.round(H * d);
    return { W, H, cw, ch, w: Math.max(2, Math.round(W * d * s)), h: Math.max(2, Math.round(H * d * s)) };
  }
  build() {
    this.dirty = false;
    const Q = q(),
      { W, H, cw, ch, w, h } = this.size();
    if (!this.fresh && this.w === w && this.h === h && this.cw === cw && this.ch === ch) return;
    this.r.setSize(cw, ch, false);
    this.w = w;
    this.h = h;
    this.cw = cw;
    this.ch = ch;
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
    mk('main', w, h, { depthBuffer: true, depthTexture: dt });
    const fw = w / Q.fogDiv,
      fh = h / Q.fogDiv;
    mk('fog', fw, fh);
    mk('ao', w / 2, h / 2, { type: T.UnsignedByteType, format: T.RedFormat });
    mk('b1', fw, fh, { count: 2 });
    mk('b2', fw, fh, { count: 2 });
    mk('comp', w, h);
    mk('h0', w, h);
    mk('h1', w, h);
    mk('out', w, h, { depthBuffer: true, depthTexture: dt }); // глубина общая с основным кадром: дождь прячется за стены
    this.nb = Q.bloom;
    for (let i = 0; i < this.nb; i++) {
      mk('d' + i, w >> (i + 1), h >> (i + 1));
      mk('u' + i, w >> (i + 1), h >> (i + 1));
    }
    if (Q.refl) mk('refl', w * Q.refl, h * Q.refl, { depthBuffer: true });
    this.cut = true;
    if (this.fresh) this.shaders(Q);
    this.fresh = false;
    const u = this.u,
      px = 1 / w,
      py = 1 / h;
    this.D.tDepth.value = dt;
    u.ao?.uniforms.uTexel.value.set(px, py);
    u.comp.uniforms.tScene.value = this.rt.main.texture;
    u.comp.uniforms.uFogTexel.value.set(1 / this.rt.fog.width, 1 / this.rt.fog.height);
    u.taa.uniforms.tCur.value = this.rt.comp.texture;
    u.taa.uniforms.uTexel.value.set(px, py);
    u.sharp.uniforms.uTexel.value.set(px, py);
    u.final.uniforms.tSrc.value = this.rt.out.texture;
    u.final.uniforms.tBloom.value = this.rt.u0.texture;
    u.final.uniforms.uTexel.value.set(px, py);
    u.final.uniforms.uUp.value = w === cw && h === ch ? 0 : 1;
  }
  // шейдеры полноэкранных проходов: от размера кадра не зависят и при смене чёткости остаются прежними
  shaders(Q) {
    for (const k in this.u) this.u[k].dispose();
    this.u = {};
    const D = (this.D = {
        tDepth: { value: null },
        uInvProj: { value: new T.Matrix4() },
        uInvView: { value: new T.Matrix4() },
        uNF: { value: new T.Vector2(this.cam.near, this.cam.far) },
        uJit: U.uJit,
      }),
      v2 = () => ({ value: new T.Vector2() });
    if (Q.ao) this.mat('ao', AO, { ...D, uTexel: v2(), uProjY: { value: 1 } }, { AOS: Q.ao });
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
      tScene: { value: null },
      tFog: { value: null },
      tAO: { value: null },
      uFogTexel: v2(),
    });
    this.mat('taa', TAA, {
      tCur: { value: null },
      tHist: { value: null },
      tDepth: D.tDepth,
      uRe: { value: new T.Matrix4() },
      uTexel: v2(),
      uJ: v2(),
      uNew: { value: 1 },
      uReT: { value: new T.Matrix4() },
      uHold: { value: 0 }, // глубина, ближе которой всё едет вместе с камерой: салон машины
    });
    this.mat('sharp', SHARP, { tSrc: { value: null }, uTexel: v2(), uK: { value: 0.75 } });
    this.mat('down', DOWN, { tSrc: { value: null }, uTexel: { value: new T.Vector2() }, uFirst: { value: 0 } });
    this.mat('up', UP, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new T.Vector2() }, uK: { value: 1 } });
    this.mat('final', FINAL, {
      tSrc: { value: null },
      tBloom: { value: null },
      uTexel: v2(),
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
      uSepia: { value: 0 },
      uUp: { value: 0 },
    });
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
    const cam = this.cam;
    this.scene.updateMatrixWorld();
    cam.getWorldPosition(U.uEye.value);
    U.uRes.value.set(this.w, this.h);
    U.uReflOn.value = 0;
    U.uJit.value = (this.frame % 32) * 5.588238;
    for (const f of this.hooks) f(dt); // отражения и зеркало до основного кадра
    // сдвиг камеры на долю точки: из сдвинутых кадров складывается гладкий
    const [jx, jy] = this.jit[this.frame % 16],
      pe = cam.projectionMatrix.elements,
      p8 = pe[8],
      p9 = pe[9];
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    pe[8] -= (2 * jx) / this.w;
    pe[9] -= (2 * jy) / this.h;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.setRenderTarget(rt.main);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(this.scene, cam);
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
    // прошлый кадр подкладывается под нынешний там, где он был бы виден сейчас
    const ta = this.u.taa.uniforms,
      now = rt['h' + (this.frame & 1)],
      old = rt['h' + ((this.frame + 1) & 1)],
      eye = U.uEye.value,
      fwd = cam.getWorldDirection((this.fw ||= new T.Vector3()));
    if (this.eye0 && (this.eye0.distanceTo(eye) > 1.2 || this.fw0.dot(fwd) < 0.6)) this.cut = true;
    (this.eye0 ||= new T.Vector3()).copy(eye);
    (this.fw0 ||= new T.Vector3()).copy(fwd);
    ta.tHist.value = old.texture;
    ta.uRe.value.copy(this.vp0).multiply(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
    // то же для тела игрока: оно движется вместе с глазами, остаётся только поворот
    ta.uReT.value
      .copy(this.vp0)
      .multiply((this.tm ||= new T.Matrix4()).makeTranslation(this.eyeP.x - eye.x, this.eyeP.y - eye.y, this.eyeP.z - eye.z))
      .multiply(cam.matrixWorld)
      .multiply(cam.projectionMatrixInverse);
    this.eyeP.copy(eye);
    ta.uHold.value = this.hold ? (cam.far * (this.hold - cam.near)) / (this.hold * (cam.far - cam.near)) : 0;
    this.hold = 0;
    ta.uJ.value.set(jx, jy);
    ta.uNew.value = this.cut ? 1 : 0;
    this.pass('taa', now);
    this.cut = false;
    this.vp0.copy(this.vp);
    this.u.sharp.uniforms.tSrc.value = now.texture;
    this.pass('sharp', rt.out);
    if (this.over.children.some(o => o.visible)) r.render(this.over, cam);
    pe[8] = p8;
    pe[9] = p9;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const d = this.u.down.uniforms,
      up = this.u.up.uniforms;
    let src = rt.out;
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
  // Чёткость снижается, только если видеокарта не тянет подолгу: по середине замеров, а не по отдельным рывкам.
  // cpu — сколько заняла работа процессора: если тормозит он, размер кадра ни при чём.
  adapt(ms, cpu = 0) {
    if (this.noAdapt || document.hidden || ms > 250 || settings.sharp !== 'auto') {
      this.times.length = 0;
      return;
    }
    const t = this.times;
    t.push(ms, cpu);
    this.adT = (this.adT || 0) + ms;
    if (this.adT < 4000) return;
    this.adT = 0;
    const mid = k => {
        const a = t.filter((_, i) => i % 2 === k).sort((x, y) => x - y);
        return a[a.length >> 1];
      },
      m = (this.ms = mid(0)),
      c = mid(1),
      now = performance.now(),
      low = TOUCH ? 0.6 : 0.7;
    t.length = 0;
    // прошлое снижение ничего не дало: дело не в размере кадра (экран на 30 Гц, занятый браузер), чёткость возвращается
    if (this.was) {
      const { m: m0, dyn } = this.was;
      this.was = null;
      if (m > m0 * 0.93) {
        this.dyn = dyn;
        this.dirty = true;
        this.rest = now + 600000;
        return;
      }
    }
    if (now < (this.rest || 0)) return;
    if (m > 22 && c < m * 0.7 && this.dyn > low) {
      this.was = { m, dyn: this.dyn };
      this.dyn = Math.max(low, this.dyn - (m > 34 ? 0.2 : 0.1));
      this.back = Math.min(240000, (this.back || 10000) * 2); // вверх пробуем всё реже, чтобы не прыгало туда-сюда
      this.downAt = now;
      this.dirty = true;
    } else if (m < 17.5 && this.dyn < 1 && now - (this.downAt || 0) > (this.back || 0)) {
      this.dyn = Math.min(1, this.dyn + 0.1);
      this.downAt = now;
      this.dirty = true;
    }
  }
}
