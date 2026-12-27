import { FIST_GUESS, RISE_RULE } from '../data/fist'
import type { At, GrowView, RiseSpot } from './fist-cue'
import { CELL } from './map'
import { March } from './march'
import type { Foe, Run } from './run'
import type { ShardId } from './shards'

/**
 * 땅에 솟는 조각 (#304): 셋을 어디에 언제 놓나, 집혔나, 가라앉았다 다시 솟나. 큰 몬스터가 떨군 마지막 하나도 여기서 놓는다.
 * 무엇이 솟는지와 책에 꽂는 것은 모른다. 부르는 쪽(한 판의 흐름)이 run.step 바로 뒤에, 솟은 것이 없을 때도 걸음마다 step 을 부른다. dt 는 온 시간이다: run.slow 를 곱하지 않는다.
 * 집힌 것이 나오면 부르는 쪽이 shardTake 를 내고, 이어서 남은 spots 로 shardSink 를 낸다. 안 집혀 가라앉을 때의 shardSink 는 여기서 낸다.
 * 어느 유물이 어느 자리에 서는지는 rand 로 섞는다: 규칙의 난수(run.rand)는 부르지 않는다.
 */

type Piece = Pick<RiseSpot, 'id' | 'part'>
/** 놓아 볼 자리: 걷던 쪽에서 15도 몇 개를 돌았나, 주인공에게서 얼마나 먼가 */
type Way = At & { k: number; far: number }

/** 조각끼리 이보다 가깝지 않고, 땅이 모자라면 주인공에게서 여기까지 당긴다 (둘 다 1.5m) */
const APART = 28.8
const PULLED = 28.8
/** 닿는 칸 아무 데나 놓을 때도 주인공에게서 이보다 가깝게: 더 멀면 곧게 걸어가도 다 머물기 앞에 leave 를 넘어 가라앉는다 */
const WITHIN = 100
/** 자리를 찾는 쪽: 걷던 쪽(0)에서부터 15도씩 스물넷. 아래의 각은 모두 이것의 수로 센다 */
const TURN = Math.PI / 12
const WAYS = Math.round((2 * Math.PI) / TURN)
/** 걷던 쪽의 좌우로 비우는 각(45도). 쪽과 쪽 사이도 여기까지만 붙인다 */
const FREE = Math.round(RISE_RULE.free / TURN)
/** 걸어서 닿는다고 치는 칸: March 의 여덟째 칸까지, 6m */
const STEPS = 8
/** 셋이 다 솟는 데와 다 가라앉는 데 걸리는 시간. 하나면 솟는 사이가 없다 */
const upFor = (n: number) => FIST_GUESS.rise + (n - 1) * FIST_GUESS.stagger
const DOWN = FIST_GUESS.linger + FIST_GUESS.sink
/** 걸음을 더한 시간의 소수점 끝자리 */
const DUST = 1e-9

const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)
/** 그 쪽은 걷던 쪽에서 얼마나 돌았나 */
const off = (k: number) => Math.min(k, WAYS - k)

export class Rise {
  phase: GrowView['phase'] = 'away'
  /** 이 대목에 들어선 뒤 흐른 초 */
  t = 0
  spots: RiseSpot[] = []

  /** 솟기를 기다리거나 솟아 있는 셋. 하나를 집었거나 떨군 조각이면 null */
  private set: { ids: readonly Piece[]; lead: ShardId; again: boolean } | null = null
  private wait = 0
  /** 솟을 때 주인공이 서 있던 자리 */
  private from: At = { x: 0, y: 0 }
  /** 주인공이 마지막으로 걷던 쪽. 벽을 밀고 있어도 민 쪽이다 */
  private heading = 0
  private readonly way: March

  constructor(
    private readonly run: Run,
    private readonly rand: () => number = Math.random,
  ) {
    this.way = new March(run)
  }

  /** 다시 솟기까지 남은 초. 처음 솟는 것이거나 기다리는 것이 없으면 null. 다 셌는데 성소 안이면 0에 머문다. 주인공이 쓰러져 있는 동안에는 줄지 않는다 */
  get left(): number | null {
    return this.phase === 'away' && this.set?.again ? Math.max(0, this.wait) : null
  }

  /** 셋이 솟는다. lead 는 안 집어서 다시 솟을 때 걷던 쪽 앞에 둘 유물. again 이면 처음부터 다시 솟는 것으로 친다: 쓰러졌다 일어난 뒤 숨어 있던 셋을 부를 때 */
  open(ids: readonly Piece[], lead: ShardId, again = false) {
    this.clear()
    this.set = { ids, lead, again }
  }

  /** 큰 몬스터가 떨군 하나를 그 자리에 놓는다. 걸어서 못 닿는 자리면 가장 가까운 닿는 칸에 놓는다 */
  drop({ id, part }: Piece, at: At) {
    this.clear()
    this.show([{ id, part, ...this.nearest(at), near: false, hold: 0 }], false)
  }

  clear() {
    this.set = null
    this.spots = []
    this.wait = 0
    this.to('away')
  }

