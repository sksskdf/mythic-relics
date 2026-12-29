import { FIST_GUESS, FIST_RULE, HEAVY, power, strong } from '../data/fist'
import type { FoeKind } from '../data/world'
import type { Airborne, At, ChainId, FistBurst, FistFace, FistSrc, GrowRules, Pieces, Struck } from './fist-cue'
import { SHOVE, type Foe, type Run } from './run'
import { godOf, SEATS, type ShardGod, type ShardId } from './shards'

/**
 * 책의 유물이 주먹에서 터진다 (Rules.shards). 셈의 글은 fist-cue.ts 의 「한 주먹의 셈」이고 여기는 그것을 옮긴 것이다. 숫자는 data/fist.ts 에만 있다.
 * 묠니르 · 아이기스 · 신발은 꽂은 차례대로 이어 터지고, 메긴교르드와 니케는 주먹을 바꾼다. 여섯 칸이 차 신이 되면 신의 힘이 나온다
 */

/** 나간 주먹 하나. 책과 피해와 맞은 놈은 나갈 때의 것이다 */
interface Punch {
  n: number
  /** 주먹이 나간 쪽 */
  a: number
  dmg: number
  cut: readonly Foe[]
  /** 옆 주먹에 맞은 놈. 앞의 놈을 한 번 더 친 것은 안 든다 */
  beside: readonly Foe[]
  chain: readonly ChainId[]
  book: readonly ShardId[]
  /** 유물마다 이 주먹에서 이미 맞은 놈 */
  done: Map<ChainId, Set<Foe>>
  /** 앞서 터진 유물이 터진 놈(내 둘레면 null)과 닿은 놈 */
  last: { from: Foe | null; hits: readonly Foe[] } | null
  /** 함께 터지는 판에서 모두가 터질 한 놈. 첫 유물이 터지기 앞에 고른다 */
  one: Foe | null
  /** 미리 나가는 주먹이다: 사건만 내고 아무도 다치거나 밀리지 않는다 */
  ghost: boolean
  /** 온 화면에 치는 주먹이다. 화면에 보이는 넓이의 반 */
  whole: At | null
}
/** 날거나 누운 몸. knocks 면 닿은 놈도 넘어뜨린다 */
interface Flight {
  f: Foe
  knocks: boolean
}

const SRC: Record<ChainId, FistSrc> = { mjolnir: 'fistBolt', aegis: 'fistRing', hermes: 'fistArc' }
/** 작은 놈만 날고 넘어진다. 잎은 안 난다 */
const LIGHT: readonly FoeKind[] = ['grunt', 'runner', 'shooter']
/** 소수점 끝자리 탓에 한 걸음 늦지 않게 */
const EPS = 1e-9
/** 두 각의 사이 */
const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)
const many = (book: readonly ShardId[], id: ShardId) => book.filter((b) => b === id).length
const least = <T>(list: readonly T[], by: (o: T) => number) => list.reduce<T | null>((a, o) => (a === null || by(o) < by(a) ? o : a), null)
/** 잎은 자리로 고르지 않는다. 잎뿐이면 잎이다 */
const solid = (list: readonly Foe[]) => (list.some((f) => f.kind !== 'bat') ? list.filter((f) => f.kind !== 'bat') : list)

/** 꽂은 차례대로 이어 터지는 유물 */
const chainOf = (book: readonly ShardId[]) => [...new Set(book)].filter((id): id is ChainId => id in SRC)
/** to 를 me 에게서 far 안으로 당긴 자리 */
const drawn = (me: At, to: At, far: number): At => {
  const k = Math.min(1, far / (gap(to, me) || 1))
  return { x: me.x + (to.x - me.x) * k, y: me.y + (to.y - me.y) * k }
}

export class Fist implements FistFace {
  /** 꽂은 차례. 새 목숨에도 그대로다 */
  book: readonly ShardId[] = []
  private flights: Flight[] = []
  /** 나간 주먹의 수. 미리 나간 것도 센다 */
  private n = 0
  /** 다음 주먹이 온 화면에 친다 */
  private waiting: At | null = null
  /** 지난 신의 힘이 나온 때 (run.t) */
  private blessed = -Infinity
  /** 큰 놈이 밀리기 앞에 있던 자리: 지난 걸음의 끝, 이 걸음에 주먹에 맞았으면 맞기 바로 앞 */
  private readonly stood = new WeakMap<Foe, At>()

