import { CELL, isWalk, regionOf } from './map'
import type { Foe, Run } from './run'

/**
 * 벽을 돌아 걷는 길: 칸마다 주인공에게서 몇 칸인지 세어 두고, 화면 밖에서 나설 자리를 고르고, 그 칸을 따라 걷게 한다.
 * 언제 다시 셀지는 부르는 쪽이 정한다: survey 를 부르기 전에는 갈 수 있는 칸이 하나도 없다.
 */

/** 이보다 멀거나 벽에 가려 있으면 뛰어오고(빠르기), 이보다 멀어지면 놓친 것으로 친다 (적은 460 밖에서 멈춰 선다. 화면이 더 넓으면 화면 밖까지) */
const MARCH = { from: 130, speed: 60 }
const LOST = 450

export class March {
  /** 칸마다 적이 디딜 수 있나 (성소 둘레는 적이 지나지 못한다) */
  private readonly ground: Uint8Array
  /** 칸마다 주인공에게서 벽을 돌아 몇째 칸인가 (주인공의 칸이 1, 갈 수 없으면 0), 가까운 칸부터 늘어놓은 것 */
  private readonly ways: Int16Array
  private order: number[] = []

  constructor(private readonly run: Run) {
    const { walk, cols, shrines } = run.map
    this.ways = new Int16Array(walk.length)
    this.ground = walk.slice()
    for (const s of shrines)
      for (let r = -6; r <= 6; r++)
        for (let c = -6; c <= 6; c++) {
          const i = this.cell(s) + r * cols + c
          if (run.safeAt(...this.middle(i))) this.ground[i] = 0
        }
  }

  /** 칸마다 주인공까지 몇 칸인지 센다. 성소에 막혀 who 가 올 길이 없으면 성소를 무르고 센다 (그 앞까지는 온다) */
  survey(who: Foe | null) {
    const { ways, run } = this
    const { cols, walk } = run.map
    const end = run.limitX / CELL - 0.5
    for (const land of [this.ground, walk]) {
      ways.fill(0)
      this.order = [this.cell(run.hero)]
      ways[this.order[0]!] = 1
      // 도는 동안 넣은 칸도 차례로 돈다: 가까운 칸부터 퍼진다
      for (const i of this.order) {
        if (ways[i]! > 90) break
        for (const j of [i - 1, i + 1, i - cols, i + cols]) {
          if (ways[j] || !land[j] || j % cols > end) continue
          ways[j] = ways[i]! + 1
          this.order.push(j)
        }
      }
      if (!who || ways[this.cell(who)]) return
    }
  }
  /** 주인공에게서 벽을 돌아 몇째 칸인가 (주인공의 칸이 1). 0이면 못 닿거나 91칸보다 멀다. 마지막으로 survey 를 부른 때의 셈이다 */
  steps(x: number, y: number) {
    return isWalk(this.run.map, x, y) ? this.ways[this.cell({ x, y })]! : 0
  }
  private cell(p: { x: number; y: number }) {
    return Math.floor(p.y / CELL) * this.run.map.cols + Math.floor(p.x / CELL)
  }
  private middle(i: number): [number, number] {
    const { cols } = this.run.map
    return [((i % cols) + 0.5) * CELL, (Math.floor(i / cols) + 0.5) * CELL]
  }
  /** 사이에 벽이 없나 (모서리에 걸리지 않게 촘촘히 본다) */
  private sees(f: Foe, x: number, y: number) {
    const n = Math.ceil(Math.hypot(x - f.x, y - f.y) / 2)
    for (let i = 1; i < n; i++) if (this.run.blocked(f.x + ((x - f.x) * i) / n, f.y + ((y - f.y) * i) / n)) return false
    return true
  }
  /** 이보다 멀어지면 놓친 것이다 */
  get lost() {
    return Math.max(LOST, this.run.spawnRadius + 60)
  }
  /** 걸어올 수 있는 화면 밖에서 가장 가까운 자리 (마을이 아닌 곳). 같은 지역이 먼저, 다음은 east 쪽(1이나 -1). 없으면 null */
  spot(east: number): [number, number] | null {
    const run = this.run
    const h = run.hero
    let best: [number, number] | null = null
    let most = -1
    for (const i of this.order) {
      const [x, y] = this.middle(i)
      const d = Math.hypot(x - h.x, y - h.y)
      if (d < run.spawnRadius || d > this.lost - 30 || regionOf(x) < 1) continue
      const fit = (regionOf(x) === run.region ? 2 : 0) + (Math.sign(x - h.x) === east ? 1 : 0)
      if (fit <= most) continue
      most = fit
      best = [x, y]
    }
    return best
  }
  /** 눈앞에 나설 때까지 벽을 돌아 뛰어온다. 그 뒤로는 여느 적처럼 온다. 밀어 줄 무리 없이 홀로 오는 놈은 corner 를 켠다: 안 켜면 벽 모서리에 걸려 영영 못 오기도 한다 */
  walk(f: Foe, dt: number, corner = false) {
    const run = this.run
    const h = run.hero
    let i = this.cell(f)
    let n = this.ways[i]!
    if (f.hp <= 0 || f.stone > 0 || !n || (Math.hypot(f.x - h.x, f.y - h.y) < MARCH.from && this.sees(f, h.x, h.y))) return
    // 가까워지는 칸을 따라, 곧게 갈 수 있는 데까지 내다보고 간다
    const { cols } = run.map
    let [tx, ty] = [f.x, f.y]
    let near: [number, number] | null = null
    for (let k = 0; k < 6 && n > 1; k++) {
      const next = [i - 1, i + 1, i - cols, i + cols].find((j) => this.ways[j] === n - 1)
      if (next === undefined) break
      const [x, y] = this.middle(next)
      if (k && !this.sees(f, x, y)) break
      near ??= [x, y]
      ;[tx, ty] = [x, y]
      i = next
      n--
    }
    let d = Math.hypot(tx - f.x, ty - f.y) || 1
    // sees 는 2픽셀마다 봐서 벽 모서리를 짧게 스치는 줄을 트였다고 한다: 그쪽으로 한 걸음이 벽에 걸리면 내다본 칸 대신 바로 앞 칸으로 간다
    // 보는 길이는 아래에서 걷는 가장 긴 한 걸음이다: 짧게 보면 트이고 걸으면 막히는 자리가 남는다
    const reach = (MARCH.speed + f.speed) * dt
    const [sx, sy] = [((tx - f.x) / d) * reach, ((ty - f.y) / d) * reach]
    if (corner && near && (run.blocked(f.x + sx, f.y) || run.blocked(f.x, f.y + sy) || run.blocked(f.x + sx, f.y + sy))) {
      ;[tx, ty] = near
      d = Math.hypot(tx - f.x, ty - f.y) || 1
    }
    const ux = (tx - f.x) / d
    const uy = (ty - f.y) / d
    // 제 걸음은 벽을 보지 않고 곧장 주인공에게 간다: 돌아가는 길과 맞서는 만큼 더 힘을 준다
    const against = Math.max(0, (ux * (f.x - h.x) + uy * (f.y - h.y)) / (Math.hypot(f.x - h.x, f.y - h.y) || 1))
    const go = (MARCH.speed + f.speed * against) * dt
    run.slide(f, ux * go, uy * go)
  }
}
