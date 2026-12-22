import { buildMap, isWalk } from '@game/game/map'
import { frame, img, loadAll, type Variant } from '@game/render/assets'
import { buildChunk, lookOf } from '@game/render/ground'
import { landmarkArt } from '@game/render/landmarks'
import { toned } from '@game/render/tone'
import now from '../now/now.json'

export const TONE = { hue: 150, sat: 1, lit: 0.72 }
export interface Item { x: number; y: number; c: HTMLCanvasElement; name: string }
export async function loadWorld() {
  await loadAll()
  ;(globalThis as any).__noMask = true
  const map = buildMap()
  const chunk = buildChunk(map, 6)
  const look = lookOf(6)
  const names = new Map<HTMLCanvasElement, string>()
  look.border.forEach((p) => names.set(toned(frame(p.sheet, ...p.r), TONE), `tree${p.r.map((v) => v / 16).join('_')}`))
  look.inner.forEach((p) => names.set(toned(frame(p.sheet, ...p.r), TONE), `bit${p.r.map((v) => v / 16).join('_')}`))
  ;['mushrooms', 'lantern', 'mushrooms'].forEach((n, i) => names.set(landmarkArt('elf', i)!, n))
  const items: Item[] = chunk.props.map((p) => ({ x: p.x, y: p.y, c: p.c, name: names.get(p.c) ?? `?${p.c.width}x${p.c.height}` }))
  return { map, chunk, look, items, now, walk: (x: number, y: number) => isWalk(map, x, y) }
}
export { frame, img, toned, type Variant }
export type World = Awaited<ReturnType<typeof loadWorld>>
