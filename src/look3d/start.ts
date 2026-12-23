import { MAX_RELICS, type RelicId } from '../data/relics'
import { botPick } from '../dev/bot'
import { regionX0 } from '../game/map'
import { freshMeta, type Meta } from '../game/meta'
import { Run, type PickOption, type RunEvent } from '../game/run'

/**
 * 밤숲 데모의 한 판: 게임을 하다가 여섯째 지역에 온 그 대목에서 시작한다. 규칙(Run)은 고치지 않고 바깥에서만 손댄다.
 * 그림을 모른다: 화면(night.ts)과 시험이 같은 것을 돌린다.
 */

export const REGION = 6
const LEVEL = 24
const HELD: [RelicId, number][] = [
  ['mjolnir', 5],
  ['aegis', 5],
  ['idun', 5],
]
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
  upg: { vit: 11, str: 10, agi: 10, fth: 9, reroll: 3 },
  bag: [
    { uid: 2, slot: 'weapon', kind: 'sword', rarity: 0, tier: 1, plus: 0, aff: [] },
    { uid: 3, slot: 'armor', kind: 'chain', rarity: 0, tier: 1, plus: 0, aff: [] },
    { uid: 5, slot: 'charm', kind: 'amulet', rarity: 2, tier: 3, plus: 0, aff: [{ stat: 'crit', v: 6 }, { stat: 'relic', v: 1, relic: 'mjolnir' }] },
  ],
  eq: { weapon: 2, armor: 3, charm: 5 },
  uid: 6,
})

/** 고르기 창에서 데모에 없는 유물의 칸을 바꾼다: 메긴교르드가 먼저, 다음은 아직 없는 데모의 유물, 없으면 샘물 */
export function sift(list: PickOption[], run: Run, rand: () => number): PickOption[] {
  const out = [...list]
  const shown = (id: RelicId) => out.some((o) => o.id === id)
  out.forEach((o, i) => {
    if (o.level < 1 || o.id === 'temper' || (DEMO_RELICS as readonly string[]).includes(o.id)) return
    if (!run.relics.megingjord && !shown('megingjord')) {
      out[i] = { id: 'megingjord', level: 2, up: 2, synergy: null, res: true }
      return
    }
    const free = run.slotted().length < MAX_RELICS ? DEMO_RELICS.filter((id) => !run.relics[id] && !shown(id)) : []
    const id = free[Math.floor(rand() * free.length)]
    out[i] = id ? { id, level: 1, up: 1, synergy: null } : { id: 'heal', level: 0, synergy: null }
  })
  return out
}

/** 수호자의 터 가운데에서 이만큼 안으로는 들어가지 못한다. 규칙은 127.5 안에 들어서야 수호자를 깨운다 */
export const LAIR_STOP = 215
/** 지역의 서쪽 끝에서 이만큼 안쪽까지만 걷는다: 앞 지역은 그려 두지 않았다 */
const WEST_STOP = 30

export class Night {
  readonly run: Run
  readonly lair: { x: number; y: number }

  constructor(private readonly rand: () => number = Math.random) {
    this.run = new Run(nightMeta(), rand)
    this.lair = this.run.map.lairs[REGION - 1]!
    this.arm()
  }

  /** 새 목숨의 주인공을 시작 상태로 채운다 */
  private arm() {
    const r = this.run
    r.pickQueue.length = 0
    r.level = LEVEL
    // 레벨이 오를 때 규칙이 매기는 값과 같다 (run.ts 의 levelUp)
    r.need = Math.round(6 + LEVEL * 3.2)
    for (const [id, level] of HELD) {
      const up = level - (r.relics[id] ?? 0)
      if (up > 0) r.choose({ id, level, up, synergy: null })
    }
    r.pickQueue.length = 0
    r.embers = 1
    r.refreshBase()
    r.hero.hp = r.hero.max
  }

  /** 주인공이 넘으면 안 되는 자리인가 */
  private outside(x: number, y: number) {
    return x < regionX0(REGION) + WEST_STOP || Math.hypot(x - this.lair.x, y - this.lair.y) < LAIR_STOP
  }

  /** 한 걸음. 그동안 일어난 일을 돌려준다 */
  step(dt: number, move: { x: number; y: number }): RunEvent[] {
    const r = this.run
    while (r.picking) r.choose(botPick(sift(r.picking, r, this.rand), r))
    const { x, y } = r.hero
    r.move = move
    r.step(dt)
    this.hold(x, y)
    const events = r.events.splice(0)
    for (const e of events) {
      if (e.type === 'down') {
        for (const k of Object.keys(r.meta)) delete (r.meta as Partial<Meta>)[k as keyof Meta]
        Object.assign(r.meta, nightMeta())
      } else if (e.type === 'revive') {
        this.arm()
        r.events.length = 0
      }
    }
    return events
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
