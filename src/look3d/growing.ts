import type { Cue } from '../audio/audio'
import type { GrowFace, GrowNow } from '../game/fist-cue'
import type { ShardGod } from '../game/shards'
import type { ShardArrows } from './shard-arrows'
import type { ShardBook } from './shard-book'
import type { ShardGround } from './shard-ground'
import type { Framing, Stand } from './shard-light'

/**
 * 성장의 판에서 땅의 조각 · 짧은 화살표 · 책을 규칙에 잇는다. 부르는 차례는 night.ts 의 한 걸음을 따른다:
 * 규칙이 돈 바로 뒤에 hear, 맞은 티(feel)가 보일 것을 가른 뒤에 show, 몸을 그린 뒤에 draw.
 */

type Told = readonly { type: string }[]

/** 규칙에서 일어난 일이 주먹이 닿아 보일 때까지 이만큼(초)은 기다린다. 땅이 가슴의 조각을 쥐고 있는 것과 같다 (shard-ground.ts 의 HOLD) */
const LATE = 0.2
/** 움직임 줄이기를 켠 기기인가 */
export const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** 이 일이 세상을 얼마나 세우나 (초). 안 세우는 일은 0이다: 여섯 칸이 다 차도 신이 안 된 책은 싸움을 이어 간다. rites 는 세우는 일마다의 시간이다 */
export const riteOf = (e: { type: string; god?: ShardGod | null }, rites: Readonly<Record<string, number>>) => (e.type === 'bookGod' && !e.god ? 0 : (rites[e.type] ?? 0))

/**
 * 걷기 앞에 치르는 일의 차례: 신의 빛을 옮기고(ripen), 땅의 조각과 화살표와 책을 그려 보고(things), 주먹의 빛을 그려 본다(lights).
 * 옮기면 모든 빛의 셈이 새것으로 바뀌어 그 앞에 그려 본 것이 헛일이 되므로, 앞의 것이 끝나야 다음을 부른다.
 * 옮기지 못했어도 이어 간다: 늦게 옮기는 빛만 빠진 채 논다
 */
export async function prepare(ripen: () => Promise<unknown>, things: () => unknown, lights: () => unknown) {
  try {
    await ripen()
  } catch (e) {
    console.error(e)
  }
  await things()
  await lights()
}

export class Growing {
  /** 책은 화면 표시(hud.ts)가 선 다음에 놓인다 */
  book?: Pick<ShardBook, keyof ShardBook>
  /** 이번 걸음의 규칙. 읽을 때마다 새로 만들어지니 걸음에 한 번만 읽는다 */
  now: GrowNow
  /** 화면에 적을 레벨. 규칙의 것은 테두리가 차 보이기 앞에 오른다 */
  level: number
  /** 이번 장에 화면을 흔들 가장 센 세기. 책의 것은 걸음마다 0으로 돌아가서, 그릴 때 읽으면 놓친다. 장마다 부르는 쪽이 비운다 */
  quake = 0
  readonly sounds: [cue: Cue, rate: number][] = []
  /** 규칙에는 왔는데 아직 안 보인 일과, 기다린 시간 (초) */
  private readonly late = new Map<string, number>()
  /** 걸음을 더한 시간 (초) */
  private t = 0

  constructor(
    private readonly growth: Pick<GrowFace, 'now'>,
    private readonly ground: Pick<ShardGround, 'update' | 'draw' | 'clear' | 'rehearse' | 'quake' | 'sounds'>,
    private readonly arrows: Pick<ShardArrows, 'update' | 'draw' | 'clear' | 'rehearse'>,
  ) {
    this.now = growth.now
    this.level = this.now.level
  }

  private get all() {
    return [this.ground, this.arrows, ...(this.book ? [this.book] : [])]
  }
  /** 다음 걸음에 곱할 빠르기: 꽂은 뒤의 첫 주먹은 느리다 */
  get pace() {
    return this.now.pace
  }

  /** 규칙이 한 걸음 돌았다. 다시 일어섰으면 앞 목숨의 그림을 여기서 걷는다: 인트로의 무대가 레벨을 적기(night.ts 의 replay) 앞이다 */
  hear(events: Told) {
    this.now = this.growth.now
    for (const { type } of events) if (type === 'bigDown' || type === 'rimFull') this.late.set(type, 0)
    if (!events.some((e) => e.type === 'revive')) return
    this.late.clear()
    for (const p of this.all) p.clear()
    this.level = this.now.level
  }
  /** 보일 것(feel.shown)과 싸움의 dt 를 받는다. 땅은 맞은 티와 같은 시계로 가야 가슴의 조각을 제때 놓고, 책은 싸움과 함께 느려져야 첫 주먹이 끝나기 앞에 줄어들지 않는다 */
  show(shown: Told, dt: number) {
    const { now, ground, book } = this
    for (const [type, t] of this.late)
      if (t >= LATE - 1e-9 || shown.some((e) => e.type === type)) this.late.delete(type)
      else this.late.set(type, t + dt)
    if (!this.late.has('rimFull')) this.level = now.level
    ground.update(shown, now, dt)
    // 큰 몬스터가 아직 서 보이는데 조각은 벌써 놓여 있다: 화살표가 빈 땅을 가리키지 않게 한다
    this.arrows.update(this.late.has('bigDown') ? { ...now, phase: 'away', spots: [] } : now, dt)
    book?.update(shown, now, dt)
    this.t += dt
    this.quake = Math.max(this.quake, ground.quake, book?.quake ?? 0)
    this.sounds.push(...ground.sounds.splice(0), ...(book?.sounds.splice(0) ?? []))
  }

  /** 화면이 흔들리는 만큼 (미터) */
  shake() {
    const k = CALM ? 0 : this.quake ** 2 * 0.13
    return { x: Math.sin(this.t * 91) * k, z: Math.cos(this.t * 73) * k }
  }
  /** body 는 그려진 주인공이다. 아직 없으면 땅의 것은 그리지 않는다 */
  draw(eye: Framing, core: Parameters<ShardGround['draw']>[1], body?: Stand) {
    if (body) {
      this.ground.draw(eye, core, body)
      this.arrows.draw(eye, body)
    }
    this.book?.draw(eye)
  }

  rehearse(on: boolean) {
    for (const p of this.all) p.rehearse(on)
  }
}
