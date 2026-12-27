import { mp4, type Chunk } from './mp4'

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
export class Tape {
  private readonly chunks: Chunk[] = []
  private avcC = new Uint8Array()
  private bad: unknown
  private last = -1
  private n = 0
  private readonly encoder: VideoEncoder
  /** quality 는 장마다 고르게 지키는 화질이다 (0~51, 작을수록 곱다). 비트를 고정하면 어둡다가 번쩍이는 자리에서 깍두기로 깨진다 */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly quality: number, private readonly fps = 30) {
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
    this.encoder.configure({ codec: this.fps > 30 ? 'avc1.64002a' : 'avc1.640028', width: canvas.width, height: canvas.height, bitrateMode: 'quantizer', framerate: this.fps, latencyMode: 'quality', avc: { format: 'avc' } })
  }
  /** cut: 화면이 크게 바뀌는 장이라 온 그림으로 담는다 */
  async take(cut = false) {
    if (this.bad) throw this.bad
    const { canvas, encoder } = this
    const i = this.n++
    const frame = new VideoFrame(yuv(canvas.getContext('2d')!), { format: 'I420', codedWidth: canvas.width, codedHeight: canvas.height, timestamp: (i * 1e6) / this.fps, duration: 1e6 / this.fps, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } })
    encoder.encode(frame, { keyFrame: cut || i % (this.fps * 2) === 0, avc: { quantizer: this.quality } } as VideoEncoderEncodeOptions)
    frame.close()
    while (encoder.encodeQueueSize > 4) await new Promise((ok) => setTimeout(ok, 2))
  }
  async done() {
    await this.encoder.flush()
    if (this.bad || this.chunks.length !== this.n) throw new Error(`${this.n}장 가운데 ${this.chunks.length}장만 담겼다: ${this.bad}`)
    const file = mp4(this.chunks, this.avcC, this.canvas.width, this.canvas.height, this.fps)
    let text = ''
    for (let i = 0; i < file.length; i += 32768) text += String.fromCharCode(...file.subarray(i, i + 32768))
    return { frames: this.n, seconds: this.n / this.fps, data: btoa(text) }
  }
}
