// The world behind the glass. Units are metres; the glass is the plane z = 0
// and everything visible sits at z < 0.
import * as THREE from 'three';
import { shared } from './shared.js';
import { DepthMap, castSun, skyOnMesh, paintTexture, BUMP } from './light.js';
import { sprayTexture, pad, sprayMesh, skyOnSprays, sprayDepth, forestSheet } from './plants.js';
import { carParts, WHEELS } from './car.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROOMS = 15, PITCH = 4.2, WALL = -3.6, TUBE_Z = 2.9, VEND_Z = -16.85;
// What each room shows: 0 curtains nearly shut, 1 someone inside, 2 television on, 3 dark and open, 4 dark and shut
const KIND = [0, 1, 2, 3, 0, 1, 4, 2, 3, 0, 4, 1, 3, 4, 0];

const night = { uST: { value: null }, uLT: { value: null }, uGrit: { value: null } };
const GLSL = /* glsl */`
precision highp sampler2DShadow; uniform sampler2DShadow uST; uniform mat4 uLT; uniform sampler2D uGrit;
${BUMP}
float tubeShade(vec3 p){ // the strip lamps hang over sills, handles and boxes, which shade what is below them
  if(p.x>-1.7||p.y>2.36) return 1.; vec3 q=(uLT*vec4(p+vec3(.012,0.,0.),1.)).xyz; float s=0.;
  for(int i=0;i<6;i++) s+=texture(uST,vec3(q.xy+vec2(float(i%3)-1.,float(i/3)-.5)*.0007,q.z-.0004)); return .34+.66*s/6.; }
uniform float uTime, uRain; uniform sampler2D uNoise, uFbm;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ return texture2D(uNoise,p/64.).r; }
float fbm(vec2 p){ return texture2D(uFbm,p/32.).r; }
float flick(float k){ return k==4. ? (.45+.55*step(.35,noise(vec2(uTime*9.,3.)))) : 1.; }
float signFlick(){ return .93+.07*sin(uTime*31.)*step(.8,noise(vec2(uTime*2.,8.))); }
const vec3 FOG=vec3(.012,.066,.082);
float airlight(vec3 l, vec3 rd, float len){ vec3 q=cameraPosition-l; float b=dot(q,rd), h=sqrt(max(dot(q,q)-b*b,.02)); return (atan((b+len)/h)-atan(b/h))/h; }
vec3 litAir(vec3 v, float len){                                                  // glow the lamps leave in the mist
  return vec3(1.,.10,.24)*airlight(vec3(4.7,4.5,-25.7),v,len)*.085*signFlick()
    +vec3(.45,1.,.92)*airlight(vec3(7.75,5.2,-27.),v,len)*.042+vec3(.5,.22,1.)*airlight(vec3(-2.2,1.2,-16.85),v,len)*.009; }
vec3 fog(vec3 c, vec3 p){
  vec3 v=p-cameraPosition; float len=length(v); v/=len;
  float bank=.72+.56*fbm(p.xz*.09+vec2(uTime*.05,p.y*.12));                   // drifting banks
  float f=1.-exp(-max(-p.z,0.)*.024*mix(1.,bank,exp(-max(p.y,0.)*.3)));
  c=mix(c, FOG*(1.+.5*exp(-max(p.y,0.)*.25)), f);
  return c+litAir(v,len);
}
vec3 light(vec3 p, vec3 n){
  vec3 L=mix(vec3(.05,.11,.13),vec3(.13,.27,.31),n.y*.5+.5);
  float shade=tubeShade(p);
  float k0=floor((-p.z-${TUBE_Z.toFixed(2)})/${PITCH.toFixed(2)}+.5);
  for(float i=-1.;i<=1.;i++){
    float k=k0+i; if(k<0.||k>=${ROOMS}.) continue;
    vec3 c=vec3(${(WALL + .22).toFixed(2)},2.4,-(${TUBE_Z.toFixed(2)}+k*${PITCH.toFixed(2)}));
    c.z+=clamp(p.z-c.z,-.4,.4);
    vec3 d=c-p; float r2=dot(d,d);
    L+=vec3(.55,1.,.95)*max((dot(n,d)/sqrt(r2)+.3)/1.3,0.)/(r2+.22)*1.55*flick(k)*shade;
  }
  vec3 d=vec3(4.7,4.6,-25.5)-p; float r2=dot(d,d);
  L+=vec3(1.,.12,.28)*max(dot(n,d)/sqrt(r2)+.2,0.)*14./(r2+12.);
  d=vec3(-2.3,1.1,${VEND_Z.toFixed(2)})-p; r2=dot(d,d);
  L+=vec3(.5,.35,1.)*max(dot(n,d)/sqrt(r2)+.1,0.)*1.1/(r2+.3);
  return L;
}`;

const VERT = /* glsl */`
varying vec3 vP,vN,vC,vL; varying vec2 vUv; varying float vGlow,vA;
attribute float glow;
#ifdef AO
attribute float ao;
#endif
void main(){ vL=position; vA=1.;
  #ifdef AO
  vA=ao;
  #endif
  vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal);
  vUv=uv; vGlow=glow;
  #ifdef USE_COLOR
  vC=color;
  #else
  vC=vec3(1.);
  #endif
  gl_Position=projectionMatrix*viewMatrix*w; }`;

const shader = (body, uniforms = {}, opts = {}) => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...night, ...uniforms }, vertexShader: VERT,
  fragmentShader: `varying vec3 vP,vN,vC,vL; varying vec2 vUv; varying float vGlow,vA;\n${GLSL}\n${body}`, ...opts });

// ---- geometry helpers -------------------------------------------------------
function paint(g, color, glow = 0) {
  const c = new THREE.Color(color), n = g.attributes.position.count;
  const col = new Float32Array(n * 3), gl = new Float32Array(n).fill(glow);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('glow', new THREE.BufferAttribute(gl, 1));
  return g;
}
const box = (x, y, z, w, h, d, color, glow) => paint(new THREE.BoxGeometry(w, h, d, w > 1 ? 6 : 1, h > 1 ? 8 : 1, Math.min(260, Math.max(1, Math.ceil(d / .28)))).translate(x, y, z), color, glow);
const rod = (x, y, z, r, h, color) => paint(new THREE.CylinderGeometry(r, r, h, 10).translate(x, y, z), color);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

