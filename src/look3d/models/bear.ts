import { ball, block, carve, clamp, Clay, GRAIN, join, lerp, lumpy, mix, noise, place, rgb, rng, rod, smoothstep, type Baked, type Color, type Paint, type Solid, type V3 } from './clay'
import { HAIR, VOID } from './straw'

/**
 * 곰: 짚 다발을 덮은 큰 몸에 나무로 깎은 얼굴, 어깨에는 이끼가 앉았다. 네 발로 선 채 빚고 +z 를 본다. 길이는 미터 그대로다.
 * 다른 짚탈과 달리 뼈를 따라 움직인다: 점마다 뼈 둘과 그 몫을 갖는다. 뼈를 놓는 것은 bear.ts (look3d) 의 몫이다.
 */

/** 뼈의 번호 */
export const BONE = { hip: 0, chest: 1, head: 2, jaw: 3, armL: 4, foreL: 5, pawL: 6, armR: 7, foreR: 8, pawR: 9, legL: 10, shinL: 11, footL: 12, legR: 13, shinR: 14, footR: 15 } as const
export const BONES = 16
/** 선 자세에서 뼈가 도는 자리. 왼쪽은 s 가 1 */
export const PIVOT = {
  hip: [0, 1.62, -1.15] as V3,
  chest: [0, 1.75, -0.25] as V3,
  head: [0, 2.3, 1.35] as V3,
  jaw: [0, 2.1, 2.2] as V3,
  arm: (s: number): V3 => [s * 0.72, 1.95, 0.8],
  fore: (s: number): V3 => [s * 0.86, 1.08, 0.72],
  paw: (s: number): V3 => [s * 0.86, 0.34, 0.95],
  leg: (s: number): V3 => [s * 0.62, 1.5, -1.3],
  shin: (s: number): V3 => [s * 0.76, 0.86, -1.0],
  foot: (s: number): V3 => [s * 0.78, 0.3, -1.35],
}
export type Follow = (x: number, y: number, z: number) => readonly (readonly [bone: number, part: number])[]
export interface BakedBear extends Baked {
  /** 점마다 뼈 둘과 그 몫 [뼈, 뼈, 몫, 몫] */
  skin: Float32Array
}

/** 생김새: 털의 빛깔, 얼굴을 나무로 깎나 털로 덮나, 이끼가 얼마나 앉았나 */
export interface Look {
  root: Color
  mid: Color
  tip: Color
  face: 'wood' | 'fur'
  moss: number
  /** 다발의 굵기와 길이 */
  shag: number
}
export const LOOKS: Record<'bark' | 'fur' | 'moss', Look> = {
  /** 나무껍질빛 털에 밝은 나무 얼굴 */
  bark: { root: rgb(0x2c2119), mid: rgb(0x6b503a), tip: rgb(0x9c7d5c), face: 'wood', moss: 0.55, shag: 1 },
  /** 온몸이 털이고 주둥이만 나무다 */
  fur: { root: rgb(0x2a2320), mid: rgb(0x5d4a3c), tip: rgb(0x8d755c), face: 'fur', moss: 0.35, shag: 0.85 },
  /** 이끼를 뒤집어쓴 늙은 곰 */
  moss: { root: rgb(0x2b2a1f), mid: rgb(0x5c5238), tip: rgb(0x8f8660), face: 'wood', moss: 1, shag: 1.15 },
}

const both = <T>(f: (s: number) => T) => [f(1), f(-1)] as const
const one = (bone: number): Follow => () => [[bone, 1]]
/** 두 뼈 사이를 k(0~1)로 넘어간다 */
const between = (a: number, b: number, k: (x: number, y: number, z: number) => number): Follow => (x, y, z) => {
  const t = k(x, y, z)
  return [[a, 1 - t], [b, t]]
}
/** 몸통: 엉덩이에서 가슴으로 */
const TRUNK = between(BONE.hip, BONE.chest, (_x, _y, z) => smoothstep(-1.05, 0.35, z))
const NECK = between(BONE.chest, BONE.head, (_x, y, z) => smoothstep(1.0, 1.75, z + (y - 2.2) * 0.25))
const ARM = (s: number): Follow => {
  const [a, f, p] = s > 0 ? [BONE.armL, BONE.foreL, BONE.pawL] : [BONE.armR, BONE.foreR, BONE.pawR]
  return (_x, y) => {
    if (y > 1.5) {
      const k = smoothstep(2.35, 1.6, y)
      return [[BONE.chest, 1 - k], [a, k]]
    }
    if (y > 0.62) {
      const k = smoothstep(1.35, 0.85, y)
      return [[a, 1 - k], [f, k]]
    }
    const k = smoothstep(0.55, 0.3, y)
    return [[f, 1 - k], [p, k]]
  }
}
const LEG = (s: number): Follow => {
  const [a, f, p] = s > 0 ? [BONE.legL, BONE.shinL, BONE.footL] : [BONE.legR, BONE.shinR, BONE.footR]
  return (_x, y) => {
    if (y > 1.15) {
      const k = smoothstep(1.95, 1.3, y)
      return [[BONE.hip, 1 - k], [a, k]]
    }
    if (y > 0.5) {
      const k = smoothstep(1.05, 0.7, y)
      return [[a, 1 - k], [f, k]]
    }
    const k = smoothstep(0.42, 0.24, y)
    return [[f, 1 - k], [p, k]]
  }
}

