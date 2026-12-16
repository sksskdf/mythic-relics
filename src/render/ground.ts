import { depthDef } from '../data/world'
import { CELL, MAP_H, regionX0, REGION_W, TOWN_W, isWalk, type WorldMap } from '../game/map'
import { frame, img } from './assets'
import { LOOKS, type Look, type PropDef } from './looks'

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
}

export const lookOf = (region: number): Look => (region <= 0 ? LOOKS.field : LOOKS[depthDef(region).look])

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

  // 수호자의 터: 땅이 그을리고 뼈가 흩어져 있다
  for (const l of map.lairs) {
    if (l.region !== region) continue
    g.globalAlpha = 0.28
    g.fillStyle = '#1a0c10'
    g.beginPath()
    g.ellipse(l.x - x0, l.y, l.r * 0.8, l.r * 0.55, 0, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 0.5
    g.strokeStyle = '#6a2020'
    g.lineWidth = 1
    g.beginPath()
    g.ellipse(l.x - x0 + 0.5, l.y + 0.5, l.r * 0.62, l.r * 0.42, 0, 0, Math.PI * 2)
    g.stroke()
    g.globalAlpha = 1
    g.fillStyle = '#d8cfc0'
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2
      const r = rnd() * l.r * 0.75
      const bx = Math.round(l.x - x0 + Math.cos(a) * r)
      const by = Math.round(l.y + Math.sin(a) * r * 0.65)
      if (rnd() < 0.5) g.fillRect(bx, by, 3, 1)
      else g.fillRect(bx, by, 1, 2)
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
  const cut = (p: PropDef) => frame(p.sheet, ...p.r)
  const props: Prop[] = []
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < cols; cx++) {
      if (walk(cx * CELL + 8, cy * CELL + 8)) continue
      const x = cx * CELL + 8 + (rnd() - 0.5) * 10
      const y = cy * CELL + 14 + (rnd() - 0.5) * 6
      if (edge(cx, cy)) {
        // 가장자리: 주인공과 위아래 순서를 맞춰 그린다
        if (rnd() < 0.8) props.push({ x: x0 + x, y, c: cut(look.border[Math.floor(rnd() * look.border.length)]!), big: true })
      } else if (rnd() < 0.55) {
        const p = cut(look.border[Math.floor(rnd() * look.border.length)]!)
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
    props.push({ x: x0 + x, y, c: cut(look.inner[Math.floor(rnd() * look.inner.length)]!), big: false })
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
  return { region, x0, w, look, c, props, cracks }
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