  constructor(
    private readonly run: Run,
    private readonly rules: NonNullable<GrowRules['shards']>,
  ) {}

  /** 책이 주먹의 피해에 곱하는 값 */
  get power() {
    return power(this.book)
  }
  /** 메긴교르드가 주먹의 거리에 더하는 값 */
  get wider() {
    return this.book.includes('megingjord') ? FIST_RULE.wide - FIST_RULE.reach : 0
  }
  /** 넓어진 주먹의 바깥에 선 놈이 맞는 몫 */
  outer(f: Foe) {
    return this.wider && gap(f, this.run.hero) > FIST_RULE.reach + f.r ? FIST_RULE.outer : 1
  }
  get god(): ShardGod | null {
    return this.book.length >= SEATS ? godOf(this.book) : null
  }
  get air(): readonly Airborne[] {
    return this.flights.map(({ f }) => f)
  }

  /** 새 목숨: 나는 몸과 신의 힘의 때를 지운다. 책은 그대로다 */
  reset() {
    this.flights = []
    this.blessed = -Infinity
  }

  whole(half: At) {
    this.waiting = { ...half }
  }
  /** 온 화면의 주먹이 기다리면 그것이 겨눌 놈: 화면 안의 가장 가까운 놈 */
  aim(): Foe | null {
    const { run, waiting } = this
    return waiting && this.god ? least(this.seen(waiting), (f) => gap(f, run.hero)) : null
  }
  /** 화면 안의 산 놈 */
  private seen(half: At) {
    const { foes, hero } = this.run
    return foes.filter((f) => f.hp > 0 && Math.abs(f.x - hero.x) <= half.x && Math.abs(f.y - hero.y) <= half.y)
  }

  /** 이 자리에서부터 밀린다. 주먹이 맞히기 바로 앞에 run.ts 의 slash 가 부른다: 맞으면 그 자리에서 1이나 3이 옮겨진다 */
  mark(f: Foe) {
    if (HEAVY.includes(f.kind)) this.stood.set(f, { x: f.x, y: f.y })
  }
  /** 큰 놈은 주먹에 밀리다가도 넓어지지 않은 주먹이 닿는 금에서 멎는다. 이미 금 밖이면 안 밀린다. 빈 책이면 지금 그대로 밀린다 */
  private hold(f: Foe) {
    const { run } = this
    const { hero } = run
    const at = this.stood.get(f)
    if (!at || !this.book.length) return
    // 금에 딱 세우면 주먹이 안 나간다 (run.ts 의 nearest): 끝자리만큼 안쪽이다
    const edge = FIST_RULE.reach + f.r - EPS
    const [was, now] = [gap(at, hero), gap(f, hero)]
    if (now <= edge) return
    f.kx = f.ky = 0
    if (now <= was) return
    // 밀려 온 길 위에서 금까지만 되돌린다. 모서리를 돌아 밀렸으면 그 길이 벽을 스친다: 그때는 밀리기 앞의 자리다
    const k = Math.max(0, edge - was) / (now - was)
    const [x, y] = [at.x + (f.x - at.x) * k, at.y + (f.y - at.y) * k]
    Object.assign(f, run.blocked(x, y) ? at : { x, y })
  }

