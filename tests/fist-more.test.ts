import { expect, it } from 'vitest'

import { FIST_GUESS, FIST_RULE } from '../src/data/fist'
import type { FoeKind } from '../src/data/world'
import { AE, HE, ME, MJ, NI } from '../src/dev/fist-clips'
import { MAP_H, regionX0, REGION_W } from '../src/game/map'
import { SAFE_R, type Foe, type Run, type RunEvent } from '../src/game/run'
import type { ShardId } from '../src/game/shards'
import { REGION } from '../src/look3d/start'
import { body, ground, RULES } from './fist-run'

/**
 * 메긴교르드 · 니케 · 신의 힘 · 온 화면 · 미리 (src/game/fist.ts) 의 모서리 (#371). tests/fist.test.ts 의 장면과 걷는 판이 빠른 데서 못 잡던 틀림을 하나씩 세워 막는다.
 * 유물의 세기는 재지 않는다
 */
const DT = 1 / 60
type P = readonly [x: number, y: number, kind?: FoeKind, hp?: number]
/** 첫 걸음에 못 박아 세우고 한 주먹만 나가게 한다. 그 뒤로는 규칙이 옮긴 대로 둔다. at 은 걸음의 앞에 부른다 */
function one(book: readonly ShardId[], foes: readonly P[], steps = 24, at: (run: Run, set: Foe[], i: number) => void = () => {}) {
  const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards: {} }, ground())
  run.first = true
  const h = run.hero
  Object.assign(h, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
  run.fist!.book = book
  const set = foes.map(([x, y, kind = 'grunt', hp = 1e9], k) => Object.assign(run.addFoe(kind, h.x + x, h.y + y, REGION, 0, 0), { id: k + 1, hp, speed: 0, stone: 1e9 }))
  const events: (RunEvent & { i: number })[] = []
  for (let i = 0; i < steps; i++) {
    at(run, set, i)
    run.step(DT)
    run['atk'] = 9
    events.push(...run.events.splice(0).map((e) => ({ ...e, i })))
  }
  const of = <T extends RunEvent['type']>(type: T) => events.filter((e): e is Extract<RunEvent, { type: T }> & { i: number } => e.type === type)
  return { run, set, of, h }
}

it('체력: 가득 차 있으면 안 넘치고, 앞을 한 번 더 쳐서 쓰러뜨려도 돈다', () => {
  // 앞의 하나뿐이라 양옆이 빈다. 주먹에 살고 한 번 더 친 것에 쓰러진다
  const gain = (part: number) => {
    let from = 0
    const { run, of } = one([NI, NI], [[30, 0]], 1, (run, set) => { run.hero.hp = run.hero.max * part; from = run.hero.hp; set[0]!.hp = run.stats().dmg * 1.2 })
    expect(of('kill')).toHaveLength(1)
    return (run.hero.hp - from) / run.hero.max
  }
  expect([gain(0.5), gain(1)]).toEqual([expect.closeTo(0.02, 9), 0])
})

it('체력의 자리: 둘이 쓰러졌으면 나에게 가까운 놈의 것이다', () => {
  const { of, h } = one([NI, NI], [[30, 0], [0, 40, 'grunt', 1e-3], [0, -30, 'grunt', 1e-3]], 1)
  expect(of('fistHeal').map((e) => [e.x - h.x, e.y - h.y])).toEqual([[expect.closeTo(0, 9), expect.closeTo(-30, 9)]])
})

it('어느 길이의 걸음에도 38.4를 난다: 마지막 걸음을 자른다', () => {
  const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards: {} }, ground())
  run.first = true
  Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
  run.fist!.book = [ME, ME]
  const f = Object.assign(run.addFoe('grunt', run.hero.x + 30, run.hero.y, REGION, 0, 0), { hp: 1e9, speed: 0 })
  let from = 0
  for (let i = 0; i < 40; i++) {
    const { x } = f
    run.step(0.03)
    run['atk'] = 9
    if (run.events.splice(0).some((e) => e.type === 'fistToss')) from = x
  }
  expect(f.x - from).toBeCloseTo(38.4, 6)
})

