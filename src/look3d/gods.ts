import * as THREE from 'three'

import type { ThorRelicId } from '../data/classes'
import type { Run, RunEvent } from '../game/run'
import { Calls } from './calls'
import { HERO_NEAR, type Painter } from './draw'
import { drawEmblem } from './emblem'
import { METER, type Land } from './land'
import { BODY, DEEP, GOLD, Marks, RISE, SHAPE, SIGNS, span, type Hue, type Lights, type Sign, type Spot } from './marks'
import { rng } from './models/clay'

/**
 * 토르의 빛: 토르가 되는 순간의 번개, 그 뒤의 오라, 둘레를 치는 천둥 · 튀는 번개 · 충격파. 남은 유물 셋의 빛은 calls.ts 가 맡는다.
 * 튀는 번개와 충격파는 유물(묠니르 · 아이기스)의 것이라 토르가 되기 전에도 그린다.
 * 규칙의 상태와 사건을 읽기만 한다. 켜져 있는 빛은 장마다 상태를 보고 그리고, 사건은 잠깐 번쩍이는 빛만 만든다.
 *
 * 끼우는 법 (night.ts)
 *   const gods = new Gods(painter, land)   // painter.warm() 보다 먼저: 셰이더를 함께 미리 옮긴다
 *   gods.update(run, events, dt)           // 규칙이 한 걸음 나아간 뒤마다
 *   gods.draw(run, body)                   // 장마다 한 번, painter.draw 앞. body 는 feel.draw 에 넘기는 것과 같은 값
 */

/** 규칙의 자리를 땅 위의 점으로 옮기는 것만 있으면 된다 */
export type Ground = Pick<Land, 'at' | 'height'>
/** 그려진 주인공이 선 자리 (미터). 보는 쪽은 쓰지 않지만, feel.draw 에 넘기는 값을 그대로 받는다 */
export interface Stand {
  x: number
  y: number
  z: number
  yaw?: number
}
/** 토르의 빛만 담는 판 둘. 주인공 뒤의 그늘(그리는 차례 3)과 예고 · 베기를 담은 판(4 · 5)보다 먼저 그린다: 그늘이 몸과 빛 사이를 어둡게 떼어 놓고, 토르의 빛은 어느 것도 예고 위를 덮지 않는다 */
export type Sheets = Pick<Lights, 'ground' | 'air'>
const newSheets = (): Sheets => ({ ground: new Marks(true, 448, 2.2, 1), air: new Marks(false, 448, 2.6, 1) })

// ===== 문양 판 =====
/** 빛으로 켜는 문양 넷을 한 판에 늘어놓는다 */
function signPlate() {
  const side = 256
  const c = document.createElement('canvas')
  c.width = side * SIGNS.length
  c.height = side
  const g = c.getContext('2d')!
  g.fillRect(0, 0, c.width, c.height)
  SIGNS.forEach((id, i) => drawEmblem(g, id, side * (i + 0.5), side / 2, side * 0.37, { color: '#fff', width: 11 }))
  const t = new THREE.CanvasTexture(c)
  t.flipY = false
  return t
}

// ===== 번쩍이고 사라지는 빛 =====
/** 하늘에서 치는 번개의 길이 (미터): 화면 맨 아래에 쳐도 위쪽 끝이 화면 밖이다 */
const SKY = 20
/** 한꺼번에 살아 있는 빛의 수. 넘으면 새로 만들지 않는다 (넓은 화면의 가장 붐비는 싸움이 90쯤이다) */
const MOST = 128
/** 주인공의 발치에서 이만큼까지 당긴 것은 주인공이 두른 짙은 테의 뒤에 있다 */
const BEHIND = HERO_NEAR - 0.75
/** 저절로 나오는 작은 빛. 벼락을 부르는 데 쓰이는 고리와 줄보다 어두워야 그것들이 먼저 읽힌다 */
const DIM = GOLD.map((c) => c * 0.42) as unknown as Hue

export class Storm {
  private flashes: { t: number; life: number; draw: (to: Sheets, k: number) => void }[] = []
  private hero = { x: 0, z: 0 }
  private body = { z: 0 }
  private readonly dice = rng(276)

  constructor(readonly land: Ground) {}