export function buildMotel(renderer) {
  const scene = new THREE.Scene();
  night.uGrit.value ??= paintTexture(renderer, 1024, `vec3 a=cell(u*90.,vec2(90.)), b=cell(u*41.,vec2(41.)); float f=fb(u*10.,vec2(10.)), g=fb(u*60.,vec2(60.)); vec2 w=u+.05*(vec2(fb(u*7.,vec2(7.)),fb(u*7.+5.,vec2(7.)))-.5); vec3 k=cell(w*4.,vec2(4.));
    float stones=(1.-smoothstep(.15,.62,a.x))*(.5+.5*a.z)*.6+(1.-smoothstep(.2,.6,b.x))*.4*b.z; o=vec4(stones,g,smoothstep(.0,.022,k.y),f);`);
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); scene.add(o); return o; };
  const facing = (w, h) => new THREE.PlaneGeometry(w, h).rotateY(Math.PI / 2); // faces the lot (+x)
  const len = ROOMS * PITCH + 3, mid = 2 - len / 2;

  // Sky
  add(new THREE.SphereGeometry(180, 32, 20), shader(`void main(){
    vec3 d=normalize(vP-cameraPosition); float y=abs(d.y);
    vec2 q=d.xz/(y+.22);
    float c=fbm(q*1.4+vec2(uTime*.006,0.)), c2=fbm(q*3.1-vec2(uTime*.01,2.));
    vec3 col=mix(FOG*1.35,vec3(.007,.026,.042),smoothstep(0.,.42,y));
    col*=.55+.95*smoothstep(.2,.75,c*.7+c2*.3);
    col=mix(FOG*1.15,col,smoothstep(.0,.16,y));
    gl_FragColor=vec4(col+litAir(d,180.),1.); }`, {}, { side: THREE.BackSide, depthWrite: false })).renderOrder = 5; // after solid things, so hidden sky is skipped

  // Block wall
  const wall = add(new THREE.PlaneGeometry(len, 2.8, 520, 36).rotateY(Math.PI / 2), shader(`void main(){
    vec2 q=vec2(-vP.z/.42,vP.y/.21); q.x+=.5*mod(floor(q.y),2.);
    vec2 f=abs(fract(q)-.5), px=fwidth(q);
    float line=max(smoothstep(.5-.018-px.x,.5,f.x),smoothstep(.5-.035-px.y,.5,f.y));
    line*=1.-smoothstep(.15,.5,max(px.x,px.y));
    float t=hash(floor(q)); float grime=fbm(vec2(-vP.z*.9,vP.y*1.7));
    vec3 c=vec3(.085,.235,.185)*(.85+.22*t)*(.65+.6*grime);
    c*=mix(.55,1.,smoothstep(.1,.8,vP.y)); c*=1.-.35*line;
    vec4 gt=texture2D(uGrit,vP.zy*.55); float peel=smoothstep(.60,.63,fbm(vP.zy*vec2(1.3,2.1)+3.)+.10*gt.g+.12*smoothstep(.9,.2,vP.y)); c=mix(c,vec3(.20,.215,.19)*(.6+.5*gt.g),peel);      // paint flaked off the block
    float streak=smoothstep(.5,.75,fbm(vec2(vP.z*3.2,vP.y*.35)))*smoothstep(.2,2.4,vP.y); c*=1.-.35*streak;
    float round=min(smoothstep(.5,.40,f.x),smoothstep(.5,.36,f.y))*(1.-smoothstep(.15,.5,max(px.x,px.y)));
    vec3 n=bump(vP,vN,round*.012+gt.g*.007+gt.r*.002-peel*.003+t*.004,1.);
    float wetw=.35+.65*smoothstep(.9,.1,vP.y); vec3 V=normalize(cameraPosition-vP), l=vec3(${(WALL + .3).toFixed(2)},2.4,vP.z)-vP;
    vec3 col=c*light(vP,n)*(.35+.65*vA)*1.25+vec3(.5,1.,.93)*pow(max(dot(n,normalize(normalize(l)+V)),0.),30.)*.10*wetw*vA;
    gl_FragColor=vec4(fog(col,vP),1.); }`, {}, { defines: { AO: 1 } }), WALL, 1.4, mid);

  // Everything built from painted boxes goes into one mesh
  const parts = [
    box(WALL + .65, .075, mid - 2.03, 1.3, .15, len, '#4c6662'),       // walkway
    box(WALL + 1.36, .07, mid - 2.03, .14, .14, len, '#5d7571'),       // curb
    box(WALL - .18, 2.83, mid, 1.78, .08, len, '#6d8078'),        // eave underside
    box(WALL + .74, 2.95, mid, .06, .32, len, '#b04a63'),      // fascia
    box(WALL - .14, 3.12, mid, 1.84, .04, len, '#a34a60'),
  ];
  const tag = [];
  for (let k = 0; k < ROOMS; k++) {
    const z = -k * PITCH, dz = z - 1, wz = z - TUBE_Z, X = WALL;
    parts.push(
      box(X + .03, 1.22, dz, .04, 2.16, .96, '#7d3a4d'),
      box(X + .055, 1.7, dz, .03, .75, .66, '#743547'), box(X + .055, .72, dz, .03, .7, .66, '#743547'),
      box(X + .06, 1.24, dz - .52, .12, 2.2, .1, '#b2566c'), box(X + .06, 1.24, dz + .52, .12, 2.2, .1, '#b2566c'),
      box(X + .06, 2.33, dz, .12, .1, 1.14, '#b2566c'),
      paint(new THREE.SphereGeometry(.045, 12, 8).translate(X + .12, 1.1, dz - .37), '#d8c79a'),
      paint(new THREE.SphereGeometry(.035, 12, 8).translate(X + .1, 1.27, dz - .37), '#d8c79a'),
      // window frame
      box(X + .05, 2.13, wz, .1, .06, 1.6, '#4c8078'), box(X + .05, 1.52, wz + .78, .1, 1.2, .05, '#4c8078'),
      box(X + .05, 1.52, wz - .78, .1, 1.2, .05, '#4c8078'), box(X + .04, 1.52, wz, .06, 1.2, .045, '#4c8078'),
      box(X + .1, .91, wz, .22, .07, 1.72, '#5a9087'),
      // air conditioner
      box(X + .17, .64, wz, .34, .36, .8, '#4b7b72'), box(X + .345, .64, wz + .1, .02, .26, .52, '#2d524c'),
      box(X + .35, .73, wz - .27, .03, .05, .05, '#cfc79f'), box(X + .35, .62, wz - .27, .03, .05, .05, '#cfc79f'),
      box(X + .12, .42, wz + .3, .2, .03, .03, '#2d524c'), box(X + .12, .42, wz - .3, .2, .03, .03, '#2d524c'),
      // tube light
      box(X + .09, 2.46, wz, .18, .1, 1.0, '#6f8f8a'), box(X + .2, 2.4, wz, .06, .06, .9, '#c2fff4', k === 4 ? 2 : 1),
    );
    parts.push(
      box(X + .056, .26, dz, .012, .2, .8, '#8d8a72'), box(X + .4, .165, dz, .55, .03, .85, '#2b3532'),       // kick plate, doormat
      box(X + .075, 1.66, dz, .03, .02, .3, '#5b2636'), box(X + .02, 1.3, dz + .72, .03, .12, .08, '#8f9a8c'), // trim, light switch
      box(X + .03, 2.62, z - 2.1, .05, .05, 4.2, '#5d8078'), box(X + .04, 2.52, wz + .35, .03, .2, .03, '#5d8078'), // conduit
      rod(X + .07, 1.36, z + .12, .04, 2.6, '#7d5a63'), box(X + .1, .2, z + .12, .16, .08, .1, '#7d5a63'),     // downspout
      box(X + .07, 2.0, z + .12, .1, .04, .12, '#5b3b44'), box(X + .07, .9, z + .12, .1, .04, .12, '#5b3b44'),
      box(X + .8, 2.745, z - .4, .05, .1, .05, '#8b3a4f'), box(X + .78, 2.8, z - 2.1, .07, .035, 4.2, '#7d2f45'), // gutter
    );
    if (k % 3 === 1) parts.push(box(X - .3, 3.35, wz, .5, .42, .6, '#4f6a66'), rod(X - .3, 3.65, wz, .1, .2, '#3b504d'));
    if (k > 0 && k < 12) parts.push(box(-1.86, .07, z + 1.05, .16, .13, 1.5, '#8f9a94'), box(-1.86, .1, z + 1.55, .165, .075, .12, '#b8964a'), box(-1.86, .1, z + .55, .165, .075, .12, '#b8964a'));
    for (let i = 0; i < 6; i++) parts.push(box(X + .357, .54 + i * .04, wz + .1, .01, .012, .5, '#5f9389'));
    tag.push([k, dz]);

    // Interior mapping: each window traces the view ray into its own virtual room.
    add(facing(1.5, 1.15), shader(`uniform float uKind,uZ; void main(){
      vec3 r=normalize(vP-cameraPosition); vec3 d=vec3(-r.z,r.y,max(-r.x,.03)), o=vec3(uZ-vP.z,vP.y,0.);   // across, up, into the room
      const vec3 lo=vec3(-1.75,.15,0.), hi=vec3(1.75,2.62,3.4);
      float tu=((d.x>0.?hi.x:lo.x)-o.x)/(abs(d.x)<1e-4?1e-4:d.x), tv=((d.y>0.?hi.y:lo.y)-o.y)/(abs(d.y)<1e-4?1e-4:d.y), tw=hi.z/d.z;
      float t=min(tw,min(tu,tv)); vec3 h=o+d*t, n, a; float seed=hash(vec2(uZ,3.));
      vec3 lampP=vec3(-.95,1.32,2.7);
      if(t==tw){ n=vec3(0,0,-1); float st=step(.5,fract(h.x*5.)); a=mix(vec3(.42,.3,.2),vec3(.5,.37,.24),st)*(.9+.2*noise(h.xy*20.));
        a=mix(a,vec3(.2,.11,.06),step(h.y,.95));                                             // wainscot
        vec2 pic=abs(h.xy-vec2(.35,1.78)); if(pic.x<.42&&pic.y<.3){ a=vec3(.13,.08,.04); if(pic.x<.37&&pic.y<.25){ float hill=1.75+.1*sin(h.x*7.)+.06*sin(h.x*17.); a=h.y>hill?mix(vec3(.75,.45,.25),vec3(.25,.4,.5),(h.y-1.6)*2.5):vec3(.1,.2,.14); } }
        vec2 hb=abs(h.xy-vec2(.35,.85)); if(hb.x<.85&&hb.y<.38) a=vec3(.24,.12,.06)*(.8+.4*step(.5,fract(h.x*2.4))); }
      else if(t==tv){ n=vec3(0.,-sign(d.y),0.); a=d.y>0.?vec3(.5,.46,.4):vec3(.24,.09,.08)*(.7+.6*noise(h.xz*30.)); }
      else { n=vec3(-sign(d.x),0.,0.); a=vec3(.4,.29,.2); if(h.y<.95) a=vec3(.2,.11,.06); }
      float tb=(1.75-o.z)/d.z; vec3 b=o+d*tb;                                                // bed: front edge, then the top
      float ty=d.y<0.?(.72-o.y)/d.y:1e3; vec3 bt=o+d*ty;
      if(tb<t&&abs(b.x-.35)<.8&&b.y<.72){ h=b; n=vec3(0,0,-1); a=vec3(.28,.1,.1); t=tb; }
      else if(ty<t&&abs(bt.x-.35)<.8&&bt.z>1.75&&bt.z<3.4){ h=bt; n=vec3(0,1,0); a=bt.z>2.85?vec3(.75,.7,.62):mix(vec3(.42,.12,.12),vec3(.6,.4,.2),step(.8,fract(bt.z*3.))); t=ty; }
      vec3 L=lampP-h; float l2=dot(L,L); float on=uKind<2.5?1.:0., tvl=(uKind>1.5&&uKind<2.5)?1.:0.;
      float fl=.55+.45*noise(vec2(uTime*5.,uZ)); 
      vec3 col=a*(vec3(1.,.55,.23)*(1.7/(l2+.35))*max(dot(n,L)/sqrt(l2)*.7+.3,0.)*on*(1.-.75*tvl)+vec3(.18,.36,.8)*tvl*fl*1.1/(1.+.4*dot(h-vec3(-1.2,1.,.4),h-vec3(-1.2,1.,.4)))+vec3(.012,.026,.03));
      float tl=(lampP.z-o.z)/d.z; vec3 q=o+d*tl-lampP;                                       // the lamp itself
      if(tl<t+.05){ if(abs(q.x)<.15-.22*q.y*.5&&abs(q.y)<.14) col=mix(vec3(.08,.05,.02),vec3(2.1,1.25,.5)*(1.-1.6*abs(q.x)),on*(1.-.7*tvl)); else if(abs(q.x)<.02&&q.y<0.&&q.y>-.42) col=vec3(.08,.05,.03); }
      float tp=(1.25-o.z)/d.z; vec2 m=(o+d*tp).xy-vec2(-.35+.12*sin(uTime*.11+uZ),0.);         // someone standing inside
      if(uKind>.5&&uKind<1.5){ float body=max(abs(m.x)-.2+.05*smoothstep(1.2,1.45,m.y),m.y-1.46), head=length((m-vec2(0.,1.62))*vec2(1.15,.95))-.115; col=mix(col,vec3(.02,.014,.012),1.-smoothstep(-.01,.012,min(body,head))); }
      // curtains hang just behind the glass, glowing where the lamp is behind them
      vec3 c=o+d*(.11/d.z); float open=uKind>3.5?0.:(uKind<.5?.12:.42), pleat=.62+.38*sin(c.x*52.+2.2*sin(c.x*9.+seed*9.));
      float cover=smoothstep(open-.015,open+.015,abs(c.x)); vec2 toL=c.xy-vec2(-.55,1.4);
      vec3 cloth=vec3(.95,.52,.2)*pleat*(.16+1.5*exp(-dot(toL,toL)*3.2))*on*(1.-.7*tvl)+vec3(.12,.2,.4)*tvl*fl*pleat*.5+vec3(.02,.04,.042)*pleat;
      col=mix(col,cloth,cover);
      vec3 rr=reflect(r,vec3(1,0,0)); float fr=.04+.6*pow(1.-max(-r.x,0.),5.);
      col=col*(1.-fr)+FOG*fr*(1.4+fbm(rr.yz*4.)*1.5);
      gl_FragColor=vec4(fog(col,vP),1.); }`, { uKind: { value: KIND[k] }, uZ: { value: wz } }), X + .015, 1.525, wz);
  }

  // Steel lawn chairs, a bucket of ice, poles and sagging wires
  const curve = (pts, rad, color, seg = 24) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, rad, 7), color);
  const chair = (z, color) => { const X = WALL + .62, o = (x, y, q) => [X + x, .15 + y, z + q];
    const shell = (f, W, H) => { const g = new THREE.PlaneGeometry(1, 1, 18, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i) * 2, p.getY(i) + .5)); g.computeVertexNormals(); return paint(g, color); };
    parts.push(shell((u, v) => { const w = .27 * Math.sqrt(1 - Math.pow(Math.max(0, v - .45) / .56, 2) * .93); return o(-.17 - v * .17 + u * u * .05 + .006 * Math.cos(u * 22) * (1 - v * .5), .42 + v * .48, u * w); }), shell((u, v) => o(-.17 + v * .44, .42 - .03 * Math.sin(v * 3.1) + u * u * .03 - v * v * v * .03 + .004 * Math.cos(u * 22), u * .26)));
    for (const s of [-.29, .29]) parts.push(curve([o(-.24, .66, s), o(.05, .66, s), o(.25, .62, s), o(.27, .4, s), o(.22, .1, s), o(.1, .015, s), o(-.3, .015, s)], .0125, '#c9d2cc')); };
  chair(-1.95, '#b8473f'); chair(-6.55, '#3f8f8a'); chair(-10.55, '#c79a3c'); chair(-23.2, '#3f8f8a');
  for (let i = 0; i < 6; i++) { const x = 13.6 - i * 1.1, z = -20 - i * 13; parts.push(rod(x, 4.2, z, .11, 8.4, '#2c3431'), box(x, 7.7, z, 2.2, .11, .11, '#2c3431'), box(x, 7.1, z, 1.5, .09, .09, '#2c3431'));
    for (const q of [-1, -.5, .5, 1]) { parts.push(rod(x + q, 7.83, z, .035, .16, '#6f8f8a')); if (i < 5) parts.push(curve([[x + q, 7.9, z], [x + q - .55, 7.1, z - 6.5], [x + q - 1.1, 7.9, z - 13]], .012, '#0c1314', 10)); } if (i % 2) parts.push(rod(x + .28, 6.6, z, .2, .7, '#3b4744')); }
  // Vending machine
  const vx = WALL + .5;
  parts.push(box(vx, 1.1, VEND_Z, .82, 1.85, 1.05, '#1b2140'), box(vx, .19, VEND_Z, .7, .1, .95, '#080a12'));
  // Motel sign, posts and lamp
  parts.push(
    box(4.7, 4.75, -26.12, 4, 1.25, .18, '#4d1526'), box(4.7, 3.65, -26.12, 1.75, .55, .14, '#38131e'),
    rod(3.75, 2.1, -26.2, .075, 4.2, '#5d2c3b'), rod(5.65, 2.1, -26.2, .075, 4.2, '#5d2c3b'),
    rod(8.5, 2.7, -27, .06, 5.4, '#49666a'), box(8.1, 5.4, -27, .9, .07, .1, '#49666a'),
    box(7.75, 5.33, -27, .5, .06, .22, '#d8fff8', 1), box(8.5, .2, -27, .5, .4, .5, '#55706f'));
  const built = add(mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)), shader(`void main(){
    if(vGlow>.5){ float f=vGlow>1.5?flick(4.):1.; gl_FragColor=vec4(vC*3.4*f*exp(vP.z*.008),1.); return; }
    float g=.8+.4*fbm(vP.zy*3.+vP.x*5.);
    float under=vP.y>2.7&&vN.y<-.5?1.5:1.; vec3 n=normalize(vN), V=normalize(cameraPosition-vP); if(dot(n,V)<0.) n=-n;
    vec4 t=texture2D(uGrit,(abs(n.x)>.5?vP.zy:abs(n.y)>.5?vP.xz:vP.xy)*.8); float slab=step(.5,n.y)*step(vP.y,.16); vec3 a=vC*g*(.78+.4*t.g); a*=mix(1.,.6+.6*t.r,slab);
    float chip=smoothstep(.72,.735,fbm(vP.zy*5.+vP.x*9.)+.06*t.g); a=mix(a,vC*.35+.02,chip*(1.-slab)); n=bump(vP,n,t.g*.004+slab*t.r*.006-chip*.002,1.);
    vec3 l=vec3(${(WALL + .22).toFixed(2)},2.4,-(${TUBE_Z.toFixed(2)}+floor((-vP.z-${TUBE_Z.toFixed(2)})/${PITCH.toFixed(2)}+.5)*${PITCH.toFixed(2)}))-vP; float lit1=1./(dot(l,l)+.4);
    vec3 col=a*under*light(vP,n)*(.32+.68*vA)*1.25; col+=vec3(.5,1.,.93)*pow(max(dot(n,normalize(normalize(l)+V)),0.),38.)*lit1*.5*vA*(1.-chip);
    if(slab>.5){ float F=.04+.5*pow(1.-max(dot(n,V),0.),4.); vec3 R=reflect(-V,n); col+=vec3(.35,.8,.75)*F*exp(-pow((R.x+.55)*2.2,2.))*.35*vA; }
    gl_FragColor=vec4(fog(col,vP),1.); }`, {}, { vertexColors: true, side: THREE.DoubleSide, defines: { AO: 1 } }));

  const picture = (tex, boost, extra = {}) => shader(`uniform sampler2D uMap; uniform float uBoost;
    void main(){ vec4 t=texture2D(uMap,vUv); vec3 c=t.rgb*uBoost${extra.lit ? '*light(vP,vN)' : ''}${extra.neon ? '*signFlick()' : ''};
    vec3 g=fog(c,vP); gl_FragColor=vec4(${extra.lit ? 'g' : 'mix(c,g,.35)'},1.); }`,
    { uMap: { value: tex }, uBoost: { value: boost } });

  for (const [k, z] of tag) add(facing(.24, .13), picture(canvasTexture(128, 70, (g, w, h) => {
    g.fillStyle = '#e8ebdc'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b2422'; g.font = '600 52px Helvetica,Arial,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(111 + k, w / 2, h / 2 + 3); }), 1.1, { lit: 1 }), WALL + .085, 1.82, z);

  add(facing(.98, 1.7), picture(canvasTexture(512, 900, (g, w, h) => {
    const b = g.createLinearGradient(0, 0, w, h); b.addColorStop(0, '#30106e'); b.addColorStop(.5, '#a02ad0'); b.addColorStop(1, '#3a1590');
    g.fillStyle = b; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffd9ff'; g.lineWidth = 46; g.beginPath(); g.moveTo(150, -20); g.bezierCurveTo(-60, 300, 300, 420, 60, 920); g.stroke();
    g.fillStyle = '#cfeeff'; g.fillRect(225, 40, 255, 610);
    const r = rng(9), cs = ['#e2455f', '#2c6fd0', '#f0a93a', '#3aa56f', '#7a3fc4', '#f2f2f2'];
    for (let y = 0; y < 6; y++) { g.fillStyle = '#41598a'; g.fillRect(225, 130 + y * 98, 255, 9);
      for (let x = 0; x < 6; x++) { g.fillStyle = cs[r() * 6 | 0]; g.fillRect(235 + x * 41, 72 + y * 98, 27, 58); } }
    g.fillStyle = '#0c0d1c'; g.fillRect(225, 690, 255, 130); g.fillStyle = '#9fd8ff'; g.fillRect(420, 665, 50, 14);
  }), 1.7), vx + .415, 1.12, VEND_Z);

  // Distance-field neon: the texture stores how far each point is from the tube, so tubes stay round and crisp.
  const neon = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
    g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 1.6; g.lineJoin = g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g);
    const px = g.getImageData(0, 0, w, h).data, INF = 1e9, D = Float64Array.from({ length: w * h }, (_, i) => px[i * 4 + 3] > 100 ? 0 : INF);
    const pass = (n, at, set) => { const f = Float64Array.from({ length: n }, (_, i) => at(i)), v = new Int32Array(n), z = new Float64Array(n + 1); let k = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) { let x; do { const p = v[k]; x = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (x <= z[k] && --k > -1); v[++k] = q; z[k] = x; z[k + 1] = INF; }
      for (let q = 0, m = 0; q < n; q++) { while (z[m + 1] < q) m++; set(q, (q - v[m]) ** 2 + f[v[m]]); } };
    for (let x = 0; x < w; x++) pass(h, y => D[y * w + x], (y, d) => D[y * w + x] = d);
    for (let y = 0; y < h; y++) pass(w, x => D[y * w + x], (x, d) => D[y * w + x] = d);
    const out = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { const d = Math.min(255, Math.sqrt(D[i]) * 5), j = (h - 1 - (i / w | 0)) * w + i % w; out[j * 4] = out[j * 4 + 1] = out[j * 4 + 2] = d; out[j * 4 + 3] = 255; }
    const t = new THREE.DataTexture(out, w, h); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  };
  const tubes = (tex, tint, tube) => shader(`uniform sampler2D uMap; void main(){
    float d=texture2D(uMap,vUv).r*51., aa=max(fwidth(d),.6), core=1.-smoothstep(${tube}-aa,${tube}+aa,d);
    float hot=1.-smoothstep(0.,${tube},d), glow=exp(-d*.13)*.55+exp(-d*.42)*.6;
    vec3 T=${tint}; vec3 back=vec3(.03,.005,.012)*(.6+.8*fbm(vUv*vec2(9.,3.)));
    vec3 c=back+T*glow*.75+core*mix(T*2.6,vec3(3.4,2.1,2.2),hot*.75); c*=signFlick();
    gl_FragColor=vec4(mix(c,fog(c,vP),.45),1.); }`, { uMap: { value: tex } });
  const word = (g, text, x, y, size, gap) => { g.font = `800 ${size}px Futura,"Avenir Next",Helvetica,Arial,sans-serif`; g.letterSpacing = gap + 'px'; g.strokeText(text, x + gap / 2, y); };
  add(new THREE.PlaneGeometry(3.9, 1.16), tubes(neon(1024, 304, g => { word(g, 'MOTEL', 512, 160, 226, 16); g.strokeRect(20, 20, 984, 264); g.strokeRect(34, 34, 956, 236); }), 'vec3(1.,.09,.2)', '3.4'), 4.7, 4.75, -26.02);
  add(new THREE.PlaneGeometry(1.68, .48), tubes(neon(512, 146, g => { g.font = '500 78px Futura,"Avenir Next",Helvetica,sans-serif'; g.letterSpacing = '8px'; g.strokeText('VACANCY', 260, 78); }), 'vec3(1.,.28,.12)', '2.2'), 4.7, 3.65, -26.04);

  // Soft halos in the mist
  const halo = (x, y, z, s, color, a) => {
    const m = add(new THREE.PlaneGeometry(s, s), shader(`uniform vec3 uC; uniform float uA; void main(){
      float d=length(vUv-.5)*2.; float g=pow(max(1.-d,0.),2.6); gl_FragColor=vec4(uC*g*uA,1.); }`,
      { uC: { value: new THREE.Color(color) }, uA: { value: a } },
      { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), x, y, z);
    return m;
  };
  halo(7.75, 5.33, -26.7, 2.4, '#8ffff0', .5);
  for (let k = 1; k < ROOMS; k++) halo(WALL + .5, 2.4, -(TUBE_Z + k * PITCH), 2.4 + k * .1, '#7dfff0', .09);

  // A parked sedan: metallic flake paint under a glossy clear coat that mirrors the lights around it.
  {
    const car = new THREE.Group(); car.position.set(3.0, 0, -11.0); car.rotation.y = -.13; scene.add(car);
    const put = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); car.add(o); return o; };
    const around = `vec3 env(vec3 p, vec3 r){                         // what the coat sees in direction r
        vec3 c=mix(FOG*1.1,vec3(.01,.035,.05),smoothstep(.0,.5,r.y)); if(r.y<0.) c=FOG*.35;
        if(r.x<-.02){ float t=(${(WALL + .2).toFixed(2)}-p.x)/r.x; vec3 h=p+r*t; float bay=abs(fract((-h.z-${TUBE_Z.toFixed(1)})/${PITCH.toFixed(1)}+.5)-.5)*${PITCH.toFixed(1)};
          float on=step(h.z,1.)*step(-60.,h.z)*exp(h.z*.02); c=mix(c,vec3(.05,.13,.11),step(h.y,2.8)*step(0.,h.y)*on);
          c+=vec3(.7,1.25,1.15)*on*(exp(-pow((h.y-2.4)*9.,2.))*(1.-smoothstep(.4,.55,bay))*4.+exp(-pow((h.y-2.3)*1.6,2.))*exp(-bay*1.2)*.4);
          c+=vec3(1.,.5,.18)*on*step(abs(h.y-1.5),.5)*(1.-smoothstep(.55,.7,bay))*.5; }
        vec3 s=normalize(vec3(4.7,4.6,-26.)-p), l=normalize(vec3(7.75,5.3,-27.)-p);
        c+=vec3(1.,.1,.22)*(pow(max(dot(r,s),0.),60.)*3.+pow(max(dot(r,s),0.),9.)*.22)+vec3(.6,1.,.95)*pow(max(dot(r,l),0.),220.)*5.; return c; }`;
    const C = carParts(), metal = `
      vec3 coat(vec3 base, vec3 n, vec3 v, float k){ float b=noise(vP.xz*46.+vP.y*39.), b2=noise(vP.xy*31.+vP.z*27.); float bead=smoothstep(.66,.74,b)+smoothstep(.7,.78,b2); vec3 nn=normalize(n+vec3(b-.5,.2,b2-.5)*bead*.55);
        float F=.045+.955*pow(1.-max(dot(nn,v),0.),5.); float sp=hash(floor(vP.xy*230.)+floor(vP.z*230.)); base*=1.+.35*(sp-.4)*pow(max(dot(n,v),0.),3.);
        return base*light(vP,n)*(1.-F)+env(vP,reflect(-v,nn))*max(F,k)*1.35; }
      float line(float d){ return smoothstep(.011,.004,abs(d)); }`;
    const skin = part => shader(`${around}${metal} void main(){ vec3 n=normalize(vN), v=normalize(cameraPosition-vP), p=vL; if(!gl_FrontFacing){ gl_FragColor=vec4(fog(vec3(.004,.007,.008),vP),1.); return; } if(dot(n,v)<0.) n=normalize(n-1.02*dot(n,v)*v);
      vec3 paint=vec3(.42,.022,.018), c; float ax=abs(p.x), side=step(.6,abs(vN.x));
      ${part ? `float cz=1.30-(p.y-.95)*1.02, az=-.98+(p.y-.95)*1.36; float gs=min(min(p.y-.985,1.318-p.y),min(cz-p.z,p.z-az)); gs=min(gs,abs(p.z-.22)-.028);
        float back=min(min(.60-(p.y-.95)*.10-ax,p.y-.965),1.345-p.y); if(p.z<.8&&p.z>-.35) back=-1.; float g=ax>.585-(p.y-1.3)*.3&&p.z<1.3?gs:back; float aa=fwidth(g);
        vec3 body=coat(paint,n,v,.09), F=vec3(.05+.95*pow(1.-max(dot(n,v),0.),5.)); vec3 r=refract(-v,n,.9); vec3 h=p+r*.55; float seat=smoothstep(.02,-.02,length((h.xy-vec2(sign(h.x)*.34,1.10))*vec2(1.,1.25))-.13)+smoothstep(1.0,.97,h.y); 
        float heat=0.; for(float i=0.;i<7.;i++) heat+=smoothstep(.0045,.0015,abs(p.y-1.02-i*.045)); vec3 gl=mix(vec3(.012,.03,.032),vec3(.004,.006,.007),clamp(seat,0.,1.))+env(vP,reflect(-v,n))*max(F,vec3(.12))*1.2+vec3(.03,.012,.008)*heat*step(.85,p.z);
        vec3 trim=env(vP,reflect(-v,n))*.8+.02; c=mix(body,trim,smoothstep(-.022-aa,-.022,g)); c=mix(c,gl,smoothstep(-aa,aa,g));` :
      `for(float s=-1.;s<2.;s+=2.) if(length(vec2(p.z-s*1.42,p.y-.335))<.392&&ax>.45) discard; float ln=0.;
        if(side>.5) ln=max(max(line(p.z-1.0),line(p.z-.22)),line(p.z+.92))*step(.36,p.y); else if(p.z>1.5&&vN.y>.5) ln=max(line(ax-.70),line(p.z-1.62)*step(ax,.70)); else if(p.z>2.3) ln=line(p.y-.635)*step(ax,.72);
        c=coat(paint,n,v,.09); c*=1.-.85*ln; c*=mix(.35,1.,smoothstep(.28,.55,p.y)); for(float s=-1.;s<2.;s+=2.){ float d=length(vec2(p.z-s*1.42,p.y-.335)); c=mix(c,env(vP,reflect(-v,n))*.8+.015,smoothstep(.412,.406,d)*side); }`}
      gl_FragColor=vec4(fog(c,vP),1.); }`, {}, { side: THREE.DoubleSide });
    const shiny = shader(`${around} void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vP); vec3 r=reflect(-v,n); vec3 c=env(vP,r)*.95+vec3(.016,.03,.032)*(.5+.5*n.y); c+=vec3(.9,.05,.05)*.10*smoothstep(.3,-.4,r.y); gl_FragColor=vec4(fog(c,vP),1.); }`, {}, { side: THREE.DoubleSide });
    put(C.shell, skin(false)); put(C.cabin, skin(true)); put(C.chrome, shiny);
    put(C.rubber, shader(`void main(){ vec3 n=normalize(vN),v=normalize(cameraPosition-vP); float a=atan(vL.y-.335,vL.z-sign(vL.z)*1.42); n=normalize(n+vec3(0.,0.,sin(a*70.)*.25*step(abs(abs(vL.x)-.70),.07))); gl_FragColor=vec4(fog(vec3(.012)*light(vP,n)*1.2+FOG*.12*pow(1.-max(dot(n,v),0.),3.),vP),1.); }`));
    put(C.dark, shader('void main(){ gl_FragColor=vec4(fog(vec3(.002,.004,.005),vP),1.); }', {}, { side: THREE.DoubleSide }));
    const lens = (col, hot) => shader(`void main(){ vec3 v=normalize(cameraPosition-vP); vec2 q=vL.xy*vec2(46.,46.), f=fract(q)-.5; float rib=.62+.38*cos(f.x*6.283)*cos(f.y*6.283), bulb=exp(-pow((abs(vL.x)-.61)*6.5,2.)-pow((vL.y-.725)*13.,2.)); gl_FragColor=vec4(fog(${col}*rib*(.45+${hot}*bulb)+vec3(.02),vP),1.); }`);
    put(C.lamp, lens('vec3(1.35,.018,.022)', '2.1')); put(C.white, lens('vec3(.10,.12,.12)', '0.'));
    put(new THREE.PlaneGeometry(.36, .14), picture(canvasTexture(256, 100, (g, w, h) => { g.fillStyle = '#d9d2b4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1d3350'; g.lineWidth = 4; g.strokeRect(7, 7, w - 14, h - 14); g.fillStyle = '#1d3350'; g.font = '700 58px Helvetica,Arial'; g.textAlign = 'center'; g.fillText('RM 117', w / 2, 71); }), .42), 0, .725, 2.396);
    // soft shade beneath
    put(new THREE.PlaneGeometry(2.3, 5.2).rotateX(-Math.PI / 2), shader(`void main(){ vec2 q=abs(vUv-.5)*2.; gl_FragColor=vec4(0.,0.,0.,.8*(1.-smoothstep(.55,1.,q.x))*(1.-smoothstep(.75,1.,q.y))); }`, {}, { transparent: true, depthWrite: false }), 0, .012, 0);
  }

  // Pines behind the lot: pictures of full 3D trees, relit here by the sign and lamps
  const r = rng(4242), spray = sprayTexture(rng(55)), sprayD = sprayDepth(spray), sheet = forestSheet(renderer, spray, new THREE.Vector3(-.25, .5, .83).normalize(), rng(313));
  const treeMat = shader(`uniform sampler2D uMap; void main(){ vec4 t=texture2D(uMap,vUv); if(t.a<.42) discard; t.rgb/=t.a; float needle=smoothstep(.2,.4,t.b); vec3 a=mix(vec3(.09,.07,.055),vec3(.05,.12,.065),needle)*(.5+t.b);
    vec3 c=a*(light(vP,vec3(0.,.3,.95))*t.r*1.5+vec3(.04,.10,.12)*t.g*t.g*1.6); gl_FragColor=vec4(fog(c,vP),1.); }`, { uMap: { value: sheet } }, { side: THREE.DoubleSide });
  const cells = [...Array(8)].map((_, k) => { const g = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, (k % 4 + .004 + u.getX(i) * .992) / 4, ((k >> 2) + .004 + u.getY(i) * .992) / 2); return g; });
  const plant = (k, x, z, s) => { const o = add(cells[k], treeMat, x, -.1, z); o.scale.set(s * (r() < .5 ? -1 : 1), s * (.9 + r() * .3), 1); };
  for (let i = 0; i < 16; i++) plant(i * 5 % 8, -10 - r() * 8, -5 - i * 3.9, 7 + r() * 4);
  for (let i = 0; i < 60; i++) plant(r() < .75 ? r() * 4 | 0 : 4 + (r() * 4 | 0), -26 + i * 1.35 + r() * 2, -47 - r() * 34, 8 + r() * 7);
  for (let i = 0; i < 9; i++) plant(r() * 4 | 0, 17 + r() * 12, -22 - i * 4, 8 + r() * 5);
  // Clipped shrubs under the sign and along the wall
  const shrubs = { wood: [], sprays: [] }, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const shrub = (x, y, z, s) => { for (const [h, w] of [[.3, 1], [.62, .85], [.9, .5]]) pad(shrubs, r, V3(x + (r() - .5) * .1, y + s * h, z), s * w * .72, s * .3, .2 + s * .06, .75, 1); };
  for (let i = 0; i < 9; i++) shrub(2.3 + i * .78, 0, -25.1 - r() * .6, .62 + r() * .3);
  for (let k = 3; k < 9; k++) shrub(WALL + .72, .15, -k * PITCH - 1.95, .32);
  const shrubMesh = sprayMesh(shrubs.sprays, new THREE.ShaderMaterial({ uniforms: { ...shared, ...night, uMap: { value: spray } }, side: THREE.DoubleSide,
    vertexShader: 'attribute vec3 aN; attribute float ao; varying vec3 vP,vN; varying vec2 vUv; varying float vA; void main(){ vUv=uv; vN=aN; vA=ao; vec4 w=instanceMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vP,vN; varying vec2 vUv; varying float vA; uniform sampler2D uMap;\n${GLSL}\nvoid main(){ vec4 t=texture2D(uMap,vUv); if(t.a<.4) discard; vec3 n=normalize(vN); vec3 c=vec3(.05,.13,.06)*(.3+1.1*t.r/t.a)*light(vP,n)*(.1+.9*vA*vA)*1.5; gl_FragColor=vec4(fog(c,vP),1.); }` }), sprayD, r); scene.add(shrubMesh);

  // Rain
  const N = 2600, pos = new Float32Array(N * 6), end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = -2.7 + r() * 16, y = r() * 9, z = -.3 - Math.pow(r(), 1.6) * 26;
    pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1;
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('tip', new THREE.BufferAttribute(end, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float tip; uniform float uTime,uRain; varying float vA; void main(){ vec3 p=position;
      float s=fract(sin(p.x*91.7+p.z*37.1)*4375.5); p.y=mod(p.y-uTime*(7.+s*2.),9.)+tip*.28; p.x+=tip*.02;
      vA=(tip*.8+.1)*step(s,uRain)*smoothstep(0.,2.,-p.z); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(vec3(.16,.3,.32)*vA*.55,1.); }` }));
  rain.frustumCulled = false; scene.add(rain);

  // Wet asphalt
  const ground = add(new THREE.PlaneGeometry(90, 110).rotateX(-Math.PI / 2), shader(`
    uniform sampler2D uMirror; uniform mat4 uMirrorMatrix;
    vec2 ripples(vec2 p){ vec2 o=vec2(0.);
      for(int j=0;j<2;j++){ vec2 q=p*(2.2+float(j)*1.3)+float(j)*7.7, id=floor(q); vec2 f=fract(q)-.5;
        float h=hash(id+3.1), t=fract(uTime*(.8+h*.5)+h*7.); if(hash(id+floor(uTime*(.8+h*.5)+h*7.))>uRain) continue;
        f-=(vec2(hash(id+1.),hash(id+2.))-.5)*.4; float d=length(f);
        o+=f/(d+.001)*sin((d-t*.42)*70.)*exp(-abs(d-t*.42)*38.)*(1.-t); }
      return o; }
    void main(){
      vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; vec2 p=vP.xz;
      float puddle=smoothstep(.4,.62,fbm(p*.42+3.)), grain=noise(p*95.)*.6+noise(p*43.)*.4;
      float fade=1./(1.+max(-vP.z,0.)*.12); grain=mix(.5,grain,fade);
      vec4 gt=texture2D(uGrit,p*.62), g2=texture2D(uGrit,p*.13+.4); float crack=mix(1.,g2.b,fade);
      grain=mix(.5,gt.r*.8+gt.g*.35,fade); puddle=smoothstep(.42,.56,fbm(p*.42+3.)+(gt.r-.4)*.05*fade-(1.-crack)*.04);
      vec3 gn=normalize(mix(bump(vP,vec3(0.,1.,0.),gt.r*.011+crack*.010+gt.g*.004,1.),vec3(0.,1.,0.),max(puddle,1.-fade)));
      vec3 alb=vec3(.026,.05,.056)*(.35+1.35*grain)*(.7+.6*fbm(p*1.3))*(.35+.65*crack);
      // painted parking lines
      float w=.05, aa=fwidth(p.x)+.004, ab=fwidth(p.y)+.004;
      float a=smoothstep(w+aa,w-aa,abs(p.x-.95));
      float s=abs(fract((-p.y+.6)/3.1)-.5)*3.1; s=1.55-s;
      float b=smoothstep(w+ab,w-ab,s)*step(p.x,.95)*step(-1.9,p.x);
      float worn=smoothstep(.22,.55,fbm(p*5.)*.7+grain*.4);
      alb=mix(alb,vec3(.3,.42,.42),max(a,b)*worn*.75);
      vec3 col=alb*light(vP,gn)*mix(1.,.55,puddle);
      // blurred, streaked mirror of the world
      vec4 m=uMirrorMatrix*vec4(vP,1.); vec2 uv=m.xy/m.w;
      vec2 rp=ripples(p)*fade*puddle;
      vec2 n=vec2(noise(p*vec2(5.,11.))-.5,noise(p*vec2(3.,16.)+40.)-.5);
      uv+=gn.xz*vec2(.05,.09)*(1.-puddle)*fade+rp*.012+vec2(n.x*.012,n.y*.05)*mix(1.2,.35,puddle)*mix(1.,fade,.6);
      float spread=mix(.17,.045,puddle), j=hash(gl_FragCoord.xy*.37)-.5; vec3 R=vec3(0.); float W=0.;
      for(int i=0;i<10;i++){ float t=(float(i)+.5+j)/10.*2.-1., g=exp(-t*t*2.5);
        R+=min(texture2D(uMirror,clamp(uv+vec2((hash(vec2(float(i),j))-.5)*.006,t*spread),.002,.998)).rgb,vec3(6.))*g; W+=g; }
      R/=W;
      float F=.1+.9*pow(1.-V.y,4.);
      float spark=.55+.9*smoothstep(.35,.8,grain);
      col+=R*F*mix(.75*spark,1.05,puddle)*1.15;
      gl_FragColor=vec4(fog(col,vP),1.); }`), 10, 0, -53);

  // Shadows from the strip lamps, then the soft light that reaches each surface
  for (const o of [wall, built]) { o.userData.cast = true; o.userData.depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, // leave out the lamps and the eave above them
    vertexShader: 'varying float y; void main(){ vec4 w=modelMatrix*vec4(position,1.); y=w.y; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying float y; void main(){ if(y>2.36) discard; gl_FragColor=vec4(1.); }' }); }
  const over = new DepthMap(4096, [WALL + .6, 1.3, mid], 34), mid2 = [WALL + 1, 1.5, mid]; castSun(renderer, scene, new THREE.Vector3(.42, 1, .05).normalize(), [over]);
  delete built.userData.depth; delete wall.userData.depth;
  night.uST.value = over.rt.depthTexture; night.uLT.value = over.matrix;
  for (const o of [wall, built]) { o.updateMatrixWorld(); const g = o.geometry; g.translate(o.position.x, o.position.y, o.position.z); o.position.set(0, 0, 0); g.computeBoundingSphere(); skyOnMesh(renderer, scene, o, mid2, 36, { dirs: 48, size: 3072, bias: 1.2 }); }
  skyOnSprays(renderer, scene, shrubMesh, [5.2, .6, -25.3], 6, { dirs: 32, size: 512 });
  return { scene, ground, hideInMirror: [ground, rain] };
}
