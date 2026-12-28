import { FIST_GUESS, RISE_RULE } from '../data/fist'
import { HORDES } from '../data/horde'
import { clear } from './bear'
import type { At, GrowFace, GrowNow, RiseSpot, Stage } from './fist-cue'
import { Horde } from './horde'
import { Rise } from './rise'
import type { Run } from './run'
import { LAST, mateOf, PARTS, SEATS, Shards, seatsOf, type ShardGod, type ShardId } from './shards'
import { Titan } from './titan'

/**
 * 성장(#304)의 한 판: 떼를 쓰러뜨려 테두리를 채우고, 솟은 셋에서 하나를 집어 꽂고, 큰 몬스터가 떨군 여섯째로 책이 차면 세 곱의 떼가 온 뒤 터가 열린다.
 * 떼 · 조각 · 큰 몬스터를 언제 부를지만 정한다. 부르는 쪽은 run.step 바로 뒤, 그 걸음의 사건을 거두기 앞에 온 dt 로 step 을 부른다: run.slow 를 곱하지 않는다.
 */

/** 쓰러졌다 일어날 때 돌려놓을 것. 손으로 적어 load 에 넣어도 된다 */
export interface GrowSave {
  /** 꽂은 차례 */
  book: readonly ShardId[]
  gods: readonly ShardGod[]
  /** pick 이면 hidden 으로 적는다: 솟아 있던 셋은 다시 솟는다 */
  stage: Stage
  /** 솟았거나 숨은 셋 */
  up: readonly ShardId[] | null
  /** 큰 몬스터의 남은 체력의 몫 */
  share: number
  /** 온 화면의 한 번이 아직 안 나왔나 */
  whole: boolean
}

type Piece = Pick<RiseSpot, 'id' | 'part'>

const TABLE = HORDES.one
/** 마지막 조각을 기다릴 때부터의 줄. 넷째 다음의 줄(LAST)은 비어 있다: 안 부르면 넷째 줄이 졸개를 계속 보낸다 */
const FLOOD = SEATS
/** 처음 솟는 셋이 안 집혀 다시 솟을 때 걷던 쪽 앞에 서는 것 */
const OPENER: ShardId = 'mjolnir'
/** 마지막 조각을 놓을 자리는 30도씩 돌려 찾는다 */
const TURN = Math.PI / 6
/** 걸음을 더한 시간의 소수점 끝자리 */
const DUST = 1e-9

const gap = (a: At, b: At) => Math.hypot(a.x - b.x, a.y - b.y)

export class Growth implements GrowFace {
  stage: Stage = 'fight'
  private shards: Shards
  private readonly horde: Horde
  private readonly rise: Rise
  private readonly titan: Titan
  private gods: readonly ShardGod[] = []
  /** 꽂힐 때까지 이 줄에서 벌써 잡은 수. 테두리는 그 뒤의 것만 센다 */
  private from = 0
  /** 집어서 책으로 날아가는 조각과, 꽂히기까지 남은 초 */
  private flight: (Piece & { seat: number; t: number }) | null = null
  /** 이번에 솟은 것 가운데 주먹이 미리 나간 것 */
  private readonly told = new Set<ShardId>()
  /** 꽂은 뒤의 첫 주먹: 기다리는 중이거나, 느리게 보일 남은 초 */
  private first: 'wait' | number = 0
  /** 온 화면의 한 번을 기다리는 중인가 */
  private whole = false
  /** 화면에 보이는 넓이의 반. 걸음마다 받은 것을 적어 둔다: load 는 받지 않는다 */
  private half: At = { x: 240, y: 235 }

  constructor(
    private readonly run: Run,
    private readonly rand: () => number = Math.random,
  ) {
    this.shards = new Shards(rand)
    this.horde = new Horde(run, TABLE, rand)
    this.rise = new Rise(run, rand)
    this.titan = new Titan(run)
  }

