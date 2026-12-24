import { BOOK, OVAL, PAGE, SEAT } from '../pack'
import { B, EXTRAS } from '../rig'
import { cloth, GARMENT, trunk } from './body'
import { block, clamp, GRAIN, lerp, mix, noise, place, rgb, smoothstep, type Color, type V3 } from './clay'
import { Doll, free, MARK, mirrored, moved, only, onto, ring, type Follow } from './doll'

/**
 * 등에 진 이야기책과 어깨끈. 책은 제 자리에서 책등이 y축이고 책배가 +z, 두께가 x 다.
 * 책등 · 왼짝(-x) · 오른짝(+x) · 넘어가는 낱장이 저마다 제 뼈를 따른다. 넷이 함께 움직이면 덮은 책이다.
 * 놀 때 책의 키가 화소 사십쯤이라, 책장과 테두리는 그 크기에서 읽히는 굵기로 새겼다.
 */

const [SPINE, LEFT, RIGHT, LEAF_BONE] = EXTRAS

const HIDE = rgb(0x7c451f)
const HIDE_DARK = rgb(0x46240f)
/** 표지의 가장자리: 거의 검다 */
const EDGE = rgb(0x1c0e07)
const BRASS = rgb(0xe39a30)
const GOLD = rgb(0xf39a26)
const LINE = rgb(0xe0a23c)
const PAPER = rgb(0xe6d3a8)
const PAPER_DARK = rgb(0x9a7a4c)
const STRAP = rgb(0x4e2e1a)
const BELT = rgb(0x4a2b19)
/** 표지의 그림이 지워진 자리와 그 둘레의 테 */
const BARE = [rgb(0xb07c48), rgb(0x7a4a26), rgb(0xcaa070)] as const
const RIM = rgb(0xc98a45)

/** 표지의 반 높이와 너비, 책장의 반 높이 · 너비 · 반 두께, 두 짝의 가운데와 표지의 반 두께 */
const { tall: TALL, wide: WIDE, hinge: OUT } = BOOK
const LEAF = { ...PAGE, thick: OUT - 0.022 }
const BOARD = BOOK.thick - OUT

/** 표지의 가운데 그림 자리: 지워져 비어 있는 타원 (1이 테두리) */
const oval = (y: number, z: number) => Math.hypot(y / OVAL.tall, (z - OVAL.at) / OVAL.wide)
function hide(y: number, z: number): Color {
  const edge = Math.min(TALL - Math.abs(y), z, WIDE - z)
  let c = mix(HIDE, HIDE_DARK, (noise(y * 5 + 3, z * 5, 1, 4) - 0.42) * 1.5)
  // 눌러 새긴 테두리 줄, 지워진 그림 자리, 짙은 가장자리
  c = mix(c, HIDE_DARK, 0.75 * smoothstep(0.026, 0.008, Math.abs(edge - 0.1)))
  const bare = mix(mix(BARE[0], BARE[1], noise(z * 19, y * 13, 7, 3)), BARE[2], 0.4)
  c = mix(c, bare, smoothstep(1, 0.94, oval(y, z)))
  return mix(c, EDGE, smoothstep(0.058, 0.04, edge))
}

