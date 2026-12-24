import type { Batch, Painter } from '../draw'
import type { Land } from '../land'
import { LOOKS } from '../models/bear'
import { GRAIN, lerp, smoothstep, type Baked, type V3 } from '../models/clay'
import { euler } from '../rig'

/** 곰의 털에서 튀는 나무껍질: 납작하고 끝이 찢긴 조각들. 저마다 크기 · 빛깔 · 도는 빠르기가 다르고, 떨어지면 땅에 눕는다 */

/** 위에서 본 조각의 테두리 (길이 쪽 x, 너비 쪽 z). 양 끝이 고르지 않게 찢겨 있다 */
const SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [[0.5, -0.06], [0.34, 0.02], [0.47, 0.12], [0.22, 0.2], [-0.1, 0.17], [-0.36, 0.23], [-0.3, 0.08], [-0.5, 0], [-0.33, -0.1], [-0.4, -0.2], [-0.05, -0.17], [0.28, -0.22]],
  [[0.42, 0.05], [0.3, 0.24], [0.05, 0.2], [-0.12, 0.33], [-0.38, 0.22], [-0.27, 0.06], [-0.46, -0.1], [-0.2, -0.28], [0.04, -0.2], [0.24, -0.32], [0.3, -0.12]],
  [[0.5, 0.1], [0.2, 0.13], [-0.14, 0.09], [-0.42, 0.15], [-0.36, 0.03], [-0.5, -0.07], [-0.12, -0.11], [0.12, -0.07], [0.36, -0.13], [0.33, 0]],
]
const THICK = 0.035
/** 껍질은 너비를 따라 둥글게 말려 있다 */
const CURL = 1.5

function shard(line: readonly (readonly [number, number])[], look: (typeof LOOKS)['bark']): Baked {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const dat: number[] = []
  const mat: number[] = []
  const idx: number[] = []
  const point = (x: number, y: number, z: number, n: V3, c: readonly number[]) => {
    pos.push(x, y - CURL * z * z, z)
    nor.push(...n)
    col.push(c[0]!, c[1]!, c[2]!)
    dat.push(1, 0, 0, 0.15)
    mat.push(GRAIN.bark, x * 2, z * 2, 0)
    return pos.length / 3 - 1
  }
  // 겉은 짙은 껍질, 안은 밝은 속살, 찢긴 가장자리는 가장 밝다
  for (const [up, c] of [[1, look.mid], [-1, look.tip]] as const) {
    const y = (up * THICK) / 2
    const mid = point(0, y, 0, [0, up, 0], c)
    const ring = line.map(([x, z]) => {
      const l = Math.hypot(1, 2 * CURL * z)
      return point(x, y, z, [0, up / l, (up * 2 * CURL * z) / l], c)
    })
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!
      idx.push(mid, ...(up > 0 ? [b, a] : [a, b]))
    })
  }
  line.forEach(([x, z], i) => {
    const [x2, z2] = line[(i + 1) % line.length]!
    const l = Math.hypot(x2 - x, z2 - z)
    const n: V3 = [(z2 - z) / l, 0, (x - x2) / l]
    const [a, b, c, d] = [point(x, THICK / 2, z, n, look.tip), point(x2, THICK / 2, z2, n, look.tip), point(x2, -THICK / 2, z2, n, look.tip), point(x, -THICK / 2, z, n, look.tip)]
    idx.push(a, b, c, a, c, d)
  })
  const f = (v: number[]) => new Float32Array(v)
  return { pos: f(pos), nor: f(nor), col: f(col), dat: f(dat), mat: f(mat), idx: new Uint32Array(idx) }
}

interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; own: number; spin: V3; turn: V3; size: number }
const CAP = 40

export class Chips {
  private readonly batches: Batch[]
  private list: Chip[] = []
  private made = 0

  constructor(
    painter: Painter,
    private readonly land: Pick<Land, 'height'>,
  ) {
    this.batches = SHAPES.map((s) => painter.batch(shard(s, LOOKS.bark), 'still', CAP, false))
  }

  /** (x, y, z)에서 그 빠르기로 튄다. 저마다의 생김새는 난수를 쓰지 않고 차례로 고른다 */
  toss(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    const own = (++this.made * 0.618034) % 1
    const other = (this.made * 0.754878) % 1
    this.list.push({ x, y, z, vx, vy, vz, t: 0, life, own, size: lerp(0.2, 0.46, other ** 1.6), turn: [own * 6, other * 6, own * 9], spin: [5 + 9 * other, 4 * (own - 0.5), 6 + 8 * own] })
  }

  step(dt: number) {
    for (const c of this.list) {
      c.t += dt
      const low = this.land.height(c.x, c.z) + 0.03
      if (c.y <= low && c.vy <= 0) {
        // 땅에 닿으면 조금 미끄러지다 눕는다
        c.y = low
        c.vy = 0
        const drag = Math.exp(-dt * 7)
        c.vx *= drag
        c.vz *= drag
        const lie = 1 - Math.exp(-dt * 14)
        for (const i of [0, 2] as const) c.turn[i] += (Math.round(c.turn[i] / Math.PI) * Math.PI + (c.own - 0.5) * 0.3 - c.turn[i]) * lie
      } else {
        c.vy -= 6 * dt
        // 납작해서 바람을 탄다
        c.vx *= Math.exp(-dt * 1.4)
        for (const i of [0, 1, 2] as const) c.turn[i] += c.spin[i] * dt
      }
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.z += c.vz * dt
    }
    this.list = this.list.filter((c) => c.t < c.life)
  }

  draw() {
    for (const b of this.batches) b.count = 0
    for (const c of this.list) {
      const b = this.batches[Math.floor(c.own * 997) % this.batches.length]!
      const i = b.next()
      if (i < 0) continue
      const s = c.size * (1 - smoothstep(c.life - 0.35, c.life, c.t))
      const m = euler(c.turn)
      b.mesh.instanceMatrix.array.set([m[0] * s, m[3] * s, m[6] * s, 0, m[1] * s, m[4] * s, m[7] * s, 0, m[2] * s, m[5] * s, m[8] * s, 0, c.x, c.y, c.z, 1], i * 16)
      // 짙은 밤빛에서 바랜 나뭇빛까지. 금빛으로 뜨지 않게 한다: 금빛은 책과 유물의 색이다
      const k = 0.75 + 0.6 * ((c.own * 7) % 1)
      b.tint.array.set([k, k * 0.98, k * 0.98, c.own], i * 4)
    }
    for (const b of this.batches) b.send()
  }
}
