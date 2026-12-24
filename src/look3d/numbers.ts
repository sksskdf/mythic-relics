import * as THREE from 'three'

import { HERO_NEAR } from './draw'
import { DEEP, Marks, RISE, SHAPE, type Hue, type Spot } from './marks'

/** 맞은 적의 머리 위로 튀어 오르는 피해 숫자. 빛의 판(marks.ts)에 한 자씩 그리므로 세상이 멈추면 함께 멈추고, 문서가 없어도 돈다 */

/** 갈무리11 굵은 숫자의 점. 글자마다 왼쪽부터 한 줄에 일곱 칸, 위에서 아래로 열 줄 */
const FACE = [
  '.#####. ####### ##..### ##..### ##..### ##..### ##..### ##..### ####### .#####.',
  '.##.... ###.... ###.... .##.... .##.... .##.... .##.... .##.... .##.... .##....',
  '.#####. ####### ##..### ##..### ...#### ..###.. .###... ###.... ####### #######',
  '.#####. ####### ##..### ..##### .###### ..##### ....### ##..### ####### .#####.',
  '..####. .#####. .#####. .#####. ######. ##.###. ####### ####### ...###. ...###.',
  '####### ####### ##..... #####.. ####### ####### ##..### ##..### ####### .#####.',
  '.#####. ####### ##..### #####.. ####### ####### ##..### ##..### ####### .#####.',
  '####### ####### ....### ...#### ...###. ..###.. ..###.. .###... .###... .###...',
  '.#####. ####### ##..### ####### ####### ####### ##..### ##..### ####### .#####.',
  '.#####. ####### ##..### ##..### ####### ####### .###### ##..### ####### .#####.',
]
/** 숫자 한 칸 (점): 글자 둘레에 짙은 테가 한 점씩 든다 */
const CELL = { w: 9, h: 12 }
/** 다음 글자까지 (점) */
const STEP = [8, 5, 8, 8, 8, 8, 8, 8, 8, 8]

/** 열 숫자를 가로로 늘어놓은 판: R 글자, G 둘레의 테까지 */
export function digits() {
  const [w, h] = [CELL.w * FACE.length, CELL.h]
  const data = new Uint8Array(w * h * 4)
  FACE.forEach((face, d) =>
    face.split(' ').forEach((row, y) =>
      [...row].forEach((dot, x) => {
        if (dot !== '#') return
        const at = (dx: number, dy: number) => ((y + 1 + dy) * w + d * CELL.w + x + 1 + dx) * 4
        data[at(0, 0)] = 255
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) data[at(dx, dy) + 1] = 255
      }),
    ),
  )
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** 한꺼번에 떠 있는 수. 유물이 준 작은 숫자는 그 가운데 몇만 뜬다 */
export const MOST = { all: 10, relic: 4 }
/** 유물이 준 피해, 베기, 치명타: 점 하나의 크기(미터) · 떠 있는 시간(초) · 빛깔. 1280×720에서 16 · 22 · 27px 글자다 */
const RANK = {
  relic: { dot: 0.028, life: 0.4, hue: [0.95, 0.78, 0.46] },
  blow: { dot: 0.039, life: 0.5, hue: [1.24, 1.27, 1.3] },
  crit: { dot: 0.048, life: 0.65, hue: [1.9, 1.2, 0.2] },
} as const satisfies Record<string, { dot: number; life: number; hue: Hue }>
export type Rank = keyof typeof RANK
/** 떠오르는 높이와 주인공에게서 비켜 가는 거리 (화면에서 잰 미터) */
const RISEN = 0.5
const ASIDE = 0.55
/** 숫자가 비켜 가는 주인공의 몸 (화면에서 잰 미터): 가로의 반, 발치에서 위로 */
const BODY = { half: 0.45, low: -0.1, high: 1.5 }

interface Pop {
  /** 다 떠올라 앉을 자리: 화면의 가로와 세로 (미터) */
  u: number
  v: number
  /** 비켜 온 쪽 (-1 ~ 1) */
  way: number
  z: number
  text: number[]
  amt: number
  rank: Rank
  t: number
}
const wide = (p: Pop) => p.text.reduce((sum, d) => sum + STEP[d]!, 0) * RANK[p.rank].dot * Marks.pen.value
const tall = (p: Pop) => CELL.h * RANK[p.rank].dot * Marks.pen.value
/** 땅의 자리와 높이를 화면의 가로 · 세로로 (미터) */
const flat = (at: Spot) => ({ u: at.x, v: at.y * RISE - at.z * DEEP })

