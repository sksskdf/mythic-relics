import { RISE_RULE } from '../data/fist'
import type { HordeTable, Wave } from '../data/horde'
import type { Spot } from './bear'
import { CELL } from './map'
import { Rush } from './rush'
import type { Foe, Run } from './run'

/**
 * 떼로 보내기: 부르는 쪽이 꽂은 조각의 수를 알려 주면, 표(data/horde.ts)의 그 줄을 차례로 화면 밖에서 뛰어오게 보낸다.
 * 규칙의 바깥에서 돈다. Rules.sent 를 켠 판에서 규칙이 한 걸음을 간 바로 뒤, 그 걸음의 사건을 거두기 앞에 step 을 부른다.
 * 그림을 모른다: 화면의 넓이는 부르는 쪽이 넘긴다.
 */

/** 살아 있는 것이 이보다 적으면 다음 것이 온다 */
const FEW = 3
/** 화면 끝에서 이만큼 밖에 세운다 (첫 무리와 같다) */
export const EDGE = 24
/** 처음 설 때 몸과 몸의 사이. 빽빽한 떼는 절반이다 */
export const GAP = 24
/** 줄을 맞춰 선 것으로 보이지 않게, 저마다 제자리에서 많게는 몸 사이의 이만큼 흩어 선다. 몸 가운데끼리는 CLOSE 보다 가깝게 서지 않는다 */
export const STRAY = 0.3
export const CLOSE = 5
/** 걸어서 이보다 먼 데에는 세우지 않는다: 10초 안에 곁에 온다 */
const LONGEST = 620
/** 설 자리가 모자라면 이만큼 뒤에 나머지를 보낸다 (초) */
const RETRY = 0.5
/** 안 보이는 데서 LAG 초 동안 GAIN 만큼 다가오지 못하면 화면 밖에 다시 세운다: 앞으로 달려가는 주인공은 뛰어오는 것만큼 빨라, 뒤에 처진 것은 영영 못 온다 */
const LAG = 1.5
const GAIN = 30
/** 다시 세울 때 지금보다 이만큼까지는 멀어도 된다: 같이 달려가는 것보다 앞에서 마주 오는 것이 빨리 닿는다 */
const MORE = EDGE + GAP * 2
/** 주인공이 갈 수 없는 땅에 선 것이 다가드는 빠르기와, 다가드는 데까지의 거리 */
const FETCH = 60
const TOUCH = 24

export class Horde {
  /** 꽂은 조각의 수와, 그 수가 된 뒤 쓰러뜨린 수 */
  stage = 0
  felled = 0
  /** 보낸 것 가운데 살아 있는 것 */
  foes: Foe[] = []
  private readonly rush = new Rush(true)
  /** 안 보이는 것마다, 견줄 때의 거리와 그 뒤 흐른 시간 */
  private readonly lags = new Map<Foe, { far: number; t: number }>()
  /** 이 줄에서 다음에 보낼 것, 한도나 자리에 걸려 아직 못 보낸 것(from 은 이미 보낸 수, side 는 뭉쳐 오는 쪽), 그것을 다시 보낼 때까지 */
  private next = 0
  private rest: (Wave & { from: number; side?: number }) | null = null
  private wait = 0
  /** 이 수가 된 뒤와 마지막으로 보낸 뒤 흐른 시간 (초) */
  private t = 0
  private since = 0
  /** 이 걸음에 잰 둘레의 길. 한 번 재서 함께 쓴다 */
  private far: ReturnType<Horde['walks']> | null = null

  constructor(
    private readonly run: Run,
    private readonly table: HordeTable,
    private readonly rand: () => number = Math.random,
  ) {}

  /** 꽂은 조각의 수가 바뀌었다. 살아 있는 것은 그대로 남아 이어 싸우고, 새 줄의 테두리에 든다 */
  to(stage: number) {
    this.stage = stage
    this.felled = this.next = this.wait = this.t = this.since = 0
    this.rest = null
  }

