import { FIST_GUESS, FIST_RULE } from '../data/fist'
import type { FoeKind as Kind } from '../data/world'
import type { Airborne, ChainId, Core, FistBurst, FistSrc, GrowCue, GrowView, Pieces, Spot, Struck } from '../game/fist-cue'
import type { RunEvent } from '../game/run'
import type { ShardGod, ShardId } from '../game/shards'

/**
 * 되감아 트는 틀, 정해진 주먹 서른다섯 편, 규칙에 어긋난 데를 찾는 자(broken) (#304). 주먹을 그리는 손이 고친다.
 * 점검 페이지와 시험만 부른다: 데모의 묶음에는 들지 않는다. 조각과 책의 편(5장)은 grow-clips.ts 에 있다
 */

// ===== 3. 되감아 트는 한 편 =====

/** src/game/run.ts 의 사건 셋 */
export type Told = Extract<RunEvent, { type: 'swing' | 'hit' | 'kill' }>
export type Cue = Told | GrowCue

export interface Body {
  id: number
  kind: Kind
  x: number
  y: number
  r: number
  core?: Core
}
/** t 초부터 over 초 동안 곧게 (x, y)로 간다 */
export interface Move {
  id: number
  t: number
  over: number
  x: number
  y: number
}
export interface Step {
  t: number
  events: Cue[]
}
export interface Clip {
  name: string
  /** 무엇을 보는가 */
  why: string
  /** 꽂은 차례. views 가 비어 있으면 책은 이대로 서 있다 (seatsOf) */
  held: readonly ShardId[]
  long: number
  foes: readonly Body[]
  /** 서 있는 탄 */
  shots: readonly Spot[]
  /** 주인공이 걷는 길. 비어 있으면 (0, 0)에 서 있다 */
  walk: readonly { t: number; x: number; y: number }[]
  /** 몸이 움직이는 것은 고리에 밀리기, 날아가기, 걸어오기뿐이다. 주먹에 조금씩 밀리는 것은 뺐다: 자리를 눈으로 맞춰 보기 쉽게 */
  moves: readonly Move[]
  steps: readonly Step[]
  /** 조각과 책의 모습이 바뀌는 때 */
  views: readonly { t: number; view: GrowView }[]
}

/** t 초에 그놈의 몸이 있는 자리 */
export function where({ foes, moves }: Pick<Clip, 'foes' | 'moves'>, id: number, t: number): Spot {
  const foe = foes.find((f) => f.id === id)!
  let [x, y] = [foe.x, foe.y]
  const mine = moves.filter((m) => m.id === id && m.t < t)
  mine.forEach((m, i) => {
    const k = Math.min(1, (Math.min(t, mine[i + 1]?.t ?? t) - m.t) / m.over)
    x += (m.x - x) * k
    y += (m.y - y) * k
  })
  return [x, y]
}

/** 그때의 세계. 점검 페이지는 이것으로 흉내 run 을 만들고, 지난 때와 이번 때 사이의 steps 를 night.ts 와 같은 차례로 먹인다 */
export interface Still {
  hero: Spot
  /** 산 놈만. flash 는 맞으면 0.14가 되어 줄어드는 규칙의 칸이다: feel.ts 의 whose 가 이것으로 누가 맞았는지 찾는다. 없으면 맞은 티가 하나도 안 난다 */
  foes: (Body & { hp: number; flash: number })[]
  air: Airborne[]
  shots: Spot[]
  view: GrowView | null
}
export function clipAt(clip: Clip, t: number): Still {
  const told = clip.steps.filter((s) => s.t <= t).flatMap((s) => s.events.map((e) => ({ at: s.t, e })))
  const dead = new Set(told.flatMap(({ e }) => (e.type === 'kill' ? [e.id] : [])))
  const wiped = told.flatMap(({ e }) => (e.type === 'fistBurst' ? e.wiped : []))
  const hitAt = new Map<number, number>()
  for (const { at, e } of told)
    if (e.type === 'hit') for (const f of clip.foes) if (Math.hypot(where(clip, f.id, at)[0] - e.x, where(clip, f.id, at)[1] - f.r - e.y) < 1e-6) hitAt.set(f.id, at)
  const air: Airborne[] = []
  const put = (id: number, { dx, dy }: { dx: number; dy: number }, flew: number, lie: number | null) => {
    const [x, y] = where(clip, id, t)
    if (lie === null || lie < FIST_GUESS.lie) air.push({ id, x, y, hp: dead.has(id) ? 0 : 1, air: { dx, dy, t: flew, lie } })
  }
  for (const { at, e } of told) {
    if (e.type === 'fistToss') put(e.id, e, Math.min(FIST_RULE.toss.t, t - at), t - at < FIST_RULE.toss.t ? null : t - at - FIST_RULE.toss.t)
    // 부딪혀 넘어진 놈은 날아온 놈이 가던 쪽으로 눕는다
    if (e.type === 'fistFall' && e.by !== null) for (const o of told) if (o.e.type === 'fistToss' && o.e.id === e.by) put(e.id, o.e, FIST_RULE.toss.t, t - at)
  }
  /** 지금 몇째 것이고, 다음 것까지 얼마나 갔나 */
  const mix = (list: readonly { t: number }[]) => {
    const i = Math.max(0, list.filter((k) => k.t <= t).length - 1)
    const [now, next] = [list[i], list[i + 1]]
    return { i, k: now && next ? Math.max(0, (t - now.t) / (next.t - now.t)) : 0 }
  }
  const [step, see] = [mix(clip.walk), mix(clip.views)]
  const [a, b] = [clip.walk[step.i], clip.walk[step.i + 1]]
  const [now, next] = [clip.views[see.i], clip.views[see.i + 1]?.view]
  return {
    hero: a ? [a.x + ((b ?? a).x - a.x) * step.k, a.y + ((b ?? a).y - a.y) * step.k] : [0, 0],
    foes: clip.foes.filter((f) => !dead.has(f.id)).map((f) => ({ ...f, x: where(clip, f.id, t)[0], y: where(clip, f.id, t)[1], hp: 1, flash: Math.max(0, 0.14 - (t - (hitAt.get(f.id) ?? -1))) })),
    air,
    shots: clip.shots.filter(([x, y]) => !wiped.some((w) => w[0] === x && w[1] === y)),
    view: now ? { ...now.view, t: now.view.t + t - now.t, spots: now.view.spots.map((s) => ({ ...s, hold: s.hold + ((next?.spots.find((n) => n.id === s.id)?.hold ?? s.hold) - s.hold) * see.k })) } : null,
  }
}

