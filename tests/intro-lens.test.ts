import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { Painter } from '../src/look3d/draw'
import { readHero, type Hero, SIZE } from '../src/look3d/hero'
import { reachOf } from '../src/look3d/intro/inside'
import type { Bear } from '../src/look3d/intro/bear'
import type { Cast } from '../src/look3d/intro/film'
import { Loose } from '../src/look3d/intro/loose'
import { MIMICS } from '../src/look3d/intro/mimics'
import { T } from '../src/look3d/intro/script'
import { Stage } from '../src/look3d/intro/stage'
import { Land, METER, viewOf } from '../src/look3d/land'
import { Marks } from '../src/look3d/marks'
import { Mover } from '../src/look3d/moves'
import { PACKS } from '../src/look3d/pack'
import { B, JOINT, spin } from '../src/look3d/rig'
import { Night, REGION } from '../src/look3d/start'

const DT = 1 / 60
const HULL = 0.075

/** 그래픽 카드 없이 세운 붓. 굵기를 받는 자리(set pen)는 진짜 Painter 의 것이라, 읽을 수 없는 값을 읽으면 여기서도 수가 아니게 된다 */
function brush() {
  const own = () => new THREE.OrthographicCamera()
  const hull = { uniforms: { uHull: { value: HULL } } }
  const batch = () => ({ add() {}, clear() {}, count: 0, mesh: new THREE.Object3D() })
  const painter = Object.assign(Object.create(Painter.prototype) as object, { hull, cam: own(), sun: own(), reach: 0, mats: { still: { uniforms: { uShadowSoft: { value: 0 } } } }, batch })
  return { painter: painter as unknown as Painter, line: () => hull.uniforms.uHull.value / HULL, cam: painter.cam, sun: painter.sun }
}

/** 데모(night.ts)가 하는 차례 그대로 세운 판과 그 무대. 대본은 아직 돌지 않았다 */
function set(w: number, h: number) {
  let s = 7
  const night = new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, { bear: true })
  const view = viewOf(w, h)
  const { run } = night
  run.spawnRadius = view.spawn
  night.half = { x: view.half.x / METER, y: view.half.z / METER }
  const land = new Land(run.map, REGION)
  const it = brush()
  const mover = new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, PACKS.book)
  const hero = { mover, parts: [0, 1, 2, 3].map(() => ({ count: 0 })), update: (now: ReturnType<typeof readHero>, dt: number) => mover.update({ ...now, near: undefined, x: now.x / SIZE, z: now.z / SIZE }, dt) } as unknown as Hero
  const bear = { x: 0, z: 0, yaw: 0, pose: {}, gone: 0, flash: 0, lit: 1, shown: false, world: () => [0, 1, 0] } as unknown as Bear
  const stage = new Stage({ painter: it.painter, land, hero, bear, book: new Loose(hero, []), troupe: { update() {} } } as unknown as Cast, w / h)
  stage.fit(w / h, view.pen)
  return { ...it, night, run, land, stage, view, hero }
}
/** 곰 앞에서 조작이 막 넘어온 판 */
function open(w: number, h: number) {
  const it = set(w, h)
  it.stage.skip()
  while (it.stage.filming) it.stage.play(DT)
  return it
}

it.each([[1280, 720], [390, 844]])('%i×%i: 밝아지기 시작할 때 몸이 이미 누워 있고, 정신을 차릴 때까지 그대로다', (w, h) => {
  const { stage, hero } = set(w, h)
  const { mover } = hero
  const height = () => {
    const { m, t } = mover.bones[B.head]!
    return (spin(m, JOINT.head)[1] + t[1]) * SIZE
  }
  stage.dawn()
  expect(stage.film.t).toBeCloseTo(T.light)
  const high: string[] = []
  for (; stage.film.t < T.wake - DT; stage.play(DT)) if (height() > 0.3) high.push(`${stage.film.t.toFixed(2)}초 ${height().toFixed(2)}미터`)
  expect(high).toEqual([])
  // 일어나면 다시 높다: 재는 자리가 머리가 맞다
  while (stage.film.t < T.look) stage.play(DT)
  expect(height()).toBeGreaterThan(1.2)
})

