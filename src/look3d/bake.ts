import { MODELS } from './models'
import { bear } from './models/bear'
import type { Baked } from './models/clay'

/** 켤 때 모델을 빚는 워커. 이름을 받아 다 빚은 점들을 돌려준다 */

/** 작은 칸마다 방향이 비슷한 점들을 하나로 모은다. 조각이 다르면 섞지 않는다 (따로 날아가야 한다) */
function gather(o: Baked, cell: number): Baked {
  const n = o.pos.length / 3
  const to = new Int32Array(n)
  const groups = new Map<string, number>()
  const first: number[] = []
  const count: number[] = []
  for (let i = 0; i < n; i++) {
    const at = (k: number) => Math.round(o.pos[i * 3 + k]! / cell)
    const side = (k: number) => (o.nor[i * 3 + k]! > 0 ? 1 : 0)
    const key = `${at(0)},${at(1)},${at(2)},${side(0)}${side(1)}${side(2)},${o.mat[i * 4]},${o.piece?.[i * 4 + 3] ?? 0}`
    let g = groups.get(key)
    if (g === undefined) {
      g = first.length
      groups.set(key, g)
      first.push(i)
      count.push(0)
    }
    to[i] = g
    count[g]!++
  }
  const mean = (from: Float32Array, size: number) => {
    const out = new Float32Array(first.length * size)
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[to[i]! * size + k]! += from[i * size + k]! / count[to[i]!]!
    return out
  }
  // 결의 자리와 조각은 섞으면 뜻이 없어지므로 첫 점의 것을 쓴다
  const keep = (from: Float32Array, size: number) => Float32Array.from({ length: first.length * size }, (_, i) => from[first[Math.floor(i / size)]! * size + (i % size)]!)
  const idx: number[] = []
  const seen = new Set<number>()
  for (let t = 0; t < o.idx.length; t += 3) {
    const [a, b, c] = [to[o.idx[t]!]!, to[o.idx[t + 1]!]!, to[o.idx[t + 2]!]!]
    if (a === b || b === c || a === c) continue
    // 겹쳐진 면은 하나만 남긴다
    const [i, j, k] = [a, b, c].sort((m, n) => m - n) as [number, number, number]
    const key = (i * first.length + j) * first.length + k
    if (seen.has(key)) continue
    seen.add(key)
    idx.push(a, b, c)
  }
  return { pos: mean(o.pos, 3), nor: mean(o.nor, 3), col: mean(o.col, 3), dat: mean(o.dat, 4), mat: keep(o.mat, 4), ...(o.piece ? { piece: keep(o.piece, 4) } : {}), idx: new Uint32Array(idx) }
}

addEventListener('message', (e: MessageEvent<{ name: string; coarse: number }>) => {
  const { name, coarse } = e.data
  // 곰은 뼈를 따라 움직여서 다른 모델과 빚는 길이 다르다
  const { make, gather: cell } = name === 'bear' ? { make: () => ({ bake: () => bear() }), gather: 0 } : MODELS[name]!
  const raw = make().bake()
  const baked = cell ? gather(raw, cell * coarse) : raw
  postMessage({ name, baked }, { transfer: Object.values(baked).map((a: Float32Array | Uint32Array) => a.buffer) })
})
