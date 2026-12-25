import type { Run, RunEvent } from '../../game/run'
import { SIZE } from '../hero'
import { METER } from '../land'
import { Marks, SHAPE, type Lights } from '../marks'
import { clamp, lerp } from '../models/clay'
import { Bout } from './bout'
import { Film, type Cast } from './film'
import type { Found } from './found'
import { Gift } from './gift'
import { bearGlow, lens, pensAt } from './glow'
import { reachOf, SIN, zoom } from './inside'
import type { View } from './screen'
import { BED, eyeAt, onScreen, T, type Eye } from './script'
import { SLOW, SUDDEN } from './sound'

/**
 * 인트로의 무대: 대본(Film)을 돌리다가, 조작이 넘어오는 순간부터 규칙의 싸움(Bout)을 그린다. 데모(night.ts)와 연습(studio.ts)이 같은 것을 쓴다.
 *
 * 끼우는 법
 *   const stage = new Stage(cast, w / h)
 *   stage.prime()                       // 검은 화면 뒤에서 한 번: 곰과 땅을 그래픽 카드에 미리 올린다
 *   h = stage.play(h)                   // 규칙이 돌기 전. 대본이 쓰고 남은 시간을 돌려준다
 *   sound.hear(stage.score)             // play 와 fight 뒤마다: 그 걸음에 낼 소리 (sound.ts)
 *   stage.fight(run, night.found, events, h)   // 규칙이 h 초 나아간 뒤, hero.update 앞
 *   stage.film.draw()                   // filming 인 동안에는 이것이 화면을 다 그린다
 *   const eye = stage.look(run, night.found, 평소의 자리, dt)   // 그 뒤에는 이 자리를 보고 그린다. 곰과 책과 흙먼지는 draw 가 그린다
 *   if (stage.free) …                   // 책을 끼고 카메라까지 평소로 돌아왔다: 이제 평소의 자리와 넓이로 그린다
 *   stage = stage.again(book)           // 「처음부터」: 규칙이 곰을 다시 세운 뒤. 새 무대가 7번에서 시작한다
 */

/** 조작 그림: 이만큼(미터) 움직이면 사라지고, 이만큼(초) 서 있으면 다시 뜬다 */
const TAUGHT = 1
const IDLE = 5
/** 넘긴 뒤 검은 화면이 걷히는 시간 (초) */
const DIP = 0.4
/** 곰이 무너진 뒤 막대가 사라지기까지 (초) */
const BAR = { stay: 0.6, fade: 0.6 }

/** 장면의 이름: 끊긴 자리를 적을 때 쓴다 (?fps) */
const SCENES: readonly (readonly [number, string])[] = [[0, '검은 화면'], [T.light, '1 눕기'], [T.wake, '2 일어나기'], [T.look, '3 살피기'], [T.bang, '4 느낌표'], [T.meet - 1.4, '5 곰'], [T.walk, '6 걸음'], [T.hud, '7 넘어옴']]

export class Stage {
  readonly film: Film
  bout: Bout | undefined
  /** 곰이 떨어뜨린 책 */
  readonly gift: Gift
  /** 지난 장에 본 자리 */
  private eye: Eye = { x: 0, z: 0, wide: 1 }
  /** 평소의 선 굵기 (land.ts viewOf) */
  private pen = 1
  private aspect: number
  /** 그림자가 덮는 반지름 (미터): 대본에서 가장 넓은 화면에 맞춰 묶어 둔다 */
  private reach = 0
  private t = 0
  private dip = 0
  /** 조작 그림이 켜진 정도, 켜진 뒤 걸은 거리, 서 있은 시간 */
  private keys = 0
  private walked = 0
  private idle = 0
  private last = { x: 0, y: 0 }
  private lag = 1
  private gone = 0
  private readonly shown = { hud: 0, boss: 0 }

  constructor(
    readonly cast: Cast,
    aspect: number,
    chips?: Film['chips'],
  ) {
    this.film = new Film(cast, aspect, chips)
    this.gift = new Gift(cast, this.film.acting, this.film.dirt)
    this.aspect = aspect
    this.fit(aspect)
  }

