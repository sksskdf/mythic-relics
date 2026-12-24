import { CLASSES, FUSE_LEVEL, THOR_RELIC_IDS, THOR_RULE as N, type ThorRelicId } from '../data/classes'
import { CELL, regionOf } from './map'
import type { Bullet, Foe, PickOption, Run, Stats, Telegraph } from './run'

/**
 * 토르의 남은 유물 셋. 스위치를 켠 판에만 있다 (`new Run(meta, rand, map, { thor: { kills: 40 } })`, 안 켜면 `run.thor` 는 null).
 * 토르가 된 뒤 정한 마릿수째에 유물을 삼킨 정예가 무리를 데리고 찾아오고, 쓰러뜨리면 셋 가운데 하나를 고른다 (한 목숨에 한 번).
 * 고른 것마다 벼락을 부르는 걸음이 다르다: 쇠장갑은 마주 걷고, 염소 수레는 돌고, 낚싯바늘은 붙었다 달아난다.
 * 그림은 여기 있는 상태와 `ThorEvent` 를 읽는다. 숫자는 `data/classes.ts` 의 THOR_RULE.
 */

export type ThorEvent =
  /** 유물을 삼킨 정예: 왔다, 멀어져 사라졌다 (조금 뒤 다시 온다), 쓰러졌다 */
  | { type: 'bearer'; state: 'come' | 'gone' | 'down'; id: number; x: number; y: number }
  /** 토르의 유물을 골랐다 */
  | { type: 'thorRelic'; relic: ThorRelicId; x: number; y: number }
  /** 벼락을 불렀다: 친 자리와 크기, 맞은 수. 염소 수레는 고리의 점들도 */
  | { type: 'thorCall'; relic: ThorRelicId; x: number; y: number; r: number; hits: number; loop?: Loop }
  /** 염소 수레가 고리를 닫았다: 가운데와 벼락이 닿을 크기, 고리의 점들 */
  | { type: 'thorLoop'; x: number; y: number; r: number; loop: Loop }
  /** 쇠장갑으로 받았다: 받은 자리와 날아온 쪽(길이 1), 벼락까지 불렀나 */
  | { type: 'thorCatch'; what: 'shot' | 'dash' | 'slam'; x: number; y: number; dx: number; dy: number; called: boolean }
  /** 낚싯줄이 걸렸다, 걸린 적이 끌려오기 시작했다 (t초 뒤 (x2, y2)에 서며 벼락이 친다) */
  | { type: 'thorLine'; id: number; x: number; y: number }
  | { type: 'thorPull'; id: number; x: number; y: number; x2: number; y2: number; t: number }

type Loop = [number, number][]

/** 정예가 데리고 오는 무리 */
const PARTY = ['grunt', 'grunt', 'grunt', 'grunt', 'shooter', 'grunt', 'grunt', 'grunt', 'grunt'] as const
/** 이보다 멀거나 벽에 가려 있으면 뛰어오고(빠르기), 이보다 멀어지면 놓친 것으로 친다 (적은 460 밖에서 멈춰 선다. 화면이 더 넓으면 화면 밖까지) */
const MARCH = { from: 130, speed: 60 }
const LOST = 450
/** 화면 밖 거리에 견줘 이만큼 안이면 화면에 보이는 것으로 친다 */
const SEEN = 0.9
/** 한 걸음에 이보다 멀리 갔으면 걸은 것이 아니라 성소 사이를 건너뛴 것이다 */
const LEAP = 24
/** 때가 된 뒤, 또는 놓친 뒤 오기까지 (초) */
const WAIT = 1.5

