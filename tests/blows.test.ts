import { describe, expect, it, vi } from 'vitest'

import { THOR_RULE, type ThorRelicId } from '../src/data/classes'
import { FOES, type FoeKind } from '../src/data/world'
import { botMove } from '../src/dev/bot'
import { BLOW, FLOCK, GRAZE, HOP, RAM } from '../src/game/blows'
import { buildMap, CELL, MAP_H, regionX0, type Pack } from '../src/game/map'
import { freshMeta } from '../src/game/meta'
import { HERO_R, Run, SAFE_R, type Foe, type Rules, type RunEvent } from '../src/game/run'
import { LAIR_EAST, LAIR_STOP } from '../src/look3d/guide'
import { viewOf } from '../src/look3d/land'
import { Rush } from '../src/game/rush'
import { Night } from '../src/look3d/start'

/** 닿기만 해서는 다치지 않고, 눈에 보이게 칠 때만 다친다 (Rules.blows, src/game/blows.ts) */

// 판을 수십 번 세우는 것은 바쁜 컴퓨터에서 4초를 넘기도 한다
vi.setConfig({ testTimeout: 30_000 })

type Way = { x: number; y: number }
type Of<T extends RunEvent['type']> = Extract<RunEvent, { type: T }>
const only = <T extends RunEvent['type']>(list: RunEvent[], type: T) => list.filter((e): e is Of<T> => e.type === type)
const STILL: Way = { x: 0, y: 0 }
const turn = (a: number): Way => ({ x: Math.cos(a), y: Math.sin(a) })
/** 여덟 쪽 */
const AROUND = Array.from({ length: 8 }, (_, i) => turn((i * Math.PI) / 4))
const DT = 1 / 60
/** 주인공의 평소 걸음 (1초에) */
const PACE = 68

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const map = buildMap()
/** 벽도 무리도 없는 빈 들 */
const field = { ...map, walk: map.walk.map(() => 1), packs: [], ambushes: [], ruins: [], secrets: [], chests: [] }

