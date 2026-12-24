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
import type { Film } from './film'
import { Found } from './found'
import { blade, circle, heroShade, swingDone, type Swing } from './glow'
import { rimFoe, SIN } from './inside'
import { Loose, outlined, split } from './loose'
import type { Go } from './mimics'
import { Stage } from './stage'

/** 스토리보드를 찍는 페이지의 무대: 데모 없이 숲과 주인공과 곰을 세워 대본에 건넨다 */
export async function studio(gl: HTMLCanvasElement, w: number, h: number, look: keyof typeof LOOKS): Promise<Stage> {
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
  const stage = new Stage({ painter, land, forest, hero, book, bear, troupe, lights }, w / h)
  // 스토리보드는 처음에 보인 그대로, 보이는 넓이에 맞춘 그림자로 찍는다
  stage.film.reach = 0
  return stage
}

/** 조작이 넘어간 뒤를 규칙으로 돌려 본다: 데모에 끼우기 전에 곰의 몸짓과 싸움 카메라를 보는 연습이다. go 는 주인공이 갈 쪽 */
export class Rehearsal {
  readonly run: Run
  private readonly found = new Found()
  /** 지난 한 걸음에 일어난 일 */
  events: RunEvent[] = []
  private readonly film: Film
  private swings: Swing[] = []

  constructor(
    readonly stage: Stage,
    private readonly go: Go,
    seed = 302,
  ) {
    this.film = stage.film
    while (stage.filming) stage.play(1 / 60)
    let dice = seed
    const { carry: _, ...meta } = nightMeta()
    this.run = new Run(meta, () => (dice = (dice * 16807) % 2147483647) / 2147483647, undefined, { thor: { kills: 40 }, sure: true, prelude: true })
    openBear(this.run, REGION, 24)
  }
  step(dt: number) {
    const { film, run } = this
    const { hero, land, troupe } = film.cast
    run.move = this.found.holds ? { x: 0, y: 0 } : this.go(run, this.found)
    run.step(dt)
    this.found.step(run, dt)
    this.events = run.events.splice(0)
    this.stage.fight(run, this.found, this.events, dt)
    for (const e of this.events) if (e.type === 'swing') this.swings.push({ ...land.at(e.x, e.y), a: e.a, t: 0 })
    hero.update(readHero(run, this.events, land), dt)
    troupe.update(run, [], dt)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => !swingDone(s))
  }
  /** 이번 장에 볼 자리 */
  look(dt: number) {
    const { run, stage } = this
    const at = this.film.cast.land.at(run.hero.x, run.hero.y)
    return stage.look(run, this.found, { x: at.x, z: at.z - 0.9, wide: 12.5 }, dt)
  }
  draw(dt: number) {
    const { run, stage } = this
    const { painter, forest, land, lights, hero, troupe } = this.film.cast
    const eye = this.look(dt)
    const half = stage.lens(eye)
    forest.look(eye.x, eye.z, half)
    stage.draw(lights)
    hero.draw()
    troupe.draw(lights, eye.x, eye.z, half)
    const { root } = hero.mover
    heroShade(lights, root.x * SIZE, root.y * SIZE, root.z * SIZE)
    for (const t of run.teles) {
      const at = land.at(t.x, t.y)
      circle(lights, land, at.x, at.z, t.r * METER, 1 - t.t / t.total)
    }
    for (const s of this.swings) blade(lights, land, s)
    for (const m of Object.values(lights)) m.send()
    const shift = stage.shift(eye)
    painter.draw(eye.x + shift.x, eye.z + shift.z)
  }
}
