import { depthDef } from '../data/world'
import { CELL, MAP_H, regionX0, REGION_W, TOWN_DECO, TOWN_W, isWalk, type WorldMap } from '../game/map'
import { frame, img } from './assets'
import { arenaFloor } from './arena'
import { chasm, goldTree, setPiece } from './setpieces'
import { abyssBit, basalt, landmarkArt, landmarkCount, ownColors } from './landmarks'
import { DEPTH_EXTRA, LOOKS, type Look, type PropDef, type Walker } from './looks'
import { toneCanvas, toned, type Tone } from './tone'

/**
 * 세계의 땅을 지역 하나씩 그려 둔다 (그 지역에 가까이 갈 때 한 번).
 * 걸을 수 없는 곳은 어둡게 덮고 나무·바위를 빽빽이 찍어 숲이나 벼랑처럼 보이게 하고,
 * 걸을 수 있는 곳의 가장자리에 선 큰 소품만 따로 두어 주인공·적과 위아래 순서를 맞춘다.
 */

export interface Prop {
  x: number
  y: number
  c: HTMLCanvasElement
  big: boolean
}

/** 지역마다 길가 볼거리를 둔 자리 (점검 스크립트가 읽는다) */
export const sights = new Map<number, { x: number; y: number }>()

export interface Chunk {
  region: number
  x0: number
  w: number
  look: Look
  /** 땅 그림 (쓰러진 적의 흔적도 여기에 쌓인다) */
  c: HTMLCanvasElement
  /** 걸을 수 있는 곳 가장자리의 소품 (x 순서) */
  props: Prop[]
  cracks: [number, number, number, number][]
  /** 벼랑 너머의 웅덩이: 무스펠헤임은 용암, 요툰헤임은 언 못 [x, y, r] (세계 좌표) */
  pools: [number, number, number][]
}

const toneLooks = new Map<string, Look>()
/** 지역의 겉모습. 6~10 지역은 적·수호자 그림 이름에 색 바꾸기를 붙인다 */
/** 지역의 표지 이름 (수호자 터와 둘레 그림을 고를 때 쓴다) */
export function marksOf(region: number): string {
  return lookOf(region).marks ?? (region > 0 ? depthDef(region).look : 'field')
}

export function lookOf(region: number): Look {
  if (region <= 0) return LOOKS.field
  const d = depthDef(region)
  const base = LOOKS[d.look]
  if (!d.tone && d.foeTone) {
    // 바닥은 그대로 두고 적 색만 바꾼다 (눈밭에서 하얀 적이 묻히지 않게)
    const key = `${region % 10}~f${d.foeTone}`
    let l = toneLooks.get(key)
    if (!l) {
      const t = (w: Walker): Walker => ({ ...w, sheet: `${w.sheet}~${d.foeTone}` })
      l = { ...base, roster: Object.fromEntries(Object.entries(base.roster).map(([k, v]) => [k, v.map(t)])) as Look['roster'] }
      toneLooks.set(key, l)
    }
    return l
  }
  if (!d.tone) return base
  const key = `${region % 10}~${d.tone}`
  let l = toneLooks.get(key)
  if (!l) {
    // 적은 바닥과 같은 색상으로 돌리되 밝기는 바닥과 반대로 둔다: 어두운 땅에선 밝게, 밝은 땅에선 조금 어둡게
    const [th, ts, tl] = d.tone.split(',').map(Number)
    const foeTone = d.foeTone ?? `${th},${Math.min(ts!, 1.1)},${tl! < 1 ? 1.04 : 0.88}`
    const t = (w: Walker): Walker => ({ ...w, sheet: `${w.sheet}~${foeTone}` })
    const k = ((region - 1) % 10) + 1
    // 6~10 지역은 앞 지역과 다른 적 무리를 쓸 수 있다 (색만 바꾼 같은 적이 되풀이되지 않게)
    const roster = Object.fromEntries(Object.entries(DEPTH_EXTRA[k]?.roster ?? base.roster).map(([kk, v]) => [kk, v.map(t)])) as Look['roster']
    l = { ...base, ...DEPTH_EXTRA[k], roster, boss: DEPTH_EXTRA[k]?.boss ?? { ...base.boss, sheet: `${base.boss.sheet}~${d.tone}`, face: `${base.boss.face}~${d.tone}` } }
    toneLooks.set(key, l)
  }
  return l
}
const toneOf = (region: number): Tone | null => {
  const t = region > 0 ? depthDef(region).tone : undefined
  if (!t) return null
  const [hue, sat, lit] = t.split(',').map(Number)
  return { hue: hue!, sat: sat!, lit: lit! }
}

