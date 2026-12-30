// A three-storey mountain temple, six sided. Every roof tile row, rafter, bracket and window bar is modelled.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MAT = { wood: 0, tile: 1, stone: 2, gold: 3, glow: 4, lantern: 5 };
export function buildTemple() {
  const parts = [], col = new THREE.Color(), m4 = new THREE.Matrix4();
  const put = (g, c, mat = 0) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new Float32Array(n).fill(mat); col.set(c); for (let i = 0; i < n; i++) col.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('mat', new THREE.BufferAttribute(k, 1)); if (!g.index) g.setIndex([...Array(n).keys()]); parts.push(g); return g; };
  const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg);
  const RED = '#8f1f14', DARK = '#4a1610', GREEN = '#1d5a4c', BLUE = '#1d3f74', GOLD = '#c8902e', TILE = '#2f5a55', STONE = '#a9a499';
  // side(i) gives helpers in the frame of one of the six sides: u along the wall, y up, o outward
  const side = i => { const b = i * Math.PI / 3, rot = new THREE.Matrix4().makeRotationY(b);
    return { b, box: (w, h, d, u, y, o, c, mat, tilt = 0, yaw = 0) => put(new THREE.BoxGeometry(w, h, d).applyMatrix4(m4.makeRotationX(tilt)).rotateY(yaw).translate(u, y, o).applyMatrix4(rot), c, mat),
      geo: (g, c, mat) => put(g.applyMatrix4(rot), c, mat) }; };

  function roof(rIn, R, y, H, lift, walls) {
    const ap = t => (rIn + (R - rIn) * t) * .866, hw = t => ap(t) * .57735, hgt = (u, t) => y + H * Math.pow(Math.max(0, 1 - t), 1.75) + lift * Math.pow(Math.abs(u), 3.2) * t * t * t, flare = (u, t) => 1 + .07 * Math.pow(Math.abs(u), 4) * t * t;
    const S = (q, t) => { const u = Math.max(-1, Math.min(1, q / hw(t))), f = flare(u, t); return [q * f, hgt(u, t), ap(t) * f]; };
    for (let i = 0; i < 6; i++) {
      const sd = side(i);
      for (const [dy, c, mat, t0] of [[0, '#22403d', MAT.tile, 0], [-.1, DARK, MAT.wood, Math.max(0, (walls - rIn) / (R - rIn) - .05)]]) { // tile bed, and boards below
        const P = [], U = [], I = [], A = 28, T = 16; for (let j = 0; j <= T; j++) for (let k = 0; k <= A; k++) { const t = t0 + (1 - t0) * j / T, p = S((k / A * 2 - 1) * hw(t), t); P.push(p[0], p[1] + dy, p[2]); U.push(k, j); if (k < A && j < T) { const q = j * (A + 1) + k; dy ? I.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1) : I.push(q, q + A + 1, q + 1, q + 1, q + A + 1, q + A + 2); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); sd.geo(g, c, mat); }
      const gap = .168, n = Math.floor(hw(1) * .97 / gap);
      for (let k = -n; k <= n; k++) { // rows of round cover tiles, each tile overlapping the next
        const q = k * gap, ts = Math.max(0, (Math.abs(q) / .57735 / .866 - rIn) / (R - rIn)); if (ts > .985) continue;
        const L = Math.hypot((R - rIn) * .866, H) * (1 - ts), N = Math.max(2, Math.round(L / .3)), P = [], U = [], I = [], K = 6; let row = 0;
        for (let j = 0; j < N; j++) for (const e of [0, 1]) { const t = ts + (1 - ts) * (j + e) / N, p = S(q, t), r = e ? .066 : .054;
          for (let a = 0; a <= K; a++) { const an = a / K * Math.PI; P.push(p[0] + Math.cos(an) * r, p[1] + Math.sin(an) * r * 1.15 + .004, p[2]); U.push(a / K, t * 9); if (a < K && row) { const w = K + 1, z = (row - 1) * w + a; I.push(z, z + w, z + 1, z + 1, z + w, z + w + 1); } } row++; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); sd.geo(g, TILE, MAT.tile);
        const e = S(q, 1); sd.geo(new THREE.CylinderGeometry(.072, .072, .03, 10).rotateX(Math.PI / 2).translate(e[0], e[1] + .015, e[2] + .015), GOLD, MAT.gold);       // round end caps
        if (k < n) { const d = S(q + gap / 2, 1); sd.geo(new THREE.ConeGeometry(.07, .1, 4).rotateX(Math.PI).scale(1, 1, .3).translate(d[0], d[1] - .045, d[2] + .005), TILE, MAT.tile); }
      }
      // rafters under the eave, tips painted
      const tw = Math.max(0, (walls * .97 - rIn) / (R - rIn)), rn = Math.floor(hw(1) * .93 / .2);
      for (let k = -rn; k <= rn; k++) { const q = k * .2, ts = Math.max(tw, (Math.abs(q) / .57735 / .866 - rIn) / (R - rIn) + .03); if (ts > .93) continue; const a = S(q, ts), b = S(q, .97), len = Math.hypot(b[2] - a[2], b[1] - a[1]), tilt = Math.atan2(a[1] - b[1], b[2] - a[2]);
        sd.box(.075, .085, len, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - .16, (a[2] + b[2]) / 2, '#6d2417', MAT.wood, tilt); sd.box(.08, .09, .03, b[0], b[1] - .165, b[2] + .01, GREEN, MAT.wood); }
      sd.box(hw(1) * 1.55, .06, .05, 0, y - .07, ap(1) - .06, '#6d2417');
      // hip ridge with little guardians, curling up at the corner
      const pts = []; for (let j = 0; j <= 14; j++) { const t = .02 + j / 14 * .98, p = S(hw(t), t); pts.push(new THREE.Vector3(p[0], p[1] + .09, p[2])); }
      const e = pts[14], dir = new THREE.Vector3(e.x, 0, e.z).normalize(); pts.push(e.clone().addScaledVector(dir, .2).add(new THREE.Vector3(0, .13, 0)), e.clone().addScaledVector(dir, .32).add(new THREE.Vector3(0, .34, 0)));
      const curve = new THREE.CatmullRomCurve3(pts); sd.geo(new THREE.TubeGeometry(curve, 40, .085, 8), '#27504b', MAT.tile);
      sd.geo(new THREE.ConeGeometry(.06, .22, 8).translate(pts[16].x, pts[16].y + .08, pts[16].z), GOLD, MAT.gold);
      for (let j = 0; j < 5; j++) { const p = curve.getPoint(.62 + j * .062); sd.geo(lathe([[0, 0], [.055, 0], [.06, .06], [.035, .12], [.045, .16], [.03, .2], [0, .215]], 8).translate(p.x, p.y + .07, p.z), j ? '#3f7068' : GOLD, j ? MAT.tile : MAT.gold); }
    }
    return S;
  }

  function storey(r, y, h, eave, door) { // columns, painted beams, brackets, lattice windows
    const ap = r * .866, W = r;
    for (let i = 0; i < 6; i++) {
      const sd = side(i), a = sd.b + Math.PI / 6;
      put(new THREE.CylinderGeometry(.13, .145, h, 18).translate(Math.sin(a) * r, y + h / 2, Math.cos(a) * r), RED);
      put(lathe([[0, 0], [.24, 0], [.25, .05], [.2, .13], [.16, .16], [0, .16]], 18).translate(Math.sin(a) * r, y, Math.cos(a) * r), STONE, MAT.stone);
      put(new THREE.CylinderGeometry(.148, .148, .07, 18).translate(Math.sin(a) * r, y + h - .5, Math.cos(a) * r), GOLD, MAT.gold);
      const top = y + h; // painted beam: blue centre, green ends, gold lines
      sd.box(W, .26, .16, 0, top - .16, ap, GREEN); sd.box(W * .46, .2, .012, 0, top - .16, ap + .086, BLUE); for (const s of [-1, 1]) { sd.box(.035, .24, .014, s * W * .245, top - .16, ap + .087, GOLD, MAT.gold); sd.box(.035, .24, .014, s * W * .4, top - .16, ap + .087, GOLD, MAT.gold); sd.box(W * .1, .1, .014, s * W * .32, top - .16, ap + .088, '#a8301c'); }
      for (const v of [-.29, -.03]) sd.box(W, .022, .18, 0, top + v, ap, GOLD, MAT.gold);
      for (let k = -2; k <= 2; k++) sd.geo(new THREE.TorusGeometry(.045, .013, 6, 14).translate(k * W * .085, top - .16, ap + .095), GOLD, MAT.gold);
      sd.box(W, .09, .22, 0, top + .02, ap, DARK);
      const nb = Math.max(3, Math.round(W / .62)), reach = Math.min(.62, (eave - r) * .42); // stepped brackets
      for (let k = 0; k < nb; k++) { const u = ((k + .5) / nb - .5) * W; for (let l = 0; l < 3; l++) { const yy = top + .11 + l * .13, o = ap + l * reach / 3; sd.box(.1, .09, .28 + reach * (l + 1) / 2.4, u, yy, o - .02, l % 2 ? BLUE : GREEN); sd.box(.3 + l * .07, .08, .09, u, yy, o + reach / 3, l % 2 ? GREEN : BLUE); for (const s of [-1, 0, 1]) sd.box(.1, .05, .11, u + s * (.12 + l * .035), yy + .065, o + reach / 3, GOLD, MAT.gold); } }
      // wall: four panels, bars over glowing paper
      const w0 = W - .3, np = r > 2.6 ? 4 : 3, pw = w0 / np, low = y + h * .3, hi = top - .34;
      sd.box(w0, hi - low, .02, 0, (hi + low) / 2, ap - .11, '#ffb45a', MAT.glow); sd.box(w0, low - y, .06, 0, (low + y) / 2, ap - .06, DARK);
      for (let p = 0; p < np; p++) { const u = (p + .5) * pw - w0 / 2, o = ap - .05;
        for (const s of [-1, 1]) sd.box(.05, hi - y, .09, u + s * (pw / 2 - .025), (hi + y) / 2, o, RED); for (const yy of [y + .05, low, hi - .03, y + .3]) sd.box(pw, .055, .085, u, yy, o, RED);
        sd.box(pw * .56, (low - y) * .34, .02, u, y + (low - y) * .66, o + .005, GOLD, MAT.gold); sd.box(pw * .46, (low - y) * .22, .026, u, y + (low - y) * .66, o + .007, RED);
        const iw = pw - .12, ih = hi - low - .08, nx = 5, ny = Math.round(ih / (iw / nx)); for (let k = 1; k < nx; k++) sd.box(.014, ih, .03, u - iw / 2 + k * iw / nx, (hi + low) / 2, o - .01, '#7a1c12'); for (let k = 1; k < ny; k++) sd.box(iw, .014, .03, u, low + .04 + k * ih / ny, o - .01, '#7a1c12');
      }
    }
  }
  function rail(r, y, c, stone, gapSide = -1) {
    const ap = r * .866, mat = stone ? MAT.stone : MAT.wood;
    for (let i = 0; i < 6; i++) { const sd = side(i), a = sd.b + Math.PI / 6, h = stone ? .62 : .5, t = stone ? .1 : .06;
      const post = (g) => put(g, c, mat); post(new THREE.BoxGeometry(t * 1.5, h + .12, t * 1.5).rotateY(a).translate(Math.sin(a) * r, y + h / 2 + .06, Math.cos(a) * r)); post(new THREE.SphereGeometry(t, 12, 8).scale(1, 1.25, 1).translate(Math.sin(a) * r, y + h + .19, Math.cos(a) * r));
      const spans = i === gapSide ? [[-r / 2, -.85], [.85, r / 2]] : [[-r / 2, r / 2]];
      for (const [a0, a1] of spans) { const w = a1 - a0, u = (a0 + a1) / 2; sd.box(w, t * .8, t, u, y + h, ap, c, mat); sd.box(w, t * .6, t * .8, u, y + h * .62, ap, c, mat); sd.box(w, t * .6, t * .8, u, y + .08, ap, c, mat);
        const n = Math.max(1, Math.round(w / (stone ? .72 : .85))); for (let k = 0; k <= n; k++) sd.box(t, h, t, a0 + w * k / n, y + h / 2, ap, c, mat);
        if (stone) sd.box(w, h * .5, .05, u, y + h * .33, ap, '#98948a', mat); else for (let k = 0; k < n * 3; k++) sd.box(.022, h * .5, .022, a0 + w * (k + .5) / n / 3, y + h * .35, ap, c, mat); } }
  }
  function lantern(x, y, z, s = 1) {
    const P = [], R = 24, H = 12; for (let j = 0; j <= H; j++) { const t = j / H, a = (t - .5) * 2.5; P.push([Math.cos(a) * .19, Math.sin(a) * .19]); }
    const g = lathe(P, R), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const an = Math.atan2(p.getX(i), p.getZ(i)), k = 1 + .045 * Math.cos(an * 12); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals();
    put(g.scale(s, s, s).translate(x, y, z), '#ff4a1c', MAT.lantern); for (const v of [-1, 1]) put(new THREE.CylinderGeometry(.075 * s, .075 * s, .05 * s, 14).translate(x, y + v * .19 * s, z), GOLD, MAT.gold);
    put(new THREE.CylinderGeometry(.006, .006, .3 * s, 4).translate(x, y + .34 * s, z), '#20100a'); for (let k = 0; k < 7; k++) { const a = k * .9; put(new THREE.CylinderGeometry(.005, .009, .26 * s, 4).translate(x + Math.cos(a) * .02 * s, y - .34 * s, z + Math.sin(a) * .02 * s), '#b0301a'); }
  }

  // stone platform in two steps, with a stair on the side facing the viewer
  const hex = (r, r2, h, y) => { const g = new THREE.CylinderGeometry(r, r2, h, 6, 8, false, Math.PI / 6).toNonIndexed().translate(0, y, 0); g.computeVertexNormals(); return g; };
  put(hex(5.5, 5.75, 3.2, -2.0), '#8f8a7f', MAT.stone); put(hex(5.62, 5.62, .14, -.42), STONE, MAT.stone); put(hex(4.2, 4.3, .5, -.12), STONE, MAT.stone); put(hex(4.3, 4.3, .08, .15), '#bdb8ab', MAT.stone);
  rail(5.35, -.36, '#bdb8ab', true, 0); const front = side(0); for (let k = 0; k < 4; k++) front.box(1.7, .16, .32, 0, .1 - k * .14, 3.86 + k * .3, '#b3aea1', MAT.stone); for (let k = 0; k < 9; k++) front.box(1.7, .2, .36, 0, -.55 - k * .19, 4.95 + k * .32, '#a29d91', MAT.stone);
  storey(3.05, .19, 2.75, 4.75, 0); const s1 = roof(2.35, 4.75, 3.42, 1.05, .62, 3.05);
  put(hex(2.95, 2.75, .22, 4.62), DARK); rail(2.85, 4.73, RED, false); storey(2.25, 4.73, 2.05, 3.85); const s2 = roof(1.6, 3.85, 7.2, .95, .55, 2.25);
  put(hex(2.2, 2.0, .2, 8.28), DARK); rail(2.1, 8.38, RED, false); storey(1.55, 8.38, 1.6, 3.05); const s3 = roof(.12, 3.05, 10.4, 2.5, .5, 1.55);
  put(lathe([[0, 0], [.34, 0], [.36, .12], [.2, .2], [.26, .34], [.34, .52], [.26, .72], [.12, .82], [.17, .96], [.19, 1.08], [.1, 1.22], [.045, 1.3], [.03, 1.75], [0, 1.95]], 28).translate(0, 12.72, 0), GOLD, MAT.gold);
  for (const [R, y] of [[4.75, 3.42], [3.85, 7.2]]) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; lantern(Math.sin(a) * (R * .93), y - .16, Math.cos(a) * (R * .93), 1.25); }
  for (const s of [-1, 1]) { const g = side(0); lantern(s * .78, 2.0, 3.05 * .866 + .38, 1.1); }
  const g = mergeGeometries(parts); if (!g) throw new Error('temple parts do not match'); return g;
}
