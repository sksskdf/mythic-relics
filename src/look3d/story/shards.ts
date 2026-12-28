import { Audio } from '../../audio/audio'
import { FIST_GUESS } from '../../data/fist'
import { clipAt, moved, PUNCHES, where, type Clip } from '../../dev/fist-clips'
import { BOOKS, GROWS } from '../../dev/grow-clips'
import type { GrowEvent, GrowView, RiseSpot } from '../../game/fist-cue'
import type { Run, RunEvent } from '../../game/run'
import { godOf, mateOf, PARTS, SEATS, seatsOf, type ShardGod, type ShardId } from '../../game/shards'
import { Danger } from '../danger'
import { Painter } from '../draw'
import { Feel } from '../feel'
import { FistLight } from '../fist-light'
import { Troupe, type Mask } from '../foes'
import { bakeHero, Hero, readHero, SIZE } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land, METER, viewOf } from '../land'
import { Marks } from '../marks'
import { Mover } from '../moves'
import { PACKS } from '../pack'
import { LastPages } from '../last-pages'
import { HIGH } from '../quality'
import { ShardArrows } from '../shard-arrows'
import { ShardBook } from '../shard-book'
import { ShardGround } from '../shard-ground'
import { LIGHT, type FistRun, type Framing } from '../shard-light'
import { Night, REGION } from '../start'
import { STAGE } from './film'
import '../hud.css'

/**
 * 땅에 솟은 조각과 책의 점검 페이지 (shards.html, #375 · #379): 조각과 책의 편 여덟(dev/grow-clips.ts)과 주먹의 편(dev/fist-clips.ts)을 이름으로 골라 틀고, 멈추고, 한 장씩 넘긴다.
 * 규칙은 돌리지 않는다. 편이 주는 세계 · 사건 · 모습을 데모(night.ts)의 부품에 같은 차례로 먹인다. 화면 표시는 데모의 스타일(hud.css)을 쓰고, 체력의 줄은 빈 막대다.
 *   ?clip=첫 셋, 묠니르&t=1.35   그 편의 그때에 멈춰 세운다
 *   ?place=좁은 목 23도          셋이 서는 자리를 바꾼다 (PLACES)
 *   ?ids=nike,hermes,aegis       셋의 유물을 바꾼다
 *   ?names=no · ?names=below     이름을 가린다, 모두 아래에 둔다
 *   ?held=mjolnir,aegis          책에 꽂힌 것을 바꾼다 (주먹의 편)
 *   ?gods=thor,hermes            「끝의 세 쪽」에서 된 신을 바꾼다. 비우면 하나도 안 된 판이다
 *   ?bare · ?bare=book           이 일의 것을 뺀다, 책만 뺀다: 빠르기와 셰이더의 수를 견줄 때
 *   ?wide=192px                  끝의 세 쪽을 담는 칸의 너비
 *   ?ripe=no                     신의 빛을 옮기기(painter.ripen) 앞의 셈으로 그린다: 첫 조각을 고르는 사람이 보는 그림이다
 * 찍는 스크립트(scripts/shards-shots.mjs)는 __night 와 __shards 를 부른다.
 */

/** 한 걸음. 편의 때는 걸음의 수로 센다 */
const STEP = 1 / 60
const NEAR = 1e-6
/** 다 튼 뒤 처음으로 돌아가기까지 (초) */
const REST = 0.6
/** 주먹이 나가기 앞에 그냥 서 있는 걸음: 몸짓과 앞 편의 빛이 다 가라앉는다 */
const IDLE = 90
/** 막 맞은 놈의 flash (run.ts hurtFoe) */
const STRUCK = 0.14