/** 빈 들에 선, 때리지 않는 주인공. 유물을 주면 그 유물을 고른 토르다 */
function arena(rules: Rules = { blows: true }, relic?: ThorRelicId, on = field) {
  const run = new Run(freshMeta(), seeded(3), on, relic ? { ...rules, thor: {} } : rules)
  run.pickQueue.length = 0
  if (relic) {
    run.thor!.again()
    run.thor!.take(relic)
  }
  Object.assign(run, { spawn() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
  Object.assign(run.hero, { x: 360, y: 180, hp: 1e6, max: 1e6 })
  run.events.length = 0
  return run
}
/** 쓰러지지 않는 적. (dx, dy)는 주인공에게서 잰 자리이고, 바로 칠 수 있다 */
function foe(run: Run, kind: FoeKind, dx: number, dy = 0, more: Partial<Foe> = {}) {
  const f = run.addFoe(kind, run.hero.x, run.hero.y, 1, 0, 0)
  return Object.assign(f, { x: run.hero.x + dx, y: run.hero.y + dy, hp: 1e15, max: 1e15, aggro: true, cd: 0, ...more })
}
/** secs초 동안 걷고 그동안의 일을 돌려준다. each 는 걸음마다 부른다 */
function walk(run: Run, secs: number, way: Way | ((t: number) => Way) = STILL, each?: (t: number, events: RunEvent[]) => void) {
  const seen: RunEvent[] = []
  for (let i = 0; i < Math.round(secs / DT); i++) {
    run.move = typeof way === 'function' ? way(i * DT) : way
    run.step(DT)
    const now = run.events.splice(0)
    seen.push(...now)
    each?.(i * DT, now)
  }
  return seen
}
/** 벼르기 시작할 때까지 서 있는다 */
function wound(run: Run, f: Foe) {
  for (let i = 0; i < 120 && !f.blow && f.wind <= 0; i++) walk(run, DT)
  expect(!!f.blow || f.wind > 0, `${f.kind} 이(가) 벼른다`).toBe(true)
}
/** 벼르고 치는 셋: 종류와, 벼르기 시작하는 자리 */
const STRIKERS = [['grunt', 20], ['brute', 20], ['elite', 24]] as const

describe('닿기만 해서는 다치지 않는다', () => {
  it('어느 몸에 3초 파묻혀 있어도, 그 몸으로 걸어 들어가도 체력이 1도 줄지 않는다. 끈 판에서는 다친다', () => {
    for (const kind of ['grunt', 'runner', 'shooter', 'brute', 'elite'] as const)
      for (const way of [STILL, { x: 1, y: 0 }]) {
        const lost = (rules: Rules) => {
          const run = arena(rules)
          // 치지는 못하게 한다
          foe(run, kind, 4, 0, { cd: 1e9 })
          const seen = walk(run, 3, way)
          return [run.hero.max - run.hero.hp, only(seen, 'hurt').length]
        }
        expect(lost({ blows: true }), kind).toEqual([0, 0])
        expect(lost({})[0], `${kind} (끈 판)`).toBeGreaterThan(0.5)
      }
  })

  it('작은 것 아홉에 둘러싸여도 어느 쪽으로든 제 걸음으로 걸어 나온다. 서 있으면 밀리지 않는다', () => {
    for (const cd of [1e9, 0])
      for (const way of [...AROUND, STILL]) {
        const run = arena()
        const { x, y } = run.hero
        for (let i = 0; i < 9; i++) foe(run, 'grunt', Math.cos((i / 9) * Math.PI * 2) * 11, Math.sin((i / 9) * Math.PI * 2) * 11, { cd })
        const seen = walk(run, 1, way)
        const gone = Math.hypot(run.hero.x - x, run.hero.y - y)
        if (way === STILL) {
          // 맞아서 밀린 것이 아니면 한 걸음도 옮겨지지 않는다
          if (cd) expect(gone).toBe(0)
          continue
        }
        expect(gone, `${way.x.toFixed(1)}, ${way.y.toFixed(1)}`).toBeGreaterThan(PACE * 0.97)
        if (cd) expect(only(seen, 'hurt')).toHaveLength(0)
      }
  })

  it('떼에 붙어 있는 동안은 탄이 어느 쪽에서 오든 맞지 않는다. 떨어져 있거나 나는 것뿐이면 맞는다', () => {
    /** 위에서 날아든 탄 하나에 잃은 체력 (탄 하나의 몇 배). 몸은 탄이 온 쪽에서 off 도 돌아간 데에, 몸과 몸 사이를 gap 만큼 두고 선다 */
    const lost = (kind: FoeKind, off: number, gap = 0, first = gap) => {
      const run = arena()
      const f = foe(run, kind, 0, 0, { cd: 1e9, speed: 0, vx: 0, vy: 0, spent: true })
      const { x, y } = run.hero
      const at = turn(((off - 90) * Math.PI) / 180)
      // 먼저 first 만큼 떨어져 한 걸음을 지낸다
      for (const far of [first, gap].map((v) => f.r + HERO_R + v)) {
        walk(run, DT)
        Object.assign(f, { x: x + at.x * far, y: y + at.y * far })
      }
      run.bullets.push({ x, y: y - 24, vx: 0, vy: 62, life: 3, dmg: 10, by: 0 })
      walk(run, 0.5)
      expect(run.bullets, `${kind} ${off} ${gap}`).toHaveLength(0)
      return Math.round(((run.hero.max - run.hero.hp) / (10 * run.stats().armor)) * 1e3) / 1e3
    }
    for (const kind of ['grunt', 'runner', 'shooter', 'brute', 'elite'] as const) {
      for (const off of [0, 90, 180]) expect(lost(kind, off), `${kind} ${off}`).toBe(0)
      expect(lost(kind, 0, 5), `${kind} 떨어져서`).toBe(1)
    }
    expect(lost('bat', 0, -4), '나는 것').toBe(1)
    // 붙어 있던 몸이 떨어지면 그때부터는 다시 맞는다
    expect(lost('elite', 0, 5, 0), '붙었다 떨어져서').toBe(1)
  })

  it('몸이 깊이 겹쳐도 한 장에 튕겨 나가지 않고 미끄러져 나간다', () => {
    const run = arena()
    const f = foe(run, 'elite', 2, 0, { cd: 1e9, speed: 0 })
    let { x } = f
    walk(run, 0.3, STILL, () => {
      expect(f.x - x).toBeLessThan(3)
      ;({ x } = f)
    })
    expect(f.x - run.hero.x).toBeCloseTo(f.r + HERO_R, 6)
  })

  it('걸어 들어가면 밀려나는 쪽은 적이다. 내달리는 것과 나는 것은 밀지 않고 지나간다', () => {
    for (const kind of ['grunt', 'shooter', 'brute', 'elite'] as const) {
      const run = arena()
      const f = foe(run, kind, 24, 0, { cd: 1e9 })
      const { x } = run.hero
      walk(run, 0.5, { x: 1, y: 0 })
      expect(run.hero.x - x, kind).toBeGreaterThan(PACE * 0.97 * 0.5)
      expect(Math.hypot(f.x - run.hero.x, f.y - run.hero.y), kind).toBeGreaterThan(f.r + HERO_R - 1)
      expect(f.x, kind).toBeGreaterThan(run.hero.x)
    }
    for (const [kind, more] of [['runner', { dashT: 0.45, vx: 1, vy: 0 }], ['bat', { vx: 64, vy: 0, cd: 9 }]] as const) {
      const run = arena()
      const f = foe(run, kind, -30, 0, more)
      const { x } = run.hero
      let across = false
      walk(run, 1, STILL, () => (across ||= f.x > x))
      expect(across, kind).toBe(true)
    }
  })

  it('큰 것은 조금 밀리고 나면 옆으로 비켜선다: 곧장 걸으면 곧 지나치고, 그놈만 보고 걸어도 길 끝까지 밀고 가지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      const sides: number[] = []
      for (const nth of [1, 2]) {
        const start = () => {
          const run = arena()
          // 성소와 수호자의 터에서 먼 데
          Object.assign(run.hero, { x: 1500, y: 480 })
          // 똑바로 앞이면 어느 쪽으로 비켜설지는 번호로 정한다
          for (let i = 1; i < nth; i++) foe(run, kind, 0)
          run.foes.length = 0
          return { run, f: foe(run, kind, 24, 0, { cd: 1e9 }) }
        }
        const by = start()
        // 처음에는 곧장 밀린다
        walk(by.run, 0.7, { x: 1, y: 0 }, () => expect(by.f.y, kind).toBeCloseTo(480, 6))
        walk(by.run, 0.8, { x: 1, y: 0 })
        expect(by.f.x, kind).toBeLessThan(by.run.hero.x)
        sides.push(Math.sign(by.f.y - by.run.hero.y))

        const { run, f } = start()
        const from = { x: f.x, y: f.y }
        let [far, gone, fast, was, last] = [0, 0, 0, { x: run.hero.x, y: run.hero.y }, from]
        const at = () => Math.hypot(f.x - run.hero.x, f.y - run.hero.y)
        walk(run, 10, () => ({ x: (f.x - run.hero.x) / at(), y: (f.y - run.hero.y) / at() }), (t) => {
          far = Math.max(far, Math.hypot(f.x - from.x, f.y - from.y))
          gone += Math.hypot(run.hero.x - was.x, run.hero.y - was.y)
          was = { x: run.hero.x, y: run.hero.y }
          if (t > 1) fast = Math.max(fast, Math.hypot(f.x - last.x, f.y - last.y) / DT)
          last = { x: f.x, y: f.y }
        })
        // 주인공은 막히지 않는다
        expect(gone, kind).toBeGreaterThan(PACE * 10 * 0.97)
        // 비켜서지 않으면 650쯤 된다
        expect(far, kind).toBeGreaterThan(45)
        expect(far, kind).toBeLessThan(70)
        // 비켜서는 동안에도 걸음보다 조금 빠를 뿐이다: 더 빠르면 주인공의 둘레를 미끄러지듯 돈다
        expect(fast, kind).toBeLessThan(PACE * 1.3)
      }
      expect(sides[0], kind).toBe(-sides[1]!)
    }
  })

  it('손이 흔들리며 쫓거나 열쇠판의 여덟 방향으로 쫓아도 큰 것을 멀리 밀고 가지 않는다. 멀리 떨어졌다 다시 밀면 처음부터 다시 밀리고, 걷는 쪽에서 비껴 있는 쪽으로 비켜선다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      const start = (dx: number, dy: number) => {
        const run = arena()
        Object.assign(run.hero, { x: 1500, y: 480 })
        return { run, f: foe(run, kind, dx, dy, { cd: 1e9 }) }
      }
      for (const how of ['흔들림', '여덟 방향'] as const)
        for (const seed of [1, 2, 3, 4, 5, 6]) {
          const dice = seeded(seed)
          for (let i = 0; i < 9; i++) dice()
          const a = dice() * 2 * Math.PI
          const { run, f } = start(24 * Math.cos(a), 24 * Math.sin(a))
          const from = { x: f.x, y: f.y }
          let [far, err, n] = [0, 0, 0]
          const seen: number[] = []
          const way = () => {
            seen.push(Math.atan2(f.y - run.hero.y, f.x - run.hero.x))
            // 0.2초마다 10도 안에서 어긋나거나, 0.1초 늦게 가장 가까운 방향을 누른다
            if (n++ % 12 === 0) err = (dice() * 2 - 1) * (Math.PI / 18)
            return turn(how === '흔들림' ? seen.at(-1)! + err : Math.round((seen.at(-7) ?? seen[0]!) / (Math.PI / 4)) * (Math.PI / 4))
          }
          walk(run, 10, way, () => (far = Math.max(far, Math.hypot(f.x - from.x, f.y - from.y))))
          expect(far, `${kind} ${how} ${seed}`).toBeLessThan(95)
        }
      const { run, f } = start(20, 0)
      for (const lean of [0.1, -0.1, 0.1]) {
        walk(run, 0.7, { x: 1, y: 0 }, () => expect(f.y, `${kind} ${lean}`).toBeCloseTo(480, 6))
        // 밀다가 조금 틀어 걸으면, 틀어서 비낀 쪽으로 비켜선다
        const way = turn(lean)
        walk(run, 0.8, way)
        const [dx, dy] = [f.x - run.hero.x, f.y - run.hero.y]
        expect(way.x * dx + way.y * dy, `${kind} ${lean}`).toBeLessThan(0)
        expect(Math.sign(way.x * dy - way.y * dx), `${kind} ${lean}`).toBe(-Math.sign(lean))
        // 멀리 떨어뜨렸다가 다시 똑바로 앞에 둔다
        run.hero.y = 480
        for (const gap of [50, 15]) {
          Object.assign(f, { x: run.hero.x + HERO_R + f.r + gap, y: 480 })
          walk(run, DT)
        }
      }
    }
  })

  it('떨어졌다가 반대쪽으로 비껴 다시 붙으면 그때 가까운 쪽으로 비켜선다: 주인공의 코앞을 가로지르지 않는다', () => {
    // 11도 넘게 비껴 있을 때 새로 고른다. 화면을 끌면 걸음의 세기가 0.15쯤에서 차오른다: 첫 걸음이 약해도 같다
    for (const [how, pull] of [['돌아서', 1], ['돌아서', 0.05], ['멈춰', 1], ['멈춰', 0.05], ['멈춰', 0.2]] as const)
      for (const kind of ['brute', 'elite'] as const)
        for (const cd of [1e9, 0])
          for (const lean of [0.1, -0.1])
            for (const gap of [0.5, 3, 15, 40])
              for (const angle of [12, 20, 45, -12, -20, -45]) {
                const run = arena()
                const h = run.hero
                Object.assign(h, { x: 1500, y: 480 })
                const f = foe(run, kind, 20, 0, { cd: 1e9 })
                walk(run, 0.7, { x: 1, y: 0 })
                walk(run, 0.2, turn(lean))
                expect(Math.sign(f.y - h.y), '비켜서는 중이다').toBe(-Math.sign(lean))
                f.cd = cd
                const a = turn((angle * Math.PI) / 180)
                const put = (far: number) => Object.assign(f, { x: h.x + a.x * (HERO_R + f.r + far), y: h.y + a.y * (HERO_R + f.r + far) })
                put(gap)
                walk(run, DT, how === '멈춰' ? STILL : { x: -a.x, y: -a.y })
                put(0)
                let across = 0
                walk(run, 1, (t) => ({ x: Math.min(1, 0.15 + (t / DT) * pull), y: 0 }), () => {
                  if (f.x > h.x) across = Math.max(across, (h.y - f.y) * Math.sign(angle))
                })
                expect(across, `${how} ${pull} ${kind} ${cd} ${lean} ${gap} ${angle}`).toBeLessThan(0.5)
              }
  })

  it('튕겨 나도, 섰다 걷거나 찌르고 빠져도, 줄곧 쫓는 동안에는 비켜서는 쪽이 뒤집히지 않는다: 손이 흔들려도 멀리 밀고 가지 않는다', () => {
    // 한 번 섰다가 크게 흔들리며 쫓는 것도 넣는다: 멈췄던 것은 다시 걷기 시작할 때 한 번만 본다
    for (const [how, aegis, rest, most, sway] of [['아이기스', 5, () => false, 130, 10], ['섰다 걷기', 0, (t: number) => t % 1 > 2 / 3, 100, 10], ['찌르고 빠지기', 0, (t: number) => t % 0.8 > 0.6, 100, 10], ['아이기스 찌르고 빠지기', 5, (t: number) => t % 0.8 > 0.6, 170, 10], ['한 번 서기', 0, (t: number) => t > 1 && t < 1.2, 130, 20]] as const)
      for (const kind of ['brute', 'elite'] as const)
        for (let seed = 1; seed <= 12; seed++) {
          const dice = seeded(seed * 7919)
          for (let i = 0; i < 5; i++) dice()
          const run = arena()
          Object.assign(run.hero, { x: 1500, y: 480 })
          if (aegis) run.pw = { aegis }
          const a = dice() * 2 * Math.PI
          const f = foe(run, kind, 24 * Math.cos(a), 24 * Math.sin(a), { cd: 1e9 })
          const from = { x: f.x, y: f.y }
          let [far, err, n] = [0, 0, 0]
          const way = (t: number) => {
            if (n++ % 12 === 0) err = ((dice() * 2 - 1) * sway * Math.PI) / 180
            const a = Math.atan2(f.y - run.hero.y, f.x - run.hero.x) + err
            return !rest(t) ? turn(a) : how.includes('빠지기') ? turn(a + Math.PI) : STILL
          }
          walk(run, 10, way, () => (far = Math.max(far, Math.hypot(f.x - from.x, f.y - from.y))))
          expect(far, `${how} ${kind} ${seed}`).toBeLessThan(most)
        }
  })

  it('튕겨 난 사이에 멈췄다가 다시 쫓아도, 비켜서던 쪽의 반대로 뚜렷이 비껴 있을 때만 쪽을 바꾼다. 줄곧 쫓았으면 바꾸지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const)
      for (const lean of [0.1, -0.1])
        for (const [rest, angle, crosses] of [[0.3, 20, false], [0.3, 6, true], [0, 20, true]] as const) {
          const run = arena()
          const h = run.hero
          Object.assign(h, { x: 1500, y: 480 })
          const f = foe(run, kind, 20, 0, { cd: 1e9 })
          walk(run, 0.7, { x: 1, y: 0 })
          walk(run, 0.2, turn(lean))
          const side = Math.sign(f.y - h.y)
          const a = turn((-side * angle * Math.PI) / 180)
          const put = (far: number) => Object.assign(f, { x: h.x + a.x * (HERO_R + f.r + far), y: h.y + a.y * (HERO_R + f.r + far) })
          // 충격파에 튕겨 떨어졌다
          put(40)
          walk(run, 0.1, a)
          if (rest) walk(run, rest, STILL)
          walk(run, 0.1, a)
          put(0)
          let across = 0
          walk(run, 1, { x: 1, y: 0 }, () => {
            if (f.x > h.x) across = Math.max(across, (f.y - h.y) * side)
          })
          if (crosses) expect(across, `${kind} ${lean} ${rest} ${angle}`).toBeGreaterThan(2)
          else expect(across, `${kind} ${lean} ${rest} ${angle}`).toBeLessThan(0.5)
        }
  })

  it('맞아서 튕겨 난 만큼은 떨어진 것이 아니다: 밀리던 큰 것이 다시 닿으면 곧바로 비켜선다. 아이기스를 지니고 쫓아도 멀리 밀고 가지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      const run = arena()
      Object.assign(run.hero, { x: 1500, y: 480 })
      const f = foe(run, kind, 20, 0, { cd: 1e9 })
      walk(run, 1.2, { x: 1, y: 0 })
      for (const gap of [40, 0]) {
        Object.assign(f, { x: run.hero.x + HERO_R + f.r + gap, y: 480 })
        run.hero.y = 480
        walk(run, DT)
      }
      walk(run, 0.2, { x: 1, y: 0 })
      expect(Math.abs(f.y - 480), kind).toBeGreaterThan(4)

      // 데모의 주인공은 아이기스를 늘 지닌다. 치지 못하게 한 것과 치는 것
      for (const [cd, most] of [[1e9, 100], [0, 140]] as const)
        for (const dy of [0, 4]) {
          const run = arena()
          run.pw = { aegis: 5 }
          Object.assign(run.hero, { x: 1500, y: 480 })
          const f = foe(run, kind, 24, dy, { cd })
          const from = { x: f.x, y: f.y }
          let far = 0
          const at = () => Math.hypot(f.x - run.hero.x, f.y - run.hero.y)
          const seen = walk(run, 10, () => ({ x: (f.x - run.hero.x) / at(), y: (f.y - run.hero.y) / at() }), () => (far = Math.max(far, Math.hypot(f.x - from.x, f.y - from.y))))
          expect(only(seen, 'ring').length, kind).toBeGreaterThan(3)
          expect(far, `${kind} ${cd} ${dy}`).toBeLessThan(most)
        }
    }
  })

  it('벼르는 동안에는 절반만 비켜선다: 그놈만 보고 걷는 사람이 덩달아 돌아, 예고를 못 보고도 자리에서 벗어나지 않게 한다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      /** 0.65초 넘게 곧장 밀린 큰 것이, 비켜서기 시작한 지 0.15초쯤 뒤에 옆으로 빠져 있는 거리 */
      const aside = (cd: number) => {
        const run = arena()
        Object.assign(run.hero, { x: 1500, y: 480 })
        const f = foe(run, kind, 0, 0, { cd: 1e9 })
        f.x += f.r + HERO_R
        walk(run, 0.65, { x: 1, y: 0 }, () => expect(f.y, kind).toBeCloseTo(480, 6))
        f.cd = cd
        walk(run, 0.2, { x: 1, y: 0 })
        expect(!!f.blow, kind).toBe(!cd)
        return Math.abs(f.y - 480)
      }
      expect(aside(1e9), kind).toBeGreaterThan(5)
      expect(aside(0) / aside(1e9), kind).toBeGreaterThan(0.3)
      expect(aside(0) / aside(1e9), kind).toBeLessThan(0.47)
    }
  })

  it('가만히 선 주인공에게 다가와 붙은 큰 것은 옆으로 돌지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      const run = arena()
      const f = foe(run, kind, 24, 0, { cd: 1e9 })
      const { y } = f
      walk(run, 8, STILL, () => expect(f.y, kind).toBeCloseTo(y, 6))
      expect(f.x - run.hero.x, kind).toBeCloseTo(f.r + HERO_R, 1)
    }
  })

  it('비켜설 쪽이 벽이면 큰 것은 반대쪽으로 비켜선다: 벽을 따라 걸어도 끝까지 밀고 가지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const)
      for (const side of [1, -1]) {
        const run = arena()
        Object.assign(run.hero, { x: 1500, y: 480 })
        const f = foe(run, kind, 24, side * 3, { cd: 1e9 })
        run.blocked = (_, y) => (y - 480) * side > 6
        walk(run, 2, { x: 1, y: 0 })
        expect(f.x, `${kind} ${side}`).toBeLessThan(run.hero.x)
        expect(Math.sign(f.y - run.hero.y), `${kind} ${side}`).toBe(-side)
      }
  })
})

