import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { MAP_H, regionX0, REGION_W } from '../src/game/map'
import type { RunEvent } from '../src/game/run'
import type { ShardId } from '../src/game/shards'
import { LAIR_STOP } from '../src/look3d/guide'
import { MIMICS } from '../src/look3d/intro/mimics'
import { LORD, LORD_GROW, REGION, type Night, type Start } from '../src/look3d/start'
import { body, ground, RULES } from './fist-run'
import { begin, DT, gap, SIZES, STAND, type Size } from './grow-run'
import { atLair, beats, counter, handOf, judge, ledger, middle, nursed, nursing, RUNS, STOPS, WHO, whole, type Beat, type Fight, type Row, type Table, type Who } from './grow-whole'
import { open } from './sage-run'

/**
 * 한 판이 끝까지 가나를 세는 도구 (#391). 꾸민 걸음의 기록과 줄로 아는 답을 견주고, 진짜 판은 짧게만 돈다: 끝까지 도는 것은 scripts/grow-fight.mjs 의 점검이 본다.
 * 유물이 든 판에서 센 값은 참 · 거짓으로만 견준다: 떨어질 때 값이 화면에 찍히면 재기 앞에 보게 된다
 */

// 저마다 1초 안에 끝나지만, 다른 일이 도는 컴퓨터에서는 몇 배로 걸린다
vi.setConfig({ testTimeout: 30_000 })

const TWO = Object.keys(SIZES) as Size[]
type At = { x: number; y: number }
const e = (type: RunEvent['type'], more: object = {}) => ({ type, ...more }) as unknown as RunEvent
const set = (id: ShardId = 'mjolnir') => e('shardSet', { id })
const hurt = (amt: number) => e('hurt', { amt })
const QUIET: Beat = { events: [], prelude: false, stage: 'fight', big: null, hero: { x: 0, y: 0, hp: 100, max: 100, down: false }, healed: 0, lord: null, near: 0, slow: false, safe: false, over: null }
/** 꾸민 기록. 수는 앞의 꼴 그대로 아무 일 없이 지난 걸음이고, 적지 않은 칸은 앞 걸음의 것이다 */
function tape(...parts: (number | Partial<Beat>)[]): Beat[] {
  const out: Beat[] = []
  for (const p of parts) {
    const calm = { ...(out.at(-1) ?? QUIET), events: [], healed: 0 }
    if (typeof p === 'number') out.push(...Array.from({ length: p }, () => calm))
    else out.push({ ...calm, ...p })
  }
  return out
}
function count(...parts: (number | Partial<Beat>)[]) {
  const { c, add } = counter()
  tape(...parts).forEach(add)
  return c
}
const sets = (n: number) => Array.from({ length: n }, () => ({ events: [set()] }))