  /** 한 걸음. 이번 걸음에 집혔으면 그것 */
  step(dt: number): RiseSpot | null {
    const { run } = this
    const h = run.hero
    // 규칙이 걷는 것으로 치는 만큼 밀었을 때만 (run.ts 의 moving 과 같다): 손가락을 뗄 때의 찌꺼기에 쪽이 돌지 않는다
    if (Math.hypot(run.move.x, run.move.y) > 0.05) this.heading = Math.atan2(run.move.y, run.move.x)
    this.t += dt
    if (this.phase === 'away') {
      if (!this.set || run.down > 0 || (this.wait -= dt) > DUST || run.safeAt(h.x, h.y)) return null
      const at = this.places(this.set)
      if (at) this.show(at, this.set.again)
      return null
    }
    if (this.phase === 'rise') {
      this.shove(dt)
      if (this.t >= upFor(this.spots.length) - DUST) this.to('up')
      return null
    }
    if (this.phase === 'sink') {
      if (this.t < DOWN - DUST) return null
      this.spots = []
      this.to('away')
      return null
    }
    for (const s of this.spots) {
      const d = gap(s, h)
      s.near = d < RISE_RULE.near
      s.hold = d < RISE_RULE.take ? Math.min(1, s.hold + dt / RISE_RULE.hold) : 0
    }
    const taken = this.spots.find((s) => s.hold > 1 - DUST)
    if (taken) {
      this.set = null
      this.sink(this.spots.filter((s) => s !== taken))
      return taken
    }
    // 떨군 조각은 가라앉지 않는다
    if (this.set && (this.t >= RISE_RULE.wait - DUST || gap(h, this.from) >= RISE_RULE.leave)) {
      this.set.again = true
      this.wait = RISE_RULE.back
      run.events.push({ type: 'shardSink', left: this.spots.map((s) => s.id) })
      this.sink(this.spots)
    }
    return null
  }

  private to(phase: GrowView['phase']) {
    this.phase = phase
    this.t = 0
  }
  private show(spots: RiseSpot[], again: boolean) {
    const { x, y } = this.run.hero
    this.from = { x, y }
    this.spots = spots
    this.to('rise')
    this.run.events.push({ type: 'shardRise', again, spots: spots.map((s) => ({ ...s })) })
  }
  private sink(left: RiseSpot[]) {
    this.spots = left
    for (const s of left) Object.assign(s, { near: false, hold: 0 })
    this.to(left.length ? 'sink' : 'away')
  }

  // ===== 자리 =====
  /** 못 넘는 선(데모의 서쪽 끝과 터의 둘레) 너머인가. 그 선은 벽이 아니라서 March 는 모른다 */
  private barred(x: number, y: number) {
    return !!this.run.blows?.barred(x, y)
  }
  /** 걸어서 6m 안에 닿나 */
  private fits(x: number, y: number) {
    const n = this.way.steps(x, y)
    return n > 0 && n <= STEPS && !this.barred(x, y)
  }
  /** 걷던 쪽에서 k 만큼 돈 쪽의 닿는 자리. 제 거리에서 반 칸씩 당겨 보아 가장 먼 것 */
  private along(k: number): Way | null {
    const h = this.run.hero
    const a = this.heading + k * TURN
    for (let far: number = RISE_RULE.far; ; far = Math.max(PULLED, far - CELL / 2)) {
      const [x, y] = [h.x + Math.cos(a) * far, h.y + Math.sin(a) * far]
      if (this.fits(x, y)) return { k, far, x, y }
      if (far === PULLED) return null
    }
  }

