import { ball, block, carve, clamp, Clay, GRAIN, join, lerp, lumpy, mix, noise, place, rgb, rng, rod, smoothstep, type Baked, type Color, type Paint, type Solid, type V3 } from './clay'
import { CORD, HAIR, VOID } from './straw'

/**
 * 밤숲의 수호자, 사슴뿔 현자. 오래된 이엉을 겹겹이 두른 구부정한 큰 짚탈이다. 나무로 깎은 사슴 얼굴에 버들가지를 엮은 뿔이 달렸고, 손은 나무뿌리다. 속은 비었다.
 * 미터로 빚는다. 앞이 +z, 땅이 y=0, 어깨까지 2.9, 뿔까지 4.7. 팔은 어깨에서 곧게 내린 채 빚고, 자세는 뼈로 만든다 (sage.ts).
 * 화면을 모른다: 워커에서 빚는다. 이 파일이 스스로 그 워커가 된다.
 */

// ===== 뼈 =====
/** 뼈의 번호. 둘씩 있는 것은 오른쪽(+x)이 앞 번호, 왼쪽이 그다음이다 */
export const BONE = { skirt: 0, waist: 1, head: 2, beard: 3, upper: 4, fore: 6, hand: 8, shoulder: 10 } as const
export const BONES = 12
/** 빚은 자리에서 뼈가 도는 가운데. 좌우는 s 로 가른다 (오른쪽 1, 왼쪽 -1) */
export const JOINT = {
  waist: [0, 1.45, 0.15] as V3,
  neck: [0, 2.75, 0.55] as V3,
  chin: [0, 2.62, 1.12] as V3,
  shoulder: (s: number): V3 => [s * 0.74, 2.42, 0.46],
}
/** 팔의 두 마디와, 손목에서 손끝까지 */
export const ARM = { upper: 1.15, fore: 1.15, hand: 0.66 }
/** 탈의 가운데 */
export const SKULL: V3 = [0, 3.02, 0.92]

/** 뼈에 묶인 현자 */
export interface SageModel extends Baked {
  /** 다발마다 묶인 자리와 번호. 0이면 뼈만 따르고, 음수면 속의 어둠이다. 쓰러질 때 다발은 이 자리를 축으로 눕는다 */
  piece: Float32Array
  /** 점마다 따르는 뼈 둘, 둘째의 몫, 묶인 데서 늘어진 정도 (0~1) */
  bone: Float32Array
  /** 앞에서부터 이만큼의 점까지만 그림자를 드리운다: 엮은 가지와 이끼 같은 잔것은 뒤에 모아 둔다 */
  cast: number
}
type Follow = (x: number, y: number, z: number) => readonly [bone: number, other: number, share: number]
const only = (bone: number): Follow => () => [bone, bone, 0]

/** 따로 빚은 조각들을 뼈에 묶어 하나로 모은다 */
class Sculpt {
  private readonly parts: { b: Baked; follow: Follow; layer: number; loose: boolean; tight: boolean; core: boolean; casts: boolean }[] = []
  /** layer 는 이엉의 층(쓰러질 때 아래층부터 쌓인다), loose 는 쓰러질 때 다발로 풀리는 것, tight 는 나부끼지 않는 것, core 는 속의 어둠 */
  put(b: Baked, follow: Follow, { layer = 0, loose = true, tight = false, core = false, casts = true } = {}) {
    this.parts.push({ b, follow, layer, loose, tight, core, casts })
  }
  out(): SageModel {
    const parts = [...this.parts.filter((p) => p.casts), ...this.parts.filter((p) => !p.casts)]
    const n = parts.reduce((a, p) => a + p.b.pos.length / 3, 0)
    const of = (size: number) => new Float32Array(n * size)
    const out = { pos: of(3), nor: of(3), col: of(3), dat: of(4), mat: of(4), piece: of(4), bone: of(4), idx: new Uint32Array(parts.reduce((a, p) => a + p.b.idx.length, 0)), cast: 0 }
    let [at, tri, sheaf] = [0, 0, 0]
    for (const { b, follow, layer, loose, tight, core, casts } of parts) {
      const count = b.pos.length / 3
      out.pos.set(b.pos, at * 3)
      out.nor.set(b.nor, at * 3)
      out.col.set(b.col, at * 3)
      out.dat.set(b.dat, at * 4)
      out.mat.set(b.mat, at * 4)
      let most = 0
      for (let i = 0; i < count; i++) {
        const [x, y, z] = [b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!]
        const [px, py, pz, id] = b.piece ? [b.piece[i * 4]!, b.piece[i * 4 + 1]!, b.piece[i * 4 + 2]!, b.piece[i * 4 + 3]!] : [0, 0, 0, 0]
        // 다발의 번호가 조각끼리 겹치지 않게 이어 센다
        most = Math.max(most, id)
        out.piece.set([px, py, pz, core ? -1 : loose && id ? id + sheaf : 0], (at + i) * 4)
        out.mat[(at + i) * 4 + 3] = layer
        out.bone.set([...follow(x, y, z), id && !tight ? smoothstep(0.1, 1.15, Math.hypot(x - px, y - py, z - pz)) : 0], (at + i) * 4)
      }
      for (let i = 0; i < b.idx.length; i++) out.idx[tri + i] = b.idx[i]! + at
      sheaf += most
      at += count
      tri += b.idx.length
      if (casts) out.cast = tri
    }
    return out
  }
}

