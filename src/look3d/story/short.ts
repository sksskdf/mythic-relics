import type { Audio } from '../../audio/audio'
import type { Foe, Run, RunEvent } from '../../game/run'
import { Painter } from '../draw'
import { Feel } from '../feel'
import { Troupe, type Mask } from '../foes'
import { Storm, type Sheets } from '../gods'
import { bakeHero, Hero, readHero, SIZE } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land, METER, viewOf } from '../land'
import { Marks, SHAPE, type Hue, type Lights } from '../marks'
import { PACKS } from '../pack'
import { HIGH } from '../quality'
import { Night, REGION } from '../start'
import { STAGE, track, type Key } from './film'
import { Tape } from './tape'

/**
 * 휴대폰 크기의 짧은 영상 넷 (#304, 2026-12-25 1시 50분): 두 유물이 터지는 차례와, 달려가 멈춘 첫 주먹을 눈으로 견준다.
 * 스토리보드(film.ts)와 달리 데모(night.ts)의 부품과 그리는 차례를 그대로 쓴다: 맞은 티 · 멈칫 · 윤곽선이 데모에서 나오는 대로 나온다.
 * 규칙(Run)은 돌리지 않는다. 주먹과 몬스터는 여기서 움직이고, 규칙이 내는 것과 같은 사건을 그림에 건넨다. 자리는 규칙의 단위다 (19.2 = 1미터).
 */

const FPS = 60
const PHONE = { w: 390, h: 844, ratio: 2 }
/** 주먹 사이 (초): 사용자가 해 본 데모의 몸 */
const EVERY = 0.39
/** 팔이 닿는 때 (초, feel.ts REACHED). 첫 유물은 여기서 터진다 */
const REACHED = 0.08
/** 다음 유물이 늦는 시간 (초) */
const NEXT = 0.12
/** 주먹이 닿는 거리와 한쪽 각 (run.ts slash) */
const REACH = 40
const SWEEP = 1.25
/** 고리의 반지름: 내 둘레에서, 몬스터에게서 */
const RING = { mine: 56, foe: 39, life: 0.55 }
/** 다음 유물이 터질 몬스터를 찾는 거리 */
const FAR = 58
/** 빈손 네 대에 쓰러진다. 조각 둘이 든 책의 주먹과 유물이 주는 피해 */
const HP = 4
const HARM = { fist: 1.5, bolt: 0.75, ring: 0.45 }
/** 벼락의 굵기 · 남는 시간 · 친 자리의 빛살: 데모의 묠니르 그대로다 (gods.ts bolt). 빛살은 베기가 지나는 데보다 바깥(clear 미터)에서 튄다 */
const BOLT = { wide: 0.1, life: 0.4, burst: 0.55, clear: 1.5 }
/** 아이기스의 빛 (emblem.ts 의 빛깔을 powers.ts 가 푼 값) */
const BLUE: Hue = [0.108, 0.287, 3.005]
/** 달려가 멈춘 첫 주먹: 멈춘 뒤 나가는 때, 세기, 유물마다 터지는 몬스터의 수 */
const HALT = { wait: 0.15, hard: 2.5, most: 5 }

type Relic = 'bolt' | 'ring'
interface Clip {
  name: string
  long: number
  /** 유물이 터지는 차례. 한 칸에 든 것은 한꺼번에 터진다 */
  book: readonly (readonly Relic[])[]
  /** 주인공의 걸음 (초, 무대에서 잰 미터) */
  path: readonly Key[]
  /** 첫 주먹이 나갈 수 있는 때 */
  from: number
  /** 달려가 멈추는 때들 */
  halts?: readonly number[]
  foes: readonly (readonly [x: number, z: number])[]
}

