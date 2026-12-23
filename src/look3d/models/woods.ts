import { ball, Clay, GRAIN, join, lerp, lumpy, mix, noise, rgb, rng, rod, smoothstep, type V3 } from './clay'

/** 밤숲의 자작나무: 밑동에 뿌리, 위로 잔가지, 가지에 걸린 헝겊 띠 */
export function tree(seed: number, height: number, radius: number): Clay {
  const C = new Clay(0.03)
  const R = rng(seed * 977 + 5)
  const leanX = (R() - 0.5) * 0.9
  const leanZ = (R() - 0.5) * 0.4
  const at = (t: number): V3 => [leanX * t * t + Math.sin(t * 5 + leanX * 9) * 0.1, t * height - 0.1, leanZ * t]
  const foot = rgb(0x77726a)
  const trunk = rgb(0xd6d3c8)
  const twig = rgb(0x625c58)
  const rags = [0x7f8f99, 0xa79f8c, 0x5c7080, 0x8f8a7c].map(rgb)
  C.tube(Array.from({ length: 9 }, (_, i) => at(i / 8)), (t) => radius * (1.25 * Math.exp(-t * 26) + (1 - t * 0.45) * (1 - smoothstep(0.55, 1, t) * 0.9)), {
    sides: 10, seg: 26, grain: GRAIN.bark, around: 1.6, gloss: 0.1,
    color: (t) => mix(foot, trunk, t * 9),
    ao: (t) => 0.5 + 0.5 * Math.min(1, t * 8),
  })
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + R()
    const root = (k: number, y: number): V3 => [Math.sin(a) * radius * k, y, Math.cos(a) * radius * k]
    C.tube([root(0.5, 0.22), root(1.9, 0.05), root(3.4, -0.06)], (t) => radius * 0.5 * (1 - t * 0.7), { sides: 6, seg: 4, grain: GRAIN.bark, color: () => rgb(0x6d6860) })
  }
  for (let i = 0; i < 9; i++) {
    const t = 0.26 + (i / 9) * 0.68
    const a = i * 2.4 + R()
    const from = at(t)
    const len = (1.5 - t) * (0.9 + R() * 0.5)
    const to: V3 = [from[0] + Math.sin(a) * len, from[1] + len * 0.55, from[2] + Math.cos(a) * len]
    const on = (x: number, y = x): V3 => [lerp(from[0], to[0], x), lerp(from[1], to[1], y), lerp(from[2], to[2], x)]
    C.tube([from, on(0.5, 0.42), to], (u) => radius * 0.3 * (1 - u * 0.8), { sides: 5, seg: 5, grain: GRAIN.bark, color: () => twig })
    for (let j = 0; j < 4; j++) {
      const s = on(0.4 + j * 0.17, (0.4 + j * 0.17) * 0.95)
      const b = a + (j % 2 ? 0.8 : -0.8)
      const w = len * 0.36
      C.tube([s, [s[0] + Math.sin(b) * w, s[1] + w * 0.35, s[2] + Math.cos(b) * w], [s[0] + Math.sin(b) * w * 1.6, s[1] + w * 0.25, s[2] + Math.cos(b) * w * 1.6]], (v) => 0.018 * (1 - v * 0.7), {
        sides: 3, seg: 2, grain: GRAIN.plain, color: () => twig,
      })
    }
    if (i % 2 === 0 || R() < 0.3) {
      const s = on(0.62)
      const rag = rags[Math.floor(R() * rags.length)]!
      const l = 0.5 + R() * 0.5
      C.tube([s, [s[0] + 0.02, s[1] - l * 0.4, s[2] + 0.03], [s[0] + 0.1, s[1] - l, s[2] + 0.02]], (v) => 0.085 + v * 0.035, {
        sides: 6, seg: 4, flat: 0.16, out: [0.2, 0, 1], grain: GRAIN.cloth, color: (v) => rag.map((x) => x * (1 - v * 0.25)), trans: 0.2, gloss: 0,
      })
    }
  }
  return C
}

/** 마른 풀 한 포기 */
export function grass(seed: number): Clay {
  const C = new Clay(0.03)
  const R = rng(seed * 977 + 5)
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2
    const r = R() * 0.1
    const len = 0.34 + R() * 0.26
    const spread = 0.35 + R() * 0.4
    const color = mix(rgb(0x7d8274), rgb(0xc4b68e), R())
    const p = (t: number): V3 => {
      const out = r + len * spread * t * t
      return [Math.sin(a) * out, len * (t - t * t * 0.22), Math.cos(a) * out]
    }
    C.tube([p(0), p(0.35), p(0.7), p(1)], (t) => 0.021 * (1 - t * 0.85), { sides: 3, seg: 3, color: (t) => color.map((v) => v * (0.45 + 0.55 * t)), trans: 0.2, gloss: 0.1 })
  }
  return C
}

/** 땅에 흩어진 지푸라기 */
export function straw(): Clay {
  const C = new Clay(0.03)
  C.tube([[-0.15, 0, 0], [-0.03, 0.045, 0.015], [0.08, 0.035, 0], [0.17, -0.02, -0.03]], (t) => 0.011 * (1 - t * 0.6), { sides: 3, seg: 4, color: () => rgb(0xd8c08c), trans: 0.3 })
  return C
}
/** 가랑잎 */
export function leaf(seed: number): Clay {
  const C = new Clay(0.03)
  const color = rgb([0x7a5c40, 0x5f4c3c, 0x8a7350][seed % 3]!)
  C.tube([[-0.1, 0, 0], [0, 0.035, 0], [0.11, 0.01, 0]], (t) => 0.05 * Math.sin(Math.min(1, t * 1.05 + 0.03) * Math.PI) + 0.003, { sides: 5, seg: 5, flat: 0.07, out: [0, 1, 0], grain: GRAIN.plain, color: () => color, trans: 0.35 })
  return C
}
/** 이끼 낀 낮은 돌 */
export function stone(seed: number): Clay {
  const bare = rgb(0x4d5866)
  const mossy = rgb(0x5f6a50)
  return new Clay(0.06).add(lumpy(ball(0, 0.1, 0, 0.42, 0.24, 0.32), 0.05, 3.2, seed), (x, y, z, _nx, ny) => mix(bare, mossy, Math.max(0, ny - 0.4) * 1.6 * noise(x * 5, y * 5, z * 5, 2)), { grain: GRAIN.moss, gloss: 0.1 })
}
/** 주인공 자리의 붉은 표시. 걷는 몸이 들어오면 지운다 */
export function marker(): Clay {
  const red = rgb(0xc22a20)
  return new Clay(0.05).add(join(0.12, rod([0, 0.16, 0], 0.3, [0, 1.05, 0], 0.13), ball(0, 1.32, 0, 0.21)), () => red, { grain: GRAIN.cloth, gloss: 0.15 })
}
