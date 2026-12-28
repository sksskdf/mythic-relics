import duel from '../assets/music/boss.mp3?url'
import { Audio } from '../audio/audio'
import { FIST_GUESS } from '../data/fist'
import { opening } from './address'
import { again } from './again'
import { graphics } from './card'
import { Painter, type Batch } from './draw'
import { breathe, chooseFace } from './faces'
import { Troupe, type Mask } from './foes'
import { Danger, Truth } from './danger'
import { Feel } from './feel'
import { Fill, FillBar } from './fill'
import { FistLight } from './fist-light'
import { Gods } from './gods'
import { CALM, Growing, prepare, riteOf } from './growing'
import { Awake, Crowd, invite, showResult } from './heavy'
import { bakeHero, Hero, readHero, SIZE } from './hero'
import { Hud } from './hud'
import { Bear } from './intro/bear'
import { Board } from './intro/board'
import { Loose, outlined, split } from './intro/loose'
import { reachOf, zoom } from './intro/inside'
import { TILT_SIN, type Eye } from './intro/script'
import { Sound } from './intro/sound'
import { Stage } from './intro/stage'
import { BEAR, Kiln, LATER, PACK, WOODS } from './kiln'
import { Land, METER, viewOf } from './land'
import { drawn, LastLook } from './last'
import { Marks, SHAPE, rehearse } from './marks'
import type { BakedBear } from './models/bear'
import type { Baked } from './models/clay'
import type { Rigged } from './models/doll'
import { HEARTH } from './models/wild'
import { packFrom } from './pack'
import { Pick } from './pick'
import { Governor, Meter, pickQuality } from './quality'
import { Relics } from './relics'
import { FALL, Sage } from './sage'
import { ShardArrows } from './shard-arrows'
import { ShardBook } from './shard-book'
import { ShardGround } from './shard-ground'
import { HELD, Night, REGION } from './start'

/**
 * 밤숲 데모(night.html)의 고리와 조작. 규칙은 지금 게임의 것(start.ts 가 감싼 Run)이고 여기서는 그리기만 한다.
 * 저장을 읽지도 쓰지도 않는다. ?autoplay 봇이 논다, ?thor 토르가 된 채로(?thor=hook 이면 그 유물까지 고른 채로) 시작한다, ?walls 막힌 칸을, ?truth 규칙이 맞았다고 셈하는 자리를 겹쳐 그린다,
 * 검은 화면에서 깨어나 곰과 싸우는 데서 시작한다. ?intro=bear 이면 조작이 넘어오는 데서, ?intro=no 이면 빈 책으로 성소에서. ?thor 와 ?heavy 에는 인트로가 없다,
 * ?book=mjolnir,aegis 책에 그 차례로 여섯까지(한 유물은 셋까지) 꽂고 성소에서 시작한다. 옛 유물도 인트로도 끝도 없고, ?book= 만 적으면 빈손이다 (?thor · ?heavy 와는 함께 쓰지 않는다),
 * 주소를 안 붙이면 떼를 쓰러뜨려 솟은 조각을 책에 꽂으며 자라는 판이다. ?thor · ?heavy · ?book 이면 꺼진다. ?grow=no 는 옛 흐름이다(?intro=no 이면 유물 셋을 지니고 시작한다),
 * ?q=high · ?q=low 화질, ?fps 1초마다의 빠르기, ?heavy 가장 붐비는 싸움보다 무거운 장면을 1분 돌리고 결과를 크게 적는다 (?heavy=tap 이면 화면을 누를 때까지 기다린다).
 * 그 결과의 「뜨는 데」는 주소를 연 때부터 걸을 수 있게 되기까지다. 나머지 몸은 그 뒤에도 뒤에서 빚고, 다 빚은 다음부터 1분을 잰다.
 */

/** 힘을 얻는 동안 세상이 멈춰 있는 시간 (초). 토르가 될 때는 번개가 내리치고 책이 떠올라 펼쳐질 때까지, 토르의 유물을 고르면 그 문양이 땅에 켜질 때까지, 책이 신이 되면 등의 책이 다 펼쳐질 때까지 */
const RITE = { fuse: 1.25, thorRelic: 0.7, bookGod: FIST_GUESS.calm }

/** 숲이 설 때까지 할 일의 몫: 처리기 둘에 묶은 크롬에서 걸린 시간(초)을 따랐다. stage 는 다 빚은 것을 무대에 올리는 일, stand 는 인트로가 없을 때 주인공만 세우는 일, small 은 숲을 이루는 하나하나, ripen 은 자라는 판에서 신의 빛을 옮기는 일이다 (어림값이다. 아직 재지 않았다) */
const SHARE: Record<string, number> & Record<'hero' | 'stage' | 'stand' | 'small' | 'ripen', number> = { hero: 2.8, stage: 2.4, stand: 0.4, small: 0.02, ripen: 1, bear: 2.4, goat: 0.3, wolf: 0.3, birch: 0.2, shrine: 0.5, crouch: 0.3, troll: 0.5, eliteGoat: 0.5, eliteTroll: 0.5, leafMask: 0.3 }

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const note = document.querySelector<HTMLElement>('#note')!
/** 주소 끝의 말. 주소 끝을 넘겨주지 않는 곳에 올릴 때는 페이지에 적어 둔 것을 쓴다 (scripts/night-pack.mjs). 둘 다 있으면 주소 끝이 먼저다 */
const asked = [location.search.slice(1), canvas.dataset.open].filter(Boolean).join('&')
const params = new URLSearchParams(asked)
const audio = new Audio()
/** 소리 파일은 숲이 선 뒤에 받는다(files): 장치만 먼저 켜고, 그때까지 받을 것을 모아 둔다. 지금 게임의 소리(audio.ts)는 고치지 않기로 해서 바깥에서 갈아 끼운다 */
const later: (() => void)[] = []
audio['load'] = (url) => new Promise((done) => later.push(() => void audio['load'](url).then(done)))
const files = () => {
  audio['load'] = Audio.prototype['load']
  for (const go of later.splice(0)) go()
}
/** 밤숲을 세우는 동안 얼굴을 고른다. 고를 때까지 주인공이 서지 않아 규칙도 돌지 않는다. 소리는 시작을 누르는 그 처리 안에서 깨운다: 아이폰은 나중에 깨우면 조용할 수 있다 */
const face = chooseFace(params, () => audio.unlock())

