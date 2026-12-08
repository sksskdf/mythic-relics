import { HERO_FRAMES, RELIC_ICONS, bake } from './sprites'

/**
 * 제단 그림 (160×100): 신전 안쪽, 가운데 제단, 벽을 따라 화로. 별 하나마다 화로 하나에 불이 붙는다.
 * 원정에서 쓴 유물이 제단 위에 떠 있다.
 */
export class AltarView {
  private readonly low = document.createElement('canvas')
  private readonly g = this.low.getContext('2d')!
  private readonly hero = bake(HERO_FRAMES[0]!)
  private readonly icons = new Map<string, HTMLCanvasElement>()
  private t = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.low.width = 160
    this.low.height = 100
  }

  draw(dt: number, stars: number, relics: string[]) {
    this.t += dt
    const g = this.g
    // 벽과 바닥
    g.fillStyle = '#151227'
    g.fillRect(0, 0, 160, 100)
    g.fillStyle = '#1d1834'
    for (let y = 0; y < 44; y += 8) for (let x = (y / 8) % 2 ? 0 : 8; x < 160; x += 16) g.fillRect(x, y, 15, 7)
    g.fillStyle = '#2a2342'
    g.fillRect(0, 44, 160, 56)
    g.fillStyle = '#231d39'
    for (let y = 46; y < 100; y += 9) for (let x = 0; x < 160; x += 18) g.fillRect(x + ((y / 9) % 2) * 9, y, 17, 8)
    // 기둥
    for (const x of [14, 138]) {
      g.fillStyle = '#3a3156'
      g.fillRect(x, 6, 8, 46)
      g.fillStyle = '#4b4170'
      g.fillRect(x + 1, 6, 2, 46)
      g.fillStyle = '#1a1220'
      g.fillRect(x - 2, 4, 12, 3)
      g.fillRect(x - 2, 50, 12, 3)
    }
    // 화로: 별 하나에 하나씩 불
    const n = 8
    for (let i = 0; i < n; i++) {
      const x = 30 + i * 14
      const y = 40
      g.fillStyle = '#1a1220'
      g.fillRect(x - 3, y, 7, 2)
      g.fillRect(x - 1, y + 2, 3, 5)
      g.fillStyle = '#4b4170'
      g.fillRect(x - 2, y, 5, 1)
      if (i < stars) {
        const f = Math.sin(this.t * 9 + i * 1.7)
        g.fillStyle = '#f08a3a'
        g.fillRect(x - 2, y - 3, 5, 3)
        g.fillStyle = '#f4cc52'
        g.fillRect(x - 1, y - 5 - (f > 0 ? 1 : 0), 3, 3)
        g.fillStyle = '#fff2a0'
        g.fillRect(x, y - 6 - (f > 0.5 ? 1 : 0), 1, 2)
        // 벽에 비친 빛
        g.globalAlpha = 0.12
        g.fillStyle = '#f4cc52'
        g.beginPath()
        g.arc(x, y - 4, 10, 0, Math.PI * 2)
        g.fill()
        g.globalAlpha = 1
      }
    }
    // 제단
    g.fillStyle = '#1a1220'
    g.fillRect(55, 58, 50, 20)
    g.fillStyle = '#6a5f8c'
    g.fillRect(56, 58, 48, 4)
    g.fillStyle = '#4b4170'
    g.fillRect(56, 62, 48, 15)
    g.fillStyle = '#3a3156'
    for (let x = 60; x < 102; x += 8) g.fillRect(x, 65, 4, 9)
    // 제단 위 빛기둥과 떠 있는 유물
    const glow = 0.15 + 0.08 * Math.sin(this.t * 2)
    g.globalAlpha = glow
    g.fillStyle = '#8fd3ff'
    g.fillRect(70, 0, 20, 58)
    g.globalAlpha = 1
    const shown = relics.slice(0, 3)
    shown.forEach((id, i) => {
      let img = this.icons.get(id)
      if (!img) {
        img = bake(RELIC_ICONS[id]!)
        this.icons.set(id, img)
      }
      const x = 80 - shown.length * 7 + i * 14
      const y = 38 + Math.round(Math.sin(this.t * 2 + i) * 2)
      g.drawImage(img, x, y)
    })
    // 주인공
    g.fillStyle = 'rgba(10,8,20,.4)'
    g.beginPath()
    g.ellipse(80, 93, 6, 2, 0, 0, Math.PI * 2)
    g.fill()
    g.drawImage(this.hero, 75, 79)
    // 떠다니는 불티
    g.fillStyle = '#f4cc52'
    for (let i = 0; i < Math.min(stars * 3, 18); i++) {
      const px = (i * 37 + this.t * 6 * ((i % 3) + 1)) % 160
      const py = 60 - ((this.t * 10 * ((i % 2) + 1) + i * 13) % 60)
      g.globalAlpha = 0.6
      g.fillRect(Math.round(px), Math.round(py), 1, 1)
    }
    g.globalAlpha = 1
    // 붙이기
    const c = this.canvas
    const r = c.getBoundingClientRect()
    const w = Math.max(1, Math.round(r.width))
    const h = Math.max(1, Math.round(r.height))
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const o = c.getContext('2d')!
    o.imageSmoothingEnabled = false
    const s = Math.max(w / 160, h / 100)
    o.drawImage(this.low, (w - 160 * s) / 2, (h - 100 * s) / 2, 160 * s, 100 * s)
  }
}