  /** 주먹이 나갔다. cut 은 맞은 놈, a 는 나간 쪽, dmg 는 그 주먹의 피해, reach 는 닿는 거리 */
  struck(cut: readonly Foe[], a: number, dmg: number, reach: number) {
    const { book, god, run } = this
    // 니케가 앞을 한 번 더 치기 앞이다: 금 밖으로 옮겨진 채면 그것이 절반이 된다
    for (const f of cut) this.hold(f)
    const n = ++this.n
    const whole = god ? this.waiting : null
    if (whole) this.waiting = null
    const punch: Punch = { n, a, dmg, cut, beside: [], chain: chainOf(book), book, done: new Map(), last: null, one: null, ghost: false, whole }
    if (cut.length) {
      if (book.includes('nike')) this.sides(punch, reach)
      if (many(book, 'megingjord') > 1) run.after(FIST_GUESS.first, () => this.toss(punch))
      this.link(punch)
    }
    if (whole) run.after(FIST_GUESS.first, () => this.all(punch, whole))
  }
  /** 유물마다의 때를 한꺼번에 넣는다: 앞의 것이 뒤의 것을 넣으면 어긋남이 쌓인다 */
  private link(punch: Punch) {
    const { rules, run } = this
    punch.chain.forEach((relic, turn) =>
      run.after(FIST_GUESS.first + (rules.together ? 0 : turn * (rules.gap ?? FIST_RULE.gap)), () => {
        // 함께 터지는 판은 주먹마다 한 번만 고른다: 유물마다 다시 고르면 앞의 것이 민 탓에 놈이 바뀐다
        if (rules.together && turn === 0) punch.one = this.pick(punch)
        const spot = this.burst(punch, relic, turn)
        if (turn === 0 && spot) this.echo(punch, relic)
        if (turn === punch.chain.length - 1 && spot) this.bless(punch, spot)
      }),
    )
  }

  /** 땅의 조각에 다가섰다: 그것까지 꽂은 책의 주먹을 사건으로만 낸다 */
  peek(id: ShardId, from: Airborne) {
    const { run } = this
    const { x, y } = run.hero
    const foe = run.foes.find((f) => f.id === from.id)
    if (!foe) return
    const book = [...this.book, id]
    const a = Math.atan2(foe.y - y, foe.x - x)
    const r = book.includes('megingjord') ? FIST_RULE.wide : FIST_RULE.reach
    const punch: Punch = { n: ++this.n, a, dmg: 0, cut: [foe], beside: [], chain: chainOf(book), book, done: new Map(), last: null, one: null, ghost: true, whole: null }
    run.events.push({ type: 'fistPeek', id, x, y, a, r })
    if (book.includes('nike')) this.sides(punch, r)
    this.link(punch)
  }

  /** 맞은 놈을 하나씩 치며 그 사건의 hits 를 채운다. 사건은 벌써 넣었다. 정말로 맞은 놈을 돌려준다. 유물 · 옆 주먹 · 신의 힘이 모두 여기를 지난다 */
  private strike(hits: Struck[], foes: readonly Foe[], src: 'slash' | FistSrc, amt: (f: Foe) => number, push: (f: Foe) => number): Foe[] {
    const { run } = this
    const { hero } = run
    return foes.filter((f) => {
      if (f.hp <= 0) return false
      const was = { id: f.id, x: f.x, y: f.y }
      run.hurtFoe(f, amt(f), '#ffffff', false, src)
      hits.push({ ...was, dead: f.hp <= 0 })
      // 큰 놈은 안 밀린다: hurtFoe 가 옮긴 1과 3까지 되돌린다
      if (HEAVY.includes(f.kind)) {
        Object.assign(f, { x: was.x, y: was.y })
        return true
      }
      const k = push(f) / Math.max(1, gap(f, hero))
      f.kx += (f.x - hero.x) * k
      f.ky += (f.y - hero.y) * k
      return true
    })
  }

