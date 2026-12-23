import type { Realm, RelicId } from './relics'

/**
 * 신의 힘(클래스): 짝이 정해진 두 유물을 끝 단계까지 키우면 합쳐진다.
 * 클래스 둘을 각성시키면 다시 승천한다. 숫자는 여기서만 고친다 (DESIGN.md 8장).
 */
export type ClassId = 'thor' | 'odin' | 'loki' | 'athena' | 'poseidon' | 'twins' | 'hades' | 'hephaestus' | 'zeus' | 'hermes' | 'freyja' | 'valkyrie'
export type ClassRealm = Realm | 'mixed'

export interface ClassDef {
  id: ClassId
  name: string
  /** 합쳐지는 두 유물 */
  a: RelicId
  b: RelicId
  realm: ClassRealm
  /** 고유 기술 (각성 단계 1~3) */
  desc: (awake: number) => string
  /** 겉모습 한 줄 */
  look: string
  /** 대표 색 (빛, 테두리) */
  col: string
}

/** 합성 조건: 두 유물이 이 단계 (신의 불씨를 쓰면 FUSE_EMBER) */
export const FUSE_LEVEL = 5
export const FUSE_EMBER = 4
/** 합친 유물의 효과 단계: 발현하면 3으로 줄고, 각성마다 +1 (대가: 고유 기술·피해 배율·빈 칸 둘을 얻는 대신 두 유물은 약해진다) */
export const FUSED_POWER = 3
/** 각성: 발현한 뒤 이만큼 쓰러뜨리면 2단계, 3단계 */
export const AWAKE_KILLS = [120, 360] as const
/** 클래스 하나마다 주는 피해 배율 (곱해진다) */
export const CLASS_DMG = 1.35
/** 공명: 합성 짝을 함께 가진 유물은 고를 때 단계가 이만큼 더 오른다 */
export const RESONANCE = 1
/** 갈림길 유물이 이 단계에 닿고 두 짝을 다 가졌으면 어느 신에 바칠지 묻는다 */
export const VOW_LEVEL = 1
/** 맹세한 신은 합성하면 이 각성 단계에서 시작한다 */
export const VOW_AWAKE = 2
/** 합성 짝 하나만 가졌을 때 나머지 짝이 고르기에 끼어드는 확률 */
export const MATE_PULL = 0.55
/** 짝 하나가 이 단계에 닿으면 나머지 짝은 고르기에 반드시 끼어든다 */
export const MATE_SURE = 2
/** 수호신의 첫 유물(a)이 시작하는 단계 (한 신으로 굳지 않게 1단계만) */
export const PATRON_LEVEL = 1
/** 수호신이 새 목숨마다 쥐여 주는 신의 불씨 */
export const PATRON_EMBER = 1
/** 쓰러지면 그 목숨에서 가장 키운 유물 하나를 다음 목숨에 이 단계로 이어 간다 */
export const CARRY_LEVEL = 2

