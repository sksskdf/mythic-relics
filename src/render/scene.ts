import { depthDef } from '../data/world'
import { WORLD, type Foe, type Run, type RunEvent } from '../game/run'
import { makeGround, type Ground } from './ground'
import { BOSS_PALS, BRUTE, ELITE_PAL, FOE_PALS, GRUNT, HERO_FRAMES, RELIC_ICONS, RUNNER, bake, bakeFlash, type SpriteDef } from './sprites'

/**
 * 원정 화면을 낮은 해상도 캔버스에 그리고, 화면 캔버스에 키워 붙인다 (픽셀이 또렷하게).
 * 게임 규칙은 모른다: `Run`을 읽고, `events`로 연출만 만든다.
 */

interface Particle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  color: string
}
interface Num {
  x: number
  y: number
  text: string
  color: string
  life: number
  big: boolean
}
interface Fx {
  kind: 'swing' | 'bolt' | 'ring' | 'slam' | 'puff'
  x: number
  y: number
  a: number
  r: number
  t: number
  total: number
  pts?: [number, number][]
}

const DIGITS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '!': ['1', '1', '1', '0', '1'],
}

export class Scene {
  readonly low = document.createElement('canvas')
  private readonly g = this.low.getContext('2d')!
  private readonly out: CanvasRenderingContext2D
  vw = 320
  vh = 180
  cam = { x: WORLD / 2, y: WORLD / 2 }
  private shakeAmp = 0
  private parts: Particle[] = []
  private nums: Num[] = []
  private fx: Fx[] = []
  private ground: Ground | null = null
  private groundDepth = -1
  private sprites = new Map<string, HTMLCanvasElement>()
  private time = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.out = canvas.getContext('2d')!
  }

  /** 창 크기에 맞춰 낮은 해상도를 정한다: 세로 화면이면 세로로 길게 */
  resize() {
    const r = this.canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.canvas.width = Math.max(1, Math.round(r.width * dpr))
    this.canvas.height = Math.max(1, Math.round(r.height * dpr))
    const portrait = r.height > r.width
    // 짧은 변이 180 픽셀쯤 되게
    const short = 180
    const ratio = portrait ? r.height / r.width : r.width / r.height
    const long = Math.round(short * Math.min(2.2, Math.max(1, ratio)))
    this.vw = portrait ? short : long
    this.vh = portrait ? long : short
    this.low.width = this.vw
    this.low.height = this.vh
  }

  /** 지금 낮은 해상도 한 칸이 화면에서 몇 픽셀인가 (입력 좌표 바꿈에 씀) */
  toWorld(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect()
    const fit = this.fit(r.width, r.height)
    const lx = (clientX - r.left - fit.x) / fit.s
    const ly = (clientY - r.top - fit.y) / fit.s
    return { x: lx - this.vw / 2 + this.cam.x, y: ly - this.vh / 2 + this.cam.y }
  }

  private fit(w: number, h: number) {
    const s = Math.max(w / this.vw, h / this.vh)
    return { s, x: (w - this.vw * s) / 2, y: (h - this.vh * s) / 2 }
  }

  private sprite(key: string, def: SpriteDef, pal?: Record<string, string>, scale = 1, flash = false) {
    const k = `${key}:${scale}:${flash}`
    let c = this.sprites.get(k)
    if (!c) {
      const base = flash ? bakeFlash(def) : bake(def, pal)
      if (scale === 1) c = base
      else {
        c = document.createElement('canvas')
        c.width = base.width * scale
        c.height = base.height * scale
        const g = c.getContext('2d')!
        g.imageSmoothingEnabled = false
        g.drawImage(base, 0, 0, c.width, c.height)
      }
      this.sprites.set(k, c)
    }
    return c
  }

  shake(a: number) {
    this.shakeAmp = Math.max(this.shakeAmp, a)
  }

  // ===== 사건 → 연출 =====
  consume(events: RunEvent[], run: Run) {
    for (const e of events) {
      switch (e.type) {
        case 'swing':
          this.fx.push({ kind: 'swing', x: e.x, y: e.y, a: e.a, r: e.r, t: 0.14, total: 0.14 })
          break
        case 'hit':
          this.nums.push({ x: e.x + (Math.random() - 0.5) * 6, y: e.y - 2, text: String(Math.max(1, Math.round(e.amt))) + (e.crit ? '!' : ''), color: e.crit ? '#ffd84a' : e.color, life: 0.6, big: false })
          for (let i = 0; i < (e.crit ? 5 : 2); i++) this.spark(e.x, e.y + 3, e.crit ? '#ffd84a' : '#ffffff', 50)
          if (e.crit) this.shake(1.2)
          break
        case 'kill': {
          const col = this.foeColor(e.kind, run.depth)
          const n = e.kind === 'boss' ? 60 : e.kind === 'elite' ? 24 : 9
          for (let i = 0; i < n; i++) this.spark(e.x, e.y, i % 3 === 0 ? '#1a1220' : col, e.kind === 'boss' ? 120 : 70)
          this.fx.push({ kind: 'puff', x: e.x, y: e.y, a: 0, r: e.kind === 'boss' ? 30 : 8, t: 0.3, total: 0.3 })
          if (e.kind === 'boss') this.shake(6)
          else if (e.kind === 'elite') this.shake(3)
          break
        }
        case 'bolt':
          this.fx.push({ kind: 'bolt', x: 0, y: 0, a: 0, r: 0, t: 0.2, total: 0.2, pts: e.pts })
          this.shake(0.8)
          break
        case 'ring':
          this.fx.push({ kind: 'ring', x: e.x, y: e.y, a: 0, r: e.r, t: 0.3, total: 0.3 })
          this.shake(1.5)
          break
        case 'slam':
          this.fx.push({ kind: 'slam', x: e.x, y: e.y, a: 0, r: e.r, t: 0.35, total: 0.35 })
          for (let i = 0; i < 20; i++) this.spark(e.x + (Math.random() - 0.5) * e.r * 1.6, e.y + (Math.random() - 0.5) * e.r, '#8a7a66', 60)
          this.shake(5)
          break
        case 'hurt':
          this.shake(2)
          break
        default:
          break
      }
    }
  }

  private spark(x: number, y: number, color: string, speed: number) {
    const a = Math.random() * Math.PI * 2
    const s = speed * (0.3 + Math.random() * 0.7)
    this.parts.push({ x, y, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: 30 + Math.random() * 60, life: 0.35 + Math.random() * 0.35, color })
  }

  private foeColor(kind: string, depth: number) {
    const look = depthDef(depth).look
    if (kind === 'elite') return ELITE_PAL.g!
    if (kind === 'boss') return BOSS_PALS[look]!.g!
    return FOE_PALS[look]!.g!
  }

  // ===== 그리기 =====
  draw(run: Run, dt: number) {
    this.time += dt
    const g = this.g
    const h = run.hero
    if (this.groundDepth !== run.depth) {
      this.ground = makeGround(depthDef(run.depth), WORLD, 1000 + run.depth * 17)
      this.groundDepth = run.depth
      this.cam = { x: h.x, y: h.y }
    }
    const ground = this.ground!
    // 카메라: 주인공을 부드럽게 따라가고, 흔들림을 더한다
    const k = Math.min(1, dt * 8)
    this.cam.x += (h.x - this.cam.x) * k
    this.cam.y += (h.y - this.cam.y) * k
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 18)
    const sx = Math.round(this.cam.x - this.vw / 2 + (Math.random() - 0.5) * this.shakeAmp)
    const sy = Math.round(this.cam.y - this.vh / 2 + (Math.random() - 0.5) * this.shakeAmp)
    const X = (x: number) => Math.round(x - sx)
    const Y = (y: number) => Math.round(y - sy)

    // 땅
    g.fillStyle = '#0b0a12'
    g.fillRect(0, 0, this.vw, this.vh)
    const pat = ground.pattern
    const x0 = Math.max(0, Math.floor(sx / 64) * 64)
    const y0 = Math.max(0, Math.floor(sy / 64) * 64)
    for (let y = y0; y < Math.min(WORLD, sy + this.vh); y += 64) for (let x = x0; x < Math.min(WORLD, sx + this.vw); x += 64) g.drawImage(pat, X(x), Y(y))
    if (ground.cracks.length) {
      g.fillStyle = ground.look.cracks!
      for (const [ax, ay, bx, by] of ground.cracks) {
        if (ax < sx - 20 || ax > sx + this.vw + 20 || ay < sy - 20 || ay > sy + this.vh + 20) continue
        this.line(X(ax), Y(ay), X(bx), Y(by), 0.6 + 0.4 * Math.sin(this.time * 2 + ax))
      }
    }
    for (const d of ground.decor) {
      if (d.x < sx - 16 || d.x > sx + this.vw + 16 || d.y < sy - 16 || d.y > sy + this.vh + 16) continue
      g.drawImage(d.img, X(d.x) - (d.img.width >> 1), Y(d.y) - d.img.height)
    }

    // 보석과 상자
    for (const gem of run.gems) {
      if (gem.chest) {
        const c = this.sprite('chest', RELIC_ICONS.chest!)
        const bob = Math.round(Math.sin(this.time * 4) * 1)
        g.drawImage(c, X(gem.x) - 6, Y(gem.y) - 10 + bob)
      } else {
        const tw = Math.sin(this.time * 6 + gem.x) > 0.7
        g.fillStyle = tw ? '#ffffff' : '#5ad1c6'
        g.fillRect(X(gem.x), Y(gem.y) - 2, 1, 1)
        g.fillStyle = '#5ad1c6'
        g.fillRect(X(gem.x) - 1, Y(gem.y) - 1, 3, 1)
        g.fillStyle = '#2f8f88'
        g.fillRect(X(gem.x), Y(gem.y), 1, 1)
      }
    }

    // 수호자의 내리찍기 예고
    for (const t of run.teles) {
      const p = 1 - t.t / t.total
      g.globalAlpha = 0.18 + 0.25 * p
      g.fillStyle = '#d8443a'
      this.disc(X(t.x), Y(t.y), t.r * p, t.r * p * 0.55)
      g.globalAlpha = 0.9
      g.strokeStyle = '#ff6a5a'
      g.lineWidth = 1
      g.beginPath()
      g.ellipse(X(t.x) + 0.5, Y(t.y) + 0.5, t.r, t.r * 0.55, 0, 0, Math.PI * 2)
      g.stroke()
      g.globalAlpha = 1
    }

    // 그림자
    g.fillStyle = 'rgba(10,8,20,0.35)'
    for (const f of run.foes) if (this.onScreen(f.x - sx, f.y - sy, 40)) this.disc(X(f.x), Y(f.y), f.r * 0.9, f.r * 0.35)
    this.disc(X(h.x), Y(h.y), 5, 2)

    // 몸들: 위에서 아래로
    const bodies: (Foe | 'hero')[] = run.foes.filter((f) => this.onScreen(f.x - sx, f.y - sy, 50))
    bodies.push('hero')
    bodies.sort((a, b) => (a === 'hero' ? h.y : a.y) - (b === 'hero' ? h.y : b.y))
    const look = depthDef(run.depth).look
    for (const b of bodies) {
      if (b === 'hero') this.drawHero(run, X(h.x), Y(h.y))
      else this.drawFoe(b, X(b.x), Y(b.y), look, h.x)
    }

    // 날아가는 것
    for (const s of run.shots) {
      const x = X(s.x)
      const y = Y(s.y)
      const a = Math.atan2(s.vy, s.vx)
      if (s.kind === 'wave') {
        g.globalAlpha = Math.min(1, s.life * 2)
        g.fillStyle = '#2f8f88'
        this.disc(x, y, 5, 3)
        g.fillStyle = '#5ad1c6'
        this.disc(x, y - 1, 4, 2)
        g.fillStyle = '#eef2f6'
        g.fillRect(x - 2, y - 2, 3, 1)
        g.globalAlpha = 1
      } else {
        const len = s.kind === 'spear' ? 9 : 5
        g.fillStyle = s.kind === 'spear' ? '#a8763f' : '#f4cc52'
        this.line(x - Math.cos(a) * len, y - Math.sin(a) * len, x, y, 1)
        g.fillStyle = s.kind === 'spear' ? '#eef2f6' : '#fff2a0'
        this.line(x - Math.cos(a) * 2, y - Math.sin(a) * 2, x + Math.cos(a), y + Math.sin(a), 1)
      }
    }

    // 연출
    this.drawFx(dt, X, Y)
    // 파편
    for (const p of this.parts) {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vz -= 220 * dt
      p.z = Math.max(0, p.z + p.vz * dt)
      if (p.z === 0) {
        p.vx *= 0.8
        p.vy *= 0.8
      }
      g.fillStyle = p.color
      g.fillRect(X(p.x), Y(p.y - p.z), 1, 1)
    }
    this.parts = this.parts.filter((p) => p.life > 0)
    // 피해 숫자
    for (const n of this.nums) {
      n.life -= dt
      n.y -= dt * 18
      g.globalAlpha = Math.min(1, n.life * 3)
      this.text(n.text, X(n.x), Y(n.y), n.color, n.big ? 2 : 1)
      g.globalAlpha = 1
    }
    this.nums = this.nums.filter((n) => n.life > 0)
    if (this.nums.length > 80) this.nums.splice(0, this.nums.length - 80)

    // 세계 끝은 어둡게
    g.fillStyle = 'rgba(5,4,10,0.85)'
    if (sx < 0) g.fillRect(0, 0, -sx, this.vh)
    if (sy < 0) g.fillRect(0, 0, this.vw, -sy)
    if (sx + this.vw > WORLD) g.fillRect(WORLD - sx, 0, this.vw, this.vh)
    if (sy + this.vh > WORLD) g.fillRect(0, WORLD - sy, this.vw, this.vh)

    // 가장자리 그늘과 다쳤을 때 붉은 빛
    const vg = g.createRadialGradient(this.vw / 2, this.vh / 2, Math.min(this.vw, this.vh) * 0.35, this.vw / 2, this.vh / 2, Math.max(this.vw, this.vh) * 0.75)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, h.hurt > 0 ? 'rgba(120,10,20,0.55)' : 'rgba(5,4,12,0.5)')
    g.fillStyle = vg
    g.fillRect(0, 0, this.vw, this.vh)

    // 화면에 키워 붙이기
    const o = this.out
    const W = this.canvas.width
    const H = this.canvas.height
    o.imageSmoothingEnabled = false
    o.fillStyle = '#0b0a12'
    o.fillRect(0, 0, W, H)
    const f = this.fit(W, H)
    o.drawImage(this.low, Math.round(f.x), Math.round(f.y), Math.round(this.vw * f.s), Math.round(this.vh * f.s))
  }

  private onScreen(x: number, y: number, m: number) {
    return x > -m && y > -m && x < this.vw + m && y < this.vh + m
  }

  private drawHero(run: Run, x: number, y: number) {
    const g = this.g
    const h = run.hero
    const frame = h.moving ? 1 + (Math.floor(h.walk) % 2) : 0
    const img = this.sprite(`hero${frame}`, HERO_FRAMES[frame]!)
    const flip = Math.cos(h.face) < 0
    const bob = h.moving && Math.floor(h.walk) % 2 ? -1 : 0
    // 칼: 바라보는 쪽 옆구리에 쥐고, 벤 직후에는 휘두른 끝에
    const swing = this.fx.find((f) => f.kind === 'swing')
    const a = swing ? swing.a + (1 - swing.t / swing.total) * 2.2 - 1.1 : h.face + (flip ? -0.6 : 0.6)
    const hx = x + Math.cos(h.face) * 3
    const hy = y - 6
    const behind = Math.sin(a) < 0
    const blade = () => {
      g.fillStyle = '#6d4628'
      this.line(hx, hy, hx + Math.cos(a) * 3, hy + Math.sin(a) * 3, 1)
      g.fillStyle = '#eef2f6'
      this.line(hx + Math.cos(a) * 3, hy + Math.sin(a) * 3, hx + Math.cos(a) * 11, hy + Math.sin(a) * 11, 1)
    }
    if (behind) blade()
    if (h.hurt > 0 && Math.floor(this.time * 20) % 2 === 0) g.globalAlpha = 0.5
    g.save()
    if (flip) {
      g.translate(x * 2, 0)
      g.scale(-1, 1)
    }
    g.drawImage(img, x - 5, y - 14 + bob)
    g.restore()
    g.globalAlpha = 1
    if (!behind) blade()
  }

  private drawFoe(f: Foe, x: number, y: number, look: string, heroX: number) {
    const g = this.g
    let def: SpriteDef
    let pal: Record<string, string>
    let scale = 1
    if (f.kind === 'grunt') [def, pal] = [GRUNT, FOE_PALS[look]!]
    else if (f.kind === 'runner') [def, pal] = [RUNNER, FOE_PALS[look]!]
    else if (f.kind === 'brute') [def, pal] = [BRUTE, FOE_PALS[look]!]
    else if (f.kind === 'elite') [def, pal, scale] = [BRUTE, ELITE_PAL, 2]
    else [def, pal, scale] = [BRUTE, BOSS_PALS[look]!, 3]
    const key = `${f.kind}:${look}`
    const img = this.sprite(key, def, pal, scale, f.flash > 0)
    const flip = heroX < f.x
    const bob = Math.sin(f.phase) > 0 ? -1 : 0
    g.save()
    if (flip) {
      g.translate(x * 2, 0)
      g.scale(-1, 1)
    }
    g.drawImage(img, x - (img.width >> 1), y - img.height + bob)
    g.restore()
    if (f.kind === 'elite' || f.kind === 'boss') {
      // 머리 위 왕관
      g.fillStyle = '#f4cc52'
      const cy = y - img.height - 2 + bob
      g.fillRect(x - 3, cy, 7, 1)
      g.fillRect(x - 3, cy - 2, 1, 2)
      g.fillRect(x, cy - 2, 1, 2)
      g.fillRect(x + 3, cy - 2, 1, 2)
    }
    if (f.bleedT > 0 && Math.floor(this.time * 8) % 2 === 0) {
      g.fillStyle = '#d8443a'
      g.fillRect(x + ((f.id * 7) % 5) - 2, y - (img.height >> 1), 1, 2)
    }
    if (f.kind === 'elite') {
      g.fillStyle = '#1a1220'
      g.fillRect(x - 10, y - img.height - 7, 20, 3)
      g.fillStyle = '#d8443a'
      g.fillRect(x - 9, y - img.height - 6, Math.round(18 * Math.max(0, f.hp / f.max)), 1)
    }
  }

  private drawFx(dt: number, X: (v: number) => number, Y: (v: number) => number) {
    const g = this.g
    for (const f of this.fx) {
      f.t -= dt
      const p = 1 - f.t / f.total
      if (f.kind === 'swing') {
        // 초승달 모양의 베기 자국
        const from = f.a - 1.15
        const to = from + 2.3 * Math.min(1, p * 1.6)
        for (let a = from; a <= to; a += 0.06) {
          const fade = (a - from) / 2.3
          g.fillStyle = fade > 0.7 ? '#ffffff' : '#bfe8ff'
          g.globalAlpha = Math.max(0, 1 - p) * (0.4 + fade * 0.6)
          for (let rr = f.r * 0.55; rr <= f.r * (0.8 + fade * 0.15); rr += 1) {
            g.fillRect(X(f.x + Math.cos(a) * rr), Y(f.y - 5 + Math.sin(a) * rr * 0.75), 1, 1)
          }
        }
        g.globalAlpha = 1
      } else if (f.kind === 'bolt' && f.pts) {
        g.fillStyle = Math.floor(f.t * 40) % 2 ? '#ffffff' : '#8fd3ff'
        for (let i = 1; i < f.pts.length; i++) {
          const [ax, ay] = f.pts[i - 1]!
          const [bx, by] = f.pts[i]!
          // 한 번 꺾어 지그재그로
          const mx = (ax + bx) / 2 + (Math.random() - 0.5) * 10
          const my = (ay + by) / 2 + (Math.random() - 0.5) * 10
          this.line(X(ax), Y(ay - 6), X(mx), Y(my - 6), 1)
          this.line(X(mx), Y(my - 6), X(bx), Y(by - 6), 1)
        }
      } else if (f.kind === 'ring') {
        g.strokeStyle = '#f4cc52'
        g.globalAlpha = 1 - p
        g.lineWidth = 2
        g.beginPath()
        g.ellipse(X(f.x), Y(f.y), f.r * p, f.r * p * 0.55, 0, 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 1
      } else if (f.kind === 'slam') {
        g.globalAlpha = 1 - p
        g.fillStyle = '#fff2a0'
        this.disc(X(f.x), Y(f.y), f.r * (0.6 + p * 0.5), f.r * 0.55 * (0.6 + p * 0.5))
        g.globalAlpha = 1
      } else if (f.kind === 'puff') {
        g.globalAlpha = 1 - p
        g.fillStyle = '#eef2f6'
        this.disc(X(f.x), Y(f.y - 4), f.r * (0.4 + p), f.r * 0.6 * (0.4 + p))
        g.globalAlpha = 1
      }
    }
    this.fx = this.fx.filter((f) => f.t > 0)
  }

  /** 1픽셀 선 (계단 모양으로 또렷하게) */
  private line(x0: number, y0: number, x1: number, y1: number, alpha: number) {
    const g = this.g
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    const old = g.globalAlpha
    g.globalAlpha = old * alpha
    for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1)
    g.globalAlpha = old
  }

  private disc(x: number, y: number, rx: number, ry: number) {
    if (rx <= 0 || ry <= 0) return
    this.g.beginPath()
    this.g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    this.g.fill()
  }

  /** 3×5 숫자 글꼴 (외곽선) */
  private text(s: string, x: number, y: number, color: string, scale: number) {
    const g = this.g
    const w = s.length * 4 * scale
    let cx = Math.round(x - w / 2)
    for (const ch of s) {
      const glyph = DIGITS[ch]
      if (!glyph) continue
      for (let pass = 0; pass < 2; pass++) {
        g.fillStyle = pass ? color : '#1a1220'
        glyph.forEach((row, gy) => {
          for (let gx = 0; gx < row.length; gx++) {
            if (row[gx] !== '1') continue
            if (pass) g.fillRect(cx + gx * scale, y + gy * scale, scale, scale)
            else g.fillRect(cx + gx * scale - 1, y + gy * scale - 1, scale + 2, scale + 2)
          }
        })
      }
      cx += (glyph[0]!.length + 1) * scale
    }
  }
}