  /** 화면의 가로 나누기 세로가 바뀌었다. pen 은 평소의 선 굵기 */
  fit(aspect: number, pen = this.pen) {
    this.pen = pen
    this.aspect = this.film.aspect = aspect
    this.reach = 0
    for (let t = 0; t <= T.over; t += 0.25) {
      const { wide } = eyeAt(t, aspect)
      this.reach = Math.max(this.reach, reachOf({ x: wide, z: wide / aspect / SIN }))
    }
    this.film.reach = this.reach
  }
  /** 대본이 움직이는 중인가: 그동안 규칙은 돌지 않는다 */
  get filming() {
    return !this.bout
  }
  get scene() {
    if (this.filming) return SCENES.filter(([t]) => this.film.t >= t).at(-1)![1]
    return this.gift.menu > 0 ? '책 메뉴' : this.gift.at || (this.gone ? '무너짐' : '싸움')
  }
  /** 낼 소리를 적은 악보 */
  get score() {
    return this.film.score
  }
  /** 책을 끼고 카메라까지 평소로 돌아왔다 */
  get free() {
    return this.gift.free
  }
  /** 음악이 없는 동안: 대본이 도는 때와, 곰이 무너지고 책 메뉴가 뜨기까지 */
  get quiet() {
    return this.filming || this.gift.quiet
  }

  /** 검은 화면 뒤에서 대본이 볼 자리를 미리 그린다: 넓은 땅과 곰, 빛과 그늘이 처음 보이는 장에 멎지 않게 */
  prime() {
    const { bear, forest, painter, lights } = this.cast
    const packs = Object.values(lights)
    // 셈을 미리 옮겨 두어도 처음 그리는 장에 그래픽 카드가 0.1~0.3초 멎는다: 주인공이 일어서며 뒤에 그늘이 질 때였다
    for (const m of packs) {
      m.add({ x: BED.x, y: 1, z: BED.z, w: 1, h: 1, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.5 })
      m.send()
    }
    const { shown } = bear
    Object.assign(bear, { shown: true, x: 24, z: -0.6 })
    bear.draw()
    for (const t of [T.roar, T.over, 0]) {
      const eye = eyeAt(t, this.aspect)
      forest.look(eye.x, eye.z, lens(painter, eye, this.aspect, this.reach))
      painter.draw(eye.x, eye.z)
    }
    for (const m of packs) m.send()
    bear.shown = shown
    // 아직 그릴 것이 없던 셰이더도 값의 자리를 찾아 둔다: 첫 무리가 처음 그려지는 장에서 찾으면 그때 멎는다
    for (const p of painter['r'].info.programs ?? []) p.getUniforms()
  }

  /** 대본을 dt 초 나아간다. 조작이 넘어오는 순간에 멈추고, 쓰고 남은 시간을 돌려준다 */
  play(dt: number): number {
    if (!this.filming) return dt
    this.dip = Math.max(0, this.dip - dt / DIP)
    const { film } = this
    const step = Math.min(dt, T.over - film.t)
    if (step > 0) film.step(step)
    if (film.t >= T.over - 1e-6) this.over()
    this.hum()
    if (this.filming) return 0
    return dt - step
  }
  /** 풀벌레와 바람: 대본의 첫 쿵에 풀벌레가 그치고, 조작이 넘어오면 바람도 스러진다. 곰이 무너지고 1초 뒤부터 음악이 돌아올 때까지 다시 난다 */
  private hum(found?: Found) {
    const { film, score, filming } = this
    const after = this.gift.quiet && !!found && found.t > 1
    score.fade = filming ? SUDDEN : SLOW
    score.beds.bugs = +(filming ? film.t < T.thud[0]! : after)
    score.beds.wind = +(filming || after)
  }
  /** 조작이 넘어온다 */
  private over() {
    const { film } = this
    this.t = film.t
    this.bout = new Bout(film.cast, film.beast, film.acting, film.dirt, film.eye, film.score, film.acting.cues.guard)
    film.score.call('growl')
    Object.assign(this.shown, { hud: film.view.hud, boss: film.view.boss })
    this.keys = 1
  }
  /** 7번에서 다시 시작하는 새 무대. book 은 다시 등에서 떨어져 있는 책 */
  again(book: (hero: Cast['hero']) => Cast['book']) {
    const { cast, film } = this
    film.acting.release()
    cast.book.release()
    const stage = new Stage({ ...cast, book: book(cast.hero) }, this.aspect, film.chips)
    stage.fit(this.aspect, this.pen)
    stage.skip()
    return stage
  }
  /** 7번으로 넘긴다. 검은 화면에서 다시 밝아진다 */
  skip() {
    if (!this.filming || this.film.t >= T.hud) return
    this.jump(T.hud)
    this.dip = 1
  }
  /** 검은 첫머리를 건너뛰고 곧장 밝아진다 */
  dawn() {
    this.jump(T.light)
  }
  /** 그때까지의 대본을 잘게 나눠 돌린다: 한 걸음에 밀면 몸이 쓰러지는 데 걸리는 시간이 뒤로 밀려, 밝아지는 동안 서 있다가 엎어진다 */
  private jump(to: number) {
    const { film } = this
    while (film.t < to - 1e-6) film.step(Math.min(1 / 30, to - film.t))
    film.score.skip()
  }

