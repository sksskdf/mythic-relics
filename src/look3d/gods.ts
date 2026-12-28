import * as THREE from 'three'

import type { ThorRelicId } from '../data/classes'
import { FIST_GUESS } from '../data/fist'
import type { FoeKind } from '../data/world'
import type { Run, RunEvent } from '../game/run'
import { Calls } from './calls'
import { HERO_NEAR, type Painter } from './draw'
import { drawEmblem, type EmblemId } from './emblem'
import { METER, type Land } from './land'
import { BODY, CAPPED, column, DEEP, GOLD, Marks, PLATE, RISE, SHAPE, SIGNS, SKY, span, type Hue, type Lights, type Mark, type Sign, type Spot } from './marks'
import { rng } from './models/clay'
import { Powers, PRINTS } from './powers'
import { GOD_LIGHT, godNow } from './shard-light'

/**
 * 토르의 빛: 토르가 되는 순간의 번개와 땅의 망치, 그 뒤로 몸에서 나는 빛과 번개, 둘레를 치는 천둥 · 튀는 번개. 남은 유물 셋의 빛은 calls.ts 가, 유물마다의 힘은 powers.ts 가 맡는다.
 * 튀는 번개는 묠니르의 것이라 토르가 되기 전에도 그린다.
 * 책이 아테나나 헤르메스가 됐으면(#389) 몸의 빛만 그 신의 빛깔로 여기서 그린다. 그 신들의 힘은 god-light.ts 의 것이다.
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
/**
 * 토르와 유물의 빛을 담는 판들. 예고와 베기를 담은 판(그리는 차례 4 · 5)보다 먼저 그려 어느 것도 예고 위를 덮지 않는다. 적힌 차례대로 겹친다.
 * ground · air 는 주인공 뒤의 그늘(3)보다도 먼저다: 그늘이 몸과 빛 사이를 어둡게 떼어 놓는다. body(몸에서 나는 빛)는 그늘에 묻히지 않게 그 뒤에 그린다.
 * skin 은 몸 위를 타는 번개다. 깊이를 거꾸로 견줘 판보다 앞에 나온 것, 곧 몸 위에만 남고 몸의 짙은 테에는 묻지 않는다.
 * dial(발밑의 고리) · tell(막과 편 손, 걸린 줄)은 규칙을 알리는 것이라, 몸의 빛에 묻히지 않게 맨 나중이다.
 * 판마다 정한 수를 넘는 빛은 말없이 빠진다: body 는 오라 하나와 SPARKS 의 out, skin 은 SPARKS 의 skin 이 들어가야 한다
 */
export type Sheets = Pick<Lights, 'ground' | 'air'> & Record<'body' | 'skin' | 'dial' | 'tell', Marks>
/** 땅과 하늘의 빛이 주인공의 몸 곁(BODY)에서 옅어지는 몫 */
const CALM = 0.6
const newSheets = (): Sheets => {
  const skin = new Marks(false, 8, 3.5, CAPPED)
  ;(skin.mesh.material as THREE.Material).depthFunc = THREE.GreaterDepth
  return { ground: new Marks(true, 448, 2.2, CALM), air: new Marks(false, 448, 2.6, CALM), body: new Marks(false, 16, 3.4, CAPPED), skin, dial: new Marks(true, 4, 3.6, 1), tell: new Marks(false, 16, 3.7, 1) }
}

// ===== 문양 판 =====
/** 빛으로 켜는 문양과 자취를 한 판에 늘어놓는다 */
export function signPlate() {
  const side = 256
  const c = document.createElement('canvas')
  c.width = side * PLATE.cols
  c.height = side * PLATE.rows
  const g = c.getContext('2d')!
  g.fillRect(0, 0, c.width, c.height)
  SIGNS.forEach((id, i) => {
    const [x, y, r] = [side * ((i % PLATE.cols) + 0.5), side * (Math.floor(i / PLATE.cols) + 0.5), side * 0.37]
    // 망치와 사슴은 안을 옅게 채운다: 줄만으로는 땅에 눕혔을 때 조각으로 보인다
    if (!(id in PRINTS)) return drawEmblem(g, id as EmblemId, x, y, r, id === 'mjolnir' || id === 'artemis' ? { color: '#fff', width: 8, fill: '#4a4a4a' } : { color: '#fff', width: 11 })
    g.save()
    g.translate(x, y)
    g.scale(r * 1.2, r * 1.2)
    g.strokeStyle = '#fff'
    g.lineCap = g.lineJoin = 'round'
    PRINTS[id as keyof typeof PRINTS](g)
    g.restore()
  })
  const t = new THREE.CanvasTexture(c)
  t.flipY = false
  return t
}

