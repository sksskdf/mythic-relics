import { FUSE_EMBER, type ThorRelicId } from '../data/classes'
import { MAX_RELIC_LEVEL, MAX_RELICS, SYNERGIES, type RelicId } from '../data/relics'
import type { FoeKind } from '../data/world'
import { botMove, botPick, botStay } from '../dev/bot'
import { clear, way } from '../game/bear'
import type { RiseSpot } from '../game/fist-cue'
import { Growth, type GrowSave } from '../game/growth'
import { regionX0, routeIndex } from '../game/map'
import { freshMeta, type Meta } from '../game/meta'
import { Run, type Foe, type PickOption, type RunEvent } from '../game/run'
import { Rush } from '../game/rush'
import type { ShardId } from '../game/shards'
import { ENOUGH, Guide, LAIR_EAST, LAIR_STOP, TRY } from './guide'
import { openBear } from './intro/begin'
import { Found } from './intro/found'
import { MIMICS } from './intro/mimics'

/**
 * 밤숲 데모의 한 판: 게임을 하다가 여섯째 지역에 온 그 대목에서 시작한다. 규칙(Run)은 고치지 않고 바깥에서만 손댄다.
 * 그림을 모른다: 화면(night.ts)과 시험이 같은 것을 돌린다.
 */

export const REGION = 6
const LEVEL = 24
/** 첫 무리를 이기면 책에 새겨지는 유물과 단계. 인트로 없이 시작하면 처음부터 지녔다 */
export const HELD: readonly (readonly [RelicId, number])[] = [
  ['mjolnir', 5],
  ['aegis', 5],
  ['idun', 5],
]
/** 성장의 판에서 주인공이 받는 피해에 곱하는 값. 옛 흐름은 첫 무리를 이기면 아이기스 5단계(HELD)가 새겨져 받는 피해가 60% 준다. 성장의 아이기스는 고리만 내므로, 이것이 없으면 같은 몬스터의 한 대가 2.5배 아프다 */
export const TAKEN = 0.4
/** 유물이 하나씩 책에 새겨지는 사이 (초) */
export const CARVE = 0.35
/** 데모에서 그릴 유물. 고르기 창에는 이것만 나온다 */
export const DEMO_RELICS: readonly RelicId[] = ['mjolnir', 'megingjord', 'aegis', 'idun', 'artemis', 'sleipnir', 'hermes']

/** 여기까지 걸어온 사람의 저장. 브라우저에 쓰지 않고 이 판 동안만 있다 */
export const nightMeta = (): Meta => ({
  ...freshMeta(),
  stars: 5,
  best: REGION - 1,
  shrine: REGION,
  reach: REGION,
  gift: true,
  carry: 'mjolnir',
  // 체력만 다른 강화보다 넉넉하다: 봇은 11에서도 쓰러지지 않았지만, 화살표만 보고 곧게 걷는 사람은 첫 유물 앞에서 절반 넘게 쓰러졌다
  upg: { vit: 22, str: 10, agi: 10, fth: 9, reroll: 3 },
  bag: [
    { uid: 2, slot: 'weapon', kind: 'sword', rarity: 0, tier: 1, plus: 0, aff: [] },
    { uid: 3, slot: 'armor', kind: 'chain', rarity: 0, tier: 1, plus: 0, aff: [] },
    { uid: 5, slot: 'charm', kind: 'amulet', rarity: 2, tier: 3, plus: 0, aff: [{ stat: 'crit', v: 6 }, { stat: 'relic', v: 1, relic: 'mjolnir' }] },
  ],
  eq: { weapon: 2, armor: 3, charm: 5 },
  uid: 6,
})

/** 새로 얻으면 완성되는 짝 효과 */
const pairOf = (run: Run, id: RelicId) => SYNERGIES.find((s) => !run.syn[s.key] && ((s.a === id && run.relics[s.b]) || (s.b === id && run.relics[s.a]))) ?? null
/** 유물을 새로 얻거나 한 단계 올리는 칸 */
const offer = (run: Run, id: RelicId): PickOption => {
  const had = run.relics[id] ?? 0
  return { id, level: had + 1, up: 1, synergy: had ? null : pairOf(run, id) }
}
/** 아직 없고 이 창에도 없는 데모의 유물. 칸이 다 찼으면 새로 얻을 수 없다 */
const unseen = (run: Run, list: PickOption[]) => (run.slotted().length < MAX_RELICS ? DEMO_RELICS.filter((id) => !run.relics[id] && !list.some((o) => o.id === id)) : [])
/** 이 창에 없는, 더 올릴 수 있는 가진 유물 */
const unraised = (run: Run, list: PickOption[]) => run.slotted().filter((id) => run.relics[id]! < MAX_RELIC_LEVEL && !list.some((o) => o.id === id || o.relic === id))

/**
 * 고르기 창을 데모에 맞춘다. 토르가 될 메긴교르드는 고를 때까지 창마다 맨 앞에 서고, 고르면 바로 합쳐지는 단계로 나온다.
 * 데모에 없는 유물과 장비의 칸은 아직 없는 데모의 유물로, 그것도 없으면 샘물로 바꾼다.
 */
export function sift(list: PickOption[], run: Run, rand: () => number): PickOption[] {
  if (list.some((o) => o.id === 'thor')) return list
  const out = [...list]
  const known = (o: PickOption) => o.id === 'heal' || o.id === 'later' || o.id === 'temper' || (DEMO_RELICS as readonly string[]).includes(o.id)
  if (!run.relics.megingjord) {
    const at = out.findIndex((o) => o.id === 'megingjord')
    out.splice(Math.max(0, at < 0 ? out.findIndex((o) => !known(o)) : at), 1)
    out.unshift({ id: 'megingjord', level: FUSE_EMBER, up: FUSE_EMBER, synergy: pairOf(run, 'megingjord'), res: true })
  }
  out.forEach((o, i) => {
    if (known(o)) return
    const free = unseen(run, out)
    const id = free[Math.floor(rand() * free.length)]
    out[i] = id ? offer(run, id) : { id: 'heal', level: 0, synergy: null }
  })
  return out
}

