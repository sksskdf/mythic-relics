import { describe, expect, it } from 'vitest'

import { Governor } from '../src/look3d/quality'

/** 끊김에 속아 내리면 적어도 5초는 흐린 채 논다. 거꾸로 느린 기기에서 내리지 않으면 내내 버벅인다 */

/** 한 장에 걸린 시간 (ms). 지금 크기와 지난 시간(초)을 받는다 */
type Frame = (scale: number, t: number) => number
/** secs 초 동안 그리며, 크기가 바뀐 때(초)와 바뀐 크기를 적는다 */
function play(g: Governor, secs: number, frame: Frame) {
  const log: { t: number; scale: number }[] = []
  for (let t = 0; t < secs * 1000; ) {
    const { scale } = g
    const ms = frame(scale, t / 1000)
    t += ms
    const changed = g.feed(ms)
    // 화면은 바뀌었다고 할 때마다 그림판을 새로 만든다. 장마다 보는 것이라 expect 로는 너무 느리다
    if (changed !== (g.scale !== scale)) throw new Error(`${(t / 1000).toFixed(1)}초: 바뀌었다는 말과 크기가 어긋난다`)
    if (changed) log.push({ t: t / 1000, scale: g.scale })
  }
  return log
}
type Log = ReturnType<typeof play>
const scales = (log: Log) => log.map((l) => l.scale)
/** 가장 오래 그린 크기 (since 초부터). 잠깐 올려 보는 것은 잡히지 않는다 */
function home(log: Log, secs: number, since = 0) {
  const spent: Record<number, number> = {}
  const steps = [{ t: 0, scale: 1 }, ...log]
  steps.forEach(({ t, scale }, i) => (spent[scale] = (spent[scale] ?? 0) + Math.max(0, (steps[i + 1]?.t ?? secs) - Math.max(t, since))))
  return Number(Object.entries(spent).sort((a, b) => b[1] - a[1])[0]![0])
}
/** 올려 본 때마다, 올린 때(초)와 도로 내릴 때까지 걸린 시간(초). 헛되이 내린 것을 되돌린 것은 올려 본 것이 아니다 */
const tries = (log: Log) =>
  log.flatMap(({ t, scale }, i) => {
    const last = log[i - 1]
    const undone = last && t - last.t < 1 && scale === (log[i - 2]?.scale ?? 1)
    return scale > (last?.scale ?? 1) && !undone ? [{ t, secs: (log[i + 1]?.t ?? t) - t }] : []
  })

const SMOOTH = 1000 / 60
/** 고르게 그리다가 every 초마다 slow 의 장들이 잇달아 끼는 화면. 첫 끊김은 at 초에 온다 */
function stutter(slow: number[], { hz = 60, every = 1, at = 0.9 } = {}): Frame {
  let queue: number[] = []
  let next = at
  return (_, t) => {
    if (!queue.length && t >= next) {
      queue = [...slow]
      next += every
    }
    return queue.shift() ?? 1000 / hz
  }
}
/** 씨앗이 같으면 같은 차례로 나오는 0~1 */
function random(seed: number) {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
}
/** share 만큼의 장이 아무 데서나 ms 로 늘어지는 화면 */
function scattered(share: number, seed: number, ms = SMOOTH * 2): Frame {
  const next = random(seed)
  return () => (next() < share ? ms : SMOOTH)
}
/** 고르게 그리다가 at 초부터 secs 초 동안만 내리 바쁜 화면. 크기와는 상관이 없다 */
const busy = (at: number, secs: number, ms = 33.4): Frame => (_, t) => (t >= at && t < at + secs ? ms : SMOOTH)
/** 40초쯤마다 평균 mean 초씩 바쁜 때들 */
function spells(next: () => number, secs: number, mean = 2) {
  const list: [number, number][] = []
  for (let t = -40 * Math.log(1 - next()); t < secs; t += -40 * Math.log(1 - next())) list.push([t, (t += -mean * Math.log(1 - next()))])
  return (t: number) => list.some(([from, to]) => t >= from && t < to)
}
/** 한 장에 cost 만큼 걸리는 기기의 화면. 넘친 것이 한 박자만큼 쌓이면 한 장을 놓친다 */
function vsync(cost: Frame, hz = 60): Frame {
  const beat = 1000 / hz
  let debt = 0
  return (scale, t) => {
    debt = Math.max(0, debt + cost(scale, t) - beat)
    const missed = Math.floor(debt / beat)
    debt -= missed * beat
    return beat * (1 + missed)
  }
}
/** 넘칠 때마다 다음 박자까지 기다리는 화면 */
const locked = (cost: Frame, hz = 60): Frame => (scale, t) => Math.max(1, Math.ceil((cost(scale, t) * hz) / 1000)) * (1000 / hz)