  /** 테두리가 다 찼나. 시간으로 끝나는 줄은 그 시간이 지났나. 줄이 없으면 찰 것이 없다 */
  get full() {
    const s = this.table.stages[this.stage]
    return !!s && ('need' in s ? this.felled >= s.need : this.t >= s.last)
  }

  /** 시간으로 끝나는 줄에 남은 초. 수를 채워 끝나는 줄이면 null */
  get left(): number | null {
    const s = this.table.stages[this.stage]
    return s && 'last' in s ? Math.max(0, s.last - this.t) : null
  }
  /** 시간으로 끝나는 줄의 시계만 처음으로 되돌린다. to 를 다시 부르면 첫 떼가 또 온다 */
  anew() {
    this.t = 0
  }

  /** half 는 화면에 보이는 넓이의 반 (규칙의 길이). hold 는 고르는 동안: 둘레(5.2m) 안의 놈을 끌지 않는다. 밖의 놈은 제 빠르기로 와서 거기 선다 */
  step(dt: number, half: Spot, hold = false) {
    const { run } = this
    this.far = null
    for (const e of run.events) if (e.type === 'kill' && this.foes.some((f) => f.id === e.id)) this.felled++
    this.foes = this.foes.filter((f) => f.hp > 0 && run.foes.includes(f))
    if (run.down > 0) return
    const seen = (f: Spot) => Math.abs(f.x - run.hero.x) < half.x + EDGE && Math.abs(f.y - run.hero.y) < half.y + EDGE
    this.rush.step(run, this.foes, dt, (i) => this.spots(1, GAP, this.table.sides, half).list[0] ?? this.foes[i]!, seen, hold)
    for (const f of this.foes) {
      this.chase(f, dt, half)
      this.fetch(f, dt, hold)
    }
    for (const f of this.lags.keys()) if (!this.foes.includes(f)) this.lags.delete(f)
    this.t += dt
    this.since += dt
    this.wait -= dt
    if (this.full) return
    this.plan()
    this.send(half)
  }

  /**
   * 처진 것은 걷는 앞의 화면 밖에 다시 세운다. 보이는 것은 옮기지 않는다.
   * 옆으로는 몸이 걸치는 데까지만 보이는 것으로 친다: 화면 끝 바로 밖에서 같은 거리로 따라오는 것도 처진 것이다. 아래로는 키 큰 것의 머리가 보여 넉넉히 둔다
   */
  private chase(f: Foe, dt: number, half: Spot) {
    const { hero, move } = this.run
    const gap = (s: Spot) => Math.hypot(s.x - hero.x, s.y - hero.y)
    const far = gap(f)
    const seen = Math.abs(f.x - hero.x) < half.x + f.r && Math.abs(f.y - hero.y) < half.y + EDGE
    const lag = this.lags.get(f)
    if (seen || f.stone > 0 || f.air) return void this.lags.delete(f)
    if (!lag || far < lag.far - GAIN) return void this.lags.set(f, { far, t: 0 })
    if ((lag.t += dt) < LAG) return
    this.lags.delete(f)
    // 앞에 가까운 자리가 없으면 다른 쪽에서 찾고, 옮겨서 더 멀어질 뿐이면 그대로 둔다
    const near = (s: Spot) => gap(s) < far + MORE
    const ahead = hero.moving ? this.spots(1, GAP, 1, half, Math.atan2(move.y, move.x) - Math.PI / 4).list : []
    const spot = ahead.find(near) ?? this.spots(4, GAP, 4, half).list.find(near)
    if (!spot) return
    Object.assign(f, spot)
    this.rush.forget(f)
  }
  /** 주인공이 갈 수 없는 땅(blows.ts 의 barred)에서는 멀찍이 서지 않고 다가든다: 쏘는 놈이 거기 물러서 있으면 끝까지 못 잡는다 */
  private fetch(f: Foe, dt: number, hold = false) {
    const { run } = this
    const { hero, blows } = run
    const [dx, dy] = [hero.x - f.x, hero.y - f.y]
    const d = Math.hypot(dx, dy)
    if (!blows?.barred(f.x, f.y) || d < (hold ? RISE_RULE.clear.hero : TOUCH) || f.stone > 0 || f.air || f.dashT > 0 || blows.aimed(f)) return
    run.slide(f, (dx / d) * FETCH * dt, (dy / d) * FETCH * dt)
  }

