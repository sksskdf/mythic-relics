import { describe, expect, it } from 'vitest'

import { botMove } from '../src/dev/bot'
import type { RunEvent } from '../src/game/run'
import { readHero, SIZE } from '../src/look3d/hero'
import { Land } from '../src/look3d/land'
import type { V3 } from '../src/look3d/models/clay'
import type { Rigged } from '../src/look3d/models/doll'
import { bakePart } from '../src/look3d/models/hero'
import { Mover, type Seen } from '../src/look3d/moves'
import { packFrom, PACKS, type Pack } from '../src/look3d/pack'
import { B, type Rigid } from '../src/look3d/rig'
import { Night, REGION } from '../src/look3d/start'

/** 모델의 키 */
const TALL = 1.95
const DT = 1 / 60
/** 데모를 시작할 때의 빠르기와, 빠르기 유물을 다 모았을 때 (미터/초) */
const FAST = 3.536
const FASTEST = 7.96

// ===== 대본: 규칙이 할 법한 일을 차례로 넣는다 =====
type Do = Pick<Seen, 'slash' | 'hurt' | 'call'> & { fall?: number; push?: [number, number] }
interface Play {
  yaw?: number
  /** [몇 초, 오른쪽 빠르기, 아래쪽 빠르기] */
  walk: [number, number, number][]
  /** [언제, 무엇을] */
  acts?: [number, Do][]
}
const toward = (deg: number, v = FAST): [number, number] => [Math.sin((deg * Math.PI) / 180) * v, Math.cos((deg * Math.PI) / 180) * v]
const EIGHT = [0, 45, 90, 135, 180, 225, 270, 315]
const slashes = (yaw: number, times: number[]) => times.map((t): [number, Do] => [t, { slash: yaw }])

const WALKS: Record<string, Play> = {
  ...Object.fromEntries(EIGHT.map((a) => [`${a}도로 걷기`, { yaw: (a * Math.PI) / 180, walk: [[0.2, 0, 0], [1.4, ...toward(a)]] } satisfies Play])),
  ...Object.fromEntries([0.4, 1.4, 2.6, FASTEST].map((v) => [`1초에 ${v}미터`, { yaw: 1.57, walk: [[0.2, 0, 0], [1.6, v, 0]] } satisfies Play])),
  '출발과 멈춤': { yaw: 1.57, walk: [[0.3, 0, 0], [0.5, FAST, 0], [0.4, 0, 0], [0.23, FAST, 0], [0.7, 0, 0]] },
  되돌기: { yaw: 1.57, walk: [[0.6, FAST, 0], [0.6, -FAST, 0], [0.35, FAST, 0], [0.5, -FAST, 0]] },
  '직각으로 돌기': { yaw: 1.57, walk: [[0.5, FAST, 0], [0.5, 0, FAST], [0.4, -FAST, 0], [0.4, 0, -FAST]] },
  '빙 돌기': { walk: EIGHT.concat(EIGHT).map((a) => [0.13, ...toward(a)]) },
}
const ACTS: Record<string, Play> = {
  '서서 숨쉬기': { walk: [[6, 0, 0]] },
  ...Object.fromEntries([0, 90, 180, 270].map((a) => [`걸으며 ${a}도 쪽 베기`, { walk: [[0.2, 0, 0], [1.6, 0, FAST]], acts: slashes((a * Math.PI) / 180, [0.4, 0.73, 1.06, 1.25, 1.44]) } satisfies Play])),
  '서서 베기': { walk: [[2, 0, 0]], acts: [...slashes(0, [0.3]), ...slashes(2.8, [0.63]), ...slashes(-1.5, [0.96])] },
  맞기: { walk: [[0.4, 0, 0], [1.6, 0, FAST]], acts: [[0.2, { hurt: 0.4, push: [0, -0.21] }], [0.8, { hurt: 1, push: [0.36, 0] }], [1.3, { hurt: 1, push: [-0.1, -0.34] }]] },
  '서서 땅 누르기': { walk: [[1.6, 0, 0]], acts: [[0.3, { call: true }]] },
  '걸으며 땅 누르기': { walk: [[1.6, 0, FAST]], acts: [[0.5, { call: true }]] },
  '쓰러졌다 일어나기': { walk: [[0.3, 0, FAST], [3.2, 0, 0]], acts: [[0.4, { fall: 1.6 }]] },
  '일어나자마자 걷기': { walk: [[0.4, 0, 0], [2.4, FAST, 0]], acts: [[0.3, { fall: 1.2 }]] },
}