/** 숲의 빈터에 놓고 볼 때 모든 자리를 옮긴다: x · y 라는 이름과 숫자 둘짜리 줄이 자리다. 두 옆 주먹의 각(sides)만 자리가 아니다 */
export function moved<T>(what: T, dx: number, dy: number): T {
  if (Array.isArray(what)) return (what.length === 2 && what.every((v) => typeof v === 'number') ? [what[0] + dx, what[1] + dy] : what.map((w) => moved(w, dx, dy))) as T
  if (!what || typeof what !== 'object') return what
  return Object.fromEntries(Object.entries(what).map(([k, v]) => [k, k === 'sides' ? v : typeof v === 'number' ? v + (k === 'x' ? dx : k === 'y' ? dy : 0) : moved(v, dx, dy)])) as T
}

// ===== 4. 정해진 한 벌: 주먹 =====

const FLANK = (FIST_GUESS.sides[0] + FIST_GUESS.sides[1]) / 2
const AMT = { slash: 20, fistBolt: 10, fistRing: 6, fistArc: 10, fistGod: 80 } as const

/**
 * 한 편을 적는 붓. **누가 맞는지는 여기서 셈하지 않는다**: 편마다 손으로 적는다. 붓은 이름을 자리와 때로 옮기고, 약속한 차례대로 사건을 늘어놓기만 한다.
 * 주인공은 (0, 0)에 서 있다. dead 는 그 일로 쓰러지는 놈이다
 */
export class Script {
  foes: readonly Body[]
  held: readonly ShardId[]
  /** 미리 보이는 조각 */
  peek: ShardId | undefined
  chain: ChainId[]
  moves: Move[] = []
  steps: Step[] = []
  gone = new Set<number>()
  flying = new Set<number>()
  a = 0
  r: number
  /** 마지막으로 터진 자리 */
  last: Spot = [0, 0]

  constructor(foes: readonly Body[], held: readonly ShardId[], peek?: ShardId) {
    this.foes = foes
    this.held = held
    this.peek = peek
    this.chain = [...new Set(held)].filter((id): id is ChainId => id !== 'megingjord' && id !== 'nike')
    this.r = held.includes('megingjord') ? FIST_RULE.wide : FIST_RULE.reach
  }
  pieces(id: ShardId) {
    return this.held.filter((h) => h === id).length as Pieces
  }
  at(id: number, t: number) {
    return where(this, id, t)
  }
  tell(t: number, ...events: Cue[]) {
    const step = this.steps.find((s) => Math.abs(s.t - t) < 1e-9)
    if (step) step.events.push(...events)
    else this.steps.push({ t, events })
  }
  /** 그 유물이 터지는 때 */
  when(id: ChainId) {
    return FIST_GUESS.first + this.chain.indexOf(id) * FIST_RULE.gap
  }
  struck(ids: readonly number[], t: number, dead: readonly number[] = []): Struck[] {
    return ids.filter((id) => !this.gone.has(id)).map((id) => ({ id, x: this.at(id, t)[0], y: this.at(id, t)[1], dead: !this.peek && dead.includes(id) }))
  }
  /** 사건 뒤에 따라오는 맞음과 쓰러짐 */
  hurt(t: number, hits: readonly Struck[], src: 'slash' | FistSrc) {
    if (this.peek) return
    for (const h of hits) {
      const { r, kind } = this.foes.find((f) => f.id === h.id)!
      this.tell(t, { type: 'hit', x: h.x, y: h.y - r, amt: AMT[src], crit: false, color: '#ffffff', big: kind === 'elite', src, boss: false })
      if (!h.dead) continue
      this.tell(t, { type: 'kill', x: h.x, y: h.y, kind, id: h.id, region: 6 })
      this.gone.add(h.id)
    }
  }
  burst(relic: ChainId, how: Pick<FistBurst, 'x' | 'y' | 'from' | 'hits'> & Partial<FistBurst>): FistBurst {
    return { type: 'fistBurst', punch: 1, relic, pieces: this.pieces(relic), turn: this.chain.indexOf(relic), of: this.chain.length, a: this.a, r: 0, half: false, hops: [], arcs: [], wiped: [], echo: false, ghost: !!this.peek, ...how }
  }

