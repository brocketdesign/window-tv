// Red-crowned cranes: a shaped body, and wings built from separate overlapping feathers.
import * as THREE from 'three';

export function craneGeometry() {
  const P = [], C = [], F = [], I = []; const WHITE = [1, .98, .94], BLACK = [.025, .025, .03], RED = [.75, .04, .03], HORN = [.35, .33, .22];
  const v = (x, y, z, c, flex = 0) => (P.push(x, y, z), C.push(...c), F.push(flex), P.length / 3 - 1);
  const rings = [[-.46, .03, .012, .008, WHITE], [-.36, .03, .06, .035, WHITE], [-.2, .01, .115, .085, WHITE], [0, -.01, .135, .125, WHITE], [.18, 0, .115, .12, WHITE], [.3, .025, .07, .08, WHITE], [.4, .045, .042, .048, WHITE], [.52, .055, .032, .036, BLACK], [.68, .06, .027, .031, BLACK], [.82, .07, .026, .03, BLACK], [.9, .078, .034, .04, WHITE], [.95, .085, .036, .042, RED], [1.0, .078, .026, .03, BLACK], [1.03, .07, .014, .016, HORN], [1.2, .058, .002, .003, HORN]];
  const round = []; rings.forEach((b, j) => { // smooth curve through the profile
    if (j) for (let q = 1; q < 4; q++) { const u = q / 4, a = rings[j - 1], p = rings[Math.max(0, j - 2)], n = rings[Math.min(rings.length - 1, j + 1)];
      const at = i => { const v0 = (b[i] - p[i]) / 2, v1 = (n[i] - a[i]) / 2, d = a[i] - b[i]; return ((2 * d + v0 + v1) * u + (-3 * d - 2 * v0 - v1)) * u * u + v0 * u + a[i]; };
      round.push([a[0] + (b[0] - a[0]) * u, at(1), Math.max(.002, at(2)), Math.max(.002, at(3)), u < .5 ? a[4] : b[4]]); }
    round.push(b); });
  const K = 18; round.forEach(([z, y, rx, ry, c], j) => { for (let k = 0; k <= K; k++) { const a = k / K * 6.2832, top = c === RED && Math.sin(a) < .2 ? BLACK : c; v(Math.cos(a) * rx, y + Math.sin(a) * ry, z, top); if (j && k < K) { const q = P.length / 3 - 1, w = K + 1; I.push(q - w, q + 1 - w, q, q + 1 - w, q + 1, q); } } });
  for (const s of [-1, 1]) for (let j = 0; j <= 6; j++) { const t = j / 6, z = -.25 - t * .85, r = .011 - t * .004 + (j === 3 ? .004 : 0); for (let k = 0; k <= 5; k++) { const a = k / 5 * 6.283; v(s * .035 + Math.cos(a) * r, -.06 + t * .07 + Math.sin(a) * r, z, BLACK); if (j && k < 5) { const q = P.length / 3 - 1; I.push(q - 6, q - 5, q, q - 5, q + 1, q); } } }
  // arm: shoulder, elbow, wrist, hand
  const arm = t => t < .3 ? [.08 + t * 1.0, .05 + t * .1, .14 + t * .28] : t < .66 ? [.38 + (t - .3) * 1.25, .08 + (t - .3) * .04, .224 - (t - .3) * .1] : [.83 + (t - .66) * 1.15, .094 - (t - .66) * .05, .188 - (t - .66) * .55];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 36; i++) { // flight feathers: long fingers at the tip, black ones near the body
      const t = i / 35, o = arm(t), tip = Math.max(0, (t - .62) / .38), a = -.12 + t * .35 + tip * tip * .95, L = (t < .6 ? .4 - .05 * Math.sin(t * 5) : .42 + .2 * Math.sin(tip * 2.6)) * (1 - .22 * tip ** 5), w = t < .62 ? .042 : .042 - .013 * tip, c = t < .42 ? BLACK : WHITE, dx = Math.sin(a), dz = -Math.cos(a);
      for (let j = 0; j <= 5; j++) { const u = j / 5, W = w * Math.sqrt(Math.max(0, 1 - Math.pow(u, 6))) * (1 - .25 * tip * u), x = o[0] + dx * L * u, z = o[2] + dz * L * u, y = o[1] - i * .0009 - .05 * u * u * (1 - tip) + tip * u * u * .07, k = c === BLACK ? c : c.map(q => q * (.9 + .1 * (i % 2)));
        for (const e of [-1, 0, 1]) v(s * (x - dz * W * e), y + e * .004, z + dx * W * e, e > 0 ? k.map(q => q * .8) : k, Math.max(.001, x - dz * W * e)) /* laid like shingles, each over the next */; if (j) { const q = P.length / 3 - 1; for (const n of [0, 1]) I.push(q - 5 + n, q - 4 + n, q - 2 + n, q - 4 + n, q - 1 + n, q - 2 + n); } }
    }
    const N = 48, M = 8; for (let i = 0; i <= N; i++) { const t = i / N, o = arm(t), D = .2 * (1 - .6 * t) + .02; for (let j = 0; j <= M; j++) { const u = j / M; // covert feathers over the arm
      v(s * (o[0] + (t > .66 ? u * .05 : 0)), o[1] + .035 * Math.sin(Math.min(1, u * 1.8 + .1) * 2.6) * (1 - .5 * t), o[2] + .035 * (1 - t * .5) - u * D - (j === M ? .016 * (i >> 1 & 1) : 0), WHITE.map(q => q * (.95 + .05 * (((i >> 1) + j) % 2))), o[0]); if (i && j < M) { const q = P.length / 3 - 1, w = M + 1; I.push(q - w, q, q + 1 - w, q, q + 1, q + 1 - w); } } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('flex', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
}
