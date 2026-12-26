import { CELL, isWalk, REGION_W, regionX0, type WorldMap } from '../game/map'

/** 걸어갈 수 있는 길에서 화살표가 가리킬 쪽을 찾는다 (guide.ts). 규칙에서 주인공은 점이고 땅은 칸이라, 가장 짧은 길은 벽의 튀어나온 모퉁이에서만 꺾인다 */

type Spot = { x: number; y: number }
const gap = (a: Spot, b: Spot) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)

/** 둘레의 여덟 쪽으로 이만큼 가 본 셈 친다 (규칙의 길이) */
const LOOK = CELL * 1.5
const AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([i, j]) => ({ x: (i! / Math.hypot(i!, j!)) * LOOK, y: (j! / Math.hypot(i!, j!)) * LOOK }))
/** 벽에 막혀 못 간 만큼은 길이 이 몫만큼 늘어난 것으로 친다: 벽에서 떨어져 걷게 한다 */
const SHY = 0.4
/** 꺾을 자리 쪽에서 이만큼 넘게는 벗어나지 않는다 (라디안, 60도). 두 길의 길이가 비슷한 데서는 둘레의 합이 서로 지워져 엉뚱한 쪽이 되기도 한다. 부리와 나란히 끈 엄지가 20도 가까이 더 비뚤어져도(땅의 세로가 눌려 보이고, 화면의 가운데가 발보다 위다) 90도 안이라, 벽에 미끄러지면서도 가까워진다 */
const STRAY = Math.PI / 3
/** 돌아가는 길이 곧은 거리보다 이만큼도 길지 않으면 곧 트인다 (규칙의 길이) */
const SOON = 4
/** 꺾을 자리는 모퉁이에서 가로세로로 이만큼씩 떨어져 있다 (규칙의 길이). 벽에 걸리는 걸음은 조금도 나아가지 않으므로, 모퉁이에 딱 붙이면 그 한 걸음 앞에서 맴돌기도 한다 */
const CLEAR = 2.4

export class Trail {
  /** 꺾을 자리: 튀어나온 모퉁이마다 그 앞의 하나 */
  private readonly turns: Spot[] = []
  /** 꺾을 자리끼리의 거리. 사이가 막혔으면 Infinity */
  private readonly span: Float64Array
  /** 꺾을 자리마다 갈 곳까지 남은 길 */
  private readonly rest: Float64Array
  /** 그것을 셈할 때의 갈 곳 */
  private goal?: Spot
  /** 앞서 고른 자리. 대개 이번에도 그것이라, 먼저 보면 나머지는 거의 보지 않고 지나간다 */
  private last = 0

  constructor(
    private readonly map: WorldMap,
    region: number,
  ) {
    const { turns } = this
    const free = (i: number, j: number) => isWalk(map, (i + 0.5) * CELL, (j + 0.5) * CELL)
    // 지역의 끝이 칸의 가운데에 걸리기도 한다
    const end = Math.ceil((regionX0(region) + REGION_W) / CELL)
    for (let i = Math.floor(regionX0(region) / CELL); i < end; i++)
      for (let j = 0; j < map.h / CELL; j++)
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            if (free(i, j) && free(i + a, j) && free(i, j + b) && !free(i + a, j + b)) turns.push({ x: (i + 0.5 + a / 2) * CELL - a * CLEAR, y: (j + 0.5 + b / 2) * CELL - b * CLEAR })
    const n = turns.length
    this.span = new Float64Array(n * n).fill(Infinity)
    this.rest = new Float64Array(n)
    for (let i = 0; i < n; i++)
      for (let k = 0; k < i; k++) if (this.open(turns[i]!, turns[k]!) === 1) this.span[i * n + k] = this.span[k * n + i] = gap(turns[i]!, turns[k]!)
  }

  /** from 에서 to 로 걸어가려면 어느 쪽을 보고 걸어야 하나 (라디안). 곧게 갈 수 있거나 길이 없으면 없다 */
  way(from: Spot, goal: Spot): number | undefined {
    const to = this.beside(goal)
    if (this.open(from, to) === 1) return
    if (this.goal?.x !== to.x || this.goal.y !== to.y) this.measure(to)
    const all = this.left(from)
    if (all === Infinity) return
    const turn = this.turns[this.last]!
    // 꺾을 자리만 보면 모퉁이 곁을 지날 때 홱 돈다: 둘레의 여덟 쪽을, 거기까지 갔을 때 줄어드는 길만큼 더한다
    let [x, y] = [0, 0]
    for (const a of AROUND) {
      // 막힌 데의 바로 앞까지만 간다: 벽의 끝은 벽에 든다. 벽에 꼭 붙어 섰으면 그 앞도 벽이라 길이 없는데, 제자리로 되돌아와 가는 것보다 멀 수는 없다
      const k = this.open(from, { x: from.x + a.x, y: from.y + a.y }) * (1 - 1e-6)
      const gain = Math.max(all - this.left({ x: from.x + a.x * k, y: from.y + a.y * k }), -LOOK * k) - SHY * LOOK * (1 - k)
      x += gain * a.x
      y += gain * a.y
    }
    const [dx, dy] = [turn.x - from.x, turn.y - from.y]
    const off = Math.atan2(dx * y - dy * x, dx * x + dy * y)
    // 곧 트일 데서는 꺾을 자리를 그대로 본다: 트이는 순간에는 그것이 거의 곧은 쪽이라, 넘어갈 때 튀지 않는다
    const near = Math.min(1, (all - gap(from, to)) / SOON)
    return Math.atan2(dy, dx) + Math.max(-STRAY, Math.min(STRAY, off)) * near
  }

