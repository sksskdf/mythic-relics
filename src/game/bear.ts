/**
 * 밤숲 데모의 첫 싸움에 나오는 곰: 언제 다가오고, 밀고, 겨누고, 내리치고, 쉬는지를 센다.
 * 자리와 시간만 안다. 때리고 맞는 셈, 체력, 떨어뜨리는 것은 규칙(run.ts)이 한다. 자리는 규칙의 길이이고, 여기 적는 숫자는 읽기 쉽게 미터다.
 */

/** 규칙의 길이로 1미터 (look3d/land.ts 의 METER 와 같은 비율) */
export const M = 1 / 0.052
/** 주인공의 몸의 반지름 (규칙의 길이). run.ts 의 HERO_R 과 같다: run.ts 가 이 파일을 부르므로 거꾸로 받지 않고, 같은지는 시험이 본다 */
export const HERO_BODY = 5

/** growl 으르렁대며 천천히, come 제 빠르기로 다가옴, shove 밀기, aim 치켜들고 겨누기, strike 내리치기, stuck 앞발이 박힘, rest 빼고 숨 고르기 */
export type BearPhase = 'growl' | 'come' | 'shove' | 'aim' | 'strike' | 'stuck' | 'rest'
/** 머무는 시간 (초). come 은 닿을 때까지다 */
export const BEAR_TIME = { growl: 2.5, shove: 1, aim: 2, strike: 0.25, stuck: 1.5, rest: 1 }
/** 겨누기 시작해서 앞발이 땅에 닿을 때까지 (초) */
export const BEAR_FUSE = BEAR_TIME.aim + BEAR_TIME.strike
/** 내리치는 원의 반지름 (미터) */
export const BEAR_ZONE = 2
/** 몸 끝에서 이만큼 안이면 맨주먹이 닿는다 (미터) */
export const FIST = 0.6

/** 몸: 앞뒤 동그라미 둘. 가운데에서 앞으로 at, 반지름 r. 일어서면 앞 동그라미가 up 으로 물러난다 (미터) */
const FRONT = { at: 1.7, up: -0.7, r: 1.2 }
const BACK = { at: -1.2, r: 1.3 }
/** 내리친 앞발이 닿는 거리와, 거기에 맞추려고 몸이 물러나거나 나가는 한도 (미터) */
const PAWS = 2.5
const LUNGE = { back: 0.8, out: 1.5 }
/** 가운데에서 이 안에 들어야 겨눈다 (미터) */
const RANGE = 4
/** 빠르기 (초속 미터): 처음의 걸음, 가까울 때, 멀 때, 앞질러 막을 때, 밀 때 */
const PACE = { growl: 0.45, near: 2, far: 7, cut: 7, shove: 1.6 }
/** 처음에 주인공이 이만큼 움직이면 제 빠르기로 온다 (미터) */
const FIRST_STEPS = 1
/** 부딪힌 주인공이 밀려나는 빠르기의 한도 (초속 미터): 내달려 온 곰에 부딪혀도 튕겨 날아가지 않는다 */
const SHOVED = 9
/** 겹친 곰이 물러서는 빠르기의 한도 (초속 미터): 한 장 만에 옆으로 튀지 않는다. 더 느리면 등이 막힌 주인공과 몸이 겹쳐 보인다 */
const BACKS = 12
/** 이만큼 쫓았으면 밀지 못했어도 겨눈다 (초) */
const PATIENCE = 4
/** 도는 빠르기 (1초에 라디안) */
const TURN = 2.6

