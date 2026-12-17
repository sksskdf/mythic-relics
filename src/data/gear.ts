import { RELICS, RELIC_IDS, type RelicId } from './relics'

/**
 * 장비: 쓰러져도 남는다. 무기·갑옷·장신구 세 칸, 등급 넷.
 * 숫자는 여기서만 고친다 (DESIGN.md 8-2).
 */
export type Slot = 'weapon' | 'armor' | 'charm'
export const SLOTS: Slot[] = ['weapon', 'armor', 'charm']
export const SLOT_NAME: Record<Slot, string> = { weapon: '무기', armor: '갑옷', charm: '장신구' }

/** 0 보통, 1 드묾, 2 영웅, 3 신화 */
export type Rarity = 0 | 1 | 2 | 3
export const RARITY_NAME = ['보통', '드묾', '영웅', '신화'] as const
export const RARITY_COL = ['#e8e2d0', '#6fb4ff', '#c58bff', '#ffcf4a'] as const

export type WeaponKind = 'sword' | 'axe' | 'spear' | 'hammer'
export type ArmorKind = 'leather' | 'chain' | 'scale' | 'plate'
export type CharmKind = 'amulet' | 'ring' | 'rune'
export type GearKind = WeaponKind | ArmorKind | CharmKind
export const KINDS: Record<Slot, GearKind[]> = {
  weapon: ['sword', 'axe', 'spear', 'hammer'],
  armor: ['leather', 'chain', 'scale', 'plate'],
  charm: ['amulet', 'ring', 'rune'],
}
export const KIND_NAME: Record<GearKind, string> = {
  sword: '검',
  axe: '도끼',
  spear: '창',
  hammer: '망치',
  leather: '가죽 갑옷',
  chain: '사슬 갑옷',
  scale: '비늘 갑옷',
  plate: '판금 갑옷',
  amulet: '목걸이',
  ring: '반지',
  rune: '룬 돌',
}

export type StatId = 'dmg' | 'aspd' | 'hp' | 'speed' | 'crit' | 'cd' | 'regen' | 'faith' | 'armor' | 'reach'
export const STAT: Record<StatId, { name: string; unit: string; per: number }> = {
  dmg: { name: '주는 피해', unit: '%', per: 8 },
  aspd: { name: '공격 속도', unit: '%', per: 6 },
  hp: { name: '최대 체력', unit: '%', per: 10 },
  speed: { name: '이동 속도', unit: '%', per: 5 },
  crit: { name: '치명타 확률', unit: '%', per: 4 },
  cd: { name: '유물 대기 시간', unit: '%', per: -4 },
  regen: { name: '초당 회복', unit: '%', per: 0.3 },
  faith: { name: '얻는 신앙', unit: '%', per: 10 },
  armor: { name: '받는 피해', unit: '%', per: -5 },
  reach: { name: '베기 거리', unit: '%', per: 6 },
}

export interface Affix {
  stat: StatId | 'relic'
  /** 수치 (relic이면 오르는 단계) */
  v: number
  relic?: RelicId
}

export interface Item {
  uid: number
  slot: Slot
  kind: GearKind
  rarity: Rarity
  /** 얻은 곳의 깊이: 기본 힘이 커진다 */
  tier: number
  /** 대장간 강화 (+0~+10) */
  plus: number
  aff: Affix[]
}

export const MAX_PLUS = 10
export const BAG_MAX = 24
export const CRAFT_COST = 12

/** 칸마다의 기본 힘 */
const BASE: Record<Slot, StatId> = { weapon: 'dmg', armor: 'hp', charm: 'cd' }
const BASE_PER: Record<Slot, number> = { weapon: 12, armor: 14, charm: -5 }
/** 갑옷 모양마다 덤 */
const ARMOR_EXTRA: Record<ArmorKind, Affix> = {
  leather: { stat: 'speed', v: 5 },
  chain: { stat: 'armor', v: -4 },
  scale: { stat: 'regen', v: 0.3 },
  plate: { stat: 'armor', v: -7 },
}
/** 무기 모양마다 덤 */
const WEAPON_EXTRA: Record<WeaponKind, Affix> = {
  sword: { stat: 'aspd', v: 6 },
  axe: { stat: 'crit', v: 4 },
  spear: { stat: 'reach', v: 10 },
  hammer: { stat: 'dmg', v: 6 },
}