/** 오른쪽 부채꼴로 다가오는 떼 스물넷 (미터) */
const FAN = Array.from({ length: 24 }, (_, i) => {
  const [a, r] = [(((i * 0.618) % 1) - 0.5) * 2.3, i < 5 ? 1.7 + i * 0.12 : 2.8 + (i - 5) * 0.32]
  return [Math.cos(a) * r, Math.sin(a) * r * 1.15] as const
})
/** (x, z) 둘레에 뭉친 n 마리 */
const crowd = (x: number, z: number, n: number, wide = 1) =>
  Array.from({ length: n }, (_, i) => {
    const [a, r] = [i * 2.4, Math.sqrt(i + 0.6) * 0.62 * wide]
    return [x + Math.cos(a) * r, z + Math.sin(a) * r * 1.15] as const
  })
const still = { long: 4, path: [[0, 0, 0]], from: 0.35, foes: FAN } as const
const CLIPS: readonly Clip[] = [
  { name: '1', ...still, book: [['bolt'], ['ring']] },
  { name: '2', ...still, book: [['ring'], ['bolt']] },
  { name: '3', ...still, book: [['bolt', 'ring']] },
  // 걸으며 치다가 떼로 달려 들어가 서고, 선 채로 몇 번 친 뒤 다음 떼로 달려 들어가 다시 선다
  {
    name: '4', long: 7, book: [['ring'], ['bolt']], from: 0.3, halts: [2.1, 5.23], path: [[0, -6.2, 0], [1.1, -4.6, 0.1], [2.1, -1.3, 0], [3.7, -1.3, 0], [5.23, 3.2, 0.2]],
    foes: [...crowd(-3.9, 0, 9, 1.25), ...crowd(-0.5, 0, 26), ...crowd(4.2, 0.2, 21)],
  },
]

interface Point {
  x: number
  y: number
}
interface Actor extends Foe {
  /** 밀려나는 빠르기 */
  kx: number
  ky: number
}

class Short {
  /** 규칙의 시각. 세상이 멈추면 함께 멈춘다 */
  private t = 0
  private next: number
  /** 달려가 멈춰 큰 주먹을 낸 횟수 */
  private halted = 0
  private events: RunEvent[] = []
  private foes: Actor[] = []
  private due: { t: number; go: () => void }[] = []
  private rings: (Point & { r: number; a: number; from: number; t: number })[] = []
  private quake = 0
  private hero: Point & { moving: boolean }
  private readonly eye: { x: number; z: number }
  /** 주먹이 나가고 유물이 터진 때 (영상의 초). 찍는 스크립트가 적는다 */
  readonly told: { what: string; at: number }[] = []
  private frames = 0

  private constructor(
    readonly clip: Clip,
    private readonly gl: HTMLCanvasElement,
    private readonly land: Land,
    private readonly painter: Painter,
    private readonly lights: Lights,
    private readonly sheets: Sheets,
    private readonly half: Marks,
    private readonly storm: Storm,
    private readonly forest: ReturnType<Land['build']>,
    private readonly troupe: Troupe,
    private readonly body: Hero,
    private readonly feel: Feel,
    private readonly base: Run,
    private readonly view: ReturnType<typeof viewOf>,
  ) {
    this.next = clip.from
    this.hero = { ...this.at(0), moving: false }
    clip.foes.forEach(([x, z], i) => {
      const runner = i % 4 === 1
      this.foes.push({ id: i + 1, kind: runner ? 'runner' : 'grunt', ...this.rule(x, z), hp: HP, max: HP, speed: runner ? 44 : 34, r: 5, flash: 0, aggro: true, wind: 0, dashT: 0, cd: 9, vx: 0, vy: 0, kx: 0, ky: 0, pack: 0, stone: 0 } as unknown as Actor)
    })
    this.eye = land.at(this.hero.x, this.hero.y)
    // 첫 장부터 숨을 쉬며 무리를 보고 서 있다
    body.mover.face(Math.PI / 2)
    for (let i = 0; i < 90; i++) {
      this.settle(1 / 60, false)
      this.show(1 / 60)
    }
  }

