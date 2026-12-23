import { B } from '../rig'
import { cloth, GARMENT, trunk } from './body'
import { block, carve, GRAIN, lerp, mix, noise, place, rgb, smoothstep, type Color, type V3 } from './clay'
import { Doll, free, mirrored, only, onto, ring, type Follow } from './doll'

/**
 * 등에 진 이야기책과 어깨끈. 책은 제 자리에서 책등이 y축이고 책배가 +z, 두께가 x 다.
 * 놀 때 책의 키가 화소 사십쯤이라, 책장과 테두리는 그 크기에서 읽히는 굵기로 새겼다.
 */

const HIDE = rgb(0x9a5a2a)
const HIDE_DARK = rgb(0x5a3018)
const WORN = rgb(0xd09a5a)
const BRASS = rgb(0xe39a30)
const GOLD = rgb(0xf39a26)
const PAPER = rgb(0xe6d3a8)
const PAPER_DARK = rgb(0x9a7a4c)
const STRAP = rgb(0x4e2e1a)
const BELT = rgb(0x4a2b19)

/** 표지의 반 높이와 너비, 책장의 반 높이 · 너비 · 반 두께 */
const TALL = 0.56
const WIDE = 0.83
const LEAF = { tall: 0.53, wide: 0.792, thick: 0.108 }
const OUT = 0.13
const BOARD = 0.021

/** 표지의 가운데 그림 자리: 지워져 비어 있는 타원 (1이 테두리) */
const oval = (y: number, z: number) => Math.hypot(y / 0.3, (z - WIDE * 0.52) / 0.215)
function hide(y: number, z: number): Color {
  const edge = Math.min(TALL - Math.abs(y), z, WIDE - z)
  let c = mix(HIDE, HIDE_DARK, (noise(y * 5 + 3, z * 5, 1, 4) - 0.42) * 1.5)
  // 눌러 새긴 테두리 줄, 지워진 그림 자리, 닳아 밝아진 모서리
  c = mix(c, HIDE_DARK, 0.75 * smoothstep(0.026, 0.008, Math.abs(edge - 0.1)))
  const bare = mix(mix(rgb(0xb07c48), rgb(0x7a4a26), noise(z * 19, y * 13, 7, 3)), rgb(0xcaa070), 0.4)
  c = mix(c, bare, smoothstep(1, 0.94, oval(y, z)))
  return mix(c, WORN, 0.5 * smoothstep(0.03, 0.004, edge))
}

/** 표지 한 짝: 바깥이 +x */
function board(): Doll {
  const doll = new Doll(0.016)
  const all = only(B.pack)
  doll.sheet(28, 36, (u, v) => [BOARD, (v - 0.5) * 2 * TALL, u * WIDE], { out: () => [1, 0, 0], color: (u, v) => hide((v - 0.5) * 2 * TALL, u * WIDE), gloss: 0.42 }, all)
  doll.sheet(1, 1, (u, v) => [-BOARD, (v - 0.5) * 2 * TALL, u * WIDE], { out: () => [-1, 0, 0], color: () => HIDE_DARK, gloss: 0.2 }, all)
  // 옆면 넷을 한 바퀴로
  const rim = (u: number): [number, number] => {
    const q = (u * 4) % 4
    const t = q % 1
    return q < 1 ? [-TALL + 2 * TALL * t, 0] : q < 2 ? [TALL, WIDE * t] : q < 3 ? [TALL - 2 * TALL * t, WIDE] : [-TALL, WIDE * (1 - t)]
  }
  doll.sheet(32, 2, (u, v) => [lerp(-BOARD, BOARD, v), ...rim(u)], { loop: true, out: (u) => [0, rim(u)[0], rim(u)[1] - WIDE / 2], color: (_u, v) => mix(HIDE_DARK, WORN, 0.2 + 0.4 * v), gloss: 0.42 }, all)
  // 그림 자리의 도드라진 테
  doll.tube(Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2
    return [BOARD, Math.cos(a) * 0.3, WIDE * 0.52 + Math.sin(a) * 0.215] as V3
  }), () => 0.013, { sides: 4, seg: 32, grain: GRAIN.plain, color: () => rgb(0xc98a45), gloss: 0.4 }, all)
  // 놋쇠 귀싸개 넷
  for (const [up, z] of [[1, 0.028], [-1, 0.028], [1, WIDE - 0.006], [-1, WIDE - 0.006]] as const) {
    const y = up * (TALL - 0.002)
    const into = z < 0.1 ? 1 : -1
    const [y1, z1] = [y - up * 0.18, z + into * 0.18]
    doll.add(
      free((px, py, pz) => {
        const [a, b] = [(y - py) * up, (pz - z) * into]
        return Math.max(Math.abs(px) - 0.031, a + b - 0.15, -a - 0.01, -b - 0.01) * 0.7
      }, [-0.04, Math.min(y, y1) - 0.015, Math.min(z, z1) - 0.015, 0.04, Math.max(y, y1) + 0.015, Math.max(z, z1) + 0.015]),
      () => BRASS, { gloss: 1, glow: 0.12 }, all,
    )
  }
  return doll
}

