import { describe, expect, it, vi } from 'vitest'

import { FIST_GUESS } from '../src/data/fist'
import { botMove, botPick } from '../src/dev/bot'
import { AE, clipAt, HE, ME, MJ, NI, PUNCHES, type Clip } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import { Run, type RunEvent } from '../src/game/run'
import { godOf, SEATS, type ShardId } from '../src/game/shards'
import type { Painter } from '../src/look3d/draw'
import { EMBLEM_IDS } from '../src/look3d/emblem'
import { chooseFace, recallFace, stepFace } from '../src/look3d/faces'
import { Glyphs, type Held } from '../src/look3d/glyphs'
import { Arm } from '../src/look3d/feel'
import { bakeApart, bakeHero, Hero, readHero, SIZE } from '../src/look3d/hero'
import { Land } from '../src/look3d/land'
import { clamp, type V3 } from '../src/look3d/models/clay'
import { GARMENT } from '../src/look3d/models/body'
import { thin, type Rigged } from '../src/look3d/models/doll'
import { LOOKS } from '../src/look3d/models/heads'
import { bakePart, PARTS } from '../src/look3d/models/hero'
import { Mover, type Seen } from '../src/look3d/moves'
import { BOOK, packFrom, PACKS, SEAT, type Pack } from '../src/look3d/pack'
import { add, angleTo, B, EXTRAS, flip, JOINT, spin, unit, type Rigid } from '../src/look3d/rig'
import { Night, nightMeta, REGION } from '../src/look3d/start'
import { asGod } from '../src/look3d/story/as-god'
import type { Near } from '../src/look3d/tome'

/** 모델의 키 */
const TALL = 1.95
const DT = 1 / 60
/** 데모를 시작할 때의 빠르기와, 빠르기 유물을 다 모았을 때 (미터/초) */
const FAST = 3.536
const FASTEST = 7.96

// ===== 대본: 규칙이 할 법한 일을 차례로 넣는다 =====
type Do = Omit<Seen, 'x' | 'z' | 'down' | 'relic' | 'near'> & { fall?: number; push?: [number, number] }
interface Play {
  yaw?: number
  /** [몇 초, 오른쪽 빠르기, 아래쪽 빠르기] */
  walk: [number, number, number][]
  /** [언제, 무엇을] */
  acts?: [number, Do][]
  /** [언제부터, 언제까지, 내내 무엇을] */
  during?: [number, number, (t: number) => Do][]
}
const rad = (deg: number) => (deg * Math.PI) / 180
const toward = (deg: number, v = FAST): [number, number] => [Math.sin(rad(deg)) * v, Math.cos(rad(deg)) * v]
const EIGHT = [0, 45, 90, 135, 180, 225, 270, 315]
const slashes = (yaw: number, times: number[]) => times.map((t): [number, Do] => [t, { slash: yaw }])

const WALKS: Record<string, Play> = {
  ...Object.fromEntries(EIGHT.map((a) => [`${a}도로 걷기`, { yaw: (a * Math.PI) / 180, walk: [[0.2, 0, 0], [1.4, ...toward(a)]] } satisfies Play])),
  ...Object.fromEntries([0.4, 1.4, 2.6, FASTEST].map((v) => [`1초에 ${v}미터`, { yaw: 1.57, walk: [[0.2, 0, 0], [1.6, v, 0]] } satisfies Play])),
  '출발과 멈춤': { yaw: 1.57, walk: [[0.3, 0, 0], [0.5, FAST, 0], [0.4, 0, 0], [0.23, FAST, 0], [0.7, 0, 0]] },
  되돌기: { yaw: 1.57, walk: [[0.6, FAST, 0], [0.6, -FAST, 0], [0.35, FAST, 0], [0.5, -FAST, 0]] },
  '직각으로 돌기': { yaw: 1.57, walk: [[0.5, FAST, 0], [0.5, 0, FAST], [0.4, -FAST, 0], [0.4, 0, -FAST]] },
  '빙 돌기': { walk: EIGHT.concat(EIGHT).map((a) => [0.13, ...toward(a)]) },
  // 걸음마다 엇갈려 꺾으면 디딘 발이 늘 다리가 닿기 어려운 옆에 놓인다
  '걸음에 맞춘 갈지자': { walk: Array.from({ length: 16 }, (_, i) => [0.16, ...toward(i % 2 ? 50 : -50)]) },
}
const ACTS: Record<string, Play> = {
  '서서 숨쉬기': { walk: [[6, 0, 0]] },
  ...Object.fromEntries([0, 90, 180, 270].map((a) => [`걸으며 ${a}도 쪽 베기`, { walk: [[0.2, 0, 0], [1.6, 0, FAST]], acts: slashes((a * Math.PI) / 180, [0.4, 0.73, 1.06, 1.25, 1.44]) } satisfies Play])),
  '서서 베기': { walk: [[2, 0, 0]], acts: [...slashes(0, [0.3]), ...slashes(2.8, [0.63]), ...slashes(-1.5, [0.96])] },
  맞기: { walk: [[0.4, 0, 0], [1.6, 0, FAST]], acts: [[0.2, { hurt: 0.4, push: [0, -0.21] }], [0.8, { hurt: 1, push: [0.36, 0] }], [1.3, { hurt: 1, push: [-0.1, -0.34] }]] },
  '서서 맞기': { walk: [[1.2, 0, 0]], acts: [[0.3, { hurt: 1, push: [0, 0.36] }]] },
  '서서 땅 누르기': { walk: [[1.6, 0, 0]], acts: [[0.3, { call: true }]] },
  '걸으며 땅 누르기': { walk: [[1.6, 0, FAST]], acts: [[0.5, { call: true }]] },
  '쓰러졌다 일어나기': { walk: [[0.3, 0, FAST], [3.2, 0, 0]], acts: [[0.4, { fall: 1.6 }]] },
  '일어나자마자 걷기': { walk: [[0.4, 0, 0], [2.4, FAST, 0]], acts: [[0.3, { fall: 1.2 }]] },
}
/** 토르인 동안: 책은 등을 떠나 있고 두 팔은 비어 있다 */
const THOR: Record<string, Play> = {
  ...Object.fromEntries(EIGHT.map((a) => [`${a}도로 걷다가 토르가 되어 돌기`, { yaw: (a * Math.PI) / 180, walk: [[0.5, ...toward(a)], [0.9, ...toward(a)], [0.4, ...toward(a + 90)], [0.4, ...toward(a + 270)], [0.3, 0, 0]], acts: [[0.4, { thor: true }]] } satisfies Play])),
  '서서 토르가 되기': { walk: [[2, 0, 0]], acts: [[0.3, { thor: true }]] },
  '토르로 베고 맞고 누르기': { walk: [[0.5, 0, 0], [2, FAST, 0]], acts: [[0, { thor: true }], ...slashes(1.57, [1.2]), ...slashes(0, [1.5]), [1.8, { hurt: 1, push: [0.36, 0] }], [2.1, { call: true }]] },
  '토르로 쓰러졌다 일어나기': { walk: [[1.4, 0, FAST], [3.2, 0, 0]], acts: [[0, { thor: true }], [1.4, { fall: 1.6 }]] },
  '되자마자 쓰러지기': { yaw: Math.PI, walk: [[3, 0, 0]], acts: [[0.3, { thor: true }], [0.6, { fall: 1.4 }]] },
}
// 고른 유물의 몸짓. deg 는 걷는 쪽, off 는 오는 것이 거기서 벗어난 각, side 는 도는 쪽(왼쪽이 1)
const CATCH = 0.82
const catching = (deg: number, v = FAST, off = 30, more: [number, Do][] = []): Play => {
  const yaw = rad(deg + off)
  const take = (t: number, called: boolean): [number, Do] => [t, { caught: { yaw, called } }]
  return { yaw: rad(deg), walk: [[2.7, ...toward(deg, v)]], during: [[CATCH - 0.22, CATCH, () => ({ guard: yaw })], [1.9, 2.1, () => ({ guard: yaw })]], acts: [[0, { thor: true }], take(CATCH, true), take(1.12, false), ...more, take(2.1, true)] }
}
const PULL = 1.5
const pulling = (deg: number, v = FAST, more: [number, Do][] = []): Play => {
  const yaw = rad(deg + 180)
  return { yaw, walk: [[0.5, ...toward(deg + 180, v)], [1.9, ...toward(deg, v)]], during: [[0.5, PULL, (t) => ({ line: { yaw, k: clamp((t - 0.7) / 0.6) } })]], acts: [[0, { thor: true }], ...slashes(yaw, [0.75]), [PULL, { haul: yaw }], ...more] }
}
const circling = (deg: number, side: 1 | -1): Play => ({
  yaw: rad(deg), walk: [[0.4, ...toward(deg)], ...EIGHT.concat(EIGHT).map((a): [number, number, number] => [0.25, ...toward(deg + side * (a + 45))]), [0.6, ...toward(deg)]], during: [[0, 9, () => ({ chariot: true })]], acts: [[0, { thor: true }]],
})
const DEEDS: Record<string, Play> = {
  ...Object.fromEntries(EIGHT.flatMap((a): [string, Play][] => [[`${a}도로 걸으며 받기`, catching(a, FAST, a % 90 ? -30 : 30)], [`${a}도로 물러나며 당기기`, pulling(a)]])),
  '빠르게 걸으며 받기': catching(90, FASTEST),
  '빠르게 물러나며 당기기': pulling(270, FASTEST),
  '천천히 물러나며 당기기': pulling(90, 1.6),
  '왼쪽으로 돌기': circling(0, 1),
  '오른쪽으로 돌기': circling(90, -1),
  '베고 맞으며 받기': catching(90, FAST, 0, [...slashes(rad(90), [1.2]), [1.5, { hurt: 1, push: [-0.1, -0.34] }]]),
  '걸린 줄이 말없이 풀리기': { ...pulling(90), acts: [[0, { thor: true }]] },
  '받다가 쓰러지기': catching(90, FAST, 30, [[1.2, { fall: 1 }]]),
  '당기다 쓰러지기': pulling(270, FAST, [[PULL + 0.08, { fall: 0.8 }]]),
}
/** 몸에서 보아 서로 다른 것만 (여덟 방향은 땅과 책에게만 다르다) */
const TWO = Object.fromEntries(Object.entries(DEEDS).filter(([name]) => !/^(0|45|135|180|225|315)도/.test(name)))