  /** hero 는 주인공의 자리: 번개가 얼굴을 비켜 가게 한다 */
  update(dt: number, hero: { x: number; z: number }) {
    this.hero = this.body = hero
    for (const f of this.flashes) f.t += dt
    this.flashes = this.flashes.filter((f) => f.t < f.life)
  }
  /** 이번 장에 그려진 몸이 선 자리: 번개와 막과 줄은 그 뒤에 선다. 다른 것을 그리기 전에 알린다 */
  stand(body: { z: number }) {
    this.body = body
  }
  draw(to: Sheets) {
    for (const f of this.flashes) if (f.t >= 0) f.draw(to, f.t / f.life)
  }
  clear() {
    this.flashes = []
  }
  /** wait 초 뒤부터 life 초 동안, 지난 정도(0~1)를 받아 그린다 */
  add(life: number, draw: (to: Sheets, k: number) => void, wait = 0) {
    if (this.flashes.length < MOST) this.flashes.push({ t: -wait, life, draw })
  }
  /** 땅 위의 점 */
  on(x: number, z: number, up = 0): Spot {
    return { x, y: this.land.height(x, z) + up, z }
  }
  /** 카메라 쪽으로 당기는 깊이: 바라는 만큼 당기되 주인공과 그 짙은 테보다 앞으로 나오지 않는다 */
  under(p: Spot, near = HERO_NEAR) {
    return Math.min(near, BEHIND + (this.body.z - p.z) * RISE - Math.max(0, p.y) * DEEP)
  }

  /** a에서 b로 튀는 번개. 세 번 고쳐 꺾이다 가늘어진다. mine 은 주인공의 몸에 닿거나 몸에서 나가는 번개다 */
  leap(a: Spot, b: Spot, wide: number, life = 0.26, wait = 0, floor = -9, mine = false) {
    const { half, ...at } = span(a, b)
    if (half < 0.02) return
    const seed = Math.floor(this.dice() * 90)
    const h = Math.min(2.6, 0.35 + half * 0.75)
    this.add(life, (to, k) => {
      to.air.add({ ...at, w: half, h, shape: [SHAPE.bolt, half, wide * (1 - k * 0.7), seed + Math.floor(k * 3) * 11], hue: GOLD, alpha: 1 - k * k, near: Math.max(floor, this.under(at, 2.2)), mine })
    }, wait)
  }
  /** 여기 있는 적에게 하늘에서 쳐도 되나. 주인공의 등 바로 뒤나 품 안이면 주인공이 맞는 것처럼 보인다 */
  open(p: { x: number; z: number }) {
    const dz = p.z - this.hero.z
    return Math.abs(p.x - this.hero.x) > 0.9 || dz < -2.6 || dz > 0.3
  }
  /** 하늘에서 (x, z)로 내리꽂힌다. 주인공 앞(화면 아래)에 칠 때는 비스듬히 와서 몸을 비켜 간다 */
  strike(x: number, z: number, wide: number, wait = 0, mine = false) {
    const [dx, dz] = [x - this.hero.x, z - this.hero.z]
    const lean = dz > 0.3 && Math.abs(dx) < 1.3 ? (dx < 0 ? -11 : 11) : (this.dice() - 0.5) * 3
    const foot = this.on(x, z)
    this.leap({ x: x + lean, y: foot.y + SKY * RISE, z: z - SKY * DEEP }, foot, wide, 0.32, wait, 0.12, mine)
    this.burst(x, z, 0.75 + wide * 5, wait)
  }
  /** 친 자리: 땅이 번쩍이고 가시 같은 빛살이 튄다 */
  burst(x: number, z: number, r: number, wait = 0) {
    const seed = this.dice() * 6
    const at = this.on(x, z, 0.05)
    this.add(0.3, (to, k) => {
      to.ground.add({ ...at, w: r * 1.6, h: r * 1.6, shape: [SHAPE.glow, 1.7, r * 1.6, 0], hue: GOLD, alpha: (1 - k) ** 1.5, near: 0.3 })
      for (let i = 0; i < 6; i++) {
        const a = seed + (i / 6) * Math.PI * 2
        const long = r * (0.55 + 0.3 * Math.sin(i * 5 + seed)) * (1 - k * 0.6)
        const out = 0.1 + r * 0.7 * (1 - (1 - k) ** 2)
        const [u, v] = [Math.cos(a), Math.sin(a) * 0.7]
        const turn = Math.atan2(v, u)
        to.air.add({ x: at.x + u * out + Math.cos(turn) * long, y: at.y + 0.15 + (v * out + Math.sin(turn) * long) / RISE, z, turn, w: long, h: 0.1, shape: [SHAPE.streak, long, 0.06, 1], hue: GOLD, alpha: 1 - k, near: this.under(at, 1.4) })
      }
    }, wait)
  }
  /** (x, z)에서 r 까지 땅을 가르며 달리는 줄기들 */
  crack(x: number, z: number, r: number, n: number, wide: number, life = 0.42) {
    const turn = this.dice() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + this.dice() * 0.6) / n) * Math.PI * 2
      const [from, seed] = [r * 0.12, Math.floor(this.dice() * 90)]
      const to2 = r * (0.65 + this.dice() * 0.3)
      this.add(life, (to, k) => {
        const half = ((to2 - from) / 2) * Math.min(1, 0.35 + k * 5)
        const at = this.on(x + Math.cos(a) * (from + half), z + Math.sin(a) * (from + half), 0.05)
        to.ground.add({ ...at, turn: a, w: half, h: Math.min(1.6, 0.35 + half * 0.75), shape: [SHAPE.bolt, half, wide * (1 - k * 0.8), seed + Math.floor(k * 2.5) * 11], hue: GOLD, alpha: 1 - k * k, near: 0.3 })
      })
    }
  }
  /** 반지름 r 까지 단숨에 퍼져, 그 자리에서 가늘어지며 사라지는 고리. 평평한 고리가 비탈에서 어긋나 보이지 않게 테가 지나는 땅의 가운데 높이에 놓는다 */
  wave(x: number, z: number, r: number, wide: number, life = 0.5, hue = GOLD) {
    let y = 0.06
    for (let i = 0; i < 8; i++) y += this.land.height(x + Math.cos((i / 4) * Math.PI) * r, z + Math.sin((i / 4) * Math.PI) * r) / 8
    const at = { x, y, z }
    this.add(life, (to, k) => {
      const now = r * (1 - 0.55 * Math.max(0, 1 - k / 0.32) ** 2)
      // 굵은 고리는 둘레의 짙은 띠까지 판에 들어가게 넓힌다
      const side = now + Math.max(0.3, wide * 2.2)
      to.ground.add({ ...at, w: side, h: side, shape: [SHAPE.ring, now, wide * (1 - k * 0.85), 0], hue, alpha: 1 - k * k, near: 0.45 })
    })
  }
  /** 땅에 켜졌다 식는 문양 */
  sign(id: Sign, x: number, z: number, size: number, life: number) {
    this.add(life, (to, k) => this.lit(to, id, x, z, size, k < 0.1 ? 0.4 + k * 6 : 1 - ((k - 0.1) / 0.9) ** 2))
  }
  /** 땅에 누운 문양을 지금 heat 만큼 달아오른 채로 그린다. 누우면 납작해 보이므로 앞뒤로 늘인다 */
  lit(to: Sheets, id: Sign, x: number, z: number, size: number, heat: number) {
    to.ground.add({ ...this.on(x, z, 0.06), w: size, h: size * 1.3, shape: [SHAPE.emblem, SIGNS.indexOf(id), size, heat], hue: GOLD, alpha: Math.min(1, heat * 3), near: 0.35 })
  }
  /** 화면을 보고 선 문양. 무엇을 받았고 무엇이 걸렸는지 알리는 것이라 몸 곁에서도 그대로다. 문양 판은 위아래가 땅에 맞춰져 있어 뒤집는다 */
  hang(to: Sheets, id: Sign, at: Spot, size: number, heat: number, near: number, alpha = 1) {
    to.air.add({ ...at, w: size, h: -size, shape: [SHAPE.emblem, SIGNS.indexOf(id), size, heat], hue: GOLD, alpha, near: this.under(at, near), mine: true })
  }
}

