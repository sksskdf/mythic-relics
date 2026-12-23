import { describe, expect, it } from 'vitest'

import { THOR_RELIC_IDS } from '../src/data/classes'
import { drawEmblem, emblem, EMBLEM_COLOR, EMBLEM_IDS } from '../src/look3d/emblem'
import { DEMO_RELICS } from '../src/look3d/start'

describe('유물의 문양', () => {
  it('데모의 유물 일곱과 토르의 남은 셋이 모두 있다', () => {
    expect([...EMBLEM_IDS].sort()).toEqual([...DEMO_RELICS, ...THOR_RELIC_IDS].sort())
  })

  it('획의 점이 모두 제 칸 안에 있고, 바깥 줄만 그리면 획이 준다', () => {
    for (const id of EMBLEM_IDS) {
      const all = emblem(id)
      for (const { path } of all) for (const [x, y] of path) expect(Math.max(Math.abs(x), Math.abs(y)), id).toBeLessThan(1.15)
      const spread = (k: 0 | 1) => all.flatMap((s) => s.path.map((p) => p[k]))
      expect(Math.max(...spread(0)) - Math.min(...spread(0)), id).toBeGreaterThan(1.3)
      expect(Math.max(...spread(1)) - Math.min(...spread(1)), id).toBeGreaterThan(1.3)
      expect(emblem(id, { plain: true }).length, id).toBeLessThan(all.length)
      expect(EMBLEM_COLOR[id]).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('바탕 빛깔을 주지 않으면 바탕을 칠하지 않고, 그린 뒤 캔버스를 되돌려 놓는다', () => {
    const calls: string[] = []
    const g = new Proxy({} as CanvasRenderingContext2D, { get: (_, name) => () => calls.push(String(name)), set: () => true })
    const count = (name: string) => calls.filter((c) => c === name).length
    drawEmblem(g, 'gloves', 0, 0, 40)
    const bare = count('fill')
    expect(count('save')).toBe(count('restore'))
    calls.length = 0
    drawEmblem(g, 'gloves', 0, 0, 40, { fill: '#000' })
    expect(count('fill')).toBeGreaterThan(bare)
  })
})