describe('눈에 보이게 칠 때만 다친다', () => {
  it('한 대의 세기 · 벼르고 쉬는 시간 · 자리의 크기는 정한 표 그대로다', () => {
    expect(BLOW.small).toEqual({ wind: 0.4, rest: 1, dmg: 0.8, r: 6.5, near: 18, most: 2, reach: 0 })
    expect(BLOW.big).toEqual({ wind: 0.8, rest: 1.6, dmg: 1.25, r: 24, near: 12, most: 1, reach: 40 })
    expect([RAM, GRAZE]).toEqual([0.25, 0.3])
  })

  it('갑자기 아프지 않다: 데모에서 가장 센 놈(비밀 신단의 정예)의 한 대도 최대 체력의 15% 안이다', () => {
    const { run } = new Night(seeded(1))
    run['secretWave'](run.map.secrets.find((s) => s.region === 6)!)
    const champion = run.foes.find((f) => f.champion)!
    expect((champion.dmg * BLOW.big.dmg * run.stats().armor) / run.hero.max).toBeLessThan(0.15)
  })

  it('벼르기 시작한 자리에 가만히 서 있으면 한 대 맞는다. 표에 적은 만큼이다', () => {
    for (const [kind, at] of STRIKERS) {
      const run = arena()
      const f = foe(run, kind, at)
      wound(run, f)
      const { armor } = run.stats()
      const n = BLOW[kind === 'grunt' ? 'small' : 'big']
      const seen = walk(run, n.wind + DT)
      expect(only(seen, 'blow'), kind).toMatchObject([{ id: f.id, big: kind !== 'grunt', r: n.r }])
      expect(only(seen, 'hurt'), kind).toHaveLength(1)
      expect(run.hero.max - run.hero.hp, kind).toBeCloseTo(f.dmg * n.dmg * armor, 6)
      // 쉬는 동안에는 다시 벼르지 않는다
      const rest = walk(run, n.rest - 0.1, STILL, () => expect(f.blow).toBeUndefined())
      expect(only(rest, 'hurt')).toHaveLength(0)
    }
  })

  it('맞은 사건은 정말로 친 놈의 자리를 알려 준다: 곁에 더 가까운 것이 있어도, 자리의 한가운데에 서 있어도', () => {
    const came = [...STRIKERS, ['runner', 40], ['bat', 40]] as const
    for (const [kind, at] of came) {
      const run = arena()
      foe(run, 'shooter', -11, 0, { cd: 1e9, speed: 0 })
      const f = foe(run, kind, 0, at, kind === 'bat' ? { vx: 0, vy: -64, cd: 9 } : {})
      let seen = 0
      walk(run, 2, STILL, (_, events) => {
        for (const e of only(events, 'hurt')) {
          seen++
          // 치고 나서 같은 걸음에 떼와 조금 떨어진다
          expect(Math.hypot(e.from!.x - f.x, e.from!.y - f.y), kind).toBeLessThan(4)
        }
      })
      expect(seen, kind).toBeGreaterThan(0)
    }
    // 탄은 날아온 쪽이다. 옆구리를 스쳐도 그렇다
    for (const dx of [0, 4, -4]) {
      const run = arena()
      foe(run, 'shooter', -14, 0, { cd: 1e9, speed: 0 })
      run.bullets.push({ x: run.hero.x + dx, y: run.hero.y - 24, vx: 0, vy: 62, life: 3, dmg: 10, by: 0 })
      const [e] = only(walk(run, 0.5), 'hurt')
      expect(Math.abs(Math.atan2(e!.from!.y - e!.y, e!.from!.x - e!.x) + Math.PI / 2), `옆으로 ${dx}`).toBeLessThan(0.15)
    }
    // 끈 판에서 닿아서 다친 것은 닿은 놈이고, 임자가 안 적힌 땅의 자리는 수호자의 것이다
    const off = arena({})
    const near = foe(off, 'grunt', 6, 0, { cd: 1e9 })
    foe(off, 'shooter', -40, 0, { cd: 1e9, speed: 0 })
    let rubs = 0
    walk(off, 1, STILL, (_, events) => {
      for (const e of only(events, 'hurt')) {
        rubs++
        expect(Math.hypot(e.from!.x - near.x, e.from!.y - near.y)).toBeLessThan(4)
      }
    })
    expect(rubs).toBeGreaterThan(1)
    const lair = arena()
    foe(lair, 'shooter', -40, 0, { cd: 1e9, speed: 0 })
    const boss = Object.assign(foe(lair, 'grunt', 60, 30, { cd: 1e9, aggro: false, speed: 0 }), { kind: 'boss' as const })
    lair.teles.push({ x: lair.hero.x, y: lair.hero.y - 5, r: 30, t: 0.1, total: 1, dmg: 5 })
    const [far] = only(walk(lair, 0.2), 'hurt')
    expect(far!.from).toEqual({ x: boss.x, y: boss.y })
    // 곰은 선 사람의 발밑을 내리친다
    const night = new Night(seeded(1), { bear: true })
    let slam: Of<'hurt'> | undefined
    for (let i = 0; i < 60 * 20 && !slam; i++) {
      ;[slam] = only(night.step(DT, STILL), 'hurt')
      const bear = night.run.bear!.foe
      if (slam) expect(slam.from).toEqual({ x: bear.x, y: bear.y })
    }
    expect(slam).toBeDefined()
  })

  it('몸이 겹친 채 벼르기 시작해도, 서 있거나 비켜나는 주인공에게는 끊기지 않는다', () => {
    for (const [way, hurt] of [[STILL, 1], [{ x: -1, y: 0 }, 0]] as const) {
      const run = arena()
      foe(run, 'grunt', 4)
      const seen = walk(run, BLOW.small.wind + DT * 2, way)
      expect(only(seen, 'blow')).toHaveLength(1)
      expect(only(seen, 'hurt')).toHaveLength(hurt)
    }
  })

  it('작은 것은 제자리에서 젖혔다가 끝에 뛰어들어, 몸이 닿을 만큼 와서 친다. 주인공이 비켜도 겨눈 자리로 뛴다', () => {
    for (const at of [20, 27])
      for (const way of [STILL, { x: 0, y: 1 }]) {
        const run = arena()
        const f = foe(run, 'grunt', at)
        wound(run, f)
        const { x, y } = f.blow!
        const from = [f.x, f.y]
        const gap = () => Math.hypot(f.x - x, f.y - y) - f.r - HERO_R
        const seen = walk(run, BLOW.small.wind + DT, way, (_, now) => {
          if (f.blow && f.blow.t > HOP) expect([f.x, f.y]).toEqual(from)
          if (only(now, 'blow').length) expect(gap(), `${at}`).toBeLessThan(5)
        })
        expect(gap(), `${at}`).toBeGreaterThan(0)
        expect(only(seen, 'blow')).toHaveLength(1)
      }
  })

  it('0.3초 뒤 평소 걸음으로 걸어 나오면 맞지 않는다. 땅의 자리는 벼르기 시작할 때 놓인 데서 움직이지 않는다', () => {
    // 치는 놈의 몸으로 곧장 걸어 들어가도 막히지 않는다: 5도씩 돌려 본다
    for (const [kind, far] of STRIKERS)
      for (const at of [far, 13])
        for (let deg = 0; deg < 360; deg += 5) {
          const run = arena()
          const f = foe(run, kind, at)
          wound(run, f)
          const aim = f.blow!
          const { x, y } = aim
          expect([x, y], kind).toEqual([run.hero.x, run.hero.y])
          const way = turn((deg / 180) * Math.PI)
          const seen = walk(run, 1, (t) => (t < 0.3 - 1e-9 ? STILL : way), () => f.blow && expect([aim.x, aim.y]).toEqual([x, y]))
          expect(only(seen, 'hurt'), `${kind} ${at} ${deg}도`).toHaveLength(0)
        }
  })

  it('큰 것은 걷고 있는 주인공의 앞을 겨눈다: 곧장 가면 맞고, 0.35초 뒤에 옆으로 꺾으면 맞지 않는다. 앞에서 벼른 것은 돌아서거나 멈춰도 그렇다. 등지고 달아나면 닿지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      /** 오른쪽으로 걷는 주인공과, 벼르기 시작할 때 그 앞의 a 쪽에 선 적 */
      const pass = (a: number, then: Way, far = 23) => {
        const run = arena()
        const ahead: Way = { x: 1, y: 0 }
        const f = foe(run, kind, Math.cos(a) * 60, Math.sin(a) * 60, { speed: 0 })
        run.move = ahead
        Object.assign(f, { x: run.hero.x + Math.cos(a) * far, y: run.hero.y + Math.sin(a) * far })
        walk(run, DT, ahead)
        const [h, aim] = [{ ...run.hero }, { ...f.blow! }]
        expect(Math.hypot(aim.x - f.x, aim.y - f.y), '팔이 닿는 데').toBeLessThan(BLOW.big.reach + 1e-6)
        const seen = walk(run, 1, (t) => (t < 0.35 - 1e-9 ? ahead : then))
        return { ahead: aim.x - h.x, aside: aim.y - h.y, hurt: only(seen, 'hurt').length }
      }
      for (const a of [0, 0.4, -0.4]) {
        const on = pass(a, turn(0))
        expect(on.ahead, `${kind} ${a}`).toBeCloseTo(PACE * BLOW.big.wind, 6)
        expect(on.aside).toBeCloseTo(0, 6)
        expect(on.hurt, `${kind} ${a} 곧장`).toBe(1)
        for (const [name, then] of [['꺾기', turn(Math.PI / 2)], ['다른 쪽으로 꺾기', turn(-Math.PI / 2)], ['돌아서기', turn(Math.PI)], ['멈추기', STILL]] as const) expect(pass(a, then).hurt, `${kind} ${a} ${name}`).toBe(0)
      }
      expect(pass(Math.PI, turn(0), 16).hurt, `${kind} 등지고`).toBe(0)
      // 옆에서 벼른 것은 팔이 닿는 데까지만 겨눈다: 자리가 가까워 그 안에 멈춰 서면 맞고, 반대쪽으로 꺾으면 맞지 않는다
      for (const a of [Math.PI / 2, -Math.PI / 2]) {
        expect(pass(a, STILL).hurt, `${kind} 옆 멈추기`).toBe(1)
        expect(pass(a, turn(-a)).hurt, `${kind} 옆 꺾기`).toBe(0)
      }
    }
    // 빨라진 주인공은 그 걸음으로 갈 데를 겨눈다
    const fast = arena()
    const stats = fast.stats()
    fast.stats = () => ({ ...stats, speed: 78.2 })
    const e = foe(fast, 'elite', 26)
    walk(fast, DT, turn(0))
    expect(e.blow!.x - fast.hero.x).toBeCloseTo(78.2 * BLOW.big.wind, 6)
    // 작은 것은 걷는 주인공이라도 발밑을 겨눈다
    const small = arena()
    const g = foe(small, 'grunt', 20)
    walk(small, DT, { x: 1, y: 0 })
    expect([g.blow!.x, g.blow!.y]).toEqual([small.hero.x, small.hero.y])
    // 겨눈 자리는 이대로 걸으면 칠 때 가 있을 바로 그 자리다: 스틱을 살짝 밀거나, 끝까지 밀거나, 벽을 따라 미끄러져도
    const row = Math.floor(180 / CELL) - 2
    const wall = { ...field, walk: field.walk.map((v, i) => (Math.floor(i / field.cols) === row ? 0 : v)) }
    for (const on of [field, wall])
      for (const way of [{ x: 0.4, y: 0 }, { x: 0.7, y: -0.7 }, { x: 1, y: -1 }]) {
        const run = arena(undefined, undefined, on)
        const f = foe(run, 'brute', 14, -14)
        walk(run, DT, way)
        const aim = f.blow!
        // 비켜 준 몸에 가려지지 않게 치운다
        Object.assign(f, { x: run.hero.x + 60 })
        walk(run, BLOW.big.wind - DT, way)
        // 벽에서는 겨누는 셈의 걸음이 커서 조금 못 미친다
        expect(Math.hypot(run.hero.x - aim.x, run.hero.y - aim.y), `${on === wall} ${way.x}, ${way.y}`).toBeLessThan(on === wall ? 5 : 1.2)
      }
  })

  it('겨눈 자리는 그놈에게서 벽에 가리지 않는다', () => {
    const dice = seeded(11)
    let count = 0
    for (let k = 0; k < 400; k++) {
      // 열에 하나 반이 막힌 들에서, 걷는 주인공 곁의 큰 것이 벼르기 시작한다
      const rough = { ...field, walk: field.walk.map(() => (dice() < 0.15 ? 0 : 1)) }
      const run = arena(undefined, undefined, rough)
      const a = dice() * Math.PI * 2
      const f = foe(run, k % 2 ? 'brute' : 'elite', Math.cos(a) * 20, Math.sin(a) * 20)
      if (run.blocked(run.hero.x, run.hero.y) || run.blocked(f.x, f.y)) continue
      walk(run, DT, turn(dice() * Math.PI * 2))
      if (!f.blow) continue
      count++
      const far = Math.hypot(f.blow.x - f.x, f.blow.y - f.y)
      let shut = 0
      for (let s = 0; s < far; s++) if (run.blocked(f.x + ((f.blow.x - f.x) * s) / far, f.y + ((f.blow.y - f.y) * s) / far)) shut++
      // 6마다 재므로 모서리를 스치는 것은 넘어간다
      expect(shut, `${k}`).toBeLessThanOrEqual(6)
    }
    expect(count).toBeGreaterThan(100)
  })

  it('밖에서 벼르던 큰 것의 자리가 성소의 테를 덮어도, 성소 안에 든 주인공은 맞지 않는다', () => {
    for (const kind of ['brute', 'elite'] as const) {
      const run = arena()
      const { x, y } = field.shrines[0]!
      Object.assign(run.hero, { x: x + SAFE_R + 4, y })
      const f = foe(run, kind, 20)
      wound(run, f)
      const seen = walk(run, 1, (t) => (t < 0.2 ? { x: -1, y: 0 } : STILL))
      expect([run.safeAt(run.hero.x, run.hero.y), Math.hypot(run.hero.x - only(seen, 'blow')[0]!.x, run.hero.y - y) < BLOW.big.r], kind).toEqual([true, true])
      expect(only(seen, 'hurt'), kind).toHaveLength(0)
    }
  })

  it('성소의 테 바로 안에 서도 밖에서 내달려 온 것과 스쳐 나는 것에 맞지 않는다. 첫 무리와 싸우는 동안에는 맞는다', () => {
    for (const first of [false, true])
      for (const kind of ['runner', 'bat'] as const) {
        const run = arena()
        const { x, y } = field.shrines[0]!
        run.first = first
        Object.assign(run.hero, { x: x + SAFE_R - 4, y })
        foe(run, kind, 40, 0, kind === 'bat' ? { vx: -64, vy: 0, cd: 9 } : {})
        expect(only(walk(run, 2), 'hurt').length > 0, `${kind} ${first}`).toBe(first)
      }
  })

  it('책을 막 끼고 첫 무리와 싸우는 동안에는 성소가 지키지 않는다: 그 안에서도 벼르고, 걷는 앞을 겨누고, 맞는다', () => {
    for (const [kind, at] of STRIKERS)
      for (const way of [STILL, turn(0)]) {
        const run = arena()
        Object.assign(run.hero, field.shrines[0]!)
        run.first = true
        const f = foe(run, kind, at)
        walk(run, DT, way)
        expect(f.blow, kind).toBeDefined()
        const ahead = f.blow!.x - run.hero.x
        if (way !== STILL && kind !== 'grunt') expect(ahead, kind).toBeGreaterThan(40)
        const seen = walk(run, BLOW.big.wind + DT, STILL)
        if (way === STILL) expect(only(seen, 'hurt').length, kind).toBeGreaterThan(0)
      }
  })

  it('벽 너머에서는, 그리고 주인공이 성소 안에 있으면 벼르지 않는다', () => {
    for (const [kind] of STRIKERS) {
      const cell = Math.floor(360 / CELL) + 1
      const thick = arena(undefined, undefined, { ...field, walk: field.walk.map((v, i) => (i % field.cols === cell ? 0 : v)) })
      thick.hero.x = cell * CELL - 3
      foe(thick, kind, CELL + 5)
      expect(only(walk(thick, 2), 'blow'), `${kind} 벽 너머`).toHaveLength(0)
      const run = arena()
      const { x, y } = field.shrines[0]!
      Object.assign(run.hero, { x: x + SAFE_R - 6, y })
      foe(run, kind, 9)
      expect(only(walk(run, 2), 'blow'), `${kind} 성소`).toHaveLength(0)
    }
    // 성소로 걸어 들어가는 주인공의 앞을 겨눠도 자리의 가운데는 성소 밖이다
    for (const [kind] of STRIKERS.slice(1)) {
      const run = arena()
      const { x, y } = field.shrines[0]!
      Object.assign(run.hero, { x: x + SAFE_R + 8, y })
      foe(run, kind, 0, 18)
      walk(run, DT, { x: -1, y: 0 })
      const { x: ax, y: ay } = run.teles[0]!
      expect(ax, kind).toBeLessThan(run.hero.x)
      expect(run.safeAt(ax, ay), kind).toBe(false)
    }
  })

  it('웅크린 것은 떼에 떠밀리지 않는다: 그려 둔 길이 옆으로 미끄러지지 않는다', () => {
    // 떼보다 먼저 났든 나중에 났든
    for (const first of [true, false]) {
      const run = arena()
      const crowd = () => Array.from({ length: 6 }, (_, i) => foe(run, 'grunt', 40 + Math.cos(i) * 5, Math.sin(i) * 5, { cd: 1e9 }))
      if (!first) crowd()
      const f = foe(run, 'runner', 40)
      if (first) crowd()
      wound(run, f)
      const at = [f.x, f.y]
      walk(run, f.wind - DT, STILL, () => expect([f.x, f.y], `${first}`).toEqual(at))
    }
    // 주인공이 걸어 들어가도 밀리지 않고, 주인공은 그대로 지나간다
    const run = arena()
    const f = foe(run, 'runner', 14)
    wound(run, f)
    const [x, from] = [f.x, run.hero.x]
    walk(run, 0.4, { x: 1, y: 0 }, () => expect(f.x).toBe(x))
    expect(run.hero.x - from).toBeCloseTo(PACE * 0.4, 6)
  })

  it('땅의 적은 종류가 달라도 한 자리에 겹쳐 있지 않는다: 하나로 보이지 않게 서로 민다', () => {
    const KINDS: FoeKind[] = ['grunt', 'runner', 'shooter', 'brute', 'elite']
    // 돌로 굳은 적은 제 발로 움직이지 않으니, 벌어졌으면 서로 민 것이다
    for (const rules of [{}, { blows: true }])
      for (const [i, one] of KINDS.entries())
        for (const two of KINDS.slice(i)) {
          const run = arena(rules)
          const [a, b] = [foe(run, one, 60, 0, { stone: 99 }), foe(run, two, 61, 1, { stone: 99 })]
          walk(run, 0.5)
          expect(Math.hypot(a.x - b.x, a.y - b.y), `${one} ${two}`).toBeGreaterThan(a.r + b.r - 0.01)
        }
  })

  it('줄에서 멀리 떨어진 둘도 종류와 상관없이 서로 민다: 겹침을 푸는 끝의 셈은 바로 뒤의 열셋까지만 본다', () => {
    for (const [one, two] of [['grunt', 'runner'], ['shooter', 'grunt'], ['brute', 'runner'], ['grunt', 'grunt']] as const) {
      const run = arena()
      const a = foe(run, one, 60, 0, { stone: 99 })
      for (let i = 0; i < 14; i++) foe(run, 'grunt', -60, i * 20 - 130, { stone: 99 })
      const b = foe(run, two, 61, 1, { stone: 99 })
      walk(run, 0.5)
      expect(Math.hypot(a.x - b.x, a.y - b.y), `${one} ${two}`).toBeGreaterThan((a.r + b.r) * 0.85 - 0.01)
    }
  })

  it('돌진은 웅크릴 때 겨눈 쪽으로만 간다: 서 있으면 한 번 맞고, 0.3초 뒤 옆으로 걸으면 맞지 않는다', () => {
    for (const at of [16, 30, 50]) {
      const dash = (way: Way) => {
        const run = arena()
        const f = foe(run, 'runner', at)
        wound(run, f)
        const [vx, vy] = [f.vx, f.vy]
        const seen = walk(run, 1.2, (t) => (t < 0.3 - 1e-9 ? STILL : way), () => f.dashT > 0 && expect([f.vx, f.vy]).toEqual([vx, vy]))
        return { hurt: only(seen, 'hurt').length, lost: run.hero.max - run.hero.hp, one: f.dmg * RAM * run.stats().armor }
      }
      const hit = dash(STILL)
      expect(hit.hurt, `${at}`).toBe(1)
      expect(hit.lost).toBeCloseTo(hit.one, 6)
      for (const y of [-1, 1]) expect(dash({ x: 0, y }).hurt, `${at}, ${y}`).toBe(0)
    }
    // 돌진마다 한 번씩이다
    const run = arena()
    foe(run, 'runner', 30)
    const seen = walk(run, 12)
    expect(only(seen, 'dash').length).toBeGreaterThan(1)
    expect(only(seen, 'hurt')).toHaveLength(only(seen, 'dash').length)
  })

  it('나는 것은 스칠 때 한 번만 친다', () => {
    const run = arena()
    const f = foe(run, 'bat', -40, 3, { vx: 64, vy: 0, cd: 9 })
    const seen = walk(run, 1.5)
    expect(only(seen, 'hurt')).toHaveLength(1)
    expect(run.hero.max - run.hero.hp).toBeCloseTo(f.dmg * GRAZE * run.stats().armor, 6)
  })

  it('쓰러지거나, 돌로 굳거나, 낚여 끌려가거나, 주인공이 쓰러지면 벼르던 것과 땅의 자리가 바로 사라진다', () => {
    const ends: Record<string, (run: Run, f: Foe) => void> = {
      쓰러짐: (run, f) => run.hurtFoe(f, 1e16, '#fff', false),
      굳음: (_, f) => (f.stone = 1),
      끌려감: (run, f) => Object.assign(run.thor!, { pull: { foe: f, x: f.x, y: f.y, ux: 1, uy: 0, t: THOR_RULE.hook.time } }),
      '주인공이 쓰러짐': (run) => {
        run.hero.hp = 0
      },
    }
    for (const [name, end] of Object.entries(ends))
      for (const [kind, at] of STRIKERS) {
        const run = arena(undefined, 'hook')
        const f = foe(run, kind, at)
        wound(run, f)
        const big = kind !== 'grunt'
        expect(run.teles, `${name} ${kind}`).toHaveLength(big ? 1 : 0)
        if (big) expect(run.teles[0]).toMatchObject({ by: f.id, r: BLOW.big.r })
        end(run, f)
        const seen = walk(run, DT)
        expect(f.blow, `${name} ${kind}`).toBeUndefined()
        expect(run.teles, `${name} ${kind}`).toHaveLength(0)
        // 다 끌려온 뒤에는 처음부터 다시 벼른다
        seen.push(...walk(run, name === '끌려감' ? THOR_RULE.hook.time - DT * 2 : 0.9))
        expect(only(seen, 'blow'), `${name} ${kind}`).toHaveLength(0)
        expect(only(seen, 'hurt'), `${name} ${kind}`).toHaveLength(0)
      }
    // 웅크리던 것은 일어서고, 내달리던 것은 멈춘다
    for (const secs of [0, 0.6]) {
      const run = arena()
      const f = foe(run, 'runner', 90)
      wound(run, f)
      walk(run, secs)
      expect([f.wind > 0, f.dashT > 0]).toEqual([!secs, !!secs])
      run.hero.hp = 0
      walk(run, DT)
      expect([f.wind, f.dashT]).toEqual([0, 0])
    }
  })
})