/** 대본대로 움직이며 한 걸음마다 살핀다. moved 는 성소로 옮겨진 걸음 */
function run(play: Play, pack: Pack, see: (m: Mover, moved: boolean) => void) {
  const m = new Mover((x, z) => 0.05 * Math.sin(x) * Math.cos(z * 0.7), pack)
  m.face(play.yaw ?? 0)
  const acts = [...(play.acts ?? [])]
  let [x, z, t, up] = [0, 0, 0, -1]
  let thor = false
  m.update({ x, z }, DT)
  for (const [sec, vx, vz] of play.walk)
    for (let i = 0; i < Math.round(sec / DT); i++) {
      t += DT
      const back = up > 0 && t >= up
      if (back) {
        up = -1
        thor = false
        x += 6
      } else if (up < 0) {
        x += vx * DT
        z += vz * DT
      }
      const act: Do = {}
      for (const [from, to, what] of play.during ?? []) if (t >= from && t < to) Object.assign(act, what(t))
      if (acts[0] && acts[0][0] <= t) Object.assign(act, acts.shift()![1])
      if (act.fall) up = t + act.fall
      thor ||= !!act.thor
      x += act.push?.[0] ?? 0
      z += act.push?.[1] ?? 0
      m.update({ ...act, x: x / SIZE, z: z / SIZE, down: up > 0, thor }, DT)
      see(m, back)
    }
}

