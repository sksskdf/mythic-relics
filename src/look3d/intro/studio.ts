import { Run, type RunEvent } from '../../game/run'
import { Painter } from '../draw'
import { Troupe, type Mask } from '../foes'
import { bakeHero, Hero, readHero, SIZE } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land, METER } from '../land'
import { Marks } from '../marks'
import { bear as makeBear, LOOKS } from '../models/bear'
import { PACKS } from '../pack'
import { HIGH } from '../quality'
import { Night, nightMeta, REGION } from '../start'
import { Bear } from './bear'
import { openBear } from './begin'
import { Bout } from './bout'
import { Film } from './film'
import { bearGlow, blade, circle, heroShade, lens, swingDone, type Swing } from './glow'
import { rimFoe, SIN } from './inside'
import { Loose, outlined, split } from './loose'
import type { Go } from './mimics'
import { T } from './script'

/** 스토리보드를 찍는 페이지의 무대: 데모 없이 숲과 주인공과 곰을 세워 대본에 건넨다 */
export async function studio(gl: HTMLCanvasElement, w: number, h: number, look: keyof typeof LOOKS): Promise<Film> {
  let dice = 302
  const seeded = () => (dice = (dice * 16807) % 2147483647) / 2147483647
  const night = new Night(seeded)
  const land = new Land(night.run.map, REGION)
  const kiln = new Kiln(1, 3)
  const painter = new Painter(gl, { ...HIGH, pixels: 4_200_000 })
  painter.resize(w, h, w <= 1280 ? 1.5 : 1, { x: 12.5, z: 12.5 / (w / h) / SIN })
  const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
  for (const m of Object.values(lights)) {
    // 뒤에 갈아 끼우지 않고 처음부터 모두 그리는 셈을 쓴다
    m.mesh.material = m.mesh.userData.full
    painter.add(m.mesh)
  }
  const troupe = new Troupe(painter, land)
  const [still, pack, parts] = await Promise.all([kiln.take(WOODS), kiln.take(PACK), bakeHero(PACKS.book)])
  const forest = land.build(painter, (model, cap, casts) => painter.batch(still.get(model)!, 'still', cap, casts))
  const edge = rimFoe(painter)
  for (const [name, b] of pack) {
    troupe.join(name as Mask, b)
    edge((troupe as unknown as { batches: Record<string, Parameters<typeof edge>[0]> }).batches[name]!)
  }
  const hero = new Hero(painter, land, [parts[0]!, parts[1]!, ...split(parts[2]!)], PACKS.book)
  const book = new Loose(hero, outlined(painter, hero))
  const bear = new Bear(painter, land, makeBear(look))
  return new Film({ painter, land, forest, hero, book, bear, troupe, lights }, w / h)
}

/** 조작이 넘어간 뒤를 규칙으로 돌려 본다: 데모에 끼우기 전에 곰의 몸짓과 싸움 카메라를 보는 연습이다. go 는 주인공이 갈 쪽 */
export class Rehearsal {
  readonly run: Run
  readonly bout: Bout
  /** 지난 한 걸음에 일어난 일 */
  events: RunEvent[] = []
  private t = 0
  private swings: Swing[] = []

  constructor(
    private readonly film: Film,
    private readonly go: Go,
    seed = 302,
  ) {
    while (film.t < T.over - 1e-6) film.step(Math.min(1 / 60, T.over - film.t))
    let dice = seed
    const { carry: _, ...meta } = nightMeta()
    this.run = new Run(meta, () => (dice = (dice * 16807) % 2147483647) / 2147483647, undefined, { thor: { kills: 40 }, sure: true, prelude: true })
    openBear(this.run, REGION, 24)
    this.bout = new Bout(film.cast, film.beast, film.acting, film.dirt, film.eye)
  }
  step(dt: number) {
    const { film, run } = this
    const { hero, land, troupe } = film.cast
    this.t += dt
    run.move = this.go(run)
    run.step(dt)
    this.events = run.events.splice(0)
    film.dirt.fade(dt)
    this.bout.step(run, this.events, dt)
    for (const e of this.events) if (e.type === 'swing') this.swings.push({ ...land.at(e.x, e.y), a: e.a, t: 0 })
    hero.update(readHero(run, this.events, land), dt)
    troupe.update(run, [], dt)
    film.dirt.step(dt)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => !swingDone(s))
  }
  draw(dt: number) {
    const { aspect } = this.film
    const { painter, forest, land, lights, hero, book, bear, troupe } = this.film.cast
    const { run } = this
    const eye = this.bout.look(run, aspect, dt)
    const half = lens(painter, eye, aspect)
    forest.look(eye.x, eye.z, half)
    book.draw()
    hero.draw()
    bear.draw()
    troupe.draw(lights, eye.x, eye.z, half)
    bearGlow(lights, land, bear)
    const { root } = hero.mover
    heroShade(lights, root.x * SIZE, root.y * SIZE, root.z * SIZE)
    for (const t of run.teles) {
      const at = land.at(t.x, t.y)
      circle(lights, land, at.x, at.z, t.r * METER, 1 - t.t / t.total)
    }
    for (const s of this.swings) blade(lights, land, s)
    this.film.dirt.draw(lights)
    for (const m of Object.values(lights)) m.send()
    const shift = this.film.dirt.shift(this.t, eye.wide)
    painter.draw(eye.x + shift.x, eye.z + shift.z)
  }
}