it('수호자가 터로 돌아가며 땅의 자리를 모두 지울 때 벼르던 것도 그만둔다', () => {
  const run = arena()
  // 첫 지역의 터에서 멀리 떨어진 데
  Object.assign(run.hero, { x: regionX0(1) + 60, y: 180 })
  const f = foe(run, 'brute', 20)
  wound(run, f)
  f.cd = 1e9
  run.boss = foe(run, 'grunt', 200, 0, { cd: 1e9, aggro: false })
  const seen = walk(run, 1)
  expect(only(seen, 'bossLeave')).toHaveLength(1)
  expect(only(seen, 'blow')).toHaveLength(0)
  expect(only(seen, 'hurt')).toHaveLength(0)
})

it('수호자가 쓰러지며 땅의 자리를 모두 지울 때 멀리서 벼르던 것도 그만둔다', () => {
  const run = arena()
  const f = foe(run, 'brute', 20)
  wound(run, f)
  f.cd = 1e9
  // 수호자 곁의 것은 함께 쓰러지지만 이놈은 멀다
  const boss = Object.assign(foe(run, 'grunt', 400, 0, { cd: 1e9, aggro: false }), { kind: 'boss' as const })
  run.boss = boss
  run.hurtFoe(boss, 1e16, '#fff', false)
  const seen = walk(run, 1)
  expect(run.boss).toBeNull()
  expect(f.hp).toBeGreaterThan(0)
  expect([only(seen, 'blow').length, only(seen, 'hurt').length]).toEqual([0, 0])
})