describe('꾸민 기록에서 센다', () => {
  it('0초는 책을 다 낀 첫 걸음이다: 곰과 싸운 시간과 그때 맞은 것은 들지 않는다', () => {
    const c = count({ prelude: true, events: [hurt(50)] }, 500, { prelude: false }, 299, { events: [set()] })
    expect([c.first, c.lost]).toEqual([300, { fight: 0 }])
  })
  it('첫 조각과 여섯째 조각이 꽂힌 때를 센다. 누운 시간도 든다', () => {
    const c = count(1, ...sets(1), 100, ...sets(4), { events: [e('down')], hero: { ...QUIET.hero, hp: 0, down: true } }, 200, { events: [e('revive')], hero: QUIET.hero }, ...sets(1))
    expect([c.sets, c.first, c.full, c.falls]).toEqual([6, 1, 308, 1])
  })
  it('사라졌다 새 이름으로 온 큰 몬스터는 이어 센다: 처음 맞은 때부터이고, 그 사이의 시간도 든다', () => {
    const c = count(5, { events: [e('bigCome')], big: { id: 7, hp: 1 } }, 9, { big: { id: 7, hp: 0.99 } }, 100, { events: [e('bigGone')], big: null }, 299, { events: [e('bigCome')], big: { id: 8, hp: 0.6 } }, 49, { events: [e('bigDown')], big: null })
    // 1 + 100 + 1 + 299 + 1 + 49 = 451걸음 뒤에 쓰러진다. 보인 때부터는 10이 더 길다
    expect([c.big, c.seen, c.gone, c.downs]).toEqual([451, 461, 1, 1])
  })
  it('책이 차기 앞에 쓰러진 것만 센다. 찬 뒤에 쓰러진 것은 자리만 적는다', () => {
    const fall = { events: [e('down')], stage: 'flood' as const, hero: { ...QUIET.hero, x: 9000.4, y: 480 } }
    const [before, after] = [count(1, fall, ...sets(6)), count(1, ...sets(6), fall)]
    expect([before.falls, after.falls]).toEqual([1, 0])
    expect(after.fell).toEqual([{ stage: 'flood', x: 9000, y: 480 }])
  })
  it('끝내 안 난 일은 null 이고, 멈춘 대목을 적는다', () => {
    const c = count(10, ...sets(5), { stage: 'titan', big: { id: 1, hp: 0.5 } }, 1000)
    expect([c.full, c.big, c.met, c.stage, c.sets]).toEqual([null, null, null, 'titan', 5])
  })
  it('가라앉은 셋만 센다. 하나를 집고 남은 둘이 가라앉은 것은 아니다', () => {
    const left = ['mjolnir', 'aegis', 'hermes']
    expect(count({ events: [e('shardSink', { left })] }, { events: [e('shardSink', { left: left.slice(1) })] }).sunk).toBe(1)
  })
  it('잃은 체력과 채운 체력은 현자가 깨어나기 앞까지 대목마다 더한다', () => {
    const c = count({ events: [hurt(10), hurt(5)] }, { healed: 3 }, { stage: 'titan', events: [hurt(20)] }, { stage: 'sage', events: [e('boss')], lord: { left: 1, max: 900 }, hero: { ...QUIET.hero, hp: 62 }, near: 4 }, { events: [hurt(30)], healed: 7 })
    expect(c.lost).toEqual({ fight: 0.15, titan: 0.2 })
    expect([c.healed, c.met]).toEqual([0.03, { at: 3, hp: 0.62, near: 4 }])
  })
  it('니케가 둘이 되기 앞에 채운 것과 잃은 것은 비에 들지 않는다', () => {
    const c = count({ events: [set('nike'), hurt(40)], healed: 30 }, { events: [hurt(10)], healed: 9 }, { events: [set('nike')] }, { events: [hurt(20)], healed: 5 }, { events: [e('boss')], stage: 'sage' }, { events: [hurt(50)], healed: 50 })
    expect([c.two!.healed, c.two!.lost]).toEqual([expect.closeTo(0.05, 12), expect.closeTo(0.2, 12)])
    expect(count({ events: [set('nike')] }, { events: [set('aegis')] }).two).toBeNull()
  })

  const wake = { stage: 'sage' as const, events: [e('boss')], lord: { left: 1, max: 900 } }
  const lies = { events: [e('down')], lord: null }
  it('현자가 깨어난 때부터 이길 때까지가 한 싸움이다. 달아나 잠재웠다 다시 깨워도 이어 센다', () => {
    const c = count(10, wake, 99, { lord: { left: 0.4, max: 900 }, events: [hurt(25)] }, { events: [e('bossLeave')], lord: null }, 200, { ...wake, lord: { left: 0.4, max: 900 } }, 49, { events: [e('victory')], lord: null }, 30, lies)
    expect(c.fights).toEqual([{ won: true, steps: 352, left: 0, max: 900, lost: 0.25, healed: 0 }])
    expect([c.met!.at, c.fell]).toEqual([10, []])
  })
  it('지면 현자의 남은 몫을 적고, 다시 싸우면 새 싸움이다. 여섯 번 지면 멈춘다', () => {
    const lost = [wake, 9, { lord: { left: 0.3, max: 900 } }, lies, 5]
    const c = count(...Array.from({ length: 5 }, () => lost).flat())
    expect(c.fights).toEqual(Array.from({ length: 5 }, () => ({ won: false, steps: 11, left: 0.3, max: 900, lost: 0, healed: 0 })))
    expect(STOPS.끝(c, QUIET)).toBe(false)
    expect(STOPS.끝(count(...Array.from({ length: 6 }, () => lost).flat()), QUIET)).toBe(true)
    expect([STOPS.끝(c, { ...QUIET, over: 'thor' }), STOPS['첫 싸움'](c, QUIET), STOPS.현자(c, QUIET)]).toEqual([true, true, true])
  })
  it('터가 열린 뒤 현자를 처음 깨우기 앞에 쓰러진 것은 싸움이 아니라 따로 센다. 진 싸움 뒤에 다시 가다 쓰러진 것은 세지 않는다', () => {
    const c = count(...sets(6), { stage: 'sage' }, lies, 10, wake, 9, lies, 10, lies, 10, wake, 9, { events: [e('victory')], lord: null })
    expect([c.early, c.fights.map((f) => f.won), c.falls]).toEqual([1, [false, true], 0])
  })
})