export class ThorRelics {
  /** 고른 유물 (아직이면 null) */
  relic: ThorRelicId | null = null
  /** 유물을 삼킨 정예 (와 있는 동안만) */
  bearer: Foe | null = null
  /** 염소 수레가 달린 자국: 오래된 것부터, t는 지워지기까지 남은 시간 (천천히 달리면 천천히 준다. 고리를 닫으면 새로 시작한다) */
  trail: { x: number; y: number; t: number }[] = []
  /** 닫힌 고리: t초 동안 살아 있다가 벼락이 닿는 곳에 적이 들면 친다 */
  ring: { loop: Loop; x: number; y: number; r: number; t: number } | null = null
  /** 낚싯줄에 걸린 적 */
  hooked: Foe | null = null
  /** 스틱을 밀어 온 쪽과 힘 (길이 0~1): 한쪽으로 0.25초쯤 밀어야 차고, 흔들면 차지 않는다. 쇠장갑은 이쪽에서 오는 것을 받는다 */
  stride = { x: 0, y: 0 }
  /** 지금 열린 고르기 창이 토르의 것인가 */
  picking = false

  /** 지금 스틱을 민 쪽 (길이 1). 놓았으면 0 */
  private lean = { x: 0, y: 0 }
  /** 민 쪽으로 나아가고 있나. 벽에 막혀 제자리거나 맞아서 밀려난 것은 걷는 것이 아니다 */
  private afoot = false
  private last = { x: 0, y: 0 }
  private since = 0
  private won = false
  private wait = 0
  private party: Foe[] = []
  /** 놓친 정예에게 남아 있던 체력 (0~1) */
  private hpLeft = 1
  /** 주인공이 마지막으로 걷던 가로 쪽: 정예는 되도록 이쪽에서 온다 */
  private east = 1
  /** 칸마다 적이 디딜 수 있나 (성소 둘레는 적이 지나지 못한다) */
  private readonly ground: Uint8Array
  /** 칸마다 주인공에게서 벽을 돌아 몇째 칸인가 (주인공의 칸이 1, 갈 수 없으면 0), 가까운 칸부터 늘어놓은 것, 다시 셀 때까지 남은 시간 */
  private readonly ways: Int16Array
  private order: number[] = []
  private stale = 0
  /** 막 걸린 놈이 쓰러지지 않고 버티는 남은 시간 */
  private grip = 0
  private pull: { foe: Foe; x: number; y: number; ux: number; uy: number; t: number } | null = null

