import { frame, img } from './assets'

/**
 * 제목·제단 뒤에 깔리는 신전 장면. 화면 전체 캔버스에 정수 배율로 그린다.
 * 별 하나마다 화로 하나에 불이 붙고, 원정에서 쓴 유물이 제단 위에 떠 있다.
 * `focusX`는 장면의 중심을 어디에 둘지 (0~1): 오른쪽에 판이 있으면 왼쪽으로 민다.
 */
export class AltarView {
  private readonly low = document.createElement('canvas')
  private readonly g = this.low.getContext('2d')!
  private t = 0
  private px = 4
  private vw = 320
  private vh = 180
  private floor: HTMLCanvasElement | null = null
  private motes: { x: number; y: number; v: number; p: number }[] = []

  constructor(private readonly canvas: HTMLCanvasElement) {}

  private fit() {
    const W = this.canvas.width
    const H = this.canvas.height
    const px = Math.max(1, Math.round(Math.min(W, H) / 190))
    const vw = Math.ceil(W / px)
    const vh = Math.ceil(H / px)
    if (vw !== this.vw || vh !== this.vh || px !== this.px || !this.floor) {
      this.px = px
      this.vw = vw
      this.vh = vh
      this.low.width = vw
      this.low.height = vh
      this.g.imageSmoothingEnabled = false
      this.buildFloor()
    }
  }

  private buildFloor() {
    const c = document.createElement('canvas')
    c.width = this.vw
    c.height = this.vh
    const g = c.getContext('2d')!
    g.imageSmoothingEnabled = false
    const t = img('tile/floor')
    let seed = 7
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    for (let y = 0; y < this.vh; y += 16)
      for (let x = 0; x < this.vw; x += 16) {
        const [tx, ty] = rnd() < 0.18 ? [1 + Math.floor(rnd() * 4), 19] : [0, 19]
        g.drawImage(t, tx * 16, ty * 16, 16, 16, x, y, 16, 16)
      }
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = '#5c4f88'
    g.fillRect(0, 0, this.vw, this.vh)
    g.globalCompositeOperation = 'source-over'
    this.floor = c
  }

  private pulseT = 0
  /** 강화를 샀을 때 빛줄기가 잠깐 밝아진다 */
  pulse() {
    this.pulseT = 0.6
  }

