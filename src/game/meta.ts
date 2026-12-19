import { RELICS, type RelicId } from '../data/relics'
import type { AscId, ClassId } from '../data/classes'
import { BAG_MAX, CRAFT_COST, MAX_PLUS, gearStats, meltValue, plusCost, rollItem, type Item, type Slot } from '../data/gear'
import { STAR_MUL, UPGRADES, upgradeCost, type UpgradeDef, type UpgradeId } from '../data/world'

/** 목숨이 바뀌어도 남는 것: 신앙, 제단 강화, 별, 이긴 수호자, 닿은 성소. 브라우저에 저장한다. */
export interface Meta {
  v: 1
  faith: number
  total: number
  upg: Partial<Record<UpgradeId, number>>
  stars: number
  /** 수호자를 이긴 가장 깊은 곳 (0이면 아직 없음) */
  best: number
  runs: number
  /** 예전 판의 고른 깊이 (지금은 쓰지 않는다) */
  depth: number
  /** 마지막으로 닿은 성소 (지역 번호, 0은 마을): 쓰러지면 여기서 일어난다 */
  shrine: number
  /** 닿아 본 가장 먼 성소: 성소 사이를 건너갈 수 있다 */
  reach: number
  /** 세계를 다닌 시간 (초) */
  played: number
  /** 처음 원정의 전투력 (얼마나 강해졌는지 견주는 기준) */
  firstPower: number
  sound: boolean
  /** 한 목숨으로 가장 오래 버틴 시간 (초) */
  longest?: number
  /** 첫 쓰러짐 선물을 받았나: 처음 쓰러지면 강화 하나를 바로 살 만큼 신앙을 채워 준다 */
  gift?: boolean
  /** 발현해 본 클래스와 승천 (신들의 전당에 새겨진다) */
  found?: ClassId[]
  asc?: AscId[]
  /** 모신 수호신: 새 목숨이 그 클래스의 유물 둘을 1단계로 들고 시작한다 */
  patron?: ClassId
  /** 다음 목숨에 이어 가는 유물 (쓰러질 때 그 목숨에서 가장 키운 것) */
  carry?: RelicId
  /** 가진 장비와 찬 장비(칸마다 uid) */
  bag?: Item[]
  eq?: Partial<Record<Slot, number>>
  /** 쇳조각 (대장간 재료) */
  ore?: number
  /** 다음 장비 번호 */
  uid?: number
}

export const freshMeta = (): Meta => ({ v: 1, faith: 0, total: 0, upg: {}, stars: 0, best: 0, runs: 0, depth: 1, shrine: 0, reach: 0, played: 0, firstPower: 0, sound: true, longest: 0, found: [], asc: [], bag: [], eq: {}, ore: 0, uid: 1 })

const KEY = 'mythic-relics:loop-v1'