const CLIPS: readonly Clip[] = [...GROWS, ...PUNCHES]
const LAST = '끝의 세 쪽'
/** 모습이 없는 편(주먹의 편)의 책: 꽂은 차례대로 앉아 있다 */
const standing = (held: readonly ShardId[]): GrowView => {
  const seats = seatsOf(held)
  const [left, right] = [0, PARTS].map((n) => seats.find((s) => s.seat === n)?.id)
  const god = held.length === SEATS ? godOf(held) : null
  return { phase: 'away', t: 0, spots: [], seats, mate: !left ? null : god ? right! : left === 'nike' ? 'aegis' : mateOf(left), rim: 0.4, level: 3, god, big: null }
}
/** 셋이 서는 자리들: 주인공에게서 잰 규칙의 길이. from 이 있으면 숲의 그 자리에 선다. 뒤의 둘은 진짜 Rise(#365)가 거기서 놓는 그대로다 */
interface Place {
  name: string
  spots?: readonly (readonly [number, number])[]
  /** 편의 셋을 이만큼 돌린다 (도) */
  turn?: number
  from?: readonly [number, number]
}
const around = (r: number, ...degrees: number[]) => degrees.map((d) => [Math.cos((d * Math.PI) / 180) * r, Math.sin((d * Math.PI) / 180) * r] as const)
const PLACES: readonly Place[] = [
  { name: '편 그대로' },
  ...Array.from({ length: 23 }, (_, i) => ({ name: `${(i + 1) * 15}도 돌려`, turn: (i + 1) * 15 })),
  { name: '45도로 붙어', spots: around(61.4, 45, 90, 135) },
  { name: '좁은 목 23도', spots: [[88, -20], [72, -52], [40, -84]], from: [9904, 540] },
  { name: '동쪽 끝 17도', spots: [[-10, 93], [-26, 61], [-58, 45]], from: [11474, 427] },
]
/** 셋이 나오는 편을 그 자리와 유물로 바꾼다. 걷는 길은 집는 조각 쪽으로 돌린다 */
function placed(clip: Clip, { spots, turn = 0 }: Place, ids: readonly ShardId[]): Clip {
  const sets = [...clip.steps.flatMap((s) => s.events.flatMap((e) => (e.type === 'shardRise' ? [e.spots] : []))), ...clip.views.map((v) => v.view.spots)].filter((s) => s.length === 3)
  if (!sets.length || (!spots && !turn && !ids.length)) return clip
  const [c, n] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
  const move = (s: { x: number; y: number }, i: number) => (spots ? { x: spots[i]![0], y: spots[i]![1] } : { x: s.x * c - s.y * n, y: s.x * n + s.y * c })
  /** 편의 자리 하나가 셋 가운데 몇째인가 */
  const order = (x: number, y: number) => Math.max(0, ...sets.map((set) => set.findIndex((s) => s.x === x && s.y === y)))
  const swap = <T extends { id: ShardId; x: number; y: number }>(s: T): T => {
    const i = order(s.x, s.y)
    return { ...s, ...move(s, i), id: ids[i] ?? s.id }
  }
  const goal = sets[0]![2]!
  const next = move(goal, 2)
  const far = goal.x ** 2 + goal.y ** 2
  return {
    ...clip,
    walk: clip.walk.map((w) => ({ ...w, x: (next.x * (w.x * goal.x + w.y * goal.y)) / far, y: (next.y * (w.x * goal.x + w.y * goal.y)) / far })),
    steps: clip.steps.map((s) => ({ ...s, events: s.events.map((e) => (e.type === 'shardRise' ? { ...e, spots: e.spots.map(swap) } : e.type === 'shardTake' ? swap(e) : e)) })),
    views: clip.views.map((v) => ({ ...v, view: { ...v.view, spots: v.view.spots.map((s): RiseSpot => (v.view.spots.length > 1 ? swap(s) : s)) } })),
  }
}
/** 큰 몬스터의 가슴: 높이와, 주인공 쪽으로 나온 거리 (미터). 그리는 손이 가슴의 자리(foes.ts 의 core)를 주기 앞의 대신값이다 */
const CHEST = { up: 1.75, out: 0.9, grow: 1.7 }