/** 지역의 서쪽 끝에서 이만큼 안쪽까지만 걷는다: 앞 지역은 그려 두지 않았다 */
const WEST_STOP = 30

/** 토르가 된 뒤 이만큼 쓰러뜨리면 토르의 유물을 삼킨 정예가 온다. 지금 게임에 적힌 값(120)이면 터 앞에 다 가도 오지 않는다 */
const BEARER_KILLS = 40
/** 쓰러진 몸이 누운 뒤에 창을 띄운다: 규칙이 다시 일으키기까지 남은 시간 (초) */
const FALLEN = 1.6
/**
 * 현자의 체력과 피해에 곱하는 값, 다시 싸울 때마다 피해에 더 곱하는 값. 규칙 그대로면 토르의 유물까지 고른 주인공이 10초쯤에 이기고, 비키지 않는 사람은 셋에 둘이 쓰러진다.
 * 체력이 차는 유물 없이 온 사람은 다시 해도 유물이 그대로라, mercy 가 없으면 여섯 번을 해도 절반 가까이가 못 이긴다. 성장(#304)의 판은 이것이 아니라 아래의 LORD_GROW 를 맞춘다
 */
export const LORD = { life: 5, hurt: 0.17, mercy: 0.6 }
/** 성장의 판(Start.grow)에서 LORD 대신 곱하는 값. 유물이 주먹에서만 터지고 체력이 저절로 차지 않는 몸이라 따로 맞춘다: 재는 것은 scripts/grow-fight.mjs 다. 아직 맞추지 않아 LORD 와 같은 수다 */
export const LORD_GROW = { life: 5, hurt: 0.17, mercy: 0.6 }
/** 이긴 뒤 끝을 알리기까지 (초). 그 앞에 세상이 멈춰 있는 동안(sage.ts 의 FALL.fly)과 더하면 현자가 다 누운 뒤다 */
export const LAID = 0.8
/** 이긴 뒤 내보내지 않는 사건: 데모에 없는 이야기와, 성장의 판에서는 현자가 떨구는 것까지 */
const MUTE: readonly RunEvent['type'][] = ['unlock', 'relicFound']
const SPOILS: readonly RunEvent['type'][] = ['ember', 'gear', 'ore', 'gate']
/** 신단이나 유적이 화면 밖으로 나간 지 이만큼 지나면, 그 싸움을 남기고 떠난 것으로 친다 (초) */
const LEAVE = 8
/** 다시 고를 때 빛기둥이 서 있는 시간. 규칙이 유물을 주웠을 때와 같다 (초) */
const PILLAR = 1.1

/**
 * 토르의 유물을 고른 뒤 터가 열릴 때까지 적이 곁으로 모여든다. 터 앞은 적이 드물어서, 거기서 고르면 벼락을 부를 거리가 없었다.
 * every 초마다 하나씩, 곁(near 안)에 most 마리가 될 때까지 부른다. 화면 바로 밖(edge)에서 나서서, far 보다 멀면 유물을 삼킨 정예의 무리처럼 뛰어온다(speed 만큼 더)
 */
const HORDE = { every: 0.3, near: 150, most: 9, edge: 24, far: 130, speed: 60 }
/** 부르는 적. 쇠장갑은 내달리거나 쏘는 적이 있어야 받을 것이 있다 */
const COMERS: Record<ThorRelicId, readonly FoeKind[]> = {
  gloves: ['runner', 'shooter', 'runner', 'grunt'],
  chariot: ['grunt', 'runner', 'grunt', 'grunt'],
  hook: ['grunt', 'runner', 'grunt', 'grunt'],
}

/** 책을 끼면 화면 오른쪽 밖에서 달려오는 첫 무리. need 만큼 쓰러지면 유물이 새겨진다. gap 은 앞뒤로 늘어선 사이. 맨주먹으로 싸우므로 체력에 life 를 곱한다 */
export const FIRST: { kinds: readonly FoeKind[]; need: number; gap: number; life: number } = {
  kinds: ['runner', 'grunt', 'grunt', 'runner', 'grunt', 'shooter', 'grunt', 'runner', 'grunt'],
  need: 6,
  gap: 13,
  life: 1,
}

/** 끝 화면에 적는 셈: 걸린 시간(초), 쓰러뜨린 적, 걸음으로 부른 벼락 */
interface Tally {
  t: number
  kills: number
  calls: number
}
const NONE: Tally = { t: 0, kills: 0, calls: 0 }

export interface Start {
  /** 토르가 된 채로 시작한다. 유물의 이름이면 그것까지 고른 채로 (점검: ?thor · ?thor=hook · ?heavy) */
  thor?: boolean | ThorRelicId
  /** 유물도 책도 없이 곰 앞에서 시작한다. 책을 끼고 첫 무리와 싸우면 유물이 새겨진다 */
  bear?: boolean
  /** 터가 열리지도, 끝나지도 않는다 (?heavy) */
  endless?: boolean
  /** 책에 이 차례로 조각을 꽂은 채 성소에서 시작한다. 옛 유물은 하나도 없다. thor · bear 와 함께 쓰지 않는다 */
  book?: readonly ShardId[]
  /** 성장(#304)의 판: 떼를 쓰러뜨리고 솟은 조각을 책에 꽂아 신이 되면 터가 열린다. 옛 유물 · 정예 · 신단은 없다. thor · book 과 함께 쓰지 않는다 */
  grow?: boolean
}