// ===== 빛깔 =====
interface Coat {
  root: Color
  mid: Color
  tip: Color
  gloss: number
  grain: number
}
const THATCH: Coat = { root: rgb(0x4a3e2a), mid: rgb(0x93835e), tip: rgb(0xc2b184), gloss: 0.22, grain: GRAIN.straw }
const BEARD: Coat = { root: rgb(0x474530), mid: rgb(0x7d7c5c), tip: rgb(0xa9a37c), gloss: 0.1, grain: GRAIN.straw }
const MOSS: Coat = { ...HAIR.moss, grain: GRAIN.moss }
/** 이엉 속 그늘: 까맣게 두면 짚더미에 구멍이 뚫린 것으로 보인다 */
const HOLLOW = THATCH.root.map((v) => v * 0.45)
const ROOT = rgb(0x6d5540)
const ROOT_DARK = rgb(0x33261d)
const WITHE = rgb(0x8d6a45)
const WITHE_PALE = rgb(0xd0b083)
const OAK = rgb(0xa9835a)
const OAK_DARK = rgb(0x5c4028)
const LICHEN = rgb(0x8fa07a)
/** 눈의 빛. 적의 불과 같은 청록이다 */
const EYE = rgb(0x49ead2)

const TURN = Math.PI * 2
const SIDES = [1, -1] as const

/** 얼마나 곱게 빚나. 느린 기기에서는 다발의 수와 면을 줄이고, 줄인 만큼 다발을 굵게 한다 */
interface Fine {
  layers: readonly number[]
  width: number
  /** 다발의 면: 둘레와, 끝에서 갈라진 갈래의 수 · 둘레 */
  sheaf: readonly [sides: number, ends: number, endSides: number]
  moss: number
  hood: number
  beard: number
  sleeves: readonly number[]
  cape: number
  /** 엮은 뿔: 가로로 엮은 줄의 수, 가지의 둘레 */
  weave: readonly [rows: number, sides: number]
  root: number
  face: number
}
const HIGH: Fine = { layers: [34, 27, 23, 17, 12], width: 0.56, sheaf: [7, 3, 4], moss: 20, hood: 13, beard: 13, sleeves: [8, 8, 8], cape: 9, weave: [7, 4], root: 7, face: 0.036 }
const LOW: Fine = { layers: [26, 21, 17, 13, 9], width: 0.73, sheaf: [5, 2, 3], moss: 12, hood: 9, beard: 9, sleeves: [7, 7], cape: 6, weave: [4, 3], root: 5, face: 0.044 }

/** 이엉 한 다발: 골이 진 묶음이 끝에서 몇 갈래로 갈라진다. 첫 점이 묶인 자리다 */
function sheaf(C: Clay, pts: V3[], r: number, coat: Coat, out: V3, R: () => number, [sides, ends, endSides]: Fine['sheaf'], ao0 = 0.3) {
  const bright = 0.8 + R() * 0.42
  const color = (t: number) => mix(mix(coat.root, coat.mid, t * 2.6), coat.tip, (t - 0.55) * 1.7).map((v) => v * bright)
  const ao = (t: number) => lerp(ao0, 1, clamp(t * 1.7))
  const skin = { grain: coat.grain, gloss: coat.gloss, out }
  C.begin(pts[0]!)
  C.tube(pts, (t) => r * (0.55 + 0.75 * Math.sin(clamp(t * 1.25 + 0.12) * 2.2)) * (t > 0.72 ? Math.max(0.05, 1 - ((t - 0.72) / 0.28) ** 1.5) : 1), { ...skin, sides, seg: 4, lobes: sides > 5 ? 3 : 0, amp: 0.13, twist: 0.8, flat: 0.62, color, ao, trans: 0.12 })
  const at = (t: number): V3 => {
    const q = Math.min(pts.length - 1.001, t * (pts.length - 1))
    const i = Math.floor(q)
    return [0, 1, 2].map((k) => lerp(pts[i]![k]!, pts[i + 1]![k]!, q - i)) as V3
  }
  const [mid, tip] = [at(0.5), at(1)]
  const along: V3 = [tip[0] - mid[0], tip[1] - mid[1], tip[2] - mid[2]]
  const side: V3 = [along[1] * out[2] - along[2] * out[1], along[2] * out[0] - along[0] * out[2], along[0] * out[1] - along[1] * out[0]]
  const wide = Math.hypot(...side) || 1
  for (let i = 0; i < ends; i++) {
    const w = (i / (ends - 1) - 0.5) * 2 + (R() - 0.5) * 0.4
    const more = R() * 0.34 - 0.03
    const lift = (R() - 0.3) * r * 0.9
    const off = (p: V3, s: number, o: number): V3 => [0, 1, 2].map((k) => p[k]! + (side[k]! / wide) * s + out[k]! * o) as V3
    const end: V3 = [tip[0] + along[0] * more, tip[1] + along[1] * more, tip[2] + along[2] * more]
    C.tube([off(at(0.44), w * r * 0.45, r * 0.25), off(at(0.76), w * r * 0.78, r * 0.32), off(end, w * r * 1.55, lift)], (t) => r * 0.46 * (t < 0.6 ? 0.8 + t * 0.3 : (1 - (t - 0.6) / 0.4) * 0.98) + 0.004, { ...skin, sides: endSides, seg: 2, flat: 0.75, color: (t) => color(0.45 + t * 0.55), ao: (t) => ao(0.4 + t * 0.6), trans: 0.15 })
  }
}