  /** 규칙이 dt 초 나아간 뒤, hero.update 앞에서 부른다 */
  fight(run: Run, found: Found, events: readonly RunEvent[], dt: number) {
    this.t += dt
    const { film, shown } = this
    film.dirt.fade(dt)
    this.bout!.step(run, events, dt)
    this.gift.step(run, found, dt)
    this.hum(found)
    film.dirt.step(dt)
    // ===== 화면 표시 =====
    shown.hud = Math.min(1, shown.hud + dt / 0.9)
    if (run.bear) {
      const { foe } = run.bear
      shown.boss = Math.min(1, shown.boss + dt / 1.1)
      this.lag += (foe.hp / foe.max - this.lag) * (1 - Math.exp(-dt * 4))
    } else {
      this.gone += dt
      this.lag *= Math.exp(-dt * 6)
      shown.boss = clamp(1 - (this.gone - BAR.stay) / BAR.fade)
    }
    const { x, y } = run.hero
    if (this.last.x) {
      const went = Math.hypot(x - this.last.x, y - this.last.y)
      const walks = Math.hypot(run.move.x, run.move.y) > 0.1
      // 곰에게 밀린 것은 걸은 것이 아니다
      if (walks) this.walked += went * METER
      this.idle = walks ? 0 : this.idle + dt
      if (this.idle > IDLE) this.walked = 0
    }
    this.last = { x, y }
    const teach = !!run.bear && this.walked < TAUGHT
    this.keys = clamp(this.keys + (teach ? dt : -dt) / 0.3)
  }

  /** 싸우고 책을 줍는 동안 이번 장에 볼 자리. base 는 평소의 자리. 화면의 흔들림은 넣지 않았다 */
  look(run: Run, found: Found, base: Eye, dt: number): Eye {
    this.eye = this.free ? base : found.phase === 'none' ? this.bout!.look(run, this.aspect, dt) : this.gift.look(run, found, this.eye, base, this.aspect, dt)
    return this.eye
  }
  /** 렌즈를 맞추고 보이는 넓이의 반을 돌려준다 */
  lens(eye: Eye) {
    const { painter } = this.cast
    const { back } = this.gift
    // 평소로 돌아온 뒤에는 그림자도 평소의 넓이만 덮는다
    const half = this.free ? zoom(painter, eye.wide, this.aspect) : lens(painter, eye, this.aspect, this.reach)
    if (back) {
      // painter.pen 은 쓰기만 하는 값이다: 읽지 않고 넓이에서 다시 셈한다
      const { rim, light } = pensAt(eye.wide)
      const k = this.free ? 1 : back
      painter.pen = lerp(rim, this.pen, k)
      Marks.pen.value = lerp(light, this.pen, k)
    }
    return half
  }
  /** 이번 장에 화면이 흔들린 자리 (미터) */
  shift(eye: Eye) {
    return this.film.dirt.shift(this.t, eye.wide)
  }
  /** 곰과 떨어진 책과 그 빛, 흙먼지. hero.draw() 앞에서 부른다 */
  draw(lights: Lights) {
    const { book, bear, land } = this.cast
    book.draw()
    bear.draw()
    bearGlow(lights, land, bear)
    this.film.dirt.draw(lights)
    this.gift.draw(lights, this.eye, this.aspect)
  }

  /** w×h 화면 위에 얹을 것. eye 는 이번 장에 본 자리 */
  view(run: Run, eye: Eye, w: number, h: number): View {
    if (this.filming) {
      const view = this.film.overlay(w, h)
      return { ...view, black: Math.max(view.black, this.dip) }
    }
    const { root } = this.cast.hero.mover
    const [x, y, z] = [root.x * SIZE, root.y * SIZE, root.z * SIZE]
    const at = onScreen(eye, w, h)
    const { foe } = run.bear ?? {}
    return {
      black: this.dip, hud: this.shown.hud, boss: this.shown.boss, life: foe ? foe.hp / foe.max : 0, lag: this.lag, menu: this.gift.menu, bang: null, ...this.gift.view(eye, w, h),
      keys: this.keys > 0 ? { ...at(x, y, z + 1.35), k: this.keys } : null,
    }
  }
  /** 주인공의 머리 위 (픽셀): 맞은 숫자가 뜨는 자리 */
  head(eye: Eye, w: number, h: number) {
    const { root } = this.cast.hero.mover
    return onScreen(eye, w, h)(root.x * SIZE, root.y * SIZE + 1.75, root.z * SIZE)
  }
}