/** 점 i 가 뼈를 따라 간 자리 (셰이더가 하는 셈) */
function bent(p: Rigged, bones: readonly Rigid[], i: number): V3 {
  const out: V3 = [0, 0, 0]
  for (let k = i * 4; k < i * 4 + 4; k++) {
    const w = p.weight[k]!
    if (!w) continue
    const { m, t } = bones[p.joint[k]!]!
    for (const r of [0, 1, 2] as const) out[r] += w * (m[r * 3]! * p.pos[i * 3]! + m[r * 3 + 1]! * p.pos[i * 3 + 1]! + m[r * 3 + 2]! * p.pos[i * 3 + 2]! + t[r])
  }
  return out
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
/** 책의 두 짝이 차지한 두께: [뼈, 두께의 앞뒤] */
const HALVES = [[EXTRAS[1], -BOOK.thick, 0], [EXTRAS[2], 0, BOOK.thick]] as const
/** 자리 p 가 책 속으로 들어간 깊이 (밖이면 0보다 작다) */
function inBook(bones: readonly Rigid[], p: V3) {
  return Math.max(...HALVES.map(([bone, from, to]) => {
    const { m, t } = bones[bone]!
    const size = Math.hypot(m[0], m[3], m[6])
    const seated = spin(flip(m), add(p, t, -1)).map((v) => v / size ** 2) as V3
    const [x, y, z] = spin(flip(SEAT.turn), add(seated, SEAT.at, -1)).map((v) => v / SEAT.size) as V3
    return Math.min(x - from, to - x, BOOK.tall - Math.abs(y), z, BOOK.wide - z) * size * SEAT.size
  }))
}
const parts = { body: bakePart('body'), head: bakePart('head'), book: bakePart('book'), bell: bakePart('bell') }

describe('밤숲의 주인공', { timeout: 60_000 }, () => {
  it('디딘 발은 어떻게 걸어도 키의 5%보다 적게 미끄러지고 땅에 묻히거나 뜨지 않는다', () => {
    const { body } = parts
    const soles = [B.footL, B.footR].map((foot) => range(body.pos.length / 3).filter((i) => body.joint[i * 4] === foot && body.weight[i * 4]! > 0.99 && body.pos[i * 3 + 1]! < 0.05))
    for (const [name, play] of Object.entries({ ...WALKS, ...ACTS, ...THOR, ...DEEDS })) {
      if (name.includes('쓰러') || name.includes('일어')) continue
      const slid = [0, 0]
      let last: V3[][] = []
      let [worst, low, air] = [0, 0, 0]
      run(play, PACKS.book, (m) => {
        const { x, y, z, yaw } = m.root
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
        const now = soles.map((ids) => ids.map((i): V3 => {
          const [px, py, pz] = bent(body, m.bones, i)
          const [wx, wz] = [c * px + s * pz + x, c * pz - s * px + z]
          return [wx, py + y - 0.05 * Math.sin(wx) * Math.cos(wz * 0.7), wz]
        }))
        const touch = now.map((pts) => Math.min(...pts.map((p) => p[1])))
        low = Math.min(low, ...touch)
        air = Math.min(...touch) > 0.02 ? air + 1 : 0
        now.forEach((pts, f) => {
          const was = last[f]
          // 앞 걸음에 가장 낮았던 점이 땅에 닿은 채 얼마나 옮겨졌나
          const k = was ? was.reduce((a, p, i) => (p[1] < was[a]![1] ? i : a), 0) : 0
          if (was && was[k]![1] < 0.016 && touch[f]! < 0.016) slid[f]! += Math.hypot(pts[k]![0] - was[k]![0], pts[k]![2] - was[k]![2])
          else slid[f] = 0
          worst = Math.max(worst, slid[f]!)
        })
        last = now
        expect(air * DT, `${name}: 두 발이 다 떠 있는 동안`).toBeLessThan(0.2)
      })
      expect(worst / TALL, `${name}: 미끄러진 거리`).toBeLessThan(0.05)
      expect(low, `${name}: 땅에 묻힌 깊이`).toBeGreaterThan(-0.03)
    }
  })

  it('걷는 쪽이 어느 때 꺾여도 내려앉던 발이 땅 위를 건너뛰지 않는다', () => {
    let s = 7
    const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
    for (const v of [1.6, FAST, FASTEST]) {
      let deg = 0
      const walk = range(80).map((): [number, number, number] => {
        deg += (rand() < 0.5 ? -45 : 45) * (rand() < 0.3 ? 2 : 1)
        return [0.12 + rand() * 0.4, ...toward(deg, v)]
      })
      let last: { x: number; z: number; low: boolean }[] = []
      let hop = 0
      run({ walk }, PACKS.book, (m) => {
        const now = m.gait.feet.map((f) => ({ x: f.x, z: f.z, low: f.rise < 0.03 }))
        now.forEach((f, i) => {
          const was = last[i]
          if (was?.low && f.low) hop = Math.max(hop, Math.hypot(f.x - was.x, f.z - was.z))
        })
        last = now
      })
      expect(hop, `1초에 ${v}미터: 한 장에 옮겨진 낮은 발`).toBeLessThan(0.1)
    }
  })

  for (const pack of Object.values(PACKS))
    it(`모든 몸짓의 모든 때에 점의 자리가 숫자이고, 몸 · 옷 · 끈이 찢어지지 않는다 (${pack.model})`, () => {
      const worn = pack.model === 'book' ? [parts.body, parts.head, parts.book] : [parts.bell]
      for (const p of worn) {
        const n = p.pos.length / 3
        const edges = new Map<number, number>()
        /** 이 점이 뼈 하나만 따르면 그 뼈, 여럿을 따르면 -1 */
        const lone = (i: number) => (p.weight[i * 4]! > 0.999 ? p.joint[i * 4]! : -1)
        for (let t = 0; t < p.idx.length; t += 3)
          for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
            const [i, j] = [p.idx[t + a]!, p.idx[t + b]!].sort((u, v) => u - v) as [number, number]
            // 한 뼈에 단단히 묶인 것은 찢어지지 않는다. 떠오르는 책은 통째로 커진다
            if (lone(i) >= 0 && lone(i) === lone(j)) continue
            edges.set(i * n + j, Math.hypot(p.pos[i * 3]! - p.pos[j * 3]!, p.pos[i * 3 + 1]! - p.pos[j * 3 + 1]!, p.pos[i * 3 + 2]! - p.pos[j * 3 + 2]!))
          }
        for (const [name, play] of Object.entries({ ...WALKS, ...ACTS, ...THOR, ...TWO })) {
          let [frame, worst] = [0, 0]
          run(play, pack, (m) => {
            if (frame++ % (name in TWO ? 4 : 7)) return
            const at = new Float64Array(n * 3)
            for (let i = 0; i < n; i++) at.set(bent(p, m.bones, i), i * 3)
            if (!at.every((v) => Math.abs(v) < 4)) throw new Error(`${name}: 점의 자리가 숫자가 아니거나 몸에서 멀다`)
            for (const [key, rest] of edges) {
              const [i, j] = [Math.floor(key / n) * 3, (key % n) * 3]
              worst = Math.max(worst, Math.hypot(at[i]! - at[j]!, at[i + 1]! - at[j + 1]!, at[i + 2]! - at[j + 2]!) - rest)
            }
          })
          // 이어진 점 사이가 키의 이만큼보다 더 벌어지면 찢어져 보인다
          expect(worst / TALL, `${name}: 늘어난 천`).toBeLessThan(name in WALKS ? 0.05 : 0.08)
        }
      }
    })

  it('몸짓마다 온몸이 달라진다: 서면 서 있고, 부르면 손이 땅에 닿고, 쓰러지면 엎어졌다가 일어선다', () => {
    const height = (m: Mover, bone: number, p: V3) => m.bones[bone]!.m.slice(3, 6).reduce((s, v, i) => s + v * p[i]!, m.bones[bone]!.t[1])
    const track = (play: Play, bone: number, p: V3) => {
      const list: number[] = []
      run(play, PACKS.book, (m) => list.push(height(m, bone, p)))
      return list
    }
    const [brow, palm, left]: V3[] = [[0, 1.85, 0.1], [-0.478, 0.94, 0.092], [0.478, 0.94, 0.092]]
    const stand = track(ACTS['서서 숨쉬기']!, B.head, brow!)
    expect(Math.min(...stand)).toBeGreaterThan(1.6)
    expect(Math.max(...stand) - Math.min(...stand), '숨쉬며 오르내린다').toBeGreaterThan(0.004)
    for (const name of ['서서 땅 누르기', '걸으며 땅 누르기']) {
      const hands = [track(ACTS[name]!, B.foreL, left!), track(ACTS[name]!, B.foreR, palm!)]
      const press = hands[0]!.map((h, i) => [Math.min(h, hands[1]![i]!), Math.max(h, hands[1]![i]!)]).sort((a, b) => a[0]! - b[0]!)[0]!
      expect(press[0], `${name}: 땅을 짚은 손`).toBeLessThan(0.16)
      expect(press[1], `${name}: 하늘로 뻗은 손`).toBeGreaterThan(1.3)
    }
    // 걷기만 해도 머리가 숙는다: 맞는 일만 뺀 같은 걸음과 견준다. 밀리는 것은 그대로 둔다
    for (const name of ['서서 맞기', '맞기']) {
      const { acts, ...play } = ACTS[name]!
      const spared = track({ ...play, acts: acts!.map(([t, { push }]) => [t, { push }]) }, B.head, brow!)
      const hit = track(ACTS[name]!, B.head, brow!)
      expect(Math.max(...spared.map((h, i) => h - hit[i]!)), `${name}: 맞으면 머리가 꺾인다`).toBeGreaterThan(0.08)
      expect(hit.at(-1), `${name}: 맞고도 다시 선다`).toBeGreaterThan(1.55)
    }
    const fall = track(ACTS['쓰러졌다 일어나기']!, B.head, brow!)
    expect(Math.min(...fall)).toBeLessThan(0.55)
    expect(fall.at(-1)).toBeGreaterThan(1.6)
    // 벨 때는 오른손이 벤 쪽의 한편에서 다른 편으로 간다
    const sides: number[] = []
    run(ACTS['걸으며 0도 쪽 베기']!, PACKS.book, (m) => sides.push(m.bones[B.foreR]!.m.slice(0, 3).reduce((s, v, i) => s + v * palm![i]!, m.bones[B.foreR]!.t[0])))
    expect(Math.max(...sides) - Math.min(...sides)).toBeGreaterThan(0.6)
  })

  /** 뼈에 매인 쪽 v 가 세계에서 가는 쪽 */
  const world = (m: Mover, bone: number, v: V3): V3 => {
    const [x, y, z] = spin(m.bones[bone]!.m, v)
    return [Math.cos(m.yaw) * x + Math.sin(m.yaw) * z, y, Math.cos(m.yaw) * z - Math.sin(m.yaw) * x]
  }
  /** 두 손: 선 자리에서 yaw 쪽으로 뻗은 거리, 손바닥이 그쪽을 보는 정도, 손끝이 위를 보는 정도 */
  const palms = (m: Mover, yaw: number) => ([[B.handL, 1], [B.handR, -1]] as const).map(([bone, s]) => {
    const { m: r, t } = m.bones[bone]!
    const at = add(spin(r, JOINT.hand(s)), t)
    const to = angleTo(m.yaw, yaw)
    const palm = world(m, bone, [-s, 0, 0.1])
    return { far: at[0] * Math.sin(to) + at[2] * Math.cos(to), faces: palm[0] * Math.sin(yaw) + palm[2] * Math.cos(yaw), up: world(m, bone, unit(add(JOINT.hand(s), JOINT.elbow(s), -1)))[1] }
  })
  /** 윗몸이 yaw 쪽으로 기운 각 (도) */
  const leans = (m: Mover, yaw: number) => {
    const up = world(m, B.chest, [0, 1, 0])
    return (Math.asin(up[0] * Math.sin(yaw) + up[2] * Math.cos(yaw)) * 180) / Math.PI
  }

  it('쇠장갑: 오는 것이 보이면 두 손바닥을 그쪽으로 세워 내밀고, 받아서 벼락을 부르면 더 멀리 되민다', () => {
    for (const deg of EIGHT)
      for (const off of [-30, 0, 30]) {
        const yaw = rad(deg + off)
        const seen: ReturnType<typeof palms>[] = []
        run(catching(deg, FAST, off), PACKS.book, (m) => seen.push(palms(m, yaw)))
        const at = (t: number) => seen[Math.round(t / DT) - 1]!
        for (const hand of at(CATCH - DT)) {
          expect(hand.far, `${deg}도: 뻗은 손`).toBeGreaterThan(0.35)
          expect(hand.faces, `${deg}도: 손바닥이 보는 쪽`).toBeGreaterThan(0.75)
          expect(hand.up, `${deg}도: 위를 보는 손끝`).toBeGreaterThan(0.75)
        }
        const far = range(20).map((i) => Math.min(...at(CATCH + i * DT).map((h) => h.far)))
        expect(Math.min(...far.slice(0, 6)), `${deg}도: 닿는 순간 밀린 손`).toBeLessThan(far[0]! - 0.1)
        expect(Math.max(...far), `${deg}도: 되민 손`).toBeGreaterThan(far[0]! + 0.15)
      }
  })

  it('낚싯바늘: 걸린 적을 보며 물러나다가, 당기면 두 발을 적 쪽으로 벌려 버티고 반대쪽으로 눕는다', () => {
    for (const deg of EIGHT) {
      const foe = rad(deg + 180)
      let [t, both, lean, apart] = [0, 0, 0, 0]
      run(pulling(deg), PACKS.book, (m) => {
        t += DT
        // 돌아서는 데 걸리는 동안은 뺀다
        if (t > 0.6 && t < PULL + 0.2) expect(Math.abs(angleTo(m.yaw, foe)), `${deg}도: 몸이 적에게서 돌아간 각`).toBeLessThan(rad(75))
        if (t < PULL || t > PULL + 0.3) return
        const [l, r] = m.gait.feet
        if (l.down && r.down) {
          both += DT
          apart = Math.max(apart, Math.abs((l.x - r.x) * Math.sin(foe) + (l.z - r.z) * Math.cos(foe)))
        }
        lean = Math.max(lean, -leans(m, foe))
      })
      expect(both, `${deg}도: 두 발로 버틴 시간`).toBeGreaterThan(0.12)
      expect(apart, `${deg}도: 앞뒤로 벌린 두 발`).toBeGreaterThan(0.4)
      expect(lean, `${deg}도: 뒤로 누운 각`).toBeGreaterThan(22)
    }
  })

  it('염소 수레: 여덟 쪽으로 꺾어 달려도 내내 도는 안쪽으로 누워 있고, 곧게 달리면 일어난다', () => {
    for (const side of [1, -1] as const)
      for (const deg of [0, 90, 180, 270]) {
        let [t, last] = [0, 0]
        run(circling(deg, side), PACKS.book, (m) => {
          t += DT
          last = leans(m, m.yaw + side * (Math.PI / 2))
          if (t > 1.1 && t < 4.4) expect(last, `${deg}도에서 ${t.toFixed(2)}초: 안쪽으로 누운 각`).toBeGreaterThan(12)
        })
        expect(last, '다 돌고 나서').toBeLessThan(30)
      }
  })

  it('토르가 되면 책이 떠올라 머리 뒤에 솟아 펼쳐지고, 쓰러지면 덮여 등으로 돌아온다', () => {
    /** 뼈에 매인 자리가 화면에서 어디인가 (오른쪽, 위) */
    const onScreen = (m: Mover, bone: number, p: V3) => {
      const { m: a, t } = m.bones[bone]!
      const [x, y, z] = [0, 3, 6].map((r) => a[r]! * p[0] + a[r + 1]! * p[1] + a[r + 2]! * p[2] + t[r / 3]!) as V3
      const [c, s] = [Math.cos(m.yaw), Math.sin(m.yaw)]
      return [c * x + s * z, y * Math.cos(35 * (Math.PI / 180)) - (c * z - s * x) * Math.sin(35 * (Math.PI / 180))] as const
    }
    /** 책의 가운데, 이마, 정수리(고개를 숙이면 뒤통수)가 책의 아래 끝에서 올라온 높이 */
    const place = (m: Mover) => {
      const [page, brow] = [onScreen(m, EXTRAS[0], [SEAT.at[0], SEAT.at[1], SEAT.at[2]]), onScreen(m, B.head, [0, 1.75, 0.1])]
      const crown = Math.max(onScreen(m, B.head, [0, 1.95, 0])[1], onScreen(m, B.head, [0, 1.88, -0.16])[1])
      return { x: page[0] - brow[0], y: page[1] - brow[1], over: crown - (page[1] - half) }
    }
    /** 화면에서 책의 반 높이 */
    const half = PACKS.book.loft!.tall * PACKS.book.loft!.size
    const worn = (m: Mover) => EXTRAS.every((b) => m.bones[b]!.m.every((v, i) => Math.abs(v - m.bones[B.pack]!.m[i]!) < 1e-9) && m.bones[b]!.t.every((v, i) => Math.abs(v - m.bones[B.pack]!.t[i]!) < 1e-9))
    for (const yaw of EIGHT.map((a) => (a * Math.PI) / 180)) {
      const seen: { t: number; worn: boolean; open: number; x: number; y: number; over: number }[] = []
      run({ yaw, walk: [[3.9, 0, 0]], acts: [[0.5, { thor: true }], [2.5, { fall: 3 }]] }, PACKS.book, (m) => {
        seen.push({ t: (seen.length + 1) * DT, worn: worn(m), open: m.tome!.open, ...place(m) })
      })
      const during = (from: number, to: number) => seen.filter((s) => s.t > from && s.t < to)
      expect(during(0, 0.49).every((s) => s.worn && s.open === 0), '토르가 되기 전에는 덮인 채 등에 있다').toBe(true)
      // 가슴을 펴는 몸짓이 끝나고 책이 자리를 잡은 뒤
      for (const s of during(1.9, 2.49)) {
        expect(s.open, '활짝 펼쳐져 있다').toBeGreaterThan(0.9)
        expect(Math.abs(s.x), '머리 바로 뒤').toBeLessThan(0.35)
        expect(s.y, '책의 가운데는 얼굴보다 위').toBeGreaterThan(0.15)
        expect(s.over, '정수리가 책의 아래 끝에 맞닿지 않고 책장 앞에 들어와 있다').toBeGreaterThan(0.1)
        expect(s.over, '책장의 절반 넘게 머리 위로 보인다').toBeLessThan(half)
      }
      // 책에 눌려 엎어지는 때(0.66초)까지는 등에 와 있다
      expect(during(3.16, 3.9).every((s) => s.worn && s.open === 0), '덮여 등으로 돌아왔다').toBe(true)
    }
    // 어느 쪽으로 걸어도 그렇다: 몸은 가는 쪽으로 숙이고 책은 뒤로 끌리지만, 겹친 만큼은 비슷하다
    for (const a of EIGHT) {
      let t = 0
      run({ yaw: rad(a), walk: [[2.6, ...toward(a)]], acts: [[0, { thor: true }]] }, PACKS.book, (m) => {
        if ((t += DT) < 1.4) return
        expect(place(m).over, `${a}도로 걸을 때 정수리`).toBeGreaterThan(0.08)
        expect(place(m).over, `${a}도로 걸을 때 책장`).toBeLessThan(half)
      })
    }
    // 종은 토르가 되어도 등에 있다
    run({ walk: [[1.5, 0, 0]], acts: [[0.3, { thor: true }]] }, PACKS.bell, (m) => expect(m.tome).toBeUndefined())
  })

  it('유물의 문양은 얻은 차례로 앞표지에 켜지고, 펼친 책에는 낱장이 멎은 뒤 토르의 것이, 유물을 고르면 한 장을 넘긴 뒤 그것이 켜진다', () => {
    /** 켜진 자리마다 켜져 있는 문양 */
    const lit = (g: Glyphs) => Object.fromEntries(range(g.lamps.length / 4).filter((i) => Math.max(...g.lamps.slice(i * 4, i * 4 + 3)) > 0.5).map((i) => [i, EMBLEM_IDS[g.lamps[i * 4 + 3]!]]))
    const worn = new Glyphs()
    const wear = (relics: string[], sec = DT) => {
      for (const _ of range(Math.round(sec / DT))) worn.update({ relics }, undefined, DT)
      return lit(worn)
    }
    expect(wear(['mjolnir', '문양이 없는 유물', 'aegis']), '처음부터 지닌 것').toEqual({ 0: 'mjolnir', 1: 'aegis' })
    expect(wear(['mjolnir', 'aegis', 'idun'], 0.2)).toEqual({ 0: 'mjolnir', 1: 'aegis', 2: 'idun' })
    expect(wear(['aegis', 'idun', 'hermes'], 1), '하나를 버리면 나머지는 제자리에 있고 그 빈 자리에 새것이 든다').toEqual({ 1: 'aegis', 2: 'idun', 3: 'hermes' })
    expect(Object.values(wear([...EMBLEM_IDS], 1)), '자리보다 많이 지녀도 자리만큼만').toHaveLength(6)
    expect(wear([], 1), '새 목숨').toEqual({})

    const m = new Mover(() => 0, PACKS.book)
    const g = new Glyphs()
    const held: Held = { relics: ['mjolnir', 'megingjord', 'aegis'], spare: ['aegis'], relic: null }
    /** 문양마다 겉장이 아닌 쪽에 처음 켜진 때 */
    const at: Record<string, number> = {}
    for (const i of range(4 / DT)) {
      const t = i * DT
      if (t > 2.6) held.relic = 'hook'
      m.update({ x: 0, z: 0, thor: t > 0.2, relic: held.relic }, DT)
      g.update(held, m.tome, DT)
      for (const [spot, id] of Object.entries(lit(g))) if (Number(spot) >= 6) at[id!] ??= t
      if (at.mjolnir === t) expect(m.tome!.open, '활짝 펼쳐진 뒤에').toBeGreaterThan(0.9)
    }
    expect(Object.keys(at)).toEqual(['mjolnir', 'aegis', 'hook'])
    expect(at.mjolnir).toBeLessThan(1.7)
    expect(at.hook! - 2.6, '한 장이 넘어가는 동안').toBeGreaterThan(0.4)
    expect(at.hook! - 2.6).toBeLessThan(0.7)
  })

  it('옛 토르의 책은 낱장 여섯을 그대로 넘긴다: 문양이 켜지는 걸음이 신이 된 책의 넉 장이 생기기 앞에 잰 것과 같다 (#404)', () => {
    const seen = [0, 90, 180, 270].map((deg) => {
      const [m, g] = [new Mover(() => 0, PACKS.book), new Glyphs()]
      m.face(rad(deg))
      m.update({ x: 0, z: 0 }, DT)
      /** 낱장이 마지막으로 움직인 걸음과, 문양이 켜진 걸음 */
      let moved = 0
      const lit = range(200).find((i) => {
        m.update({ x: 0, z: 0, thor: true, relic: null }, DT)
        g.update({ relics: ['mjolnir'], relic: null }, m.tome, DT)
        if (m.tome!['page'] !== 1) moved = i
        return Math.max(...g.lamps.slice(24, 27)) > 0.5
      })
      return [moved, lit]
    })
    expect(seen).toEqual([[73, 74], [76, 77], [79, 80], [76, 77]])
  })

  it('낱장은 뒤로 갈수록 느리게 넘어간다. 신이 된 책은 넉 장, 옛 토르의 책은 여섯 장이고, 책 뒤에 놈이 있을 때 옅어지는 것은 신이 된 책만 0.2초 늦다 (#404)', () => {
    const open = (pair: boolean) => {
      const m = new Mover(() => 0, PACKS.book)
      m.update({ x: 0, z: 0 }, DT)
      m.tome!.pair = pair
      const near: Near[] = [{ x: 0, z: -2, wide: 0.5, deep: 0.1, low: 0, high: 1.3 }]
      const row = range(220).map(() => {
        m.update({ x: 0, z: 0, thor: true, near }, DT)
        return { page: m.tome!['page'], since: m.tome!['since'], glass: m.tome!.glass }
      })
      // 한 장이 다 넘어가면 다음 장이 다시 오른쪽에서 나온다: 거기서 거기까지가 한 장의 시간이다
      const turned = [row.findIndex((r) => r.page < 1)]
      row.forEach((r, i) => i > turned[0]! && r.page > row[i - 1]!.page && turned.push(i))
      const done = pair ? row.findIndex((r, i) => i > turned.at(-1)! && r.page === -1) : turned.pop()!
      return { long: [...turned.slice(1), done].map((i, k) => i - turned[k]!), veil: row.find((r) => r.glass > 0)!.since }
    }
    const [god, old] = [open(true), open(false)]
    // 옛 책의 값은 넉 장이 생기기 앞의 코드에서 잰 것이다
    expect(old.long).toEqual([6, 6, 6, 8, 12, 18])
    expect(old.veil).toBeCloseTo(1.3, 6)
    expect(god.long).toEqual([6, 6, 8, 13])
    expect(god.veil - old.veil, '한 걸음 안에서').toBeGreaterThan(0.2 - 1e-6)
    expect(god.veil - old.veil).toBeLessThan(0.2 + DT)
  })

  it('떠 있는 책은 그 뒤로 적이나 적의 불이 들어오면 금세 옅어지고, 비면 다시 또렷해진다', () => {
    const m = new Mover(() => 0, PACKS.book)
    const foe = (x: number, z: number): Near => ({ x, z, wide: 0.5, deep: 0.1, low: 0, high: 1.4 })
    const hold = (sec: number, near: Near[] = [], down = false) => {
      for (const _ of range(Math.round(sec / DT))) m.update({ x: 0, z: 0, thor: true, near, down }, DT)
      return m.tome!.glass
    }
    expect(hold(2)).toBeLessThan(0.01)
    expect(hold(0.15, [foe(0, -2.2)]), '책 뒤').toBeGreaterThan(0.9)
    expect(hold(1)).toBeLessThan(0.05)
    expect(hold(0.5, [foe(0, 1.6), foe(2.6, -2), foe(-2.6, -2)]), '앞과 옆').toBeLessThan(0.05)
    expect(hold(1.5, [foe(0, -2.2)], true), '덮여 등에 있는 책').toBe(0)
  })

  it('화면 위쪽 멀리서 벼르는 늑대의 예고 길도 책을 옅게 한다. 그 길은 규칙에서 정말로 내닫는 자리다', () => {
    let s = 31
    const rules = new Run(nightMeta(), () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, undefined, { thor: {} })
    const [x, y] = rules.map.route.find(([x, y]) => x > rules.map.shrines[REGION]!.x + 240 && range(13).every((k) => !rules.blocked(x, y - k * 10)))!
    Object.assign(rules.hero, { x, y })
    rules.thor!.again()
    const land = new Land(rules.map, REGION)
    const here = land.at(x, y)
    // 규칙이 늑대를 책 뒤로 셈하는 거리(90)보다 멀고, 늑대가 벼르는 거리(120)보다 가깝다
    const wolf = Object.assign(rules.addFoe('runner', x, y - 105, REGION, 0, 0), { aggro: true, cd: 0, hp: 1e9 })
    const step = () => {
      rules.foes.splice(0, Infinity, wolf)
      rules.step(DT)
    }
    step()
    expect(wolf.wind, '벼른다').toBeGreaterThan(0)
    rules.foes.splice(0, Infinity, wolf)
    const near = readHero(rules, [], land).near!.map((o): Near => ({ x: (o.x - here.x) / SIZE, z: (o.z - here.z) / SIZE, wide: o.wide / SIZE, deep: o.deep / SIZE, low: o.low / SIZE, high: o.high / SIZE }))
    expect(near, '늑대의 몸은 멀어서 빠지고 길만 남는다').toHaveLength(1)
    const m = new Mover(() => 0, PACKS.book)
    const hold = (sec: number, near: Near[]) => {
      for (const _ of range(Math.round(sec / DT))) m.update({ x: 0, z: 0, thor: true, near }, DT)
      return m.tome!.glass
    }
    expect(hold(2, [])).toBeLessThan(0.01)
    expect(hold(0.15, near)).toBeGreaterThan(0.9)

    const way = near[0]!
    let reach = 0
    while (wolf.wind > 0) step()
    while (wolf.dashT > 0) {
      step()
      const at = land.at(wolf.x, wolf.y)
      const [side, ahead] = [(at.x - here.x) / SIZE - way.x, (at.z - here.z) / SIZE - way.z]
      expect(Math.abs(side), '길의 너비 안').toBeLessThan(way.wide)
      expect(Math.abs(ahead), '길의 길이 안').toBeLessThan(way.deep + 0.01)
      reach = Math.max(reach, ahead / way.deep)
    }
    expect(reach, '길의 끝까지 간다').toBeGreaterThan(0.5)
  })

  it('등을 보이고 걸을 때 책이 주인공의 절반을 넘게 덮지 않고, 머리 · 두 팔 · 허리 아래가 책 밖으로 보인다', () => {
    /** 놀 때의 크기: 모델의 1미터가 화소 38개쯤 */
    const [SCALE, W, H] = [38, 110, 120]
    const [cos, sin] = [Math.cos((35 * Math.PI) / 180), Math.sin((35 * Math.PI) / 180)]
    const worn = [parts.body, parts.head, parts.book]
    const group = (p: Rigged, i: number) => {
      const bone = p.joint[i * 4]!
      if (p === parts.book) return '책'
      if (p === parts.head) return '머리'
      if (bone === B.armL || bone === B.foreL) return '왼팔'
      if (bone === B.armR || bone === B.foreR) return '오른팔'
      return p.pos[i * 3 + 1]! < 0.9 ? '허리 아래' : '몸통'
    }
    /** 부품들을 겹쳐 찍어, 화소마다 맨 앞에 온 것이 무엇인지 적는다 */
    const shot = (m: Mover, only: (name: string) => boolean) => {
      const near = new Float32Array(W * H).fill(-9)
      const seen = new Array<string>(W * H)
      const [c, s] = [Math.cos(m.yaw), Math.sin(m.yaw)]
      for (const p of worn) {
        const at = range(p.pos.length / 3).map((i): V3 => {
          const [x, y, z] = bent(p, m.bones, i)
          const [u, away] = [c * x + s * z, c * z - s * x]
          return [W / 2 + u * SCALE, H - 20 - (y * cos - away * sin) * SCALE, y * sin + away * cos]
        })
        for (let t = 0; t < p.idx.length; t += 3) {
          const name = group(p, p.idx[t]!)
          if (!only(name)) continue
          const [a, b, d] = [at[p.idx[t]!]!, at[p.idx[t + 1]!]!, at[p.idx[t + 2]!]!]
          const area = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
          if (Math.abs(area) < 1e-6) continue
          for (let y = Math.ceil(Math.min(a[1], b[1], d[1])); y <= Math.max(a[1], b[1], d[1]); y++)
            for (let x = Math.ceil(Math.min(a[0], b[0], d[0])); x <= Math.max(a[0], b[0], d[0]); x++) {
              const j = ((x - a[0]) * (d[1] - a[1]) - (y - a[1]) * (d[0] - a[0])) / area
              const k = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
              if (j < 0 || k < 0 || j + k > 1) continue
              const deep = a[2] + (b[2] - a[2]) * j + (d[2] - a[2]) * k
              if (deep <= near[y * W + x]!) continue
              near[y * W + x] = deep
              seen[y * W + x] = name
            }
        }
      }
      return seen
    }
    for (const deg of [135, 180, 225]) {
      let frame = 0
      run({ yaw: (deg * Math.PI) / 180, walk: [[1.5, ...toward(deg)]] }, PACKS.book, (m) => {
        if (++frame < 50 || frame % 12) return
        const all = shot(m, () => true).filter(Boolean)
        expect(all.filter((v) => v === '책').length / all.length, `${deg}도: 책이 덮은 몫`).toBeLessThan(0.5)
        const bare = shot(m, (name) => name !== '책')
        const out = (name: string) => all.filter((v) => v === name).length / bare.filter((v) => v === name).length
        expect(out('머리'), `${deg}도: 책 밖으로 보이는 머리`).toBeGreaterThan(0.95)
        // 비스듬히 보면 먼 쪽 팔은 책이 없어도 몸에 가린다
        const arms = [out('왼팔'), out('오른팔')]
        expect(deg === 180 ? Math.min(...arms) : Math.max(...arms), `${deg}도: 책 밖으로 보이는 팔`).toBeGreaterThan(0.35)
        expect(out('허리 아래'), `${deg}도: 책 밖으로 보이는 허리 아래`).toBeGreaterThan(0.6)
      })
      expect(frame).toBeGreaterThan(60)
    }
  })

  it('떠 있는 책은 걷고 돌고 베고 맞고 받고 당기는 동안 몸과 머리에 닿지 않는다', () => {
    const { body, head } = parts
    const points = [body, head].flatMap((p) => range(p.pos.length / 3).filter((i) => i % 23 === 0).map((i) => [p, i] as const))
    for (const [name, play] of Object.entries({ ...THOR, ...DEEDS })) {
      let [frame, deep] = [0, 0]
      run(play, PACKS.book, (m) => {
        const away = EXTRAS.some((b) => m.bones[b] !== m.bones[B.pack])
        // 돌아와 앉는 참에는 등에 닿는다
        if (!away || m.flat > 0.25 || frame++ % 3) return
        for (const [p, i] of points) deep = Math.max(deep, inBook(m.bones, bent(p, m.bones, i)))
      })
      expect(frame, name).toBeGreaterThan(5)
      expect(deep, `${name}: 책 속으로 든 깊이`).toBeLessThan(0.015)
    }
  })

  it('규칙을 읽어 넣으면 규칙의 자리를 따라다닌다', () => {
    let s = 31
    const night = new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const { run: rules } = night
    rules.spawnRadius = 350
    const land = new Land(rules.map, REGION)
    const m = new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, PACKS.book)
    const seen = { slash: 0, hurt: 0, call: 0 }
    let far = 0
    for (let i = 0; i < 60 * 40; i++) {
      const now = readHero(rules, night.step(DT, botMove(rules)), land)
      m.update({ ...now, x: now.x / SIZE, z: now.z / SIZE }, DT)
      for (const k of ['slash', 'hurt', 'call'] as const) if (now[k] !== undefined) seen[k]++
      far = Math.max(far, Math.hypot(m.x * SIZE - now.x, m.z * SIZE - now.z))
      expect(m.bones.flatMap((b) => [...b.m, ...b.t]).every(Number.isFinite)).toBe(true)
    }
    expect(seen.slash).toBeGreaterThan(20)
    expect(seen.hurt).toBeGreaterThan(0)
    // 밀려났을 때(0.36미터)를 넘게 벗어나지 않는다
    expect(far).toBeLessThan(0.6)
  })

  it('진짜 규칙으로 고른 유물 셋을 써도 몸짓이 나오고, 규칙의 자리에서 멀리 벗어나지 않는다', () => {
    for (const [relic, signs] of [['gloves', ['guard', 'caught']], ['chariot', ['chariot']], ['hook', ['line', 'haul']]] as const) {
      let s = 31
      const rules = new Run(nightMeta(), () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, undefined, { thor: {} })
      rules.spawnRadius = 350
      const [x, y] = rules.map.route.find(([x]) => x > rules.map.shrines[REGION]!.x + 240)!
      Object.assign(rules.hero, { x, y })
      expect(rules.thor!.again()).toBe(true)
      rules.thor!.take(relic)
      const land = new Land(rules.map, REGION)
      const m = new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, PACKS.book)
      const seen: Record<string, number> = {}
      let far = 0
      for (let i = 0; i < 60 * 25; i++) {
        while (rules.picking) rules.choose(botPick(rules.picking, rules))
        rules.move = botMove(rules)
        rules.step(DT)
        const now = readHero(rules, rules.events.splice(0), land)
        m.update({ ...now, x: now.x / SIZE, z: now.z / SIZE }, DT)
        for (const k of signs) if (now[k] !== undefined) seen[k] = (seen[k] ?? 0) + 1
        far = Math.max(far, Math.hypot(m.x * SIZE - now.x, m.z * SIZE - now.z))
        if (!m.bones.every((b) => b.m.every(Number.isFinite) && b.t.every(Number.isFinite))) throw new Error(`${relic}: 뼈의 자리가 숫자가 아니다`)
      }
      for (const k of signs) expect(seen[k], `${relic}: ${k}`).toBeGreaterThan(0)
      expect(far, relic).toBeLessThan(0.6)
    }
  })

  it('책을 꽂아도 팔은 주먹마다 한 번 나가고 빈손과 같은 법으로 번갈아 나간다: 0.6초 넘게 쉬면 오른팔부터다', { timeout: 60_000 }, () => {
    for (const book of [[], ['mjolnir', 'aegis', 'hermes'], ['nike', 'nike', 'nike', 'megingjord']] as const) {
      let s = 77
      const night = new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, { book, endless: true })
      const land = new Land(night.run.map, REGION)
      const m = new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, PACKS.book)
      const { slash } = m as unknown as { slash: { arm: number; t: number } }
      // 화면의 날과 니케의 옆 날(fist-light.ts)이 따르는 팔이다
      const arm = new Arm()
      let [rest, turn] = [9, 1]
      const sides = new Set<number>()
      for (let i = 0; i < 60 * 60; i++) {
        if (night.asking) night.pick(night.botPick())
        const events = night.step(DT, night.botMove())
        const now = readHero(night.run, events, land)
        const was = slash.t
        m.update({ ...now, x: now.x / SIZE, z: now.z / SIZE }, DT)
        arm.step(DT)
        rest += DT
        const told = events.filter((e) => e.type === 'swing').length
        // 팔이 새로 나가면 그 팔의 시계가 0으로 돌아간다
        expect(slash.t < was ? 1 : 0, `${book} ${i}`).toBe(told)
        if (!told) continue
        arm.swing()
        turn = rest > 0.6 ? -1 : -turn
        rest = 0
        expect([slash.arm, arm.now], `${book} ${i}`).toEqual([turn, turn])
        sides.add(turn)
      }
      expect(sides.size, `${book}`).toBe(2)
    }
  })

  it('규칙의 사건을 몸짓으로 읽는다: 화면의 오른쪽 · 아래가 모델의 +x · +z 다', () => {
    const at = { at: (x: number, y: number) => ({ x: x * 0.05, z: y * 0.05 }) }
    const rules = (down: number, thor = false) => ({ hero: { x: 20, y: 40 }, down, hasClass: (id: string) => thor && id === 'thor', relics: {}, slotted: () => [], foes: [], bullets: [] }) as unknown as Parameters<typeof readHero>[0]
    const events = [{ type: 'swing', x: 0, y: 0, a: 0, r: 1 }, { type: 'hurt', amt: 1, x: 0, y: 0, big: true }] satisfies RunEvent[]
    expect(readHero(rules(0), events, at)).toMatchObject({ x: 1, z: 2, down: false, thor: false, slash: Math.PI / 2, hurt: 1 })
    expect(readHero(rules(0), [{ type: 'swing', x: 0, y: 0, a: Math.PI / 2, r: 1 }, { type: 'thunder', x: 0, y: 0, r: 1 }], at)).toMatchObject({ slash: expect.closeTo(0), call: true })
    expect(readHero(rules(2), [], at)).toMatchObject({ x: 1, z: 2, down: true, thor: false })
    expect(readHero(rules(0, true), [], at).thor).toBe(true)
    // 책을 든 판(#304)의 겉장에는 꽂은 유물이 꽂은 차례대로, 같은 것은 한 번만 켜진다. 책이 없는 판에서는 지닌 유물이다
    const lit = (more: object) => readHero(Object.assign(rules(0), { relics: { idun: 2, artemis: 1 } }, more), [], at).relics
    expect(lit({})).toEqual(['idun', 'artemis'])
    expect(lit({ fist: { book: ['aegis', 'mjolnir', 'aegis', 'nike'] } })).toEqual(['aegis', 'mjolnir', 'nike'])
    expect(lit({ fist: { book: [] } })).toEqual([])
    // 토르인 동안에만 곁의 적과 적의 불을 본다. 돌진을 벼르는 적은 내닫을 길도 함께다 (여기서는 주인공까지 닿는 빠르기다)
    const foe = (x: number, y: number, more = {}) => ({ x, y, r: 5, hp: 1, wind: 0, dashT: 0, speed: 30 / (2.4 * 0.45), ...more })
    const crowd = { foes: [foe(20, 0), foe(60, 40, { wind: 0.4 }), foe(0, 40, { hp: 0 }), foe(20, 400)], bullets: [{ x: 20, y: 20, vx: 0, vy: 60 }] }
    const near = readHero(Object.assign(rules(0, true), crowd), [], at).near!
    expect(near.map((o) => [o.x, o.z].map((v) => Math.round(v * 10) / 10))).toEqual([[1, 0], [2, 2], [3, 2], [1, 1.2]])
    expect(near[1]!.wide).toBeGreaterThan(1)
    expect(readHero(Object.assign(rules(0), crowd), [], at).near).toBeUndefined()
    // 고른 유물의 몸짓. 쇠장갑은 걷는 쪽에서 다가오는 것에만 손을 내민다
    const chosen = (relic: string, more = {}) => Object.assign(rules(0, true), { thor: { relic, stride: { x: 1, y: 0 }, line: null }, move: { x: 1, y: 0 } }, more) as Parameters<typeof readHero>[0]
    const shot = (x: number, vx: number) => ({ x, y: 40, vx, vy: 0 })
    expect(readHero(chosen('gloves', { bullets: [shot(40, -60)] }), [], at).guard).toBeCloseTo(Math.PI / 2)
    expect(readHero(chosen('gloves', { bullets: [shot(40, 60), shot(0, 60), shot(200, -60)] }), [], at).guard, '멀어지는 것 · 등 뒤의 것 · 먼 것').toBeUndefined()
    expect(readHero(chosen('gloves', { foes: [foe(20 + 50, 40, { wind: 0.4 })] }), [], at).guard, '돌진을 벼르는 적').toBeCloseTo(Math.PI / 2)
    const caught = (dx: number, dy: number, called: boolean): RunEvent => ({ type: 'thorCatch', what: 'shot', x: 0, y: 0, dx, dy, called })
    expect(readHero(chosen('gloves'), [caught(1, 0, false), caught(0, 1, true), caught(-1, 0, false)], at).caught, '여럿이면 벼락을 부른 것').toEqual({ yaw: 0, called: true })
    expect(readHero(chosen('chariot'), [], at)).toMatchObject({ chariot: true })
    const line = { id: 1, x: 20, y: 40, x2: -30, y2: 40, k: 0.5 }
    const hooked = (move: { x: number; y: number }, moving = true) => readHero(chosen('hook', { hero: { x: 20, y: 40, moving }, move, thor: { relic: 'hook', stride: move, line } }), [], at).line
    expect(hooked({ x: 1, y: 0 }), '걸린 적에게서 물러난다').toEqual({ yaw: -Math.PI / 2, k: 0.5 })
    expect(hooked({ x: -1, y: 0 }), '적에게 간다').toBeUndefined()
    expect(hooked({ x: 1, y: 0 }, false), '서 있다').toBeUndefined()
    expect(readHero(chosen('hook'), [{ type: 'thorPull', id: 1, x: 20, y: 140, x2: 20, y2: 100, t: 0.18 }], at).haul, '사건의 자리는 적의 것').toBeCloseTo(0)
    // 고른 유물로 부른 벼락에는 땅을 누르지 않는다
    expect(readHero(rules(0, true), [{ type: 'thorCall', relic: 'gloves', x: 0, y: 0, r: 1, hits: 1 }, { type: 'thunder', x: 0, y: 0, r: 1 }], at).call).toBeUndefined()
  })

  it('등에 진 것은 주소로 고르고, 걸음과 뼈는 무엇을 졌는지 모른다', () => {
    expect(packFrom('?autoplay').model).toBe('book')
    expect(packFrom('?pack=bell').model).toBe('bell')
    const bones = (pack: Pack) => {
      let last: readonly Rigid[] = []
      run(WALKS['90도로 걷기']!, { ...pack, grip: PACKS.book.grip }, (m) => (last = m.bones))
      return last
    }
    const own: number[] = [B.pack, ...EXTRAS]
    const [book, bell] = [bones(PACKS.book), bones(PACKS.bell)]
    book.forEach((b, i) => (own.includes(i) ? expect(b).not.toEqual(bell[i]) : expect(b).toEqual(bell[i])))
  })
})