// ===== 몸 =====
/** 이엉의 다섯 층 (아래부터): 묶인 높이, 그 자리의 굵기, 늘어진 길이, 허리를 숙일 때 따라가는 몫 */
const LAYERS = [
  { y: 1.1, r: 1.0, len: 1.16, share: 0 },
  { y: 1.68, r: 0.96, len: 0.92, share: 0.35 },
  { y: 2.16, r: 0.82, len: 0.8, share: 0.75 },
  { y: 2.56, r: 0.62, len: 0.68, share: 1 },
  { y: 2.86, r: 0.36, len: 0.52, share: 1 },
] as const
/** 선 몸이 구부정하게 앞으로 휜 거리 */
const hunch = (y: number) => 0.42 * Math.max(0, y / 2.86) ** 1.5
const torso = (share: number): Follow => () => [BONE.skirt, BONE.waist, share]

function body(S: Sculpt, fine: Fine) {
  const R = rng(7)
  LAYERS.forEach(({ y, r: r0, len, share }, L) => {
    const C = new Clay(0.05)
    const count = fine.layers[L]!
    for (let i = 0; i < count; i++) {
      const a = ((i + (L % 2) * 0.5) / count) * TURN + (R() - 0.5) * 0.22
      const [ca, sa] = [Math.sin(a), Math.cos(a)]
      const l = len * (0.88 + R() * 0.24)
      const out = l * (0.36 + R() * 0.1)
      const drop = Math.sqrt(l * l - out * out)
      const p = (t: number): V3 => {
        const rad = r0 + out * (t < 0.5 ? t * 1.25 : 0.625 + (t - 0.5) * 0.75)
        const h = Math.max(L ? 0 : 0.03 + (i % 3) * 0.02, y - drop * t)
        return [ca * rad, h, sa * rad + hunch(h)]
      }
      sheaf(C, [p(0), p(0.33), p(0.66), p(1)], ((TURN * r0) / count) * fine.width * (0.92 + R() * 0.2), THATCH, [ca, 0.25, sa], R, fine.sheaf, L ? 0.32 : 0.25)
    }
    S.put(C.bake(), torso(share), { layer: L })
  })
  // 속의 어둠: 다발 사이로 비친다. 성나면 여기서 청록이 샌다
  const core = new Clay(0.05)
  core.tube([[0, 0.12, 0], ...LAYERS.map(({ y }): V3 => [0, y - 0.05, hunch(y)])], (t) => lerp(1.16, 0.3, t), { sides: 10, seg: 6, grain: GRAIN.straw, color: () => HOLLOW, ao: () => 0.2, gloss: 0 })
  S.put(core.bake(), (_x, y) => [BONE.skirt, BONE.waist, smoothstep(0.8, 2.3, y)], { core: true })
  // 가슴을 동여맨 끈. 네 토막으로 이어 두어, 쓰러질 때 끊어져 떨어진다
  const cord = new Clay(0.05)
  const [cy, cr] = [LAYERS[2].y - 0.115, LAYERS[2].r + 0.098]
  for (const k of [0, 1]) for (let j = 0; j < 4; j++) {
    const on = (t: number): V3 => {
      const a = ((j + t) / 4) * TURN + k
      return [Math.sin(a) * cr, cy + 0.012 + k * 0.058 + Math.sin(a * 2 + k) * 0.012, Math.cos(a) * cr + hunch(cy)]
    }
    cord.begin(on(0.5))
    cord.tube(Array.from({ length: 6 }, (_, i) => on(i / 5)), () => 0.036, { sides: 4, seg: 5, lobes: 2, amp: 0.2, twist: 22, out: [0, 1, 0], grain: GRAIN.plain, color: () => CORD, gloss: 0.1 })
  }
  S.put(cord.bake(), torso(0.75), { layer: 2, tight: true, casts: false })
  // 어깨와 등을 덮은 이끼. 앞은 비워 수염과 얼굴이 보이게 한다
  const moss = new Clay(0.05)
  for (let i = 0; i < fine.moss; i++) {
    const a = 1.05 + (i / (fine.moss - 1)) * (TURN - 2.1)
    const y = 2.74 - 0.16 * (i % 3)
    const [c, s, r, z] = [Math.sin(a), Math.cos(a), 0.42 + 0.1 * (i % 3), hunch(y)]
    sheaf(moss, [[c * r * 0.7, y + 0.12, z + s * r * 0.7], [c * r * 1.3, y - 0.05, z + s * r * 1.3], [c * r * 1.7, y - 0.32, z + s * r * 1.7], [c * r * 1.85, y - 0.62 - R() * 0.2, z + s * r * 1.85]], 0.15 * (20 / fine.moss) ** 0.5, MOSS, [c, 0.4, s], R, fine.sheaf, 0.4)
  }
  S.put(moss.bake(), torso(1), { layer: 4, casts: false })
}

