import { MAX_RELIC_LEVEL, MAX_RELICS, RELIC_IDS, RELICS, SETS, SYNERGIES, type RelicId, type SynergyDef, type SynergyKey } from '../data/relics'
import { FISTS } from '../data/horde'
import { BEAR, FAITH_PER_KILL, FIRST_REGION_DMG, FOES, GUARDIAN_FAITH, UPGRADES, bossHp, depthDef, depthDmg, depthFaith, depthHp, type FoeKind } from '../data/world'
import { BEAR_FUSE, BEAR_ZONE, BearMind, FIST, M, type BearPhase } from './bear'
import { buildMap, isWalk, regionName, regionOf, regionX0, REGION_W, type Chest, type FacilityId, type Lair, type Pack, type Ruin, type WorldMap } from './map'
import { addItem, baseStats, costOf, gearOf, newItem, relicUnlocked, starMul, upgradeLevel, type Meta } from './meta'
import { ASC_AWAKE, ASC_ECHO, ASC_FX, AWAKE_KILLS, CLASSES, CLASS_IDS, FUSE_EMBER, FUSE_LEVEL, FUSED_POWER, CLASS_DMG, MATE_PULL, MATE_SURE, PATRON_LEVEL, PATRON_EMBER, CARRY_LEVEL, RESONANCE, VOW_AWAKE, VOW_LEVEL, THOR_RULE, ascensionFor, classesOf, mateIn, type AscId, type ClassId, type ThorRelicId } from '../data/classes'
import { noGear, type GearStats, type Item } from '../data/gear'
import { Blows } from './blows'
import { Fist } from './fist'
import type { Air, Core, FistSrc, GrowCue, GrowDials, GrowRules } from './fist-cue'
import { ThorRelics, type ThorEvent } from './thor'

/**
 * 하나로 이어진 세계를 걷는 한 사람. 화면이 바뀌지 않는다: 마을에서 나와 지역을 지나고,
 * 수호자를 이겨 문을 열고, 쓰러지면 마지막 성소에서 다시 일어난다 (유물과 레벨만 처음부터).
 * 그림·소리·DOM을 모른다: `step(dt)`로 흐르고, 보여 줄 일은 `events`에 쌓는다.
 */

export const HERO_R = 5
/** 이 거리 밖의 적은 멈춰 있다 (화면 밖에서 아무 일도 일어나지 않게) */
const ACTIVE = 460
/** 무리가 깨어나는 거리 */
const WAKE = 400
/** 성소 둘레 안전한 곳: 적이 들어오지 못하고 체력이 빨리 찬다 */
export const SAFE_R = 86
/** 제단 앞에 서면 제단을 연다 */
export const ALTAR_R = 26
/** 수호자가 기술을 내지른 뒤 내지르기 자세로 버티는 시간(초): 그림만 바뀌고 싸움 규칙에는 쓰이지 않는다 */
export const RECOIL = 0.45
/** 바로 쏘는 기술 앞에 기를 모으는 시간 (초) */
export const WINDUP = 0.55
/** 주먹에 맞은 놈을 바깥으로 미는 힘. 니케의 옆 주먹도 같다 (game/fist.ts) */
export const SHOVE = 5
/** 베기는 닿는 거리보다 이만큼 먼 적에게도 휘두르기 시작한다 */
const EAGER = 14

let shared: WorldMap | null = null
/** 모두가 함께 쓰는 세계 지도 (같은 씨앗이라 늘 같다) */
export const worldMap = () => (shared ??= buildMap())

export interface Foe {
  id: number
  kind: FoeKind
  x: number
  y: number
  hp: number
  max: number
  speed: number
  r: number
  dmg: number
  xp: number
  bleed: number
  bleedT: number
  /** 메두사에게 굳은 남은 시간 */
  stone: number
  /** 맞은 뒤 하얗게 번쩍이는 시간 */
  flash: number
  kx: number
  ky: number
  /** 걷는 모습 위상 */
  phase: number
  /** 어느 지역의 적인가 (겉모습과 신앙) */
  region: number
  /** 어느 무리 (0이면 떠도는 적) */
  pack: number
  /** 주인공을 알아챘나 */
  aggro: boolean
  /** 돌아갈 자리 */
  hx: number
  hy: number
  /** 수호자의 내리찍기 대기 */
  slam: number
  /** 수호자의 고유 공격 대기, 체력 절반 아래에서 성난 상태 */
  skill: number
  /** 수호자가 몇 번째 기술을 쓸 차례인가 (기술을 돌려 쓴다) */
  turn: number
  enraged: boolean
  /** 돌진·쏘기 대기, 돌진 준비(>0이면 멈칫), 한 방향으로 움직일 때의 속도 */
  cd: number
  wind: number
  dashT: number
  vx: number
  vy: number
  /** 쓰러뜨리면 유물을 떨구는 정예 */
  relic?: boolean
  /** 숨은 유적의 시험에서 나온 적 */
  trial?: boolean
  /** 비밀 신단의 시련 정예 (금빛 테두리가 더 굵다) */
  champion?: boolean
  /** 토르의 남은 유물을 삼킨 정예 (game/thor.ts) */
  gift?: boolean
  /** 수호자 공격 자세(그림만): 기를 모으는 남은 시간·전체 시간, 무슨 기술, 어느 쪽을 보나, 내지른 뒤 움찔 */
  cast?: number
  castT?: number
  castKind?: string
  lx?: number
  ly?: number
  recoil?: number
  /** 기를 모은 뒤 쏘기까지 남은 시간 (바로 쏘는 기술) */
  defer?: number
  /** 벼르고 있는 한 대와 겨눈 자리, 이번 돌진이나 비행으로 이미 쳤나 (game/blows.ts) */
  blow?: Telegraph
  spent?: boolean
  /** 주먹에 맞아 나는 중이거나 누워 있다, 가슴에 마지막 조각을 박고 왔다 (game/fist-cue.ts) */
  air?: Air
  core?: Core
}

/** 유물이 어디서 나왔나: 정예, 수호자, 숨은 유적의 시험 */
export type RelicFrom = 'elite' | 'guardian' | 'ruin' | 'shrine' | 'fuse' | 'start'

/** 적이 쏜 것 */
export type BulletKind = 'ice' | 'rock' | 'soul' | 'ember' | 'star' | 'venom'

/** 수호자가 쏘는 탄의 생김새 (지역 번호 1~10) */
export const BOSS_SHOT: Record<number, BulletKind> = { 1: 'rock', 2: 'ice', 3: 'rock', 4: 'soul', 5: 'ember', 6: 'rock', 7: 'ice', 8: 'soul', 9: 'star', 10: 'venom' }

export interface Bullet {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  dmg: number
  /** 생김새: 얼음 조각, 돌, 넋, 불씨, 별, 독 (규칙은 모두 같다) */
  kind?: BulletKind
  /** 쏜 적 */
  by?: number
}

export interface Shot {
  kind: 'spear' | 'arrow' | 'wave' | 'soul'
  x: number
  y: number
  vx: number
  vy: number
  r: number
  dmg: number
  pierce: number
  life: number
  bleed: boolean
  hit: Set<number>
}

export interface Gem {
  x: number
  y: number
  v: number
  /** 유물 (보석 대신 빛기둥 속 유물 상자) */
  relic?: RelicFrom
  got?: boolean
}

/** 수호자의 내리찍기 예고: 시간이 다 되면 그 원 안에 있으면 맞는다 */
export interface Telegraph {
  x: number
  y: number
  r: number
  /** line이면 (x,y)에서 (x2,y2)까지 너비 r의 띠 */
  shape?: 'line'
  x2?: number
  y2?: number
  t: number
  total: number
  dmg: number
  /** 내리찍기를 한 적 (수호자의 다른 기술에는 없다): 쇠장갑으로 받을 수 있다 */
  by?: number
}

export type RunEvent =
  | { type: 'swing'; x: number; y: number; a: number; r: number }
  | { type: 'hit'; x: number; y: number; amt: number; crit: boolean; color: string; big: boolean; src: HitSrc; boss: boolean }
  | { type: 'kill'; x: number; y: number; kind: FoeKind; id: number; region: number }
  | { type: 'bolt'; pts: [number, number][] }
  | { type: 'ring'; x: number; y: number; r: number }
  | { type: 'throw'; kind: Shot['kind'] }
  /** 주인공이 맞았다: 얼마나, 어디서 (닿아서 받는 피해는 0.35초마다 모아서 한 번). from 은 친 것의 자리다 (탄은 날아온 쪽) */
  | { type: 'hurt'; amt: number; x: number; y: number; big: boolean; from?: { x: number; y: number } }
  /** 벼르던 적이 겨눈 자리를 쳤다. 맞았으면 hurt 가 뒤따르고, 쇠장갑으로 받았으면 thorCatch 가 앞선다 (game/blows.ts) */
  | { type: 'blow'; id: number; x: number; y: number; r: number; big: boolean }
  | { type: 'gem' }
  /** 유물을 주웠다: 잠깐 세계가 멈추고 빛기둥이 선 뒤 고르기 창이 열린다 */
  | { type: 'relicFound'; from: RelicFrom; x: number; y: number }
  /** 레벨이 올랐다: 고르기 없이 조금 강해진다 */
  | { type: 'levelUp'; level: number }
  /** 숨은 유적의 시험: 시작(물결 번호), 성공, 멀리 떠나 그만둠 */
  | { type: 'trial'; state: 'wave' | 'won' | 'left'; wave: number; x: number; y: number; secret?: boolean }
  | { type: 'relic'; id: RelicId; level: number }
  | { type: 'unlock'; title: string; name: string; desc: string; synergy: boolean }
  | { type: 'boss'; name: string; region: number; x: number; y: number }
  | { type: 'bossLeave' }
  | { type: 'victory'; x: number; y: number; foes: [number, number][] }
  | { type: 'slam'; x: number; y: number; r: number }
  /** 곰이 새 상태에 들었다 (Rules.prelude) */
  | { type: 'bear'; phase: BearPhase; x: number; y: number }
  | { type: 'beam'; x: number; y: number; x2: number; y2: number }
  | { type: 'enrage'; x: number; y: number; region: number }
  | { type: 'bossSkill'; x: number; y: number; kind: 'charge' | 'ice' | 'beam' | 'spin' | 'fire' }
  /** 수호자가 모은 기를 내지른 순간 (그림·소리용) */
  | { type: 'bossStrike'; x: number; y: number; region: number; kind: string; lx: number; ly: number }
  | { type: 'spit'; x: number; y: number }
  | { type: 'dash'; id: number }
  | { type: 'shrine'; region: number; first: boolean; x: number; y: number }
  | { type: 'region'; region: number; name: string }
  | { type: 'gate'; region: number; x: number; y: number }
  | { type: 'faith'; x: number; y: number; amt: number; big: boolean }
  | { type: 'ambush'; x: number; y: number }
  | { type: 'down'; carry: RelicId | null; t: number; kills: number; faith: number; level: number; region: number; gift: number }
  | { type: 'revive'; x: number; y: number }
  | { type: 'travel'; x: number; y: number }
  | { type: 'gaze'; x: number; y: number; a: number; r: number }
  | { type: 'moon'; x: number; y: number; r: number }
  | { type: 'gold'; x: number; y: number; r: number }
  /** 까마귀가 적을 쪼았다 (까마귀 자리에서 적까지) */
  | { type: 'peck'; x: number; y: number; x2: number; y2: number }
  /** 헤파이스토스의 망치가 내리쳤다 */
  | { type: 'anvil'; x: number; y: number; r: number }
  /** 로키의 허수아비: 섰다, 터졌다 */
  | { type: 'decoy'; x: number; y: number }
  | { type: 'trick'; x: number; y: number; r: number }
  /** 신의 힘 발현 (처음이면 신들의 전당에 새겨진다), 각성, 승천 */
  | { type: 'fuse'; cls: ClassId; x: number; y: number; first: boolean; patron: boolean }
  | { type: 'vow'; cls: ClassId; x: number; y: number }
  | { type: 'awake'; cls: ClassId; level: number; x: number; y: number }
  | { type: 'ascend'; asc: AscId; x: number; y: number; first: boolean }
  /** 클래스 고유 기술: 토르의 천둥 강타, 아테나의 방패막, 포세이돈의 해일, 헤파이스토스의 불꽃 */
  | { type: 'thunder'; x: number; y: number; r: number }
  | { type: 'shield'; on: boolean; x: number; y: number }
  | { type: 'burst'; x: number; y: number; r: number; col: string }
  /** 승천 고유 기술: 빛기둥, 불비 한 방울 */
  | { type: 'pillar'; x: number; y: number; r: number }
  | { type: 'meteor'; x: number; y: number; r: number }
  /** 장비를 얻었다 (빈 칸이면 바로 찼다), 쇳조각, 상자 열림, 신의 불씨 */
  | { type: 'gear'; item: Item; equipped: boolean; x: number; y: number }
  | { type: 'ore'; amt: number; x: number; y: number }
  | { type: 'chest'; x: number; y: number; id: number }
  | { type: 'ember'; n: number; x: number; y: number }
  | ThorEvent
  | GrowCue

/** 무엇에 맞았나 (맞은 자리 연출을 고르는 데 쓴다) */
export type HitSrc = 'slash' | 'bolt' | 'ring' | 'spear' | 'arrow' | 'wave' | 'bleed' | 'storm' | 'orb' | 'gaze' | 'moon' | 'gold' | 'peck' | 'fire' | 'trick' | 'soul' | FistSrc

export interface PickOption {
  id: RelicId | 'heal' | 'fuse' | 'ascend' | 'later' | 'temper' | 'gear' | 'ember' | 'vow' | 'thor'
  level: number
  synergy: SynergyDef | null
  /** 합성할 클래스(맹세할 클래스), 승천 */
  cls?: ClassId
  asc?: AscId
  /** 단련할 유물 (temper), 갈림길 유물 (vow), 오르는 단계 (가진 유물을 고를 때) */
  relic?: RelicId
  up?: number
  /** 장비 보상 */
  item?: Item
  /** 공명으로 한 단계 더 오르나 */
  res?: boolean
  /** 승천을 이루는 클래스 짝 */
  pair?: [ClassId, ClassId]
  /** 토르의 남은 유물 (thor) */
  thor?: ThorRelicId
}

/** 켜고 끄는 규칙. 안 넣으면 모두 꺼져 있다. 성장(#304)의 칸 둘은 game/fist-cue.ts 에 있다 */
export interface Rules extends GrowRules {
  /** 토르가 저절로 세지는 대신 남은 유물 하나를 골라 키운다 (game/thor.ts). kills: 토르가 된 뒤 몇 마리째에 (안 넣으면 120) */
  thor?: { kills?: number }
  /** 휘두르면 닿는다: 베기가 휘두르기 시작하는 거리(EAGER)까지 닿고, 덧베기는 앞의 베기에 맞고 산 적을 따라가 벤다. 다 쓰러졌으면 그때 곁에 있는 적에게로 돈다 */
  sure?: boolean
  /** 닿기만 해서는 다치지 않고, 눈에 보이게 칠 때만 다친다. 주인공이 걸어 들어가면 적이 밀려난다 (game/blows.ts) */
  blows?: boolean
  /**
   * 책을 끼기 전에서 시작한다: 곰과의 첫 싸움(meetBear) 말고는 아무것도 나오지 않고, 성소가 회복시키지도 밀어내지도 않고, 맨주먹은 곰의 몸에 붙어야 나간다.
   * 책을 끼면(wake) 보통 판이 된다
   */
  prelude?: boolean
  /**
   * 같은 생김새는 어디서나 같은 대수에 쓰러진다: 체력을 빈손으로 몇 대인가(data/horde.ts 의 FISTS)로 정한다. 표에 없는 것은 그대로다.
   * level 은 그 빈손의 레벨이다. 유물을 얻거나 레벨이 올라 주먹이 세져도 체력은 따라 오르지 않는다
   */
  fists?: { level: number }
  /** 적은 부르는 쪽이 보낸다 (game/horde.ts): 길에 깔린 무리와 에워싸는 무리, 둘셋씩 걸어오는 것이 나오지 않는다. 잎 떼와 유적 · 신단의 싸움과 수호자는 그대로다 */
  sent?: boolean
  /** 주인공이 받는 피해에 곱하는 수 (안 넣으면 1). 무엇에게 맞든 같다. 곰의 한 대만 이것을 거치지 않는다 */
  taken?: number
}

export interface Stats {
  dmg: number
  interval: number
  speed: number
  reach: number
  armor: number
  cdMul: number
  regen: number
  crit: number
  critX: number
}

