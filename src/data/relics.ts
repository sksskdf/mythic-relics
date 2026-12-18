/**
 * 유물: 정예·수호자·숨은 유적에서 나오고, 주울 때 고른다. 단계는 1~5.
 * 숫자는 여기서만 고친다. 행동은 `game/relicActs.ts`가 이 표를 읽어 움직인다.
 */
export type Realm = 'norse' | 'greek'

export interface RelicDef {
  id: RelicId
  name: string
  realm: Realm
  /** 이 깊이의 수호자를 처음 이기면 원정에 나오기 시작한다 (0이면 처음부터) */
  unlock: number
  /** 단계마다의 설명 (단계는 1부터) */
  desc: (level: number) => string
}

export type RelicId = 'mjolnir' | 'megingjord' | 'aegis' | 'hermes' | 'gungnir' | 'apollo' | 'fenrir' | 'trident' | 'brisingamen' | 'medusa' | 'draupnir' | 'artemis' | 'sleipnir' | 'idun' | 'kronos' | 'nike' | 'huginn' | 'hephaestus' | 'loki' | 'hades'

export const MAX_RELIC_LEVEL = 5
export const MAX_RELICS = 6

export const RELICS: Record<RelicId, RelicDef> = {
  mjolnir: { id: 'mjolnir', name: '묠니르', realm: 'norse', unlock: 0, desc: (l) => `2초마다 번개가 적 ${2 + l}마리를 잇따라 친다` },
  megingjord: { id: 'megingjord', name: '메긴교르드', realm: 'norse', unlock: 0, desc: (l) => `주는 피해 +${30 * l}%, 베기가 넓어진다` },
  aegis: { id: 'aegis', name: '아이기스', realm: 'greek', unlock: 0, desc: (l) => `${(4 - 0.5 * l).toFixed(1)}초마다 충격파로 적을 밀쳐 내고, 받는 피해가 ${12 * l}% 줄어든다` },
  hermes: { id: 'hermes', name: '헤르메스의 신발', realm: 'greek', unlock: 0, desc: (l) => `이동 속도와 공격 속도 +${15 * l}%` },
  gungnir: { id: 'gungnir', name: '궁니르', realm: 'norse', unlock: 0, desc: (l) => `1.5초마다 꿰뚫는 창을 던진다 (피해 ${(1.6 + 0.6 * l).toFixed(1)}배)` },
  apollo: { id: 'apollo', name: '아폴론의 활', realm: 'greek', unlock: 0, desc: (l) => `1.1초마다 빛의 화살 ${l}발을 쏜다` },
  fenrir: { id: 'fenrir', name: '펜리르의 송곳니', realm: 'norse', unlock: 2, desc: (l) => `베인 적이 3초 동안 피를 흘린다 (초당 피해의 ${20 + 20 * l}%)` },
  trident: { id: 'trident', name: '포세이돈의 삼지창', realm: 'greek', unlock: 2, desc: (l) => `2.8초마다 물결 ${2 + l}줄이 사방으로 퍼진다` },
  brisingamen: { id: 'brisingamen', name: '브리싱가멘', realm: 'norse', unlock: 3, desc: (l) => `불꽃 구슬 ${1 + l}개가 몸 둘레를 돌며 닿는 적을 태운다` },
  medusa: { id: 'medusa', name: '메두사의 머리', realm: 'greek', unlock: 3, desc: (l) => `3.5초마다 앞쪽의 적을 ${(1.2 + 0.2 * l).toFixed(1)}초 동안 돌로 굳힌다` },
  draupnir: { id: 'draupnir', name: '드라우프니르', realm: 'norse', unlock: 4, desc: (l) => `적을 쓰러뜨리면 ${10 + 6 * l}% 확률로 금빛 고리가 터진다` },
  artemis: { id: 'artemis', name: '아르테미스의 달빛', realm: 'greek', unlock: 4, desc: (l) => `2.4초마다 달빛 ${1 + l}줄기가 적 위로 내리꽂힌다` },
  // 몸을 키우는 유물: 스스로 공격하지 않고 다른 힘을 받쳐 준다
  sleipnir: { id: 'sleipnir', name: '슬레이프니르의 편자', realm: 'norse', unlock: 0, desc: (l) => `이동 속도 +${10 * l}%, 보석을 ${40 * l}% 더 멀리서 끌어온다` },
  idun: { id: 'idun', name: '이둔의 황금 사과', realm: 'norse', unlock: 1, desc: (l) => `치명타 확률 +${6 * l}%, 치명타 피해 +${20 * l}%` },
  kronos: { id: 'kronos', name: '크로노스의 모래시계', realm: 'greek', unlock: 1, desc: (l) => `모든 유물의 대기 시간 -${7 * l}%` },
  nike: { id: 'nike', name: '니케의 날개', realm: 'greek', unlock: 0, desc: (l) => `베기가 닿는 거리 +${12 * l}%, 초당 체력 ${(0.4 * l).toFixed(1)}% 회복` },
  // 깊은 지역에서 열리는 유물: 싸우는 모습이 크게 바뀐다
  huginn: { id: 'huginn', name: '후긴과 무닌', realm: 'norse', unlock: 5, desc: (l) => `까마귀 ${1 + l}마리가 둘레를 날며 0.9초마다 적을 쪼아 댄다` },
  hephaestus: { id: 'hephaestus', name: '헤파이스토스의 모루', realm: 'greek', unlock: 5, desc: (l) => `3초마다 망치를 내리쳐 쇳물 웅덩이를 남긴다 (2.5초, 초당 피해의 ${60 + 25 * l}%)` },
  loki: { id: 'loki', name: '로키의 가면', realm: 'norse', unlock: 6, desc: (l) => `${(6 - 0.5 * l).toFixed(1)}초마다 허수아비가 적을 끌어모았다가 터진다 (피해 ${(2 + 0.5 * l).toFixed(1)}배)` },
  hades: { id: 'hades', name: '하데스의 투구', realm: 'greek', unlock: 6, desc: (l) => `적이 쓰러지면 ${20 + 12 * l}% 확률로 넋이 날아가 다른 적을 친다` },
}