describe('체력의 셈', () => {
  const at = (hp: number) => ({ ...QUIET.hero, hp })
  const bad = (...parts: (number | Partial<Beat>)[]) => {
    const { out, add } = ledger()
    tape(...parts).forEach(add)
    return [out.seen, out.bad, out.hurt]
  }
  it('맞은 만큼 줄고 니케가 채운 만큼 늘면 맞다. 말없이 차거나 줄면 걸린다', () => {
    expect(bad(1, { events: [hurt(30)], hero: at(70) }, 5, { healed: 2, events: [hurt(1)], hero: at(71) })).toEqual([7, 0, 2])
    expect(bad(1, { events: [hurt(30)], hero: at(100) })).toEqual([1, 1, 1])
    expect(bad(1, { events: [hurt(30)], hero: at(70) }, { hero: at(100) })).toEqual([2, 1, 1])
    expect(bad(1, { hero: at(99) })).toEqual([1, 1, 0])
  })
  it('셈이 안 서는 걸음은 뺀다', () => {
    const down = { ...at(0), down: true }
    // 쓰러지고 누웠다 일어나는 걸음
    expect(bad({ hero: at(5) }, { events: [hurt(30), e('down')], hero: down }, 200, { events: [e('revive')], hero: at(100) }, 3)).toEqual([3, 0, 0])
    // 성소 안과 그 앞뒤
    expect(bad({ hero: at(50) }, { safe: true, hero: at(51) }, { safe: false, hero: at(52) }, 3)).toEqual([3, 0, 0])
    // 고르는 동안 1에 멎은 걸음. 고르는 동안이 아니면 걸린다
    expect(bad({ hero: at(5), slow: true }, { events: [hurt(30)], hero: at(1) }, 1)).toEqual([0, 0, 0])
    expect(bad({ hero: at(5) }, { events: [hurt(30)], hero: at(1) })).toEqual([1, 1, 1])
    // 현자가 깨어 있는 동안과, 모아 둔 피해가 늦게 오는 0.35초. 이긴 걸음에는 가득 찬다
    const lord = { left: 1, max: 9 }
    expect(bad(1, { lord, hero: at(80) }, 9, { lord: null, events: [e('victory')], hero: at(100) }, 20, { events: [hurt(20)] }, 5)).toEqual([5, 0, 0])
  })
})

