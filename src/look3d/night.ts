import { botMove } from '../dev/bot'
import { Painter } from './draw'
import { Troupe, type Mask } from './foes'
import { Crowd } from './heavy'
import { Land, METER, viewOf } from './land'
import { MODELS } from './models'
import type { Baked } from './models/clay'
import { Governor, Meter, pickQuality } from './quality'
import { Night, REGION } from './start'

/**
 * 밤숲 데모(night.html)의 고리와 조작. 규칙은 지금 게임의 것(start.ts 가 감싼 Run)이고 여기서는 그리기만 한다.
 * 저장을 읽지도 쓰지도 않는다. ?autoplay 봇이 논다, ?walls 막힌 칸을 겹쳐 그린다,
 * ?q=high · ?q=low 화질, ?fps 1초마다의 빠르기, ?heavy 가장 붐비는 싸움보다 무거운 장면을 1분 돌리고 결과를 남긴다.
 */

const params = new URLSearchParams(location.search)
const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const note = document.querySelector<HTMLElement>('#note')!

// ===== 켤 때: 워커 여럿이 모델을 나눠 빚는다 =====
/** 숲을 이루는 것부터 빚어 먼저 보이고, 적은 그다음이다 */
const isFoe = (name: string): name is Mask => name === 'goat' || name === 'wolf' || name === 'birch' || name === 'troll'

class Kiln {
  private readonly done = new Map<string, Promise<Baked>>()
  constructor(names: string[], coarse: number) {
    const queue = names.map((name) => {
      let give!: (b: Baked) => void
      let fail!: (e: Error) => void
      this.done.set(name, new Promise((resolve, reject) => { give = resolve; fail = reject }))
      return { name, give, fail }
    })
    const hands = Math.min(8, Math.max(2, (navigator.hardwareConcurrency || 4) - 2), names.length)
    for (let i = 0; i < hands; i++) {
      const w = new Worker(new URL('./bake.ts', import.meta.url), { type: 'module' })
      let job = queue.shift()
      const next = () => {
        if (job) w.postMessage({ name: job.name, coarse })
        else w.terminate()
      }
      w.onerror = (e) => job?.fail(new Error(`모델을 빚지 못함: ${e.message}`))
      w.onmessage = (e: MessageEvent<{ baked: Baked }>) => {
        job?.give(e.data.baked)
        job = queue.shift()
        next()
      }
      next()
    }
  }
  /** 다 빚은 것들을 이름으로 꺼낸다 */
  async take(names: string[]) {
    const list = await Promise.all(names.map((n) => this.done.get(n)!))
    return new Map(names.map((n, i) => [n, list[i]!]))
  }
}

// ===== 조작: 글쇠와 화면 끌기 =====
const keys = new Set<string>()
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()))
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
addEventListener('blur', () => keys.clear())
const drag = { id: -1, ox: 0, oy: 0, x: 0, y: 0 }
canvas.addEventListener('pointerdown', (e) => {
  Object.assign(drag, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 })
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== drag.id) return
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
for (const end of ['pointerup', 'pointercancel'] as const)
  canvas.addEventListener(end, (e) => {
    if (e.pointerId === drag.id) Object.assign(drag, { id: -1, x: 0, y: 0 })
  })
function moveInput() {
  if (drag.id >= 0) return { x: drag.x, y: drag.y }
  const on = (...k: string[]) => (k.some((c) => keys.has(c)) ? 1 : 0)
  return { x: on('d', 'arrowright') - on('a', 'arrowleft'), y: on('s', 'arrowdown') - on('w', 'arrowup') }
}

/** 그래픽 카드의 이름. 알려 주지 않는 브라우저도 있다 */
function graphics() {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' })
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}

/** 화면 위쪽에 크게 적는 줄 (?fps · ?heavy) */
function board() {
  const el = document.createElement('div')
  el.id = 'board'
  document.body.append(el)
  return el
}

