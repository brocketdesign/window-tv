// A quiet mountaintop at dawn: stone terrace, old pine, pavilion, forest and
// stone peaks above a sea of cloud. Units are metres; the glass is z = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './shared.js';
import { DepthMap, castSun, skyOnMesh, paintTexture, BUMP } from './light.js';
import { sprayTexture, limb, pad, sprayMesh, skyOnSprays, sprayDepth, forestSheet } from './plants.js';
import { buildTemple } from './temple.js';
import { craneGeometry } from './cranes.js';

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const fract = v => v - Math.floor(v), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const h3 = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k;
  u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const f = c => mix(mix(h3(i, j, k + c), h3(i + 1, j, k + c), u), mix(h3(i, j + 1, k + c), h3(i + 1, j + 1, k + c), u), v);
  return mix(f(0), f(1), w);
}
const fbm3 = (x, y, z) => noise3(x, y, z) * .55 + noise3(x * 2.1, y * 2.1, z * 2.1) * .3 + noise3(x * 4.3, y * 4.3, z * 4.3) * .15;

const KEY = new THREE.Vector3(-.66, .47, -.50).normalize(), SUN = new THREE.Vector3(-.165, .082, -.983).normalize();
const vec = v => `vec3(${v.toArray().map(x => x.toFixed(5))})`;
const TEMPLE = { x: 9.7, y: -3.7, z: -43, s: .74, turn: -.16 };
const lights = { uSA: { value: null }, uSB: { value: null }, uSC: { value: null }, uLA: { value: null }, uLB: { value: null }, uLC: { value: null }, uRock: { value: null }, uBark: { value: null } };
const GLSL = /* glsl */`
precision highp sampler2DShadow;
uniform sampler2DShadow uSA,uSB,uSC; uniform mat4 uLA,uLB,uLC; uniform sampler2D uRock,uBark;
uniform float uTime; uniform sampler2D uNoise, uFbm;
float noise(vec2 p){ return texture2D(uNoise,p/64.).r; }
float fbm(vec2 p){ return texture2D(uFbm,p/32.).r; }
const vec3 SUN=${vec(SUN)}, KEY=${vec(KEY)};
vec3 air(vec3 d){                                   // colour of the misty air in a direction
  float s=max(dot(normalize(vec3(d.x,d.y*.7,d.z)),SUN),0.);
  return mix(vec3(.15,.31,.40),vec3(.95,.50,.25),.03+.72*pow(s,11.)); }
vec3 haze(vec3 c, vec3 p){
  vec3 d=p-cameraPosition; float l=length(d); d/=l;
  float f=1.-exp(-l*.0019);
  float w1=fbm(p.xz*.035+vec2(uTime*.012,0.)+p.y*.03), wisps=w1*14.-7.;
  float low=1.-smoothstep(-33.,-13.,p.y+wisps); low*=smoothstep(14.,60.,l);
  float puff=clamp((w1-fbm(p.xz*.035+vec2(uTime*.012,0.)+p.y*.03+vec2(-.07,-.04)))*7.+.5,0.,1.);     // cloud tops lit from the sun's side
  vec3 A=air(d); return mix(mix(c,A,f),A*mix(vec3(.62,.72,.86),vec3(1.16,1.06,.97),puff),low); }
// ---- sunlight with real shadows
float soft(sampler2DShadow m, vec3 q, float r, float b){
  float a=6.2832*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))), s=0.; vec2 e=vec2(cos(a),sin(a));
  for(int i=0;i<7;i++){ s+=texture(m,vec3(q.xy+e*r*sqrt((float(i)+.4)/7.),q.z-b)); e=mat2(-.7374,-.6755,.6755,-.7374)*e; } return s/7.; }
bool within(vec3 q){ return all(lessThan(abs(q-.5),vec3(.49))); }
float sunlight(vec3 p, vec3 n){
  vec3 q=(uLA*vec4(p+n*.012,1.)).xyz; if(within(q)) return soft(uSA,q,.0016,.0003);
  q=(uLB*vec4(p+n*.02,1.)).xyz; if(within(q)) return soft(uSB,q,.0011,.0003);
  q=(uLC*vec4(p+n*.35,1.)).xyz; if(within(q)) return soft(uSC,q,.0006,.0008); return 1.; }
const vec3 SUNC=vec3(3.5,2.05,1.02);
vec3 skylight(vec3 n){ return mix(vec3(.15,.125,.10),mix(vec3(.30,.36,.40),vec3(.30,.42,.52),n.y),n.y*.5+.5)+vec3(.26,.15,.07)*pow(max(dot(n,normalize(vec3(SUN.x,.25,SUN.z)))*.5+.5,0.),3.); }
vec3 lit(vec3 p, vec3 n, float ao){ return SUNC*max(dot(n,KEY),0.)*sunlight(p,n)+skylight(n)*ao*ao*1.15; }
float shine(vec3 p, vec3 n, float k){ vec3 h=normalize(KEY+normalize(cameraPosition-p)); return pow(max(dot(n,h),0.),k); }
${BUMP}
`;
const VERT = /* glsl */`
varying vec3 vP,vN,vC; varying vec2 vUv; varying float vA,vM;
#ifdef AO
attribute float ao;
#endif
#ifdef PARTS
attribute float mat;
#endif
void main(){ vA=1.; vM=0.;
  #ifdef AO
  vA=ao;
  #endif
  #ifdef PARTS
  vM=mat;
  #endif
  vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv;
  #ifdef USE_COLOR
  vC=color;
  #else
  vC=vec3(1.);
  #endif
  gl_Position=projectionMatrix*viewMatrix*w; }`;
const shader = (body, uniforms = {}, opts = {}) => new THREE.ShaderMaterial({ uniforms: { ...shared, ...lights, ...uniforms },
  vertexShader: VERT, fragmentShader: `varying vec3 vP,vN,vC; varying vec2 vUv; varying float vA,vM;\n${GLSL}\n${body}`, ...opts });

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