  /** 주먹: 가장 가까운 놈(to) 쪽으로 나가 ids 를 맞힌다. 미리 나가는 주먹은 아무도 맞히지 않는다 */
  punch(ids: readonly number[], dead: readonly number[] = [], to = ids[0]!) {
    const [x, y] = this.at(to, 0)
    this.a = Math.atan2(y, x)
    this.tell(0, this.peek ? { type: 'fistPeek', id: this.peek, x: 0, y: 0, a: this.a, r: this.r } : { type: 'swing', x: 0, y: 0, a: this.a, r: this.r })
    this.hurt(0, this.struck(ids, 0, dead), 'slash')
    return this
  }
  /** 니케의 옆 주먹에 맞은 놈. front 를 주면 양옆이 비어 앞의 그놈을 한 번 더 친 것이다 */
  sides(ids: readonly number[], dead: readonly number[] = [], front?: number) {
    const again = front !== undefined
    const hits = this.struck(again ? [front] : ids, 0, dead)
    this.tell(0, { type: 'fistSides', punch: 1, pieces: this.pieces('nike'), x: 0, y: 0, r: this.r, sides: again ? [] : [this.a + FLANK, this.a - FLANK], again, hits, ghost: !!this.peek })
    this.hurt(0, hits, 'slash')
    const down = hits.filter((h) => h.dead).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0]
    if (down && this.pieces('nike') > 1) this.tell(0, { type: 'fistHeal', x: down.x, y: down.y, amt: FIST_RULE.heal })
    return this
  }
  /** 메긴교르드의 둘째: 맞은 놈이 나에게서 바깥으로 난다 */
  toss(ids: readonly number[]) {
    for (const id of ids) {
      const [x, y] = this.at(id, FIST_GUESS.first)
      const [dx, dy] = [x / Math.hypot(x, y), y / Math.hypot(x, y)]
      const [x2, y2] = [x + dx * FIST_RULE.toss.far, y + dy * FIST_RULE.toss.far]
      this.tell(FIST_GUESS.first, { type: 'fistToss', punch: 1, id, x, y, dx, dy, dead: this.gone.has(id) })
      this.tell(FIST_GUESS.first + FIST_RULE.toss.t, { type: 'fistFall', id, by: null, x: x2, y: y2 })
      this.moves.push({ id, t: FIST_GUESS.first, over: FIST_RULE.toss.t, x: x2, y: y2 })
      this.flying.add(id)
    }
    return this
  }
  /** 셋째: by 가 far 만큼 날아간 데서 id 에 부딪혔다 */
  bump(id: number, by: number, far: number) {
    const t = FIST_GUESS.first + (FIST_RULE.toss.t * far) / FIST_RULE.toss.far
    const [x, y] = this.at(id, t)
    this.tell(t, { type: 'fistFall', id, by, x, y })
    return this
  }
  /** 묠니르: from 에게서 터져 to 의 차례대로 한 놈씩 이어 달린다. echo 면 니케의 셋째가 되부른 것이다 */
  bolt(from: number, to: readonly number[] = [], dead: readonly number[] = [], echo = false) {
    const t = this.when('mjolnir')
    const path = [from, ...to].map((id) => this.at(id, t))
    const [x, y] = path[0]!
    if (!echo) this.last = path[0]!
    const hits = this.struck([from, ...to], t, dead)
    this.tell(t, this.burst('mjolnir', { x, y, from, hits, echo, a: echo ? Math.atan2(y, x) : this.a, hops: to.map((id, i) => ({ id, from: path[i]!, to: path[i + 1]! })) }))
    this.hurt(t, hits, 'fistBolt')
    return this
  }
  /** 아이기스: from 이 null 이면 내 둘레. echo 면 니케의 셋째가 되부른 것이고, 반 고리는 그놈 쪽 반이다 */
  ring(from: number | null, ids: readonly number[], { wiped = [], echo = false }: { wiped?: Spot[]; echo?: boolean } = {}) {
    const t = this.when('aegis')
    const [bx, by] = from === null ? [0, 0] : this.at(from, t)
    const k = Math.min(1, FIST_RULE.far / (Math.hypot(bx, by) || 1))
    const at: Spot = [bx * k, by * k]
    if (!echo) this.last = at
    const hits = this.struck(ids, t)
    this.tell(t, this.burst('aegis', { x: at[0], y: at[1], from, hits, r: from === null ? FIST_RULE.ring.mine : FIST_RULE.ring.foe, half: this.pieces('aegis') === 1, wiped, echo, a: echo ? Math.atan2(by, bx) : this.a }))
    this.hurt(t, hits, 'fistRing')
    if (!this.peek) for (const h of hits) {
      const d = Math.hypot(h.x, h.y)
      if (!this.flying.has(h.id)) this.moves.push({ id: h.id, t, over: FIST_GUESS.shoved, x: h.x + (h.x / d) * FIST_GUESS.shove, y: h.y + (h.y / d) * FIST_GUESS.shove })
    }
    return this
  }
  /** 신발: 나에게서 from 쪽으로. 첫 조각은 처음 닿은 놈(ids 의 첫째)에서 멈춘다. back 은 등 뒤의 호에 맞은 놈 */
  arc(from: number, ids: readonly number[], back: readonly number[] = []) {
    const t = this.when('hermes')
    this.last = this.at(from, t)
    const a = Math.atan2(this.last[1], this.last[0])
    const n = this.pieces('hermes')
    const front = n === 1 ? { a, r: Math.hypot(...this.at(ids[0]!, t)), stop: ids[0]! } : { a, r: FIST_RULE.arc, stop: null }
    const hits = this.struck([...ids, ...back], t)
    this.tell(t, this.burst('hermes', { x: 0, y: 0, a, from, hits, arcs: n === 3 ? [front, { a: a + Math.PI, r: FIST_RULE.arc, stop: null }] : [front] }))
    this.hurt(t, hits, 'fistArc')
    return this
  }
  /** 신의 힘: 마지막으로 터진 자리에서, 33 안으로 당겨 */
  god(god: ShardGod, ids: readonly number[], dead: readonly number[] = []) {
    const t = FIST_GUESS.first + (this.chain.length - 1) * FIST_RULE.gap
    const k = Math.min(1, FIST_RULE.god.pull / (Math.hypot(...this.last) || 1))
    const hits = this.struck(ids, t, dead)
    this.tell(t, { type: 'fistGod', punch: 1, god, x: this.last[0] * k, y: this.last[1] * k, r: FIST_RULE.god.r, whole: false, hits })
    this.hurt(t, hits, 'fistGod')
    return this
  }
  /** 책이 찬 뒤 온 화면에 한 번: 서 있는 놈이 모두 쓰러진다 */
  whole(god: ShardGod) {
    const ids = this.foes.map((f) => f.id)
    const hits = this.struck(ids, FIST_GUESS.first, ids)
    this.tell(FIST_GUESS.first, { type: 'fistGod', punch: 1, god, x: 0, y: 0, r: 0, whole: true, hits })
    this.hurt(FIST_GUESS.first, hits, 'fistGod')
    return this
  }
}

