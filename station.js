// Space Station: the view from a window in orbit while the Earth turns below.
// Units are metres; the glass is z = 0 and the station hardware sits at z < 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildEarth, sunAt, sunlightAt, UP } from './earth.js';
import { shared } from './shared.js';
import { DepthMap, castSun, skyOnMesh, paintTexture, BUMP } from './light.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), vec = v => `vec3(${v.toArray().map(n => n.toFixed(5))})`;
// What each surface is made of
const CLOTH = 0, FOIL = 1, METAL = 2, CELLS = 3, LAMP = 4, BLACK = 5, PAINT = 6, SHELL = 7;
const WHITE = '#dcdcd6', GREY = '#8d9196', DARK = '#33363b', GOLD = '#d79a3c';

// ---- geometry helpers -------------------------------------------------------
function made(g, mat, color) {
  g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('mat', new THREE.BufferAttribute(new Float32Array(n).fill(mat), 1)); return g;
}
const basis = (o, x, y, z) => new THREE.Matrix4().makeBasis(x, y, z).setPosition(o);
const along = (a, b) => { const y = b.clone().sub(a).normalize(), x = Math.abs(y.y) > .9 ? V(1, 0, 0) : V(0, 1, 0).cross(y).normalize(); if (Math.abs(y.y) > .9) x.addScaledVector(y, -x.dot(y)).normalize(); return basis(a, x, y, x.clone().cross(y)); };
// Turned shape from a to b; profile is [radius, height] pairs in metres. UVs are in metres too.
function lathe(a, b, prof, mat, color, seg = 40) {
  const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), seg), uv = g.attributes.uv, p = g.attributes.position, R = Math.max(...prof.map(q => q[0]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * R, p.getY(i));
  return made(g.applyMatrix4(along(a, b)), mat, color);
}
const rod = (a, b, r, mat, color, seg = 7) => lathe(a, b, [[r, 0], [r, a.distanceTo(b)]], mat, color, seg);
const drum = (a, b, r, mat, color, seg = 32, bev = .03) => { const L = a.distanceTo(b); return lathe(a, b, [[0, 0], [r - bev, 0], [r, bev], [r, L - bev], [r - bev, L], [0, L]], mat, color, seg); };
const wire = (pts, r, mat, color, seg = 40) => made(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 7), mat, color);
const box = (m, x, y, z, w, h, d, mat, color, r = .02) => made(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).translate(x, y, z).applyMatrix4(m), mat, color);
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// A handrail: a bar on short posts.
const rail = (out, a, b, up, h = .09) => { const A = a.clone().addScaledVector(up, h), B = b.clone().addScaledVector(up, h); out.push(rod(A, B, .016, PAINT, '#d8b13a'), rod(a, A, .014, METAL, GREY, 6), rod(b, B, .014, METAL, GREY, 6)); };