/** 표지 한 짝: 바깥이 +x. 바깥 면에는 문양을 켤 자리를 적는다: 책등에서 책배로, 아래에서 위로 */
function board(): Doll {
  const doll = new Doll(0.016)
  const all = only(SPINE)
  /** 판의 겉에서 짙은 테가 부풀 쪽: 모서리에서는 만나는 면마다 함께 */
  const crease = ([x, y, z]: V3): V3 => [x, y, z - WIDE / 2].map((v, i) => (Math.abs(v) > [BOARD, TALL, WIDE / 2][i]! - 1e-5 ? Math.sign(v) : 0)) as V3
  doll.mark = MARK.cover
  doll.sheet(28, 36, (u, v) => [BOARD, (v - 0.5) * 2 * TALL, u * WIDE], { out: () => [1, 0, 0], uv: (u, v) => [u * WIDE, (v - 0.5) * 2 * TALL], color: (u, v) => hide((v - 0.5) * 2 * TALL, u * WIDE), gloss: 0.42, crease }, all)
  doll.mark = MARK.hide
  doll.sheet(1, 1, (u, v) => [-BOARD, (v - 0.5) * 2 * TALL, u * WIDE], { out: () => [-1, 0, 0], color: () => HIDE_DARK, gloss: 0.2, crease }, all)
  // 옆면 넷을 한 바퀴로
  const rim = (u: number): [number, number] => {
    const q = (u * 4) % 4
    const t = q % 1
    return q < 1 ? [-TALL + 2 * TALL * t, 0] : q < 2 ? [TALL, WIDE * t] : q < 3 ? [TALL - 2 * TALL * t, WIDE] : [-TALL, WIDE * (1 - t)]
  }
  doll.sheet(32, 2, (u, v) => [lerp(-BOARD, BOARD, v), ...rim(u)], { loop: true, out: (u) => [0, rim(u)[0], rim(u)[1] - WIDE / 2], color: () => EDGE, gloss: 0.2, crease }, all)
  doll.mark = MARK.none
  // 그림 자리의 도드라진 테
  doll.tube(Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2
    return [BOARD, Math.cos(a) * OVAL.tall, OVAL.at + Math.sin(a) * OVAL.wide] as V3
  }), () => 0.013, { sides: 4, seg: 32, grain: GRAIN.plain, color: () => RIM, gloss: 0.4 }, all)
  // 놋쇠 귀싸개는 책배 쪽 두 귀에만: 네 귀를 다 싸면 궤짝으로 보인다
  for (const up of [1, -1]) {
    const [y, z] = [up * (TALL - 0.002), WIDE - 0.006]
    const y1 = y - up * 0.18
    doll.add(
      free((px, py, pz) => {
        const [a, b] = [(y - py) * up, z - pz]
        return Math.max(Math.abs(px) - 0.031, a + b - 0.15, -a - 0.01, -b - 0.01) * 0.7
      }, [-0.04, Math.min(y, y1) - 0.015, z - 0.195, 0.04, Math.max(y, y1) + 0.015, z + 0.015]),
      () => BRASS, { gloss: 1, glow: 0.12 }, all,
    )
  }
  return doll
}

/** 책장은 책등 가까이에서 책등에 매여 있다: 펼치면 가운데로 골을 이루며 휜다 */
const page = (half: number): Follow => (_x, _y, z) => {
  const k = smoothstep(0, 0.2, z)
  return [[half, k], [SPINE, 1 - k]]
}
/** 책장 면의 가로 줄: 휘는 골 가까이는 촘촘하다 (0~1) */
const ROWS = [0, 0.045, 0.09, 0.14, 0.19, 0.26, 0.4, 0.55, 0.7, 0.85, 1]
/** 활짝 편 책장이 가운데에서 도드라지는 높이 */
const swell = (z: number) => 0.02 * Math.sin(Math.PI * clamp(z / LEAF.wide) ** 0.7)
/** 펼친 책장의 종이: 가장자리로 갈수록 바랬다. 밤숲에서 간판처럼 밝지 않게 덮은 책의 책배보다 어둡다 */
const paper = (u: number, v: number, seed: number): Color => {
  const edge = Math.min(1 - u, v, 1 - v)
  return mix(PAPER, PAPER_DARK, 0.1 + 0.55 * (noise(u * 5 + seed, v * 6, seed, 4) - 0.42) + 0.75 * smoothstep(0.1, 0, edge)).map((c) => c * 0.8)
}