type Arena = { slab: [string, string]; ring: [string, string]; kind: 'stone' | 'bone' | 'lava' | 'shroom' | 'shell' | 'gold'; litter: string; slabAlpha?: number }
/** 수호자의 터: 지역(표지물 이름)마다 바닥 판석, 둘레, 흩어진 것 */
const ARENA: Record<string, Arena> = {
  field: { slab: ['#8a8098', '#a49ab4'], ring: ['#6a6078', '#9a90aa'], kind: 'stone', litter: '#d8cfc0' },
  snow: { slab: ['#9ab0cc', '#c0d4ec'], ring: ['#7ac0e8', '#d8f4ff'], kind: 'stone', litter: '#ffffff', slabAlpha: 0.4 },
  marble: { slab: ['#e8dfcc', '#fff8ea'], ring: ['#b08a2a', '#ffd86a'], kind: 'gold', litter: '#ffe8a0', slabAlpha: 0.45 },
  underworld: { slab: ['#4a3a5a', '#5e4c70'], ring: ['#c8c0b0', '#f0eadc'], kind: 'bone', litter: '#d8cfc0', slabAlpha: 0.5 },
  ember: { slab: ['#2a1a1e', '#3c2628'], ring: ['#3a1a10', '#ff7a1a'], kind: 'lava', litter: '#ffa03a', slabAlpha: 0.55 },
  elf: { slab: ['#2a4a3a', '#3a5e48'], ring: ['#e8dcc0', '#d070e0'], kind: 'shroom', litter: '#d8ff6a', slabAlpha: 0.5 },
  mist: { slab: ['#5a5a7a', '#706e94'], ring: ['#a89ad8', '#ece4ff'], kind: 'stone', litter: '#cfd2ec', slabAlpha: 0.45 },
  coral: { slab: ['#c8b890', '#e0d0a8'], ring: ['#ff7a7a', '#ffe0d0'], kind: 'shell', litter: '#fff4e0', slabAlpha: 0.5 },
  abyss: { slab: ['#2a1a24', '#3a2430'], ring: ['#c8c0b0', '#ff3a3a'], kind: 'bone', litter: '#ff5a5a', slabAlpha: 0.55 },
  asgard: { slab: ['#8a6a2a', '#b08a3a'], ring: ['#b08a2a', '#ffd86a'], kind: 'gold', litter: '#ffd44a', slabAlpha: 0.5 },
}

/** 수호자 터 둘레의 한 조각 */
function ringBit(g: CanvasRenderingContext2D, ar: Arena, x: number, y: number, i: number) {
  const [a, b] = ar.ring
  g.fillStyle = '#0d0816'
  switch (ar.kind) {
    case 'bone':
      // 가로 뼈와 해골이 번갈아
      if (i % 4 === 0) {
        g.fillRect(x - 3, y - 3, 7, 6)
        g.fillStyle = a
        g.fillRect(x - 2, y - 2, 5, 4)
        g.fillStyle = '#0d0816'
        g.fillRect(x - 1, y - 1, 1, 1)
        g.fillRect(x + 1, y - 1, 1, 1)
        if (b !== '#f0eadc') { g.fillStyle = b; g.fillRect(x - 1, y - 1, 1, 1); g.fillRect(x + 1, y - 1, 1, 1) }
      } else {
        g.fillRect(x - 4, y - 1, 9, 3)
        g.fillStyle = a
        g.fillRect(x - 3, y, 7, 1)
        g.fillRect(x - 4, y - 1, 2, 3)
        g.fillRect(x + 3, y - 1, 2, 3)
      }
      break
    case 'lava':
      g.fillRect(x - 3, y - 2, 7, 5)
      g.fillStyle = a
      g.fillRect(x - 2, y - 1, 5, 3)
      g.fillStyle = b
      g.fillRect(x - 1, y, 3, 1)
      break
    case 'shroom':
      if (i % 2) break
      g.fillRect(x - 1, y - 2, 3, 4)
      g.fillRect(x - 3, y - 4, 7, 3)
      g.fillStyle = a
      g.fillRect(x, y - 2, 1, 3)
      g.fillStyle = b
      g.fillRect(x - 2, y - 4, 5, 2)
      g.fillStyle = '#fff4ff'
      g.fillRect(x - 1, y - 4, 1, 1)
      break
    case 'shell':
      if (i % 2) break
      g.fillRect(x - 3, y - 3, 7, 5)
      g.fillStyle = a
      g.fillRect(x - 2, y - 2, 5, 3)
      g.fillStyle = b
      g.fillRect(x - 1, y - 2, 1, 3)
      g.fillRect(x + 1, y - 2, 1, 3)
      break
    case 'gold':
      g.fillRect(x - 3, y - 2, 7, 5)
      g.fillStyle = a
      g.fillRect(x - 2, y - 1, 5, 3)
      g.fillStyle = b
      g.fillRect(x - 2, y - 1, 5, 1)
      break
    default:
      g.fillRect(x - 3, y - 2, 7, 5)
      g.fillStyle = a
      g.fillRect(x - 2, y - 1, 5, 3)
      g.fillStyle = b
      g.fillRect(x - 2, y - 1, 5, 1)
  }
}

