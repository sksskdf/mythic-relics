import { LOOKS } from '../models/bear'
import { REAR, ROAR, SLAM, STAND, walk } from './bear'
import { Film } from './film'

/**
 * 인트로 스토리보드를 찍는 페이지 (intro.html). 찍는 스크립트(scripts/intro-shots.mjs)가 __film 을 부른다.
 * 그냥 열면 처음부터 끝까지 흐른다. ?look=bark|fur|moss 곰의 생김새, ?w=1280&h=720 그림의 크기
 */
const params = new URLSearchParams(location.search)
const film = document.querySelector<HTMLCanvasElement>('#film')!
film.width = Number(params.get('w') ?? 1280)
film.height = Number(params.get('h') ?? 720)
const gl = document.createElement('canvas')

const STEP = 1 / 60
async function open() {
  const look = (params.get('look') ?? 'bark') as keyof typeof LOOKS
  await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 20px Pretendard`, '곰 지워진 신화 레벨 0123')))
  const f = await Film.open(gl, film, look)
  /** 대본의 시각 t 까지 그리지 않고 나아간다 */
  const to = (t: number) => {
    while (f.t < t - 1e-6) f.step(Math.min(STEP, t - f.t))
  }
  const poses = { stand: STAND, walk: walk(0.9, 1), rear: REAR, slam: SLAM, roar: ROAR }
  Object.assign(window, {
    __film: {
      f,
      /** 시각 t 의 그림을 그린다. 앞으로만 간다 */
      at(t: number) {
        to(t)
        f.draw()
      },
      /** 곰만 본다 */
      bear(pose: keyof typeof poses, yaw: number, half = 4, gone = 0) {
        f.bearAt = { pose: poses[pose], yaw, gone }
        f.hold = { x: 26, z: -1.6, half }
        Object.assign(f.bear, { x: 26, z: 0 })
        f.step(1e-4)
        f.draw()
      },
      jpg: (q = 0.92) => film.toDataURL('image/jpeg', q),
      /** 자세마다 곰의 키 (미터) */
      tall: () => Object.fromEntries(Object.entries(poses).map(([k, p]) => [k, +f.bear.height(p).toFixed(2)])),
    },
  })
  document.title = 'ok'
  if (params.has('still')) return
  let last = performance.now()
  const tick = (now: number) => {
    to(f.t + Math.min(0.05, (now - last) / 1000))
    last = now
    f.draw()
    if (f.t < 33) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
open().catch((e) => {
  console.error(e)
  document.title = 'bad'
})
