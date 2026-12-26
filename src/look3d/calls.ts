import * as THREE from 'three'

import { THOR_RULE, type ThorRelicId } from '../data/classes'
import type { Run, RunEvent } from '../game/run'
import type { Ground, Sheets, Storm } from './gods'
import { METER } from './land'
import { DEEP, GOLD, Marks, RISE, SHAPE, span, WALL, type Hue, type Spot } from './marks'

/**
 * 토르의 남은 유물 셋이 벼락을 부르는 빛. 켜져 있는 것(찬 고리 · 자국 · 닫힌 고리 · 줄)은 장마다 규칙의 상태(run.thor)를 그대로 옮기고,
 * 사건은 번쩍이고 사라지는 것(막 · 되돌아가는 벼락 · 끌린 자국)만 만든다. 벼락 자체는 gods.ts 의 Storm 이 그린다.
 * 맞는 자리(막 · 자국 · 닫힌 고리 · 줄이 걸린 데)는 규칙의 자리 그대로고, 몸에 붙은 것(찬 고리 · 줄을 쥔 손)만 그려진 몸에 맞춘다.
 * 셋 다 부르면 하늘에서 굵은 벼락이 떨어지고, 그 앞에 무엇이 벼락을 불렀는지(받았다 · 고리가 닫혔다 · 줄이 당겨졌다)가 먼저 보인다.
 */

const { gloves: GLOVES, chariot: CHARIOT } = THOR_RULE
type Loop = readonly (readonly [number, number])[]
/** 규칙이 남긴 자국의 점 */
type Print = { x: number; y: number; t: number }

/** 발밑의 찬 고리: 반지름과 굵기 (미터) */
const DIAL = { r: 0.62, wide: 0.075 }
/** 쇠장갑의 막이 서 있는 시간 (초). 받기만 했으면 짧다 */
const STAND = { called: 0.7, only: 0.5 }
/** 받은 것이 보인 뒤 벼락이 되돌아 나가기까지, 고리가 닫힌 것이 보인 뒤 벼락이 떨어지기까지 (초). 규칙은 두 가지를 한 걸음에 셈할 때가 많다 */
const BACK = 0.09
const SPLIT = 0.15
/** 막 앞에 서는 편 손: 크기의 반과, 막에서 더 나간 거리, 등 뒤에서 받을 때 머리 위로 올리는 높이 (미터) */
const PALM = { size: 0.72, out: 0.36, up: 0.5 }
/** 코앞에서 받은 적이 벼락이 칠 때 밀려나 있는 거리와, 되돌아가는 굵은 벼락이 화면에서 적어도 보이는 길이 (미터). 손에 가리는 만큼이 0.6이다 */
const THROWN = 2.3
const SEEN = 1.4
/** 벼락 하나에 맞은 적 가운데 줄기를 그리는 수. 다 그리면 하얗게 뭉쳐 아무것도 보이지 않는다 */
const SHOWN: Record<ThorRelicId, number> = { gloves: 3, chariot: 6, hook: 4 }
/** 두 바퀴 사이의 반과, 이웃한 토막을 겹치는 길이 (미터) */
const GAUGE = 0.17
const LAP = 0.03
/** 닫힌 고리에 빛이 차오르는 시간, 때를 넘겨 사그라드는 시간, 벼락이 친 뒤 식는 시간 (초) */
const POOL = { fill: 0.45, fade: 0.5, burst: 0.55 }
/** 고리까지의 거리를 적는 판의 한 변 (칸) */
const CELLS = 36
/** 줄을 쥔 손과 바늘이 걸린 자리의 높이 (미터) */
const HAND = 0.95
const BITE = 0.75

/** 금빛이 식어 가는 단계. 불빛이 잦아들면 파인 자국만 남는다 */
const EMBERS: readonly Hue[] = Array.from({ length: 17 }, (_, i) => GOLD.map((c) => c * (0.12 + 0.88 * (i / 16) ** 1.4)) as unknown as Hue)
const ember = (k: number) => EMBERS[Math.round(Math.max(0, Math.min(1, k)) * 16)]!
/** 고리가 닫히는 순간과 치는 순간의 흰 불빛 */
const BLAZE: Hue = [3.4, 2.7, 1.5]
const blaze = (k: number, cold: Hue): Hue => [cold[0] + (BLAZE[0] - cold[0]) * k, cold[1] + (BLAZE[1] - cold[1]) * k, cold[2] + (BLAZE[2] - cold[2]) * k]

