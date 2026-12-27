import { describe, expect, it } from 'vitest'

import { clear, M } from '../src/game/bear'
import { routeIndex } from '../src/game/map'
import type { Foe, RunEvent } from '../src/game/run'
import { WEAR } from '../src/look3d/intro/found'
import { MIMICS, type Go } from '../src/look3d/intro/mimics'
import { METER, viewOf } from '../src/look3d/land'
import { CARVE, Night } from '../src/look3d/start'

/** 인트로로 시작한 판: 책을 낀 뒤 첫 무리와 싸우고 유물 셋이 새겨지기까지, 그리고 쓰러지거나 다시 할 때 */

const DT = 1 / 60
const SIZES = { 컴퓨터: [1280, 720], 휴대폰: [390, 844] } as const
type Size = keyof typeof SIZES
function open(seed: number, size: Size = '컴퓨터') {
  let s = seed >>> 0
  const n = new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, { bear: true })
  const [w, h] = SIZES[size]
  const view = viewOf(w, h)
  n.run.spawnRadius = view.spawn
  n.half = { x: view.half.x / METER, y: view.half.z / METER }
  return n
}
/** 화살표가 가리키는 데로 곧게 걷는다. 화살표가 없으면(적이 화면 안에 있으면) 그 적에게 간다 */
function follow(n: Night) {
  const { run, guide } = n
  const { route } = run.map
  const h = run.hero
  const goal = guide.goal(run)
  const [from, to] = [routeIndex(run.map, h.x, h.y), routeIndex(run.map, goal.x, goal.y)]
  const [x, y] = Math.abs(to - from) > 10 ? route[from + Math.sign(to - from) * 8]! : [goal.x, goal.y]
  const d = Math.hypot(x - h.x, y - h.y) || 1
  return { x: (x - h.x) / d, y: (y - h.y) / d }
}
const WALKS = {
  봇: () => (n: Night) => n.botMove(),
  '화살표만 따라가기': (seed: number) => {
    const go: Go = MIMICS['곧게 걷기'](seed)
    return (n: Night) => (n.run.prelude ? go(n.run, n.found) : follow(n))
  },
} as const
type Walk = keyof typeof WALKS

/** 한 걸음에 딴 데로 옮겨진 적. all 이 아니면 화면 안에 보이던 것만 */
function vanished(n: Night, all = false) {
  const { run } = n
  const was = new Map(run.foes.map((f) => [f, { x: f.x, y: f.y, seen: all || Math.abs(f.x - run.hero.x) < n.half.x && Math.abs(f.y - run.hero.y) < n.half.y }]))
  return () => run.foes.filter((f) => was.get(f)?.seen && Math.hypot(f.x - was.get(f)!.x, f.y - was.get(f)!.y) > 2 * M).map((f) => `${f.kind} ${(Math.hypot(was.get(f)!.x - run.hero.x, was.get(f)!.y - run.hero.y) / M).toFixed(1)}미터`)
}
/** until 이 참이 될 때까지, 길어야 seconds 초 */
function play(n: Night, walk: (n: Night) => { x: number; y: number }, until: (events: RunEvent[]) => boolean, seconds = 120) {
  let t = 0
  for (; t < seconds; t += DT) if (until(n.step(DT, walk(n)))) return t
  throw new Error(`${seconds}초 안에 끝나지 않음`)
}
const worn = (n: Night) => () => n.found!.phase === 'worn'
const three = (n: Night) => () => !!n.run.relics.idun
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1)