// ===== 번쩍이고 사라지는 빛 =====
/** 한꺼번에 살아 있는 빛의 수. 넘으면 새로 만들지 않는다 */
const MOST = 256
/** 벼락이 서 있는 시간, 친 땅의 갈라진 자국이 식는 시간 (초) */
const STANDS = 0.5
const COOLS = 1.4
/** 벼락 뒤에 번지는 기둥: 줄기가 다시 꺾이는 틈에도 하늘에서 땅까지 이어져 보인다 */
const HAZE = GOLD.map((c) => c * 0.55) as unknown as Hue
/** 주인공의 발치에서 이만큼까지 당긴 것은 주인공이 두른 짙은 테의 뒤에 있다 */
const BEHIND = HERO_NEAR - 0.75
/** 얻은 문양 뒤의 짙은 판: 뜬 지 from 초부터 thin 초에 걸쳐 left 까지 옅어진다. 창이 닫히면 싸움은 곧바로 이어지므로, 읽을 만큼 지나면 판 뒤에서 다가오는 적이 비친다 */
const PLAQUE = { full: 0.9, from: 0.7, thin: 0.3, left: 0.35 }
/** 얻은 문양이 몸으로 스며드는 시간 (초). 가슴, 맨머리 위, 머리 위로 치켜든 책 위의 높이 (미터) */
const SINK = 0.3
const CHEST = 0.95
const HEAD = 1.75
const BOOK = 2.8
/** 번개를 담는 판의 세로의 반: 길수록 크게 꺾이고 곁가지도 길어, 낮으면 반듯하게 잘린다 */
const room = (half: number, most = 2.6) => Math.min(most, 0.35 + half * 0.75)

/** 잠깐 켜지는 빛 하나 */
interface Flash {
  t: number
  life: number
  draw: (to: Sheets, k: number) => void
}

export class Storm {
  private flashes: Flash[] = []
  private hero = { x: 0, z: 0 }
  private body: Spot = { x: 0, y: 0, z: 0 }
  private readonly dice = rng(276)

  constructor(readonly land: Ground) {}

