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
      /** 처음부터 끝까지 한 장씩 그려 담아 둔 뒤, 제 빠르기로 되돌려 틀며 녹화한다: 그리는 빠르기가 영상에 묻지 않는다 */
      async record(end: number, bits: number, fps = 30) {
        const shots: Blob[] = []
        for (let i = 0; i <= end * fps; i++) {
          to(i / fps)
          f.draw()
          shots.push(await new Promise<Blob>((ok) => film.toBlob((b) => ok(b!), 'image/jpeg', 0.95)))
        }
        const type = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/webm;codecs=vp9'].find((m) => MediaRecorder.isTypeSupported(m))!
        const out = document.createElement('canvas')
        Object.assign(out, { width: film.width, height: film.height })
        const g = out.getContext('2d', { alpha: false })!
        const stream = out.captureStream(0)
        const eye = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
        const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bits, videoKeyFrameIntervalDuration: 2000 } as MediaRecorderOptions)
        const parts: Blob[] = []
        recorder.ondataavailable = (e) => parts.push(e.data)
        const done = new Promise((ok) => (recorder.onstop = ok))
        const ahead = shots.slice(0, 8).map((b) => createImageBitmap(b))
        g.drawImage(await ahead[0]!, 0, 0)
        recorder.start()
        const from = performance.now()
        let late = 0
        for (let i = 0; i < shots.length; i++) {
          if (i + 8 < shots.length) ahead[i + 8] = createImageBitmap(shots[i + 8]!)
          const bitmap = await ahead[i]!
          const wait = from + (i * 1000) / fps - performance.now()
          if (wait > 0) await new Promise((ok) => setTimeout(ok, wait))
          else late = Math.max(late, -wait)
          g.drawImage(bitmap, 0, 0)
          bitmap.close()
          eye.requestFrame()
        }
        await new Promise((ok) => setTimeout(ok, 100))
        recorder.stop()
        await done
        const all = new Uint8Array(await new Blob(parts).arrayBuffer())
        let text = ''
        for (let i = 0; i < all.length; i += 32768) text += String.fromCharCode(...all.subarray(i, i + 32768))
        return { type, late: Math.round(late), frames: shots.length, data: btoa(text) }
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
