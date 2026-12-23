import * as THREE from 'three'

import { THOR_RULE, type ThorRelicId } from '../data/classes'
import type { Run, RunEvent } from '../game/run'
import { HERO_NEAR } from './draw'
import type { Ground, Storm } from './gods'
import { METER } from './land'
import { DEEP, GOLD, Marks, RISE, SHAPE, span, WALL, type Hue, type Lights, type Spot } from './marks'

/**
 * 토르의 남은 유물 셋이 벼락을 부르는 빛. 켜져 있는 것(찬 고리 · 자국 · 닫힌 고리 · 줄)은 장마다 규칙의 상태(run.thor)를 그 자리 그대로 옮기고,
 * 사건은 번쩍이고 사라지는 것(막 · 되돌아가는 벼락 · 끌린 자국)만 만든다. 벼락 자체는 gods.ts 의 Storm 이 그린다.
 */

const { gloves: GLOVES, chariot: CHARIOT, hook: HOOK } = THOR_RULE
type Loop = readonly (readonly [number, number])[]
/** 규칙이 남긴 자국의 점 */
type Print = { x: number; y: number; t: number }

/** 발밑의 찬 고리: 반지름과 굵기 (미터) */
const DIAL = { r: 0.62, wide: 0.075 }
/** 쇠장갑의 막이 서 있는 시간 (초). 받기만 했으면 짧다 */
const STAND = { called: 0.8, only: 0.55 }
/** 받은 것이 보인 뒤 벼락이 되돌아 나가기까지 (초) */
const BACK = 0.07
/** 벼락 하나에 맞은 적 가운데 줄기를 그리는 수. 다 그리면 하얗게 뭉쳐 아무것도 보이지 않는다 */
const SHOWN: Record<ThorRelicId, number> = { gloves: 3, chariot: 6, hook: 4 }
/** 두 바퀴 사이의 반과, 이웃한 토막을 겹치는 길이 (미터) */
const GAUGE = 0.17
const LAP = 0.03
/** 닫힌 고리에 빛이 차오르는 시간, 때를 넘겨 사그라드는 시간, 벼락이 친 뒤 식는 시간 (초) */
const POOL = { fill: 0.45, fade: 0.5, burst: 0.55 }
/** 고리까지의 거리를 적는 판의 한 변 (칸) */
const CELLS = 48
/** 줄을 쥔 손과 바늘이 걸린 자리의 높이 (미터) */
const HAND = 0.95
const BITE = 0.75

/** 금빛이 식어 가는 단계. 불빛이 잦아들면 파인 자국만 남는다 */
const EMBERS: readonly Hue[] = Array.from({ length: 17 }, (_, i) => GOLD.map((c) => c * (0.12 + 0.88 * (i / 16) ** 1.4)) as unknown as Hue)
const ember = (k: number) => EMBERS[Math.round(Math.max(0, Math.min(1, k)) * 16)]!

/** 고리의 테까지의 거리. 안이면 음수다 (규칙이 적이 들었는지 보는 셈과 같다) */
export function shore(loop: Loop, x: number, y: number) {
  let odd = false
  let near = Infinity
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [ax, ay] = loop[j]!
    const [bx, by] = loop[i]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd
    const [vx, vy] = [bx - ax, by - ay]
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)))
    near = Math.min(near, (x - ax - vx * t) ** 2 + (y - ay - vy * t) ** 2)
  }
  return odd ? -Math.sqrt(near) : Math.sqrt(near)
}

interface Pool {
  loop: Spot[]
  /** 판의 가운데와 한 변의 반 (미터) */
  x: number
  z: number
  half: number
  t: number
  /** 벼락이 친 뒤 지난 시간 (아직이면 음수), 때를 넘긴 뒤 지난 시간 */
  hit: number
  gone: number
}

