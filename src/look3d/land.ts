import * as THREE from 'three'

import { CELL, MAP_H, REGION_W, regionX0, type WorldMap } from '../game/map'
import type { Batch, Painter } from './draw'
import { SLIM_FROM, TALLEST, TREES } from './models'
import { noise, rng, smoothstep } from './models/clay'

/** 규칙의 지도에서 땅과 숲을 세운다: 걸을 수 있는 칸은 흙길, 막힌 칸은 숲. 토막으로 나눠 두고 화면에 걸친 것만 그린다 */

/** 규칙의 길이 1이 몇 미터인가 */
export const METER = 0.052
const SIN = Math.sin((35 * Math.PI) / 180)
/** 키 1미터가 화면에서 뒤쪽 땅을 몇 미터 가리나 (35도로 내려다본다) */
const COVER = 1 / Math.tan((35 * Math.PI) / 180)

/** 화면에 보이는 넓이와 적이 나타나는 거리. 길쭉한 휴대폰은 가로 195, 넓은 컴퓨터는 480 (규칙의 길이). pen 은 작게 보이는 화면에서 테와 선을 굵게 할 배수 (1280×720이 1) */
export function viewOf(w: number, h: number) {
  const aspect = w / h
  const k = Math.max(0, Math.min(1, (aspect - 390 / 844) / (16 / 9 - 390 / 844)))
  const wide = 195 + (480 - 195) * k
  const deep = wide / aspect / SIN
  return { half: { x: (wide / 2) * METER, z: (deep / 2) * METER }, spawn: Math.round(Math.hypot(wide, deep) / 2 + 14), pen: Math.max(1, Math.min(1.6, wide / w / (480 / 1280))) }
}

const PLOT = 8
const GROUND_STEP = 0.4
/** 세워 두는 범위 (미터, 지역의 서쪽 끝 · 지도의 가운데가 0). 주인공이 갈 수 있는 끝에 서도 화면이 다 찬다 */
const AREA = { x0: -24, x1: REGION_W * METER + 8, z0: -48, z1: 64 }

/** 토막 하나에 선 한 가지 모델들: 자리마다 행렬 16, 색과 난수 4 */
interface Lot {
  matrix: number[]
  tint: number[]
}
interface Plot {
  x: number
  z: number
  lots: Map<string, Lot>
}
export interface Trunk {
  x: number
  z: number
  height: number
}

/** 나무는 화면 아래 바깥에 서도 우듬지가 걸치고, 왼쪽 바깥에 서도 그림자가 든다 */
const MARGIN = {
  tree: { west: 9, east: 2.5, north: 3.5, south: TALLEST * COVER + 2 },
  low: { west: 1, east: 1, north: 1, south: 1.5 },
}

export class Land {
  readonly plots: Plot[] = []
  readonly trunks: Trunk[] = []
  private readonly x0: number
  /** 칸마다 그 줄부터 위쪽으로 처음 나오는 길의 줄. 길이 없으면 -Infinity */
  private readonly north: Float32Array

  constructor(
    private readonly map: WorldMap,
    region: number,
    /** 풀 · 지푸라기를 얼마나 남기나 (0~1) */
    private readonly thick = 1,
  ) {
    this.x0 = regionX0(region)
    this.north = new Float32Array(map.walk.length)
    map.walk.forEach((v, k) => (this.north[k] = v ? Math.floor(k / map.cols) : (this.north[k - map.cols] ?? -Infinity)))
    for (let z = AREA.z0; z < AREA.z1; z += PLOT) for (let x = AREA.x0; x < AREA.x1; x += PLOT) this.plots.push({ x, z, lots: new Map() })
    this.plant()
    this.litter()
  }

