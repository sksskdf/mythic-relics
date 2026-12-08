import type { DepthDef } from '../data/world'
import { bake, type SpriteDef } from './sprites'

/** 땅의 색과 흩뿌릴 소품: 깊이마다 다르다 */
interface GroundLook {
  base: string
  dark: string
  light: string
  /** 소품 이름과 개수 */
  decor: [string, number][]
  /** 돌판처럼 줄을 그을지 */
  tiles?: string
  /** 땅 틈의 빛 (용암 등) */
  cracks?: string
}

const LOOKS: Record<DepthDef['look'], GroundLook> = {
  field: { base: '#5a8a3c', dark: '#4b7733', light: '#6c9c46', decor: [['tuft', 520], ['flower', 260], ['stone', 70], ['bush', 45], ['rune', 6]] },
  snow: { base: '#dfe9f2', dark: '#c9d8e6', light: '#f4f8fc', decor: [['snowTuft', 260], ['pine', 70], ['iceRock', 60], ['rune', 6]] },
  marble: { base: '#cfc4ad', dark: '#b9ad93', light: '#e2d9c4', decor: [['olive', 200], ['pillar', 40], ['brokenPillar', 40], ['stone', 50]], tiles: '#b0a387' },
  underworld: { base: '#2e2640', dark: '#251e35', light: '#3b3252', decor: [['bone', 160], ['crystal', 90], ['skull', 40], ['grave', 30]] },
  ember: { base: '#3a2420', dark: '#2c1a17', light: '#4b2e27', decor: [['ash', 220], ['emberRock', 80], ['vent', 30]], cracks: '#f08a3a' },
}

const DECOR: Record<string, SpriteDef> = {
  tuft: { rows: ['.a.a.', 'aabaa', '.aaa.'], pal: { a: '#3f6a2c', b: '#7fb250' } },
  flower: { rows: ['.f.', 'fyf', '.a.'], pal: { f: '#eef2f6', y: '#f4cc52', a: '#3f6a2c' } },
  stone: { rows: ['.kkk.', 'kmmlk', 'kdmmk', '.kkk.'] },
  bush: {
    rows: ['..kkkk..', '.kaabak.', 'kaabaaak', 'kaaaarak', 'kaaaaaak', '.kkkkkk.'],
    pal: { a: '#3f6a2c', b: '#7fb250', r: '#d8443a' },
  },
  rune: {
    rows: ['.kkkk.', 'kmmmmk', 'kmbmmk', 'kmmbmk', 'kmbbmk', 'kmmmmk', 'kmmmmk', 'kddddk', '.kkkk.'],
  },
  snowTuft: { rows: ['.a.a.', 'aabaa'], pal: { a: '#9fb6cc', b: '#eef2f6' } },
  pine: {
    rows: [
      '....k....',
      '...kak...',
      '..kaaak..',
      '...kak...',
      '..kalak..',
      '.kaaaaak.',
      '..kaaak..',
      '.kalaaak.',
      'kaaaaalak',
      '.kkkkkkk.',
      '....w....',
      '....w....',
    ],
    pal: { a: '#2f5a4a', l: '#eef2f6', w: '#6d4628' },
  },
  iceRock: { rows: ['.kkk..', 'kbllk.', 'kbbblk', '.kkkk.'] },
  olive: { rows: ['.a.a.', 'aaoaa', '.aaa.'], pal: { a: '#7c8a4a', o: '#3f4a2c' } },
  pillar: {
    rows: ['kkkkkk', 'kllllk', '.kmlk.', '.kmlk.', '.kmlk.', '.kmlk.', '.kmlk.', '.kmlk.', 'kllllk', 'kkkkkk'],
  },
  brokenPillar: { rows: ['.k.kk.', 'kml.lk', '.kmlk.', '.kmlk.', 'kllllk', 'kkkkkk'] },
  bone: { rows: ['k...k', '.eee.', 'k...k'] },
  skull: { rows: ['.kkk.', 'keeek', 'kekek', '.kek.'] },
  crystal: { rows: ['..k.', '.kpk', 'kppk', 'kPpk', '.kk.'], pal: { p: '#9d86e6', P: '#6a54b8' } },
  grave: { rows: ['.kkk.', 'kmmmk', 'kmdmk', 'kmmmk', 'kmmmk', 'kkkkk'] },
  ash: { rows: ['a.a', '.a.'], pal: { a: '#5a3a32' } },
  emberRock: { rows: ['.kkk.', 'kdddk', 'kdodk', '.kkk.'], pal: { d: '#4a2e27' } },
  vent: { rows: ['.kkkk.', 'kooyok', 'koyyok', '.kkkk.'] },
}

export interface Ground {
  look: GroundLook
  pattern: HTMLCanvasElement
  decor: { x: number; y: number; img: HTMLCanvasElement }[]
  cracks: [number, number, number, number][]
}

/** 씨앗 고정 난수: 같은 깊이는 늘 같은 땅 */
function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

export function makeGround(def: DepthDef, world: number, seed: number): Ground {
  const look = LOOKS[def.look]
  const rand = seeded(seed)
  // 64×64 무늬 한 장: 바탕에 어두운·밝은 점을 뭉텅이로
  const pattern = document.createElement('canvas')
  pattern.width = pattern.height = 64
  const g = pattern.getContext('2d')!
  g.fillStyle = look.base
  g.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 70; i++) {
    g.fillStyle = rand() < 0.55 ? look.dark : look.light
    const x = Math.floor(rand() * 64)
    const y = Math.floor(rand() * 64)
    const w = 1 + Math.floor(rand() * 3)
    g.fillRect(x, y, w, 1)
    if (rand() < 0.4) g.fillRect(x + 1, y + 1, Math.max(1, w - 1), 1)
  }
  if (look.tiles) {
    g.fillStyle = look.tiles
    for (let i = 0; i < 64; i += 16) {
      g.fillRect(0, i, 64, 1)
      g.fillRect(i + ((i / 16) % 2) * 8, 0, 1, 64)
    }
  }
  const imgs: Record<string, HTMLCanvasElement> = {}
  const decor: Ground['decor'] = []
  for (const [name, n] of look.decor) {
    imgs[name] ??= bake(DECOR[name]!)
    for (let i = 0; i < n; i++) decor.push({ x: rand() * world, y: rand() * world, img: imgs[name]! })
  }
  decor.sort((a, b) => a.y - b.y)
  const cracks: Ground['cracks'] = []
  if (look.cracks) {
    for (let i = 0; i < 160; i++) {
      const x = rand() * world
      const y = rand() * world
      cracks.push([x, y, x + (rand() - 0.5) * 24, y + (rand() - 0.5) * 12])
    }
  }
  return { look, pattern, decor, cracks }
}
