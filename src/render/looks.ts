import type { DepthDef } from '../data/world'
import type { FoeKind } from '../data/world'

/**
 * 깊이마다 다른 땅·소품·적 그림. 규칙(체력·속도)은 `data/world.ts`, 여기는 겉모습만.
 * 좌표는 원본 그림의 픽셀(16칸 단위 타일 묶음).
 */

/** 16×16 걷는 그림: 'mon'은 64×64(4방향×4장), 'chr'은 64×112(4방향×7줄, 위 4줄이 걷기) */
export interface Walker {
  sheet: string
  kind: 'mon' | 'chr'
}
export interface BossArt {
  sheet: string
  fw: number
  fh: number
  n: number
  face: string
}
export type Rect = [number, number, number, number]
export interface PropDef {
  sheet: string
  r: Rect
}

export interface Look {
  /** 바닥 기본 타일과 무늬 타일 (tile/floor 안의 16칸 좌표) */
  base: [number, number]
  details: [number, number][]
  /** 4×4 타일 묶음으로 찍는 큰 얼룩 (왼쪽 위 칸 좌표) */
  patch: [number, number] | null
  /** 바닥 전체에 곱하는 색 (어두운 깊이) */
  tint: string | null
  /** 바닥에 빛나는 균열 */
  cracks: string | null
  /** 돌판을 깐 바닥: 판 사이 줄 색 (올림포스 대리석) */
  paved?: string
  /** 벼랑 너머 웅덩이 종류 (없으면 겉모습 이름으로 정한다) */
  pool?: 'lava' | 'ice' | 'water'
  /** 표지물 묶음 이름 (없으면 겉모습 이름) */
  marks?: DepthDef['look'] | 'elf' | 'mist' | 'coral' | 'abyss' | 'asgard'
  /** 벼랑 안쪽 소품 밀도 (기본 0.55) */
  density?: number
  /** 화면에 흘러가는 안개 띠 */
  fog?: boolean
  /** 떠다니는 빛의 색 (wisp) */
  airColor?: string
  inner: PropDef[]
  border: PropDef[]
  roster: Record<Exclude<FoeKind, 'boss' | 'bear'>, Walker[]>
  boss: BossArt
  /** 공기 중에 떠다니는 것 */
  air: 'leaf' | 'snow' | 'dust' | 'wisp' | 'ember'
  /** 화면 가장자리 그늘 색 */
  shade: string
  /** 주인공 둘레만 밝히는 어둠 (0이면 없음) */
  dark: number
  /** 걸을 수 없는 곳에 곱하는 색, 길 색 */
  wall: string
  road: string
}

const N = (x: number, y: number, w = 1, h = 1): PropDef => ({ sheet: 'tile/nature', r: [x * 16, y * 16, w * 16, h * 16] })
const E = (x: number, y: number, w = 1, h = 1): PropDef => ({ sheet: 'tile/element', r: [x * 16, y * 16, w * 16, h * 16] })
const D = (x: number, y: number, w = 1, h = 1): PropDef => ({ sheet: 'tile/dungeon', r: [x * 16, y * 16, w * 16, h * 16] })
const mon = (s: string): Walker => ({ sheet: `actor/${s}`, kind: 'mon' })
const chr = (s: string): Walker => ({ sheet: `actor/${s}`, kind: 'chr' })

const bushes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => N(i, 10))

