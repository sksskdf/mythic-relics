import { describe, expect, it } from 'vitest'

import { RELIC_IDS, RELICS, SYNERGIES, type RelicId } from '../src/data/relics'
import { ASCENSIONS, ASC_FX, CLASSES, CLASS_IDS, VOW_AWAKE, VOW_LEVEL, ascensionFor, classesOf, CARRY_LEVEL } from '../src/data/classes'
import { buyUpgrade, freshMeta, loadMeta, saveMeta } from '../src/game/meta'
import { isWalk } from '../src/game/map'
import { Run } from '../src/game/run'
import { RELIC_ICON, UPGRADE_ICON, classIconId } from '../src/render/icons'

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
    const run = new Run(meta, () => 0.5)
    run.addRelic('mjolnir')
    expect(run.syn.stormShield).toBeFalsy()
    run.addRelic('aegis')
    expect(run.syn.stormShield).toBe(true)
    expect(run.events.some((e) => e.type === 'unlock' && e.synergy)).toBe(true)
  })
  it('고르는 목록에 잠긴 유물은 나오지 않는다', () => {
    const run = new Run(freshMeta(), Math.random)
    for (let i = 0; i < 50; i++) for (const o of run.options()) if (o.id in RELICS) expect(RELICS[o.id as RelicId].unlock).toBe(0)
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
  it('수호자를 처음 이기면 별을 얻고 다음 지역의 문이 열린다', () => {
    const m = freshMeta()
    const run = new Run(m, () => 0.5)
    const gate = run.map.gates[0]!
    expect(run.limitX).toBeLessThan(gate.x)
    const boss = run.addFoe('boss', 100, 100, 1, 1, 0)
    run.hurtFoe(boss, 1e9, '#fff', false)
    expect(m.best).toBe(1)
    expect(m.stars).toBe(1)
    expect(m.faith).toBeGreaterThan(0)
    expect(run.limitX).toBeGreaterThan(gate.x)
    expect(run.events.some((e) => e.type === 'gate')).toBe(true)
  })
})

describe('이어진 세계', () => {
  it('마을에서 마지막 지역까지 길이 끊기지 않고, 성소와 터는 걸을 수 있는 곳에 있다', () => {
    const run = new Run(freshMeta(), () => 0.5)
    const m = run.map
    for (const [x, y] of m.route) expect(isWalk(m, x, y), `${Math.round(x)},${Math.round(y)}`).toBe(true)
    for (const s of m.shrines) expect(isWalk(m, s.x, s.y)).toBe(true)
    for (const l of m.lairs) expect(isWalk(m, l.x, l.y)).toBe(true)
    expect(m.shrines.length).toBe(m.lairs.length + 1)
  })
  it('쓰러지면 마지막 성소에서 레벨 1로 다시 일어나고, 신앙과 별과 가장 키운 유물 하나(2단계)는 남는다', () => {
    const meta = freshMeta()
    meta.shrine = 1
    meta.reach = 1
    const run = new Run(meta, () => 0.5)
    run.addRelic('mjolnir')
    run.level = 7
    meta.faith = 123
    run.hero.hp = -1
    run.step(1 / 30)
    expect(run.down).toBeGreaterThan(0)
    for (let i = 0; i < 120; i++) run.step(1 / 30)
    expect(run.down).toBe(0)
    expect(run.level).toBe(1)
    expect(run.relics).toEqual({ mjolnir: CARRY_LEVEL })
    expect(meta.carry).toBe('mjolnir')
    expect(meta.faith).toBe(123)
    const s = run.map.shrines[1]!
    expect(Math.hypot(run.hero.x - s.x, run.hero.y - s.y)).toBeLessThan(40)
  })
})

