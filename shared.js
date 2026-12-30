import * as THREE from 'three';

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// Noise is baked once into small repeating textures: far cheaper than computing it per pixel.
function bake(size, octaves) {
  const r = rng(77), grids = octaves.map(([n]) => Float32Array.from({ length: n * n }, r)), px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0;
    octaves.forEach(([n, amp], o) => {
      const gx = x / size * n, gy = y / size * n, x0 = gx | 0, y0 = gy | 0, g = grids[o], at = (i, j) => g[(j % n) * n + i % n];
      let fx = gx - x0, fy = gy - y0; fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      v += amp * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy);
    });
    px.fill(v * 255, (y * size + x) * 4, (y * size + x) * 4 + 4);
  }
  const t = new THREE.DataTexture(px, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const shared = {
  uNoise: { value: bake(256, [[64, 1]]) }, uFbm: { value: bake(512, [[32, .5], [64, .25], [128, .125], [256, .0625]]) },
  uTime: { value: 0 }, uRain: { value: .5 },
  uMirror: { value: null }, uMirrorMatrix: { value: new THREE.Matrix4() },
};