/** 대본대로 움직이며 한 걸음마다 살핀다. moved 는 성소로 옮겨진 걸음 */
function run(play: Play, pack: Pack, see: (m: Mover, moved: boolean) => void) {
  const m = new Mover((x, z) => 0.05 * Math.sin(x) * Math.cos(z * 0.7), pack)
  m.face(play.yaw ?? 0)
  const acts = [...(play.acts ?? [])]
  let [x, z, t, up] = [0, 0, 0, -1]
  m.update({ x, z }, DT)
  for (const [sec, vx, vz] of play.walk)
    for (let i = 0; i < Math.round(sec / DT); i++) {
      t += DT
      const back = up > 0 && t >= up
      if (back) {
        up = -1
        x += 6
      } else if (up < 0) {
        x += vx * DT
        z += vz * DT
      }
      const act = acts[0] && acts[0][0] <= t ? acts.shift()![1] : {}
      if (act.fall) up = t + act.fall
      x += act.push?.[0] ?? 0
      z += act.push?.[1] ?? 0
      m.update({ ...act, x: x / SIZE, z: z / SIZE, down: up > 0 }, DT)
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
const parts = { body: bakePart('body'), head: bakePart('head'), book: bakePart('book'), bell: bakePart('bell') }

describe('밤숲의 주인공', { timeout: 60_000 }, () => {
  it('디딘 발은 어떻게 걸어도 키의 5%보다 적게 미끄러지고 땅에 묻히거나 뜨지 않는다', () => {
    const { body } = parts
    const soles = [B.footL, B.footR].map((foot) => range(body.pos.length / 3).filter((i) => body.joint[i * 4] === foot && body.weight[i * 4]! > 0.99 && body.pos[i * 3 + 1]! < 0.05))
    for (const [name, play] of Object.entries({ ...WALKS, ...ACTS })) {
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

  for (const pack of Object.values(PACKS))
    it(`모든 몸짓의 모든 때에 점의 자리가 숫자이고, 몸 · 옷 · 끈이 찢어지지 않는다 (${pack.model})`, () => {
      const worn = pack.model === 'book' ? [parts.body, parts.head, parts.book] : [parts.bell]
      for (const p of worn) {
        const n = p.pos.length / 3
        const edges = new Map<number, number>()
        for (let t = 0; t < p.idx.length; t += 3)
          for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
            const [i, j] = [p.idx[t + a]!, p.idx[t + b]!].sort((u, v) => u - v) as [number, number]
            edges.set(i * n + j, Math.hypot(p.pos[i * 3]! - p.pos[j * 3]!, p.pos[i * 3 + 1]! - p.pos[j * 3 + 1]!, p.pos[i * 3 + 2]! - p.pos[j * 3 + 2]!))
          }
        for (const [name, play] of Object.entries({ ...WALKS, ...ACTS })) {
          let [frame, worst] = [0, 0]
          run(play, pack, (m) => {
            if (frame++ % 7) return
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
    const fall = track(ACTS['쓰러졌다 일어나기']!, B.head, brow!)
    expect(Math.min(...fall)).toBeLessThan(0.55)
    expect(fall.at(-1)).toBeGreaterThan(1.6)
    // 벨 때는 오른손이 벤 쪽의 한편에서 다른 편으로 간다
    const sides: number[] = []
    run(ACTS['걸으며 0도 쪽 베기']!, PACKS.book, (m) => sides.push(m.bones[B.foreR]!.m.slice(0, 3).reduce((s, v, i) => s + v * palm![i]!, m.bones[B.foreR]!.t[0])))
    expect(Math.max(...sides) - Math.min(...sides)).toBeGreaterThan(0.6)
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

  it('규칙의 사건을 몸짓으로 읽는다: 화면의 오른쪽 · 아래가 모델의 +x · +z 다', () => {
    const at = { at: (x: number, y: number) => ({ x: x * 0.05, z: y * 0.05 }) }
    const rules = (down: number) => ({ hero: { x: 20, y: 40 }, down }) as Parameters<typeof readHero>[0]
    const events = [{ type: 'swing', x: 0, y: 0, a: 0, r: 1 }, { type: 'hurt', amt: 1, x: 0, y: 0, big: true }] satisfies RunEvent[]
    expect(readHero(rules(0), events, at)).toEqual({ x: 1, z: 2, down: false, slash: Math.PI / 2, hurt: 1 })
    expect(readHero(rules(0), [{ type: 'swing', x: 0, y: 0, a: Math.PI / 2, r: 1 }, { type: 'thunder', x: 0, y: 0, r: 1 }], at)).toMatchObject({ slash: expect.closeTo(0), call: true })
    expect(readHero(rules(2), [], at)).toEqual({ x: 1, z: 2, down: true })
  })

  it('등에 진 것은 주소로 고르고, 걸음과 뼈는 무엇을 졌는지 모른다', () => {
    expect(packFrom('?autoplay').model).toBe('book')
    expect(packFrom('?pack=bell').model).toBe('bell')
    const bones = (pack: Pack) => {
      let last: readonly Rigid[] = []
      run(WALKS['90도로 걷기']!, { ...pack, grip: PACKS.book.grip }, (m) => (last = m.bones))
      return last
    }
    const own: number[] = [B.pack, B.extra1, B.extra2]
    const [book, bell] = [bones(PACKS.book), bones(PACKS.bell)]
    book.forEach((b, i) => (own.includes(i) ? expect(b).not.toEqual(bell[i]) : expect(b).toEqual(bell[i])))
  })
})