describe('차례와 버티기', () => {
  it('떼로 둘러싸도 한꺼번에 벼르는 것은 작은 것 둘과 큰 것 하나까지이고, 가까운 것부터다', () => {
    const run = arena()
    const foes = Array.from({ length: 20 }, (_, i) => foe(run, i < 12 ? 'grunt' : i < 16 ? 'brute' : 'elite', Math.cos(i * 2.4) * (14 + i), Math.sin(i * 2.4) * (14 + i)))
    const most = { small: 0, big: 0 }
    const struck = new Set<number>()
    const had = new Set<Foe>()
    walk(run, 12, STILL, (_, events) => {
      const now = foes.filter((f) => f.blow)
      const far = (f: Foe) => Math.hypot(f.x - run.hero.x, f.y - run.hero.y) - f.r
      for (const f of now) {
        if (had.has(f)) continue
        // 새로 차례를 얻은 것보다 가까이서 칠 수 있는 같은 크기의 적이 기다리고 있지 않다
        const kin = foes.filter((o) => !o.blow && o.cd <= 0 && (o.kind === 'grunt') === (f.kind === 'grunt'))
        for (const o of kin) expect(far(o)).toBeGreaterThan(far(f) - 1.5)
      }
      had.clear()
      for (const f of now) had.add(f)
      most.small = Math.max(most.small, now.filter((f) => f.kind === 'grunt').length)
      most.big = Math.max(most.big, now.filter((f) => f.kind !== 'grunt').length)
      for (const e of only(events, 'blow')) struck.add(e.id)
    })
    expect(most).toEqual({ small: 2, big: 1 })
    // 치거나 끊기면 자리를 비운다: 여럿이 돌아가며 친다
    expect(struck.size).toBeGreaterThan(5)
  })

  it('작은 것은 맞아 밀려나면 끊기고 처음부터 다시 벼른다. 큰 것은 벼르는 동안 맞아도 밀려나지 않는다', () => {
    for (const [kind, at] of STRIKERS) {
      const run = arena()
      const f = foe(run, kind, at)
      wound(run, f)
      walk(run, 0.2)
      const [left, x] = [f.blow!.t, f.x]
      run.hurtFoe(f, 1, '#fff', false)
      // 주먹과 아이기스가 미는 힘
      Object.assign(f, { kx: 28 })
      walk(run, DT)
      if (kind === 'grunt') {
        expect(f.blow).toBeUndefined()
        expect(f.x).toBeGreaterThan(x + 3)
        for (let i = 0; i < 120 && !f.blow; i++) walk(run, DT)
        expect(f.blow!.t).toBeGreaterThan(BLOW.small.wind - DT * 1.5)
      } else {
        expect(f.blow!.t).toBeCloseTo(left - DT, 6)
        expect(f.x).toBe(x)
      }
    }
    // 웅크린 것도 버틴다: 그려 둔 길이 옮겨지지 않는다
    const run = arena()
    const f = foe(run, 'runner', 40)
    wound(run, f)
    const { x } = f
    run.hurtFoe(f, 1, '#fff', false)
    Object.assign(f, { kx: 28 })
    walk(run, 0.2)
    expect(f.wind).toBeGreaterThan(0)
    expect(f.x).toBe(x)
  })

  it('줄곧 맞는 동안 작은 것은 벼르지 못하지만, 큰 것은 맞으면서도 벼르기 시작한다', () => {
    for (const [kind] of STRIKERS) {
      const run = arena()
      const f = foe(run, kind, 16, 0, { cd: 0.5 })
      let wound = false
      walk(run, 1.2, STILL, (t) => {
        if (Math.round(t / DT) % 15 === 0) run.hurtFoe(f, 1, '#fff', false)
        wound ||= !!f.blow
      })
      expect(wound, kind).toBe(kind !== 'grunt')
    }
  })

  it('작은 것이 벼를 때 걸어 들어가면 끊긴다. 벼르는 큰 것은 끊기지 않고 비켜 주고, 주인공은 막히지도 뒤로 밀리지도 않는다', () => {
    const run = arena()
    const f = foe(run, 'grunt', 12)
    wound(run, f)
    expect(only(walk(run, 0.5, { x: 1, y: 0 }), 'blow')).toHaveLength(0)
    for (const kind of ['brute', 'elite'] as const)
      for (const push of [1, 0.5, 0.3])
        for (const at of [18, 8]) {
          const run = arena()
          const f = foe(run, kind, at)
          wound(run, f)
          const x = run.hero.x
          walk(run, 0.3)
          expect(run.hero.x, '서 있는 주인공').toBe(x)
          walk(run, 0.4, { x: push, y: 0 })
          expect(f.blow, kind).toBeDefined()
          expect(run.hero.x - x, `${kind} ${push} ${at}`).toBeCloseTo(PACE * 0.4 * push, 6)
        }
  })
})