export const small = (id: number, x: number, y: number, kind: Kind = 'grunt'): Body => ({ id, kind, x, y, r: 5 })
/** 떼: 1에서 3은 주먹에 닿고, 4에서 11은 그 뒤에 겹겹이, 12와 15는 등 뒤, 13과 14는 양옆이다. 맞고 안 맞고가 갈리는 금에서 3쯤은 떨어뜨려 세웠다 */
const CROWD: readonly Body[] = [
  small(1, 30, 0), small(2, 36, 14), small(3, 36, -16, 'runner'),
  small(4, 48, 8), small(5, 60, -10, 'shooter'), small(6, 56, 20, 'runner'), small(7, 54, -24), small(8, 65, 2),
  small(9, 74, 26), small(10, 75, -28, 'runner'), small(11, 86, -10, 'shooter'),
  small(12, -41, 6), small(13, 6, 41), small(14, 3, -38, 'runner'), small(15, -34, -36),
]
/** 고르는 동안 밀려나 있는 둘레. 1이 가장 가깝다 */
const AWAY: readonly Body[] = [small(1, 76, 6), small(2, 82, -20), small(3, 80, 38), small(4, -80, 22), small(5, -20, -92), small(6, 24, 96)]
const BRUTE: readonly Body[] = [{ id: 1, kind: 'brute', x: 38, y: 0, r: 7 }]
/** 메긴교르드로 66까지 닿을 때만 맞는 놈과 그 너머. 5는 5m 밖이다 */
const EDGE: readonly Body[] = [small(1, 64, 0), small(2, 80, 10), small(3, 84, -14), small(4, 92, 2), small(5, 102, -6)]
/** 날아온 1이 부딪힐 2. 3은 비켜 난다 */
const PINS: readonly Body[] = [small(1, 36, 0), small(2, 78, 2), small(3, 30, 26)]
/** 1만 맞아 날아가고, 나는 1의 둘레에 2와 3이 있다 */
const FLYER: readonly Body[] = [small(1, 30, 0), small(2, 76, -18), small(3, 74, 20), small(4, 112, 4), small(5, -40, 8)]
/** 앞의 1에게서도 옆의 14에게서도 벼락이 셋씩 건너갈 수 있게 솎은 떼 */
const PACKED = CROWD.filter((f) => ![4, 5, 12, 15].includes(f.id))
/** 양옆의 2와 4. 3은 2의 바로 뒤다 */
const FLANKS: readonly Body[] = [small(1, 30, 0), small(2, -10, -36), small(3, -20, -60), small(4, 6, 41), small(5, 62, -8)]