/** 이끼가 앉은 정도: 어깨의 혹과 등줄기에 짙다 */
const mossy = (look: Look, x: number, y: number, z: number, up: number) =>
  clamp(smoothstep(0.35, 0.95, up) * smoothstep(1.9, 2.75, y) * (noise(x * 1.7 + 3, y * 1.4, z * 1.7 + 8, 5) - 0.62 + look.moss * 0.5) * 5)

export function bear(name: keyof typeof LOOKS = 'bark'): BakedBear {
  const look = LOOKS[name]
  const C = new Clay(0.085)
  const R = rng(302)
  const follows: Follow[] = []
  /** 흩어지지 않고 쓰러지자마자 사그라드는 조각 (몸속) */
  const cores = new Set<number>()
  /** 지금부터 붙이는 것은 한 조각이고 이 뼈를 따른다 */
  const part = (center: V3, follow: Follow, core = false) => {
    C.begin(center)
    follows.push(follow)
    if (core) cores.add(follows.length)
  }
  const fur: Paint = (x, y, z, _nx, ny) => {
    const n = noise(x * 5, y * 5, z * 5, 3)
    const base = mix(look.root, look.mid, 0.2 + n * 0.75)
    return mix(base, HAIR.moss.mid, 0.8 * mossy(look, x, y, z, ny))
  }

  // ===== 속살: 겉에 다발이 덮이고, 다발 사이로도 곰의 덩어리가 보인다 =====
  part([0, 1.7, 0], (x, y, z) => (z > 1 ? NECK(x, y, z) : TRUNK(x, y, z)), true)
  const trunk = lumpy(
    join(0.28, ball(0, 1.72, -1.3, 0.92, 0.92, 0.82), ball(0, 1.62, -0.35, 1.0, 0.92, 1.25), ball(0, 1.92, 0.62, 1.0, 1.0, 0.95), ball(0, 2.62, 0.55, 0.62, 0.5, 0.7), rod([0, 2.25, 0.9], 0.72, [0, 2.3, 1.7], 0.56)),
    0.05, 3, 4,
  )
  C.add(trunk, fur, { grain: GRAIN.straw, uv: (x, y, z) => [z * 0.6 + y * 0.3, x + y * 0.5], gloss: 0.12, cell: 0.11 })
  // 네 다리
  for (const s of both((v) => v)) {
    part([s * 0.8, 1, 0.8], ARM(s), true)
    C.add(lumpy(join(0.16, rod([s * 0.66, 2.0, 0.78], 0.52, [s * 0.86, 1.1, 0.72], 0.43), rod([s * 0.86, 1.1, 0.72], 0.42, [s * 0.86, 0.36, 0.95], 0.35)), 0.04, 4, 6), fur, { grain: GRAIN.straw, uv: (x, y, z) => [y, x + z], gloss: 0.12, cell: 0.1 })
    part([s * 0.8, 0.9, -1.2], LEG(s), true)
    C.add(lumpy(join(0.16, ball(s * 0.62, 1.4, -1.22, 0.46, 0.68, 0.7), rod([s * 0.74, 0.92, -1.02], 0.4, [s * 0.78, 0.34, -1.35], 0.3)), 0.04, 4, 7), fur, { grain: GRAIN.straw, uv: (x, y, z) => [y, x + z], gloss: 0.12, cell: 0.1 })
    // 앞발은 크고 뭉툭하다. 발가락 넷이 갈라지고 그 끝에 짧은 나무 발톱
    const paw = (at: V3, wide: number, long: number, follow: Follow) => {
      const [x, , z] = at
      part([x, 0.25, z], follow)
      const toe = (i: number) => x + (i - 1.5) * wide * 0.52
      C.add(join(0.07, ball(x, 0.24, z + long * 0.1, wide, 0.25, long * 0.8), ...[0, 1, 2, 3].map((i) => ball(toe(i), 0.19, z + long * (0.78 - Math.abs(i - 1.5) * 0.09), wide * 0.29, 0.19, long * 0.34))), (px, py, pz) => mix(look.root, look.mid, 0.35 + 0.5 * noise(px * 6, py * 6, pz * 6, 9)), { grain: GRAIN.bark, uv: (px, py, pz) => [pz, px + py], gloss: 0.15, cell: 0.055 })
      for (const i of [0, 1, 2, 3]) {
        const tz = z + long * (1.02 - Math.abs(i - 1.5) * 0.09)
        C.tube([[toe(i), 0.24, tz], [toe(i), 0.2, tz + 0.13], [toe(i), 0.07, tz + 0.2]], (t) => 0.062 * (1 - t * 0.72), { sides: 6, seg: 4, grain: GRAIN.wood, color: () => rgb(0xcbb893), gloss: 0.4, cap: true })
      }
    }
    paw([s * 0.87, 0, 1.0], 0.46, 0.56, one(s > 0 ? BONE.pawL : BONE.pawR))
    paw([s * 0.79, 0, -1.3], 0.38, 0.52, one(s > 0 ? BONE.footL : BONE.footR))
  }

  // ===== 머리: 넓은 이마, 둥근 귀 둘, 짧고 굵은 주둥이 =====
  const wood = look.face === 'wood'
  const [tan, dark, ink] = [rgb(0xa9845c), rgb(0x5f4630), rgb(0x17130f)]
  const eyes = both((s) => place(ball(0, 0, 0, 0.105, 0.075, 0.2), [s * 0.29, 2.5, 2.42], [0, s * 0.35, s * 0.3]))
  const nostrils = both((s) => ball(s * 0.085, 2.2, 3.08, 0.04, 0.035, 0.08))
  const mouth = block(0, 1.99, 2.85, 0.27, 0.016, 0.42, 0.012)
  const holes: Solid[] = [...eyes, ...nostrils, mouth]
  const skull = join(0.14, ball(0, 2.42, 1.98, 0.68, 0.58, 0.56), ...both((s) => ball(s * 0.42, 2.2, 2.06, 0.3, 0.3, 0.34)), rod([0, 2.24, 2.3], 0.33, [0, 2.14, 2.86], 0.25), ...both((s) => rod([s * 0.13, 2.66, 2.38], 0.075, [s * 0.44, 2.6, 2.2], 0.07)))
  const paint: Paint = (x, y, z) => {
    const d = Math.min(...holes.map((h) => h.d(x, y, z)))
    if (d < 0.015) return VOID
    let c: Color
    const muzzle = smoothstep(2.42, 2.6, z - Math.abs(x) * 0.2 - (y - 2.2) * 0.6)
    if (wood) {
      c = mix(tan, dark, 0.25 + noise(x * 4, y * 4, z * 4, 2) * 0.35 + smoothstep(0.35, 0.72, Math.abs(x)) * 0.5)
      // 이마에서 갈라지는 끌 자국 셋
      const k = Math.abs(((Math.abs(x) * 0.8 + y * 0.5 + 4) % 0.17) - 0.085)
      if (y > 2.66 && k < 0.018) c = c.map((v) => v * 0.4)
      c = mix(c, rgb(0xcdae84), muzzle * 0.75)
    } else c = mix(mix(look.root, look.mid, 0.3 + noise(x * 6, y * 6, z * 6, 3) * 0.7), rgb(0xb9976b), muzzle)
    // 넓은 코
    if (z > 2.93 && y > 2.13 && Math.abs(x) < 0.2) c = ink
    return c.map((v) => v * lerp(0.2, 1, clamp((d - 0.015) / 0.05)))
  }
  part([0, 2.4, 2.1], one(BONE.head))
  C.add(carve(0.02, skull, ...holes), paint, { grain: wood ? GRAIN.wood : GRAIN.straw, uv: (x, y, z) => [x + z * 0.4, y - z * 0.3], gloss: wood ? 0.24 : 0.12, cell: 0.05 })
  C.add(join(0.03, ball(0, 2.27, 3.04, 0.17, 0.115, 0.1)), () => ink, { gloss: 0.85, cell: 0.04 })
  // 눈 속의 청록 불
  for (const s of [1, -1]) C.add(place(ball(0, 0, 0, 0.085, 0.056, 0.03), [s * 0.292, 2.5, 2.44], [0, s * 0.45, s * 0.3]), () => rgb(0x62e0cf), { glow: 2.8, gloss: 0, cell: 0.03 })
  // 귀: 둥근 바퀴 꼴이고 앞이 옴폭하다
  for (const s of [1, -1]) {
    const ear = carve(0.03, ball(0, 0, 0, 0.27, 0.27, 0.12), ball(0, -0.02, 0.13, 0.165, 0.165, 0.1))
    C.add(place(ear, [s * 0.53, 2.93, 1.86], [-0.35, s * 0.3, s * -0.35]), (x, y, z) => mix(wood ? dark : look.mid, look.root, z > 1.93 && Math.hypot(Math.abs(x) - 0.53, y - 2.93) < 0.17 ? 0.85 : 0.1), { grain: wood ? GRAIN.wood : GRAIN.straw, gloss: 0.15, cell: 0.045 })
  }
  // 아래턱
  part([0, 1.9, 2.5], one(BONE.jaw))
  C.add(join(0.08, rod([0, 1.93, 2.2], 0.22, [0, 1.92, 2.72], 0.16)), (x, y, z) => (y > 1.99 ? VOID : mix(wood ? tan : look.mid, dark, 0.3 + noise(x * 5, y * 5, z * 5, 4) * 0.5)), { grain: wood ? GRAIN.wood : GRAIN.straw, gloss: 0.15, cell: 0.05 })
  for (const s of [1, -1]) C.tube([[s * 0.12, 2.0, 2.74], [s * 0.125, 2.1, 2.76]], (t) => 0.035 * (1 - t * 0.7), { sides: 5, seg: 2, grain: GRAIN.wood, color: () => rgb(0xd9cba8), gloss: 0.4 })

  // ===== 다발: 결을 따라 뒤로 눕고, 끝이 들려 덥수룩하다 =====
  const tuft = (from: V3, way: V3, out: V3, long: number, r: number, follow: Follow, moss = 0) => {
    const at = (t: number, lift: number): V3 => [0, 1, 2].map((k) => from[k]! + way[k]! * long * t + out[k]! * lift) as V3
    const low = (p: V3): V3 => [p[0], Math.max(0.12, p[1]), p[2]]
    const pts = [at(-0.12, -0.04), at(0.3, 0.07 * look.shag), at(0.68, 0.1 * look.shag), at(1, 0.05)].map(low)
    part(pts[1]!, () => follow(from[0], from[1], from[2]))
    const bright = 0.75 + R() * 0.5
    const green = moss > 0.35 + R() * 0.3
    const H = green ? HAIR.moss : look
    const color = (t: number) => mix(mix(H.root, H.mid, 0.25 + t * 1.6), H.tip, (t - 0.55) * 1.5).map((v) => v * bright)
    C.tube(pts, (t) => r * (0.6 + 0.6 * Math.sin(clamp(t * 1.2 + 0.1) * 2.2)) * (t > 0.6 ? Math.max(0.04, 1 - ((t - 0.6) / 0.4) ** 1.6) : 1), { sides: 7, seg: 5, lobes: 3, amp: 0.15, twist: 0.8, flat: 0.5, out, grain: green ? GRAIN.moss : GRAIN.straw, color, ao: (t) => lerp(0.5, 1, clamp(t * 1.8)), trans: 0.1, gloss: 0.16 })
  }
  /** 몸통을 z 를 따라 둘러 덮는다: 자리의 반지름은 속살의 덩어리에서 잰다 */
  const surface = (from: V3, dir: V3, s: Solid): V3 => {
    let t = 1.9
    for (let i = 0; i < 40; i++) {
      const d = s.d(from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t)
      t -= d * 0.8
      if (Math.abs(d) < 0.004) break
    }
    return [from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t]
  }
  const rows = 11
  for (let L = 0; L < rows; L++) {
    const z = lerp(1.55, -1.85, L / (rows - 1))
    const count = L === 0 || L === rows - 1 ? 13 : 18
    for (let i = 0; i < count; i++) {
      const a = ((i + (L % 2) * 0.5) / count) * Math.PI * 2 + (R() - 0.5) * 0.16
      const [sn, cs] = [Math.sin(a), Math.cos(a)]
      // 배의 한가운데는 비운다: 보이지 않는다
      if (cs < -0.82) continue
      const heart: V3 = [0, z > 0.9 ? 2.2 : 1.75, clamp(z, -1.35, 1.6)]
      const lean = z < -1.35 ? (z + 1.35) * 1.4 : 0
      const l = Math.hypot(1, lean)
      const dir: V3 = [sn / l, cs / l, lean / l]
      const p = surface(heart, dir, trunk)
      if (p[1] < 0.75) continue
      // 등에서는 뒤로, 옆구리에서는 뒤와 아래로 흐른다
      const side = Math.abs(sn)
      const way: V3 = [sn * 0.12, -0.2 - side * 0.65, -0.95 + side * 0.35]
      const w = Math.hypot(...way)
      tuft(p, way.map((v) => v / w) as V3, dir, (0.62 + R() * 0.24) * look.shag, 0.2, z > 1 ? NECK : TRUNK, mossy(look, ...p, dir[1]))
    }
  }
  // 다리의 다발: 아래로 흐른다
  for (const s of [1, -1]) {
    const wrap = (follow: Follow, c: (y: number) => V3, r: (y: number) => number, ys: number[]) => {
      ys.forEach((y, L) => {
        for (let i = 0; i < 9; i++) {
          const a = ((i + (L % 2) * 0.5) / 9) * Math.PI * 2 + (R() - 0.5) * 0.2
          const dir: V3 = [Math.sin(a), 0.1, Math.cos(a)]
          if (dir[0] * s < -0.75 && y > 0.8) continue
          const at = c(y)
          tuft([at[0] + dir[0] * r(y), y, at[2] + dir[2] * r(y)], [dir[0] * 0.08, -1, dir[2] * 0.08 - 0.12], dir, (0.5 + R() * 0.16) * look.shag, 0.15, follow)
        }
      })
    }
    wrap(ARM(s), (y) => [s * lerp(0.86, 0.7, clamp((y - 0.4) / 1.5)), y, y > 1.1 ? 0.74 : lerp(0.95, 0.72, (y - 0.36) / 0.74)], (y) => lerp(0.33, 0.48, clamp((y - 0.4) / 1.4)), [1.95, 1.6, 1.22, 0.86, 0.6])
    wrap(LEG(s), (y) => [s * lerp(0.78, 0.62, clamp((y - 0.4) / 1.2)), y, y > 1 ? -1.2 : lerp(-1.32, -1.05, (y - 0.4) / 0.6)], (y) => lerp(0.29, 0.52, clamp((y - 0.4) / 1.2)), [1.7, 1.3, 0.92, 0.62])
  }
  // 목덜미의 갈기: 얼굴을 빙 둘러 뒤로 눕는다. 귀는 가리지 않는다
  for (const [z, r, n] of [[1.9, 0.6, 17], [1.68, 0.64, 17]] as const)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (R() - 0.5) * 0.1
      const [sn, cs] = [Math.sin(a), Math.cos(a)]
      const p: V3 = [sn * r * 1.05, 2.32 + cs * r * 0.86, z]
      tuft(p, [sn * 0.35, cs * 0.3 - 0.1, -0.85], [sn, cs, 0.2], 0.5 * look.shag, 0.17, one(BONE.head))
    }
  // 짧은 꼬리
  for (let i = 0; i < 4; i++) tuft([(i - 1.5) * 0.09, 1.95, -2.05], [(i - 1.5) * 0.2, -0.45, -0.8], [0, 0.6, -0.8], 0.42, 0.14, one(BONE.hip))

  const baked = C.bake()
  const n = baked.pos.length / 3
  const skin = new Float32Array(n * 4)
  const piece = baked.piece!
  for (let i = 0; i < n; i++) {
    const id = piece[i * 4 + 3]!
    const f = follows[id - 1]!(baked.pos[i * 3]!, baked.pos[i * 3 + 1]!, baked.pos[i * 3 + 2]!)
    skin.set([f[0]![0], f[1]?.[0] ?? f[0]![0], f[0]![1], f[1]?.[1] ?? 0], i * 4)
    if (cores.has(id)) piece[i * 4 + 3] = -1
    // 얼굴은 흩어질 때 제자리 가까이에 떨어진다 (draw.ts 의 탈과 같은 표시)
    baked.mat[i * 4 + 3] = id && !cores.has(id) && (f[0]![0] === BONE.head || f[0]![0] === BONE.jaw) && f.length === 1 && piece[i * 4 + 2]! > 2 ? 1 : 0
  }
  return { ...baked, skin }
}