describe('합성 갈림길', () => {
  it('클래스·승천마다 문장 그림이 있다', () => {
    const files = Object.keys(import.meta.glob('../src/assets/img/icon/*.png')).map((k) => k.split('/').pop()!.replace('.png', ''))
    for (const id of [...CLASS_IDS, ...Object.keys(ASCENSIONS)]) expect(files, id).toContain(classIconId(id))
  })
  it('한 유물이 두 클래스에 들어가고, 한쪽으로 합치면 다른 쪽은 이번 목숨에 닫힌다', () => {
    expect(classesOf('nike').map((c) => c.id).sort()).toEqual(['athena', 'hermes'])
    const run = new Run(freshMeta(), () => 0.5)
    for (const id of ['nike', 'aegis', 'hermes'] as const) for (let i = 0; i < 5; i++) run.addRelic(id, true)
    expect(run.fusable().sort()).toEqual(['athena', 'hermes'])
    run.pickFrom = 'fuse'
    run.choose({ id: 'fuse', cls: 'hermes', level: 0, synergy: null })
    expect(run.hasClass('hermes')).toBe(true)
    expect(run.fusable()).toEqual([])
    expect(run.fused.nike).toBe('hermes')
  })
  it('공명: 합성 짝을 함께 가진 유물은 고를 때 한 단계 더 오른다', () => {
    const run = new Run(freshMeta(), () => 0.5)
    run.addRelic('mjolnir', true)
    run.addRelic('megingjord', true)
    run.pickFrom = 'elite'
    const o = run.options('elite').find((x) => x.id === 'mjolnir' || x.id === 'megingjord')
    expect(o, JSON.stringify(run.options('elite'))).toBeTruthy()
    expect(o!.up).toBe(2)
    expect(o!.res).toBe(true)
  })
  it('승천: 각성한 클래스 짝마다 다른 승천을 고를 수 있다', () => {
    const run = new Run(freshMeta(), () => 0.5)
    run.classes = [
      { id: 'thor', k0: 0, awake: 2 },
      { id: 'odin', k0: 0, awake: 2 },
      { id: 'athena', k0: 0, awake: 2 },
    ]
    expect(run.ascendables().sort()).toEqual(['asgard', 'twilight'])
    expect(run.ascPair('asgard')).toEqual(['thor', 'odin'])
    // 황혼은 짝이 둘(토르+아테나, 오딘+아테나): 고른 짝이 끝까지 각성한다
    const opts = run.options('fuse').filter((o) => o.id === 'ascend')
    expect(opts.map((o) => o.pair!.join('+')).sort()).toEqual(['odin+athena', 'thor+athena', 'thor+odin'])
    run.pickFrom = 'fuse'
    run.choose(opts.find((o) => o.pair!.join('+') === 'odin+athena')!)
    expect(run.ascended).toBe('twilight')
    expect(run.classes.map((c) => `${c.id}${c.awake}`)).toEqual(['thor2', 'odin3', 'athena3'])
  })
  it('승천마다 힘이 다르고, 두 신화권에 걸친 클래스는 어느 쪽 승천에도 낀다', () => {
    expect(ascensionFor('thor', 'valkyrie')).toBe('asgard')
    expect(ascensionFor('zeus', 'athena')).toBe('olympus')
    expect(ascensionFor('thor', 'athena')).toBe('twilight')
    expect(ascensionFor('hades', 'thor')).toBe('asgard')
    expect(ascensionFor('hades', 'twins')).toBe('olympus')
    const fx = Object.values(ASC_FX).map((x) => JSON.stringify(x))
    expect(new Set(fx).size).toBe(3)
  })
  it('갈림길: 짝을 하나라도 가지면 어느 신에 바칠지 묻고, 버린 쪽은 닫히고 그 짝을 잃는다', () => {
    const run = new Run(freshMeta(), () => 0.5)
    for (let i = 0; i < VOW_LEVEL; i++) run.addRelic('nike', true)
    run.addRelic('aegis', true)
    run.addRelic('aegis', true)
    // 헤르메스의 신발이 없어도 묻는다
    expect(run.forkPending()?.cls.sort()).toEqual(['athena', 'hermes'])
    run.addRelic('hermes', true)
    run.addRelic('hermes', true)
    const list = run.options('fuse')
    expect(list.map((o) => o.id)).toEqual(['vow', 'vow', 'later'])
    const toHermes = list.find((o) => o.cls === 'hermes')!
    expect(run.vowCost('nike', 'hermes')).toEqual({ closes: ['athena'], drop: 'aegis' })
    run.pickFrom = 'fuse'
    run.choose(toHermes)
    expect(run.relics.hermes).toBe(3)
    expect(run.relics.aegis).toBeUndefined()
    expect(run.closed('athena')).toBe(true)
    expect(run.forkPending()).toBe(null)
    // 맹세한 신은 합성하면 각성 2단계에서 시작한다
    for (const id of ['nike', 'hermes'] as const) while ((run.relics[id] ?? 0) < 5) run.addRelic(id, true)
    run.pickFrom = 'fuse'
    run.choose({ id: 'fuse', cls: 'hermes', level: 0, synergy: null })
    expect(run.awakeOf('hermes')).toBe(VOW_AWAKE)
  })
  it('갈림길: 없는 짝을 고르면 그 유물을 새로 얻는다', () => {
    const run = new Run(freshMeta(), () => 0.5)
    run.addRelic('nike', true)
    run.addRelic('aegis', true)
    const list = run.options('fuse')
    run.pickFrom = 'fuse'
    run.choose(list.find((o) => o.cls === 'hermes')!)
    expect(run.relics.hermes).toBe(1)
    expect(run.relics.aegis).toBeUndefined()
  })
  it('처음부터 나오는 유물은 아홉, 될 수 있는 신은 다섯이고 묠니르는 토르에만 들어간다', () => {
    const open = RELIC_IDS.filter((id) => RELICS[id].unlock === 0)
    expect(open.length).toBe(9)
    expect(CLASS_IDS.filter((c) => open.includes(CLASSES[c].a) && open.includes(CLASSES[c].b)).sort()).toEqual(['athena', 'hermes', 'thor', 'twins', 'valkyrie'])
    expect(classesOf('mjolnir').map((c) => c.id)).toEqual(['thor'])
  })
})