describe('니케가 정말로 채운 체력', () => {
  const NIKES = ['nike', 'nike'] as const
  /** 앞의 덩치를 치고 옆의 졸개를 옆 주먹으로 쓰러뜨린다 */
  const gain = (part: number) => {
    const run = body(1, '컴퓨터', {}, { ...RULES, plain: true, shards: {} }, ground())
    const h = run.hero
    run.first = true
    Object.assign(h, { x: regionX0(REGION) + REGION_W / 2, y: MAP_H / 2 })
    run.fist!.book = NIKES
    run.addFoe('brute', h.x + 30, h.y, REGION, 0, 0).hp = 1e9
    run.addFoe('grunt', h.x, h.y + 36, REGION, 0, 0).hp = 1e-3
    h.hp = h.max * part
    const healed = nursed(run)
    run.step(DT)
    expect(run.events.map((v) => v.type)).toContain('fistHeal')
    return [healed() / h.max, healed()]
  }
  it('체력이 99%면 0.01, 가득하면 0이다. 읽고 나면 다시 0부터 센다', () => {
    expect([gain(0.5), gain(0.99), gain(1)]).toEqual([[expect.closeTo(0.02, 9), 0], [expect.closeTo(0.01, 9), 0], [0, 0]])
  })
  it('옆 주먹이 현자를 쓰러뜨린 걸음은 0이다: 그 사이에 규칙이 체력을 가득 채운다', () => {
    const n = atLair(3, '컴퓨터', [...NIKES, 'nike', 'aegis', 'aegis', 'hermes'])
    const { run } = n
    const seen: string[] = []
    for (const b of beats(n, handOf(n, '화살표', 3))) {
      // 앞을 친 주먹에는 살고, 같은 주먹의 니케에 쓰러지게 둔다
      if (run.boss) Object.assign(run.boss, { hp: run.stats().dmg * 1.05, max: 1e9 })
      if (!b.lord) run.hero.hp = run.hero.max * 0.5
      if (!b.events.some((v) => v.type === 'victory')) continue
      seen.push(...b.events.map((v) => v.type))
      expect([b.healed, b.hero.hp === b.hero.max]).toEqual([0, true])
      break
    }
    expect(seen).toEqual(expect.arrayContaining(['fistSides', 'victory', 'fistHeal']))
  })
})

describe('무엇을 집나', () => {
  /** 성소에서 떨어진, 큰길 위의 트인 데 */
  const FIELD = { x: 10270, y: 499 }
  const place = (n: Night, { x, y }: At) => void Object.assign(n.run.hero, { x, y })
  const nearest = ({ run, growth }: Night) => growth!.now.spots.reduce((a, s) => (gap(s, run.hero) < gap(a, run.hero) ? s : a)).id
  /** 온 떼를 쓰러뜨리며 돈다. see 는 걷기 앞에 그 걸음의 쪽과 앞 걸음의 사건을 받는다: 참이면 그치고, 쪽을 돌려주면 그리로 걷는다 */
  function roam(n: Night, who: Who, seed: number, see: (v: At, phase: string, events: readonly RunEvent[]) => true | At | void) {
    const walk = handOf(n, who, seed)
    const { run } = n
    const growth = n.growth!
    let events: readonly RunEvent[] = []
    for (let i = 0; i < 4000; i++) {
      if (growth.stage === 'fight') for (const f of run.foes) if (f.hp > 0) run.hurtFoe(f, 1e9, '#ffffff', false)
      run.hero.hp = run.hero.max
      const v = walk(n)
      const to = see(v, growth.stage === 'pick' ? growth.now.phase : '', events)
      if (to === true) return
      events = n.step(DT, to ?? v)
    }
    throw new Error('끝내 안 왔다')
  }
  const field = (seed: number, size: Size) => {
    const n = begin(seed, size)
    place(n, FIELD)
    return n
  }
  const same = (a: At, b: At) => gap(a, b) < 1e-9
  const toward = (n: Night, id: ShardId) => {
    const [h, s] = [n.run.hero, n.growth!.now.spots.find((s) => s.id === id)!]
    return { x: (s.x - h.x) / gap(s, h), y: (s.y - h.y) / gap(s, h) }
  }
  const took = (events: readonly RunEvent[]) => events.flatMap((e) => (e.type === 'shardTake' ? [e.id] : []))[0]

  it.each(TWO.flatMap((size) => [1, 2, 3].map((seed) => [size, seed] as const)))('화살표는 솟는 동안 걷던 쪽으로 걷고, 다 솟은 첫 걸음에 가장 가까운 것을 집을 때까지 가리킨다 (%s · 씨앗 %i)', (size, seed) => {
    // 성소에서 나와 큰길을 걷는 사이에 솟는다: 트인 데에 세우면 떼 앞에 서 있다가 솟는다
    const n = begin(seed, size)
    let last: At = STAND
    let from: At | undefined
    let [rose, walked] = [0, 0]
    let mine: ShardId | undefined
    roam(n, '화살표', seed, (v, phase, events) => {
      if (took(events)) {
        expect(took(events)).toBe(mine)
        return true
      }
      if (phase === 'rise') {
        from ??= { x: n.run.hero.x, y: n.run.hero.y }
        rose++
        expect(v).toBe(last)
      } else if (phase === 'up') {
        walked ||= gap(from!, n.run.hero)
        mine ??= nearest(n)
        expect(same(v, toward(n, mine))).toBe(true)
      }
      last = v
    })
    // 0.63초 동안 솟고, 그동안 서 있지 않았다
    expect([rose, walked > 20]).toEqual([38, true])
  })

  it('한 번 정하면 다른 것이 더 가까워져도 안 바꾸고, 가라앉았다 다시 솟으면 새로 정한다', () => {
    const n = field(4, '컴퓨터')
    /** 그것이 아닌 것의 곁에 세운다 */
    const off = (id: ShardId) => {
      const { x, y } = n.growth!.now.spots.find((s) => s.id !== id)!
      place(n, { x: x + 20, y })
    }
    const picks: ShardId[] = []
    let [rises, up] = [0, 0]
    roam(n, '화살표', 4, (v, phase, events) => {
      if (events.some((e) => e.type === 'shardRise')) [rises, up] = [rises + 1, 0]
      if (phase === 'rise' && picks[0]) off(picks[0])
      if (phase !== 'up') return STAND
      if (!up++) picks.push(nearest(n))
      const mine = picks.at(-1)!
      // 0.5초를 서 있으면 막힌 줄 알고 비켜 걷는다
      if (up < 25) expect(same(v, toward(n, mine)), `${rises}번째 솟은 뒤 ${up}걸음`).toBe(true)
      off(mine)
      return rises === 2 && up === 25 ? true : STAND
    })
    expect([picks.length, picks[0] === picks[1]]).toEqual([2, false])
  })

  it('봇은 솟자마자 아무거나 고른다: 그때 가장 가까운 것이 아닐 때가 있다', () => {
    const near = [1, 2, 3, 4, 5, 6].map((seed) => {
      const n = field(seed, '컴퓨터')
      let first: ShardId | undefined
      let same = false
      roam(n, '봇', seed, (_, phase, events) => {
        if (phase === 'rise') first ??= nearest(n)
        same = took(events) === first
        return took(events) ? true : undefined
      })
      return same
    })
    expect(new Set(near)).toEqual(new Set([true, false]))
  })
})

