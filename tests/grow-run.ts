import type { RiseSpot } from '../src/game/fist-cue'
import { routeIndex } from '../src/game/map'
import type { RunEvent } from '../src/game/run'
import { PAIRS, PARTS, type ShardGod, type ShardId } from '../src/game/shards'
import type { Night, Start } from '../src/look3d/start'
import { DT, open, seeded, SIZES, type Size } from './sage-run'

/**
 * 성장(#304)의 한 판을 화면 없이 도는 두 손: 봇과, 큰 화살표가 가리키는 데로만 걷는 흉내. 솟은 동안은 둘 다 조각으로 걷는다 (growth.test.ts).
 * 체력을 걸음마다 채워 쓰러지지 않는다. 주먹 수도 걸린 시간도 잃은 체력도 세지 않는다: 재는 것은 fist-run.ts 의 일이다.
 */

export { DT, seeded, SIZES, type Size }
type Way = { x: number; y: number }
export const gap = (a: Way, b: Way) => Math.hypot(a.x - b.x, a.y - b.y)
export const STAND: Way = { x: 0, y: 0 }
const unit = (x: number, y: number): Way => {
  const d = Math.hypot(x, y) || 1
  return { x: x / d, y: y / d }
}

// ===== 무엇을 집나 =====
/** 그 신이 되게 집는다. none 은 여섯 칸이 차도 신이 안 되게, any 는 아무거나, near 는 다 솟았을 때 가장 가까운 것 */
export type Aim = ShardGod | 'none' | 'any' | 'near'
const LIKED: Record<ShardGod, readonly ShardId[]> = {
  thor: ['mjolnir', 'megingjord'],
  athena: ['aegis', 'nike'],
  hermes: ['hermes', 'nike'],
}
type Want = (spots: readonly RiseSpot[]) => RiseSpot | undefined
/** 셋이 솟을 때 한 번 고르고 바꾸지 않는다. near 를 받은 화살표는 다 솟은 걸음에야 고른다: 셋은 같은 거리에 솟아서, 솟자마자 고르면 5cm 안의 차이로 갈린다 */
function chooser({ run, growth }: Night, aim: Aim, seed: number): Want {
  const dice = seeded(seed * 101 + 7)
  let of: readonly RiseSpot[] | null = null
  let id: ShardId | undefined
  return (spots) => {
    if (of !== spots) {
      of = spots
      const count = (s: RiseSpot) => growth!.now.seats.filter((o) => o.id === s.id).length
      const least = (list: readonly RiseSpot[], cost: (s: RiseSpot) => number) => list.reduce<RiseSpot | undefined>((a, s) => (!a || cost(s) < cost(a) ? s : a), undefined)
      // 신이 되기까지 모자란 조각의 수: 하나가 셋이고 짝이 하나는 있어야 한다
      const short = (add: RiseSpot) => {
        const n = (o: ShardId) => count({ ...add, id: o }) + (o === add.id ? 1 : 0)
        const lack = (a: ShardId, b: ShardId) => Math.max(0, PARTS - n(a)) + (n(b) ? 0 : 1)
        return Math.min(...Object.values(PAIRS).flatMap(([a, b]) => [lack(a, b), lack(b, a)]))
      }
      // 되게 하려면 없는 것부터, 안 되게 하려면 모든 신에서 가장 먼 것을 집는다
      const god = aim === 'any' || aim === 'none' || aim === 'near' ? undefined : least(spots.filter((s) => LIKED[aim].includes(s.id)), count)
      const no = aim === 'none' ? least(spots, (s) => -short(s)) : undefined
      const near = aim === 'near' ? least(spots, (s) => gap(s, run.hero)) : undefined
      id = (god ?? no ?? near ?? spots[Math.floor(dice() * spots.length)])?.id
    }
    return spots.find((s) => s.id === id)
  }
}