/** 고리의 테까지의 거리. 안이면 음수다 (규칙이 적이 들었는지 보는 셈과 같다). 고리가 닫히는 장에 수만 토막을 재므로 배열을 풀거나 새로 만들지 않는다 */
export function shore(loop: Loop, x: number, y: number) {
  let odd = false
  let near = Infinity
  let a = loop[loop.length - 1]!
  for (let i = 0; i < loop.length; i++) {
    const b = loop[i]!
    const px = x - a[0]
    const py = y - a[1]
    const vx = b[0] - a[0]
    const vy = b[1] - a[1]
    if (py < 0 !== b[1] > y && px < (vx * py) / vy) odd = !odd
    const along = (px * vx + py * vy) / (vx * vx + vy * vy || 1)
    const t = along < 0 ? 0 : along > 1 ? 1 : along
    const dx = px - vx * t
    const dy = py - vy * t
    const d = dx * dx + dy * dy
    if (d < near) near = d
    a = b
  }
  return odd ? -Math.sqrt(near) : Math.sqrt(near)
}

/** 선 막: 받은 쪽(길이 1)과 지난 시간 */
interface Wall {
  x: number
  y: number
  t: number
  called: boolean
}
const stand = (w: Wall) => (w.called ? STAND.called : STAND.only)

interface Pool {
  loop: Spot[]
  /** 판의 가운데와 높이(테가 지나는 땅의 가운데), 한 변의 반 (미터) */
  x: number
  y: number
  z: number
  half: number
  /** 테에서 가장 깊은 안쪽까지 */
  deep: number
  t: number
  /** 벼락이 친 뒤 지난 시간: 곧 칠 것이면 음수, 아직 부르지 않았으면 null */
  hit: number | null
  /** 때를 넘긴 뒤 지난 시간 */
  gone: number
}

export class Calls {
  private t = 0
  private ready = false
  /** 방금 다 찼다: 다음에 그릴 때 발밑의 고리에서 빛이 한 번 퍼진다 */
  private filled = false
  /** 다 찬 순간부터, 줄이 새로 걸린 순간부터 지난 시간 */
  private since = 9
  private snag = 9
  /** 벼락을 부른 막과 막기만 한 막을 하나씩 따로 세운다: 부른 막이 바로 뒤의 막기에 덮이지 않는다 */
  private walls: Wall[] = []
  /** 방금 부른 벼락을 늦추는 시간 (초). 함께 튀는 번개도 이만큼 늦춘다 */
  hold = 0
  /** 규칙의 자국. 고리를 닫으면 규칙은 자국을 버리므로 붙들어 두었다가 사그라뜨린다 */
  private trail: readonly Print[] = []
  /** 점마다 거기까지 달려온 거리 (미터): 발굽이 자리를 지킨다 */
  private readonly ran = new WeakMap<Print, number>()
  private pool: Pool | null = null
  private readonly sheet: THREE.DataTexture
  /** 끌려오는 적과 놓을 때 (규칙의 시계: 유물을 주워 규칙이 멈춘 동안에는 흐르지 않는다). 그리고 끊긴 줄을 사그라뜨리려고 붙들어 둔 마지막 줄 */
  /** 끌려오는 적과, 지금까지 끌려온 자리 */
  private pulled: { id: number; until: number; at: { x: number; z: number } } | null = null
  private line: { hand?: Spot; bite: Spot; k: number } | null = null

  constructor(
    private readonly land: Ground,
    private readonly storm: Storm,
  ) {
    this.sheet = new THREE.DataTexture(new Uint16Array(CELLS * CELLS), CELLS, CELLS, THREE.RedFormat, THREE.HalfFloatType)
    this.sheet.minFilter = this.sheet.magFilter = THREE.LinearFilter
    Marks.pool.value = this.sheet
    // 첫 고리가 닫히는 장이 멎지 않게, 거리를 재는 길을 여기서 데워 둔다
    for (let k = 0; k < 4; k++) this.survey(Array.from({ length: 40 }, (_, i) => [Math.cos(i * 0.157) * 2, Math.sin(i * 0.157) * 2]), 0, 0, 5)
  }