export const RELIC_IDS = Object.keys(RELICS) as RelicId[]

export const REALM_NAME: Record<Realm, string> = { norse: '북유럽', greek: '그리스' }

/** 같은 신화권 유물을 n개 모으면 붙는 묶음 효과 */
export interface SetDef {
  key: string
  realm: Realm
  n: number
  name: string
  desc: string
}
export const SETS: SetDef[] = [
  { key: 'norse2', realm: 'norse', n: 2, name: '전사의 피', desc: '공격 속도 +20%' },
  { key: 'norse4', realm: 'norse', n: 4, name: '라그나로크', desc: '처치할 때 25% 확률로 둘레에 벼락' },
  { key: 'greek2', realm: 'greek', n: 2, name: '올림포스의 가호', desc: '초당 체력 1.5% 회복' },
  { key: 'greek4', realm: 'greek', n: 4, name: '신들의 왕', desc: '모든 유물의 대기 시간 -30%' },
]

/** 짝이 맞는 두 유물을 함께 들면 열리는 시너지: 싸우는 모습이 바뀐다 */
export interface SynergyDef {
  key: SynergyKey
  a: RelicId
  b: RelicId
  name: string
  desc: string
}
export type SynergyKey = 'stormShield' | 'sunSpear' | 'bloodTide' | 'galeMight' | 'sunMoon' | 'goldStone' | 'stormHoof' | 'goldenAge' | 'stillNight' | 'victorySpear' | 'windHoof' | 'goldTide' | 'endlessFire' | 'huntVictory' | 'ravenStorm' | 'forgeFire' | 'trickSoul'
export const SYNERGIES: SynergyDef[] = [
  { key: 'stormShield', a: 'mjolnir', b: 'aegis', name: '폭풍의 방패', desc: '충격파가 번개를 함께 날린다' },
  { key: 'sunSpear', a: 'gungnir', b: 'apollo', name: '태양창', desc: '화살이 적을 꿰뚫고 피해 +50%' },
  { key: 'bloodTide', a: 'fenrir', b: 'trident', name: '피의 조수', desc: '물결에 맞은 적도 피를 흘린다' },
  { key: 'sunMoon', a: 'brisingamen', b: 'artemis', name: '해와 달', desc: '불꽃 구슬이 2개 늘고, 달빛이 구슬 자리에도 내린다' },
  { key: 'goldStone', a: 'draupnir', b: 'medusa', name: '황금 석상', desc: '굳은 적이 쓰러지면 반드시 금빛 고리가 터진다' },
  { key: 'galeMight', a: 'megingjord', b: 'hermes', name: '질풍의 힘', desc: '베기가 두 번 연달아 나간다' },
  { key: 'stormHoof', a: 'mjolnir', b: 'kronos', name: '멈춘 시간의 번개', desc: '번개가 적 3마리를 더 잇는다' },
  { key: 'goldenAge', a: 'idun', b: 'apollo', name: '황금 화살', desc: '화살이 2발 더 나간다' },
  { key: 'stillNight', a: 'sleipnir', b: 'artemis', name: '달리는 달빛', desc: '달빛이 두 줄기 더 내린다' },
  { key: 'victorySpear', a: 'nike', b: 'gungnir', name: '승리의 창', desc: '창을 세 갈래로 던진다' },
  { key: 'windHoof', a: 'sleipnir', b: 'hermes', name: '바람의 발굽', desc: '달리는 동안 1초마다 발굽에서 번개가 튄다' },
  { key: 'goldTide', a: 'idun', b: 'trident', name: '황금 물결', desc: '물결이 2줄 더 퍼지고 치명타가 난다' },
  { key: 'endlessFire', a: 'brisingamen', b: 'kronos', name: '꺼지지 않는 불', desc: '불꽃 구슬이 하나 늘고 두 배 빨리 돈다' },
  { key: 'huntVictory', a: 'fenrir', b: 'nike', name: '사냥의 승리', desc: '피 흘리던 적을 쓰러뜨리면 체력을 조금 되찾는다' },
  { key: 'ravenStorm', a: 'huginn', b: 'hermes', name: '전령의 날개', desc: '까마귀가 한 마리 늘고 두 배 빨리 쪼아 댄다' },
  { key: 'forgeFire', a: 'hephaestus', b: 'brisingamen', name: '대장간의 불', desc: '쇳물 웅덩이가 두 배로 넓어지고 더 오래 남는다' },
  { key: 'trickSoul', a: 'loki', b: 'hades', name: '속임수의 넋', desc: '허수아비가 터지면 넋 다섯이 사방으로 날아간다' },
]