// ===== 팔 =====
/** 꼬인 뿌리 한 가닥 */
const root = (C: Clay, pts: V3[], from: number, to: number, seed: number, sides: number, seg = pts.length * 3) =>
  C.tube(pts, (t) => lerp(from, to, t ** 0.8) * (1 + 0.16 * Math.sin(t * 17 + seed * 3)), { sides, seg, lobes: sides > 5 ? 3 : 0, amp: 0.2, twist: 9, grain: GRAIN.bark, around: 1.2, color: (t) => mix(ROOT_DARK, ROOT, 0.35 + 0.65 * noise(t * 7, seed, 1, 5) + t * 0.2), gloss: 0.12, cap: true })

/** 팔 하나: 뿌리 셋을 꼰 팔, 굵은 손가락 넷, 팔꿈치까지 덮은 짚 소매, 어깨를 덮어 팔로 넘어가는 짚 */
function arm(S: Sculpt, s: 1 | -1, fine: Fine) {
  const R = rng(s * 3 + 40)
  const k = s > 0 ? 0 : 1
  const [sx, sy, sz] = JOINT.shoulder(s)
  const [elbow, wrist] = [sy - ARM.upper, sy - ARM.upper - ARM.fore]
  const bent: Follow = (_x, y) =>
    y > (elbow + wrist) / 2
      ? [BONE.upper + k, BONE.fore + k, smoothstep(elbow + 0.2, elbow - 0.2, y)]
      : [BONE.fore + k, BONE.hand + k, smoothstep(wrist + 0.14, wrist - 0.1, y)]
  const C = new Clay(0.05, false)
  for (let i = 0; i < 3; i++) root(C, Array.from({ length: 9 }, (_, j): V3 => {
    const t = j / 8
    const a = t * 6 + i * 2.094
    const r = 0.105 - t * 0.035
    return [sx + Math.cos(a) * r, lerp(sy + 0.1, wrist - 0.04, t), sz + Math.sin(a) * r]
  }), 0.125, 0.088, s + i + 7, fine.root, fine.root > 5 ? 18 : 12)
  // 손바닥이 뒤(-z)를 보게 늘어뜨린다. 손가락은 손바닥 쪽으로 조금 굽었다
  const fingers = [[-0.31, -0.55], [-0.11, -0.66], [0.13, -0.65], [0.35, -0.5]] as const
  fingers.forEach(([x, y], j) => root(C, [[sx, wrist + 0.06, sz], [sx + s * x * 0.62, wrist + y * 0.42, sz + 0.09], [sx + s * x, wrist + y * 0.8, sz + 0.03], [sx + s * x * 1.08, wrist + y, sz - 0.09]], 0.088, 0.024, s + j + 12, Math.max(4, fine.root - 1), fine.root > 5 ? 7 : 5))
  S.put(C.bake(), bent)

  const sleeve = new Clay(0.05, false)
  fine.sleeves.forEach((count, L) => {
    const from = -0.02 - (L * 0.66) / fine.sleeves.length
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TURN + L
      const [c, z, r, l, y] = [Math.cos(a), Math.sin(a), 0.25 - L * 0.02, 0.78 + R() * 0.12, sy + from]
      const p = (out: number, down: number): V3 => [sx + c * r * out, y - down, sz + z * r * out]
      sheaf(sleeve, [p(0.6, -0.06), p(1.05, l * 0.33), p(1.25, l * 0.68), p(1.42, l)], (0.112 * 8) / count, THATCH, [c, 0.15, z], R, fine.sheaf, 0.35)
    }
  })
  // 소매는 쓰러진 뒤에도 팔을 두르고 남는다
  S.put(sleeve.bake(), (_x, y) => [BONE.upper + k, BONE.fore + k, 0.75 * smoothstep(elbow + 0.3, elbow - 0.25, y)], { loose: false })

  const cape = new Clay(0.05, false)
  for (let i = 0; i < fine.cape; i++) {
    const u = (i / (fine.cape - 1) - 0.5) * 2
    const w = Math.abs(u)
    sheaf(cape, [[sx - s * 0.36, sy + 0.2 - w * 0.1, sz + u * 0.32], [sx - s * 0.02, sy + 0.27 - w * 0.14, sz + u * 0.36], [sx + s * 0.25, sy - 0.02 - w * 0.12, sz + u * 0.35], [sx + s * 0.34, sy - 0.62 - R() * 0.14, sz + u * 0.34]], (0.132 * 9) / fine.cape, i % 4 === 1 ? MOSS : THATCH, [s * 0.5, 1, u * 0.5], R, fine.sheaf, 0.4)
  }
  S.put(cape.bake(), only(BONE.shoulder + k), { layer: 3 })
}

