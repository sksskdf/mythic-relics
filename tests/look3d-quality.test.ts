import { describe, expect, it } from 'vitest'

import { Governor } from '../src/look3d/quality'

/** 안쪽 해상도는 내리기만 하고 다시 올리지 않는다. 끊김에 한 번 속을 때마다 그 판이 끝날 때까지 흐리다 */

/** 한 장에 걸린 시간 (ms). 지금 크기와 지난 시간(초)을 받는다 */
type Frame = (scale: number, t: number) => number
/** secs 초 동안 그리며, 크기가 바뀐 때(초)와 바뀐 크기를 적는다 */
function play(g: Governor, secs: number, frame: Frame) {
  const log: { t: number; scale: number }[] = []
  for (let t = 0; t < secs * 1000; ) {
    const ms = frame(g.scale, t / 1000)
    t += ms
    if (g.feed(ms)) log.push({ t: t / 1000, scale: g.scale })
  }
  return log
}
const scales = (log: { scale: number }[]) => log.map((l) => l.scale)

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
    // 2초를 갓 넘긴 때에 풀리면 내려서 빨라진 것과 가를 수 없다. 앞서 두 번 헛되었어도 처음처럼 두 칸만 내린다
    const spells = [busy(4, 3), busy(20, 3), busy(40, 2.2)]
    expect(scales(play(new Governor(), 60, (s, t) => Math.max(...spells.map((f) => f(s, t)))))).toEqual([0.7, 1, 0.7, 1, 0.7])
  })
  it('바쁜 때가 지나간 지 얼마 안 되어 또 끊겨도, 앞의 것과 합쳐 세지 않는다', () => {
    for (const gap of [15, 20, 30]) expect(play(new Governor(), 60, stutter([...Array<number>(50).fill(33.4), ...Array<number>(gap).fill(SMOOTH), 33.4, 33.4, 33.4, 33.4, 33.4, 33.4], { every: 100, at: 3 })), `${gap}장 뒤`).toEqual([])
  })
  it('열넷에 한 장을 아무 데서나 놓치거나 1초에 한두 번씩 끊기며 10분을 놀아도 그대로다', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(play(new Governor(), 600, scattered(0.07, seed)), `놓침, 씨앗 ${seed}`).toEqual([])
      expect(play(new Governor(), 600, scattered(0.03, seed, 150)), `끊김, 씨앗 ${seed}`).toEqual([])
    }
  })
})