export function buildChunk(map: WorldMap, region: number): Chunk {
  const look = lookOf(region)
  const x0 = regionX0(region)
  const w = region === 0 ? TOWN_W : REGION_W
  const H = MAP_H
  let seed = 977 + region * 131
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const walk = (x: number, y: number) => isWalk(map, x0 + x, y)
  const c = document.createElement('canvas')
  c.width = w
  c.height = H
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  const floor = img('tile/floor')
  const T = 16
  for (let y = 0; y < H; y += T)
    for (let x = 0; x < w; x += T) {
      const [tx, ty] = rnd() < 0.14 ? look.details[Math.floor(rnd() * look.details.length)]! : look.base
      g.drawImage(floor, tx * T, ty * T, T, T, x, y, T, T)
    }
  if (look.patch) {
    const [px, py] = look.patch
    for (let i = 0; i < Math.round((w * H) / 34000); i++) {
      const x = Math.floor(rnd() * (w / T - 4)) * T
      const y = Math.floor(rnd() * (H / T - 4)) * T
      g.drawImage(floor, px * T, py * T, 64, 64, x, y, 64, 64)
    }
  }
  // 지역 경계를 곧은 줄 대신 들쭉날쭉하게: 앞 지역 바닥이 왼쪽 가장자리로 조금씩 번져 든다
  if (region > 0) {
    const prev = lookOf(region - 1)
    const [bx, by] = prev.base
    for (let y = 0; y < H; y += 8) {
      const reach = 10 + Math.round(10 * Math.sin(y * 0.031) + 8 * Math.sin(y * 0.087 + region)) + Math.floor(rnd() * 8)
      for (let x = 0; x < reach; x += 8) {
        if (x > reach - 12 && rnd() < 0.5) continue
        g.drawImage(floor, bx * T + (x % 16), by * T + (y % 16), 8, 8, x, y, 8, 8)
      }
    }
  }
  // 대리석 돌판: 엇갈려 깐 판, 판 사이 줄, 위쪽 밝은 테, 몇 판에는 잿빛 결
  if (look.paved) {
    const SW = 32
    const SH = 16
    for (let y = 0, row = 0; y < H; y += SH, row++)
      for (let x = row % 2 ? -SW / 2 : 0; x < w; x += SW) {
        const v = rnd()
        if (v < 0.18) {
          g.globalAlpha = 0.07
          g.fillStyle = '#6a5a40'
          g.fillRect(x, y, SW, SH)
        }
        g.globalAlpha = 0.55
        g.fillStyle = look.paved
        g.fillRect(x, y + SH - 1, SW, 1)
        g.fillRect(x + SW - 1, y, 1, SH)
        g.globalAlpha = 0.4
        g.fillStyle = '#ffffff'
        g.fillRect(x, y, SW - 1, 1)
        if (v > 0.72) {
          g.globalAlpha = 0.35
          g.fillStyle = look.paved
          let vx = x + 4 + rnd() * (SW - 12)
          let vy = y + 2
          for (let k = 0; k < 9 && vy < y + SH - 2; k++) {
            g.fillRect(Math.round(vx), Math.round(vy), 1, 1)
            vx += rnd() < 0.5 ? 1 : 2
            vy += rnd() < 0.6 ? 1 : 0
          }
        }
      }
    g.globalAlpha = 1
  }
  // 땅의 얼룩: 큰 무늬의 밝고 어두운 덩이를 2픽셀 점으로 찍어 한 가지 색 바닥이 밋밋하지 않게 (가장자리는 바둑판 점으로 흩는다)
  {
    const S = 56
    const gw = Math.ceil(w / S) + 2
    const gh = Math.ceil(H / S) + 2
    const nz: number[] = []
    for (let i = 0; i < gw * gh; i++) nz.push(rnd())
    const sm = (t: number) => t * t * (3 - 2 * t)
    const at = (x: number, y: number) => {
      const fx = x / S
      const fy = y / S
      const ix = Math.floor(fx)
      const iy = Math.floor(fy)
      const tx = sm(fx - ix)
      const ty = sm(fy - iy)
      const v = (i: number, j: number) => nz[(iy + j) * gw + ix + i]!
      return (v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) + (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty
    }
    const P = 2
    for (let y = 0; y < H; y += P)
      for (let x = 0; x < w; x += P) {
        const v = at(x, y) + (at(x * 3.1 + 500, y * 3.1) - 0.5) * 0.18
        const chk = ((x + y) / P) & 1
        if (v < 0.3 || (v < 0.34 && chk)) {
          g.fillStyle = v < 0.22 ? 'rgba(10,6,20,0.2)' : 'rgba(10,6,20,0.12)'
          g.fillRect(x, y, P, P)
        } else if (v > 0.7 || (v > 0.66 && chk)) {
          g.fillStyle = v > 0.78 ? 'rgba(255,250,220,0.13)' : 'rgba(255,250,220,0.075)'
          g.fillRect(x, y, P, P)
        }
      }
    // 잔 점: 밝은 점과 어두운 점을 흩뿌려 결을 준다
    for (let i = 0; i < Math.round((w * H) / 420); i++) {
      const x = Math.floor(rnd() * w)
      const y = Math.floor(rnd() * H)
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,250,220,0.12)' : 'rgba(10,6,20,0.18)'
      g.fillRect(x, y, rnd() < 0.3 ? 2 : 1, 1)
    }
  }
  // 밟아 다진 길: 길 위에 둥근 자국을 겹쳐 찍어 한 장으로 만든 뒤 엷게 얹는다
  const road = document.createElement('canvas')
  road.width = w
  road.height = H
  const rg = road.getContext('2d')!
  rg.fillStyle = look.road
  for (const [px, py] of map.route) {
    if (px < x0 - 20 || px > x0 + w + 20) continue
    rg.beginPath()
    rg.ellipse(Math.round(px - x0), Math.round(py), 12, 8, 0, 0, Math.PI * 2)
    rg.fill()
  }
  for (const s of map.shrines) {
    if (s.x < x0 - 100 || s.x > x0 + w + 100) continue
    rg.beginPath()
    rg.ellipse(s.x - x0, s.y + 8, 46, 30, 0, 0, Math.PI * 2)
    rg.fill()
  }
  // 길 둘레에 엷은 그늘 테를 둘러 길이 땅에서 또렷이 떠 보이게
  const rim = document.createElement('canvas')
  rim.width = w
  rim.height = H
  const ig = rim.getContext('2d')!
  ig.fillStyle = '#0a0614'
  for (const [px, py] of map.route) {
    if (px < x0 - 20 || px > x0 + w + 20) continue
    ig.beginPath()
    ig.ellipse(Math.round(px - x0), Math.round(py) + 1, 15, 10, 0, 0, Math.PI * 2)
    ig.fill()
  }
  g.globalAlpha = 0.13
  g.drawImage(rim, 0, 0)
  g.globalAlpha = 0.42
  g.drawImage(road, 0, 0)
  // 길 가장자리 자갈
  g.globalAlpha = 0.5
  g.fillStyle = look.road
  for (let i = 0; i < map.route.length; i += 3) {
    const [px, py] = map.route[i]!
    if (px < x0 || px > x0 + w) continue
    const a = rnd() * Math.PI * 2
    g.fillRect(Math.round(px - x0 + Math.cos(a) * 14), Math.round(py + Math.sin(a) * 10), 1 + Math.floor(rnd() * 2), 1)
  }
  g.globalAlpha = 1
  if (look.tint) {
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = look.tint
    g.fillRect(0, 0, w, H)
    g.globalCompositeOperation = 'source-over'
  }
  // 앞 지역과 맞닿은 왼쪽 띠: 앞 땅을 점점이 섞어 곧게 잘린 경계를 지운다
  const prev = region > 0 ? lookOf(region - 1) : look
  if (prev !== look && region > 0) {
    const B = 56
    const t = document.createElement('canvas')
    t.width = B
    t.height = H
    const tg = t.getContext('2d')!
    tg.imageSmoothingEnabled = false
    for (let y = 0; y < H; y += T)
      for (let x = 0; x < B; x += T) {
        const [tx, ty] = rnd() < 0.14 ? prev.details[Math.floor(rnd() * prev.details.length)]! : prev.base
        tg.drawImage(floor, tx * T, ty * T, T, T, x, y, T, T)
      }
    if (prev.tint) {
      tg.globalCompositeOperation = 'multiply'
      tg.fillStyle = prev.tint
      tg.fillRect(0, 0, B, H)
      tg.globalCompositeOperation = 'source-over'
    }
    // 이 지역은 끝에 통째로 색을 바꾸므로, 앞 지역 띠는 미리 거꾸로 돌려 둔다
    const pt = toneOf(region - 1)
    const ct = toneOf(region)
    if (pt) toneCanvas(t, pt)
    if (ct) toneCanvas(t, { hue: -ct.hue, sat: 1 / ct.sat, lit: 1 / ct.lit })
    // 조각 크기 2픽셀, 아래위로 들쭉날쭉하게
    for (let y = 0; y < H; y += 2) {
      const wob = Math.sin(y * 0.031) * 10 + Math.sin(y * 0.11) * 5
      for (let x = 0; x < B; x += 2) {
        const k = 1 - (x - wob) / (B - 16)
        if (rnd() < Math.min(1, Math.max(0, k)) ** 1.4) g.drawImage(t, x, y, 2, 2, x, y, 2, 2)
      }
    }
  }

  // 걸을 수 없는 곳: 어둡게 덮고 소품을 빽빽이 찍는다 (위에서 아래로 찍어 겹침이 맞게)
  const cols = Math.ceil(w / CELL)
  const rows = Math.ceil(H / CELL)
  const edge = (cx: number, cy: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (walk((cx + dx) * CELL + 8, (cy + dy) * CELL + 8)) return true
    return false
  }
  // 칸마다 네모로 덮으면 계단처럼 보이니, 둥근 점을 겹쳐 찍어 가장자리를 부드럽게 한다
  const mask = document.createElement('canvas')
  mask.width = c.width
  mask.height = c.height
  const mg = mask.getContext('2d')!
  mg.fillStyle = '#ffffff'
  mg.fillRect(0, 0, mask.width, mask.height)
  mg.fillStyle = look.wall
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      if (walk(cx * CELL + 8, cy * CELL + 8)) continue
      if (!edge(cx, cy)) {
        mg.fillRect(cx * CELL - 2, cy * CELL - 2, CELL + 4, CELL + 4)
        continue
      }
      const r = 10 + Math.floor(rnd() * 3)
      mg.beginPath()
      mg.arc(cx * CELL + 8 + Math.round((rnd() - 0.5) * 4), cy * CELL + 8 + Math.round((rnd() - 0.5) * 4), r, 0, Math.PI * 2)
      mg.fill()
    }
  g.globalCompositeOperation = 'multiply'
  g.drawImage(mask, 0, 0)
  g.globalCompositeOperation = 'source-over'
  // 6~10 지역: 땅은 여기서 색을 바꾸고, 소품은 하나씩 바꾼 그림을 쓴다 (웅덩이는 제 색 그대로)
  const tone = toneOf(region)
  if (tone) toneCanvas(c, tone)
  const tn = (cv: HTMLCanvasElement) => (tone ? toned(cv, tone) : cv)
  const cut = (p: PropDef) => tn(frame(p.sheet, ...p.r))
  const marks = look.marks ?? (region > 0 ? depthDef(region).look : 'field')
  // 불타는 아스가르드: 길에 금빛 판석이 깔렸고 군데군데 깨져 그을렸다 (색을 바꾸지 않은 제 색)
  if (marks === 'asgard') {
    const seen = new Set<string>()
    for (const [px, py] of map.route) {
      if (px < x0 - 16 || px > x0 + w + 16) continue
      for (let row = Math.floor((py - 10) / 4); row <= Math.ceil((py + 10) / 4); row++) {
        const off = (row & 1) * 3
        for (let bx = Math.floor((px - 14 - off) / 6) * 6 + off; bx <= px + 14; bx += 6) {
          const dx = bx + 3 - px
          const dy = row * 4 + 2 - py
          const key = `${bx},${row}`
          if (seen.has(key)) continue
          if ((dx / 13) ** 2 + (dy / 9) ** 2 > 1) continue
          seen.add(key)
          const h = Math.abs(Math.sin(bx * 12.9898 + row * 78.233) * 43758.5453) % 1
          if (h < 0.12) continue
          const X = bx - x0
          const Y = row * 4
          g.globalAlpha = 0.75
          g.fillStyle = '#5a3a0a'
          g.fillRect(X, Y, 6, 4)
          g.fillStyle = h < 0.22 ? '#7a5012' : h > 0.8 ? '#f0c050' : '#c8962a'
          g.fillRect(X, Y, 5, 3)
          g.fillStyle = '#ffe48a'
          g.fillRect(X, Y, 5, 1)
          if (h > 0.93) {
            g.fillStyle = ['#ff5a5a', '#ffe04a', '#5ae07a', '#4ab0ff', '#9a6aff'][Math.floor(h * 1000) % 5]!
            g.fillRect(X + 2, Y + 1, 1, 1)
          }
        }
      }
    }
    g.globalAlpha = 1
  }
  // 수호자의 터: 지역마다 다른 바닥 돌과 둘레 (색을 바꾼 땅 위에 제 색으로 그린다)
  const ar = ARENA[marks] ?? ARENA.field!
  for (const l of map.lairs) {
    if (l.region !== region) continue
    const cx = l.x - x0
    const rx = l.r * 0.72
    const ry = l.r * 0.5
    g.globalAlpha = 0.16
    g.fillStyle = '#1a0c10'
    g.beginPath()
    g.ellipse(cx, l.y, rx, ry, 0, 0, Math.PI * 2)
    g.fill()
    // 마당 바닥: 수호자마다 다른 무늬 (arena.ts)
    g.globalAlpha = 1
    arenaFloor(g, marks, cx, l.y, rx, ry, rnd)
    // 둘레 돌 고리
    g.globalAlpha = 1
    const n = Math.round(l.r * 0.9)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const bx = Math.round(cx + Math.cos(a) * rx)
      const by = Math.round(l.y + Math.sin(a) * ry)
      if (!walk(bx, by)) continue
      ringBit(g, ar, bx, by, i)
    }
    g.globalAlpha = 1
    g.fillStyle = ar.litter
    for (let i = 0; i < 22; i++) {
      const a = rnd() * Math.PI * 2
      const r = rnd() * l.r * 0.7
      const bx = Math.round(cx + Math.cos(a) * r)
      const by = Math.round(l.y + Math.sin(a) * r * 0.65)
      if (rnd() < 0.5) g.fillRect(bx, by, 3, 1)
      else g.fillRect(bx, by, 1, 2)
    }
  }

  const density = look.density ?? 0.55
  const props: Prop[] = []
  // 벼랑 너머 깊은 곳의 웅덩이 (나무 대신)
  const poolKind = region > 0 ? look.pool ?? ({ ember: 'lava', snow: 'ice' } as Record<string, 'lava' | 'ice'>)[depthDef(region).look] : undefined
  const pools: Chunk['pools'] = []
  const poolCell = new Set<number>()
  if (poolKind) {
    const share = poolKind === 'lava' ? 0.05 : poolKind === 'water' ? 0.06 : 0.025
    for (let cy = 1; cy < rows - 1; cy++)
      for (let cx = 1; cx < cols - 1; cx++) {
        if (walk(cx * CELL + 8, cy * CELL + 8) || edge(cx, cy) || rnd() > share) continue
        // 둘레 3칸이 모두 벼랑 안쪽일 때만
        let deep = true
        for (let dy = -1; dy <= 1 && deep; dy++) for (let dx = -1; dx <= 1; dx++) if (walk((cx + dx) * CELL + 8, (cy + dy) * CELL + 8) || edge(cx + dx, cy + dy)) deep = false
        if (!deep) continue
        const r = 10 + Math.floor(rnd() * 10)
        const px = cx * CELL + 8
        const py = cy * CELL + 8
        if (pools.some(([qx, qy, qr]) => Math.hypot(qx - x0 - px, qy - py) < qr + r + 6)) continue
        pools.push([x0 + px, py, r])
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) poolCell.add((cy + dy) * cols + cx + dx)
      }
    for (const [wx, py, r] of pools) drawPool(g, wx - x0, py, r, poolKind, rnd)
  }
  // 타르타로스: 걸을 수 없는 깊은 곳은 바닥 없는 골짜기 (하데스의 숲 대신)
  const pit = new Set<number>()
  if (marks === 'abyss') {
    const far = (cx: number, cy: number) => {
      return !walk(cx * CELL + 8, cy * CELL + 8) && !edge(cx, cy)
    }
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) if (far(cx, cy)) pit.add(cy * cols + cx)
    chasm(g, w, H, CELL, (cx, cy) => pit.has(cy * cols + cx), rnd)
  }
  // 아스가르드: 숲은 금빛 사과나무 (무스펠헤임 마른 숲과 다른 곳으로)
  const tree = (): HTMLCanvasElement =>
    marks === 'asgard' && rnd() < 0.8 ? goldTree(Math.floor(rnd() * 3)) : marks === 'abyss' && rnd() < 0.85 ? basalt(Math.floor(rnd() * 3)) : cut(look.border[Math.floor(rnd() * look.border.length)]!)
  // 벼랑 가장자리 일부를 지역 표지물로 (올림포스는 기둥이 늘어선 폐허처럼)
  const edgeShare = region > 0 ? ({ field: 0.04, snow: 0.24, marble: 0.55, underworld: 0.3, ember: 0.4, elf: 0.16, mist: 0.22, coral: 0.3, abyss: 0.26, asgard: 0.3 } as Record<string, number>)[marks] ?? 0 : 0
  const mk = (cv: HTMLCanvasElement) => (ownColors(marks) ? cv : tn(cv))
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      if (walk(cx * CELL + 8, cy * CELL + 8)) continue
      const x = cx * CELL + 8 + (rnd() - 0.5) * 10
      const y = cy * CELL + 14 + (rnd() - 0.5) * 6
      if (edge(cx, cy)) {
        // 가장자리: 주인공과 위아래 순서를 맞춰 그린다
        const art = region > 0 && rnd() < edgeShare ? landmarkArt(marks, Math.floor(rnd() * 9)) : null
        const mark = art ? mk(art) : null
        if (mark) props.push({ x: x0 + x, y: y + 4, c: mark, big: true })
        else if (rnd() < (marks === 'abyss' ? 0.55 : 0.8 * Math.min(1, density / 0.45))) props.push({ x: x0 + x, y, c: tree(), big: true })
      } else if (!poolCell.has(cy * cols + cx) && !pit.has(cy * cols + cx) && rnd() < density) {
        const p = tree()
        g.drawImage(p, Math.round(x - (p.width >> 1)), Math.round(y - p.height))
      }
    }
  // 걸을 수 있는 곳의 작은 소품 (길 한가운데는 비운다)
  for (let i = 0; i < Math.round((w * H) / 2600); i++) {
    const x = rnd() * w
    const y = rnd() * H
    if (!walk(x, y) || !walk(x, y + 6)) continue
    if (map.route.some(([px, py]) => Math.abs(px - x0 - x) < 18 && Math.abs(py - y) < 14)) continue
    if (map.shrines.some((s) => Math.hypot(s.x - x0 - x, s.y - y) < 60)) continue
    // 비밀 신단과 보물 상자 자리, 마을 건물과 꾸밈 자리 둘레도 비운다
    if ([...map.secrets, ...map.chests].some((c) => Math.hypot(c.x - x0 - x, (c.y - y) * 1.4) < 44)) continue
    if (region === 0 && map.facilities.some((f) => Math.abs(f.x - x0 - x) < 44 && y > f.y - 44 && y < f.y + 30)) continue
    if (region === 0 && TOWN_DECO.some(([dx, dy]) => Math.hypot(map.shrines[0]!.x + dx - x0 - x, map.shrines[0]!.y + dy - y) < 34)) continue
    // 수호자 마당 안은 비워 둔다: 싸움터가 가리지 않게
    if (map.lairs.some((l) => Math.hypot(l.x - x0 - x, (l.y - y) * 1.4) < l.r * 0.8)) continue
    props.push({ x: x0 + x, y, c: marks === 'abyss' && rnd() < 0.75 ? abyssBit(Math.floor(rnd() * 3)) : cut(look.inner[Math.floor(rnd() * look.inner.length)]!), big: false })
  }
  // 지역의 표지물: 길가에 줄지어 선다 (대리석 기둥, 비석, 룬 돌 …)
  if (region > 0) {
    const name = marks
    const pts = map.route.filter(([px]) => px > x0 + 60 && px < x0 + w - 60)
    const want = landmarkCount(name)
    for (let i = 0, tries = 0; i < want && tries < want * 8 && pts.length > 1; tries++) {
      const j = Math.floor(rnd() * (pts.length - 1))
      const [ax, ay] = pts[j]!
      const [bx, by] = pts[j + 1]!
      const len = Math.hypot(bx - ax, by - ay) || 1
      const side = rnd() < 0.5 ? -1 : 1
      const off = 30 + rnd() * 34
      const x = ax - x0 + (-(by - ay) / len) * off * side
      const y = ay + ((bx - ax) / len) * off * side
      if (!walk(x, y) || !walk(x - 8, y) || !walk(x + 8, y)) continue
      if (map.shrines.some((s) => Math.hypot(s.x - x0 - x, s.y - y) < 70)) continue
      if (map.lairs.some((l) => Math.hypot(l.x - x0 - x, l.y - y) < l.r * 0.8)) continue
      if (map.gates.some((gt) => Math.abs(gt.x - x0 - x) < 40)) continue
      const art = landmarkArt(name, i)
      if (!art) break
      props.push({ x: x0 + x, y, c: mk(art), big: true })
      i++
    }
  }
  // 지역마다 길가에 하나 서 있는 큰 볼거리 (6~10 지역): 지역 한가운데쯤 길 옆 빈터에
  const sp = region > 0 ? setPiece(marks) : null
  if (sp) {
    const pts = map.route.filter(([px]) => px > x0 + w * 0.35 && px < x0 + w * 0.65)
    const ok = (x: number, y: number) => {
      for (let dx = -sp.width / 2 - 8; dx <= sp.width / 2 + 8; dx += 8) for (const dy of [-12, 0, 12, 24]) if (!walk(x + dx, y + dy)) return false
      if (map.route.some(([px, py]) => Math.abs(px - x0 - x) < sp.width / 2 + 14 && Math.abs(py - y) < 22)) return false
      if (map.shrines.some((s) => Math.hypot(s.x - x0 - x, s.y - y) < 90)) return false
      return !map.lairs.some((l) => Math.hypot(l.x - x0 - x, l.y - y) < l.r + 40)
    }
    let placed = false
    for (let k = 0; k < pts.length && !placed; k++) {
      const [px, py] = pts[(Math.floor(pts.length / 2) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) + pts.length) % pts.length]!
      for (const off of [-56, 56, -72, 72, -90, 90]) {
        if (ok(px - x0, py + off)) {
          props.push({ x: px, y: py + off + 6, c: sp, big: true })
          sights.set(region, { x: px, y: py + off })
          placed = true
          break
        }
      }
    }
  }
  props.sort((a, b) => a.x - b.x)

  const cracks: Chunk['cracks'] = []
  if (look.cracks)
    for (let i = 0; i < Math.round((w * H) / 9000); i++) {
      let x = rnd() * w
      let y = rnd() * H
      if (!walk(x, y)) continue
      let a = rnd() * Math.PI * 2
      for (let j = 0; j < 4; j++) {
        a += rnd() - 0.5
        const nx = x + Math.cos(a) * (6 + rnd() * 10)
        const ny = y + Math.sin(a) * (6 + rnd() * 10)
        cracks.push([x0 + x, y, x0 + nx, ny])
        x = nx
        y = ny
      }
    }
  return { region, x0, w, look, c, props, cracks, pools }
}