export const LOOKS: Record<DepthDef['look'], Look> = {
  field: {
    base: [0, 12],
    details: [
      [1, 12],
      [2, 12],
      [3, 12],
      [4, 12],
    ],
    patch: [0, 7],
    tint: null,
    cracks: null,
    inner: [...bushes, N(0, 11), N(1, 11), N(2, 11), N(3, 11), N(7, 11), N(0, 8, 2, 2), N(15, 9), N(18, 9)],
    border: [N(0, 0, 2, 2), N(2, 0, 2, 2), N(16, 0, 2, 2), N(18, 0, 2, 2), N(3, 18, 3, 3), N(0, 18, 3, 3)],
    roster: {
      grunt: [mon('mushroom'), mon('snake')],
      runner: [mon('bear')],
      brute: [mon('beast')],
      shooter: [mon('owl')],
      bat: [mon('yellowbat')],
      elite: [chr('demonred')],
    },
    boss: { sheet: 'boss/troll', fw: 64, fh: 60, n: 6, face: 'face/troll' },
    air: 'leaf',
    shade: 'rgba(10,20,8,0.55)',
    dark: 0,
    wall: '#4a6a3c',
    road: '#9a7450',
  },
  snow: {
    base: [0, 19],
    details: [
      [1, 19],
      [2, 19],
      [3, 19],
      [4, 19],
    ],
    patch: null,
    tint: '#96a4c2',
    cracks: null,
    inner: [N(2, 12, 2, 2), N(0, 12, 2, 2), N(4, 12), N(5, 12), N(6, 12), N(1, 14), N(1, 15), N(8, 13), N(9, 13)],
    border: [N(8, 0, 2, 2), N(10, 0, 2, 2), N(12, 0, 2, 2), N(6, 18, 3, 3)],
    roster: {
      grunt: [mon('slime'), mon('spirit')],
      runner: [mon('bluebat')],
      brute: [mon('beast2')],
      shooter: [mon('flam2')],
      bat: [mon('bluebat')],
      elite: [chr('eskimo')],
    },
    boss: { sheet: 'boss/frost', fw: 64, fh: 60, n: 4, face: 'face/frost' },
    air: 'snow',
    shade: 'rgba(20,30,60,0.5)',
    dark: 0,
    wall: '#6c7a98',
    road: '#8c96aa',
  },
  marble: {
    base: [0, 19],
    details: [
      [1, 19],
      [2, 19],
      [3, 19],
      [4, 19],
    ],
    patch: null,
    tint: '#f4ead6',
    cracks: null,
    paved: '#a89a84',
    inner: [N(11, 12), N(11, 13), N(6, 11), N(2, 11), N(4, 10), N(17, 16), N(18, 16), N(19, 16), N(18, 9), E(3, 2)],
    border: [N(16, 5, 4, 3), N(16, 8, 2, 2), N(16, 0, 2, 2), N(18, 0, 2, 2), N(16, 5, 4, 3)],
    roster: {
      grunt: [mon('snake2'), mon('lizard')],
      runner: [mon('eye')],
      brute: [chr('gladiatorblue')],
      shooter: [mon('larva')],
      bat: [mon('yellowbat')],
      elite: [chr('knightgold')],
    },
    boss: { sheet: 'boss/talos', fw: 64, fh: 60, n: 4, face: 'face/talos' },
    air: 'dust',
    shade: 'rgba(30,24,12,0.35)',
    dark: 0,
    wall: '#8a8272',
    road: '#fffaee',
  },
  underworld: {
    base: [11, 19],
    details: [
      [12, 19],
      [13, 19],
      [14, 19],
      [15, 19],
    ],
    patch: [11, 14],
    tint: '#6e5c8a',
    cracks: null,
    inner: [E(4, 2, 1, 2), E(5, 2, 1, 2), E(3, 2), D(3, 2), D(4, 2), D(6, 2), D(3, 3), D(4, 3), N(4, 14), N(5, 14), N(18, 9)],
    border: [N(4, 0, 2, 2), N(16, 5, 4, 3), N(16, 8, 2, 2)],
    roster: {
      grunt: [mon('skull'), chr('skeleton')],
      runner: [mon('eye2')],
      brute: [chr('skeletondemon')],
      shooter: [mon('skullblue')],
      bat: [mon('bluebat')],
      elite: [chr('vampire')],
    },
    boss: { sheet: 'boss/thanatos', fw: 64, fh: 60, n: 4, face: 'face/thanatos' },
    air: 'wisp',
    shade: 'rgba(8,4,20,0.75)',
    dark: 0.55,
    wall: '#3a2c4c',
    road: '#5a4868',
  },
  ember: {
    base: [11, 19],
    details: [
      [12, 19],
      [13, 19],
      [14, 19],
      [15, 19],
    ],
    patch: [11, 14],
    tint: '#6e3428',
    cracks: '#ff8a2a',
    inner: [N(15, 9), N(0, 14), N(2, 14), N(4, 15), N(5, 15), N(6, 15), D(2, 2, 1, 2)],
    border: [N(4, 0, 2, 2)],
    roster: {
      grunt: [mon('flam'), mon('spirit2')],
      runner: [mon('dragonyellow')],
      brute: [mon('mole')],
      shooter: [mon('cyclope')],
      bat: [mon('yellowbat')],
      elite: [chr('demongreen')],
    },
    boss: { sheet: 'boss/surt', fw: 64, fh: 72, n: 4, face: 'face/surt' },
    air: 'ember',
    shade: 'rgba(30,5,0,0.7)',
    dark: 0.35,
    wall: '#4a2018',
    road: '#2a1410',
  },
}

