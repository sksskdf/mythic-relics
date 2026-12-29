import { afterEach, describe, expect, it, vi } from 'vitest'
import { graphics, PATIENCE } from '../src/look3d/card'
import { LOW, HIGH, pickQuality } from '../src/look3d/quality'
import { along, dots, Fill, FillBar, FLOOR, FULL, TOP, type Path } from '../src/look3d/fill'

/** 줄의 너비 (픽셀). 이보다 잘게 움직인 것은 보이지 않는다 */
const WIDE = 116
/** 이보다 오래(초) 한 픽셀도 안 가면 멎은 것으로 보인다 */
const STILL = 0.36

describe('숲이 서기를 기다리는 줄', () => {
  /** 그때 화면에 나온 픽셀: 한 픽셀씩 가는 움직임이다 */
  const shown = (path: Path, t: number, way = dots(path)) => Math.round(way.filter((p) => p.at <= t + 1e-9).at(-1)!.k * WIDE)
  /** 처리기 둘에 묶은 크롬에서 걸린 만큼 (초): 고른 뒤 k 배로 느린 기기. stage 는 다 빚고 나서 숲이 서기까지 걸리는 시간, ripen 은 자라는 판에서 고른 뒤에 신의 빛을 옮기는 시간이다 */
  const run = (k: number, press = 0, stage = 1.8, ripen = 0) => {
    const fill = new Fill(7.6 + ripen)
    let laid = { path: fill.path, way: dots(fill.path) }
    const seen: { t: number; k: number; px: number; real: number }[] = []
    const jobs: [number, () => void][] = [[press, () => fill.begin(press)]]
    const at = (t: number, act: (t: number) => void) => jobs.push([t * k, () => act(t * k)])
    at(2.6, (t) => fill.add(2.4, t))
    for (let i = 0; i < 20; i++) at(2.62 + i * 0.005, (t) => fill.add(0.02, t))
    const up = Math.max(3 * k, press + 0.05)
    jobs.push([up, () => fill.add(2.8, up)], [up + 0.3 * k, () => fill.last(up + 0.3 * k)])
    const ripe = Math.max(1.5 * k, press) + ripen * k
    if (ripen) jobs.push([ripe, () => fill.add(ripen, ripe)])
    const ready = Math.max(up + stage * k, ripe)
    jobs.push([ready, () => fill.end(ready)])
    jobs.sort((a, b) => a[0] - b[0])
    for (let t = 0; t < ready + FULL + 0.05; t += 1 / 60) {
      while (jobs.length && jobs[0]![0] <= t) jobs.shift()![1]()
      if (t >= press) seen.push({ t, k: along(fill.path, t), px: shown(fill.path, t, laid.path === fill.path ? laid.way : (laid = { path: fill.path, way: dots(fill.path) }).way), real: fill.real })
    }
    return { seen, ready }
  }

  // 뒤의 넷은 처리기 둘에 묶고 잰 것 가운데 오래 걸린 판의 꼴이다: 다 빚은 때와 숲이 선 때가 6.2 · 9.9초, 5.6 · 10.6초, 11.8 · 14.9초, 12.8 · 16.7초였다
  it.each([[1, 0, 1.8], [2.5, 0, 1.8], [0.3, 0, 1.8], [1, 5, 1.8], [1, 1.5, 1.8], [1, 5, 3], [2.07, 0, 1.8], [1.87, 0, 2.7], [3.93, 0, 0.8], [4.27, 0, 0.92], [1, 0, 1.8, 1], [2.5, 0, 1.8, 1], [1, 5, 1.8, 1]])('%s배로 걸리는 기기에서 %s초에 골라도 뒤로 가지 않고, 0.36초 넘게 서 있지 않고, 숲이 선 뒤 곧 다 찬다 (무대 %s)', (k, press, stage, ripen?: number) => {
    const { seen, ready } = run(k, press, stage, ripen)
    let moved = seen[0]!
    for (const s of seen) {
      expect(s.k).toBeGreaterThanOrEqual(moved.k - 1e-9)
      expect(s.px).toBeGreaterThanOrEqual(moved.px)
      if (s.px > moved.px) moved = s
      expect(s.t - moved.t, `${s.t.toFixed(2)}초, ${(s.k * 100).toFixed(1)}%`).toBeLessThanOrEqual(STILL)
      // 다 찼다고 하는 것은 숲이 선 뒤다
      if (s.t < ready) expect(s.k).toBeLessThan(0.99)
    }
    expect(seen.at(-1)!.k).toBe(1)
  })

  it('실제로 끝난 만큼보다 뒤처지지 않는다: 한꺼번에 끝나도 0.4초 안에 따라잡는다', () => {
    const { seen } = run(1)
    for (const s of seen) expect(along(seen.map((o) => ({ at: o.t, k: o.k })), s.t + 0.4)).toBeGreaterThanOrEqual(s.real - 1e-9)
  })

  it('한참 고르다 누르면 그때까지 된 만큼에서 시작하고, 고르는 동안에는 시간으로 나아가지 않는다', () => {
    const fill = new Fill(10)
    fill.add(6, 2)
    expect(along(fill.path, 30)).toBeCloseTo(0.6)
    fill.begin(40)
    expect(along(fill.path, 40)).toBeCloseTo(0.6)
    expect(along(fill.path, 41)).toBeGreaterThan(0.61)
  })

  it('새로 깐 길이 늦게 시작해도 앞의 길보다 뒤에 놓이지 않는다: 붙들린 동안 앞의 길이 이어서 간다', () => {
    // 정해 둔 씨앗으로 지어낸 차례: 끝난 일이 몰려서도, 따라잡는 도중에도 들어온다
    let seed = 7
    const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let n = 0; n < 100; n++) {
      const fill = new Fill(10)
      let t = 0
      fill.begin(0)
      for (let i = 0; i < 8; i++) {
        t += dice() < 0.5 ? dice() * 0.3 : dice() * 3
        const old = fill.path
        if (i === 6) fill.last(t)
        else fill.add(dice() < 0.5 ? dice() * 0.1 : dice() * 2, t)
        for (let s = 0; s < 40; s += s < 1 ? 0.02 : 0.5) {
          const back = (along(old, t + s) - along(fill.path, t + s)) * WIDE
          expect(back, `${n}째 차례, ${t.toFixed(2)}초에 깐 길의 ${s.toFixed(2)}초 뒤`).toBeLessThan(1e-6)
        }
      }
    }
  })

  it('한 픽셀씩 간다: 건너뛰지도 되돌아가지도 않고, 셈한 길에서 한 픽셀 안에 있다', () => {
    const fill = new Fill(10)
    fill.begin(0)
    fill.add(3.33, 1)
    const way = dots(fill.path)
    expect([way[0]!.at, way.at(-1)!.at]).toEqual([1, 91])
    way.forEach((p, i) => i && i < way.length - 1 && expect((p.k - way[i - 1]!.k) * WIDE).toBeCloseTo(1))
    way.forEach((p, i) => i && expect(p.at).toBeGreaterThan(way[i - 1]!.at))
    for (let t = 1; t < 30; t += 0.05) {
      const ahead = along(fill.path, t) * WIDE - shown(fill.path, t)
      expect(ahead).toBeGreaterThan(-0.01)
      expect(ahead).toBeLessThan(1.01)
    }
  })

  it('숲이 서지 않는 동안 멎어 보일 만큼 느려지지 않고, 다 차기 전에 선다', () => {
    // 화면이 한두 장 늦게 나와도 넘지 않게 여유를 둔다
    expect(1 / (FLOOR * WIDE)).toBeLessThan(STILL - 0.1)
    // 고르자마자 · 한참 빚은 뒤 · 다 빚은 뒤의 빠르기를, 줄이 끝에 닿을 때까지 모두 본다
    for (const last of [0.5, 3, 7, 12, Infinity]) {
      const fill = new Fill(10)
      fill.begin(0)
      if (last < Infinity) {
        fill.add(7, last)
        fill.last(last + 0.4)
      }
      const from = last < Infinity ? last + 0.4 : 0
      let low = Infinity
      for (let t = from; along(fill.path, t + 0.1) < TOP - 1e-6; t += 0.1) low = Math.min(low, (along(fill.path, t + 0.1) - along(fill.path, t)) * 10)
      expect(low, `${last}초에 다 빚은 기기`).toBeGreaterThanOrEqual(FLOOR - 1e-6)
      expect(low).toBeLessThan(1)
      expect(along(fill.path, 1e4)).toBeCloseTo(TOP)
    }
  })

  it('빚는 데 오래 걸린 기기는 무대에 올리는 동안에도 천천히 간다', () => {
    const after = (since: number, last: number) => {
      const fill = new Fill(10, since)
      fill.begin(0)
      fill.add(7, last)
      fill.last(last)
      return along(fill.path, last + 1.5) - along(fill.path, last + 0.5)
    }
    expect(after(0, 3)).toBeGreaterThan(after(0, 8) * 1.3)
    expect(after(5, 8)).toBeGreaterThan(after(0, 8) * 1.2)
  })

  it.each([['Google Inc.', true], ['Apple Computer, Inc.', false]])('%s: 사파리에서는 steps 를 쓰지 않는다. 쓰면 본 줄기가 붙들린 동안 줄도 선다', (vendor, stepped) => {
    vi.stubGlobal('navigator', { vendor })
    const animate = vi.fn((_: { easing: string }[]) => ({ cancel() {} }))
    const line = new FillBar({ style: { setProperty() {} }, querySelector: () => ({ animate }) } as unknown as HTMLElement, new Fill(4))
    line.begin()
    line.add(1)
    line.last()
    expect(animate).toHaveBeenCalledTimes(3)
    for (const [frames] of animate.mock.calls) for (const f of frames) expect(f.easing).toBe(stepped ? 'steps(1)' : 'linear')
    vi.unstubAllGlobals()
  })

  it('화면에는 끝까지 가는 움직임 하나를 깔고, 깐 시각에 맞춰 둔다. 읽어 주는 기기에는 실제로 끝난 만큼을 알린다', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const made: { frames: { transform: string; offset: number }[]; time: unknown; finished: Promise<void>; startTime?: number; cancel: () => void; gone?: boolean }[] = []
    const style = new Map<string, string>()
    const bar = { animate: (frames: never, time: unknown) => (made.push({ frames, time, finished: Promise.resolve(), cancel() { this.gone = true } }), made.at(-1)) }
    vi.stubGlobal('requestAnimationFrame', (go: () => void) => go())
    const note = { style: { setProperty: (k: string, v: string) => style.set(k, v) }, querySelector: () => bar } as unknown as HTMLElement
    const line = new FillBar(note, new Fill(4))
    line.begin()
    now.mockReturnValue(2000)
    line.add(1)
    expect(style.get('--came')).toBe('0.25')
    expect(made.map((m) => !!m.gone)).toEqual([true, false])
    const { frames, startTime, time } = made.at(-1)!
    expect(startTime).toBe(2000)
    expect(time).toEqual({ duration: 90000, fill: 'both' })
    // 하나가 끝나 25%가 되었지만 1초 동안 시간으로 간 것은 16.7%, 곧 19픽셀이다: 거기서 이어 114픽셀까지 간다
    expect(frames[0]!.transform).toBe('translateX(-83.62%)')
    expect(frames.at(-1)!.transform).toBe('translateX(-1.72%)')
    expect(frames.at(-1)!.offset).toBe(1)
    expect(frames.every((f, i) => !i || f.offset > frames[i - 1]!.offset)).toBe(true)
    await line.end()
    expect(made.at(-1)!.frames[0]!.transform).toBe('translateX(-83.62%)')
    expect(made.at(-1)!.frames.at(-1)!.transform).toBe('translateX(0.00%)')
    const { duration, fill } = made.at(-1)!.time as { duration: number; fill: string }
    expect([Math.round(duration), fill]).toEqual([FULL * 1000, 'both'])
    expect(style.get('--came')).toBe('1')
    now.mockRestore()
    vi.unstubAllGlobals()
  })

  it('다 찬 줄이 화면에 나온 다음에 끝난다: 차는 움직임이 끝나고도 두 장을 더 기다린다', async () => {
    const frames: (() => void)[] = []
    vi.stubGlobal('requestAnimationFrame', (go: () => void) => frames.push(go))
    let filled!: () => void
    const animate = () => ({ cancel() {}, finished: new Promise<void>((done) => (filled = done)) })
    const line = new FillBar({ style: { setProperty() {} }, querySelector: () => ({ animate }) } as unknown as HTMLElement, new Fill(4))
    line.begin()
    let over = false
    void line.end().then(() => (over = true))
    const rest = () => new Promise((done) => setTimeout(done))
    await rest()
    expect([frames.length, over]).toEqual([0, false])
    filled()
    for (const _ of [1, 2]) {
      await rest()
      expect([frames.length, over]).toEqual([1, false])
      frames.pop()!()
    }
    await rest()
    expect([frames.length, over]).toEqual([0, true])
    vi.unstubAllGlobals()
  })

  it.each([['깔 때', false], ['거두어져', true]])('줄이 %s 오류가 나도 부른 쪽은 그대로 가고, 숲이 서면 끝난다', async (_, laid) => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('requestAnimationFrame', (go: () => void) => go())
    let n = 0
    const animate = () => {
      // 처음 것은 깔린다: 끝나지 않는 90초짜리를 기다리면 안 된다
      if (n++ && !laid) throw new Error('못 깔았다')
      return { cancel() {}, get finished() { return laid ? Promise.reject(new Error('거두었다')) : new Promise(() => {}) } }
    }
    const line = new FillBar({ style: { setProperty() {} }, querySelector: () => ({ animate }) } as unknown as HTMLElement, new Fill(4))
    line.begin()
    line.add(1)
    line.last()
    await line.end()
    expect(told).toHaveBeenCalledTimes(laid ? 0 : 3)
    told.mockRestore()
    vi.unstubAllGlobals()
  })
})