/** 책 한 권 */
function book(): Doll {
  const doll = new Doll(0.016)
  const all = only(SPINE)
  const cover = board().bake()
  // 문양은 앞표지(왼짝)에만 켜진다: 뒤표지는 등에 닿아 있다
  const back = { ...cover, mat: cover.mat.map((v, i) => (i % 4 === 3 && v === MARK.cover ? MARK.hide : v)) }
  doll.attach(back, [OUT, 0, 0], [0, 0, 0], 1, only(RIGHT))
  doll.attach(mirrored(cover), [-OUT, 0, 0], [0, 0, 0], 1, only(LEFT))

  // 책장: 몇 묶음씩 갈라진 결이 두께를 따라 늘어선다
  const leaves = (thick: number, along: number) => {
    // 두 묶음이 맞닿는 한가운데가 금 간 것처럼 보이지 않게, 거기만 골을 메운다
    const q = (Math.sign(thick || 1) * Math.max(Math.abs(thick), 0.08) * 0.5 + 0.5) * 6
    const gap = Math.abs((q % 1) - 0.5) * 2
    return mix(mix(PAPER, PAPER_DARK, 0.15 + 0.4 * noise(Math.floor(q) * 3.7, along * 4, 2, 6)), PAPER_DARK, 0.7 * smoothstep(0.55, 1, gap))
  }
  const [t, w, h] = [LEAF.thick, LEAF.wide, LEAF.tall]
  const row = (v: number) => ROWS[Math.round(v * (ROWS.length - 1))]!
  for (const s of [1, -1]) {
    // 두 묶음의 도드라진 겉장은 덮으면 서로의 속에 들어간다. 위아래에서 겹쳐 어른거리지 않게 한쪽이 조금 낮다
    const follow = page(s > 0 ? RIGHT : LEFT)
    const tall = h - (s > 0 ? 0 : 0.002)
    const across = (u: number, z: number) => s * lerp(-swell(z), t, u)
    const ao = (u: number) => lerp(0.6, 1, smoothstep(1, 0.76, u))
    for (const up of [1, -1]) doll.sheet(12, ROWS.length - 1, (u, v) => [across(u, row(v) * w), up * tall, row(v) * w], { out: () => [0, up, 0], color: (u, v) => leaves(s * u, row(v)), trans: 0.2, ao }, follow)
    doll.sheet(12, 8, (u, v) => [across(u, w), (v - 0.5) * 2 * tall, w], { out: () => [0, 0, 1], color: (u, v) => leaves(s * u, v + 3), trans: 0.2, ao }, follow)
    // 책장 면: 골에서 책배로, 아래에서 위로 자리를 적는다
    doll.mark = s > 0 ? MARK.right : MARK.left
    doll.sheet(ROWS.length - 1, 12, (u, v) => [-s * swell(row(u) * w), (v - 0.5) * 2 * tall, row(u) * w], { out: () => [-s, 0, 0], uv: (u, v) => [row(u), v], color: (u, v) => paper(row(u), v, s + 3), trans: 0.25, ao: (u) => lerp(0.35, 1, smoothstep(0, 0.16, row(u))) }, follow)
    // 넘어가는 낱장의 앞뒤
    doll.mark = s > 0 ? MARK.leaf : MARK.left
    doll.sheet(ROWS.length - 1, 12, (u, v) => [-s * 0.0015, (v - 0.5) * 2 * (h - 0.008), row(u) * (w - 0.01)], { out: () => [-s, 0, 0], uv: (u, v) => [row(u), v], color: (u, v) => paper(row(u), v, s + 8), trans: 0.4, ao: (u) => lerp(0.35, 1, smoothstep(0, 0.16, row(u))) }, page(LEAF_BONE))
    doll.mark = MARK.none
  }

  // 둥근 책등과 도드라진 띠 다섯. 띠마다 위아래로 금줄이 돈다 (가죽과 다른 결로, 가운데가 도드라지게: 그래야 점을 모을 때 가죽에 번지지 않는다)
  const spine = (u: number, y: number, lift: number): V3 => [Math.cos(u * Math.PI) * (OUT + 0.017 + lift * 0.4), y, 0.012 - Math.sin(u * Math.PI) * (0.066 + lift)]
  const out = (u: number): V3 => [Math.cos(u * Math.PI), 0, -Math.sin(u * Math.PI)]
  const ribs = [-0.8, -0.4, 0, 0.4, 0.8].map((k) => k * h)
  const end = TALL - 0.002
  const rows = [-end, ...ribs.flatMap((y) => [y - 0.03, y, y + 0.03]), end]
  /** 책등의 끝은 위아래를 막은 면과 만난다 */
  const crease = ([x, y, z]: V3): V3 => {
    const r = Math.hypot(x, z - 0.012) || 1
    return [x / r, Math.abs(y) > end - 1e-5 ? Math.sign(y) : 0, (z - 0.012) / r]
  }
  doll.mark = MARK.hide
  doll.sheet(8, rows.length - 1, (u, v) => {
    const y = rows[Math.round(v * (rows.length - 1))]!
    return spine(u, y, ribs.includes(y) ? 0.016 : 0)
  }, { out, crease, color: (u, v) => mix(HIDE, HIDE_DARK, 0.2 + noise(u * 4, v * 9, 3, 7) * 0.7), gloss: 0.42 }, all)
  doll.mark = MARK.none
  for (const y of ribs.flatMap((k) => [k - 0.052, k + 0.052])) doll.sheet(8, 2, (u, v) => spine(u, y + (v - 0.5) * 0.02, v === 0.5 ? 0.013 : 0.003), { out, color: () => LINE, grain: GRAIN.cloth, gloss: 0.8 }, all)

  // 책등의 위아래 끝은 책장까지 어둡게 막혀 있다
  doll.mark = MARK.hide
  for (const up of [1, -1]) doll.sheet(8, 2, (u, v) => {
    const [x, , z] = spine(u, 0, 0)
    return v < 0.75 ? [x * lerp(1, 0.88, v * 2), up * end, lerp(z, 0.012 - Math.sin(u * Math.PI) * 0.042, v * 2)] : [x * 0.86, up * end, 0.03]
  }, { out: () => [0, up, 0], crease: (p) => (Math.hypot(p[0] / (OUT + 0.017), (p[2] - 0.012) / 0.066) > 0.97 ? crease(p) : [0, up, 0]), color: (_u, v) => (v < 0.25 ? EDGE : HIDE_DARK), gloss: 0.2 }, all)
  doll.mark = MARK.none

  // 책배를 건너 두 표지에 걸리는 짧은 걸쇠 둘. 표지를 다 두르는 띠와 버클은 여행 가방으로 보인다. 걸쇠와 갈피끈은 덮은 책에만 있다
  const thick = BOOK.thick
  const path = ([[thick + 0.008, -0.13], [thick + 0.008, -0.02], [OUT, 0.012], [-OUT, 0.012], [-thick - 0.008, -0.02], [-thick - 0.008, -0.13]] as const).map(([x, z]) => [x, WIDE + z] as const)
  for (const y of [0.115, -0.115]) {
    doll.add(block(-thick - 0.019, y, WIDE - 0.12, 0.009, 0.046, 0.034, 0.006), () => BRASS, { cell: 0.013, gloss: 1, glow: 0.12 }, only(LEFT))
    doll.mark = MARK.shut
    doll.sheet(path.length - 1, 2, (u, v) => {
      const [x, z] = path[Math.round(u * (path.length - 1))]!
      return [x, y + (v - 0.5) * 0.07, z]
    }, { out: (u) => [0.5 - u, 0, 0.3], color: () => BELT, gloss: 0.45 }, only(LEFT))
    doll.mark = MARK.none
  }
  // 갈피끈: 둘은 책장 위로 나와 표지 밖으로 넘어오고, 둘은 책 밑으로 늘어진다
  const ribbon = { flat: 0.24, grain: GRAIN.cloth, gloss: 0.1, cap: true }
  doll.mark = MARK.shut
  for (const [x, k, c] of [[0.055, 0, 0xb3925a], [-0.03, 1, 0x7d5a34]] as const) {
    const z = 0.42 + k * 0.165
    doll.tube([[x, 0.48, z], [x, 0.575, z + 0.01], [(x - thick) / 2, 0.618, z + 0.02], [-thick - 0.007, 0.612, z + 0.03], [-thick - 0.053, 0.57, z + 0.035], [-thick - 0.049, 0.48, z + 0.04], [-thick - 0.043, 0.36 - k * 0.05, z + 0.03]], (q) => 0.024 * (1 + q * 0.15), { ...ribbon, sides: 4, seg: 12, out: [0.4, 1, 0], color: () => rgb(c) }, all)
  }
  for (const [x, k, c] of [[0.02, 0, 0x9c7c4e], [-0.035, 1, 0x6e4e2e]] as const)
    doll.tube([[x, -0.51, 0.34 + k * 0.12], [x * 1.3, -0.59, 0.36 + k * 0.12], [x * 1.6, -0.7 - k * 0.05, 0.33 + k * 0.15]], (q) => 0.02 * (1 + q * 0.2), { ...ribbon, sides: 4, seg: 5, out: [1, 0, 0], color: () => rgb(c) }, all)
  return doll
}