  /** 규칙의 자리 → 미터 */
  at(x: number, y: number) {
    return { x: (x - this.x0) * METER, z: (y - MAP_H / 2) * METER }
  }
  /** 미터 → 규칙의 몇째 칸 · 몇째 줄인가. 칸의 가운데가 정수다 */
  private col(x: number) {
    return (this.x0 * METER + x) / (CELL * METER) - 0.5
  }
  private row(z: number) {
    return ((MAP_H / 2) * METER + z) / (CELL * METER) - 0.5
  }
  /** 규칙의 표를 바로 읽는다: 길이면 1, 숲이거나 지도 밖이면 0 */
  private walk(i: number, j: number) {
    const { cols, rows, walk } = this.map
    return i < 0 || j < 0 || i >= cols || j >= rows ? 0 : walk[j * cols + i]!
  }
  /** 길이면 1, 숲이면 0. 칸의 가운데끼리 이어 가장자리가 비스듬하다 */
  open(x: number, z: number) {
    const u = this.col(x)
    const v = this.row(z)
    const i = Math.floor(u)
    const j = Math.floor(v)
    const f = u - i
    const g = v - j
    return (this.walk(i, j) * (1 - f) + this.walk(i + 1, j) * f) * (1 - g) + (this.walk(i, j + 1) * (1 - f) + this.walk(i + 1, j + 1) * f) * g
  }
  height(x: number, z: number) {
    return (noise(x * 0.32 + 90, 0, z * 0.32 + 90, 9) - 0.5) * 0.3 + (noise(x * 1.1 + 90, 0, z * 1.1 + 90, 10) - 0.5) * 0.06
  }
  /** 흙이 드러난 정도: 길의 가장자리를 조금 헝클어 놓는다 */
  soil(x: number, z: number) {
    return smoothstep(0.25, 0.75, this.open(x, z) + (noise(x * 0.6 + 97, 2, z * 0.6 + 90, 8) - 0.5) * 0.4)
  }
  /** (x, z)에 선 것이 뒤쪽 길을 가리지 않으려면 얼마까지 클 수 있나 (미터) */
  headroom(x: number, z: number) {
    const far = TALLEST * 2 * COVER
    // 세 자리가 걸치는 칸에 처음 길이 나오는 줄까지는 물을 것 없이 숲이다. 거의 모든 걸음이 그렇다
    const { cols, rows } = this.map
    const from = Math.min(rows - 1, Math.floor(this.row(z)) + 1)
    let road = -Infinity
    for (let i = Math.max(0, Math.floor(this.col(x - 0.9))); i < cols && i <= this.col(x + 0.9) + 1; i++) road = Math.max(road, this.north[from * cols + i] ?? -Infinity)
    let d = 0
    while (d < far && this.row(z - d) >= road + 1) d += 0.4
    while (d < far && [-0.9, 0, 0.9].every((dx) => this.open(x + dx, z - d) < 0.25)) d += 0.4
    return d / COVER
  }

  private put(model: string, x: number, z: number, sink: number, yaw: number, size: number, tint: readonly number[], seed: number, tilt = 0) {
    const i = Math.floor((x - AREA.x0) / PLOT)
    const j = Math.floor((z - AREA.z0) / PLOT)
    const cols = Math.ceil((AREA.x1 - AREA.x0) / PLOT)
    const plot = i >= 0 && i < cols ? this.plots[j * cols + i] : undefined
    if (!plot) return
    let lot = plot.lots.get(model)
    if (!lot) plot.lots.set(model, (lot = { matrix: [], tint: [] }))
    const c = Math.cos(yaw) * size
    const s = Math.sin(yaw) * size
    lot.matrix.push(c, tilt * size, -s, 0, -tilt * c, size, tilt * s, 0, s, 0, c, 0, x, this.height(x, z) - sink, z, 1)
    lot.tint.push(tint[0]!, tint[1]!, tint[2]!, seed)
  }

  /** 막힌 칸에 나무를 심는다. 뒤쪽 길을 가릴 자리(길의 아래쪽)는 낮은 돌만 둔다 */
  private plant() {
    const R = rng(23)
    const step = 1.7
    for (let gz = AREA.z0; gz < AREA.z1; gz += step)
      for (let gx = AREA.x0; gx < AREA.x1; gx += step) {
        const x = gx + (R() - 0.5) * step * 0.9
        const z = gz + (R() - 0.5) * step * 0.9
        const [pick, yaw, size, seed] = [R(), R() * Math.PI * 2, R(), R()]
        if (this.open(x, z) > 0.12) continue
        const room = this.headroom(x, z)
        const deep = room > TALLEST
        const i = deep ? Math.floor(pick * SLIM_FROM) : SLIM_FROM + Math.floor(pick * 8)
        const tree = TREES[i]
        if (tree && tree.height * 1.2 < room) {
          const k = 0.88 + size * 0.2
          // 길 아래쪽에 선 것은 우듬지가 화면에 걸친다: 길에 가까울수록 어둡게 물러나 있다
          const lit = 0.22 + 0.42 * smoothstep(TALLEST * 1.2, TALLEST * 1.95, room)
          this.put(`tree${i}`, x, z, 0, yaw, k, [lit, lit * 1.07, lit * 1.17], seed)
          this.trunks.push({ x, z, height: tree.height * k })
        } else if (pick < 0.5) this.put(`stone${1 + Math.floor(seed * 4)}`, x, z, 0.08, yaw, Math.min(1.7, 0.7 + room * 0.25) * (0.4 + size * size * 0.9), [0.42, 0.5, 0.5], seed)
      }
  }

  /** 풀 · 지푸라기 · 가랑잎을 흩뿌린다. 풀은 숲에 빽빽하고 길에는 드물다. 나무가 없는 길 아래쪽에는 큰 포기로 덤불을 이룬다 */
  private litter() {
    const R = rng(17)
    const area = (AREA.x1 - AREA.x0) * (AREA.z1 - AREA.z0)
    const spot = () => [AREA.x0 + R() * (AREA.x1 - AREA.x0), AREA.z0 + R() * (AREA.z1 - AREA.z0)] as const
    for (let i = 0; i < area * 2.8; i++) {
      const [x, z] = spot()
      const bare = this.soil(x, z)
      const kept = R() < this.thick
      if (!kept || R() < bare * 0.97 || noise(x * 0.42 + 93, 4, z * 0.42 + 90, 12) < 0.5) continue
      const room = bare > 0.1 ? 0 : this.headroom(x, z)
      const bush = room > 0.9 && room < TALLEST ? 0.9 * R() : 0
      this.put(`grass${i % 4}`, x, z, 0.02, R() * Math.PI * 2, 0.8 + R() * 0.6 + bush, [0.4, 0.48, 0.56], R())
    }
    for (let i = 0; i < area * 0.35 * this.thick; i++) {
      const [x, z] = spot()
      this.put(R() < 0.55 ? 'straw' : `leaf${i % 3}`, x, z, -0.02, R() * Math.PI * 2, 0.85 + R() * 0.7, [0.55, 0.58, 0.62], R(), (R() - 0.5) * 0.5)
    }
  }

