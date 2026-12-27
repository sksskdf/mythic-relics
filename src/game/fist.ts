import { FIST_GUESS, FIST_RULE, power, strong } from '../data/fist'
import type { Airborne, ChainId, FistBurst, FistSrc, GrowRules, Pieces } from './fist-cue'
import type { Foe, Run } from './run'
import { godOf, SEATS, type ShardGod, type ShardId } from './shards'

/**
 * 책의 유물이 주먹에서 이어 터진다 (Rules.shards). 셈의 글은 fist-cue.ts 의 「한 주먹의 셈」이고 여기는 그것을 옮긴 것이다. 숫자는 data/fist.ts 에만 있다.
 * 지금은 이어 터지는 셋까지다: 메긴교르드와 니케의 조각은 주먹의 피해만 올린다
 */

/** 나간 주먹 하나. 책과 피해와 맞은 놈은 나갈 때의 것이다 */
interface Punch {
  n: number
  /** 주먹이 나간 쪽 */
  a: number
  dmg: number
  cut: readonly Foe[]
  chain: readonly ChainId[]
  book: readonly ShardId[]
  /** 유물마다 이 주먹에서 이미 맞은 놈 */
  done: Map<ChainId, Set<Foe>>
  /** 앞서 터진 유물이 터진 놈(내 둘레면 null)과 닿은 놈 */
  last: { from: Foe | null; hits: readonly Foe[] } | null
}

const SRC: Record<ChainId, FistSrc> = { mjolnir: 'fistBolt', aegis: 'fistRing', hermes: 'fistArc' }
/** 두 각의 사이 */
const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

export class Fist {
  /** 꽂은 차례. 새 목숨에도 그대로다 */
  book: readonly ShardId[] = []
  readonly air: readonly Airborne[] = []
  /** 나간 주먹의 수 */
  private n = 0

  constructor(
    private readonly run: Run,
    private readonly rules: NonNullable<GrowRules['shards']>,
  ) {}

  /** 책이 주먹의 피해에 곱하는 값 */
  get power() {
    return power(this.book)
  }
  get god(): ShardGod | null {
    return this.book.length >= SEATS ? godOf(this.book) : null
  }

  /** 주먹이 나갔다. cut 은 맞은 놈, a 는 나간 쪽, dmg 는 그 주먹의 피해. 유물마다의 때를 여기서 모두 넣는다: 앞의 것이 뒤의 것을 넣으면 어긋남이 쌓인다 */
  struck(cut: readonly Foe[], a: number, dmg: number) {
    const { book, rules, run } = this
    const n = ++this.n
    if (!cut.length) return
    const chain = [...new Set(book)].filter((id): id is ChainId => id in SRC)
    const punch: Punch = { n, a, dmg, cut, chain, book, done: new Map(), last: null }
    chain.forEach((relic, turn) => run.after(FIST_GUESS.first + (rules.together ? 0 : turn * (rules.gap ?? FIST_RULE.gap)), () => this.burst(punch, relic, turn)))
  }

  /** 어느 놈에게서 터지나. 97 안에 고를 놈이 없으면 null */
  private pick({ cut, last }: Punch): Foe | null {
    const { hero, foes } = this.run
    const prev = this.rules.together ? null : last
    // 앞 유물이 아무에게도 안 닿았으면 앞 유물이 터진 그놈이다. 첫 유물이거나 앞 유물이 내 둘레였으면 주먹이 맞힌 놈들이다
    const touched = prev?.hits.length ? prev.hits : null
    const pool = touched ?? (prev?.from ? [prev.from] : cut)
    const solid = pool.filter((f) => f.kind !== 'bat')
    const able = (solid.length ? solid : pool).filter((f) => gap(f, hero) <= FIST_RULE.edge)
    const inside = touched ? able.filter((f) => gap(f, hero) <= FIST_RULE.far) : []
    // 58 안에 있으면 가장 붐비는 놈, 없으면 가장 가까운 놈
    const crowd = (f: Foe) => (inside.length ? foes.filter((o) => o.hp > 0 && gap(o, f) <= FIST_RULE.ring.foe).length : 0)
    const list = (inside.length ? inside : able).map((f) => ({ f, crowd: crowd(f), d: gap(f, hero) }))
    return list.sort((a, b) => b.crowd - a.crowd || a.d - b.d || a.f.id - b.f.id)[0]?.f ?? null
  }

