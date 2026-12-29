import type { RelicId } from '../data/relics'

/**
 * 깨진 유물을 모으는 셈 (#304): 무엇이 솟나, 큰 몬스터가 무엇을 갖고 오나, 책의 어디에 앉나, 누가 되나.
 * 걷기도 싸움도 그림도 모른다. 집는 자리와 때는 부르는 쪽(밤숲 데모)이 정한다.
 */

export type ShardId = Extract<RelicId, 'mjolnir' | 'megingjord' | 'aegis' | 'nike' | 'hermes'>
export type ShardGod = 'thor' | 'athena' | 'hermes'

export const SHARD_IDS: readonly ShardId[] = ['mjolnir', 'megingjord', 'aegis', 'nike', 'hermes']
/** 처음 솟는 셋 */
export const STARTERS: readonly ShardId[] = ['mjolnir', 'aegis', 'hermes']
/** 유물 하나는 세 조각, 책은 여섯 칸. 마지막 칸은 큰 몬스터의 조각이 채운다 */
export const PARTS = 3
export const SEATS = 6
export const LAST = SEATS - 1

/** 신마다의 두 유물: 하나가 다 모이고 다른 하나가 한 조각이라도 있으면 그 신이 된다 */
export const PAIRS: Record<ShardGod, readonly [ShardId, ShardId]> = {
  thor: ['mjolnir', 'megingjord'],
  athena: ['aegis', 'nike'],
  hermes: ['hermes', 'nike'],
}
const GODS = Object.keys(PAIRS) as ShardGod[]

type Held = readonly ShardId[]
const count = (held: Held, id: ShardId) => held.filter((h) => h === id).length
/** 먼저 집은 차례. 안 집은 것은 맨 뒤다 */
const since = (held: Held, id: ShardId) => (held.includes(id) ? held.indexOf(id) : SEATS)

/** 이 조각들로 되는 신. 니케로 둘이 함께 되면 먼저 집은 유물 쪽이다 */
export function godOf(held: Held): ShardGod | null {
  const able = GODS.filter((g) => {
    const n = PAIRS[g].map((id) => count(held, id))
    return Math.max(...n) >= PARTS && Math.min(...n) > 0
  })
  return able.sort((a, b) => since(held, PAIRS[a][0]) - since(held, PAIRS[b][0]))[0] ?? null
}

/** 짝: 오른쪽 쪽에 비치는 자국. 니케는 짝이 둘이라 솟을 때마다 고른다 (Shards.next) */
export const mateOf = (id: Exclude<ShardId, 'nike'>): ShardId => {
  const [a, b] = PAIRS[GODS.find((g) => PAIRS[g].includes(id))!]
  return a === id ? b : a
}

/** 다섯 칸이 찬 뒤 큰 몬스터가 갖고 오는 조각 */
export function lastShard(held: Held): ShardId {
  const n = (id: ShardId) => count(held, id)
  const god = godOf(held)
  if (god) return [...PAIRS[god]].sort((a, b) => n(a) - n(b) || since(held, a) - since(held, b))[0]!
  const open = SHARD_IDS.filter((id) => n(id) < PARTS)
  // 하나만 더 있으면 신이 된다. 책에 없던 짝도 온다 (니케만 셋이면 SHARD_IDS 의 차례로 아이기스)
  const key = open.filter((id) => godOf([...held, id])).sort((a, b) => n(b) - n(a) || since(held, a) - since(held, b))[0]
  return key ?? open.sort((a, b) => n(b) - n(a) || held.lastIndexOf(b) - held.lastIndexOf(a))[0]!
}

/** 책에 앉은 조각. seat 0~2는 왼쪽 쪽, 3~5는 오른쪽 쪽. part 는 그 유물의 몇째 조각인가 (0부터) */
export interface Seated {
  id: ShardId
  part: number
  seat: number
}

