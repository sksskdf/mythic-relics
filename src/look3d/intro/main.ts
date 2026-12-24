import { LOOKS } from '../models/bear'
import { REAR, ROAR, SLAM, STAND, walk } from './bear'
import { MIMICS, type Mimic } from './mimics'
import { mp4, type Chunk } from './mp4'
import { paint } from './screen'
import { Rehearsal, studio } from './studio'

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
/** 캔버스의 색을 영상의 표준 범위(BT.709, 16~235)로 바꾼다. 부호화기에 맡기면 넓은 범위로 담고 적어 두지 않아 어둡게 보인다 */
function yuv(g: CanvasRenderingContext2D): Uint8Array<ArrayBuffer> {
  const { width: w, height: h } = g.canvas
  const px = g.getImageData(0, 0, w, h).data
  const out = new Uint8Array((w * h * 3) / 2)
  for (let i = 0, j = 0; j < w * h; i += 4, j++) out[j] = 16.5 + 0.18259 * px[i]! + 0.61423 * px[i + 1]! + 0.06201 * px[i + 2]!
  const [u, v] = [w * h, (w * h * 5) / 4]
  for (let y = 0, k = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2, k++) {
      const [a, b] = [(y * w + x) * 4, ((y + 1) * w + x) * 4]
      const mean = (c: number) => (px[a + c]! + px[a + 4 + c]! + px[b + c]! + px[b + 4 + c]!) / 4
      const [red, green, blue] = [mean(0), mean(1), mean(2)]
      out[u + k] = 128.5 - 0.10064 * red - 0.33857 * green + 0.43922 * blue
      out[v + k] = 128.5 + 0.43922 * red - 0.39894 * green - 0.04027 * blue
    }
  return out
}
async function open() {
  const look = (params.get('look') ?? 'bark') as keyof typeof LOOKS
  await Promise.all(['400', '600', '700'].map((w) => document.fonts.load(`${w} 20px Pretendard`, '곰 지워진 신화 레벨 0123')))
  const stage = await studio(gl, film.width, film.height, look)
  const f = stage.film
  const g = film.getContext('2d')!
  const draw = () => {
    f.draw()
    g.drawImage(gl, 0, 0, film.width, film.height)
    if (!f.hold) paint(g, film.width, film.height, f.overlay(film.width, film.height))
  }
  /** 대본의 시각 t 까지 그리지 않고 나아간다 */
  const to = (t: number) => {
    while (f.t < t - 1e-6) f.step(Math.min(STEP, t - f.t))
  }
  let bout: Rehearsal | undefined
  const poses = { stand: STAND, walk: walk(0.9, 1), rear: REAR, slam: SLAM, roar: ROAR }
  Object.assign(window, {
    __film: {
      f,
      /** 시각 t 의 그림을 그린다. 앞으로만 간다 */
      at(t: number) {
        to(t)
        draw()
      },
      /** 조작이 넘어간 뒤를 규칙으로 싸운다. 곰의 상태가 phase 에 들고 since 초가 지난 순간(none 이면 쓰러지고 since 초 뒤)까지 가서 그린다 */
      fight(who: Mimic, phase: string, since: number, limit = 60) {
        bout ??= new Rehearsal(stage, MIMICS[who](1))
        const { run } = bout
        let gone = 0
        for (let t = 0; t < limit; t += STEP) {
          bout.step(STEP)
          // 카메라는 매 장 조금씩 따라가므로 그리지 않아도 부른다
          stage.look(run, STEP)
          const mind = run.bear?.mind
          if (!mind) gone += STEP
          if (phase === 'none' ? !mind && gone >= since : mind?.phase === phase && mind.since >= since) break
        }
        bout.draw(0)
        g.drawImage(gl, 0, 0, film.width, film.height)
        const { mind } = run.bear ?? {}
        return { phase: mind?.phase ?? 'none', since: mind?.since ?? gone, hp: run.hero.hp / run.hero.max, bear: run.bear ? run.bear.foe.hp / run.bear.foe.max : 0 }
      },
      /** 곰만 본다 */
      bear(pose: keyof typeof poses, yaw: number, half = 4, gone = 0) {
        f.bearAt = { pose: poses[pose], yaw, gone }
        f.hold = { x: 26, z: -1.6, half }
        Object.assign(f.bear, { x: 26, z: 0 })
        f.step(1e-4)
        draw()
      },
      /** 처음부터 끝까지 한 장씩 그려 그대로 부호화한다: 그리는 빠르기가 영상에 묻지 않고, 빠지는 장이 없다 */
      async record(end: number, bits: number, fps = 30, shot?: (i: number) => Promise<ImageBitmap>) {
        const chunks: Chunk[] = []
        let avcC = new Uint8Array()
        let bad: unknown
        let last = -1
        const encoder = new VideoEncoder({
          output(chunk, meta) {
            // 묶을 때 순서를 따로 적지 않으므로, 보이는 차례대로 나와야 한다
            if (chunk.timestamp <= last) bad = new Error('프레임의 차례가 뒤바뀌었다')
            last = chunk.timestamp
            const data = new Uint8Array(chunk.byteLength)
            chunk.copyTo(data)
            chunks.push({ data, key: chunk.type === 'key' })
            const about = meta?.decoderConfig?.description
            if (about) avcC = new Uint8Array(ArrayBuffer.isView(about) ? new Uint8Array(about.buffer, about.byteOffset, about.byteLength) : new Uint8Array(about))
          },
          error: (e) => (bad = e),
        })
        encoder.configure({ codec: 'avc1.640028', width: film.width, height: film.height, bitrate: bits, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } })
        const all = Math.round(end * fps)
        for (let i = 0; i < all && !bad; i++) {
          // 데모에서 찍어 둔 그림(shot)이 있으면 그것을 담는다
          if (shot) {
            const pic = await shot(i)
            g.drawImage(pic, 0, 0, film.width, film.height)
            pic.close()
          } else {
            to(i / fps)
            draw()
          }
          const frame = new VideoFrame(yuv(g), { format: 'I420', codedWidth: film.width, codedHeight: film.height, timestamp: (i * 1e6) / fps, duration: 1e6 / fps, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } })
          encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
          frame.close()
          while (encoder.encodeQueueSize > 4) await new Promise((ok) => setTimeout(ok, 2))
        }
        await encoder.flush()
        if (bad || chunks.length !== all) throw new Error(`${all}장 가운데 ${chunks.length}장만 담겼다: ${bad}`)
        const file = mp4(chunks, avcC, film.width, film.height, fps)
        let text = ''
        for (let i = 0; i < file.length; i += 32768) text += String.fromCharCode(...file.subarray(i, i + 32768))
        return { type: 'video/mp4', frames: chunks.length, data: btoa(text) }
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
    draw()
    if (f.t < 33) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
open().catch((e) => {
  console.error(e)
  document.title = 'bad'
})
