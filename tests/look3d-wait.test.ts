import { afterEach, describe, expect, it, vi } from 'vitest'
import { graphics, PATIENCE } from '../src/look3d/card'
import { LOW, HIGH, pickQuality } from '../src/look3d/quality'
import { along, Fill, FillBar, FULL } from '../src/look3d/fill'

/** 휴대폰에서 줄의 너비 (픽셀). 이보다 잘게 움직인 것은 보이지 않는다 */
const WIDE = 116

describe('숲이 서기를 기다리는 줄', () => {
  /** 처리기 둘에 묶은 크롬에서 걸린 만큼 (초): 고른 뒤 k 배로 느린 기기 */
  const run = (k: number, press = 0) => {
    const fill = new Fill(7.6)
    const seen: { t: number; k: number; real: number }[] = []
    const jobs: [number, () => void][] = [[press, () => fill.begin(press)]]
    const at = (t: number, act: (t: number) => void) => jobs.push([t * k, () => act(t * k)])
    at(2.6, (t) => fill.add(2.4, t))
    for (let i = 0; i < 20; i++) at(2.62 + i * 0.005, (t) => fill.add(0.02, t))
    const up = Math.max(3 * k, press + 0.05)
    jobs.push([up, () => fill.add(2.8, up)], [up + 0.3 * k, () => fill.last(up + 0.3 * k)])
    const ready = up + 1.5 * k
    jobs.push([ready, () => fill.end(ready)])
    jobs.sort((a, b) => a[0] - b[0])
    for (let t = 0; t < ready + FULL + 0.05; t += 1 / 60) {
      while (jobs.length && jobs[0]![0] <= t) jobs.shift()![1]()
      if (t >= press) seen.push({ t, k: along(fill.path, t), real: fill.real })
    }
    return { seen, ready }
  }

  it.each([[1, 0], [2.5, 0], [0.3, 0], [1, 5], [1, 1.5]])('%s배로 걸리는 기기에서 %s초에 골라도 뒤로 가지 않고, 0.7초 넘게 서 있지 않고, 숲이 선 뒤 곧 다 찬다', (k, press) => {
    const { seen, ready } = run(k, press)
    let moved = seen[0]!
    for (const s of seen) {
      expect(s.k).toBeGreaterThanOrEqual(moved.k - 1e-9)
      if ((s.k - moved.k) * WIDE >= 1) moved = s
      expect(s.t - moved.t, `${s.t.toFixed(2)}초, ${(s.k * 100).toFixed(1)}%`).toBeLessThan(0.7)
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
    const fill = new Fill(10)
    fill.begin(0)
    for (const [t, act] of [[1, () => fill.add(1, 1)], [2, () => fill.add(4, 2)], [2.2, () => fill.add(1, 2.2)], [3, () => fill.last(3)], [3.5, () => fill.add(1, 3.5)]] as const) {
      const old = fill.path
      act()
      for (let s = 0; s < 60; s += 0.05) expect(along(fill.path, t + s), `${t}초에 깐 길의 ${s.toFixed(2)}초 뒤`).toBeGreaterThanOrEqual(along(old, t + s) - 0.004)
    }
  })

  it.each([['Google Inc.', true], ['Apple Computer, Inc.', false]])('%s: 사파리에서는 steps 를 쓰지 않는다. 쓰면 본 줄기가 붙들린 동안 줄도 선다', (vendor, stepped) => {
    vi.stubGlobal('navigator', { vendor })
    const animate = vi.fn((_: { easing: string }[]) => ({ cancel() {} }))
    const line = new FillBar({ style: { setProperty() {} }, querySelector: () => ({ animate }) } as unknown as HTMLElement, new Fill(4))
    line.begin()
    line.add(1)
    line.last()
    expect(animate).toHaveBeenCalledTimes(3)
    for (const [frames] of animate.mock.calls) for (const f of frames) expect(f.easing.startsWith('steps')).toBe(stepped)
    vi.unstubAllGlobals()
  })

  it('화면에는 끝까지 가는 움직임 하나를 깔고, 깐 시각에 맞춰 둔다. 읽어 주는 기기에는 실제로 끝난 만큼을 알린다', async () => {
    const made: { frames: { transform: string; offset: number }[]; startTime?: number; cancel: () => void; gone?: boolean }[] = []
    const style = new Map<string, string>()
    const bar = { animate: (frames: never) => (made.push({ frames, cancel() { this.gone = true } }), made.at(-1)) }
    vi.stubGlobal('requestAnimationFrame', (go: () => void) => go())
    const note = { style: { setProperty: (k: string, v: string) => style.set(k, v) }, querySelector: () => bar } as unknown as HTMLElement
    const line = new FillBar(note, new Fill(4))
    line.begin()
    line.add(1)
    expect(style.get('--came')).toBe('0.25')
    expect(made.map((m) => !!m.gone)).toEqual([true, false])
    const { frames, startTime } = made.at(-1)!
    expect(startTime).toBeGreaterThan(0)
    expect(frames.at(-1)!.offset).toBe(1)
    expect(frames.every((f, i) => !i || f.offset > frames[i - 1]!.offset)).toBe(true)
    await line.end()
    expect(made.at(-1)!.frames.at(-1)!.transform).toBe('translateX(0.00%)')
    expect(style.get('--came')).toBe('1')
    vi.unstubAllGlobals()
  })
})

describe('그래픽 카드의 이름을 알아 오는 일꾼', () => {
  const hire = () => {
    const hands: { onmessage?: (e: { data: string | null }) => void; terminate: () => void }[] = []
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
    expect(PATIENCE).toBeLessThanOrEqual(8000)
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
})