  /** hero 는 주인공의 자리: 번개가 얼굴을 비켜 가게 한다 */
  update(dt: number, hero: { x: number; z: number }) {
    this.hero = hero
    this.body = this.on(hero.x, hero.z)
    for (const f of this.flashes) f.t += dt
    this.flashes = this.flashes.filter((f) => f.t < f.life)
  }
  /** 이번 장에 그려진 몸이 선 자리: 번개와 막과 줄은 그 뒤에 선다. 다른 것을 그리기 전에 알린다 */
  stand(body: Spot) {
    this.body = body
  }
  draw(to: Sheets) {
    for (const f of this.flashes) if (f.t >= 0) f.draw(to, f.t / f.life)
  }
  /** 모두 걷는다. 하나를 주면 그것만 걷는다 */
  clear(one?: Flash) {
    this.flashes = one ? this.flashes.filter((f) => f !== one) : []
  }
  /** wait 초 뒤부터 life 초 동안, 지난 정도(0~1)를 받아 그린다 */
  add(life: number, draw: Flash['draw'], wait = 0): Flash {
    const flash = { t: -wait, life, draw }
    if (this.flashes.length < MOST) this.flashes.push(flash)
    return flash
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
    this.add(life, (to, k) => {
      to.air.add({ ...at, w: half, h: room(half), shape: [SHAPE.bolt, half, wide * (1 - k * 0.7), seed + Math.floor(k * 3) * 11], hue: GOLD, alpha: 1 - k * k, near: Math.max(floor, this.under(at, 2.2)), mine })
    }, wait)
  }
  /** 번개가 떠난 주인공의 몸이 뒤에서부터 번쩍인다. 땅을 밝히면 발 앞을 지나는 베기가 묻힌다 */
  flare(wait = 0) {
    this.add(0.34, (to, k) => {
      const p = { ...this.body, y: this.body.y + 0.85 }
      to.air.add({ ...p, w: 1.3, h: 1.3, shape: [SHAPE.glow, 1.5, 1.3, 0], hue: GOLD, alpha: 1.15 * (1 - k) ** 1.3, near: this.under(p, 1), mine: true })
    }, wait)
  }
  /** 여기 있는 적에게 하늘에서 쳐도 되나. 주인공의 등 바로 뒤나 품 안이면 주인공이 맞는 것처럼 보인다 */
  open(p: { x: number; z: number }) {
    const dz = p.z - this.hero.z
    return Math.abs(p.x - this.hero.x) > 0.9 || dz < -2.6 || dz > 0.3
  }
  /** 주인공 앞(화면 아래)의 (x, z)에 하늘에서 칠 때 옆으로 비껴 오는 만큼 (미터). 곧게 내리면 몸을 가로지른다. 다른 데는 0이다 */
  aside(x: number, z: number) {
    const [dx, dz] = [x - this.hero.x, z - this.hero.z]
    return dz > 0.3 && Math.abs(dx) < 1.3 ? (dx < 0 ? -11 : 11) : 0
  }
  /** 하늘에서 (x, z)로 내리꽂힌다. 주인공 앞에 칠 때는 비스듬히 와서 몸을 비켜 간다 */
  strike(x: number, z: number, wide: number, wait = 0, mine = false) {
    const lean = this.aside(x, z) || (this.dice() - 0.5) * 3
    const foot = this.on(x, z)
    this.leap({ x: x + lean, y: foot.y + SKY * RISE, z: z - SKY * DEEP }, foot, wide, STANDS, wait, 0.12, mine)
    if (Math.abs(lean) < 2) this.pillar(x, z, 0.25 + wide * 2.4, STANDS, HAZE, wait)
    this.burst(x, z, 0.7 + wide * 5, wait)
    this.scar(x, z, 0.8 + wide * 7, COOLS, wait)
  }
  /** 친 땅이 갈라져 하얗게 달았다가 식는다 */
  scar(x: number, z: number, r: number, life = COOLS, wait = 0) {
    const [at, seed] = [this.on(x, z, 0.05), Math.floor(this.dice() * 60)]
    this.add(life, (to, k) => to.ground.add({ ...at, w: r, h: r, shape: [SHAPE.scar, r, seed, k], hue: GOLD, near: 0.3 }), wait)
  }
  /** 땅에서 피어오르는 불티 n 개 */
  embers(x: number, z: number, r: number, n: number, hue: Hue, life: number, wait = 0) {
    const all = Array.from({ length: n }, () => ({ a: this.dice() * Math.PI * 2, d: Math.sqrt(this.dice()) * r, up: 1.6 + this.dice() * 2.6, late: this.dice() * 0.35, size: 0.05 + this.dice() * 0.07 }))
    this.add(life, (to, k) => {
      for (const b of all) {
        const c = (k - b.late) / (1 - b.late)
        if (c <= 0) continue
        const p = this.on(x + Math.cos(b.a + c * 0.8) * b.d, z + Math.sin(b.a + c * 0.8) * b.d, 0.1 + b.up * (1 - (1 - c) ** 2))
        to.air.add({ ...p, turn: Math.PI / 2, w: b.size * 2.4, h: b.size * 1.8, shape: [SHAPE.streak, b.size * 2.4, b.size, 0], hue, alpha: 1 - c * c, near: this.under(p, 1.6) })
      }
    }, wait)
  }
  /** 친 자리: 땅이 번쩍이고 가시 같은 빛살이 튄다 */
  burst(x: number, z: number, r: number, wait = 0) {
    const seed = this.dice() * 6
    const at = this.on(x, z, 0.05)
    this.add(0.36, (to, k) => {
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
        to.ground.add({ ...at, turn: a, w: half, h: room(half, 1.6), shape: [SHAPE.bolt, half, wide * (1 - k * 0.8), seed + Math.floor(k * 2.5) * 11], hue: GOLD, alpha: 1 - k * k, near: 0.3 })
      })
    }
  }
  /** 반지름 r 까지 단숨에 퍼져, 그 자리에서 가늘어지며 사라지는 고리 */
  wave(x: number, z: number, r: number, wide: number, life = 0.5, hue = GOLD) {
    const at = this.level(x, z, r)
    this.add(life, (to, k) => {
      const now = r * (1 - 0.55 * Math.max(0, 1 - k / 0.32) ** 2)
      // 굵은 고리는 둘레의 짙은 띠까지 판에 들어가게 넓힌다
      const side = now + Math.max(0.3, wide * 2.2)
      to.ground.add({ ...at, w: side, h: side, shape: [SHAPE.ring, now, wide * (1 - k * 0.85), 0], hue, alpha: 1 - k * k, near: 0.45 })
    })
  }
  /** (x, z)에 선 주인공의 발밑에 켜졌다 식는 문양. 화면 아래로 비켜 놓아 주인공이 그 위쪽을 밟고 선다: 한가운데 두면 몸과 책이 가려 조각만 보인다. 앞에 선 적에게도 over 만큼 옅게 비쳐 끊기지 않는다: 0이면 땅에만 찍혀 적이 그 위에 선다 */
  sign(id: Sign, x: number, z: number, size: number, life: number, hue = GOLD, front = size * 0.56, over = 0.35) {
    // 그대로 두면 앞뒤로 늘인 문양(lit)의 가운데와 윗변 사이가 발밑에 온다
    const down = z + front
    this.add(life, (to, k) => {
      const heat = k < 0.1 ? 0.4 + k * 6 : 1 - ((k - 0.1) / 0.9) ** 3
      this.lit(to, id, x, down, size, heat, 0.7, { near: 0.35, mine: true, hue })
      if (over) this.lit(to, id, x, down, size, heat, over, { near: 2.2, mine: true, hue })
    })
  }
  /** 하늘에서 (x, z)로 내리꽂혀 서 있다가 좁아지며 사라지는 빛기둥. r 은 발치의 반지름이다 */
  pillar(x: number, z: number, r: number, life: number, hue: Hue, wait = 0) {
    const foot = this.on(x, z, 0.05)
    this.add(life, (to, k) => this.tower(to, foot, r, k, { hue }), wait)
  }
  /** 발치 foot 에서 하늘까지 선 빛기둥. 주인공 앞에 서서 몸과 겹치면 발밑의 높이에서 둘로 나눈다: 위는 주인공의 뒤에 서야 하는데, 통째로 물리면 아래가 땅에 묻힌다 */
  tower(to: Sheets, foot: Spot, r: number, k: number, how: Pick<Mark, 'hue' | 'alpha'>, near = 2.2) {
    const low = -r * DEEP - 0.05
    const over = Math.abs(foot.x - this.hero.x) < r + 1.2
    const front = over && foot.z > this.hero.z
    const cut = front ? Math.max(low + 0.01, (foot.z - this.body.z) * DEEP + (this.body.y - foot.y) * RISE) : low
    if (front) to.air.add({ ...column(foot, r, low, cut, k), ...how, near })
    to.air.add({ ...column(foot, r, cut, SKY, k), ...how, near: over ? this.under(foot, near) : near })
  }
  /** (x, z)에서 r 까지 단숨에 밀고 나가는 충격파. from 은 나서는 자리의 몫이다. 앞 테를 한 겹 띄워, 땅에 그린 동그라미가 아니라 밀려오는 턱으로 보인다 */
  shock(x: number, z: number, r: number, wide: number, life: number, hue: Hue, wait = 0, from = 0.15) {
    const at = this.level(x, z, r)
    this.add(life, (to, k) => {
      const now = r * (1 - (1 - from) * Math.max(0, 1 - k / 0.4) ** 2)
      const side = now + wide
      to.ground.add({ ...at, w: side, h: side, shape: [SHAPE.shock, now, wide * (1 - k * 0.5), k], hue, near: 0.45 })
      to.ground.add({ ...at, y: at.y + 0.26, w: side, h: side, shape: [SHAPE.ring, now, wide * 0.3 * (1 - k * 0.8), 0], hue, alpha: 0.7 * (1 - k * k), near: 0.45 })
    }, wait)
  }
  /** 평평한 고리가 비탈에서 어긋나 보이지 않게, 테가 지나는 땅의 가운데 높이 */
  private level(x: number, z: number, r: number): Spot {
    let y = 0.06
    for (let i = 0; i < 8; i++) y += this.land.height(x + Math.cos((i / 4) * Math.PI) * r, z + Math.sin((i / 4) * Math.PI) * r) / 8
    return { x, y, z }
  }
  /** 땅에 누운 문양을 지금 heat 만큼 달아오른 채로 그린다. 누우면 납작해 보이므로 앞뒤로 늘인다 */
  lit(to: Sheets, id: Sign, x: number, z: number, size: number, heat: number, alpha = 1, how: Pick<Mark, 'near' | 'mine'> & { hue?: Hue } = { near: 0.35 }) {
    to.ground.add({ ...this.on(x, z, 0.06), w: size, h: size * 1.3, shape: [SHAPE.emblem, SIGNS.indexOf(id), size, heat], hue: GOLD, alpha: alpha * Math.min(1, heat * 3), ...how })
  }
  /** 화면을 보고 선 문양. 무엇을 받았고 무엇이 걸렸는지 알리는 것이라 몸 곁에서도 그대로고, 뒤에 짙은 바탕을 깔아 몸의 빛 앞에서도 줄이 또렷하다. 문양 판은 위아래가 땅에 맞춰져 있어 뒤집는다 */
  hang(to: Sheets, id: Sign, at: Spot, size: number, heat: number, near: number, alpha = 1) {
    const base = { ...at, hue: GOLD, near: this.under(at, near), mine: true }
    to.tell.add({ ...base, w: size * 1.05, h: size * 1.15, shape: [SHAPE.shade, 0, 0, 0], alpha: 0.6 * alpha })
    to.tell.add({ ...base, w: size, h: -size, shape: [SHAPE.emblem, SIGNS.indexOf(id), size, heat], alpha })
  }
  /** 얻은 것을 알리는 문양: 짙은 둥근 판에 크게 떠서 읽을 만큼 머물다가, 작아지며 주인공의 가슴으로 스며든다. 유물의 이름은 화면에 뜨지 않으므로 이 그림이 이름이다. over 는 문양의 아래 끝이 놓이는 높이, side 는 옆으로 비켜 뜨는 거리 */
  show(id: Sign, size: number, life: number, hue: Hue, ink: Hue, { over = HEAD, side = 0 } = {}) {
    return this.add(life, (to, k) => {
      const t = k * life
      // 튀어나왔다가 제 크기로 돌아온다
      const pop = t < 0.12 ? 0.35 + (t / 0.12) * 0.8 : 1 + 0.15 * Math.max(0, 1 - (t - 0.12) / 0.16) ** 2
      const sink = Math.min(1, Math.max(0, (t - (life - SINK)) / SINK)) ** 2
      const now = size * pop * (1 - 0.8 * sink)
      const { x, y, z } = this.body
      const at = { x: x + side * (1 - sink), y: y + CHEST + (over + (size * 1.04) / RISE - CHEST) * (1 - sink), z }
      const base = { ...at, near: this.under(at, 2.6), mine: true }
      const { full, from, thin, left } = PLAQUE
      to.tell.add({ ...base, w: now * 1.3, h: now * 1.3, shape: [SHAPE.shade, 0, 0, 0], hue, alpha: full - (full - left) * Math.min(1, Math.max(0, (t - from) / thin)) })
      to.tell.add({ ...base, w: now * 1.2, h: now * 1.2, shape: [SHAPE.ring, now, now * 0.05, 0], hue })
      to.tell.add({ ...base, w: now * 1.14, h: -now * 1.14, shape: [SHAPE.emblem, SIGNS.indexOf(id), now * 1.14, 1], hue: ink })
    })
  }
}