  get now(): GrowNow {
    const { shards, rise, titan, stage } = this
    const { seats, held, god } = shards
    const core = titan.foe?.core
    return {
      phase: rise.phase,
      t: rise.t,
      spots: rise.spots,
      seats,
      mate: god ? seats.find((s) => s.seat === PARTS)!.id : held[0] ? (held[0] === 'nike' ? 'aegis' : mateOf(held[0])) : null,
      rim: stage === 'fight' ? this.rim(this.horde.felled) : this.brimming ? 1 : 0,
      level: this.level,
      god,
      big: core ? { id: titan.foe!.id, shard: core.id, part: core.part, hp: titan.share } : null,
      stage,
      left: stage === 'hidden' ? rise.left : stage === 'titan' ? titan.left : stage === 'flood' ? this.horde.left : null,
      pace: typeof this.first === 'number' && this.first > DUST ? RISE_RULE.slow : 1,
      gods: this.gods,
    }
  }
  /** 테두리가 찼고 아직 안 꽂았나 */
  private get brimming() {
    return this.stage === 'hidden' || this.stage === 'pick'
  }
  private get level() {
    return Math.min(SEATS, 1 + this.shards.held.length + (this.brimming ? 1 : 0))
  }
  /** 이 줄에서 n 마리를 잡았을 때 테두리가 찬 몫. 고르는 동안 다 잡아 두었으면 rimFull 이 날 때까지 빈 채다 */
  private rim(n: number) {
    const line = TABLE.stages[this.horde.stage as 0]
    return Math.min(1, (n - this.from) / Math.max(1, line.need - this.from))
  }
  /** 땅에 솟아 있어 집을 수 있나. 가라앉는 것은 아니다 */
  private get out() {
    return this.rise.phase === 'rise' || this.rise.phase === 'up'
  }

  get goal(): At | null {
    const { run, rise, titan, stage } = this
    const h = run.hero
    const lair = () => {
      const { x, y } = run.map.lairs[Math.max(1, run.region) - 1]!
      return { x, y }
    }
    const at = ({ x, y }: At) => ({ x, y })
    if (stage === 'sage') return run.boss && run.boss.hp > 0 ? at(run.boss) : lair()
    if (this.out) return stage === 'last' ? at(rise.spots[0]!) : null
    // 놓친 큰 몬스터는 다음 run.step 까지 체력 0으로 남는다
    if (titan.foe && titan.foe.hp > 0) return at(titan.foe)
    // 성소 안이거나 셋을 놓을 땅이 없는 모퉁이면 나가야 솟는다. 그때는 놈보다 먼저다: 서쪽의 놈을 쫓으면 못 솟는 데를 맴돈다
    const safe = run.safeAt(h.x, h.y)
    if (stage === 'hidden' && rise.phase === 'away' && (safe || !rise.left)) return lair()
    const foe = this.nearest(() => true)
    if (foe) return at(foe)
    return safe ? lair() : null
  }
  /** 가장 가까운 산 놈. 훑고 지나가는 잎은 뺀다 */
  private nearest(ok: (f: At) => boolean) {
    const { foes, hero } = this.run
    return foes.reduce<Run['foes'][number] | null>((a, f) => (f.hp > 0 && f.kind !== 'bat' && ok(f) && (!a || gap(f, hero) < gap(a, hero)) ? f : a), null)
  }
  private seen(f: At) {
    const { hero } = this.run
    return Math.abs(f.x - hero.x) <= this.half.x && Math.abs(f.y - hero.y) <= this.half.y
  }

  step(dt: number, half: At) {
    const { run, horde, rise } = this
    this.half = { ...half }
    // 막 일어난 걸음이다: 부르는 쪽이 바로 뒤에 load 를 부른다. 여기서 돌면 앞 목숨의 대목으로 떼가 한 번 더 선다
    if (run.events.some((e) => e.type === 'revive')) return
    const swung = run.events.some((e) => e.type === 'swing')
    if (this.first === 'wait') {
      if (swung) this.first = run.stats().interval
    } else if (this.first > 0) this.first -= dt
    if (run.events.some((e) => e.type === 'fistGod' && e.whole)) this.whole = false

    if (this.stage === 'titan') this.meet(dt)
    if (this.stage !== 'sage') this.fight(dt)
    // 누워 있는 동안에는 차 있어도 넘어가지 않는다: 레벨이 올랐다가 일어나면서 도로 내려간다. 쓰러진 그 걸음에 찬 것은 친다
    const lying = run.down > 0 && !run.events.some((e) => e.type === 'down')
    if (this.stage === 'fight' && horde.full && rise.phase === 'away' && !lying) this.fill()
    if (this.stage === 'flood' && horde.full) this.stage = 'sage'

    const taken = rise.step(dt)
    if (taken) this.take(taken)
    else if (this.flight) {
      if ((this.flight.t -= dt) <= DUST) this.set(this.flight)
    } else if (this.brimming) this.stage = this.out ? 'pick' : 'hidden'
    this.peek(swung)

    // 성소가 깨어나면 둘레의 적을 단번에 밀어낸다: 그 안에 보이는 적이 없을 때 깨운다
    if (run.first && (this.stage !== 'fight' || this.shards.held.length) && !run.foes.some((f) => f.hp > 0 && run.safeAt(f.x, f.y) && this.seen(f))) run.wake(false)
    this.turn()
  }
  /** 대목에 맞게 규칙의 손잡이를 돌린다 */
  private turn() {
    const { run, stage } = this
    const picking = stage === 'pick' || stage === 'last'
    run.slow = picking ? RISE_RULE.slow : 1
    // 느린 첫 주먹은 여기서 끝난다: 두 느림이 겹치면 1/16이 된다
    if (picking) this.first = 0
    // 다섯째 셋이 솟을 때부터 마지막 조각이 꽂힐 때까지 이어서 켜 둔다
    run.hush = picking || stage === 'titan' || (stage === 'hidden' && this.shards.held.length === LAST - 1)
  }

