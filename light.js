// Real light for still scenery. The sun never moves, so its shadows are drawn once into depth maps,
// and the soft light of the sky is measured once for every corner of every model.
import * as THREE from 'three';

const plain = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

// Show only the shadow casters, wearing their depth materials, while fn runs.
function asCasters(scene, fn) {
  const undo = [];
  scene.traverse(o => { if (!o.isMesh) return; const { material, visible } = o; undo.push(() => { o.material = material; o.visible = visible; });
    if (o.userData.cast) o.material = o.userData.depth || plain; else o.visible = false; });
  const bg = scene.background; scene.background = null;
  try { fn(); } finally { undo.forEach(f => f()); scene.background = bg; }
}

export class DepthMap {
  constructor(size, center, radius) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType), generateMipmaps: false });
    const t = this.rt.depthTexture; t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter;
    this.cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0, radius * 6);
    this.center = new THREE.Vector3(...center); this.radius = radius; this.matrix = new THREE.Matrix4(); this.texel = radius * 2 / size;
  }
  aim(d) {
    this.cam.position.copy(this.center).addScaledVector(d, this.radius * 3); this.cam.up.set(0, Math.abs(d.y) > .98 ? 0 : 1, Math.abs(d.y) > .98 ? 1 : 0);
    this.cam.lookAt(this.center); this.cam.updateMatrixWorld();
    this.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
    return this;
  }
  draw(renderer, scene) { renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, this.cam); renderer.setRenderTarget(null); return this; }
  dispose() { this.rt.depthTexture.dispose(); this.rt.dispose(); }
}
export const castSun = (renderer, scene, dir, maps) => { scene.updateMatrixWorld(true); asCasters(scene, () => maps.forEach(m => m.aim(dir).draw(renderer, scene))); };

// How much open sky each point sees. points and normals are flat world-space arrays.
export function measureSky(renderer, scene, points, normals, center, radius, { dirs = 48, size = 1024, soft = 0, bias = 1.6 } = {}) {
  const n = points.length / 3, W = Math.min(2048, Math.ceil(Math.sqrt(n))), H = Math.ceil(n / W), at = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { at[i * 2] = (i % W + .5) / W * 2 - 1; at[i * 2 + 1] = ((i / W | 0) + .5) / H * 2 - 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3)); g.setAttribute('at', new THREE.BufferAttribute(at, 2));
  const map = new DepthMap(size, center, radius);
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    uniforms: { uMap: { value: map.rt.depthTexture }, uM: { value: map.matrix }, uD: { value: new THREE.Vector3() }, uSoft: { value: soft }, uOff: { value: map.texel * bias } },
    vertexShader: 'attribute vec2 at; uniform mat4 uM; uniform float uOff; varying vec3 q,n; void main(){ n=normal; q=(uM*vec4(position+normal*uOff,1.)).xyz; gl_Position=vec4(at,0.,1.); gl_PointSize=1.; }',
    fragmentShader: `precision highp sampler2DShadow; uniform sampler2DShadow uMap; uniform vec3 uD; uniform float uSoft; varying vec3 q,n;
      void main(){ float w=max(mix(dot(n,uD),1.,uSoft),0.); gl_FragColor=vec4(texture(uMap,vec3(q.xy,q.z-.0006))*w*(uD.y>0.?1.:.4),w,0.,1.); }` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; const ps = new THREE.Scene(); ps.add(pts);
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  renderer.getContext().getExtension('EXT_float_blend');
  const auto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0, 0);
  renderer.setRenderTarget(rt); renderer.clear(); scene.updateMatrixWorld(true);
  asCasters(scene, () => { for (let i = 0; i < dirs; i++) {
    const y = 1 - (i + .5) / dirs * 1.5, a = i * 2.39996, r = Math.sqrt(1 - y * y); m.uniforms.uD.value.set(Math.cos(a) * r, y, Math.sin(a) * r);
    renderer.autoClear = true; map.aim(m.uniforms.uD.value).draw(renderer, scene); renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(ps, map.cam);
  } });
  const px = new Float32Array(W * H * 4), out = new Float32Array(n); renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  for (let i = 0; i < n; i++) out[i] = px[i * 4] / Math.max(px[i * 4 + 1], 1e-3);
  renderer.setRenderTarget(null); renderer.autoClear = auto; renderer.setClearColor(cc, ca); rt.dispose(); map.dispose(); g.dispose(); m.dispose();
  return out;
}
export function skyOnMesh(renderer, scene, mesh, center, radius, o) {
  const g = mesh.geometry, ao = measureSky(renderer, scene, g.attributes.position.array, g.attributes.normal.array, center, radius, o);
  g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
}

// Paint a repeating texture on the graphics card. The body sets "vec4 o" from uv "u" (0 to 1).
export function paintTexture(renderer, size, body) {
  const rt = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false }), t = rt.texture;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  const m = new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 u;
    float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.7); }
    vec2 h2(vec2 p){ return vec2(h1(p),h1(p+57.3)); }
    float vn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x),mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+1.,per)),f.x),f.y); }
    float fb(vec2 p,vec2 per){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
    vec3 cell(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y),c=mod(i+o,per); float d=length(o+h2(c)*.9-f); if(d<a){ b=a; a=d; id=h1(c+9.); } else b=min(b,d); } return vec3(a,b-a,id); }
    void main(){ vec4 o=vec4(1.); ${body} gl_FragColor=o; }` });
  const s = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
  renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(null); m.dispose(); return t;
}

// Tilt a normal by a height value, so painted relief catches the light.
export const BUMP = /* glsl */`
vec3 bump(vec3 p, vec3 n, float h, float k){ vec3 dx=dFdx(p),dy=dFdy(p),r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1);
  return normalize(abs(d)*n-k*sign(d)*(dFdx(h)*r1+dFdy(h)*r2)+1e-9*n); }
`;
