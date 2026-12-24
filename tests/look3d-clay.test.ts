import { describe, expect, it, vi } from 'vitest'
import { MODELS } from '../src/look3d/models'
import { atLeast, ball, block, carve, Clay, join, lumpy, measure, place, rng, rod, slopes, spots, type Baked, type Solid, type Spots, type V3 } from '../src/look3d/models/clay'
import { join as sparse, ring, slope } from '../src/look3d/models/doll'
import { PARTS } from '../src/look3d/models/hero'

const rand = rng(295)
const some = (a: number, b: number) => a + (b - a) * rand()
/** 덩어리의 상자 안팎에 뭉쳐 있는 점들 */
function crowd({ box: b }: Solid, n: number, wide: number, out: number): Spots {
  const at = spots(n)
  const [x, y, z] = [0, 1, 2].map((k) => some(b[k]! - out, b[k + 3]! + out)) as V3
  for (let i = 0; i < n; i++) {
    at.x[i] = x + some(-wide, wide)
    at.y[i] = y + some(-wide, wide)
    at.z[i] = z + some(-wide, wide)
  }
  return at
}
const crowds = (s: Solid) => [0.003, 0.02, 0.08, 0.3].flatMap((wide) => [0, 0.05, 0.6].map((out) => crowd(s, Math.ceil(some(0, 200)), wide, out)))
const one = (s: Solid, at: Spots) => Array.from({ length: at.n }, (_, i) => s.d(at.x[i]!, at.y[i]!, at.z[i]!))
/** 모델 하나가 붙이는 덩어리들. 붙이기만 하고 면은 뽑지 않는다 */
function solids(make: () => unknown) {
  const [add, tube, bake] = [vi.spyOn(Clay.prototype, 'add'), vi.spyOn(Clay.prototype, 'tube').mockReturnValue(), vi.spyOn(Clay.prototype, 'bake')]
  bake.mockReturnValue({ ...Object.fromEntries(['pos', 'nor', 'col', 'dat', 'mat'].map((k) => [k, new Float32Array(0)])), idx: new Uint32Array(0) } as unknown as Baked)
  make()
  const list = add.mock.calls.map(([s]) => s)
  for (const spy of [add, tube, bake]) spy.mockRestore()
  return list
}
/** 손으로 섞어 본 것들: 닿을 듯 말 듯 떨어뜨려 놓고 잇고, 파고, 주무르고, 돌린다 */
const mixed = () => {
  const spot = (): V3 => [some(-0.4, 0.4), some(-0.4, 0.4), some(-0.4, 0.4)]
  const size = () => some(0.02, 0.15)
  const bit = () => [() => ball(...spot(), size(), size(), size()), () => rod(spot(), size(), spot(), size()), () => block(...spot(), size(), size(), size(), 0.01), () => ring(size() * 2, size() * 0.3)][Math.floor(rand() * 4)]!()
  const bits = (n: number) => Array.from({ length: n }, bit)
  return [
    ...bits(8),
    join(0.05, ...bits(6)),
    sparse(0.03, ...bits(9)),
    lumpy(join(0.04, ...bits(4)), 0.012, 9, 3),
    carve(0.03, sparse(0.05, ...bits(4)), ...bits(3)),
    place(sparse(0.02, lumpy(bit(), 0.01, 14, 1), carve(0.02, bit(), bit()), ...bits(3)), spot(), [some(-3, 3), some(-3, 3), some(-3, 3)]),
  ]
}

describe('점토 빚기', { timeout: 60_000 }, () => {
  it('점을 한 묶음씩 재어도 하나씩 잰 것과 마지막 자리까지 같다: 숲 · 적 · 주인공의 모든 덩어리', () => {
    const all = [...Object.entries(MODELS), ...Object.entries(PARTS)].flatMap(([name, { make }]) => solids(make).map((s, i) => [`${name}의 ${i}째`, s] as const))
    expect(all.length).toBeGreaterThan(90)
    for (const [name, s] of [...all, ...Array.from({ length: 12 }, mixed).flatMap((list) => list.map((s, i) => [`섞은 것 ${i}`, s] as const))])
      for (const at of crowds(s)) expect([...measure(s, at)], name).toEqual(one(s, at))
  })

  it('상자에서 멀면 재지 않고 건너뛰는데, 그 어림은 참값을 넘지 않는다', () => {
    let told = 0
    for (const s of Array.from({ length: 60 }, mixed).flat())
      for (const at of crowds(s)) {
        const [x, y, z] = [at.x, at.y, at.z].map((a) => [Math.min(...a), Math.max(...a)] as const)
        const low = atLeast(s, [x![0], y![0], z![0], x![1], y![1], z![1]])
        if (low > -Infinity) told++
        expect(low).toBeLessThanOrEqual(Math.min(...one(s, at)) + 1e-12)
      }
    expect(told).toBeGreaterThan(1000)
    // 정말로 건너뛴다
    const far = ball(2, 0, 0, 0.1)
    const all = vi.spyOn(far, 'all')
    for (const s of [join(0.05, ball(0, 0, 0, 0.1), far), sparse(0.05, ball(0, 0, 0, 0.1), far), carve(0.05, ball(0, 0, 0, 0.1), far)]) measure(s, crowd(ball(0, 0, 0, 0.1), 100, 0.05, 0))
    expect(all).not.toHaveBeenCalled()
  })

  it('표면이 향하는 쪽도 하나씩 잰 것과 같다', () => {
    for (const s of mixed())
      for (const at of crowds(s)) {
        const { dir } = slopes(s, at, 0.004)
        expect([...dir]).toEqual(Array.from({ length: at.n }, (_, i) => slope(s, [at.x[i]!, at.y[i]!, at.z[i]!])).flat())
      }
  })
})