/** 책 한 권 */
function book(): Doll {
  const doll = new Doll(0.016)
  const all = only(B.pack)
  const cover = board().bake()
  doll.attach(cover, [OUT, 0, 0], [0, 0, 0], 1)
  doll.attach(mirrored(cover), [-OUT, 0, 0], [0, 0, 0], 1)

  // 책장: 몇 묶음씩 갈라진 결이 두께를 따라 늘어선다
  const leaves = (thick: number, along: number) => {
    const q = (thick * 0.5 + 0.5) * 6
    const gap = Math.abs((q % 1) - 0.5) * 2
    return mix(mix(PAPER, PAPER_DARK, 0.15 + 0.4 * noise(Math.floor(q) * 3.7, along * 4, 2, 6)), PAPER_DARK, 0.7 * smoothstep(0.55, 1, gap))
  }
  const [t, w, h] = [LEAF.thick, LEAF.wide, LEAF.tall]
  for (const up of [1, -1]) doll.sheet(24, 6, (u, v) => [lerp(-t, t, u), up * h, v * w], { out: () => [0, up, 0], color: (u, v) => leaves(u * 2 - 1, v), trans: 0.2, ao: (u) => lerp(0.6, 1, smoothstep(0, 0.12, Math.min(u, 1 - u))) }, all)
  doll.sheet(24, 8, (u, v) => [lerp(-t, t, u), (v - 0.5) * 2 * h, w], { out: () => [0, 0, 1], color: (u, v) => leaves(u * 2 - 1, v + 3), trans: 0.2, ao: (u) => lerp(0.6, 1, smoothstep(0, 0.12, Math.min(u, 1 - u))) }, all)

  // 둥근 책등과 도드라진 띠
  doll.sheet(10, 20, (u, v) => {
    const a = u * Math.PI
    const rib = [-0.8, -0.4, 0, 0.4, 0.8].reduce((m, k) => Math.max(m, smoothstep(0.06, 0.02, Math.abs((v - 0.5) * 2 - k))), 0) * 0.02
    return [Math.cos(a) * (0.147 + rib * 0.4), (v - 0.5) * 2 * (h + 0.028), 0.012 - Math.sin(a) * (0.075 + rib)]
  }, { out: (u) => [Math.cos(u * Math.PI), 0, -Math.sin(u * Math.PI)], color: (u, v) => mix(HIDE, HIDE_DARK, 0.2 + noise(u * 4, v * 9, 3, 7) * 0.7), gloss: 0.42 }, all)

  // 책등과 책장 사이를 위아래에서 막는다
  for (const up of [1, -1]) doll.sheet(10, 1, (u, v) => [Math.cos(u * Math.PI) * lerp(0.14, 0.12, v), up * (h + 0.012), lerp(0.012 - Math.sin(u * Math.PI) * 0.07, 0.02, v)], { out: () => [0, up, 0], color: () => HIDE_DARK, gloss: 0.2 }, all)

  // 책을 두른 가죽띠 둘과 바깥쪽의 죔쇠
  const path: [number, number][] = [[0.165, 0.02], [0.165, 0.4], [0.165, 0.8], [0.135, 0.836], [-0.135, 0.836], [-0.165, 0.8], [-0.165, 0.4], [-0.165, 0.02], [-0.115, -0.088], [0.115, -0.088]]
  for (const y of [0.395, -0.395]) {
    doll.sheet(path.length * 2, 3, (u, v) => {
      const q = (u * path.length) % path.length
      const [a, b] = [path[Math.floor(q)]!, path[(Math.floor(q) + 1) % path.length]!]
      const lip = v === 0 || v === 1 ? 0.985 : 1.02
      return [lerp(a[0], b[0], q % 1) * lip, y + (v - 0.5) * 0.076, 0.4 + (lerp(a[1], b[1], q % 1) - 0.4) * lip]
    }, { loop: true, out: (u) => {
      const p = path[Math.floor(u * path.length) % path.length]!
      return [p[0], 0, p[1] - 0.4]
    }, color: (u, v) => mix(BELT, rgb(0x2e1a10), 0.1 + 0.3 * noise(u * 40, v * 3, y, 4)), gloss: 0.45 }, all)
    doll.add(carve(0.004, block(0.179, y, 0.704, 0.013, 0.062, 0.05, 0.008), block(0.179, y, 0.704, 0.05, 0.036, 0.024, 0.006)), () => BRASS, { cell: 0.012, gloss: 1, glow: 0.2 }, all)
  }
  // 책 밑으로 늘어진 갈피끈 둘
  for (const [x, k, c] of [[0.02, 0, 0xc9bda4], [-0.035, 1, 0x9a7a4c]] as const)
    doll.tube([[x, -0.51, 0.34 + k * 0.12], [x * 1.3, -0.59, 0.36 + k * 0.12], [x * 1.6, -0.7 - k * 0.05, 0.33 + k * 0.15]], (q) => 0.02 * (1 + q * 0.2), { sides: 4, seg: 5, flat: 0.25, out: [1, 0, 0], grain: GRAIN.cloth, color: () => rgb(c), gloss: 0.1, cap: true }, all)
  return doll
}

