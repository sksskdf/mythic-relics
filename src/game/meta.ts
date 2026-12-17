import { RELICS, type RelicId } from '../data/relics'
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
}

export const freshMeta = (): Meta => ({ v: 1, faith: 0, total: 0, upg: {}, stars: 0, best: 0, runs: 0, depth: 1, shrine: 0, reach: 0, played: 0, firstPower: 0, sound: true, longest: 0 })

const KEY = 'mythic-relics:loop-v1'

export function loadMeta(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Meta {
  try {
    const raw = storage?.getItem(KEY)
    if (raw) {
      const m = JSON.parse(raw) as Partial<Meta>
      if (m && m.v === 1) return { ...freshMeta(), ...m, upg: { ...(m.upg ?? {}) } }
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
  return {
    dmg: 10 * (1 + 0.15 * upgradeLevel(m, 'str')) * starMul(m),
    aspd: 1 + 0.08 * upgradeLevel(m, 'agi'),
    hp: 100 + 25 * upgradeLevel(m, 'vit'),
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
