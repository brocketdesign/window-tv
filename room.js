// The TV corner at dusk. Units are metres; the origin is the centre of the TV picture.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

export const TV_W = 1.44, TV_H = TV_W * 9 / 16; // a 65-inch set
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(8123);

function pair(size, draw, rep = [1, 1]) { // colour map + matching height map
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const a = make(), b = make(), g = a.getContext('2d'), h = b.getContext('2d'); draw(g, h, size);
  return [a, b].map((c, i) => { const t = new THREE.CanvasTexture(c); if (!i) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 16; return t; });
}
function grain(g, h, x, y, w, hh, base, dark, k) {
  g.save(); g.beginPath(); g.rect(x, y, w, hh); g.clip(); g.fillStyle = base; g.fillRect(x, y, w, hh); h.fillStyle = '#999'; h.fillRect(x, y, w, hh);
  const cy = y + hh * (rnd() * 1.6 - .3), cx = x + w * rnd();
  for (let i = 0; i < k; i++) { // long flowing lines bent round a knot
    const o = (i / k - .5) * hh * 2.4; g.globalAlpha = .05 + rnd() * .17; g.strokeStyle = dark; g.lineWidth = .6 + rnd() * 1.8;
    const bend = Math.sign(o || 1) * hh * .3 * Math.exp(-Math.abs(o) / hh * 2.5), line = c => { c.beginPath(); c.moveTo(x, cy + o); c.bezierCurveTo(cx - w * .15, cy + o, cx - w * .09, cy + o + bend, cx, cy + o + bend); c.bezierCurveTo(cx + w * .09, cy + o + bend, cx + w * .15, cy + o, x + w, cy + o + (rnd() - .5) * 4); c.stroke(); };
    line(g);
  }
  for (let i = 0; i < w * hh / 900; i++) { g.globalAlpha = rnd() * .2; g.fillStyle = dark; g.fillRect(x + rnd() * w, y + rnd() * hh, 6 + rnd() * 26, 1); }
  g.restore();
}