  private fight(dt: number) {
    const { run, horde, stage } = this
    const ours = new Set(horde.foes.map((f) => f.id))
    horde.step(dt, this.half, stage === 'pick' || stage === 'last')
    if (stage !== 'fight') return
    const fallen = run.events.filter((e) => e.type === 'kill').filter((e) => ours.has(e.id))
    fallen.forEach(({ x, y }, i) => run.events.push({ type: 'rimGain', x, y, rim: this.rim(horde.felled - fallen.length + i + 1) }))
  }
  /** 테두리가 찼다. 다음 떼는 이때 떠난다: 꽂힐 때 떠나면 고르는 동안 둘레가 빈다 */
  private fill() {
    this.stage = 'hidden'
    this.run.events.push({ type: 'rimFull', level: this.level })
    this.horde.to(this.shards.held.length + 1)
    this.offer()
  }
  /** 셋을 솟게 한다. 쓰러져 있거나 성소 안이면 Rise 가 기다린다 */
  private offer(again = false) {
    const { held } = this.shards
    const up = this.shards.rise()!
    const last = held.at(-1)
    // 다시 솟을 때 앞에 서는 것: 방금 집은 유물, 셋에 없으면 그 짝. 니케는 짝이 둘이다
    const lead = last ? [last, ...(last === 'nike' ? (['aegis', 'hermes'] as const) : [mateOf(last)])].find((id) => up.includes(id)) : OPENER
    this.rise.open(up.map((id) => this.piece(id)), lead ?? up[0]!, again)
  }
  private piece(id: ShardId): Piece {
    return { id, part: this.shards.count(id) }
  }

  private take({ id, part, x, y }: RiseSpot) {
    const { rise, run } = this
    const { held, seats } = this.shards
    // 여섯째는 다섯이 앉고 남은 한 칸이다. 신이 되면 꽂힐 때 다시 앉는다
    const seat = held.length < LAST ? seatsOf([...held, id]).at(-1)!.seat : Array.from({ length: SEATS }, (_, i) => i).find((i) => !seats.some((s) => s.seat === i))!
    this.flight = { id, part, seat, t: FIST_GUESS.fly }
    run.events.push({ type: 'shardTake', id, part, seat, x, y, fly: FIST_GUESS.fly })
    if (rise.spots.length) run.events.push({ type: 'shardSink', left: rise.spots.map((s) => s.id) })
  }
  private set({ id, part, seat }: NonNullable<Growth['flight']>) {
    const { run, horde, shards } = this
    this.flight = null
    if (this.stage === 'last') shards.finish()
    else shards.take(id)
    run.fist!.book = [...shards.held]
    // 고르는 동안 느리게 벼르던 것은 그만둔다: 빨라지자마자 그것에 맞지 않는다
    run.blows?.clear()
    run.events.push({ type: 'shardSet', id, part, seat })
    this.from = horde.felled
    this.first = 'wait'
    if (this.stage === 'last') this.crown()
    else if (shards.last) {
      this.stage = 'titan'
      this.titan.call(this.piece(shards.last))
    } else this.stage = 'fight'
  }
  /** 책이 찼다. 신이 되지 못해도 떼와 터는 같다 */
  private crown() {
    const { run, shards } = this
    const { god, seats } = shards
    this.stage = 'flood'
    this.first = 0
    this.horde.anew()
    run.events.push({ type: 'bookGod', god, seats, x: run.hero.x, y: run.hero.y })
    if (!god) return
    this.bless(god)
    this.ask()
  }
  private bless(god: ShardGod) {
    if (!this.gods.includes(god)) this.gods = [...this.gods, god]
  }
  /** 다음 주먹이 온 화면에 치게 한다 */
  private ask() {
    this.whole = true
    this.run.fist!.whole(this.half)
  }

