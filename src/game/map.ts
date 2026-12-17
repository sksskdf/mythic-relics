import { depthDef, type FoeKind } from '../data/world'

/**
 * 하나로 이어진 세계. 왼쪽 끝 마을(성소와 제단)에서 오른쪽으로 지역이 줄지어 이어진다.
 * 지역마다 입구에 성소, 굽은 길을 따라 적 무리, 끝에 수호자의 터, 그 너머에 닫힌 문이 있다.
 * 그림을 모른다: 봇과 테스트가 이 지도로 그대로 돈다. 같은 씨앗이면 늘 같은 세계.
 */

/** 걸을 수 있는 곳을 적는 칸 크기 (픽셀) */
export const CELL = 16
export const TOWN_W = 720
export const REGION_W = 1800
export const MAP_H = 960
/** 지역 수: 다섯 겉모습을 두 바퀴 돈다 (여섯째부터는 「…2층」) */
export const REGION_COUNT = 10
export const MAP_W = TOWN_W + REGION_COUNT * REGION_W
const MID = MAP_H / 2

export interface Pack {
  id: number
  region: number
  x: number
  y: number
  kinds: FoeKind[]
  /** 지역 안에서 얼마나 깊이 들어왔나 (0~1): 적이 조금씩 단단해진다 */
  p: number
  /** 이 무리의 정예가 유물을 지니고 있다 (지역마다 하나) */
  relic?: boolean
}
/** 숨은 유적: 곁길 끝의 돌 터. 들어서면 시험(적 두 물결)이 시작되고, 이기면 유물이 나온다 */
export interface Ruin {
  id: number
  region: number
  x: number
  y: number
  r: number
}
/** 보물 숲: 길에서 빠진 막다른 숲의 상자 (지키는 무리를 쓰러뜨리면 열린다) */
export interface Chest {
  id: number
  region: number
  x: number
  y: number
}
/** 마을 꾸밈 자리 (마을 성소에서 떨어진 거리): 모닥불·통나무·천막 셋 */
export const TOWN_DECO: readonly (readonly [number, number])[] = [
  [-112, 4],
  [-112, 24],
  [-214, 6],
  [66, 100],
  [116, 112],
]
/** 마을 시설: 가까이 가면 그 시설의 창이 열린다 */
export type FacilityId = 'altar' | 'forge' | 'hall' | 'chest'
export interface Facility {
  id: FacilityId
  x: number
  y: number
}
/** 성소: 지역 입구의 제단. 0번은 마을 */
export interface Shrine {
  region: number
  x: number
  y: number
}
/** 수호자의 터 */
export interface Lair {
  region: number
  x: number
  y: number
  r: number
}
/** 지역 끝의 문: 그 지역 수호자를 이기면 열린다 */
export interface Gate {
  region: number
  x: number
  y: number
  /** 막는 상자 (반 너비·반 높이) */
  hw: number
  hh: number
}
/** 들어서면 둘레에서 적이 에워싸는 곳 (목숨마다 한 번) */
export interface Ambush {
  id: number
  region: number
  x: number
  y: number
  r: number
}

export interface WorldMap {
  w: number
  h: number
  cols: number
  rows: number
  /** 1이면 걸을 수 있다 */
  walk: Uint8Array
  /** 마을에서 마지막 지역 끝까지 길 (지역마다 성소 → 터 → 문) */
  route: [number, number][]
  shrines: Shrine[]
  lairs: Lair[]
  gates: Gate[]
  packs: Pack[]
  ambushes: Ambush[]
  ruins: Ruin[]
  /** 비밀 신단: 수풀에 가린 좁은 길 끝. 시련의 정예를 이기면 신의 불씨와 보상 */
  secrets: Ruin[]
  chests: Chest[]
  facilities: Facility[]
}

export const regionX0 = (r: number) => (r <= 0 ? 0 : TOWN_W + (r - 1) * REGION_W)
export const regionOf = (x: number) => (x < TOWN_W ? 0 : Math.min(REGION_COUNT, 1 + Math.floor((x - TOWN_W) / REGION_W)))
export const regionName = (r: number) => (r <= 0 ? '모닥불 마을' : r <= 10 ? depthDef(r).name : `${depthDef(r).name} ${Math.ceil(r / 10)}층`)

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 점들을 부드럽게 잇는다 (카트멀-롬, step 픽셀마다 한 점) */
function smooth(pts: [number, number][], step = 8): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!
    const p1 = pts[i]!
    const p2 = pts[i + 1]!
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let k = 0; k < n; k++) {
      const t = k / n
      const t2 = t * t
      const t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  out.push(pts[pts.length - 1]!)
  return out
}

