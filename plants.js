// Pines grown from a trunk, limbs, twigs and thousands of needle sprays.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DepthMap, castSun, measureSky } from './light.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

export function sprayTexture(r) { // one twig with its needles; grey is needle tone
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.lineCap = 'round';
  g.strokeStyle = '#3a3a3a'; g.lineWidth = 7; g.beginPath(); g.moveTo(256, 508); g.quadraticCurveTo(262, 330, 256, 150); g.stroke();
  for (let i = 0; i < 520; i++) { const t = i / 520, y = 490 - t * 350, sd = r() < .5 ? -1 : 1, a = (.25 + r() * .75) * (1.15 - t * .75), l = 105 + r() * 75, s = 95 + r() * 160 | 0;
    g.strokeStyle = `rgb(${s},${s},${s})`; g.lineWidth = 2.2 + r() * 1.6; g.beginPath(); g.moveTo(256, y);
    g.quadraticCurveTo(256 + sd * Math.sin(a) * l * .55, y - Math.cos(a) * l * .4, 256 + sd * Math.sin(a) * l, y - Math.cos(a) * l * .95); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}

export function limb(pts, a, b, S = 40, K = 12, rough = .3, seed = 1) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p))), L = c.getLength(), g = new THREE.TubeGeometry(c, S, 1, K), p = g.attributes.position, u = g.attributes.uv;
  for (let i = 0; i <= S; i++) { const o = c.getPointAt(i / S), R = a + (b - a) * Math.pow(i / S, .7);
    for (let k = 0; k <= K; k++) { const q = i * (K + 1) + k, ang = k % K / K * 6.283, w = R * (1 + rough * (.5 * Math.sin(ang * 3 + i * .21 + seed) + .5 * Math.sin(ang * 5 - i * .37 + seed * 3) * .6 + .3 * Math.sin(i * .9 + seed)));
      p.setXYZ(q, o.x + (p.getX(q) - o.x) * w, o.y + (p.getY(q) - o.y) * w, o.z + (p.getZ(q) - o.z) * w); u.setXY(q, i / S * L, k / K * Math.max(1, Math.round(a * 14)) * .5); } }
  g.computeVertexNormals(); g.userData.curve = c; return g;
}

// A flat cushion of foliage: twigs fan out from the middle and carry sprays that turn up to the light.
export function pad(out, r, c, w, h, size, dens = 1, depth = .7) {
  const n = Math.round((10 + 26 * w / size * .16) * dens), base = c.clone().add(V(0, -h * .9, 0));
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + r() * .5, d = Math.sqrt((i + .5) / n), end = V(c.x + Math.cos(a) * d * w, c.y + h * (1 - d * d) * .8 + (r() - .5) * h * .4, c.z + Math.sin(a) * d * w * depth);
    const mid = base.clone().lerp(end, .55); mid.y -= h * .25; if (i % 2 === 0) out.wood.push(limb([base, mid, end], size * .06, size * .02, 5, 4, 0));
    const k = Math.max(4, Math.round((4 + d * w / size * 5) * dens));
    for (let j = 0; j < k; j++) { const t = .3 + .75 * (j + r()) / k, p = base.clone().lerp(end, Math.min(t, 1.02)); p.y = c.y + h * (1 - (d * t) ** 2) * .8 - h * .3 + (r() - .5) * h * .7; const o = V(Math.cos(a), 0, Math.sin(a));
      p.addScaledVector(V(-o.z, 0, o.x), (r() - .5) * size * 1.4);
      const dir = o.clone().multiplyScalar(.35 + d * t).add(V((r() - .5) * .9, .35 + r() * .65, (r() - .5) * .9)).normalize();
      out.sprays.push({ p, dir, s: size * (.7 + r() * .6), n: V(o.x * d * .8, .8, o.z * d * .8).normalize() }); }
  }
}

export function sprayMesh(list, material, depth, r) {
  const g = new THREE.PlaneGeometry(1, 1, 2, 1).translate(0, .42, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * .35); // slight fold
  const m = new THREE.InstancedMesh(g, material, list.length), M = new THREE.Matrix4(), N = new Float32Array(list.length * 3);
  list.forEach((s, i) => { const x = V(r() - .5, r() - .5, r() - .5).cross(s.dir).normalize(), z = x.clone().cross(s.dir); M.makeBasis(x, s.dir, z).scale(V(s.s, s.s * 1.1, s.s)).setPosition(s.p); m.setMatrixAt(i, M); s.n.toArray(N, i * 3); });
  g.setAttribute('aN', new THREE.InstancedBufferAttribute(N, 3)); g.setAttribute('ao', new THREE.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1));
  m.frustumCulled = false; m.userData = { cast: true, depth, list }; return m;
}
export function skyOnSprays(renderer, scene, mesh, center, radius, o) {
  const l = mesh.userData.list, P = [], N = []; l.forEach(s => { P.push(s.p.x + s.dir.x * s.s * .5, s.p.y + s.dir.y * s.s * .5, s.p.z + s.dir.z * s.s * .5); N.push(s.n.x, s.n.y, s.n.z); });
  mesh.geometry.attributes.ao.array.set(measureSky(renderer, scene, P, N, center, radius, { soft: .45, bias: 4, ...o })); mesh.geometry.attributes.ao.needsUpdate = true;
}
export const sprayDepth = tex => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uMap: { value: tex } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vUv; uniform sampler2D uMap; void main(){ if(texture2D(uMap,vUv).a<.4) discard; gl_FragColor=vec4(1.); }' });

