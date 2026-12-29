import { Audio } from '../../audio/audio'
import { FIST_GUESS } from '../../data/fist'
import { clipAt, moved, PUNCHES, where, type Clip } from '../../dev/fist-clips'
import { GROWS } from '../../dev/grow-clips'
import type { Run, RunEvent } from '../../game/run'
import { godOf, SEATS } from '../../game/shards'
import { Danger } from '../danger'
import { Painter } from '../draw'
import { Feel } from '../feel'
import { FistLight } from '../fist-light'
import { Troupe, type Mask } from '../foes'
import { Glyphs } from '../glyphs'
import { Gods } from '../gods'
import { bakeHero, Hero, readHero, SIZE } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land, METER, viewOf } from '../land'
import { Marks } from '../marks'
import { Mover } from '../moves'
import { PACKS } from '../pack'
import { HIGH } from '../quality'
import { LIGHT, type FistRun } from '../shard-light'
import { Night, REGION } from '../start'
import { STAGE } from './film'

/**
 * 주먹에서 이어 터지는 빛의 점검 페이지 (fist.html, #364): 정해진 편(dev/fist-clips.ts)을 이름으로 골라 틀고, 멈추고, 한 장씩 넘긴다.
 * 규칙은 돌리지 않는다. 편이 주는 세계와 사건을 데모(night.ts)의 부품에 같은 차례로 먹인다: 맞은 티 · 멈칫 · 윤곽선이 데모에서 나오는 대로 나온다.
 *   ?clip=신 1&t=0.2   그 편의 그때에 멈춰 세운다
 *   ?ripe=no           옛 토르의 빛을 옮기기(painter.ripen) 앞의 셈으로 그린다: 자라는 판이 처음부터 끝까지 쓰는 셈이다
 *   ?big=0,3.5         큰 몬스터 하나를 나에게서 오른쪽으로 0m, 화면 아래로 3.5m에 세운다
 *   ?ghost=1           미리 나가는 주먹을 비치는 정도. 1이면 진짜 주먹과 같다
 *   ?chain=no          이어 터지는 유물과 거기 맞은 티를 뺀다: 주먹이 닿는 데만 보인다
 * 찍는 스크립트(scripts/fist-shots.mjs)는 __night 와 __fist 를 부른다.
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

const q = new URLSearchParams(location.search)
/** 이어 터지는 유물을 뺀 편. 거기 맞은 놈의 번쩍임은 hit 에서, 밀려난 걸음은 moves 에서 나오니 함께 뺀다 */
const bare = (clip: Clip): Clip => ({
  ...clip,
  steps: clip.steps.map((s) => ({ ...s, events: s.events.filter((e) => e.type !== 'fistBurst' && !(e.type === 'hit' && e.src.startsWith('fist'))) })),
  moves: clip.moves.filter((m) => m.over !== FIST_GUESS.shoved),
})
/** 주먹 서른다섯 편과, 마지막 조각을 꽂는 세 편 (신이 되는 둘과 안 되는 하나) */
const CLIPS: readonly Clip[] = [...PUNCHES, ...GROWS.filter((c) => c.steps.some((s) => s.events.some((e) => e.type === 'bigDown')))].map((c) => (q.get('chain') === 'no' ? bare(c) : c))
/** 아직 안 그리는 사건 */
const LATER: Readonly<Record<string, string>> = { shardRise: '조각', shardTake: '조각', shardSet: '조각' }
const later = (clip: Clip) => [...new Set(clip.steps.flatMap((s) => s.events).flatMap((e) => LATER[e.type] ?? []))]