// A pressurised module: shield panels, end cones, rings, rails, boxes and lit portholes.
function moduleParts(out, a, b, R, r, ports = []) {
  const M = along(a, b), L = a.distanceTo(b), on = (ang, y, rr = R) => V(Math.cos(ang) * rr, y, Math.sin(ang) * rr).applyMatrix4(M), dir = ang => V(Math.cos(ang), 0, Math.sin(ang)).transformDirection(M);
  const c = R * .45, prof = [[R * .5, -.02], [R * .56, 0], [R * .62, .04]]; for (let i = 0; i <= 6; i++) prof.push([R * .64 + (R * .36 - .05) * Math.sin(i / 6 * 1.5708), .06 + c * (1 - Math.cos(i / 6 * 1.5708))]);
  const body = [[R - .05, c + .08], [R, c + .13]]; for (let i = 1; i < 14; i++) body.push([R, c + .13 + (L - 2 * c - .26) * i / 14]); body.push([R, L - c - .13], [R - .05, L - c - .08]);
  out.push(lathe(a, b, prof, FOIL, '#c9ccd0', 48), lathe(a, b, body, SHELL, WHITE, 72), lathe(a, b, prof.map(([q, y]) => [q, L - y]).reverse(), FOIL, '#c9ccd0', 48));
  for (const y of [c + .06, L - c - .06]) out.push(made(new THREE.TorusGeometry(R - .01, .05, 8, 64).rotateX(Math.PI / 2).translate(0, y, 0).applyMatrix4(M), METAL, '#a9adb2'));
  for (let i = 0; i < 26; i++) { const ang = i * 2.399 + r() * .5, y = c + .5 + r() * (L - 2 * c - 1.6), d = dir(ang); if (i % 3) rail(out, on(ang, y), on(ang, y + .7 + r() * .7), d);
    else { const t = V(-Math.sin(ang), 0, Math.cos(ang)).transformDirection(M), Y = V(0, 1, 0).transformDirection(M), m = basis(on(ang, y, R - .02), t, Y, t.clone().cross(Y)), w = .25 + r() * .35, h = .3 + r() * .5, s = t.clone().cross(Y).dot(d) > 0 ? 1 : -1;
      out.push(box(m, 0, 0, s * .09, w, h, .2, r() < .4 ? FOIL : CLOTH, r() < .3 ? GOLD : WHITE)); if (r() < .6) out.push(wire([V(0, h / 2, s * .08), V(.02, h / 2 + .2, s * .1), V(.12, h / 2 + .45, s * .05), V(.16, h / 2 + .8, s * .03)].map(p => p.applyMatrix4(m)), .018, PAINT, '#b9bcc0', 14)); } }
  for (const [ang, y] of ports) { const p = on(ang, y, R - .03), d = dir(ang), q = p.clone().addScaledVector(d, .3);
    out.push(lathe(p, q, [[.36, 0], [.36, .07], [.33, .11], [.26, .11], [.235, .06]], METAL, '#b8bcc2', 36), lathe(p, q, [[.24, .055], [0, .055]], LAMP, '#ffb469', 28)); for (let i = 0; i < 12; i++) { const e = i / 12 * 6.283, t = V(-Math.sin(ang), 0, Math.cos(ang)).transformDirection(M), Y = V(0, 1, 0).transformDirection(M), o = p.clone().addScaledVector(t, Math.cos(e) * .30).addScaledVector(Y, Math.sin(e) * .30); out.push(drum(o.clone().addScaledVector(d, .1), o.clone().addScaledVector(d, .125), .016, METAL, DARK, 6, .004)); } }
  return { M, on, dir };
}

// Lattice girder with equipment inside.
function truss(out, a, b, S, bay, r) {
  const L = a.distanceTo(b), n = Math.round(L / bay), M = along(a, b), P = (i, k) => V((k & 1 ? .5 : -.5) * S, L * i / n, (k & 2 ? .5 : -.5) * S).applyMatrix4(M), ring = [0, 1, 3, 2];
  for (const k of ring) out.push(rod(P(0, k), P(n, k), .055, METAL, '#c4c8cd', 8));
  for (let i = 0; i <= n; i++) for (let j = 0; j < 4; j++) { const p = ring[j], q = ring[(j + 1) % 4]; out.push(rod(P(i, p), P(i, q), .038, METAL, '#b4b8be', 6)); if (i < n) out.push(rod(P(i, i + j & 1 ? p : q), P(i + 1, i + j & 1 ? q : p), .026, METAL, '#9ea3a9', 6)); out.push(box(basis(P(i, p), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)), 0, 0, 0, .15, .15, .15, METAL, '#d2d5d9')); }
  for (let i = 0; i < n; i++) { if (r() < .25) continue; const w = S * (.45 + r() * .35), h = L / n * (.5 + r() * .35); out.push(box(M, (r() - .5) * .3, L * (i + .5) / n, (r() - .5) * .3, w, h, w, r() < .35 ? FOIL : CLOTH, r() < .3 ? GOLD : WHITE, .05)); }
  for (const s of [-.25, .1]) out.push(wire([...Array(n * 2 + 1)].map((_, i) => V(S * .5 + .04 + (i & 1) * .03, L * i / n / 2, s * S).applyMatrix4(M)), .03, PAINT, '#c9c6bb', n * 8));
}