describe('그래픽 카드의 이름을 알아 오는 일꾼', () => {
  const hire = () => {
    const hands: { onmessage?: (e: { data: string | null }) => void; onerror?: () => void; terminate: () => void }[] = []
    const stopped = vi.fn()
    vi.stubGlobal('Worker', class {
      terminate = stopped
      constructor() {
        hands.push(this)
      }
    })
    return { hands, stopped }
  }
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('답도 오류도 없으면 8초 뒤에 낮은 화질로 넘어간다. 화면을 붙들며 다시 묻지 않는다', async () => {
    vi.useFakeTimers()
    const { stopped } = hire()
    const ask = vi.fn()
    vi.stubGlobal('document', { createElement: ask })
    const done = vi.fn()
    void graphics().then(done)
    expect(PATIENCE).toBe(8000)
    await vi.advanceTimersByTimeAsync(PATIENCE - 1)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toHaveBeenCalledWith(null)
    expect([pickQuality(null, false, null), pickQuality('high', false, null), pickQuality(null, false, '')]).toEqual([LOW, HIGH, HIGH])
    expect(stopped).toHaveBeenCalledOnce()
    expect(ask).not.toHaveBeenCalled()
  })

  it('제때 답하면 그 이름을 쓰고, 기다리던 것을 거둔다', async () => {
    vi.useFakeTimers()
    const { hands } = hire()
    const name = graphics()
    hands[0]!.onmessage!({ data: 'Apple GPU' })
    expect(await name).toBe('Apple GPU')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('오류를 낸 일꾼은 답이 없는 것이 아니다: 여기서 이름을 다시 묻는다', async () => {
    vi.useFakeTimers()
    const { hands } = hire()
    const gl = { getExtension: (name: string) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : null), getParameter: () => 'Mali-G78' }
    let made: unknown = gl
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => made }) })
    const name = graphics()
    hands[0]!.onerror!()
    expect(await name).toBe('Mali-G78')
    // 다시 물어도 모르면 빈 글이다. null 은 끝내 답이 없던 기기만 받는다
    made = null
    const none = graphics()
    hands[1]!.onerror!()
    expect(await none).toBe('')
    expect(vi.getTimerCount()).toBe(0)
  })
})