it('옆 주먹에 맞은 놈도 난다', () => {
  expect(one([ME, ME, NI], [[30, 0], [0, 40]], 8).of('fistToss').map((e) => e.id)).toEqual([1, 2])
})

it('부딪히는 거리는 두 반지름의 합이다', () => {
  // 1은 오른쪽으로 곧게 난다. 2는 그 길에서 8, 3은 12 비켜 섰다. 둘 다 주먹의 바깥이다
  expect(one([ME, ME, ME], [[60, 0], [84, 8], [84, -12]]).of('fistFall').filter((e) => e.by !== null).map((e) => [e.id, e.by])).toEqual([[2, 1]])
})

it('덩치 · 큰 덩치 · 잎은 날아온 몸에 부딪혀도 안 넘어진다', () => {
  const kinds: FoeKind[] = ['grunt', 'brute', 'elite', 'bat']
  expect(kinds.map((kind) => one([ME, ME, ME], [[60, 0], [88, 0, kind]]).of('fistFall').filter((e) => e.by !== null).length)).toEqual([1, 0, 0, 0])
})

it('쓰러져 나는 몸도 닿은 놈을 넘어뜨린다', () => {
  expect(one([ME, ME, ME], [[60, 0, 'grunt', 1e-3], [88, 0]]).of('fistFall').filter((e) => e.by !== null).map((e) => [e.id, e.by])).toEqual([[2, 1]])
})

it('되부른 것이 있어도 처음 것이 닿은 놈에게서 다음이 터질 수 있다', () => {
  // 벼락은 앞의 1에, 되부른 벼락은 옆의 2에 떨어진다. 1의 둘레가 더 붐빈다
  const { of } = one([MJ, AE, NI, NI, NI], [[26, 0], [0, 36], [60, 8], [60, -8]], 16)
  expect(of('fistBurst').map((e) => [e.relic, e.echo, e.from])).toEqual([['mjolnir', false, 1], ['mjolnir', true, 2], ['aegis', false, 1]])
})

it('신의 힘은 몸의 가운데로 잰다: 64의 금', () => {
  // 주먹에 맞은 1은 3 밀려 33에 선다: 거기가 신의 힘의 가운데다. 2는 56, 3은 66 떨어져 있다
  const { of } = one([MJ, MJ, MJ, ME, ME, ME], [[30, 0, 'brute'], [12, -52, 'brute'], [10, 62, 'brute']], 8)
  const [god] = of('fistGod')
  expect(god!.hits.map((e) => e.id)).toEqual([1, 2])
})

it('미리 나가는 주먹에서는 신의 힘이 안 나온다. 5초도 안 쓴다', () => {
  const { of } = one([MJ, MJ, MJ, AE, AE], [[110, 0]], 30, (run, set, i) => { if (i === 1) run.fist!.peek(ME, set[0]!) })
  expect(of('fistPeek')).toHaveLength(1)
  expect(of('fistBurst').length).toBeGreaterThan(1)
  expect(of('fistGod')).toEqual([])
})

it('신의 힘은 그 주먹의 책으로 센다: 나간 뒤에 여섯이 차도 그 주먹에서는 안 나온다', () => {
  const { of } = one([MJ, MJ, MJ, AE, AE], [[30, 0, 'brute']], 24, (run, _, i) => { if (i === 2) run.fist!.book = [MJ, MJ, MJ, AE, AE, ME] })
  expect(of('fistBurst')).toHaveLength(2)
  expect(of('fistGod')).toEqual([])
})

