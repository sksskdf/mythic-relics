import type { Fist } from '../grow'
import { EARTH, STAGE, track, type Actor, type Film, type Scene } from './film'
import { HUE } from './screen'

/**
 * 처음 집은 유물이 싸우는 법을 정한다 (#304 새 규칙): 같은 주먹(묠니르 셋 + 메긴교르드 하나)을 쓰고, 한 번 더 터지는 자리와 때만 다르다.
 * 셋 다 한 번 더 터지지 않는 주먹이 섞여 있다. 달리는 빠르기(초에 3.5m)와 주먹 사이(0.75초)는 규칙의 것이다.
 */
const FIST: Fist = { spark: true, hops: 3, thick: 0.1, wide: 1.65, toss: false }
const EVERY = 0.75
const beats = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / EVERY) + 1 }, (_, i) => from + i * EVERY)
const BOOK = { left: 'mjolnir', got: 3, level: 6, hp: 0.62, light: 0.35, zoom: 0.45 } as const

type Spot = readonly [kind: string, x: number, z: number, hp?: number]
/** (x, z) 둘레에 n 마리가 뭉쳐 선다 */
const pack = (x: number, z: number, n: number, wide = 1, hp = 10): Spot[] =>
  Array.from({ length: n }, (_, i) => {
    const [a, r] = [i * 2.4, Math.sqrt(i + 0.4) * 0.78 * wide]
    return [i % 4 === 1 ? 'runner' : 'grunt', x + Math.cos(a) * r * 1.25, z + Math.sin(a) * r * 0.85, hp]
  })
/** 터진 자리의 땅에 퍼지는 고리 */
const ring = (f: Film, x: number, z: number, r: number) => f.grow.storm.wave(x, z, r, 0.2, 0.42)

/** 터진 자리에서 r 안에 선 몬스터는 함께 쓰러진다 */
const blast = (f: Film, x: number, z: number, r: number) => {
  for (const o of f.foes) if (Math.hypot(o.mx - x, o.mz - z) < r) f.fall(o, 0.12)
}
/** 파고든다: 맞은 놈 너머에서 */
const beyond = (f: Film, a: number, first?: Actor) => {
  if (!first) return
  const [x, z] = [first.mx + Math.cos(a) * 1.9, first.mz + Math.sin(a) * 1.9]
  ring(f, x, z, 1.9)
  blast(f, x, z, 1.75)
  f.quake = Math.max(f.quake, 0.55)
  f.grow.sky(x, z, 0.16, 0.07)
  for (let i = 0; i < 4; i++) f.grow.sky(x + Math.cos(i * 1.57 + 0.6) * 1.3, z + Math.sin(i * 1.57 + 0.6) * 1.1, 0.08, 0.09 + i * 0.02)
}
/** 몰아 놓고 선다: 내 둘레로 빙 둘러 */
const around = (f: Film) => {
  const { x, z } = f.hero
  ring(f, x, z, 3)
  blast(f, x, z, 3)
  f.quake = 0.75
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3
    f.grow.sky(x + Math.cos(a) * 2.5, z + Math.sin(a) * 2.2, i % 3 ? 0.08 : 0.13, 0.05 + i * 0.016)
  }
}
/** 스쳐 달린다: 지나온 길을 따라 줄지어 */
const behind = (f: Film) => {
  f.quake = Math.max(f.quake, 0.5)
  for (let i = 0; i < 5; i++) {
    const [x, z] = track(f.scene.hero, f.t - 0.2 - i * 0.27, false) as [number, number]
    f.grow.sky(x + STAGE.x, z + STAGE.z, i % 2 ? 0.08 : 0.13, 0.04 + i * 0.05)
    blast(f, x + STAGE.x, z + STAGE.z, 1.15)
  }
}
/** 이 사이에 나간 주먹만 한 번 더 터진다 */
const during = (spans: readonly (readonly [number, number])[], burst: NonNullable<Scene['strike']>): Scene['strike'] => (f, a, first) => {
  if (spans.some(([from, to]) => f.t >= from && f.t <= to)) burst(f, a, first)
}
/** 달리기 시작하는 발치의 흙먼지 */
const dash = (f: Film, at: (t: number) => boolean, starts: readonly number[]) => {
  for (const s of starts) if (at(s)) f.puff(f.hero.x, f.hero.z, 7, EARTH, 1.6, 0.26)
}