/** 걷는 그림의 한 장 위치: dir 0 아래, 1 위, 2 왼쪽, 3 오른쪽 */
export function walkerFrame(dir: number, step: number): [number, number] {
  return [dir * 16, (step % 4) * 16]
}

/** 바라보는 각도 → 방향 칸 */
export function dirOf(dx: number, dy: number): number {
  if (Math.abs(dx) > Math.abs(dy) * 0.8) return dx < 0 ? 2 : 3
  return dy < 0 ? 1 : 0
}

/** 6~10 지역: 색 바꾸기 말고도 그곳만의 것 (공기, 어둠, 웅덩이, 표지물, 밀도) */
export const DEPTH_EXTRA: Record<number, Partial<Look>> = {
  6: { air: 'wisp', airColor: '#d8ff6a', dark: 0.32, shade: 'rgba(4,8,30,0.6)', density: 0.4, marks: 'elf', boss: { sheet: 'boss/elder', fw: 64, fh: 64, n: 4, face: 'face/elder' } },
  // 니플헤임: 눈 덮인 침엽수 대신 안개 속 마른 숲과 바위
  7: { roster: { grunt: [mon('skullblue'), mon('owl')], runner: [mon('eye')], brute: [mon('cyclope')], shooter: [mon('larva')], bat: [mon('bluebat')], elite: [chr('knight')] }, border: [N(0, 5, 4, 3), N(0, 5, 4, 3), N(16, 8, 2, 2)], fog: true, dark: 0.18, shade: 'rgba(30,20,50,0.55)', density: 0.42, marks: 'mist', boss: { sheet: 'boss/fog', fw: 72, fh: 64, n: 4, face: 'face/fog' } },
  8: { roster: { grunt: [mon('slime'), mon('lizard')], runner: [mon('eye2')], brute: [mon('beast2')], shooter: [mon('flam2')], bat: [mon('bluebat')], elite: [chr('gladiatorblue')] }, pool: 'water', air: 'wisp', airColor: '#aef8ff', density: 0.26, shade: 'rgba(0,30,40,0.45)', marks: 'coral', boss: { sheet: 'boss/triton', fw: 64, fh: 64, n: 4, face: 'face/triton' } },
  9: { roster: { grunt: [mon('eye'), mon('larva')], runner: [mon('beast')], brute: [mon('cyclope')], shooter: [mon('owl')], bat: [mon('bluebat')], elite: [chr('knight')] }, cracks: '#ff3a3a', dark: 0.36, density: 0.3, shade: 'rgba(30,0,8,0.6)', marks: 'abyss', boss: { sheet: 'boss/nyx', fw: 80, fh: 60, n: 4, face: 'face/nyx' } },
  // 아스가르드: 마른 나무 대신 금빛 잎의 나무 (무스펠헤임과 다른 곳으로 보이게)
  10: { border: [N(9, 18, 3, 3), N(9, 18, 3, 3), N(4, 0, 2, 2)], cracks: '#ffd84a', marks: 'asgard', density: 0.4, shade: 'rgba(40,20,0,0.55)', boss: { sheet: 'boss/serpent', fw: 80, fh: 64, n: 4, face: 'face/serpent' } },
}