/** 등에 앉은 자리(책등의 가운데): 책등이 왼팔 쪽, 책배가 오른팔 쪽, 표지 한 짝이 뒤를 본다. BACK 은 등에 닿는 표지의 겉 */
const SEAT = { at: [0.415, 1.36, -0.385] as V3, turn: [0, -Math.PI / 2, 0] as V3 }
const BACK = SEAT.at[2] + 0.158

/** 책을 배낭처럼 등에 납작하게 대고 어깨끈 둘로 맨다. 끈의 앞은 옷과 똑같이 따르고, 등 뒤에서 차츰 책을 따른다 */
export function bookPack(): Doll {
  const doll = new Doll(0.012)
  doll.attach(book().bake(), SEAT.at, SEAT.turn, 1)
  const on = (p: V3, h = 0.02) => onto(GARMENT, p, h)
  const strap = { sides: 6, flat: 0.34, grain: GRAIN.plain, color: (t: number) => STRAP.map((v) => v * (0.92 + 0.06 * Math.sin(t * 40))), gloss: 0.45, cap: true }
  const over: Follow = (x, y, z) => {
    const k = smoothstep(-0.075, -0.205, z) * smoothstep(1.3, 1.45, y)
    return [...cloth(x, y, z).map(([b, w]) => [b, w * (1 - k)] as const), [B.pack, k]]
  }
  const under: Follow = (x, y, z) => {
    const k = smoothstep(-0.04, -0.17, z)
    return [...trunk(x, y, z).map(([b, w]) => [b, w * (1 - k)] as const), [B.pack, k]]
  }
  for (const s of [1, -1]) {
    doll.tube([
      on([s * 0.137, 1.285, 0.224]), on([s * 0.134, 1.36, 0.215]), on([s * 0.137, 1.43, 0.19]), on([s * 0.143, 1.5, 0.15]), on([s * 0.149, 1.56, 0.07], 0.024),
      on([s * 0.147, 1.58, -0.02], 0.026), on([s * 0.134, 1.56, -0.1], 0.026), [s * 0.14, 1.555, BACK + 0.02], [s * 0.145, 1.47, BACK + 0.006],
    ], () => 0.046, { ...strap, seg: 26, out: [0, 1, 0.35] }, over)
    doll.tube([
      on([s * 0.134, 1.32, 0.225]), on([s * 0.15, 1.235, 0.219]), on([s * 0.19, 1.145, 0.16]), on([s * 0.224, 1.085, 0.06]), on([s * 0.222, 1.06, -0.04]),
      on([s * 0.17, 1.05, -0.13]), [s * 0.16, 1.02, BACK + 0.022], [s * 0.155, 1.1, BACK + 0.006],
    ], () => 0.04, { ...strap, seg: 22, out: [s * 0.5, 0, 0.86] }, under)
    doll.add(place(block(0, 0, 0, 0.056, 0.026, 0.013, 0.006), on([s * 0.137, 1.3, 0.23], 0.034), [-0.1, s * 0.42, 0]), () => GOLD, { gloss: 1, glow: 0.2 }, trunk)
    for (const y of [1.47, 1.1]) doll.add(place(ring(0.05, 0.016), [s * 0.147, y, BACK + 0.012], [Math.PI / 2, 0, 0]), () => GOLD, { gloss: 1, glow: 0.2 }, only(B.pack))
  }
  return doll
}