export class Night {
  readonly run: Run
  readonly lair: { x: number; y: number }
  readonly guide = new Guide(REGION)
  /** 지금 고를 거리. 고를 때까지 세상이 멈춘다 */
  asking: PickOption[] | null = null
  /** 끝: 현자를 이겼거나(thor), 유물을 다 고르고도 토르가 되지 못한 채 숲의 끝에 닿았거나(mortal), 토르의 유물 앞까지 와 본 뒤에(fallen), 또는 터가 열린 뒤에(beaten) 쓰러졌다. 다시 할 때까지 세상이 멈춘다 */
  over: 'thor' | 'mortal' | 'fallen' | 'beaten' | null = null
  /** 화면에 보이는 넓이의 반 (규칙의 길이). 그리는 쪽이 맞춘다 */
  half = { x: 240, y: 235 }
  /** 현자의 모델이 왔나. 오기 전에는 터가 열리지 않는다. 그리는 쪽이 맞추고, 화면 없이 도는 것은 온 것으로 친다 */
  ready = true
  /** 현자: 남은 체력의 몫, 다시 싸운 횟수, 이번 목숨에 만났나 */
  private readonly lord = { share: 1, tries: 0, met: false }
  /** 이긴 뒤 끝을 알리기까지 남은 시간 (초). 이기기 전에는 null */
  private won: number | null = null
  /** 벼락거리로 부른 적들과, 부른 수, 다음에 부를 때까지 남은 시간 */
  private horde: Foe[] = []
  private sent = 0
  private due = 0
  /** 싸움이 남은 신단이나 유적이 화면 밖으로 나간 지 얼마나 됐나 (초) */
  private apart = 0
  /** 골라 본 토르의 유물. 다시 해도 남는다 */
  readonly tried = new Set<ThorRelicId>()
  /** 토르의 유물을 삼킨 정예를 만나 봤나, 또는 그 유물을 다시 골랐나: 그 뒤로는 쓰러져도 그 유물부터 다시 할 수 있다 */
  private reached = false
  /** 일어나면 토르의 유물을 다시 고르나(relic), 터 앞에서 바로 다시 싸우나(lair). 둘 다 아니면 null */
  private from: 'relic' | 'lair' | null = null
  /** 터 앞에서 일어날 때 돌려줄 토르의 유물 */
  private power: ThorRelicId | null = null
  /** 하던 판을 이어 온 앞 목숨들의 셈과, 다음에 일어나면 그것이 될 셈. 「다시 싸우기」가 잇고, 성장의 판은 저절로 일어나도 잇는다 */
  private past = NONE
  private next = NONE
  /** 화면에 적는 숫자: 레벨에서 빼는 값과, 체력과 피해에 곱하는 값. 인트로로 시작하면 규칙의 힘은 그대로 두고 레벨 1, 체력 120에서 시작하는 것으로 보인다 */
  readonly told = { level: 0, life: 1 }
  /** 곰이 떨어뜨린 책. 인트로로 시작한 판에만 있다 */
  readonly found?: Found
  /** 성장의 한 판. 그 판에만 있다 */
  readonly growth?: Growth
  /** 쓰러졌거나 다시 싸우기 직전의 성장. 처음부터 다시 하면 비운다 */
  private grown: GrowSave | null = null
  /** 책을 낀 뒤 달려온 무리와, 그 가운데 쓰러뜨린 수 */
  private pack: Foe[] = []
  private readonly rush = new Rush()
  private felled = 0
  /** 유물이 새겨지기 시작한 뒤로 흐른 시간 (초). 새기는 중이 아니면 null */
  private carving: number | null = null
  /** 막 깨어난 무리를 가려내려고 적어 둔, 깨우기 전부터 있던 적 */
  private before: Set<Foe> | null = null
  /** 쓰러졌거나 다시 고르기 직전까지 모은 것 */
  private kept: ReturnType<Night['keep']> | null = null
  private readonly bearGo = MIMICS.봇(1)
  /** 책을 들었거나 자라는 판의 봇: 떼와 붙어 싸우느라 길에서 못 나가는 것을 막힌 것으로 치지 않는다 */
  private readonly stay = botStay()
  /** 봇이 두고 온 유물을 가지러 돌아가는 중인가 */
  private back = false

  constructor(
    private readonly rand: () => number = Math.random,
    private readonly start: Start = {},
  ) {
    this.run = new Run(this.meta(), rand, undefined, { thor: { kills: BEARER_KILLS }, sure: true, blows: true, ...(start.bear ? { prelude: true } : {}), ...(start.book ? { shards: {}, plain: true } : {}), ...(start.grow ? { shards: {}, plain: true, sent: true, fists: { level: LEVEL }, taken: TAKEN } : {}) })
    this.lair = this.run.map.lairs[REGION - 1]!
    this.run.blows!.barred = (x, y) => this.outside(x, y)
    if (start.bear) this.found = new Found((x, y) => this.outside(x, y))
    if (start.grow) this.growth = new Growth(this.run, rand)
    this.arm()
    if (start.bear) Object.assign(this.told, { level: LEVEL - 1, life: 120 / this.run.hero.max })
  }
  private meta() {
    const meta = nightMeta()
    if (this.start.bear || this.start.book || this.start.grow) delete meta.carry
    return meta
  }