  /** 벽 안에 놓인 갈 곳은 바로 곁의 땅으로 친다: 오른쪽 벽에 붙어 쓰러진 정예의 유물은 벽 안으로 조금 들어가 떨어진다 (run.ts) */
  private beside(p: Spot) {
    const { walk, cols } = this.map
    const i = Math.floor(p.x / CELL)
    const j = Math.floor(p.y / CELL)
    if (walk[j * cols + i]) return p
    let best: Spot | undefined
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1]) {
        if (!walk[(j + b) * cols + i + a]) continue
        const land = { x: a ? (i + 0.5 + a * 0.501) * CELL : p.x, y: b ? (j + 0.5 + b * 0.501) * CELL : p.y }
        if (!best || gap(p, land) < gap(p, best)) best = land
      }
    return best ?? p
  }

  /** 거기서 갈 곳까지 남은 길 */
  private left(from: Spot) {
    const { turns, rest } = this
    if (this.open(from, this.goal!) === 1) return gap(from, this.goal!)
    let k = this.last
    let best = this.open(from, turns[k]!) === 1 ? rest[k]! + gap(from, turns[k]!) : Infinity
    for (let i = 0; i < turns.length; i++) {
      const all = rest[i]! + gap(from, turns[i]!)
      if (all < best && this.open(from, turns[i]!) === 1) [k, best] = [i, all]
    }
    if (best < Infinity) this.last = k
    return best
  }

  /** 꺾을 자리마다 갈 곳까지의 가장 짧은 길을, 갈 곳에서부터 가까운 차례로 셈한다 */
  private measure(to: Spot) {
    const { turns, span, rest } = this
    const n = turns.length
    const done = new Uint8Array(n)
    this.goal = { x: to.x, y: to.y }
    let k = -1
    for (let i = 0; i < n; i++) {
      rest[i] = this.open(to, turns[i]!) === 1 ? gap(to, turns[i]!) : Infinity
      if (k < 0 || rest[i]! < rest[k]!) k = i
    }
    while (k >= 0 && rest[k]! < Infinity) {
      done[k] = 1
      let near = -1
      for (let i = 0; i < n; i++) {
        if (done[i]) continue
        rest[i] = Math.min(rest[i]!, rest[k]! + span[k * n + i]!)
        if (near < 0 || rest[i]! < rest[near]!) near = i
      }
      k = near
    }
  }

  /** a 에서 b 로 곧게 갈 때 벽에 막히기까지 갈 수 있는 몫. 끝까지 가면 1 이다 */
  private open(a: Spot, b: Spot): number {
    const { walk, cols } = this.map
    const dx = b.x - a.x
    const dy = b.y - a.y
    const si = Math.sign(dx)
    const sj = Math.sign(dy)
    let i = Math.floor(a.x / CELL)
    let j = Math.floor(a.y / CELL)
    // 다음 세로줄과 가로줄을 넘을 때까지의 몫. 갈 곳은 칸의 경계에 꼭 걸려 있기도 하다
    const end = 1 - 1e-9
    let tx = dx ? ((i + (dx > 0 ? 1 : 0)) * CELL - a.x) / dx : Infinity
    let ty = dy ? ((j + (dy > 0 ? 1 : 0)) * CELL - a.y) / dy : Infinity
    let at = 0
    while (walk[j * cols + i]) {
      if (tx > end && ty > end) return 1
      const across = tx - ty
      at = Math.min(tx, ty)
      // 칸의 꼭짓점을 똑바로 지난다: 옆의 칸이 하나라도 벽이면 걸린다
      if (Math.abs(across) < 1e-9 && !(walk[j * cols + i + si] && walk[(j + sj) * cols + i])) break
      if (across < 1e-9) {
        i += si
        tx += CELL / Math.abs(dx)
      }
      if (across > -1e-9) {
        j += sj
        ty += CELL / Math.abs(dy)
      }
    }
    return at
  }
}