// A solar wing: two folded blankets either side of a lattice mast. Front faces along "face".
function wing(out, a, b, face, W, gap = .45) {
  const L = a.distanceTo(b), y = b.clone().sub(a).normalize(), z = face.clone().addScaledVector(y, -face.dot(y)).normalize(), x = y.clone().cross(z), m = basis(a, x, y, z), folds = Math.round(L / .42);
  for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(W, L, 6, folds * 2), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const row = Math.round((p.getY(i) / L + .5) * folds * 2), u = p.getX(i); uv.setXY(i, u + W / 2, p.getY(i) + L / 2); p.setXYZ(i, u + s * (gap / 2 + W / 2), p.getY(i) + L / 2, (row & 1 ? .028 : 0) + .05 * Math.sin((p.getY(i) / L + .5) * 3.14)); }
    const f = g.toNonIndexed(); f.computeVertexNormals(); out.push(made(f.applyMatrix4(m), CELLS, '#ffffff'));
    for (const e of [0, L]) out.push(box(m, s * (gap / 2 + W / 2), e, 0, W + .08, .16, .2, METAL, '#c9ccd0'));
    for (const e of [0, 1]) out.push(rod(V(s * (gap / 2 + e * W), 0, .03).applyMatrix4(m), V(s * (gap / 2 + e * W), L, .03).applyMatrix4(m), .008, METAL, '#c9ccd0', 5)); }
  const n = Math.round(L / .5), q = (i, k) => V(Math.cos(k * 2.0944) * .15, L * i / n, Math.sin(k * 2.0944) * .15 - .05).applyMatrix4(m);
  for (let k = 0; k < 3; k++) { out.push(rod(q(0, k), q(n, k), .017, METAL, '#cfd2d6', 6)); for (let i = 0; i < n; i++) out.push(rod(q(i, k), q(i, (k + 1) % 3), .009, METAL, '#b9bdc2', 4), rod(q(i, k), q(i + 1, (k + 1) % 3), .007, METAL, '#b9bdc2', 4)); }
  out.push(drum(V(0, -.35, -.05).applyMatrix4(m), V(0, .35, -.05).applyMatrix4(m), .26, CLOTH, WHITE), box(m, 0, L + .06, -.05, .5, .2, .4, CLOTH, WHITE));
}

// Robot arm: slim booms, fat joints, a gripper.
function arm(out, P) {
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], d = b.clone().sub(a).normalize(), L = a.distanceTo(b), big = L > 1.6, R = big ? .175 : .13;
    out.push(lathe(a, b, [[R + .05, .16], [R + .05, .34], [R, .4], [R, L - .4], [R + .05, L - .34], [R + .05, L - .16]], CLOTH, '#e4e4de', 28));
    if (big) { for (const k of [.3, .5, .7]) out.push(lathe(a, b, [[R + .012, L * k - .035], [R + .018, L * k], [R + .012, L * k + .035]], METAL, '#9ba0a6', 28)); const s = d.clone().cross(V(0, 0, 1)).normalize(); rail(out, a.clone().addScaledVector(d, L * .36).addScaledVector(s, R), a.clone().addScaledVector(d, L * .46).addScaledVector(s, R), s, .07);
      out.push(wire([.38, .8, 1.2, L / 2, L - .8, L - .38].map((t, i) => a.clone().addScaledVector(d, t).addScaledVector(s, -R - .03 - (i & 1) * .012)), .022, PAINT, '#54585e', 30)); } }
  P.forEach((p, i) => { const ax = i & 1 ? V(.25, .1, 1).normalize() : V(1, .15, .2).normalize(), h = .27; out.push(drum(p.clone().addScaledVector(ax, -h), p.clone().addScaledVector(ax, h), .235, CLOTH, '#e9e9e4', 32, .05)); for (const s of [-1, 1]) out.push(drum(p.clone().addScaledVector(ax, s * h), p.clone().addScaledVector(ax, s * (h + .05)), .15, METAL, '#7d828a', 24, .015)); });
  const e = P.at(-1), d = e.clone().sub(P.at(-2)).normalize(), t = k => e.clone().addScaledVector(d, k);
  out.push(lathe(t(.2), t(1), [[.17, 0], [.2, .06], [.2, .38], [.23, .42], [.23, .5], [.18, .5], [.16, .34]], METAL, '#c3c7cc', 32), lathe(t(.2), t(1), [[.16, .36], [0, .36]], BLACK, '#0c0d0f', 24));
}