  static async open(name: string, gl: HTMLCanvasElement) {
    const clip = CLIPS.find((c) => c.name === name)!
    let dice = 304
    const { run } = new Night(() => (dice = (dice * 16807) % 2147483647) / 2147483647)
    const land = new Land(run.map, REGION)
    const kiln = new Kiln(1)
    kiln.go()
    const painter = new Painter(gl, HIGH)
    const view = viewOf(PHONE.w, PHONE.h)
    painter.pen = Marks.pen.value = view.pen
    painter.resize(PHONE.w, PHONE.h, PHONE.ratio, view.half)
    const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
    // 유물의 빛은 데모처럼(gods.ts newSheets) 주인공의 그늘과 주먹의 날보다 먼저 그린다
    const [ground, air, half] = [new Marks(true, 448, 2.2, 0.6), new Marks(false, 448, 2.6, 0.6), new Marks(true, 64, 2.2, 0.6)]
    // 판의 왼쪽 반을 접어 오른쪽 반만 그린다: 같은 고리가 주먹이 나간 쪽 반만 남는다
    const plane = (half.mesh.geometry as { getAttribute(name: string): { count: number; getX(i: number): number; setX(i: number, x: number): void } }).getAttribute('position')
    for (let i = 0; i < plane.count; i++) plane.setX(i, Math.max(0, plane.getX(i)))
    for (const m of [...Object.values(lights), ground, air, half]) painter.add(m.mesh)
    const troupe = new Troupe(painter, land)
    const [woods, pack, parts] = await Promise.all([kiln.take(WOODS), kiln.take(PACK), bakeHero(PACKS.book)])
    const forest = land.build(painter, (model, cap, casts) => painter.batch(woods.get(model)!, 'still', cap, casts))
    for (const [mask, b] of pack) troupe.join(mask as Mask, b)
    const body = new Hero(painter, land, parts, PACKS.book)
    for (const b of body.parts) painter.outline(b)
    await painter.warm()
    await painter.ripen()
    const feel = new Feel(land, { play() {} } as unknown as Audio)
    return new Short(clip, gl, land, painter, lights, { ground, air, body: air, skin: air, dial: ground, tell: air }, half, new Storm(land), forest, troupe, body, feel, run, view)
  }

  /** 무대에서 잰 미터를 규칙의 자리로 */
  private rule(x: number, z: number): Point {
    const o = this.land.at(0, 0)
    return { x: (x + STAGE.x - o.x) / METER, y: (z + STAGE.z - o.z) / METER }
  }
  private at(t: number): Point {
    const [x, z] = track(this.clip.path, t, false) as [number, number]
    return this.rule(x, z)
  }
  /** 그림이 읽는 규칙의 상태 */
  private get run(): Run {
    const { hero, foes, base } = this
    const now = { hero: { ...base.hero, ...hero }, foes, relics: {}, bullets: [], gems: [], down: 0, thor: null, hasClass: () => false }
    return Object.create(base, Object.fromEntries(Object.entries(now).map(([k, value]) => [k, { value }]))) as Run
  }