  /** 무엇을 보낼 차례인가 */
  private plan() {
    const s = this.table.stages[this.stage]
    if (!s) return
    const alive = this.foes.length
    if ('wave' in s) {
      // 한도에 걸려 못 보낸 나머지는 다음 떼가 올 때 버린다: 쌓이면 끝이 없다
      if (this.next && this.since < s.every && (alive >= FEW || this.rest)) return
      this.queue(s.wave)
    } else if (this.rest || alive >= FEW) return
    else if (this.next < s.waves.length) this.queue(s.waves[this.next]!)
    // 다 보냈는데 덜 찼다: 끝의 한둘을 찾아다니게 하지 않는다
    else if (!alive) this.queue({ kinds: ['grunt'], n: s.need - this.felled })
  }
  private queue(wave: Wave) {
    this.rest = { ...wave, from: 0 }
    this.next++
    this.since = this.wait = 0
  }

  private send(half: Spot) {
    const { run, rest, table } = this
    if (!rest || this.wait > 0) return
    const n = Math.min(rest.n - rest.from, table.most - this.foes.length)
    if (n <= 0) return
    const spots = this.spots(n, rest.dense ? GAP / 2 : GAP, rest.east ? 1 : table.sides, half, rest.side ?? (rest.east ? -Math.PI / 4 : undefined))
    // 나눠 오는 나머지도 같은 쪽에서 온다
    rest.side = spots.side
    for (const { x, y } of spots.list) {
      const f = run.addFoe(rest.kinds[rest.from++ % rest.kinds.length]!, x, y, Math.max(1, run.region), run.progress(run.hero.x), 0)
      f.aggro = true
      this.foes.push(f)
    }
    this.wait = RETRY
    if (rest.from >= rest.n) this.rest = null
  }