export function buildMap(seed = 7): WorldMap {
  const rand = rng(seed)
  const cols = Math.ceil(MAP_W / CELL)
  const rows = Math.ceil(MAP_H / CELL)
  const walk = new Uint8Array(cols * rows)
  const carve = (x: number, y: number, r: number, ry = r) => {
    const c0 = Math.max(0, Math.floor((x - r) / CELL))
    const c1 = Math.min(cols - 1, Math.floor((x + r) / CELL))
    const r0 = Math.max(1, Math.floor((y - ry) / CELL))
    const r1 = Math.min(rows - 2, Math.floor((y + ry) / CELL))
    for (let cy = r0; cy <= r1; cy++)
      for (let cx = c0; cx <= c1; cx++) {
        const dx = (cx * CELL + CELL / 2 - x) / r
        const dy = (cy * CELL + CELL / 2 - y) / ry
        if (dx * dx + dy * dy <= 1) walk[cy * cols + cx] = 1
      }
  }
  const carveLine = (line: [number, number][], w0: number, w1: number) => {
    let ph = rand() * 10
    for (let i = 0; i < line.length; i++) {
      const [x, y] = line[i]!
      ph += 0.035 + rand() * 0.02
      carve(x, y, w0 + (w1 - w0) * (0.5 + 0.5 * Math.sin(ph) * Math.sin(ph * 0.37 + 1)))
    }
  }

  const TX = 330
  const shrines: Shrine[] = [{ region: 0, x: TX, y: MID }]
  const lairs: Lair[] = []
  const gates: Gate[] = []
  const packs: Pack[] = []
  const ambushes: Ambush[] = []
  const route: [number, number][] = []
  const ruins: Ruin[] = []
  const secrets: Ruin[] = []
  const chests: Chest[] = []
  // 마을 시설: 제단을 가운데 두고 둘러선다 (대장간 왼쪽 위, 신들의 전당 오른쪽 위, 보관함 왼쪽 아래)
  const facilities: Facility[] = [
    { id: 'altar', x: TX, y: MID },
    { id: 'forge', x: TX - 150, y: MID - 110 },
    { id: 'hall', x: TX + 140, y: MID - 120 },
    { id: 'chest', x: TX - 140, y: MID + 104 },
  ]

  // 마을: 넓은 빈터와 동쪽으로 난 길
  carve(TX, MID, 290, 220)
  const townRoad = smooth([
    [TX, MID],
    [TX + 230, MID + 24],
    [TOWN_W + 10, MID],
  ])
  carveLine(townRoad, 40, 54)
  route.push(...townRoad)

  let packId = 1
  // 마을 동쪽 어귀의 약한 무리: 시작하고 몇 초 안에 첫 싸움이 나게
  packs.push({ id: packId++, region: 1, x: TOWN_W - 110, y: MID + 14, kinds: ['grunt', 'grunt', 'grunt', 'grunt', 'runner'], p: 0 })
  for (let r = 1; r <= REGION_COUNT; r++) {
    const x0 = regionX0(r)
    const sx = x0 + 110
    shrines.push({ region: r, x: sx, y: MID })
    carve(sx, MID, 84, 76)
    // 굽은 길: 300픽셀마다 높낮이를 바꾼다
    const ctrl: [number, number][] = [
      [x0 - 10, MID],
      [sx, MID],
    ]
    let y = MID
    for (let x = x0 + 360; x < x0 + REGION_W - 380; x += 250 + rand() * 90) {
      y = Math.max(190, Math.min(MAP_H - 190, y + (rand() - 0.5) * 420))
      ctrl.push([x, y])
    }
    const ly = Math.max(260, Math.min(MAP_H - 260, MID + (rand() - 0.5) * 300))
    const lair: Lair = { region: r, x: x0 + REGION_W - 230, y: ly, r: 150 }
    ctrl.push([lair.x, lair.y], [x0 + REGION_W - 40, MID], [x0 + REGION_W + 20, MID])
    const line = smooth(ctrl)
    carveLine(line, 46, 78)
    route.push(...line)
    lairs.push(lair)
    carve(lair.x, lair.y, lair.r, lair.r * 0.8)
    gates.push({ region: r, x: x0 + REGION_W, y: MID, hw: 10, hh: 64 })

    // 길가 빈터 (싸움터): 조절점마다
    const fights = ctrl.slice(2, -3)
    for (const [cx, cy] of fights) carve(cx, cy, 84 + rand() * 40, 70 + rand() * 30)

    // 무리: 성소 뒤부터 터 앞까지 길을 따라
    const along = line.filter(([x]) => x > sx + 160 && x < lair.x - 190)
    let gap = 0
    for (let i = 0; i < along.length; i++) {
      gap -= 8
      if (gap > 0) continue
      gap = 110 + rand() * 50
      const [px, py] = along[i]!
      const p = (px - sx) / (lair.x - sx)
      const n = 7 + Math.floor(rand() * 5 + p * 6 + (r > 1 ? 2 : 0))
      const kinds: FoeKind[] = []
      for (let k = 0; k < n; k++) {
        const roll = rand()
        kinds.push(p > 0.35 && roll < 0.1 ? 'brute' : roll < 0.24 ? 'shooter' : roll < 0.5 ? 'runner' : 'grunt')
      }
      packs.push({ id: packId++, region: r, x: px + (rand() - 0.5) * 30, y: py + (rand() - 0.5) * 30, kinds, p })
    }
    // 정예: 싸움터 두 곳. 둘 다 유물을 하나씩 지니고 있다 (목숨마다 한 번)
    for (const k of [Math.floor(fights.length / 3), Math.floor((fights.length * 2) / 3)]) {
      const f = fights[Math.min(fights.length - 1, k)]
      if (f) packs.push({ id: packId++, region: r, x: f[0], y: f[1] - 20, kinds: ['elite', 'grunt', 'grunt', 'runner'], p: (f[0] - sx) / (lair.x - sx), relic: true })
    }
    // 들어서면 에워싸는 싸움터: 가운데 하나
    const mid = fights[Math.floor(fights.length / 2)]
    if (mid) ambushes.push({ id: packId++, region: r, x: mid[0], y: mid[1], r: 46 })

    // 곁길: 위나 아래로 빠졌다 막다른 빈터에 숨은 유적
    const fork = fights[Math.floor(rand() * Math.max(1, fights.length - 1))]
    if (fork) {
      const dir = fork[1] > MID ? -1 : 1
      const end: [number, number] = [fork[0] + (rand() - 0.5) * 160, Math.max(120, Math.min(MAP_H - 120, fork[1] + dir * (200 + rand() * 60)))]
      carveLine(smooth([fork, [(fork[0] + end[0]) / 2 + 40, (fork[1] + end[1]) / 2], end]), 30, 42)
      carve(end[0], end[1], 78, 64)
      ruins.push({ id: packId++, region: r, x: end[0], y: end[1], r: 62 })
    }
    // 곁길 둘 더: 보물 숲(넓은 길, 지키는 무리와 상자), 비밀 신단(좁은 길, 시련)
    const used = new Set([fork])
    const pickFork = () => {
      const free = fights.filter((f) => !used.has(f))
      const f = free.length ? free[Math.floor(rand() * free.length)]! : null
      if (f) used.add(f)
      return f
    }
    const branch = (from: [number, number], len: number, w0: number, w1: number): [number, number] => {
      // 걸을 수 없는 쪽(위·아래 중 먼 쪽)으로 꺾어 들어간다
      const dir = from[1] > MID ? -1 : 1
      const end: [number, number] = [from[0] + (rand() - 0.5) * 200, Math.max(110, Math.min(MAP_H - 110, from[1] + dir * len))]
      carveLine(smooth([from, [(from[0] + end[0]) / 2 - 30 + rand() * 60, (from[1] + end[1]) / 2], end]), w0, w1)
      return end
    }
    const grove = pickFork()
    if (grove) {
      const end = branch(grove, 210 + rand() * 50, 30, 40)
      carve(end[0], end[1], 70, 56)
      chests.push({ id: packId++, region: r, x: end[0], y: end[1] })
      packs.push({ id: packId++, region: r, x: end[0] + 30, y: end[1] + 10, kinds: ['brute', 'grunt', 'grunt', 'runner', 'runner', 'shooter', 'grunt'], p: 0.6 })
    }
    const secret = pickFork()
    if (secret) {
      const end = branch(secret, 230 + rand() * 60, 16, 22)
      carve(end[0], end[1], 64, 52)
      secrets.push({ id: packId++, region: r, x: end[0], y: end[1], r: 52 })
    }
  }
  // 문 자리는 늘 판다 (열렸을 때 지나갈 수 있게)
  for (const g of gates) carve(g.x, g.y, 52, 60)
  // 성소 둘레에는 적을 두지 않는다
  const safe = packs.filter((p) => p.id === 1 || !shrines.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 190))
  // 마을 건물은 지나갈 수 없다 (문 앞은 비워 둔다)
  for (const f of facilities) {
    if (f.id === 'altar') continue
    const half = f.id === 'hall' ? 30 : 24
    for (let cy = Math.floor((f.y - 30) / CELL); cy <= Math.floor((f.y - 6) / CELL); cy++)
      for (let cx = Math.floor((f.x - half) / CELL); cx <= Math.floor((f.x + half) / CELL); cx++) {
        const mx = cx * CELL + CELL / 2
        const my = cy * CELL + CELL / 2
        if (Math.abs(mx - f.x) <= half && my >= f.y - 30 && my <= f.y - 6) walk[cy * cols + cx] = 0
      }
  }
  return { w: MAP_W, h: MAP_H, cols, rows, walk, route: route.filter(([x]) => x < MAP_W - CELL), shrines, lairs, gates, packs: safe, ambushes, ruins, secrets, chests, facilities }
}

export function isWalk(m: WorldMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false
  return m.walk[Math.floor(y / CELL) * m.cols + Math.floor(x / CELL)] === 1
}

/** 길 위에서 x에 가장 가까운 점의 차례 (봇이 길을 따라가는 데 쓴다) */
export function routeIndex(m: WorldMap, x: number, y: number, from = 0, to = m.route.length): number {
  let best = from
  let bd = Infinity
  for (let i = from; i < to; i += 2) {
    const [px, py] = m.route[i]!
    const d = (px - x) * (px - x) + (py - y) * (py - y)
    if (d < bd) {
      bd = d
      best = i
    }
  }
  return best
}