/** 켠 빛을 터짐마다 모아 두는 번개: 넘칠 때 그 터짐만 걷는다 */
export class Bag extends Storm {
  private bits: Flash[] | null = null
  constructor(land: Ground, private readonly lift = { y: 0 }) {
    super({ at: (x, y) => land.at(x, y), height: (x, z) => land.height(x, z) + lift.y })
  }
  /** 켜는 동안에만 모은다: 계속 쥐고 있으면 뒤에 켠 옆 날과 돌아온 체력까지 그 터짐에 딸려 걷힌다 */
  gather(make: (storm: Bag) => void): Flash[] {
    const bits: Flash[] = (this.bits = [])
    make(this)
    this.bits = null
    return bits
  }
  /** 땅에서 up 만큼 뜬 데서 켠다. 빛은 땅의 높이를 스스로 읽으므로 부르는 동안만 땅을 올린다 */
  lifted(up: number, make: () => void) {
    this.lift.y = up
    make()
    this.lift.y = 0
  }
  /** 땅에서 up 만큼 뜬 데서 튀는 빛살 */
  spark(x: number, z: number, r: number, wait: number, up: number) {
    this.lifted(up, () => this.burst(x, z, r, wait))
  }
  override add(life: number, draw: Flash['draw'], wait = 0): Flash {
    // 1초를 몇 장으로 나눠도 같은 때에 다시 꺾이고 같은 때에 꺼진다: 더한 시간의 끝자리가 조금씩 달라, 그대로 두면 딱 맞는 때의 한 장이 갈린다
    const flash = super.add(life, (to, k) => k < 1 - 1e-9 && draw(to, k + 1e-9), wait)
    this.bits?.push(flash)
    return flash
  }
}

