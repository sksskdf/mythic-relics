import type { ThorRelicId } from '../data/classes'
import type { Growth } from '../game/growth'
import type { Pack } from '../game/map'
import { worldMap, type Foe, type Run, type RunEvent } from '../game/run'
import { Trail } from './trail'

type Spot = { x: number; y: number }

/** 가리키는 것: 떨어진 유물, 유물을 삼킨 정예, 토르의 유물을 삼킨 정예, 적(현자도 든다), 숲의 끝 */
export type Aim = 'relic' | 'elite' | 'bearer' | 'foe' | 'end'

export interface Goal extends Spot {
  /** 할 일. 화면에는 그림만 보이고, 이 말은 화면을 읽어 주는 기기에만 들려준다 */
  text: string
  aim: Aim
  /** 그쪽을 화살표로 가리키나: 숲의 끝에 닿으면 더 갈 데가 없으므로 끈다 */
  arrow: boolean
  /** 토르가 된 뒤 그 유물이 올 때까지 더 쓰러뜨릴 수. 다른 데를 가리키는 동안에도 센다. 0이면 그 유물을 삼킨 정예가 와 있거나 오는 중이다 */
  left?: number
  /** 토르의 유물을 고른 뒤 걸음으로 부른 벼락의 수 */
  calls?: number
  /** 적을 가리킬 때, 그보다 가까운 적들. 하나라도 화면에 보이면 화살표를 끈다 (hud.ts): 눈앞의 적을 두고 화면 밖을 가리키지 않는다. 현자를 가리킬 때는 견주지 않는다 */
  closer?: readonly Spot[]
}

/** 터가 열리기 전에는 수호자의 터 가운데에서 이만큼 안으로 들어가지 못한다. 규칙은 127.5 안에 들어서야 수호자를 깨운다 */
export const LAIR_STOP = 215
/** 열린 터에서 동쪽으로는 가운데에서 여기까지만 간다: 더 가면 컴퓨터 화면의 오른쪽 끝에 그리지 않은 땅이 보인다 */
export const LAIR_EAST = 185
/** 열린 터를 가리킬 때는 가운데를 지나 이만큼 너머를 가리킨다. 가운데를 가리키면 화면 안에 들어온 270쯤에서 화살표가 꺼져, 현자가 깨어날 때까지 2초쯤 빈 길만 보인다 */
export const BEYOND = 180
/** 숲의 끝에 닿았다고 치는 거리와, 닿았다가 떠났다고 치는 거리. 하나로 두면 그 언저리를 오가는 동안 글과 화살표가 깜박인다 */
export const LAIR_NEAR = LAIR_STOP + 30
export const LAIR_LEFT = LAIR_STOP + 80
/** 베기가 닿는 거리 */
const REACH = 60
/** 가리키던 정예를 두고 다른 정예를 가리키려면 그것이 이만큼은 더 가까워야 한다: 거의 같은 거리의 둘 사이를 지날 때 화살표가 깜박이지 않는다 */
const STICK = 14
/** 가리키던 적은 살아 있는 동안 그대로 가리킨다. 다른 적이 그 거리의 이만큼 안으로 들어왔을 때만 바꾼다: 양쪽에서 달려오는 둘 사이를 오가지 않는다 */
const HOLD = 0.7

/** 갈 곳까지 막힌 동안 화살표는 1초에 많아야 이만큼 돈다 (라디안, 100도) */
const SPIN = (100 * Math.PI) / 180

/** 현자가 왔으면(start.ts 의 ready), 토르의 유물을 고른 뒤 걸음으로 벼락을 이만큼 불러 볼 때 터가 열린다: 고르자마자 열면 부르는 법을 모른 채 현자를 만난다 */
export const TRY = 3
/** 현자가 왔으면, 고르고 이만큼 지날 때 다 못 불렀어도 터가 열린다 (초). 화살표만 따라 걷는 사람은 벼락을 한 번도 못 부르기도 한다 */
export const ENOUGH = 45
const CALL: Record<ThorRelicId, string> = { gloves: '적에게 맞서 벼락을 부른다', chariot: '한 바퀴 돌아 벼락을 부른다', hook: '붙었다 달아나 벼락을 부른다' }
/** 몬스터를 가리킬 때 */
const FOE = '달려오는 짚탈을 쓰러뜨린다'
const COMING = '토르의 유물을 삼킨 짚탈이 온다'