// A visiting crew capsule with its trunk.
function capsule(out, a, d, s, r) {
  const q = k => a.clone().addScaledVector(d, k * s), L = p => p.map(([x, y]) => [x * s, y * s]), end = q(5);
  out.push(lathe(a, end, L([[.62, 0], [.66, .05], [.66, .26], [.72, .3], [.74, .42]]), METAL, '#aab0b6', 48));
  out.push(lathe(a, end, L([[.74, .42], [.98, .74], [1.22, 1.14], [1.46, 1.62], [1.68, 2.12], [1.76, 2.38], [1.77, 2.5], [1.7, 2.62]]), PAINT, '#f0f0ec', 64));
  out.push(lathe(a, end, L([[1.7, 2.62], [1.74, 2.66], [1.74, 2.9], [1.76, 4.9], [1.7, 4.95], [1.62, 4.9], [1.6, 3]]), PAINT, '#d5d7d8', 64));
  const M = along(a, end), P = (ang, rr, y) => V(Math.cos(ang) * rr * s, y * s, Math.sin(ang) * rr * s).applyMatrix4(M);
  for (let k = 0; k < 4; k++) { const ang = .5 + k * 1.5708, u = V(Math.cos(ang), .42, Math.sin(ang)).transformDirection(M), p = P(ang, 1.18, 1.18);                   // windows
    out.push(drum(p.clone().addScaledVector(u, -.03), p.clone().addScaledVector(u, .035), .25 * s, METAL, '#23262b', 28, .02), drum(p.clone().addScaledVector(u, .03), p.clone().addScaledVector(u, .045), .20 * s, k & 1 ? BLACK : LAMP, k & 1 ? '#0b1018' : '#8fc4ff', 28, .004));
    const f = ang + .785, m = new THREE.Matrix4().multiplyMatrices(M, new THREE.Matrix4().makeRotationY(-f)); out.push(box(m, 1.62 * s, 1.95 * s, 0, .34 * s, .95 * s, .62 * s, PAINT, '#e8e8e4', .1 * s)); for (const z of [-.14, .14]) out.push(drum(V(1.80 * s, 2.0 * s, z * s).applyMatrix4(m), V(1.83 * s, 1.9 * s, z * s).applyMatrix4(m), .085 * s, BLACK, '#15171a', 20));
    out.push(box(m, 1.98 * s, 4.1 * s, 0, .46 * s, 1.3 * s, .045 * s, PAINT, '#dfe1e2', .02)); }
  const n = 16; for (let i = 0; i < n; i++) { const a0 = 1.2 + i / n * 3.0, g = new THREE.PlaneGeometry(3.0 / n * 1.76 * s * .94, 1.7 * s), uv = g.attributes.uv; for (let j = 0; j < 4; j++) uv.setXY(j, uv.getX(j) * .56, uv.getY(j) * 1.68); out.push(made(g.translate(0, 0, 1.768 * s).applyMatrix4(new THREE.Matrix4().makeRotationY(a0)).translate(0, 0, 0).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 3.9 * s, 0)).applyMatrix4(M), CELLS, '#ffffff')); }
}