it('온 화면: 가운데가 화면 안인 놈만, 0.08초의 자리로 센다', () => {
  // 2는 가운데가 화면 밖 3이다. 3은 나갈 때 밖이었다가 0.08초에 안에 있고, 4는 거꾸로다
  const { of } = one([MJ, MJ, MJ, AE, AE, ME], [[100, 0, 'brute'], [203, 0, 'brute'], [0, 170, 'brute'], [0, -140, 'brute']], 8, (run, set, i) => {
    if (!i) run.fist!.whole({ x: 200, y: 150 })
    if (i === 3) [set[2]!.y, set[3]!.y] = [run.hero.y + 140, run.hero.y - 170]
  })
  expect(of('fistGod').map((e) => [e.whole, e.hits.map((h) => h.id)])).toEqual([[true, [1, 3]]])
})

it('신이 아닌 책에서는 온 화면의 한 번이 기다리기만 한다: 주먹이 먼저 나가지 않는다', () => {
  const { of } = one([MJ, MJ, MJ, AE, AE], [[150, 0, 'brute']], 20, (run, _, i) => { run['atk'] = 0; if (i === 2) run.fist!.whole({ x: 200, y: 150 }) })
  expect(of('swing')).toEqual([])
})

it('미리 나간 주먹도 번호를 쓴다: 다음 주먹의 punch 는 하나 뒤다', () => {
  const { of } = one([MJ], [[110, 0, 'brute'], [150, 0, 'brute']], 40, (run, set, i) => {
    if (i === 1) run.fist!.peek(HE, set[0]!)
    if (i === 24) { set[0]!.x = run.hero.x + 30; run['atk'] = 0 }
  })
  expect(of('fistBurst').map((e) => [e.ghost, e.punch])).toEqual([[true, 1], [true, 1], [false, 2]])
})

it('바깥은 몸의 반지름을 더한 40에서 갈린다', () => {
  const amts = [44, 48].map((x) => { const { run, of } = one([ME], [[x, 0, 'brute']], 1); return of('hit')[0]!.amt / run.stats().dmg })
  expect(amts).toEqual([1, 0.5])
})

it('떠 있는 놈의 벼락은 그때 몸이 있는 자리에 떨어진다', () => {
  // 1은 0.08초에 떠서 0.20초에 가고 있다. 그 사이의 벼락이다
  let spot = [0, 0]
  const { of, h } = one([HE, MJ, ME, ME], [[36, 0]], 16, (run, set) => { spot = set[0]!.air ? [set[0]!.x - run.hero.x, set[0]!.y - run.hero.y] : spot })
  const bolt = of('fistBurst').find((e) => e.relic === 'mjolnir')!
  expect(bolt.x - h.x).toBeGreaterThan(48)
  expect(bolt.x - h.x).toBeLessThan(65)
})

it('부딪히는 때: 맞아 3 앞으로 밀린 만큼만 이르고, 늦지는 않다', () => {
  const { of } = one([ME, ME, ME], [[50, 0], [80, 0]])
  const [toss, fall] = [of('fistToss')[0]!, of('fistFall').find((e) => e.by !== null)!]
  // 1은 주먹에 3 밀려 53에서 뜬다. 17을 가면 두 반지름의 합에 든다
  expect(fall.i - toss.i).toBe(Math.ceil((80 - 10 - (toss.x - (of('swing')[0]!.x))) / 2.56) - 1)
})

it.each([4, 14, 24, 34])('성소 쪽으로 난 놈은 금 앞에서 멈춘다: 금 밖 %i', (out) => {
  const map = ground()
  const at = { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 }
  const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards: {} }, { ...map, shrines: map.shrines.map((s) => (s.region === REGION ? { ...s, ...at } : s)) })
  run.fist!.book = [ME, ME]
  // 나는 성소의 바깥쪽에서 안쪽을 본다. 놈이 그 사이에 있다
  Object.assign(run.hero, { x: at.x + SAFE_R + out + 30, y: at.y })
  const f = Object.assign(run.addFoe('grunt', at.x + SAFE_R + out, at.y, REGION, 0, 0), { hp: 1e9, speed: 0 })
  const deep = () => SAFE_R - Math.hypot(f.x - at.x, f.y - at.y)
  let [tossed, woke, in_, leapt] = [0, -1, -Infinity, 0]
  for (let i = 0; i < 60; i++) {
    const [{ x, y }, flew] = [f, !!f.air]
    run.step(DT)
    run['atk'] = 9
    tossed += run.events.splice(0).filter((e) => e.type === 'fistToss').length
    if (f.air) in_ = Math.max(in_, deep())
    if (flew && !f.air) woke = i
    if (woke >= 0 && i <= woke + 2) leapt = Math.max(leapt, Math.hypot(f.x - x, f.y - y))
  }
  expect([tossed, woke > (FIST_RULE.toss.t + FIST_GUESS.lie) / DT]).toEqual([1, true])
  // 날기 앞에 맞아 밀려 든 것은 그 걸음에 도로 나온다
  expect(in_).toBeLessThanOrEqual(1e-6)
  expect(leapt).toBeLessThan(10)
})