/** 지역마다 한 번만 세운 길. 땅은 늘 같다 */
const trails: Trail[] = []

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)
const nearest = <T extends Spot>(from: Spot, list: readonly T[]) => list.reduce<T | undefined>((a, b) => (!a || gap(b, from) < gap(a, from) ? b : a), undefined)
/** 거기까지 곧장 가면 수호자의 터에 막히나 */
function shut(from: Spot, to: Spot, lair: Spot) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const k = Math.min(1, Math.max(0, ((lair.x - from.x) * dx + (lair.y - from.y) * dy) / (dx * dx + dy * dy || 1)))
  return gap({ x: from.x + dx * k, y: from.y + dy * k }, lair) < LAIR_STOP
}

export class Guide {
  /** 이번 목숨에 쓰러뜨린 정예 무리 */
  private readonly done = new Set<number>()
  private readonly packOf = new Map<number, number>()
  private relics?: Pack[]
  /** 이번 목숨에 걸음으로 부른 벼락의 수와, 토르의 유물을 고른 때 (이번 목숨의 시각) */
  calls = 0
  chose = 0
  /** 숲의 끝에 닿아 있나 */
  near = false
  /** 수호자의 터가 열렸나. 여닫는 것은 Night 다(start.ts): 여기서 다시 일어난 것을 듣고 닫으면, 터 앞에서 일어나는 걸음에 막 연 것을 닫는다 */
  open = false
  /** 떼에서 떼로 자라는 판. 그 판에만 있다 (night.ts 가 넣는다) */
  growth?: Growth
  /** 가리키던 정예의 무리 */
  private prey = 0
  /** 가리키던 적 */
  private mark?: Foe
  /** 토르의 유물을 삼킨 정예와 맞붙었나. 쓰러뜨렸으면 고르는 창이 곧 뜬다 */
  private met = false
  private won = false

  private readonly trail: Trail
  /** 바로 앞에 화살표가 가리킨 갈 곳과, 땅에서 본 쪽(라디안)과, 그때 */
  private was = { x: 0, y: 0, turn: 0, t: -1 }

  constructor(private readonly region: number) {
    this.trail = trails[region] ??= new Trail(worldMap(), region)
  }

  update(run: Run, events: readonly RunEvent[]) {
    for (const e of events) {
      if (e.type === 'revive') {
        this.done.clear()
        this.packOf.clear()
        this.calls = this.chose = this.prey = 0
        this.won = false
      } else if (e.type === 'thorCall') this.calls++
      else if (e.type === 'bearer') this.won = e.state === 'down'
      else if (e.type === 'thorRelic') {
        this.won = false
        this.chose = run.lifeT
      }
      else if (e.type === 'kill' && this.packOf.has(e.id)) this.done.add(this.packOf.get(e.id)!)
    }
    for (const f of run.foes) if (f.relic && f.pack) this.packOf.set(f.id, f.pack)
    const bearer = run.thor?.bearer
    this.near = gap(run.hero, this.lair(run)) <= (this.near ? LAIR_LEFT : LAIR_NEAR)
    this.met = !!bearer && gap(run.hero, bearer) < (this.met ? 2 * REACH : REACH)
  }

  /** 지금 할 일. 토르의 유물을 고른 뒤에는 벼락을 부르는 것뿐이다: 남은 유물을 챙겨도 끝나지 않는다 */
  goal(run: Run): Goal {
    if (this.growth) return this.open ? this.lord(run) : this.grow(run, this.growth)
    // 책을 막 꼈다: 달려오는 첫 무리뿐이다
    if (run.first) return { text: FOE, aim: 'foe', ...this.foe(run), arrow: run.foes.some((f) => f.hp > 0) }
    if (this.open) return this.lord(run)
    const mine = run.thor?.relic
    const more = mine ? null : this.more(run)
    if (more) return { ...more, left: this.left(run) }
    const { near } = this
    // 터 앞에 와서는 갈 데가 없다: 열릴 때까지 부르는 법을 말한다. 다 불렀는데도 현자가 아직 안 왔으면 다 찬 채로 남는다
    if (mine && (near || (this.calls < TRY && run.lifeT < this.chose + ENOUGH))) {
      const calls = Math.min(TRY, this.calls)
      return { text: `${CALL[mine]} ${calls}/${TRY}`, aim: 'foe', ...this.foe(run), arrow: !near, calls }
    }
    const { x, y } = this.lair(run)
    return { text: near ? '숲의 끝에 닿았다' : '숲의 끝, 수호자의 터로 간다', aim: 'end', x, y, arrow: !near }
  }