  /** 니케: 주먹의 바로 바깥 양옆으로 하나씩. 양옆이 비었으면 앞의 가장 가까운 산 놈을 한 번 더 친다 */
  private sides(punch: Punch, reach: number) {
    const { run } = this
    const { hero } = run
    const { x, y } = hero
    const [near, far] = FIST_GUESS.sides
    const pieces = many(punch.book, 'nike') as Pieces
    const beside = punch.ghost ? [] : run.foes.filter((f) => {
      const by = turned(Math.atan2(f.y - y, f.x - x), punch.a)
      return f.hp > 0 && !punch.cut.includes(f) && gap(f, hero) <= reach + f.r && by >= near && by <= far
    })
    const front = punch.ghost || beside.length ? null : least(punch.cut.filter((f) => f.hp > 0), (f) => gap(f, hero))
    const by = (near + far) / 2
    const hits: Struck[] = []
    run.events.push({ type: 'fistSides', punch: punch.n, pieces, x, y, r: reach, sides: front ? [] : [punch.a + by, punch.a - by], again: !!front, hits, ghost: punch.ghost })
    const share = new Map((front ? [front] : beside).map((f) => [f, this.outer(f)]))
    this.strike(hits, [...share.keys()], 'slash', (f) => punch.dmg * strong('nike', pieces) * share.get(f)!, () => SHOVE)
    punch.beside = beside
    const down = pieces > 1 ? least(hits.filter((h) => h.dead), (h) => gap(h, hero)) : null
    if (!down) return
    hero.hp = Math.min(hero.max, hero.hp + hero.max * FIST_RULE.heal)
    run.events.push({ type: 'fistHeal', x: down.x, y: down.y, amt: FIST_RULE.heal })
  }

  // ===== 메긴교르드 =====

  /** 주먹과 옆 주먹에 맞은 작은 놈이 나에게서 바깥으로 난다. 그 주먹에 쓰러진 몸도 난다. 벌써 나는 중이면 겹쳐 날지 않는다 */
  private toss(punch: Punch) {
    const { run } = this
    const { hero } = run
    const knocks = many(punch.book, 'megingjord') > 2
    for (const f of new Set([...punch.cut, ...punch.beside])) {
      if (!LIGHT.includes(f.kind) || f.air?.lie === null) continue
      const { id, x, y } = f
      const a = gap(f, hero) > 0 ? Math.atan2(y - hero.y, x - hero.x) : punch.a
      const [dx, dy] = [Math.cos(a), Math.sin(a)]
      this.lift(f, dx, dy, knocks)
      run.events.push({ type: 'fistToss', punch: punch.n, id, x, y, dx, dy, dead: f.hp <= 0 })
    }
  }
  /** 발이 땅에서 떨어진다: 벼르던 것과 내달리던 것이 끊긴다 */
  private lift(f: Foe, dx: number, dy: number, knocks: boolean) {
    this.run.blows?.cut(f)
    Object.assign(f, { dashT: 0, wind: 0, kx: 0, ky: 0 })
    f.air = { dx, dy, t: 0, lie: null }
    this.flights = [...this.flights.filter((o) => o.f !== f), { f, knocks }]
  }
  /** 나는 몸을 옮기고, 밀리는 큰 놈을 금에서 멈춘다. 걸음마다 몬스터가 움직인 바로 뒤다. 몬스터의 시간이라 부르는 쪽이 slow 를 곱해 준다 */
  fly(dt: number) {
    const { run } = this
    const { far, t } = FIST_RULE.toss
    for (const f of run.foes) {
      // 한 번 밀린 뒤 금을 넘은 적이 없는 놈만 붙든다. kx · ky 는 곱으로 줄어 0이 되지 않으니, 그런 놈이 금을 처음 넘는 한 걸음은 떼가 밀었어도 멎는다.
      // 그 밖에는 그냥 둔다: 떼에 떠밀리거나 쓰러진 주인공에게서 물러나는 것은 주먹이 민 것이 아니다
      if (f.kx || f.ky) this.hold(f)
      this.mark(f)
    }
    for (const { f, knocks } of [...this.flights]) {
      const air = f.air!
      if (air.lie !== null) {
        air.lie += dt
        if (air.lie < FIST_GUESS.lie - EPS) continue
        // 나는 동안과 누운 동안에는 밀림이 줄지 않는다: 쌓인 것에 일어나서 한꺼번에 미끄러지지 않게 비운다
        f.air = undefined
        f.kx = f.ky = 0
        this.flights = this.flights.filter((o) => o.f !== f)
        continue
      }
      const step = Math.min(dt, t - air.t)
      const [x, y] = [f.x + (air.dx * far * step) / t, f.y + (air.dy * far * step) / t]
      // 성소 앞에서도 멈춘다: 안에 누우면 일어나자마자 금 밖으로 한꺼번에 밀려난다
      if (!run.blocked(x, y) && (run.first || !run.safeAt(x, y))) Object.assign(f, { x, y })
      air.t += step
      if (knocks) for (const o of run.foes) if (o.hp > 0 && !o.air && LIGHT.includes(o.kind) && gap(o, f) <= o.r + f.r) this.knock(o, f)
      if (air.t < t - EPS) continue
      air.t = t
      air.lie = 0
      run.events.push({ type: 'fistFall', id: f.id, by: null, x: f.x, y: f.y })
    }
  }
  /** 날아온 by 에 부딪혀 그 자리에 넘어진다. 다치지는 않는다 */
  private knock(f: Foe, by: Foe) {
    this.lift(f, by.air!.dx, by.air!.dy, false)
    Object.assign(f.air!, { t: FIST_RULE.toss.t, lie: 0 })
    this.run.events.push({ type: 'fistFall', id: f.id, by: by.id, x: f.x, y: f.y })
  }