export function loadMeta(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Meta {
  try {
    const raw = storage?.getItem(KEY)
    if (raw) {
      const m = JSON.parse(raw) as Partial<Meta>
      if (m && m.v === 1) return { ...freshMeta(), ...m, upg: { ...(m.upg ?? {}) }, found: [...(m.found ?? [])], asc: [...(m.asc ?? [])], bag: [...(m.bag ?? [])], eq: { ...(m.eq ?? {}) } }
    }
  } catch {
    // 저장이 깨졌으면 처음부터
  }
  return freshMeta()
}

export function saveMeta(m: Meta, storage: Pick<Storage, 'setItem'> | null = safeStorage()) {
  try {
    storage?.setItem(KEY, JSON.stringify(m))
  } catch {
    // 저장할 수 없는 곳(사생활 보호 창 등)이면 이번 판만 기억한다
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const upgradeLevel = (m: Meta, id: UpgradeId) => m.upg[id] ?? 0
export const starMul = (m: Meta) => Math.pow(STAR_MUL, m.stars)
export const relicUnlocked = (m: Meta, id: RelicId) => RELICS[id].unlock <= m.best

export function costOf(m: Meta, u: UpgradeDef) {
  return upgradeCost(u, upgradeLevel(m, u.id))
}

/** 제단에 바친다. 살 수 있으면 true */
export function buyUpgrade(m: Meta, id: UpgradeId): boolean {
  const u = UPGRADES.find((x) => x.id === id)
  if (!u) return false
  const level = upgradeLevel(m, id)
  if (level >= u.max) return false
  const cost = upgradeCost(u, level)
  if (m.faith < cost) return false
  m.faith -= cost
  m.upg[id] = level + 1
  return true
}

/** 목숨을 시작할 때의 주인공 기본 수치 (유물 전) */
export function baseStats(m: Meta) {
  const g = gearOf(m)
  return {
    dmg: 10 * (1 + 0.15 * upgradeLevel(m, 'str')) * starMul(m) * (1 + g.dmg / 100),
    aspd: (1 + 0.08 * upgradeLevel(m, 'agi')) * (1 + g.aspd / 100),
    hp: (100 + 25 * upgradeLevel(m, 'vit')) * (1 + g.hp / 100),
  }
}

/** 한 숫자로 본 전투력: 초당 피해 × 버티는 힘의 제곱근. 제단에서 "처음보다 몇 배"를 보인다 */
export function powerOf(m: Meta) {
  const b = baseStats(m)
  return Math.round(b.dmg * b.aspd * Math.sqrt(b.hp / 100) * 10)
}

/** 제단에 바친 횟수 (강화 레벨의 합) */
export function offerings(m: Meta) {
  let n = 0
  for (const v of Object.values(m.upg)) n += v ?? 0
  return n
}

/** 바친 횟수에 따라 주인공 겉모습이 바뀐다: 되풀이할수록 강해진 것이 몸에 보이게 */
export const LOOK_TIERS = [
  { n: 3, name: '붉은 깃털 장식' },
  { n: 10, name: '붉은 망토' },
  { n: 25, name: '금빛 깃털과 금테 망토' },
  { n: 50, name: '금빛 투구 뿔' },
] as const

/** 지금 겉모습 단계 (0 = 처음 모습) */
export const lookTier = (m: Meta) => LOOK_TIERS.filter((t) => offerings(m) >= t.n).length

/** 레벨에 따라 칼이 바뀐다: 0 쇠칼, 1 푸른 칼(레벨 4), 2 금빛 칼(레벨 8) */
export const swordTier = (level: number) => (level >= 8 ? 2 : level >= 4 ? 1 : 0)

// ===== 장비 =====
/** 찬 장비 (칸마다) */
export function equipped(m: Meta): Partial<Record<Slot, Item>> {
  const out: Partial<Record<Slot, Item>> = {}
  for (const [slot, uid] of Object.entries(m.eq ?? {}) as [Slot, number][]) {
    const it = (m.bag ?? []).find((x) => x.uid === uid)
    if (it) out[slot] = it
  }
  return out
}
export const gearOf = (m: Meta) => gearStats(Object.values(equipped(m)))

/** 장비를 가방에 넣는다. 그 칸이 비었으면 바로 찬다. 가방이 차면 가장 약한 보통 장비를 녹인다 */
export function addItem(m: Meta, it: Item): { equipped: boolean; melted?: Item } {
  m.bag ??= []
  m.eq ??= {}
  let melted: Item | undefined
  if (m.bag.length >= BAG_MAX) {
    const worn = new Set(Object.values(m.eq))
    const loose = m.bag.filter((x) => !worn.has(x.uid)).sort((a, b) => a.rarity - b.rarity || a.tier - b.tier)
    melted = loose[0]
    if (melted) meltItem(m, melted.uid)
  }
  m.bag.push(it)
  const empty = m.eq[it.slot] === undefined || !m.bag.some((x) => x.uid === m.eq![it.slot])
  if (empty) m.eq[it.slot] = it.uid
  return { equipped: empty, melted }
}
export function newItem(m: Meta, rand: () => number, tier: number, luck: number, slot?: Slot, pool?: RelicId[]) {
  m.uid = (m.uid ?? 1) + 1
  return rollItem(rand, m.uid, tier, luck, slot, pool)
}
export function equip(m: Meta, uid: number) {
  const it = (m.bag ?? []).find((x) => x.uid === uid)
  if (!it) return false
  m.eq ??= {}
  m.eq[it.slot] = uid
  return true
}
export function meltItem(m: Meta, uid: number) {
  const it = (m.bag ?? []).find((x) => x.uid === uid)
  if (!it) return 0
  if (m.eq && m.eq[it.slot] === uid) delete m.eq[it.slot]
  m.bag = (m.bag ?? []).filter((x) => x.uid !== uid)
  const v = meltValue(it)
  m.ore = (m.ore ?? 0) + v
  return v
}
export function plusItem(m: Meta, uid: number) {
  const it = (m.bag ?? []).find((x) => x.uid === uid)
  if (!it || it.plus >= MAX_PLUS) return false
  const c = plusCost(it)
  if ((m.ore ?? 0) < c) return false
  m.ore = (m.ore ?? 0) - c
  it.plus++
  return true
}
export function craftItem(m: Meta, slot: Slot, rand: () => number = Math.random): Item | null {
  if ((m.ore ?? 0) < CRAFT_COST) return null
  m.ore = (m.ore ?? 0) - CRAFT_COST
  const pool = (Object.keys(RELICS) as RelicId[]).filter((id) => relicUnlocked(m, id))
  const it = newItem(m, rand, Math.max(1, m.best), 0.6, slot, pool)
  addItem(m, it)
  return it
}