export const CLASSES: Record<ClassId, ClassDef> = {
  thor: {
    id: 'thor',
    name: '토르의 힘',
    a: 'mjolnir',
    b: 'megingjord',
    realm: 'norse',
    desc: (w) => `${(5.5 - 0.5 * w).toFixed(1)}초마다 천둥 강타: 둘레를 내리쳐 피해 ${3 + w}배, 맞은 적마다 번개가 튄다`,
    look: '날개 투구와 붉은 망토',
    col: '#ffd84a',
  },
  odin: {
    id: 'odin',
    name: '오딘',
    a: 'gungnir',
    b: 'huginn',
    realm: 'norse',
    desc: (w) => `창이 적을 쫓아가고, ${(4.5 - 0.5 * w).toFixed(1)}초마다 까마귀 떼가 적 ${4 + 2 * w}마리에 내리꽂힌다. 치명타 +15%`,
    look: '챙 넓은 모자와 푸른 외투',
    col: '#8fb6ff',
  },
  loki: {
    id: 'loki',
    name: '로키',
    a: 'loki',
    b: 'draupnir',
    realm: 'norse',
    desc: (w) => `허수아비가 ${w >= 3 ? '셋' : '둘'} 서고, 터질 때 금빛 고리가 함께 터진다 (피해 +${25 * w}%)`,
    look: '초록 뿔 투구와 초록 망토',
    col: '#7be36a',
  },
  athena: {
    id: 'athena',
    name: '아테나',
    a: 'aegis',
    b: 'nike',
    realm: 'greek',
    desc: (w) => `${(6.5 - 0.5 * w).toFixed(1)}초마다 방패막(최대 체력 ${15 + 10 * w}%를 막음), 충격파에 맞은 적이 1초 멈춘다`,
    look: '깃털 꽂은 투구와 등의 둥근 방패',
    col: '#f4cc52',
  },
  poseidon: {
    id: 'poseidon',
    name: '포세이돈',
    a: 'trident',
    b: 'medusa',
    realm: 'greek',
    desc: (w) => `${(7.5 - 0.5 * w).toFixed(1)}초마다 해일이 앞을 쓸고 (피해 ${3 + w}배), 돌이 된 적은 피해를 두 배로 받는다`,
    look: '물빛 관과 바다색 망토',
    col: '#5fe0e8',
  },
  twins: {
    id: 'twins',
    name: '쌍둥이 신',
    a: 'apollo',
    b: 'artemis',
    realm: 'greek',
    desc: (w) => `화살이 ${1 + w}발 늘고 달빛이 3초마다 더 내린다. 해와 달이 몸 둘레를 돌며 닿는 적을 태운다`,
    look: '금빛 월계관과 흰 옷',
    col: '#fff3b0',
  },
  hades: {
    id: 'hades',
    name: '하데스',
    a: 'hades',
    b: 'fenrir',
    realm: 'mixed',
    desc: (w) => `쓰러진 적의 넋이 반드시 날아가고 (넋 ${w}개 더), 피 흘리던 적이 쓰러지면 둘레로 피가 번진다`,
    look: '검은 망토와 보랏빛 뿔 투구',
    col: '#c58bff',
  },
  hephaestus: {
    id: 'hephaestus',
    name: '헤파이스토스',
    a: 'hephaestus',
    b: 'brisingamen',
    realm: 'mixed',
    desc: (w) => `불꽃 구슬이 닿은 적 자리에 작은 쇳물이 남고, ${(5.5 - 0.5 * w).toFixed(1)}초마다 둘레에 불꽃이 터진다 (피해 ${2 + w}배)`,
    look: '가죽 앞치마와 달군 망치',
    col: '#ff8a3a',
  },
  zeus: {
    id: 'zeus',
    name: '제우스',
    a: 'aegis',
    b: 'kronos',
    realm: 'greek',
    desc: (w) => `${(5 - 0.5 * w).toFixed(1)}초마다 하늘에서 벼락이 적 ${2 + w}마리에 내리꽂히고 (피해 ${3 + w}배), 맞은 적은 잠깐 멈춘다`,
    look: '금빛 번개 관과 흰 망토',
    col: '#fff07a',
  },
  hermes: {
    id: 'hermes',
    name: '헤르메스',
    a: 'hermes',
    b: 'nike',
    realm: 'greek',
    desc: (w) => `몸이 날래져 이동·공격 속도 +${10 + 5 * w}%, ${(4 - 0.5 * w).toFixed(1)}초마다 바람 칼날이 적 ${3 + w}마리를 벤다`,
    look: '날개 달린 모자와 하늘색 망토',
    col: '#9ae8ff',
  },
  freyja: {
    id: 'freyja',
    name: '프레이야',
    a: 'brisingamen',
    b: 'idun',
    realm: 'norse',
    desc: (w) => `불꽃 구슬이 둘 늘고, ${(6 - 0.5 * w).toFixed(1)}초마다 황금빛이 터져 둘레를 태우고 (피해 ${2 + w}배) 체력 ${5 + 3 * w}%를 채운다`,
    look: '황금 목걸이와 꽃 머리띠',
    col: '#ffb0d0',
  },
  valkyrie: {
    id: 'valkyrie',
    name: '발키리',
    a: 'gungnir',
    b: 'sleipnir',
    realm: 'norse',
    desc: (w) => `${(4.5 - 0.5 * w).toFixed(1)}초마다 창 ${3 + w}자루를 부채꼴로 던지고 (피해 ${2 + w}배), 이동 속도 +15%`,
    look: '날개 투구와 은빛 망토',
    col: '#d8e4ff',
  },
}