export interface Spot {
  x: number
  y: number
}
/** 곰이 세상에 묻고 시키는 것 */
export interface Ground {
  hero: Spot
  /** 막힌 자리인가 */
  blocked(x: number, y: number): boolean
  /** 막힌 데를 피해 옮긴다 */
  slide(who: Spot, dx: number, dy: number): void
}
/** 이번 걸음에 새로 든 상태. aim 은 예고의 원이 놓인 자리를 함께 준다 */
export type BearCue = { type: Exclude<BearPhase, 'aim'> } | { type: 'aim'; x: number; y: number }

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** 두 자리 사이를 곧게 걸을 수 있나 */
export function clear(g: Pick<Ground, 'blocked'>, a: Spot, b: Spot) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (0.2 * M))
  for (let i = 1; i <= n; i++) if (g.blocked(lerp(a.x, b.x, i / n), lerp(a.y, b.y, i / n))) return false
  return true
}
/** 나무를 돌아 from 에서 to 까지 가는 길: CELL 미터 칸을 번져 나가며 찾는다. 길이 없으면 빈 목록 */
const CELL = 0.4
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const
export function way(g: Pick<Ground, 'blocked'>, from: Spot, to: Spot): Spot[] {
  const c = CELL * M
  // 둘을 감싸는 네모에 사방 8미터를 더한 안에서만 찾는다
  const [x0, y0] = [Math.min(from.x, to.x) - 8 * M, Math.min(from.y, to.y) - 8 * M]
  const w = Math.ceil((Math.abs(from.x - to.x) + 16 * M) / c)
  const h = Math.ceil((Math.abs(from.y - to.y) + 16 * M) / c)
  const goal = Math.round((to.x - x0) / c) + Math.round((to.y - y0) / c) * w
  // 가려는 칸은 칸의 가운데가 아니라 그 자리다: 가운데가 나무 속이면 길이 없다고 답한다
  const spot = (i: number) => (i === goal ? { x: to.x, y: to.y } : { x: x0 + (i % w) * c, y: y0 + Math.floor(i / w) * c })
  // 0 아직 안 봄, 1 막힘, 2 열림
  const seen = new Uint8Array(w * h)
  const open = (i: number) => (seen[i] ||= g.blocked(spot(i).x, spot(i).y) ? 1 : 2) === 2
  const back = new Int32Array(w * h).fill(-1)
  // 주인공 쪽에서 번져 와서, 곰의 곁에 닿으면 거꾸로 밟아 간다
  back[goal] = goal
  const queue = [goal]
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!
    const p = spot(i)
    if (Math.hypot(p.x - from.x, p.y - from.y) < 1.5 * c && clear(g, from, p)) {
      const path = [p]
      for (let k = i; back[k] !== k; k = back[k]!) path.push(spot(back[k]!))
      return path
    }
    const [cx, cy] = [i % w, Math.floor(i / w)]
    for (const [dx, dy] of AROUND) {
      const [nx, ny] = [cx + dx, cy + dy]
      const n = nx + ny * w
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || back[n] !== -1 || !open(n)) continue
      // 모서리를 스쳐 지나지 않는다
      if (dx && dy && !(open(cx + dx + cy * w) && open(cx + (cy + dy) * w))) continue
      if (!clear(g, spot(n), p)) continue
      back[n] = i
      queue.push(n)
    }
  }
  return []
}

export class BearMind {
  phase: BearPhase = 'growl'
  /** 이 상태에 든 뒤 흐른 시간 (초) */
  since = 0
  /** 걸어온 거리 (미터). 그리는 쪽이 발을 맞춘다 */
  walked = 0
  /** 지금 걷는 빠르기 (초속 미터) */
  pace = 0
  /** 겨눈 원의 가운데. 겨누기 시작할 때 박히고 움직이지 않는다 */
  zone: Spot = { x: 0, y: 0 }
  private readonly from: Spot
  private last: Spot
  /** 주인공의 걸음 (초속 미터, 부드럽게 고른 것) */
  private readonly flow: Spot = { x: 0, y: 0 }
  /** 한 번은 밀고 나서 겨눈다 */
  private shoved = false
  private lunge = 0
  /** 달아나는 앞을 막아섰다: 돌아서서 다가간다. 다시 앞질리면 풀린다 */
  private planted = false
  /** 앞지르며 도는 쪽 (-1 · 1, 쫓지 않으면 0) */
  private side = 0
  /** 달아나는 등 뒤에 있다: 여기서 밀면 달아나는 것을 거드는 꼴이라 밀지 않는다 */
  private behind = false
  /** 걸으려 해도 나아가지 못한 시간 (초) */
  private jam = 0
  /** 나무에 걸려 길을 찾아 도는 중이면 들를 곳들과, 찾은 지 흐른 시간 */
  private detour: { path: Spot[]; t: number } | null = null

  /** body 를 옮기고 돌린다. face 는 보는 쪽 (라디안, x축에서) */
  constructor(
    readonly body: Spot & { face: number },
    hero: Spot,
  ) {
    this.from = { x: hero.x, y: hero.y }
    this.last = this.from
  }