// ===== 머리 =====
/** 탈의 자리로 옮긴다 */
const onSkull = ([x, y, z]: V3): V3 => [x + SKULL[0], y + SKULL[1], z + SKULL[2]]

/** 참나무 널에 새긴 사슴 얼굴: 긴 눈구멍, 길고 굽은 콧등, 까만 코. 입은 수염이 덮는다 */
function face(S: Sculpt, fine: Fine) {
  const K = 1.12
  const slits = SIDES.map((s) => place(ball(0, 0, 0, 0.15, 0.05, 0.3), [s * 0.215, 0.13, 0.22], [0, s * 0.25, s * -0.24]))
  const board: Solid = {
    d: (x, y, z) => {
      const w = 0.5 - 0.1 * smoothstep(0.1, -0.7, y) - 0.05 * smoothstep(0.3, 0.75, y)
      return (Math.hypot(x / w, y / 0.8, z / 0.26) - 1) * 0.24 + 0.01 * Math.sin(Math.atan2(y, x) * 11)
    },
    box: [-0.56, -0.86, -0.3, 0.56, 0.86, 0.3],
  }
  const carved = join(0.07, board, rod([0, 0.3, 0.22], 0.05, [0, 0, 0.33], 0.072), rod([0, 0, 0.33], 0.072, [0, -0.22, 0.38], 0.112), ...SIDES.flatMap((s) => [rod([s * 0.05, 0.27, 0.25], 0.055, [s * 0.38, 0.22, 0.16], 0.04), rod([s * 0.18, -0.06, 0.22], 0.07, [s * 0.34, -0.12, 0.13], 0.05)]))
  const paint: Paint = (x, y, z) => {
    const d = Math.min(...slits.map((h) => h.d(x, y, z)))
    if (d < 0.008) return VOID
    const nose = Math.hypot(x / 0.115, (y + 0.215) / 0.075)
    if (z > 0.33 && nose < 1.15) return mix(rgb(0x120d0a), rgb(0x2e221a), smoothstep(0.35, 1.1, nose) * noise(x * 9, y * 9, z * 9, 2))
    let c = mix(OAK_DARK, OAK, 0.25 + noise(x * 5, y * 1.6, z * 4, 6) * 1.1)
    if (Math.hypot(x / 0.5, y / 0.8) > 0.94) c = mix(c, OAK_DARK, 0.7)
    // 이마의 나이테 주름, 뺨에 낀 지의류, 이마에서 내려온 갈라진 금
    if (y > 0.36) c = mix(c, OAK_DARK, 0.75 * smoothstep(0.014, 0.004, Math.abs((((y + 0.48 * x * x) * 9) % 1) - 0.5) * 0.11))
    const li = noise(x * 6 + 3, y * 6, z * 3, 12) * smoothstep(0.16, 0.42, Math.abs(x)) + 0.12 * smoothstep(0.2, 0.7, y)
    if (li > 0.36) c = mix(c, LICHEN, 0.75 * smoothstep(0.36, 0.46, li))
    if (y > 0.18) c = mix(c, ROOT_DARK, 0.9 * smoothstep(0.013, 0.004, Math.abs(x + 0.1 + 0.05 * Math.sin(y * 9) + 0.02 * Math.sin(y * 31))) * smoothstep(0.18, 0.34, y))
    return c.map((v) => v * lerp(0.2, 1, smoothstep(0.008, 0.05, d)))
  }
  const grown = (s: Solid): Solid => ({ d: (x, y, z) => s.d((x - SKULL[0]) / K, (y - SKULL[1]) / K, (z - SKULL[2]) / K) * K, box: s.box.map((v, i) => v * K + SKULL[i % 3]!) })
  const local = (f: Paint): Paint => (x, y, z, a, b, c) => f((x - SKULL[0]) / K, (y - SKULL[1]) / K, (z - SKULL[2]) / K, a, b, c)
  const C = new Clay(fine.face, false)
  // 뒤는 반듯하게 잘라 낸다: 볏과 이엉에 덮여 보이지 않는다
  C.add(grown(carve(0.02, carved, block(0, 0, -1.02, 2, 2, 1, 0.01), ...slits)), local(paint), { grain: GRAIN.wood, uv: (x, y) => [x - SKULL[0], y - SKULL[1]], gloss: 0.18 })
  S.put(C.bake(), only(BONE.head))
  // 눈: 기를 모으거나 성나면 켜진다. 빛나는 정도(dat.z)가 2를 넘는 점은 셰이더가 눈으로 안다
  const E = new Clay(0.028, false)
  for (const s of SIDES) E.add(grown(place(ball(0, 0, 0, 0.185, 0.062, 0.022), [s * 0.215, 0.13, 0.13], [0, s * 0.25, s * -0.24])), () => EYE, { glow: 3, gloss: 0, shade: 1 })
  const eyes = E.bake()
  for (let i = 0; i < eyes.dat.length; i += 4) eyes.dat[i] = 1
  S.put(eyes, only(BONE.head), { casts: false })
  // 나무껍질로 만 사슴 귀
  for (const s of SIDES) {
    const ear = carve(0.02, ball(0.34, 0.02, 0, 0.36, 0.15, 0.055), ball(0.36, 0.02, 0.055, 0.27, 0.095, 0.05))
    const e = new Clay(fine.face * 1.15, false)
    const flipped: Solid = { d: (x, y, z) => ear.d(x * s, y, z), box: s > 0 ? ear.box : [-ear.box[3]!, ear.box[1]!, ear.box[2]!, -ear.box[0]!, ear.box[4]!, ear.box[5]!] }
    e.add(place(flipped, onSkull([s * 0.46, 0.36, -0.06]), [0.1, s * 0.35, s * -0.42]), (x, y, z, _a, _b, c) => {
      const n = noise(x * 3, y * 9, z * 6, 4)
      return c > 0.45 && Math.abs(x) < 1.15 ? mix(rgb(0x3a261a), OAK_DARK, n) : mix(ROOT_DARK, WITHE, 0.3 + n * 0.7)
    }, { grain: GRAIN.bark, uv: (x, y) => [y, x], gloss: 0.1 })
    S.put(e.bake(), only(BONE.head))
  }
}