export class Calls {
  private t = 0
  private ready = false
  /** 다 찬 순간부터 지난 시간 */
  private since = 9
  private wall: { x: number; y: number; t: number; called: boolean } | null = null
  /** 규칙의 자국. 고리를 닫으면 규칙은 자국을 버리므로 붙들어 두었다가 사그라뜨린다 */
  private trail: readonly Print[] = []
  /** 점마다 거기까지 달려온 거리 (미터): 발굽이 자리를 지킨다 */
  private readonly ran = new WeakMap<Print, number>()
  private pool: Pool | null = null
  private readonly sheet: THREE.DataTexture
  /** 끌려오는 적과, 끊긴 줄을 사그라뜨리려고 붙들어 둔 마지막 줄 */
  private pulled: { id: number; t: number } | null = null
  private line: { hand: Spot; bite: Spot; k: number } | null = null

  constructor(
    private readonly land: Ground,
    private readonly storm: Storm,
  ) {
    this.sheet = new THREE.DataTexture(new Uint16Array(CELLS * CELLS), CELLS, CELLS, THREE.RedFormat, THREE.HalfFloatType)
    this.sheet.minFilter = this.sheet.magFilter = THREE.LinearFilter
    Marks.pool.value = this.sheet
  }

  clear() {
    this.wall = this.pool = this.pulled = this.line = null
    this.trail = []
    this.ready = false
    this.since = 9
  }

  update(run: Run, events: readonly RunEvent[], dt: number) {
    const thor = run.thor
    if (!thor?.relic || run.down > 0) {
      if (this.trail.length || this.pool || this.line || this.ready) this.clear()
      return
    }
    const hero = this.land.at(run.hero.x, run.hero.y)
    this.t += dt
    this.since += dt
    if (this.wall && (this.wall.t += dt) > (this.wall.called ? STAND.called : STAND.only)) this.wall = null

    const ready = thor.charge >= 1
    if (ready && !this.ready) {
      this.since = 0
      this.storm.wave(hero.x, hero.z, DIAL.r * 1.7, 0.09, 0.34)
    }
    this.ready = ready

    for (const e of events) {
      if (e.type === 'thorCatch') this.wall = { x: e.dx, y: e.dy, t: 0, called: e.called }
      else if (e.type === 'thorLoop') this.close(e.loop)
      else if (e.type === 'thorCall') this.called(e)
      else if (e.type === 'thorLine') {
        const at = this.land.at(e.x, e.y)
        this.storm.burst(at.x, at.z, 0.5)
      } else if (e.type === 'thorPull') this.drag(e)
    }

    // 자국: 새로 디딘 점마다 거기까지 달려온 거리를 적어 둔다
    this.trail = thor.trail
    for (let i = this.trail.length - 1; i >= 0 && !this.ran.has(this.trail[i]!); i--) if (i === 0 || this.ran.has(this.trail[i - 1]!)) this.pace(i)

    const p = this.pool
    if (p) {
      p.t += dt
      if (p.hit >= 0) p.hit += dt
      else if (!thor.ring) p.gone += dt
      if (p.hit > POOL.burst || p.gone > POOL.fade) this.pool = null
    }

    if (this.pulled && (this.pulled.t += dt) > HOOK.time + 0.1) this.pulled = null
    this.fish(run)
  }
  private pace(from: number) {
    for (let i = from; i < this.trail.length; i++) {
      const [a, b] = [this.trail[i - 1], this.trail[i]!]
      this.ran.set(b, a ? this.ran.get(a)! + Math.hypot(b.x - a.x, b.y - a.y) * METER : 0)
    }
  }