/** 장비의 기본 힘 (깊이와 강화로 커진다) */
export function baseOf(it: Item): Affix[] {
  const mul = (1 + 0.3 * (it.tier - 1)) * (1 + 0.1 * it.plus) * (1 + 0.15 * it.rarity)
  const out: Affix[] = [{ stat: BASE[it.slot], v: round1(BASE_PER[it.slot] * mul) }]
  if (it.slot === 'weapon') out.push(WEAPON_EXTRA[it.kind as WeaponKind])
  if (it.slot === 'armor') out.push(ARMOR_EXTRA[it.kind as ArmorKind])
  if (it.slot === 'charm' && it.kind === 'ring') out.push({ stat: 'crit', v: 3 })
  if (it.slot === 'charm' && it.kind === 'rune') out.push({ stat: 'faith', v: 8 })
  if (it.slot === 'charm' && it.kind === 'amulet') out.push({ stat: 'regen', v: 0.2 })
  return out
}

const round1 = (v: number) => Math.round(v * 10) / 10

/** 이름: 등급 말 + 재료 + 모양 */
const MAT: Record<Rarity, string[]> = {
  0: ['낡은', '무쇠', '나무'],
  1: ['푸른 강철', '서리', '단단한'],
  2: ['룬 새긴', '달빛', '용비늘'],
  3: ['신들의', '황금', '세계수'],
}
export function itemName(it: Item): string {
  const m = MAT[it.rarity][it.uid % MAT[it.rarity].length]!
  return `${m} ${KIND_NAME[it.kind]}${it.plus ? ` +${it.plus}` : ''}`
}

export function affixText(a: Affix): string {
  if (a.stat === 'relic') return `${RELICS[a.relic!].name} +${a.v}단계`
  const s = STAT[a.stat]
  const sign = a.v > 0 ? '+' : '−'
  // 작은 수(초당 회복)만 소수 한 자리, 나머지는 정수로 보인다
  const v = Math.abs(a.v)
  return `${s.name} ${sign}${v < 2 ? Math.round(v * 10) / 10 : Math.round(v)}${s.unit}`
}

/** 새 장비를 하나 만든다. luck이 클수록 등급이 오른다 (0 보통 상자, 1 수호자, 2 신단) */
export function rollItem(rand: () => number, uid: number, tier: number, luck: number, slot?: Slot, relicPool: RelicId[] = RELIC_IDS): Item {
  const s = slot ?? SLOTS[Math.floor(rand() * 3)]!
  const kinds = KINDS[s]
  const kind = kinds[Math.floor(rand() * kinds.length)]!
  const roll = rand() + luck * 0.18
  const rarity: Rarity = roll > 1.12 ? 3 : roll > 0.86 ? 2 : roll > 0.5 ? 1 : 0
  const aff: Affix[] = []
  const pool: StatId[] = ['dmg', 'aspd', 'hp', 'speed', 'crit', 'cd', 'regen', 'faith']
  for (let i = 0; i < rarity; i++) {
    if (rarity >= 2 && i === rarity - 1 && relicPool.length) {
      aff.push({ stat: 'relic', v: 1, relic: relicPool[Math.floor(rand() * relicPool.length)]! })
      continue
    }
    const left = pool.filter((p) => !aff.some((a) => a.stat === p))
    const st = left[Math.floor(rand() * left.length)]!
    aff.push({ stat: st, v: round1(STAT[st].per * (1 + 0.25 * (tier - 1)) * (0.8 + rand() * 0.5)) })
  }
  return { uid, slot: s, kind, rarity, tier: Math.max(1, tier), plus: 0, aff }
}

/** 강화 값: +n으로 올리는 데 드는 쇳조각 */
export const plusCost = (it: Item) => 3 + it.plus * 2 + it.rarity * 2
/** 녹이면 나오는 쇳조각 */
export const meltValue = (it: Item) => 2 + it.rarity * 3 + it.plus * 2

export interface GearStats {
  dmg: number
  aspd: number
  hp: number
  speed: number
  crit: number
  cd: number
  regen: number
  faith: number
  armor: number
  reach: number
  relic: Partial<Record<RelicId, number>>
}
export const noGear = (): GearStats => ({ dmg: 0, aspd: 0, hp: 0, speed: 0, crit: 0, cd: 0, regen: 0, faith: 0, armor: 0, reach: 0, relic: {} })

/** 찬 장비의 힘을 더한다 (퍼센트는 숫자 그대로) */
export function gearStats(items: (Item | undefined)[]): GearStats {
  const g = noGear()
  for (const it of items) {
    if (!it) continue
    for (const a of [...baseOf(it), ...it.aff]) {
      if (a.stat === 'relic') g.relic[a.relic!] = (g.relic[a.relic!] ?? 0) + a.v
      else g[a.stat] += a.v
    }
  }
  return g
}

/** 장비 점수 (보관함에서 견주기) */
export function itemScore(it: Item): number {
  let s = 0
  for (const a of [...baseOf(it), ...it.aff]) s += a.stat === 'relic' ? 12 : Math.abs(a.v / STAT[a.stat].per) * 8
  return Math.round(s)
}