  // ===== 신의 힘 =====

  /** 마지막 유물이 터진 자리에서, 33 안으로 당겨. 5초에 한 번이고 온 화면의 주먹에서는 안 나온다 */
  private bless(punch: Punch, spot: At) {
    const { run } = this
    const { hero } = run
    const { r, pull, every, power } = FIST_RULE.god
    const god = punch.book.length >= SEATS ? godOf(punch.book) : null
    if (!god || punch.ghost || punch.whole || run.t - this.blessed < every - EPS) return
    this.blessed = run.t
    const at = drawn(hero, spot, pull)
    const hits: Struck[] = []
    run.events.push({ type: 'fistGod', punch: punch.n, god, x: at.x, y: at.y, r, whole: false, hits })
    this.strike(hits, run.foes.filter((f) => f.hp > 0 && gap(f, at) <= r), 'fistGod', () => punch.dmg * power, (f) => FIST_GUESS.godPush[f.kind === 'boss' ? 'boss' : 'foe'])
  }
  /** 책이 찬 뒤 한 번, 화면 안의 놈 모두에게. 여기서부터 5초를 센다. 밀지 않는다 */
  private all(punch: Punch, half: At) {
    const { run } = this
    const { x, y } = run.hero
    this.blessed = run.t
    const hits: Struck[] = []
    run.events.push({ type: 'fistGod', punch: punch.n, god: godOf(punch.book)!, x, y, r: 0, whole: true, hits })
    this.strike(hits, this.seen(half), 'fistGod', () => punch.dmg * FIST_RULE.god.power, () => 0)
  }

  // ===== 이어 터지는 셋 =====

  /** 어느 놈에게서 터지나. 97 안에 고를 놈이 없으면 null. 미리 나가는 주먹은 한도를 보지 않는다 */
  private pick({ cut, ghost, last: prev }: Punch): Foe | null {
    const { hero, foes } = this.run
    // 앞 유물이 아무에게도 안 닿았으면 앞 유물이 터진 그놈이다. 첫 유물이거나 앞 유물이 내 둘레였으면 주먹이 맞힌 놈들이다
    const touched = prev?.hits.length ? prev.hits : null
    const able = solid(touched ?? (prev?.from ? [prev.from] : cut)).filter((f) => ghost || gap(f, hero) <= FIST_RULE.edge)
    const inside = touched ? able.filter((f) => ghost || gap(f, hero) <= FIST_RULE.far) : []
    // 58 안에 있으면 가장 붐비는 놈, 없으면 가장 가까운 놈
    const crowd = (f: Foe) => (inside.length ? foes.filter((o) => o.hp > 0 && gap(o, f) <= FIST_RULE.ring.foe).length : 0)
    const list = (inside.length ? inside : able).map((f) => ({ f, crowd: crowd(f), d: gap(f, hero) }))
    return list.sort((a, b) => b.crowd - a.crowd || a.d - b.d || a.f.id - b.f.id)[0]?.f ?? null
  }