export class Run implements GrowDials {
  /** 세계를 다닌 시간과 이번 목숨의 시간 (초) */
  t = 0
  lifeT = 0
  kills = 0
  /** 몇 번째 목숨 (쓰러질 때마다 하나씩) */
  life = 1
  hero = { x: 0, y: 0, hp: 100, max: 100, face: 0, moving: false, walk: 0, hurt: 0 }
  /** 닿아서 받은 피해를 모았다가 0.35초마다 한 번씩 맞은 티를 낸다 */
  private touch = { amt: 0, x: 0, y: 0, t: 0 }
  foes: Foe[] = []
  gems: Gem[] = []
  shots: Shot[] = []
  bullets: Bullet[] = []
  teles: Telegraph[] = []
  relics: Partial<Record<RelicId, number>> = {}
  /** 유물 효과의 단계: 고른 단계 + 장비 덤, 합친 유물은 6(각성마다 +1) */
  pw: Partial<Record<RelicId, number>> = {}
  /** 합쳐져 클래스가 된 유물과 그 클래스 (칸을 차지하지 않는다) */
  fused: Partial<Record<RelicId, ClassId>> = {}
  /** 갈림길 맹세: 두 신에 들어가는 유물을 어느 신에 바칠지 (다른 쪽은 이번 목숨에 닫힌다) */
  vow: Partial<Record<RelicId, ClassId>> = {}
  /** 발현한 클래스와 발현할 때의 처치 수 (각성은 그 뒤 처치로) */
  classes: { id: ClassId; k0: number; awake: number }[] = []
  ascended: AscId | null = null
  /** 승천을 이룬 두 클래스 (승천의 힘이 터질 때 둘의 기술도 함께) */
  ascWith: ClassId[] = []
  /** 신의 불씨: 하나를 쓰면 4단계끼리도 합칠 수 있다 */
  embers = 0
  /** 아테나의 방패막이 막아 줄 남은 피해 */
  shieldHp = 0
  /** 찬 장비의 힘 (목숨을 시작할 때와 마을에서 갈아 낄 때 다시 잰다) */
  gear: GearStats = noGear()
  /** 나중에로 미룬 합성 (다음 유물을 얻으면 다시 묻는다) */
  private fuseLater = new Set<ClassId>()
  private ascLater = false
  private forkLater = false
  sets: Record<string, boolean> = {}
  syn: Partial<Record<SynergyKey, boolean>> = {}
  /** 불꽃 구슬이 적마다 다시 태울 수 있는 때 */
  private orbHit = new Map<number, number>()
  /** 헤파이스토스의 쇳물 웅덩이 */
  pools: { x: number; y: number; r: number; t: number; total: number; tick: number }[] = []
  /** 로키의 허수아비 (둘레의 적이 이쪽으로 몰려든다) */
  decoy: { x: number; y: number; t: number; total: number } | null = null
  events: RunEvent[] = []
  level = 1
  xp = 0
  need = 6
  /** 주웠지만 아직 고르지 않은 유물 (나온 곳 차례대로) */
  pickQueue: RelicFrom[] = []
  /** 지금 고르기 창이 어디서 왔나 */
  pickFrom: RelicFrom = 'elite'
  /** 유물을 주운 뒤 고르기 창이 열리기까지 남은 시간 (그동안 세계가 멈추고 빛기둥이 선다) */
  reveal = 0
  /** 지금 치르는 숨은 유적의 시험 (secret이면 비밀 신단의 시련) */
  trial: { ruin: Ruin; wave: number; secret?: boolean } | null = null
  /** 이번 목숨에 이긴 유적과, 유물을 이미 떨군 정예 무리 */
  private ruinsWon = new Set<number>()
  /** 이번 목숨에 연 상자 (상자는 목숨마다 다시 찬다) */
  private chestsOpen = new Set<number>()
  private relicTaken = new Set<number>()
  /** 이번 목숨에 남은 다시 뽑기 */
  rerolls = 0
  /** 지금 고르는 중인 유물 (있으면 세계가 멈춘다) */
  picking: PickOption[] | null = null
  /** 깨어나 싸우는 수호자 */
  boss: Foe | null = null
  /** 쓰러져 다시 일어나기까지 남은 시간 (0이면 살아 있다) */
  down = 0
  /** 지금 서 있는 지역 */
  region = 0
  /** 이번 목숨에 쓰러뜨린 적에게서 얻은 신앙 */
  lifeFaith = 0
  lifeKills = 0
  /** 바깥에서 매 걸음 넣는 이동 방향 */
  move = { x: 0, y: 0 }
  /** 떠도는 적이 나타나는 거리: 화면 대각선의 반보다 조금 멀리 (바깥에서 화면 크기로 맞춘다) */
  spawnRadius = 210
  /** 수호자가 나타날 거리 (화면 안) */
  /** 수호자가 솟는 거리 (가로·세로): 화면 크기에 맞춰 바깥에서 정한다 */
  bossSpot = { rx: 150, ry: 100 }
  readonly map: WorldMap
  /** 토르의 남은 유물 셋 (규칙을 켠 판에만 있다) */
  readonly thor: ThorRelics | null
  /** 벼르고 치는 적들 (규칙을 켠 판에만 있다) */
  readonly blows: Blows | null
  /** 주먹에서 터지는 책 (Rules.shards 를 켠 판에만 있다) */
  readonly fist: Fist | null

  cds: Partial<Record<string, number>> = {}
  private lastS: Stats | null = null
  private atk = 0
  /** 이번 목숨에 깨어난 무리, 남은 수 */
  private woke = new Set<number>()
  private left = new Map<number, number>()
  private ambushed = new Set<number>()
  /** 달아났다 돌아와도 수호자의 깎인 체력은 남는다 (이번 목숨 동안) */
  /** 터로 돌아간 수호자의 남은 체력과 돌아간 때 (떨어져 있는 동안 천천히 회복한다) */
  private bossHp = new Map<number, { hp: number; t: number }>()
  private wanderT = 4
  private swarmT = 30
  private later: { t: number; f: () => void }[] = []
  /** 한 판의 흐름이 돌리는 손잡이 (game/fist-cue.ts 의 GrowDials). 새 목숨마다 처음 값으로 돌아간다 */
  slow = 1
  hush = false
  private waits: { t: number; f: () => void }[] = []
  private nextId = 1
  private base: ReturnType<typeof baseStats>
  private readonly sure: boolean
  /** 처음의 빈손 (Rules.fists): 판을 시작할 때 한 번만 센다. 판 안에서 별이나 무기를 얻어도 뒤에 서는 놈이 단단해지지 않는다 */
  private readonly bareHit: number | null
  private readonly sent: boolean
  private readonly plain: boolean
  private readonly taken: number
  /** 책을 끼기 전인가 (Rules.prelude) */
  prelude: boolean
  /** 책을 막 꼈나: 부르는 쪽이 보낸 첫 무리와만 싸운다. 다른 무리 · 신단 · 유적은 자고, 성소는 회복시키지도 밀어내지도 않는다 (wake) */
  first = false
  /** 싸우고 있는 곰 */
  bear: { foe: Foe; mind: BearMind } | null = null

  constructor(
    readonly meta: Meta,
    private readonly rand: () => number = Math.random,
    map?: WorldMap,
    rules: Rules = {},
  ) {
    this.map = map ?? worldMap()
    this.thor = rules.thor ? new ThorRelics(this, rules.thor.kills) : null
    this.sure = !!rules.sure
    this.sent = !!rules.sent
    this.plain = !!rules.plain
    this.taken = rules.taken ?? 1
    this.blows = rules.blows ? new Blows(this) : null
    this.prelude = !!rules.prelude
    this.base = baseStats(meta)
    this.bareHit = rules.fists ? this.base.dmg * this.levelMul(rules.fists.level) : null
    this.fist = rules.shards ? new Fist(this, rules.shards) : null
    this.newLife(false)
  }

  /** 지금 지역의 이름 */
  get regionName() {
    return regionName(this.region)
  }
  /** 문이 닫혀 있어 더 갈 수 없는 x (지금까지 이긴 수호자 다음 지역의 끝) */
  get limitX() {
    const g = this.map.gates[this.meta.best]
    return g ? g.x - 10 : this.map.w - 20
  }
  /** 이 지역 수호자를 이겼나 */
  beaten(r: number) {
    return r <= this.meta.best
  }
  /** 주인공이 서 있는 성소 (제단 앞이면) */
  altar() {
    if (this.down) return null
    const h = this.hero
    return this.map.shrines.find((s) => Math.hypot(s.x - h.x, s.y + 6 - h.y) < ALTAR_R) ?? null
  }
  /** 주인공이 서 있는 마을 시설 (제단이면 'altar') */
  facility(): FacilityId | null {
    if (this.down || this.region !== 0) return null
    const h = this.hero
    const f = this.map.facilities.find((f) => f.id !== 'altar' && Math.hypot(f.x - h.x, f.y + 8 - h.y) < ALTAR_R + 6)
    return f ? f.id : this.altar() ? 'altar' : null
  }
  /** 이번 목숨에 연 상자인가 */
  chestOpen(id: number) {
    return this.chestsOpen.has(id)
  }
  /** 안전한 성소 둘레인가 */
  safeAt(x: number, y: number) {
    return this.map.shrines.some((s) => Math.hypot(s.x - x, s.y - y) < SAFE_R)
  }

  /** 새 목숨: 마지막 성소에서 레벨 1, 유물 없이 (제단 강화만큼 강하게) */
  private newLife(revive: boolean) {
    const m = this.meta
    this.base = baseStats(m)
    const s = this.map.shrines[Math.min(m.shrine, this.map.shrines.length - 1)]!
    const h = this.hero
    h.x = s.x
    h.y = s.y + 22
    h.hp = h.max = this.base.hp
    h.hurt = 0
    this.touch = { amt: 0, x: 0, y: 0, t: 0 }
    h.face = 0
    this.region = regionOf(h.x)
    this.relics = {}
    this.fused = {}
    this.vow = {}
    this.classes = []
    this.ascended = null
    this.ascWith = []
    this.embers = 0
    this.shieldHp = 0
    this.thor?.reset()
    this.fist?.reset()
    this.fuseLater.clear()
    this.ascLater = false
    this.forkLater = false
    this.gear = gearOf(m)
    this.pw = {}
    this.sets = {}
    this.syn = {}
    this.orbHit.clear()
    this.pools = []
    this.decoy = null
    this.cds = {}
    this.level = 1
    this.xp = 0
    this.need = 6
    this.pickQueue = []
    this.reveal = 0
    this.trial = null
    this.ruinsWon.clear()
    this.chestsOpen.clear()
    this.relicTaken.clear()
    this.picking = null
    this.blows?.clear()
    this.foes = []
    this.gems = []
    this.shots = []
    this.bullets = []
    this.teles = []
    this.later = []
    this.waits = []
    this.slow = 1
    this.hush = false
    this.boss = this.bear = null
    this.woke.clear()
    this.left.clear()
    this.ambushed.clear()
    this.bossHp.clear()
    this.lifeT = 0
    this.lifeFaith = 0
    this.lifeKills = 0
    this.wanderT = 4
    this.swarmT = 30
    this.rerolls = upgradeLevel(m, 'reroll')
    const pool = RELIC_IDS.filter((id) => relicUnlocked(m, id))
    // 수호신: 모신 클래스의 첫 유물 하나를 PATRON_LEVEL 단계로 들고 시작한다 (짝은 길에서 찾고, 갈림길이면 다른 신으로 갈 수도 있다)
    const pat = m.patron && m.found?.includes(m.patron) ? CLASSES[m.patron] : null
    if (pat) {
      for (let i = 0; i < PATRON_LEVEL; i++) this.addRelic(pat.a, true)
      this.embers += PATRON_EMBER
    }
    // 지난 목숨에서 가장 키운 유물 하나를 이어 간다
    if (m.carry && relicUnlocked(m, m.carry)) while ((this.relics[m.carry] ?? 0) < CARRY_LEVEL) this.addRelic(m.carry, true)
    for (let i = 0; i < upgradeLevel(m, 'start'); i++) {
      const free = pool.filter((id) => !this.relics[id])
      if (free.length) this.addRelic(free[Math.floor(this.rand() * free.length)]!, true)
    }
    this.refreshPower()
    // 빈손으로 나서는 목숨(첫 목숨): 마을을 떠나기 전에 첫 유물 하나를 2단계로 고른다
    if (!this.slotted().length) this.pickQueue.push('start')
    if (revive) {
      this.life++
      this.events.push({ type: 'revive', x: h.x, y: h.y })
    }
  }

  /** 제단 강화를 산 뒤: 체력과 힘을 지금 목숨에 바로 반영한다 */
  refreshBase() {
    const was = this.hero.max
    this.gear = gearOf(this.meta)
    this.refreshPower()
    this.base = baseStats(this.meta)
    this.hero.max = this.base.hp * this.levelHp()
    this.hero.hp = Math.min(this.hero.max, this.hero.hp + Math.max(0, this.hero.max - was))
  }

  /** 제단에서 닿아 본 다른 성소로 건너간다 */
  travel(region: number) {
    if (!this.altar() || region > this.meta.reach || region < 0) return false
    const s = this.map.shrines[region]!
    this.hero.x = s.x
    this.hero.y = s.y + 22
    this.meta.shrine = region
    this.foes = this.foes.filter((f) => f.aggro && Math.hypot(f.x - s.x, f.y - s.y) < ACTIVE)
    this.boss = null
    this.events.push({ type: 'travel', x: s.x, y: s.y })
    return true
  }

  // ===== 수치 =====
  stats(): Stats {
    const r = this.pw
    const g = this.gear
    const ax = this.ascended ? ASC_FX[this.ascended] : { dmg: 1, cd: 1, aspd: 1, armor: 1, regen: 0 }
    const dmg = this.base.dmg * (1 + 0.3 * (r.megingjord ?? 0)) * this.levelMul() * ax.dmg * CLASS_DMG ** this.classes.length * (this.fist?.power ?? 1)
    const quick = this.hasClass('hermes') ? 0.1 + 0.05 * this.awakeOf('hermes') : 0
    const aspd = this.base.aspd * (1 + 0.15 * (r.hermes ?? 0)) * (this.sets.norse2 ? 1.2 : 1) * (1 + quick) * ax.aspd
    const cut = Math.max(0.5, 1 - 0.07 * (r.kronos ?? 0))
    const ap = r.idun ?? 0
    return {
      dmg,
      interval: 0.75 / aspd,
      speed: 68 * (1 + 0.15 * Math.min(6, r.hermes ?? 0) + 0.1 * (r.sleipnir ?? 0) + g.speed / 100 + quick + (this.hasClass('valkyrie') ? 0.15 : 0)),
      reach: 26 * (1 + 0.1 * (r.megingjord ?? 0) + 0.12 * (r.nike ?? 0) + g.reach / 100) + (this.sure ? EAGER : 0) + (this.fist?.wider ?? 0),
      armor: Math.max(0.25, Math.max(0.35, 1 - 0.12 * (r.aegis ?? 0)) * (1 + g.armor / 100) * ax.armor) * this.taken,
      cdMul: Math.max(0.3, (this.sets.greek4 ? 0.7 : 1) * cut * (1 + g.cd / 100) * ax.cd),
      regen: this.plain ? 0 : (this.sets.greek2 ? 0.015 : 0) + 0.004 * (r.nike ?? 0) + g.regen / 100 + ax.regen,
      crit: this.plain ? 0 : 0.12 + 0.06 * ap + g.crit / 100 + (this.hasClass('odin') ? 0.15 : 0) + (this.hasClass('freyja') ? 0.1 : 0),
      critX: 2 + 0.2 * ap,
    }
  }

