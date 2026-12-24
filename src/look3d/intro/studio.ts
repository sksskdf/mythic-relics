import { Painter } from '../draw'
import { Troupe, type Mask } from '../foes'
import { bakeHero, Hero } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land } from '../land'
import { Marks } from '../marks'
import { bear as makeBear, LOOKS } from '../models/bear'
import { PACKS } from '../pack'
import { HIGH } from '../quality'
import { Night, REGION } from '../start'
import { Bear } from './bear'
import { Film } from './film'
import { rimFoe, SIN } from './inside'
import { Loose, outlined, split } from './loose'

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
  return new Film({ painter, land, forest, hero, book, bear, troupe, lights })
}
