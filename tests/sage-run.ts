import { THOR_RELIC_IDS, type ThorRelicId } from '../src/data/classes'
import { routeIndex } from '../src/game/map'
import type { RunEvent } from '../src/game/run'
import { MIMICS } from '../src/look3d/intro/mimics'
import { METER, viewOf } from '../src/look3d/land'
import { Night, type Start } from '../src/look3d/start'

/** 처음부터 숲의 끝의 현자를 이길 때까지 한 판을 사람 흉내로 돈다 (sage-fight.test.ts). 쓰러지면 「다시 싸우기」를 누른다 */

export const DT = 1 / 60
export const SIZES = { 컴퓨터: [1280, 720], 휴대폰: [390, 844] } as const
export type Size = keyof typeof SIZES

export const seeded = (seed: number) => {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
}
export function open(seed: number, size: Size = '컴퓨터', start: Start = { bear: true }) {
  const n = new Night(seeded(seed), start)
  const [w, h] = SIZES[size]
  const view = viewOf(w, h)
  n.run.spawnRadius = view.spawn
  n.half = { x: view.half.x / METER, y: view.half.z / METER }
  return n
}

type Way = { x: number; y: number }
type Go = (n: Night) => Way
const unit = (x: number, y: number) => {
  const d = Math.hypot(x, y) || 1
  return { x: x / d, y: y / d }
}
/** 화살표가 가리키는 그곳으로 간다. 부리를 보지는 않는다: 멀면 큰길을 따라 걷고, 큰길에서 가까우면 그 자리로 곧게 걷는다 */
export function follow(n: Night): Way {
  const { run } = n
  const { route } = run.map
  const h = run.hero
  const goal = n.guide.goal(run)
  const [from, to] = [routeIndex(run.map, h.x, h.y), routeIndex(run.map, goal.x, goal.y)]
  const [x, y] = Math.abs(to - from) > 10 ? route[from + Math.sign(to - from) * 8]! : [goal.x, goal.y]
  return unit(x - h.x, y - h.y)
}
/** 벽에 막혀 0.5초 동안 나아가지 못하면 잠깐 옆으로 비켜 걷는다: 길을 눈으로 보는 사람은 벽을 밀고만 있지 않는다 */
function unstick(walk: Go, seed: number): Go {
  let was = { x: 0, y: 0, t: 0 }
  let [turn, until, k] = [0, 0, seed]
  return (n) => {
    const { run } = n
    const h = run.hero
    const v = walk(n)
    if (run.t - was.t > 0.5) {
      const stuck = Math.hypot(v.x, v.y) > 0.5 && Math.hypot(h.x - was.x, h.y - was.y) < 5 && run.reveal <= 0
      was = { x: h.x, y: h.y, t: run.t }
      if (stuck && run.t > until) {
        turn = (++k % 2 ? 1 : -1) * (0.9 + 0.5 * (k % 3))
        until = run.t + 0.8
      }
    }
    return run.t > until ? v : { x: v.x * Math.cos(turn) - v.y * Math.sin(turn), y: v.x * Math.sin(turn) + v.y * Math.cos(turn) }
  }
}
/** 현자가 깨어 있는 동안의 걸음 */
export const WALKS = {
  봇: () => (n) => n.botMove(),
  화살표: () => follow,
  /** 현자의 곁까지 가서 멈춰 선다. 현자가 멀어져도 따라가지 않는다 */
  서기: () => {
    let there = false
    return (n) => {
      const { hero: h, boss: b } = n.run
      if (!b) return follow(n)
      there ||= Math.hypot(b.x - h.x, b.y - h.y) < b.r + 14
      return there ? { x: 0, y: 0 } : unit(b.x - h.x, b.y - h.y)
    }
  },
} satisfies Record<string, () => Go>
export type Walk = keyof typeof WALKS
export type Picks = '봇처럼' | '아무거나'

export interface Bout {
  end: 'won' | 'fell'
  sec: number
}
export interface Row {
  size: Size
  name: Walk
  pick: Picks
  seed: number
  relic: ThorRelicId
  picks: string[]
  /** 현자와 싸운 판들 */
  fights: Bout[]
  /** 현자를 만나기 전에 쓰러진 수 */
  falls: number
  over: string
  tries: number
  /** 처음 만나기까지와 끝나기까지 (창에서 고르는 시간은 넣지 않는다, 초) */
  met: number
  real: number
  /** 깨어날 때: 부른 벼락, 레벨, 곁의 적 */
  calls: number
  level: number
  near: number
  /** 현자가 터로 돌아간 수와, 싸우는 동안 터 가운데에서 동쪽으로 가장 멀리 간 거리 */
  leaves: number
  east: number
  /** 깨어날 때의 현자: 체력과 피해 */
  lords: { max: number; dmg: number }[]
}

/** 씨앗 하나로 한 판. 여섯 번 져도 못 이기면 그만둔다. once 면 첫 싸움만 본다 */
export function whole(seed: number, size: Size, name: Walk, pick: Picks, { once = false, start = { bear: true } as Start, most = 1200 } = {}): Row {
  const n = open(seed, size, start)
  const { run } = n
  const dice = seeded(seed * 101 + 7)
  const relic = THOR_RELIC_IDS[seed % 3]!
  const bear = MIMICS[name === '봇' ? '봇' : '곧게 걷기'](seed)
  const before = name === '봇' ? WALKS.봇() : unstick(follow, seed)
  let walk: Go = WALKS[name]()
  let [real, began] = [0, -1]
  const row: Row = { size, name, pick, seed, relic, picks: [], fights: [], falls: 0, over: '못', tries: 0, met: -1, real: 0, calls: 0, level: 0, near: 0, leaves: 0, east: 0, lords: [] }
  const take = (e: RunEvent) => {
    if (e.type === 'boss') {
      if (began < 0) began = run.t
      row.lords.push({ max: run.boss!.max, dmg: run.boss!.dmg })
      if (row.met < 0) Object.assign(row, { met: +real.toFixed(1), calls: n.calls, level: run.level, near: run.foes.filter((f) => f.hp > 0 && f !== run.boss && Math.hypot(f.x - run.hero.x, f.y - run.hero.y) < 240).length })
    } else if (e.type === 'bossLeave') row.leaves++
    else if (e.type === 'victory' || (e.type === 'down' && began >= 0)) {
      row.fights.push({ end: e.type === 'down' ? 'fell' : 'won', sec: +(run.t - began).toFixed(1) })
      began = -1
    } else if (e.type === 'down') row.falls++
  }
  for (; real < most; real += DT) {
    if (n.asking) {
      const { asking } = n
      const first = asking.find((o) => o.thor === relic) ?? asking.find((o) => o.id === 'megingjord' && !run.relics.megingjord)
      const o = pick === '봇처럼' ? n.botPick(relic) : first ?? asking[Math.floor(dice() * asking.length)]!
      row.picks.push(o.thor ?? o.relic ?? o.id)
      n.pick(o)
      continue
    }
    if (n.over) {
      row.over = n.over
      const lost = row.fights.at(-1)?.end === 'fell'
      if (n.over === 'thor' || n.over === 'mortal' || (lost && (once || row.fights.length > 5))) break
      walk = WALKS[name]()
      n.restart(n.over === 'beaten' ? 'lair' : 'relic')
      continue
    }
    for (const e of n.step(DT, run.prelude ? bear(run, n.found!) : run.boss ? walk(n) : before(n))) take(e)
    if (run.boss) row.east = Math.max(row.east, Math.round(run.hero.x - n.lair.x))
  }
  return Object.assign(row, { tries: row.fights.length, real: +real.toFixed(1) })
}