  // ===== 클래스 =====
  hasClass(id: ClassId) {
    return this.classes.some((c) => c.id === id)
  }
  awakeOf(id: ClassId) {
    return this.classes.find((c) => c.id === id)?.awake ?? 0
  }
  /** 유물 칸을 차지하는 유물 (합친 것은 빼고) */
  slotted(): RelicId[] {
    return (Object.keys(this.relics) as RelicId[]).filter((id) => !this.fused[id])
  }
  /** 유물 효과 단계를 다시 잰다 */
  refreshPower() {
    const pw: Partial<Record<RelicId, number>> = {}
    for (const id of Object.keys(this.relics) as RelicId[]) {
      const c = this.fused[id]
      const base = c ? FUSED_POWER + this.awakeOf(c) - 1 : this.relics[id]!
      pw[id] = base + (this.gear.relic[id] ?? 0)
    }
    this.pw = pw
  }
  /** 지금 합칠 수 있는 클래스 */
  fusable(): ClassId[] {
    return CLASS_IDS.filter((c) => {
      const d = CLASSES[c]
      if (this.hasClass(c) || this.fused[d.a] || this.fused[d.b] || this.closed(c)) return false
      const la = this.relics[d.a] ?? 0
      const lb = this.relics[d.b] ?? 0
      return (la >= FUSE_LEVEL && lb >= FUSE_LEVEL) || (this.embers > 0 && la >= FUSE_EMBER && lb >= FUSE_EMBER)
    })
  }
  /** 지금 오를 수 있는 승천과 그 짝 (각성한 클래스 짝마다, 셋까지) */
  ascOptions(): { asc: AscId; pair: [ClassId, ClassId] }[] {
    if (this.ascended) return []
    const ok = this.classes.filter((c) => c.awake >= ASC_AWAKE)
    const out: { asc: AscId; pair: [ClassId, ClassId] }[] = []
    for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) out.push({ asc: ascensionFor(ok[i]!.id, ok[j]!.id), pair: [ok[i]!.id, ok[j]!.id] })
    return out.slice(0, 3)
  }
  /** 지금 할 수 있는 승천들 (같은 승천은 하나로) */
  ascendables(): AscId[] {
    return [...new Set(this.ascOptions().map((o) => o.asc))]
  }
  /** 이 승천을 이루는 클래스 짝 (처음 맞는 것) */
  ascPair(a: AscId): [ClassId, ClassId] | null {
    return this.ascOptions().find((o) => o.asc === a)?.pair ?? null
  }
  /** 갈림길에서 다른 신에 맹세해 이번 목숨에 닫힌 클래스 */
  closed(c: ClassId) {
    const d = CLASSES[c]
    return [d.a, d.b].some((id) => this.vow[id] && this.vow[id] !== c)
  }
  /** 맹세를 물을 갈림길: 두 신에 들어가는 유물이 VOW_LEVEL 단계 넘고, 짝을 하나 넘게 가졌을 때 */
  forkPending(): { relic: RelicId; cls: [ClassId, ClassId] } | null {
    for (const id of this.slotted()) {
      if (this.vow[id] || (this.relics[id] ?? 0) < VOW_LEVEL) continue
      // 두 신 가운데 한쪽 짝만 가져도 묻는다: 없는 짝을 고르면 그 유물을 새로 얻는다 (칸이 남아 있을 때)
      const room = this.slotted().length < MAX_RELICS
      const open = classesOf(id).filter((c) => {
        const m = mateIn(c, id)
        return !this.hasClass(c.id) && !this.closed(c.id) && !this.fused[m] && relicUnlocked(this.meta, m) && ((this.relics[m] ?? 0) > 0 || room)
      })
      if (open.length >= 2 && open.some((c) => (this.relics[mateIn(c, id)] ?? 0) > 0)) return { relic: id, cls: [open[0]!.id, open[1]!.id] }
    }
    return null
  }
  /** 이 신에 맹세하면 닫히는 신들과, 잃는 다른 쪽 짝 */
  vowCost(relic: RelicId, cls: ClassId): { closes: ClassId[]; drop: RelicId | null } {
    const mate = mateIn(CLASSES[cls], relic)
    const closes = CLASS_IDS.filter((c) => c !== cls && !this.hasClass(c) && !this.closed(c) && [CLASSES[c].a, CLASSES[c].b].some((id) => id === relic || id === mate))
    const other = classesOf(relic).find((c) => c.id !== cls && closes.includes(c.id))
    const drop = other ? mateIn(other, relic) : null
    return { closes, drop: drop && (this.relics[drop] ?? 0) > 0 && !this.fused[drop] ? drop : null }
  }
  /** 이 유물을 함께 가진 합성 짝이 있나 (공명) */
  resonant(id: RelicId) {
    return classesOf(id).some((c) => !this.hasClass(c.id) && !this.closed(c.id) && !this.fused[mateIn(c, id)] && (this.relics[mateIn(c, id)] ?? 0) > 0)
  }
  private fuse(c: ClassId) {
    const d = CLASSES[c]
    if (!this.fusable().includes(c)) return
    if ((this.relics[d.a] ?? 0) < FUSE_LEVEL || (this.relics[d.b] ?? 0) < FUSE_LEVEL) this.embers--
    this.fused[d.a] = c
    this.fused[d.b] = c
    this.relics[d.a] = Math.max(this.relics[d.a]!, MAX_RELIC_LEVEL)
    this.relics[d.b] = Math.max(this.relics[d.b]!, MAX_RELIC_LEVEL)
    // 갈림길에서 맹세한 신은 첫 각성을 건너뛰고 시작한다
    this.classes.push({ id: c, k0: this.lifeKills, awake: this.vow[d.a] === c || this.vow[d.b] === c ? VOW_AWAKE : 1 })
    const m = this.meta
    m.found ??= []
    const first = !m.found.includes(c)
    if (first) m.found.push(c)
    // 수호신을 아직 모시지 않았으면 처음 발현한 힘을 모신다 (신들의 전당에서 바꾼다)
    const patron = !m.patron
    if (patron) m.patron = c
    this.refreshPower()
    this.hero.hp = this.hero.max
    this.events.push({ type: 'fuse', cls: c, x: this.hero.x, y: this.hero.y, first, patron })
  }
  private ascend(a: AscId, pair?: [ClassId, ClassId]) {
    const o = this.ascOptions().find((x) => x.asc === a && (!pair || (x.pair[0] === pair[0] && x.pair[1] === pair[1])))
    if (!o) return
    this.ascended = a
    this.ascWith = [...o.pair]
    // 승천을 이룬 두 신의 힘은 끝까지 각성한다
    for (const c of this.classes) if (o.pair.includes(c.id)) c.awake = AWAKE_KILLS.length + 1
    this.refreshPower()
    const m = this.meta
    m.asc ??= []
    const first = !m.asc.includes(a)
    if (first) m.asc.push(a)
    this.hero.hp = this.hero.max
    this.events.push({ type: 'ascend', asc: a, x: this.hero.x, y: this.hero.y, first })
  }
  /** 합성·승천할 것이 있으면 묻는 창을 맨 앞에 세운다 */
  private checkFuse() {
    if (this.pickQueue[0] === 'fuse') return
    const f = this.fusable().filter((c) => !this.fuseLater.has(c))
    const a = this.ascendables().length > 0
    if (f.length || (a && !this.ascLater) || (!this.forkLater && this.forkPending())) this.pickQueue.unshift('fuse')
  }
  /** 처치마다: 클래스 각성 */
  private awaken() {
    for (const c of this.classes) {
      if (this.thor && c.id === 'thor') continue
      const k = this.lifeKills - c.k0
      const lv = 1 + AWAKE_KILLS.filter((n) => k >= n).length
      if (lv > c.awake) {
        c.awake = lv
        this.refreshPower()
        this.events.push({ type: 'awake', cls: c.id, level: lv, x: this.hero.x, y: this.hero.y })
        this.checkFuse()
      }
    }
  }
  /** 다음 각성까지 남은 처치 (끝이면 0) */
  awakeLeft(id: ClassId) {
    if (this.thor && id === 'thor') return this.thor.left()
    const c = this.classes.find((x) => x.id === id)
    if (!c || c.awake > AWAKE_KILLS.length) return 0
    return AWAKE_KILLS[c.awake - 1]! - (this.lifeKills - c.k0)
  }
  /** 아테나의 방패막이 먼저 받는다 */
  private absorb(amt: number) {
    if (this.shieldHp <= 0) return amt
    const took = Math.min(this.shieldHp, amt)
    this.shieldHp -= took
    if (this.shieldHp <= 0) this.events.push({ type: 'shield', on: false, x: this.hero.x, y: this.hero.y })
    return amt - took
  }
  /** 장비 하나를 얻는다 (빈 칸이면 바로 찬다) */
  private giveItem(luck: number, x: number, y: number) {
    const m = this.meta
    const pool = RELIC_IDS.filter((id) => relicUnlocked(m, id))
    const it = newItem(m, this.rand, Math.max(1, this.region), luck, undefined, pool)
    const r = addItem(m, it)
    if (r.equipped) this.refreshBase()
    this.events.push({ type: 'gear', item: it, equipped: r.equipped, x, y })
    return it
  }
  private giveOre(n: number, x: number, y: number) {
    this.meta.ore = (this.meta.ore ?? 0) + n
    this.events.push({ type: 'ore', amt: n, x, y })
  }

  // ===== 유물 =====
  addRelic(id: RelicId, quiet = false) {
    const level = (this.relics[id] ?? 0) + 1
    this.relics[id] = level
    if (!quiet) this.events.push({ type: 'relic', id, level })
    const owned = Object.keys(this.relics) as RelicId[]
    for (const s of SETS) {
      const n = owned.filter((k) => RELICS[k].realm === s.realm).length
      if (n >= s.n && !this.sets[s.key]) {
        this.sets[s.key] = true
        if (!quiet) this.events.push({ type: 'unlock', title: '묶음 효과', name: s.name, desc: s.desc, synergy: false })
      }
    }
    for (const s of SYNERGIES) {
      if (this.relics[s.a] && this.relics[s.b] && !this.syn[s.key]) {
        this.syn[s.key] = true
        if (!quiet) this.events.push({ type: 'unlock', title: '짝 효과 완성', name: s.name, desc: s.desc, synergy: true })
      }
    }
    this.refreshPower()
  }

  /** 유물 고르기 창에 나올 것들. 가진 유물이 절반 넘게 나와 단계를 올리기 쉽다 */
  options(from: RelicFrom = this.pickFrom): PickOption[] {
    if (this.thor?.picking) return this.thor.options()
    if (from === 'fuse') {
      const list: PickOption[] = this.fusable().map((c) => ({ id: 'fuse' as const, cls: c, level: 0, synergy: null }))
      list.unshift(...this.ascOptions().map((a) => ({ id: 'ascend' as const, asc: a.asc, pair: a.pair, level: 0, synergy: null })))
      if (!list.length) {
        // 갈림길 맹세: 어느 신에 바칠지 고른다 (고른 쪽 짝이 한 단계 오르고, 다른 쪽은 닫힌다)
        const f = this.forkPending()
        if (f) return [...f.cls.map((c) => ({ id: 'vow' as const, cls: c, relic: f.relic, level: 0, synergy: null })), { id: 'later' as const, level: 0, synergy: null }]
      }
      list.push({ id: 'later', level: 0, synergy: null })
      return list
    }
    if (from === 'ruin' || from === 'shrine') return this.rewards(from)
    const up = from === 'guardian' || from === 'start' ? 2 : 1
    const slots = this.slotted()
    const full = slots.length >= MAX_RELICS
    let pool = RELIC_IDS.filter((id) => relicUnlocked(this.meta, id) && !this.fused[id] && (this.relics[id] ?? 0) < MAX_RELIC_LEVEL && (!full || this.relics[id]))
    const n = 3 + upgradeLevel(this.meta, 'choice')
    const synFor = (id: RelicId) =>
      this.relics[id] ? null : (SYNERGIES.find((s) => !this.syn[s.key] && ((s.a === id && this.relics[s.b]) || (s.b === id && this.relics[s.a]))) ?? null)
    const picks: RelicId[] = []
    // 가진 유물: 섞어서 반쯤 (공명은 단계 +1만 주고 앞자리를 차지하지 않는다)
    const held = pool.filter((id) => this.relics[id])
    shuffle(held, this.rand)
    const heldN = Math.min(held.length, Math.ceil(n / 2) + (held.length > n ? 0 : 0))
    picks.push(...held.slice(0, heldN))
    pool = pool.filter((id) => !picks.includes(id))
    // 합성 짝 끌어오기: 짝 하나만 가졌으면 나머지 짝이 자주 나온다 (빌드가 모이게)
    const mates = pool.filter((id) => !this.relics[id] && this.resonant(id))
    // 짝 하나를 MATE_SURE 단계까지 키웠으면 나머지 짝은 반드시 끼어든다
    const sure = mates.filter((id) => classesOf(id).some((c) => !this.closed(c.id) && (this.relics[mateIn(c, id)] ?? 0) >= MATE_SURE))
    // 수호자의 보상에는 짝이 반드시 하나 낀다 (첫 수호자를 이긴 목숨이 합성에 닿도록)
    if (mates.length && picks.length < n && (sure.length || from === 'guardian' || this.rand() < MATE_PULL)) {
      const pickFrom = sure.length ? sure : mates
      picks.push(pickFrom[Math.floor(this.rand() * pickFrom.length)]!)
    }
    pool = pool.filter((id) => !picks.includes(id))
    const syn = pool.filter((id) => synFor(id))
    if (syn.length && picks.length < n && this.rand() < 0.6) picks.push(syn[Math.floor(this.rand() * syn.length)]!)
    pool = pool.filter((id) => !picks.includes(id))
    shuffle(pool, this.rand)
    while (picks.length < n && pool.length) picks.push(pool.pop()!)
    const list: PickOption[] = picks.map((id) => {
      const have = this.relics[id] ?? 0
      // 공명: 합성 짝을 함께 가졌으면 한 단계 더 (새로 얻는 것도)
      const res = this.resonant(id) ? RESONANCE : 0
      const base = have || from === 'start' ? up : 1
      const u = Math.min(base + res, MAX_RELIC_LEVEL - have)
      return { id, level: have + u, up: u, synergy: synFor(id), res: u > Math.min(base, MAX_RELIC_LEVEL - have) || undefined }
    })
    if (list.length < n) list.push({ id: 'heal', level: 0, synergy: null })
    return list
  }

  /** 숨은 유적·비밀 신단의 보상: 종류가 다른 셋 */
  private rewards(from: 'ruin' | 'shrine'): PickOption[] {
    const out: PickOption[] = []
    const slots = this.slotted()
    // 단련: 합성에 가장 가까운 가진 유물 +2
    const temperable = slots.filter((id) => (this.relics[id] ?? 0) < MAX_RELIC_LEVEL)
    temperable.sort((a, b) => (this.resonant(b) ? 1 : 0) - (this.resonant(a) ? 1 : 0) || (this.relics[b] ?? 0) - (this.relics[a] ?? 0))
    const t = temperable[0]
    if (from === 'shrine') out.push({ id: 'ember', level: 0, synergy: null })
    else {
      const r = this.options('elite').find((o) => o.id !== 'heal' && o.id !== t)
      if (r) out.push(r)
    }
    if (t) out.push({ id: 'temper', relic: t, up: Math.min(2, MAX_RELIC_LEVEL - (this.relics[t] ?? 0)), level: Math.min(MAX_RELIC_LEVEL, (this.relics[t] ?? 0) + 2), synergy: null })
    else {
      const r = this.options('elite').find((o) => o.id !== 'heal' && !out.some((x) => x.id === o.id))
      if (r) out.push(r)
    }
    const pool = RELIC_IDS.filter((id) => relicUnlocked(this.meta, id))
    out.push({ id: 'gear', level: 0, synergy: null, item: newItem(this.meta, this.rand, Math.max(1, this.region), from === 'shrine' ? 2 : 1.2, undefined, pool) })
    return out
  }

  /** 고르기 창의 유물을 새로 뽑는다 (남은 횟수가 있을 때) */
  reroll(): boolean {
    if (!this.picking || this.rerolls <= 0 || this.thor?.picking) return false
    this.rerolls--
    this.picking = this.options()
    return true
  }

  choose(o: PickOption) {
    const h = this.hero
    const fusing = this.pickFrom === 'fuse'
    this.picking = null
    if (o.id === 'heal') h.hp = Math.min(h.max, h.hp + h.max * 0.4)
    else if (o.id === 'fuse') this.fuse(o.cls!)
    else if (o.id === 'ascend') this.ascend(o.asc!, o.pair)
    else if (o.id === 'thor') this.thor?.take(o.thor!)
    else if (o.id === 'vow') {
      const mate = mateIn(CLASSES[o.cls!], o.relic!)
      // 대가: 버린 신의 짝 유물을 잃는다 (칸은 빈다)
      const { drop } = this.vowCost(o.relic!, o.cls!)
      if (drop) {
        delete this.relics[drop]
        this.refreshPower()
      }
      this.vow[o.relic!] = o.cls!
      this.vow[mate] = o.cls!
      if ((this.relics[mate] ?? 0) < MAX_RELIC_LEVEL) this.addRelic(mate)
      this.events.push({ type: 'vow', cls: o.cls!, x: h.x, y: h.y })
    }
    else if (o.id === 'later') {
      for (const c of this.fusable()) this.fuseLater.add(c)
      if (this.ascendables().length) this.ascLater = true
      this.forkLater = true
    } else if (o.id === 'temper') {
      for (let i = 0; i < (o.up ?? 2); i++) if ((this.relics[o.relic!] ?? 0) < MAX_RELIC_LEVEL) this.addRelic(o.relic!)
    } else if (o.id === 'ember') {
      this.embers++
      h.hp = h.max
      this.events.push({ type: 'ember', n: this.embers, x: h.x, y: h.y })
    } else if (o.id === 'gear') {
      const r = addItem(this.meta, o.item!)
      if (r.equipped) this.refreshBase()
      this.events.push({ type: 'gear', item: o.item!, equipped: r.equipped, x: h.x, y: h.y })
    } else for (let i = 0; i < (o.up ?? 1); i++) this.addRelic(o.id)
    this.refreshPower()
    if (!fusing) {
      // 미룬 합성은 다음 유물을 얻으면 다시 묻는다
      this.fuseLater.clear()
      this.ascLater = false
      this.forkLater = false
    }
    this.checkFuse()
  }

  // ===== 한 걸음 =====
  step(dt: number) {
    if (this.picking) return
    // 합성·승천을 묻는 창은 빛기둥 없이 바로 연다
    if (this.pickQueue[0] === 'fuse' && this.reveal <= 0) {
      this.pickQueue.shift()
      this.pickFrom = 'fuse'
      const list = this.options('fuse')
      if (list.length > 1) {
        this.picking = list
        return
      }
    }
    // 유물을 주운 순간: 잠깐 멈추고 빛기둥이 선 뒤 고르기 창
    if (this.reveal > 0) {
      this.reveal -= dt
      if (this.reveal <= 0) {
        this.reveal = 0
        this.pickFrom = this.pickQueue.shift() ?? 'elite'
        this.picking = this.options()
      }
      return
    }
    if (this.thor?.open()) return
    const h = this.hero
    this.t += dt
    if (this.down > 0) {
      this.down -= dt
      this.moveFoes(dt, this.stats())
      this.fist?.fly(dt)
      if (this.down <= 0) {
        this.down = 0
        this.newLife(true)
      }
      return
    }
    this.lifeT += dt
    const S = this.stats()
    this.lastS = S

    // 이동: 걸을 수 있는 곳만, 벽을 따라 미끄러진다
    const ml = Math.hypot(this.move.x, this.move.y)
    h.moving = ml > 0.05
    if (h.moving) {
      const k = Math.min(1, ml)
      this.slide(h, (this.move.x / ml) * S.speed * k * dt, (this.move.y / ml) * S.speed * k * dt)
      h.walk += dt * 8
    }
    if (S.regen) h.hp = Math.min(h.max, h.hp + h.max * S.regen * dt)
    if (!this.prelude && !this.first && this.safeAt(h.x, h.y)) h.hp = Math.min(h.max, h.hp + h.max * 0.3 * dt)
    h.hurt = Math.max(0, h.hurt - dt)
    this.touch.t = Math.max(0, this.touch.t - dt)

    if (this.waits.length) {
      for (const w of this.waits) w.t -= dt
      // 소수점 끝자리가 남아 한 걸음 늦지 않게 한다. 부르는 동안 새로 넣은 것은 다음 걸음부터 센다
      const due = this.waits.filter((w) => w.t <= 1e-9)
      this.waits = this.waits.filter((w) => w.t > 1e-9)
      due.forEach((w) => w.f())
    }
    if (this.prelude) this.fists(dt, S)
    else {
      if (!this.first) {
        this.places()
        this.spawn(dt * this.slow)
      }
      this.slash(dt, S)
    }
    this.relicActs(dt, S)
    this.moveShots(dt, S)
    this.thor?.step(dt, S)
    this.moveFoes(dt * this.slow, S)
    this.fist?.fly(dt * this.slow)
    this.collect(dt)

    if (this.later.length) {
      for (const l of this.later) l.t -= dt
      const due = this.later.filter((l) => l.t <= 0)
      this.later = this.later.filter((l) => l.t > 0)
      due.forEach((l) => l.f())
    }
    if (this.slow < 1) h.hp = Math.max(1, h.hp)
    if (h.hp <= 0) {
      this.fall()
      return
    }
    if (this.pickQueue.length && this.pickQueue[0] !== 'fuse') {
      this.reveal = this.pickQueue[0] === 'start' ? 0.35 : 1.1
      this.events.push({ type: 'relicFound', from: this.pickQueue[0]!, x: h.x, y: h.y })
    }
  }

  after(t: number, f: () => void) {
    this.waits.push({ t, f })
  }

  /** 막힌 곳인가: 걸을 수 없는 땅, 또는 닫힌 문 너머 */
  blocked(x: number, y: number) {
    return x > this.limitX || !isWalk(this.map, x, y)
  }

  /** 적이 쳐서 맞았다 (from 은 친 적의 자리) */
  hurtHero(dmg: number, from: { x: number; y: number }, big: boolean) {
    const took = this.absorb(dmg * (this.lastS ?? this.stats()).armor)
    this.hero.hp -= took
    this.heroHit(took, from.x, from.y, big)
  }

  /** 주인공이 맞은 순간: 깜빡임, 살짝 밀려남, 화면과 체력 띠가 알려 준다 */
  private heroHit(amt: number, fx: number, fy: number, big: boolean, from: { x: number; y: number } = { x: fx, y: fy }) {
    const h = this.hero
    h.hurt = big ? 0.45 : 0.3
    const dx = h.x - fx
    const dy = h.y - fy
    const d = Math.hypot(dx, dy)
    if (d > 0.01) this.slide(h, (dx / d) * (big ? 7 : 4), (dy / d) * (big ? 7 : 4))
    this.events.push({ type: 'hurt', amt, x: h.x, y: h.y, big, from: { x: from.x, y: from.y } })
  }

  slide(e: { x: number; y: number }, dx: number, dy: number) {
    if (dx && !this.blocked(e.x + dx, e.y)) e.x += dx
    if (dy && !this.blocked(e.x, e.y + dy)) e.y += dy
  }

  /** 성소에 닿기, 지역 넘기, 수호자의 터에 들어서기 */
  private places() {
    const h = this.hero
    const m = this.meta
    const r = regionOf(h.x)
    if (r !== this.region) {
      this.region = r
      this.events.push({ type: 'region', region: r, name: regionName(r) })
    }
    for (const s of this.map.shrines) {
      if (Math.hypot(s.x - h.x, s.y - h.y) > 40) continue
      if (m.shrine !== s.region || s.region > m.reach) {
        const first = s.region > m.reach
        m.shrine = s.region
        m.reach = Math.max(m.reach, s.region)
        this.events.push({ type: 'shrine', region: s.region, first, x: s.x, y: s.y })
      }
    }
    // 수호자: 아직 이기지 못한 지역의 터에 들어서면 깨어난다
    const lair = this.map.lairs[r - 1]
    if (lair && !this.beaten(r)) {
      const d = Math.hypot(lair.x - h.x, lair.y - h.y)
      if (!this.boss && d < lair.r * 0.85) this.wakeBoss(lair)
      else if (this.boss && d > lair.r + 260) {
        // 멀리 달아나면 터로 돌아가 다시 잠든다 (깎인 체력은 그대로)
        this.bossHp.set(r, { hp: this.boss.hp, t: this.t })
        this.foes = this.foes.filter((f) => f !== this.boss)
        this.boss = null
        this.blows?.clear()
        this.teles = []
        this.events.push({ type: 'bossLeave' })
      }
    }
    if (!this.plain) {
      this.ruinTrial(r)
      this.chests(r)
    }
    // 에워싸는 싸움터
    for (const a of this.sent ? [] : this.map.ambushes) {
      if (a.region !== r || this.ambushed.has(a.id) || Math.hypot(a.x - h.x, a.y - h.y) > a.r) continue
      this.ambushed.add(a.id)
      this.events.push({ type: 'ambush', x: h.x, y: h.y })
      this.ring(r > 2 ? 'runner' : 'grunt', 14 + r * 2, 0.6)
    }
  }

  /** 숨은 유적: 들어서면 적 두 물결이 에워싸고, 모두 쓰러뜨리면 가운데에 유물이 나온다 */
  private ruinTrial(r: number) {
    const h = this.hero
    const t = this.trial
    if (!t) {
      if (this.boss) return
      const ru = this.map.ruins.find((u) => u.region === r && !this.ruinsWon.has(u.id) && Math.hypot(u.x - h.x, u.y - h.y) < u.r * 0.7)
      if (ru) {
        this.trial = { ruin: ru, wave: 1 }
        this.trialWave(ru, 1)
      }
      const se = this.map.secrets.find((u) => u.region === r && !this.ruinsWon.has(u.id) && Math.hypot(u.x - h.x, u.y - h.y) < u.r * 0.7)
      if (se) {
        this.trial = { ruin: se, wave: 1, secret: true }
        this.secretWave(se)
      }
      return
    }
    const ru = t.ruin
    if (Math.hypot(ru.x - h.x, ru.y - h.y) > 520) {
      // 멀리 떠나면 시험은 멈춘다 (나중에 다시 들어서면 처음부터)
      for (const f of this.foes) f.trial = false
      this.trial = null
      this.events.push({ type: 'trial', state: 'left', wave: t.wave, x: ru.x, y: ru.y, secret: t.secret })
      return
    }
    if (this.foes.some((f) => f.trial && f.hp > 0)) return
    if (t.secret) {
      this.ruinsWon.add(ru.id)
      this.trial = null
      this.gems.push({ x: ru.x, y: ru.y, v: 0, relic: 'shrine' })
      this.events.push({ type: 'trial', state: 'won', wave: 1, x: ru.x, y: ru.y, secret: true })
      return
    }
    if (t.wave < 2) {
      t.wave++
      this.trialWave(ru, t.wave)
      return
    }
    this.ruinsWon.add(ru.id)
    this.trial = null
    this.gems.push({ x: ru.x, y: ru.y, v: 0, relic: 'ruin' })
    this.events.push({ type: 'trial', state: 'won', wave: 2, x: ru.x, y: ru.y })
  }

  /** 비밀 신단의 시련: 단단한 시련의 정예 하나와 졸개들 */
  private secretWave(ru: Ruin) {
    const kinds: FoeKind[] = ['elite', 'runner', 'runner', 'grunt', 'grunt', 'shooter', 'shooter', 'grunt']
    kinds.forEach((k, i) => {
      const a = (i / kinds.length) * Math.PI * 2
      let x = i === 0 ? ru.x : ru.x + Math.cos(a) * (ru.r + 20)
      let y = i === 0 ? ru.y - 26 : ru.y + Math.sin(a) * (ru.r + 20) * 0.8
      if (this.blocked(x, y)) {
        x = ru.x + Math.cos(a) * ru.r * 0.6
        y = ru.y + Math.sin(a) * ru.r * 0.5
      }
      if (this.blocked(x, y)) return
      const f = this.addFoe(k, x, y, ru.region, 0.9, 0)
      f.aggro = true
      f.trial = true
      if (i === 0) {
        f.champion = true
        f.max = f.hp = f.hp * 2.2
        f.dmg *= 1.2
      }
    })
    this.events.push({ type: 'trial', state: 'wave', wave: 1, x: ru.x, y: ru.y, secret: true })
  }

  /** 보물 숲의 상자: 둘레 적이 없으면 닿을 때 열린다 (목숨마다 한 번) */
  private chests(r: number) {
    const h = this.hero
    for (const c of this.map.chests) {
      if (c.region !== r || this.chestsOpen.has(c.id) || Math.hypot(c.x - h.x, c.y - h.y) > 14) continue
      if (this.foes.some((f) => f.hp > 0 && f.aggro && Math.hypot(f.x - c.x, f.y - c.y) < 90)) continue
      this.openChest(c)
    }
  }
  private openChest(c: Chest) {
    this.chestsOpen.add(c.id)
    this.events.push({ type: 'chest', x: c.x, y: c.y, id: c.id })
    this.giveItem(0.8, c.x, c.y)
    this.giveOre(3 + Math.floor(this.rand() * 4) + c.region, c.x, c.y)
  }

  private trialWave(ru: Ruin, wave: number) {
    const kinds: FoeKind[] =
      wave === 1
        ? ['brute', 'shooter', 'shooter', 'grunt', 'grunt', 'grunt', 'runner', 'runner', 'grunt', 'grunt']
        : ['elite', 'brute', 'shooter', 'shooter', 'runner', 'runner', 'runner', 'grunt', 'grunt', 'grunt', 'grunt', 'shooter']
    const n = kinds.length
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.3
      let x = ru.x + Math.cos(a) * (ru.r + 30)
      let y = ru.y + Math.sin(a) * (ru.r + 30) * 0.8
      if (this.blocked(x, y)) {
        x = ru.x + Math.cos(a) * ru.r * 0.8
        y = ru.y + Math.sin(a) * ru.r * 0.6
      }
      if (this.blocked(x, y)) continue
      const f = this.addFoe(kinds[i]!, x, y, ru.region, 0.8, 0)
      f.aggro = true
      f.trial = true
    }
    this.events.push({ type: 'trial', state: 'wave', wave, x: ru.x, y: ru.y })
  }

  private wakeBoss(lair: Lair) {
    const h = this.hero
    // 터 가운데 쪽으로, 화면 안에서 되도록 먼 곳에서 땅을 뚫고 나온다
    const a = Math.atan2(lair.y - h.y, lair.x - h.x)
    let x = h.x + Math.cos(a) * this.bossSpot.rx
    let y = h.y + Math.sin(a) * this.bossSpot.ry
    if (this.blocked(x, y)) {
      x = lair.x
      y = lair.y
    }
    const b = this.addFoe('boss', x, y, lair.region, 1, 0)
    const kept = this.bossHp.get(lair.region)
    // 6초가 지나면 떨어져 있던 1초마다 최대 체력의 4%씩 회복한다: 잠깐 물러났다 오면 깎은 체력이 남고, 오래 쉬면 다시 가득 찬다
    if (kept) b.hp = Math.min(b.max, kept.hp + Math.max(0, this.t - kept.t - 6) * b.max * 0.04)
    b.aggro = true
    this.boss = b
    for (const f of this.foes) {
      if (f === b) continue
      const dx = f.x - b.x
      const dy = f.y - b.y
      const d = Math.hypot(dx, dy)
      if (d < 80) {
        const k = (80 - d) / Math.max(d, 1)
        this.slide(f, dx * k, dy * k)
      }
    }
    this.events.push({ type: 'boss', name: depthDef(lair.region).boss, region: lair.region, x: b.x, y: b.y })
  }

  /** 가까운 무리를 깨우고, 거친 곳에서는 가끔 떠도는 적과 박쥐 떼가 온다 */
  private spawn(dt: number) {
    const h = this.hero
    for (const p of this.sent ? [] : this.map.packs) {
      if (this.woke.has(p.id) || Math.abs(p.x - h.x) > WAKE || Math.hypot(p.x - h.x, p.y - h.y) > WAKE) continue
      if (p.x > this.limitX) continue
      this.wakePack(p)
    }
    const r = this.region
    if (r < 1 || this.boss || this.safeAt(h.x, h.y)) return
    if (this.map.shrines.some((s) => Math.hypot(s.x - h.x, s.y - h.y) < 200)) return
    const near = this.foes.reduce((n, f) => n + (f.aggro && Math.abs(f.x - h.x) < 260 ? 1 : 0), 0)
    this.wanderT -= dt
    if (this.wanderT <= 0 && !this.sent) {
      this.wanderT = Math.max(1.2, 2.6 - r * 0.12)
      if (near < 40) {
        const n = 1 + Math.floor(this.rand() * 2) + (r > 3 ? 1 : 0)
        for (let i = 0; i < n; i++) {
          const roll = this.rand()
          const f = this.spawnAround(roll < 0.12 ? 'shooter' : roll < 0.45 ? 'runner' : 'grunt', this.rand() * Math.PI * 2, this.spawnRadius)
          if (f) f.aggro = true
        }
      }
    }
    if (this.hush) return
    this.swarmT -= dt
    if (this.swarmT <= 0) {
      this.swarmT = 34 + this.rand() * 12
      this.swarm(8 + r * 2)
    }
  }

  private wakePack(p: Pack) {
    this.woke.add(p.id)
    // 남은 수는 깨울 때마다 새로 센다 (멀어져 돌아간 적이 다시 쌓여 무리보다 많아지지 않게)
    const n = Math.min(p.kinds.length, this.left.get(p.id) ?? p.kinds.length)
    this.left.delete(p.id)
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + this.rand()
      const rr = i === 0 ? 0 : 8 + this.rand() * 22
      let x = p.x + Math.cos(a) * rr
      let y = p.y + Math.sin(a) * rr * 0.7
      if (this.blocked(x, y)) {
        x = p.x
        y = p.y
      }
      const f = this.addFoe(p.kinds[i]!, x, y, p.region, p.p, p.id)
      if (p.relic && p.kinds[i] === 'elite' && !this.relicTaken.has(p.id)) f.relic = true
      // 마을 어귀 무리는 곧장 다가온다: 시작하고 몇 초 안에 첫 싸움
      if (p.id === 1) f.aggro = true
    }
  }

  /** 지역 안에서 얼마나 깊이 들어왔나 (0~1) */
  progress(x: number) {
    const r = regionOf(x)
    return r < 1 ? 0 : Math.max(0, Math.min(1, (x - regionX0(r)) / REGION_W))
  }

  /** 주인공 둘레 거리 dist, 각도 a 근처에서 걸을 수 있는 곳에 놓는다 (없으면 null) */
  private spawnAround(kind: FoeKind, a: number, dist: number): Foe | null {
    const h = this.hero
    for (let k = 0; k < 6; k++) {
      const aa = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5
      for (const dd of [dist, dist * 0.8, dist * 1.15]) {
        const x = h.x + Math.cos(aa) * dd
        const y = h.y + Math.sin(aa) * dd
        if (this.blocked(x, y) || this.safeAt(x, y)) continue
        const r = Math.max(1, regionOf(x))
        return this.addFoe(kind, x, y, r, this.progress(x), 0)
      }
    }
    return null
  }

  /** 주인공을 빙 둘러 n마리를 한꺼번에 놓는다 */
  private ring(kind: FoeKind, n: number, k = 1) {
    const off = this.rand() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const f = this.spawnAround(kind, off + (i / n) * Math.PI * 2, this.spawnRadius * k)
      if (f) f.aggro = true
    }
  }

  private swarm(n: number) {
    const h = this.hero
    const a = this.rand() * Math.PI * 2
    const dir = a + Math.PI
    const r = Math.max(1, this.region)
    const leaves = new Map<Foe, number>()
    for (let i = 0; i < n; i++) {
      const side = (i - n / 2) * 7
      const x = h.x + Math.cos(a) * this.spawnRadius + Math.cos(a + Math.PI / 2) * side + (this.rand() - 0.5) * 16
      const y = h.y + Math.sin(a) * this.spawnRadius + Math.sin(a + Math.PI / 2) * side + (this.rand() - 0.5) * 16
      const f = this.addFoe('bat', x, y, r, this.progress(h.x), 0)
      f.aggro = true
      // 주인공 쪽을 겨냥하되 살짝 흩어진다
      const stray = (this.rand() - 0.5) * 0.2
      const aim = Math.atan2(h.y - f.y, h.x - f.x) * 0.5 + dir * 0.5 + stray
      f.vx = Math.cos(aim) * f.speed
      f.vy = Math.sin(aim) * f.speed
      f.cd = 7
      leaves.set(f, stray)
    }
    // 위의 두 각도는 범위가 달라 거의 늘 반대쪽을 겨눈다. 벼르고 치는 판에서는 떼가 함께 방향을 정한다
    this.blows?.gather(h.x + Math.cos(a) * this.spawnRadius, h.y + Math.sin(a) * this.spawnRadius, leaves)
  }

  addFoe(kind: FoeKind, x: number, y: number, region: number, p: number, pack: number): Foe {
    const def = FOES[kind]
    const d = Math.max(1, region)
    const fists = this.bareHit === null ? undefined : FISTS[kind]
    // 마지막 한 대에 소수점 아래가 남아 한 대를 더 치지 않게 아주 조금 뺀다
    const hp = fists ? (fists - 1e-6) * this.bareHit! : kind === 'boss' ? def.hp * bossHp(d) * (d === 1 ? 0.5 : 0.85) : def.hp * depthHp(d) * (1 + 0.9 * p)
    const f: Foe = {
      id: this.nextId++,
      kind,
      x,
      y,
      hp,
      max: hp,
      speed: def.speed * (0.9 + this.rand() * 0.2),
      r: def.r,
      // 첫 지역은 처음 원정이 맛보기로 끝나지 않게 덜 아프다 (수호자도)
      dmg: def.dmg * depthDmg(d) * (1 + 0.5 * p) * (d === 1 ? FIRST_REGION_DMG * (kind === 'boss' ? 0.7 : 1) : d === 2 ? 0.85 : 1),
      xp: def.xp,
      bleed: 0,
      bleedT: 0,
      stone: 0,
      flash: 0,
      kx: 0,
      ky: 0,
      phase: this.rand() * 10,
      region: d,
      pack,
      aggro: false,
      hx: x,
      hy: y,
      slam: 2.5,
      skill: 4.5,
      turn: 0,
      enraged: false,
      cd: 1.5 + this.rand() * 2,
      wind: 0,
      dashT: 0,
      vx: 0,
      vy: 0,
    }
    this.foes.push(f)
    return f
  }

  /** 무리 하나가 모두 알아챈다 */
  private alert(f: Foe) {
    if (f.aggro) return
    f.aggro = true
    if (f.pack) for (const o of this.foes) if (o.pack === f.pack) o.aggro = true
  }

  // ===== 책을 끼기 전: 곰과의 첫 싸움 =====
  /** 곰을 세우고 싸움을 연다. face 는 곰이 보는 쪽 */
  meetBear(x: number, y: number, face: number): Foe {
    const f = this.addFoe('bear', x, y, this.region, 0, 0)
    f.hp = f.max = this.stats().dmg * BEAR.fists
    f.aggro = true
    this.bear = { foe: f, mind: new BearMind({ x, y, face }, this.hero) }
    return f
  }
  /** 책을 꼈다: 무리가 깨어나고 성소가 다시 지킨다. first 이면 첫 무리와의 싸움부터 하고, 끝나면 다시 부른다. met 은 이미 만난 것으로 치는 무리들 */
  wake(first = false, met: readonly Pack[] = []) {
    this.prelude = false
    this.first = first
    for (const p of met) this.woke.add(p.id)
  }
  /** 맨주먹: 곰의 몸 끝에서 FIST 안에 들었을 때만 나간다 */
  private fists(dt: number, S: Stats) {
    const h = this.hero
    this.atk -= dt
    if (this.atk > 0 || !this.bear) return
    const { foe, mind } = this.bear
    const at = mind.nearest(h)
    if (at.gap - HERO_R > FIST * M) return
    this.atk = S.interval
    h.face = Math.atan2(at.y - h.y, at.x - h.x)
    this.events.push({ type: 'swing', x: h.x, y: h.y, a: h.face, r: BEAR.reach })
    this.hurtFoe(foe, S.dmg * (mind.phase === 'stuck' ? BEAR.stuck : 1), '#ffffff', true)
  }
  private moveBear(f: Foe, dt: number) {
    const { bear, hero } = this
    f.flash = Math.max(0, f.flash - dt)
    if (!bear || this.down > 0) return
    const { mind } = bear
    for (const cue of mind.step(dt, { hero, blocked: (x, y) => this.blocked(x, y), slide: (who, dx, dy) => this.slide(who, dx, dy) })) {
      if (cue.type === 'aim') this.teles.push({ x: cue.x, y: cue.y, r: BEAR_ZONE * M, t: BEAR_FUSE, total: BEAR_FUSE, dmg: hero.max * BEAR.hit, by: f.id })
      this.events.push({ type: 'bear', phase: cue.type, x: f.x, y: f.y })
    }
    f.x = mind.body.x
    f.y = mind.body.y
  }

  private slash(dt: number, S: Stats) {
    const h = this.hero
    this.atk -= dt
    // 책이 찬 뒤의 온 화면의 주먹은 사이도 거리도 보지 않는다
    const all = this.fist?.aim() ?? null
    if (this.atk > 0 && !all) return
    const target = all ?? this.nearest(h, S.reach + (this.sure ? 0 : EAGER))
    if (!target) return
    this.atk = S.interval
    let face = (h.face = Math.atan2(target.y - h.y, target.x - h.x))
    /** 맞은 적을 돌려준다. after 는 어디에 있든 맞는다 */
    const swing = (after: readonly Foe[] = []) => {
      const cut: Foe[] = []
      this.events.push({ type: 'swing', x: h.x, y: h.y, a: face, r: S.reach })
      for (const o of this.foes) {
        if (o.hp <= 0) continue
        const late = after.includes(o)
        if (!late && Math.hypot(o.x - h.x, o.y - h.y) > S.reach + o.r) continue
        let da = Math.abs(Math.atan2(o.y - h.y, o.x - h.x) - face)
        if (da > Math.PI) da = Math.PI * 2 - da
        if (late || da < 1.25) {
          cut.push(o)
          if (this.pw.fenrir) this.applyBleed(o, S.dmg)
          this.fist?.mark(o)
          this.hurtFoe(o, S.dmg * (this.fist?.outer(o) ?? 1), '#ffffff', true)
          const k = SHOVE / Math.max(1, Math.hypot(o.x - h.x, o.y - h.y))
          o.kx += (o.x - h.x) * k
          o.ky += (o.y - h.y) * k
        }
      }
      return cut
    }
    const cut = swing()
    this.fist?.struck(cut, face, S.dmg, S.reach)
    const again = () => {
      if (!this.sure) {
        swing()
        return
      }
      // 휘두르면 닿는 판에서는 덧베기도 닿는다. 맞고 산 적은 밀려나 닿는 데를 막 벗어났어도 따라가 베고, 다 쓰러졌으면 곁에 있는 적에게로 돈다. 아무도 없으면 휘두르지 않는다
      const left = this.foes.filter((f) => f.hp > 0 && cut.includes(f))
      const far = (f: Foe) => Math.hypot(f.x - h.x, f.y - h.y) - f.r
      const next = left.length ? left.reduce((a, f) => (far(f) < far(a) ? f : a)) : this.nearest(h, S.reach)
      if (!next) return
      face = h.face = Math.atan2(next.y - h.y, next.x - h.x)
      swing(left)
    }
    if (this.syn.galeMight) this.later.push({ t: 0.12, f: again })
  }

  private relicActs(dt: number, S: Stats) {
    const h = this.hero
    const r = this.pw
    const ready = (id: string, base: number) => {
      const left = (this.cds[id] ?? base * S.cdMul) - dt
      this.cds[id] = left
      if (left <= 0) {
        this.cds[id] = base * S.cdMul
        return true
      }
      return false
    }
    // 바람의 발굽: 달리는 동안에만 쌓이는 1초 박자
    if (this.syn.windHoof && h.moving && ready('windHoof', 1.0)) {
      this.chain(h, 2, S.dmg * 1.2)
    }
    if (r.mjolnir && ready('mjolnir', 2.0)) this.chain(h, 2 + r.mjolnir + (this.syn.stormHoof ? 3 : 0), S.dmg * 1.4)
    const athena = this.hasClass('athena')
    if (r.aegis && ready('aegis', Math.max(1.2, 4 - 0.5 * r.aegis))) {
      this.events.push({ type: 'ring', x: h.x, y: h.y, r: 50 })
      for (const f of this.foes) {
        const d = Math.hypot(f.x - h.x, f.y - h.y)
        if (d < 50 + f.r) {
          this.hurtFoe(f, S.dmg * 1.2, '#f4cc52', false, 'ring')
          // 아테나: 충격파에 맞은 적이 잠깐 멈춘다
          if (athena && f.kind !== 'boss') f.stone = Math.max(f.stone, 1)
          const k = (f.kind === 'boss' ? 6 : 28) / Math.max(d, 1)
          f.kx += (f.x - h.x) * k
          f.ky += (f.y - h.y) * k
        }
      }
      if (this.syn.stormShield) this.chain(h, 3, S.dmg * 1.4)
    }
    if (r.gungnir && ready('gungnir', 1.5)) {
      const f = this.nearest(h, 200)
      if (f) {
        const a = Math.atan2(f.y - h.y, f.x - h.x)
        for (const da of this.syn.victorySpear ? [-0.3, 0, 0.3] : [0]) this.shots.push(shot('spear', h, a + da, 230, 4, S.dmg * (1.6 + 0.6 * r.gungnir), 99, 1.1, false))
        this.events.push({ type: 'throw', kind: 'spear' })
      }
    }
    if (r.apollo && ready('apollo', 1.1)) {
      const sun = !!this.syn.sunSpear
      const near = this.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < 160)
      for (let i = 0; i < r.apollo + (this.syn.goldenAge ? 2 : 0) + (this.hasClass('twins') ? 1 + this.awakeOf('twins') : 0) && near.length; i++) {
        const f = near[Math.floor(this.rand() * near.length)]!
        const a = Math.atan2(f.y - h.y, f.x - h.x)
        this.shots.push(shot('arrow', h, a, 200, 2, S.dmg * 1.1 * (sun ? 1.5 : 1), sun ? 4 : 1, 1.0, false))
      }
      if (near.length) this.events.push({ type: 'throw', kind: 'arrow' })
    }
    if (r.trident && ready('trident', 2.8)) {
      const n = 2 + r.trident + (this.syn.goldTide ? 2 : 0)
      const off = this.rand() * Math.PI
      for (let i = 0; i < n; i++) this.shots.push(shot('wave', h, off + (i * Math.PI * 2) / n, 110, 6, S.dmg * 1.5, 99, 1.4, !!this.syn.bloodTide))
      this.events.push({ type: 'throw', kind: 'wave' })
    }
    this.relicActs2(S, ready)
    this.relicActs3(dt, S, ready)
    if (this.classes.length) this.classActs(S, ready)
  }

  /** 클래스와 승천의 고유 기술 */
  private classActs(S: Stats, ready: (id: string, base: number) => boolean) {
    const h = this.hero
    const w = (c: ClassId) => this.awakeOf(c)
    const near = (r: number) => this.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < r)
    if (this.hasClass('thor') && ready('c_thor', this.thor?.relic ? THOR_RULE.auto : 5.5 - 0.5 * w('thor'))) {
      const R = 64
      const hit = near(R + 8)
      if (hit.length) {
        this.events.push({ type: 'thunder', x: h.x, y: h.y, r: R })
        for (const f of hit) {
          this.hurtFoe(f, S.dmg * (3 + w('thor')), '#ffe066', false, 'storm')
          const k = (f.kind === 'boss' ? 4 : 22) / Math.max(1, Math.hypot(f.x - h.x, f.y - h.y))
          f.kx += (f.x - h.x) * k
          f.ky += (f.y - h.y) * k
        }
        for (const f of hit.slice(0, 5)) this.chain(f, 2, S.dmg * 1.4)
      } else this.cds.c_thor = 0.3
    }
    if (this.hasClass('odin') && ready('c_odin', 4.5 - 0.5 * w('odin'))) {
      const list = near(190)
      shuffle(list, this.rand)
      const rv = this.ravens()
      list.slice(0, 4 + 2 * w('odin')).forEach((f, i) => {
        const [rx, ry] = rv[i % Math.max(1, rv.length)] ?? [h.x, h.y - 30]
        this.events.push({ type: 'peck', x: rx, y: ry, x2: f.x, y2: f.y })
        this.hurtFoe(f, S.dmg * 2, '#c9b8ff', true, 'peck')
      })
    }
    if (this.hasClass('athena') && this.shieldHp <= 0 && ready('c_athena', 6.5 - 0.5 * w('athena'))) {
      this.shieldHp = h.max * (0.15 + 0.1 * w('athena'))
      this.events.push({ type: 'shield', on: true, x: h.x, y: h.y })
    }
    if (this.hasClass('poseidon') && ready('c_poseidon', 7.5 - 0.5 * w('poseidon'))) {
      const t = this.nearest(h, 200)
      const a = t ? Math.atan2(t.y - h.y, t.x - h.x) : h.face
      for (const da of [-0.5, -0.25, 0, 0.25, 0.5]) this.shots.push(shot('wave', h, a + da, 150, 12, S.dmg * (3 + w('poseidon')), 99, 1.3, !!this.syn.bloodTide))
      this.events.push({ type: 'throw', kind: 'wave' })
      this.events.push({ type: 'burst', x: h.x, y: h.y, r: 40, col: '#5fe0e8' })
    }
    if (this.hasClass('twins') && ready('c_twins', 3)) {
      const list = near(170)
      shuffle(list, this.rand)
      for (const f of list.slice(0, 2 + w('twins'))) {
        this.events.push({ type: 'moon', x: f.x, y: f.y, r: 22 })
        for (const o of this.foes) if (o.hp > 0 && Math.hypot(o.x - f.x, o.y - f.y) < 22 + o.r) this.hurtFoe(o, S.dmg * 2.2, '#e8f0ff', false, 'moon')
      }
    }
    if (this.hasClass('hephaestus') && ready('c_heph', 5.5 - 0.5 * w('hephaestus'))) {
      const R = 58
      if (near(R + 10).length) {
        this.events.push({ type: 'burst', x: h.x, y: h.y, r: R, col: '#ff8a3a' })
        for (const f of near(R + 6)) this.hurtFoe(f, S.dmg * (2 + w('hephaestus')), '#ff8a3a', false, 'fire')
      } else this.cds.c_heph = 0.3
    }
    // 갈림길 클래스
    if (this.hasClass('zeus') && ready('c_zeus', 5 - 0.5 * w('zeus'))) {
      const list = near(200)
      if (list.length) {
        shuffle(list, this.rand)
        for (const f of list.slice(0, 2 + w('zeus'))) {
          this.events.push({ type: 'bolt', pts: [[f.x + 5, f.y - 120], [f.x - 5, f.y - 60], [f.x + 3, f.y - 24], [f.x, f.y]] })
          this.events.push({ type: 'burst', x: f.x, y: f.y, r: 18, col: '#fff07a' })
          this.hurtFoe(f, S.dmg * (3 + w('zeus')), '#fff07a', false, 'storm')
          if (f.kind !== 'boss') f.stone = Math.max(f.stone, 0.5)
        }
      } else this.cds.c_zeus = 0.3
    }
    if (this.hasClass('hermes') && ready('c_hermes', 4 - 0.5 * w('hermes'))) {
      const list = near(150)
      if (list.length) {
        list.sort((x, y) => Math.hypot(x.x - h.x, x.y - h.y) - Math.hypot(y.x - h.x, y.y - h.y))
        for (const f of list.slice(0, 3 + w('hermes'))) {
          this.events.push({ type: 'peck', x: h.x, y: h.y - 6, x2: f.x, y2: f.y })
          this.hurtFoe(f, S.dmg * 2.2, '#9ae8ff', true, 'trick')
        }
      } else this.cds.c_hermes = 0.3
    }
    if (this.hasClass('freyja') && ready('c_freyja', 6 - 0.5 * w('freyja'))) {
      const R = 60
      this.events.push({ type: 'burst', x: h.x, y: h.y, r: R, col: '#ffb0d0' })
      for (const f of near(R + 6)) this.hurtFoe(f, S.dmg * (2 + w('freyja')), '#ffd04a', false, 'fire')
      h.hp = Math.min(h.max, h.hp + h.max * (0.05 + 0.03 * w('freyja')))
    }
    if (this.hasClass('valkyrie') && ready('c_valk', 4.5 - 0.5 * w('valkyrie'))) {
      const t = this.nearest(h, 220)
      if (t) {
        const a = Math.atan2(t.y - h.y, t.x - h.x)
        const n = 3 + w('valkyrie')
        for (let i = 0; i < n; i++) this.shots.push(shot('spear', h, a + (i - (n - 1) / 2) * 0.22, 240, 5, S.dmg * (2 + w('valkyrie')), 99, 1.1, false))
        this.events.push({ type: 'throw', kind: 'spear' })
      } else this.cds.c_valk = 0.3
    }
    const asc = this.ascended
    if (asc && ready('asc', 6)) {
      // 짝의 두 기술이 승천의 힘과 함께 터진다
      for (const c of this.ascWith) {
        const k = ASC_ECHO[c]
        if (k && this.hasClass(c)) this.cds[k] = 0
      }
      const list = near(230)
      shuffle(list, this.rand)
      if (asc === 'asgard') {
        for (const f of list.slice(0, 9)) {
          this.events.push({ type: 'bolt', pts: [[f.x + 6, f.y - 120], [f.x - 4, f.y - 50], [f.x, f.y]] })
          this.hurtFoe(f, S.dmg * 3, '#ffe066', false, 'storm')
        }
      } else if (asc === 'olympus') {
        for (const f of list.slice(0, 5)) {
          this.events.push({ type: 'pillar', x: f.x, y: f.y, r: 30 })
          for (const o of this.foes) if (o.hp > 0 && Math.hypot(o.x - f.x, o.y - f.y) < 30 + o.r) this.hurtFoe(o, S.dmg * 3.5, '#fff6d0', false, 'moon')
        }
      } else {
        for (let i = 0; i < 10; i++) {
          const f = list[i % Math.max(1, list.length)]
          const x = f ? f.x + (this.rand() - 0.5) * 30 : h.x + (this.rand() - 0.5) * 220
          const y = f ? f.y + (this.rand() - 0.5) * 20 : h.y + (this.rand() - 0.5) * 140
          this.later.push({
            t: i * 0.08,
            f: () => {
              this.events.push({ type: 'meteor', x, y, r: 24 })
              for (const o of this.foes) if (o.hp > 0 && Math.hypot(o.x - x, o.y - y) < 24 + o.r) this.hurtFoe(o, this.stats().dmg * 2.5, '#ff7a4a', false, 'fire')
            },
          })
        }
      }
    }
  }

  /** 브리싱가멘 불꽃 구슬의 자리 (그림도 이것을 쓴다) */
  orbs(): [number, number][] {
    const lv = this.pw.brisingamen ?? 0
    const tw = (this.hasClass('twins') ? 2 : 0) + (this.hasClass('freyja') ? 2 : 0)
    if ((!lv && !tw) || this.down > 0) return []
    const n = (lv ? 1 + lv : 0) + tw + (this.syn.sunMoon ? 2 : 0) + (this.syn.endlessFire ? 1 : 0)
    const h = this.hero
    const out: [number, number][] = []
    const spin = this.syn.endlessFire ? 6.4 : 3.2
    for (let i = 0; i < n; i++) {
      const a = this.t * spin + (i * Math.PI * 2) / n
      out.push([h.x + Math.cos(a) * 34, h.y - 4 + Math.sin(a) * 24])
    }
    return out
  }

  /** 후긴과 무닌 까마귀의 자리 (그림도 이것을 쓴다) */
  ravens(): [number, number][] {
    const lv = this.pw.huginn
    if (!lv || this.down > 0) return []
    const n = 1 + lv + (this.syn.ravenStorm ? 1 : 0)
    const h = this.hero
    const out: [number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = -this.t * 1.7 + (i * Math.PI * 2) / n
      out.push([h.x + Math.cos(a) * 46, h.y - 18 + Math.sin(a) * 20 + Math.sin(this.t * 5 + i) * 3])
    }
    return out
  }

  /** 깊은 지역의 유물들: 까마귀, 쇳물, 허수아비 */
  private relicActs3(dt: number, S: Stats, ready: (id: string, base: number) => boolean) {
    const h = this.hero
    const r = this.pw
    if (r.huginn && ready('huginn', this.syn.ravenStorm ? 0.45 : 0.9)) {
      const hit = new Set<number>()
      for (const [rx, ry] of this.ravens()) {
        const f = this.nearest({ x: rx, y: ry }, 90, hit)
        if (!f) continue
        hit.add(f.id)
        this.events.push({ type: 'peck', x: rx, y: ry, x2: f.x, y2: f.y })
        this.hurtFoe(f, S.dmg * 0.9, '#c9b8ff', false, 'peck')
      }
    }
    const forge = !!this.syn.forgeFire
    if (r.hephaestus && ready('hephaestus', 3.0)) {
      const pr = forge ? 40 : 26
      this.events.push({ type: 'anvil', x: h.x, y: h.y, r: pr })
      this.pools.push({ x: h.x, y: h.y, r: pr, t: forge ? 4 : 2.5, total: forge ? 4 : 2.5, tick: 0.5 })
      for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < pr + f.r) this.hurtFoe(f, S.dmg * 1.5, '#ff8a3a', false, 'fire')
    }
    if (this.pools.length) {
      const tick = S.dmg * (0.6 + 0.25 * (r.hephaestus ?? 1)) * 0.5
      for (const p of this.pools) {
        p.t -= dt
        p.tick -= dt
        if (p.tick > 0) continue
        p.tick += 0.5
        for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - p.x, (f.y - p.y) * 1.4) < p.r + f.r) this.hurtFoe(f, tick, '#ff8a3a', false, 'fire')
      }
      this.pools = this.pools.filter((p) => p.t > 0)
    }
    if (r.loki && !this.decoy && ready('loki', Math.max(this.hasClass('loki') ? 1.6 : 2.5, 6 - 0.5 * r.loki) * (this.hasClass('loki') ? 0.6 : 1))) {
      // 허수아비는 가장 가까운 적 쪽으로 조금 떨어진 곳에 선다
      const t = this.nearest(h, 140)
      const a = t ? Math.atan2(t.y - h.y, t.x - h.x) : this.rand() * Math.PI * 2
      const x = h.x + Math.cos(a) * 34
      const y = h.y + Math.sin(a) * 24
      const ok = !this.blocked(x, y)
      this.decoy = { x: ok ? x : h.x, y: ok ? y : h.y, t: 2.5, total: 2.5 }
      this.events.push({ type: 'decoy', x: this.decoy.x, y: this.decoy.y })
    }
    if (this.decoy) {
      const d = this.decoy
      d.t -= dt
      if (d.t <= 0) {
        this.decoy = null
        const R = 58
        this.events.push({ type: 'trick', x: d.x, y: d.y, r: R })
        const lk = this.awakeOf('loki')
        const dmg = S.dmg * (2 + 0.5 * (r.loki ?? 1)) * (1 + 0.25 * lk)
        for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - d.x, f.y - d.y) < R + f.r) this.hurtFoe(f, dmg, '#7be36a', false, 'trick')
        // 로키: 터질 때 금빛 고리가 함께 터진다
        if (lk) this.goldRing(d.x, d.y)
        if (this.syn.trickSoul) for (let i = 0; i < 5; i++) this.shots.push(shot('soul', d, (i * Math.PI * 2) / 5 + this.rand(), 150, 4, S.dmg * 1.6, 3, 1.2, false))
      }
    }
  }

  /** 새 유물들: 불꽃 구슬, 메두사의 눈길, 달빛 */
  private relicActs2(S: Stats, ready: (id: string, base: number) => boolean) {
    const h = this.hero
    const r = this.pw
    const orbs = this.orbs()
    for (const [ox, oy] of orbs)
      for (const f of this.foes) {
        if (f.hp <= 0 || Math.hypot(f.x - ox, f.y - oy) > 7 + f.r) continue
        if ((this.orbHit.get(f.id) ?? 0) > this.t) continue
        this.orbHit.set(f.id, this.t + 0.45)
        this.hurtFoe(f, S.dmg * 0.7, '#ffa040', false, 'orb')
        // 헤파이스토스: 구슬이 닿은 자리에 작은 쇳물
        if (this.hasClass('hephaestus') && this.pools.length < 14) this.pools.push({ x: f.x, y: f.y, r: 12, t: 1.5, total: 1.5, tick: 0.5 })
      }
    if (r.medusa && ready('medusa', 3.5)) {
      const t = this.nearest(h, 120)
      if (t) {
        const a = Math.atan2(t.y - h.y, t.x - h.x)
        const len = 96
        this.events.push({ type: 'gaze', x: h.x, y: h.y, a, r: len })
        for (const f of this.foes) {
          if (f.hp <= 0) continue
          const d = Math.hypot(f.x - h.x, f.y - h.y)
          if (d > len + f.r) continue
          let da = Math.abs(Math.atan2(f.y - h.y, f.x - h.x) - a)
          if (da > Math.PI) da = Math.PI * 2 - da
          if (da > 0.62) continue
          const dur = 1.2 + 0.2 * r.medusa
          f.stone = f.kind === 'boss' ? dur * 0.3 : dur
          this.hurtFoe(f, S.dmg * 1.2, '#c8d0b8', false, 'gaze')
        }
      }
    }
    if (r.artemis && ready('artemis', 2.4)) {
      const spots: [number, number][] = []
      const near = this.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - h.x, f.y - h.y) < 170)
      for (let i = 0; i < 1 + r.artemis + (this.syn.stillNight ? 2 : 0) && near.length; i++) {
        const f = near.splice(Math.floor(this.rand() * near.length), 1)[0]!
        spots.push([f.x, f.y])
      }
      if (this.syn.sunMoon) for (const o of orbs) spots.push(o)
      for (const [x, y] of spots) {
        this.events.push({ type: 'moon', x, y, r: 22 })
        for (const f of this.foes) if (f.hp > 0 && Math.hypot(f.x - x, f.y - y) < 22 + f.r) this.hurtFoe(f, S.dmg * 2.2, '#e8f0ff', false, 'moon')
      }
    }
  }

  /** 드라우프니르: 쓰러진 적 자리에서 금빛 고리가 터진다 (잇따라 터질 때는 조금씩 늦게) */
  private goldRing(x: number, y: number) {
    this.later.push({
      t: 0.06,
      f: () => {
        this.events.push({ type: 'gold', x, y, r: 40 })
        const dmg = this.stats().dmg * 2
        for (const o of this.foes) if (o.hp > 0 && Math.hypot(o.x - x, o.y - y) < 40 + o.r) this.hurtFoe(o, dmg, '#ffd84a', false, 'gold')
      },
    })
  }

  chain(from: { x: number; y: number }, jumps: number, dmg: number) {
    const hit = new Set<number>()
    let p = from
    const pts: [number, number][] = [[from.x, from.y]]
    for (let i = 0; i < jumps; i++) {
      const f = this.nearest(p, i === 0 ? 110 : 60, hit)
      if (!f) break
      hit.add(f.id)
      pts.push([f.x, f.y])
      this.hurtFoe(f, dmg, '#8fd3ff', false, 'bolt')
      p = f
    }
    if (pts.length > 1) this.events.push({ type: 'bolt', pts })
  }

  private moveShots(dt: number, S: Stats) {
    const odin = this.hasClass('odin')
    for (const s of this.shots) {
      // 오딘: 창이 가까운 적을 쫓아간다
      if (odin && s.kind === 'spear') {
        const t = this.nearest(s, 90, s.hit)
        if (t) {
          const sp = Math.hypot(s.vx, s.vy)
          const a0 = Math.atan2(s.vy, s.vx)
          let da = Math.atan2(t.y - s.y, t.x - s.x) - a0
          while (da > Math.PI) da -= Math.PI * 2
          while (da < -Math.PI) da += Math.PI * 2
          const a = a0 + Math.max(-6 * dt, Math.min(6 * dt, da))
          s.vx = Math.cos(a) * sp
          s.vy = Math.sin(a) * sp
        }
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.life -= dt
      for (const f of this.foes) {
        if (f.hp <= 0 || s.hit.has(f.id) || Math.hypot(s.x - f.x, s.y - f.y) > s.r + f.r) continue
        s.hit.add(f.id)
        if (s.bleed) this.applyBleed(f, S.dmg)
        this.hurtFoe(f, s.dmg, s.kind === 'wave' ? '#5ad1c6' : s.kind === 'spear' ? '#8fd3ff' : s.kind === 'soul' ? '#b4f0ff' : '#ffe08a', s.kind === 'wave' && !!this.syn.goldTide, s.kind)
        if (--s.pierce <= 0) {
          s.life = 0
          break
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0)
  }

  /** 적끼리 서로 조금씩 밀어내어 한 덩어리로 포개지지 않게 (한 마리씩 읽히도록). 24픽셀 칸으로 가까운 것만 본다 */
  private spread(list: Foe[]) {
    const C = 24
    const grid = new Map<number, Foe[]>()
    const key = (x: number, y: number) => Math.floor(x / C) * 4096 + Math.floor(y / C)
    for (const f of list) {
      if (f.hp <= 0 || f.air || f.kind === 'bat' || f.kind === 'boss') continue
      const k = key(f.x, f.y)
      const a = grid.get(k)
      if (a) a.push(f)
      else grid.set(k, [f])
    }
    for (const f of list) {
      if (f.hp <= 0 || f.air || f.kind === 'bat' || f.kind === 'boss') continue
      const cx = Math.floor(f.x / C)
      const cy = Math.floor(f.y / C)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const cell = grid.get((cx + dx) * 4096 + cy + dy)
          if (!cell) continue
          for (const o of cell) {
            if (o.id <= f.id) continue
            const ex = o.x - f.x
            const ey = o.y - f.y
            const want = (f.r + o.r) * 0.85
            const d2 = ex * ex + ey * ey
            if (d2 >= want * want) continue
            const d = Math.sqrt(d2) || 0.01
            const push = Math.min(1.5, (want - d) * 0.5)
            const ux = d > 0.01 ? ex / d : (f.id % 2 ? 1 : -1)
            const uy = d > 0.01 ? ey / d : 0
            // 칠 자리를 정한 것은 떼에 떠밀리지 않는다
            if (!this.blows?.aimed(f)) this.slide(f, -ux * push, -uy * push)
            if (!this.blows?.aimed(o)) this.slide(o, ux * push, uy * push)
          }
        }
    }
  }

  private moveFoes(dt: number, S: Stats) {
    const h = this.hero
    const alive = this.down <= 0
    const active: Foe[] = []
    this.blows?.steer(dt)
    for (const f of this.foes) {
      if (f.hp <= 0) continue
      if (f.kind === 'bear') {
        this.moveBear(f, dt)
        continue
      }
      const dx = h.x - f.x
      const dy = h.y - f.y
      const d = Math.hypot(dx, dy) || 1
      // 멀리 있는 적은 그 자리에 멈춰 있고, 아주 멀면 무리로 돌아간다 (다시 다가오면 깨어난다)
      if (d > ACTIVE && f.kind !== 'bat') {
        if (d > ACTIVE * 2 && f.kind !== 'boss') {
          f.hp = 0
          if (f.pack) {
            this.left.set(f.pack, (this.left.get(f.pack) ?? 0) + 1)
            this.woke.delete(f.pack)
          }
        }
        continue
      }
      active.push(f)
      // 나는 몸과 누운 몸은 game/fist.ts 가 옮긴다. 맞은 번쩍임만 여기서 줄인다
      if (f.air) {
        f.flash = Math.max(0, f.flash - dt)
        continue
      }
      if (f.bleedT > 0) {
        f.bleedT -= dt
        f.hp -= f.bleed * dt
        if (f.hp <= 0) {
          this.killFoe(f)
          continue
        }
      }
      if (f.stone > 0) {
        // 돌로 굳은 동안은 움직이지도 공격하지도 못한다
        f.stone -= dt
        f.kx *= 0.8
        f.ky *= 0.8
        continue
      }
      if (!f.aggro && alive && (d < 120 || (f.kind === 'shooter' && d < 140))) this.alert(f)
      let mx = dx / d
      let my = dy / d
      let sp = f.speed
      // 떼가 훑고 지나가는 판의 잎은 주인공이 쓰러져도 돌아서지 않는다
      if ((!f.aggro || !alive) && !(this.blows && f.kind === 'bat')) {
        // 제자리 둘레를 어슬렁거린다 (쓰러진 주인공에게서는 물러난다)
        const hx = f.hx - f.x
        const hy = f.hy - f.y
        const hd = Math.hypot(hx, hy)
        if (!alive && d < 60) {
          mx = -mx
          my = -my
          sp = f.speed * 0.6
        } else if (hd > 18) {
          mx = hx / hd
          my = hy / hd
          sp = f.speed * 0.5
        } else {
          mx = Math.cos(f.phase * 0.07)
          my = Math.sin(f.phase * 0.05)
          sp = f.speed * 0.15
        }
      } else if (f.kind === 'boss' && (f.dashT > 0 || f.wind > 0)) {
        // 돌진: 멈칫했다가 정한 쪽으로 내달린다
        if (f.wind > 0) {
          f.wind -= dt
          sp = 0
          if (f.wind <= 0) f.dashT = 0.7
        } else {
          f.dashT -= dt
          mx = f.vx
          my = f.vy
          sp = f.speed * 5.5
        }
      } else if (f.kind === 'bat') {
        // 정해진 방향으로 날아가고, 시간이 다 되면 사라진다. 떼가 주인공을 쫓는 판에서는 지나가서 멀어져야 사라진다
        f.cd -= dt
        if (this.blows ? this.blows.passed(f, d) : f.cd <= 0) {
          f.hp = 0
          continue
        }
        mx = f.vx / f.speed
        my = f.vy / f.speed
      } else if (f.kind === 'runner') {
        // 가까우면 멈칫했다가 그 방향으로 돌진
        if (f.dashT > 0) {
          f.dashT -= dt
          mx = f.vx
          my = f.vy
          sp = f.speed * 2.4
        } else if (f.wind > 0) {
          f.wind -= dt
          sp = 0
          if (f.wind <= 0) {
            // 치는 자리를 벼르기 시작할 때 박는 판에서는 그때 겨눈 쪽 그대로 내달린다
            if (!this.blows) {
              f.vx = mx
              f.vy = my
            }
            f.dashT = 0.45
          }
        } else {
          f.cd -= dt
          if (f.cd <= 0 && d < 120) {
            f.wind = 0.45
            f.cd = 2.6 + this.rand()
            if (this.blows) {
              f.vx = mx
              f.vy = my
              f.spent = false
            }
            this.events.push({ type: 'dash', id: f.id })
          }
        }
      } else if (f.kind === 'shooter') {
        // 거리를 두고 머물며 쏜다
        if (d < 80) sp = -f.speed * 0.6
        else if (d < 110) sp = 0
        f.cd -= dt
        if (f.cd <= 0 && d < 150) {
          f.cd = 2.8 + this.rand() * 0.8
          const bs = 62
          this.bullets.push({ x: f.x, y: f.y - 4, vx: mx * bs, vy: my * bs, life: 3, dmg: f.dmg * 0.7, by: f.id })
          this.events.push({ type: 'spit', x: f.x, y: f.y })
        }
      }
      // 로키의 허수아비: 둘레의 적은 주인공 대신 허수아비로 몰려든다 (수호자는 속지 않는다)
      const dc = this.decoy
      if (dc && alive && f.aggro && f.kind !== 'boss' && f.kind !== 'bat' && f.dashT <= 0) {
        const ex = dc.x - f.x
        const ey = dc.y - f.y
        const ed = Math.hypot(ex, ey)
        if (ed < 150) {
          mx = ed > 6 ? ex / ed : 0
          my = ed > 6 ? ey / ed : 0
          sp = f.speed * 1.1
        }
      }
      // 벼르는 동안에는 서 있고, 버티고 선 몸은 맞아도 밀려나지 않는다
      if (f.blow) sp = 0
      if (this.blows?.firm(f)) f.kx = f.ky = 0
      const ox = mx * sp * dt + f.kx * dt * 6
      const oy = my * sp * dt + f.ky * dt * 6
      if (f.kind === 'bat') {
        f.x += ox
        f.y += oy
      } else {
        this.slide(f, ox, oy)
        // 성소 둘레에는 들어오지 못한다
        if (!this.first) for (const s of this.map.shrines) {
          const sx = f.x - s.x
          const sy = f.y - s.y
          const sd = Math.hypot(sx, sy)
          if (sd < SAFE_R && sd > 0) this.slide(f, (sx / sd) * (SAFE_R - sd), (sy / sd) * (SAFE_R - sd))
        }
      }
      f.kx *= Math.pow(0.02, dt)
      f.ky *= Math.pow(0.02, dt)
      f.flash = Math.max(0, f.flash - dt)
      f.phase += dt * f.speed * 0.25
      if (alive && f.aggro && d < f.r + HERO_R) {
        if (this.blows && f.kind !== 'boss') this.blows.touch(f)
        else {
          const took = this.absorb(f.dmg * S.armor * dt)
          h.hp -= took
          this.touch.amt += took
          this.touch.x = f.x
          this.touch.y = f.y
        }
      }
      // 수호자 몸 안으로 파고들지 못하게 밀어낸다 (닿은 피해는 위에서 이미 받았다)
      // 수호자 몸 안으로 파고들지 못하게 밀어낸다 (닿은 피해는 위에서 이미 받았다)
      if (f.kind === 'boss' && alive && d > 0.01 && d < f.r + HERO_R + 2) {
        const k = f.r + HERO_R + 2 - d
        this.slide(h, ((h.x - f.x) / d) * k, ((h.y - f.y) / d) * k)
      }
      if (f.kind === 'boss' && alive) this.bossAct(f, d, mx, my, dt)
    }
    this.spread(active)
    this.blows?.step(dt, active, S.speed)
    for (const tg of this.teles) {
      if (this.blows?.owns(tg)) continue
      tg.t -= dt
      if (tg.t <= 0) {
        let inside: boolean
        if (tg.shape === 'line') {
          this.events.push({ type: 'beam', x: tg.x, y: tg.y, x2: tg.x2!, y2: tg.y2! })
          inside = tg.dmg > 0 && segDist(h.x, h.y, tg.x, tg.y, tg.x2!, tg.y2!) < tg.r / 2 + HERO_R
        } else {
          this.events.push({ type: 'slam', x: tg.x, y: tg.y, r: tg.r })
          inside = Math.hypot(h.x - tg.x, h.y - tg.y) < tg.r
        }
        if (alive && inside && !this.thor?.slam(tg)) {
          // 곰에게는 쓰러지지 않는다
          const bear = this.bear && this.bear.foe.id === tg.by
          const took = bear ? Math.max(0, Math.min(tg.dmg, h.hp - h.max * BEAR.floor)) : this.absorb(tg.dmg * S.armor)
          h.hp -= took
          // 밀려나는 것은 자리의 가운데에서, 맞은 티는 친 놈에게서 온다 (임자가 안 적힌 자리는 수호자의 것이다)
          this.heroHit(took, tg.x, tg.y, true, this.foes.find((f) => (tg.by === undefined ? f.kind === 'boss' : f.id === tg.by)))
        }
      }
    }
    this.teles = this.teles.filter((t) => t.t > 0)
    for (const b of this.bullets) {
      b.life -= dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      if (!this.first && this.safeAt(b.x, b.y)) b.life = 0
      if (alive && b.life > 0 && this.thor?.shot(b)) b.life = 0
      else if (alive && Math.hypot(h.x - b.x, h.y - 4 - b.y) < HERO_R + 3) {
        b.life = 0
        // 한 번 맞으면 잠깐은 탄에 다시 맞지 않는다 (부채꼴 얼음이 한꺼번에 박히지 않게)
        if (h.hurt < 0.18 && !this.blows?.pressed) {
          const took = this.absorb(b.dmg * S.armor)
          h.hp -= took
          this.heroHit(took, b.x - b.vx, b.y - b.vy, false)
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0)
    // 닿아서 받은 피해: 계속 깎이지만, 맞은 티는 모아서 끊어 낸다 (안 그러면 무리 속에서 맞는 줄 모른다)
    if (alive && this.touch.amt > 0 && this.touch.t <= 0) {
      this.heroHit(this.touch.amt, this.touch.x, this.touch.y, false)
      this.touch.amt = 0
      this.touch.t = 0.35
    }
    // 겹침 풀기: 가까이 있는 것끼리만 가볍게
    for (let i = 0; i < active.length; i++) {
      const a = active[i]!
      if (a.hp <= 0 || a.air) continue
      for (let j = i + 1; j < Math.min(active.length, i + 14); j++) {
        const b = active[j]!
        if (b.air) continue
        // 떼가 훑고 지나가는 판의 잎은 땅의 적 위로 난다: 서로 밀면 땅의 적이 잎에 실려 간다
        if (this.blows && (a.kind === 'bat') !== (b.kind === 'bat')) continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy)
        const m = a.r + b.r
        if (d > 0 && d < m) {
          const p = (m - d) / 2 / d
          const wa = this.blows?.aimed(a) ? 0 : a.kind === 'boss' ? 0.1 : 1
          const wb = this.blows?.aimed(b) ? 0 : b.kind === 'boss' ? 0.1 : 1
          this.slide(a, -dx * p * wa, -dy * p * wa)
          this.slide(b, dx * p * wb, dy * p * wb)
        }
      }
    }
    this.foes = this.foes.filter((f) => f.hp > 0)
  }

  private collect(dt: number) {
    const h = this.hero
    for (const g of this.gems) {
      const d = Math.hypot(g.x - h.x, g.y - h.y)
      if (d < 46 * (1 + 0.4 * (this.pw.sleipnir ?? 0))) {
        const k = Math.min(1, dt * 9)
        g.x += (h.x - g.x) * k
        g.y += (h.y - g.y) * k
      }
      if (d < 7) {
        g.got = true
        if (g.relic) this.pickQueue.push(g.relic)
        else {
          this.gainXp(g.v)
          this.events.push({ type: 'gem' })
        }
      }
    }
    // 멀리 두고 온 보석은 사라진다
    this.gems = this.gems.filter((g) => !g.got && Math.abs(g.x - h.x) < 900)
  }

  private gainXp(v: number) {
    this.xp += v
    while (this.xp >= this.need) {
      this.xp -= this.need
      this.level++
      this.need = Math.round(6 + this.level * 3.2)
      // 레벨은 고르기 없이 조금씩 강해진다: 피해, 최대 체력, 조금 회복
      const h = this.hero
      const was = h.max
      h.max = this.base.hp * this.levelHp()
      h.hp = Math.min(h.max, h.hp + (h.max - was) + h.max * 0.15)
      this.events.push({ type: 'levelUp', level: this.level })
    }
  }

  /** 이번 목숨에 이미 시험을 넘긴 유적인가 */
  ruinWon(id: number) {
    return this.ruinsWon.has(id)
  }

  /** 레벨마다 주는 피해 +25% */
  levelMul(level = this.level) {
    return 1 + 0.25 * (level - 1)
  }
  /** 레벨마다 최대 체력 +8% */
  levelHp() {
    return 1 + 0.08 * (this.level - 1)
  }

  hurtFoe(f: Foe, amt: number, color: string, canCrit: boolean, src: HitSrc = 'slash') {
    if (f.hp <= 0) return
    this.alert(f)
    const S = this.lastS ?? this.stats()
    const crit = canCrit && this.rand() < S.crit
    // 포세이돈: 돌이 된 적은 두 배
    const stone = f.stone > 0 && this.hasClass('poseidon') ? 2 : 1
    const dealt = (crit ? amt * S.critX : amt) * stone
    f.hp -= dealt
    if (f.hp <= 0 && this.thor?.holds(f)) f.hp = 1
    f.flash = 0.14
    // 맞은 작은 적은 정말로 조금 밀려난다 (치명타는 더 멀리): 무리 속에 주인공 둘레가 트이게
    if (f.kind !== 'boss' && f.kind !== 'bear' && !this.blows?.firm(f)) {
      const dx = f.x - this.hero.x
      const dy = f.y - this.hero.y
      const d = Math.hypot(dx, dy)
      const k = (f.kind === 'elite' ? 1 : 3) * (crit ? 2 : 1)
      if (d > 0.01 && d < 80) {
        this.slide(f, (dx / d) * k, (dy / d) * k)
        this.blows?.shake(f)
      }
    }
    // 큰 몸의 한가운데가 아니라 주먹이 닿은 데가 맞은 자리다
    const at = this.bear?.foe === f ? this.bear.mind.nearest(this.hero) : { x: f.x, y: f.y - f.r }
    this.events.push({ type: 'hit', x: at.x, y: at.y, amt: dealt, crit, color, big: f.kind === 'boss' || f.kind === 'elite', src, boss: f.kind === 'boss' })
    if (f.hp <= 0) this.killFoe(f)
  }

  /** 신앙을 바로 얻는다 (지역·신앙 강화·별 배율) */
  private gainFaith(base: number, region: number, x: number, y: number, big = false) {
    const m = this.meta
    const amt = base * depthFaith(Math.max(1, region)) * (1 + 0.25 * upgradeLevel(m, 'fth')) * starMul(m) * (1 + this.gear.faith / 100)
    m.faith += amt
    m.total += amt
    this.lifeFaith += amt
    if (big || this.rand() < 0.35) this.events.push({ type: 'faith', x, y, amt, big })
  }

  private killFoe(f: Foe) {
    f.hp = 0
    this.blows?.cut(f)
    if (f.kind === 'bear') {
      // 구슬도 신앙도 주지 않는다. 겨누던 원은 그 자리에서 사라진다
      this.bear = null
      this.teles = this.teles.filter((t) => t.by !== f.id)
      this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: f.region })
      return
    }
    // 떼가 훑고 지나가는 판의 잎은 세지 않는다: 떼 하나가 스물 가까이 채워 토르의 유물이 앞당겨 온다
    if (!this.blows || f.kind !== 'bat') {
      this.kills++
      this.lifeKills++
    }
    this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: f.region })
    if (!this.plain) this.gems.push({ x: f.x, y: f.y, v: f.xp })
    if (f.kind !== 'boss') this.gainFaith((1 + f.xp) * FAITH_PER_KILL, f.region, f.x, f.y)
    if (f.kind === 'elite' && f.relic) {
      this.relicTaken.add(f.pack)
      this.gems.push({ x: f.x + 4, y: f.y, v: 0, relic: 'elite' })
    }
    if (!this.plain && f.kind === 'elite' && !f.trial && this.rand() < 0.15) this.giveItem(0.4, f.x, f.y)
    if (this.classes.length) this.awaken()
    if (f.gift) this.thor?.down(f)
    // 하데스: 피 흘리던 적이 쓰러지면 둘레로 피가 번진다
    if (this.hasClass('hades') && f.bleedT > 0) for (const o of this.foes) if (o !== f && o.hp > 0 && Math.hypot(o.x - f.x, o.y - f.y) < 40) this.applyBleed(o, this.stats().dmg)
    if (f.kind === 'boss') this.guardianDown(f)
    // 사냥의 승리: 피 흘리던 적을 쓰러뜨리면 체력 2% 회복
    if (this.syn.huntVictory && f.bleedT > 0) this.hero.hp = Math.min(this.hero.max, this.hero.hp + this.hero.max * 0.02)
    const dr = this.pw.draupnir
    if (dr && f.kind !== 'boss' && ((this.syn.goldStone && f.stone > 0) || this.rand() < 0.1 + 0.06 * dr)) this.goldRing(f.x, f.y)
    // 하데스의 투구: 넋이 빠져나와 가장 가까운 다른 적에게 날아간다
    const hd = this.pw.hades
    const hc = this.hasClass('hades')
    if (hd && f.kind !== 'boss' && (hc || this.rand() < 0.2 + 0.12 * hd)) {
      const skip = new Set([f.id])
      for (let i = 0; i < (hc ? 1 + this.awakeOf('hades') : 1); i++) {
        const o = this.nearest(f, 150, skip)
        if (!o) break
        skip.add(o.id)
        this.shots.push(shot('soul', f, Math.atan2(o.y - f.y, o.x - f.x), 170, 4, this.stats().dmg * 1.6, 1, 1.1, false))
      }
      this.events.push({ type: 'throw', kind: 'soul' })
    }
    if (this.sets.norse4 && this.rand() < 0.25) {
      this.events.push({ type: 'bolt', pts: [[f.x, f.y - 70], [f.x, f.y]] })
      const dmg = this.stats().dmg * 1.2
      for (const o of this.foes) if (o !== f && o.hp > 0 && Math.hypot(o.x - f.x, o.y - f.y) < 30) this.hurtFoe(o, dmg, '#8fd3ff', false, 'storm')
    }
  }

  /** 수호자를 쓰러뜨렸다: 둘레의 적이 흩어지고, 처음이면 별과 새 유물, 그리고 다음 지역의 문이 열린다 */
  private guardianDown(f: Foe) {
    const m = this.meta
    const r = f.region
    this.boss = null
    this.blows?.clear()
    this.teles = []
    const rest: [number, number][] = []
    for (const o of this.foes) {
      if (o === f || o.hp <= 0 || Math.hypot(o.x - f.x, o.y - f.y) > 240) continue
      o.hp = 0
      rest.push([o.x, o.y])
    }
    this.events.push({ type: 'victory', x: f.x, y: f.y, foes: rest })
    this.gainFaith(GUARDIAN_FAITH, r, f.x, f.y, true)
    this.hero.hp = this.hero.max
    this.gems.push({ x: f.x, y: f.y + 4, v: 0, relic: 'guardian' })
    // 수호자는 신의 불씨를 하나 남긴다 (한 목숨에 하나까지 쌓아 둔다): 첫 목숨에도 4단계 짝이면 합칠 수 있게
    if (this.embers < 1) {
      this.embers++
      this.events.push({ type: 'ember', n: this.embers, x: f.x, y: f.y })
    }
    this.giveItem(1, f.x, f.y)
    this.giveOre(6 + 2 * r, f.x, f.y)
    if (r > m.best) {
      m.best = r
      m.stars++
      this.base = baseStats(m)
      this.events.push({ type: 'unlock', title: '별을 얻었다', name: `★ ${m.stars}`, desc: `모든 피해와 신앙이 영구히 ×${starMul(m).toFixed(2)}`, synergy: false })
      const fresh = RELIC_IDS.filter((id) => RELICS[id].unlock === r).map((id) => RELICS[id].name)
      if (fresh.length) this.events.push({ type: 'unlock', title: '새 유물이 나오기 시작한다', name: fresh.join(', '), desc: '이제 얻는 유물 가운데 나올 수 있다', synergy: false })
      const g = this.map.gates[r - 1]
      if (g) this.events.push({ type: 'gate', region: r, x: g.x, y: g.y })
    }
  }

  /** 쓰러졌다: 잠깐 뒤 마지막 성소에서 다시 일어난다 */
  private fall() {
    const h = this.hero
    h.hp = 0
    this.waits = []
    this.down = 3.4
    this.picking = null
    this.pickQueue = []
    this.reveal = 0
    if (this.trial) for (const f of this.foes) f.trial = false
    this.trial = null
    this.blows?.clear(true)
    this.teles = []
    this.bullets = []
    if (this.boss) {
      this.foes = this.foes.filter((f) => f !== this.boss)
      this.boss = null
    }
    // 첫 쓰러짐 선물: 가장 싼 강화 하나는 바로 바칠 수 있게 신앙을 채워 준다
    let gift = 0
    const m = this.meta
    if (!m.gift) {
      m.gift = true
      const cheap = Math.min(...UPGRADES.filter((u) => upgradeLevel(m, u.id) < u.max).map((u) => costOf(m, u)))
      if (Number.isFinite(cheap) && m.faith < cheap) {
        gift = Math.ceil(cheap - m.faith)
        m.faith += gift
        m.total += gift
      }
    }
    // 이 목숨에서 가장 키운 유물을 다음 목숨에 이어 간다 (합친 것은 효과 단계가 아니라 원래 유물로)
    const best = (Object.keys(this.relics) as RelicId[]).sort((a, b) => (this.relics[b] ?? 0) - (this.relics[a] ?? 0))[0]
    m.carry = best
    this.events.push({ type: 'down', carry: best ?? null, t: this.lifeT, kills: this.lifeKills, faith: Math.floor(this.lifeFaith), level: this.level, region: this.region, gift })
  }

  /**
   * 수호자의 공격: 모두 내리찍기를 하고, 저마다 고유 공격이 하나씩 있다.
   * 체력이 절반 아래로 내려가면 성나서 더 빠르고 잦아진다.
   */
  private bossAct(f: Foe, d: number, mx: number, my: number, dt: number) {
    const h = this.hero
    if (!f.enraged && f.hp < f.max * 0.5) {
      f.enraged = true
      f.speed *= 1.25
      f.skill = Math.min(f.skill, 1)
      f.turn = 2
      this.events.push({ type: 'enrage', x: f.x, y: f.y, region: f.region })
    }
    // 공격 자세: 예고가 터지는 순간까지 기를 모으고, 터지면 잠깐 움찔한다 (그림만 쓰고 규칙엔 관계없다)
    if (f.cast) {
      f.cast -= dt
      if (f.cast <= 0) {
        f.cast = 0
        f.recoil = RECOIL
        this.strike(f)
      }
    }
    if (f.recoil) f.recoil = Math.max(0, f.recoil - dt)
    if (f.defer) f.defer = Math.max(0, f.defer - dt)
    if (f.wind > 0 || f.dashT > 0) return
    f.slam -= dt
    f.skill -= dt
    if (f.skill <= 0 && d < 190) {
      f.skill = (f.enraged ? 3.6 : 5.6) + this.rand()
      f.slam = Math.max(f.slam, 1.4)
      const kind = (['charge', 'ice', 'beam', 'spin', 'fire'] as const)[(f.region - 1) % 5]!
      // 수호자마다 기술 둘을 번갈아 쓰고, 성나면 셋째 기술이 더해진다
      const moves = f.enraged ? 3 : 2
      const move = f.turn++ % moves
      this.events.push({ type: 'bossSkill', x: f.x, y: f.y, kind })
      const n0 = this.teles.length
      const b0 = this.bullets.length
      const l0 = this.later.length
      this.bossMove(f, kind, move, mx, my)
      const deep = ((f.region - 1) % 10) + 1
      // 예고 없이 바로 쏘는 기술도 잠깐 기를 모은 뒤에 쏜다 (기 모으는 자세를 보고 피할 틈)
      if (this.teles.length === n0 && f.wind <= 0) this.defer(f, b0, l0, WINDUP)
      this.pose(f, deep > 5 && move === 0 ? `d${deep}` : kind, n0, mx, my)
      return
    }
    if (f.slam <= 0 && d < 140) {
      f.slam = f.enraged ? 2.6 : 3.4
      this.teles.push({ x: h.x, y: h.y, r: 34, t: 0.9, total: 0.9, dmg: f.dmg * 3, by: f.id })
      this.pose(f, 'slam', this.teles.length - 1, mx, my)
    }
  }

  /** 수호자의 공격 자세를 정한다: 새 예고가 있으면 가장 먼저 터지는 때까지 기를 모으고, 없으면 바로 내지른다 */
  private pose(f: Foe, kind: string, n0: number, mx: number, my: number) {
    let t = f.wind > 0 ? f.wind : (f.defer ?? 0) > 0 ? f.defer! : Infinity
    for (let i = n0; i < this.teles.length; i++) t = Math.min(t, this.teles[i]!.t)
    f.castKind = kind
    f.lx = mx
    f.ly = my
    if (t === Infinity) {
      f.cast = 0
      f.recoil = RECOIL
      this.strike(f)
    } else {
      f.cast = f.castT = Math.min(1.6, t)
      f.recoil = 0
    }
  }

  /** 내지른 순간을 알린다 */
  private strike(f: Foe) {
    this.events.push({ type: 'bossStrike', x: f.x, y: f.y, region: f.region, kind: f.castKind ?? 'slam', lx: f.lx ?? 0, ly: f.ly ?? 1 })
  }

  /** 방금 쏜 탄과 뒤이을 일을 wait초 미룬다: 탄은 그때의 수호자 자리에서 나간다 */
  private defer(f: Foe, b0: number, l0: number, wait: number) {
    const shots = this.bullets.splice(b0)
    for (let i = l0; i < this.later.length; i++) this.later[i]!.t += wait
    if (shots.length) {
      const ox = f.x
      const oy = f.y
      this.later.push({
        t: wait,
        f: () => {
          if (f.hp <= 0 || this.down > 0) return
          for (const b of shots) {
            b.x += f.x - ox
            b.y += f.y - oy
            this.bullets.push(b)
          }
        },
      })
    }
    f.defer = wait
  }

  /** 수호자 기술 하나: move 0은 고유 기술, 1은 둘째 기술, 2는 성났을 때만 쓰는 기술 */
  private bossMove(f: Foe, kind: 'charge' | 'ice' | 'beam' | 'spin' | 'fire', move: number, mx: number, my: number) {
    const h = this.hero
    const a0 = Math.atan2(my, mx)
    // 새로 더한 기술(둘째·셋째)은 고유 기술보다 약하게: 피하는 법을 익힐 틈
    const soft = move === 0 ? 1 : 0.6
    const orb = (a: number, sp: number, k?: BulletKind) => this.bullets.push({ x: f.x, y: f.y - 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 3.4, dmg: f.dmg * 0.8 * soft, kind: k ?? BOSS_SHOT[((f.region - 1) % 10) + 1], by: f.id })
    const circle = (x: number, y: number, r: number, t: number, k = 2.4) => this.teles.push({ x, y, r, t, total: t, dmg: f.dmg * k * soft })
    // 6~10번째 수호자는 첫 기술이 저마다 새것이다 (앞 다섯의 기술은 둘째·셋째로 물려받는다)
    const deep = ((f.region - 1) % 10) + 1
    if (deep > 5 && move === 0) {
      if (deep === 6) {
        // 밤숲의 사슴뿔 현자: 뿌리 덫이 주인공 자리에서 열십자로 뻗어 나간다
        circle(h.x, h.y, 22, 0.9)
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + Math.PI / 4
          for (let i = 1; i <= 3; i++) circle(h.x + Math.cos(a) * 34 * i, h.y + Math.sin(a) * 24 * i, 18, 0.9 + i * 0.2)
        }
      } else if (deep === 7) {
        // 베르겔미르: 얼음 감옥, 한 곳만 트인 고리가 닫히고 가운데가 얼어붙는다
        const gap = Math.floor(this.rand() * 8)
        for (let i = 0; i < 8; i++) {
          if (i === gap) continue
          const a = (i / 8) * Math.PI * 2
          circle(h.x + Math.cos(a) * 52, h.y + Math.sin(a) * 38, 20, 1.0)
        }
        circle(h.x, h.y, 34, 1.5, 2.8)
      } else if (deep === 8) {
        // 트리톤: 해일, 물결 세 줄이 수호자 앞에서 차례로 밀려온다
        const px = -my
        const py = mx
        for (let i = 0; i < 3; i++) {
          const cx = f.x + mx * (40 + i * 50)
          const cy = f.y + my * (40 + i * 50)
          const t = 0.8 + i * 0.3
          this.teles.push({ shape: 'line', x: cx - px * 110, y: cy - py * 110, x2: cx + px * 110, y2: cy + py * 110, r: 14, t, total: t, dmg: f.dmg * 2.6 })
        }
      } else if (deep === 9) {
        // 닉스: 별빛 소용돌이, 구슬이 돌며 퍼져 나간다
        const spin = this.rand() < 0.5 ? -1 : 1
        for (let k = 0; k < 16; k++) this.later.push({ t: k * 0.08, f: () => { orb(a0 + spin * k * 0.8, 72); orb(a0 + spin * k * 0.8 + Math.PI, 72) } })
      } else {
        // 요르문간드: 독 숨결, 세 갈래 띠가 부채처럼 퍼진다
        for (let i = -1; i <= 1; i++) {
          const a = a0 + i * 0.42
          this.teles.push({ shape: 'line', x: f.x, y: f.y - 14, x2: f.x + Math.cos(a) * 210, y2: f.y - 14 + Math.sin(a) * 210, r: 18, t: 1.1, total: 1.1, dmg: f.dmg * 2.8 })
        }
      }
      return
    }
    if (kind === 'charge') {
      if (move === 0) {
        // 트롤 왕: 주인공 쪽으로 띠를 그어 보이고 내달린다 (부딪히면 몸통 피해)
        f.vx = mx
        f.vy = my
        f.wind = 0.8
        this.teles.push({ shape: 'line', x: f.x, y: f.y, x2: f.x + mx * 150, y2: f.y + my * 150, r: 30, t: 0.8, total: 0.8, dmg: 0 })
      } else if (move === 1) {
        // 바위 던지기: 주인공 둘레에 차례로 떨어진다
        for (let i = 0; i < 3; i++) {
          const a = this.rand() * Math.PI * 2
          const rr = i === 0 ? 0 : 30 + this.rand() * 30
          circle(h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr * 0.7, 22, 1.0 + i * 0.25)
        }
      } else {
        // 땅 구르기: 둘레를 크게 내리치고 돌 조각이 사방으로 튄다
        circle(f.x, f.y, 70, 1.1, 2.6)
        this.later.push({ t: 1.1, f: () => { for (let i = 0; i < 10; i++) orb((i / 10) * Math.PI * 2, 80) } })
      }
    } else if (kind === 'ice') {
      if (move === 0) {
        // 서리 거인: 부채꼴로 얼음 조각을 흩뿌린다
        const n = f.enraged ? 7 : 5
        for (let i = 0; i < n; i++) orb(a0 + (i - (n - 1) / 2) * 0.28, 70, 'ice')
      } else if (move === 1) {
        // 얼음 송곳: 주인공 쪽으로 한 줄로 차례차례 솟는다
        for (let i = 0; i < 5; i++) circle(f.x + mx * (40 + i * 34), f.y + my * (40 + i * 34), 20, 0.7 + i * 0.18)
      } else {
        // 눈보라 고리: 사방으로 얼음 조각 두 겹
        for (let i = 0; i < 12; i++) orb((i / 12) * Math.PI * 2, 60, 'ice')
        this.later.push({ t: 0.6, f: () => { for (let i = 0; i < 12; i++) orb(((i + 0.5) / 12) * Math.PI * 2, 60, 'ice') } })
      }
    } else if (kind === 'beam') {
      const len = 230
      if (move === 0) {
        // 탈로스: 눈에서 곧은 빛줄기를 쏜다 (예고 뒤 한 번에)
        this.teles.push({ shape: 'line', x: f.x, y: f.y - 18, x2: f.x + mx * len, y2: f.y - 18 + my * len, r: 16, t: 1.0, total: 1.0, dmg: f.dmg * 3.2 })
      } else if (move === 1) {
        // 발 구르기: 주인공 자리와 양옆에 땅이 꺼진다
        circle(h.x, h.y, 30, 0.9, 2.8)
        circle(h.x - 50, h.y + 10, 26, 1.2, 2.8)
        circle(h.x + 50, h.y - 10, 26, 1.2, 2.8)
      } else {
        // 쓸어 내리는 빛: 빛줄기 다섯 가닥이 한쪽에서 다른 쪽으로 차례로
        const side = this.rand() < 0.5 ? -1 : 1
        for (let i = 0; i < 5; i++) {
          const a = a0 + side * (i - 2) * 0.32
          const t = 0.9 + i * 0.22
          this.teles.push({ shape: 'line', x: f.x, y: f.y - 18, x2: f.x + Math.cos(a) * len, y2: f.y - 18 + Math.sin(a) * len, r: 14, t, total: t, dmg: f.dmg * 3 * soft })
        }
      }
    } else if (kind === 'spin') {
      if (move === 0) {
        // 타나토스: 낫을 크게 휘둘러 둘레를 베고, 해골 졸개를 부른다
        circle(f.x, f.y, 62, 1.1, 2.6)
        const n = f.enraged ? 5 : 3
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2
          const e = this.addFoe('grunt', f.x + Math.cos(a) * 46, f.y + Math.sin(a) * 30, f.region, 0, 0)
          e.aggro = true
        }
      } else if (move === 1) {
        // 넋 구슬: 세 갈래로 두 번
        for (let k = 0; k < 2; k++) this.later.push({ t: k * 0.5, f: () => { for (let i = -1; i <= 1; i++) orb(Math.atan2(h.y - f.y, h.x - f.x) + i * 0.3, 85) } })
      } else {
        // 큰 낫 돌개: 더 넓게 베고, 베는 순간 넋 구슬이 사방으로 흩어진다
        circle(f.x, f.y, 84, 1.3, 2.4)
        this.later.push({ t: 1.3, f: () => { for (let i = 0; i < 8; i++) orb((i / 8) * Math.PI * 2 + 0.2, 70) } })
      }
    } else {
      if (move === 0) {
        // 수르트: 주인공 둘레 여러 곳에 차례로 불기둥이 솟는다
        const n = f.enraged ? 6 : 4
        for (let i = 0; i < n; i++) {
          const a = this.rand() * Math.PI * 2
          const rr = i === 0 ? 0 : 26 + this.rand() * 40
          circle(h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr * 0.7, 24, 1.0 + i * 0.15, 2.2)
        }
      } else if (move === 1) {
        // 불칼 내려치기: 주인공 쪽으로 넓은 불길
        this.teles.push({ shape: 'line', x: f.x, y: f.y, x2: f.x + mx * 200, y2: f.y + my * 200, r: 24, t: 1.0, total: 1.0, dmg: f.dmg * 3 * soft })
      } else {
        // 불의 고리: 수르트 둘레 여덟 곳에 불기둥, 가운데는 안전
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2
          circle(f.x + Math.cos(a) * 80, f.y + Math.sin(a) * 56, 26, 1.1, 2.4)
        }
      }
    }
  }

  private applyBleed(f: Foe, dmg: number) {
    const lv = this.pw.fenrir ?? 1
    f.bleed = Math.max(f.bleed, dmg * (0.2 + 0.2 * lv))
    f.bleedT = 3
  }

  nearest(p: { x: number; y: number }, range: number, skip?: Set<number>): Foe | null {
    let best: Foe | null = null
    let bd = range
    for (const f of this.foes) {
      if (f.hp <= 0 || skip?.has(f.id)) continue
      const d = Math.hypot(p.x - f.x, p.y - f.y) - f.r
      if (d < bd) {
        bd = d
        best = f
      }
    }
    return best
  }
}

function shot(kind: Shot['kind'], from: { x: number; y: number }, a: number, speed: number, r: number, dmg: number, pierce: number, life: number, bleed: boolean): Shot {
  return { kind, x: from.x, y: from.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, dmg, pierce, life, bleed, hit: new Set() }
}

/** 점 (px,py)에서 선분까지의 거리 */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax
  const vy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)))
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t))
}

function shuffle<T>(a: T[], rand: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}