describe('신이 된 책 (#389)', { timeout: 60_000 }, () => {
  const { run: base } = new Night(() => 0.5)
  const land = { at: (x: number, y: number) => ({ x: x * 0.052, z: y * 0.052 }), height: () => 0 } as unknown as Land
  /** 그 책을 꽂은 규칙의 한 걸음. 점검 페이지(story/shards.ts)가 만드는 것과 같다. 작은 자리에 켜지던 옛 유물을 함께 들려, 신이 된 책이 그 자리를 비우는지 본다 */
  const holding = (book: readonly ShardId[], x = 0, y = 0, god = book.length === SEATS ? godOf(book) : null) =>
    Object.create(base, Object.fromEntries(Object.entries({ hero: { ...base.hero, x, y }, foes: [], bullets: [], teles: [], relics: { mjolnir: 1, aegis: 1, hermes: 1 }, down: 0, thor: null, hasClass: () => false, fist: { book, god, air: [] } }).map(([k, value]) => [k, { value }]))) as Run
  /** 화면 없이 선 주인공. 등의 책이 펼쳐진 만큼과, 두 쪽의 큰 자리와 작은 자리 여섯을 읽는다 */
  const standing = (yaw: number) => {
    const hero = new Hero({ add() {} } as unknown as Painter, land, [], PACKS.book)
    hero.mover.face(yaw)
    const lamp = (i: number) => {
      const { lamps } = hero['glyphs']
      return { id: EMBLEM_IDS[lamps[i * 4 + 3]!], lit: Math.max(...lamps.slice(i * 4, i * 4 + 3)) }
    }
    return {
      hero,
      /** 왼쪽 큰 자리, 오른쪽 큰 자리 */
      pages: () => [lamp(6), lamp(7)] as const,
      small: () => range(6).map((i) => lamp(8 + i).lit),
      /** 넘어가는 낱장: 1이면 오른쪽을, -1이면 왼쪽을 덮는다 */
      leaf: () => hero.mover.tome!['page'],
      open: () => hero.mover.tome!.open,
    }
  }
  /** 정해진 편을 turn 도 돌려 1초에 fps 장으로 튼다: 걷는 쪽과 주먹이 나간 쪽이 함께 돈다 */
  const show = (clip: Clip, turn: number, fps: number, see: (at: ReturnType<typeof standing>, events: readonly RunEvent[], t: number) => void) => {
    const [c, n] = [Math.cos(rad(turn)), Math.sin(rad(turn))]
    const at = standing(rad(90 - turn))
    for (let i = 0; i / fps <= clip.long; i++) {
      const [was, t] = [(i - 1) / fps, i / fps]
      const { hero, view } = clipAt(clip, t)
      const [x, y] = hero
      const events = clip.steps.filter((s) => s.t > was + 1e-6 && s.t <= t + 1e-6).flatMap((s) => s.events).map((e) => (e.type === 'swing' ? { ...e, a: e.a + rad(turn) } : e)) as RunEvent[]
      const run = holding(view!.seats.map((s) => s.id), x * c - y * n, x * n + y * c, view!.god)
      at.hero.update(readHero(run, events, land), 1 / fps)
      see(at, events, t)
    }
  }
  const last = (name: string) => GROWS.find((c) => c.name === name)!
  const CROWNED = last('마지막 조각, 토르')
  const strikes = (events: readonly RunEvent[]) => events.some((e) => e.type === 'fistGod' && e.whole)

  it('온 화면의 힘이 내리는 장에 등의 책은 다 펼쳐져 있고, 왼쪽과 오른쪽 쪽에 그 신의 두 유물이 함께 밝다. 어느 쪽을 보고 서도, 1초에 30장이어도 그렇다', () => {
    const books: [string, Clip, ShardId, ShardId][] = [
      ['토르', CROWNED, MJ, ME],
      ['섞은 책', last('섞은 책이 토르로'), MJ, ME],
      ['아테나', asGod(CROWNED, 'athena'), AE, NI],
      ['헤르메스', asGod(CROWNED, 'hermes'), HE, NI],
    ]
    for (const [name, clip, left, right] of books)
      for (const turn of [-90, 0, 90])
        for (const fps of [30, 60]) {
          let [seen, first] = [0, true]
          show(clip, turn, fps, (at, events, t) => {
            const pages = at.pages()
            if (at.open() > 0 && first) {
              first = false
              expect(t, '여섯째를 꽂은 다음에야 펼쳐진다').toBeGreaterThan(clip.steps.find((s) => s.events.some((e) => e.type === 'bookGod'))!.t)
            }
            expect(Math.max(...at.small()), `${name}: 작은 자리는 안 켠다`).toBe(0)
            if (!strikes(events)) return
            seen++
            const where = `${name} ${turn}도 ${fps}장`
            expect(pages.map((p) => p.id), where).toEqual([left, right])
            expect(at.leaf(), `${where}: 낱장`).toBe(-1)
            expect(at.open(), where).toBeGreaterThan(0.9)
            // 켜질 때의 번쩍임은 식었다: 두 문양은 0.6초 앞에 켜졌다
            for (const p of pages) expect(p.lit, where).toBeGreaterThan(1.1)
          })
          expect([seen, first]).toEqual([1, false])
        }
  })

  it('여섯을 꽂고 시작하면 첫 장부터 책이 펼쳐져 있고 두 쪽이 다 켜져 있다', () => {
    for (const [held, left, right] of [
      [[MJ, MJ, MJ, ME, ME, ME], MJ, ME],
      // 메긴교르드를 먼저 집었으면 그것이 왼쪽이다 (shards.ts 의 seatsOf)
      [[ME, MJ, MJ, MJ, AE, HE], ME, MJ],
      [[AE, NI, NI, NI, MJ, HE], AE, NI],
      [[MJ, HE, HE, HE, NI, AE], HE, NI],
    ] as const) {
      const at = standing(0)
      at.hero.update(readHero(holding(held), [], land), DT)
      const pages = at.pages()
      expect(pages.map((p) => p.id)).toEqual([left, right])
      for (const p of pages) expect(p.lit, held.join(' ')).toBeGreaterThan(0.9)
      expect([at.leaf(), at.open() > 0.9, Math.max(...at.small())]).toEqual([-1, true, 0])
    }
    for (const clip of PUNCHES.filter((c) => c.steps.some((s) => s.events.some((e) => e.type === 'fistGod')))) expect(godOf(clip.held), clip.name).not.toBeNull()
  })

  it('신이 안 된 책은 여섯 칸이 차도 덮인 채 등에 있고, 두 쪽도 안 켜진다', () => {
    show(last('신이 안 된 책'), 0, 60, (at) => expect([at.hero.mover.tome!.home, at.open(), ...at.pages().map((p) => p.lit)]).toEqual([true, 0, 0, 0]))
  })

  it('쓰러지면 책이 덮여 등으로 돌아오고, 다시 일어나면 두 쪽이 또 함께 켜진다', () => {
    const at = standing(0)
    const book = [HE, HE, HE, NI, NI, AE] as const
    const step = (down: number, sec: number) => {
      for (const _ of range(Math.round(sec / DT))) at.hero.update(readHero(Object.create(holding(book), { down: { value: down } }) as Run, [], land), DT)
    }
    step(0, 1)
    expect(at.pages().map((p) => p.lit > 0.9)).toEqual([true, true])
    step(1, 2)
    expect([at.hero.mover.tome!.home, ...at.pages().map((p) => p.lit)]).toEqual([true, 0, 0])
    let [left, right] = [-1, -1]
    for (const i of range(180)) {
      step(0, DT)
      const [l, r] = at.pages()
      if (left < 0 && l.lit > 0.05) left = i
      if (right < 0 && r.lit > 0.05) right = i
    }
    expect(left).toBeGreaterThan(30)
    expect(right, '한 장에 함께').toBe(left)
    expect(left * DT, '책이 펼쳐지는 데 걸리는 시간은 세상이 서는 동안이다').toBeLessThan(FIST_GUESS.calm)
  })
})