describe('책을 낀 뒤의 첫 무리', () => {
  it('나무를 돌아오는 동안 옆으로 밀어도 지난 자리에서 이어 온다. 서로 민 것을 남기는 떼의 길을 타지 않는다', () => {
    let shoved = 0
    for (const seed of [1, 2, 3, 4]) {
      const n = open(seed)
      const walk = WALKS.봇()
      play(n, walk, worn(n))
      const { run } = n
      const { trips } = (n as unknown as { rush: { trips: Map<Foe, object> } }).rush
      for (let t = 0; t < 12; t += DT) {
        // 돌아오던 길이 있는 것만: 그래야 지난 자리가 적혀 있다
        const far = (n as unknown as { pack: Foe[] }).pack.filter((f) => trips.has(f) && f.hp > 0 && f.stone <= 0 && f.dashT <= 0 && !run.blows!.aimed(f) && !clear(run, f, run.hero) && Math.hypot(f.x - run.hero.x, f.y - run.hero.y) > 5 * M)
        const was = far.map((f) => ({ f, x: f.x, y: f.y, open: false }))
        const go = walk(n)
        for (const w of was) {
          run.slide(w.f, 0, 3)
          w.open = clear(run, w.f, run.hero)
        }
        n.step(DT, go)
        for (const { f, x, y, open } of was) {
          // 그 사이 길이 트였거나, 치려고 멈췄거나, 다시 세운 것은 뺀다
          if (f.hp <= 0 || f.dashT > 0 || run.blows!.aimed(f) || Math.hypot(f.kx, f.ky) >= 1 || open || clear(run, { x, y }, run.hero) || clear(run, f, run.hero) || Math.hypot(f.x - x, f.y - y) > 2 * M) continue
          shoved++
          expect(Math.hypot(f.x - x, f.y - y), `씨앗 ${seed} ${t.toFixed(2)}초 ${f.kind}`).toBeLessThan(60 * DT + 0.01)
        }
      }
    }
    expect(shoved).toBeGreaterThan(100)
  })
  // 바쁜 컴퓨터에서도 하나가 5초를 넘지 않게 열두 판씩 나눈다
  const HALVES = (Object.keys(SIZES) as Size[]).flatMap((size) => (Object.keys(WALKS) as Walk[]).flatMap((name) => [0, 12].map((from) => [size, name, from] as const)))
  describe('스물네 판씩', () => {
    it.each(HALVES)('%s %s (씨앗 %i 다음부터 열둘): 쓰러지지 않고, 유물 셋이 가운데 값 20초 안에 새겨진다', (size, name, from) => {
      const times: number[] = []
      const lows: number[] = []
      const comes: number[] = []
      let fell = 0
      // 고르는 창이나 자던 것이 뜬 판
      const odd = new Set<string>()
      for (const seed of SEEDS.slice(from, from + 12)) {
        const n = open(seed, size)
        const walk = WALKS[name](seed)
        play(n, walk, worn(n))
        const { run } = n
        let [t, low, come] = [0, 1, 0]
        t = play(n, walk, (events) => {
          if (n.asking) odd.add(`씨앗 ${seed} 고르기`)
          for (const e of events)
            if (e.type === 'down') fell++
            else if (e.type === 'unlock' || e.type === 'relicFound' || e.type === 'trial') odd.add(`씨앗 ${seed} ${e.type}`)
          low = Math.min(low, run.hero.hp / run.hero.max)
          const { x, y } = run.hero
          t += DT
          if (!come && run.foes.some((f) => Math.abs(f.x - x) < n.half.x && Math.abs(f.y - y) < n.half.y)) come = t
          return three(n)()
        })
        times.push(t)
        lows.push(low)
        comes.push(come)
        expect(run.relics).toEqual({ mjolnir: 5, aegis: 5, idun: 5 })
      }
      console.log(`${size} ${name}: 새겨지기까지 ${Math.min(...times).toFixed(1)}~${middle(times).toFixed(1)}~${Math.max(...times).toFixed(1)}초, 첫 적이 보이기까지 ${middle(comes).toFixed(1)}~${Math.max(...comes).toFixed(1)}초, 가장 낮은 체력 ${(Math.min(...lows) * 100).toFixed(0)}% (가운데 ${(middle(lows) * 100).toFixed(0)}%), 쓰러짐 ${fell}`)
      expect([...odd]).toEqual([])
      expect(fell).toBe(0)
      expect(middle(times)).toBeLessThan(20)
      // 책 메뉴가 뜨기 시작한 때부터 2초 안팎이다
      expect(middle(comes) + WEAR.done - WEAR.menu).toBeLessThan(2.6)
    })
  })

  // 네 판씩 돌리고, 모아서 본다. 큰 것을 밀고 다니며 무리를 더 깨우는 판이라, 바쁜 컴퓨터에서는 하나가 10초를 넘기도 한다
  describe.each(Object.keys(SIZES) as Size[])('%s: 화살표만 따라가도 첫 유물 앞에서 쓰러지는 판이 스물넷에 넷을 넘지 않는다', { timeout: 30_000 }, (size) => {
    let fell = 0
    it.each(SEEDS.filter((s) => s % 4 === 1))('씨앗 %i부터 넷', (from) => {
      for (const seed of SEEDS.slice(from - 1, from + 3)) {
        const n = open(seed, size)
        let down = false
        play(n, WALKS['화살표만 따라가기'](seed), (events) => {
          if (events.some((e) => e.type === 'down')) down = true
          return !!n.asking
        }, 240)
        if (down) fell++
      }
    })
    it('넷 아래', () => {
      console.log(`${size} 화살표만 따라가기: 첫 유물 앞에서 쓰러진 판 ${fell}/24`)
      expect(fell).toBeLessThanOrEqual(4)
    })
  })

  // 곰에게서 달아나다 길 옆 빈터에서 책을 끼면 무리가 나무에 걸려 영영 오지 않던 씨앗들이다
  it.each((Object.keys(SIZES) as Size[]).flatMap((size) => [15, 49, 70, 80, 83, 104].map((seed) => [size, seed] as const)))('%s 씨앗 %i: 달아나며 싸우다 책을 끼고 가만히 서 있어도 무리가 나무를 돌아온다', (size, seed) => {
    const n = open(seed, size)
    const [flee, take] = [MIMICS.달아나기(seed), MIMICS['곧게 걷기'](seed)]
    play(n, (n) => (n.run.bear ? flee : take)(n.run, n.found), worn(n))
    expect(play(n, () => ({ x: 0, y: 0 }), three(n), 25)).toBeLessThan(20)
  })

  // 잘 돌아오던 무리를 걸린 것으로 잘못 세어, 보이는 자리에서 화면 밖으로 옮기던 씨앗들이다
  it.each((Object.keys(SIZES) as Size[]).flatMap((size) => [15, 49, 104].map((seed) => [size, seed] as const)))('%s 씨앗 %i: 나무를 돌아오는 적이 눈앞에서 사라지지 않는다', (size, seed) => {
    const n = open(seed, size)
    const [flee, take] = [MIMICS.달아나기(seed), MIMICS['곧게 걷기'](seed)]
    play(n, (n) => (n.run.bear ? flee : take)(n.run, n.found), worn(n))
    const gone: string[] = []
    let look = vanished(n)
    play(n, () => ({ x: 0, y: 0 }), () => {
      gone.push(...look())
      look = vanished(n)
      return three(n)()
    }, 25)
    expect(gone).toEqual([])
  })

  // 돌아오는 길이 곧은 거리보다 훨씬 긴 자리. 길을 찾기 전의 곧은 거리와 견주면 보이지 않는 데서 몇 번이고 처음부터 다시 온다
  it.each([[551.75, 33.25], [552.5, 34], [553.25, 34.75]])('휴대폰, 나무 뒤 (%f, %f)미터: 잘 돌아오고 있는 적은 한 번도 다시 세우지 않는다', (x, y) => {
    const n = open(5, '휴대폰')
    const { run } = n
    const take = MIMICS['곧게 걷기'](5)
    play(n, () => take(run, n.found), worn(n))
    expect(run.blocked(x * M, y * M)).toBe(false)
    Object.assign(run.hero, { x: x * M, y: y * M })
    const gone: string[] = []
    let look = vanished(n, true)
    play(n, () => ({ x: 0, y: 0 }), () => {
      gone.push(...look())
      look = vanished(n, true)
      return three(n)()
    }, 25)
    expect(gone).toEqual([])
  })

  it.each(Object.keys(SIZES) as Size[])('%s: 곰과 싸우는 내내 오른쪽으로만 걸었어도 무리는 화면 밖에서 온다', (size) => {
    const near: string[] = []
    for (const seed of SEEDS.slice(0, 6)) {
      const n = open(seed, size)
      const { run } = n
      const take = MIMICS['곧게 걷기'](seed)
      // 길을 따라 오른쪽으로
      const right = () => {
        const { route } = run.map
        const [x, y] = route[Math.min(route.length - 1, routeIndex(run.map, run.hero.x, run.hero.y) + 6)]!
        const d = Math.hypot(x - run.hero.x, y - run.hero.y) || 1
        return { x: (x - run.hero.x) / d, y: (y - run.hero.y) / d }
      }
      const known = new Set<object>()
      let come = 0
      play(n, (n) => (run.bear ? right() : n.found!.phase === 'worn' ? { x: 0, y: 0 } : take(run, n.found)), () => {
        for (const f of run.foes) {
          if (known.has(f) || run.prelude) continue
          known.add(f)
          come++
          const [dx, dy] = [Math.abs(f.x - run.hero.x), Math.abs(f.y - run.hero.y)]
          if (dx < n.half.x && dy < n.half.y) near.push(`씨앗 ${seed}: ${f.kind} ${(dx / M).toFixed(1)}미터`)
        }
        return come >= 9
      })
      play(n, () => ({ x: 0, y: 0 }), three(n), 25)
    }
    expect(near).toEqual([])
  })

  it('유물이 하나씩 0.35초 사이로 새겨지고, 그동안 체력도 적도 그대로다', () => {
    const n = open(3)
    const walk = WALKS.봇()
    play(n, walk, worn(n))
    play(n, walk, () => n.carves)
    const { run } = n
    const now = () => JSON.stringify([run.hero.hp / run.hero.max, run.hero.x, run.hero.y, run.foes.map((f) => [f.x, f.y, f.hp]), run.bullets, run.t])
    const was = now()
    const at: Record<string, number> = {}
    let t = 0
    while (n.carves) {
      t += DT
      expect(n.still).toBe(true)
      for (const e of n.step(DT, { x: 1, y: 0 })) if (e.type === 'relic') at[e.id] = t
      if (n.carves) expect(now()).toBe(was)
    }
    expect(Object.keys(at)).toEqual(['mjolnir', 'aegis', 'idun'])
    Object.values(at).forEach((v, i) => expect(v).toBeCloseTo(CARVE * (i + 1), 1))
  })

  it('유물이 새겨진 뒤 자던 무리가 깨어나고, 눈앞에서 생기지 않는다', () => {
    for (const size of Object.keys(SIZES) as Size[])
      for (const seed of SEEDS.slice(0, 8)) {
        const n = open(seed, size)
        const { run } = n
        const walk = WALKS.봇()
        play(n, walk, three(n))
        const known = new Set(run.foes)
        play(n, walk, () => {
          for (const f of run.foes) {
            if (known.has(f)) continue
            known.add(f)
            const [dx, dy] = [Math.abs(f.x - run.hero.x) - n.half.x, Math.abs(f.y - run.hero.y) - n.half.y]
            if (f.pack) expect(Math.max(dx, dy), `${size} 씨앗 ${seed}`).toBeGreaterThan(-0.3 * M)
          }
          return !run.first && run.foes.some((f) => f.pack)
        })
        expect(n.guide.goal(run).aim).toBe('elite')
      }
  })
})

