import { describe, expect, it } from 'vitest'

import { RELIC_IDS, RELICS, SYNERGIES } from '../src/data/relics'
import { buyUpgrade, freshMeta, loadMeta, saveMeta } from '../src/game/meta'
import { Run } from '../src/game/run'
import { RELIC_ICON, UPGRADE_ICON } from '../src/render/icons'

describe('그림', () => {
  it('유물과 제단 강화마다 그림 파일이 있다', () => {
    const files = Object.keys(import.meta.glob('../src/assets/img/icon/*.png')).map((k) => k.split('/').pop()!.replace('.png', ''))
    for (const id of [...RELIC_IDS, 'heal']) expect(files, id).toContain(RELIC_ICON[id])
    for (const [id, name] of Object.entries(UPGRADE_ICON)) expect(files, id).toContain(name)
  })
})

describe('유물과 시너지', () => {
  it('시너지는 서로 다른 신화권의 두 유물을 잇는다', () => {
    for (const s of SYNERGIES) expect(RELICS[s.a].realm).not.toBe(RELICS[s.b].realm)
  })
  it('짝을 모두 들면 시너지가 열린다', () => {
    const meta = freshMeta()
    meta.best = 9
    const run = new Run(meta, 1, () => 0.5)
    run.addRelic('mjolnir')
    expect(run.syn.stormShield).toBeFalsy()
    run.addRelic('aegis')
    expect(run.syn.stormShield).toBe(true)
    expect(run.events.some((e) => e.type === 'unlock' && e.synergy)).toBe(true)
  })
  it('고르는 목록에 잠긴 유물은 나오지 않는다', () => {
    const run = new Run(freshMeta(), 1, Math.random)
    for (let i = 0; i < 50; i++) for (const o of run.options()) if (o.id !== 'heal') expect(RELICS[o.id].unlock).toBe(0)
  })
})

describe('제단', () => {
  it('신앙이 모자라면 사지 못하고, 넉넉하면 산다', () => {
    const m = freshMeta()
    expect(buyUpgrade(m, 'str')).toBe(false)
    m.faith = 100
    expect(buyUpgrade(m, 'str')).toBe(true)
    expect(m.upg.str).toBe(1)
    expect(m.faith).toBe(80)
  })
  it('저장하고 다시 읽는다', () => {
    const store = new Map<string, string>()
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    const m = freshMeta()
    m.faith = 42
    m.stars = 2
    saveMeta(m, s)
    expect(loadMeta(s)).toMatchObject({ faith: 42, stars: 2 })
  })
  it('수호자를 처음 이기면 별을 얻고 더 깊은 곳이 열린다', () => {
    const m = freshMeta()
    const run = new Run(m, 1, () => 0.5)
    const boss = run.addFoe('boss')
    run.hurtFoe(boss, 1e9, '#fff', false)
    expect(run.result?.win).toBe(true)
    expect(m.best).toBe(1)
    expect(m.stars).toBe(1)
    expect(m.faith).toBeGreaterThan(0)
  })
})