describe('얼굴 여덟', { timeout: 60_000 }, () => {
  const raw = LOOKS.map((_, i) => PARTS[`head${i + 1}`]!.make().bake())
  const heads = raw.map((p, i) => thin(p, PARTS[`head${i + 1}`]!.gather))
  /** 살에는 빛이 비치는 값이 있고 털에는 없다 */
  const hairs = heads.map((p) => range(p.pos.length / 3).filter((i) => p.dat[i * 4 + 1]! < 0.1 && i % 5 === 0))

  it('지금 머리는 1번 얼굴이고, 여덟이 저마다 다르며, 면의 수가 1번의 1.3배를 넘지 않는다', () => {
    expect(heads).toHaveLength(8)
    expect(heads[0]!.pos).toEqual(parts.head.pos)
    expect(new Set(heads.map((p) => p.idx.length)).size).toBe(8)
    for (const [i, p] of heads.entries()) expect(p.idx.length / heads[0]!.idx.length, `${i + 1}번`).toBeLessThan(1.3)
  })

  it('살갗에 구멍이 없다: 모서리마다 두 면이 맞물려 닫혀 있다', () => {
    for (const [n, p] of raw.entries()) {
      const key = new Map<string, number>()
      const at = range(p.pos.length / 3).map((i) => {
        const place = range(3).map((r) => Math.round(p.pos[i * 3 + r]! * 1e4)).join()
        if (!key.has(place)) key.set(place, key.size)
        return key.get(place)!
      })
      /** 모서리마다 거기 닿은 면의 수, 길이 */
      const edges = new Map<string, [number, number]>()
      for (let t = 0; t < p.idx.length; t += 3) {
        if (p.dat[p.idx[t]! * 4 + 1]! < 0.1) continue
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
          const [i, j] = [p.idx[t + a]!, p.idx[t + b]!]
          const [from, to] = [at[i]!, at[j]!]
          const name = from < to ? `${from} ${to}` : `${to} ${from}`
          const edge = edges.get(name) ?? [0, Math.hypot(...range(3).map((r) => p.pos[i * 3 + r]! - p.pos[j * 3 + r]!))]
          edge[0]++
          edges.set(name, edge)
        }
      }
      expect(edges.size, `${n + 1}번`).toBeGreaterThan(5000)
      // 한 면에만 닿은 모서리가 구멍의 둘레다
      expect([...edges.values()].reduce((sum, [faces, long]) => sum + (faces % 2 ? long : 0), 0), `${n + 1}번: 구멍의 둘레`).toBeLessThan(0.001)
    }
  })

  it('걷고 돌고 베고 맞고 쓰러지고 토르가 되는 동안 머리카락과 수염이 옷과 책을 뚫지 않고, 목에서 찢어지지 않는다', () => {
    /** 머리와 가슴 사이에서 휘는 곳의 이어진 점들: [점, 점, 서 있을 때의 거리] */
    const bends = heads.map((p) => {
      const between = (i: number) => range(4).filter((k) => p.weight[i * 4 + k]! > 0.001).length > 1
      const edges = new Map<number, [number, number, number]>()
      for (let t = 0; t < p.idx.length; t += 3)
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
          const [i, j] = [p.idx[t + a]!, p.idx[t + b]!]
          if (i < j && (between(i) || between(j))) edges.set(i * 1e6 + j, [i, j, Math.hypot(...range(3).map((r) => p.pos[i * 3 + r]! - p.pos[j * 3 + r]!))])
        }
      return [...edges.values()]
    })
    const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    const plays = Object.entries({ ...WALKS, ...ACTS, ...THOR }).filter(([name]) => !/^1초에|^(45|90|135|180|225|270|315)도로 걷다가/.test(name))
    for (const [name, play] of plays) {
      let frame = 0
      const worst = heads.map(() => ({ cloth: -1, book: -1, torn: 0 }))
      run(play, PACKS.book, (m) => {
        if (frame++ % 9) return
        const chest = m.bones[B.chest]!
        const back = flip(chest.m)
        for (const [n, p] of heads.entries()) {
          const w = worst[n]!
          for (const i of hairs[n]!) {
            const at = bent(p, m.bones, i)
            const seat = spin(back, add(at, chest.t, -1))
            if (seat[1] < 1.72) w.cloth = Math.max(w.cloth, -GARMENT.d(...seat))
            w.book = Math.max(w.book, inBook(m.bones, at))
          }
          for (const [i, j, rest] of bends[n]!) w.torn = Math.max(w.torn, far(bent(p, m.bones, i), bent(p, m.bones, j)) - rest)
        }
      })
      for (const [n, { cloth, book, torn }] of worst.entries()) {
        // 세게 맞거나 베면 턱도 앞섶에 2cm 눌린다
        expect(cloth, `${name}, ${n + 1}번: 옷 속으로 든 털`).toBeLessThan(name in WALKS ? 0.015 : 0.025)
        expect(book, `${name}, ${n + 1}번: 책 속으로 든 털`).toBeLessThan(0.02)
        expect(torn, `${name}, ${n + 1}번: 늘어난 털`).toBeLessThan(0.05)
      }
    }
  })

  it('얼굴을 고르는 동안 몸과 등짐을 먼저 빚고, 고른 머리를 그 사이에 끼운다', async () => {
    const asked: string[] = []
    vi.stubGlobal('Worker', class {
      onmessage?: (e: { data: string }) => void
      postMessage({ name }: { name: string }) {
        asked.push(name)
        queueMicrotask(() => this.onmessage?.({ data: name }))
      }
      terminate() {}
    })
    let choose!: (name: string) => void
    const chosen = new Promise<string>((done) => (choose = done))
    const baked = bakeHero(PACKS.book, { head: chosen.then((name) => bakeApart(name)) })
    await new Promise((done) => setTimeout(done))
    expect(asked).toEqual(['body', 'book'])
    choose('head6')
    expect(await baked).toEqual(['body', 'head6', 'book'])
    vi.unstubAllGlobals()
  })
})