// ===== 조작: 글쇠와 화면 끌기 =====
// 글자가 아니라 글쇠의 자리로 읽는다: 한글 자판이 켜져 있어도 걷는다
const keys = new Set<string>()
/** 가려졌다 돌아온 뒤, 누를 때까지 세상을 세워 둔다 */
let away = false
/** 보다가 다른 데로 갔나. 처음부터 뒤에서 열린 탭은 떠난 것이 아니다 */
let left = false
document.addEventListener('visibilitychange', () => (left = document.hidden))
addEventListener('keydown', (e) => {
  keys.add(e.code)
  if (!e.altKey && !e.ctrlKey && !e.metaKey) away = false
})
addEventListener('keyup', (e) => keys.delete(e.code))
// 어디를 눌러도 깨운다: 누른 칸이 남아 화면을 덮고 있기도 하다. 소리 단추만 눌렀으면 아직 깨우지 않는다
addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('#sound')) away = false
})
/** 끄는 손가락: 누른 자리(o)와 지금 자리(p), 걷는 쪽 */
const drag = { id: -1, ox: 0, oy: 0, px: 0, py: 0, x: 0, y: 0 }
const drop = () => Object.assign(drag, { id: -1, x: 0, y: 0 })
const grab = (e: PointerEvent) => {
  Object.assign(drag, { id: e.pointerId, ox: e.clientX, oy: e.clientY, px: e.clientX, py: e.clientY, x: 0, y: 0 })
  canvas.setPointerCapture(e.pointerId)
}
/** 창을 떠나면 떼는 신호가 오지 않는다: 쥐고 있던 것을 모두 놓는다 */
const letGo = () => {
  keys.clear()
  drop()
}
addEventListener('blur', letGo)
canvas.addEventListener('pointerdown', (e) => {
  // 끌고 있는 손가락이 있으면 다른 손가락은 듣지 않는다. 떼는 신호를 놓친 손가락은 더 쥐고 있지 않으므로 새 손가락이 이어받는다
  if (drag.id >= 0 && drag.id !== e.pointerId && canvas.hasPointerCapture(drag.id)) return
  grab(e)
})
canvas.addEventListener('pointermove', (e) => {
  // 떼는 신호를 놓친 마우스: 눌린 단추가 없는데도 쥐고 있으면 마우스를 따라 혼자 걷는다
  if (e.pointerType === 'mouse' && !e.buttons && e.pointerId === drag.id) drop()
  // 끌던 손가락을 떼면 이미 닿아 있던 손가락이 이어받는다: 엄지를 바꿔 쥐어도 다시 댈 필요가 없다. 페이지가 켜지기 전부터 누르고 있던 손가락과 마우스도 그렇다
  if (drag.id < 0 && !away && (e.pointerType === 'touch' || e.buttons & 1)) grab(e)
  if (e.pointerId !== drag.id) return
  drag.px = e.clientX
  drag.py = e.clientY
  const dx = e.clientX - drag.ox
  const dy = e.clientY - drag.oy
  const d = Math.hypot(dx, dy)
  // 멀리 끌면 누른 자리가 따라온다: 방향을 바꿀 때 되돌아가지 않아도 된다
  if (d > 56) {
    drag.ox = e.clientX - (dx / d) * 56
    drag.oy = e.clientY - (dy / d) * 56
  }
  const k = d > 6 ? Math.min(1, d / 40) / d : 0
  drag.x = dx * k
  drag.y = dy * k
})
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  canvas.addEventListener(end, (e) => {
    if (e.pointerId === drag.id) drop()
  })
function moveInput() {
  // 누르기만 하고 끌지 않은 동안에는 글쇠로 걷는다
  if (drag.x || drag.y) return { x: drag.x, y: drag.y }
  const on = (...k: string[]) => (k.some((c) => keys.has(c)) ? 1 : 0)
  return { x: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), y: on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp') }
}

/** 브라우저가 두 장을 칠할 때까지. 가려진 탭은 칠하지 않으니 길어야 0.5초다 */
const painted = () => Promise.race([new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))), new Promise((done) => setTimeout(done, 500))])

/** 화면 위쪽에 크게 적는 줄 (?fps · ?heavy) */
function board() {
  const el = document.createElement('div')
  el.id = 'board'
  document.body.append(el)
  return el
}