/** 둥근 조각 몇 개를 겹친 웅덩이: 검은 테, 겉껍질, 속, 밝은 심 */
function drawPool(g: CanvasRenderingContext2D, x: number, y: number, r: number, kind: 'lava' | 'ice' | 'water', rnd: () => number) {
  const blobs: [number, number, number][] = [[0, 0, r]]
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2
    blobs.push([Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.35, r * (0.5 + rnd() * 0.3)])
  }
  const layers: [string, number, number][] =
    kind === 'lava'
      ? [['#140403', 4, 0], ['#4a140a', 2, 0], ['#d2401a', 0, 0], ['#ff8a2a', -3, -1], ['#ffd25a', -Math.ceil(r * 0.55), -2]]
      : kind === 'water'
        ? [['#0c2a3a', 4, 0], ['#1a6a80', 2, 0], ['#2aa0b0', 0, 0], ['#6ad8d8', -3, -1], ['#d0fff8', -Math.ceil(r * 0.6), -2]]
        : [['#2c4a66', 3, 0], ['#7fa8c8', 1, 0], ['#bfe6f7', 0, 0], ['#e8f8ff', -Math.ceil(r * 0.45), -2]]
  for (const [col, grow, dy] of layers) {
    g.fillStyle = col
    for (const [bx, by, br] of blobs) {
      const rr = br + grow
      if (rr <= 1) continue
      g.beginPath()
      g.ellipse(Math.round(x + bx), Math.round(y + by + dy), rr, rr * 0.6, 0, 0, Math.PI * 2)
      g.fill()
    }
  }
  if (kind === 'ice') {
    // 언 못의 금
    g.strokeStyle = '#8fb8d8'
    g.lineWidth = 1
    g.beginPath()
    for (let i = 0; i < 2; i++) {
      const a = rnd() * Math.PI
      g.moveTo(Math.round(x - Math.cos(a) * r * 0.7) + 0.5, Math.round(y - Math.sin(a) * r * 0.4) + 0.5)
      g.lineTo(Math.round(x + Math.cos(a) * r * 0.7) + 0.5, Math.round(y + Math.sin(a) * r * 0.4) + 0.5)
    }
    g.stroke()
  }
}

/** 정렬된 소품에서 x 범위만 (이분 탐색) */
export function propsIn(props: Prop[], x0: number, x1: number): Prop[] {
  let lo = 0
  let hi = props.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (props[m]!.x < x0) lo = m + 1
    else hi = m
  }
  const out: Prop[] = []
  for (let i = lo; i < props.length && props[i]!.x <= x1; i++) out.push(props[i]!)
  return out
}