  draw(dt: number, stars: number, relics: string[], focusX: number, icon: (id: string) => HTMLImageElement | null) {
    this.t += dt
    this.fit()
    const g = this.g
    const { vw, vh } = this
    const cx = Math.round(vw * focusX)
    const cy = Math.round(vh * (vw > vh ? 0.52 : 0.58))
    g.drawImage(this.floor!, 0, 0)
    // 뒷벽
    const wallH = Math.round(vh * 0.34)
    g.fillStyle = '#140f26'
    g.fillRect(0, 0, vw, wallH)
    g.fillStyle = '#1d1736'
    for (let y = 2; y < wallH - 4; y += 9) for (let x = (y / 9) % 2 ? -8 : 0; x < vw; x += 18) g.fillRect(x, y, 16, 7)
    g.fillStyle = '#0b0818'
    g.fillRect(0, wallH, vw, 3)
    g.fillStyle = '#2c2450'
    g.fillRect(0, wallH - 2, vw, 2)
    // 붉은 길 (제단까지)
    g.fillStyle = '#4a1a2e'
    g.fillRect(cx - 14, wallH + 3, 28, vh)
    g.fillStyle = '#6a2a3e'
    g.fillRect(cx - 12, wallH + 3, 2, vh)
    g.fillRect(cx + 10, wallH + 3, 2, vh)
    // 기둥과 화로: 별 수만큼 불이 붙는다
    const slots = 8
    for (let i = 0; i < slots; i++) {
      const side = i % 2 === 0 ? -1 : 1
      const k = Math.floor(i / 2)
      const x = cx + side * (44 + k * 34)
      if (x < -16 || x > vw + 16) continue
      const lit = k < stars + 1
      this.brazier(x, wallH + 8 + k * 4, lit)
    }
    // 빛줄기
    g.globalCompositeOperation = 'lighter'
    this.pulseT = Math.max(0, this.pulseT - dt)
    const ray = g.createLinearGradient(0, 0, 0, cy)
    ray.addColorStop(0, `rgba(255,220,140,${(0.28 + this.pulseT * 1.1).toFixed(2)})`)
    ray.addColorStop(1, 'rgba(255,220,140,0)')
    g.fillStyle = ray
    g.beginPath()
    const wide = 1 + this.pulseT
    g.moveTo(cx - 10 * wide, 0)
    g.lineTo(cx + 10 * wide, 0)
    g.lineTo(cx + 34 * wide, cy)
    g.lineTo(cx - 34 * wide, cy)
    g.fill()
    g.globalCompositeOperation = 'source-over'
    // 제단: 돌 단과 빛나는 구슬
    const ay = cy - 10
    g.fillStyle = '#0b0818'
    g.fillRect(cx - 22, ay - 2, 44, 16)
    g.fillStyle = '#4a4070'
    g.fillRect(cx - 21, ay - 1, 42, 14)
    g.fillStyle = '#6c5fa0'
    g.fillRect(cx - 21, ay - 1, 42, 3)
    g.fillStyle = '#2c2450'
    g.fillRect(cx - 21, ay + 10, 42, 3)
    for (let x = -16; x <= 12; x += 7) {
      g.fillStyle = '#ffd25a'
      g.fillRect(cx + x, ay + 5, 3, 2)
    }
    g.drawImage(img('tile/dungeon'), 5 * 16, 2 * 16, 16, 16, cx - 8, ay - 14, 16, 16)
    g.globalCompositeOperation = 'lighter'
    const glow = g.createRadialGradient(cx, ay - 8, 1, cx, ay - 8, 22)
    glow.addColorStop(0, `rgba(160,220,255,${0.5 + 0.15 * Math.sin(this.t * 3)})`)
    glow.addColorStop(1, 'rgba(160,220,255,0)')
    g.fillStyle = glow
    g.fillRect(cx - 24, ay - 30, 48, 44)
    g.globalCompositeOperation = 'source-over'
    // 신상 둘 (제단 양옆)
    for (const side of [-1, 1]) {
      const sx = cx + side * 30
      g.fillStyle = '#0b0818'
      g.fillRect(sx - 9, ay + 2, 18, 6)
      g.fillStyle = '#3a3160'
      g.fillRect(sx - 8, ay + 2, 16, 5)
      const st = frame('actor/goldstatue', side < 0 ? 3 * 16 : 2 * 16, 0, 16, 16)
      g.drawImage(st, sx - 8, ay - 14)
    }
    // 떠 있는 유물
    const n = relics.length
    relics.forEach((id, i) => {
      const im = icon(id)
      if (!im || !im.complete) return
      const a = Math.PI + ((i + 1) / (n + 1)) * Math.PI
      const r = 34
      const x = Math.round(cx + Math.cos(a) * r * 1.3)
      const y = Math.round(ay - 26 + Math.sin(a) * r * 0.45 + Math.sin(this.t * 2 + i) * 2)
      g.globalCompositeOperation = 'lighter'
      g.fillStyle = 'rgba(255,220,140,0.18)'
      g.beginPath()
      g.arc(x, y, 9, 0, Math.PI * 2)
      g.fill()
      g.globalCompositeOperation = 'source-over'
      g.drawImage(im, x - 8, y - 8, 16, 16)
    })
    // 주인공: 제단 앞에서 등을 보이고 선다
    const hy = cy + 26
    g.fillStyle = 'rgba(8,6,16,0.4)'
    g.beginPath()
    g.ellipse(cx, hy, 6, 2.5, 0, 0, Math.PI * 2)
    g.fill()
    const step = Math.floor(this.t * 2) % 2 === 0 ? 0 : 0
    g.drawImage(frame('actor/knight', 16, step * 16, 16, 16, 'hero'), cx - 9, hy - 17)
    // 떠다니는 먼지
    while (this.motes.length < 40) this.motes.push({ x: Math.random() * vw, y: Math.random() * vh, v: 2 + Math.random() * 5, p: Math.random() * 6 })
    for (const m of this.motes) {
      m.y -= m.v * dt
      m.p += dt
      if (m.y < -2) {
        m.y = vh + 2
        m.x = Math.random() * vw
      }
      g.fillStyle = `rgba(255,220,160,${0.3 + 0.3 * Math.sin(m.p * 2)})`
      g.fillRect(Math.round(m.x + Math.sin(m.p) * 3), Math.round(m.y), 1, 1)
    }
    // 가장자리 그늘
    const vg = g.createRadialGradient(cx, cy, Math.min(vw, vh) * 0.25, cx, cy, Math.max(vw, vh) * 0.75)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(4,2,10,0.75)')
    g.fillStyle = vg
    g.fillRect(0, 0, vw, vh)
    const o = this.canvas.getContext('2d')!
    o.imageSmoothingEnabled = false
    o.drawImage(this.low, 0, 0, vw * this.px, vh * this.px)
  }

  private brazier(x: number, y: number, lit: boolean) {
    const g = this.g
    // 기둥
    g.fillStyle = '#0b0818'
    g.fillRect(x - 5, y - 30, 10, 34)
    g.fillStyle = '#3a3160'
    g.fillRect(x - 4, y - 29, 8, 32)
    g.fillStyle = '#5a4e8a'
    g.fillRect(x - 4, y - 29, 2, 32)
    g.drawImage(img('tile/dungeon'), 2 * 16, 2 * 16, 16, 16, x - 8, y - 44, 16, 16)
    if (!lit) return
    const f = Math.floor(this.t * 12) % 12
    g.drawImage(img('fx_particle_fire'), f * 8, 0, 8, 12, x - 4, y - 50, 8, 12)
    g.globalCompositeOperation = 'lighter'
    const r = 26 + Math.sin(this.t * 9 + x) * 2
    const gl = g.createRadialGradient(x, y - 42, 1, x, y - 42, r)
    gl.addColorStop(0, 'rgba(255,170,60,0.45)')
    gl.addColorStop(1, 'rgba(255,120,40,0)')
    g.fillStyle = gl
    g.fillRect(x - r, y - 42 - r, r * 2, r * 2)
    g.globalCompositeOperation = 'source-over'
  }
}