export const [MJ, ME, AE, NI, HE] = ['mjolnir', 'megingjord', 'aegis', 'nike', 'hermes'] as const
const clip = (name: string, why: string, held: readonly ShardId[], foes: readonly Body[], write: (s: Script) => unknown, how: { shots?: readonly Spot[]; peek?: ShardId } = {}): Clip => {
  const s = new Script(foes, held, how.peek)
  write(s)
  return { name, why, held, long: 1.4, foes, shots: how.shots ?? [], walk: [], moves: s.moves, steps: s.steps.sort((p, q) => p.t - q.t), views: [] }
}
const FRONT = [1, 2, 3] as const
/** 66까지 닿는 주먹에 맞는 놈 */
const WIDE = [1, 2, 3, 4, 5, 6, 7, 8] as const
/** 1에게서 65 안의 가장 먼 셋. 벼락은 앞 놈에게서 가까운 놈부터 이어 달린다 */
const THREE = [9, 11, 10] as const
/** 56 안에서 주먹 쪽 반에 있는 놈 */
const HALF = [1, 2, 3, 4, 13, 14] as const

// 책은 솟는 규칙(shards.ts)으로 나올 수 있는 차례로 골랐다: 꽂은 차례까지 1,439벌이다. 못 나오는 것은 「한도 열넷」 하나다
export const PUNCHES: readonly Clip[] = [
  // 유물 둘의 앞뒤 여섯 꼴. 앞의 둘은 사용자가 본 짧은 영상 1과 2다
  clip('묠아', '벼락이 친 그놈의 둘레에 반 고리', [MJ, AE], CROWD, (s) => s.punch(FRONT).bolt(1).ring(1, WIDE)),
  clip('아묠', '내 둘레의 반 고리, 거기 닿은 놈 가운데 가장 붐비는 놈에게 벼락', [AE, MJ], CROWD, (s) => s.punch(FRONT).ring(null, HALF).bolt(4)),
  clip('묠신', '벼락이 친 놈 쪽으로 긴 호. 처음 닿은 놈에서 멈춘다', [MJ, HE], CROWD, (s) => s.punch(FRONT).bolt(1).arc(1, [1])),
  clip('신묠', '긴 호가 멈춘 놈에게 벼락', [HE, MJ], CROWD, (s) => s.punch(FRONT).arc(1, [1]).bolt(1)),
  clip('아신', '고리에 닿은 붐비는 놈 쪽으로 긴 호. 가는 길의 1에서 멈춘다', [AE, HE], CROWD, (s) => s.punch(FRONT).ring(null, HALF).arc(4, [1])),
  clip('신아', '긴 호가 멈춘 놈의 둘레에 반 고리', [HE, AE], CROWD, (s) => s.punch(FRONT).arc(1, [1]).ring(1, WIDE)),
  clip('묠아신', '셋이 0.08 · 0.20 · 0.32초에 이어 터진다. 셋을 하나씩만 모은 책은 판에서 나오지 않아 묠니르가 둘이다', [MJ, AE, MJ, HE], CROWD, (s) => s.punch(FRONT).bolt(1, [11]).ring(1, WIDE).arc(4, [1])),

  // 유물 다섯 × 조각 셋. 묠니르와 메긴교르드는 확정한 5 · 7 · 8 · 9 · 10번 그림의 책이고, 아이기스의 셋째는 15번 왼쪽의 책이다. 신발은 확정한 그림이 없다
  clip('묠 1', '벼락 하나 (5번 그림)', [MJ], CROWD, (s) => s.punch(FRONT).bolt(1)),
  clip('묠 2', '65 안의 가장 먼 놈에게 하나 더 (7번)', [MJ, MJ], CROWD, (s) => s.punch(FRONT).bolt(1, [11])),
  clip('묠 3', '셋에게 (8번)', [MJ, MJ, MJ], CROWD, (s) => s.punch(FRONT).bolt(1, THREE)),
  clip('아 1', '주먹 쪽 반 고리', [AE], CROWD, (s) => s.punch(FRONT).ring(null, HALF)),
  clip('아 2', '온 고리', [AE, AE], CROWD, (s) => s.punch(FRONT).ring(null, [...HALF, 12, 15])),
  clip('아 3', '고리 안의 탄 둘이 지워지고 밖의 하나는 남는다 (15번 왼쪽)', [AE, AE, AE], CROWD, (s) => s.punch(FRONT).ring(null, [...HALF, 12, 15], { wiped: [[20, -34], [-24, 28]] }), { shots: [[20, -34], [-24, 28], [62, 40]] }),
  clip('신 1', '처음 닿은 놈에서 멈춘다', [HE], CROWD, (s) => s.punch(FRONT).arc(1, [1])),
  clip('신 2', '90까지 꿰뚫는다', [HE, HE], CROWD, (s) => s.punch(FRONT).arc(1, [1, 4, 5, 8, 11])),
  clip('신 3', '등 뒤로도 하나', [HE, HE, HE], CROWD, (s) => s.punch(FRONT).arc(1, [1, 4, 5, 8, 11], [12])),
  clip('메 1', '주먹이 66까지 넓어진다. 벼락은 셋 그대로 (9번)', [MJ, MJ, MJ, ME], CROWD, (s) => s.punch(WIDE).bolt(1, THREE)),
  clip('메 2', '맞은 놈이 모두 난다. 1과 2는 주먹에 쓰러진 몸이다 (10번)', [MJ, MJ, MJ, ME, ME], CROWD, (s) => s.punch(WIDE, [1, 2]).toss(WIDE).bolt(1, THREE)),
  clip('메 3', '날아간 1이 2에 부딪혀 2도 넘어진다', [MJ, ME, ME, ME], PINS, (s) => s.punch([1, 3]).toss([1, 3]).bolt(1).bump(2, 1, 32.2)),
  clip('니 1', '양옆으로 주먹 하나씩. 등 뒤의 12는 안 맞는다', [AE, NI], CROWD, (s) => s.punch(FRONT).sides([14, 13]).ring(null, HALF)),
  clip('니 2', '옆 주먹에 14가 쓰러져 체력이 돌아온다', [AE, NI, NI], CROWD, (s) => s.punch(FRONT).sides([14, 13], [14]).ring(null, HALF)),
  clip('니 3', '옆 주먹에 맞은 2에게서도 첫 유물이 같은 때에 터진다. 그놈 둘레라 39다', [AE, NI, NI, NI], FLANKS, (s) => s.punch([1]).sides([2, 4]).ring(null, [1, 4]).ring(2, [2, 3], { echo: true })),

  // 자리가 어긋나기 쉬운 넷과, 한꺼번에 그리는 한도에 걸리는 하나
  clip('혼자 온 덩치', '넷이 모두 한 놈에게. 양옆이 비어 앞을 한 번 더 친다', [MJ, AE, NI, HE], BRUTE, (s) => s.punch([1]).sides([], [], 1).bolt(1).ring(1, [1]).arc(1, [1])),
  clip('5m 한도', '64에 선 놈의 고리는 가운데가 58로 당겨져 97에서 끝난다. 102의 5는 안 맞는다', [MJ, ME, AE], EDGE, (s) => s.punch([1]).bolt(1).ring(1, [1, 2, 3, 4])),
  clip('쓰러진 놈에게서', '주먹에 쓰러진 1의 자리에서 벼락(빛만), 이어서 고리', [MJ, AE], CROWD, (s) => s.punch(FRONT, [1]).bolt(1).ring(1, WIDE)),
  clip('날아가는 놈에게서', '0.20초의 고리는 그때 1의 몸이 있는 48에서 터진다', [MJ, ME, ME, AE], FLYER, (s) => s.punch([1]).toss([1]).bolt(1).ring(1, [1, 2, 3])),

  clip('한도 열넷', '벼락이 여덟 자리에 떨어진다. 0.39초 뒤 같은 주먹이 또 나가면 앞의 것이 안 꺼져 열여섯이다. 판에서는 안 나오는 책이다(나오는 책은 많아야 열둘): 한도를 넘겨 보려고 둔다', [MJ, MJ, MJ, NI, NI, NI], PACKED, (s) => s.punch(FRONT).sides([14, 13]).bolt(1, THREE).bolt(14, [3, 7, 2], [], true)),

  // 신의 힘: 마지막 유물이 터진 자리에서 함께
  clip('토르', '천둥', [MJ, MJ, MJ, AE, AE, ME], CROWD, (s) => s.punch(WIDE).bolt(1, THREE).ring(1, WIDE).god('thor', [...WIDE, 9, 10, 11, 13, 14], [1, 2, 3, 4, 5])),
  clip('아테나', '파란 고리와 올빼미. 가운데가 33으로 당겨진다', [AE, AE, AE, MJ, MJ, NI], CROWD, (s) => s.punch(FRONT).sides([14, 13]).ring(null, [...HALF, 12, 15]).bolt(4, [13]).god('athena', [...WIDE, 9, 10, 11, 13, 14], [1, 2, 3])),
  clip('헤르메스', '풀빛 바람 칼날', [HE, HE, HE, AE, AE, NI], CROWD, (s) => s.punch(FRONT).sides([14, 13]).arc(1, [1, 4, 5, 8, 11], [12]).ring(4, [...WIDE, 9]).god('hermes', [...WIDE, 9, 10, 11, 13, 14], [1, 2, 3])),

  // 미리 나가는 주먹 다섯: 반쯤 비치고 아무도 다치지 않는다. held 는 그 조각을 꽂은 뒤의 것이다
  clip('미리 묠니르', '밀려난 놈 가운데 가장 가까운 놈에게서 (3번 그림)', [MJ], AWAY, (s) => s.punch([1]).bolt(1), { peek: MJ }),
  clip('미리 아이기스', '내 둘레의 반 고리', [AE], AWAY, (s) => s.punch([1]).ring(null, []), { peek: AE }),
  clip('미리 신발', '가장 가까운 놈까지 긴 호', [HE], AWAY, (s) => s.punch([1]).arc(1, [1]), { peek: HE }),
  clip('미리 메긴교르드', '넓은 날이 비친다', [MJ, ME], AWAY, (s) => s.punch([1]).bolt(1), { peek: ME }),
  clip('미리 니케', '양옆의 날이 비친다. 맞을 놈이 없어도 양옆을 보인다', [AE, NI], AWAY, (s) => s.punch([1]).sides([]).ring(null, []), { peek: NI }),
]