  /** 새 목숨의 주인공을 시작 상태로 채운다 */
  private arm() {
    const r = this.run
    const { from, start } = this
    this.from = null
    this.past = this.next
    this.next = NONE
    this.due = 0
    this.horde = []
    this.pack = []
    this.felled = 0
    this.carving = this.before = this.won = null
    Object.assign(this.lord, { share: 1, met: false })
    this.guide.open = from === 'lair'
    if (r.prelude) {
      this.kept = null
      this.reached = false
      this.found!.reset()
      this.growth?.load(null)
      return openBear(r, REGION, LEVEL)
    }
    r.pickQueue.length = 0
    r.level = LEVEL
    // 레벨이 오를 때 규칙이 매기는 값과 같다 (run.ts 의 levelUp)
    r.need = Math.round(6 + LEVEL * 3.2)
    if (start.bear || from) {
      // 책을 멘 채, 그때까지 모은 것만 지니고 일어난다: 유물 셋을 채워 주면 쓰러지는 것이 가장 빠른 길이 된다. 어떻게 시작한 판이든 이어서 하는 길은 모은 것을 돌려준다
      Object.assign(r, this.kept)
      if (r.first && this.carved) this.rouse()
    } else if (start.book) r.fist!.book = start.book
    else if (!start.grow) {
      for (const [id, level] of HELD) this.give(id, level)
      r.embers = 1
      if (start.thor) {
        r.choose({ id: 'megingjord', level: FUSE_EMBER, up: FUSE_EMBER, synergy: null })
        r.choose({ id: 'fuse', cls: 'thor', level: 0, synergy: null })
        if (start.thor !== true) this.wield(start.thor)
      }
    }
    const redo = from === 'relic' && r.thor!.again()
    if (from === 'lair') {
      if (!start.grow) this.wield(this.power!)
      // 둘레의 무리는 이미 만났다: 일어서는 자리에서 다시 깨어나지 않는다
      r.wake(false, r.map.packs.filter((p) => p.region === REGION))
      const [x, y] = r.map.route.filter(([x, y]) => x < this.lair.x && Math.hypot(x - this.lair.x, y - this.lair.y) >= LAIR_STOP).at(-1)!
      Object.assign(r.hero, { x, y })
    }
    r.pickQueue.length = 0
    r.refreshBase()
    r.hero.hp = r.hero.max
    r.events.length = 0
    this.growth?.load(this.grown)
    if (!redo) return
    // 유물을 삼킨 정예를 다시 기다려 쓰러뜨리지 않는다: 그 유물을 방금 주운 때로 간다. 규칙이 빛기둥을 세우고 창을 연다
    r.thor!.picking = this.reached = true
    r.reveal = PILLAR
    r.events.push({ type: 'relicFound', from: 'elite', x: r.hero.x, y: r.hero.y })
  }

  /** 토르의 유물을 고른 채로 둔다 */
  private wield(thor: ThorRelicId) {
    this.run.choose({ id: 'thor', thor, level: 0, synergy: null })
  }
  /** 유물 하나를 그 단계까지 올린다 */
  private give(id: RelicId, level: number) {
    const up = level - (this.run.relics[id] ?? 0)
    if (up > 0) this.run.choose({ id, level, up, synergy: null })
  }
  /** 시작할 때의 유물을 다 지녔나 */
  private get carved() {
    return HELD.every(([id]) => this.run.relics[id])
  }
  /** 지금까지 모은 것. 토르의 유물은 넣지 않는다: 그것을 삼킨 정예를 만난 뒤에는 쓰러지면 끝 화면이 묻는다 */
  private keep() {
    const { relics, fused, vow, embers, sets, syn, level, xp, need, classes, lifeKills } = this.run
    // 새 목숨의 처치는 0부터 센다: 클래스가 처치를 센 자리도 그만큼 옮긴다
    return structuredClone({ relics, fused, vow, embers, sets, syn, level, xp, need, classes: classes.map((c) => ({ ...c, k0: c.k0 - lifeKills })) })
  }

  /** 이번 목숨에 걸음으로 부른 벼락의 수 */
  get calls() {
    return this.guide.calls
  }
  /** 끝 화면에 적는 셈. 하던 판을 이어 일어났으면 앞 목숨들의 것도 더한다 (past) */
  get tally(): Tally {
    const { past, run, calls } = this
    return { t: past.t + run.lifeT, kills: past.kills + run.lifeKills, calls: past.calls + calls }
  }
  /** 규칙이 멈춰 있나: 유물을 주워 빛기둥이 선 동안, 고르는 동안, 끝난 뒤, 책에 유물이 새겨지는 동안 */
  get still() {
    return !!this.asking || !!this.over || this.run.reveal > 0 || this.carves
  }
  /** 지금 나야 하는 곡: 현자가 깨어 있는 동안에는 싸움 곡이고, 이기면 그친다 */
  get song(): 'run' | 'boss' | null {
    return this.won !== null ? null : this.run.boss ? 'boss' : 'run'
  }
  /** 첫 무리를 이겨 책에 유물이 새겨지는 중인가 */
  get carves() {
    return this.carving !== null
  }

  /** 주인공이 넘으면 안 되는 자리인가 */
  private outside(x: number, y: number) {
    const { lair } = this
    return x < regionX0(REGION) + WEST_STOP || (this.guide.open ? x > lair.x + LAIR_EAST : Math.hypot(x - lair.x, y - lair.y) < LAIR_STOP)
  }