async function open() {
  const quality = pickQuality(params.get('q'), matchMedia('(pointer: coarse)').matches, graphics())
  const night = new Night()
  const { run } = night
  const land = new Land(run.map, REGION, quality.litter)
  const names = Object.keys(MODELS)
  const kiln = new Kiln([...names.filter((n) => !isFoe(n)), ...names.filter(isFoe)], quality.coarse)
  const still = await kiln.take(names.filter((n) => !isFoe(n)))
  const painter = new Painter(canvas, quality, params.has('walls') ? land.walls() : undefined)
  const forest = land.build(painter, (model, cap, casts) => painter.batch(still.get(model)!, 'still', cap, casts))
  const hero = painter.batch(still.get('marker')!, 'hero', 1, true)
  /** 적을 다 빚기 전에는 숲만 보이고 규칙은 돌지 않는다 */
  let troupe: Troupe | undefined
  kiln
    .take(names.filter(isFoe))
    .then((foes) => {
      troupe = new Troupe(painter, land, (model, cap) => painter.batch(foes.get(model)!, 'foe', cap, true))
      note.remove()
      seen.ready = performance.now()
    })
    .catch(broken)

  let view = viewOf(innerWidth, innerHeight)
  const fit = () => {
    view = viewOf(innerWidth, innerHeight)
    run.spawnRadius = view.spawn
    painter.resize(innerWidth, innerHeight, devicePixelRatio, view.half)
  }
  addEventListener('resize', fit)
  fit()

  const governor = new Governor()
  const crowd = params.has('heavy') ? new Crowd() : undefined
  if (crowd) painter.add(crowd.lights)
  const text = crowd || params.has('fps') ? board() : undefined
  let meter = new Meter()
  let started = 0
  const label = () => `${quality.name} ×${governor.scale}`
  /** 빠르기를 적는다. ?heavy 는 1분이 지나면 결과 한 줄을 남기고 멈춘다 */
  const measure = (now: number) => {
    if (!text || !troupe || seen.result) return
    // 적을 처음 올려 보내는 동안은 재지 않는다
    if (!started) started = now
    if (now - started < 1500) return
    const second = meter.tick(now)
    if (!second) return
    text.textContent = `${second.fps.toFixed(0)}장 · 느린 5% ${second.slow.toFixed(0)}ms · ${label()}`
    if (!crowd || meter.seconds.length < 60) return
    const r = meter.report()
    seen.result = { ...r, seconds: meter.seconds.map(Math.round).join(' '), scale: governor.scale, quality: quality.name, open: Math.round(seen.ready) }
    text.textContent = `1분 결과 · 평균 ${r.fps.toFixed(0)}장 · 느린 5% ${r.slow.toFixed(0)}ms · 가장 느린 1초 ${r.worst.toFixed(0)}장 · 30장 아래 ${r.under}번 · 뜨는 데 ${(seen.ready / 1000).toFixed(1)}초 · ${label()}`
  }
  document.addEventListener('visibilitychange', () => {
    // 가려져 있던 틈은 느린 것이 아니다. ?heavy 는 처음부터 다시 잰다
    meter = new Meter()
  })

  const eye = land.at(run.hero.x, run.hero.y)
  const auto = params.has('autoplay') || !!crowd
  let last = performance.now()
  const seen = { frames: 0, kills: 0, ready: 0, result: null as null | Record<string, number | string> }
  const frame = (now: number) => {
    const gap = now - last
    const dt = Math.min(0.05, gap / 1000)
    last = now
    if (troupe) {
      const steps = Math.max(1, Math.ceil(dt * 60))
      for (let i = 0; i < steps; i++) {
        const events = night.step(dt / steps, auto ? botMove(run) : moveInput())
        const more = crowd?.step(dt / steps, run.hero, { x: view.half.x / METER, y: view.half.z / METER })
        troupe.update(run, more ? [...events, ...more] : events, dt / steps, crowd && [...run.foes, ...crowd.foes])
        for (const e of events) if (e.type === 'kill') seen.kills++
      }
      if (governor.feed(gap)) painter.rescale(governor.scale)
    }

    // 카메라는 조금 늦게 따라가고, 성소로 돌아갈 때는 바로 옮긴다
    const at = land.at(run.hero.x, run.hero.y)
    const k = Math.hypot(at.x - eye.x, at.z - eye.z) > 6 ? 1 : 1 - Math.exp(-dt * 9)
    eye.x += (at.x - eye.x) * k
    eye.z += (at.z - eye.z) * k
    const cz = eye.z - 0.9 // 발이 아니라 몸이 화면 가운데에 오게
    forest.look(eye.x, cz, view.half)

    const y = land.height(at.x, at.z)
    hero.count = run.down > 0 ? 0 : 1
    hero.mesh.instanceMatrix.array.set([1.15, 0, 0, 0, 0, 1.15, 0, 0, 0, 0, 1.15, 0, at.x, y, at.z, 1])
    hero.tint.array.set([1, 1, 1, 0])
    hero.send()

    troupe?.draw(eye.x, cz, view.half)
    crowd?.shine(eye.x, cz, view.half, painter.facing)
    painter.draw(eye.x, cz)
    seen.frames++
    measure(now)
    requestAnimationFrame(frame)
  }
  // 점검 스크립트가 읽는 것
  Object.assign(window, { __night: { night, run, seen, info: painter.info, governor, quality } })
  requestAnimationFrame(frame)
}

function broken(e: unknown) {
  console.error(e)
  note.textContent = '이 브라우저에서는 밤숲을 그리지 못합니다'
}
open().catch(broken)