describe('잎 떼는 주인공 쪽으로 와서 훑고 지나간다', () => {
  /** 떼를 부르는 거리: 휴대폰과 컴퓨터 */
  const CALLS = [viewOf(390, 844).spawn, viewOf(1280, 720).spawn]
  /** 빈 들의 한가운데: 떼가 생기는 데까지 벽도 지도의 끝도 없다 */
  function glade(rules?: Rules, seed = 3) {
    const run = arena(rules)
    Object.assign(run.hero, { x: regionX0(1) + 900, y: MAP_H / 2 })
    Object.assign(run, { rand: seeded(seed) })
    return run
  }
  /** 빈 들에 선, 베지 않는 주인공에게 a 쪽의 화면 밖에서 떼를 부른다 */
  function called(a: number, spawn = CALLS[0]!, on = glade()) {
    on.spawnRadius = spawn
    const rand = on['rand']
    // 맨 먼저 뽑는 것이 떼가 오는 쪽이고, 그 뒤로 잎마다 여섯을 뽑는다. 둘씩 서로 거꾸로 흩어지게 해, 떼의 평균이 난수에 따라 한쪽으로 쏠리지 않게 한다
    const pair: number[] = []
    let n = -1
    const dice = () => {
      if (++n === 0) return (a / (2 * Math.PI) + 1) % 1
      const k = (n - 1) % 12
      return k < 6 ? (pair[k] = rand()) : 1 - pair[k - 6]!
    }
    Object.assign(on, { rand: dice })
    on['swarm'](20)
    Object.assign(on, { rand })
    const leaves = on.foes.filter((f) => f.kind === 'bat')
    expect(leaves).toHaveLength(20)
    return { run: on, leaves, chasing: () => on.blows!['flock'] !== null }
  }
  const middle = (list: Way[]) => ({ x: list.reduce((s, f) => s + f.x, 0) / list.length, y: list.reduce((s, f) => s + f.y, 0) / list.length })
  const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  const heading = (f: Foe) => Math.atan2(f.vy, f.vx)

  it('떼의 수: 140 폭으로 늘어서서 몇 도씩 흩어지고, 130 앞이나 6초에 방향을 박고, 부르는 거리보다 40 멀어져야 없앤다', () => {
    expect(FLOCK).toEqual({ lock: 130, last: 6, past: 40 })
    const { run, leaves } = called(2)
    // 오는 쪽에 가로로 늘어선다
    const across = leaves.map((f) => (f.x - run.hero.x) * Math.cos(2 + Math.PI / 2) + (f.y - run.hero.y) * Math.sin(2 + Math.PI / 2))
    expect(Math.abs(Math.max(...across) - Math.min(...across) - 140)).toBeLessThan(20)
    walk(run, 1)
    const c = middle(leaves)
    const off = leaves.map((f) => angle(heading(f) - Math.atan2(run.hero.y - c.y, run.hero.x - c.x)))
    expect(Math.max(...off.map(Math.abs))).toBeLessThan(0.13)
    expect(Math.max(...off) - Math.min(...off)).toBeGreaterThan(0.08)
  })

  it('어느 쪽에서 와도 선 주인공을 스치고 지나가고, 멀어진 뒤에야 없어진다', () => {
    for (const spawn of CALLS) {
      // 한 판에서 잇달아 부른다: 둘째 떼부터도 같다
      const on = glade()
      let all = 0
      for (let i = 0; i < 12; i++) {
        const { run, leaves } = called((i * Math.PI) / 6, spawn, on)
        const h = run.hero
        const left = new Set(leaves)
        let near = Infinity
        const seen = walk(run, 16, STILL, () => {
          for (const f of leaves) near = Math.min(near, Math.hypot(f.x - h.x, f.y - h.y))
          for (const f of left) {
            if (run.foes.includes(f)) continue
            left.delete(f)
            const d = Math.hypot(f.x - h.x, f.y - h.y)
            expect(d, `${spawn} ${i}`).toBeGreaterThan(spawn + FLOCK.past)
            expect(d, `${spawn} ${i}`).toBeLessThan(spawn + FLOCK.past + 3)
          }
        })
        expect(left.size, `${spawn} ${i}`).toBe(0)
        expect(near, `${spawn} ${i}`).toBeLessThan(30)
        // 줄을 지켜 지나간다: 몇만 스친다. 잎마다 주인공을 겨누면 스물이 다 스친다
        const hurt = only(seen, 'hurt').length
        expect(hurt, `${spawn} ${i}`).toBeLessThan(10)
        all += hurt
      }
      expect(all, `${spawn}`).toBeGreaterThan(12)
      expect(all, `${spawn}`).toBeLessThan(60)
    }
  })

  it('쫓는 동안에는 떼가 함께 주인공 쪽으로 방향을 고치고, 가운데가 130 안에 들면 박아 그 뒤로는 곧장 난다', () => {
    for (const [way, spawn] of CALLS.flatMap((s) => AROUND.map((w) => [w, s] as const))) {
      const { run, leaves, chasing } = called(1, spawn)
      const h = run.hero
      walk(run, DT, way)
      const apart = leaves.map((f) => angle(heading(f) - heading(leaves[0]!)))
      let fixed: number[] | null = null
      let [turned, reached] = [0, false]
      const from = heading(leaves[0]!)
      // 쫓는 동안 한쪽으로 걷다가, 방향이 박힌 뒤에는 되돌아 걷는다
      for (let i = 0; i < 60 * 8; i++) {
        const c = middle(leaves)
        const far = Math.hypot(h.x - c.x, h.y - c.y)
        const to = Math.atan2(h.y - c.y, h.x - c.x)
        const was = chasing()
        const speeds = leaves.flatMap((f) => [f.vx, f.vy])
        walk(run, DT, fixed ? { x: -way.x, y: -way.y } : way)
        if (was) {
          leaves.forEach((f, k) => expect(angle(heading(f) - heading(leaves[0]!) - apart[k]!)).toBeCloseTo(0, 9))
          // 걸음마다 떼의 가운데에서 주인공을 겨눈다 (잎마다 빠르기가 조금 달라 가운데가 조금 어긋난다)
          const mean = leaves.reduce((s, f) => s + angle(heading(f) - to), 0) / leaves.length
          expect(Math.abs(mean)).toBeLessThan(0.08)
          turned = Math.max(turned, Math.abs(angle(heading(leaves[0]!) - from)))
          if (!chasing()) {
            fixed = leaves.flatMap((f) => [f.vx, f.vy])
            // 곧장 달아나면 6초가 먼저 온다
            reached = i * DT < FLOCK.last - 0.1
            if (reached) expect(Math.abs(far - FLOCK.lock)).toBeLessThan(8)
          }
        } else expect(leaves.flatMap((f) => [f.vx, f.vy])).toEqual(speeds)
      }
      expect(fixed).not.toBeNull()
      // 떼 쪽으로 걸으면 가까워져서 박고, 옆으로 걸으면 떼도 그만큼 돈다. 주인공이 잎보다 조금 빨라, 비스듬히만 걸어도 6초가 먼저 온다
      const [ahead, aside] = [way.x * Math.cos(1) + way.y * Math.sin(1), Math.abs(way.x * Math.sin(1) - way.y * Math.cos(1))]
      if (ahead > 0.6) expect(reached).toBe(true)
      if (aside > 0.5) expect(turned).toBeGreaterThan(0.1)
    }
  })

  it('달아나는 주인공은 6초까지만 쫓는다', () => {
    const { run, leaves, chasing } = called(0, CALLS[1])
    const h = run.hero
    walk(run, FLOCK.last - 0.05, { x: -1, y: 0 })
    expect(chasing()).toBe(true)
    walk(run, 0.1, { x: -1, y: 0 })
    expect(chasing()).toBe(false)
    expect(Math.hypot(middle(leaves).x - h.x, middle(leaves).y - h.y)).toBeGreaterThan(FLOCK.lock * 2)
    const speeds = leaves.map((f) => [f.vx, f.vy])
    walk(run, 1, { x: 0, y: 1 })
    expect(leaves.map((f) => [f.vx, f.vy])).toEqual(speeds)
  })

  it('한 장의 길이가 달라도 같은 때에 방향을 박는다', () => {
    for (const way of [STILL, { x: -1, y: 0 }]) {
      const [a, b, c] = [1 / 120, DT, 1 / 20].map((dt) => {
        const { run, chasing } = called(0, CALLS[1])
        run.move = way
        let t = 0
        for (; chasing() && t < 9; t += dt) run.step(dt)
        expect(t).toBeLessThan(FLOCK.last + 0.2)
        return t
      })
      expect(Math.abs(a! - b!)).toBeLessThan(0.08)
      expect(Math.abs(c! - b!)).toBeLessThan(0.08)
    }
  })

  it('잎이 베여도 남은 잎은 그대로 쫓아오고 같은 때에 방향을 박는다', () => {
    const flown = (cut: number) => {
      const { run, leaves, chasing } = called(1)
      walk(run, 1)
      for (const f of leaves.slice(0, cut)) run.hurtFoe(f, 1e16, '#fff', false)
      const last = leaves[19]!
      const seen: unknown[] = []
      walk(run, 5, { x: 0, y: 1 }, () => seen.push([chasing(), last.vx, last.vy]))
      return seen
    }
    const whole = flown(0)
    for (const cut of [1, 19]) expect(flown(cut)).toEqual(whole)
  })

  it('쫓는 동안에는 주인공이 아무리 멀어져도 없애지 않는다. 방향을 박은 뒤에 없앤다', () => {
    const { run, chasing } = called(0)
    const count = () => run.foes.filter((f) => f.kind === 'bat').length
    walk(run, 1)
    run.hero.x -= CALLS[0]! * 2
    walk(run, 1)
    expect([chasing(), count()]).toEqual([true, 20])
    walk(run, FLOCK.last)
    expect([chasing(), count()]).toEqual([false, 0])
  })

  it('주인공이 쓰러져도 돌아서지 않는다: 쫓던 떼는 마저 쫓아와 박고, 박힌 떼는 곧장 지나간다', () => {
    for (const before of [1, 4.6]) {
      const { run, leaves, chasing } = called(1)
      walk(run, before)
      expect(chasing()).toBe(before === 1)
      run.hero.hp = 0
      walk(run, DT)
      const speeds = leaves.map((f) => [f.vx, f.vy])
      let was = middle(leaves)
      // 다시 일어나면 적이 모두 지워진다. 겹친 잎끼리는 서로 벌어지지만 떼의 가운데는 제 빠르기로 간다
      walk(run, 3.3, STILL, () => {
        expect(run.down).toBeGreaterThan(0)
        const [now, v] = [middle(leaves), middle(leaves.map((f) => ({ x: f.vx, y: f.vy })))]
        expect((now.x - was.x) / DT).toBeCloseTo(v.x, 6)
        expect((now.y - was.y) / DT).toBeCloseTo(v.y, 6)
        was = now
      })
      expect(chasing()).toBe(false)
      if (before > 1) expect(leaves.map((f) => [f.vx, f.vy])).toEqual(speeds)
    }
    // 끈 판의 잎은 전과 같이 생긴 자리로 되돌아간다
    const { run, leaves } = called(1, CALLS[0], glade({}))
    walk(run, 2)
    const was = leaves.map((f) => ({ x: f.x, y: f.y, vx: f.vx, vy: f.vy }))
    run.hero.hp = 0
    walk(run, 1)
    expect(run.down).toBeGreaterThan(0)
    leaves.forEach((f, i) => expect((f.x - was[i]!.x) * was[i]!.vx + (f.y - was[i]!.y) * was[i]!.vy).toBeLessThan(0))
  })

  it('땅의 적 위로 난다: 땅의 적을 밀지도, 땅의 적에 밀려 휘지도 않는다', () => {
    // 돌로 굳은 적은 제 발로 움직이지 않는다. 떼가 오는 길에 줄지어, 떼보다 먼저나 나중에 세운다
    const flown = (before: number, after: number) => {
      const run = glade()
      const row = (n: number) => Array.from({ length: n }, (_, i) => foe(run, 'grunt', 60, (i - 6) * 11, { stone: 99 }))
      const stones = row(before)
      Object.assign(run, { rand: seeded(5) })
      const { leaves } = called(0, CALLS[0], run)
      stones.push(...row(after))
      const stood = stones.map((f) => [f.x, f.y])
      walk(run, 8)
      expect(stones.map((f) => [f.x, f.y])).toEqual(stood)
      return leaves.map((f) => [f.x, f.y])
    }
    const alone = flown(0, 0)
    expect(flown(13, 0)).toEqual(alone)
    expect(flown(0, 13)).toEqual(alone)
  })

  it('겹친 잎 둘은 서로 밀어 바로 떨어지고, 잎과 땅의 적은 겹쳐 있어도 서로 밀지 않는다. 끈 판에서는 민다', () => {
    /** a 와, 그 자리에 겹쳐 세운 b 가 한 걸음 뒤에 선 자리. 한 걸음만 본다: 저마다 빠르기와 쪽이 달라, 밀지 않아도 조금 지나면 저절로 벌어진다 */
    const pair = (a: FoeKind, b: FoeKind, rules: Rules = { blows: true }, only?: 0 | 1) => {
      const { run, leaves } = called(0, CALLS[0], glade(rules))
      const two = [a, b].map((kind, i) => Object.assign(kind === 'bat' ? leaves[i]! : foe(run, kind, 0), { x: run.hero.x + 60, y: run.hero.y + i }))
      run.foes = only === undefined ? two : [two[only]!]
      Object.assign(run, { rand: () => 0.5 })
      walk(run, DT)
      return two.map((f) => [f.x, f.y] as const)
    }
    const apart = ([a, b]: (readonly [number, number])[]) => Math.hypot(a![0] - b![0], a![1] - b![1])
    expect(apart(pair('bat', 'bat'))).toBeGreaterThan(FOES.bat.r * 2 * 0.9)
    for (const kind of ['grunt', 'runner', 'brute', 'shooter', 'elite'] as const) {
      // 저마다 혼자 있을 때와 똑같이 움직인다
      expect(pair('bat', kind), kind).toEqual([pair('bat', kind, undefined, 0)[0], pair('bat', kind, undefined, 1)[1]])
      expect(apart(pair('bat', kind, {})), kind).toBeGreaterThan((FOES.bat.r + FOES[kind].r) * 0.9)
    }
  })

  it('벤 잎은 구슬과 신앙을 주고 쓰러졌다고 알리지만, 쓰러뜨린 적에는 들지 않는다. 끈 판에서는 든다', () => {
    const faiths: number[] = []
    for (const [rules, n] of [[{ blows: true }, 0], [{}, 5]] as const) {
      const { run, leaves } = called(0, CALLS[0], glade(rules))
      const kill = (f: Foe) => run.hurtFoe(f, 1e16, '#fff', false)
      const cut = leaves.slice(0, 5)
      const faith = run.lifeFaith
      run.events.length = 0
      cut.forEach(kill)
      expect([run.kills, run.lifeKills]).toEqual([n, n])
      expect(run.gems.map((g) => g.v)).toEqual(cut.map(() => FOES.bat.xp))
      faiths.push(run.lifeFaith - faith)
      // 화면은 이 사건을 듣고 흩어지게 그리고 소리를 낸다. 없으면 벤 잎이 한가운데서 그냥 사라진다
      expect(only(run.events, 'kill').map((e) => [e.id, e.x, e.y])).toEqual(cut.map((f) => [f.id, f.x, f.y]))
      kill(foe(run, 'grunt', 60))
      expect([run.kills, run.lifeKills, run.gems.length]).toEqual([n + 1, n + 1, 6])
    }
    expect(faiths[0]).toBeGreaterThan(0)
    expect(faiths[0]).toBe(faiths[1])
  })

  it('방향이 박힌 것을 보고 0.35초 뒤에 옆으로 비켜도 거의 맞지 않는다', () => {
    // 쪽마다 다르게 흩어진 떼로 잰다
    const lost = (i: number, spawn: number, side: number) => {
      const a = (i * Math.PI) / 12
      const { run, chasing } = called(a, spawn, glade({ blows: true }, i + 1))
      let since = -1
      const out = turn(a + Math.PI / 2)
      walk(run, 9, (t) => {
        if (since < 0 && !chasing()) since = t
        return since >= 0 && t >= since + 0.35 ? { x: out.x * side, y: out.y * side } : STILL
      })
      return run.hero.max - run.hero.hp
    }
    for (const spawn of CALLS) {
      let [stood, stepped] = [0, 0]
      for (let i = 0; i < 24; i++) {
        stood += lost(i, spawn, 0)
        stepped += (lost(i, spawn, 1) + lost(i, spawn, -1)) / 2
      }
      expect(stepped, `${spawn}`).toBeLessThan(stood / 3)
    }
  })
})

describe('쇠장갑은 새 공격도 모두 받는다', () => {
  it('치는 쪽으로 마주 걸으면 막고, 서 있거나 등지면 맞거나 빠져나온다', () => {
    for (const [kind, at, more] of [...STRIKERS.map(([kind, at]) => [kind, at, { cd: 0.4 }] as const), ['bat', 40, { vx: -64, vy: 0, cd: 9 }], ['runner', 45, {}]] as const) {
      const meet = (way: Way) => {
        const run = arena(undefined, 'gloves')
        // 내달리는 것은 웅크리는 동안 걸어 지나치지 않게 그만큼 더 멀리 세운다
        foe(run, kind, kind === 'runner' && way.x ? at + PACE * 0.45 : at, 0, more)
        const seen = walk(run, 1.8, way)
        return { caught: only(seen, 'thorCatch').length, hurt: only(seen, 'hurt').length }
      }
      const into = meet({ x: 1, y: 0 })
      expect(into.caught, kind).toBeGreaterThan(0)
      expect(into.hurt, kind).toBe(0)
      const stood = meet(STILL)
      expect(stood.caught, `${kind} 서 있기`).toBe(0)
      expect(stood.hurt, `${kind} 서 있기`).toBeGreaterThan(0)
    }
  })

  it('손가락을 한쪽에 둔 채 걸어 들어가도 받는다: 쪽이 8도 어긋나 큰 것이 옆으로 비켜나도 그렇다', () => {
    for (const kind of ['grunt', 'brute', 'elite'] as const)
      for (const err of [0, 2, -5, 8])
        // 막 걷기 시작한 걸음으로는 받지 못하므로, 바로 앞의 작은 것은 뺀다
        for (const at of kind === 'grunt' ? [30, 45, 60] : [20, 30, 45, 60]) {
          const run = arena(undefined, 'gloves')
          foe(run, kind, at)
          const seen: RunEvent[] = []
          for (let i = 0; i < 120 && !only(seen, 'thorCatch').length; i++) seen.push(...walk(run, DT, turn((err * Math.PI) / 180)))
          expect([only(seen, 'thorCatch').length, only(seen, 'hurt').length], `${kind} ${err}도 ${at}`).toEqual([1, 0])
        }
  })

  it('몸으로 받아 내면 벼르던 것이 끊기고 땅의 자리도 사라진다. 친 것처럼 쉰다', () => {
    for (const [kind, at] of STRIKERS) {
      const run = arena(undefined, 'gloves')
      const f = foe(run, kind, at + 10)
      const way = { x: 1, y: 0 }
      let wound = false
      for (let i = 0; i < 120 && !only(walk(run, DT, way), 'thorCatch').length; i++) wound ||= !!f.blow
      expect(wound, kind).toBe(true)
      expect(f.blow, kind).toBeUndefined()
      expect(run.teles, kind).toHaveLength(0)
      expect(f.cd, kind).toBeCloseTo(BLOW[kind === 'grunt' ? 'small' : 'big'].rest, 1)
      // 그 뒤로 쉬는 동안에는 더 받을 것도 맞을 것도 없다
      const rest = walk(run, 0.8, way)
      expect([only(rest, 'thorCatch').length, only(rest, 'hurt').length], kind).toEqual([0, 0])
    }
  })

  it('몸이 닿기 전에 내리치는 것도 손이 닿는 데면 받는다', () => {
    for (const [kind, at] of STRIKERS.slice(1)) {
      const run = arena(undefined, 'gloves')
      const f = foe(run, kind, at, 0, { speed: 0 })
      wound(run, f)
      // 물러났다가 다시 마주 걸어, 칠 때 막 앞에 와 있다
      const seen = walk(run, BLOW.big.wind + DT, (t) => ({ x: t < 0.35 ? -1 : 1, y: 0 }))
      expect(f.x - run.hero.x, kind).toBeGreaterThan(f.r + HERO_R)
      expect([only(seen, 'blow').length, only(seen, 'thorCatch').length, only(seen, 'hurt').length], kind).toEqual([1, 1, 0])
    }
  })

  it('땅의 자리 밖으로 돌아가 섰어도, 내리치는 놈에게 마주 걷고 있으면 받는다', () => {
    for (const [kind, at] of STRIKERS.slice(1)) {
      const run = arena(undefined, 'gloves')
      const f = foe(run, kind, at, 0, { speed: 0 })
      wound(run, f)
      const { x, y, r } = run.teles[0]!
      walk(run, BLOW.big.wind - 0.35)
      // 옆구리 쪽에서 걸어 들어온다. 칠 때 몸은 아직 닿지 않았다
      Object.assign(run.hero, { x: f.x, y: f.y + f.r + HERO_R + 5 + PACE * 0.35 })
      const seen = walk(run, 0.35 + DT, { x: 0, y: -1 })
      expect(Math.hypot(run.hero.x - x, run.hero.y - y), `${kind} 자리 밖`).toBeGreaterThan(r)
      expect(run.hero.y - f.y, `${kind} 안 닿음`).toBeGreaterThan(f.r + HERO_R)
      expect([only(seen, 'blow').length, only(seen, 'thorCatch').length, only(seen, 'hurt').length], kind).toEqual([1, 1, 0])
    }
  })
})