  /** 한 걸음. 그동안 일어난 일을 돌려준다. 고를 것이 있거나 끝났으면 아무 일도 일어나지 않는다 */
  step(dt: number, move: { x: number; y: number }): RunEvent[] {
    const r = this.run
    if (this.asking || this.over) return []
    if (this.carving !== null) return this.carve(dt)
    const { x, y } = r.hero
    r.move = this.found?.holds ? { x: 0, y: 0 } : move
    // 현자는 화면 안에서, 되도록 먼 데서 깨어난다: 규칙에 적힌 자리는 휴대폰에서는 화면 밖이다
    r.bossSpot = { rx: Math.max(60, Math.min(150, this.half.x - 55)), ry: Math.max(40, Math.min(110, this.half.y - 40)) }
    const were = r.foes
    r.step(dt)
    if (this.start.book || this.start.grow) this.clear()
    this.found?.step(r, dt)
    // 합치는 창은 띄우지 않고 바로 고른다. 이 걸음 안에서 골라야 같은 때 열린 묶음 효과와 「토르」가 함께 나가 차례로 뜬다: 한 걸음 어긋나면 뒤의 말이 앞의 말을 덮는다
    const fuse = r.picking?.find((o) => o.id === 'fuse')
    if (fuse) r.choose(fuse)
    this.hold(x, y)
    if (this.growth) {
      if (!r.prelude) this.growth.step(dt, this.half)
    }
    // 유물을 주워 규칙이 멈춘 동안에는 이것들도 멈춘다
    else if (r.reveal <= 0 && !r.picking) {
      this.leave(dt)
      this.gather(dt)
      if (this.start.bear && !r.prelude && r.down <= 0) this.meet(dt)
    }
    const events = r.events.splice(0)
    for (const e of events) {
      if (e.type === 'down') {
        this.kept = this.keep()
        this.grown = this.growth?.save() ?? null
        // 성장의 판은 저절로 일어나도 책이 이어지는 한 판이다. 지금은 next 에만 적는다: past 에 더하면 진 끝 화면이 이 목숨을 두 번 센다
        if (this.growth) this.next = this.tally
        this.forget()
      } else if (e.type === 'revive') {
        this.arm()
        // 규칙은 성소에서 일으킨다. 터 앞으로 옮겨 세웠으면 일어서는 빛도 그 발밑에 난다
        if (this.guide.open) Object.assign(e, { x: r.hero.x, y: r.hero.y })
      }
      // 토르가 되자마자 첫 천둥이 둘레를 친다
      else if (e.type === 'fuse') r.cds.c_thor = 0
      else if (e.type === 'bearer' && e.state === 'come') this.reached = true
      // 다음 물결은 떠난 뒤에도 솟는다: 따라올 틈을 준다
      else if (e.type === 'trial' && e.state === 'wave') this.apart = 0
      else if (e.type === 'boss') this.meetLord()
      else if (e.type === 'victory') {
        // 이 걸음도 ending() 이 한 번 뺀다
        this.won = LAID + dt
        // 규칙은 터 둘레의 적을 말없이 거둔다: 쓰러졌다고 알려야 한 장에 사라지지 않고 흩어진다
        const told = new Set(events.map((k) => k.type === 'kill' && k.id))
        for (const { x, y, kind, id, region, hp } of were) if (hp <= 0 && !told.has(id)) events.push({ type: 'kill', x, y, kind, id, region })
      }
    }
    if (r.boss) this.lord.share = r.boss.hp / r.boss.max
    this.guide.update(r, events)
    // 길잡이가 이 걸음을 본 다음에 한 번 정한다: 그 앞에서는 고른 때를 몰라, 고르자마자 열린다
    this.guide.open ||= this.opens
    if (this.won !== null) this.sweep()
    if (r.picking) this.asking = sift(r.picking, r, this.rand)
    else this.over = this.ending(dt)
    // 별과 새 유물은 데모에 없는 이야기다. 그 소리와 방금 주운 유물의 빛이 이긴 소리 위에 겹치지 않게 뺀다
    // 성장의 판에서는 현자가 떨구는 것도 줍지 않는다: 그 소리도 뺀다. 책을 꽂고 시작한 판에는 옛 유물이 아예 없다
    const past = this.won === null ? [] : this.growth ? [...MUTE, ...SPOILS] : MUTE
    return events.filter((e) => !past.includes(e.type) && !(this.start.book && e.type === 'relicFound'))
  }

  /** 현자의 모델이 왔고, 성장의 판이면 끝의 떼까지 지났나. 옛 판이면 토르의 유물로 벼락을 TRY 번 불러 보았거나 고른 지 ENOUGH 가 지났나 */
  private get opens() {
    const { run, guide, growth } = this
    if (!this.ready || this.start.endless || run.down > 0) return false
    return growth ? growth.stage === 'sage' : !!run.thor?.relic && (guide.calls >= TRY || run.lifeT > guide.chose + ENOUGH)
  }
  /** 현자가 깨어났다: 데모의 체력과 피해로 맞춘다. 규칙은 달아난 동안 체력을 다시 채우지만, 데모에서는 깎아 둔 그대로 이어진다: 달아나 숨을 돌리는 사람일수록 이길 수 없었다 */
  private meetLord() {
    const { run, lord } = this
    const b = run.boss
    lord.met = true
    // 깨어난 걸음에 바로 쓰러졌다
    if (!b) return
    const { life, hurt, mercy } = this.start.grow ? LORD_GROW : LORD
    b.max *= life
    b.hp = b.max * lord.share
    b.dmg *= hurt * mercy ** lord.tries
  }
  /** 이긴 뒤 걸음마다, 떨어진 유물과 구슬 · 고를 것 · 날아다니는 불을 걷는다: 데모가 끝나는 자리라 고를 때가 없고, 땅 구르기가 미뤄 둔 불은 1초 뒤에도 새로 나온다 */
  private sweep() {
    const r = this.run
    r.bullets = []
    this.clear()
  }
  /** 떨어진 유물과 구슬, 고를 것을 걷는다. 책으로 시작한 판에서는 정예가 떨군 옛 유물을 줍지 않게 걸음마다 부른다 */
  private clear() {
    const r = this.run
    r.gems = []
    r.pickQueue.length = r.reveal = 0
    r.picking = null
  }