describe('끊겨도 그림이 흐려지지 않는다', () => {
  for (const hz of [60, 90, 120])
    it(`${hz}장 화면에서 1초에 한 번씩 끊겨도 1분 내내 그대로다`, () => {
      for (const ms of [70, 120, 240])
        // 끊김이 어느 때에 와도 같아야 한다
        for (let at = 0.7; at < 1.7; at += 0.05) expect(play(new Governor(), 60, stutter([ms], { hz, at })), `${ms}ms, ${at.toFixed(2)}초부터`).toEqual([])
    })
  it('반 초에 한 번씩 끊겨도 그대로다: 작게 그린다고 나아질 일이 아니다', () => {
    for (const ms of [70, 120, 240]) expect(play(new Governor(), 60, stutter([ms], { every: 0.5 })), `${ms}ms`).toEqual([])
  })
  it('끊김 하나가 이웃한 여러 장에 걸쳐도 그대로다', () => {
    const stalls = [[70, 70], [50, 50, 50, 50], [120, 33, 33, 33, 33], Array<number>(9).fill(33.3)]
    for (const slow of stalls) for (let at = 0.7; at < 2.7; at += 0.1) expect(play(new Governor(), 120, stutter(slow, { every: 2, at })), `${slow}`).toEqual([])
  })
  it('내리 바쁜 때가 있어도 그대로다: 켠 직후에는 0.7초, 그 뒤에는 2초 가까이까지', () => {
    for (let at = 1; at < 3; at += 0.1) expect(play(new Governor(), 120, stutter(Array<number>(21).fill(33.4), { every: 5, at })), `${at.toFixed(1)}초부터`).toEqual([])
    for (const secs of [1, 1.2, 1.5, 1.9]) for (let at = 2; at < 4; at += 0.1) expect(play(new Governor(), 60, busy(at, secs)), `${at.toFixed(1)}초부터 ${secs}초`).toEqual([])
  })
  it('더 길게 바빠 한 번 내렸어도, 바쁜 때가 지나가면 되돌린다', () => {
    for (const ms of [22, 33.4]) for (const secs of [2.6, 3, 5]) for (let at = 2; at < 4; at += 0.1) expect(scales(play(new Governor(), 60, busy(at, secs, ms))).at(-1), `${ms}ms, ${at.toFixed(1)}초부터 ${secs}초`).toBe(1)
  })
  it('한참 뒤에 따로 온 바쁜 때는 앞의 것과 이어 세지 않는다: 속더라도 한 번에 바닥까지 내려가지 않는다', () => {
    // 앞서 두 번 헛되었어도 처음처럼 두 칸만 내린다
    const three = [busy(4, 3), busy(20, 3), busy(50, 2.2)]
    expect(Math.min(...scales(play(new Governor(), 60, (s, t) => Math.max(...three.map((f) => f(s, t))))))).toBe(0.7)
  })
  it('바쁜 때가 지나간 지 얼마 안 되어 또 끊겨도, 앞의 것과 합쳐 세지 않는다', () => {
    for (const gap of [15, 20, 30]) expect(play(new Governor(), 60, stutter([...Array<number>(50).fill(33.4), ...Array<number>(gap).fill(SMOOTH), 33.4, 33.4, 33.4, 33.4, 33.4, 33.4], { every: 100, at: 3 })), `${gap}장 뒤`).toEqual([])
  })
  it('열둘에 한 장을 고르게 놓치거나, 아무 데서나 놓치거나, 1초에 한두 번씩 끊기며 10분을 놀아도 그대로다', () => {
    for (const ms of [18.1, 18.3]) expect(play(new Governor(), 600, vsync(() => ms)), `${ms}ms`).toEqual([])
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(play(new Governor(), 600, scattered(0.08, seed)), `놓침, 씨앗 ${seed}`).toEqual([])
      expect(play(new Governor(), 600, scattered(0.03, seed, 150)), `끊김, 씨앗 ${seed}`).toEqual([])
    }
  })
})