/** 길을 따라 늘어선 무리 */
const band = (x0: number, x1: number, z: number, rows: number, step = 1.25): Spot[] =>
  Array.from({ length: Math.round((x1 - x0) / step) * rows }, (_, i) => {
    const [col, row] = [Math.floor(i / rows), i % rows]
    return [i % 4 === 1 ? 'runner' : 'grunt', x0 + col * step + (row % 2) * step * 0.5, z + (row - (rows - 1) / 2) * 1.15 + Math.sin(i * 2.7) * 0.2, 10]
  })

export const WAYS: readonly Scene[] = [
  {
    // 묠니르로 시작: 서서 친 첫 주먹은 그냥 맞고, 무리 속으로 들어가며 친 주먹은 그 너머에서 터진다
    name: 'charge', long: 6, still: [], cam: [[0, -3.0, 0.35, 7], [0.9, -3.0, 0.35, 7], [3.7, 3.6, 0.35, 7], [6, 3.8, 0.35, 7]], yaw: 1.5,
    hero: [[0, -5.2, 0.2], [0.9, -5.2, 0.2], [1.9, -1.8, -0.2], [2.8, 1.3, 0.3], [3.7, 4.4, 0], [6, 4.4, 0]],
    ...BOOK, right: 'megingjord', got: 4, fist: FIST, swings: beats(0.5, 5.8), gap: 1.2, ahead: true,
    foes: band(-3.6, 9.6, 0, 3),
    strike: during([[1, 3.7]], beyond),
    on(f, at) {
      if (at(0.01)) for (const o of f.foes) o.pace = 0.7
      dash(f, at, [0.92])
    },
  },
  {
    // 아이기스로 시작: 달고 달리다 멈춰 선 뒤의 첫 주먹만 둘레에서 터진다
    name: 'rally', long: 6, still: [], cam: [[0, -2.4, 0.35, 7], [1.7, 0.6, 0.35, 7], [3.4, 0.6, 0.35, 7], [4.7, -1.6, 0.35, 7], [6, -1.6, 0.35, 7]], yaw: 1.5,
    hero: [[0, -4.6, 0.9], [0.85, -1.8, 1.3], [1.7, 0.9, 0.2], [3.4, 0.9, 0.2], [4.05, -1.0, 1.4], [4.7, -3.1, 0.7], [6, -3.1, 0.7]],
    ...BOOK, others: [{ id: 'megingjord', got: 1 }, { id: 'aegis', got: 1 }], fist: FIST, arc: { hue: HUE.aegis }, swings: beats(1.1, 5.8), gap: 1.2,
    foes: [...band(-8.4, -5.6, 0.6, 3), ...band(-4.6, 0.8, -1.9, 2), ...band(-4, -0.6, 3.6, 1), ...pack(4.4, 0.6, 7), ...band(8, 11.6, 0.4, 3)],
    strike: during([[1.7, 2.1], [4.7, 5]], around),
    on(f, at) {
      if (at(0.01)) for (const o of f.foes) o.pace = 2.8
      dash(f, at, [0.05, 3.42])
    },
  },
  {
    // 헤르메스의 신발로 시작: 달리며 친 주먹마다 지나온 길에 벼락이 줄지어 친다
    name: 'graze', long: 6, still: [], cam: [[0, -3.0, 0.35, 7], [2.7, 1.6, 0.35, 7], [3.4, 1.8, 0.35, 7], [5.1, -1.0, 0.35, 7], [6, -1.2, 0.35, 7]], yaw: 1.5,
    hero: [[0, -5.6, 1.6], [2.7, 3.7, 1.5], [3.1, 4.4, 0.4], [3.4, 3.8, -0.6], [5.1, -2.1, -0.8], [6, -2.1, -0.8]],
    ...BOOK, others: [{ id: 'megingjord', got: 1 }, { id: 'hermes', got: 1 }], fist: FIST, arc: { hue: HUE.hermes, long: 3.6 }, swings: beats(0.6, 5.9), gap: 1.2,
    foes: [...band(-4.4, 5, -0.9, 3), ...band(-2, 4, 3.7, 1, 1.6), ...band(-11.5, -7.6, 0.2, 4)],
    strike: during([[0.5, 5.1]], behind),
    on(f, at, t) {
      if (at(0.01)) for (const o of f.foes) o.pace = 1.7
      f.extra = () => f.gallop(t, HUE.hermes)
    },
  },
]