  pick(o: PickOption) {
    // 화면이 멎은 사이에 두 번 누르면 두 누름이 한꺼번에 들어온다: 나중 것은 버린다
    if (!this.asking) return
    this.asking = null
    if (o.thor) this.tried.add(o.thor)
    this.run.choose(o)
    // 창이 뜬 동안 얼어 있던 벼르기는 그만둔다: 고르고 나자마자 그것에 맞지 않는다. 날아오던 탄과 내달리던 것은 이어진다
    this.run.blows?.clear()
  }
  /** 지금 창에 없지만 나올 수 있는 유물 */
  private get others(): RelicId[] {
    return this.asking ? [...unseen(this.run, this.asking), ...unraised(this.run, this.asking)] : []
  }
  /** 다시 뽑으면 달라지나. 새로 나올 것이 없으면 같은 셋이 자리만 바꾸고 횟수가 준다 */
  get rerollable() {
    return this.run.rerolls > 0 && this.others.length > 0
  }
  /** 고를 거리를 새로 뽑는다. 달라질 것이 없으면 횟수를 쓰지 않고 false */
  reroll() {
    const r = this.run
    const { others } = this
    if (!others.length || !r.reroll()) return false
    const out = sift(r.picking!, r, this.rand)
    // 같은 셋이 또 뽑히기도 한다: 방금 없던 것이 하나는 들어온다
    if (!out.some((o) => (others as string[]).includes(o.id))) out[out.length - 1] = offer(r, others[Math.floor(this.rand() * others.length)]!)
    this.asking = out
    return true
  }
  /**
   * 처음부터 다시 하거나, 토르의 유물부터 다시 고르거나(relic), 터 앞에서 다시 싸운다(lair): 규칙이 쓰러진 주인공을 일으키는 길을 빌린다.
   * 다음 걸음에 성소에서 (인트로로 시작했으면 처음부터는 곰 앞에서, lair 는 터 앞에서) 일어나고, 다시 고를 때는 곧바로 그 창이 뜬다
   */
  restart(from: Night['from'] = null) {
    const r = this.run
    const { lord } = this
    this.from = from
    // 일어나는 걸음에는 규칙이 벌써 0부터 세고 있다: 누를 때 적어 둔다
    this.next = from === 'lair' ? this.tally : NONE
    // 터가 열리기만 하고 현자를 만나지 못한 채 쓰러졌으면 아직 싸운 것이 아니다
    if (from !== 'lair') lord.tries = 0
    else if (lord.met) lord.tries++
    lord.met = false
    this.power = r.thor!.relic
    // 쓰러졌으면 그때 이미 적어 두었다
    if (from) {
      if (r.down <= 0) {
        this.kept = this.keep()
        this.grown = this.growth?.save() ?? null
      }
    } else {
      this.grown = null
      if (this.start.bear) Object.assign(r, { prelude: true, first: false })
    }
    this.asking = this.over = r.picking = null
    r.pickQueue.length = r.reveal = 0
    // 일어서는 걸음에도 적은 한 번 움직인다: 남겨 두면 막 떨어지던 한 대에 맞은 소리를 내며 일어서거나, 맞고 다시 쓰러진다
    r.foes = []
    r.bullets = []
    r.teles = []
    this.forget()
    r.down = 1e-9
  }

  /** 책을 낀 뒤의 첫 무리: 화면 오른쪽 밖에서 달려오고, 몇이 쓰러지면 유물이 새겨지고, 그다음에 자던 것들이 깨어난다 */
  private meet(dt: number) {
    const { run } = this
    // 막 깨어난 무리가 화면 안에 섰으면 화면 밖으로 옮겨 달려오게 한다: 눈앞에서 갑자기 생기지 않는다
    if (this.before) {
      const { before } = this
      for (const f of run.foes)
        if (!before.has(f) && this.seen(f, 24)) {
          Object.assign(f, this.beyond(this.pack.length), { aggro: true })
          this.pack.push(f)
        }
      this.before = null
    }
    if (run.first) this.felled += run.events.filter((e) => e.type === 'kill' && this.pack.some((f) => f.id === e.id)).length
    this.pack = this.pack.filter((f) => f.hp > 0)
    this.rush.step(run, this.pack, dt, (i) => this.beyond(i), (f) => this.seen(f, 24))
    if (!run.first) return
    // 성소가 깨어나면 둘레의 적을 단번에 밀어낸다: 그 안에 보이는 적이 없을 때 깨운다
    if (this.carved) return this.pack.some((f) => run.safeAt(f.x, f.y) && this.seen(f, 0)) ? undefined : this.rouse()
    if (this.felled >= FIRST.need) this.carving = 0
    else if (!this.pack.length)
      FIRST.kinds.forEach((kind, i) => {
        const { x, y } = this.beyond(i)
        const f = run.addFoe(kind, x, y, REGION, run.progress(run.hero.x), 0)
        f.aggro = true
        f.hp = f.max *= FIRST.life
        this.pack.push(f)
      })
  }
  /** 자던 무리 · 정예 · 신단 · 유적을 깨운다. 맨 앞의 무리는 방금 만났고, 화면 안에 설 무리도 유물이 없으면 만난 것으로 친다 */
  private rouse() {
    const { run } = this
    const near = run.map.packs.filter((p) => p.region === REGION)
    const front = near.reduce((a, b) => (b.x < a.x ? b : a))
    run.wake(false, near.filter((p) => p === front || (!p.relic && this.seen(p, 40))))
    this.before = new Set(run.foes)
  }
  /** 화면 안에, 또는 화면 끝에서 more 안에 있나 */
  private seen(p: { x: number; y: number }, more: number) {
    const { half, run } = this
    return Math.abs(p.x - run.hero.x) < half.x + more && Math.abs(p.y - run.hero.y) < half.y + more
  }
  /** 화면 오른쪽 밖의 걸을 수 있는 자리. i 번째일수록 뒤에 서고, 길의 위아래로 흩어진다. 오른쪽에 모두 설 자리가 남지 않았으면 모두 왼쪽 밖에 선다 */
  private beyond(i: number) {
    const { run, half } = this
    const out = (n: number) => half.x + HORDE.edge + n * FIRST.gap
    const x = run.hero.x + (run.hero.x + out(FIRST.kinds.length) < this.lair.x ? out(i) : -out(i))
    const { route } = run.map
    const mid = route[routeIndex(run.map, x, run.hero.y)]![1]
    for (let k = 0; k < 11; k++) {
      const y = mid + (((i * 5 + k * 3) % 11) - 5) * 9
      if (!run.blocked(x, y)) return { x, y }
    }
    return { x, y: mid }
  }
  /** #304가 들어오기 전까지의 이음새: 첫 무리를 이기면 규칙의 시간이 멈추고 유물 셋이 하나씩 책에 새겨진다. #304가 오면 이 함수와 부르는 줄, 그리고 meet() 에서 이것을 켜는 줄(carving = 0)을 함께 바꾼다: 유물이 책에 앉은 뒤 rouse() 가 불려야 자던 무리가 깨어난다 */
  private carve(dt: number): RunEvent[] {
    const r = this.run
    const was = this.carving!
    this.carving = was + dt
    HELD.forEach(([id, level], i) => {
      const at = CARVE * (i + 1)
      if (was < at && was + dt >= at) this.give(id, level)
    })
    if (this.carved) {
      this.carving = null
      r.embers = 1
      r.pickQueue.length = 0
      r.refreshBase()
      // 지금 데모는 여기를 가득 찬 체력으로 시작한다. 첫 무리에게 깎인 채로 보내면 화살표만 따라가는 사람은 첫 유물 앞에서 셋에 하나가 쓰러졌다
      r.hero.hp = r.hero.max
      // 새겨지는 동안 얼어 있던 벼르기도 고를 때처럼 그만둔다
      r.blows?.clear()
    }
    // 유물마다 한 번만 알리고, 묶음 효과의 글은 띄우지 않는다
    return r.events.splice(0).filter((e) => e.type === 'relic' && e.level === r.relics[e.id])
  }