  private meet(dt: number) {
    const { titan, run } = this
    titan.step(dt)
    const down = run.events.find((e) => e.type === 'bigDown')
    if (down?.type !== 'bigDown') return
    this.stage = 'last'
    this.horde.to(FLOOD)
    // 함께 쓰러졌으면 일어난 자리에 놓는다 (load)
    if (run.down <= 0) this.drop(down)
  }
  /** 마지막 조각을 놓는다. 코앞이거나 못 넘는 데면 그쪽부터 돌려 곧게 걸어갈 수 있는 앞에 놓는다: 그냥 두면 걷지 않고 집힌다 */
  private drop(at: At) {
    const { run, rise, shards } = this
    const h = run.hero
    const barred = (x: number, y: number) => !!run.blows?.barred(x, y)
    const spot = (): At => {
      if (gap(at, h) >= RISE_RULE.far && !barred(at.x, at.y)) return at
      const toward = Math.atan2(at.y - h.y, at.x - h.x)
      for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
        const a = toward + k * TURN
        const to = { x: h.x + Math.cos(a) * RISE_RULE.far, y: h.y + Math.sin(a) * RISE_RULE.far }
        if (clear({ blocked: (x, y) => run.blocked(x, y) || barred(x, y) }, h, to)) return to
      }
      return at
    }
    rise.drop(this.piece(shards.last!), spot())
  }

  /** 다가선 조각까지 꽂은 주먹을 한 번 미리 보인다. 진짜 주먹이 나간 걸음은 미룬다 */
  private peek(swung: boolean) {
    const { run, rise, told, shards } = this
    if (rise.phase === 'rise') told.clear()
    if (swung || this.stage !== 'pick' || rise.phase !== 'up') return
    const spot = rise.spots.find((s) => s.near && !told.has(s.id) && shards.count(s.id) < PARTS)
    const foe = spot && this.nearest((f) => this.seen(f))
    if (!foe) return
    run.fist!.peek(spot.id, foe)
    if (run.events.some((e) => e.type === 'fistPeek')) told.add(spot.id)
  }

  save(): GrowSave {
    const { shards, stage } = this
    return { book: [...shards.held], gods: [...this.gods], stage: stage === 'pick' ? 'hidden' : stage, up: shards.up && [...shards.up], share: this.titan.share, whole: this.whole }
  }
  /** null 이면 된 신만 남긴 빈 책이다. 떼는 그 줄의 처음부터, 끝의 떼는 30초를 처음부터 다시 온다 */
  load(from: unknown) {
    const { run, horde, rise, titan } = this
    const kept = from as GrowSave | null
    // 쓰러졌다 일어난 것이면 같은 셈을 이어 쓴다: 무엇이 오래 안 솟았는지는 거기에만 있다
    if (!kept) this.shards = new Shards(this.rand)
    const { shards } = this
    shards.held.splice(0, SEATS, ...(kept?.book ?? []))
    shards.up = kept?.up ?? null
    run.fist!.book = [...shards.held]
    if (kept) this.gods = kept.gods
    if (shards.god) this.bless(shards.god)
    rise.clear()
    titan.clear()
    this.told.clear()
    this.flight = null
    this.from = this.first = 0
    this.stage = kept?.stage === 'pick' ? 'hidden' : (kept?.stage ?? 'fight')
    const n = shards.held.length
    if (this.stage === 'fight') {
      horde.to(n)
      if (!n && !run.prelude) run.first = true
    } else if (this.stage === 'hidden') {
      horde.to(n + 1)
      this.offer(true)
    } else if (this.stage === 'titan') {
      horde.to(LAST)
      titan.call(this.piece(shards.last!), kept!.share)
    } else {
      horde.to(FLOOD)
      if (this.stage === 'last') this.drop(run.hero)
    }
    this.whole = false
    if (kept?.whole) this.ask()
    this.turn()
  }
}