describe('곰에서 여는 한 판', () => {
  it('곰 앞에서, 저마다의 화면 크기로, 한 걸음에 DT 씩 돈다', () => {
    const enough = new Error('60걸음이면 된다')
    const spawn = TWO.map((size) => {
      const seen: { prelude: boolean; t: number; near: number }[] = []
      const go = () =>
        whole({ seed: 3, who: '화살표', size, stop: '현자' }, ({ prelude }, { run }) => {
          if (seen.push({ prelude, t: run.t, near: run.spawnRadius }) > 60) throw enough
        })
      expect(go).toThrow(enough)
      expect(seen.every((s) => s.prelude)).toBe(true)
      expect(seen.at(-1)!.t - seen[0]!.t).toBeCloseTo(60 * DT, 9)
      return seen[0]!.near
    })
    expect(spawn).toEqual(TWO.map((size) => open(3, size).run.spawnRadius))
    expect(spawn[0]).not.toBe(spawn[1])
  })

  it.each<[string, Start, () => typeof LORD]>([
    ['성장의 판은 LORD_GROW', { grow: true, bear: true }, () => LORD_GROW],
    ['지금 데모는 LORD', { bear: true }, () => LORD],
  ])('%s 를 현자에 곱한다', (_, start, want) => {
    // 두 배수의 첫 값은 같은 수다: 그대로 두면 어느 것을 곱했는지 모른다
    const was = { ...LORD_GROW }
    onTestFinished(() => void Object.assign(LORD_GROW, was))
    Object.assign(LORD_GROW, { life: 3, hurt: 0.4, mercy: 0.7 })
    const n = open(3, '컴퓨터', start)
    const { run } = n
    // 규칙이 현자를 막 깨운 걸음을 꾸민다
    run.step = () => {
      const { x, y } = n.lair
      run.boss = Object.assign(run.addFoe('boss', x, y, REGION, 1, 0), { hp: 100, max: 100, dmg: 10 })
      run.events.push(e('boss', { x, y }))
    }
    n.step(DT, STAND)
    const { max, dmg } = run.boss!
    expect({ life: max / 100, hurt: dmg / 10 }).toEqual({ life: expect.closeTo(want().life, 9), hurt: expect.closeTo(want().hurt, 9) })
  })
})