  /** 터뜨리고, 신의 힘이 이어 나올 자리를 돌려준다. 고를 놈이 없어 안 터졌으면 null */
  private burst(punch: Punch, relic: ChainId, turn: number): At | null {
    const mine = relic === 'aegis' && turn === 0
    const from = mine ? null : this.rules.together ? punch.one : this.pick(punch)
    if (!mine && !from) return null
    // 신발은 겨눈 놈의 자리다. 맞고 밀리기 앞의 것을 적어 둔다
    const aim = from ? { x: from.x, y: from.y } : null
    const { event, hits } = this.fire(punch, relic, turn, from, false)
    punch.last = { from, hits }
    return relic === 'hermes' ? aim : event
  }
  /** 니케의 셋째: 옆 주먹이 맞힌 놈에게서 첫 유물이 한 번 더. 아직 안 맞은 놈이 먼저고, 모두 맞았으면 그냥 가장 가까운 놈이다 */
  private echo(punch: Punch, relic: ChainId) {
    const { hero } = this.run
    if (many(punch.book, 'nike') < 3) return
    const done = punch.done.get(relic)!
    const near = solid(punch.beside).filter((f) => gap(f, hero) <= FIST_RULE.edge)
    const fresh = near.filter((f) => !done.has(f))
    const from = least(fresh.length ? fresh : near, (f) => gap(f, hero))
    if (!from) return
    const { hits } = this.fire(punch, relic, 0, from, true)
    punch.last = { from: punch.last!.from, hits: [...punch.last!.hits, ...hits] }
  }
  private fire(punch: Punch, relic: ChainId, turn: number, from: Foe | null, echo: boolean): { event: FistBurst; hits: Foe[] } {
    const { run } = this
    const { hero } = run
    const { ghost } = punch
    const pieces = many(punch.book, relic) as Pieces
    const done = punch.done.get(relic) ?? new Set<Foe>()
    punch.done.set(relic, done)
    const live = run.foes.filter((f) => f.hp > 0 && !done.has(f))
    const { x, y } = from ?? hero
    const a = echo ? Math.atan2(y - hero.y, x - hero.x) : punch.a
    const event: FistBurst = { type: 'fistBurst', punch: punch.n, relic, pieces, turn, of: punch.chain.length, x, y, a, r: 0, from: from?.id ?? null, half: false, hits: [], hops: [], arcs: [], wiped: [], echo, ghost }
    const struck = relic === 'mjolnir' ? this.bolt(event, live, from!) : relic === 'aegis' ? this.ring(event, live, from) : this.arc(event, live, from!)
    run.events.push(event)
    if (ghost) event.hits = struck.map(({ id, x, y }) => ({ id, x, y, dead: false }))
    // 나는 놈은 고리에 밀리지 않는다
    const push = (f: Foe) => (relic !== 'aegis' || f.air ? 0 : FIST_GUESS.push[f.kind === 'boss' ? 'boss' : 'foe'])
    const hits = ghost ? struck : this.strike(event.hits, struck, SRC[relic], () => punch.dmg * strong(relic, pieces), push)
    for (const f of hits) done.add(f)
    return { event, hits }
  }

  /** 그놈에게 떨어지고, 거기서 먼 놈들에게 옮겨 간다. 빛의 줄은 앞의 놈에게서 가까운 놈부터 한 놈씩 잇는다 */
  private bolt(e: FistBurst, live: readonly Foe[], from: Foe): Foe[] {
    const { hero } = this.run
    const rest = live
      .filter((f) => f !== from && gap(f, from) <= FIST_RULE.jump && (e.ghost || gap(f, hero) <= FIST_RULE.bolt))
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

  /** 내 둘레이거나, 그놈 둘레다. 가운데는 나에게서 58 안으로 당긴다. 미리 나가는 고리는 당기지 않고 탄도 안 지운다 */
  private ring(e: FistBurst, live: readonly Foe[], from: Foe | null): Foe[] {
    const { run } = this
    const { hero } = run
    e.r = from ? FIST_RULE.ring.foe : FIST_RULE.ring.mine
    e.half = e.pieces === 1
    if (from && !e.ghost) Object.assign(e, drawn(hero, from, FIST_RULE.far))
    if (e.pieces === 3 && !e.ghost) {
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
