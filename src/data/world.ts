/** 적, 깊이, 제단 강화의 숫자. 밸런스는 여기서 고치고 `npm run sim`으로 첫 판 길이를 다시 잰다. */

/** grunt 쫓기, runner 멈칫했다 돌진, shooter 거리를 두고 쏘기, bat 떼로 한 방향으로 훑고 지나가기, bear 밤숲 데모의 첫 싸움에만 나오는 곰 (game/bear.ts) */
export type FoeKind = 'grunt' | 'runner' | 'brute' | 'shooter' | 'bat' | 'elite' | 'boss' | 'bear'

export interface FoeDef {
  hp: number
  speed: number
  r: number
  dmg: number
  xp: number
}

export const FOES: Record<FoeKind, FoeDef> = {
  grunt: { hp: 16, speed: 24, r: 5, dmg: 8, xp: 1 },
  runner: { hp: 10, speed: 44, r: 5, dmg: 8, xp: 1 },
  brute: { hp: 60, speed: 17, r: 7, dmg: 20, xp: 4 },
  shooter: { hp: 14, speed: 22, r: 5, dmg: 6, xp: 2 },
  bat: { hp: 6, speed: 64, r: 4, dmg: 4, xp: 1 },
  elite: { hp: 320, speed: 21, r: 10, dmg: 26, xp: 12 },
  boss: { hp: 4800, speed: 19, r: 16, dmg: 34, xp: 40 },
  // 체력은 주먹의 수로 정하고(BEAR), 움직임과 몸은 game/bear.ts 의 것을 쓴다
  bear: { hp: 1, speed: 0, r: 23, dmg: 0, xp: 0 },
}

/**
 * 곰과의 첫 싸움. fists 는 주먹 몇 번의 체력인가(치명타와 박힌 틈을 빼고 센다), stuck 은 앞발이 박힌 동안 맞는 피해의 배수,
 * hit 은 내리치기 한 번에 잃는 체력의 몫, floor 는 곰에게 맞아서는 이 아래로 내려가지 않는 몫, reach 는 맨주먹의 빛이 지나는 거리
 */
export const BEAR = { fists: 62, stuck: 2, hit: 0.1, floor: 0.2, reach: 34 }

/** 깊이 d의 적 체력·피해 배율과 신앙 배율 */
export const depthHp = (d: number) => Math.pow(2.7, d - 1)
export const depthDmg = (d: number) => Math.pow(1.7, d - 1)
/** 첫 지역 적이 주는 피해 배율 (첫 원정에서 첫 수호자까지 닿고 합성을 맛보게) */
export const FIRST_REGION_DMG = 0.65
/** 수호자는 지역마다 조금 덜 가파르게 단단해진다 (싸움이 1분 남짓에 끝나게) */
export const bossHp = (d: number) => Math.pow(2.4, d - 1)
export const depthFaith = (d: number) => Math.pow(1.8, d - 1)

/** 적 하나를 쓰러뜨릴 때 신앙: (1 + 경험치) × 이 값 × 지역·신앙·별 배율 */
export const FAITH_PER_KILL = 1
/** 수호자를 쓰러뜨릴 때 한꺼번에 쏟아지는 신앙 (지역·신앙·별 배율 전) */
export const GUARDIAN_FAITH = 120

export interface DepthDef {
  name: string
  /** 겉모습 이름 (render/looks.ts) */
  look: 'field' | 'snow' | 'marble' | 'underworld' | 'ember'
  boss: string
  /** 6~10 지역: 앞 지역 그림의 색을 바꾼다 "색상각,채도,밝기" (render/tone.ts) */
  tone?: string
  /** 적 그림만 따로 바꿀 색 (없으면 바닥과 반대 밝기로 저절로) */
  foeTone?: string
}

export const DEPTHS: DepthDef[] = [
  { name: '미드가르드 들판', look: 'field', boss: '들판의 트롤 왕' },
  { name: '요툰헤임 눈길', look: 'snow', boss: '바위 거인 흐룽니르', foeTone: '18,1.5,0.62' },
  { name: '올림포스 신전', look: 'marble', boss: '청동 거인 탈로스' },
  { name: '하데스의 문', look: 'underworld', boss: '죽음의 그림자 타나토스' },
  { name: '무스펠헤임', look: 'ember', boss: '불의 거인 수르트' },
  { name: '알프헤임 밤숲', look: 'field', boss: '밤숲의 사슴뿔 현자', tone: '150,1,0.72' },
  { name: '니플헤임 안개', look: 'snow', boss: '안개 거인 베르겔미르', tone: '38,0.85,0.74', foeTone: '20,1.3,0.55' },
  { name: '가라앉은 아틀란티스', look: 'marble', boss: '파도의 거인 트리톤', tone: '150,1.25,0.86', foeTone: '30,1.1,0.7' },
  { name: '타르타로스', look: 'underworld', boss: '밤의 여신 닉스', tone: '-40,0.6,0.92' },
  { name: '불타는 아스가르드', look: 'ember', boss: '세계뱀 요르문간드', tone: '32,1.05,1.12', foeTone: '170,1.0,0.6' },
]
/** 열 너머는 색을 돌려 쓴다 */
export const depthDef = (d: number): DepthDef => DEPTHS[(d - 1) % DEPTHS.length]!
export const depthName = (d: number) => (d <= DEPTHS.length ? depthDef(d).name : `${depthDef(d).name} ${Math.ceil(d / DEPTHS.length)}층`)

export type UpgradeId = 'str' | 'vit' | 'agi' | 'fth' | 'start' | 'choice' | 'reroll'
export interface UpgradeDef {
  id: UpgradeId
  name: string
  base: number
  max: number
  desc: (level: number) => string
  /** 제단 카드에 쓰는 짧은 앞부분과 단계별 값: "주는 피해" + "+15%" */
  what: string
  val: (level: number) => string
}
export const UPGRADES: UpgradeDef[] = [
  { id: 'str', name: '힘', base: 20, max: 30, what: '주는 피해', val: (l) => `+${15 * l}%`, desc: (l) => `주는 피해 +${15 * l}%` },
  { id: 'vit', name: '체력', base: 15, max: 30, what: '최대 체력', val: (l) => `+${25 * l}`, desc: (l) => `최대 체력 +${25 * l}` },
  { id: 'agi', name: '민첩', base: 25, max: 15, what: '공격 속도', val: (l) => `+${8 * l}%`, desc: (l) => `공격 속도 +${8 * l}%` },
  { id: 'fth', name: '신앙', base: 40, max: 20, what: '얻는 신앙', val: (l) => `+${25 * l}%`, desc: (l) => `얻는 신앙 +${25 * l}%` },
  { id: 'start', name: '시작 유물', base: 120, max: 2, what: '처음부터 가진 유물', val: (l) => `${l}개`, desc: (l) => `다시 일어날 때 유물 ${l}개를 들고 시작한다` },
  { id: 'choice', name: '선택지', base: 220, max: 1, what: '유물 선택지', val: (l) => `${3 + l}개`, desc: (l) => `유물을 얻을 때 고를 수 있는 수 ${3 + l}개` },
  { id: 'reroll', name: '다시 뽑기', base: 160, max: 3, what: '일어날 때마다 유물 바꾸기', val: (l) => `${l}번`, desc: (l) => `다시 일어날 때마다 유물 고르기를 ${l}번 새로 뽑는다` },
]
export const upgradeCost = (u: UpgradeDef, level: number) => Math.round(u.base * Math.pow(1.7, level))

/** 별 하나마다 피해와 신앙 배율 */
export const STAR_MUL = 1.25