describe('창 크기가 바뀌거나 가려졌다 돌아온 뒤에는 잠깐 재지 않는다', () => {
  /** 바뀐 뒤 2.7초 동안 느린 장이 이어진다. 앞의 1초를 세면 늘 느린 것이 된다 */
  const after = (g: Governor) => [...play(g, 2.7, () => 60), ...play(g, 10, () => SMOOTH)]
  it('창 크기를 1초에 걸쳐 바꾸는 동안 느린 장이 이어져도 그대로다', () => {
    const g = new Governor()
    play(g, 5, () => SMOOTH)
    const during = play(g, 1, () => {
      g.rest()
      return 60
    })
    expect([...during, ...after(g)]).toEqual([])
  })
  it('가려졌다 돌아와 느린 장이 이어져도 그대로다', () => {
    const g = new Governor()
    play(g, 5, () => SMOOTH)
    // 가려질 때와 돌아올 때 한 번씩 부르고, 돌아온 첫 장에는 가려져 있던 시간이 통째로 적힌다
    g.rest()
    g.rest()
    expect(g.feed(9000)).toBe(false)
    expect(after(g)).toEqual([])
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
      expect(scales([...log, ...play(g, 30, frame)]), `${at.toFixed(2)}초에`).toEqual([0.85])
      expect(g.scale).toBe(0.85)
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
  it('한 번 내려도 느리면 더 기다리지 않고 또 내린다', () => {
    const log = play(new Governor(), 10, (s) => Math.max(SMOOTH, 5 + 50 * s * s))
    expect(scales(log)).toEqual([0.7, 0.45])
    expect(log[1]!.t - log[0]!.t).toBeLessThan(0.8)
    // 크기와 상관없는 몫이 커서 조금만 빨라져도, 빨라진 것이면 이어서 내린다
    const little = play(new Governor(), 10, (s) => 9 + 15 * s * s)
    expect(scales(little)).toEqual([0.85, 0.7])
    expect(little[1]!.t).toBeLessThan(3)
  })
  it('켠 직후의 느린 장은 세지 않는다', () => {
    expect(play(new Governor(), 20, (_, t) => (t < 1.4 ? 60 : SMOOTH))).toEqual([])
  })
  it('작게 그려도 빨라지지 않으면 되돌리고 한 칸 더 내려 본다. 세 번 헛되면 그만둔다', () => {
    for (const ms of [22, 40]) {
      const log = play(new Governor(), 60, () => ms)
      expect(scales(log), `${ms}ms`).toEqual(ms === 22 ? [0.85, 1, 0.7, 1, 0.55, 1] : [0.7, 1, 0.55, 1, 0.45, 1])
      // 되돌린 뒤에는 3초를 쉬고, 다시 2초를 본 뒤에 해 본다
      for (const i of [2, 4]) {
        expect(log[i]!.t - log[i - 1]!.t, `${ms}ms`).toBeGreaterThan(4.9)
        expect(log[i]!.t - log[i - 1]!.t, `${ms}ms`).toBeLessThan(5.5)
      }
    }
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
  it('처음 내린 것만 도움이 되었으면 거기까지만 되돌린다', () => {
    expect(scales(play(new Governor(), 60, (s) => (s === 1 ? 40 : 22)))).toEqual([0.7, 0.55, 0.7, 0.45, 0.7, 0.45, 0.7])
  })
  it('두 칸을 내려도 박자를 못 맞춰 그대로인 화면에서는, 박자를 맞추는 칸까지 내려간다', () => {
    const locked: Frame = (s) => Math.ceil((9.5 + 17.5 * s * s) / SMOOTH) * SMOOTH
    expect(scales(play(new Governor(), 60, locked))).toEqual([0.7, 1, 0.55])
  })
  it('크기를 바꾼 직후의 느린 몇 장은 세지 않는다', () => {
    let last = 1
    let heavy = 0
    const frame: Frame = (s) => {
      if (s !== last) [last, heavy] = [s, 4]
      return heavy-- > 0 ? 60 : s === 1 ? 22 : SMOOTH
    }
    expect(scales(play(new Governor(), 60, frame))).toEqual([0.85])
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
    expect(scales(play(new Governor(), 60, (s) => 5 + 150 * s * s))).toEqual([0.7, 0.45])
  })
  it('열 장에 한두 장을 놓칠 만큼만 느려도 한 칸 내린다', () => {
    for (const full of [18.8, 19.5, 20.5]) expect(scales(play(new Governor(), 60, vsync((s) => 4 + (full - 4) * s * s))), `${full}ms`).toEqual([0.85])
  })
  it('90장 · 120장 화면에서도 필요한 만큼만 내린다: 한 장의 시간이 박자의 배수로만 나온다', () => {
    for (const hz of [60, 90, 120])
      for (const full of [20, 21, 22])
        for (let seed = 1; seed <= 10; seed++) {
          const next = random(seed)
          const cost: Frame = (s) => (4 + (full - 4) * s * s) * (0.92 + 0.16 * next())
          expect(scales(play(new Governor(), 60, vsync(cost, hz))), `${hz}장, ${full}ms, 씨앗 ${seed}`).toEqual([0.85])
        }
  })
  it('몇 분에 걸쳐 뜨거워지는 기기는 필요한 만큼만 내린다. 끊김이 섞여도 같다', () => {
    const cost = (secs: number): Frame => (s, t) => 3 + (9 + 14 * Math.min(1, t / secs)) * s * s
    for (const secs of [30, 120, 400]) expect(scales(play(new Governor(), secs + 60, vsync(cost(secs)))), `${secs}초`).toEqual([0.85, 0.7])
    for (let seed = 1; seed <= 10; seed++) {
      const next = random(seed)
      const g = new Governor()
      play(g, 180, vsync((s, t) => cost(120)(s, t) + (next() < 0.03 ? 33 : 0)))
      expect(g.scale, `씨앗 ${seed}`).toBe(0.7)
    }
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
  it('작게 그려 빨라진 기기가 한참 뒤 뜨거워져 다시 느려지면, 되돌리지 않고 더 내린다', () => {
    const log = play(new Governor(), 90, (s, t) => (t < 60 ? (s === 1 ? 25 : SMOOTH) : Math.max(SMOOTH, 26 * (s / 0.85) ** 2)))
    expect(scales(log)).toEqual([0.85, 0.7])
    expect(log[1]!.t - 60).toBeLessThan(2.5)
  })
})