export class Numbers {
  list: Pop[] = []

  constructor() {
    Marks.digits.value ??= digits()
  }

  /** 맞은 적의 머리(미터) 위로 띄운다. way 는 주인공에게서 멀어지는 가로 쪽 (-1 ~ 1), hero 는 주인공의 발치 */
  pop(at: Spot, way: number, amt: number, rank: Rank, hero: Spot) {
    const text = (n: number) => [...String(Math.round(n))].map(Number)
    const { u, v } = flat(at)
    const p: Pop = { u: u + way * ASIDE, v: v + RISEN, way, z: at.z, text: text(amt), amt, rank, t: 0 }
    // 앞이나 뒤에 선 적의 머리는 화면에서 주인공의 몸과 겹친다: 얼굴을 덮지 않게 옆으로 비킨다
    const body = flat(hero)
    const clear = BODY.half + wide(p) / 2
    if (Math.abs(p.u - body.u) < clear && p.v > body.v + BODY.low && p.v < body.v + BODY.high) p.u = body.u + (p.u < body.u ? -clear : clear)
    if (rank === 'relic') {
      // 유물이 한 자리에 잇달아 준 피해는 앞 숫자에 더한다
      const had = this.list.find((q) => q.rank === rank && q.t < 0.25 && Math.hypot(q.u - p.u, q.v - p.v) < 0.6)
      if (had) had.text = text((had.amt += amt))
      if (had || this.list.filter((q) => q.rank === rank).length >= MOST.relic) return
    }
    if (this.list.length >= MOST.all) {
      const small = this.list.findIndex((q) => q.rank === 'relic')
      if (small < 0 && rank === 'relic') return
      this.list.splice(Math.max(0, small), 1)
    }
    this.list.push(p)
    this.part(p)
  }
  /** 자리가 겹치는 앞 숫자를 위로 밀어 올린다 */
  private part(p: Pop) {
    for (const q of this.list) {
      const high = (tall(p) + tall(q)) / 2
      // 막 밀어 올린 것은 꼭 한 줄 위에 있다: 그것까지 겹쳤다고 보면 둘이 서로를 끝없이 민다
      if (q === p || Math.abs(q.v - p.v) > high - 1e-6 || Math.abs(q.u - p.u) > (wide(p) + wide(q)) / 2) continue
      q.v = p.v + high
      this.part(q)
    }
  }
  update(dt: number) {
    for (const p of this.list) p.t += dt
    this.list = this.list.filter((p) => p.t < RANK[p.rank].life)
  }

  draw(to: Marks) {
    // 선을 굵게 하는 화면에서는 판이 그만큼 넓어진다 (marks.ts 의 점 셰이더). 글자는 이미 pen 만큼 키우므로 그 몫을 덜어 둔다
    const pen = Marks.pen.value
    const extra = 0.12 * (pen - 1)
    for (const p of this.list) {
      const { dot: size, life, hue } = RANK[p.rank]
      const rise = 1 - (1 - Math.min(1, p.t / 0.16)) ** 2
      // 맞은 순간에는 작다가, 멈춤이 풀리면 커지며 튀어 올라 제 크기로 앉는다
      const dot = size * pen * (p.t < 0.06 ? 0.45 + (0.8 * p.t) / 0.06 : 1 + 0.25 * Math.max(0, 1 - (p.t - 0.06) / 0.08))
      const alpha = Math.min(1, 0.3 + p.t / 0.05) * (1 - Math.max(0, (p.t / life - 0.7) / 0.3) ** 2)
      let x = p.u - p.way * ASIDE * 0.7 * (1 - rise) - (p.text.reduce((sum, d) => sum + STEP[d]!, 0) * dot) / 2
      const y = (p.v - RISEN * (1 - rise) + p.z * DEEP) / RISE
      for (const d of p.text) {
        // 칸의 왼쪽 한 점은 테다
        to.add({ x: x + (CELL.w / 2 - 1) * dot, y, z: p.z, w: (CELL.w / 2) * dot - extra, h: (CELL.h / 2) * dot - extra, shape: [SHAPE.digit, d, 0, 0], hue, alpha, near: HERO_NEAR - 0.5 })
        x += STEP[d]! * dot
      }
    }
  }
}