export function buildStation(renderer) {
  const scene = new THREE.Scene(), sun = V(0, 0, -1), sunC = new THREE.Color(), r = rng(2031), out = [];
  const map = new DepthMap(4096, [0, 1.5, -17], 25);
  const u = { uSun: { value: sun }, uSunC: { value: sunC }, uNight: { value: 1 }, uDrift: { value: 0 }, uDay: { value: 0 }, uHalf: { value: 2.75 }, uST: { value: map.rt.depthTexture }, uLT: { value: map.matrix },
    uWear: { value: paintTexture(renderer, 1024, `vec2 w=u+.03*vec2(fb(u*9.,vec2(9.)),fb(u*9.+4.,vec2(9.))); vec3 c=cell(w*14.,vec2(14.)), d=cell(u*37.+fb(u*8.,vec2(8.)),vec2(37.)); o=vec4(fb(u*6.,vec2(6.)),fb(u*70.,vec2(70.)),c.y*1.3+d.y*.5,c.z*.7+d.z*.3);`) } };

  // Main module runs away on the left; a node, a capsule and a second module sit at its far end.
  moduleParts(out, V(-5.35, -.75, -5.2), V(-5.0, -.6, -17.2), 2.05, r, [[3.42, 2.6], [3.42, 5.0], [3.42, 7.6], [3.42, 9.6]]);
  out.push(drum(V(-5.0, -.6, -17.1), V(-4.96, -.58, -18.2), 1.15, METAL, '#a9adb2', 48, .06));
  moduleParts(out, V(-4.96, -.58, -18.1), V(-4.8, -.5, -24.5), 2.05, r, [[3.6, 3.4]]);
  moduleParts(out, V(-6.9, -.9, -22), V(-15.5, -1.2, -23.5), 1.9, r);
  capsule(out, V(-2.75, -.62, -21.3), V(.97, -.16, .19).normalize(), .98, r);
  // Girder across the top, held up by struts
  truss(out, V(-17, 7.2, -25.5), V(14.5, 7.8, -26.5), 1.9, 1.75, r);
  for (const [x, z] of [[-5.9, -23.2], [-3.7, -23.2], [-5.9, -21], [-3.7, -21]]) out.push(rod(V(x, 1.2, z), V(x * 1.02, 6.4, -25), .06, METAL, '#b9bdc2', 10));
  // Solar wings
  wing(out, V(10.9, 7.0, -25.4), V(9.3, -10.5, -17.5), V(.42, .1, -1), 2.5);
  wing(out, V(11.0, 7.5, -28.2), V(13.6, 7.2, -50), V(-.45, .75, .5), 2.6);
  wing(out, V(-12.5, 7.2, -27.6), V(-15.5, 5.2, -50), V(.55, .80, .2), 2.6);
  // Radiators: white folded panels
  const rm = basis(V(1.2, 8.0, -27.2), V(1, 0, 0), V(0, .97, -.24), V(0, .24, .97)); for (let i = 0; i < 7; i++) out.push(box(rm, 0, 1.0 + i * 1.02, (i & 1) * .16, 3.2, 1.0, .05, PAINT, '#eceeee', .02));
  for (const x of [-1.0, 1.0]) out.push(rod(V(x, 0, .1).applyMatrix4(rm), V(x, 7.6, .1).applyMatrix4(rm), .04, METAL, GREY));
  // Arm reaching over from the main module
  arm(out, [V(-4.1, 1.15, -11.5), V(-3.95, 1.75, -11.4), V(-1.55, 4.35, -12.4), V(1.75, 3.35, -11.2), V(2.35, 2.85, -10.9), V(2.45, 2.3, -10.75)]);
  // Dishes, whips and lamps
  const dish = (p, d, R) => { const q = p.clone().add(d), P = []; for (let i = 0; i <= 10; i++) P.push([R * i / 10, .32 * R * (i / 10) ** 2]); out.push(lathe(p, q, P, PAINT, '#eeeeea', 48), lathe(p, q, P.map(([x, y]) => [x, y - .02]).reverse(), CLOTH, WHITE, 48)); const f = p.clone().addScaledVector(d, R * .75); for (let k = 0; k < 3; k++) { const e = along(p, q); out.push(rod(V(Math.cos(k * 2.09) * R * .9, .26 * R, Math.sin(k * 2.09) * R * .9).applyMatrix4(e), f, .012, METAL, GREY, 5)); } out.push(drum(f, f.clone().addScaledVector(d, .12), .07, METAL, DARK, 16), rod(p, p.clone().addScaledVector(d, -.7), .05, METAL, GREY)); };
  dish(V(5.4, 9.5, -25.2), V(.35, .55, .76).normalize(), .95); dish(V(-9.2, 9.0, -25), V(-.3, .7, .6).normalize(), .7);
  for (const [a, b] of [[V(-3.6, .8, -7), V(-3.0, 2.3, -7.1)], [V(-3.3, .5, -15), V(-2.4, 1.7, -15.1)], [V(8, 6.8, -25.6), V(8.2, 4.6, -25.4)]]) out.push(rod(a, b, .009, METAL, '#d8dade', 5), drum(a, a.clone().lerp(b, .06), .05, METAL, DARK, 14));
  const floods = [V(-3.55, 1.05, -8.6), V(-1.5, 6.6, -25), V(6.5, 6.75, -25.3)];
  for (const p of floods) out.push(box(basis(p, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)), 0, 0, 0, .26, .18, .2, METAL, DARK), box(basis(p, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)), 0, -.07, .08, .2, .06, .08, LAMP, '#fff1d8'));
  const nav = [[V(9.3, -10.7, -17.5), '#ff2a18'], [V(-6.2, 6.35, -24.6), '#25ff5a'], [V(5.0, 6.55, -25.4), '#ffffff']];
  for (const [p, c] of nav) out.push(made(new THREE.SphereGeometry(.07, 14, 10).translate(p.x, p.y, p.z), LAMP, c));

  const GLSL = `precision highp sampler2DShadow; uniform sampler2DShadow uST; uniform mat4 uLT; uniform vec3 uSun,uSunC; uniform float uNight,uDay,uTime; uniform sampler2D uWear,uFbm;
    varying vec3 vP,vN,vC; varying vec2 vUv; varying float vM,vA; const vec3 UP=${vec(UP)};
    ${BUMP}
    float sunAt(vec3 p, vec3 n){ vec3 q=(uLT*vec4(p+n*.02,1.)).xyz; float a=6.2832*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))), s=0.; vec2 e=vec2(cos(a),sin(a));
      for(int i=0;i<6;i++){ s+=texture(uST,vec3(q.xy+e*.00055*sqrt((float(i)+.4)/6.),q.z-.00035)); e=mat2(-.7374,-.6755,.6755,-.7374)*e; } return s/6.; }
    vec3 earthGlow(){ return mix(vec3(.0035,.006,.010),vec3(.40,.56,.80),uDay); }
    vec3 world(vec3 d){ float e=dot(d,UP); vec3 g=earthGlow()*(1.1+.9*(texture2D(uFbm,d.xz*.23+uTime*.0006).r-.45)*2.); g=mix(g*1.15,vec3(.002,.003,.005),smoothstep(-.70,-.62,e)); return g+vec3(.25,.5,1.)*uDay*.5*exp(-pow((e+.655)*28.,2.)); }   // what a mirror would show
    vec3 lamps(vec3 p, vec3 n){ vec3 s=vec3(0.),d; float q;
      ${floods.map((p, i) => `d=${vec(p.clone().add(V(0, -.05, .25)))}-p; q=dot(d,d); s+=vec3(1.,.86,.66)*${[2.6, 5, 5][i].toFixed(1)}*(max(dot(n,d)/sqrt(q),0.)*.9+.1)/(q+.5);`).join('\n      ')}
      d=vec3(-3.0,-.7,-8.4)-p; q=dot(d,d); s+=vec3(1.,.55,.24)*.35*max(dot(n,d)/sqrt(q),0.)/(q+.3);
      d=vec3(0.,1.4,1.2)-p; q=dot(d,d); s+=vec3(.75,.85,1.)*.9*max(dot(n,d)/sqrt(q),0.)/(q+1.);                                          // light from the cabin behind the glass
      s*=.12+.88*uNight;
      #ifdef FRAME
      s+=vec3(.42,.47,.52)*(.35+.65*max(n.z,0.))+vec3(1.,.72,.45)*.25*max(n.y,0.);
      #endif
      return s; }
    float ggx(float nh, float a){ float k=nh*nh*(a*a-1.)+1.; return a*a/(3.1416*k*k); }
    vec3 shade(vec3 a, vec3 n, vec3 v, float rough, float metal, float sh, float ao){
      vec3 f0=mix(vec3(.04),a,metal), h=normalize(v+uSun); float nl=max(dot(n,uSun),0.), nv=max(dot(n,v),.02), F=pow(1.-max(dot(h,v),0.),5.);
      vec3 S=uSunC*1.75*sh, c=a*(1.-metal)*(S*nl+earthGlow()*(.12+.88*pow(.5-.5*dot(n,UP),1.2))*1.9*ao+lamps(vP,n)*mix(.5,1.,ao));
      c+=S*nl*(f0+(1.-f0)*F)*min(ggx(max(dot(n,h),0.),rough*rough)*.25/max(nl*nv,.12)*max(nl,.05),14.);
      vec3 r=reflect(-v,n); r=normalize(mix(r,n,rough*.5)); float fr=pow(1.-nv,5.); c+=(f0+(max(vec3(1.-rough),f0)-f0)*fr)*(world(r)*ao+lamps(vP,n)*metal*.8); c*=mix(1.,.74,uDay); vec3 k=max(c-.62,0.); return min(c,.62)+k/(1.+k*1.5); }   // whites roll off softly instead of glowing`;
  const VERT = `attribute vec3 color; attribute float mat,ao; varying vec3 vP,vN,vC; varying vec2 vUv; varying float vM,vA; uniform float uHalf; void main(){ vec3 p=position;
    #ifdef FRAME
    p.x+=sign(p.x)*(uHalf-2.75);
    #endif
    vP=p; vN=normal; vC=color; vM=mat; vUv=uv; vA=ao; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
  const uniforms = { ...shared, ...u };
  const hull = new THREE.Mesh(mergeGeometries(out), new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, side: THREE.DoubleSide, fragmentShader: `${GLSL}
    void main(){ vec3 n=normalize(vN), v=normalize(cameraPosition-vP), a=vC, em=vec3(0.); float rough=.6, metal=0., m=floor(vM+.5), ao=vA*vA; bool front=gl_FrontFacing; vec3 face=front?n:-n;
      vec2 q=abs(n.y)>.6?vP.xz:abs(n.x)>.6?vP.zy:vP.xy; vec4 w=texture2D(uWear,q*.45), w2=texture2D(uWear,q*1.9);
      if(m==4.){ bool navl=max(vC.r,max(vC.g,vC.b))>.99&&min(vC.r,min(vC.g,vC.b))<.12; bool strobe=min(vC.r,min(vC.g,vC.b))>.99; float on=strobe?step(.94,fract(uTime*.55)):navl?.25+.75*step(.5,fract(uTime*.5)):1.; float rim=pow(max(dot(face,v),0.),.4);
        gl_FragColor=vec4(vC*(strobe?9.:navl?5.:1.75*rim*(.75+.4*w2.g))*on*(.45+.55*uNight)+world(reflect(-v,face))*.06,1.); return; }
      n=face; float sh=sunAt(vP,n);
      if(m==3.){                                                       // solar cells: dark blue glass in front, amber film behind
        vec2 c=vUv/vec2(.112,.105), f=abs(fract(c)-.5), px=fwidth(c); float far=smoothstep(.25,.9,max(px.x,px.y)), gap=max(smoothstep(.455-px.x,.475,f.x),smoothstep(.455-px.y,.475,f.y)); gap=max(gap,smoothstep(.80-px.x,.82,f.x+f.y)); gap=mix(gap,.13,far);
        vec2 b=vUv/vec2(.448,.42), bf=abs(fract(b)-.5), bp=fwidth(b); float seam=max(smoothstep(.488-bp.x,.497,bf.x),smoothstep(.480-bp.y,.495,bf.y))*(1.-smoothstep(.3,1.,max(bp.x,bp.y))); vec2 id=floor(c); float t=fract(sin(dot(id,vec2(12.9,78.2)))*43758.5);
        if(front){ vec3 cell=mix(vec3(.010,.017,.060),vec3(.022,.022,.085),t*(1.-far)+.5*far); float bus=smoothstep(.06+px.x*.7,.02,abs(f.x-.22))*(1.-far)*.3; a=mix(cell,vec3(.55,.42,.24),gap); a=mix(a,vec3(.5),bus); a=mix(a,vec3(.75),seam*.6); n=normalize(n+(t-.5)*.018*(1.-far)*vec3(1.,.6,.3)); vec3 col=shade(a,n,v,mix(.16,.5,gap),.35*(1.-gap),sh,mix(ao,1.,.4)); gl_FragColor=vec4(col,1.); return; }
        a=mix(vec3(.46,.23,.065),vec3(.60,.34,.11),.5*w.r+.5*t*(1.-far)); a=mix(a,vec3(.75,.55,.30),max(gap*.5,seam)); vec3 col=shade(a,n,v,.45,.25,sh,ao); float sb=sunAt(vP,-n);
        col+=uSunC*mix(2.6,1.5,uDay)*sb*max(dot(-n,uSun),0.)*mix(vec3(.20,.075,.012),vec3(.85,.50,.18),gap)*(.8+.4*w2.r); gl_FragColor=vec4(col,1.); return; }
      if(m==7.){                                                       // shield panels with seams, bolts and small differences in tone
        vec2 c=vUv/vec2(1.073,1.28); c.x+=.5*mod(floor(c.y),2.); vec2 id=floor(c), f=(abs(fract(c)-.5)-.5)*vec2(1.073,1.28), px=fwidth(vUv)*1.2; float e=min(-f.x,-f.y), k=fract(sin(dot(id,vec2(41.3,17.9)))*4375.5);
        float line=1.-smoothstep(.006,.012+max(px.x,px.y),e); vec2 bv=vec2(mod(vUv.x,.16)-.08,mod(vUv.y,.16)-.08); float edge=smoothstep(.075,.06,abs(e-.05)+.03), bolt=(1.-smoothstep(.008,.013+px.y,length(bv)))*step(abs(e-.055),.045);
        a*=.80+.22*k; a=mix(a,vec3(.60,.60,.57),step(.86,k)); a=mix(a,vec3(.40,.30,.15),step(.965,k)*.8); a*=.86+.26*w.r; a*=1.-.18*smoothstep(.5,.75,w.g)*w2.r; float h=smoothstep(0.,.03,e)*.012+w.r*.010+bolt*.004; n=bump(vP,n,h,1.); a*=1.-.72*line; a*=1.-.35*bolt; rough=.52+.2*w.g; }
      else if(m==0.){ float cr=w2.b; n=bump(vP,n,(w.r-.5)*.012+cr*.0022,1.); vec2 st=abs(fract(q/.42)-.5); a*=.82+.28*w.r; a*=1.-.35*smoothstep(.478,.492,max(st.x,st.y)); rough=.75; }
      else if(m==1.){ n=bump(vP,n,texture2D(uWear,q*.42).a*.030+w.b*.020+w2.r*.006,1.); a*=.75+.4*w2.r; rough=.24; metal=.92; }
      else if(m==2.){ n=bump(vP,n,w2.g*.0012,1.); a*=.72+.45*w.r; rough=.36+.2*w.g; metal=.85; }
      else if(m==5.){ rough=.12; }
      else { a*=.88+.18*w.r; n=bump(vP,n,w2.g*.0014,1.); rough=.42; }
      gl_FragColor=vec4(shade(a,n,v,rough,metal,sh,ao),1.); }` }));
  hull.frustumCulled = false; hull.renderOrder = -2; hull.userData.cast = true; scene.add(hull);

  // The window itself: rubber seal, painted reveal and bolts. It stretches to fit any screen shape.
  const ring = (inset, rad, z0, z1, mat, color) => { const rr = (x, y, q, C) => { const s = new C(), Y = 1.55; s.moveTo(-x + q, Y - y); s.lineTo(x - q, Y - y); s.absarc(x - q, Y - y + q, q, -Math.PI / 2, 0); s.lineTo(x, Y + y - q); s.absarc(x - q, Y + y - q, q, 0, Math.PI / 2); s.lineTo(-x + q, Y + y); s.absarc(-x + q, Y + y - q, q, Math.PI / 2, Math.PI); s.lineTo(-x, Y - y + q); s.absarc(-x + q, Y - y + q, q, Math.PI, Math.PI * 1.5); return s; };
    const s = rr(4.4, 3.2, .4, THREE.Shape); s.holes.push(rr(2.75 - inset, 1.55 - inset, rad, THREE.Path)); return made(new THREE.ExtrudeGeometry(s, { depth: z0 - z1 - .02, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, z1 + .01), mat, color); };
  const frame = [ring(.02, .26, -.004, -.05, BLACK, '#0d0f12'), ring(.065, .24, -.05, -.10, METAL, '#8f959c'), ring(.045, .25, -.10, -.34, PAINT, '#b9bcbd'), ring(.02, .3, -.34, -.40, METAL, '#6c7178')];
  for (let i = 0; i < 40; i++) { const t = i / 40 * 8.6, X = 2.708, Y = 1.508, w = 2 * X - .6, h = 2 * Y - .6, s = i < 13 ? [-w / 2 + w * i / 12, -Y] : i < 20 ? [X, -h / 2 + h * (i - 13) / 6] : i < 33 ? [w / 2 - w * (i - 20) / 12, Y] : [-X, h / 2 - h * (i - 33) / 6]; frame.push(drum(V(s[0], 1.55 + s[1], -.052), V(s[0], 1.55 + s[1], -.036), .010, METAL, '#d5d8dc', 6, .003)); }
  const fg = mergeGeometries(frame); fg.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(fg.attributes.position.count).fill(.8), 1));
  const fm = hull.material.clone(); fm.uniforms = uniforms; fm.defines = { FRAME: 1 }; const rim = new THREE.Mesh(fg, fm); rim.frustumCulled = false; rim.renderOrder = -3; scene.add(rim);

  // Cabin lights faintly mirrored in the glass
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uHalf; varying vec3 vP; void main(){ vP=vec3(position.x*uHalf*2.,position.y*3.1+1.55,-.012); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
    fragmentShader: `varying vec3 vP; uniform float uNight,uTime; uniform sampler2D uFbm; float pane(vec2 p, vec2 c, vec2 s){ vec2 d=abs(p-c)-s; return smoothstep(.05,-.03,max(d.x,d.y)); }
      void main(){ vec3 d=vP-cameraPosition; vec2 p=(cameraPosition+d/(-d.z)*(cameraPosition.z+9.)).xy; vec3 c=vec3(1.,.66,.36)*pane(p,vec2(-2.6,3.4),vec2(1.3,.05))*2.;
        gl_FragColor=vec4(c*.006*(.15+.85*uNight),1.); }` }));
  glass.frustumCulled = false; glass.renderOrder = 200; scene.add(glass);

  scene.add(buildEarth(renderer, u));
  skyOnMesh(renderer, scene, hull, [0, 1.5, -20], 33, { dirs: 56, size: 3072, soft: .25, bias: 1.4 });

  const world = { scene, sun, rays: .025, hold: null }, was = V(0, 0, 0);
  let start = 0, last = -1e9;
  world.update = (t, w = 5.5) => {
    if (t - last > 1.5 || t < last) start = t; last = t;              // every visit begins just before sunrise
    const s = world.hold ?? t - start; sunAt(s, sun); sunlightAt(sun, sunC); u.uHalf.value = w / 2;
    const m = sun.dot(UP), k = (a, b) => THREE.MathUtils.smoothstep(m, a, b);
    u.uNight.value = 1 - k(-.79, -.69); u.uDay.value = k(-.55, .65); u.uDrift.value = (.82 + s * .0017) % 1;
    if (sunC.r > .002 && was.distanceToSquared(sun) > 1e-7) { was.copy(sun); castSun(renderer, scene, sun, [map]); }   // shadows move with the sun
  };
  castSun(renderer, scene, V(.3, .4, -.8).normalize(), [map]);       // the map must exist before the first frame, and a visit starts at night
  world.update(0);
  return world;
}