  // ===== 싸움 =====
  /** 규칙(hurtFoe)과 같은 차례로 알린다 */
  private hurt(f: Actor, amt: number, src: 'slash' | 'storm' | null) {
    if (f.hp <= 0) return
    f.hp -= amt
    f.flash = 0.14
    // 고리에 맞은 것에는 별을 띄우지 않는다: 데모에서 유물의 별은 모두 금빛이라 벼락으로 보인다
    if (src) this.events.push({ type: 'hit', x: f.x, y: f.y - f.r, amt, crit: false, color: '#fff', big: false, src, boss: false } as RunEvent)
    if (f.hp <= 0) this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 0 })
  }
  /** 어디서 터지든 나에게서 바깥으로 민다 */
  private push(f: Actor, v: number) {
    const d = this.gap(f) || 1
    f.kx += ((f.x - this.hero.x) / d) * v
    f.ky += ((f.y - this.hero.y) / d) * v
  }
  private gap(a: Point, b: Point = this.hero) {
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  /** 가장 가까운 놈에게 친다. 닿는 놈이 없으면 치지 않는다 */
  private punch(big: boolean) {
    const { hero, clip } = this
    const near = this.foes.filter((f) => f.hp > 0).sort((a, b) => this.gap(a) - this.gap(b))
    const first = near[0]
    if (!first || this.gap(first) > REACH + first.r) return false
    const a = Math.atan2(first.y - hero.y, first.x - hero.x)
    const hit = near.filter((f) => this.gap(f) < REACH + f.r && Math.cos(Math.atan2(f.y - hero.y, f.x - hero.x) - a) > Math.cos(SWEEP))
    this.events.push({ type: 'swing', x: hero.x, y: hero.y, a, r: REACH })
    this.tell(big ? '큰 주먹' : '주먹')
    const [hard, most] = big ? [HALT.hard, HALT.most] : [1, 1]
    for (const f of hit) {
      this.hurt(f, HARM.fist * hard, 'slash')
      this.push(f, 26)
    }
    /** 앞 유물이 닿은 몬스터들 */
    let touched = hit
    clip.book.forEach((relics, i) =>
      this.due.push({
        t: this.t + REACHED + i * NEXT,
        go: () => {
          const from = i ? this.busy(touched, most) : hit.slice(0, most)
          const mine = !i && relics[0] === 'ring'
          touched = relics.flatMap((r) => (r === 'bolt' ? this.bolt(from, hard) : this.ring(mine && !big ? [] : from, mine, a, hard)))
          if (big) this.quake = 0.75
        },
      }),
    )
    return true
  }
  /** 나에게서 멀지 않은 것 가운데 둘레가 붐비는 차례로 n 마리 */
  private busy(list: readonly Actor[], n: number): Actor[] {
    const round = (f: Actor) => this.foes.filter((o) => o.hp > 0 && this.gap(f, o) < RING.foe).length
    const close = list.filter((f) => this.gap(f) < FAR)
    return [...(close.length ? close : list)].sort((a, b) => round(b) - round(a)).slice(0, n)
  }
  /** 맞은 몸에서 짧은 벼락이 사방으로 튄다 (확정한 그림의 조각 하나: grow.ts bolts) */
  private bolt(from: readonly Actor[], hard: number): Actor[] {
    this.tell('벼락')
    const { storm, land } = this
    for (const f of from) {
      const { x, z } = land.at(f.x, f.y)
      const here = storm.on(x, z, 0.8)
      // 맞는 순간의 흰 번쩍임에 묻히지 않게, 빛살은 데모처럼 몸의 등 쪽에서 튄다
      const home = land.at(this.hero.x, this.hero.y)
      const d = Math.hypot(x - home.x, z - home.z) || 1
      const out = 1 + Math.max(0, BOLT.clear - d) / d
      storm.burst(home.x + (x - home.x) * out, home.z + (z - home.z) * out, BOLT.burst)
      for (const [dx, dy] of [[-0.75, 0.6], [0.7, 0.75], [0.95, -0.1], [-0.6, -0.4]] as const) storm.leap(here, { x: here.x + dx * 0.7, y: here.y + dy * 0.7, z: here.z }, BOLT.wide, BOLT.life, 0, 1.4)
      this.hurt(f, HARM.bolt * hard, 'storm')
    }
    return [...from]
  }
  /** 주먹이 나간 쪽 반만 있는 파란 고리: 내 둘레에서(mine), 그리고 from 에게서 */
  private ring(from: readonly Actor[], mine: boolean, a: number, hard: number): Actor[] {
    this.tell('고리')
    const { x, y } = this.hero
    const spots = [...(mine ? [{ x, y, r: RING.mine, from: 0.62 }] : []), ...from.map((f) => ({ x: f.x, y: f.y, r: RING.foe, from: 0.15 }))]
    for (const s of spots) this.rings.push({ ...s, a, t: 0 })
    const inside = this.foes.filter((f) => f.hp > 0 && spots.some((s) => this.gap(f, s) < s.r && Math.cos(Math.atan2(f.y - s.y, f.x - s.x) - a) > -0.05))
    for (const f of inside) {
      this.push(f, 60)
      this.hurt(f, HARM.ring * hard, null)
    }
    return inside
  }
  private tell(what: string) {
    this.told.push({ what, at: +(this.frames / FPS).toFixed(3) })
  }

  /** 몬스터가 다가오고(walk), 밀리고, 서로 비켜 선다 */
  private settle(dt: number, walk: boolean) {
    const { hero, foes } = this
    for (const f of foes) {
      const [dx, dy] = [hero.x - f.x, hero.y - f.y]
      const d = Math.hypot(dx, dy) || 1
      if (walk && d > 25 && Math.hypot(f.kx, f.ky) < 14) {
        // 달려 들어갈 떼는 주인공이 올 때까지 천천히 온다
        const pace = f.speed * (this.clip.halts ? (d < 60 ? 0.9 : 0.25) : 1)
        f.x += (dx / d) * pace * dt
        f.y += (dy / d) * pace * dt
      }
      f.x += f.kx * dt
      f.y += f.ky * dt
      const drag = Math.exp(-dt * 4.5)
      f.kx *= drag
      f.ky *= drag
      f.flash = Math.max(0, f.flash - dt)
      if (d >= 21) continue
      // 주인공의 몸을 비킨다
      f.x -= (dx / d) * (21 - d)
      f.y -= (dy / d) * (21 - d)
    }
    for (const [i, f] of foes.entries())
      for (const o of foes.slice(i + 1)) {
        const [ax, ay] = [f.x - o.x, f.y - o.y]
        const e = Math.hypot(ax, ay) || 1
        if (e >= 22) continue
        const k = ((22 - e) / e) * Math.min(0.5, dt * 8)
        f.x += ax * k
        f.y += ay * k
        o.x -= ax * k
        o.y -= ay * k
      }
  }

  /** 그림에 한 걸음을 알린다 (night.ts 와 같은 차례) */
  private show(dt: number) {
    const { run } = this
    const events = this.events.splice(0)
    this.body.update(readHero(run, events, this.land), dt)
    this.troupe.update(run, events, dt)
    this.feel.update(run, events, dt)
    this.storm.update(dt, this.land.at(this.hero.x, this.hero.y))
    this.foes = this.foes.filter((f) => f.hp > 0)
  }

  /** 영상의 한 장만큼 나아간다 */
  step() {
    const { feel, clip } = this
    let dt = 1 / FPS
    this.frames++
    this.quake = Math.max(0, this.quake - dt * 3.2)
    // 날이 닿으면 세상이 잠깐 멈춘다
    if (feel.hold > 0) {
      feel.hold -= dt
      dt = 0
    }
    if (dt > 0) {
      const t = (this.t += dt)
      const was = this.hero
      const now = this.at(t)
      this.hero = { ...now, moving: this.gap(now, was) > 1e-4 }
      this.settle(dt, true)
      for (const r of this.rings) r.t += dt
      this.rings = this.rings.filter((r) => r.t < RING.life)
      const halt = clip.halts?.[this.halted] ?? Infinity
      const stopped = t >= halt
      // 멈춘 뒤 0.15초 안에 나갈 보통 주먹은 큰 주먹이 대신한다
      if (stopped ? t >= halt + HALT.wait : t >= this.next) {
        if (this.punch(stopped)) this.next = t + EVERY
        if (stopped) this.halted++
      }
      this.due = this.due.filter((d) => {
        if (t < d.t - 1e-6) return true
        d.go()
        return false
      })
      this.show(dt)
    }
    const { x, z } = this.land.at(this.hero.x, this.hero.y)
    const k = 1 - Math.exp(-dt * 9)
    this.eye.x += (x - this.eye.x) * k
    this.eye.z += (z - this.eye.z) * k
  }

  draw() {
    const { eye, view, lights, sheets, feel, storm, painter, run } = this
    const cz = eye.z - 0.9
    const shake = feel.shake()
    const q = this.quake * this.quake * 0.13
    this.forest.look(eye.x, cz, view.half)
    painter.flash = feel.flash(run)
    this.body.draw()
    const { root } = this.body.mover
    const body = { x: root.x * SIZE, y: root.y * SIZE, z: root.z * SIZE, yaw: root.yaw }
    this.troupe.draw(lights, eye.x, cz, view.half)
    Marks.hero.value.set(body.x, body.y + 1.05, body.z)
    storm.stand(body)
    storm.draw(sheets)
    this.halves()
    for (const m of [sheets.ground, sheets.air, this.half]) m.send()
    feel.draw(lights, run, (px, pz) => Math.abs(px - eye.x) < view.half.x + 1 && Math.abs(pz - cz) < view.half.z + 2.5, body)
    for (const m of Object.values(lights)) m.send()
    painter.draw(eye.x + shake.x + Math.sin(this.t * 91) * q, cz + shake.z + Math.cos(this.t * 73) * q)
    return this.gl
  }
  /** 데모의 아이기스(gods.ts shock)와 같은 꼴과 굵기로, 반만 */
  private halves() {
    const shock = (SHAPE as Record<string, number>).shock ?? SHAPE.ring
    for (const s of this.rings) {
      const { x, z } = this.land.at(s.x, s.y)
      const [r, k, wide] = [s.r * METER, s.t / RING.life, 0.36]
      const now = r * (1 - (1 - s.from) * Math.max(0, 1 - k / 0.4) ** 2)
      const base = { x, y: this.land.height(x, z) + 0.06, z, turn: s.a, w: now + wide, h: now + wide, hue: BLUE, near: 0.45 }
      this.half.add({ ...base, shape: [shock, now, wide * (1 - k * 0.5), k] })
      this.half.add({ ...base, y: base.y + 0.26, shape: [SHAPE.ring, now, wide * 0.3 * (1 - k * 0.8), 0], alpha: 0.7 * (1 - k * k) })
    }
  }
}