// 셈을 옮겨 두기만 해서는 모자라다. 주인공이 일어서며 그늘을 처음 그리는 장에 그래픽 카드가 0.1~0.3초 멎었다(#343)
it('검은 화면 동안 빛과 그늘의 묶음 셋을 모두 한 번 그려 보고, 밝아지기 전에 치운다', () => {
  const { stage, painter } = set(390, 844)
  const lights = { shade: new Marks(false, 8, 3), ground: new Marks(true, 8, 4), air: new Marks(false, 8, 5) }
  /** 크기와 짙기가 있는 것을 하나 보내 둔 묶음들. 한 번도 보내지 않은 묶음은 크기 0인 채로 그려진다: 그것으로는 멎음이 가시지 않았다 */
  const shown = () => Object.entries(lights).filter(([, { mesh }]) => {
    const { instanceCount, attributes: { box, hue } } = mesh.geometry as THREE.InstancedBufferGeometry
    return mesh.visible && instanceCount === 1 && box!.getZ(0) * box!.getW(0) * hue!.getW(0) > 0
  }).map(([k]) => k)
  const drawn: string[][] = []
  Object.assign(stage['cast'], { lights, forest: { look() {} } })
  Object.assign(stage['cast'].bear, { draw() {} })
  Object.assign(painter, { draw: () => drawn.push(shown()), r: { info: { programs: [] } } })
  stage.prime()
  expect(drawn.length).toBeGreaterThan(0)
  for (const now of drawn) expect(now).toEqual(['shade', 'ground', 'air'])
  expect(Object.values(lights).map((m) => m.mesh.visible)).toEqual([false, false, false])
})

/** 인트로의 렌즈가 바꾼 것은 책을 낀 뒤 모두 평소로 돌아온다. 굵기 하나가 수가 아니게 되면 주인공의 테와 모든 빛이 오류 없이 사라진다 */
describe('곰을 이긴 뒤의 렌즈', () => {
  it.each([[1280, 720], [390, 844], [360, 640]])('%i×%i: 테와 빛의 굵기가 늘 0보다 큰 수이고, 다 돌아오면 보이는 넓이와 그림자까지 평소와 같다', (w, h) => {
    const { night, run, land, stage, view, line, cam, sun, hero } = open(w, h)
    const go = MIMICS.봇(1)
    const odd = new Set<string>()
    let [back, free, was] = [0, 0, 0]
    for (let t = 0; t < 90 && free < 1; t += DT) {
      const events = night.step(DT, go(run, night.found))
      stage.fight(run, night.found!, events, DT)
      hero.update(readHero(run, events, land), DT)
      const at = land.at(run.hero.x, run.hero.y)
      const half = stage.lens(stage.look(run, night.found!, { x: at.x, z: at.z, wide: view.half.x }, DT))
      for (const [name, v] of [['테', line()], ['빛', Marks.pen.value]] as const) if (!(Number.isFinite(v) && v > 0)) odd.add(`${stage.scene}: ${name}의 굵기 ${v}`)
      // 돌아오는 동안 굵기가 튀지 않는다
      if (stage.gift.back > 0 && was && Math.abs(line() - was) > 0.12) odd.add(`${stage.scene}: 테가 한 장에 ${was} → ${line()}`)
      was = line()
      if (stage.gift.back > 0) back++
      if (!stage.free) continue
      free += DT
      if (free > DT * 1.5) continue
      expect([...odd]).toEqual([])
      for (const [is, normal] of [[line(), view.pen], [Marks.pen.value, view.pen], [half.x, view.half.x], [half.z, view.half.z], [cam.right, view.half.x], [cam.top, view.half.z * Math.sin((35 * Math.PI) / 180)], [sun.right, reachOf(view.half)]] as const) expect(is).toBeCloseTo(normal, 6)
    }
    expect([...odd]).toEqual([])
    expect(line()).toBeCloseTo(view.pen, 6)
    // 돌아오는 동안과 돌아온 뒤를 정말로 지나갔다
    expect(back).toBeGreaterThan(30)
    expect(free).toBeGreaterThanOrEqual(1)
  })
})