  private burst(punch: Punch, relic: ChainId, turn: number) {
    const { run } = this
    const { hero } = run
    const mine = relic === 'aegis' && turn === 0
    const from = mine ? null : this.pick(punch)
    if (!mine && !from) return
    const pieces = punch.book.filter((id) => id === relic).length as Pieces
    const done = punch.done.get(relic) ?? new Set<Foe>()
    punch.done.set(relic, done)
    const live = run.foes.filter((f) => f.hp > 0 && !done.has(f))
    const { x, y } = from ?? hero
    const event: FistBurst = { type: 'fistBurst', punch: punch.n, relic, pieces, turn, of: punch.chain.length, x, y, a: punch.a, r: 0, from: from?.id ?? null, half: false, hits: [], hops: [], arcs: [], wiped: [], echo: false, ghost: false }
    const struck = relic === 'mjolnir' ? this.bolt(event, live, from!) : relic === 'aegis' ? this.ring(event, live, from) : this.arc(event, live, from!)
    run.events.push(event)
    const hits: Foe[] = []
    for (const f of struck) {
      if (f.hp <= 0) continue
      const was = { id: f.id, x: f.x, y: f.y }
      run.hurtFoe(f, punch.dmg * strong(relic, pieces), '#ffffff', false, SRC[relic])
      event.hits.push({ ...was, dead: f.hp <= 0 })
      hits.push(f)
      done.add(f)
      if (relic !== 'aegis' || f.air) continue
      const k = (f.kind === 'boss' ? FIST_GUESS.push.boss : FIST_GUESS.push.foe) / Math.max(1, gap(f, hero))
      f.kx += (f.x - hero.x) * k
      f.ky += (f.y - hero.y) * k
    }
    punch.last = { from, hits }
  }

  /** 그놈에게 떨어지고, 거기서 먼 놈들에게 옮겨 간다. 빛의 줄은 앞의 놈에게서 가까운 놈부터 한 놈씩 잇는다 */
  private bolt(e: FistBurst, live: readonly Foe[], from: Foe): Foe[] {
    const { hero } = this.run
    const rest = live
      .filter((f) => f !== from && gap(f, from) <= FIST_RULE.jump && gap(f, hero) <= FIST_RULE.bolt)
      .sort((a, b) => gap(b, from) - gap(a, from))
      .slice(0, FIST_RULE.jumps[e.pieces - 1])
    const path = [from]
    while (rest.length) {
      const at = path.at(-1)!
      const next = rest.reduce((a, f) => (gap(f, at) < gap(a, at) ? f : a))
      rest.splice(rest.indexOf(next), 1)
      e.hops.push({ id: next.id, from: [at.x, at.y], to: [next.x, next.y] })
      path.push(next)
    }
    return path.filter((f) => live.includes(f))
  }

  /** 내 둘레이거나, 그놈 둘레다. 가운데는 나에게서 58 안으로 당긴다 */
  private ring(e: FistBurst, live: readonly Foe[], from: Foe | null): Foe[] {
    const { run } = this
    const { hero } = run
    e.r = from ? FIST_RULE.ring.foe : FIST_RULE.ring.mine
    e.half = e.pieces === 1
    if (from) {
      const k = Math.min(1, FIST_RULE.far / (gap(from, hero) || 1))
      e.x = hero.x + (from.x - hero.x) * k
      e.y = hero.y + (from.y - hero.y) * k
    }
    if (e.pieces === 3) {
      // 남은 시간만 0으로 하면 이 걸음에 곁의 탄에 그대로 맞는다: 목록에서 뺀다
      const inside = run.bullets.filter((b) => gap(b, e) <= e.r)
      e.wiped = inside.map((b) => [b.x, b.y])
      run.bullets = run.bullets.filter((b) => !inside.includes(b))
    }
    const [ax, ay] = [Math.cos(e.a), Math.sin(e.a)]
    return live.filter((f) => f === from || (gap(f, e) <= e.r && (!e.half || (f.x - e.x) * ax + (f.y - e.y) * ay >= 0)))
  }

  /** 나에게서 그놈 쪽으로. 하나면 처음 닿은 놈에서 멈추고, 셋이면 등 뒤로도 나간다 */
  private arc(e: FistBurst, live: readonly Foe[], from: Foe): Foe[] {
    const { hero } = this.run
    e.x = hero.x
    e.y = hero.y
    e.a = Math.atan2(from.y - hero.y, from.x - hero.x)
    const on = (a: number) =>
      live
        .filter((f) => gap(f, hero) <= FIST_RULE.arc && turned(Math.atan2(f.y - hero.y, f.x - hero.x), a) <= FIST_GUESS.arcHalf)
        .sort((p, q) => gap(p, hero) - gap(q, hero))
    const front = on(e.a)
    if (e.pieces === 1) {
      const stop = front[0]
      e.arcs = [{ a: e.a, r: stop ? gap(stop, hero) : FIST_RULE.arc, stop: stop?.id ?? null }]
      return stop ? [stop] : []
    }
    e.arcs = [{ a: e.a, r: FIST_RULE.arc, stop: null }]
    if (e.pieces === 2) return front
    const back = e.a + Math.PI
    e.arcs.push({ a: back, r: FIST_RULE.arc, stop: null })
    return [...front, ...on(back)]
  }
}