describe('얼굴을 고르는 화면', () => {
  it('얼굴마다 큰 그림과 작은 칸의 그림이 하나씩 있다', () => {
    const shots = Object.keys(import.meta.glob('../src/look3d/faces/*.webp'))
    expect(shots.map((path) => path.split('/').pop()).sort()).toEqual(LOOKS.flatMap((_, i) => [`${i + 1}-small.webp`, `${i + 1}.webp`]))
  })

  it('방향키와 WASD로 넷씩 두 줄을 오가고, 끝에서 더 가면 반대쪽으로 돌아온다. 숫자는 그 번호로 간다', () => {
    expect(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].map((code) => stepFace(1, code))).toEqual([2, 8, 5, 5])
    expect(['KeyD', 'KeyA', 'KeyS', 'KeyW'].map((code) => stepFace(8, code))).toEqual([1, 7, 4, 4])
    expect(['Digit3', 'Numpad8'].map((code) => stepFace(6, code))).toEqual([3, 8])
    // 고르는 글쇠가 아니면 그대로다
    expect(['Digit9', 'Digit0', 'Enter', 'Space', 'Tab'].map((code) => stepFace(6, code))).toEqual([6, 6, 6, 6, 6])
  })

  it('이 기기에 남은 얼굴로 연다. 처음이거나, 엉뚱한 것이 적혀 있거나, 저장이 막혀 있으면 첫째다', () => {
    let kept: string | null = null
    vi.stubGlobal('localStorage', { getItem: () => kept })
    for (const [written, face] of [[null, 1], ['6', 6], ['8', 8], ['0', 1], ['9', 1], ['2.5', 1], ['여섯', 1], ['', 1]] as const) {
      kept = written
      expect(recallFace(), `적힌 것: ${written}`).toBe(face)
    }
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('막혔다') } })
    expect(recallFace()).toBe(1)
    vi.unstubAllGlobals()
  })

  it('봇이 놀 때, 빠르기를 잴 때, 주소에 얼굴을 적었을 때는 묻지 않고 연다', () => {
    const opened = ['face=3', 'autoplay', 'heavy&face=8', 'autoplay&face=99'].map((query) => chooseFace(new URLSearchParams(query)).head)
    expect(opened).toEqual(['head3', 'head1', 'head8', 'head1'])
  })
})