it('봇도 쇠장갑을 고르면 벼르는 것에게 마주 걸어간다. 내리칠 자리 안에 있으면 그것을 치는 놈이 먼저다', () => {
  for (const [kind, at] of STRIKERS)
    for (const { x, y } of AROUND) {
      const run = arena(undefined, 'gloves')
      const f = foe(run, kind, x * at, y * at)
      wound(run, f)
      const go = botMove(run)
      expect(go.x * x + go.y * y, `${kind} ${x.toFixed(1)}, ${y.toFixed(1)}`).toBeGreaterThan(0.9)
      if (kind === 'grunt') continue
      // 반대쪽에서 작은 것이 더 가까이서 벼른다
      const near = foe(run, 'grunt', -x * 14, -y * 14)
      wound(run, near)
      const still = botMove(run)
      expect(still.x * x + still.y * y, `${kind} 먼저`).toBeGreaterThan(0.9)
    }
})

describe('쇠장갑과 돌진', () => {
  it('어디서 웅크렸든 그쪽으로 마주 걸으면 받아 내고, 돌진 하나를 두 번 받지 않는다', () => {
    // 사람은 0.2초쯤마다 쪽을 고친다. 막 걷기 시작한 걸음으로는 받지 못하므로 코앞(12)은 뺀다
    for (const every of [DT, 0.1, 0.2, 0.3])
      for (let at = 16; at <= 60; at += 4) {
        const run = arena(undefined, 'gloves')
        const f = foe(run, 'runner', at)
        let way: Way = STILL
        let next = 0
        const seen = walk(run, 9, (t) => {
          if (t < next) return way
          next += every
          const d = Math.hypot(f.x - run.hero.x, f.y - run.hero.y) || 1
          return (way = { x: (f.x - run.hero.x) / d, y: (f.y - run.hero.y) / d })
        })
        const name = `${at}, ${every.toFixed(2)}초마다`
        expect(only(seen, 'hurt'), name).toHaveLength(0)
        expect(only(seen, 'thorCatch').length, name).toBeGreaterThan(0)
        expect(only(seen, 'thorCatch').length, name).toBeLessThanOrEqual(only(seen, 'dash').length)
      }
  })

  it('큰 것의 치기를 받아 내며 부른 벼락은 치는 소리보다 먼저 알린다', () => {
    const run = arena(undefined, 'gloves')
    const f = foe(run, 'brute', 20, 0, { speed: 0 })
    wound(run, f)
    const beats: string[][] = []
    walk(run, 1, (t) => ({ x: t < 0.35 ? -1 : 1, y: 0 }), (_, now) => void beats.push(now.map((e) => e.type)))
    const beat = beats.find((b) => b.includes('blow'))!
    expect(beat).toContain('thorCall')
    expect(beat.indexOf('thorCall')).toBeLessThan(beat.indexOf('blow'))
  })
})

describe('덧베기는 앞의 베기에 맞고 산 적을 놓치지 않는다 (Rules.sure)', () => {
  it('닿는 데의 끝에서 맞아 밀려난 적도 한 번 더 맞는다', () => {
    const cuts = (rules: Rules, gap: number) => {
      const run = arena(rules)
      foe(run, 'grunt', gap + 5, 0, { speed: 0, cd: 1e9 })
      run.syn.galeMight = true
      Object.assign(run, { atk: 0 })
      const seen = walk(run, 0.2)
      return [only(seen, 'swing').length, only(seen, 'hit').filter((e) => e.src === 'slash').length]
    }
    for (let gap = 8; gap < 40; gap += 2) expect(cuts({ sure: true }, gap), `${gap}`).toEqual([2, 2])
    // 끈 판은 그대로다: 26까지만 닿고, 끝에서 밀려나면 놓친다
    expect(cuts({}, 24)).toEqual([2, 1])
    expect(HERO_R).toBe(5)
  })
})

