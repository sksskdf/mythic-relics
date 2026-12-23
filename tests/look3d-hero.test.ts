import { describe, expect, it } from 'vitest'

import { botMove } from '../src/dev/bot'
import type { RunEvent } from '../src/game/run'
import { EMBLEM_IDS } from '../src/look3d/emblem'
import { Glyphs, type Held } from '../src/look3d/glyphs'
import { readHero, SIZE } from '../src/look3d/hero'
import { Land } from '../src/look3d/land'
import type { V3 } from '../src/look3d/models/clay'
import type { Rigged } from '../src/look3d/models/doll'
import { bakePart } from '../src/look3d/models/hero'
import { Mover, type Seen } from '../src/look3d/moves'
import { BOOK, packFrom, PACKS, SEAT, type Pack } from '../src/look3d/pack'
import { add, B, EXTRAS, flip, spin, type Rigid } from '../src/look3d/rig'
import { Night, REGION } from '../src/look3d/start'
import type { Near } from '../src/look3d/tome'

/** 모델의 키 */
const TALL = 1.95
const DT = 1 / 60
/** 데모를 시작할 때의 빠르기와, 빠르기 유물을 다 모았을 때 (미터/초) */
const FAST = 3.536
const FASTEST = 7.96

// ===== 대본: 규칙이 할 법한 일을 차례로 넣는다 =====
type Do = Pick<Seen, 'slash' | 'hurt' | 'call' | 'thor'> & { fall?: number; push?: [number, number] }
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
/** 토르인 동안: 책은 등을 떠나 있고 두 팔은 비어 있다 */
const THOR: Record<string, Play> = {
  ...Object.fromEntries(EIGHT.map((a) => [`${a}도로 걷다가 토르가 되어 돌기`, { yaw: (a * Math.PI) / 180, walk: [[0.5, ...toward(a)], [0.9, ...toward(a)], [0.4, ...toward(a + 90)], [0.4, ...toward(a + 270)], [0.3, 0, 0]], acts: [[0.4, { thor: true }]] } satisfies Play])),
  '서서 토르가 되기': { walk: [[2, 0, 0]], acts: [[0.3, { thor: true }]] },
  '토르로 베고 맞고 누르기': { walk: [[0.5, 0, 0], [2, FAST, 0]], acts: [[0, { thor: true }], ...slashes(1.57, [1.2]), ...slashes(0, [1.5]), [1.8, { hurt: 1, push: [0.36, 0] }], [2.1, { call: true }]] },
  '토르로 쓰러졌다 일어나기': { walk: [[1.4, 0, FAST], [3.2, 0, 0]], acts: [[0, { thor: true }], [1.4, { fall: 1.6 }]] },
  '되자마자 쓰러지기': { yaw: Math.PI, walk: [[3, 0, 0]], acts: [[0.3, { thor: true }], [0.6, { fall: 1.4 }]] },
}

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
      const act = acts[0] && acts[0][0] <= t ? acts.shift()![1] : {}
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
    for (const [name, play] of Object.entries({ ...WALKS, ...ACTS, ...THOR })) {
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
        /** 이 점이 뼈 하나만 따르면 그 뼈, 여럿을 따르면 -1 */
        const lone = (i: number) => (p.weight[i * 4]! > 0.999 ? p.joint[i * 4]! : -1)
        for (let t = 0; t < p.idx.length; t += 3)
          for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
            const [i, j] = [p.idx[t + a]!, p.idx[t + b]!].sort((u, v) => u - v) as [number, number]
            // 한 뼈에 단단히 묶인 것은 찢어지지 않는다. 떠오르는 책은 통째로 커진다
            if (lone(i) >= 0 && lone(i) === lone(j)) continue
            edges.set(i * n + j, Math.hypot(p.pos[i * 3]! - p.pos[j * 3]!, p.pos[i * 3 + 1]! - p.pos[j * 3 + 1]!, p.pos[i * 3 + 2]! - p.pos[j * 3 + 2]!))
          }
        for (const [name, play] of Object.entries({ ...WALKS, ...ACTS, ...THOR })) {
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
    const hit = track(ACTS['맞기']!, B.head, brow!)
    expect(Math.min(...stand) - Math.min(...hit), '맞으면 머리가 꺾인다').toBeGreaterThan(0.08)
    expect(hit.at(-1), '맞고도 다시 선다').toBeGreaterThan(1.55)
    const fall = track(ACTS['쓰러졌다 일어나기']!, B.head, brow!)
    expect(Math.min(...fall)).toBeLessThan(0.55)
    expect(fall.at(-1)).toBeGreaterThan(1.6)
    // 벨 때는 오른손이 벤 쪽의 한편에서 다른 편으로 간다
    const sides: number[] = []
    run(ACTS['걸으며 0도 쪽 베기']!, PACKS.book, (m) => sides.push(m.bones[B.foreR]!.m.slice(0, 3).reduce((s, v, i) => s + v * palm![i]!, m.bones[B.foreR]!.t[0])))
    expect(Math.max(...sides) - Math.min(...sides)).toBeGreaterThan(0.6)
  })

  it('토르가 되면 책이 떠올라 머리 위 뒤쪽에 펼쳐지고, 쓰러지면 덮여 등으로 돌아온다', () => {
    /** 뼈에 매인 자리가 화면에서 어디인가 (오른쪽, 위) */
    const onScreen = (m: Mover, bone: number, p: V3) => {
      const { m: a, t } = m.bones[bone]!
      const [x, y, z] = [0, 3, 6].map((r) => a[r]! * p[0] + a[r + 1]! * p[1] + a[r + 2]! * p[2] + t[r / 3]!) as V3
      const [c, s] = [Math.cos(m.yaw), Math.sin(m.yaw)]
      return [c * x + s * z, y * Math.cos(35 * (Math.PI / 180)) - (c * z - s * x) * Math.sin(35 * (Math.PI / 180))] as const
    }
    const worn = (m: Mover) => EXTRAS.every((b) => m.bones[b]!.m.every((v, i) => Math.abs(v - m.bones[B.pack]!.m[i]!) < 1e-9) && m.bones[b]!.t.every((v, i) => Math.abs(v - m.bones[B.pack]!.t[i]!) < 1e-9))
    for (const yaw of EIGHT.map((a) => (a * Math.PI) / 180)) {
      const seen: { t: number; worn: boolean; open: number; x: number; y: number }[] = []
      run({ yaw, walk: [[3.4, 0, 0]], acts: [[0.5, { thor: true }], [2, { fall: 3 }]] }, PACKS.book, (m) => {
        const [page, brow] = [onScreen(m, EXTRAS[0], [SEAT.at[0], SEAT.at[1], SEAT.at[2]]), onScreen(m, B.head, [0, 1.75, 0.1])]
        seen.push({ t: (seen.length + 1) * DT, worn: worn(m), open: m.tome!.open, x: page[0] - brow[0], y: page[1] - brow[1] })
      })
      const during = (from: number, to: number) => seen.filter((s) => s.t > from && s.t < to)
      expect(during(0, 0.49).every((s) => s.worn && s.open === 0), '토르가 되기 전에는 덮인 채 등에 있다').toBe(true)
      for (const s of during(1.5, 1.99)) {
        expect(s.open, '활짝 펼쳐져 있다').toBeGreaterThan(0.9)
        expect(Math.abs(s.x), '머리 바로 위').toBeLessThan(0.35)
        expect(s.y).toBeGreaterThan(0.3)
        expect(s.y).toBeLessThan(1)
      }
      // 책에 눌려 엎어지는 때(0.66초)까지는 등에 와 있다
      expect(during(2.66, 3.4).every((s) => s.worn && s.open === 0), '덮여 등으로 돌아왔다').toBe(true)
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

  it('떠 있는 책은 걷고 돌고 베고 맞는 동안 몸과 머리에 닿지 않는다', () => {
    const { body, head } = parts
    const points = [body, head].flatMap((p) => range(p.pos.length / 3).filter((i) => i % 23 === 0).map((i) => [p, i] as const))
    for (const [name, play] of Object.entries(THOR)) {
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

  it('규칙의 사건을 몸짓으로 읽는다: 화면의 오른쪽 · 아래가 모델의 +x · +z 다', () => {
    const at = { at: (x: number, y: number) => ({ x: x * 0.05, z: y * 0.05 }) }
    const rules = (down: number, thor = false) => ({ hero: { x: 20, y: 40 }, down, hasClass: (id: string) => thor && id === 'thor', relics: {}, slotted: () => [], foes: [], bullets: [] }) as unknown as Parameters<typeof readHero>[0]
    const events = [{ type: 'swing', x: 0, y: 0, a: 0, r: 1 }, { type: 'hurt', amt: 1, x: 0, y: 0, big: true }] satisfies RunEvent[]
    expect(readHero(rules(0), events, at)).toMatchObject({ x: 1, z: 2, down: false, thor: false, slash: Math.PI / 2, hurt: 1 })
    expect(readHero(rules(0), [{ type: 'swing', x: 0, y: 0, a: Math.PI / 2, r: 1 }, { type: 'thunder', x: 0, y: 0, r: 1 }], at)).toMatchObject({ slash: expect.closeTo(0), call: true })
    expect(readHero(rules(2), [], at)).toMatchObject({ x: 1, z: 2, down: true, thor: false })
    expect(readHero(rules(0, true), [], at).thor).toBe(true)
    // 토르인 동안에만 곁의 적과 적의 불을 본다. 돌진을 벼르는 적은 주인공까지의 길도 함께다
    const foe = (x: number, y: number, more = {}) => ({ x, y, r: 5, hp: 1, wind: 0, dashT: 0, ...more })
    const crowd = { foes: [foe(20, 0), foe(60, 40, { wind: 0.4 }), foe(0, 40, { hp: 0 }), foe(20, 400)], bullets: [{ x: 20, y: 20, vx: 0, vy: 60 }] }
    const near = readHero(Object.assign(rules(0, true), crowd), [], at).near!
    expect(near.map((o) => [o.x, o.z].map((v) => Math.round(v * 10) / 10))).toEqual([[1, 0], [3, 2], [2, 2], [1, 1.2]])
    expect(near[2]!.wide).toBeGreaterThan(1)
    expect(readHero(Object.assign(rules(0), crowd), [], at).near).toBeUndefined()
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