/** 버들가지로 엮은 넓적한 뿔 한쪽 */
function antler(S: Sculpt, s: 1 | -1, fine: Fine) {
  const [rows, sides] = fine.weave
  const rich = rows > 5
  const at = ([x, y, z]: V3): V3 => onSkull([s * (x + 0.3), y + 0.66, z - 0.06])
  const twig = (C: Clay, pts: V3[], r0: number, r1: number, seg: number, color = WITHE, n = sides) =>
    C.tube(pts.map(at), (t) => lerp(r0, r1, t), { sides: n, seg, grain: GRAIN.straw, color: (t) => mix(color, WITHE_PALE, t ** 2 * 0.8).map((v) => v * (0.8 + 0.25 * Math.sin(t * 40))), gloss: 0.25, cap: n > 3 })
  const C = new Clay(0.05, false)
  // 굵은 줄기: 가지 셋을 꼰 것
  const stem: V3[] = [[0, -0.06, 0], [0.22, 0.3, -0.08], [0.52, 0.52, -0.1], [0.86, 0.72, -0.04]]
  for (let i = 0; i < 3; i++) twig(C, Array.from({ length: 12 }, (_, k): V3 => {
    const z = (k / 11) * 2.999
    const j = Math.min(2, Math.floor(z))
    const a = (k / 11) * 11 + i * 2.094
    const p = [0, 1, 2].map((d) => lerp(stem[j]![d]!, stem[j + 1]![d]!, z - j)) as V3
    return [p[0] - Math.sin(a) * 0.045, p[1] + Math.sin(a) * 0.045, p[2] + Math.cos(a) * 0.055]
  }), 0.066, 0.05, rich ? 20 : 14, WITHE, sides + 1)
  // 부챗살: 끝이 저마다 뾰족하게 선다
  const N = 8
  const on = (i: number, t: number): V3 => {
    const back = 1 - i / (N - 1)
    const a = lerp(-0.1, 1.95, i / (N - 1))
    const l = 0.92 + 0.26 * Math.sin(i * 2.1 + 1) + (i === 3 ? 0.15 : 0)
    const from: V3 = [lerp(0.34, 0.9, back), lerp(0.44, 0.7, back), -0.07]
    const to: V3 = [0.62 + Math.cos(a) * l * 1.05, 0.62 + Math.sin(a) * l * 1.18, 0.02 + 0.22 * Math.sin(i * 0.9)]
    const h = Math.sin(t * Math.PI)
    return [lerp(from[0], to[0], t) + 0.06 * h * (i / (N - 1) - 0.3), lerp(from[1], to[1], t) - 0.05 * h, lerp(from[2], to[2], t) - 0.1 * h]
  }
  for (let i = 0; i < N; i++) twig(C, [on(i, 0), on(i, 0.33), on(i, 0.66), on(i, 1)], 0.05, 0.014, rich ? 7 : 5)
  S.put(C.bake(), only(BONE.head))
  // 가로로 엮은 줄: 앞뒤로 번갈아 지난다. 성기게 엮을 때는 줄을 굵게 한다
  const W = new Clay(0.05, false)
  for (let r = 0; r < rows; r++) {
    const t = 0.1 + (r * 0.31) / (rows - 1)
    const pts: V3[] = []
    for (let k = 0; k <= (N - 1) * 2; k++) {
      const i = Math.min(N - 2, Math.floor(k / 2))
      const [a, b, f] = [on(i, t), on(i + 1, t), k / 2 - i]
      pts.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f) + Math.cos((k / 2 + r) * Math.PI) * 0.042])
    }
    const thick = 0.029 * (7 / rows) ** 0.6
    twig(W, pts, thick, thick, (N - 1) * (rich ? 4 : 2), mix(WITHE, ROOT_DARK, 0.25 + 0.2 * (r % 2)))
  }
  S.put(W.bake(), only(BONE.head), { casts: false })
  // 가지에 걸린 이끼
  const M = new Clay(0.05, false)
  const R = rng(77)
  for (let i = 0; i < 5; i++) {
    const p = on(i + 1, 0.12 + (i % 3) * 0.1)
    const l = 0.24 + R() * 0.3
    if (!rich && i % 2) continue
    sheaf(M, [at([p[0] - 0.05, p[1] + 0.03, p[2]]), at([p[0], p[1] + 0.02, p[2] + 0.09]), at([p[0] + 0.03, p[1] - l * 0.5, p[2] + 0.1]), at([p[0] + 0.02, p[1] - l, p[2] + 0.08])], rich ? 0.055 : 0.075, MOSS, [0, 0.3, 1], R, fine.sheaf, 0.5)
  }
  // 머리에 붙은 다발은 쓰러질 때 풀리지 않고 머리를 따라간다
  S.put(M.bake(), only(BONE.head), { loose: false, casts: false })
}

