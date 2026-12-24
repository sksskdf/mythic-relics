import { Film, type Scene } from './film'
import { mp4, type Chunk } from './mp4'
import { OTHERS, SCENES } from './scenes'
import { WAYS } from './ways'

/** 성장 스토리보드를 찍는 페이지 (grow.html). 찍는 스크립트(scripts/grow-story.mjs)가 __film 을 부른다 */
const film = document.querySelector<HTMLCanvasElement>('#film')!
film.width = 1280
film.height = 720
const STEP = 1 / 60
const FPS = 30
/** 장면과 장면 사이가 어두워졌다 밝아지는 시간 (초) */
const DIP = 0.1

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

/** 그린 장을 차례로 받아 mp4 하나로 묶는다 */
class Tape {
  private readonly chunks: Chunk[] = []
  private avcC = new Uint8Array()
  private bad: unknown
  private last = -1
  private n = 0
  private readonly encoder: VideoEncoder
  /** quality 는 장마다 고르게 지키는 화질이다 (0~51, 작을수록 곱다). 비트를 고정하면 어둡다가 번쩍이는 자리에서 깍두기로 깨진다 */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly quality: number) {
    this.encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (chunk.timestamp <= this.last) this.bad = new Error('프레임의 차례가 뒤바뀌었다')
        this.last = chunk.timestamp
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        this.chunks.push({ data, key: chunk.type === 'key' })
        const about = meta?.decoderConfig?.description
        if (about) this.avcC = new Uint8Array(ArrayBuffer.isView(about) ? new Uint8Array(about.buffer, about.byteOffset, about.byteLength) : new Uint8Array(about))
      },
      error: (e) => (this.bad = e),
    })
    this.encoder.configure({ codec: 'avc1.640028', width: canvas.width, height: canvas.height, bitrateMode: 'quantizer', framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } })
  }
  /** cut: 화면이 크게 바뀌는 장이라 온 그림으로 담는다 */
  async take(cut = false) {
    if (this.bad) throw this.bad
    const { canvas, encoder } = this
    const i = this.n++
    const frame = new VideoFrame(yuv(canvas.getContext('2d')!), { format: 'I420', codedWidth: canvas.width, codedHeight: canvas.height, timestamp: (i * 1e6) / FPS, duration: 1e6 / FPS, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } })
    encoder.encode(frame, { keyFrame: cut || i % (FPS * 2) === 0, avc: { quantizer: this.quality } } as VideoEncoderEncodeOptions)
    frame.close()
    while (encoder.encodeQueueSize > 4) await new Promise((ok) => setTimeout(ok, 2))
  }
  async done() {
    await this.encoder.flush()
    if (this.bad || this.chunks.length !== this.n) throw new Error(`${this.n}장 가운데 ${this.chunks.length}장만 담겼다: ${this.bad}`)
    const file = mp4(this.chunks, this.avcC, this.canvas.width, this.canvas.height, FPS)
    let text = ''
    for (let i = 0; i < file.length; i += 32768) text += String.fromCharCode(...file.subarray(i, i + 32768))
    return { frames: this.n, seconds: this.n / FPS, data: btoa(text) }
  }
}