// ===== 몸에서 튀는 번개 =====
/** 두 끝은 그려진 몸이 선 자리에서 잰 [옆, 위] 미터. 뿌리 쪽이 굵다 */
interface Spark {
  t: number
  life: number
  tip: readonly [number, number]
  root: readonly [number, number]
  seed: number
}
/** 몸에서 뻗는 각 (옆에서 위로 잰 라디안). 바로 위는 얼굴과 책의 자리라 비운다 */
const FAN = { low: -0.75, high: 1.11 }
/** 몸에서 나는 빛을 당기는 깊이. 몸 둘레에 선 적보다 앞이되, 다리 사이나 책 밑처럼 몸의 짙은 테가 뒤로 물러난 데서도 테의 뒤에 있다 */
const GLOW = 1
/** 몸 위를 타는 번개를 당기는 깊이. 몸과, 몸보다 0.4 뒤에 그리는 짙은 테(draw.ts) 사이라야 테에 묻지 않는다 */
const SKIN = HERO_NEAR - 0.15

/** 몸에 깃든 번개: 몸에서 사방으로 뻗는 것과 옷 위를 타는 것이 저마다의 박자로 튀고 또 튄다. 어느 장을 멈춰도 몇 줄기는 서 있다 */
class Sparks {
  private out: Spark[] = []
  private skin: Spark[] = []
  private readonly dice = rng(288)