/** 위아래로 붙일 때 잘라 내는 싸움 자리: 화면의 가운데에서 위로 벗어난 만큼과 높이 (화면의 픽셀) */
const FIGHT = { up: 20, h: 620 }

/** 한 편을 한 장씩 넘기는 손잡이 */
interface Reel {
  long: number
  told: Short['told']
  step(): void
  draw(): HTMLCanvasElement
}
/** 붙일 영상은 저마다 제 창에서 돈다: 한 페이지에 둘을 세우면 함께 쓰는 값이 섞여 한쪽의 나무 그림자가 사라진다 */
async function apart(name: string): Promise<Reel> {
  const frame = Object.assign(document.createElement('iframe'), { src: `${location.pathname}?short=${name}` })
  document.body.append(frame)
  type Inside = Window & { __short: { reel: Reel } }
  while (frame.contentDocument?.title !== 'ok') {
    if (frame.contentDocument?.title === 'bad') throw new Error(`${name}번이 서지 못했다`)
    await new Promise((ok) => setTimeout(ok, 50))
  }
  return (frame.contentWindow as unknown as Inside).__short.reel
}

/**
 * 영상 하나와, 1초를 여덟으로 나눠 그동안의 장을 겹친 그림들. 영상마다 페이지를 새로 연다: 앞 영상의 것이 남지 않는다.
 * ?short=1+2 처럼 적으면 싸움 자리만 잘라 위아래로 붙여 같은 때에 시작한다. ?wide=585 는 영상의 가로다
 */