// Photograph eight model trees, each with its own sun shadow and sky light, into one sheet for the far forest.
// Red = sun reaching the surface, green = sky, blue = needles (bright) or bark (dark), alpha = outline.
export function forestSheet(renderer, tex, key, r) {
  const S = 512, rt = new THREE.WebGLRenderTarget(S * 4, S * 2, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); rt.texture.anisotropy = 4;
  const cam = new THREE.OrthographicCamera(-6, 6, 12, 0, .1, 60); cam.position.set(0, 0, 30); cam.updateMatrixWorld();
  const auto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0, 0); renderer.setRenderTarget(rt); renderer.clear();
  const depth = sprayDepth(tex);
  for (let k = 0; k < 8; k++) {
    const flat = k > 3, out = { wood: [], sprays: [] }, lean = (r() - .5) * (flat ? 3.4 : .5), H = flat ? 8.6 : 10.6, at = t => V(lean * Math.sin(t * 2.1), t * H, 0);
    out.wood.push(limb([0, .15, .35, .55, .78, 1].map((t, i) => at(t).add(V(flat ? (r() - .5) * .5 * (i > 0) : 0, 0, 0))), flat ? .3 : .24, .04, 30, 9));
    if (flat) for (let i = 0; i < 9; i++) { const t = .4 + .6 * i / 8, o = at(t), a = i * 2.4 + k, d = i === 8 ? 0 : 1.5 + r() * 1.9 * (1.25 - t * .6), c = o.clone().add(V(Math.cos(a) * d, .3, Math.sin(a) * d * .7));
      if (d) out.wood.push(limb([at(t - .07), o.clone().lerp(c, .55).add(V(0, .05, 0)), c.clone().add(V(0, -.3, 0))], .11, .04, 10, 6)); pad(out, r, c, 1.35 + r() * .8, .42, .62, .8, .9); }
    else for (let i = 0; i < 19; i++) { const t = .1 + .88 * i / 18, L = 3.7 * Math.pow(1 - t, .8) * (.8 + r() * .35) + .25, m = 8;
      for (let j = 0; j < m; j++) { const a = j / m * 6.283 + i * 1.1 + r() * .4, o = V(Math.cos(a), 0, Math.sin(a)), l = L * (.75 + r() * .4), s = at(t), e = s.clone().addScaledVector(o, l).add(V(0, -l * .22 + .1, 0)); out.wood.push(limb([s, s.clone().lerp(e, .5).add(V(0, .12, 0)), e], .05, .015, 4, 4, 0));
        const q = Math.max(3, l * 7 | 0); for (let u = 0; u < q; u++) { const f = .22 + .8 * (u + r()) / q, p = s.clone().lerp(e, f).addScaledVector(V(-o.z, 0, o.x), (r() - .5) * l * .5 * f); p.y += .12 * Math.sin(f * 3);
          out.sprays.push({ p, dir: o.clone().add(V((r() - .5) * 1.3, .1 + r() * .5, (r() - .5) * 1.3)).normalize(), s: .5 + r() * .3, n: V(o.x * .7, .7, o.z * .7) }); } } }
    const map = new DepthMap(1024, [0, 5.5, 0], 7), scene = new THREE.Scene(), U = { uMap: { value: tex }, uS: { value: map.rt.depthTexture }, uM: { value: map.matrix }, uK: { value: key } };
    const vis = `precision highp sampler2DShadow; uniform sampler2DShadow uS; uniform mat4 uM; uniform vec3 uK; float vis(vec3 p){ vec3 q=(uM*vec4(p,1.)).xyz; float s=0.; for(int i=0;i<9;i++) s+=texture(uS,vec3(q.xy+(vec2(i%3,i/3)-1.)*.0018,q.z-.0035)); return s/9.; }`;
    const wood = new THREE.Mesh(mergeGeometries(out.wood.map(g => { g.userData = {}; return g; })), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 p,n; void main(){ p=position; n=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: `${vis} varying vec3 p,n; void main(){ gl_FragColor=vec4(vis(p)*max(dot(normalize(n),uK),0.),.35,.1,1.); }` })); wood.userData.cast = true; scene.add(wood);
    const leaves = sprayMesh(out.sprays, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, vertexShader: 'attribute vec3 aN; attribute float ao; varying vec3 p,n; varying vec2 u; varying float a; void main(){ u=uv; n=aN; a=ao; vec4 w=instanceMatrix*vec4(position,1.); p=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `${vis} uniform sampler2D uMap; varying vec3 p,n; varying vec2 u; varying float a; void main(){ vec4 t=texture2D(uMap,u); if(t.a<.4) discard; gl_FragColor=vec4(vis(p)*(.45+.55*max(dot(normalize(n),uK),0.)),a,.35+.65*t.r,1.); }` }), depth, r); scene.add(leaves);
    castSun(renderer, scene, key, [map]); skyOnSprays(renderer, scene, leaves, [0, 5.5, 0], 7, { dirs: 24, size: 512 });
    renderer.autoClear = false; rt.viewport.set(k % 4 * S, (k >> 2) * S, S, S); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.autoClear = auto;
    map.dispose(); wood.geometry.dispose(); leaves.geometry.dispose();
  }
  renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); return rt.texture;
}