  // ===== 쇠장갑 =====
  /** 불렀다. 쇠장갑은 받은 순간 막과 문양이 이미 섰다 */
  private called(e: Extract<RunEvent, { type: 'thorCall' }>) {
    const at = this.land.at(e.x, e.y)
    if (e.relic === 'hook') {
      this.pulled = null
      this.storm.sign('hook', at.x, at.z, 1.5, 1.1)
      this.storm.strike(at.x, at.z, 0.15)
      this.storm.strike(at.x, at.z - 0.1, 0.07, 0.12)
    } else if (this.pool) this.pool.hit = 0
  }
  /** 부른 벼락에 맞은 적들. 염소 수레는 저마다 하늘에서 쏟아지고, 낚싯바늘은 끌려온 놈에게서 튀고, 쇠장갑은 막에서 되돌아간다 */
  struck(by: ThorRelicId, call: { x: number; y: number }, hits: readonly { x: number; z: number }[], shooter: { x: number; z: number } | null) {
    const { storm } = this
    const from = this.land.at(call.x, call.y)
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - from.x, p.z - from.z)
    if (by === 'chariot') hits.slice(0, SHOWN.chariot).forEach((p, i) => storm.strike(p.x, p.z, 0.075, i * 0.045))
    else if (by === 'hook') for (const p of hits.filter((h) => far(h) > 0.35).slice(0, SHOWN.hook)) storm.leap(storm.on(from.x, from.z, 0.4), storm.on(p.x, p.z, 0.7), 0.035, 0.26, 0.04)
    else if (this.wall) {
      const w = this.wall
      const r = GLOVES.reach * METER
      const palm = storm.on(from.x + w.x * r, from.z + w.y * r, HAND)
      // 굵은 한 줄기가 쏜 적에게 돌아간다. 이미 쓰러졌으면 그쪽의 가장 먼 적에게, 아무도 없으면 날아온 쪽으로 나간다
      const ahead = hits.filter((p) => (p.x - from.x) * w.x + (p.z - from.z) * w.y > 0.8 * far(p)).sort((a, b) => far(b) - far(a))
      const to = shooter ?? ahead[0] ?? { x: from.x + w.x * THOR_RULE.r * METER, z: from.z + w.y * THOR_RULE.r * METER }
      storm.leap(palm, storm.on(to.x, to.z, 0.7), 0.1, 0.42, BACK)
      storm.burst(to.x, to.z, 1.1, BACK)
      for (const p of hits.filter((h) => h !== to && far(h) > r).slice(0, SHOWN.gloves)) storm.leap(palm, storm.on(p.x, p.z, 0.7), 0.028, 0.24, BACK + 0.05)
    }
  }

  // ===== 염소 수레 =====
  /** 고리가 닫혔다: 테까지의 거리를 판에 적고, 고리에 들지 못한 자국을 사그라뜨린다 */
  private close(loop: Loop) {
    const spots = loop.map(([x, y]) => this.land.at(x, y)).map(({ x, z }) => this.storm.on(x, z))
    const [xs, zs] = [spots.map((s) => s.x), spots.map((s) => s.z)]
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
    const half = Math.max(x1 - x0, z1 - z0) / 2 + CHARIOT.edge * METER + 0.2
    // 점이 많으면 하나씩 건너뛴다: 어긋나도 5센티미터 안이다
    const rim = spots.filter((_, i) => spots.length < 40 || i % 2 === 0).map((s): [number, number] => [s.x, s.z])
    const to = this.sheet.image.data as Uint16Array
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) to[j * CELLS + i] = THREE.DataUtils.toHalfFloat(shore(rim, x + (((i + 0.5) / CELLS) * 2 - 1) * half, z + (((j + 0.5) / CELLS) * 2 - 1) * half))
    this.sheet.needsUpdate = true
    this.pool = { loop: spots, x, z, half, t: 0, hit: -1, gone: 0 }
    const left = this.trail.slice(0, Math.max(0, this.trail.length - loop.length + 1))
    if (left.length > 1) this.storm.add(0.45, (lights, k) => this.ruts(lights, left, 1 - k))
  }
  /** 자국의 점들을 잇는 두 줄 */
  private ruts(to: Lights, trail: readonly Print[], k: number) {
    for (let i = 1; i < trail.length; i++) {
      const [a, b] = [trail[i - 1]!, trail[i]!]
      const age = b.t / CHARIOT.keep
      this.rut(to, this.land.at(a.x, a.y), this.land.at(b.x, b.y), this.ran.get(a) ?? 0, ember(age * k), Math.min(1, age * 6) * k)
    }
  }
  private rut(to: Lights, a: { x: number; z: number }, b: { x: number; z: number }, from: number, hue: Hue, alpha: number) {
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const half = Math.hypot(dx, dz) / 2 + LAP
    to.ground.add({ ...this.storm.on((a.x + b.x) / 2, (a.z + b.z) / 2, 0.05), turn: Math.atan2(dz, dx), w: half, h: GAUGE + 0.12, shape: [SHAPE.rut, half, GAUGE, from - LAP], hue, alpha, near: 0.3 })
  }
  private water(to: Lights, p: Pool) {
    const flash = p.hit < 0 ? 0 : (1 - p.hit / POOL.burst) ** 2
    const left = p.hit < 0 ? 1 - p.gone / POOL.fade : Math.min(1, (1 - p.hit / POOL.burst) * 1.6)
    const full = 1 - (1 - Math.min(1, p.t / POOL.fill)) ** 2
    // 아직 부를 수 없으면 고리는 닫힌 채 어둡게 기다린다
    const k = left * (this.ready || p.hit >= 0 ? 1 : 0.45)
    const side = p.half - 0.12 * (Marks.pen.value - 1)
    to.ground.add({ x: p.x, y: this.land.height(p.x, p.z) + 0.05, z: p.z, w: side, h: side, shape: [SHAPE.pool, full, CHARIOT.edge * METER, flash], hue: GOLD, alpha: k, near: 0.25 })
    let ran = 0
    p.loop.forEach((b, i) => {
      const a = p.loop[(i || p.loop.length) - 1]!
      this.rut(to, a, b, ran, p.t < 0.18 || flash > 0.3 ? EMBERS[16]! : ember(0.82), left)
      ran += Math.hypot(b.x - a.x, b.z - a.z)
    })
    const size = Math.max(0.6, Math.min(1.5, (p.half - CHARIOT.edge * METER) * 0.62))
    this.storm.lit(to, 'chariot', p.x, p.z, size, Math.max(flash, 0.34 * full) * left)
  }

  // ===== 낚싯바늘 =====
  /** 줄의 두 끝을 규칙에서 읽는다. 끌려오는 동안에는 규칙의 줄이 비므로 끌려오는 적을 따라간다 */
  private fish(run: Run) {
    const l = run.thor!.line
    const id = l?.id ?? this.pulled?.id
    const f = id === undefined ? undefined : run.foes.find((o) => o.id === id)
    const was = this.line
    this.line = null
    if (f) {
      const [h, b] = [this.land.at(run.hero.x, run.hero.y), this.land.at(f.x, f.y)]
      const d = Math.hypot(b.x - h.x, b.z - h.z) || 1
      this.line = { hand: this.storm.on(h.x + ((b.x - h.x) / d) * 0.2, h.z + ((b.z - h.z) / d) * 0.2, HAND), bite: this.storm.on(b.x, b.z, BITE), k: l ? l.k : 1 }
    } else if (was && was.k < 1) this.storm.add(0.22, (to, k) => this.cord(to, was.hand, was.bite, was.k * (1 - k), 0, 1 - k))
  }
  private cord(to: Lights, hand: Spot, bite: Spot, k: number, hot: number, alpha: number) {
    const { half, ...mid } = span(...(hand.x < bite.x ? ([hand, bite] as const) : ([bite, hand] as const)))
    const sag = 0.55 * (1 - k) * Math.min(1, half)
    to.air.add({ ...mid, w: half, h: sag + 0.28, shape: [SHAPE.cord, half, sag, hot], hue: GOLD, alpha, near: this.storm.under(mid, 2.3) })
  }
  /** 끌려온 자리에 파인 자국: 끌리는 것은 눈 깜짝할 새라, 어디서 어디로 왔는지 조금 더 남긴다 */
  private drag(e: Extract<RunEvent, { type: 'thorPull' }>) {
    this.pulled = { id: e.id, t: 0 }
    const [a, b] = [this.land.at(e.x, e.y), this.land.at(e.x2, e.y2)]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const d = Math.hypot(dx, dz)
    if (d < 0.05) return
    const life = 1.3
    this.storm.add(life, (to, k) => {
      const half = (d / 2) * Math.min(1, (k * life) / e.t)
      for (const side of [-0.17, 0, 0.17]) {
        const at = this.storm.on(a.x + (dx / d) * half - (dz / d) * side, a.z + (dz / d) * half + (dx / d) * side, 0.05)
        to.ground.add({ ...at, turn: Math.atan2(dz, dx), w: half, h: 0.12, shape: [SHAPE.streak, half, side ? 0.045 : 0.07, 0], hue: ember(1 - k), alpha: Math.min(1, (1 - k) * 3), near: 0.32 })
      }
    })
  }

  // ===== 그리기 =====
  draw(to: Lights, run: Run) {
    const thor = run.thor
    if (!thor?.relic) return
    const { x, z } = this.land.at(run.hero.x, run.hero.y)
    const foot = this.storm.on(x, z, 0.05)
    if (this.pool) this.water(to, this.pool)
    if (thor.relic === 'chariot') {
      this.ruts(to, thor.trail, 1)
      const last = thor.trail[thor.trail.length - 1]
      if (last && Math.hypot(last.x - run.hero.x, last.y - run.hero.y) > 1) this.rut(to, this.land.at(last.x, last.y), { x, z }, this.ran.get(last) ?? 0, EMBERS[16]!, 1)
    }

    // 발밑의 고리: 차오르다, 다 차면 한 번 번쩍이고 켜져 있다
    const glow = this.ready ? 0.62 + 0.08 * Math.sin(this.t * 5) + 0.9 * Math.max(0, 1 - this.since / 0.35) : 0.5
    to.ground.add({ ...foot, w: DIAL.r + 0.25, h: DIAL.r + 0.25, shape: [SHAPE.dial, DIAL.r, DIAL.wide, thor.charge], hue: GOLD, alpha: Math.min(1, glow + 0.2), near: 2.2 })

    if (this.line) {
      const { hand, bite, k } = this.line
      const hot = k * (this.ready || this.pulled ? 1 : 0.6)
      this.cord(to, hand, bite, k, hot, 1)
      to.air.add({ ...bite, w: 0.34, h: -0.34, shape: [SHAPE.emblem, 3, 0.34, 0.45 + 0.5 * hot], hue: GOLD, near: this.storm.under(bite, 2.3) })
    }
    const w = this.wall
    if (w) {
      const r = GLOVES.reach * METER
      const turn = Math.atan2(w.y, w.x)
      const k = w.t / (w.called ? STAND.called : STAND.only)
      const alpha = w.called ? 1 : 0.7
      to.ground.add({ ...foot, turn, w: r + 1.5, h: r + 1.5, shape: [SHAPE.echo, r, WALL.half, k], hue: GOLD, alpha, near: 2.2 })
      to.air.add({ ...foot, w: r + 0.1, h: r * DEEP + WALL.tall * RISE + 0.1, shape: [SHAPE.wall, turn, r, k], hue: GOLD, alpha, near: HERO_NEAR - 0.6 })
      // 막 앞에 편 손이 선다: 받았다
      const palm = this.storm.on(x + w.x * r, z + w.y * r, 0.85)
      to.air.add({ ...palm, w: 0.5, h: -0.5, shape: [SHAPE.emblem, 1, 0.5, Math.max(0, 1 - k * 1.3) * (w.called ? 1 : 0.75)], hue: GOLD, alpha: Math.min(1, (1 - k) * 2), near: this.storm.under(palm, 2.6) })
    }
  }
}