async function open() {
  let dice = 304
  const { run: base } = new Night(() => (dice = (dice * 16807) % 2147483647) / 2147483647)
  const land = new Land(base.map, REGION)
  const kiln = new Kiln(1)
  kiln.go()
  const painter = new Painter(document.querySelector('canvas')!, HIGH)
  let view = viewOf(innerWidth, innerHeight)
  const fit = () => {
    view = viewOf(innerWidth, innerHeight)
    painter.pen = Marks.pen.value = view.pen
    painter.resize(innerWidth, innerHeight, devicePixelRatio, view.half)
  }
  fit()
  addEventListener('resize', fit)
  const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
  for (const m of Object.values(lights)) painter.add(m.mesh)
  /** 주먹의 빛을 담은 판들: 끄고 같은 장을 다시 재려고 모아 둔다 */
  const beams: Parameters<Painter['add']>[0][] = []
  /** 몸의 빛. 되감을 때마다 같은 판에 새로 그린다: 번개의 난수와 일렁이는 때도 처음으로 돌아간다 */
  let gods = new Gods(painter, land)
  const fist = new FistLight({ add: (m) => (beams.push(m), painter.add(m)) }, land)
  const troupe = new Troupe(painter, land)
  fist.high = troupe.high
  fist.veil = +(q.get('ghost') ?? fist.veil)
  // 덩치와 큰 몬스터의 탈은 첫 무리에 없어 따로 받는다: 안 받으면 보통 염소로 선다
  const [woods, pack, parts] = await Promise.all([kiln.take(WOODS), kiln.take([...PACK, 'troll', 'eliteGoat']), bakeHero(PACKS.book)])
  const forest = land.build(painter, (model, cap, casts) => painter.batch(woods.get(model)!, 'still', cap, casts))
  for (const [mask, b] of pack) troupe.join(mask as Mask, b)
  const hero = new Hero(painter, land, parts, PACKS.book)
  for (const b of hero.parts) painter.outline(b)
  await painter.warm()
  if (q.get('ripe') !== 'no') await painter.ripen()

  const audio = new Audio()
  addEventListener('pointerdown', () => audio.unlock())
  addEventListener('keydown', () => audio.unlock())
  const danger = new Danger(land)
  const fresh = () => Object.assign(new Feel(land, audio), { high: troupe.high })
  let feel = fresh()

  // ===== 편 하나를 튼다 =====
  const o = land.at(0, 0)
  /** 편의 (0, 0)이 놓이는 빈터 (규칙의 자리) */
  const [ox, oy] = [(STAGE.x - o.x) / METER, (STAGE.z - o.z) / METER]
  let clip = CLIPS[0]!
  /** 튼 걸음의 수. 주먹은 0에 나간다 */
  let n = -1
  let run: Run & FistRun
  const eye = { x: 0, z: 0 }
  const seen = { still: false, nudge: 0, frames: 0 }
  let playing = true
  const big = q.get('big')?.split(',').map((m) => +m / METER)

  /** 편의 t 초의 세계를 규칙의 상태로 옮겨 담는다. 편을 통째로 옮기지 않는다: 주먹의 편은 걷는 길이 비어 주인공이 (0, 0)에 남는다 */
  const world = (t: number, struck: ReadonlySet<number>, was = run) => {
    const { hero, foes, shots, air, view: grown } = clipAt(clip, t)
    const { me, them, fires, up } = moved({ me: hero, them: foes, fires: shots, up: air }, ox, oy)
    const [x, y] = me
    if (big) them.push({ id: 99, kind: 'elite', x: x + big[0]!, y: y + big[1]!, r: 10, hp: 1, flash: 0, core: { id: 'megingjord', part: 2 } })
    const now = {
      hero: { ...base.hero, x, y, moving: !!was && Math.hypot(x - was.hero.x, y - was.hero.y) > 1e-4 },
      foes: them.map((f) => ({ aggro: true, wind: 0, dashT: 0, cd: 9, vx: 0, vy: 0, pack: 0, stone: 0, max: 1, speed: f.kind === 'runner' ? 44 : 34, ...f, flash: struck.has(f.id) ? STRUCK : f.flash })),
      bullets: fires.map(([x, y]) => ({ x, y, vx: 0, vy: 0, life: 9, dmg: 0 })),
      relics: {}, gems: [], teles: [], down: 0, thor: null, hasClass: () => false,
      // 책은 그때의 모습에서 읽는다. 모습이 없는 편은 꽂고 시작한 그대로다
      fist: grown ? { book: grown.seats.map((s) => s.id), god: grown.god, air: up } : { book: clip.held, god: clip.held.length === SEATS ? godOf(clip.held) : null, air: up },
    }
    return Object.create(base, Object.fromEntries(Object.entries(now).map(([k, value]) => [k, { value }]))) as Run & FistRun
  }
  /** 그림에 한 걸음을 알린다 (night.ts 와 같은 차례) */
  const show = (events: RunEvent[], dt: number) => {
    hero.update(readHero(run, events, land), dt)
    troupe.update(run, events, dt)
    feel.update(run, events, dt)
    gods.update(run, feel.shown, dt)
    fist.update(run, feel.shown, dt)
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
    clip = next
    n = -1
    feel.numbers.clear()
    document.querySelector('canvas + [aria-hidden]')?.remove()
    feel = fresh()
    gods = new Gods({ add() {} }, land, gods['sheets'])
    fist.clear()
    run = world(-1, new Set())
    troupe.update(run, [{ type: 'revive', ...run.hero }], 0)
    Object.assign(hero, { mover: new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, PACKS.book), glyphs: new Glyphs() })
    hero.mover.face(Math.PI / 2)
    Object.assign(eye, land.at(run.hero.x, run.hero.y))
    for (let i = 0; i < IDLE; i++) show([], STEP)
  }
  const draw = () => {
    const [cx, cz, { half }] = [eye.x, eye.z - 0.9, view]
    const shake = feel.shake()
    const [lookX, lookZ] = [cx + shake.x, cz + shake.z]
    const near = (x: number, z: number) => Math.abs(x - cx) < half.x + 1 && Math.abs(z - cz) < half.z + 2.5
    forest.look(cx, cz, half)
    painter.flash = feel.flash(run)
    hero.draw()
    const { root } = hero.mover
    const body = { x: root.x * SIZE, y: root.y * SIZE, z: root.z * SIZE, yaw: root.yaw }
    troupe.draw(lights, cx, cz, half)
    gods.draw(run, body)
    fist.draw(run, body)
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
  list.replaceChildren(...CLIPS.map((c) => new Option(later(c).length ? `${c.name} (아직)` : c.name, c.name)))
  const tell = () => {
    const t = Math.max(0, n * STEP)
    play.textContent = playing ? '멈춤' : '틀기'
    when.max = String(clip.long)
    when.value = String(t)
    at('now').textContent = `${t.toFixed(2)} / ${clip.long.toFixed(2)}초`
    if (list.value === clip.name && at('why').textContent) return
    list.value = clip.name
    const wait = later(clip)
    at('why').replaceChildren(clip.why, ...(wait.length ? [' ', Object.assign(document.createElement('b'), { textContent: `아직: ${wait.join(' · ')}` })] : []))
  }
  /** 그 편의 t 초로 간다. 뒤로 갈 때는 처음부터 다시 튼다 */
  const go = (name: string, t: number) => {
    const next = CLIPS.find((c) => c.name === name)
    if (!next) throw new Error(`없는 편: ${name}`)
    if (next !== clip || t < n * STEP - NEAR || n < 0) rewind(next)
    while (n * STEP < Math.min(t, clip.long) - NEAR) step()
    playing = false
    tell()
  }
  const turn = (by: number) => {
    rewind(CLIPS[(CLIPS.indexOf(clip) + by + CLIPS.length) % CLIPS.length])
    playing = true
  }
  const one = (by: number) => go(clip.name, (n + by) * STEP)
  const flip = () => (playing = !playing)
  list.onchange = () => turn(CLIPS.findIndex((c) => c.name === list.value) - CLIPS.indexOf(clip))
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
    __night: { get run() { return run }, seen, painter, hero, lights, info: painter.info, governor: { feed: () => false, scale: 1 }, quality: HIGH, get gods() { return gods }, fists: fist, audio },
    __fist: { names: CLIPS.map((c) => c.name), punches: PUNCHES.map((c) => c.name), later: Object.fromEntries(CLIPS.map((c) => [c.name, later(c)])), go, draw, beams, LIGHT, get t() { return n * STEP } },
  })
  rewind(CLIPS.find((c) => c.name === q.get('clip')))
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