async function open() {
  // 가장 오래 걸리는 주인공부터 맡긴다. 하나뿐이라 낮은 화질에서도 면을 줄이지 않는다: 점을 크게 모으면 책의 이음매가 벌어진다
  const load = packFrom(asked)
  const body = bakeHero(load, { head: face.head })
  // 받는 데(parts)는 그래픽의 이름을 기다린 뒤에 선다. 그 전에 실패해도 콘솔에 잡히지 않은 오류로 남지 않게 한다 (kiln.ts 와 같다)
  body.catch(() => {})
  const named = graphics()
  const { heavy, intro, start: from, lit } = opening(params)
  /** 인트로의 무대. 조작이 넘어온 뒤에도 곰과 싸움 카메라를 맡는다 */
  let stage: Stage | undefined
  /** 조작이 아직 넘어오지 않았다: 무대가 서기 전의 검은 화면과 대본. 싸움 곡도 조이스틱도, 돌아와 누르라는 그림도 없다 */
  const rolling = () => intro && (!stage || stage.filming)
  let screen: Board | undefined
  if (intro) {
    screen = new Board(() => stage?.skip())
    // 고르자마자 검은 화면이 되고, 거기서 숲이 다 서기를 기다린다. 글은 없다
    void face.chosen.then(() => {
      face.close()
      note.firstChild!.remove()
      note.className = 'bare'
    })
  }
  // 얼마나 남았는지 줄로 보인다: 가장 붐비는 장면을 재려면 모두를, 놀려면 주인공과 숲과 첫 무리만 기다린다. 카드의 이름을 기다리는 동안에도 누르면 바로 차오르게 여기서 만든다
  const first = [...WOODS, ...(intro ? [BEAR] : PACK), ...(heavy ? LATER : [])]
  const share = (name: string) => SHARE[name] ?? SHARE.small
  // 무대는 인트로에만 있다. 없을 때는 주인공을 세우고 셰이더를 맡기는 것만 남는다
  const fill = new FillBar(note, new Fill(SHARE.hero + (intro ? SHARE.stage : SHARE.stand) + (from.grow ? SHARE.ripen : 0) + first.reduce((sum, name) => sum + share(name), 0), performance.now() / 1000))
  void face.chosen.then(() => fill.begin())
  const card = await named
  const quality = pickQuality(params.get('q'), matchMedia('(pointer: coarse)').matches, card)
  const night = new Night(Math.random, from)
  // 현자의 모델이 다 올 때까지 터를 열지 않는다: 없으면 보이지 않는 것과 싸운다
  night.ready = false
  const { run } = night
  const kiln = new Kiln(quality.coarse, undefined, undefined, intro)
  const land = new Land(run.map, REGION, quality.litter)
  const parts = [body.then(() => fill.add(SHARE.hero)), ...first.map((name) => kiln.take([name]).then(() => fill.add(share(name))))]
  for (const p of parts) p.catch(broken)
  await breathe()
  // 워커가 빚는 동안 그릴 채비를 마친다
  const painter = new Painter(canvas, quality, params.has('walls') ? land.walls() : undefined)
  const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
  for (const m of Object.values(lights)) painter.add(m.mesh)
  await breathe()
  const troupe = new Troupe(painter, land)
  const gods = new Gods(painter, land)
  /** 책의 유물이 주먹에서 터지는 빛. 책이 없는 판에는 없다 */
  const fists = run.fist && new FistLight(painter, land)
  // 솟는 조각과 짧은 화살표는 처음 한 번 굽느라 붙든다: 그 앞뒤로 쉰다
  if (night.growth) await breathe()
  const grow = night.growth && new Growing(night.growth, new ShardGround(painter, land), new ShardArrows(painter, land))
  if (grow) await breathe()
  const sage = new Sage(painter, land, quality.coarse)
  const warm = painter.warm()
  const still = await kiln.take(WOODS)
  const forest = land.build(painter, (model, cap, casts) => painter.batch(still.get(model)!, 'still', cap, casts))
  let hero: Hero | undefined
  /** 책과 어깨끈의 테. 다시 시작해도 이어 쓴다 */
  let rims: ReturnType<typeof outlined>
  // 인트로의 소리는 여기(화면 쪽)에서 셈한다. 얼굴을 고르는 동안이라 하나마다 쉰다: 누른 얼굴이 묻히지 않게
  const sound = new Sound(audio)
  const tuned = intro && sound.bake(breathe)
  const dressed = Promise.all([body, intro && kiln.take([BEAR])]).then(([parts, beast]) => {
    if (beast) {
      const [torso, head, pack] = parts as [Rigged, Rigged, Rigged]
      hero = new Hero(painter, land, [torso, head, ...split(pack)], load)
      const book = new Loose(hero, (rims = outlined(painter, hero)))
      stage = new Stage({ painter, land, forest, hero, book, bear: new Bear(painter, land, beast.get(BEAR) as BakedBear), troupe, lights }, canvas.clientWidth / canvas.clientHeight)
      stage.fit(canvas.clientWidth / canvas.clientHeight, view.pen)
      fill.last()
      return painter.warm()
    }
    hero = new Hero(painter, land, parts, load)
    hero.update(readHero(run, [], land), 1 / 60)
    for (const b of hero.parts) painter.outline(b)
    if (!heavy) fill.last()
    return painter.warm()
  })
  /** 지금 나야 하는 곡을 튼다. 같은 곡이면 그대로 이어진다: 언제 바꿀지를 여기저기서 정하면, 현자와 싸우다 화면을 누르는 순간 달리는 곡으로 돌아가기도 한다 */
  const tune = () => {
    if (!audio['ctx']) return
    // 싸움 곡은 터가 열릴 때 미리 받고, 다 온 뒤에야 바꾼다: 음악을 바꾸는 쪽(audio.ts)은 앞 곡부터 끄고 받기를 기다려서, 느린 곳에서는 싸움이 조용하고 못 받으면 끝까지 조용하다
    if (night.guide.open) void audio['load'](duel)
    const song = night.song === 'boss' && !audio['buffers'].has(duel) ? 'run' : night.song
    audio.music(seen.result || rolling() || stage?.quiet ? null : song)
  }
  // 누를 때마다 깨운다: 휴대폰은 전화를 받거나 다른 앱에 갔다 오면 소리를 재운다. 만지는 화면은 손가락을 댈 때가 아니라 뗄 때 허락한다
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown'])
    addEventListener(type, () => {
      if (away) return
      audio.unlock()
      tune()
    })
  /** 소리를 통째로 재운다. 곡을 껐다 켜면(music) 받는 동안 다녀왔을 때 같은 곡이 두 겹으로 나온다. 지금 게임의 소리는 고치지 않기로 해서 안의 것을 바로 부른다 */
  const hush = () => void audio['ctx']?.suspend().catch(() => {})
  // 시작을 누를 때 못 깨웠어도 이미 누른 적이 있으면 여기서 깨운다. 그사이 가려졌으면 재워 둔다
  if (intro && navigator.userActivation?.hasBeenActive) {
    audio.unlock()
    if (document.hidden) hush()
  }
  const danger = new Danger(land)
  const feel = new Feel(land, audio)
  // 벼락과 별과 숫자가 날아가는 몸에 붙는다
  if (fists) fists.high = feel.high = troupe.high
  const hud = new Hud(audio, night.guide, night.told)
  feel.numbers.scale = night.told.life
  if (grow) {
    grow.book = new ShardBook(hud.shelf)
    hud.grow = grow
    night.guide.growth = night.growth
  }
  if (intro) hud.begin(0)
  else if (grow) hud.begin(1, 1, false)
  /** 옛 유물의 문양. 자라는 판에는 옛 유물이 없다 */
  const relics = grow ? undefined : new Relics(land, hud.shelf, hud.book)
  if (intro)
    void face.chosen.then(() => {
      screen!.rehearse()
      relics?.rehearse(HELD)
      pick.rehearse(true)
    })
  const truth = params.has('truth') ? new Truth(land) : undefined

  // 성소: 주인공이 일어나는 자리의 뒤쪽에 밑동이 서고, 그 앞에서 불이 탄다. 큰 모델이라 걷기 시작한 뒤에 빚는다
  const shrine = run.map.shrines[REGION]!
  const home = land.at(shrine.x, shrine.y)
  const TALL = 0.85
  home.z -= HEARTH[2] * TALL + 0.35
  let stump: Batch | undefined
  const campfire = (t: number) => {
    // 어둠 속에서 불이 붙으며 드러난다
    const k = Math.min(1, t / 0.8)
    if (stump && t < 1) {
      stump.tint.array.set([0.8 * k, 0.82 * k, 0.86 * k, 0.3])
      stump.send()
    }
    const z = home.z + HEARTH[2] * TALL
    const y = land.height(home.x, z)
    lights.ground.add({ x: home.x, y: y + 0.05, z, w: 4, h: 4, shape: [SHAPE.glow, 1.7, 4, 0], hue: [1.1, 0.5, 0.16], alpha: (0.5 + 0.06 * Math.sin(t * 9)) * k, near: 0.3 })
    lights.air.add({ x: home.x, y: y + 0.75, z, w: 0.42 * k, h: 0.7 * k, shape: [SHAPE.flame, t % 60, 0.6, 0], hue: [1, 1, 1], near: 0.3 })
  }
  /** 책을 끼기 전에는 성소의 밑동을 세우지 않는다: 곰이 걸어오는 자리다. 화면 밖으로 나간 뒤에 세운다 */
  let kept: Baked | undefined
  const settle = (name: string, b: Baked) => {
    if (name !== 'shrine') return troupe.join(name as Mask, b)
    if (run.prelude) return void (kept = b)
    kept = undefined
    stump = painter.batch(b, 'still', 1, true)
    stump.next()
    stump.mesh.instanceMatrix.array.set([TALL, 0, 0, 0, 0, TALL, 0, 0, 0, 0, TALL, 0, home.x, land.height(home.x, home.z) - 0.05, home.z, 1])
  }
  /** 「처음부터」: 무대를 새로 세우고 조작이 넘어오는 데서 다시 시작한다. 책은 다시 곰의 짚 속에 있고, 성소는 다시 숨는다 */
  const replay = () => {
    stage = stage!.again((hero) => new Loose(hero, rims))
    if (stump) stump.mesh.visible = false
    // 대본이 도는 동안에는 막대를 새로 적지 않는다: 앞 판의 수가 비치지 않게 여기서 적는다
    hud.tally(run)
  }
  // 주인공과 첫 무리가 서기 전에는 숲만 보이고 규칙은 돌지 않는다. 토르인 채로 시작하면 그 빛까지 기다린다
  // 인트로는 고르는 화면이 다 걷힌 뒤에(0.5초) 잇는다: 곰과 넓은 땅을 미리 그리느라 멎는 것이 검은 화면에 묻힌다
  // 자라는 판은 조각과 화살표와 책도 그 막 뒤에서 뜰 모습 그대로 그려 본다. 무대가 서면 놀기 앞까지 frame() 은 아무것도 그리지 않으므로 여기서 바로 그린다
  // 신의 빛은 그 앞에 옮기고, 주먹의 빛은 그 뒤에 그려 본다 (growing.ts 의 prepare)
  const ready = (things: () => unknown) => prepare(() => painter.ripen().finally(() => fill.add(SHARE.ripen)), things, () => practice(fists!))
  const tried = intro && grow && Promise.all([face.chosen, warm]).then(() =>
    ready(() => {
      grow.rehearse(true)
      grow.draw({ at: (x, y) => land.at(x, y), cx: eye.x, cz: eye.z, half: view.half }, null, { x: eye.x, y: land.height(eye.x, eye.z), z: eye.z, yaw: 0 })
      painter.draw(eye.x, eye.z)
      return painted()
    }),
  )
  // 인트로가 없으면 덮어 줄 막이 없다: 조각과 화살표와 책은 그려 보지 않는다
  const plain = !intro && grow && warm.then(() => ready(() => {}))
  const dark = intro && Promise.all([tuned, tried, face.chosen.then(() => new Promise((done) => setTimeout(done, 550)))])
  Promise.all([intro ? undefined : kiln.take(PACK), warm, dressed, lit && warm.then(() => painter.ripen()).then(() => fists && practice(fists)), dark, plain])
    .then(async ([pack]) => {
      for (const [name, b] of pack ?? []) settle(name, b)
      if (stage) {
        stage.prime()
        screen!.begin()
        relics?.rehearse([])
        pick.rehearse(false)
        grow?.rehearse(false)
        // 숲이 서기를 기다리는 동안 이미 검었다: 대본의 검은 첫머리를 또 보이지 않고 곧장 밝아진다
        stage.dawn()
        // 막대가 떠오르기 전에 레벨과 체력을 적어 둔다
        hud.tally(run)
        if (params.get('intro') === 'bear') stage.skip()
      }
      seen.ready = performance.now()
      files()
      // 세우는 동안 다른 데로 갔으면 돌아와 누를 때까지 세워 둔다
      if (left && !auto && !intro) away = true
      face.close()
      if (!heavy) {
        // 대본의 첫머리가 아직 검은 동안 마저 차고 사라진다: 줄을 채우려고 기다리게 하지 않는다
        if (stage) void fill.end().then(() => note.remove())
        else note.remove()
        hud.wake()
      }
      kiln.go()
      const rest = [...(intro ? PACK : []), ...LATER].map((name) => kiln.take([name]).then((m) => settle(name, m.get(name)!)))
      if (heavy) await Promise.all(rest)
      // 놀 때는 하나를 못 빚어도 이어 간다: 가까운 탈이 대신 선다
      else for (const r of await Promise.allSettled(rest)) if (r.status === 'rejected') console.error(r.reason)
      // 현자는 맨 나중에 빚는다: 터에 닿기 전까지만 오면 되고, 먼저 빚으면 첫 판이 그만큼 늦게 열린다. 통신이 끊겨 못 받았으면 이어질 때까지 쉬었다가 다시 받는다
      const lord = () => {
        busy = true
        return sage.load()
      }
      const missed = (e: unknown) => {
        busy = false
        console.error(e)
      }
      if (!heavy) await again(lord, missed)
      night.ready = true
      busy = false
      if (!heavy) return
      note.remove()
      hud.wake()
      const start = () => (waiting = false)
      if (params.get('heavy') === 'tap') invite(text!, canvas, start)
      else start()
    })
    .catch(broken)

  let view = viewOf(canvas.clientWidth, canvas.clientHeight)
  let size = ''
  /** 캔버스의 지금 크기에 맞춘다. 그대로면 false */
  const fit = () => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight]
    const now = [w, h, devicePixelRatio].join()
    if (now === size || !w || !h) return false
    size = now
    view = viewOf(w, h)
    run.spawnRadius = view.spawn
    night.half = { x: view.half.x / METER, y: view.half.z / METER }
    painter.pen = Marks.pen.value = view.pen
    stage?.fit(w / h, view.pen)
    painter.resize(w, h, devicePixelRatio, view.half)
    grow?.book?.resize()
    return true
  }
  fit()
  /** 크기가 바뀐 것 같다. 여기서 바로 고치면 지워진 그림이 한 장 보이므로 다음 장을 그리기 바로 앞에서 맞춘다 */
  let stale = false
  const resized = () => {
    stale = true
    // 결과가 나온 뒤에는 그리기를 멈췄다: 한 장만 다시 그린다
    if (seen.result) requestAnimationFrame(frame)
  }
  // 휴대폰을 돌리면 resize 가 옛 크기로 먼저 온다. 배율만 바뀌면 캔버스의 크기는 그대로라 둘 다 듣는다
  new ResizeObserver(resized).observe(canvas)
  addEventListener('resize', resized)

  const governor = new Governor()
  const crowd = heavy ? new Crowd() : undefined
  if (crowd) painter.add(crowd.lights)
  const text = crowd || params.has('fps') ? board() : undefined
  let meter = new Meter()
  let started = 0
  /** 모두 빚을 때까지, tap 이면 화면을 누를 때까지 규칙도 재기도 기다린다. 적은 처음 이만큼(초)만 움직여 자리에 서고(이때 모델이 그래픽 카드로 올라간다), 주인공은 서서 숨을 쉰다 */
  let waiting = heavy
  let pose = 0.6
  const awake = new Awake()
  const label = () => `${quality.name} ×${governor.scale}`
  /** 빠르기를 적는다. ?heavy 는 1분이 지나면 결과를 남기고 멈춘다 */
  const measure = (now: number) => {
    if (!text || !seen.ready || waiting || seen.result) return
    // 적을 처음 올려 보내는 동안은 재지 않는다
    if (!started) {
      started = now
      if (crowd) void awake.hold()
    }
    if (now - started < 1500) return
    const second = meter.tick(now)
    if (!second) return
    text.textContent = `${crowd ? `${meter.seconds.length}/60초 · ` : ''}${second.fps.toFixed(0)}장 · 느린 5% ${second.slow.toFixed(0)}ms · ${label()}${!crowd || awake.held ? '' : '\n화면이 어두워지려 하면 살짝 누르세요'}`
    if (!crowd || meter.seconds.length < 60) return
    const r = meter.report()
    seen.result = { ...r, seconds: meter.seconds.map(Math.round).join(' '), scale: governor.scale, quality: quality.name, open: Math.round(seen.ready) }
    showResult(text, { ...r, open: seen.ready }, `화질 ${label()} · ${innerWidth}×${innerHeight} ×${+devicePixelRatio.toFixed(2)} · ${card || '그래픽 이름을 알려 주지 않음'}`)
    tune()
    awake.drop()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hush()
      letGo()
      // 고르는 창이 떠 있으면 세상이 이미 멈춰 있다
      if (!auto && !rolling() && seen.ready && !night.asking && !night.over) away = true
    } else if (auto || rolling()) void audio['ctx']?.resume()
    // 가려져 있던 틈은 느린 것이 아니다. ?heavy 는 처음부터 다시 잰다
    meter = new Meter()
    started = 0
    governor.rest()
    if (text && crowd && !waiting && !seen.result) text.textContent = '화면이 가려져서 처음부터 다시 잽니다'
  })

  const eye = land.at(run.hero.x, run.hero.y)
  const auto = params.has('autoplay') || heavy
  const pick = new Pick(night, audio, auto)
  /** 힘을 얻는 순간의 남은 시간. 규칙과 적은 멈추고 주인공과 빛만 움직인다 */
  let rite = 0
  /** 그 멈춤을 책이 신이 된 것이 걸었나. 그때의 어둠은 땅의 것(shard-ground.ts)이 그린다: 화면까지 어둡게 하면 두 겹이 된다 */
  let crowned = false
  let last = performance.now()
  /** 모닥불의 시각. 규칙이 멈춰 있어도 탄다 */
  let glow = 0
  /** 걷기 시작한 뒤에도 뒤에서 빚거나 옮기는 중이다. 그동안 끊긴 것은 기기가 느린 것이 아니다 */
  let busy = true
  /** 토르의 빛을 그릴 채비가 되었나. 느린 기기에서는 옮기는 동안 화면이 자꾸 멎으므로, 첫 유물을 줍고 고르느라 세상이 멈춘 동안에 한다. 자라는 판은 걷기 앞에 옮겨 둔다 (growing.ts 의 prepare) */
  let gold: 'no' | 'soon' | 'yes' = lit ? 'yes' : 'no'
  if (grow) gold = 'yes'
  const ripen = async () => {
    gold = 'soon'
    // 옮기지 못했어도 이어 간다: 토르가 되는 순간에 영영 멎는 것보다 빛이 빠지는 편이 낫다
    await painter.ripen().catch((e) => console.error(e))
    gold = 'yes'
  }
  /** 걷기 전에 그림이 달라졌다: 숲이나 주인공이 왔다 */
  let fresh = false
  void warm.then(() => {
    // 인트로에서는 빛과 그늘을 한참 뒤에야 처음 그린다. 고르는 화면이나 검은 막에 덮여 있는 지금 그려 본다
    if (intro) rehearse(lights, eye.x, eye.z, () => painter.draw(eye.x, eye.z))
    fresh = true
  }, broken)
  void dressed.then(() => (fresh = true), broken)
  /** 주먹의 빛을 모두 켠 채 한 장 그려 보고 치운다 (marks.ts 의 rehearse). 신의 빛까지 옮긴 셈으로 놀므로 그것이 다 옮겨진 다음이다 */
  const practice = (fists: FistLight) => {
    fists.rehearse(true)
    fists.draw(run)
    rehearse(lights, eye.x, eye.z, () => painter.draw(eye.x, eye.z))
    fists.rehearse(false)
    fists.draw(run)
    fresh = true
  }
  /** 점검 스크립트가 그림을 멈춰 세우고(still), 정한 만큼씩 나아가게 한다(nudge 초). quake 는 자라는 판에서 이번 장을 흔든 세기, gaps 는 ?fps 로 열었을 때 0.1초 넘게 끊긴 자리들이다 */
  const seen = { still: false, nudge: 0, gaps: [] as string[], frames: 0, kills: 0, ready: 0, quake: 0, result: null as null | Record<string, number | string> }
  /** 이긴 순간의 카메라 */
  const goodbye = new LastLook()
  /** 싸움 카메라가 보는 자리 */
  let sight: Eye | undefined
  /** 방금 성소에서 일어나 화면이 옮겨 갔다: 그 장에는 성소를 눈앞에 세워도 된다 */
  let cut = false
  /** 인트로의 화면 표시를 놓는다 */
  const show = (at: Eye, dt: number) => {
    const board = stage!.view(run, at, innerWidth, innerHeight)
    screen!.put(board, dt, drag.id >= 0 && !stage!.filming ? { x: drag.ox, y: drag.oy } : null)
    hud.begin(board.hud, board.menu, run.prelude)
  }
  const frame = (now: number) => {
    const gap = now - last
    // 채비가 덜 됐는데 벌써 메긴교르드를 골랐으면 누른 창을 둔 채로 마저 될 때까지 기다린다: 번개가 없는 채로 토르가 되지 않게
    let dt = seen.still ? seen.nudge : seen.result || away || (gold !== 'yes' && run.relics.megingjord) ? 0 : Math.min(0.05, gap / 1000)
    last = now
    seen.nudge = 0
    if (text && seen.ready && gap > 100) seen.gaps.push(`${gap.toFixed(0)}ms ${stage?.scene ?? '밤숲'} ${(stage?.film.t ?? run.lifeT).toFixed(1)}초`)
    if (!auto) hud.stick(rolling() ? { ...drag, id: -1 } : drag)
    // 걷기 전에는 달라진 것이 있을 때만 그린다: 가만히 있는 숲을 매 장 그리면 빚는 일꾼의 처리기를 빼앗는다
    if (!seen.ready && !fresh && !(stale && seen.frames)) return void requestAnimationFrame(frame)
    fresh = false
    if (stale) {
      stale = false
      if (fit()) governor.rest()
    }
    // 베기가 닿거나 크게 맞으면 세상이 잠깐 멈춘다
    if (feel.hold > 0) {
      feel.hold -= dt
      // 책이 신이 되어 다가가는 동안에는 멎지 않는다: 꽂히기 바로 앞의 주먹이 닿으면 카메라가 네 장 선다. 멎음은 그사이에 흘러 없어진다
      if (!(crowned && rite > 0)) dt = 0
    }
    if (seen.ready && dt > 0) {
      // 60장 화면의 한 장은 16.7ms로 적힌다: 여유를 두지 않으면 세 장에 두 장은 규칙을 두 번 돈다
      const steps = Math.max(1, Math.ceil(dt * 60 - 0.1))
      if (grow) grow.quake = 0
      for (let i = 0; i < steps; i++) {
        let h = dt / steps
        if (stage?.filming) {
          // 대본이 도는 동안 규칙은 서 있다. 넘어오는 걸음에서는 대본이 쓰고 남은 시간만큼 규칙이 나아간다
          h = stage.play(h)
          sound.hear(stage.score)
          if (stage.filming) continue
          screen!.over()
          sight = stage.film.eye
          if (h <= 0) continue
        }
        // 꽂은 뒤의 첫 주먹은 느리다: 앞 걸음의 규칙이 정해 둔 빠르기다. 땅과 책도 함께 느려져, 마지막 유물이 터질 때까지 책이 커져 있다
        if (grow) h *= grow.pace
        rite = Math.max(0, rite - h)
        const events = waiting || rite > 0 ? [] : night.step(h, auto ? night.botMove() : moveInput())
        if (events.some((e) => e.type === 'revive')) fists?.clear()
        grow?.hear(events)
        // 재는 동안에는 창을 띄우지 않는다: 세상이 멈춘 장은 가벼워서 빠르기가 부풀려진다
        if (crowd && night.asking) night.pick(night.botPick())
        if (crowd && run.thor!.relic !== crowd.relic) run.choose({ id: 'thor', thor: crowd.relic, level: 0, synergy: null })
        for (const e of events) {
          const stop = crowd ? 0 : riteOf(e, RITE)
          if (stop) [rite, crowned] = [stop, e.type === 'bookGod']
        }
        if (stage && events.some((e) => e.type === 'revive')) {
          if (run.prelude) replay()
          else cut = true
        }
        if (stage && !stage.filming) {
          stage.fight(run, night.found!, events, h)
          sound.hear(stage.score)
          for (const [cue, rate] of stage.gift.sounds.splice(0)) audio.play(cue, rate)
        }
        if (!stage?.filming) hero?.update(readHero(run, events, land), h)
        if (waiting && (pose -= h) < 0) continue
        const more = crowd?.step(h, run.hero, { x: view.half.x / METER, y: view.half.z / METER })
        const all = more ? [...events, ...more] : events
        troupe.update(run, all, rite > 0 || night.still ? 0 : h * run.slow, crowd && [...run.foes, ...crowd.foes], h)
        feel.update(run, all, h)
        gods.update(run, feel.shown, h)
        fists?.update(run, feel.shown, h)
        sage.update(run, feel.shown, rite > 0 || night.still ? 0 : h, h)
        // 이기면 현자가 허물어지는 동안 세상이 멈춘다
        if (events.some((e) => e.type === 'victory')) rite = FALL.fly
        if (events.some((e) => e.type === 'victory')) crowned = false
        relics?.update(run, feel.shown, h)
        if (grow) {
          grow.show(feel.shown, h)
          if (feel.shown.some((e) => e.type === 'rimFull')) hud.hop()
          for (const [cue, rate] of grow.sounds.splice(0)) audio.play(cue, rate)
          seen.quake = grow.quake
        }
        truth?.update(all, h)
        hud.update(events, stage ? stage.head(sight!, innerWidth, innerHeight) : { x: innerWidth / 2, y: innerHeight * 0.43 }, h, night.still)
        for (const e of events) if (e.type === 'kill') seen.kills++
      }
      // 대본이 도는 동안, 그리고 곰이 무너지고 책 메뉴가 떠오르기까지는 곡이 없다
      tune()
      hud.dim((rite > 0.25 && !crowned) || run.reveal > 0)
      if (!crowd) pick.update(dt)
      // 창이 뜬 다음이 아니라 유물을 주워 빛기둥이 설 때부터 한다: 창이 뜨자마자 고른 사람이 1초 넘게 기다렸다
      if (night.still && !night.carves && gold === 'no') void ripen()
      // 멈춘 세상의 장으로는 화질을 재지 않는다: 가벼운 줄 알고 크기를 올려 두면, 고르고 돌아온 싸움을 버거운 크기로 몇 초씩 한다
      if (!waiting && !busy && !night.still && rite <= 0 && gold !== 'soon' && governor.feed(gap)) painter.rescale(governor.scale)
    }

    if (stage?.filming) {
      // 대본의 장면은 대본이 다 그린다. 현자는 그사이에 오므로, 여기서도 불러 보이지 않게 미리 올려 둔다
      if (seen.ready) {
        sage.draw(lights, run)
        stage.film.draw()
        show(stage.film.eye, dt)
        seen.frames++
      }
      hud.away(away)
      return void requestAnimationFrame(frame)
    }
    // 카메라는 조금 늦게 따라가고, 성소로 돌아갈 때는 바로 옮긴다
    const at = land.at(run.hero.x, run.hero.y)
    const k = Math.hypot(at.x - eye.x, at.z - eye.z) > 6 ? 1 : 1 - Math.exp(-dt * 9)
    eye.x += (at.x - eye.x) * k
    eye.z += (at.z - eye.z) * k
    // 이번 장에 보는 자리와 보이는 넓이의 반: 숲 · 적 · 숫자 · 표지가 모두 이것을 쓴다. 발이 아니라 몸이 화면 가운데에 오게 한다
    let usual: Eye = { x: eye.x, z: eye.z - 0.9, wide: view.half.x }
    const aspect = view.half.x / view.half.z / TILT_SIN
    const { act, t } = sage.motion
    if (act === 'fall') usual = goodbye.at(t, usual, { ...at, y: land.height(at.x, at.z) }, sage.motion.lies(at), aspect)
    // 책이 신이 되어 세상이 선 동안에는 다가간다. 그리는 넓이만이다: 규칙이 읽는 넓이(view)는 그대로여서 온 화면의 힘이 닿는 데가 안 바뀐다
    const plain = usual.wide
    if (crowned) usual = { ...usual, wide: drawn(FIST_GUESS.calm - rite, plain, CALM) }
    /** 다가가지 않은 넓이의 반. 그림자는 그동안에도 이만큼 덮는다: 넓이를 따라 바뀌면 그림자의 결이 장마다 떤다 */
    const whole = { x: plain, z: plain / aspect / TILT_SIN }
    let [cx, cz] = [usual.x, usual.z]
    let half: typeof view.half
    const shake = feel.shake()
    if (!stage) half = zoom(painter, usual.wide, aspect, reachOf(whole))
    else {
      sight = stage.look(run, night.found!, usual, dt)
      ;[cx, cz, half] = [sight.x, sight.z, stage.lens(sight, reachOf(whole))]
      const more = stage.shift(sight)
      shake.x += more.x
      shake.z += more.z
    }
    if (grow) {
      const more = grow.shake()
      shake.x += more.x
      shake.z += more.z
    }
    const [lookX, lookZ] = [cx + shake.x, cz + shake.z]
    /** 화면 끝의 표지와, 성소를 세울지, 모닥불의 땅 빛을 켤지는 다가가지 않은 넓이로 본다: 밀려난 것을 가리키는 화살표가 새로 뜨거나, 넓어질 때 성소가 갑자기 서 있거나, 걸친 불빛이 툭 꺼지지 않게 */
    const open = usual.wide === plain ? half : whole
    forest.look(cx, cz, half)

    painter.flash = feel.flash(run)
    stage?.draw(lights)
    hero?.draw()
    // 그려진 몸은 규칙의 자리를 조금 늦게 따라간다: 몸에 붙은 빛과 베기는 이 자리에 맞춘다
    const root = hero?.mover.root
    const body = root && { x: root.x * SIZE, y: root.y * SIZE, z: root.z * SIZE, yaw: root.yaw }

    const near = (px: number, pz: number, by = half) => Math.abs(px - cx) < by.x + 1 && Math.abs(pz - cz) < by.z + 2.5
    if (!run.prelude && (cut || !near(home.x, home.z, open))) {
      if (kept) settle('shrine', kept)
      else if (stump && !stump.mesh.visible) stump.mesh.visible = true
    }
    cut = false
    troupe.draw(lights, cx, cz, half)
    // 가슴의 조각은 방금 그린 몸에 붙는다
    grow?.draw({ at: (x, y) => land.at(x, y), cx: lookX, cz: lookZ, half }, troupe.core, body)
    gods.draw(run, body)
    fists?.draw(run, body)
    relics?.draw(lights)
    // 예고의 테가 땅에서 솟는 뿌리와 바위 위에 온다
    sage.draw(lights, run, body)
    danger.draw(lights, run, crowd ? [...run.foes, ...crowd.foes] : run.foes, crowd ? [...run.bullets, ...crowd.bullets] : run.bullets, near)
    feel.draw(lights, run, near, body)
    feel.numbers.show(lookX, lookZ, half.x)
    if (stump?.mesh.visible && near(home.x, home.z, open)) campfire((glow += dt))
    truth?.draw(lights, run)
    for (const m of Object.values(lights)) m.send()
    hud.draw(run, (px, py) => land.at(px, py), cx, cz, open)
    if (sight) show(sight, dt)
    hud.away(away)
    if (crowd) {
      crowd.lights.visible = !waiting
      crowd.shine(cx, cz, half, painter.facing)
    }
    painter.draw(lookX, lookZ)
    seen.frames++
    measure(now)
    if (!seen.result) requestAnimationFrame(frame)
  }
  // 점검 스크립트가 읽는 것
  Object.assign(window, { __night: { night, run, seen, painter, get hero() { return hero }, lights, hud, info: painter.info, governor, quality, gods, fists, relics, sage, pick, audio, sound, feel, grow, get stage() { return stage } } })
  requestAnimationFrame(frame)
}

/** 열지 못했다. 그릴 수 있는 브라우저라면 파일을 받지 못한 것이다: 다시 여는 단추를 보인다 (night.html) */
function broken(e: unknown) {
  console.error(e)
  const { classList } = document.documentElement
  // 여럿이 한꺼번에 실패하기도 한다. 걷기 시작한 뒤에는 덮지 않는다
  if (classList.contains('lost') || !note.isConnected) return
  face.close()
  document.querySelector('#intro')?.remove()
  // 미리 그려 보던 막대와 책, 이긴 끝(pick.ts)도 거둔다: 덮어 주던 막이 사라져, 두면 다시 여는 단추와 함께 뜬다 (board.css)
  document.querySelector('.dry #pick')?.remove()
  document.body.classList.remove('dry')
  note.className = ''
  if (document.createElement('canvas').getContext('webgl2')) classList.add('lost')
  else note.textContent = '이 브라우저에서는 밤숲을 그리지 못합니다'
}
// 고르는 화면이 한 번 보인 뒤에 짓기 시작한다
face.shown.then(open).catch(broken)