export function buildRoom(renderer) {
  RectAreaLightUniformsLib.init();
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#1b1612');
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .16;
  const phys = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .6, ...o });
  const add = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; scene.add(o); return o; };
  const box = (w, h, d, m, x, y, z, r = .006) => add(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m, x, y, z);
  const FL = -1.08, WALLZ = -.34;

  // --- surfaces
  const [fm, fh] = pair(2048, (g, h, s) => { const n = 8, ph = s / n;
    for (let i = 0; i < n; i++) { let x = -rnd() * 700; while (x < s) { const w = 760 + rnd() * 500, l = 24 + rnd() * 9; grain(g, h, x, i * ph, w, ph, `hsl(${23 + rnd() * 5} ${38 + rnd() * 9}% ${l}%)`, '#22100a', 46);
      g.fillStyle = '#120804'; g.fillRect(x, i * ph, 3, ph); h.fillStyle = '#000'; h.fillRect(x, i * ph, 4, ph); x += w; }
      g.fillStyle = '#120804'; g.fillRect(0, i * ph, s, 3); h.fillStyle = '#000'; h.fillRect(0, i * ph, s, 4); } }, [3.2, 3.2]);
  const [om, oh] = pair(1024, (g, h, s) => grain(g, h, 0, 0, s, s, '#a87a4c', '#4a2a12', 120));
  const [wm, wh] = pair(1024, (g, h, s) => grain(g, h, 0, 0, s, s, '#5b3823', '#1c0d06', 130), [.12, 1]); wm.rotation = wh.rotation = Math.PI / 2;
  const [, ph] = pair(512, (g, h, s) => { h.fillStyle = '#808080'; h.fillRect(0, 0, s, s); for (let i = 0; i < 26000; i++) { const v = 100 + rnd() * 60 | 0; h.fillStyle = `rgba(${v},${v},${v},.5)`; h.beginPath(); h.arc(rnd() * s, rnd() * s, 1 + rnd() * 2.6, 0, 7); h.fill(); } }, [7, 4]);
  const [rm, rh] = pair(512, (g, h, s) => { g.fillStyle = '#b9ab97'; g.fillRect(0, 0, s, s); for (let y = 0; y < s; y += 4) for (let x = 0; x < s; x += 4) { const v = rnd(), o = (x / 4 + y / 4) % 2; g.fillStyle = `rgba(${o ? 70 : 255},${o ? 55 : 240},${o ? 40 : 215},${.05 + v * .13})`; g.fillRect(x, y, 4, 4); h.fillStyle = `hsl(0 0% ${o ? 30 + v * 20 : 60 + v * 30}%)`; h.fillRect(x, y, 4, 4); } }, [5, 3.4]);
  const oak = phys('#fff', { map: om, bumpMap: oh, bumpScale: .4, roughness: .46, clearcoat: .25, clearcoatRoughness: .35 });
  const walnut = phys('#fff', { map: wm, roughness: .5, clearcoat: .15, clearcoatRoughness: .4 });
  const plaster = phys('#8f8477', { bumpMap: ph, bumpScale: .5, roughness: .95 }), black = phys('#08090a', { roughness: .3, metalness: .5, clearcoat: 1, clearcoatRoughness: .12 });
  const matte = phys('#0e0f10', { roughness: .7 }), brass = phys('#b98a48', { metalness: 1, roughness: .28 }), cream = phys('#d9d0c2', { roughness: .55 });

  // --- shell
  add(new THREE.PlaneGeometry(9, 3.6), plaster, 0, FL + 1.8, WALLZ, false);
  add(new THREE.PlaneGeometry(9, 8).rotateX(-Math.PI / 2), phys('#fff', { map: fm, bumpMap: fh, bumpScale: 1.4, roughness: .42 }), 0, FL, 3.6, false);
  box(9, .11, .02, cream, 0, FL + .055, WALLZ + .01, .004);
  { // slatted walnut panel behind the set
    const g = new RoundedBoxGeometry(.036, 2.7, .03, 2, .004), n = 44, m = new THREE.InstancedMesh(g, walnut, n), M = new THREE.Matrix4(), C = new THREE.Color();
    for (let i = 0; i < n; i++) { M.setPosition((i - (n - 1) / 2) * .056, FL + 1.35, WALLZ + .03); m.setMatrixAt(i, M); m.setColorAt(i, C.setHSL(.06, .12, .72 + rnd() * .28)); }
    m.castShadow = m.receiveShadow = true; scene.add(m); add(new THREE.PlaneGeometry(n * .056, 2.7), matte, 0, FL + 1.35, WALLZ + .021, false);
  }

  // --- the set: thin metal frame, black border, picture, glass
  const pic = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, uRaw: { value: 0 } },
    vertexShader: 'varying vec2 u; varying vec3 p; void main(){ u=uv; vec4 w=modelMatrix*vec4(position,1.); p=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D map; uniform float uRaw; varying vec2 u; varying vec3 p;
      void main(){ vec2 px=fwidth(u)*.25; vec3 c=(texture2D(map,u+px*vec2(1.,.4)).rgb+texture2D(map,u+px*vec2(-.4,1.)).rgb+texture2D(map,u+px*vec2(-1.,-.4)).rgb+texture2D(map,u+px*vec2(.4,-1.)).rgb)*.25;
        vec3 v=normalize(cameraPosition-p); float F=.02+.5*pow(1.-max(v.z,0.),5.); vec3 r=reflect(-v,vec3(0,0,1));
        vec3 h=p+r*(2.6/max(r.z,.05)); float lamp=exp(-dot(h.xy-vec2(-1.7,.35),h.xy-vec2(-1.7,.35))*5.);
        c=c*(1.-F*.6)+vec3(1.,.78,.52)*lamp*F*1.2+vec3(.05,.042,.036)*F;
        gl_FragColor=vec4(uRaw>.5?pow(c,vec3(2.2)):c,1.); }` });
  const screen = add(new THREE.PlaneGeometry(TV_W, TV_H), pic, 0, 0, 0, false);
  const B = .009; box(TV_W + 2 * B + .008, TV_H + 2 * B + .008, .022, black, 0, 0, -.0135, .005);
  add(new THREE.PlaneGeometry(TV_W + 2 * B - .002, TV_H + 2 * B - .002), phys('#020203', { roughness: .15, clearcoat: 1 }), 0, 0, -.0018, false);
  { const s = new THREE.Shape(), W = TV_W / 2 + B + .004, H = TV_H / 2 + B + .004, t = .0035; s.moveTo(-W, -H); s.lineTo(W, -H); s.lineTo(W, H); s.lineTo(-W, H); s.closePath(); const o = new THREE.Path(); o.moveTo(-W + t, -H + t); o.lineTo(-W + t, H - t); o.lineTo(W - t, H - t); o.lineTo(W - t, -H + t); o.closePath(); s.holes.push(o);
    add(new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: false }), phys('#3a3c40', { metalness: 1, roughness: .32 }), 0, 0, -.017); }
  box(TV_W * .72, TV_H * .5, .04, matte, 0, -TV_H * .16, -.043, .015);
  const top = -TV_H / 2 - .085;
  box(.1, .16, .03, black, 0, -TV_H / 2 - .02, -.045, .008); box(.62, .012, .25, black, 0, top + .007, -.02, .005);
  box(.012, .002, .001, phys('#f33', { emissive: '#ff2010', emissiveIntensity: 2 }), 0, -TV_H / 2 - B * .5, -.0005, .0004);
  // soundbar in woven cloth
  box(.98, .062, .085, phys('#17181a', { bumpMap: rh, bumpScale: 1, roughness: .95 }), 0, top + .033, .135, .022);

  // --- console: oak carcass, fluted sliding doors, open centre bay, brass legs
  const CW = 2.15, CH = .4, cy = top - CH / 2;
  box(CW, .032, .44, oak, 0, top - .016, -.06, .008); box(CW, .026, .43, oak, 0, top - CH, -.06, .006);
  for (const s of [-1, 1]) { box(.028, CH - .02, .43, oak, s * (CW / 2 - .014), cy, -.06); box(.022, CH - .04, .4, oak, s * .36, cy, -.07); }
  box(CW - .04, CH - .02, .012, walnut, 0, cy, -.26); box(.7, .016, .38, oak, 0, cy - .02, -.07);
  { const g = new THREE.CylinderGeometry(.0115, .0115, CH - .062, 10), per = 29, m = new THREE.InstancedMesh(g, oak, per * 2), M = new THREE.Matrix4(); let i = 0;
    for (const s of [-1, 1]) for (let k = 0; k < per; k++) { M.setPosition(s * (.385 + k * .0229), cy - .003, .135); m.setMatrixAt(i++, M); } m.castShadow = m.receiveShadow = true; scene.add(m);
    for (const s of [-1, 1]) { box(.67, CH - .062, .014, oak, s * .705, cy - .003, .122, .002); box(.01, .12, .014, brass, s * .42, cy, .152, .004); } }
  const legH = top - CH - .013 - FL;
  for (const x of [-.92, .92]) for (const z of [-.2, .08]) { add(new THREE.CylinderGeometry(.013, .008, legH, 16), brass, x, FL + legH / 2, z); }
  // things in the open bay and on top
  box(.32, .05, .22, black, -.12, cy + .013, .0, .01); box(.26, .036, .19, matte, .16, cy - .165 + .0, .0, .008);
  let bx = -.31; for (let i = 0; i < 9; i++) { const w = .018 + rnd() * .02, h = .12 + rnd() * .035; box(w, h, .13, phys(['#8a3d2c', '#c9b48b', '#31484a', '#d8cfc0', '#4c5a3c', '#23262b'][i % 6], { roughness: .8 }), bx + w / 2, top - CH + .015 + h / 2, .03, .002); bx += w + .002; }
  add(new THREE.LatheGeometry([[0, 0], [.05, 0], [.085, .05], [.09, .11], [.06, .18], [.026, .22], [.03, .25], [.022, .25], [.02, .21], [0, .2]].map(p => new THREE.Vector2(...p)), 48), phys('#56706b', { roughness: .22, clearcoat: 1, clearcoatRoughness: .08 }), .93, top, -.04);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(.93, top + .22, -.04), new THREE.Vector3(.93 + Math.cos(a) * .03, top + .42, -.04), new THREE.Vector3(.93 + Math.cos(a) * .13, top + .5 + rnd() * .1, -.04 + Math.sin(a) * .08));
    add(new THREE.TubeGeometry(c, 12, .0018, 5), phys('#8f7447')); const e = c.getPoint(1); const h = add(new THREE.SphereGeometry(.014, 10, 8), phys('#c9ab74', { roughness: 1 }), e.x, e.y, e.z); h.scale.set(.8, 2.6, .8); h.rotation.z = -Math.cos(a) * .4; }
  box(.24, .022, .17, phys('#c7bba6', { roughness: .8 }), -.93, top + .011, -.02, .003).rotation.y = .12; box(.2, .02, .15, phys('#37504f', { roughness: .8 }), -.93, top + .032, -.02, .003).rotation.y = -.08;
  add(new THREE.LatheGeometry([[0, 0], [.036, 0], [.04, .01], [.04, .075], [.036, .075], [.036, .05], [0, .05]].map(p => new THREE.Vector2(...p)), 40), phys('#e6dfd2', { roughness: .4, clearcoat: .6 }), -.93, top + .042, -.02);
  const flame = add(new THREE.SphereGeometry(.007, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.9, .9) }), -.93, top + .115, -.02, false); flame.scale.y = 2.1;

  // rug
  box(2.9, .016, 1.75, phys('#fff', { map: rm, bumpMap: rh, bumpScale: 2, roughness: 1 }), 0, FL + .009, 1.35, .007);

  // --- floor lamp on the left
  const lx = -1.62, lz = .02; add(new THREE.CylinderGeometry(.14, .145, .022, 48), brass, lx, FL + .011, lz); add(new THREE.CylinderGeometry(.009, .009, 1.42, 14), brass, lx, FL + .73, lz);
  const shadeTex = pair(256, (g, h, s) => { const k = g.createLinearGradient(0, 0, 0, s); k.addColorStop(0, '#d98f4c'); k.addColorStop(.5, '#ffe0ae'); k.addColorStop(1, '#eba963'); g.fillStyle = k; g.fillRect(0, 0, s, s); g.globalAlpha = .1; g.fillStyle = '#5a2c0c'; for (let x = 0; x < s; x += 4) g.fillRect(x, 0, 1.5, s); for (let y = 0; y < s; y += 5) g.fillRect(0, y, s, 1); }, [4, 1])[0];
  add(new THREE.CylinderGeometry(.15, .205, .29, 64, 1, true), new THREE.MeshStandardMaterial({ map: shadeTex, emissiveMap: shadeTex, emissive: '#fff', emissiveIntensity: 1.25, side: THREE.DoubleSide, roughness: 1 }), lx, FL + 1.5, lz, false);

  // --- plant on the right: arching leaves with a folded midrib
  const px = 1.62, pz = .06; add(new THREE.LatheGeometry([[0, 0], [.12, 0], [.165, .06], [.18, .3], [.17, .33], [.158, .33], [.16, .28], [0, .28]].map(p => new THREE.Vector2(...p)), 56), phys('#cfc6b8', { roughness: .5, bumpMap: ph, bumpScale: .5 }), px, FL + .13, pz);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .6; add(new THREE.CylinderGeometry(.011, .008, .3, 10), oak, px + Math.cos(a) * .15, FL + .15, pz + Math.sin(a) * .15); }
  add(new THREE.CircleGeometry(.158, 32).rotateX(-Math.PI / 2), phys('#1b120c', { roughness: 1 }), px, FL + .42, pz);
  const leafMat = phys('#3f6a3a', { roughness: .42, clearcoat: .35, clearcoatRoughness: .4, side: THREE.DoubleSide, vertexColors: true });
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4 + rnd() * .5, up = .5 + rnd() * .75, out = .2 + rnd() * .34, L = .3 + rnd() * .16, W = L * .27, base = new THREE.Vector3(px, FL + .42, pz), tip = new THREE.Vector3(px + Math.cos(a) * out, FL + .5 + up, Math.max(pz + Math.sin(a) * out, WALLZ + .16));
    const c = new THREE.QuadraticBezierCurve3(base, new THREE.Vector3((base.x * 2 + tip.x) / 3, tip.y - .05, (base.z * 2 + tip.z) / 3), tip); add(new THREE.TubeGeometry(c, 14, .004, 6), phys('#46603a'));
    const P = [], C = [], I = [], n = 16, k = 6, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-dir.z, 0, dir.x);
    for (let u = 0; u <= n; u++) for (let v = -k; v <= k; v++) { const t = u / n, w = Math.pow(Math.sin(Math.PI * Math.pow(t, .75)), .8) * W * v / k, q = tip.clone().addScaledVector(dir, L * t * .9).addScaledVector(side, w); q.y += .09 * Math.sin(t * 2.2) - t * t * L * .75 + Math.abs(w) * .45; q.z = Math.max(q.z, WALLZ + .07); P.push(q.x, q.y, q.z);
      const s = .55 + .45 * Math.abs(v / k) + (v === 0 ? .7 : 0) + ((u * 2 + Math.abs(v)) % 4 === 0 ? .12 : 0); C.push(s, s, s * .9); if (u < n && v < k) { const r = 2 * k + 1, j = u * r + v + k; I.push(j, j + 1, j + r, j + 1, j + r + 1, j + r); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); add(g, leafMat);
  }

  // --- light: warm lamp, cool evening from a window on the right, and the TV itself
  const lamp = new THREE.PointLight('#ffb36b', 3.4, 7, 1.9); lamp.position.set(lx, FL + 1.5, lz + .02); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.radius = 5; lamp.shadow.bias = -.002; lamp.shadow.normalBias = .02; scene.add(lamp);
  const key = new THREE.SpotLight('#ffd2a2', 16, 9, .62, .9, 1.7); key.position.set(-1.2, 1.9, 2.9); key.target.position.set(.1, -.45, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.bias = -.0004; key.shadow.normalBias = .012; scene.add(key, key.target);
  const eve = new THREE.DirectionalLight('#7f9fc8', .5); eve.position.set(3, 1.6, 2.4); scene.add(eve);
  const candle = new THREE.PointLight('#ff9a4a', .06, 1.2); candle.position.set(-.93, top + .16, .02); scene.add(candle);
  const tv = new THREE.RectAreaLight('#fff', 2.2, TV_W, TV_H); tv.position.set(0, 0, .01); tv.lookAt(0, 0, 5); scene.add(tv);
  const back = [-.45, .45].map(x => { const l = new THREE.PointLight('#fff', .22, 1.6, 1.6); l.position.set(x, .1, -.14); scene.add(l); return l; });

  // Planar reflection, laid over the boards and blurred: a satin floor
  const base = Reflector.ReflectorShader, floor = new Reflector(new THREE.PlaneGeometry(9, 8), { textureWidth: 512, textureHeight: 512, clipBias: .002, multisample: 4, shader: { name: 'SatinFloor',
    uniforms: { ...base.uniforms, uBoards: { value: null } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 m; varying vec3 p; varying vec2 b; void main(){ m=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); p=w.xyz; b=uv*3.2; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D tDiffuse,uBoards; varying vec4 m; varying vec3 p; varying vec2 b;
      void main(){ vec3 g=texture2D(uBoards,b).rgb; vec2 uv=m.xy/m.w+(g.rg-.2)*.012; float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5; vec3 s=vec3(0.); float w=0.;
        for(int i=0;i<12;i++){ float t=(float(i)+.5+j)/12.*2.-1., k=exp(-t*t*2.); s+=min(texture2D(tDiffuse,uv+vec2(t*.35*fract(float(i)*.618),t)*.030).rgb,vec3(2.))*k; w+=k; }
        vec3 v=normalize(cameraPosition-p); float F=.05+.8*pow(1.-v.y,4.);
        gl_FragColor=vec4(s/w*F*(.55+g.r*1.6)*step(.05,g.r),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` } });
  floor.material.transparent = true; floor.material.depthWrite = false; floor.material.blending = THREE.AdditiveBlending; floor.material.uniforms.uBoards.value = fm;
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FL + .002, 3.6); scene.add(floor);
  const reflect = floor.onBeforeRender; floor.onBeforeRender = (...a) => { pic.uniforms.uRaw.value = 1; pic.uniformsNeedUpdate = true; reflect(...a); pic.uniforms.uRaw.value = 0; pic.uniformsNeedUpdate = true; };

  return {
    scene, screen,
    resize(w, h) { floor.getRenderTarget().setSize(Math.ceil(w * .45), Math.ceil(h * .45)); },
    glow(c) { tv.color.copy(c); back.forEach(l => l.color.copy(c)); },
    render(cam) { renderer.render(scene, cam); },
  };
}