/** 뿔의 밑동을 동여맨 볏과, 길게 늘어진 이끼 빛 수염 */
function hair(S: Sculpt, fine: Fine) {
  const R = rng(19)
  const hood = new Clay(0.05, false)
  for (let i = 0; i < fine.hood; i++) {
    const a = (i / (fine.hood - 1) - 0.5) * 2.6
    const [c, k] = [Math.sin(a), Math.cos(a)]
    sheaf(hood, [onSkull([c * 0.34, 0.62 + k * 0.12, -0.1]), onSkull([c * 0.52, 0.66 + k * 0.34, -0.34]), onSkull([c * 0.56, 0.42 + k * 0.3, -0.72]), onSkull([c * 0.6, k * 0.3, -0.84])], (0.11 * 13) / fine.hood, i % 3 ? THATCH : MOSS, [c, 1, 0], R, fine.sheaf, 0.45)
  }
  S.put(hood.bake(), only(BONE.head), { loose: false })
  const beard = new Clay(0.05, false)
  const [, cy, cz] = JOINT.chin
  for (let i = 0; i < fine.beard; i++) {
    const u = (i / (fine.beard - 1) - 0.5) * 2
    const l = 1.7 * (1 - 0.45 * Math.abs(u)) * (0.9 + R() * 0.2)
    const [x, z] = [u * 0.36, cz - Math.abs(u) * 0.14]
    sheaf(beard, [[x, cy + Math.abs(u) * 0.28, z], [x * 1.04, cy - l * 0.33, z + 0.1], [x * 0.92 + u * 0.05, cy - l * 0.68, z + 0.2], [x * 0.72 + u * 0.1, cy - l, z + 0.3]], (0.09 * 13) / fine.beard, BEARD, [u * 0.3, 0, 1], R, fine.sheaf, 0.45)
  }
  S.put(beard.bake(), only(BONE.beard), { loose: false, casts: false })
}

/** 다 빚은 현자. coarse 가 1보다 크면(느린 기기) 성기고 굵게 빚는다 */
export function bakeSage(coarse = 1): SageModel {
  const fine = coarse > 1 ? LOW : HIGH
  const S = new Sculpt()
  body(S, fine)
  for (const s of SIDES) arm(S, s, fine)
  face(S, fine)
  for (const s of SIDES) antler(S, s, fine)
  hair(S, fine)
  return S.out()
}

// ===== 땅에서 솟는 것 =====
const SOIL = rgb(0x5b656f)
const SOIL_DEEP = rgb(0x231c17)
const STONE = rgb(0x8d9093)
const STONE_DARK = rgb(0x5c6066)

/** 현자의 기술이 땅에서 끌어내는 것들. 저마다 하나씩 빚어 여러 자리에 찍는다 (roots.ts) */
export interface GroundModels {
  /** 땅을 뚫고 나온 뿌리 하나. 땅 위로 키 1, 끝이 앞(+z)으로 휜다 */
  thorn: Baked
  /** 깨져 들린 흙판. 바깥 모서리(원점)가 붙어 있고 안(-z)으로 1만큼 뻗는다 */
  slab: Baked
  /** 땅에서 뜯긴 바위. 가운데가 원점이고 높이가 1쯤이다. 밑에 흙과 끊긴 뿌리가 달렸다 */
  rock: Baked
}