describe('속아서 흐려졌어도 넉넉한 기기는 1배로 돌아온다', () => {
  /** 12ms 면 그리는 기기가 from 초부터 secs 초 동안 33ms 로 바빴다가 fade 초에 걸쳐 풀린다 */
  const freed = (from: number, secs: number, fade: number, next: () => number, ms = 12): Frame => (_, t) => {
    const left = t < from ? 0 : t < from + secs ? 1 : Math.max(0, 1 - (t - from - secs) / (fade || 1e-9))
    return (ms + (33 - ms) * left) * (0.9 + 0.2 * next())
  }
  // 넘칠 때마다 기다리는 90장 화면에서는 12ms 가 두 박자씩 먹어 넉넉하지 않다: 10ms 로 본다
  const screens = [...[60, 90, 120].map((hz) => ({ name: `${hz}장`, ms: 12, show: (f: Frame) => vsync(f, hz) })), ...[60, 90, 120].map((hz) => ({ name: `기다리는 ${hz}장`, ms: hz === 90 ? 10 : 12, show: (f: Frame) => locked(f, hz) }))]
  for (const { name, ms, show } of screens)
    it(`${name} 화면: 0.8~4초 바빴다가 천천히 풀려도, 다 풀린 지 20초 안에 돌아온다. 내린 바로 뒤에 다른 앱에 다녀와도 같다`, () => {
      let fooled = 0
      for (const away of [false, true])
        for (const secs of [0.8, 1.6, 2.4, 3.2, 4])
          for (const fade of [0, 0.5, 1, 2])
            for (let seed = 1; seed <= 10; seed++) {
              const next = random(seed * 7919 + secs * 100 + fade * 10)
              const from = 7 * next()
              const frame = show(freed(from, secs, fade, next, ms))
              const g = new Governor()
              let left = away ? 0.75 * next() : Infinity
              let low = 1
              for (let t = 0; t < from + secs + fade + 20; ) {
                const took = frame(g.scale, t) / 1000
                t += took
                g.feed(took * 1000)
                low = Math.min(low, g.scale)
                if (g.scale < 1 && (left -= took) <= 0) {
                  left = Infinity
                  g.rest()
                  t += 2
                  g.rest()
                  g.feed(2000)
                }
              }
              if (low < 1) fooled++
              expect(g.scale, `${secs}초 바쁘고 ${fade}초에 풀림, 씨앗 ${seed}${away ? ', 다녀옴' : ''}`).toBe(1)
            }
      // 400판 가운데 정말 흐려졌던 판. 짧게 바쁜 판은 대개 속지 않는다
      expect(fooled).toBeGreaterThan(250)
    })
  it('다 풀리면 5초쯤 뒤에 한 칸 올려 보고, 되면 기다리지 않고 끝까지 올린다', () => {
    const log = play(new Governor(), 30, busy(4, 2.2))
    expect(scales(log)).toEqual([0.7, 0.85, 1])
    expect(log[1]!.t - log[0]!.t).toBeGreaterThan(5)
    expect(log[1]!.t - log[0]!.t).toBeLessThan(6.5)
    expect(log[2]!.t - log[1]!.t).toBeLessThan(1)
  })
  it('다른 앱이 그래픽을 5~40초 나눠 쓰는 동안에는 작게 그리다가, 놓으면 20초나 나눠 쓴 만큼 가운데 긴 쪽이 지나기 전에 돌아온다', () => {
    for (const secs of [5, 10, 20, 40]) {
      const heavy: Frame = (s, t) => (t >= 8 && t < 8 + secs ? 36 : 12) * (0.15 + 0.85 * s * s)
      const log = play(new Governor(), 120, vsync(heavy))
      expect(home(log, 8 + secs, 8), `${secs}초`).toBeLessThan(0.71)
      expect(log.at(-1)!.scale, `${secs}초`).toBe(1)
      expect(log.at(-1)!.t - 8 - secs, `${secs}초`).toBeLessThan(Math.max(20, secs))
      // 그동안 헛되이 올려 본 것은 한참 뒤의 일에 묻지 않는다: 잠깐 바쁘면 처음처럼 곧 돌아온다
      const later = play(new Governor(), 160, vsync((s, t) => (t >= 140 && t < 142.4 ? 33.4 : heavy(s, t))))
      expect(Math.min(...scales(later.filter((l) => l.t > 140))), `${secs}초`).toBeLessThan(1)
      expect(later.at(-1)!.scale, `${secs}초`).toBe(1)
      expect(later.at(-1)!.t, `${secs}초`).toBeLessThan(142.4 + 10)
    }
  })
  it('다른 앱이 몇 분을 나눠 쓰다 놓아도 200초쯤이면 돌아온다: 여러 번 헛되었어도 끝없이 기다리지 않는다', () => {
    for (const secs of [240, 300, 420])
      for (let seed = 1; seed <= 3; seed++) {
        const next = random(seed * 31)
        const log = play(new Governor(), secs + 230, vsync((s, t) => (t >= 8 && t < 8 + secs ? 36 : 12) * (0.15 + 0.85 * s * s) * (0.95 + 0.1 * next())))
        const back = log.find((l) => l.t > 8 + secs && l.scale === 1)
        expect(back?.t ?? Infinity, `${secs}초, 씨앗 ${seed}`).toBeLessThan(8 + secs + 210)
      }
  })
  it('셈이 느려 작게 그려도 그대로인 기기가 속아서 흐려졌으면, 느린 채로도 올려 보아 돌아온다', () => {
    // 18.2 · 18.4ms 는 넉넉하지도 느리지도 않은 기기다. 올려도 앞보다 느려지지 않은 것만으로 돌아와야 한다
    for (const ms of [18.2, 18.4, 20, 22, 33])
      for (let seed = 1; seed <= 40; seed++) {
        const next = random(seed * 31)
        const log = play(new Governor(), 15, vsync((_, t) => (t < 1.7 ? 55 : ms) * (0.92 + 0.16 * next())))
        expect(Math.min(...scales(log)), `${ms}ms, 씨앗 ${seed}`).toBeLessThan(1)
        expect(scales(log.filter((l) => l.t > 5)), `${ms}ms, 씨앗 ${seed}`).toContain(1)
      }
  })
  it('켤 때의 느림이 몇 초에 걸쳐 풀려 바닥까지 내려갔어도, 셈이 느린 기기는 거기서부터 올려 보아 돌아온다', () => {
    const log = play(new Governor(), 60, (_, t) => (t < 1.7 ? 100 : t < 2.5 ? 60 : 24))
    expect(scales(log).slice(0, 2)).toEqual([0.7, 0.45])
    expect(home(log, 60, 15)).toBe(1)
  })
  it('빠른 박자의 화면에서도, 1배로 60장을 그리는 기기가 속아서 흐려졌으면 돌아온다', () => {
    // 작게 그리면 더 빨라지지만, 60장이면 넉넉하다
    for (const hz of [90, 120, 144])
      for (let seed = 1; seed <= 20; seed++) {
        const next = random(seed * 31)
        const g = new Governor()
        const log = play(g, 15, vsync((s, t) => (t < 1.7 ? 45 : 3 + 14.5 * s * s) * (0.95 + 0.1 * next()), hz))
        expect(Math.min(...scales(log)), `${hz}장, 씨앗 ${seed}`).toBeLessThan(1)
        expect(g.scale, `${hz}장, 씨앗 ${seed}`).toBe(1)
      }
  })
  it('내리 0~4초 바쁜 때가 40초쯤마다 오고 끊김이 섞인 10분을 놀아도, 흐린 시간은 열에 하나가 안 된다', () => {
    let blur = 0
    for (let seed = 1; seed <= 20; seed++) {
      const next = random(seed * 104729)
      const list = Array.from({ length: 15 }, (_, i) => [40 * i + 38 * next(), 4 * next()] as const)
      const lumps = scattered(0.01, seed, 150)
      const log = play(new Governor(), 600, (s, t) => Math.max(lumps(s, t), list.some(([at, secs]) => t >= at && t < at + secs) ? 33.4 : 0))
      ;[{ t: 0, scale: 1 }, ...log].forEach(({ t, scale }, i, all) => (blur += scale < 1 ? (all[i + 1]?.t ?? 600) - t : 0))
    }
    // 해 보지 않고 건너뛴 칸까지 헛되었다고 치면 8%가 된다
    expect(blur / 20 / 600).toBeLessThan(0.075)
  })
})

