/**
 * 손으로 찍은 픽셀 그림. 글자 하나가 한 칸이고 '.'은 빈칸이다.
 * 색은 공통 색(INK)에 그림마다·깊이마다 덮어쓴다.
 */
export type Pal = Record<string, string>

export const INK: Pal = {
  k: '#1a1220', // 외곽선
  l: '#eef2f6',
  m: '#a9b3bd',
  d: '#666f79',
  w: '#a8763f',
  v: '#6d4628',
  u: '#d6a468',
  y: '#f4cc52',
  Y: '#b88a2c',
  o: '#f08a3a',
  e: '#f2ead6',
  g: '#6fae5a',
  r: '#d8443a',
  c: '#5ad1c6',
  b: '#8fd3ff',
}

export interface SpriteDef {
  rows: string[]
  pal?: Pal
}

// ===== 주인공 (11×14) =====
const HERO_TOP = [
  '...kkkkk...',
  '..khhhhhk..',
  '.khhsssshk.',
  '.khskssksk.',
  '..kssssssk.',
  '...kkssk...',
  '..kcccccck.',
  '.kscCccCcsk',
  '.kkcccccckk',
  '..kbbybbbk.',
  '..kpppppk..',
]
const HERO_PAL: Pal = { h: '#8a4b2a', s: '#f2c29a', c: '#3b6fb6', C: '#284f86', b: '#6b4427', p: '#3a2f45', m: '#cfd6e0' }
export const HERO_FRAMES: SpriteDef[] = [
  { rows: [...HERO_TOP, '..kpk.kpk..', '..kmk.kmk..', '..kkk.kkk..'], pal: HERO_PAL },
  { rows: [...HERO_TOP, '..kpk..kpk.', '.kmk...kmk.', '.kk.....kk.'], pal: HERO_PAL },
  { rows: [...HERO_TOP, '...kpkpk...', '...kmkmk...', '...kkkkk...'], pal: HERO_PAL },
]

// ===== 적 =====
/** 졸개 (10×12): 투구 쓴 망자 */
export const GRUNT: SpriteDef = {
  rows: [
    '..kkkkkk..',
    '.kaaaaaak.',
    '.kaggggak.',
    '.kgeggegk.',
    '.kggkkggk.',
    '..kggggk..',
    '.kaaaaaak.',
    'kgaaaaaagk',
    'kgkaaaakgk',
    '..kaaaak..',
    '..kgk.kgk.',
    '..kkk.kkk.',
  ],
}
/** 날랜 것 (14×9): 늑대 */
export const RUNNER: SpriteDef = {
  rows: [
    '...........kk.',
    '..........kgek',
    'kk.......kggek',
    'kgk.kkkkkkgggk',
    '.kgkggggggggk.',
    '..kggggggggk..',
    '..kgaaaaaagk..',
    '..kgk.kgk.kgk.',
    '..kk..kk..kk..',
  ],
}
/** 덩치 (14×13): 트롤 */
export const BRUTE: SpriteDef = {
  rows: [
    '....kkkkkk....',
    '...kggggggk...',
    '..kggeggeggk..',
    '..kggggggggk..',
    '..kgkllllkgk..',
    '.kkggggggggkk.',
    'kggkggggggkggk',
    'kgkaaaaaaaakgk',
    'kk.kaaaaaak.kk',
    '...kvvvvvvk...',
    '...kggkkggk...',
    '...kggk.kggk..',
    '...kkkk.kkkk..',
  ],
}

/** 깊이마다 적 색: g 살갗, a 옷·갑옷, e 눈 */
export const FOE_PALS: Record<string, Pal> = {
  field: { g: '#7f9a5e', a: '#6b5a46', e: '#f4cc52' },
  snow: { g: '#9fc3dd', a: '#4d6f9c', e: '#eef2f6' },
  marble: { g: '#d9c7a1', a: '#b2733a', e: '#d8443a' },
  underworld: { g: '#7d6b9e', a: '#3a2d55', e: '#5ad1c6' },
  ember: { g: '#c4583a', a: '#4a2a22', e: '#f4cc52' },
}
/** 정예와 수호자는 같은 몸에 다른 색 */
export const ELITE_PAL: Pal = { g: '#b84a4a', a: '#3a2228', e: '#f4cc52' }
export const BOSS_PALS: Record<string, Pal> = {
  field: { g: '#5f7d45', a: '#3d3226', e: '#ff7a3a' },
  snow: { g: '#bfe3ff', a: '#2f4f7c', e: '#ffffff' },
  marble: { g: '#c98f3c', a: '#7a4a1e', e: '#ff4a3a' },
  underworld: { g: '#3a2d55', a: '#1c142c', e: '#ff4a6a' },
  ember: { g: '#f08a3a', a: '#5a1a12', e: '#fff2a0' },
}

