import * as THREE from 'three'
/** 높이 함수로 만든 매끈한 땅. at 은 [길 가운데에서 떨어진 정도, 이끼, 벼랑, 그늘] */
export function ground(H: (r: number, d: number) => number, at: (r: number, d: number) => number[], hr: number, hd: number, cell: number, d0 = -hd) {
  const nx = Math.round((hr * 2) / cell) + 1, nz = Math.round((hd - d0) / cell) + 1, P = new Float32Array(nx * nz * 3), N = new Float32Array(nx * nz * 3), G = new Float32Array(nx * nz * 4), I = new Uint32Array((nx - 1) * (nz - 1) * 6), h = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = H(-hr + i * cell, d0 + j * cell)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, r = -hr + i * cell, d = d0 + j * cell, a = (h[j * nx + Math.max(0, i - 1)]! - h[j * nx + Math.min(nx - 1, i + 1)]!) / (2 * cell), b = (h[Math.max(0, j - 1) * nx + i]! - h[Math.min(nz - 1, j + 1) * nx + i]!) / (2 * cell), l = Math.hypot(a, 1, b); P.set([r, h[k]!, d], k * 3); N.set([a / l, 1 / l, b / l], k * 3); G.set(at(r, d), k * 4) }
  let q = 0; for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; I.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], q); q += 6 }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('gnd', new THREE.BufferAttribute(G, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(g); m.userData.g = true; m.frustumCulled = false; return m
}
