import { describe, expect, it } from 'vitest'

import { CELL, isWalk, MAP_H, MAP_W, regionX0, type WorldMap } from '../src/game/map'
import { worldMap } from '../src/game/run'
import { Land, METER } from '../src/look3d/land'
import { TALLEST } from '../src/look3d/models'
import { rng } from '../src/look3d/models/clay'
import { HIGH, LOW } from '../src/look3d/quality'
import { REGION } from '../src/look3d/start'

/**
 * 빨리 세우려고 고치기 전의 셈으로 세운 땅. 자리마다 규칙에 네 번 되묻고, 뒤쪽 길까지 한 걸음씩 다 물어 간다.
 * 심고 흩뿌리는 줄은 지금 것을 함께 쓴다: 그 줄을 고쳐서 달라지는 숲은 여기서 걸리지 않는다
 */
function before(map: WorldMap, region: number, thick: number) {
  const x0 = regionX0(region)
  const walk = (x: number, z: number) => (isWalk(map, x0 + x / METER, MAP_H / 2 + z / METER) ? 1 : 0)
  let asked = 0
  // 심는 일은 생성자 안에서 일어난다. 메서드로 갈아 끼워야 그때도 이 셈이 쓰인다
  class Before extends Land {
    override open(x: number, z: number) {
      asked++
      const cell = CELL * METER
      const u = (x0 * METER + x) / cell - 0.5
      const v = ((MAP_H / 2) * METER + z) / cell - 0.5
      const f = u - Math.floor(u)
      const g = v - Math.floor(v)
      const c = (du: number, dv: number) => walk(x + (du - f) * cell, z + (dv - g) * cell)
      return (c(0, 0) * (1 - f) + c(1, 0) * f) * (1 - g) + (c(0, 1) * (1 - f) + c(1, 1) * f) * g
    }
    override headroom(x: number, z: number) {
      const cover = 1 / Math.tan((35 * Math.PI) / 180)
      let d = 0
      while (d < TALLEST * 2 * cover && [-0.9, 0, 0.9].every((dx) => this.open(x + dx, z - d) < 0.25)) d += 0.4
      return d / cover
    }
  }
  const land = new Before(map, region, thick)
  return { land, asked }
}

/** 선 것 하나가 한 줄: 모델, 토막, 자리와 크기(행렬 16), 색과 난수(4). 토막마다 담긴 차례 그대로다 */
const standing = (land: Land) => [
  ...land.plots.flatMap((p) => [...p.lots].flatMap(([model, { matrix, tint }]) => Array.from({ length: tint.length / 4 }, (_, i) => [model, p.x, p.z, ...matrix.slice(i * 16, i * 16 + 16), ...tint.slice(i * 4, i * 4 + 4)].join(' ')))),
  ...land.trunks.map((t) => `trunk ${t.x} ${t.z} ${t.height}`),
]
/** 서로 다른 것 셋까지. 통째로 견주면 떨어질 때 수만 줄이 쏟아진다 */
const unlike = (now: string[], was: string[]) => (now.length === was.length ? now.flatMap((s, i) => (s === was[i] ? [] : [`지금 ${s}`, `앞 ${was[i]}`])).slice(0, 6) : [`${now.length}줄인데 앞의 셈은 ${was.length}줄`])

describe('숲을 빨리 세워도 선 것은 그대로다', { timeout: 120_000 }, () => {
  it.each([HIGH, LOW])('나무 · 풀 · 돌의 자리와 색이 앞의 셈과 모두 같다 (화질 $name)', ({ litter }) => {
    const { land: old, asked } = before(worldMap(), REGION, litter)
    // 견줄 것이 정말 앞의 셈으로 섰다
    expect(asked).toBeGreaterThan(1_000_000)
    const was = standing(old)
    for (const kind of ['tree', 'grass', 'stone', 'straw', 'leaf', 'trunk']) expect(was.filter((s) => s.startsWith(kind)).length, kind).toBeGreaterThan(100)
    expect(unlike(standing(new Land(worldMap(), REGION, litter)), was)).toEqual([])
  })

  it('길이 아무 데나 난 지도에서도, 지도의 끝과 그 바깥에서도 앞의 셈과 같다', () => {
    const R = rng(31)
    for (const [region, share] of [[1, 0.01], [REGION, 0.03], [10, 0.3]] as const) {
      // 진짜 지도의 끝은 거의 다 막혀 있어, 끝을 잘못 읽어도 드러나지 않는다
      const map = { ...worldMap(), walk: worldMap().walk.map(() => (R() < share ? 1 : 0)) }
      const [land, { land: old }] = [new Land(map, region, 0), before(map, region, 0)]
      const [west, east, deep] = [-regionX0(region) * METER, (MAP_W - regionX0(region)) * METER, (MAP_H / 2) * METER]
      const near = () => (R() - 0.5) * 8
      const spots = Array.from({ length: 500 }, () => {
        const [x, z] = [west + R() * (east - west), (R() * 2 - 1) * deep]
        return [[x, z], [west + near(), z], [east + near(), z], [x, -deep + near()], [x, deep + near()], [x, z + 3 * deep]] as const
      }).flat()
      // 칸의 금 위와 한가운데
      for (let k = 0; k < 300; k++) spots.push([(Math.floor(R() * 200) * CELL * METER) / 2, ((Math.floor(R() * 160) - 80) * CELL * METER) / 2])
      for (const [x, z] of spots) {
        if (land.open(x, z) !== old.open(x, z)) expect(land.open(x, z), `open ${x}, ${z}`).toBe(old.open(x, z))
        if (land.headroom(x, z) !== old.headroom(x, z)) expect(land.headroom(x, z), `headroom ${x}, ${z}`).toBe(old.headroom(x, z))
      }
      expect(unlike(standing(land), standing(old))).toEqual([])
    }
  })
})