  /**
   * 화면 밖에서 주인공에게 걸어올 수 있는 자리 n 곳. 자리가 없으면 그보다 적다. 가까운 데부터 채운다.
   * sides 가 4면 둘레를 넷으로 갈라 고루 세우고(숲길이라 막힌 쪽은 남은 쪽이 나눠 맡는다), 1이면 side 에서 90도 안에 뭉쳐 세운다. side 를 안 넣었거나 그쪽이 비었으면 다 설 수 있는 쪽으로 고른다
   */
  spots(n: number, gap: number, sides: 1 | 4, half: Spot, side?: number): { list: Spot[]; side?: number } {
    const { hero } = this.run
    const far = (this.far ??= this.walks())
    // 화면 밖이고 걸어올 수 있나. 걸어올 길이가 멀면 무한대다
    const reach = (x: number, y: number) => {
      if (Math.abs(x - hero.x) < half.x + EDGE && Math.abs(y - hero.y) < half.y + EDGE) return Infinity
      const d = far(x, y)
      return d < LONGEST ? d : Infinity
    }
    const [ox, oy] = [this.rand() * gap, this.rand() * gap]
    const turn = this.rand() * Math.PI * 2
    // 제자리의 줄이 화면 끝과 나란하면 맨 앞이 한 줄로 보인다: 15도에서 75도 사이로 비스듬히 돌린다
    const tilt = n > 1 ? Math.PI / 12 + (this.rand() * Math.PI) / 3 : 0
    const [c, s] = [Math.cos(tilt), Math.sin(tilt)]
    const found: (Spot & { a: number; d: number })[] = []
    const k = Math.ceil(LONGEST / gap)
    for (let i = -k; i < k; i++)
      for (let j = -k; j < k; j++) {
        const [u, v] = [i * gap + ox, j * gap + oy]
        const [dx, dy] = [u * c - v * s, u * s + v * c]
        const [x, y] = [hero.x + dx, hero.y + dy]
        const d = reach(x, y)
        if (d < Infinity) found.push({ x, y, d, a: Math.atan2(dy, dx) })
      }
    found.sort((a, b) => a.d - b.d)
    const within = (a: number, from: number) => (a - from + Math.PI * 6) % (Math.PI * 2) < Math.PI / 2
    const from = (a: number) => found.filter((s) => within(s.a, a))
    let parts: (typeof found)[]
    if (sides === 4) parts = [0, 1, 2, 3].map((q) => from(turn + (q * Math.PI) / 2))
    else {
      let best = side === undefined ? [] : from(side)
      // 아무 쪽에서나 둘러보다가 다 설 수 있는 쪽이 나오면 거기서 온다. 없으면 가장 많이 설 수 있는 쪽이다
      const want = best.length ? 1 : n
      for (let q = 0; q < 16 && best.length < want; q++) {
        const a = (turn + q * 2.4) % (Math.PI * 2)
        const list = from(a)
        if (list.length > best.length) [best, side] = [list, a]
      }
      parts = [best]
    }
    const list: Spot[] = []
    const free = (s: Spot) => [...this.foes, ...list].every((o) => Math.hypot(o.x - s.x, o.y - s.y) >= CLOSE)
    // 혼자 서는 것은 흩을 까닭이 없다
    const stray = (s: Spot): Spot => {
      for (let k = 0; k < 6 && n > 1; k++) {
        const [a, r] = [this.rand() * Math.PI * 2, (0.6 + 0.4 * this.rand()) * STRAY * gap]
        const to = { x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r }
        if (reach(to.x, to.y) < Infinity && free(to) && (sides === 4 || within(Math.atan2(to.y - hero.y, to.x - hero.x), side!))) return to
      }
      return { x: s.x, y: s.y }
    }
    for (let r = 0; list.length < n && parts.some((s) => r < s.length); r++) for (const s of parts) if (s[r] && list.length < n && free(s[r]!)) list.push(stray(s[r]!))
    return { list, side }
  }

  /** 주인공에게서 번져 나가며 잰 걸음의 길이 (가로와 세로로만 센다). 막힌 데와 성소의 둘레(적이 못 들어간다)는 돌아간다. 주인공이 성소 안에 있으면 성소는 막지 않는다 */
  private walks(): (x: number, y: number) => number {
    const { run } = this
    const { hero } = run
    const guard = !run.first && !run.safeAt(hero.x, hero.y)
    const w = Math.ceil(LONGEST / CELL)
    const size = w * 2 + 1
    const [cx, cy] = [Math.floor(hero.x / CELL), Math.floor(hero.y / CELL)]
    const far = new Float32Array(size * size).fill(Infinity)
    const shut = (x: number, y: number) => run.blocked(x, y) || (guard && run.safeAt(x, y))
    const middle = w * size + w
    far[middle] = 0
    const queue = [middle]
    for (let q = 0; q < queue.length; q++) {
      const at = queue[q]!
      const [i, j] = [at % size, Math.floor(at / size)]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [ni, nj] = [i + dx, j + dy]
        if (ni < 0 || nj < 0 || ni >= size || nj >= size) continue
        const to = nj * size + ni
        if (far[to] !== Infinity) continue
        if (shut((cx + ni - w + 0.5) * CELL, (cy + nj - w + 0.5) * CELL)) continue
        far[to] = far[at]! + CELL
        queue.push(to)
      }
    }
    return (x, y) => {
      const [i, j] = [Math.floor(x / CELL) - cx + w, Math.floor(y / CELL) - cy + w]
      return i < 0 || j < 0 || i >= size || j >= size || shut(x, y) ? Infinity : far[j * size + i]!
    }
  }
}
