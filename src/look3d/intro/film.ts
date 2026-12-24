import type { Foe, Run, RunEvent } from '../../game/run'
import type { Painter } from '../draw'
import type { Troupe } from '../foes'
import { SIZE, type Hero } from '../hero'
import { METER, type Land } from '../land'
import { PALE, SHAPE, type Lights } from '../marks'
import { clamp, smoothstep, type V3 } from '../models/clay'
import { SEAT } from '../pack'
import { Acting, during } from './acting'
import type { Bear, BearPose } from './bear'
import { Beast } from './beast'
import { Chips } from './chips'
import { Dirt, EARTH, STRAW } from './dirt'
import { bearGlow, blade, circle, heroShade, lens, swingDone, type Swing } from './glow'
import { flight, halo, inHand, landed, lifted, mote, pillar, REST, seated } from './gift'
import { SMALL, type Loose } from './loose'
import type { View } from './screen'
import { AIM, bearAt, BED, BOOK, COMES, eyeAt, HERO, onScreen, T, track, type Eye } from './script'
import { Score } from './sound'

/** 인트로의 대본: 시각마다 누가 어디서 무엇을 하는지. 숲도 주인공도 스스로 만들지 않고, 받은 것(Cast)을 움직인다. 규칙(Run)은 돌리지 않는다 */

/** 대본이 움직이는 것들: 데모의 것을 그대로 받는다 */
export interface Cast {
  painter: Painter
  land: Land
  forest: ReturnType<Land['build']>
  hero: Hero
  /** 등에서 떨어져 있는 책 */
  book: Loose
  bear: Bear
  troupe: Troupe
  lights: Lights
}

/** 주먹: [때, 빼는 체력]. 두 번째로 일어서기 전과 뒤 */
const PUNCHES = [0, 0.42, 0.84, 1.26, 1.68, 2.1, 2.52, 2.94].map((d) => T.punch + 0.05 + d)
/** 첫 무리에게 휘두르는 주먹 */
const BRAWL = [0, 0.42, 0.84, 1.26, 1.68, 2.1].map((d) => T.foes + 1.35 + d)
const SPAN = 1.7
/** 책을 들고 선 쪽 */
const HOLD = 0.95

export class Film {
  /** 대본의 시각 */
  t = 0
  /** 카메라를 손으로 잡는다 (곰만 볼 때) */
  hold: { x: number; z: number; half: number } | null = null
  bearAt: { pose: BearPose; yaw: number; gone?: number } | null = null
  readonly view: View = { black: 1, hud: 0, boss: 0, life: 1, lag: 1, menu: 0, keys: null, bang: null, label: null }
  /** 그림자가 적어도 이만큼은 덮는다 (미터). 0이면 보이는 넓이를 따른다 */
  reach = 0
  private hop = 0
  private swings: Swing[] = []
  private readonly foes: Foe[] = []
  private readonly killed: RunEvent[] = []
  readonly acting: Acting
  readonly dirt: Dirt
  readonly beast: Beast
  /** 낼 소리를 적는 악보 */
  readonly score = new Score()
  /** 다시 시작할 때 이어 쓴다: 새로 만들면 그릴 것이 쌓인다 */
  readonly chips: Chips
  private readonly origin: { x: number; y: number }

  /** aspect 는 화면의 가로 나누기 세로 */
  constructor(
    readonly cast: Cast,
    public aspect: number,
    chips?: Chips,
  ) {
    this.acting = new Acting(cast.hero.mover)
    this.dirt = new Dirt(cast.land)
    this.beast = new Beast(cast.bear, this.dirt, this.score)
    this.chips = chips ?? new Chips(cast.painter, cast.land)
    const at = cast.land.at(0, 0)
    this.origin = { x: at.x, y: at.z }
  }
  /** 보이는 자리: 가운데(미터)와 넓이의 반 */
  get eye(): Eye {
    if (this.hold) return { x: this.hold.x, z: this.hold.z, wide: this.hold.half }
    return eyeAt(this.t, this.aspect)
  }
  get bear() {
    return this.cast.bear
  }