describe('짧은 진짜 판', () => {
  const BOOK = ['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'aegis', 'nike'] as const

  it('곰 앞에서는 처음 하는 사람의 흉내로 걷는다: 봇은 봇, 화살표와 서기는 곧게 걷기', () => {
    for (const who of WHO) {
      const n = begin(3, '컴퓨터', { bear: true })
      const [walk, bear] = [handOf(n, who, 3), MIMICS[who === '봇' ? '봇' : '곧게 걷기'](3)]
      let same = 0
      for (let i = 0; i < 300 && n.run.prelude; i++) {
        const v = walk(n)
        if (gap(v, bear(n.run, n.found)) < 1e-9) same++
        n.step(DT, v)
      }
      expect(same, who).toBe(300)
    }
  })

  it.each(['봇', '화살표'] as const)('곰 앞에서 시작해 책을 끼고 20초를 돈다. 걸음 사이에 아무도 체력을 채우지 않는다 (%s)', (who) => {
    const n = begin(2001, '컴퓨터', { bear: true })
    const { out, add } = ledger()
    let [bear, book] = [0, 0]
    for (const b of beats(n, handOf(n, who, 2001))) {
      add(b)
      if (b.prelude) bear++
      else if (++book > 1200) break
    }
    expect([bear > 60, book > 1200, out.seen > 1000, out.hurt > 0, out.bad === 0]).toEqual([true, true, true, true, true])
  })

  it.each(TWO)('어림의 판은 받은 책을 든 채 터 앞에서 시작하고, 온 화면의 한 번은 이미 쓴 것이다 (%s)', (size) => {
    const n = atLair(5, size, BOOK)
    n.step(DT, STAND)
    expect(n.growth!.save()).toMatchObject({ book: BOOK, stage: 'sage', whole: false })
    expect([n.guide.open, gap(n.run.hero, n.lair) < LAIR_STOP + 60, n.run.hero.hp === n.run.hero.max]).toEqual([true, true, true])
  })

  /** 앞의 몇 번은 깨우자마자 쓰러지고, 그다음은 한 대에 이긴다 */
  const duel = (losses: number) => {
    let [lost, over]: [number, Beat['over']] = [0, null]
    const row = whole({ seed: 5, who: '화살표', size: '컴퓨터', stop: '끝', book: BOOK }, ({ events, lord, over: o }, { run }) => {
      over = o
      if (events.some((e) => e.type === 'down')) lost++
      if (lord) Object.assign(lost < losses ? run.hero : run.boss!, { hp: lost < losses ? -1e9 : 1 })
    })
    return [row.fights.map((f) => f.won), row.done, over]
  }
  it('쓰러지면 터 앞에서 다시 싸우고, 이기면 끝 화면까지 간다. 여섯 번 지면 그친다', () => {
    expect([duel(2), duel(5), duel(9)]).toEqual([
      [[false, false, true], true, 'thor'],
      [[false, false, false, false, false, true], true, 'thor'],
      [[false, false, false, false, false, false], true, null],
    ])
  })

  it('서기는 현자를 깨울 때까지 화살표와 같이 걷고, 깨우면 곁에 가서 가만히 선다', () => {
    const steps = (who: Who) => {
      const n = atLair(5, '컴퓨터', BOOK)
      const walk = handOf(n, who, 5)
      const before: At[] = []
      const after: At[] = []
      let v: At = STAND
      for (const b of beats(n, (n) => (v = walk(n)))) {
        ;(b.lord ? after : before).push(v)
        n.run.hero.hp = n.run.hero.max
        if (n.run.boss) n.run.boss.hp = n.run.boss.max
        if (after.length === 300) break
      }
      // 곁까지 가는 데 2초 남짓 걸린다
      return { before, still: after.slice(180).every(({ x, y }) => !x && !y) }
    }
    const [stand, arrow] = [steps('서기'), steps('화살표')]
    expect(stand.before.length).toBeGreaterThan(10)
    expect(stand.before).toEqual(arrow.before)
    expect([stand.still, arrow.still]).toEqual([true, false])
  })

  it('책을 다 끼고 20분이 지나면 그친다. 곰 앞에 있던 시간은 들지 않는다', () => {
    const run = { prelude: true, hero: { ...QUIET.hero }, map: { shrines: [] }, events: [], foes: [], boss: null, slow: 1, down: 0 }
    let i = 0
    const step = () => {
      run.prelude = ++i <= 500
      return []
    }
    const all = [...beats({ run, step, over: null, growth: { now: { stage: 'fight', big: null } } } as unknown as Night, () => STAND)]
    expect([all.filter((b) => b.prelude).length, all.length]).toEqual([500, 500 + 20 * 60 * 60])
  })
})

describe('넘었나', () => {
  type Change = (k: number) => Partial<Row>
  const fight = (won: boolean, sec = 60): Fight => ({ won, steps: sec * 60, left: won ? 0 : 0.5, max: 900, lost: 0, healed: 0 })
  /** 모든 문턱의 안에 드는 스물네 줄 */
  const rows = (who: Who, size: Size, change: Change = () => ({})): Row[] =>
    Array.from({ length: RUNS }, (_, k) => ({ ...counter().c, seed: k + 1, who, size, stop: '끝', done: true, sets: 6, downs: 1, first: 600, full: 9000, big: 600, seen: 700, fights: [fight(who !== '서기')], ...change(k) }))
  /** 한 칸만 바꾼 표에서 못 넘은 것 */
  const fails = (table: Table, at: Who, size: Size, change: Change) =>
    judge(table, WHO.flatMap((who) => TWO.flatMap((s) => rows(who, s, who === at && s === size ? change : undefined)))).flatMap((m) => (m.ok ? [] : [`${m.what} · ${m.who} · ${m.size}`]))
  const all = (more: Partial<Row>): Change => () => more
  const first = (n: number, more: Partial<Row>): Change => (k) => (k < n ? more : {})
  const lost = (n: number): Change => (k) => ({ fights: k < n ? [fight(false, 1), fight(true, 1)] : [fight(true)] })
  const time = (steps: number) => all({ fights: [{ ...fight(true), steps }] })

  it('가운데 값은 열두째와 열셋째의 평균이다. 끝내 안 난 판은 끝없이 길다', () => {
    const of = (...parts: [number, number | null][]) => middle(parts.flatMap(([n, v]) => Array.from({ length: n }, () => v)))
    expect([of([11, 99], [1, 20], [1, 10], [11, 1]), of([11, null], [13, 7]), of([12, null], [12, 7]), of([1, 3], [1, 1], [1, 2])]).toEqual([15, 7, Infinity, 2])
  })
  it.each<[Table, string, Who, Change[], Change[]]>([
    ['자8', '첫 조각', '봇', [all({ first: 15 * 60 }), first(12, { first: 14 * 60 }), first(11, { first: null })], [all({ first: 15 * 60 + 1 }), first(12, { first: null })]],
    ['자8', '책이 차기까지', '봇', [all({ full: 120 * 60 }), all({ full: 210 * 60 })], [all({ full: 120 * 60 - 1 }), all({ full: 210 * 60 + 1 })]],
    ['자8', '책이 차기까지', '화살표', [all({ full: 300 * 60 }), all({ full: 1 })], [all({ full: 300 * 60 + 1 })]],
    ['자8', '책이 차기 앞에 쓰러진 판', '봇', [all({ falls: 0 })], [first(1, { falls: 1 })]],
    ['자8', '책이 차기 앞에 쓰러진 판', '화살표', [first(3, { falls: 9 })], [first(4, { falls: 1 })]],
    ['자8', '20분 안에 책이 안 찬 판', '봇', [all({})], [first(1, { full: null })]],
    ['자8', '20분 안에 책이 안 찬 판', '화살표', [all({})], [first(1, { full: null })]],
    ['자8', '큰 몬스터가 처음 맞고 쓰러질 때까지', '봇', [all({ big: 8 * 60 }), all({ big: 15 * 60 })], [all({ big: 8 * 60 - 1 }), all({ big: 15 * 60 + 1 })]],
    ['현자', '이긴 첫 싸움의 시간', '봇', [time(35 * 60), time(70 * 60), lost(20)], [time(35 * 60 - 1), time(70 * 60 + 1)]],
    ['현자', '이긴 첫 싸움의 시간', '화살표', [time(45 * 60), time(90 * 60), lost(8)], [time(45 * 60 - 1), time(90 * 60 + 1)]],
    ['현자', '첫 싸움에 쓰러진 판', '화살표', [lost(8)], [lost(9)]],
    ['현자', '첫 싸움에 쓰러진 판', '서기', [lost(12)], [lost(11)]],
    ['현자', '여섯 번 안에 이긴 판', '화살표', [first(1, { fights: [...Array(5).fill(fight(false)), fight(true)] })], [first(1, { fights: Array(6).fill(fight(false)) })]],
    ['현자', '이겨 끝 화면까지 간 판', '봇', [first(1, { fights: [fight(false), fight(true)] })], [first(1, { fights: Array(6).fill(fight(false)) }), first(1, { done: false })]],
  ])('%s, %s · %s: 문턱의 끝 값은 넘은 것이고, 두 크기가 저마다 넘어야 한다', (table, what, who, inside, outside) => {
    for (const size of TWO) {
      expect(inside.map((change) => fails(table, who, size, change))).toEqual(inside.map(() => []))
      expect(outside.map((change) => fails(table, who, size, change))).toEqual(outside.map(() => [`${what} · ${who} · ${size}`]))
    }
  })
  it('초로 재는 것에는 가장 늦은 판이 곁에 붙는다. 싸움의 시간은 이긴 첫 싸움만 본다', () => {
    const late = (table: Table, who: Who, change: Change) => judge(table, WHO.flatMap((w) => TWO.flatMap((s) => rows(w, s, w === who ? change : undefined)))).flatMap((m) => (m.who === who && m.size === '휴대폰' && m.late !== undefined ? [m.late] : []))
    expect(late('자8', '화살표', (k) => ({ full: 6000 + 60 * k }))).toEqual([123])
    expect(late('자8', '화살표', first(1, { full: null }))).toEqual([Infinity])
    expect(late('현자', '봇', (k) => ({ fights: [fight(k > 2, k > 2 ? 40 + k : 500)] }))).toEqual([63])
  })
  it('칸마다 서로 다른 씨앗 24판이 아니면 값을 내지 않는다', () => {
    const list = (['봇', '화살표'] as const).flatMap((who) => TWO.flatMap((size) => rows(who, size)))
    expect(judge('자8', list)).toHaveLength(16)
    expect(() => judge('자8', list.slice(1))).toThrow('줄 23, 씨앗 23')
    expect(() => judge('자8', [list[1]!, ...list.slice(1)])).toThrow('줄 24, 씨앗 23')
    expect(() => judge('자8', [...list, list[0]!])).toThrow('줄 25, 씨앗 24')
  })
  it('니케가 너무 채우나는 니케가 둘이 된 화살표의 판만 모아 본다. 여섯이 안 되면 적기만 한다', () => {
    const two = (n: number, healed: number) => nursing([...rows('봇', '컴퓨터', all({ two: { lost: 1, healed: 9 } })), ...rows('화살표', '컴퓨터', (k) => ({ two: k < n ? { lost: 10, healed } : null }))])
    expect([two(6, 9), two(6, 9.5).over, two(5, 20).over]).toEqual([{ runs: 6, share: 0.9, over: false }, true, null])
  })
})