  /** 앞발을 치켜든 정도 (0~1) */
  private get raised() {
    if (this.phase === 'aim') return clamp(this.since / 0.6, 0, 1)
    return this.phase === 'strike' ? 1 - clamp(this.since / BEAR_TIME.strike, 0, 1) : 0
  }
  private circles() {
    const { x, y, face } = this.body
    const [ux, uy] = [Math.cos(face) * M, Math.sin(face) * M]
    const front = FRONT.at + (FRONT.up - FRONT.at) * this.raised
    return [
      { x: x + ux * front, y: y + uy * front, r: FRONT.r * M },
      { x: x + ux * BACK.at, y: y + uy * BACK.at, r: BACK.r * M },
    ] as const
  }
  /** 주인공을 밀어낼 동그라미들. 겨누며 일어서는 동안 앞뒤가 함께 닿으면 등뼈에서 가장 가까운 자리의 하나로 민다: 일어서며 물러나는 앞몸과 뒷몸이 서로 반대로 밀면 허리에 낀 채 파묻힌다 */
  private against(p: Spot): readonly (Spot & { r: number })[] {
    const both = this.circles()
    const [a, b] = both
    if (this.phase !== 'aim' || both.some((c) => Math.hypot(p.x - c.x, p.y - c.y) >= c.r + HERO_BODY)) return both
    const [dx, dy] = [a.x - b.x, a.y - b.y]
    const k = clamp(((p.x - b.x) * dx + (p.y - b.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    return [{ x: lerp(b.x, a.x, k), y: lerp(b.y, a.y, k), r: lerp(b.r, a.r, k) }]
  }
  /** 몸에서 그 자리에 가장 가까운 곳과 거기까지의 거리 (규칙의 길이). 주먹이 향하는 곳이다. 몸 안이면 거리가 0보다 작다 */
  nearest(p: Spot): Spot & { gap: number } {
    const [a, b] = this.circles().map((c) => {
      const d = Math.hypot(p.x - c.x, p.y - c.y)
      const k = Math.min(c.r, d) / (d || 1)
      return { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k, gap: d - c.r }
    })
    return a!.gap < b!.gap ? a! : b!
  }

  /** dt 초 나아간다. 주인공이 걸은 다음에 부른다 */
  step(dt: number, g: Ground): BearCue[] {
    const cues: BearCue[] = []
    const enter = (phase: BearPhase) => {
      this.phase = phase
      this.since = 0
      if (phase === 'aim') cues.push({ type: 'aim', ...(this.zone = { x: hero.x, y: hero.y }) })
      else cues.push({ type: phase })
    }
    const { hero } = g
    const { body, flow } = this
    this.since += dt
    const k = 1 - Math.exp(-dt * 6)
    flow.x += ((hero.x - this.last.x) / dt / M - flow.x) * k
    flow.y += ((hero.y - this.last.y) / dt / M - flow.y) * k
    this.last = { x: hero.x, y: hero.y }
    const far = Math.hypot(hero.x - body.x, hero.y - body.y) / M
    const was = { x: body.x, y: body.y }
    const { phase, since } = this

    if (phase === 'growl') {
      this.walk(g, hero, PACE.growl, dt)
      if (since >= BEAR_TIME.growl || Math.hypot(hero.x - this.from.x, hero.y - this.from.y) >= FIRST_STEPS * M) enter('come')
    } else if (phase === 'come') {
      this.chase(g, far, dt)
      // 아래에 있으면 먼저 옆으로 돌아 나온다. 자리가 좁아 못 나오면 그대로 한다
      if (this.under(hero) && since < 2.5) return this.settle(was, dt, g, cues)
      // 곰이 앞설 때마다 되돌아 달아나면 끝없이 맴돈다: 오래 쫓았으면 등 뒤에서라도 겨눈다
      if (since > PATIENCE && far < RANGE && this.off(hero) < 1) enter('aim')
      else if (this.behind) return this.settle(was, dt, g, cues)
      else if (this.touching(hero)) enter('shove')
      else if (this.shoved && far < RANGE && this.off(hero) < 0.6 && since > 0.5) enter('aim')
    } else if (phase === 'shove') {
      // 머리로 밀고 나간다. 비켜서면 헛밀고 만다
      this.shoved = true
      this.turn(hero, dt * 0.4)
      this.ahead(g, PACE.shove, dt)
      // 주인공을 가린 채로는 일어서지 않는다: 옆으로 돌아 나온 뒤에 겨눈다
      if (since >= BEAR_TIME.shove) enter(far < RANGE && !this.under(hero) ? 'aim' : 'come')
    } else if (phase === 'aim') {
      this.turn(this.zone, dt)
      if (since >= BEAR_TIME.aim) {
        this.lunge = clamp(Math.hypot(this.zone.x - body.x, this.zone.y - body.y) / M - PAWS, -LUNGE.back, LUNGE.out)
        enter('strike')
      }
    } else if (phase === 'strike') {
      this.ahead(g, this.lunge / BEAR_TIME.strike, dt)
      if (since >= BEAR_TIME.strike) enter('stuck')
    } else if (phase === 'stuck') {
      if (since >= BEAR_TIME.stuck) enter('rest')
      // 이미 멀리 달아났으면 숨을 고르지 않고 쫓는다
    } else if (since >= BEAR_TIME.rest || far > 7) enter('come')

    return this.settle(was, dt, g, cues)
  }
  /** 겹친 몸을 풀고, 걸은 만큼을 적는다 */
  private settle(was: Spot, dt: number, g: Ground, cues: BearCue[]) {
    const { body, phase } = this
    this.press(g, dt)
    const moved = Math.hypot(body.x - was.x, body.y - was.y) / M
    // 내리치며 쏠린 것은 걸음이 아니다
    if (phase === 'growl' || phase === 'come' || phase === 'shove') this.walked += moved
    this.pace += (moved / dt - this.pace) * (1 - Math.exp(-dt * 10))
    return cues
  }

  /** 화면에서 주인공의 바로 아래에 서 있나 */
  private under(hero: Spot) {
    return this.body.y - hero.y > 1.2 * M && Math.abs(this.body.x - hero.x) < 2.6 * M
  }
  /** 그쪽을 보려면 돌아야 하는 각 */
  private off(p: Spot) {
    return Math.abs(wrap(Math.atan2(p.y - this.body.y, p.x - this.body.x) - this.body.face))
  }
  /** 머리가 주인공에게 닿았나 */
  private touching(hero: Spot) {
    const [head] = this.circles()
    return Math.hypot(hero.x - head.x, hero.y - head.y) < head.r + HERO_BODY + 0.08 * M && this.off(hero) < 0.7
  }
  private turn(to: Spot, dt: number) {
    const { body } = this
    body.face = wrap(body.face + clamp(wrap(Math.atan2(to.y - body.y, to.x - body.x) - body.face), -TURN * dt, TURN * dt))
  }

  /** 다가간다. 주인공이 등을 돌려 달아나면 옆으로 앞질러 길을 막고, 그 앞에서 되민다 */
  private chase(g: Ground, far: number, dt: number) {
    const { hero } = g
    const { body, flow } = this
    if (this.jam > 0.25 && !this.detour) this.detour = { path: [], t: 9 }
    if (this.detour) {
      if (clear(g, body, hero)) {
        this.detour = null
        this.jam = 0
      } else {
        this.detour.t += dt
        if (this.detour.t > 0.5) this.detour = { path: way(g, body, hero), t: 0 }
        // 곧게 갈 수 있는 가장 먼 데로 간다
        const { path } = this.detour
        let i = Math.max(0, path.length - 1)
        while (i > 0 && !clear(g, body, path[i]!)) i--
        // 이미 그 자리에 서 있으면 몇 센티미터 어긋나 막혀 보여도 다음으로 간다
        if (path[i] && Math.hypot(path[i]!.x - body.x, path[i]!.y - body.y) < 0.12 * M) i++
        const to = path[i] ?? hero
        this.behind = true
        return this.walk(g, to, PACE.far, dt)
      }
    }
    const run = Math.hypot(flow.x, flow.y)
    const [ux, uy] = run > 0.1 ? [flow.x / run, flow.y / run] : [0, 0]
    const [dx, dy] = [body.x - hero.x, body.y - hero.y]
    // 달아나는 쪽으로 곰이 앞서 있는 거리 (미터)
    const lead = (dx * ux + dy * uy) / M
    const fleeing = run > 1.4 && far < 16
    this.behind = fleeing && lead < 0.3
    this.planted = fleeing && lead > (this.planted ? 0.3 : 3.4)
    if (!fleeing || this.planted) this.side = 0
    else {
      // 옆으로 나란히 달리다가, 앞서는 만큼 길 가운데로 들어와 막는다. 도는 쪽은 쫓기 시작할 때 넓은 쪽으로 정하고 바꾸지 않는다
      if (!this.side) {
        const room = (s: number) => [0.8, 1.4, 2, 2.6].filter((w) => !g.blocked(hero.x - uy * s * w * M, hero.y + ux * s * w * M)).length
        const now = Math.sign(dy * ux - dx * uy) || -1
        this.side = room(-now) > room(now) ? -now : now
      }
      const wide = this.side * 2.2 * clamp((2.8 - lead) / 1.4, 0, 1)
      return this.walk(g, { x: hero.x + (ux * 5 - uy * wide) * M, y: hero.y + (uy * 5 + ux * wide) * M }, PACE.cut, dt)
    }
    // 곰이 주인공보다 화면 아래에 서면 몸이 주인공을 가린다: 옆으로 돌아 올라와 붙는다
    const to = this.under(hero) ? { x: hero.x + (Math.sign(dx) || 1) * 3.6 * M, y: hero.y - 0.4 * M } : hero
    this.walk(g, to, PACE.near + (PACE.far - PACE.near) * clamp((far - 4) / 4, 0, 1), dt)
  }
  /** 그쪽으로 돌면서 걷는다. 등진 쪽으로는 느리다 */
  private walk(g: Ground, to: Spot, pace: number, dt: number) {
    const { body } = this
    this.turn(to, dt)
    const [dx, dy] = [to.x - body.x, to.y - body.y]
    const d = Math.hypot(dx, dy)
    if (d < 0.05 * M) return
    const v = (pace * (0.35 + 0.65 * Math.max(0, Math.cos(this.off(to)))) * dt * M) / d
    const was = { x: body.x, y: body.y }
    g.slide(body, dx * v, dy * v)
    const went = Math.hypot(body.x - was.x, body.y - was.y) / (v * d)
    this.jam = went < 0.4 ? this.jam + dt : Math.max(0, this.jam - dt)
  }
  private ahead(g: Ground, pace: number, dt: number) {
    const { body } = this
    g.slide(body, Math.cos(body.face) * pace * dt * M, Math.sin(body.face) * pace * dt * M)
  }

  /** 밀어낼 쪽. 등뼈 바로 위에 놓이면 쪽이 없거나 나무 쪽이라 낀 채로 남는다: 그때는 비어 있는 옆이다 */
  private aside(g: Ground, dx: number, dy: number, d: number): [number, number] {
    const { face } = this.body
    const [nx, ny] = d > 0.05 * M ? [dx / d, dy / d] : [-Math.sin(face), Math.cos(face)]
    if (this.phase !== 'aim' || d > 0.3 * M || !g.blocked(g.hero.x + nx * 0.15 * M, g.hero.y + ny * 0.15 * M)) return [nx, ny]
    return [-nx, -ny]
  }
  /** 몸이 겹치면 주인공이 밀려난다. 한 번에 너무 멀리 밀거나 등 뒤가 막혔으면 곰이 물러선다 */
  private press(g: Ground, dt: number) {
    const { hero } = g
    const left = new Map([[hero, SHOVED * M * dt], [this.body, BACKS * M * dt]] as [Spot, number][])
    for (const who of [hero, hero, this.body, hero, this.body])
      for (const c of this.against(hero)) {
        const [dx, dy] = [hero.x - c.x, hero.y - c.y]
        const d = Math.hypot(dx, dy) || 0.01
        const over = c.r + HERO_BODY - d
        if (over <= 0) continue
        const k = Math.min(over, left.get(who)!)
        left.set(who, left.get(who)! - k)
        const way = who === hero ? k : -k
        const [nx, ny] = this.aside(g, dx, dy, d)
        g.slide(who, nx * way, ny * way)
      }
  }
}