  update(dt: number, n: { out: number; skin: number }) {
    const next = (list: Spark[], many: number, make: (i: number) => Pick<Spark, 'tip' | 'root'>) =>
      Array.from({ length: many }, (_, i) => {
        const s = list[i]
        if (s && s.t + dt < s.life) return Object.assign(s, { t: s.t + dt })
        return { t: 0, life: 0.1 + this.dice() * 0.16, seed: Math.floor(this.dice() * 90), ...make(i) }
      })
    // 왼쪽과 오른쪽을 번갈아, 쪽마다 아래에서 위까지 고르게 나눠 뻗는다. 길이는 들쭉날쭉해야 다리처럼 보이지 않는다
    this.out = next(this.out, n.out, (i) => {
      const [side, many] = i % 2 ? [1, n.out >> 1] : [-1, (n.out + 1) >> 1]
      const a = FAN.low + (((i >> 1) + this.dice()) / many) * (FAN.high - FAN.low)
      const [long, up] = [this.dice() < 0.4 ? 1.15 + this.dice() * 0.35 : 0.7 + this.dice() * 0.25, 0.5 + this.dice() * 0.75]
      return { tip: [side * Math.cos(a) * long, up + (Math.sin(a) * long) / RISE], root: [side * 0.1, up] }
    })
    // 가슴과 치마를 비스듬히 타고 내려간다. 얼굴에는 닿지 않는다
    this.skin = next(this.skin, n.skin, (i) => {
      const [side, up] = [this.dice() < 0.5 ? 1 : -1, (i % 2 ? 0.35 : 0.8) + this.dice() * 0.25]
      const x = -side * (0.16 + this.dice() * 0.12)
      return { tip: [x, up], root: [x + side * (0.35 + this.dice() * 0.2), up - 0.12 - this.dice() * 0.3] }
    })
  }
  clear() {
    this.out = []
    this.skin = []
  }
  /** bare: 앞을 막아선 것이 없어 몸 위에도 그린다 */
  draw(to: Sheets, storm: Storm, { x, y, z }: Spot, size: number, alpha: number, bare: boolean) {
    const bolt = (s: Spark, k: number, wide: number): Mark => {
      // 땅 밑으로는 뻗지 않는다
      const [a, b] = [s.tip, s.root].map(([u, v]) => ({ x: x + u * k, y: y + Math.max(0.05, s.root[1] + (v - s.root[1]) * k), z }))
      const { half, ...at } = span(a!, b!)
      return { ...at, w: half, h: room(half), shape: [SHAPE.bolt, half, wide * (1 - (s.t / s.life) * 0.45), s.seed], hue: GOLD, alpha, near: storm.under(at, GLOW) }
    }
    for (const s of this.out) to.body.add(bolt(s, size, 0.065))
    if (bare) for (const s of this.skin) to.skin.add({ ...bolt(s, 1, 0.026), near: SKIN })
  }
}

// ===== 토르 =====
/** 오라의 크기와 몸에서 튀는 번개의 수: 토르가 되면, 남은 유물을 고르면 */
const AURA = { thor: 1, grown: 1.25 }
const SPARKS = { thor: { out: 6, skin: 2 }, grown: { out: 9, skin: 3 } }
/** 앞에 서면 주인공을 가릴 만큼 키가 큰 적과 그 키 (미터) */
const TOWERS: Partial<Record<FoeKind, number>> = { elite: 2.9, boss: 5 }
/** 키 큰 적이 쓰러진 뒤 그 몸이 흩어져 주인공을 가리지 않게 될 때까지 (초) */
const CRUMBLE = 0.6
/** 저절로 치는 천둥 하나에 그리는 줄기의 수와, 그 천둥에 맞은 적에게서 튀는 잔번개를 한 걸음에 그리는 수: 떼가 크면 다 그리지 않는다 */
const BOLTS = 6
const LEAPS = 5
/** 튀는 번개가 첫 적에서 끝 적까지 가는 시간 (초). 규칙은 모두 한꺼번에 다치게 하므로, 맞은 티가 가시기 전에 끝까지 닿는다 */
const RUN = 0.16

export class Gods {
  private readonly storm: Storm
  private readonly calls: Calls
  private readonly powers: Powers
  private aura = 0
  /** 되는 순간 부풀었다가 가라앉는 정도 */
  private surge = 0
  /** 여섯째 조각에 신이 된 뒤 책이 펼쳐지는 동안(세상이 서 있다)에는 몸의 빛을 켜지 않는다: 그 남은 시간 */
  private calm = 0
  private t = 0
  /** 앞에서 쓰러진 키 큰 적의 몸이 아직 주인공을 가리는 시간 */
  private veil = 0
  private readonly sparks = new Sparks()
  private leaps = 0

  constructor(
    painter: Pick<Painter, 'add'>,
    private readonly land: Ground,
    private readonly sheets = newSheets(),
  ) {
    for (const s of Object.values(this.sheets)) painter.add(s.mesh)
    this.storm = new Storm(land)
    this.calls = new Calls(land, this.storm)
    this.powers = new Powers(land, this.storm)
    if (typeof document !== 'undefined') Marks.emblems.value ??= signPlate()
  }