  constructor(
    private readonly run: Run,
    readonly kills: number = N.kills,
  ) {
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

  /** 새 목숨: 모두 처음부터 */
  reset() {
    // 끌려오던 놈은 벽을 지나는 중일 수 있다: 있던 자리로 돌려놓는다
    if (this.pull) Object.assign(this.pull.foe, { x: this.pull.x, y: this.pull.y })
    this.relic = this.bearer = this.ring = this.hooked = this.pull = null
    this.trail = []
    this.party = []
    this.stride = { x: 0, y: 0 }
    this.stale = 0
    this.picking = this.won = false
    this.since = 0
    this.wait = WAIT
    this.hpLeft = 1
  }

  /** 부를 수 있을 때까지 얼마나 찼나 (0~1, 1이면 부를 수 있다) */
  get charge() {
    return this.relic ? Math.min(1, this.since / N.gap) : 0
  }
  /** 낚싯줄의 두 끝(주인공, 걸린 적)과 얼마나 당겨졌나 (1이면 끌려온다) */
  get line() {
    const f = this.hooked
    const h = this.run.hero
    if (!f) return null
    return { id: f.id, x: h.x, y: h.y, x2: f.x, y2: f.y, k: Math.max(0, Math.min(1, (Math.hypot(f.x - h.x, f.y - h.y) - N.hook.near) / (N.hook.far - N.hook.near))) }
  }
  /** 유물을 삼킨 정예가 올 때까지 남은 처치 (토르가 아니거나 이미 골랐으면 0) */
  left() {
    const c = this.run.classes.find((x) => x.id === 'thor')
    return !c || this.relic ? 0 : Math.max(0, this.kills - (this.run.lifeKills - c.k0))
  }

  /** 고르기 직전부터: 이미 토르이고 유물을 삼킨 정예가 곧 온다. 앞서 고른 것이 있으면 무른다. 쓰러져 있거나 토르가 될 수 없으면(묠니르를 다른 신에게 썼으면) 아무 일도 없이 false */
  again(): boolean {
    const run = this.run
    const { a, b } = CLASSES.thor
    if (run.down > 0 || (!run.hasClass('thor') && (run.fused[a] || run.fused[b] || run.closed('thor')))) return false
    const n = run.events.length
    const already = run.hasClass('thor')
    // 떠 있던 창은 토르가 된 뒤 다시 묻는다. 합성과 승천을 묻던 창은 토르였어도 다시 묻는다: 각성이 처음으로 돌아간다
    if (run.picking && !this.picking && (!already || run.pickFrom === 'fuse')) {
      run.pickQueue.unshift(run.pickFrom)
      run.picking = null
    }
    if (!already) {
      for (const id of [a, b]) while ((run.relics[id] ?? 0) < FUSE_LEVEL) run.addRelic(id, true)
      run.pickFrom = 'fuse'
      run.choose({ id: 'fuse', cls: 'thor', level: 0, synergy: null })
    }
    run.events.length = n
    if (this.picking) {
      run.picking = null
      run.reveal = 0
    }
    for (const f of this.party) if (run.foes.includes(f)) f.hp = 0
    if (this.bearer) this.bearer.hp = 0
    run.foes = run.foes.filter((f) => f.hp > 0)
    this.reset()
    const c = run.classes.find((x) => x.id === 'thor')!
    if (!run.ascWith.includes('thor')) c.awake = 1
    c.k0 = run.lifeKills - this.kills
    run.refreshPower()
    return true
  }

  // ===== 고르기 =====
  /** 정예가 쓰러졌다 */
  down(f: Foe) {
    if (f !== this.bearer) return
    this.bearer = null
    this.party = []
    this.won = true
    this.run.events.push({ type: 'bearer', state: 'down', id: f.id, x: f.x, y: f.y })
  }
  /** 쓰러뜨렸으면 다른 유물처럼 빛기둥 뒤에 고르기 창을 연다. 연출이 시작되면 true */
  open() {
    const run = this.run
    if (!this.won || run.down > 0 || run.pickQueue.length) return false
    this.won = false
    this.picking = true
    run.reveal = 1.1
    run.events.push({ type: 'relicFound', from: 'elite', x: run.hero.x, y: run.hero.y })
    return true
  }
  options(): PickOption[] {
    return THOR_RELIC_IDS.map((thor) => ({ id: 'thor', thor, level: 0, synergy: null }))
  }
  /** 하나를 골랐다: 각성 2단계가 되고 바로 부를 수 있다 */
  take(relic: ThorRelicId) {
    const run = this.run
    const c = run.classes.find((x) => x.id === 'thor')!
    this.picking = false
    this.relic = relic
    this.since = N.gap
    c.awake = Math.max(c.awake, 2)
    run.events.push({ type: 'thorRelic', relic, x: run.hero.x, y: run.hero.y }, { type: 'awake', cls: 'thor', level: c.awake, x: run.hero.x, y: run.hero.y })
  }

  // ===== 한 걸음 =====
  step(dt: number, S: Stats) {
    const h = this.run.hero
    const m = this.run.move
    const ml = Math.hypot(m.x, m.y) || 1
    this.lean = h.moving ? { x: m.x / ml, y: m.y / ml } : { x: 0, y: 0 }
    this.afoot = (h.x - this.last.x) * this.lean.x + (h.y - this.last.y) * this.lean.y > 0.01
    this.last = { x: h.x, y: h.y }
    if (Math.abs(this.lean.x) > 0.3) this.east = Math.sign(this.lean.x)
    this.since += dt
    const k = 1 - Math.exp(-dt / N.gloves.brace)
    this.stride.x += (this.lean.x - this.stride.x) * k
    this.stride.y += (this.lean.y - this.stride.y) * k
    this.visit(dt)
    if (this.relic === 'gloves') this.block()
    else if (this.relic === 'chariot') this.roll(dt, S)
    else if (this.relic === 'hook') this.fish(dt, S)
  }

  // ===== 유물을 삼킨 정예 =====
  private visit(dt: number) {
    const run = this.run
    const h = run.hero
    if (this.relic || this.won || !run.hasClass('thor') || this.left() > 0) return
    const busy = !!run.boss || !!run.trial
    const b = this.bearer
    if (b) {
      const here = b.hp > 0 && run.foes.includes(b)
      const d = Math.hypot(b.x - h.x, b.y - h.y)
      if (here) this.hpLeft = b.hp / b.max
      // 수호자나 시험이 시작됐는데 아직 화면 밖이면 물러났다가 다시 온다. 이미 보이면 그대로 온다
      if (here && d < (busy ? run.spawnRadius * SEEN : this.lost)) {
        if ((this.stale -= dt) <= 0) this.survey()
        for (const f of this.party) this.march(f, dt)
        return
      }
      for (const f of this.party) if (f === b || Math.hypot(f.x - h.x, f.y - h.y) > run.spawnRadius * SEEN) f.hp = 0
      run.events.push({ type: 'bearer', state: 'gone', id: b.id, x: b.x, y: b.y })
      this.bearer = null
      this.wait = WAIT
    }
    if (busy || run.safeAt(h.x, h.y) || (this.wait -= dt) > 0) return
    this.survey()
    const at = this.spot()
    if (at) this.arrive(...at)
    else this.wait = 0.4
  }
  private arrive(x: number, y: number) {
    const run = this.run
    const r = Math.max(1, regionOf(x))
    const add = (kind: Foe['kind'], px: number, py: number) => {
      const f = run.addFoe(kind, px, py, r, run.progress(x), 0)
      f.aggro = true
      this.party.push(f)
      return f
    }
    // 놓쳤을 때 아직 곁에 남아 있던 무리는 다시 세지 않는다
    this.party = this.party.filter((f) => f.hp > 0 && run.foes.includes(f))
    const had = this.party.map((f) => f.kind)
    const b = add('elite', x, y)
    b.gift = true
    b.hp = b.max * this.hpLeft
    this.bearer = b
    PARTY.forEach((kind, i) => {
      const k = had.indexOf(kind)
      if (k >= 0) return had.splice(k, 1)
      const a = (i / PARTY.length) * Math.PI * 2
      const px = x + Math.cos(a) * 26
      const py = y + Math.sin(a) * 20
      return run.blocked(px, py) ? add(kind, x, y) : add(kind, px, py)
    })
    run.events.push({ type: 'bearer', state: 'come', id: b.id, x, y })
  }
  /** 칸마다 주인공까지 몇 칸인지 센다. 성소에 막혀 정예가 올 길이 없으면 성소를 무르고 센다 (그 앞까지는 온다) */
  private survey() {
    const { ways, run } = this
    const { cols, walk } = run.map
    const end = run.limitX / CELL - 0.5
    this.stale = 0.4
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
      if (!this.bearer || ways[this.cell(this.bearer)]) return
    }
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
  private get lost() {
    return Math.max(LOST, this.run.spawnRadius + 60)
  }
  /** 걸어올 수 있는 화면 밖에서 가장 가까운 자리 (마을이 아닌 곳). 같은 지역이 먼저, 다음은 걷던 쪽. 없으면 기다린다 */
  private spot(): [number, number] | null {
    const run = this.run
    const h = run.hero
    let best: [number, number] | null = null
    let most = -1
    for (const i of this.order) {
      const [x, y] = this.middle(i)
      const d = Math.hypot(x - h.x, y - h.y)
      if (d < run.spawnRadius || d > this.lost - 30 || regionOf(x) < 1) continue
      const fit = (regionOf(x) === run.region ? 2 : 0) + (Math.sign(x - h.x) === this.east ? 1 : 0)
      if (fit <= most) continue
      most = fit
      best = [x, y]
    }
    return best
  }
  /** 눈앞에 나설 때까지 벽을 돌아 뛰어온다. 그 뒤로는 여느 적처럼 온다 */
  private march(f: Foe, dt: number) {
    const run = this.run
    const h = run.hero
    let i = this.cell(f)
    let n = this.ways[i]!
    if (f.hp <= 0 || f.stone > 0 || !n || (Math.hypot(f.x - h.x, f.y - h.y) < MARCH.from && this.sees(f, h.x, h.y))) return
    // 가까워지는 칸을 따라, 곧게 갈 수 있는 데까지 내다보고 간다
    const { cols } = run.map
    let [tx, ty] = [f.x, f.y]
    for (let k = 0; k < 6 && n > 1; k++) {
      const next = [i - 1, i + 1, i - cols, i + cols].find((j) => this.ways[j] === n - 1)
      if (next === undefined) break
      const [x, y] = this.middle(next)
      if (k && !this.sees(f, x, y)) break
      ;[tx, ty] = [x, y]
      i = next
      n--
    }
    const d = Math.hypot(tx - f.x, ty - f.y) || 1
    const ux = (tx - f.x) / d
    const uy = (ty - f.y) / d
    // 제 걸음은 벽을 보지 않고 곧장 주인공에게 간다: 돌아가는 길과 맞서는 만큼 더 힘을 준다
    const against = Math.max(0, (ux * (f.x - h.x) + uy * (f.y - h.y)) / (Math.hypot(f.x - h.x, f.y - h.y) || 1))
    const go = (MARCH.speed + f.speed * against) * dt
    run.slide(f, ux * go, uy * go)
  }

  // ===== 벼락 =====
  /** 지금 (dx, dy) 쪽으로 밀고 있나 */
  private toward(dx: number, dy: number) {
    const d = Math.hypot(dx, dy)
    return d > 0.01 && this.lean.x * dx + this.lean.y * dy >= N.face * d
  }
  /** 불렀다: 틈을 다시 세고, 저절로 치는 때도 뒤로 민다 */
  private call(S: Stats) {
    this.since = 0
    this.run.cds.c_thor = N.auto * S.cdMul
  }
  /** 토르의 천둥 강타와 같은 세기의 벼락. push면 맞은 적이 밀려난다 */
  private strike(x: number, y: number, r: number, hit: Foe[], S: Stats, push = false) {
    const run = this.run
    const w = run.awakeOf('thor')
    run.events.push({ type: 'thunder', x, y, r })
    for (const f of hit) {
      run.hurtFoe(f, S.dmg * (3 + w), '#ffe066', false, 'storm')
      if (!push) continue
      const k = (f.kind === 'boss' ? 4 : 22) / Math.max(1, Math.hypot(f.x - x, f.y - y))
      f.kx += (f.x - x) * k
      f.ky += (f.y - y) * k
    }
    for (const f of hit.slice(0, 5)) run.chain(f, 2, S.dmg * 1.4)
  }
  private within(x: number, y: number, r: number) {
    return this.run.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - x, f.y - y) < r + f.r)
  }

  // ===== 쇠장갑: 마주 걸어가며 받는다 =====
  /** 날아온 탄을 받았나 (맨몸보다 조금 멀리서 받는다) */
  shot(b: Bullet) {
    const h = this.run.hero
    if (this.relic !== 'gloves' || Math.hypot(h.x - b.x, h.y - 4 - b.y) > N.gloves.reach) return false
    // 이미 지나친 탄은 받지 못한다
    if ((h.x - b.x) * b.vx + (h.y - 4 - b.y) * b.vy < 0) return false
    return this.meet('shot', -b.vx, -b.vy, b.by)
  }
  /** 돌진해 온 적을 받는다: 그 자리에 멈추고 밀려난다 */
  private block() {
    const h = this.run.hero
    for (const f of this.run.foes) {
      // 이미 지나친 돌진은 받지 못한다
      if (f.hp <= 0 || f.dashT <= 0 || !this.reaches(f) || (h.x - f.x) * f.vx + (h.y - f.y) * f.vy < 0 || !this.parry(f, 'dash')) continue
      f.dashT = 0
    }
  }
  /** 수호자의 내리찍기를 받았나 */
  slam(t: Telegraph) {
    const f = t.by === undefined ? undefined : this.run.foes.find((x) => x.id === t.by)
    return !!f && this.parry(f, 'slam')
  }
  /** 이 적이 치는 것을 받았나 (작은 것이 몸으로 부딪친 것이면 dash) */
  parry(f: Foe, what: 'dash' | 'slam') {
    const h = this.run.hero
    if (this.relic !== 'gloves' || !this.meet(what, f.x - h.x, f.y - h.y, f.id)) return false
    if (what === 'dash') this.shove(f)
    return true
  }
  /** 손이 닿는 데 있나 */
  reaches(f: Foe) {
    const h = this.run.hero
    return Math.hypot(f.x - h.x, f.y - h.y) <= N.gloves.reach + f.r
  }
  private shove(f: Foe) {
    const h = this.run.hero
    const d = Math.hypot(f.x - h.x, f.y - h.y) || 1
    f.kx += ((f.x - h.x) / d) * 12
    f.ky += ((f.y - h.y) / d) * 12
  }
  private meet(what: 'shot' | 'dash' | 'slam', dx: number, dy: number, by?: number) {
    const run = this.run
    const h = run.hero
    const d = Math.hypot(dx, dy) || 1
    // 지금 그쪽으로 밀고 있고, 밀어 온 쪽도 그쪽이어야 한다
    if (!this.toward(dx, dy) || (this.stride.x * dx + this.stride.y * dy) / d < N.gloves.firm) return false
    // 벽에 막혀 제자리면 막기만 한다: 벼락은 걸어야 나간다
    const called = this.charge >= 1 && this.afoot
    run.events.push({ type: 'thorCatch', what, x: h.x, y: h.y, dx: dx / d, dy: dy / d, called })
    if (!called) return true
    const S = run.stats()
    this.call(S)
    const hit = this.within(h.x, h.y, N.r)
    const from = run.foes.find((f) => f.id === by && f.hp > 0 && !hit.includes(f))
    const back = from ? this.within(from.x, from.y, N.gloves.back).filter((f) => !hit.includes(f)) : []
    run.events.push({ type: 'thorCall', relic: 'gloves', x: h.x, y: h.y, r: N.r, hits: hit.length + back.length })
    this.strike(h.x, h.y, N.r, hit, S, true)
    if (from) this.strike(from.x, from.y, N.gloves.back, back, S)
    return true
  }

  // ===== 염소 수레: 달린 자국으로 고리를 닫는다 =====
  private roll(dt: number, S: Stats) {
    const h = this.run.hero
    // 스틱을 살짝 밀어 천천히 달리면 자국도 천천히 지워진다: 같은 크기로 돌 수 있게
    const m = this.run.move
    const age = h.moving ? Math.max(0.5, Math.min(1, Math.hypot(m.x, m.y))) : 1
    for (const p of this.trail) p.t -= dt * age
    while (this.trail.length && this.trail[0]!.t <= 0) this.trail.shift()
    const last = this.trail[this.trail.length - 1]
    const step = last ? Math.hypot(h.x - last.x, h.y - last.y) : Infinity
    if (step > LEAP) this.trail = []
    if (h.moving && step >= 4) {
      this.trail.push({ x: h.x, y: h.y, t: N.chariot.keep })
      this.close()
    }
    const o = this.ring
    if (!o) return
    o.t -= dt
    const hit = this.charge < 1 ? [] : this.run.foes.filter((f) => f.hp > 0 && inside(o.loop, f.x, f.y, f.r + N.chariot.edge))
    if (hit.length || o.t <= 0) this.ring = null
    if (!hit.length) return
    this.call(S)
    this.run.events.push({ type: 'thorCall', relic: 'chariot', x: o.x, y: o.y, r: o.r, hits: hit.length, loop: o.loop })
    this.strike(o.x, o.y, o.r, hit, S)
  }
  /** 방금 디딘 자리에서 고리가 닫혔으면 살려 둔다 */
  private close() {
    const loop = this.loop()
    if (!loop) return
    this.trail = this.trail.slice(-1)
    const x = loop.reduce((a, p) => a + p[0], 0) / loop.length
    const y = loop.reduce((a, p) => a + p[1], 0) / loop.length
    const r = Math.sqrt(area(loop) / Math.PI) + N.chariot.edge
    this.ring = { loop, x, y, r, t: N.chariot.live }
    this.run.events.push({ type: 'thorLoop', x, y, r, loop })
  }
  /** 지금 자리로 되돌아온 고리 (너무 작거나 납작하면 없다). 맨 처음 되돌아온 데까지만 본다: 제자리 잔걸음의 여러 바퀴를 한 고리로 세지 않게 */
  private loop(): Loop | null {
    const t = this.trail
    const end = t[t.length - 1]!
    let best = null as Loop | null
    let most: number = N.chariot.area
    let away = false
    let back = false
    for (let i = t.length - 2; i >= 0; i--) {
      if (Math.hypot(t[i]!.x - end.x, t[i]!.y - end.y) > N.chariot.snap) {
        if (back) break
        away = true
        continue
      }
      if (!away) continue
      back = true
      const pts = t.slice(i).map((p): [number, number] => [p.x, p.y])
      const a = area(pts)
      if (a < most || (4 * Math.PI * a) / around(pts) ** 2 < N.chariot.round) continue
      most = a
      best = pts
    }
    return best
  }

  // ===== 낚싯바늘: 다가가 걸고, 멀어져 낚는다 =====
  /** 끌려오는 중인가 */
  pulls(f: Foe) {
    return f === this.pull?.foe
  }
  /** 막 걸린 놈과 끌려오는 놈은 쓰러지지 않는다: 달아날 틈을 준다 (수호자는 아니다) */
  holds(f: Foe) {
    return f === this.pull?.foe || (f === this.hooked && this.grip > 0 && f.kind !== 'boss')
  }
  private fish(dt: number, S: Stats) {
    const run = this.run
    const h = run.hero
    this.grip -= dt
    if (this.pull) {
      this.reel(dt, S)
      return
    }
    let f = this.hooked
    if (f && (f.hp <= 0 || !run.foes.includes(f))) {
      // 걸린 놈이 쓰러지면 바늘은 바로 곁의 가장 튼튼한 놈에게 옮겨 걸린다. 이미 멀어진 뒤면 줄은 끊긴다
      const { x, y } = f
      const beside = Math.hypot(x - h.x, y - h.y) > N.hook.far ? [] : run.foes.filter((o) => o.hp > 0 && o.kind !== 'bat' && Math.hypot(o.x - x, o.y - y) < N.hook.near)
      f = beside.reduce<Foe | null>((a, o) => (!a || o.max > a.max ? o : a), null)
      if (f) this.snag(f)
    }
    let d = f ? Math.hypot(f.x - h.x, f.y - h.y) : 0
    // 다가가는 쪽의 가까운 적 가운데 가장 튼튼한 놈에게 건다. 이미 걸려 있어도 더 큰 놈에게 다가가면 갈아 건다
    let big = f
    for (const o of run.foes) {
      if (o.hp <= 0 || o.kind === 'bat' || Math.hypot(o.x - h.x, o.y - h.y) > N.hook.near || !this.toward(o.x - h.x, o.y - h.y)) continue
      if (!big || o.max > big.max * 1.2) big = o
    }
    if (big && big !== f) {
      f = big
      d = Math.hypot(f.x - h.x, f.y - h.y)
      this.snag(f)
    }
    this.hooked = f
    if (!f) return
    // 걸린 놈은 밀려나지 않는다: 멀어지는 것은 주인공의 걸음이다. 버티는 동안은 피도 멎는다
    if (f.kind !== 'boss') f.kx = f.ky = 0
    if (this.holds(f)) f.bleedT = 0
    // 멀어지는 쪽으로 밀고 있어야 당겨진다 (맞아서 밀려난 것은 아니다). 달아나다 벽에 막혀도 줄은 이미 팽팽하니 당겨진다
    if (d <= N.hook.far || this.charge < 1 || this.lean.x * (h.x - f.x) + this.lean.y * (h.y - f.y) <= 0) return
    this.call(S)
    this.hooked = null
    if (f.kind === 'boss') {
      this.land(f.x, f.y, S)
      return
    }
    this.pull = { foe: f, x: f.x, y: f.y, ux: (f.x - h.x) / d, uy: (f.y - h.y) / d, t: N.hook.time }
    const [x2, y2] = this.shore(this.pull)
    run.events.push({ type: 'thorPull', id: f.id, x: f.x, y: f.y, x2, y2, t: N.hook.time })
  }
  private snag(f: Foe) {
    this.grip = N.hook.grip
    this.run.events.push({ type: 'thorLine', id: f.id, x: f.x, y: f.y })
  }
  /** 끌려와 설 자리: 주인공에게서 걸린 적 쪽으로 land 만큼. 막혔으면 적이 있던 쪽으로 물린다 */
  private shore(p: { x: number; y: number; ux: number; uy: number }): [number, number] {
    const h = this.run.hero
    const x = h.x + p.ux * N.hook.land
    const y = h.y + p.uy * N.hook.land
    for (let k = 0; k < 1; k += 0.1) if (!this.run.blocked(x + (p.x - x) * k, y + (p.y - y) * k)) return [x + (p.x - x) * k, y + (p.y - y) * k]
    return [p.x, p.y]
  }
  private reel(dt: number, S: Stats) {
    const p = this.pull!
    p.t -= dt
    const k = Math.min(1, 1 - p.t / N.hook.time)
    const [x, y] = this.shore(p)
    p.foe.x = p.x + (x - p.x) * k
    p.foe.y = p.y + (y - p.y) * k
    p.foe.kx = p.foe.ky = p.foe.dashT = p.foe.wind = p.foe.bleedT = 0
    if (p.t > 0) return
    this.pull = null
    this.land(x, y, S)
  }
  private land(x: number, y: number, S: Stats) {
    // 틈은 끌기 시작한 때가 아니라 친 때부터 다시 센다
    this.call(S)
    const hit = this.within(x, y, N.r)
    this.run.events.push({ type: 'thorCall', relic: 'hook', x, y, r: N.r, hits: hit.length })
    this.strike(x, y, N.r, hit, S)
  }
}

// ===== 고리 셈 =====
const each = (p: Loop, f: (a: [number, number], b: [number, number]) => void) => p.forEach((b, i) => f(p[(i || p.length) - 1]!, b))
function area(p: Loop) {
  let s = 0
  each(p, (a, b) => (s += a[0] * b[1] - b[0] * a[1]))
  return Math.abs(s) / 2
}
function around(p: Loop) {
  let s = 0
  each(p, (a, b) => (s += Math.hypot(b[0] - a[0], b[1] - a[1])))
  return s
}
/** 고리 안이거나 테에서 pad 안에 있나 */
function inside(p: Loop, x: number, y: number, pad: number) {
  let odd = false
  let near = false
  each(p, (a, b) => {
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd
    const vx = b[0] - a[0]
    const vy = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)))
    if (Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t) < pad) near = true
  })
  return odd || near
}