/** 빈 땅에 책을 든 채 선 판 */
const open = (book: readonly ShardId[]) => {
  const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards: {} }, ground())
  run.first = true
  Object.assign(run.hero, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
  run.fist!.book = book
  return run
}

// ===== 약속의 글에서 읽는 쪽이 기대는 넷 (#377) =====

it('가득 찬 체력에서도 fistHeal 의 amt 는 0.02 다: 채운 양이 아니라 몫이다', () => {
  const run = open([NI, NI])
  const h = run.hero
  run.addFoe('brute', h.x + 30, h.y, REGION, 0, 0).hp = 1e9
  run.addFoe('grunt', h.x, h.y + 36, REGION, 0, 0).hp = 1e-3
  h.hp = h.max
  run.step(DT)
  const e = run.events.find((e) => e.type === 'fistHeal') as Extract<RunEvent, { type: 'fistHeal' }>
  expect([e.amt, h.hp - h.max]).toEqual([0.02, 0])
})

it('화면 안의 놈이 0.08초 사이에 다 쓰러져도 온 화면의 fistGod 은 온다. hits 는 빈다', () => {
  const run = open([MJ, MJ, MJ, AE, AE, ME])
  const h = run.hero
  run.addFoe('grunt', h.x + 30, h.y, REGION, 0, 0).hp = 1e-3
  run.fist!.whole({ x: 200, y: 150 })
  const out: RunEvent[] = []
  for (let i = 0; i < 8; i++) { run.step(DT); out.push(...run.events.splice(0)) }
  expect(out.flatMap((e) => (e.type === 'fistGod' ? [[e.whole, e.hits.length, e.r]] : []))).toEqual([[true, 0, 0]])
})

it('peek 에 쓰러져 나는 몸을 주면 말없이 아무 일도 없다', () => {
  const run = open([ME, ME])
  run.addFoe('grunt', run.hero.x + 30, run.hero.y, REGION, 0, 0).hp = 1e-3
  for (let i = 0; i < 7; i++) run.step(DT)
  expect(run.fist!.air).toHaveLength(1)
  run.events.length = 0
  run.fist!.peek(HE, run.fist!.air[0]!)
  for (let i = 0; i < 8; i++) run.step(DT)
  expect(run.events.filter((e) => e.type === 'fistPeek' || e.type === 'fistBurst')).toEqual([])
})

it('새 목숨의 첫 주먹에서 신의 힘이 바로 나온다', () => {
  const run = open([MJ, MJ, MJ, AE, AE, ME])
  const { x, y } = run.hero
  const gods = () => {
    Object.assign(run.addFoe('brute', x + 30, y, REGION, 0, 0), { hp: 1e9, stone: 1e9 })
    let n = 0
    for (let i = 0; i < 24; i++) { run.step(DT); n += run.events.splice(0).filter((e) => e.type === 'fistGod').length }
    return n
  }
  expect(gods()).toBe(1)
  run['newLife'](true)
  Object.assign(run.hero, { x, y })
  run.pickQueue.length = 0
  run.picking = null
  run['atk'] = 0
  expect(gods()).toBe(1)
})
