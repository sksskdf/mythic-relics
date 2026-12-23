import { botMove } from '../dev/bot'
import { Painter, type Batch, type Kind } from './draw'
import { Troupe } from './foes'
import { Land, viewOf } from './land'
import { MODELS } from './models'
import type { Baked } from './models/clay'
import { Night, REGION } from './start'

/**
 * 밤숲 데모(night.html)의 고리와 조작. 규칙은 지금 게임의 것(start.ts 가 감싼 Run)이고 여기서는 그리기만 한다.
 * 저장을 읽지도 쓰지도 않는다. ?autoplay 봇이 논다, ?walls 막힌 칸을 겹쳐 그린다.
 */

const params = new URLSearchParams(location.search)
const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const note = document.querySelector<HTMLElement>('#note')!

// ===== 켤 때: 워커 여럿이 모델을 나눠 빚는다 =====
function bakeAll(names: string[]) {
  const done = new Map<string, Baked>()
  const queue = [...names]
  const hands = Math.min(8, Math.max(2, (navigator.hardwareConcurrency || 4) - 2), names.length)
  const hand = () =>
    new Promise<void>((resolve, reject) => {
      const w = new Worker(new URL('./bake.ts', import.meta.url), { type: 'module' })
      const next = () => {
        const name = queue.shift()
        if (name) w.postMessage(name)
        else {
          w.terminate()
          resolve()
        }
      }
      w.onerror = (e) => reject(new Error(`모델을 빚지 못함: ${e.message}`))
      w.onmessage = (e: MessageEvent<{ name: string; baked: Baked }>) => {
        done.set(e.data.name, e.data.baked)
        next()
      }
      next()
    })
  return Promise.all(Array.from({ length: hands }, hand)).then(() => done)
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

async function open() {
  const night = new Night()
  const { run } = night
  const land = new Land(run.map, REGION)
  const models = await bakeAll(Object.keys(MODELS))
  const painter = new Painter(canvas, params.has('walls') ? land.walls() : undefined)
  const batch = (model: string, kind: Exclude<Kind, 'ground'>, cap: number, casts: boolean): Batch => painter.batch(models.get(model)!, kind, cap, casts)
  const forest = land.build(painter, (model, cap, casts) => batch(model, 'still', cap, casts))
  const troupe = new Troupe(painter, land, (model, cap) => batch(model, 'foe', cap, true))
  const hero = batch('marker', 'hero', 1, true)

  let view = viewOf(innerWidth, innerHeight)
  const fit = () => {
    view = viewOf(innerWidth, innerHeight)
    run.spawnRadius = view.spawn
    painter.resize(innerWidth, innerHeight, devicePixelRatio, view.half)
  }
  addEventListener('resize', fit)
  fit()

  const eye = land.at(run.hero.x, run.hero.y)
  const auto = params.has('autoplay')
  let last = performance.now()
  const seen = { frames: 0, kills: 0 }
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const steps = Math.max(1, Math.ceil(dt * 60))
    for (let i = 0; i < steps; i++) {
      const events = night.step(dt / steps, auto ? botMove(run) : moveInput())
      troupe.update(run, events, dt / steps)
      for (const e of events) if (e.type === 'kill') seen.kills++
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

    troupe.draw()
    painter.draw(eye.x, cz)
    if (!seen.frames++) note.remove()
    requestAnimationFrame(frame)
  }
  // 점검 스크립트가 읽는 것
  Object.assign(window, { __night: { night, run, seen, info: painter.info } })
  requestAnimationFrame(frame)
}

open().catch((e: unknown) => {
  console.error(e)
  note.textContent = '이 브라우저에서는 밤숲을 그리지 못합니다'
})