  /** 규칙이 dt 초 나아가며 낸 사건을 차례대로 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    const hero = this.land.at(run.hero.x, run.hero.y)
    this.t += dt
    this.storm.update(dt, hero)
    this.calls.update(run, events, dt)
    this.powers.update(run, events, dt)
    this.calm = Math.max(0, this.calm - dt)
    // 그 사건은 책이 신이 된 바로 그 걸음에 온다: 몸의 빛을 키우기 앞에 본다
    if (events.some((e) => e.type === 'bookGod' && e.god)) this.calm = FIST_GUESS.calm
    const god = run.down <= 0 && this.calm <= 1e-9 ? godNow(run) : null
    const on = god !== null
    this.aura += ((on ? (run.thor?.relic ? AURA.grown : AURA.thor) : 0) - this.aura) * (1 - Math.exp(-dt * (on ? 5 : 12)))
    this.surge = Math.max(0, this.surge - dt / 1.1)
    this.veil = Math.max(0, this.veil - dt)
    if (events.some((e) => e.type === 'kill' && this.covers(run, e))) this.veil = CRUMBLE

    /** 앞에 나온 부르기: 그 뒤에 잇달아 나오는 천둥과 맞음은 그 유물의 것이다 */
    let call = null as Extract<RunEvent, { type: 'thorCall' }> | null
    let shooter = null as { x: number; z: number } | null
    let hits: { x: number; z: number }[] = []
    const rain = () => {
      hits.filter((p) => this.storm.open(p)).slice(0, BOLTS).forEach((p, i) => this.storm.strike(p.x, p.z, 0.14, i * 0.04))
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

    // 몸에서 튀는 번개는 토르의 것뿐이다
    if (god === 'thor') this.sparks.update(dt, run.thor?.relic ? SPARKS.grown : SPARKS.thor)
  }

  private take(e: RunEvent) {
    const { land, storm } = this
    if (e.type === 'fuse' && e.cls === 'thor') {
      const { x, z } = land.at(e.x, e.y)
      this.surge = 1
      // 벼락이 몸에 꽂히고, 힘의 허리띠가 조여들고, 그 힘이 땅을 가르며 터져 나간다
      this.powers.belt(x, z)
      storm.sign('mjolnir', x, z, 3.4, 2.2)
      storm.pillar(x, z - 0.4, 1.5, 1.2, GOLD)
      storm.leap(...this.fall(x, z - 0.4), 0.34, 0.75, 0, 0.12, true)
      storm.leap(...this.fall(x - 0.2, z - 0.5), 0.2, 0.6, 0.3, 0.12, true)
      storm.scar(x, z, 5.2, 2.6)
      const burst = 0.36
      for (const [i, a] of [2.7, 0.4, 4, 5.6, 1.6].entries()) storm.strike(x + Math.cos(a) * 3.4, z + Math.sin(a) * 2.8, 0.15, burst + i * 0.07)
      storm.shock(x, z, 6.5, 1, 1, GOLD, burst)
      storm.shock(x, z, 4.2, 0.5, 0.8, GOLD, burst + 0.25)
      storm.crack(x, z, 5, 9, 0.09, 0.8)
      storm.embers(x, z, 3, 36, GOLD, 1.8, burst)
    } else if (e.type === 'thorRelic') {
      const { x, z } = land.at(e.x, e.y)
      this.surge = 0.8
      storm.show(e.relic, 1.5, 1.8, GOLD, GOLD, { over: BOOK })
      storm.sign(e.relic, x, z, 2.8, 2)
      storm.pillar(x, z - 0.4, 1.1, 1, GOLD)
      storm.leap(...this.fall(x, z - 0.4), 0.24, 0.65, 0, 0.12, true)
      storm.shock(x, z, 5, 0.7, 0.9, GOLD)
      storm.scar(x, z, 3.6, 2)
      storm.crack(x, z, 3.6, 7, 0.07, 0.7)
      storm.embers(x, z, 2.2, 22, GOLD, 1.5)
    } else if (e.type === 'down' || e.type === 'revive' || e.type === 'travel') {
      storm.clear()
      this.calls.clear()
      this.sparks.clear()
      // 새로 일어선 몸에는 앞의 삶에서 두르던 빛이 남지 않는다
      if (e.type === 'revive') this.aura = this.surge = this.calm = 0
    }
  }

  /** 하늘에서 (x, z)까지의 두 끝 */
  private fall(x: number, z: number): [Spot, Spot] {
    const foot = this.storm.on(x, z)
    return [{ x: x + 0.8, y: foot.y + SKY * RISE, z: z - SKY * DEEP }, foot]
  }

  /** 천둥: 규칙이 셈한 크기만큼 고리가 퍼지고 땅이 갈라진다. 염소 수레가 부른 것은 고리의 꼴이 달라 calls.ts 가 그린다 */
  private thunder(e: { x: number; y: number; r: number }, by?: ThorRelicId) {
    if (by === 'chariot') return
    const { x, z } = this.land.at(e.x, e.y)
    const r = e.r * METER
    this.storm.shock(x, z, r, 0.42, 0.6, GOLD)
    this.storm.scar(x, z, r, COOLS)
    this.storm.crack(x, z, r, r > 2 ? 7 : 5, 0.07, 0.5)
  }