// ===== 6. 자: 정해진 규칙에 어긋난 데 =====

/**
 * 어긋난 데를 말로 돌려준다. 없으면 비어 있다. 주인공이 (0, 0)에 서 있을 때의 사건을 받는다.
 * 그림의 시험은 위의 한 벌을, 규칙(fist.ts)의 시험은 제가 낸 사건을 넣는다: 두 손이 같은 자로 본다.
 * 빈 데(FIST_GUESS)의 값과 누구를 골랐는지는 따지지 않는다. 때는 한 걸음(1/30초), 길이는 반 칸까지 봐준다. hit 의 자리만 3을 더 봐준다.
 * 진짜 판의 사건은 swing · hit · kill 과 fist 로 시작하는 것만 걸러 넣는다. swing 에는 누가 맞았는지가 없어, 주먹에 쓰러진 놈의 kill 이 빠진 것은 못 잡는다.
 * 5장의 편은 싸움을 빼고 쓰러진 것만 적어 kill 앞에 hit 이 없다: 거기서는 온 화면의 주먹만, 주인공을 (0, 0)으로 옮겨(moved) 넣는다
 */
export function broken(steps: readonly Step[]): string[] {
  const bad: string[] = []
  const say = (ok: boolean, what: string) => void (ok || bad.push(what))
  const [EPS, TICK] = [0.5, 1 / 30 + 1e-6]
  const near = (a: number, b: number) => Math.abs(a - b) <= EPS
  /** hit 은 맞고 3 밀린 뒤의 자리로 온다 (run.ts 의 hurtFoe). 정해진 장면은 그 밀림을 뺐다 */
  const SHOVED = 3 + EPS
  const [seen, start] = [new Set<string>(), new Map<number, { t: number; turn: number }>()]
  for (const { t, events } of steps)
    events.forEach((e, i) => {
      /** 이 사건 바로 뒤에 hits 의 차례대로 hit 과 kill 이 왔나 */
      const follow = (src: string, hits: readonly Struck[], ghost = false) => {
        let k = i + 1
        for (const h of ghost ? [] : hits) {
          const [hit, kill] = [events[k++], h.dead ? events[k++] : undefined]
          say(hit?.type === 'hit' && hit.src === src && Math.abs(hit.x - h.x) <= SHOVED, `${t.toFixed(2)}초 ${e.type}: ${h.id} 의 hit(${src})이 뒤따르지 않는다`)
          say(!h.dead || (kill?.type === 'kill' && kill.id === h.id), `${t.toFixed(2)}초 ${e.type}: 쓰러진 ${h.id} 의 kill 이 없다`)
        }
        const over = events[k]
        say(over?.type !== 'hit', `${t.toFixed(2)}초 ${e.type}: 적지 않은 hit 이 더 있다`)
      }
      if (e.type === 'kill') say(events[i - 1]?.type === 'hit', `${t.toFixed(2)}초 kill: 바로 앞이 hit 이 아니다`)
      if (e.type === 'swing' || e.type === 'fistPeek') {
        say(events.filter((o) => o.type === 'swing' || o.type === 'fistPeek').length === 1, `${t.toFixed(2)}초: 한 걸음에 주먹이 둘이다`)
        say(e.r === FIST_RULE.reach || e.r === FIST_RULE.wide, `${t.toFixed(2)}초 ${e.type}: 닿는 거리 ${e.r}`)
      }
      if (e.type === 'fistSides') {
        follow('slash', e.hits, e.ghost)
        say(e.sides.length === (e.again ? 0 : 2), `옆 주먹이 ${e.sides.length}개`)
      }
      if (e.type === 'fistToss') say(near(Math.hypot(e.dx, e.dy) * 100, 100) && e.dx * e.x + e.dy * e.y > 0, `${e.id}: 나에게서 바깥으로 날지 않는다`)
      if (e.type === 'fistGod') {
        follow('fistGod', e.hits)
        if (e.whole) say(Math.hypot(e.x, e.y) <= EPS && e.r === 0, `${e.god}: 온 화면의 것인데 가운데가 주인공이 아니거나 반지름이 있다`)
        else say(Math.hypot(e.x, e.y) <= FIST_RULE.god.pull + EPS && e.r === FIST_RULE.god.r, `${e.god}: 가운데가 33 밖이거나 반지름이 64가 아니다`)
        for (const h of e.whole ? [] : e.hits) say(Math.hypot(h.x - e.x, h.y - e.y) <= e.r + EPS, `${e.god}: 닿지 않는 ${h.id}`)
      }
      if (e.type !== 'fistBurst') return
      const who = `주먹 ${e.punch} ${e.relic} ${e.pieces}`
      follow({ mjolnir: 'fistBolt', aegis: 'fistRing', hermes: 'fistArc' }[e.relic], e.hits, e.ghost)
      for (const h of e.hits) {
        const once = `${e.punch} ${e.relic} ${h.id}`
        say(!seen.has(once), `${who}: ${h.id} 를 두 번 쳤다`)
        seen.add(once)
        say(Math.hypot(h.x, h.y) <= FIST_RULE.edge + EPS, `${who}: 5m 밖의 ${h.id}`)
      }
      if (e.echo) say(e.turn === 0, `${who}: 되부른 것이 첫 유물이 아니다`)
      else {
        const from = start.get(e.punch)
        if (!from) start.set(e.punch, { t, turn: e.turn })
        else say(Math.abs(t - from.t - (e.turn - from.turn) * FIST_RULE.gap) <= TICK, `${who}: ${e.turn}째가 ${(t - from.t).toFixed(3)}초 뒤`)
        say(e.turn < e.of, `${who}: 차례 ${e.turn} / ${e.of}`)
      }
      if (e.relic === 'mjolnir') {
        say(e.hops.length <= FIST_RULE.jumps[e.pieces - 1]!, `${who}: 벼락이 ${e.hops.length}번 건너갔다`)
        for (const h of e.hops) say(Math.hypot(...h.to) <= FIST_RULE.bolt + EPS && Math.hypot(h.to[0] - e.x, h.to[1] - e.y) <= FIST_RULE.jump + EPS, `${who}: ${h.id} 는 90이나 65 밖이다`)
        for (const h of e.hits) say(h.id === e.from || e.hops.some((o) => o.id === h.id), `${who}: ${h.id} 에게 간 줄이 없다`)
      } else if (e.relic === 'aegis') {
        const far = Math.hypot(e.x, e.y)
        say(e.from === null ? far < EPS && e.r === FIST_RULE.ring.mine : far <= FIST_RULE.far + EPS && e.r === FIST_RULE.ring.foe, `${who}: 가운데 ${far.toFixed(0)}, 반지름 ${e.r}`)
        say(e.half === (e.pieces === 1) && (e.pieces === 3 || !e.wiped.length), `${who}: 반이거나 탄을 지우는 때가 아니다`)
        for (const h of e.hits) {
          const [dx, dy] = [h.x - e.x, h.y - e.y]
          say(Math.hypot(dx, dy) <= e.r + EPS && (!e.half || h.id === e.from || dx * Math.cos(e.a) + dy * Math.sin(e.a) >= -EPS), `${who}: 고리 밖의 ${h.id}`)
        }
        for (const [x, y] of e.wiped) say(Math.hypot(x - e.x, y - e.y) <= e.r + EPS, `${who}: 고리 밖의 탄`)
      } else {
        say(e.arcs.length <= (e.pieces === 3 ? 2 : 1) && (e.pieces > 1 || e.hits.length <= 1), `${who}: 호 ${e.arcs.length}, 맞은 놈 ${e.hits.length}`)
        for (const s of e.arcs) say(s.r <= FIST_RULE.arc + EPS && (s.stop === null || e.pieces === 1), `${who}: 호가 ${s.r.toFixed(0)}까지`)
        for (const h of e.hits) say(e.arcs.some((s) => Math.hypot(h.x, h.y) <= s.r + EPS && h.x * Math.cos(s.a) + h.y * Math.sin(s.a) > 0), `${who}: 호 밖의 ${h.id}`)
      }
    })
  return bad
}