  /** 저장을 처음으로 되돌린다: 목숨이 바뀌어도 신앙과 앞선 목숨의 유물이 남지 않는다 */
  private forget() {
    const { meta } = this.run
    for (const k of Object.keys(meta)) delete (meta as Partial<Meta>)[k as keyof Meta]
    Object.assign(meta, this.meta())
  }
  private ending(dt: number): Night['over'] {
    const { run } = this
    if (this.start.endless) return null
    // 이긴 바로 뒤에 쓰러져도 이긴 것이다
    if (this.won !== null) return (this.won -= dt) > 0 ? null : 'thor'
    if (run.down > 0) return run.down >= FALLEN ? null : this.guide.open ? 'beaten' : this.reached ? 'fallen' : null
    // 방금 주운 유물은 빛기둥이 선 뒤에야 창이 뜬다: 그 사이에 끝내면 고를 것을 못 보고 만다
    // 성장의 판은 책이 다 차고 나서야 끝에 닿는다
    if (this.growth || run.reveal > 0 || run.pickQueue.length || !this.guide.near) return null
    return run.hasClass('thor') || this.guide.more(run) ? null : 'mortal'
  }

  /**
   * 신단이나 유적의 싸움을 남기고 떠났으면 닫는다. 규칙은 싸움이 열려 있는 동안 토르의 유물을 삼킨 정예를 보내지 않고, 520 넘게 멀어져야 닫는다.
   * 터가 열리기 전에는 터 앞이 막혀 있어 신단에서 그만큼 멀어질 수 없으므로, 숲의 끝에 서서 기다려도 정예가 오지 않았다
   */
  private leave(dt: number) {
    const { run, half } = this
    const t = run.trial
    const h = run.hero
    const seen = (p: { x: number; y: number }, r: number) => Math.abs(p.x - h.x) < half.x + r && Math.abs(p.y - h.y) < half.y + r
    this.apart = t && !seen(t.ruin, t.ruin.r) ? this.apart + dt : 0
    if (!t || this.apart < LEAVE) return
    // 화면 밖의 적은 거둔다: 다시 들어서면 처음부터라서, 들락거리는 만큼 쌓인다
    run.foes = run.foes.filter((f) => !f.trial || seen(f, f.r))
    for (const f of run.foes) f.trial = false
    run.trial = null
    run.events.push({ type: 'trial', state: 'left', wave: t.wave, x: t.ruin.x, y: t.ruin.y, secret: t.secret })
  }