/** 어깨끈의 고리 둘씩: 책의 가운데에서 옆으로 떨어진 만큼과, 위 · 아래 고리의 높이 (몸의 길이로 옆, 책의 길이로 높이) */
const HOOK = { aside: 0.147, up: 0.2, low: -0.34 }
/** 책을 배낭처럼 등에 대고 어깨끈 둘로 맨다. 끈의 앞은 옷과 똑같이 따르고, 등 뒤에서 차츰 책의 고리를 따른다. 책이 떠나면 고리는 빈 채로 등에 눕는다 */
export function bookPack(): Doll {
  const doll = new Doll(0.012)
  doll.attach(book().bake(), SEAT.at, SEAT.turn, SEAT.size)
  const k = SEAT.size
  /** 등을 보는 표지에서 off(몸의 길이)만큼 뜬 자리를 책의 틀에서 */
  const face = (s: number, y: number, off: number): V3 => [BOOK.thick + off / k, y, WIDE / 2 - (s * HOOK.aside) / k]
  const hook = (s: number, y: number, off: number) => moved(SEAT.at, SEAT.turn, k)(...face(s, y, off))
  const on = (p: V3, h = 0.02) => onto(GARMENT, p, h)
  const strap = { sides: 6, flat: 0.34, grain: GRAIN.plain, color: (t: number) => STRAP.map((v) => v * (0.92 + 0.06 * Math.sin(t * 40))), gloss: 0.45, cap: true }
  const over: Follow = (x, y, z) => {
    const back = smoothstep(-0.13, -0.32, z)
    return [...cloth(x, y, z).map(([b, w]) => [b, w * (1 - back)] as const), [B.pack, back]]
  }
  const under: Follow = (x, y, z) => {
    const back = smoothstep(-0.08, -0.26, z)
    return [...trunk(x, y, z).map(([b, w]) => [b, w * (1 - back)] as const), [B.pack, back]]
  }
  const rings = new Doll(0.012 / k)
  for (const s of [1, -1]) {
    doll.tube([
      on([s * 0.137, 1.285, 0.224]), on([s * 0.134, 1.36, 0.215]), on([s * 0.137, 1.43, 0.19]), on([s * 0.143, 1.5, 0.15]), on([s * 0.149, 1.56, 0.07], 0.024),
      on([s * 0.149, 1.57, -0.03], 0.026), on([s * 0.147, 1.53, -0.11], 0.028), on([s * 0.147, 1.47, -0.17], 0.05), hook(s, HOOK.up + 0.05, 0.035), hook(s, HOOK.up - 0.01, 0.008),
    ], () => 0.046, { ...strap, seg: 26, out: [0, 0.2, 1] }, over)
    doll.tube([
      on([s * 0.134, 1.32, 0.225]), on([s * 0.15, 1.235, 0.219]), on([s * 0.19, 1.145, 0.16]), on([s * 0.224, 1.085, 0.06]), on([s * 0.222, 1.06, -0.04]),
      on([s * 0.17, 1.05, -0.13]), hook(s, HOOK.low - 0.07, 0.025), hook(s, HOOK.low, 0.008),
    ], () => 0.04, { ...strap, seg: 22, out: [s * 0.5, 0, 0.86] }, under)
    doll.add(place(block(0, 0, 0, 0.056, 0.026, 0.013, 0.006), on([s * 0.137, 1.3, 0.23], 0.034), [-0.1, s * 0.42, 0]), () => GOLD, { gloss: 1, glow: 0.2 }, trunk)
    // 고리는 책의 틀에서 빚어 표지에 납작하게 붙인다
    for (const y of [HOOK.up, HOOK.low]) rings.add(place(ring(0.05 / k, 0.016 / k), face(s, y, 0.012), [0, 0, Math.PI / 2]), () => GOLD, { gloss: 1, glow: 0.2 }, only(B.pack))
  }
  doll.attach(rings.bake(), SEAT.at, SEAT.turn, k)
  return doll
}