describe('창 크기가 바뀌거나 가려졌다 돌아온 뒤에는 잠깐 재지 않는다', () => {
  /** 바뀐 뒤 2.9초 동안 느린 장이 이어진다. 앞의 1초를 세면 늘 느린 것이 된다 */
  const after = (g: Governor) => [...play(g, 2.9, () => 30), ...play(g, 10, () => SMOOTH)]
  it('창 크기를 1초에 걸쳐 바꾸는 동안 느린 장이 이어져도 그대로다', () => {
    const g = new Governor()
    play(g, 5, () => SMOOTH)
    const during = play(g, 1, () => {
      g.rest()
      return 60
    })
    expect([...during, ...after(g)]).toEqual([])
  })
  it('잠깐이든 오래든 가려졌다 돌아와 느린 장이 이어져도 그대로다', () => {
    for (const away of [300, 1000, 2000, 5000, 9000]) {
      const g = new Governor()
      play(g, 5, () => SMOOTH)
      // 가려질 때와 돌아올 때 한 번씩 부르고, 돌아온 첫 장에는 가려져 있던 시간이 통째로 적힌다
      g.rest()
      g.rest()
      expect(g.feed(away), `${away}ms`).toBe(false)
      expect(after(g), `${away}ms`).toEqual([])
    }
  })
  it('창 크기가 다 바뀌고 1초가 지나면 다시 잰다', () => {
    const g = new Governor()
    play(g, 5, () => SMOOTH)
    play(g, 1, () => {
      g.rest()
      return 40
    })
    const [first] = play(g, 10, () => 40)
    expect(first?.scale).toBe(0.7)
    // 1초를 쉬고 2초를 본다
    expect(first?.t).toBeLessThan(3.2)
  })
  it('바뀌기 전에 밀린 것을 뒤의 것과 합쳐 세지 않는다', () => {
    const g = new Governor()
    play(g, 5, () => SMOOTH)
    expect(play(g, 1.8, () => 40)).toEqual([])
    g.rest()
    expect([...play(g, 1.02, () => SMOOTH), ...play(g, 1, () => 40), ...play(g, 10, () => SMOOTH)]).toEqual([])
  })
  it('내린 뒤 어느 때에 가려졌다 와도, 헛되이 내린 것이면 되돌린다', () => {
    for (const ms of [22, 40])
      for (let at = 1.5; at < 12; at += 0.1) {
        const g = new Governor()
        play(g, at, () => ms)
        g.rest()
        play(g, 60, () => ms)
        expect(g.scale, `${ms}ms, ${at.toFixed(1)}초에`).toBe(1)
      }
  })
  it('내려서 빨라진 것이면, 확인하던 중에 가려졌다 와도 그대로 둔다', () => {
    const frame: Frame = (s) => (s === 1 ? 22 : SMOOTH)
    for (let at = 1.7; at < 2.6; at += 0.05) {
      const g = new Governor()
      const log = play(g, at, frame)
      g.rest()
      expect(scales([...log, ...play(g, 4.5, frame)]), `${at.toFixed(2)}초에`).toEqual([0.85])
    }
  })
  it('올려 보던 중에 가려졌다 와도, 헛된 것이면 도로 내린다', () => {
    const frame: Frame = (s) => (s === 1 ? 22 : SMOOTH)
    for (let wait = 0; wait < 0.8; wait += 0.05) {
      const g = new Governor()
      for (let i = 0; i < 1000 && play(g, 0.01, frame).at(-1)?.scale !== 1; i++);
      play(g, wait, frame)
      g.rest()
      const [back] = play(g, 3, frame)
      expect(back?.scale ?? g.scale, `${wait.toFixed(2)}초 뒤`).toBe(0.85)
      expect(back?.t ?? 0, `${wait.toFixed(2)}초 뒤`).toBeLessThan(1.6)
    }
  })
  it('20초마다 창 크기가 바뀌거나 가려져도, 늘 느린 기기가 앞서 헛되었던 것을 잊고 자꾸 바꿔 보지 않는다', () => {
    for (const [name, frame] of [['작게 그리면 빨라짐', (s) => (s === 1 ? 22 : SMOOTH)], ['작게 그려도 그대로', () => 22]] as [string, Frame][]) {
      const g = new Governor()
      let changes = 0
      for (let i = 0; i < 30; i++) {
        changes += play(g, 20, frame).length
        g.rest()
      }
      expect(changes, name).toBeLessThanOrEqual(12)
    }
  })
  it('버벅이다 가려졌다 와도, 그때의 느린 장과 견주어 올린 채 두지 않는다', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const next = random(seed * 7919)
      const work = vsync((s) => (4 + 18 * s * s) * (0.92 + 0.16 * next()))
      const g = new Governor()
      play(g, 5 + 95 * next(), work)
      play(g, 0.5, () => 40)
      g.rest()
      g.feed(3000)
      const at = g.scale
      const log = [{ t: 0, scale: at }, ...play(g, 30, work)]
      log.forEach(({ t, scale }, i) => expect(scale === 1 ? (log[i + 1]?.t ?? 30) - t : 0, `씨앗 ${seed}, ${t.toFixed(1)}초에`).toBeLessThan(2))
    }
  })
  it('되돌리고 기다리는 동안 창 크기가 바뀌어도 기다림이 짧아지지 않는다', () => {
    const g = new Governor()
    const [, back] = play(g, 2.5, () => 40)
    expect(back?.scale).toBe(1)
    g.rest()
    expect(play(g, 4.8, () => 40)).toEqual([])
  })
})