  /** (cx, cz)를 가운데에 둔 화면에 걸치는 토막들 */
  *near(cx: number, cz: number, half: { x: number; z: number }, tall: boolean) {
    const m = tall ? MARGIN.tree : MARGIN.low
    for (const p of this.plots) if (p.x < cx + half.x + m.east && p.x + PLOT > cx - half.x - m.west && p.z < cz + half.z + m.south && p.z + PLOT > cz - half.z - m.north) yield p
  }

  /** 토막 하나의 땅 */
  groundOf(p: Plot) {
    const n = Math.round(PLOT / GROUND_STEP)
    const pos: number[] = []
    const nor: number[] = []
    const soil: number[] = []
    const idx: number[] = []
    const e = 0.2
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const x = p.x + i * GROUND_STEP
        const z = p.z + j * GROUND_STEP
        const dx = (this.height(x - e, z) - this.height(x + e, z)) / (2 * e)
        const dz = (this.height(x, z - e) - this.height(x, z + e)) / (2 * e)
        const l = Math.hypot(dx, 1, dz)
        const bare = this.soil(x, z)
        pos.push(x, this.height(x, z), z)
        nor.push(dx / l, 1 / l, dz / l)
        soil.push(bare, (1 - bare) * noise(x * 0.35 + 94, 3, z * 0.35 + 90, 21) * 1.5)
        if (i < n && j < n) {
          const a = j * (n + 1) + i
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2)
        }
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('soil', new THREE.Float32BufferAttribute(soil, 2))
    g.setIndex(idx)
    return g
  }

  /** 막힌 칸을 땅에 겹쳐 그릴 그림 (?walls). 칸 하나가 화소 하나다 */
  walls() {
    const { cols, rows, walk } = this.map
    const texture = new THREE.DataTexture(walk.map((v) => v * 255), cols, rows, THREE.RedFormat)
    texture.unpackAlignment = 1
    texture.needsUpdate = true
    const from = this.at(0, 0)
    return { texture, area: new THREE.Vector4(from.x, from.z, cols * CELL * METER, rows * CELL * METER) }
  }

  /** 심은 것들의 묶음을 만든다. 땅은 숲을 둘러볼 때 깐다 */
  build(painter: Pick<Painter, 'ground'>, batch: (model: string, cap: number, casts: boolean) => Batch) {
    const totals = new Map<string, number>()
    for (const p of this.plots) for (const [k, l] of p.lots) totals.set(k, (totals.get(k) ?? 0) + l.tint.length / 4)
    return new Forest(this, painter, new Map([...totals].map(([k, n]) => [k, batch(k, n, k.startsWith('tree'))])))
  }
}

/** 화면에 걸친 토막의 것만 묶음에 채운다 */
export class Forest {
  private shown = ''
  /** 아직 땅을 깔지 않은 토막. 켤 때 지역을 다 깔면 느린 기기에서 0.4초가 든다 */
  private readonly bare: Set<Plot>
  constructor(
    private readonly land: Land,
    private readonly painter: Pick<Painter, 'ground'>,
    private readonly batches: Map<string, Batch>,
  ) {
    this.bare = new Set(land.plots)
  }
  /** 화면에 걸친 땅은 바로 깔고, 곧 걸칠 땅은 한 번에 하나씩 미리 깐다 */
  private pave(cx: number, cz: number, half: { x: number; z: number }) {
    const lay = (p: Plot) => this.bare.delete(p) && this.painter.ground(this.land.groundOf(p))
    for (const p of this.land.near(cx, cz, half, false)) lay(p)
    for (const p of this.land.near(cx, cz, { x: half.x + PLOT, z: half.z + PLOT }, false)) if (this.bare.has(p)) return lay(p)
  }
  look(cx: number, cz: number, half: { x: number; z: number }) {
    if (this.bare.size) this.pave(cx, cz, half)
    const low = [...this.land.near(cx, cz, half, false)]
    const tall = [...this.land.near(cx, cz, half, true)]
    const key = [low, tall].map((l) => l.map((p) => `${p.x},${p.z}`).join(' ')).join('|')
    if (key === this.shown) return
    this.shown = key
    for (const [model, b] of this.batches) {
      b.count = 0
      for (const p of model.startsWith('tree') ? tall : low) {
        const lot = p.lots.get(model)
        if (!lot) continue
        b.mesh.instanceMatrix.array.set(lot.matrix, b.count * 16)
        b.tint.array.set(lot.tint, b.count * 4)
        b.count += lot.tint.length / 4
      }
      b.send()
    }
  }
}