export const CLASS_IDS = Object.keys(CLASSES) as ClassId[]
/** 이 유물이 들어가는 클래스들 (갈림길: 한 유물이 두 클래스에 들어가기도 한다) */
export const classesOf = (id: RelicId): ClassDef[] => CLASS_IDS.map((c) => CLASSES[c]).filter((c) => c.a === id || c.b === id)
/** 클래스에서 이 유물의 짝 */
export const mateIn = (c: ClassDef, id: RelicId): RelicId => (c.a === id ? c.b : c.a)

/**
 * 토르의 남은 유물 셋: 스위치를 켠 판에서만 쓴다 (`game/thor.ts`, 지금은 밤숲 데모). 토르가 된 뒤 하나를 골라 키운다.
 * 유물 칸을 차지하지 않고, 고른 것마다 벼락을 부르는 걸음이 다르다.
 */
export type ThorRelicId = 'gloves' | 'chariot' | 'hook'
export interface ThorRelicDef {
  id: ThorRelicId
  name: string
  desc: string
  /** 걷는 법 한마디 */
  walk: string
}
export const THOR_RELICS: Record<ThorRelicId, ThorRelicDef> = {
  gloves: { id: 'gloves', name: '쇠장갑', desc: '적의 탄과 돌진에 마주 걸어가면, 다치지 않고 벼락으로 되돌려준다', walk: '맞선다' },
  chariot: { id: 'chariot', name: '염소 수레', desc: '한 바퀴 돌아 달린 자국을 이으면, 그 안팎의 적에게 벼락이 친다', walk: '돈다' },
  hook: { id: 'hook', name: '낚싯바늘', desc: '큰 놈에게 바짝 다가가면 줄이 걸리고, 달아나면 그놈이 끌려오며 벼락이 친다', walk: '붙었다 달아난다' },
}
export const THOR_RELIC_IDS = Object.keys(THOR_RELICS) as ThorRelicId[]
/** 세 유물의 숫자 (모두 시작값. 거리는 픽셀, 시간은 초) */
export const THOR_RULE = {
  /** 토르가 된 뒤 이만큼 쓰러뜨리면 유물을 삼킨 정예가 온다 (켜는 쪽이 바꿀 수 있다) */
  kills: 120,
  /** 고른 뒤 저절로 치는 간격, 부른 벼락 사이의 가장 짧은 틈 */
  auto: 7,
  gap: 2.5,
  /** 벼락의 크기 (토르의 천둥 강타와 같다) */
  r: 64,
  /** 마주 걷는다고 치는 각도의 코사인 (60도 안) */
  face: 0.5,
  /** 쇠장갑: 손이 닿는 거리, 탄을 쏜 적에게 치는 벼락의 크기, 걸음에 힘이 실리는 빠르기(초)와 받는 데 드는 힘 */
  gloves: { reach: 18, back: 30, brace: 0.25, firm: 0.5 },
  /** 염소 수레: 자국이 남는 시간(천천히 달리면 두 배까지), 자국에 이만큼 다가서면 고리가 닫힌다, 가장 작은 고리의 넓이와 둥근 정도(원 1, 정사각형 0.79), 벼락이 고리 밖으로 번지는 거리, 닫힌 고리가 적을 기다리는 시간 */
  chariot: { keep: 6, snap: 18, area: 1400, round: 0.35, edge: 48, live: 2.5 },
  /** 낚싯바늘: 걸리는 거리, 이보다 멀어지면 끌려온다(휴대폰 세로 화면이 옆으로 97까지라 걸린 적이 몸까지 보이는 거리), 끌려와 서는 거리, 끌려오는 시간, 막 걸린 놈이 쓰러지지 않고 버티는 시간 */
  hook: { near: 45, far: 80, land: 60, time: 0.18, grip: 1.5 },
} as const