  /** 자라는 판에서 터가 열리기 앞. 어디인지는 성장이 정하고 여기서는 그것이 무엇인지 가른다. 셋이 솟아 있으면 짧은 화살표가 대신한다 */
  private grow(run: Run, growth: Growth): Goal {
    const { goal, now: { stage, phase, big } } = growth
    // 마지막 조각을 집은 뒤 날아가는 동안에도 last 다: 땅에 있을 때만 조각을 가리킨다
    const up = phase === 'rise' || phase === 'up'
    const lair = this.lair(run)
    const home = !!goal && goal.x === lair.x && goal.y === lair.y
    // 성소 안에 산 놈이 없으면 성장은 터를 준다. 그때 나가야 하는 것은 셋이 숨은 대목과 큰 몬스터의 대목뿐이다: 떼는 성소에 있어도 오고, 집은 조각은 저절로 꽂힌다
    const leave = stage === 'hidden' || stage === 'titan' || stage === 'sage'
    if (!goal || (home && !leave)) return { text: up ? '솟은 유물 하나를 고른다' : FOE, aim: 'foe', x: run.hero.x, y: run.hero.y, arrow: false }
    if (stage === 'last' && up) return { text: '떨어진 유물을 줍는다', aim: 'relic', ...goal, arrow: true }
    if (big && run.foes.some((f) => f.id === big.id && f.hp > 0)) return { text: '유물을 삼킨 짚탈을 쓰러뜨린다', aim: 'elite', ...goal, arrow: true }
    // 끝의 떼가 지났는데 현자가 아직 안 왔으면 터 앞에서 기다린다
    const wait = stage === 'sage' && this.near
    if (home) return { text: wait ? '숲의 끝에 닿았다' : '숲의 끝, 수호자의 터로 간다', aim: 'end', ...goal, arrow: !wait }
    // 성장이 말한 가장 가까운 놈은 걸음마다 바뀐다: 가리키던 놈을 붙든다
    return { text: FOE, aim: 'foe', ...this.foe(run), arrow: true }
  }

  /** 터가 열렸다: 안으로 들어서게 하고, 싸우는 동안에는 현자를 가리키고(화면 밖에 있을 때만 보인다), 이기면 더 가리키지 않는다 */
  private lord(run: Run): Goal {
    const h = run.hero
    const lair = this.lair(run)
    if (run.beaten(this.region)) return { text: '사슴뿔 현자를 이겼다', aim: 'end', ...lair, arrow: false }
    if (run.boss) return { text: '사슴뿔 현자를 쓰러뜨린다', aim: 'foe', x: run.boss.x, y: run.boss.y, arrow: true }
    const k = BEYOND / (gap(h, lair) || 1)
    return { text: '열린 터로 들어간다', aim: 'end', x: lair.x + (lair.x - h.x) * k, y: lair.y + (lair.y - h.y) * k, arrow: true }
  }