describe('데모', { timeout: 120_000 }, () => {
  it('유물을 고르는 창이 떴다 닫히거나 책에 유물이 새겨지고 나면, 벼르던 것은 처음부터 다시 벼른다. 내달리던 것과 남의 땅의 자리는 이어진다', () => {
    for (const how of ['창', '새김']) {
      const night = new Night(seeded(1))
      const { run } = night
      const [x, y] = run.map.route.find(([x, y]) => x > regionX0(6) + 300 && !run.safeAt(x, y) && [-40, 0, 40].every((a) => [-40, 0, 40].every((b) => !run.blocked(x + a, y + b))))!
      Object.assign(run.hero, { x, y })
      Object.assign(run, { foes: [], spawn() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
      const [big, small] = [foe(run, 'brute', 20), foe(run, 'grunt', -20)]
      while (!big.blow || big.blow.t > 0.1) night.step(DT, STILL)
      small.cd = 0
      const away = foe(run, 'runner', 0, 40, { dashT: 0.4, vx: 0, vy: 1, cd: 9 })
      const other = { x: x + 300, y, r: 9, t: 5, total: 5, dmg: 1, by: 0 }
      run.teles.push(other)
      night.step(DT, STILL)
      expect(small.blow, how).toBeDefined()
      if (how === '창') {
        run.pickQueue.push('elite')
        for (let i = 0; i < 120 && !night.asking; i++) night.step(DT, STILL)
      } else Object.assign(night, { carving: 0 })
      expect(night.still, how).toBe(true)
      expect(big.blow!.t, `${how} 동안에는 얼어 있다`).toBeLessThan(0.1)
      const left = away.dashT
      expect(left, how).toBeGreaterThan(0)
      if (how === '창') night.pick(night.botPick())
      else while (night.carves) night.step(DT, STILL)
      expect([big.blow, small.blow, run.teles, away.dashT], how).toEqual([undefined, undefined, [other], left])
    }
  })

  it('첫 무리를 뛰어오게 하는 셈은 웅크리거나 내달리는 것과 벼르는 것을 끌지 않는다. 가로막혀 있어도 그렇다', () => {
    /** 가운데에 기둥 하나가 선 들 */
    const post = { ...field, walk: field.walk.map((v, i) => (Math.abs((i % map.cols) - Math.floor(420 / CELL)) < 2 && Math.abs(Math.floor(i / map.cols) - Math.floor(180 / CELL)) < 2 ? 0 : v)) }
    /** 끌려간 거리: 규칙만 돌린 자리와의 차이 */
    const dragged = (kind: FoeKind, dx: number, on: typeof field, state: Partial<Foe>) => {
      const run = arena({ blows: true }, undefined, on)
      const f = foe(run, kind, dx, 0, state)
      if (kind === 'grunt') {
        f.x = run.hero.x + 14
        wound(run, f)
        f.x = run.hero.x + dx
      }
      const rush = new Rush()
      let sum = 0
      for (let i = 0; i < 20; i++) {
        walk(run, DT)
        const { x, y } = f
        rush.step(run, [f], DT, () => ({ x: 0, y: 0 }), () => true)
        sum += Math.hypot(f.x - x, f.y - y)
      }
      return sum
    }
    for (const [name, on] of [['트인 들', field], ['가로막힌 들', post]] as const) {
      expect(dragged('runner', 110, on, { wind: 0.45 }), `${name} 웅크린 것`).toBe(0)
      expect(dragged('runner', 110, on, { dashT: 0.45, vx: -1, vy: 0 }), `${name} 내달리는 것`).toBe(0)
      expect(dragged('grunt', 110, on, {}), `${name} 벼르는 것`).toBe(0)
      expect(dragged('runner', 110, on, { cd: 9 }), `${name} 그냥 오는 것은 끈다`).toBeGreaterThan(10)
    }
    // 가로막혀 돌아오던 것이 웅크렸다 내달려도, 다음 걸음에 떠났던 자리로 튕겨 돌아가지 않는다
    const run = arena({ blows: true }, undefined, post)
    const f = foe(run, 'runner', 110, 30, { cd: 0.2 })
    const rush = new Rush()
    const seen = { dashed: 0, leap: 0 }
    for (let i = 0; i < 90; i++) {
      const { x, y } = f
      walk(run, DT)
      rush.step(run, [f], DT, () => ({ x: 0, y: 0 }), () => true)
      if (f.dashT > 0) seen.dashed++
      seen.leap = Math.max(seen.leap, Math.hypot(f.x - x, f.y - y))
    }
    expect(seen.dashed).toBeGreaterThan(20)
    expect(seen.leap).toBeLessThan(3)
  })

  it('첫 무리를 뛰어오게 하는 셈은 주인공이 걸어 들어가 민 것을 제자리로 되돌리지 않는다: 나무 모서리를 사이에 두고 맞닿아도 몸이 겹치지 않는다', () => {
    for (const kind of ['grunt', 'brute'] as const) {
      const run = arena()
      const { hero: h } = run
      const f = foe(run, kind, 14, 0, { cd: 1e9 })
      // 둘의 한가운데가 늘 막혀 있다
      run.blocked = (x, y) => Math.hypot(x - (h.x + f.x) / 2, y - (h.y + f.y) / 2) < 2
      const rush = new Rush()
      let deep = 0
      for (let i = 0; i < 40; i++) {
        walk(run, DT, { x: 1, y: 0 })
        rush.step(run, [f], DT, () => ({ x: 0, y: 0 }), () => true)
        deep = Math.max(deep, f.r + HERO_R - Math.hypot(f.x - h.x, f.y - h.y))
      }
      expect(h.x, kind).toBeGreaterThan(360 + 40)
      expect(deep, kind).toBeLessThan(3)
    }
  })

  it('화살표는 유물을 삼킨 정예 가운데 지금 선 데가 가까운 것을 가리킨다: 쫓고 밀리다 자리를 바꿔 선 둘 사이에서도 오락가락하지 않는다', () => {
    const { run, guide } = new Night(seeded(5))
    const [a, b] = run.map.packs.filter((p) => p.region === 6 && p.relic)
    run.foes.length = 0
    Object.assign(guide, { relics: [a, b] })
    // 저마다 상대의 자리 곁에 서 있다
    const stand = (pack: Pack, at: Pack) => foe(run, 'elite', at.x + 20 - run.hero.x, at.y - run.hero.y, { pack: pack.id, relic: true })
    const [there, here] = [stand(a!, b!), stand(b!, a!)]
    for (const [k, f] of [[0.1, here], [0.4, here], [0.65, there], [0.9, there]] as const) {
      Object.assign(run.hero, { x: a!.x + (b!.x - a!.x) * k, y: a!.y + (b!.y - a!.y) * k })
      expect(guide.goal(run), `${k}`).toMatchObject({ aim: 'elite', x: f.x, y: f.y })
    }
  })

  it('큰 것은 막는 선 너머를 겨누지 않는다: 수호자의 터 앞에서 선에 붙어 걸으면, 선을 따라 미끄러져 갈 데를 겨눈다', () => {
    const night = new Night(seeded(5))
    const { run, lair } = night
    const h = run.hero
    Object.assign(run, { spawn() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
    for (const p of run.map.packs) (run as unknown as { woke: Set<number> }).woke.add(p.id)
    const far = (x: number, y: number) => Math.hypot(x - lair.x, y - lair.y)
    // 선의 바로 바깥 가운데, 둘레가 트인 데
    const spots = Array.from({ length: 210 }, (_, i) => turn(i * 0.03))
      .map((a) => ({ x: lair.x + a.x * (LAIR_STOP + 1), y: lair.y + a.y * (LAIR_STOP + 1) }))
      .filter((s) => AROUND.every((a) => [12, 24].every((d) => !run.blocked(s.x + a.x * d, s.y + a.y * d))))
    expect(spots.length).toBeGreaterThan(20)
    let into = 0
    for (const spot of spots)
      for (let k = 0; k < 48; k++) {
        // 스물네 쪽으로 걷고, 큰 것은 그 앞의 왼쪽이나 오른쪽에 있다
        const a = (Math.floor(k / 2) * Math.PI) / 12
        const [way, near] = [turn(a), turn(a + (k % 2 ? 1.2 : -1.2))]
        run.foes.length = 0
        run.teles.length = 0
        Object.assign(h, spot, { hp: 1e6, max: 1e6 })
        const f = foe(run, 'brute', near.x * 20, near.y * 20)
        night.step(DT, way)
        const aim = f.blow!
        const say = `${spot.x.toFixed(0)}, ${spot.y.toFixed(0)} 에서 ${way.x.toFixed(1)}, ${way.y.toFixed(1)}`
        expect(far(aim.x, aim.y), say).toBeGreaterThanOrEqual(LAIR_STOP)
        if (far(spot.x + way.x * 10, spot.y + way.y * 10) >= LAIR_STOP) continue
        // 선 쪽으로 걸었다: 칠 때는 겨눈 자리에 가 있다
        const from = { x: f.x, y: f.y }
        // 비켜 준 몸에 가려지지 않게 치운다
        f.x -= 400
        for (let i = 1; i < BLOW.big.wind / DT; i++) night.step(DT, way)
        // 팔이 닿지 않는 데까지 갔으면 못 미친다
        if (Math.hypot(h.x - from.x, h.y - from.y) > BLOW.big.reach) continue
        into++
        expect(Math.hypot(h.x - aim.x, h.y - aim.y), say).toBeLessThan(8)
      }
    expect(into).toBeGreaterThan(300)
  })

  it('터가 열리면 막는 선이 동쪽 끝으로 옮겨 간다: 막혀 있던 터 안에서는 걸어 닿을 데를 겨누고, 동쪽 선 너머는 겨누지 않는다', () => {
    const night = new Night(seeded(5))
    const { run, lair } = night
    const h = run.hero
    // 현자는 깨우지 않는다: 큰 것이 겨누는 데만 본다
    Object.assign(run, { spawn() {}, wakeBoss() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
    for (const p of run.map.packs) (run as unknown as { woke: Set<number> }).woke.add(p.id)
    night.guide.open = true
    /** 거기서 그쪽으로 걷기 시작한 주인공을, 그 앞의 왼쪽이나 오른쪽에 있는 큰 것이 겨눈다 */
    const aimed = (x: number, y: number, k: number) => {
      const a = (Math.floor(k / 2) * Math.PI) / 12
      const [way, near] = [turn(a), turn(a + (k % 2 ? 0.5 : -0.5))]
      Object.assign(run, { foes: [], teles: [] })
      Object.assign(h, { x, y, hp: 1e6, max: 1e6 })
      const f = foe(run, 'brute', near.x * 24, near.y * 24)
      night.step(DT, way)
      return { f, way, aim: f.blow!, say: `${(x - lair.x).toFixed(0)}, ${(y - lair.y).toFixed(0)} 에서 ${way.x.toFixed(1)}, ${way.y.toFixed(1)}` }
    }
    let along = 0
    for (let k = 0; k < 48; k++) {
      // 트인 한가운데
      for (const c of AROUND) {
        const { f, way, aim, say } = aimed(lair.x + c.x * 40, lair.y + c.y * 40, k)
        const from = { x: f.x, y: f.y }
        f.x -= 400
        for (let i = 1; i < BLOW.big.wind / DT; i++) night.step(DT, way)
        expect(Math.hypot(h.x - from.x, h.y - from.y), say).toBeLessThan(BLOW.big.reach)
        expect(Math.hypot(h.x - aim.x, h.y - aim.y), say).toBeLessThan(8)
      }
      // 동쪽 선 바로 앞
      for (let y = lair.y - 180; y < lair.y + 180; y += 6) {
        const x = lair.x + LAIR_EAST - 1
        if (AROUND.some((a) => [12, 24].some((d) => run.blocked(x + a.x * d, y + a.y * d)))) continue
        const { way, aim, say } = aimed(x, y, k)
        expect(aim.x - lair.x, say).toBeLessThanOrEqual(LAIR_EAST)
        if (way.x > 0.1 && Math.abs(aim.y - y) > 10) along++
      }
    }
    expect(along).toBeGreaterThan(40)
  })

  it('막는 선 앞에서 큰 것 둘과 싸워도 선 너머를 겨누지 않는다: 한 놈에게 맞아 밀린 걸음에 다른 놈이 벼른다', () => {
    const night = new Night(seeded(5))
    const { run, lair } = night
    const h = run.hero
    Object.assign(run, { spawn() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
    for (const p of run.map.packs) (run as unknown as { woke: Set<number> }).woke.add(p.id)
    let pushed = 0
    for (let i = 0; i < 210; i++)
      for (const walks of [false, true]) {
        const out = turn(i * 0.03)
        const spot = { x: lair.x + out.x * (LAIR_STOP + 1), y: lair.y + out.y * (LAIR_STOP + 1) }
        if (AROUND.some((a) => [12, 24].some((d) => run.blocked(spot.x + a.x * d, spot.y + a.y * d)))) continue
        Object.assign(run, { foes: [], teles: [] })
        Object.assign(h, spot, { hp: 1e6, max: 1e6 })
        for (const k of [-0.45, 0.45]) foe(run, 'brute', 20 * turn(i * 0.03 + k).x, 20 * turn(i * 0.03 + k).y)
        const seen = new Set<unknown>()
        for (let n = 0; n < 120; n++) {
          const hit = night.step(DT, walks ? { x: -out.x, y: -out.y } : STILL).some((e) => e.type === 'hurt')
          for (const f of run.foes) {
            if (!f.blow || seen.has(f.blow)) continue
            seen.add(f.blow)
            if (hit) pushed++
            expect(night['outside'](f.blow.x, f.blow.y), `${i} ${walks} ${n}`).toBe(false)
            // 서 있으면 그 걸음이 끝나고 선 데다: 앞서 맞은 자리로 되돌리지 않는다
            if (!walks) expect(Math.hypot(f.blow.x - h.x, f.blow.y - h.y), `${i} ${n}`).toBeLessThan(0.01)
          }
        }
      }
    expect(pushed).toBeGreaterThan(30)
  })

  it('한 걸음에 돌진과 내리치기에 잇달아 맞아 선 너머로 밀리면, 그 걸음에 벼르는 놈은 처음 선 데를 겨눈다', () => {
    const run = arena()
    const h = run.hero
    const first = foe(run, 'brute', -20)
    while (!first.blow || first.blow.t > DT) walk(run, DT, STILL)
    const { x, y } = h
    run.blows!.barred = (u) => u > x + 1
    const second = foe(run, 'brute', 0, 20)
    // 왼쪽으로 한 번, 오른쪽으로 더 멀리 한 번 밀린다
    foe(run, 'runner', 6, 0, { dashT: 0.2, cd: 1e9 })
    expect(only(walk(run, DT, STILL), 'hurt').length).toBe(2)
    expect(h.x).toBeGreaterThan(x + 1)
    expect(Math.hypot(second.blow!.x - x, second.blow!.y - y)).toBeLessThan(0.01)
  })

  it('숲의 서쪽 끝에서도 막는 선 너머를 겨누지 않는다: 성소의 테 밖에서도, 테가 지키지 않는 첫 무리와의 싸움에서도', () => {
    const night = new Night(seeded(5))
    const { run } = night
    const h = run.hero
    Object.assign(run, { spawn() {}, atk: 1e9, pw: {}, wanderT: 1e9, swarmT: 1e9 })
    for (const p of run.map.packs) (run as unknown as { woke: Set<number> }).woke.add(p.id)
    const aimed = [0, 0]
    for (const first of [false, true])
      for (let y = 8; y < 960; y += 8)
        for (const dx of [31, 45, 60])
          for (const way of [turn(Math.PI), turn(2.6), turn(-2.6)])
            for (const side of [1, -1]) {
              const x = regionX0(6) + dx
              Object.assign(run, { first, foes: [], teles: [] })
              if (run.blocked(x, y) || run.blocked(x + 4, y + side * 18) || (!first && run.safeAt(x, y))) continue
              Object.assign(h, { x, y, hp: 1e6, max: 1e6 })
              const f = foe(run, 'brute', 4, side * 18)
              night.step(DT, way)
              if (!f.blow) continue
              expect(night['outside'](f.blow.x, f.blow.y), `${first} ${dx}, ${y} ${way.y.toFixed(1)} ${side}`).toBe(false)
              aimed[+first]!++
            }
    expect(Math.min(...aimed)).toBeGreaterThan(5)
  })

  it('막는 선을 따라 미끄러질 데가 벽이면 거기 선다: 벽 속을 겨누지 않는다', () => {
    const run = arena()
    const { x, y } = run.hero
    run.blows!.barred = (u) => u > x + 2
    run.blocked = (u, v) => u <= x + 2 && v > y + 2
    const f = foe(run, 'brute', -14, -14)
    walk(run, DT, { x: 1, y: 1 })
    expect([run.blocked(f.blow!.x, f.blow!.y), run.blows!.barred(f.blow!.x, f.blow!.y)]).toEqual([false, false])
  })

  it('봇은 한자리에서 오래 맴돌면 길 위 다음 자리로 옮겨지지만, 그때도 수호자의 터 앞에서 막는 선은 넘지 않는다', () => {
    const night = new Night(seeded(5))
    const { run, lair } = night
    const far = (x: number, y: number) => Math.hypot(x - lair.x, y - lair.y)
    run.foes.length = 0
    const { route } = run.map
    const i = route.findIndex(([x, y]) => x > regionX0(6) + 300 && far(x, y) < LAIR_STOP) - 1
    expect(far(...route[i]!)).toBeGreaterThanOrEqual(LAIR_STOP)
    for (const [from, stays] of [[i, true], [i - 12, false]] as const) {
      const [x, y] = route[from]!
      Object.assign(run.hero, { x, y })
      run.life++
      night.botMove()
      run.t += 41
      night.botMove()
      expect([run.hero.x === x && run.hero.y === y, far(run.hero.x, run.hero.y) >= LAIR_STOP], `${from}`).toEqual([stays, true])
    }
  })

  it('봇이 노는 동안 체력은 맞은 때에만 줄고, 한꺼번에 벼르는 것은 셋을 넘지 않는다', () => {
    let blows = 0
    for (const seed of [1, 2, 3]) {
      const night = new Night(seeded(seed))
      const { run } = night
      run.spawnRadius = viewOf(390, 844).spawn
      expect(run.blows).not.toBeNull()
      for (let i = 0; i < 60 * 60 && !night.over; i++) {
        while (night.asking) night.pick(night.botPick())
        const before = run.hero.hp
        const events = night.step(DT, night.botMove())
        const hurt = only(events, 'hurt').reduce((s, e) => s + e.amt, 0)
        if (run.boss) break
        expect(before - run.hero.hp, `${seed} ${i}`).toBeLessThan(hurt + 1e-6)
        expect(run.foes.filter((f) => f.blow).length).toBeLessThan(4)
        blows += only(events, 'blow').length
      }
    }
    expect(blows).toBeGreaterThan(5)
  })
})
