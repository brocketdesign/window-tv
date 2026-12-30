// A late-seventies sedan, lofted from smooth cross-sections. Metres; tail at +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function loft(stations, ring) { // ring(station) gives half a cross-section, bottom middle to top middle
  const P = [], I = [], U = []; let w = 0;
  stations.forEach((s, j) => { const h = new THREE.CatmullRomCurve3(ring(s).map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'catmullrom', .35).getPoints(44), full = [...h.map(p => [p.x, p.y]), ...h.slice(0, -1).reverse().map(p => [-p.x, p.y])]; w = full.length;
    full.forEach(([x, y], k) => { P.push(x, y, s.z); U.push(k / w, j); if (j && k < w - 1) { const q = j * w + k; I.push(q - w, q, q - w + 1, q - w + 1, q, q + 1); } }); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
export const WHEELS = [1.42, -1.42];
export function carParts() {
  const body = [], top = z => .905 + .05 * ss(2.4, 1.3, z) - .05 * ss(-1.0, -2.3, z), bot = z => .27 + .12 * ss(1.7, 2.35, Math.abs(z)), wide = z => .875 - .035 * ss(1.5, 2.3, Math.abs(z));
  for (const k of [0, .35, .7, .9]) body.push({ z: 2.385, k }); // flat tail panel, rounded into the sides
  for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; body.push({ z: 2.385 - .075 * (1 - Math.cos(a)), k: 1, r: .075 * (1 - Math.sin(a)) }); }
  for (let i = 1; i < 60; i++) body.push({ z: 2.31 - i / 60 * 4.62, k: 1, r: 0 }); for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; body.push({ z: -2.31 - .09 * Math.sin(a), k: 1, r: .09 * (1 - Math.cos(a)) }); } for (const k of [.7, 0]) body.push({ z: -2.4, k });
  const shell = loft(body, ({ z, k, r = .075 }) => { const W = wide(z) - r, t = top(z) - r, b = bot(z) + r, m = (t + b) / 2;
    return [[0, b], [.55 * W, b], [.90 * W, b + .015], [.975 * W, b + .09], [.995 * W, b + .2], [W, t - .24], [W + .006, t - .20], [.985 * W, t - .165], [.965 * W, t - .06], [.93 * W, t - .015], [.86 * W, t + .002], [.5 * W, t + .014], [0, t + .02]].map(([x, y]) => [x * k, m + (y - m) * k]); });
  const cab = [], H = z => z > .82 ? 1.40 - .47 * Math.pow((z - .82) / .78, 1.25) : z < -.32 ? 1.40 - .47 * Math.pow((-.32 - z) / .86, 1.2) : 1.40 + .018 * Math.sin((z + .32) / 1.14 * Math.PI);
  for (let i = 0; i <= 54; i++) cab.push({ z: 1.6 - i / 54 * 2.78 });
  const cabin = loft(cab, ({ z }) => { const h = H(z), b = .90, t = Math.max(.02, h - b), f = Math.min(1, t / .5), s = v => .795 - .195 * v * t / .5; return [[0, b - .02], [.5, b - .02], [.80, b - .01], [s(.15), b + t * .15], [s(.5), b + t * .5], [s(.82), b + t * .82], [s(.93) - .012, b + t * .93], [s(1) - .07, b + t * .985], [.34 + .05 * f, h + .006], [0, h + .012]]; });
  const rb = (w, h, d, r, x, y, z, ry = 0) => new RoundedBoxGeometry(w, h, d, 5, r).rotateY(ry).translate(x, y, z), lathe = (p, x, y, z, s) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 48).rotateZ(-s * Math.PI / 2).translate(x, y, z);
  const chrome = [rb(1.72, .125, .13, .05, 0, .475, 2.44)], rubber = [rb(1.6, .035, .02, .008, 0, .48, 2.508)], lamp = [], white = [], dark = [];
  for (const s of [-1, 1]) {
    chrome.push(rb(.16, .12, .34, .05, s * .84, .475, 2.29), rb(.055, .2, .06, .02, s * .42, .48, 2.505), rb(.60, .185, .03, .014, s * .535, .725, 2.386)); lamp.push(rb(.40, .135, .035, .012, s * .61, .725, 2.402)); white.push(rb(.125, .135, .035, .012, s * .325, .725, 2.402));
    chrome.push(rb(.02, .022, 3.5, .008, s * .878, .60, 0), rb(.1, .085, .13, .035, s * .93, 1.0, -.72), rb(.02, .025, .15, .009, s * .872, .815, .62), rb(.02, .025, .15, .009, s * .872, .815, -.42)); dark.push(new THREE.PlaneGeometry(.085, .068).translate(s * .93, 1.0, -.654));
    for (const z of WHEELS) { const o = s * .70; rubber.push(lathe([[.19, -.1], [.27, -.105], [.315, -.09], [.332, -.065], [.335, 0], [.332, .065], [.315, .09], [.27, .105], [.235, .1], [.215, .075]], o, .335, z, s));
      chrome.push(lathe([[.225, .06], [.222, .085], [.205, .09], [.19, .06], [.13, .045], [.10, .075], [.075, .10], [.03, .112], [0, .114]], o, .335, z, s)); dark.push(new THREE.CylinderGeometry(.40, .40, .32, 28, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(s * .66, .335, z), new THREE.CircleGeometry(.4, 28, 0, Math.PI).rotateY(Math.PI / 2).translate(s * .5, .335, z)); }
  }
  chrome.push(new THREE.CylinderGeometry(.026, .026, .16, 18, 1, true).rotateX(Math.PI / 2).translate(-.5, .30, 2.40), rb(.5, .02, .03, .008, 0, .845, 2.39), new THREE.CylinderGeometry(.0025, .004, .85, 6).rotateX(.3).translate(.72, 1.33, -1.0));
  const m = a => mergeGeometries(a.map(g => g.index ? g.toNonIndexed() : g));
  return { shell, cabin, chrome: m(chrome), rubber: m(rubber), lamp: m(lamp), white: m(white), dark: m(dark) };
}