async function open() {
  const q = new URLSearchParams(location.search)
  let dice = 304
  const { run: base } = new Night(() => (dice = (dice * 16807) % 2147483647) / 2147483647)
  const land = new Land(base.map, REGION)
  const kiln = new Kiln(1)
  kiln.go()
  const painter = new Painter(document.querySelector('canvas')!, HIGH)
  let lens = viewOf(innerWidth, innerHeight)
  const fit = () => {
    lens = viewOf(innerWidth, innerHeight)
    painter.pen = Marks.pen.value = lens.pen
    painter.resize(innerWidth, innerHeight, devicePixelRatio, lens.half)
  }
  fit()
  addEventListener('resize', () => (fit(), book?.resize()))
  const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
  for (const m of Object.values(lights)) painter.add(m.mesh)
  /** 이 일의 판들: 수를 견주려고 모아 둔다 */
  const mine: Parameters<Painter['add']>[0][] = []
  const paint = { add: (m: Parameters<Painter['add']>[0]) => (mine.push(m), painter.add(m)) }
  const pictures = q.get('bare') === '' ? null : { ground: new ShardGround(paint, land), arrows: new ShardArrows(paint, land) }
  const fist = new FistLight(painter, land)
  // 데모의 화면 표시(hud.ts)와 같은 자리: 책은 막대 위, 옛 책이 서던 데에 선다
  const hud = Object.assign(document.createElement('div'), { id: 'hud', className: 'first', innerHTML: '<div class="life"><div class="held"></div><div class="row"><b>&nbsp;</b><div><div class="bar"><i></i></div></div></div></div>' })
  document.body.append(hud)
  const book = q.has('bare') ? null : new ShardBook(hud.querySelector('.held')!)
  book?.show(1)
  const pages = new LastPages(hud)
  pages.root.style.cssText += `;position:absolute;left:50%;top:50%;width:${q.get('wide') ?? 'min(449px, 100vw - 48px, (100vh - 48px) * 204 / 124)'};transform:translate(-50%,-50%)`
  const gods = (q.get('gods') ?? 'thor').split(',').filter(Boolean) as ShardGod[]
  const troupe = new Troupe(painter, land)
  // 덩치의 탈은 첫 무리에 없어 따로 받는다: 안 받으면 염소로 선다
  const [woods, pack, parts] = await Promise.all([kiln.take(WOODS), kiln.take([...PACK, 'troll']), bakeHero(PACKS.book)])
  const forest = land.build(painter, (model, cap, casts) => painter.batch(woods.get(model)!, 'still', cap, casts))
  for (const [mask, b] of pack) troupe.join(mask as Mask, b)
  const hero = new Hero(painter, land, parts, PACKS.book)
  for (const b of hero.parts) painter.outline(b)
  await painter.warm()
  if (q.get('names') === 'no') document.head.append(Object.assign(document.createElement('style'), { textContent: '.shard-names { display: none }' }))
  if (q.get('ripe') !== 'no') await painter.ripen()

  const audio = new Audio()
  addEventListener('pointerdown', () => audio.unlock())
  addEventListener('keydown', () => audio.unlock())
  const danger = new Danger(land)
  let feel = new Feel(land, audio)

  // ===== 편 하나를 튼다 =====
  const o = land.at(0, 0)
  const ids = (q.get('ids')?.split(',') ?? []) as ShardId[]
  const place = PLACES.find((p) => p.name === q.get('place')) ?? PLACES[0]!
  /** 편의 (0, 0)이 놓이는 빈터 (규칙의 자리) */
  const [ox, oy] = place.from ?? [(STAGE.x - o.x) / METER, (STAGE.z - o.z) / METER]
  let clip = CLIPS[1]!
  const own = q.get('held')?.split(',') as ShardId[] | undefined
  let held: readonly ShardId[] = []
  /** 튼 걸음의 수. 편은 0에 시작한다 */
  let n = -1
  let run: Run & FistRun
  let view: GrowView
  const eye = { x: 0, z: 0 }
  let chest: { x: number; y: number; z: number } | null = null
  const seen = { still: false, nudge: 0, frames: 0 }
  let playing = true

  /** 편의 t 초의 세계를 규칙의 상태로 옮겨 담는다. 편을 통째로 옮기지 않는다: 주먹의 편은 걷는 길이 비어 주인공이 (0, 0)에 남는다 */
  const world = (t: number, struck: ReadonlySet<number>, was = run) => {
    const still = clipAt(clip, t)
    const { me, them, fires, up } = moved({ me: still.hero, them: still.foes, fires: still.shots, up: still.air }, ox, oy)
    view = moved(still.view ?? standing(held), ox, oy)
    const [x, y] = me
    const now = {
      hero: { ...base.hero, x, y, moving: !!was && Math.hypot(x - was.hero.x, y - was.hero.y) > 1e-4 },
      foes: them.map((f) => ({ aggro: true, wind: 0, dashT: 0, cd: 9, vx: 0, vy: 0, pack: 0, stone: 0, max: 1, speed: f.kind === 'runner' ? 44 : 34, ...f, flash: struck.has(f.id) ? STRUCK : f.flash })),
      bullets: fires.map(([x, y]) => ({ x, y, vx: 0, vy: 0, life: 9, dmg: 0 })),
      relics: {}, gems: [], teles: [], down: 0, thor: null, hasClass: () => false,
      fist: { book: held, god: null, air: up },
    }
    return Object.create(base, Object.fromEntries(Object.entries(now).map(([k, value]) => [k, { value }]))) as Run & FistRun
  }
  /** 큰 몬스터를 1.7배로 키우고 가슴의 자리를 잰다 (story/film.ts 의 troop) */
  const swell = () => {
    chest = null
    const b = view.big && (troupe as unknown as { bodies: Map<number, { x: number; z: number; size: number; huge?: boolean }> }).bodies.get(view.big.id)
    if (!b || !run.foes.some((f) => f.id === view.big!.id)) return
    if (!b.huge) Object.assign(b, { size: b.size * CHEST.grow, huge: true })
    const me = land.at(run.hero.x, run.hero.y)
    const far = Math.hypot(me.x - b.x, me.z - b.z) || 1
    chest = { x: b.x + ((me.x - b.x) / far) * CHEST.out, y: land.height(b.x, b.z) + CHEST.up, z: b.z + ((me.z - b.z) / far) * CHEST.out }
  }
  /** 그림에 한 걸음을 알린다 (night.ts 와 같은 차례) */
  const show = (events: RunEvent[], dt: number) => {
    hero.update(readHero(run, events, land), dt)
    troupe.update(run, events, dt)
    feel.update(run, events, dt)
    pictures?.ground.update(feel.shown as GrowEvent[], view, dt)
    pictures?.arrows.update(view, dt)
    fist.update(run, feel.shown, dt)
    book?.update(feel.shown, view, dt)
    pages.update(dt)
    for (const from of [pictures?.ground, book]) for (const [cue, rate] of from?.sounds.splice(0) ?? []) audio.play(cue, rate)
    swell()
    const at = land.at(run.hero.x, run.hero.y)
    const k = 1 - Math.exp(-dt * 9)
    eye.x += (at.x - eye.x) * k
    eye.z += (at.z - eye.z) * k
  }
  const step = () => {
    // 날이 닿으면 세상이 잠깐 멈춘다: 편의 때도 함께 선다
    if (feel.hold > 0) return void (feel.hold -= STEP)
    const [was, t] = [n * STEP, ++n * STEP]
    const told = clip.steps.filter((s) => s.t > was + NEAR && s.t <= t + NEAR)
    // 이번 걸음에 맞은 놈은 막 번쩍인 채여야 누가 맞았는지 안다 (feel.ts whose). 편은 맞은 때부터 줄어든 값을 준다
    const struck = told.flatMap((s) => s.events.flatMap((e) => (e.type === 'hit' ? clip.foes.filter((f) => Math.hypot(where(clip, f.id, s.t)[0] - e.x, where(clip, f.id, s.t)[1] - f.r - e.y) < NEAR) : [])))
    run = world(t + NEAR, new Set(struck.map((f) => f.id)))
    show(moved(told.flatMap((s) => s.events), ox, oy) as RunEvent[], STEP)
  }
  /** 처음으로 되감는다. 다시 일어설 때처럼 비우고, 주먹이 나가기 앞까지 서 있는다. 이어지는 것(몸짓의 때, 번개의 난수)도 처음으로 돌린다: 한 장 뒤로 가도 보던 그 장이 나온다 */
  const rewind = (next = clip) => {
    clip = placed(CLIPS.find((c) => c.name === next.name)!, place, ids)
    n = -1
    feel.numbers.clear()
    for (const old of document.querySelectorAll('body > canvas ~ [aria-hidden]:not(.shard-names)')) old.remove()
    feel = new Feel(land, audio)
    pictures?.ground.clear()
    pictures?.arrows.clear()
    fist.clear()
    book?.clear()
    pages.close()
    held = own && !clip.views.length ? own : clip.held
    run = world(-1, new Set())
    troupe.update(run, [{ type: 'revive', ...run.hero }], 0)
    Object.assign(hero, { mover: new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, PACKS.book) })
    hero.mover.face(Math.PI / 2)
    Object.assign(eye, land.at(run.hero.x, run.hero.y))
    for (let i = 0; i < IDLE; i++) show([], STEP)
    if (clip.name === LAST) pages.open(gods)
    book?.show(clip.name === LAST ? 0 : 1)
  }
  const draw = () => {
    const [cx, cz, { half }] = [eye.x, eye.z - 0.9, lens]
    const shake = feel.shake()
    const hard = Math.max(pictures?.ground.quake ?? 0, book?.quake ?? 0) ** 2 * 0.13
    shake.x += Math.sin(n * STEP * 91) * hard
    shake.z += Math.cos(n * STEP * 73) * hard
    const [lookX, lookZ] = [cx + shake.x, cz + shake.z]
    const near = (x: number, z: number) => Math.abs(x - cx) < half.x + 1 && Math.abs(z - cz) < half.z + 2.5
    forest.look(cx, cz, half)
    painter.flash = feel.flash(run)
    hero.draw()
    const { root } = hero.mover
    const body = { x: root.x * SIZE, y: root.y * SIZE, z: root.z * SIZE, yaw: root.yaw }
    troupe.draw(lights, cx, cz, half)
    const see: Framing = { at: (x, y) => land.at(x, y), cx: lookX, cz: lookZ, half }
    if (q.get('names') === 'below') for (const own of (pictures?.ground as unknown as { own: Map<string, { high?: boolean }> } | undefined)?.own.values() ?? []) own.high = false
    pictures?.ground.draw(see, chest, body)
    pictures?.arrows.draw(see, body)
    fist.draw(run, body)
    book?.draw(see)
    danger.draw(lights, run, run.foes, run.bullets, near)
    feel.draw(lights, run, near, body)
    feel.numbers.show(lookX, lookZ, half.x)
    for (const m of Object.values(lights)) m.send()
    painter.draw(lookX, lookZ)
    seen.frames++
  }

  // ===== 조작 줄 =====
  const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const [list, play, when] = [at<HTMLSelectElement>('clip'), at<HTMLButtonElement>('play'), at<HTMLInputElement>('when')]
  list.replaceChildren(...CLIPS.map((c) => new Option(c.name, c.name)))
  const spread = at<HTMLSelectElement>('spread')
  spread.replaceChildren(...PLACES.map((p) => new Option(p.name, p.name, false, p === place)))
  spread.onchange = () => {
    q.set('place', spread.value)
    q.set('clip', clip.name)
    location.search = q.toString()
  }
  const tell = () => {
    const t = Math.max(0, n * STEP)
    play.textContent = playing ? '멈춤' : '틀기'
    when.max = String(clip.long)
    when.value = String(t)
    at('now').textContent = `${t.toFixed(2)} / ${clip.long.toFixed(2)}초`
    if (list.value === clip.name && at('why').textContent) return
    list.value = clip.name
    at('why').textContent = clip.why
  }
  /** 그 편의 t 초로 간다. 뒤로 갈 때는 처음부터 다시 튼다 */
  const go = (name: string, t: number) => {
    const next = CLIPS.find((c) => c.name === name)
    if (!next) throw new Error(`없는 편: ${name}`)
    if (next.name !== clip.name || t < n * STEP - NEAR || n < 0) rewind(next)
    while (n * STEP < Math.min(t, clip.long) - NEAR) step()
    playing = false
    tell()
  }
  const turn = (by: number) => {
    rewind(CLIPS[(CLIPS.findIndex((c) => c.name === clip.name) + by + CLIPS.length) % CLIPS.length])
    playing = true
  }
  const one = (by: number) => go(clip.name, (n + by) * STEP)
  const flip = () => (playing = !playing)
  list.onchange = () => turn(CLIPS.findIndex((c) => c.name === list.value) - CLIPS.findIndex((c) => c.name === clip.name))
  play.onclick = flip
  at('back').onclick = () => one(-1)
  at('next').onclick = () => one(1)
  when.oninput = () => go(clip.name, Math.round(+when.value * 60) * STEP)
  const keys: Record<string, () => unknown> = { ' ': flip, ArrowLeft: () => one(-1), ArrowRight: () => one(1), ArrowUp: () => turn(-1), ArrowDown: () => turn(1), h: () => document.body.classList.toggle('bare') }
  addEventListener('keydown', (e) => {
    if (!keys[e.key]) return
    e.preventDefault()
    keys[e.key]!()
  })

  let [last, due] = [0, 0]
  const frame = (now: number) => {
    due += seen.still ? seen.nudge : playing ? Math.min(0.05, (now - last) / 1000) : 0
    last = now
    seen.nudge = 0
    for (; due > STEP - NEAR; due -= STEP) n * STEP > clip.long + REST ? rewind() : step()
    draw()
    tell()
    requestAnimationFrame(frame)
  }
  // 점검 스크립트가 읽는 것. __night 는 데모(night.ts)와 같은 이름이다
  Object.assign(window, {
    __night: { get run() { return run }, seen, painter, hero, lights, info: painter.info, governor: { feed: () => false, scale: 1 }, quality: HIGH, audio },
    __shards: { names: CLIPS.map((c) => c.name), places: PLACES.map((p) => p.name), clips: GROWS, all: CLIPS, books: BOOKS, book, last: pages, up: FIST_GUESS.rise + 2 * FIST_GUESS.stagger, go, draw, rewind, pictures, mine, LIGHT, get t() { return n * STEP } },
  })
  rewind(CLIPS.find((c) => c.name === q.get('clip')))
  // 데모가 검은 화면에서 하는 것처럼 뜰 모습 그대로 한 번 그려 보고 치운다
  for (const on of [true, false]) {
    pictures?.ground.rehearse(on)
    pictures?.arrows.rehearse(on)
    fist.rehearse(on)
    book?.rehearse(on)
    draw()
  }
  if (q.has('t')) go(clip.name, +q.get('t')!)
  at('desk').hidden = false
  requestAnimationFrame(frame)
}

open().then(
  () => (document.title = 'ok'),
  (e: unknown) => {
    console.error(e)
    document.title = 'bad'
  },
)