// ===== 토르 =====
/** 오라의 크기와, 한 번에 몸 둘레에 서는 잔번개의 수: 토르가 되면, 남은 유물을 고르면 */
const AURA = { thor: 1, grown: 1.25 }
const TWIGS = { thor: 2, grown: 3, life: 0.2 }
/** 저절로 치는 천둥 하나에 그리는 줄기의 수와, 한 걸음에 그리는 튀는 번개의 수: 떼가 크면 다 그리지 않는다 */
const BOLTS = 6
const LEAPS = 5

export class Gods {
  private readonly storm: Storm
  private readonly calls: Calls
  private aura = 0
  /** 되는 순간 부풀었다가 가라앉는 정도 */
  private surge = 0
  private t = 0
  private crackle = 0
  /** 다음에 그릴 때 몸 둘레에서 솟을 잔번개: 선 쪽(x, z)과 거기서 벌어지고 솟는 만큼 */
  private twig: { x: number; z: number; lean: number; tall: number } | null = null
  /** 마지막으로 벤 쪽 (라디안) */
  private swing = 0
  private leaps = 0
  private readonly dice = rng(7)

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
    private readonly sheets = newSheets(),
  ) {
    painter.add(this.sheets.ground.mesh)
    painter.add(this.sheets.air.mesh)
    this.storm = new Storm(land)
    this.calls = new Calls(land, this.storm)
    if (typeof document !== 'undefined') Marks.emblems.value ??= signPlate()
  }

  /** 규칙이 dt 초 나아가며 낸 사건을 차례대로 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    const hero = this.land.at(run.hero.x, run.hero.y)
    this.t += dt
    this.storm.update(dt, hero)
    this.calls.update(run, events, dt)
    const on = run.down <= 0 && run.hasClass('thor')
    this.aura += ((on ? (run.thor?.relic ? AURA.grown : AURA.thor) : 0) - this.aura) * (1 - Math.exp(-dt * (on ? 5 : 12)))
    this.surge = Math.max(0, this.surge - dt / 1.1)

    /** 앞에 나온 부르기: 그 뒤에 잇달아 나오는 천둥과 맞음은 그 유물의 것이다 */
    let call = null as Extract<RunEvent, { type: 'thorCall' }> | null
    let shooter = null as { x: number; z: number } | null
    let hits: { x: number; z: number }[] = []
    const rain = () => {
      hits.filter((p) => this.storm.open(p)).slice(0, BOLTS).forEach((p, i) => this.storm.strike(p.x, p.z, 0.06, i * 0.03))
      hits = []
    }
    this.leaps = 0
    events.forEach((e, i) => {
      if (e.type === 'thorCall') {
        // 앞서 나온 맞음은 저절로 친 천둥의 것이다
        rain()
        call = e
      } else if (e.type === 'thunder') {
        this.thunder(e, call?.relic)
        if (call && (e.x !== call.x || e.y !== call.y)) shooter = this.land.at(e.x, e.y)
      } else if (e.type === 'hit' && e.src === 'storm') hits.push(this.struck(run, e, events[i + 1]))
      else if (e.type === 'bolt') this.bolt(run, e.pts, call ? this.calls.hold : 0)
      else this.take(e)
    })
    if (call) this.calls.struck(call.relic, call, hits, shooter)
    else rain()

    if (!on) return
    // 몸 둘레의 땅에서 잔번개가 솟는다. 얼굴 앞과 베는 쪽은 비운다: 양옆과 뒤에만 서고, 베는 쪽이면 맞은편으로 옮긴다
    this.crackle -= dt
    if (this.crackle > 0) return
    this.crackle = TWIGS.life / (run.thor?.relic ? TWIGS.grown : TWIGS.thor)
    let a = Math.PI * (1.5 + (this.dice() - 0.5) * 1.5)
    if (Math.cos(a - this.swing) > 0.3) a = Math.PI - a
    if (Math.cos(a - this.swing) > 0.3) return
    const r = 0.5 + this.dice() * 0.3
    this.twig = { x: Math.cos(a) * r, z: Math.sin(a) * r * 0.6, lean: Math.cos(a) * (0.1 + this.dice() * 0.35), tall: 0.6 + this.dice() * 0.9 }
  }

  private take(e: RunEvent) {
    const { land, storm } = this
    if (e.type === 'fuse' && e.cls === 'thor') {
      const { x, z } = land.at(e.x, e.y)
      this.surge = 1
      storm.sign('mjolnir', x, z, 2.3, 1.5)
      storm.strike(x, z - 0.4, 0.17, 0, true)
      storm.strike(x - 0.2, z - 0.5, 0.08, 0.14, true)
      for (const [i, a] of [2.7, 0.4, 4, 5.6].entries()) storm.strike(x + Math.cos(a) * 2.3, z + Math.sin(a) * 1.9, 0.06, 0.1 + i * 0.08)
      storm.wave(x, z, 3.6, 0.24, 0.7)
      storm.crack(x, z, 3.4, 8, 0.05, 0.7)
    } else if (e.type === 'thorRelic') {
      const { x, z } = land.at(e.x, e.y)
      this.surge = 0.8
      storm.sign(e.relic, x, z, 2.1, 1.4)
      storm.strike(x, z - 0.4, 0.1, 0, true)
      storm.wave(x, z, 2.6, 0.18, 0.6)
      storm.crack(x, z, 2.4, 6, 0.04, 0.6)
    } else if (e.type === 'swing') this.swing = e.a
    else if (e.type === 'ring') {
      const { x, z } = land.at(e.x, e.y)
      storm.wave(x, z, e.r * METER, 0.05, 0.3, DIM)
    } else if (e.type === 'down' || e.type === 'revive' || e.type === 'travel') {
      storm.clear()
      this.calls.clear()
      this.twig = null
    }
  }

  /** 천둥: 규칙이 셈한 크기만큼 고리가 퍼지고 땅이 갈라진다. 염소 수레가 부른 것은 고리의 꼴이 달라 calls.ts 가 그린다 */
  private thunder(e: { x: number; y: number; r: number }, by?: ThorRelicId) {
    if (by === 'chariot') return
    const { x, z } = this.land.at(e.x, e.y)
    const r = e.r * METER
    this.storm.wave(x, z, r, 0.15, 0.5)
    this.storm.crack(x, z, r, r > 2 ? 6 : 4, 0.035)
  }

  /** 튀는 번개: 몸에서 몸으로. 하늘에서 치는 것은 규칙이 y를 빼서 높이를 나타내므로 마지막 점에 내리꽂는다 */
  private bolt(run: Run, pts: readonly [number, number][], wait: number) {
    const [x0, y0] = pts[0]!
    const [xn, yn] = pts[pts.length - 1]!
    const stood = [run.hero, ...run.foes].some((b) => Math.hypot(b.x - x0, b.y - y0) < 8)
    if (!stood && yn - y0 >= 60 && Math.abs(xn - x0) < 8) {
      const { x, z } = this.land.at(xn, yn)
      this.storm.strike(x, z, 0.05, wait)
      return
    }
    const body = ([x, y]: readonly [number, number]) => {
      const at = this.land.at(x, y)
      return this.storm.on(at.x, at.z, 0.7)
    }
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1]!, pts[i]!]
      // 천둥에 맞고 살아남은 적은 규칙의 사슬에서 제 자신으로 한 번 튄다: 그릴 것이 없으니 세지 않는다
      if (a[0] === b[0] && a[1] === b[1]) continue
      if (this.leaps++ >= LEAPS) return
      this.storm.leap(body(a), body(b), 0.035, 0.22, wait + (i - 1) * 0.04, -9, Math.hypot(a[0] - run.hero.x, a[1] - run.hero.y) < 8)
    }
  }

  /** 천둥에 맞은 적이 선 자리. 사건은 몸의 가운데를 알려 주므로, 쓰러졌으면 바로 뒤의 사건에서, 아니면 적들에게서 발밑을 찾는다 */
  private struck(run: Run, e: { x: number; y: number }, next: RunEvent | undefined) {
    if (next?.type === 'kill' && next.x === e.x) return this.land.at(next.x, next.y)
    const f = run.foes.find((o) => Math.abs(o.x - e.x) < 3 && Math.abs(o.y - o.r - e.y) < 3)
    return this.land.at(e.x, f ? f.y : e.y + 6)
  }

  /** 그려진 몸은 규칙의 자리를 조금 늦게 따라간다. 몸에 붙은 빛(오라 · 발밑의 고리 · 줄을 쥔 손 · 빛이 잦아드는 자리)은 body 에 맞추고, 맞고 때리는 자리(막 · 자국 · 닫힌 고리 · 천둥)는 규칙의 것 그대로다. body 를 넘기지 않으면 모두 규칙의 자리에 그린다 */
  draw(run: Run, body?: Stand) {
    if (run.down <= 0) {
      const { x, z } = this.land.at(run.hero.x, run.hero.y)
      this.light(run, body ?? this.storm.on(x, z))
    }
    this.sheets.ground.send()
    this.sheets.air.send()
  }
  private light(run: Run, stand: Stand) {
    const to = this.sheets
    const { x, y, z } = stand
    Marks.hero.value.set(x, y + BODY.up, z)
    this.storm.stand(stand)
    if (this.aura > 0.02) {
      const k = this.aura * (1 + this.surge * 0.9)
      const [foot, body] = [this.storm.on(x, z, 0.05), this.storm.on(x, z, 0.95)]
      const pulse = 1 + 0.08 * Math.sin(this.t * 7)
      to.ground.add({ ...foot, w: 1.4 * k, h: 1.4 * k, shape: [SHAPE.glow, 1.8, 1.4 * k, 0], hue: GOLD, alpha: 0.26 * Math.min(1, this.aura) * pulse, near: 0.35 })
      // 당기지 않는다: 앞에 선 적이 오라를 가린다
      const far = 0.55 * k
      to.air.add({ ...body, w: 0.3 + far * 1.2, h: 0.85 + far * 1.2, shape: [SHAPE.aura, this.t % 64, far, 0], hue: GOLD, alpha: Math.min(1, this.aura) * pulse, mine: true })
    }
    if (this.twig) {
      const { lean, tall, ...out } = this.twig
      const from = this.storm.on(x + out.x, z + out.z, 0.04)
      this.storm.leap(from, { x: from.x + lean, y: from.y + tall, z: from.z }, 0.026, TWIGS.life, 0, -9, true)
      this.twig = null
    }
    this.calls.draw(to, run, stand)
    this.storm.draw(to)
  }
}