  /** dt 초 나아간다 */
  step(dt: number) {
    const was = this.t
    const t = (this.t += dt)
    const at = (when: number) => was < when && t >= when
    const { view, bear, dirt } = this
    const { hero } = this.cast
    dirt.fade(dt)

    // ===== 곰 =====
    const [x, z] = track(HERO, t, false) as [number, number]
    const { score } = this
    score.ear = { x, z }
    this.bearStep(was, t, dt)
    // 아직 보이지 않는 곰의 발소리다. 뒤의 것이 조금 더 크다
    for (const [d, hard, name, far] of [[T.thud[0]!, 0.55, 'thud', 16], [T.thud[1]!, 0.8, 'step', 12.6]] as const)
      if (at(d)) {
        dirt.shake(hard)
        score.call(name, far)
      }
    if (at(T.bang)) score.call('bang')

    // ===== 주인공 =====
    const punch = PUNCHES.find((p) => at(p))
    const brawl = BRAWL.some((p) => at(p))
    let slash: number | undefined
    if (punch !== undefined) {
      // 박힌 앞발 사이로 내려온 머리를, 일어선 뒤에는 배를 때린다
      const to = t < T.rear2 ? { x: 16.75, z: 1.45 } : { x: bear.x - 0.5, z: bear.z + 0.4 }
      const a = Math.atan2(to.z - z, to.x - x)
      slash = Math.PI / 2 - a
      this.swings.push({ x, z, a, t: 0 })
      this.beast.hit()
      view.life = Math.max(0, 1 - (PUNCHES.indexOf(punch) + 1) / PUNCHES.length)
      dirt.puff(x + Math.cos(a) * 1.1, z + Math.sin(a) * 1.1, 12, STRAW, 2.4, 0.15, 2.2)
    }
    if (brawl) slash = this.brawl(x, z)
    view.lag += (view.life - view.lag) * (1 - Math.exp(-dt * 4))
    // 정신을 차리는 몸은 천천히 일어난다
    const slow = t > T.wake && t < T.stood ? 0.47 : 1
    if (was === 0) hero.mover.face(BED.yaw)
    this.play(t)
    this.acting.face =
      t > T.stood - 0.2 && t < T.bang - 0.05 ? 0.15
      : t >= T.bang - 0.05 && t < T.near - 0.35 ? (t < T.meet ? 0.85 : 1.35)
      : t > T.touch - 0.1 && t < T.dodge ? 1.5
      : t > T.slam && t < T.fall + 0.8 ? 1.7
      : t >= T.fall + 0.8 && t < T.go ? 1.5
      : t > T.pick - 0.1 && t < T.foes + 0.3 ? (t < T.wear - 0.1 ? HOLD : 2.6)
      : null
    hero.update({ x, z, down: t < T.wake, slash, relics: [] }, dt * slow)
    // 놀라는 순간 곰이 있는 쪽에서 흙먼지와 나무껍질이 밀려온다. 밀릴 때는 발밑에서 인다
    if (at(T.thud[1]!))
      for (let i = 0; i < 70; i++) {
        const [px, py, pz, vx, vy, life] = [18.6 + dirt.rand() * 2.4, 0.1 + dirt.rand() ** 2 * 0.9, -1.8 + dirt.rand() * 3, -7 - dirt.rand() * 4, 0.9 + dirt.rand(), 0.8 + dirt.rand() * 0.6]
        if (i % 3) dirt.dust.push({ x: px, y: py, z: pz, vx, vy, vz: 0, t: 0, life, size: 0.36, hue: EARTH, float: false, dim: 0.4 })
        else this.chips.toss(px, py + 0.2, pz, vx, vy + 0.6, 0, life + 1.4)
      }
    if (t > T.touch && t < T.touch + 1.1 && Math.floor(was * 14) !== Math.floor(t * 14)) dirt.puff(x - 0.2, z + 0.1, 3, EARTH, 1.3, 0.24, 0.9)

    // ===== 책 =====
    this.bookStep(was, t)

    // ===== 뒤따라 몰려오는 것들 =====
    this.packStep(t, dt, x, z)

    // ===== 화면 =====
    view.black = 1 - smoothstep(T.light, T.light + 2.2, t) + smoothstep(T.end - 0.7, T.end - 0.1, t)
    view.hud = smoothstep(T.hud, T.hud + 0.9, t)
    view.boss = smoothstep(T.hud + 0.25, T.hud + 1.35, t) * (1 - smoothstep(T.fall + 0.6, T.fall + 1.2, t))
    view.menu = smoothstep(T.home + 0.1, T.home + 0.7, t)

    this.hop = t > T.bang && t < T.bang + 0.42 ? 0.42 * Math.sin((Math.PI * (t - T.bang)) / 0.42) : 0
    dirt.step(dt)
    this.chips.step(dt)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => !swingDone(s))
  }

  /** 주인공의 연기 */
  private play(t: number) {
    // 둘레를 살핀다: 왼쪽, 오른쪽, 그리고 소리가 난 쪽
    const look = track([[T.look, 0, 0], [T.look + 0.45, 0.95, 0.05], [T.look + 0.95, 0.95, 0], [T.look + 1.45, -0.95, 0.05], [T.look + 1.95, -0.95, 0], [T.thud[0]! + 0.25, 0, -0.1], [T.bang, 0.2, 0]], t) as [number, number]
    this.acting.set({
      wary: during(t, T.look, 0.35, T.thud[0]!, 0.3),
      look: t > T.look && t < T.bang + 0.1 ? look : null,
      start: during(t, T.bang, 0.1, T.bang + 0.95, 0.55),
      // 곰이 다가오는 동안 몸을 낮추고 주먹을 든다
      guard: during(t, T.walk, 0.6, T.near, 0.3),
      brace: during(t, T.touch - 0.12, 0.17, T.touch + 1.1, 0.25),
      reel: during(t, T.home - 0.05, 0.17, T.home + 0.2, 0.55),
      reach: during(t, T.pick, 0.25, T.wear, 0.3),
    })
  }

  private bearStep(was: number, t: number, dt: number) {
    const { bear, beast, dirt } = this
    if (this.bearAt) {
      Object.assign(bear, { pose: this.bearAt.pose, yaw: this.bearAt.yaw, gone: this.bearAt.gone ?? 0, shown: true })
      return
    }
    // 어둠 속에서 걸어 나와 멈췄다가, 으르렁대고, 터벅터벅 다가온다
    const at = bearAt(t)
    bear.shown = t > COMES && bear.gone < 6.7
    bear.lit = smoothstep(COMES, T.roar - 0.3, t) * 0.75 + 0.25
    beast.move(at.x, at.z, at.yaw, dt, t > COMES + dt * 2)
    if (was < T.roar && t >= T.roar) {
      dirt.shake(0.75)
      this.score.call('roar')
    }
    // 크게 일어섰다가 내리치고, 다시 일어서다 무너진다
    const again = t >= T.rear2
    const up = again ? T.rear2 : T.rear
    beast.act(
      {
        roar: during(t, T.roar - 0.15, 0.25, T.walk - 0.35, 0.35),
        shove: during(t, T.touch - 0.2, 0.3, T.touch + 1, 0.3),
        rear: smoothstep(up, up + 0.75, t) * (again ? 1 : 1 - smoothstep(T.slam, T.slam + 0.5, t)),
        shiver: smoothstep(up + 0.8, up + 1.3, t),
        slam: during(t, T.slam - 0.13, 0.13, T.slam + 2, 0.5),
      },
      t,
    )
    if (was < T.slam && t >= T.slam) {
      const hit = this.zoneAt()
      beast.struck(hit.x, hit.z)
    }
    if (was < T.fall && t >= T.fall) {
      dirt.shake(1.1)
      dirt.puff(bear.x, bear.z, 34, EARTH, 3.6, 0.4, 1.6)
      dirt.rings.push({ x: bear.x, z: bear.z, t: 0, life: 0.7, r: 4.2, wide: 0.2, hue: PALE })
    }
    bear.gone = Math.max(0, t - T.fall)
  }
  /** 내려치는 자리: 곰의 앞 */
  private zoneAt() {
    const { bear } = this
    return { x: bear.x + Math.sin(AIM) * 2.5, z: bear.z + Math.cos(AIM) * 2.5 }
  }

  private bookStep(was: number, t: number) {
    const { bear, dirt } = this
    const { book, land, hero } = this.cast
    const { root } = hero.mover
    const ground = land.height(BOOK.x, BOOK.z)
    book.shown = t > T.drop - 0.25
    book.strap = !book.mine && t > T.wear + 0.3
    const down: V3 = [BOOK.x, ground + REST, BOOK.z]
    if (t < T.pick) {
      const k = clamp((t - T.drop) / (T.land - T.drop))
      Object.assign(book, flight([bear.x - 0.2, ground + 1.5, bear.z + 0.3], down, k), { size: SMALL })
      if (k >= 1) book.at[1] += 0.045 * Math.sin((t - T.land) * 2.2)
    } else Object.assign(book, lifted(down, inHand(root.x * SIZE, root.y * SIZE, root.z * SIZE, HOLD), smoothstep(T.pick, T.pick + 0.6, t)))
    if (was < T.land && t >= T.land) landed(dirt, BOOK.x, BOOK.z)
    if (was < T.wear && t >= T.wear) book.wear()
    if (was < T.home && t >= T.home) seated(dirt, root.x * SIZE, root.z * SIZE)
    if (t > T.land && t < T.wear && Math.floor(was * 12) !== Math.floor(t * 12)) mote(dirt, BOOK.x, ground, BOOK.z)
  }

  /** 가까운 몬스터 쪽으로 주먹을 휘두른다. 두 번 맞으면 흩어진다. 돌려주는 것은 휘두른 쪽 */
  private brawl(x: number, z: number): number | undefined {
    const near = this.foes
      .map((f) => {
        const p = this.cast.land.at(f.x, f.y)
        return { f, dx: p.x - x, dz: p.z - z, d: Math.hypot(p.x - x, p.z - z) }
      })
      .sort((a, b) => a.d - b.d)
    if (!near[0]) return
    const a = Math.atan2(near[0].dz, near[0].dx)
    this.swings.push({ x, z, a, t: 0 })
    for (const { f, dx, dz, d } of near) {
      if (d > 2 || Math.cos(Math.atan2(dz, dx) - a) < 0.3) continue
      f.hp -= 5
      f.flash = 0.14
      this.dirt.puff(x + dx * 0.8, z + dz * 0.8, 6, STRAW, 1.8, 0.11, 1.8)
      if (f.hp > 0) continue
      this.foes.splice(this.foes.indexOf(f), 1)
      this.killed.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 0 })
    }
    return Math.PI / 2 - a
  }

  private packStep(t: number, dt: number, x: number, z: number) {
    const { foes } = this
    const start = T.foes - 0.2
    const events = this.killed.splice(0)
    if (t > start && !foes.length) {
      const spots: readonly (readonly [string, number, number])[] = [['runner', 23.2, -0.9], ['grunt', 24.0, 1.4], ['grunt', 24.4, 0.2], ['runner', 24.8, 2.2], ['grunt', 25.8, -1.4], ['shooter', 26.4, 1.4], ['grunt', 27, 0.2], ['runner', 28.2, -0.9], ['grunt', 29, 2.0], ['grunt', 30, -1.2]]
      spots.forEach(([kind, fx, fz], i) => foes.push({ id: 11 + i * 3, kind, x: (fx - this.origin.x) / METER, y: (fz - this.origin.y) / METER, vx: 0, vy: 0, hp: 9, r: 6, aggro: true, speed: 40, cd: 9, wind: 0, dashT: 0, flash: 0 } as unknown as Foe))
    }
    const hero = { x: (x - this.origin.x) / METER, y: (z - this.origin.y) / METER }
    foes.forEach((f, i) => {
      const [dx, dy] = [hero.x - f.x, hero.y - f.y]
      const d = Math.hypot(dx, dy) || 1
      f.flash = Math.max(0, f.flash - dt)
      if (d < 26) return
      const v = (i % 3 ? 2.1 : 2.7) / METER
      f.x += (dx / d) * v * dt
      f.y += (dy / d) * v * dt
    })
    this.cast.troupe.update({ hero, down: 0, foes } as unknown as Run, events, dt)
  }

  // ===== 그리기 =====
  draw() {
    const { painter, forest, lights, hero, book, bear, troupe } = this.cast
    const { t, dirt } = this
    const { eye } = this
    const { x: cx, z: cz, wide } = eye
    const half = lens(painter, eye, this.aspect, this.reach)
    forest.look(cx, cz, half)

    book.draw()
    hero.draw()
    // 놀라면 온몸이 튀어 오른다
    for (const b of hero.parts) b.mesh.instanceMatrix.array[13]! += this.hop
    bear.draw()
    this.chips.draw()
    troupe.draw(lights, cx, cz, half)

    this.glow()
    for (const m of Object.values(lights)) m.send()
    const shift = dirt.shift(t, wide)
    painter.draw(cx + shift.x, cz + shift.z)
  }

  /** 그림 위에 얹을 화면 표시: 세계의 자리를 w×h 화면의 픽셀로 옮긴다 */
  overlay(w: number, h: number): View {
    const { view, t, hop } = this
    const { hero, land } = this.cast
    const at = onScreen(this.eye, w, h)
    const root = hero.mover.root
    const since = t - T.bang
    view.bang = since > 0 && since < 1.25 ? { ...at(root.x * SIZE, root.y * SIZE + 2.15 + hop, root.z * SIZE), t: since } : null
    const shown = during(t, T.land + 0.1, 0.3, T.go + 0.2, 0.25)
    view.label = shown > 0 ? { ...at(BOOK.x, land.height(BOOK.x, BOOK.z) + 1.1, BOOK.z), k: shown } : null
    const keys = during(t, T.hud + 0.2, 0.5, T.near - 0.15, 0.25)
    view.keys = keys > 0 ? { ...at(BED.x, 0, BED.z + 1.35), k: keys } : null
    return view
  }

  private glow() {
    const { bear, t } = this
    const { lights, land, hero } = this.cast
    bearGlow(lights, land, bear)
    if (this.hold) return
    const root = hero.mover.root
    if (t > T.stood) heroShade(lights, root.x * SIZE, root.y * SIZE, root.z * SIZE)
    // 내려칠 자리: 차오르면 떨어진다
    if (t >= T.rear + 0.15 && t <= T.slam) {
      const at = this.zoneAt()
      circle(lights, land, at.x, at.z, SPAN, clamp((t - T.rear - 0.15) / (T.slam - T.rear - 0.15)))
    }
    // 밀린 발이 흙에 남긴 두 줄
    const drag = smoothstep(T.touch, T.touch + 0.1, t) * (1 - smoothstep(T.touch + 1.1, T.rear + 0.2, t))
    if (drag > 0) {
      const long = Math.max(0.05, (17.1 - track(HERO, Math.min(t, T.touch + 1.15), false)[0]!) / 2)
      const turn = Math.atan2(0.3, -1.7)
      for (const s of [-0.17, 0.17]) lights.ground.add({ x: 17.1 - long, y: land.height(16.3, 0.8) + 0.05, z: 0.68 + long * 0.18 + s, turn, w: long, h: 0.14, shape: [SHAPE.streak, long, 0.08, 0], hue: [0.42, 0.44, 0.46], alpha: 0.8 * drag, near: 0.1 })
    }
    for (const s of this.swings) blade(lights, land, s)
    this.dirt.draw(lights)
    // 떨어진 책의 기둥. 손앞의 책과 등에 앉은 책도 빛난다
    pillar(lights, land, BOOK.x, BOOK.z, smoothstep(T.land - 0.05, T.land + 0.25, t) * (1 - smoothstep(T.pick + 0.1, T.pick + 0.6, t)), t)
    const flying = smoothstep(T.drop, T.drop + 0.15, t) * (1 - smoothstep(T.land, T.land + 0.2, t))
    const { book } = this.cast
    halo(lights, book.mine ? book.at : [root.x * SIZE, (root.y + SEAT.at[1]) * SIZE, root.z * SIZE], Math.max(flying, smoothstep(T.pick, T.pick + 0.4, t) * (1 - smoothstep(T.home + 0.7, T.home + 1.3, t))))
  }
}