/** 조각마다 앉은 칸. 한번 앉은 조각은 옮기지 않고, 신이 되는 순간에만 그 신의 두 유물을 두 쪽으로 모은다 */
export function seatsOf(held: Held): Seated[] {
  const first = held[0]
  if (!first) return []
  const god = held.length >= SEATS ? godOf(held) : null
  const [left, right] = god ? [...PAIRS[god]].sort((a, b) => since(held, a) - since(held, b)) : [first, first === 'nike' ? 'aegis' : mateOf(first)]
  const taken = new Set<number>()
  const all = held.map((id, i) => ({ id, part: count(held.slice(0, i), id), seat: -1 }))
  const main = all.filter((s) => s.id === left || s.id === right)
  // 신이 되면 두 유물이 먼저 앉고 나머지가 빈 데를 채운다
  for (const s of god ? [...main, ...all.filter((o) => !main.includes(o))] : all) {
    const order = s.id === left ? [0, 1, 2] : s.id === right ? [3, 4, 5, 2, 1, 0] : [5, 4, 3, 2, 1, 0]
    s.seat = order.find((seat) => !taken.has(seat))!
    taken.add(s.seat)
  }
  return all
}

/** 한 판의 조각: 솟고, 집고, 책이 찬다 */
export class Shards {
  /** 집은 차례대로 */
  readonly held: ShardId[] = []
  /** 지금 솟아 있는 셋. 집을 때까지 그대로여서, 가라앉아도 같은 셋이 다시 솟는다 */
  up: readonly ShardId[] | null = null
  private round = 0
  /** 마지막으로 솟은 차례. 한 번도 안 솟은 것은 처음 셋과 같은 때로 친다 */
  private risen: Partial<Record<ShardId, number>> = {}

  constructor(private rand: () => number = Math.random) {}

  count(id: ShardId) {
    return count(this.held, id)
  }
  /** 처음 집은 유물. 신이 되기 앞까지 책의 왼쪽 쪽이 이것의 자리다 */
  get first(): ShardId | null {
    return this.held[0] ?? null
  }
  get full() {
    return this.held.length >= SEATS
  }
  /** 책이 다 차야 신이 된다 */
  get god(): ShardGod | null {
    return this.full ? godOf(this.held) : null
  }
  get seats() {
    return seatsOf(this.held)
  }

  /** 셋을 솟게 한다. 다섯 칸이 차면 솟지 않는다: 마지막은 큰 몬스터의 조각(last)이다 */
  rise(): readonly ShardId[] | null {
    if (this.up || this.held.length >= LAST) return this.up
    const set = this.held.length ? this.next() : [...STARTERS]
    for (const id of set) this.risen[id] = this.round
    this.round++
    return (this.up = set)
  }

  private next(): ShardId[] {
    const set: ShardId[] = []
    const open = (id: ShardId) => this.count(id) < PARTS && !set.includes(id)
    const age = (id: ShardId) => this.risen[id] ?? 0
    const oldest = (list: readonly ShardId[]) => {
      const able = list.filter(open)
      const old = able.filter((id) => age(id) === Math.min(...able.map(age)))
      return old.length > 1 ? old[Math.floor(this.rand() * old.length)] : old[0]
    }
    const add = (id: ShardId | undefined) => {
      if (id && open(id)) set.push(id)
    }
    const last = this.held.at(-1)!
    add(this.held[0])
    add(last)
    add(last === 'nike' ? oldest(['aegis', 'hermes']) : mateOf(last))
    while (set.length < 3) set.push(oldest(SHARD_IDS)!)
    return set
  }

  /** 솟은 셋에서 하나를 집는다. 솟아 있지 않은 것은 집히지 않는다 */
  take(id: ShardId): boolean {
    if (!this.up?.includes(id)) return false
    this.held.push(id)
    this.up = null
    return true
  }

  /** 큰 몬스터의 가슴에 박힌 조각. 다섯 칸이 찼을 때만 있다 */
  get last(): ShardId | null {
    return this.held.length === LAST ? lastShard(this.held) : null
  }
  /** 그 조각을 꽂아 책을 채운다 */
  finish(): ShardGod | null {
    const id = this.last
    if (id) this.held.push(id)
    return this.god
  }
}