// The far forest: each tree is a picture of a full 3D pine, relit here by the scene's own sun and shadows.
function forest(sheet, list) {
  const g = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
  const cell = `float vH0=fract(sin(dot(o.xz,vec2(12.98,78.23)))*4375.5); vH=vH0;
      float kind=floor(fract(vH*7.3)*4.)+(instanceMatrix[1].y>2.&&fract(vH*31.7)<smoothstep(-24.,-6.,o.y)*.7?4.:0.);
      vec2 cellv=(vec2(mod(kind,4.),floor(kind/4.))+clamp(uv,.004,.996))/vec2(4.,2.);`;
  const m = new THREE.ShaderMaterial({ uniforms: { ...shared, ...lights, uMap: { value: sheet } }, side: THREE.DoubleSide,
    vertexShader: `precision highp sampler2DShadow; uniform float uTime; uniform sampler2DShadow uSC; uniform mat4 uLC; varying vec3 vP; varying vec2 vUv; varying float vH,vS; void main(){
      vec3 o=instanceMatrix[3].xyz; ${cell} vUv=cellv; float H=instanceMatrix[1].y; vS=0.;
      for(int i=0;i<4;i++){ vec3 q=(uLC*vec4(o+vec3(float(i%2)*.5-.25,H*(.35+.18*float(i)),.2)+${vec(KEY)}*(.6+H*.25),1.)).xyz; vS+=(all(lessThan(abs(q-.5),vec3(.49)))?textureLod(uSC,vec3(q.xy,q.z-.0008),0.):1.)*.25; }
      vec4 w=instanceMatrix*vec4(position,1.); w.x+=sin(uTime*.9+o.x*.7+o.z)*.02*uv.y; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vP; varying vec2 vUv; varying float vH,vS; uniform sampler2D uMap;\n${GLSL}
      void main(){ vec4 t=texture2D(uMap,vUv); if(t.a<.42) discard; t.rgb/=t.a; float patchy=fbm(vP.xz*.05), needle=smoothstep(.2,.4,t.b);
      vec3 leaf=mix(vec3(.045,.115,.05),vec3(.10,.135,.04),smoothstep(.4,.66,patchy)*.7*vH+.2*fract(vH*13.)); if(vH>.972) leaf=mix(vec3(.30,.075,.02),vec3(.34,.17,.03),fract(vH*90.));
      leaf*=.55+.9*t.b; vec3 a=mix(vec3(.09,.06,.045),leaf,needle);
      vec3 V=normalize(vP-cameraPosition); float thru=pow(max(dot(V,KEY),0.),2.)*needle;
      vec3 c=a*(SUNC*t.r*vS*(1.+.9*thru)*1.25+skylight(vec3(0.,.75,.66))*t.g*t.g*1.35);
      gl_FragColor=vec4(haze(c,vP),1.); }` });
  const mesh = new THREE.InstancedMesh(g, m, list.length); list.forEach((x, i) => mesh.setMatrixAt(i, x)); mesh.frustumCulled = false;
  const side = new THREE.Vector3(0, 1, 0).cross(KEY).normalize(); // turned to face the sun when casting shadows
  mesh.userData = { cast: true, depth: new THREE.ShaderMaterial({ uniforms: { uMap: { value: sheet } }, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; varying float vH; void main(){ vec3 o=instanceMatrix[3].xyz; ${cell} vUv=cellv; gl_Position=projectionMatrix*viewMatrix*vec4(o+${vec(side)}*position.x*length(instanceMatrix[0].xyz)+vec3(0.,position.y*instanceMatrix[1].y,0.),1.); }`,
    fragmentShader: 'varying vec2 vUv; varying float vH; uniform sampler2D uMap; void main(){ if(texture2D(uMap,vUv).a<.42) discard; gl_FragColor=vec4(1.); }' }) };
  return mesh;
}
// Needles seen up close
const needles = tex => new THREE.ShaderMaterial({ uniforms: { ...shared, ...lights, uMap: { value: tex } }, side: THREE.DoubleSide,
  vertexShader: `attribute vec3 aN; attribute float ao; uniform float uTime; varying vec3 vP,vN; varying vec2 vUv; varying float vA,vH; void main(){ vUv=uv; vN=aN; vA=ao; vec3 o=instanceMatrix[3].xyz; vH=fract(sin(dot(o,vec3(12.98,78.23,37.7)))*4375.5);
    vec4 w=instanceMatrix*vec4(position,1.); w.xyz+=vec3(.6,.35,.2)*sin(uTime*1.1+o.x*1.3+o.z)*.012+vec3(.4,.6,.1)*sin(uTime*2.7+vH*6.3)*.006*uv.y; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `varying vec3 vP,vN; varying vec2 vUv; varying float vA,vH; uniform sampler2D uMap;\n${GLSL}
    void main(){ vec4 t=texture2D(uMap,vUv); if(t.a<.4) discard; float k=t.r/t.a; vec3 n=normalize(vN), V=normalize(vP-cameraPosition);
    vec3 a=mix(vec3(.05,.12,.035),vec3(.13,.19,.05),vH*.6+.3*vUv.y)*(.35+1.*k); if(vUv.y<.7&&abs(vUv.x-.5)<.012) a=vec3(.13,.08,.05);
    float s=sunlight(vP,n), thru=pow(max(dot(V,KEY),0.),2.5); vec3 c=a*(SUNC*s*(.35+.65*max(dot(n,KEY),0.)+1.5*thru)+skylight(n)*vA*vA*1.5)+vec3(1.,.8,.5)*s*pow(k,3.)*.05;
    gl_FragColor=vec4(haze(c,vP),1.); }` });

export function buildMountain(renderer) {
  const scene = new THREE.Scene(), r = rng(20261);
  const mapA = new DepthMap(4096, [.2, .9, -3.6], 8.5), mapB = new DepthMap(3072, [TEMPLE.x, 1.2, TEMPLE.z], 12), mapC = new DepthMap(4096, [0, -6, -125], 165);
  Object.entries({ A: mapA, B: mapB, C: mapC }).forEach(([k, m]) => { lights['uS' + k].value = m.rt.depthTexture; lights['uL' + k].value = m.matrix; });
  // rock: red = relief, green = grain, blue = colour variation
  lights.uRock.value ??= paintTexture(renderer, 1024, `vec2 w=u+.035*(vec2(fb(u*5.,vec2(5.)),fb(u*5.+7.,vec2(5.)))-.5);
    vec3 a=cell(w*vec2(7.,3.),vec2(7.,3.)), b=cell(w*vec2(19.,11.),vec2(19.,11.)); float f=fb(u*8.,vec2(8.)), g=fb(u*48.,vec2(48.));
    float beds=fract(w.y*9.+f*1.6); float h=.42*a.z+.16*b.z+.30*f+.16*g+.12*smoothstep(0.,.25,beds)*(1.-beds); h*=smoothstep(0.,.08,a.y)*.4+.6; o=vec4(h,g,fb(u*3.+3.,vec2(3.)),1.);`);
  lights.uBark.value ??= paintTexture(renderer, 512, `vec2 w=u+.03*(vec2(fb(u*6.,vec2(6.)),fb(u*6.+4.,vec2(6.)))-.5); vec3 a=cell(w*vec2(5.,9.),vec2(5.,9.)); float f=fb(u*vec2(10.,30.),vec2(10.,30.));
    float h=smoothstep(.0,.22,a.y)*(.62+.25*a.z)+.25*f; o=vec4(h,f,a.z,1.);`);
  const cast = (o, depth) => { o.userData.cast = true; if (depth) o.userData.depth = depth; return o; };
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); scene.add(o); return o; };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
  const trees = [];
  const tree = (x, y, z, s) => trees.push(new THREE.Matrix4().compose(V(x, y - s * .05, z), new THREE.Quaternion().setFromAxisAngle(UP, (r() - .5) * .7), V(s * (.8 + r() * .55), s, 1)));

  // Sky with a low sun and brushed cloud
  add(new THREE.SphereGeometry(3000, 48, 24), shader(`void main(){
    vec3 d=normalize(vP-cameraPosition); float y=max(d.y,0.), s=max(dot(d,SUN),0.);
    vec3 c=mix(air(d),vec3(.05,.17,.27),smoothstep(0.,.5,y));
    vec2 q=d.xz/(y+.16); float k=fbm(q*vec2(1.1,2.6)+uTime*.004)*.65+fbm(q*vec2(2.7,6.)-uTime*.006)*.35;
    c=mix(c,air(d)*1.25+.05,smoothstep(.45,.72,k)*.6*smoothstep(.02,.2,y));
    c+=vec3(1.,.62,.3)*(pow(s,40.)*.22+pow(s,500.)*.3);
    c=mix(c,vec3(2.3,1.75,1.15),smoothstep(.99935,.9996,s));
    gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.BackSide, depthWrite: false })).renderOrder = 5;

  // Distant ranges, layered like ink wash
  for (let i = 0; i < 6; i++) {
    const z = -520 - i * 290, w = -z * 4.4, h = 330 + i * 60;
    add(new THREE.PlaneGeometry(w, h), shader(`uniform float uK; void main(){
      float x=vP.x/${(-z * .30).toFixed(1)}+uK*7.3;
      float a=fbm(vec2(x*1.4,uK*3.1)), top=pow(a,1.6)*.72+.12*fbm(vec2(x*7.,uK))+.025*fbm(vec2(x*32.,uK+4.));
      top+=.16*pow(max(noise(vec2(x*2.2,uK*5.))-.45,0.)*1.8,1.5);
      float e=top-vUv.y; float aa=fwidth(e); float alpha=smoothstep(-aa,aa,e);
      vec3 A=air(normalize(vP-cameraPosition));
      vec3 ink=mix(vec3(.07,.2,.23),A,${(.36 + i * .1).toFixed(2)});
      ink*=1.-.12*fbm(vec2(x*22.,vUv.y*9.));
      float mist=1.-smoothstep(.0,.36,e+(fbm(vec2(x*3.,vUv.y*5.+uTime*.004))-.5)*.14);
      vec3 c=mix(A*1.06,ink,.15+.85*mist);
      gl_FragColor=vec4(c,alpha*smoothstep(.0,.1,vUv.y)); }`, { uK: { value: i + 1 } }, { transparent: true, depthWrite: false }),
      0, -110 + h / 2 - i * 8, z).renderOrder = 10 - i;
  }

  // Stone: pale rock, dark vertical ink streaks, moss and grass wherever it is flat
  const stone = near => shader(`
    vec3 rockAt(vec3 p, vec3 n, float sc){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; return texture2D(uRock,p.zy*vec2(1.,.62)*sc).rgb*w.x+texture2D(uRock,p.xy*vec2(1.,.62)*sc+.37).rgb*w.z+texture2D(uRock,p.xz*sc).rgb*w.y; }
    void main(){ vec3 n=normalize(vN), g0=n; float sc=${near ? '.42' : '.075'};
    vec3 t=rockAt(vP,g0,sc), t2=rockAt(vP+3.,g0,sc*4.3); float h=t.r*.72+t2.r*.28;
    float len=length(vP-cameraPosition); n=bump(vP,n,h*${near ? '.34' : '2.1'},${near ? '1.' : '1./(1.+len*.004)'});
    vec3 c=mix(vec3(.15,.14,.135),vec3(.42,.36,.29),smoothstep(.25,.62,h)); c=mix(c,vec3(.36,.24,.15),smoothstep(.5,.68,t.b)*.55); c*=.62+.75*t2.g; c*=mix(.45,1.,smoothstep(.12,.42,h));
    float drip=smoothstep(.42,.66,fbm(vec2((abs(g0.x)>abs(g0.z)?vP.z:vP.x)*sc*4.,vP.y*sc*.35))); c=mix(c,c*vec3(.36,.38,.40),drip*(1.-smoothstep(.35,.7,g0.y))*.7);   // rain-dark streaks
    float g=smoothstep(.40,.66,g0.y+(fbm(vP.xz*sc*3.)-.5)*.6+(h-.4)*.3);
    vec3 green=mix(vec3(.030,.062,.018),vec3(.12,.135,.035),fbm(vP.xz*${near ? '1.6' : '.5'})*.75+.5*t2.g*t2.g); float wet=0.;
    ${near ? `green*=.55+.9*noise(vP.xz*37.)*noise(vP.zx*61.); float gh=fbm(vP.xz*5.)*.05+noise(vP.xz*46.)*.012; vec3 gn=bump(vP,g0,gh,1.);
    // hewn paving: rounded edges, every slab slightly tilted, worn hollows holding water
    float ledge=smoothstep(-5.2,-4.7,vP.z)*smoothstep(.86,.94,g0.y)*smoothstep(-3.4,-2.9,vP.x);
    vec2 q=vec2(vP.x/1.15,vP.z/.62)+.05*(vec2(noise(vP.xz*2.3),noise(vP.zx*2.3+9.))-.5); q.x+=.5*mod(floor(q.y),2.)+.3*noise(vec2(floor(q.y)*3.+.5,.5)); vec2 id=floor(q), f=(.5-abs(fract(q)-.5))*vec2(1.15,.62);
    float e=min(f.x,f.y)+(t2.r-.5)*.035, up=smoothstep(.008,.06,e), tone=noise(id*7.3+.5), tone2=noise(id*3.1+20.5); vec2 tilt=vec2(tone,tone2)-.5;
    float wear=fbm(vP.xz*.85+id*3.7), sh=up*.03+t2.g*.007+t.g*.008+fbm(vP.xz*3.)*.016-smoothstep(.5,.75,wear)*.016+dot(fract(q)-.5,tilt)*.03;
    vec3 sn=bump(vP,g0,sh,1.); vec3 slab=mix(vec3(.105,.105,.10),vec3(.235,.21,.175),tone*.65+.35*t.b)*(.75+.42*t2.g)*(.75+.5*tone2)*(.8+.4*fbm(vP.xz*2.2));
    float moss=max(1.-up,smoothstep(.54,.68,fbm(vP.xz*1.1+7.)+(1.-up)*.12)*.85); slab=mix(slab,green*1.1,moss); sn=normalize(mix(sn,gn,moss*.7));
    wet=ledge*(1.-moss)*smoothstep(.47,.72,wear+.05*tone); slab*=1.-.5*wet; sn=normalize(mix(sn,g0,wet*.85));
    c=mix(mix(c,green,g),slab,ledge); n=normalize(mix(mix(n,gn,g),sn,ledge));` : 'c=mix(c,green,g); n=normalize(mix(n,g0,g*.6));'}
    vec3 L=lit(vP,n,vA), V=normalize(vP-cameraPosition); c*=L;
    ${near ? 'float F=.03+.97*pow(1.-max(dot(n,-V),0.),5.); vec3 R=reflect(V,n); R.y=abs(R.y); vec3 sky=mix(air(R),vec3(.10,.22,.32),smoothstep(0.,.6,R.y)); c+=sky*F*(.12+wet)*1.1*vA+SUNC*max(dot(g0,KEY),0.)*pow(max(dot(R,KEY),0.),mix(9.,40.,wet))*(.02+.16*wet)*step(.01,L.r-1.);' : ''}
    gl_FragColor=vec4(haze(c,vP),1.); }`, {}, { side: THREE.DoubleSide, defines: { AO: 1 } });
  const rock = stone(false);

  // Our own summit: a level ledge that drops away into forest
  const edge = x => 3 + smooth(-2.4, -3.8, x) * 2.2 + smooth(4.5, 7, x) * 1.5 + .9 * noise3(x * .55, 3, 0) + .5 * noise3(x * 1.9, 9, 0);
  const land = (x, z) => {
    const d = -z, e = d - edge(x), n = fbm3(x * .09 + 5, 0, z * .09), f = fbm3(x * .8, 2, z * .8);
    let y = (f - .5) * .12 - .04;
    y += smooth(-2.9, -4.6, x) * smooth(1.6, 4, d) * (.8 + f * 1.1);                    // boulder the old pine grows from
    y += smooth(4.6, 7, x) * smooth(2.5, 4.5, d) * (.2 + f * .9);
    if (e > 0) y -= smooth(0, 1.1, e) * 3.4 + e * (.34 + n * .5) + (f - .5) * 1.4 * Math.min(1, e) - Math.max(0, Math.abs(x) - 14) * smooth(6, 30, e) * .16;
    return y;
  };
  let terrace;
  {
    const N = 340, g = new THREE.PlaneGeometry(1, 1, N, N), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, v = .5 - p.getY(i), x = u * 9 + Math.pow(u, 3) * 75, z = 1 - (v * 14 + v * v * v * 92);
      p.setXYZ(i, -x, land(-x, z), z); // mirrored so the faces point up
    }
    g.computeVertexNormals(); terrace = cast(add(g, stone(true))); terrace.frustumCulled = false;
    for (let i = 0; i < 5200; i++) {
      const d = 8.5 + Math.pow(r(), 1.25) * 90, x = (r() * 2 - 1) * (10 + d * .85), y = land(x, -d);
      if (noise3(x * .12, 7, d * .12) > .3) tree(x, y, -d, 1.6 + r() * 1.9);
    }
  }

  // Stone peaks
  const peak = (x, z, R, top, seed, flat = 0) => {
    const near = z > -120, A = near ? 110 : 64, H = near ? 90 : 54, base = -62, pos = [], idx = [];
    for (let j = 0; j <= H; j++) for (let i = 0; i <= A; i++) {
      const a = i / A * Math.PI * 2, t = j / H, ca = Math.cos(a), sa = Math.sin(a), y0 = mix(base, top, t);
      const butt = fbm3(ca * 2.1 + seed, y0 / R * .22, sa * 2.1 + seed), crag = fbm3(ca * 5 + seed, y0 / R * 1.1, sa * 5);
      const ledge = Math.floor(t * 9 + butt * 3) / 9;
      let rad = R * (1.12 - .5 * ledge * (1 - flat * .5)) * (.55 + butt * .75 + (crag - .5) * .38);
      const cap = smooth(flat ? .985 : .8, 1, t); rad *= Math.sqrt(Math.max(0, 1 - cap * cap)) + (j === H ? 0 : .02);
      pos.push(x + ca * rad, y0 + (flat && t > .97 ? 0 : (crag - .5) * R * .3 * (1 - cap)), z + sa * rad);
      if (i < A && j < H) { const q = j * (A + 1) + i; idx.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    g.setIndex(idx); g.computeVertexNormals(); cast(add(g, rock));
    // pines cling to the ledges and crown
    const nn = g.attributes.normal, size = near ? 2.6 : 4;
    for (let k = 0; k < pos.length / 3; k++) {
      const py = pos[k * 3 + 1], ny = nn.getY(k), above = py > top - R * .9;
      if (py < -26 || (flat && py > top - 1.5) || pos[k * 3 + 2] < z - R * .5) continue;
      if (r() < (ny > .5 ? .5 : ny > .25 ? .16 : .012) * (above ? 1 : .6)) tree(pos[k * 3] + (r() - .5), py, pos[k * 3 + 2] + .4, size * (.6 + r() * .7));
    }
  };
  peak(TEMPLE.x, TEMPLE.z, 8.6, TEMPLE.y - .35, 3.1, 1);                                  // carries the pavilion
  [[-19, -62, 8, 13], [-34, -84, 12, 24], [-8, -118, 9, 7], [31, -78, 10, 17], [47, -112, 14, 34], [4, -170, 13, 21], [-52, -130, 16, 38],
   [24, -165, 9, 30], [-27, -190, 13, 40], [72, -190, 20, 52], [-88, -210, 22, 50], [38, -250, 16, 46], [-9, -280, 17, 52], [-62, -300, 20, 66],
   [104, -290, 24, 70], [68, -330, 17, 62], [-124, -320, 26, 74], [18, -370, 18, 66], [-36, -400, 20, 80], [150, -390, 28, 84]]
    .forEach(([x, z, R, t], i) => peak(x, z, R, t * .42 - 5, 7.7 + i * 3.3));

  // Forested ridges rolling away below the summit
  {
    const hill = (x, z) => { const a = noise3(x * .021 + 4, 1, z * .03), b = 1 - Math.abs(noise3(x * .034, 5, z * .05) * 2 - 1);
      return -38 + a * 19 + b * b * 15 + fbm3(x * .11, 3, z * .11) * 5 - smooth(70, 30, -z) * 9 - smooth(170, 260, -z) * 10; };
    const g = new THREE.PlaneGeometry(1, 1, 150, 90), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const d = 32 + (.5 + p.getY(i)) * 240, x = p.getX(i) * (110 + d * 2.1); p.setXYZ(i, x, hill(x, -d), -d); }
    g.computeVertexNormals(); cast(add(g, rock)).frustumCulled = false;
    for (let i = 0; i < 15000; i++) { const d = 36 + Math.pow(r(), 1.2) * 190, x = (r() * 2 - 1) * (36 + d * .85), y = hill(x, -d); if (y > -23) tree(x, y, -d, 2.4 + r() * 2.2); }
  }
  const spray = sprayTexture(rng(55)), sprayD = sprayDepth(spray), sheet = forestSheet(renderer, spray, KEY, rng(991));
  const clear = trees.filter(m => Math.hypot(m.elements[12] - TEMPLE.x, m.elements[14] - TEMPLE.z - 2) > 6.5 && !(m.elements[14] > TEMPLE.z && m.elements[14] < -20 && Math.abs(m.elements[12] - TEMPLE.x * .78) < 5 && m.elements[13] + m.elements[5] > -4.5));
  scene.add(forest(sheet, clear));

  // Sea of cloud, then loose banks of mist drifting between the peaks
  const sea = add(new THREE.PlaneGeometry(5000, 3000).rotateX(-Math.PI / 2), shader(`void main(){
    vec2 p=vP.xz; float l=length(vP-cameraPosition), far=smoothstep(150.,1300.,l);
    float a=fbm(p*.03+uTime*.01), b=fbm(p*.011-uTime*.004), k=a*.45+b*.55;
    vec3 A=air(normalize(vP-cameraPosition));
    vec3 c=mix(A*.86,A*1.12+.05,smoothstep(.34,.62,k)); gl_FragColor=vec4(mix(c,A*1.06,far),1.); }`), 0, -31, -1450);
  sea.renderOrder = 4;
  const mist = () => shader(`uniform float uS; void main(){ vec2 q=vUv*2.-1.;
    float n=fbm(vUv*vec2(5.,1.7)+vec2(uS-uTime*.012,uS*3.)), e=1.-smoothstep(.15,1.,length(q*vec2(1.,1.1))+(n-.5)*.9);
    vec3 A=air(normalize(vP-cameraPosition)); gl_FragColor=vec4(A*1.1+.03,e*e*.72*smoothstep(.2,.6,n)); }`, { uS: { value: 0 } }, { transparent: true, depthWrite: false });
  const drift = [];
  for (let i = 0; i < 13; i++) {
    const d = 40 + i * 25 + r() * 10, m = mist(); m.uniforms.uS = { value: r() * 20 };
    const w = d * (.7 + r() * .6), o = add(new THREE.PlaneGeometry(w, w * .2), m, (r() * 2 - 1) * d * .75, -15 + r() * d * .1, -d);
    o.renderOrder = 100 - i; drift.push([o, o.position.x, r() * 6]);
  }

  // Two thin waterfalls, hung on the rock by casting rays at the cliff
  scene.updateMatrixWorld(true);
  const cliffs = scene.children.filter(o => o.material === rock), ray = new THREE.Raycaster();
  for (const [x, z, w, y1] of [[-7.6, -118, .55, -6], [25.5, -165, 1.1, 1.5]]) {
    const near = []; for (const o of cliffs) { // just the rock directly behind the water, so this stays quick
      const p = o.geometry.attributes.position, ix = o.geometry.index, A = V(0, 0, 0), M = o.matrixWorld, X = i => A.fromBufferAttribute(p, i).applyMatrix4(M);
      for (let i = 0, c = ix ? ix.count : p.count; i < c; i += 3) { const t = [0, 1, 2].map(k => X(ix ? ix.getX(i + k) : i + k).toArray()); if (Math.min(t[0][0], t[1][0], t[2][0]) < x + w && Math.max(t[0][0], t[1][0], t[2][0]) > x - w) near.push(...t.flat()); } }
    const strip = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(near, 3)), rock);
    const P = [], T = [], I = []; let n = 0, last = null; const from = V(x, 0, 0);
    for (let y = y1; y > -30; y -= .8) { let zz = null; // the nearest rock across the whole width, so no ledge cuts the water
      for (const q of [-1, -.5, 0, .5, 1]) for (const up of [0, .4]) { from.set(x + q * w, y + up, 0); ray.set(from, V(0, 0, -1)); const h = ray.intersectObject(strip)[0]; if (h && h.distance > -z * .6) zz = Math.max(zz ?? -1e9, -h.distance + 2.6); }
      zz ??= last; if (zz == null) continue; if (last != null) zz = Math.max(zz, last - .05); last = zz;
      const ww = w * (.7 + n * .035); P.push(x - ww, y, zz, x + ww, y, zz); T.push(0, n * .8, 1, n * .8); if (n) { const k = n * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } n++; }
    if (n < 4) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
    add(g, shader(`void main(){ float e=1.-abs(vUv.x-.5)*2., s=noise(vec2(vUv.x*13.,vUv.y*.55-uTime*1.9))*.6+noise(vec2(vUv.x*31.,vUv.y*1.1-uTime*2.7))*.4;
      gl_FragColor=vec4(haze(vec3(.62,.74,.78)+s*.35,vP),smoothstep(0.,.5,e+s*.5-.25)*smoothstep(.12,.55,s+.12)*.9*smoothstep(-25.,-15.,vP.y)); }`, {}, { transparent: true, depthWrite: false, side: THREE.DoubleSide })).renderOrder = 90;
  }

  // The temple on its rock
  const temple = cast(add(buildTemple().scale(TEMPLE.s, TEMPLE.s, TEMPLE.s).rotateY(TEMPLE.turn).translate(TEMPLE.x, TEMPLE.y + .55, TEMPLE.z), shader(`void main(){
    vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float gr=texture2D(uRock,vP.xy*.9+vP.z*.7).g, wear=fbm(vP.xz*1.7+vP.y*1.3); vec3 a=vC, V=normalize(cameraPosition-vP); float spec=0.,k=30.;
    if(vM<.5){ a*=.72+.5*wear+.25*(gr-.5); spec=.10; }                                                    // lacquered wood
    else if(vM<1.5){ float tile=fract(vUv.y); a*=(.62+.75*wear)*(.8+.35*smoothstep(0.,.25,tile)); a=mix(a,vec3(.10,.12,.05),smoothstep(.55,.72,fbm(vP.xz*2.1+4.))*.55*max(n.y,0.)); spec=.45; k=48.; } // glazed tiles with moss
    else if(vM<2.5){ a*=.55+.8*gr*(.6+.8*wear); a=mix(a,vec3(.08,.10,.04),smoothstep(.5,.7,fbm(vP.xz*1.3+vP.y))*.5); n=bump(vP,n,gr*.05,1.); }
    else if(vM<3.5){ spec=1.1; k=22.; }
    float ao=vA; vec3 c;
    if(vM>4.5){ float rim=max(dot(n,V),0.); c=mix(vec3(1.2,.12,.02),vec3(3.6,1.35,.35),rim*rim); }
    else if(vM>3.5) c=vec3(2.5,1.25,.42)*(.55+.6*fbm(vP.xy*2.+3.));
    else { c=a*lit(vP,n,ao)+vec3(1.,.8,.55)*spec*shine(vP,n,k)*sunlight(vP,n)*1.6; c+=(vM>2.5?a:vec3(.25))*air(reflect(-V,n))*(.05+.6*pow(1.-max(dot(n,V),0.),4.))*spec*ao;
      float down=max(-n.y,0.)+.35*max(1.-abs(n.y),0.); c+=a*vec3(1.6,.62,.18)*(1.-ao)*down*.55; }                // lantern warmth gathers under the eaves
    gl_FragColor=vec4(haze(c,vP),1.); }`, {}, { vertexColors: true, side: THREE.DoubleSide, defines: { AO: 1, PARTS: 1 } })));

  // The old pine leaning over the terrace
  let pineLeaves, pineWood;
  {
    const out = { wood: [], sprays: [] }, L = land(-3.95, -4.3), q = rng(4242), A = (...a) => out.wood.push(limb(...a));
    A([[-4.1, L - .5, -4.3], [-3.95, L + .1, -4.3], [-3.78, L + .45, -4.25], [-4.02, 1.55, -4.35], [-3.85, 2.15, -4.45], [-3.2, 2.62, -4.5], [-2.55, 2.72, -4.65], [-1.9, 3.02, -4.7], [-1.2, 3.1, -4.75]], .23, .045, 120, 22, .34, 2);
    for (const [dx, dz, w] of [[.62, .35, .12], [-.55, .4, .1], [.15, .62, .11], [.6, -.15, .09], [-.25, .55, .07]]) { const at = k => [-3.92 + dx * k + .06 * Math.sin(k * 6), land(-3.92 + dx * k, -4.3 + dz * k) + .06 - k * .08, -4.3 + dz * k]; A([[-3.9, L + .36, -4.28], at(.3), at(.6), at(.9), at(1.35)], w, .02, 40, 12, .4, dx * 9); }
    const pads = [[-.95, 3.2, -4.75, .8, .15], [-1.85, 3.32, -4.9, .72, .16], [-1.5, 2.62, -4.25, .5, .11], [-2.6, 3.12, -4.6, .62, .14], [-1.75, 1.98, -4.2, .62, .13], [-2.6, 2.06, -4.1, .42, .1], [-3.3, 3.5, -4.75, .8, .18], [-4.35, 3.05, -4.6, .72, .16], [-4.7, 2.35, -4.2, .6, .13], [-2.35, 3.75, -4.95, .7, .16], [-4.0, 4.0, -4.8, .8, .18], [-.35, 2.85, -4.6, .42, .09]];
    const spots = []; out.wood[0].userData.curve.getPoints(80).slice(28).forEach(p => spots.push(p));
    pads.forEach(([x, y, z, w, h], i) => { const c = V(x, y, z); let f = spots[0], best = 1e9; for (const p of spots) { const d = p.distanceTo(c) + Math.max(0, p.y - y + .12) * 3 + Math.max(0, p.x - x) * .8; if (d < best) { best = d; f = p; } }
      const m = f.clone().lerp(c, .5).add(V((q() - .5) * .2, (q() - .3) * .16, (q() - .5) * .1)); A([f, m, c.clone().add(V(0, -h * .8, 0))], .03 + w * .045, .02, 26, 9, .3, i); out.wood[out.wood.length - 1].userData.curve.getPoints(24).slice(4, 18).forEach(p => spots.push(p)); pad(out, q, c, w, h, .17, 1.25); });
    out.wood.forEach(g => { g.userData = {}; });
    pineWood = cast(add(mergeGeometries(out.wood), shader(`void main(){ vec4 b=texture2D(uBark,vUv*vec2(1.6,1.)); vec3 n=bump(vP,normalize(vN),b.r*.045,1.);
      vec3 a=mix(vec3(.045,.03,.022),mix(vec3(.21,.125,.08),vec3(.27,.20,.15),b.b),smoothstep(.2,.8,b.r))*(.7+.5*b.g); a=mix(a,vec3(.07,.09,.03),smoothstep(.5,.7,fbm(vP.xz*4.+vP.y*3.))*max(n.y,0.)*.8);
      gl_FragColor=vec4(haze(a*lit(vP,n,vA),vP),1.); }`, {}, { defines: { AO: 1 } })));
    pineLeaves = sprayMesh(out.sprays, needles(spray), sprayD, q); scene.add(pineLeaves);
  }

  // Grass and small ferns growing from the moss
  {
    const q = rng(77), g = new THREE.BufferGeometry(), P = [], U = [], I = []; for (let j = 0; j <= 4; j++) { const t = j / 4, w = .5 * (1 - t * t); P.push(-w, t, t * t * .55, w, t, t * t * .55); U.push(0, t, 1, t); if (j) { const k = j * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    const list = [], up = V(0, 1, 0); for (let i = 0; i < 60000 && list.length < 13000; i++) { const x = -7 + q() * 14, z = -.1 - q() * 6.5, bank = x < -2.7 - .3 * noise3(z * 2, 1, 1), rim = z < -edge(x) + .55, clump = noise3(x * 2.6, 4, z * 2.6);
      if (!(bank ? clump > .3 : rim ? clump > .42 : clump > .66 && q() < .25)) continue; const y = land(x, z); if (y < -1.6) continue;
      const h = (bank ? .07 + q() * .16 : rim ? .06 + q() * .15 : .03 + q() * .05) * (.5 + clump); list.push(new THREE.Matrix4().compose(V(x, y - .01, z), new THREE.Quaternion().setFromAxisAngle(up, q() * 6.283), V(.007 + q() * .006, h, h))); }
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { ...shared, ...lights }, side: THREE.DoubleSide,
      vertexShader: 'uniform float uTime; varying vec3 vP; varying float vT,vH; void main(){ vec3 o=instanceMatrix[3].xyz; vT=uv.y; vH=fract(sin(dot(o.xz,vec2(12.98,78.23)))*4375.5); vec4 w=instanceMatrix*vec4(position,1.); w.x+=sin(uTime*1.6+o.x*2.+o.z*3.+vH)*.018*vT*vT; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vP; varying float vT,vH;\n${GLSL}\nvoid main(){ vec3 a=mix(vec3(.04,.075,.02),mix(vec3(.16,.21,.05),vec3(.27,.23,.09),vH*vH),vT); vec3 n=vec3(0.,1.,0.), V=normalize(vP-cameraPosition); float s=sunlight(vP,n);
        gl_FragColor=vec4(haze(a*(SUNC*s*(.5+1.3*pow(max(dot(V,KEY),0.),2.)*vT)+skylight(n)*(.35+.75*vT)),vP),1.); }` }), list.length);
    list.forEach((x, i) => m.setMatrixAt(i, x)); m.frustumCulled = false; scene.add(m);
  }

  // Incense burner and its smoke
  const bx = 1.7, bz = -2.35, by = land(bx, bz);
  let burner; {
    const L = (pts, n = 56) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n), g = [L([[0, .13], [.1, .135], [.17, .17], [.212, .235], [.222, .3], [.205, .345], [.178, .365], [.178, .385], [.222, .398], [.228, .415], [.215, .425], [.19, .42], [.185, .37], [0, .36]])];
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; g.push(L([[0, 0], [.034, 0], [.036, .02], [.022, .05], [.024, .11], [.045, .17], [0, .2]], 18).rotateX(0).translate(Math.sin(a) * .145, 0, Math.cos(a) * .145)); }
    for (const e of [-1, 1]) g.push(new THREE.TorusGeometry(.062, .013, 10, 26).scale(1, 1.25, 1).translate(e * .235, .47, 0)); for (let k = 0; k < 28; k++) { const a = k / 28 * 6.283; g.push(new THREE.SphereGeometry(.0085, 8, 6).translate(Math.sin(a) * .223, .3, Math.cos(a) * .223)); } for (const y of [.255, .335]) g.push(new THREE.TorusGeometry(y < .3 ? .218 : .213, .005, 6, 60).rotateX(Math.PI / 2).translate(0, y, 0));
    g.push(new THREE.CylinderGeometry(.003, .003, .22, 6).translate(.03, .45, 0), new THREE.CylinderGeometry(.003, .003, .24, 6).rotateZ(.1).translate(-.03, .46, .02));
    burner = cast(add(mergeGeometries(g).translate(bx, by + .015, bz), shader(`void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float g=fbm(vP.xy*9.+vP.z*7.), f=texture2D(uRock,vP.xy*2.5+vP.z).g; n=bump(vP,n,f*.012,1.); vec3 v=normalize(cameraPosition-vP), R=reflect(-v,n);
      float pat=smoothstep(.45,.62,g+(f-.5)*.4); vec3 a=mix(vec3(.30,.17,.07),vec3(.09,.19,.155),pat); float m=mix(1.,.25,pat);
      vec3 c=a*lit(vP,n,vA)+a*2.2*m*(SUNC*pow(max(dot(R,KEY),0.),26.)*sunlight(vP,n)*1.3+mix(vec3(.10,.085,.07),mix(air(R),vec3(.2,.3,.36),smoothstep(0.,.7,R.y)),smoothstep(-.1,.2,R.y))*vA);
      if(vP.y>${(by + .55).toFixed(3)}&&length(vP.xz-vec2(${bx.toFixed(3)},${bz.toFixed(3)}))<.06) c+=vec3(4.,.7,.1); gl_FragColor=vec4(c,1.); }`, {}, { side: THREE.DoubleSide, defines: { AO: 1 } })));
  }
  add(new THREE.PlaneGeometry(.9, 2.1), shader(`void main(){ float y=vUv.y, x=(vUv.x-.5)*2.;
    float c=(fbm(vec2(y*2.6-uTime*.11,3.))-.47)*2.6*y, c2=(fbm(vec2(y*3.1-uTime*.12,19.))-.47)*2.6*y, w=.018+.12*y;
    float a=exp(-pow((x-c)/w,2.))+.8*exp(-pow((x-c2)/w,2.)); a*=smoothstep(0.,.06,y)*pow(1.-y,1.3)*.42;
    gl_FragColor=vec4(vec3(.95,.93,.9),a); }`, {}, { transparent: true, depthWrite: false }), bx, by + 1.38, bz).renderOrder = 200;

  // Cranes
  const bg = craneGeometry();
  const cranes = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.ShaderMaterial({ uniforms: { ...shared, ...lights, uS: { value: i * 1.7 } }, side: THREE.DoubleSide, vertexColors: true,
      vertexShader: `attribute float flex; uniform float uTime,uS; varying vec3 vP,vC,vL; void main(){ vec3 p=position, n=normal; vC=color; float a=flex, beat=uTime*2.5+uS, on=smoothstep(-.5,.4,sin(uTime*.4+uS)+.3);
        if(a>0.){ float s=sign(p.x), in1=min(a,.4), out1=max(a-.4,0.), A=(sin(beat)*.46)*on+.16, B=A*.55+(sin(beat-.95)*.48-.04)*on; float y=p.y; p.x=s*(in1*cos(A)+out1*cos(B)); p.y=y+in1*sin(A)+out1*sin(B); p.z-=out1*.12*sin(beat-.6)*on;
          float w=mix(A,B,smoothstep(.3,.5,a)); n*=sign(n.y+1e-4); n=vec3(n.x*cos(w)-s*n.y*sin(w),s*n.x*sin(w)+n.y*cos(w),n.z); }
        else p.y-=.045*sin(beat)*on; vP=(modelMatrix*vec4(p,1.)).xyz; vL=mat3(modelMatrix)*n; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `varying vec3 vP,vC,vL;\n${GLSL}\nvoid main(){ vec3 n=normalize(vL), V=normalize(cameraPosition-vP); if(dot(n,V)<0.) n=-n; float d=dot(n,KEY); vec3 c=vC*.86*(SUNC*(max(d,0.)+.42*max(-d,0.))*.8+skylight(n)*1.1); gl_FragColor=vec4(haze(c,vP),1.); }` });
    const o = add(bg, m); o.scale.setScalar(1.15 + (i % 3) * .08); o.frustumCulled = false; cranes.push(o);
  }

  const update = t => {
    cranes.forEach((o, i) => { const a = -t * .05 - i * .2 - (i % 2) * .05 + 5.7, R = 14 + (i % 3) * 1.6;
      o.position.set(-3 + Math.cos(a) * R, 4.0 + Math.sin(t * .2 + i) * .4 + (i % 3) * .75 + Math.sin(a) * .8, -31 + Math.sin(a) * R * .55); o.rotation.z = .16; o.rotation.y = Math.atan2(Math.sin(a), -Math.cos(a) * .55); });
    drift.forEach(([o, x, p]) => { o.position.x = x + Math.sin(t * .02 + p) * 9; });
  };
  update(0);

  // Everything is in place: draw the sun's shadows, then measure how much sky reaches every surface.
  cranes.forEach(o => { o.userData.cast = false; });
  castSun(renderer, scene, KEY, [mapA, mapB, mapC]);
  const here = [0, .9, -3.2], land3 = [TEMPLE.x, 1.5, TEMPLE.z];
  scene.traverse(o => { if (o.isMesh && o.material === rock) skyOnMesh(renderer, scene, o, [0, -10, -130], 175, { dirs: 24, size: 1536, bias: 2.5 }); });
  skyOnMesh(renderer, scene, terrace, here, 9, { dirs: 56, size: 1024 });
  for (const o of [pineWood, burner]) skyOnMesh(renderer, scene, o, here, 7, { dirs: 48, size: 1536 });
  skyOnSprays(renderer, scene, pineLeaves, here, 7, { dirs: 48, size: 1024 });
  skyOnMesh(renderer, scene, temple, land3, 10.5, { dirs: 64, size: 1536 });
  // Draw the nearest things first, so whatever they hide costs nothing.
  terrace.renderOrder = -4; temple.renderOrder = -3; [pineWood, pineLeaves, burner].forEach(o => o.renderOrder = -5);
  let k = 0; scene.children.forEach(o => { if (o.material === rock) o.renderOrder = -2 + k++ * .01; });
  return { scene, update, sun: SUN };
}