export function bakeGround(coarse = 1): GroundModels {
  const rich = coarse <= 1
  const T = new Clay(0.05, false)
  T.tube(
    Array.from({ length: 8 }, (_, i): V3 => {
      const t = i / 7
      return [0.1 * Math.sin(t * 3.6), -0.25 + 1.25 * (Math.sin(t * 1.75) / Math.sin(1.55)), 0.4 * t ** 1.5]
    }),
    (t) => lerp(0.145, 0.006, t ** 0.9) * (1 + 0.14 * Math.sin(t * 15)),
    // 갓 솟은 뿌리는 밑동에 청록이 배어 있다
    { sides: rich ? 7 : 5, seg: rich ? 12 : 8, lobes: rich ? 3 : 0, amp: 0.2, twist: 7, grain: GRAIN.bark, around: 1.2, color: (t) => mix(mix(ROOT_DARK, ROOT, 0.5 + t), rgb(0x2fbfae), 0.6 * smoothstep(0.55, 0.2, t)), gloss: 0.15 },
  )

  // 흙판: 모난 조각 하나. 윗면은 다져진 흙, 옆과 밑은 젖은 속흙이다
  const rim = [[-0.52, 0], [0.5, 0.03], [0.58, -0.56], [0.14, -1], [-0.44, -0.82]] as const
  const S = { pos: [] as number[], nor: [] as number[], col: [] as number[], dat: [] as number[], mat: [] as number[], idx: [] as number[] }
  const facet = (pts: V3[], c: Color) => {
    const [a, b, d] = [pts[0]!, pts[1]!, pts[2]!]
    const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]] as [V3, V3]
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(...n)
    const first = S.pos.length / 3
    for (const p of pts) {
      S.pos.push(...p)
      S.nor.push(...n.map((k) => k / l))
      S.col.push(...c)
      S.dat.push(1, 0, 0, 0.06)
      S.mat.push(GRAIN.moss, p[0], p[2], 0)
    }
    for (let i = 2; i < pts.length; i++) S.idx.push(first, first + i - 1, first + i)
  }
  const top = rim.map(([x, z]): V3 => [x * 0.94, 0.05 + 0.03 * Math.sin(x * 9 + z * 5), -0.04 + z * 0.94])
  const low = rim.map(([x, z]): V3 => [x, -0.1, z])
  facet(top, SOIL)
  facet([...low].reverse(), SOIL_DEEP)
  rim.forEach((_, i) => {
    const j = (i + 1) % rim.length
    facet([low[i]!, low[j]!, top[j]!, top[i]!], mix(SOIL_DEEP, SOIL, 0.35))
  })

  const R = rng(61)
  const cuts = Array.from({ length: 13 }, () => {
    const [u, a] = [R() * 2 - 1, R() * TURN]
    const r = Math.sqrt(1 - u * u)
    return [Math.cos(a) * r, u, Math.sin(a) * r, 0.38 + R() * 0.2] as const
  })
  const body: Solid = {
    d: (x, y, z) => Math.max(Math.hypot(x, y * 1.12, z) - 0.62, ...cuts.map(([a, b, c, d]) => x * a * 0.92 + y * b + z * c * 0.95 - d)),
    box: [-0.64, -0.6, -0.64, 0.64, 0.6, 0.64],
  }
  const K = new Clay(rich ? 0.075 : 0.11, false)
  K.add(lumpy(body, 0.018, 5, 2), (x, y, z) => {
    const n = noise(x * 5, y * 5, z * 5, 3)
    return y < -0.14 + n * 0.16 ? mix(SOIL_DEEP, rgb(0x4a3a2c), n) : mix(STONE_DARK, STONE, 0.2 + n)
  }, { grain: GRAIN.cloth, gloss: 0.08 })
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TURN + R() * 0.7
    const [c, s, r, l] = [Math.cos(a), Math.sin(a), 0.14 + R() * 0.2, 0.28 + R() * 0.3]
    root(K, [[c * r, -0.3, s * r], [c * r * 1.3, -0.42 - l * 0.4, s * r * 1.3], [c * r * 1.1 + 0.06, -0.42 - l, s * r * 1.2]], 0.045, 0.008, i, 4, 4)
  }
  // 위에 얹힌 이끼
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TURN + R() * 0.8
    const [c, s, r] = [Math.cos(a), Math.sin(a), 0.1 + R() * 0.12]
    sheaf(K, [[c * r, 0.4, s * r], [c * (r + 0.14), 0.46, s * (r + 0.14)], [c * (r + 0.28), 0.36, s * (r + 0.28)], [c * (r + 0.36), 0.14, s * (r + 0.36)]], 0.1, MOSS, [c, 1, s], R, rich ? HIGH.sheaf : LOW.sheaf, 0.5)
  }
  const flat = (b: Baked): Baked => ({ pos: b.pos, nor: b.nor, col: b.col, dat: b.dat, mat: b.mat, idx: b.idx })
  return {
    thorn: flat(T.bake()),
    slab: { pos: new Float32Array(S.pos), nor: new Float32Array(S.nor), col: new Float32Array(S.col), dat: new Float32Array(S.dat), mat: new Float32Array(S.mat), idx: new Uint32Array(S.idx) },
    rock: flat(K.bake()),
  }
}

// ===== 워커 =====
/** 워커가 빚어 보내는 것 */
export interface SageKit {
  sage: SageModel
  ground: GroundModels
}
/** 이 이름으로 연 워커에서만 듣는다: 그리는 쪽과 시험도 이 파일을 읽는다 */
export const WORKER = 'sage'
if (typeof document === 'undefined' && (globalThis as { name?: string }).name === WORKER)
  addEventListener('message', (e: MessageEvent<number>) => {
    const made: SageKit = { sage: bakeSage(e.data), ground: bakeGround(e.data) }
    const lists = [made.sage, ...Object.values(made.ground)].flatMap((m: Baked) => Object.values(m).filter((v) => ArrayBuffer.isView(v)))
    postMessage(made, { transfer: lists.map((v) => v.buffer) })
  })