  /** 벼락을 부를 거리를 곁으로 보낸다. 터가 열리면 그친다: 그대로 두면 현자와 싸우는 동안에도 0.3초마다 하나씩 온다 */
  private gather(dt: number) {
    const { run, half } = this
    const h = run.hero
    const relic = run.thor?.relic
    if (!relic || this.guide.open) return
    this.horde = run.foes.filter((f) => f.hp > 0 && this.horde.includes(f))
    const gap = (f: Foe) => Math.hypot(f.x - h.x, f.y - h.y)
    for (const f of this.horde) {
      const d = gap(f)
      // 칠 자리를 정한 것은 끌지 않는다: 웅크린 채 미끄러지고, 땅에 그려 둔 길도 함께 미끄러진다. 나는 몸도 끌지 않는다
      if (d > HORDE.far && f.stone <= 0 && !f.air && f.dashT <= 0 && !run.blows?.aimed(f)) run.slide(f, ((h.x - f.x) / d) * HORDE.speed * dt, ((h.y - f.y) / d) * HORDE.speed * dt)
    }
    if (this.start.endless || run.down > 0 || run.safeAt(h.x, h.y) || (this.due -= dt) > 0) return
    this.due = HORDE.every
    // 훑고 지나가는 잎은 세지 않는다: 벼락을 부를 거리가 되지 않는다
    if (run.foes.filter((f) => f.hp > 0 && f.aggro && f.kind !== 'bat' && (gap(f) < HORDE.near || this.horde.includes(f))).length >= HORDE.most) return
    // 화면의 테를 따라 둘러보다가, 곧장 걸어올 수 있는 데를 처음 찾으면 거기서 보낸다
    const from = this.rand() * Math.PI * 2
    for (let i = 0; i < 16; i++) {
      const a = from + i * 2.4
      const [ux, uy] = [Math.cos(a), Math.sin(a)]
      const d = Math.min(half.x / Math.abs(ux), half.y / Math.abs(uy)) + HORDE.edge
      if (!this.open(ux, uy, d)) continue
      const [x, y] = [h.x + ux * d, h.y + uy * d]
      const f = run.addFoe(COMERS[relic][this.sent++ % 4]!, x, y, REGION, run.progress(h.x), 0)
      f.aggro = true
      this.horde.push(f)
      return
    }
  }
  /** 주인공에게서 그쪽으로 d 만큼 가는 동안 벽도 성소도 없나 */
  private open(ux: number, uy: number, d: number) {
    const { run } = this
    for (let s = d; s > 0; s -= 8) {
      const [x, y] = [run.hero.x + ux * s, run.hero.y + uy * s]
      if (run.blocked(x, y) || run.safeAt(x, y)) return false
    }
    return true
  }

  /** 봇이 고르는 것 (?autoplay · 시험). thor 를 안 정하면 토르의 유물은 목숨마다 돌아가며 고른다 */
  botPick(thor?: ThorRelicId) {
    return botPick(this.asking!, this.run, thor)
  }
  /**
   * 봇의 걸음. 규칙의 봇은 앞으로만 가므로, 유물을 두고 터 앞에 닿았으면 길을 되짚어 가지러 간다.
   * 토르의 유물을 고른 뒤에는 벼락만 부르며 맴돈다: 터가 열리면 현자가 깨어날 때까지 유물이 없는 봇처럼 앞으로 걷게 한다.
   * 성장의 판에서는 솟은 조각으로 걷는다. want 는 어느 것을 집을지 고른다 (없으면 가장 가까운 것). 길잡이의 옛 유물은 보지 않는다: 깨어나지 않는 정예에게 돌아간다
   */
  botMove(want?: (spots: readonly RiseSpot[]) => RiseSpot | undefined): { x: number; y: number } {
    const { run, growth } = this
    if (run.prelude) return this.bearGo(run, this.found)
    const h = run.hero
    if (growth) {
      const { phase, spots } = growth.now
      const near = (s: RiseSpot) => Math.hypot(s.x - h.x, s.y - h.y)
      const spot = phase === 'rise' || phase === 'up' ? (want?.(spots) ?? spots.reduce((a, s) => (near(s) < near(a) ? s : a))) : null
      return spot ? this.toward(spot) : this.bot()
    }
    const { near, open } = this.guide
    // 토르의 유물을 고른 뒤에는 벼락만 부른다: 두고 온 유물은 길잡이도 말하지 않는다
    const goal = run.thor?.relic ? null : this.guide.more(run)
    if (!goal) this.back = false
    else if (near) this.back = true
    if (!goal || !this.back || Math.hypot(goal.x - h.x, goal.y - h.y) < 60) return this.bot(open && !run.boss)
    const { route } = run.map
    const [i, to] = [routeIndex(run.map, h.x, h.y), routeIndex(run.map, goal.x, goal.y)]
    const [x, y] = Math.abs(to - i) > 10 ? route[i + Math.sign(to - i) * 8]! : [goal.x, goal.y]
    const d = Math.hypot(x - h.x, y - h.y) || 1
    return { x: (x - h.x) / d, y: (y - h.y) / d }
  }

  /** 그 자리로 걷는다. 나무나 못 넘는 선에 막혔으면 돌아가는 길에서 곧게 갈 수 있는 가장 먼 데로 간다 */
  private toward(to: { x: number; y: number }) {
    const { run } = this
    const h = run.hero
    const ground = { blocked: (x: number, y: number) => run.blocked(x, y) || this.outside(x, y) }
    const path = clear(ground, h, to) ? [to] : way(ground, h, to)
    const { x, y } = path.filter((p) => clear(ground, h, p)).at(-1) ?? path[0] ?? to
    const d = Math.hypot(x - h.x, y - h.y) || 1
    return { x: (x - h.x) / d, y: (y - h.y) / d }
  }

  /** 규칙의 봇. bare 이면 토르의 유물이 없는 것처럼 앞으로 걷는다. 벽 모서리에서 오래 맴돌면 길 위 다음 자리로 옮겨지는데, 그때도 막는 선은 넘지 않는다 */
  private bot(bare = false) {
    const { thor, hero } = this.run
    const { x, y } = hero
    const relic = thor!.relic
    if (bare) thor!.relic = null
    const v = (this.start.book || this.start.grow ? this.stay : botMove)(this.run)
    thor!.relic = relic
    this.hold(x, y)
    return v
  }

  /** 막는 선을 넘었으면 선을 따라 미끄러지고, 그것도 안 되면 걷기 전 자리에 선다 */
  private hold(x: number, y: number) {
    const h = this.run.hero
    if (!this.outside(h.x, h.y) || this.outside(x, y)) return
    if (!this.outside(h.x, y) && !this.run.blocked(h.x, y)) h.y = y
    else if (!this.outside(x, h.y) && !this.run.blocked(x, h.y)) h.x = x
    else Object.assign(h, { x, y })
  }
}