export async function openShort(film: HTMLCanvasElement) {
  const asked = new URLSearchParams(location.search)
  const names = asked.get('short')!.split(/[ +]/)
  const [w, full] = [PHONE.w * PHONE.ratio, PHONE.h * PHONE.ratio]
  const pair = names.length > 1
  const h = pair ? FIGHT.h * names.length : full
  const canvas = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height })
  const whole = canvas(w, h)
  const g = whole.getContext('2d', { willReadFrequently: true })!
  const wide = 2 * Math.round(+(asked.get('wide') ?? w) / 2)
  // 부호화기는 짝수만 받는다
  Object.assign(film, { width: wide, height: 2 * Math.round((h * wide) / w / 2) })
  const small = film.getContext('2d', { willReadFrequently: true })!
  small.imageSmoothingQuality = 'high'
  const shorts: Reel[] = []
  for (const name of names) {
    if (pair) shorts.push(await apart(name))
    else {
      const f = await Short.open(name, document.createElement('canvas'))
      shorts.push({ long: f.clip.long, told: f.told, step: () => f.step(), draw: () => f.draw() })
    }
  }
  const paint = () => {
    shorts.forEach((f, i) => {
      if (!pair) return g.drawImage(f.draw(), 0, 0, w, h)
      g.drawImage(f.draw(), 0, (full - FIGHT.h) / 2 - FIGHT.up, w, FIGHT.h, 0, i * FIGHT.h, w, FIGHT.h)
      // 두 영상의 사이
      if (!i) return
      g.fillStyle = '#05070c'
      g.fillRect(0, i * FIGHT.h - 4, w, 8)
    })
    small.drawImage(whole, 0, 0, film.width, film.height)
  }
  const step = () => shorts.forEach((f) => f.step())
  const scaled = (from: HTMLCanvasElement, cw: number, ch: number, sy = 0, sh = h) => {
    const c = canvas(cw, ch)
    const to = c.getContext('2d')!
    to.imageSmoothingQuality = 'high'
    to.drawImage(from, 0, sy, w, sh, 0, 0, cw, ch)
    return c
  }
  Object.assign(window, {
    __short: {
      reel: shorts[0],
      /** 시각 t (초) 의 그림 */
      at(t: number) {
        for (let k = 0; k < Math.round(t * FPS); k++) step()
        paint()
        return whole.toDataURL('image/png')
      },
      async film(quality: number) {
        const tape = new Tape(film, quality, FPS)
        const n = Math.round(Math.max(...shorts.map((f) => f.long)) * FPS)
        const sum = new Float32Array(w * h * 4)
        const slices: HTMLCanvasElement[] = []
        let first = ''
        let count = 0
        for (let k = 0; k < n; k++) {
          if (k) step()
          paint()
          await tape.take()
          const image = g.getImageData(0, 0, w, h)
          if (!k) first = [...new Uint8Array(await crypto.subtle.digest('SHA-256', image.data))].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('')
          for (let i = 0; i < sum.length; i++) sum[i]! += image.data[i]!
          count++
          // 다음 장도 같은 칸에 들면 더 겹친다
          if (k + 1 < n && Math.floor(((k + 1) / FPS) * 8 + 1e-6) === slices.length) continue
          for (let i = 0; i < sum.length; i++) image.data[i] = sum[i]! / count
          const c = canvas(w, h)
          c.getContext('2d')!.putImageData(image, 0, 0)
          slices.push(c)
          sum.fill(0)
          count = 0
        }
        // 펼친 그림: 한 줄이 1초다. 한 편이면 싸움이 있는 가운데만 남긴다
        const [sy, sh] = pair ? [0, h] : [h / 2 - 450, 900]
        const [cw, ch] = [260, Math.round((sh * 260) / w)]
        const sheet = canvas(cw * 8, ch * Math.ceil(slices.length / 8))
        slices.forEach((c, i) => sheet.getContext('2d')!.drawImage(scaled(c, cw, ch, sy, sh), (i % 8) * cw, Math.floor(i / 8) * ch))
        const told = shorts.map((f) => f.told)
        return { ...(await tape.done()), size: `${film.width}x${film.height}`, first, told, slices: slices.map((c) => scaled(c, 585, Math.round((h * 585) / w)).toDataURL('image/jpeg', 0.92)), sheet: sheet.toDataURL('image/jpeg', 0.93) }
      },
    },
  })
  document.title = 'ok'
}