  /** 튀는 번개: 몸에서 몸으로. 하늘에서 치는 것은 규칙이 y를 빼서 높이를 나타내므로 마지막 점에 내리꽂는다 */
  private bolt(run: Run, pts: readonly [number, number][], wait: number) {
    const [x0, y0] = pts[0]!
    const [xn, yn] = pts[pts.length - 1]!
    const stood = [run.hero, ...run.foes].some((b) => Math.hypot(b.x - x0, b.y - y0) < 8)
    if (!stood && yn - y0 >= 60 && Math.abs(xn - x0) < 8) {
      const { x, z } = this.land.at(xn, yn)
      this.storm.strike(x, z, 0.13, wait)
      return
    }
    const body = ([x, y]: readonly [number, number]) => {
      const at = this.land.at(x, y)
      return this.storm.on(at.x, at.z, 0.7)
    }
    const own = ([x, y]: readonly [number, number]) => Math.hypot(x - run.hero.x, y - run.hero.y) < 8
    // 맞은 자리의 빛살은 베기가 지나는 데(주인공에게서 1.25미터)보다 바깥, 적의 등 쪽에서 튄다
    const home = this.land.at(run.hero.x, run.hero.y)
    // 주인공에게서 나간 것(묠니르)은 튄 데까지 모두 그린다: 끊기면 그 뒤의 적은 까닭 없이 다친다
    const all = own(pts[0]!)
    const beat = Math.min(0.04, RUN / Math.max(1, pts.length - 2))
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1]!, pts[i]!]
      // 천둥에 맞고 살아남은 적은 규칙의 사슬에서 제 자신으로 한 번 튄다: 그릴 것이 없으니 세지 않는다
      if (a[0] === b[0] && a[1] === b[1]) continue
      if (!all && this.leaps++ >= LEAPS) return
      const [from, at] = [body(a), body(b)]
      this.storm.leap(from, at, 0.1, 0.4, wait + (i - 1) * beat, -9, own(a))
      const d = Math.hypot(at.x - home.x, at.z - home.z) || 1
      const out = 1 + Math.max(0, 1.5 - d) / d
      this.storm.burst(home.x + (at.x - home.x) * out, home.z + (at.z - home.z) * out, 0.55, wait + (i - 1) * beat)
    }
    // 어디서 나갔는지: 주인공의 몸이 먼저 번쩍인다
    if (all) this.storm.flare(wait)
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
    for (const s of Object.values(this.sheets)) s.send()
  }
  /** 여기 선 키 큰 적이 화면에서 주인공을 가리나: 몸 위를 타는 번개는 판보다 앞에 놓인 것이면 어디든 그려져, 그 적의 탈 위에 뜬다 */
  private covers(run: Run, f: { x: number; y: number; kind: FoeKind }) {
    const tall = TOWERS[f.kind]
    if (!tall) return false
    const [right, down] = [(f.x - run.hero.x) * METER, (f.y - run.hero.y) * METER]
    return Math.abs(right) < 0.5 + tall / 3 && down > 2 && down * DEEP < tall * RISE
  }
  private light(run: Run, stand: Stand) {
    const to = this.sheets
    const { x, y, z } = stand
    Marks.hero.value.set(x, y + BODY.up, z)
    this.storm.stand(stand)
    if (this.aura > 0.02) {
      const k = this.aura * (1 + this.surge * 0.9)
      const [far, on] = [1.05 * k, Math.min(1, this.aura)]
      const pulse = on * (1 + 0.08 * Math.sin(this.t * 7))
      const hue = GOD_LIGHT[godNow(run) ?? 'thor']
      // 몸의 빛이 둘레의 땅을 비춘다. 테가 없어 발밑의 고리(벼락이 찬 만큼)나 퍼지는 고리(천둥이 닿는 넓이)와 섞이지 않는다
      to.ground.add({ ...this.storm.on(x, z, 0.05), w: 3 * k, h: 3 * k, shape: [SHAPE.glow, 1.5, 3 * k, 0], hue, alpha: 0.3 * pulse, near: 0.35 })
      to.body.add({ ...this.storm.on(x, z, 0.95), w: 0.3 + far * 1.3, h: 0.85 + far * 1.3, shape: [SHAPE.aura, this.t % 64, far, 0], hue, alpha: pulse, near: GLOW })
      this.sparks.draw(to, this.storm, { x, y, z }, 1 + (k - 1) * 0.6, on, this.veil <= 0 && !run.foes.some((f) => this.covers(run, f)))
    }
    this.powers.draw(to, run, stand)
    this.calls.draw(to, run, stand)
    this.storm.draw(to)
  }
}