  /**
   * 셋의 자리. 앞의 것이 되면 뒤는 보지 않는다:
   * 걷던 쪽을 비우고 제 거리에 120도로 → 15도씩 돌려서 → 사이를 45도까지 붙여서 → 1.5m까지 당겨서 → 걷던 쪽도 써서 → 닿는 칸 아무 데나.
   * 다시 솟을 때는 lead 가 걷던 쪽 45도 안에, 나머지 둘이 그 밖에 선다.
   * 닿는 칸이 셋도 안 되면 null 이다: 성소와 못 넘는 선 사이의 모퉁이가 그렇다. 성소 안에서처럼 나올 때까지 기다린다
   */
  private places({ ids, lead, again }: NonNullable<Rise['set']>): RiseSpot[] | null {
    this.way.survey(null)
    const spots = Array.from({ length: WAYS }, (_, k) => this.along(k)).filter((s) => s !== null)
    let best: At[] | null = null
    let least = Infinity
    for (const p of spots)
      for (const q of spots) {
        if (q.k - p.k < FREE || gap(p, q) < APART) continue
        for (const r of spots) {
          if (r.k - q.k < FREE || p.k + WAYS - r.k < FREE || gap(q, r) < APART || gap(p, r) < APART) continue
          const three = [p, q, r].sort((a, b) => off(a.k) - off(b.k))
          // 다시 솟을 때 앞에 서는 것: 걷던 쪽에 가장 가까운 것이다
          const front = again ? three[0]! : null
          // 뒤의 차례일수록 크게 매긴다: 걷던 쪽을 어겼나, 얼마나 당겼나, 얼마나 붙었나, 얼마나 돌렸나
          const broke = (front ? 10 * Math.max(0, off(front.k) - FREE) : 0) + three.filter((s) => s !== front && off(s.k) < FREE).length
          const pulled = 3 * RISE_RULE.far - p.far - q.far - r.far
          const close = WAYS / 3 - Math.min(q.k - p.k, r.k - q.k, p.k + WAYS - r.k)
          const turned = front ? off(front.k) : Math.abs(p.k - 4) + Math.abs(q.k - 12) + Math.abs(r.k - 20)
          const cost = broke * 1e6 + pulled * 1e3 + close * 1e2 + turned
          if (cost >= least) continue
          least = cost
          best = three
        }
      }
    best ??= this.anywhere()
    if (!best) return null
    const rest = ids.filter((p) => !again || p.id !== lead)
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1))
      ;[rest[i], rest[j]] = [rest[j]!, rest[i]!]
    }
    // 자리는 걷던 쪽에 가까운 차례다: 다시 솟을 때는 lead 가 맨 앞에 선다
    const order = again ? [...ids.filter((p) => p.id === lead), ...rest] : rest
    return order.map(({ id, part }, i) => ({ id, part, x: best[i]!.x, y: best[i]!.y, near: false, hold: 0 }))
  }
  /** 좁은 목에서: 닿는 칸 가운데 저희끼리도 주인공에게서도 가장 멀리 떨어진 셋. 걷던 쪽에 가까운 차례다 */
  private anywhere(): At[] | null {
    const h = this.run.hero
    const cells = this.cells(h, STEPS).filter((c) => this.fits(c.x, c.y) && gap(c, h) > RISE_RULE.take && gap(c, h) < WITHIN)
    let best: At[] | null = null
    let most = 0
    for (const [i, a] of cells.entries())
      for (const [j, b] of cells.entries()) {
        if (j <= i || gap(a, b) < APART) continue
        for (const c of cells.slice(j + 1)) {
          const apart = Math.min(gap(a, b), gap(b, c), gap(a, c))
          const far = apart + Math.min(gap(a, h), gap(b, h), gap(c, h))
          if (apart < APART || far <= most) continue
          most = far
          best = [a, b, c]
        }
      }
    const turned = (p: At) => {
      const a = Math.atan2(p.y - h.y, p.x - h.x) - this.heading
      return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))
    }
    return best && best.sort((a, b) => turned(a) - turned(b))
  }
  /** 떨군 조각의 자리: 떨어진 그 자리, 못 닿으면 가장 가까운 닿는 칸 */
  private nearest(at: At): At {
    const { hero: h } = this.run
    // survey 는 누구든 그 자리만 본다. 그 자리에 갈 길이 성소뿐이면 성소를 무르고 센다: 주인공이 성소 안에 있어도 놓을 수 있다
    this.way.survey(at as Foe)
    const ok = ({ x, y }: At) => this.way.steps(x, y) > 0 && !this.barred(x, y)
    if (ok(at)) return { x: at.x, y: at.y }
    // 주인공의 칸은 늘 닿는다: 거기까지의 거리 안에서 찾으면 된다
    return this.cells(at, Math.ceil(gap(at, h) / CELL) + 1)
      .filter(ok)
      .reduce((a, b) => (gap(b, at) < gap(a, at) ? b : a), { x: h.x, y: h.y })
  }
  /** 그 자리에서 가로세로 n 칸까지의 칸의 가운데들 */
  private cells(at: At, n: number): At[] {
    const mid = (v: number, k: number) => (Math.floor(v / CELL) + k + 0.5) * CELL
    const line = Array.from({ length: 2 * n + 1 }, (_, i) => i - n)
    return line.flatMap((dy) => line.map((dx) => ({ x: mid(at.x, dx), y: mid(at.y, dy) })))
  }

  /**
   * 솟는 동안 주인공과 조각의 둘레에 든 것들을 바깥으로 고르게 민다: 다 솟는 때에 모두 둘레에 선다. 벽이면 미끄러지고, 못 나간 놈은 둔다.
   * 밀린 놈이 벼르던 것은 끊는다: 두면 5m 밖으로 밀려난 놈의 것이 주인공이 선 땅에 떨어진다
   */
  private shove(dt: number) {
    const { run } = this
    const { clear } = RISE_RULE
    const share = Math.min(1, dt / (upFor(this.spots.length) - this.t + dt))
    const rings: [At, number][] = [[run.hero, clear.hero], ...this.spots.map((s): [At, number] => [s, clear.shard])]
    for (const f of run.foes) {
      if (f.hp <= 0) continue
      for (const [at, r] of rings) {
        const d = gap(f, at)
        if (d >= r) continue
        run.blows?.cut(f)
        f.wind = f.dashT = 0
        const [ux, uy] = d ? [(f.x - at.x) / d, (f.y - at.y) / d] : [1, 0]
        // 벽을 건너뛰지 않게 반 칸씩 끊어 민다
        for (let left = (r - d) * share; left > 0; left -= CELL / 2) run.slide(f, ux * Math.min(left, CELL / 2), uy * Math.min(left, CELL / 2))
      }
    }
  }
}