  clear() {
    this.pool = this.pulled = this.line = null
    this.walls = []
    this.trail = []
    this.ready = this.filled = false
    this.since = this.snag = 9
  }

  update(run: Run, events: readonly RunEvent[], dt: number) {
    const thor = run.thor
    if (!thor?.relic || run.down > 0) {
      this.clear()
      return
    }
    this.t += dt
    this.since += dt
    this.snag += dt
    for (const w of this.walls) w.t += dt
    this.walls = this.walls.filter((w) => w.t < stand(w))

    const ready = thor.charge >= 1
    if (ready && !this.ready) {
      this.since = 0
      this.filled = true
    }
    this.ready = ready

    for (const e of events) {
      if (e.type === 'thorCatch') this.walls = [{ x: e.dx, y: e.dy, t: 0, called: e.called }, ...this.walls.filter((w) => w.called !== e.called)]
      else if (e.type === 'thorLoop') this.close(e.loop)
      else if (e.type === 'thorCall') this.called(e)
      else if (e.type === 'thorLine') {
        const at = this.land.at(e.x, e.y)
        this.snag = 0
        this.storm.burst(at.x, at.z, 0.5)
      } else if (e.type === 'thorPull') this.drag(e, run.t)
    }

    // 자국: 새로 디딘 점마다 거기까지 달려온 거리를 적어 둔다
    this.trail = thor.trail
    for (let i = this.trail.length - 1; i >= 0 && !this.ran.has(this.trail[i]!); i--) if (i === 0 || this.ran.has(this.trail[i - 1]!)) this.pace(i)

    const p = this.pool
    if (p) {
      p.t += dt
      if (p.hit !== null) p.hit += dt
      else if (!thor.ring) p.gone += dt
      if ((p.hit ?? 0) > POOL.burst || p.gone > POOL.fade) this.pool = null
    }

    if (this.pulled && run.t > this.pulled.until) this.pulled = null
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
    this.hold = e.relic === 'gloves' ? BACK : 0
    if (e.relic === 'hook') {
      // 줄은 벼락이 되어 사라진다: 끊긴 줄처럼 늘어지지 않는다. 파인 자국은 벼락이 떨어진 자리에서 끝난다
      if (this.pulled) Object.assign(this.pulled.at, { x: at.x, z: at.z })
      this.pulled = this.line = null
      this.storm.strike(at.x, at.z, 0.28)
      this.storm.strike(at.x, at.z - 0.1, 0.16, 0.14)
      this.storm.shock(at.x, at.z, 2.6, 0.4, 0.6, GOLD)
    } else if (this.pool) {
      this.hold = Math.max(0, SPLIT - this.pool.t)
      this.pool.hit = -this.hold
    }
  }
  /** 부른 벼락에 맞은 적들. 염소 수레는 저마다 하늘에서 쏟아지고, 낚싯바늘은 끌려온 놈에게서 튀고, 쇠장갑은 막에서 되돌아가 쏜 적에게 떨어진다 */
  struck(by: ThorRelicId, call: { x: number; y: number }, hits: readonly { x: number; z: number }[], shooter: { x: number; z: number } | null) {
    const { storm } = this
    const from = this.land.at(call.x, call.y)
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - from.x, p.z - from.z)
    if (by === 'chariot') {
      // 맞은 적이 모두 주인공에게 가려 있으면(드물다) 그래도 친다: 벼락이 없으면 부른 것이 보이지 않는다
      const open = hits.filter((p) => storm.open(p))
      ;(open.length ? open : hits).slice(0, SHOWN.chariot).forEach((p, i) => storm.strike(p.x, p.z, 0.16, this.hold + i * 0.045))
    } else if (by === 'hook') for (const p of hits.filter((h) => far(h) > 0.35).slice(0, SHOWN.hook)) storm.leap(storm.on(from.x, from.z, 0.4), storm.on(p.x, p.z, 0.7), 0.09, 0.4, 0.04)
    else {
      const w = this.walls.find((o) => o.called)
      if (!w) return
      const r = GLOVES.reach * METER
      const palm = this.palm(from, w)
      // 굵은 한 줄기가 쏜 적에게 돌아간다. 규칙은 쏜 적이 벼락 밖에 있을 때만 그 자리를 알려 주므로(shooter), 안에 있으면 맞은 적 가운데 받은 쪽과 가장 나란한 적으로 본다. 아무도 없으면 날아온 쪽으로 나간다
      const along = (p: { x: number; z: number }) => ((p.x - from.x) * w.x + (p.z - from.z) * w.y) / (far(p) || 1)
      const foe = shooter ?? hits.filter((p) => along(p) > 0.8).sort((a, b) => along(b) - along(a))[0]
      const out = foe ? far(foe) : THOR_RULE.r * METER
      // 떨어져 있는 적에게는 곧장, 코앞의 적은 날아온 쪽으로 밀려난다
      const [u, v] = foe && out > THROWN ? [(foe.x - from.x) / out, (foe.z - from.z) / out] : [w.x, w.y]
      const spot = (d: number, up = 0) => storm.on(from.x + u * d, from.z + v * d, up)
      // 굵은 줄기는 적을 꿰뚫고, 손 밖으로 드러날 때까지 나간다: 화면의 위아래로는 땅이 납작해 더 멀리 가야 보인다
      let long = Math.max(out, THROWN)
      while (long < 6 && span(palm, spot(long, 0.7)).half * 2 < SEEN) long += 0.1
      storm.leap(palm, spot(long, 0.7), 0.2, 0.5, BACK, -9, true)
      // 하늘에서는 그 적에게 떨어진다. 주인공의 등 바로 뒤면 그 너머의 가장 가까운 자리다. 벼락이 떨어질 때 주인공은 그쪽으로 한 걸음 더 가 있다
      let fall = foe ? Math.max(out, THROWN) : long
      while (fall < 6 && !storm.open(spot(fall - 0.8))) fall += 0.1
      const { x, z } = spot(fall)
      storm.strike(x, z, 0.24, BACK + 0.06)
      for (const p of hits.filter((h) => h !== foe && far(h) > r).slice(0, SHOWN.gloves)) storm.leap(palm, storm.on(p.x, p.z, 0.7), 0.08, 0.38, BACK + 0.05)
    }
  }
  /** 편 손이 서는 자리 */
  private palm(at: { x: number; z: number }, w: Wall) {
    const r = GLOVES.reach * METER + PALM.out
    return this.storm.on(at.x + w.x * r, at.z + w.y * r, HAND + PALM.up * Math.max(0, -w.y))
  }

  // ===== 염소 수레 =====
  /** 고리가 닫혔다: 테까지의 거리를 판에 적고, 고리에 들지 못한 자국을 사그라뜨린다 */
  private close(loop: Loop) {
    const spots = loop.map(([x, y]) => this.land.at(x, y)).map(({ x, z }) => this.storm.on(x, z))
    const [xs, zs] = [spots.map((s) => s.x), spots.map((s) => s.z)]
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
    // 벼락이 닿는 테가 판의 맨 가장자리 칸에 걸리지 않게 여유를 둔다: 거기서는 거리가 더 늘지 않아 테가 번진다
    const half = Math.max(x1 - x0, z1 - z0) / 2 + CHARIOT.edge * METER + 0.45
    const deep = this.survey(spots.map((s): [number, number] => [s.x, s.z]), x, z, half)
    this.pool = { loop: spots, x, y: spots.reduce((sum, s) => sum + s.y / spots.length, 0.05), z, half, deep, t: 0, hit: null, gone: 0 }
    const left = this.trail.slice(0, Math.max(0, this.trail.length - loop.length + 1))
    if (left.length > 1) this.storm.add(0.45, (lights, k) => this.ruts(lights, left, 1 - k))
  }
  /** (x, z)에서 half 까지의 칸마다 고리까지의 거리를 판에 적고, 테에서 가장 깊은 안쪽까지의 거리를 돌려준다 */
  private survey(rim: Loop, x: number, z: number, half: number) {
    const to = this.sheet.image.data as Uint16Array
    const at = (i: number) => (((i + 0.5) / CELLS) * 2 - 1) * half
    let deep = 0
    for (let j = 0; j < CELLS; j++)
      for (let i = 0; i < CELLS; i++) {
        const d = shore(rim, x + at(i), z + at(j))
        deep = Math.max(deep, -d)
        to[j * CELLS + i] = THREE.DataUtils.toHalfFloat(d)
      }
    this.sheet.needsUpdate = true
    return deep
  }
  /** 자국의 점들을 잇는 두 줄 */
  private ruts(to: Sheets, trail: readonly Print[], k: number) {
    for (let i = 1; i < trail.length; i++) {
      const [a, b] = [trail[i - 1]!, trail[i]!]
      const age = b.t / CHARIOT.keep
      this.rut(to, this.land.at(a.x, a.y), this.land.at(b.x, b.y), this.ran.get(a) ?? 0, ember(age * k), Math.min(1, age * 6) * k)
    }
  }
  private rut(to: Sheets, a: { x: number; z: number }, b: { x: number; z: number }, from: number, hue: Hue, alpha: number) {
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const half = Math.hypot(dx, dz) / 2 + LAP
    to.ground.add({ ...this.storm.on((a.x + b.x) / 2, (a.z + b.z) / 2, 0.05), turn: Math.atan2(dz, dx), w: half, h: GAUGE + 0.12, shape: [SHAPE.rut, half, GAUGE, from - LAP], hue, alpha, near: 0.3, mine: true })
  }
  private water(to: Sheets, p: Pool) {
    // 친 뒤 식어 간 정도 (0~1). 아직 치지 않았으면 0이다
    const cool = Math.max(0, p.hit ?? 0) / POOL.burst
    const flash = p.hit !== null && p.hit >= 0 ? (1 - cool) ** 2 : 0
    const left = p.hit === null ? 1 - p.gone / POOL.fade : Math.min(1, (1 - cool) * 1.6)
    const full = 1 - (1 - Math.min(1, p.t / POOL.fill)) ** 2
    // 아직 부를 수 없으면 고리는 닫힌 채 어둡게 기다린다
    const k = left * (this.ready || p.hit !== null ? 1 : 0.45)
    const side = p.half - 0.12 * (Marks.pen.value - 1)
    to.ground.add({ x: p.x, y: p.y, z: p.z, w: side, h: side, shape: [SHAPE.pool, full * Math.max(4.2, p.deep + 0.3), CHARIOT.edge * METER, flash], hue: GOLD, alpha: k, near: 0.25 })
    // 닫히는 순간 테가 하얗게 달아올랐다 식는다
    const rim = blaze(Math.max(0, 1 - p.t / 0.3, flash * 0.6), ember(0.82))
    let ran = 0
    p.loop.forEach((b, i) => {
      const a = p.loop[(i || p.loop.length) - 1]!
      this.rut(to, a, b, ran, rim, left)
      ran += Math.hypot(b.x - a.x, b.z - a.z)
    })
    const size = Math.max(0.6, Math.min(1.5, (p.half - CHARIOT.edge * METER) * 0.62))
    this.storm.lit(to, 'chariot', p.x, p.z, size, flash ? left : 0.34 * full * left)
  }

  // ===== 낚싯바늘 =====
  /** 줄이 걸린 자리와 팽팽한 정도를 규칙에서 읽는다. 끌려오는 동안에는 규칙의 줄이 비므로 끌려오는 적을 따라간다. 쥔 손은 그릴 때 몸에서 찾고, 끊긴 줄은 마지막으로 그린 손에서 늘어진다 */
  private fish(run: Run) {
    const l = run.thor!.line
    const id = l?.id ?? this.pulled?.id
    const f = id === undefined ? undefined : run.foes.find((o) => o.id === id)
    const was = this.line
    this.line = null
    if (f) {
      const { x, z } = this.land.at(f.x, f.y)
      if (!l) Object.assign(this.pulled!.at, { x, z })
      this.line = { hand: was?.hand, bite: this.storm.on(x, z, BITE), k: l ? l.k : 1 }
    } else if (was?.hand) {
      const { hand, bite, k: tight } = was
      this.storm.add(0.22, (to, k) => this.cord(to, hand, bite, tight * (1 - k), 0.6 * tight * (1 - k), 1 - k))
    }
  }
  /** 몸에서 걸린 적 쪽으로 조금 내민 손 */
  private grip(body: { x: number; z: number }, bite: Spot) {
    const [dx, dz] = [bite.x - body.x, bite.z - body.z]
    const d = Math.hypot(dx, dz) || 1
    return this.storm.on(body.x + (dx / d) * 0.2, body.z + (dz / d) * 0.2, HAND)
  }
  private cord(to: Sheets, hand: Spot, bite: Spot, k: number, hot: number, alpha: number) {
    const { half, ...mid } = span(...(hand.x < bite.x ? ([hand, bite] as const) : ([bite, hand] as const)))
    // 줄은 화면의 아래로 처진다: 위아래로 선 줄은 옆으로 불룩해지지 않는다
    const sag = 0.55 * (1 - k) * Math.min(1, half) * Math.cos(mid.turn)
    to.tell.add({ ...mid, w: half, h: sag + 0.28 * Marks.pen.value, shape: [SHAPE.cord, half, sag, hot], hue: GOLD, alpha, near: this.storm.under(mid, 2.3), mine: true })
  }
  /** 끌려온 자리에 파인 자국: 끌리는 것은 눈 깜짝할 새라, 어디서 어디로 왔는지 조금 더 남긴다. 그동안 주인공이 걷는 만큼 떨어질 자리도 옮겨 가므로, 끌려오는 적을 따라 긋는다 */
  private drag(e: Extract<RunEvent, { type: 'thorPull' }>, now: number) {
    const a = this.land.at(e.x, e.y)
    const at = { x: a.x, z: a.z }
    this.pulled = { id: e.id, until: now + e.t + 0.1, at }
    this.storm.add(1.3, (to, k) => {
      const [dx, dz] = [at.x - a.x, at.z - a.z]
      const d = Math.hypot(dx, dz)
      if (d < 0.05) return
      const half = d / 2
      for (const side of [-0.17, 0, 0.17]) {
        const mid = this.storm.on(a.x + dx / 2 - (dz / d) * side, a.z + dz / 2 + (dx / d) * side, 0.05)
        to.ground.add({ ...mid, turn: Math.atan2(dz, dx), w: half, h: 0.12, shape: [SHAPE.streak, half, side ? 0.045 : 0.07, 0], hue: ember(1 - k), alpha: Math.min(1, (1 - k) * 3), near: 0.32 })
      }
    })
  }

  // ===== 그리기 =====
  /** body 는 그려진 몸이 선 자리: 발밑의 고리와 줄을 쥔 손만 거기에 맞춘다. 막과 자국은 규칙이 셈하는 자리에 선다 */
  draw(to: Sheets, run: Run, body: { x: number; z: number }) {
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
    if (this.filled) this.storm.wave(body.x, body.z, DIAL.r * 1.7, 0.09, 0.34)
    this.filled = false
    const glow = this.ready ? 0.62 + 0.08 * Math.sin(this.t * 5) + 0.9 * Math.max(0, 1 - this.since / 0.35) : 0.5
    const rim = DIAL.r + DIAL.wide * 4 * Marks.pen.value
    to.dial.add({ ...this.storm.on(body.x, body.z, 0.05), w: rim, h: rim, shape: [SHAPE.dial, DIAL.r, DIAL.wide, thor.charge], hue: GOLD, alpha: Math.min(1, glow + 0.2), near: 2.2, mine: true })

    if (this.line) {
      const { bite, k } = this.line
      const hand = (this.line.hand = this.grip(body, bite))
      // 막 걸린 순간에는 줄이 한 번 번쩍인다
      const hot = Math.max(k * (this.ready || this.pulled ? 1 : 0.6), 1 - this.snag / 0.25)
      this.cord(to, hand, bite, k, hot, 1)
      this.storm.hang(to, 'hook', bite, 0.34, 0.45 + 0.5 * hot, 2.3)
    }
    // 막 앞에 편 손이 선다: 받았다. 막이 둘이면 벼락을 부른 쪽에만 선다
    const caught = this.walls.find((w) => w.called) ?? this.walls[0]
    for (const w of this.walls) {
      const r = GLOVES.reach * METER
      const k = w.t / stand(w)
      to.tell.add({ ...foot, w: r + 0.1, h: r * DEEP + WALL.tall * RISE + 0.1, shape: [SHAPE.wall, Math.atan2(w.y, w.x), r, k], hue: GOLD, alpha: w.called ? 1 : 0.7, near: this.storm.under(foot) })
      if (w === caught) this.storm.hang(to, 'gloves', this.palm({ x, z }, w), PALM.size, 0.6 + (w.called ? 0.4 : 0.1) * Math.max(0, 1 - w.t / 0.12), 2.6, Math.min(1, (1 - k) * 2.5))
    }
  }
}