  /** 아직 얻을 유물이 있는 곳: 떨어진 유물, 토르의 유물을 삼키고 찾아온 정예, 남기고 온 신단의 싸움, 유물을 삼킨 가까운 정예, 토르의 유물이 올 때까지 쓰러뜨릴 적. 없으면 null */
  more(run: Run): Goal | null {
    const h = run.hero
    const fallen = nearest(h, run.gems.filter((g) => g.relic))
    if (fallen) return { text: '떨어진 유물을 줍는다', aim: 'relic', x: fallen.x, y: fallen.y, arrow: true }
    const bearer = run.thor?.bearer
    if (bearer) {
      // 막힌 자리에 선 사람에게는 터 너머에서 오기도 한다. 그쪽으로는 못 가므로 맞붙을 때까지 기다리게 한다
      const wait = this.near && !this.met && shut(h, bearer, this.lair(run))
      return { text: wait ? COMING : '토르의 유물을 삼킨 짚탈을 쓰러뜨린다', aim: 'bearer', x: bearer.x, y: bearer.y, arrow: !wait }
    }
    if (this.won || run.thor?.picking) return { text: '토르의 유물을 고른다', aim: 'bearer', x: h.x, y: h.y, arrow: false }
    // 이 싸움이 열려 있는 동안에는 토르의 유물을 삼킨 정예가 오지 않는다
    if (run.trial) {
      const { x, y } = run.trial.ruin
      return { text: `${run.trial.secret ? '신단' : '유적'}의 짚탈을 모두 쓰러뜨린다`, aim: 'foe', ...(this.held(h, run.foes.filter((f) => f.trial && f.hp > 0)) ?? { x, y }), arrow: true }
    }
    this.relics ??= run.map.packs.filter((p) => p.region === this.region && p.relic)
    // 깨어난 정예는 돌아다닌다: 무리의 자리가 아니라 그 적이 선 데를 가리키고, 가까운 것도 선 데로 고른다. 무리의 자리로 고르면 자리를 바꿔 선 둘 사이에서 화살표가 끝없이 오락가락한다
    const spots = this.relics.filter((p) => !this.done.has(p.id)).map((p) => {
      const { x, y } = run.foes.find((f) => f.relic && f.pack === p.id && f.hp > 0) ?? p
      return { id: p.id, x, y, far: gap(h, { x, y }) - (p.id === this.prey ? STICK : 0) }
    })
    const next = spots.sort((a, b) => a.far - b.far)[0]
    this.prey = next?.id ?? 0
    if (next) return { text: '유물을 삼킨 짚탈을 쓰러뜨린다', aim: 'elite', x: next.x, y: next.y, arrow: true }
    if (!run.hasClass('thor') || !run.thor || run.thor.relic) return null
    const left = run.thor.left()
    return { text: left ? `짚탈 ${left}마리 더 잡으면 토르의 유물이 온다` : COMING, aim: 'foe', ...this.foe(run), arrow: !this.near }
  }

  /** 화살표가 가리킬 자리. 곧게 갈 수 있거나 걸어갈 길이 없으면 갈 곳 그대로이고, 막혔으면 걸어갈 수 있는 길 쪽으로 같은 거리에 있는 자리다 */
  toward(run: Run, goal: Goal): Spot {
    const h = run.hero
    // 열린 터는 가운데 너머의, 걸을 수 없는 땅을 가리키기도 한다: 길은 가운데까지로 찾는다
    const { x, y } = goal.aim === 'end' ? this.lair(run) : goal
    const way = this.trail.way(h, { x, y })
    const turn = way ?? Math.atan2(goal.y - h.y, goal.x - h.x)
    const { was } = this
    const past = run.t - was.t
    // 막힌 동안에는 바늘처럼 돈다: 모퉁이를 스치거나 들어갔다 바로 나와도 홱 돌았다 돌아오지 않는다. 막 떴거나(한 장은 길어야 0.05초다) 가리키는 것이 바뀌었으면(적은 한 장에 이만큼 못 간다) 바로 그쪽을 본다
    const most = way !== undefined && past >= 0 && past < 0.1 && gap(was, { x, y }) < REACH ? SPIN * past : Infinity
    const off = Math.atan2(Math.sin(turn - was.turn), Math.cos(turn - was.turn))
    this.was = { x, y, t: run.t, turn: was.turn + Math.max(-most, Math.min(most, off)) }
    if (way === undefined) return goal
    const far = gap(h, goal)
    return { x: h.x + Math.cos(this.was.turn) * far, y: h.y + Math.sin(this.was.turn) * far }
  }

  private left(run: Run) {
    const { thor } = run
    if (!run.hasClass('thor') || !thor) return undefined
    return thor.bearer || this.won ? 0 : thor.left()
  }

  private lair(run: Run): Spot {
    const { x, y } = run.map.lairs[this.region - 1]!
    return { x, y }
  }
  /** 잎은 가리키지도 견주지도 않는다: 훑고 지나가는 것이라, 따라가면 길을 벗어나고 보일 때마다 끄면 갈 데를 잃는다 */
  private foe(run: Run): Spot & Pick<Goal, 'closer'> {
    return this.held(run.hero, run.foes.filter((f) => f.hp > 0 && f.kind !== 'bat')) ?? this.lair(run)
  }
  /** 이 가운데서 가리킬 적의 자리와, 그보다 가까운 적들. 가리키던 적을 두고 다른 적으로 바꾸는 것은 그것이 훨씬 가까울 때뿐이다 */
  private held(from: Spot, list: readonly Foe[]) {
    const [was, next] = [list.find((f) => f === this.mark), nearest(from, list)]
    const mark = (this.mark = was && gap(next!, from) >= gap(was, from) * HOLD ? was : next)
    return mark && { x: mark.x, y: mark.y, closer: list.filter((f) => gap(f, from) < gap(mark, from)) }
  }
}