// ===== 유물 그림 (12×12) =====
export const RELIC_ICONS: Record<string, SpriteDef> = {
  mjolnir: {
    rows: [
      '............',
      '.kkkkkkkkkk.',
      '.kllmmmmmdk.',
      '.kmmmyymmdk.',
      '.kmmmmmmmdk.',
      '.kkkkwwkkkk.',
      '.....kwwk...',
      '.....kwwk...',
      '.....kvvk...',
      '.....kwwk...',
      '....kyyyyk..',
      '.....kkkk...',
    ],
  },
  megingjord: {
    rows: [
      '............',
      '............',
      '............',
      'kkkkkkkkkkkk',
      'kvvuvkyykvuk',
      'kvvvvkyYkvvk',
      'kvuvvkkkkvvk',
      'kkkkkkkkkkkk',
      '..ky....yk..',
      '..kY....Yk..',
      '...k....k...',
      '............',
    ],
  },
  aegis: {
    rows: [
      '...kkkkkk...',
      '..kyyyyyyk..',
      '.kyYmmmmYyk.',
      'kyYmmggmmYyk',
      'kyYmgkkgmYyk',
      'kyYmggggmYyk',
      'kyYmgrrgmYyk',
      'kyYmmggmmYyk',
      '.kyYmmmmYyk.',
      '..kyyyyyyk..',
      '...kkkkkk...',
      '............',
    ],
  },
  hermes: {
    rows: [
      '............',
      '......kk.kk.',
      '.....kllkllk',
      '....kllllllk',
      '...kkllllk..',
      '..kuuukkk...',
      '..kuuuuk....',
      '..kuuuuuk...',
      '..kuuuuuukk.',
      '.kuuuuuuuuuk',
      '.kvvvvvvvvvk',
      '..kkkkkkkkk.',
    ],
  },
  gungnir: {
    rows: [
      '..........kk',
      '.........klk',
      '........klmk',
      '.......klmk.',
      '......kmyk..',
      '.....kwk....',
      '....kwk.....',
      '...kwk......',
      '..kwk.......',
      '.kwk........',
      'kwk.........',
      'kk..........',
    ],
  },
  apollo: {
    rows: [
      '......y.....',
      '..y...y...y.',
      '...y.kkk.y..',
      '....kyyyk...',
      '...kyyYyyk..',
      '.yykyYYYykyy',
      '...kyyYyyk..',
      '....kyyyk...',
      '...y.kkk.y..',
      '..y...y...y.',
      '......y.....',
      '............',
    ],
  },
  fenrir: {
    rows: [
      '...kkkk.....',
      '..keeeek....',
      '..keeeeek...',
      '...keeeek...',
      '...keeeek...',
      '....keeek...',
      '....keeek...',
      '.....keek...',
      '.....kerk...',
      '......krk...',
      '......kk....',
      '............',
    ],
  },
  trident: {
    rows: [
      '.k...k...k..',
      'kck.kck.kck.',
      'kck.kck.kck.',
      'kcckkckkcck.',
      '.kccccccck..',
      '...kkckk....',
      '....kck.....',
      '....kwk.....',
      '....kwk.....',
      '....kwk.....',
      '....kwk.....',
      '....kkk.....',
    ],
  },
  heal: {
    rows: [
      '............',
      '..kkk.kkk...',
      '.krrrkrrrk..',
      'krlrrrrrrrk.',
      'krrrrrrrrrk.',
      'krrrrrrrrrk.',
      '.krrrrrrrk..',
      '..krrrrrk...',
      '...krrrk....',
      '....krk.....',
      '.....k......',
      '............',
    ],
  },
  flame: {
    rows: [
      '.....k......',
      '....kyk.....',
      '....kyk.....',
      '...kyyyk....',
      '..kyyoyyk...',
      '..kyoooyk...',
      '.kyoorooyk..',
      '.kyorrroyk..',
      '.kyoorooyk..',
      '..kyoooyk...',
      '...kkkkk....',
      '............',
    ],
  },
  chest: {
    rows: [
      '............',
      '............',
      '..kkkkkkkk..',
      '.kwwwwwwwwk.',
      '.kvvvvvvvvk.',
      '.kkkkyykkkk.',
      '.kwwwyywwwk.',
      '.kwwwkkwwwk.',
      '.kvvvvvvvvk.',
      '.kkkkkkkkkk.',
      '............',
      '............',
    ],
  },
  star: {
    rows: [
      '.....kk.....',
      '....kyyk....',
      '....kyyk....',
      'kkkkyyyykkkk',
      'kyyyyyyyyyyk',
      '.kyyyYYyyyk.',
      '..kyyYYyyk..',
      '..kyyyyyyk..',
      '.kyyykkyyyk.',
      '.kyyk..kyyk.',
      'kyk......kyk',
      'kk........kk',
    ],
  },
}

/** 제단 강화마다의 그림 */
export const UPGRADE_ICON: Record<string, string> = { str: 'megingjord', vit: 'heal', agi: 'hermes', fth: 'flame', start: 'chest', choice: 'apollo' }

/** 그림 하나를 캔버스로 굽는다 (브라우저에서만) */
export function bake(def: SpriteDef, over?: Pal, scale = 1): HTMLCanvasElement {
  const pal = { ...INK, ...def.pal, ...over }
  const h = def.rows.length
  const w = Math.max(...def.rows.map((r) => r.length))
  const c = document.createElement('canvas')
  c.width = w * scale
  c.height = h * scale
  const g = c.getContext('2d')!
  def.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!
      if (ch === '.') continue
      g.fillStyle = pal[ch] ?? '#ff00ff'
      g.fillRect(x * scale, y * scale, scale, scale)
    }
  })
  return c
}

/** 하얗게 번쩍이는 모습 (맞았을 때) */
export function bakeFlash(def: SpriteDef): HTMLCanvasElement {
  const pal: Pal = {}
  for (const k of Object.keys({ ...INK, ...def.pal, a: 1, g: 1, e: 1 })) pal[k] = k === 'k' ? '#ffffff' : '#ffffff'
  return bake(def, pal)
}

const iconCache = new Map<string, string>()
/** DOM에 쓸 그림 주소 (크게 키운 픽셀) */
export function iconUrl(id: string, scale = 4): string {
  const key = `${id}@${scale}`
  let url = iconCache.get(key)
  if (!url) {
    const def = RELIC_ICONS[id]
    url = def ? bake(def, undefined, scale).toDataURL() : ''
    iconCache.set(key, url)
  }
  return url
}