describe('늘 느린 기기에는 곧바로 반응한다', () => {
  const first = (ms: number) => play(new Governor(), 10, () => ms)[0]
  it('늘 22ms 걸리면 켜고 2초 안에 한 칸, 늘 40ms 걸리면 두 칸 내린다', () => {
    expect(first(22)?.scale).toBe(0.85)
    expect(first(22)?.t).toBeLessThan(2)
    expect(first(40)?.scale).toBe(0.7)
    expect(first(40)?.t).toBeLessThan(2)
  })
  /** 제 크기를 찾아 거기서 그리고, 드물게 1초 안으로만 올려 본다: 처음 1분에 두 번, 10분에 여섯 번까지 */
  function settles(frame: Frame, scale: number, name: string, secs = 60, since = 0) {
    const log = play(new Governor(), secs, frame)
    const ups = tries(log)
    expect(home(log, secs, since), name).toBe(scale)
    expect(ups.filter((up) => up.t < 60).length, name).toBeLessThanOrEqual(2)
    expect(ups.length, name).toBeLessThanOrEqual(6)
    for (const up of ups) expect(up.secs, `${name}, ${up.t.toFixed(0)}초에 올림`).toBeLessThan(1)
    return log
  }
  it('작게 그려 빨라졌으면 거기서 그린다. 가끔 1초 안으로만 올려 보고, 헛될 때마다 세 배로 오래 기다린다', () => {
    for (const hz of [60, 90, 120])
      for (const [full, scale] of [[22, 0.85], [30, 0.7], [45, 0.55]] as const)
        for (let seed = 1; seed <= 4; seed++) {
          const next = random(seed)
          settles(vsync((s) => (4 + (full - 4) * s * s) * (0.92 + 0.16 * next()), hz), scale, `${hz}장, ${full}ms, 씨앗 ${seed}`, 600)
        }
    const ups = tries(play(new Governor(), 700, (s) => (s === 1 ? 22 : SMOOTH)))
    expect(ups.length).toBe(6)
    // 그래도 200초보다 오래 기다리지는 않는다
    ;[15, 45, 135, 200, 200].forEach((wait, i) => {
      const gap = ups[i + 1]!.t - ups[i]!.t - ups[i]!.secs
      expect(gap).toBeGreaterThanOrEqual(wait)
      expect(gap).toBeLessThan(wait + 0.5)
    })
  })
  it('한 번 내려도 느리면 더 기다리지 않고 또 내린다', () => {
    const log = play(new Governor(), 7, (s) => Math.max(SMOOTH, 5 + 50 * s * s))
    expect(scales(log)).toEqual([0.7, 0.45])
    expect(log[1]!.t - log[0]!.t).toBeLessThan(0.8)
    // 크기와 상관없는 몫이 커서 조금만 빨라져도, 빨라진 것이면 이어서 내린다
    const little = play(new Governor(), 7, (s) => 9 + 15 * s * s)
    expect(scales(little)).toEqual([0.85, 0.7])
    expect(little[1]!.t).toBeLessThan(3)
  })
  it('켠 직후의 느린 장은 세지 않는다', () => {
    expect(play(new Governor(), 20, (_, t) => (t < 1.4 ? 60 : SMOOTH))).toEqual([])
  })
  it('작게 그려도 빨라지지 않으면 되돌리고, 헛될 때마다 세 배로 오래 기다렸다가 한 칸 더 내려 본다', () => {
    for (const ms of [22, 40]) {
      const log = play(new Governor(), 600, () => ms)
      expect(scales(log), `${ms}ms`).toEqual((ms === 22 ? [0.85, 0.7, 0.55, 0.45, 0.45, 0.45] : [0.7, 0.55, 0.45, 0.45, 0.45, 0.45]).flatMap((s) => [s, 1]))
      // 다 기다린 뒤에도 느린지 2초쯤 더 본다
      ;[5, 15, 45, 135, 200].forEach((wait, i) => {
        const gap = log[2 * i + 2]!.t - log[2 * i + 1]!.t
        expect(gap, `${ms}ms`).toBeGreaterThan(wait)
        expect(gap, `${ms}ms`).toBeLessThan(wait + 2.5)
      })
    }
  })
  it('작게 그려 빨라지지 않으면, 한 장 한 장이 들쭉날쭉해도 10분에 여섯 번까지만 내려 본다', () => {
    const changes = (ms: number, seed: number) => {
      const next = random(seed * 31)
      return play(new Governor(), 600, vsync(() => ms * (0.92 + 0.16 * next()))).length
    }
    for (const ms of [19.5, 22, 25]) for (let seed = 1; seed <= 20; seed++) expect(changes(ms, seed), `${ms}ms, 씨앗 ${seed}`).toBeLessThanOrEqual(12)
    // 18.7ms 는 느린 것과 아닌 것의 사이에 걸친다. 대개는 여덟 번까지다
    expect(Array.from({ length: 40 }, (_, i) => changes(18.7, i + 1)).filter((n) => n > 16).length).toBeLessThanOrEqual(12)
  })
  it('작게 그려도 빨라지지 않는 기기는, 한 장 한 장이 들쭉날쭉해도 되돌린다', () => {
    for (const [ms, spread] of [[22, 0.15], [32, 0.15], [40, 0.15]] as const)
      for (let seed = 1; seed <= 20; seed++) {
        const next = random(seed)
        const g = new Governor()
        play(g, 60, vsync(() => ms * (1 + spread * (next() * 2 - 1))))
        expect(g.scale, `${ms}ms, 씨앗 ${seed}`).toBe(1)
      }
  })
  it('어느 크기로도 느린 기기는 더 줄여도 나아지지 않는 데서 멈추고, 거기서도 드물게만 올려 본다', () => {
    settles((s) => 20 + 15 * s * s, 0.55, '20 + 15')
    settles((s) => 20 + 15 * s * s, 0.55, '20 + 15, 10분', 600)
  })
  it('한 칸만 줄여도 느리지 않게 되면, 조금 빨라진 것이라도 거기서 그린다', () => {
    const log = settles(vsync((s) => 13 + 6 * s * s), 0.85, '13 + 6')
    expect(log[1]!.t - log[0]!.t).toBeGreaterThan(5)
    for (let seed = 1; seed <= 20; seed++) {
      const next = random(seed * 31)
      const little = play(new Governor(), 120, vsync((s) => (14.5 + 4.6 * s * s) * (0.95 + 0.1 * next())))
      expect(home(little, 120), `14.5 + 4.6, 씨앗 ${seed}`).toBe(0.85)
      // 도움이 된 것을 헛되었다고 보면 느린 1배로 되돌아가 자꾸 다시 내려 본다
      expect(little.length, `14.5 + 4.6, 씨앗 ${seed}`).toBeLessThanOrEqual(8)
    }
  })
  it('싸움에 따라 무게가 오르내리는 기기는 무거울 때에 맞춘다: 오르내릴 때마다 크기를 바꾸지 않는다', () => {
    for (const turn of [6, 15, 25])
      for (let seed = 1; seed <= 6; seed++) {
        const next = random(seed * 7919)
        let heavy = false
        let until = turn * next()
        const log = play(new Governor(), 600, vsync((s, t) => {
          if (t >= until) [heavy, until] = [!heavy, t + turn * (0.5 + next())]
          return 3 + (heavy ? 19 : 10) * s * s
        }))
        expect(home(log, 600), `${turn}초쯤마다, 씨앗 ${seed}`).toBe(0.85)
        expect(log.length, `${turn}초쯤마다, 씨앗 ${seed}`).toBeLessThanOrEqual(12)
      }
  })
  it('1분쯤 쉬고 10초를 싸우는 기기는, 쉬는 동안 1배로 돌아왔어도 앞의 싸움을 기억한다: 싸울 때마다 처음부터 다시 느려지지 않는다', () => {
    let slow = 0
    let all = 0
    for (let seed = 1; seed <= 12; seed++) {
      const next = random(seed * 7919)
      const from = 10 * next()
      const fight = (t: number) => t > from && (t - from) % 70 < 10
      const cost = (s: number, t: number) => (fight(t) ? 24 : 12) * (0.33 + 0.67 * s * s)
      const work = vsync((s, t) => cost(s, t) * (0.92 + 0.16 * next()))
      play(new Governor(), 600, (s, t) => {
        const ms = work(s, t)
        if (fight(t)) all += ms
        if (fight(t) && cost(s, t) > 18.5) slow += ms
        return ms
      })
    }
    expect(slow / all).toBeLessThan(0.25)
  })
  it('바쁜 때가 지나가면 제 크기로 돌아온다: 바쁜 동안 해 본 것이 헛되었다고 느린 1배에 붙들려 있지 않는다', () => {
    for (const [secs, most] of [[3, 1.5], [12, 6]] as const)
      for (let seed = 1; seed <= 100; seed++) {
        const next = random(seed * 7919)
        const at = 5 + 95 * next()
        const work = vsync((s) => (4 + 18 * s * s) * (0.92 + 0.16 * next()))
        const end = at + secs + 60
        const log = play(new Governor(), end, (s, t) => Math.max(work(s, t), t >= at && t < at + secs ? 33.4 : 0))
        log.forEach(({ t, scale }, i) => expect(scale === 1 ? (log[i + 1]?.t ?? end) - Math.max(t, at + secs) : 0, `${secs}초, 씨앗 ${seed}, ${t.toFixed(1)}초에`).toBeLessThan(most))
      }
  })
  it('바쁜 때가 40초쯤마다 섞여도, 1배가 버겁다는 것을 잊고 자꾸 올려 보지 않는다', () => {
    const many = Array.from({ length: 40 }, (_, seed) => {
      const next = random(seed * 104729 + 22)
      const rough = spells(next, 600)
      const work = vsync((s) => (4 + 18 * s * s) * (0.92 + 0.16 * next()))
      const log = play(new Governor(), 600, (s, t) => Math.max(work(s, t), rough(t) ? 33.4 : 0))
      return log.filter((l) => l.scale === 1).length > 6
    })
    expect(many.filter(Boolean).length).toBeLessThanOrEqual(2)
  })
  it('더 내려도 그대로면, 똑같이 빠른 크기 가운데 가장 큰 것으로 그린다', () => {
    expect(home(play(new Governor(), 120, (s) => (s === 1 ? 40 : 22)), 120)).toBe(0.85)
  })
  it('두 칸을 내려도 박자를 못 맞춰 그대로인 화면에서는, 박자를 맞추는 칸까지 내려간다', () => {
    const log = play(new Governor(), 60, locked((s) => 9.5 + 17.5 * s * s))
    expect(home(log, 60)).toBe(0.55)
    expect(scales(log).slice(0, 3)).toEqual([0.7, 1, 0.55])
  })
  it('크기를 바꾼 직후의 느린 몇 장은 세지 않는다', () => {
    let last = 1
    let heavy = 0
    const frame: Frame = (s) => {
      if (s !== last) [last, heavy] = [s, 4]
      return heavy-- > 0 ? 60 : s === 1 ? 22 : SMOOTH
    }
    const log = settles(frame, 0.85, '바꾼 직후')
    // 내린 것이 도움이 되었다고 보았으니 5초는 거기서 그린다
    expect(log[1]!.t - log[0]!.t).toBeGreaterThan(5)
  })
  it('작게 그려도 빨라지지 않는 기기는, 끊김이 섞여도 되돌린다', () => {
    for (const ms of [22, 33.3, 40])
      for (const long of [120, 240])
        for (let at = 0.5; at < 1; at += 0.05) {
          const g = new Governor()
          const lumps = stutter([long], { every: 0.5, at })
          play(g, 60, (s, t) => Math.max(ms, lumps(s, t)))
          expect(g.scale, `${ms}ms + ${long}ms, ${at.toFixed(2)}초부터`).toBe(1)
        }
  })
  it('바닥까지 내려가도 느리면 거기서 멈춘다', () => {
    const log = settles((s) => 5 + 150 * s * s, 0.45, '바닥')
    expect(scales(log).slice(0, 2)).toEqual([0.7, 0.45])
  })
  it('열 장에 한두 장을 놓칠 만큼만 느려도 한 칸 내린다', () => {
    for (const full of [18.8, 19.5, 20.5]) settles(vsync((s) => 4 + (full - 4) * s * s), 0.85, `${full}ms`)
  })
  it('몇 분에 걸쳐 뜨거워지는 기기는 필요한 만큼만 내린다. 끊김이 섞여도 같다', () => {
    const cost = (secs: number): Frame => (s, t) => 3 + (9 + 14 * Math.min(1, t / secs)) * s * s
    for (const secs of [30, 120, 400]) {
      const log = play(new Governor(), secs + 60, vsync(cost(secs)))
      expect(home(log, secs + 60, secs), `${secs}초`).toBe(0.7)
      expect(Math.min(...scales(log)), `${secs}초`).toBe(0.7)
    }
    // 재는 반 초에 끊김이 셋 넘게 몰리면 한 칸 더 내려가 한동안 머물기도 한다
    const right = Array.from({ length: 40 }, (_, seed) => {
      const next = random(seed + 1)
      return home(play(new Governor(), 180, vsync((s, t) => cost(120)(s, t) + (next() < 0.03 ? 33 : 0))), 180, 120) === 0.7
    })
    expect(right.filter(Boolean).length).toBeGreaterThanOrEqual(38)
  })
  it('바쁜 때가 40초쯤마다 섞이며 6분에 걸쳐 뜨거워져도, 더 나은 크기를 두고 느린 채 남지 않는다', () => {
    let stuck = 0
    for (const fixed of [3, 6, 9])
      for (let seed = 1; seed <= 34; seed++) {
        const next = random(seed * 104729 + fixed)
        const rough = spells(next, 600)
        const base = (s: number, t: number) => fixed + (12 - fixed + 18 * Math.min(1, t / 360)) * s * s
        const log = play(new Governor(), 600, vsync((s, t) => Math.max(base(s, t) * (0.9 + 0.2 * next()), rough(t) ? 33 : 0), [60, 90, 120][seed % 3]))
        if (base(home(log, 600, 580), 600) > 18.5) stuck++
      }
    // 102판 가운데
    expect(stuck).toBeLessThanOrEqual(2)
  }, 20_000)
  it('바쁜 때가 섞이다가 갑자기 뜨거워져도, 앞서 헛되었던 것 때문에 느린 채 오래 두지 않는다', () => {
    const long = Array.from({ length: 90 }, (_, seed) => {
      const next = random((seed + 1) * 104729 + 6)
      const rough = spells(next, 600, 4)
      const from = 120 + 240 * next()
      const cost = (s: number, t: number) => 6 + (t < from ? 6 : 24) * s * s
      const work = vsync((s, t) => Math.max(cost(s, t) * (0.9 + 0.2 * next()), rough(t) ? 33 : 0))
      let slow = 0
      let most = 0
      play(new Governor(), 600, (s, t) => {
        const ms = work(s, t)
        if (!rough(t)) most = Math.max(most, (slow = cost(s, t) > 18.5 ? slow + ms : 0))
        return ms
      })
      return most > 20_000
    })
    expect(long.filter(Boolean).length).toBeLessThanOrEqual(4)
  })
  it('작게 그려 빨라졌으면, 끊김이 섞여도 되돌리지 않는다', () => {
    for (const ms of [20, 22, 25])
      for (let seed = 1; seed <= 20; seed++) {
        const lumps = scattered(1 / 60, seed, 240)
        const g = new Governor()
        play(g, 60, (s, t) => Math.max(s === 1 ? ms : SMOOTH, lumps(s, t)))
        expect(g.scale, `${ms}ms, 씨앗 ${seed}`).toBeLessThan(1)
      }
  })
  it('작게 그려 빨라진 기기가 한참 뒤 뜨거워져 다시 느려지면, 곧바로 더 내려 거기서 그린다', () => {
    const log = play(new Governor(), 90, (s, t) => (t < 60 ? (s === 1 ? 25 : SMOOTH) : Math.max(SMOOTH, 26 * (s / 0.85) ** 2)))
    const hot = log.find((l) => l.t > 60)!
    expect(hot.scale).toBe(0.7)
    expect(hot.t - 60).toBeLessThan(2.5)
    expect(home(log, 60)).toBe(0.85)
    expect(home(log, 90, 60)).toBe(0.7)
  })
})