async function open() {
  await Promise.all(['600', '700'].map((w) => document.fonts.load(`${w} 20px Pretendard`, '레벨 묠니르 메긴교르드 아이기스 슬레이프니르 0123')))
  const f = await Film.open(document.createElement('canvas'), film)
  const g = film.getContext('2d')!
  const start = (s: Scene) => {
    f.extra = f.after = null
    f.play(s)
    f.aim()
  }
  /** 그리지 않고 장면의 시각 t 까지 나아간다 */
  const to = (t: number) => {
    while (f.t < t - 1e-6) {
      f.step(Math.min(STEP, t - f.t))
      f.aim()
    }
  }
  /** 한 화면의 가운데 절반 두 장을 어두운 띠로 나눠 붙인다 */
  const halves: HTMLCanvasElement[] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: 640, height: 720 }))
  const cut = (i: number) => {
    f.half = true
    f.draw()
    f.half = false
    halves[i]!.getContext('2d')!.drawImage(film, 320, 0, 640, 720, 0, 0, 640, 720)
  }
  const join = (parts: CanvasImageSource[]) => {
    g.drawImage(parts[0]!, 0, 0)
    g.drawImage(parts[1]!, 640, 0)
    g.fillStyle = '#05090f'
    g.fillRect(634, 0, 12, 720)
  }
  const all: Scene[] = [...SCENES]
  Object.assign(window, {
    __film: {
      f,
      names: SCENES.map((s) => s.name),
      stills: () => [...all.flatMap((s) => s.still.map(([no]) => no)), 15],
      /** 스토리보드의 no 번 그림 */
      still(no: number, when?: number) {
        if (no === 15) {
          OTHERS.forEach((s, i) => {
            start(s)
            to(when ?? s.still[0]![1])
            cut(i)
          })
          join(halves)
        } else {
          const s = all.find((o) => o.still.some(([n]) => n === no))!
          start(s)
          to(when ?? s.still.find(([n]) => n === no)![1])
          f.draw()
        }
        return film.toDataURL('image/jpeg', 0.93)
      },
      /** 장면 하나를 처음부터 끝까지 every 초마다 */
      strip(name: string, every: number) {
        const s = [...all, ...OTHERS, ...WAYS].find((o) => o.name === name)!
        const out: string[] = []
        const small = Object.assign(document.createElement('canvas'), { width: 426, height: 240 })
        start(s)
        for (let t = every / 2; t < s.long; t += every) {
          to(t)
          f.draw()
          small.getContext('2d')!.drawImage(film, 0, 0, 426, 240)
          out.push(small.toDataURL('image/jpeg', 0.85))
        }
        return out
      },
      /** 1~14번을 이은 영상 */
      async record(quality: number) {
        const tape = new Tape(film, quality)
        for (const [i, s] of all.entries()) {
          start(s)
          const n = Math.round(s.long * FPS)
          for (let k = 0; k < n; k++) {
            to(k / FPS)
            const [a, b] = [k / FPS, (n - k) / FPS]
            f.view.black = Math.max(0, i || a > 0 ? 1 - a / DIP : 1 - a / DIP, i < all.length - 1 ? 1 - b / DIP : 0) * 0.85
            f.draw()
            // 새 장면의 첫 장과, 다 밝아진 장은 온 그림으로 담는다
            await tape.take(k === 0 || k === 3)
          }
        }
        return tape.done()
      },
      /** 싸우는 법 하나의 영상 (ways.ts) */
      async way(name: string, quality: number) {
        const s = WAYS.find((o) => o.name === name)!
        const tape = new Tape(film, quality)
        start(s)
        for (let k = 0; k < Math.round(s.long * FPS); k++) {
          to(k / FPS)
          f.draw()
          await tape.take()
        }
        return tape.done()
      },
      /** 장면의 시각 t 의 그림 */
      at(name: string, t: number) {
        start([...all, ...OTHERS, ...WAYS].find((o) => o.name === name)!)
        to(t)
        f.draw()
        return film.toDataURL('image/jpeg', 0.93)
      },
      /** 15번: 두 판을 나란히 놓은 짧은 영상 */
      async pair(quality: number) {
        const n = Math.round(OTHERS[0].long * FPS)
        const shots: Blob[][] = []
        for (const [i, s] of OTHERS.entries()) {
          start(s)
          shots.push([])
          for (let k = 0; k < n; k++) {
            to(k / FPS)
            cut(i)
            shots[i]!.push(await new Promise<Blob>((ok) => halves[i]!.toBlob((b) => ok(b!), 'image/jpeg', 0.96)))
          }
        }
        const tape = new Tape(film, quality)
        for (let k = 0; k < n; k++) {
          const parts = await Promise.all(shots.map((s) => createImageBitmap(s[k]!)))
          join(parts)
          for (const p of parts) p.close()
          await tape.take()
        }
        return tape.done()
      },
    },
  })
  document.title = 'ok'
}
open().catch((e) => {
  console.error(e)
  document.title = 'bad'
})