// ===== 두 손 =====
export type Hand = (n: Night) => Way
/** 벽에 막혀 0.5초 동안 나아가지 못하면 잠깐 옆으로 비켜 걷는다 (sage-run.ts 의 것과 같다). onward 인 동안에는 그 앞에 걷던 쪽으로 그대로 걷고, 막혔는지는 그 뒤부터 새로 본다 */
function unstick(walk: Hand, seed: number, onward: (n: Night) => boolean = () => false): Hand {
  let was = { x: 0, y: 0, t: 0 }
  let [turn, until, k] = [0, 0, seed]
  let way = STAND
  return (n) => {
    const { run } = n
    const h = run.hero
    if (onward(n)) {
      was = { x: h.x, y: h.y, t: run.t }
      until = 0
      return way
    }
    const v = walk(n)
    if (run.t - was.t > 0.5) {
      const stuck = Math.hypot(v.x, v.y) > 0.5 && gap(h, was) < 5
      was = { x: h.x, y: h.y, t: run.t }
      if (stuck && run.t > until) {
        turn = (++k % 2 ? 1 : -1) * (0.9 + 0.5 * (k % 3))
        until = run.t + 0.8
      }
    }
    way = run.t > until ? v : { x: v.x * Math.cos(turn) - v.y * Math.sin(turn), y: v.x * Math.sin(turn) + v.y * Math.cos(turn) }
    return way
  }
}
/** 셋이 솟는 중인가 */
const rising = ({ growth }: Night) => growth!.now.stage === 'pick' && growth!.now.phase === 'rise'
/** 솟았으면 고른 조각으로, 아니면 큰 화살표가 가리키는 데로. 멀면 큰길을 따라 걷고, 가리키는 데가 없으면 서 있다. near 면 솟는 동안 걷던 쪽으로 그대로 걷는다 */
export const arrow = (seed: number, want: Want = () => undefined, near = false): Hand =>
  unstick((n) => {
    const { run, growth } = n
    const h = run.hero
    const { phase, spots, stage } = growth!.now
    const out = stage === 'pick' && (phase === 'rise' || phase === 'up')
    const goal = out ? (want(spots) ?? spots[0]!) : growth!.goal
    if (!goal) return STAND
    const { route } = run.map
    const [from, to] = [routeIndex(run.map, h.x, h.y), routeIndex(run.map, goal.x, goal.y)]
    const [x, y] = !out && Math.abs(to - from) > 10 ? route[from + Math.sign(to - from) * 8]! : [goal.x, goal.y]
    return unit(x - h.x, y - h.y)
  }, seed, near ? rising : undefined)
export const HANDS = {
  봇: (_: number, want?: Want, _near?: boolean): Hand => (n) => n.botMove(want),
  화살표: arrow,
} as const
export type HandName = keyof typeof HANDS
export const hand = (n: Night, name: HandName, seed: number, aim: Aim = 'any') => HANDS[name](seed, chooser(n, aim, seed), aim === 'near')

// ===== 한 판 =====
/** 성장의 사건만 */
export const GROWN = ['shardRise', 'shardSink', 'shardTake', 'shardSet', 'rimGain', 'rimFull', 'bookGod', 'bigCome', 'bigGone', 'bigDown'] as const
export const grown = (events: readonly RunEvent[]) => events.filter((e) => (GROWN as readonly string[]).includes(e.type))

export const begin = (seed: number, size: Size, start: Start = {}) => open(seed, size, { grow: true, ...start })
/** 이만큼 돌아도 안 끝나면 걸린 것으로 친다 (걸음) */
export const LONG = 20 * 60 * 60
/** 한 걸음 가고 체력을 채운다 */
export function stride(n: Night, walk: Hand): RunEvent[] {
  const events = n.step(DT, walk(n))
  const h = n.run.hero
  if (n.run.down <= 0) h.hp = h.max
  return events
}
/** until 이 참이 될 때까지 돈다. each 는 걸음마다 그 걸음의 사건을 받는다. 끝내 안 되면 false */
export function play(n: Night, walk: Hand, until: (n: Night, events: readonly RunEvent[]) => boolean, each?: (events: readonly RunEvent[]) => void) {
  for (let i = 0; i < LONG; i++) {
    const events = stride(n, walk)
    each?.(events)
    if (until(n, events)) return true
  }
  return false
}