describe('쓰러진 뒤와 다시 하기', () => {
  const fall = (n: Night) => {
    n.run.hero.hp = -1
  }
  it('첫 무리에게 쓰러지면 책을 멘 채 빈손으로 일어나고, 무리가 다시 온다', () => {
    const n = open(1)
    const { run } = n
    play(n, WALKS.봇(), worn(n))
    play(n, WALKS.봇(), () => run.foes.length > 3)
    fall(n)
    play(n, WALKS.봇(), (e) => e.some((x) => x.type === 'revive'))
    expect([run.prelude, run.first, run.relics, n.found!.phase, n.asking]).toEqual([false, true, {}, 'worn', null])
    play(n, WALKS.봇(), three(n))
  })
  it('유물이 새겨진 뒤에 쓰러지면 그때까지 모은 것만 지니고, 같은 힘으로 일어난다', () => {
    const n = open(2)
    const { run } = n
    play(n, WALKS.봇(), () => !run.first && !run.prelude)
    run.addRelic('hermes', true)
    const power = () => structuredClone({ relics: run.relics, pw: run['pw'], stats: run.stats(), max: run.hero.max, embers: run.embers, level: run.level, sets: run.sets, syn: run.syn })
    n.step(DT, { x: 0, y: 0 })
    const was = power()
    fall(n)
    play(n, WALKS.봇(), (e) => e.some((x) => x.type === 'revive'))
    expect(power()).toEqual(was)
    expect([run.hero.hp, run.prelude, run.first, n.asking]).toEqual([run.hero.max, false, false, null])
  })
  it('처음부터 다시 하면 유물도 책도 없이 곰 앞에 서고, 두 번 해도 그렇다', () => {
    const n = open(4)
    const { run } = n
    const { x, y } = run.hero
    const start = structuredClone({ relics: run.relics, max: run.hero.max, level: run.level, x, y, meta: run.meta })
    for (let i = 0; i < 2; i++) {
      play(n, WALKS.봇(), () => !run.first && !run.prelude)
      n.restart()
      n.step(DT, { x: 0, y: 0 })
      expect({ relics: run.relics, max: run.hero.max, level: run.level, x: run.hero.x, y: run.hero.y, meta: run.meta }).toEqual(start)
      expect([run.prelude, !!run.bear, n.found!.phase, n.told]).toEqual([true, true, 'none', { level: 23, life: 120 / start.max }])
    }
  })
  it.each(Object.keys(SIZES) as Size[])('%s: 인트로부터 끝 화면까지 봇이 혼자 가고, 토르의 유물부터 다시 할 수 있다', (size) => {
    const n = open(7, size)
    const { run } = n
    const lag: { x: number; y: number }[] = []
    const go = () => {
      for (let t = 0; t < 420 && !n.over; t += 1 / 30) {
        if (n.asking) n.pick(n.botPick())
        else {
          lag.push(n.botMove())
          n.step(1 / 30, lag.length > 7 ? lag.shift()! : { x: 0, y: 0 })
        }
      }
      return n.over
    }
    expect(go()).toBe('thor')
    const relics = structuredClone(run.relics)
    n.restart('relic')
    for (let t = 0; t < 3 && !n.asking; t += DT) n.step(DT, { x: 0, y: 0 })
    expect(n.asking!.every((o) => o.thor)).toBe(true)
    expect(run.relics).toEqual(relics)
    expect(go()).toBe('thor')
  })
})