export type AscId = 'asgard' | 'olympus' | 'twilight'
export interface AscDef {
  id: AscId
  name: string
  desc: string
  col: string
  /** 이 두 클래스로 승천하나 */
  fits: (x: ClassRealm, y: ClassRealm) => boolean
  when: string
}
/** 두 신화권에 걸친 클래스(mixed)는 어느 쪽 승천에도 낄 수 있다 */
const inRealm = (r: Realm) => (x: ClassRealm, y: ClassRealm) => (x === r || x === 'mixed') && (y === r || y === 'mixed') && !(x === 'mixed' && y === 'mixed')
export const ASCENSIONS: Record<AscId, AscDef> = {
  asgard: { id: 'asgard', name: '아스가르드의 왕', desc: '6초마다 화면 곳곳에 벼락이 내리친다. 주는 피해 ×1.8', col: '#ffe066', fits: inRealm('norse'), when: '북유럽 클래스 둘 (두 신화권에 걸친 클래스도 낀다)' },
  olympus: { id: 'olympus', name: '올림포스의 주인', desc: '6초마다 빛기둥 다섯이 적 위로 내린다. 받는 피해 −30%, 초당 체력 1% 회복, 주는 피해 ×1.3', col: '#fff6d0', fits: inRealm('greek'), when: '그리스 클래스 둘 (두 신화권에 걸친 클래스도 낀다)' },
  twilight: { id: 'twilight', name: '신들의 황혼', desc: '6초마다 불비가 둘레에 쏟아진다. 대기 시간 −20%, 공격 속도 +25%, 주는 피해 ×1.2', col: '#ff7a4a', fits: () => true, when: '북유럽과 그리스 클래스 하나씩' },
}
/** 승천마다 다른 힘: 아스가르드는 한 방, 올림포스는 버팀, 황혼은 빠르기 */
export const ASC_FX: Record<AscId, { dmg: number; cd: number; aspd: number; armor: number; regen: number }> = {
  asgard: { dmg: 1.8, cd: 1, aspd: 1, armor: 1, regen: 0 },
  olympus: { dmg: 1.3, cd: 1, aspd: 1, armor: 0.7, regen: 0.01 },
  twilight: { dmg: 1.2, cd: 0.8, aspd: 1.25, armor: 1, regen: 0 },
}
/** 두 클래스로 될 승천 (북유럽 둘 → 아스가르드, 그리스 둘 → 올림포스, 걸친 클래스는 어느 쪽에도, 그 밖 → 황혼) */
export function ascensionFor(x: ClassId, y: ClassId): AscId {
  const a = CLASSES[x].realm
  const b = CLASSES[y].realm
  if (ASCENSIONS.asgard.fits(a, b)) return 'asgard'
  if (ASCENSIONS.olympus.fits(a, b)) return 'olympus'
  return 'twilight'
}
/** 승천의 힘이 터질 때 함께 터지는 클래스 기술 (그 기술의 대기 시간 이름). 같은 승천이라도 짝마다 함께 터지는 기술이 다르다 */
export const ASC_ECHO: Partial<Record<ClassId, string>> = {
  thor: 'c_thor', odin: 'c_odin', loki: 'loki', athena: 'c_athena', poseidon: 'c_poseidon', twins: 'c_twins',
  hephaestus: 'c_heph', zeus: 'c_zeus', hermes: 'c_hermes', freyja: 'c_freyja', valkyrie: 'c_valk',
}
/** 승천하려면 두 클래스 모두 이 각성 단계 */
export const ASC_AWAKE = 2
