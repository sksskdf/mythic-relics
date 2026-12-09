import { depthDef } from '../data/world'
import { WORLD, type Foe, type Run, type RunEvent } from '../game/run'
import { frame, img, mainColor } from './assets'
import { LOOKS, dirOf, type Look, type Walker } from './looks'

/**
 * 원정 화면. 낮은 해상도 캔버스(정수 배율)에 그리고 화면에 키워 붙인다.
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
  max: number
  color: string
  size: number
  /** 땅에 닿으면 멈추고 남는다 */
  stick: boolean
  coin?: boolean
}
interface Num {
  x: number
  y: number
  vy: number
  amt: number
  age: number
  crit: boolean
  boss: boolean
  text: string
  color: string
  life: number
  scale: number
}
/** 그림 묶음을 한 장씩 넘기는 연출 */
interface Anim {
  sheet: string
  fw: number
  fh: number
  n: number
  fps: number
  x: number
  y: number
  t: number
  rot: number
  flip: boolean
  add: boolean
  alpha: number
  /** 그림의 기준점 (0~1) */
  ax: number
  ay: number
  follow?: boolean
  /** 크기 배율 */
  s?: number
}
interface Line {
  pts: [number, number][]
  t: number
  total: number
  kind: 'bolt' | 'ring'
  x: number
  y: number
  r: number
}
interface Prop {
  x: number
  y: number
  c: HTMLCanvasElement
  big: boolean
}
interface Air {
  x: number
  y: number
  vx: number
  vy: number
  ph: number
}

// 3×5 숫자 글꼴
const DIGITS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['110', '010', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '011', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  K: ['101', '101', '110', '101', '101'],
}

const MAX_NUMS = 14
const fmtNum = (a: number) => {
  const n = Math.max(1, Math.round(a))
  return n >= 10000 ? `${Math.round(n / 1000)}K` : String(n)
}
const ANIM_CAP: Record<string, number> = { fx_splash_teal: 3, fx_claw_red: 5, fx_elemental_flam: 6, fx_magic_circlespark: 6, fx_smoke_smoke: 10, fx_attack_cutx: 4, fx_elemental_thunder: 8 }

export class Scene {
  readonly low = document.createElement('canvas')
  private readonly g = this.low.getContext('2d')!
  private readonly out: CanvasRenderingContext2D
  vw = 320
  vh = 180
  /** 낮은 해상도 한 칸 = 화면 몇 픽셀 */
  private px = 4
  cam = { x: WORLD / 2, y: WORLD / 2 }
  private shakeAmp = 0
  private flashT = 0
  private parts: Particle[] = []
  private nums: Num[] = []
  private anims: Anim[] = []
  private lines: Line[] = []
  private air: Air[] = []
  private ground: HTMLCanvasElement | null = null
  private decal: HTMLCanvasElement | null = null
  private props: Prop[] = []
  private cracks: [number, number, number, number][] = []
  private look: Look = LOOKS.field
  private groundDepth = -1
  private time = 0
  private dark: HTMLCanvasElement | null = null

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.out = canvas.getContext('2d')!
  }

  /** 짧은 변이 180~220칸이 되게 정수 배율을 고른다 */
  resize() {
    const r = this.canvas.getBoundingClientRect()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = Math.max(1, Math.round(r.width * dpr))
    const H = Math.max(1, Math.round(r.height * dpr))
    this.canvas.width = W
    this.canvas.height = H
    this.px = Math.max(1, Math.round(Math.min(W, H) / 200))
    this.vw = Math.ceil(W / this.px)
    this.vh = Math.ceil(H / this.px)
    this.low.width = this.vw
    this.low.height = this.vh
    this.g.imageSmoothingEnabled = false
    this.dark = null
  }

  toWorld(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect()
    const sx = this.canvas.width / r.width
    const lx = ((clientX - r.left) * sx) / this.px
    const ly = ((clientY - r.top) * sx) / this.px
    return { x: lx - this.vw / 2 + this.cam.x, y: ly - this.vh / 2 + this.cam.y }
  }

  shake(a: number) {
    this.shakeAmp = Math.max(this.shakeAmp, a)
  }

  /** 결과 화면 전에 숫자와 연출을 치운다 */
  clearFx() {
    this.nums = []
    this.lines = []
  }

  // ===== 땅 만들기 (깊이가 바뀔 때 한 번) =====
  private build(depth: number) {
    const look = LOOKS[depthDef(depth).look]
    this.look = look
    let seed = 1000 + depth * 17
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    const c = document.createElement('canvas')
    c.width = WORLD
    c.height = WORLD
    const g = c.getContext('2d')!
    g.imageSmoothingEnabled = false
    const floor = img('tile/floor')
    const T = 16
    for (let y = 0; y < WORLD; y += T)
      for (let x = 0; x < WORLD; x += T) {
        const r = rnd()
        const [tx, ty] = r < 0.14 ? look.details[Math.floor(rnd() * look.details.length)]! : look.base
        g.drawImage(floor, tx * T, ty * T, T, T, x, y, T, T)
      }
    if (look.patch) {
      const [px, py] = look.patch
      for (let i = 0; i < 34; i++) {
        const x = Math.floor(rnd() * (WORLD / T - 4)) * T
        const y = Math.floor(rnd() * (WORLD / T - 4)) * T
        g.drawImage(floor, px * T, py * T, 64, 64, x, y, 64, 64)
      }
    }
    if (look.tint) {
      g.globalCompositeOperation = 'multiply'
      g.fillStyle = look.tint
      g.fillRect(0, 0, WORLD, WORLD)
      g.globalCompositeOperation = 'source-over'
    }
    this.ground = c
    // 쓰러진 적의 흔적이 쌓이는 층
    const d = document.createElement('canvas')
    d.width = WORLD
    d.height = WORLD
    this.decal = d
    // 소품: 안쪽은 작은 것, 가장자리는 큰 나무·바위로 벽을 친다
    this.props = []
    const cut = (p: { sheet: string; r: [number, number, number, number] }) => frame(p.sheet, ...p.r)
    for (let i = 0; i < 260; i++) {
      const p = look.inner[Math.floor(rnd() * look.inner.length)]!
      const x = 30 + rnd() * (WORLD - 60)
      const y = 30 + rnd() * (WORLD - 60)
      if (Math.hypot(x - WORLD / 2, y - WORLD / 2) < 40) continue
      this.props.push({ x, y, c: cut(p), big: false })
    }
    for (let k = 0; k < 4; k++)
      for (let s = -40; s < WORLD + 40; s += 20 + rnd() * 14) {
        const p = look.border[Math.floor(rnd() * look.border.length)]!
        const j = rnd() * 26 - 6
        const [x, y] = k === 0 ? [s, j] : k === 1 ? [s, WORLD - j + 20] : k === 2 ? [j, s] : [WORLD - j, s]
        this.props.push({ x, y, c: cut(p), big: true })
      }
    this.props.sort((a, b) => a.y - b.y)
    this.cracks = []
    if (look.cracks)
      for (let i = 0; i < 90; i++) {
        let x = rnd() * WORLD
        let y = rnd() * WORLD
        let a = rnd() * Math.PI * 2
        for (let j = 0; j < 4; j++) {
          a += rnd() - 0.5
          const nx = x + Math.cos(a) * (6 + rnd() * 10)
          const ny = y + Math.sin(a) * (6 + rnd() * 10)
          this.cracks.push([x, y, nx, ny])
          x = nx
          y = ny
        }
      }
    this.air = []
    this.groundDepth = depth
  }

  // ===== 사건 → 연출 =====
  consume(events: RunEvent[], run: Run) {
    for (const e of events) {
      switch (e.type) {
        case 'swing': {
          const wide = e.r > 30
          this.anims.push({
            sheet: wide ? 'fx_slashslash02' : 'fx_slasharc',
            fw: wide ? 66 : 38,
            fh: wide ? 50 : 34,
            n: 6,
            fps: 40,
            x: e.x,
            y: e.y - 6,
            t: 0,
            rot: e.a + Math.PI / 2,
            flip: false,
            add: false,
            alpha: 1,
            ax: 0.5,
            ay: wide ? 0.85 : 0.8,
            follow: true,
          })
          break
        }
        case 'hit':
          this.onHit(e, run)
          break
        case 'kill':
          this.onKill(e, run)
          break
        case 'bolt':
          this.lines.push({ pts: e.pts, t: 0.22, total: 0.22, kind: 'bolt', x: 0, y: 0, r: 0 })
          for (const [x, y] of e.pts.slice(1)) this.anim('fx_elemental_thunder', 20, 28, 8, 30, x, y - 8, { ay: 0.8, add: true })
          this.flashT = Math.max(this.flashT, 0.05)
          this.shake(1.5)
          break
        case 'ring':
          this.lines.push({ pts: [], t: 0.35, total: 0.35, kind: 'ring', x: e.x, y: e.y, r: e.r })
          this.anim('fx_magic_shieldyellow', 24, 26, 6, 24, e.x, e.y - 10, {})
          this.shake(2)
          break
        case 'slam':
          this.anim('fx_elemental_rockspike', 54, 48, 10, 22, e.x, e.y + 6, { ay: 0.85 })
          this.anim('fx_elemental_explosion', 40, 40, 9, 22, e.x, e.y - 4, {})
          for (let i = 0; i < 24; i++) this.chunk(e.x + (Math.random() - 0.5) * e.r * 1.6, e.y + (Math.random() - 0.5) * e.r, '#8a6a50', 70, 2)
          this.shake(6)
          break
        case 'spit':
          for (let i = 0; i < 3; i++) this.spark(e.x, e.y - 4, '#ff6a5a', 30)
          break
        case 'hurt':
          this.shake(2.5)
          break
        case 'levelUp':
          this.anim('fx_magic_boost', 53, 35, 8, 16, run.hero.x, run.hero.y - 8, { add: true, follow: true })
          break
        case 'boss':
          // 땅을 뚫고 올라온다
          this.anim('fx_elemental_rockspike', 54, 48, 10, 18, e.x, e.y + 8, { ay: 0.85 })
          this.anim('fx_smoke_smoke', 32, 32, 6, 14, e.x - 14, e.y - 4, { alpha: 0.8 })
          this.anim('fx_smoke_smoke', 32, 32, 6, 14, e.x + 14, e.y - 4, { alpha: 0.8 })
          for (let i = 0; i < 30; i++) this.chunk(e.x + (Math.random() - 0.5) * 50, e.y + (Math.random() - 0.5) * 20, '#5a4436', 90, 2)
          this.shake(7)
          break
        case 'victory': {
          // 남은 적이 한꺼번에 흩어지고 신앙 동전이 쏟아진다
          e.foes.forEach(([x, y], i) => {
            if (i < 24) this.anims.push({ sheet: 'fx_smoke_smoke', fw: 32, fh: 32, n: 6, fps: 18, x, y: y - 6, t: -0.15 - Math.random() * 0.4, rot: 0, flip: false, add: false, alpha: 0.6, ax: 0.5, ay: 0.5 })
            for (let k = 0; k < 2; k++) this.chunk(x, y - 4, '#2a1a22', 60, 1)
          })
          for (let i = 0; i < 70; i++) {
            const a = Math.random() * Math.PI * 2
            const sp = 30 + Math.random() * 90
            const life = 2.2 + Math.random()
            this.parts.push({ x: e.x, y: e.y, z: 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: 120 + Math.random() * 140, life, max: life, color: '#ffd84a', size: 2, stick: true, coin: true })
          }
          break
        }
        default:
          break
      }
    }
  }

  private anim(sheet: string, fw: number, fh: number, n: number, fps: number, x: number, y: number, o: Partial<Anim>) {
    // 같은 연출이 화면을 덮지 않게 종류마다 개수를 묶는다
    const cap = ANIM_CAP[sheet]
    if (cap !== undefined && this.anims.reduce((k, a) => k + (a.sheet === sheet ? 1 : 0), 0) >= cap) return
    this.anims.push({ sheet, fw, fh, n, fps, x, y, t: 0, rot: 0, flip: Math.random() < 0.5, add: false, alpha: 1, ax: 0.5, ay: 0.5, ...o })
  }

  private onHit(e: Extract<RunEvent, { type: 'hit' }>, run: Run) {
    this.addNum(e, run)
    switch (e.src) {
      case 'slash':
        for (let i = 0; i < (e.crit ? 6 : 3); i++) this.spark(e.x, e.y + 3, e.crit ? '#ffe9a0' : '#ffffff', 60)
        // 펜리르: 검붉은 발톱 자국
        if (run.relics.fenrir && Math.random() < 0.6) this.anim('fx_claw_red', 32, 32, 4, 20, e.x, e.y + 2, { s: 1 + (run.relics.fenrir - 1) * 0.125 })
        if (e.crit) {
          this.anim('fx_attack_cutx', 32, 32, 4, 24, e.x, e.y + 2, { add: true })
          this.shake(1.2)
        }
        break
      case 'spear':
        this.anim('fx_magic_circlespark', 32, 32, 6, 30, e.x, e.y + 2, { add: true })
        break
      case 'arrow':
        this.anim('fx_elemental_flam', 25, 30, 8, 26, e.x, e.y + 2, { ay: 0.75 })
        break
      case 'wave':
        this.anim('fx_splash_teal', 44, 33, 10, 26, e.x, e.y + 4, { ay: 0.8, alpha: 0.6, s: 0.8 + ((run.relics.trident ?? 1) - 1) * 0.1 })
        break
      case 'ring':
        for (let i = 0; i < 3; i++) this.spark(e.x, e.y + 3, '#ffd84a', 50)
        break
      case 'bleed':
        // 피 웅덩이가 땅에 남는다
        if (Math.random() < 0.3) this.stain(e.x, e.y + 4, 3 + Math.random(), '#6a0a18', 0.45)
        this.parts.push({ x: e.x, y: e.y, z: 6, vx: 0, vy: 0, vz: 0, life: 1, max: 1, color: '#a0101e', size: 1, stick: true })
        break
      default:
        for (let i = 0; i < 2; i++) this.spark(e.x, e.y + 3, '#cfeeff', 50)
    }
  }

  /** 피해 숫자: 겹치면 합치고, 주인공 곁·후반의 자잘한 숫자는 줄이고, 수호자 피해는 한 줄로 모은다 */
  private addNum(e: Extract<RunEvent, { type: 'hit' }>, run: Run) {
    const h = run.hero
    if (e.boss) {
      const b = this.nums.find((n) => n.boss)
      if (b && b.age < 0.7) {
        b.amt += e.amt
        b.text = fmtNum(b.amt)
        b.life = Math.max(b.life, 0.6)
        b.crit = b.crit || e.crit
        return
      }
      this.nums = this.nums.filter((n) => !n.boss)
      this.nums.push({ x: e.x, y: e.y - 36, vy: 0, amt: e.amt, age: 0, crit: e.crit, boss: true, text: fmtNum(e.amt), color: '#ffd84a', life: 0.9, scale: 2 })
      return
    }
    if (Math.hypot(e.x - h.x, e.y - h.y) < 24) return
    const key = e.crit || e.big
    const rate = run.t > 120 ? 0.1 : e.src === 'slash' ? 0.6 : 0.25
    const x = e.x + (Math.random() - 0.5) * 20
    const y = e.y - 4 - Math.random() * 6
    const sc = e.crit ? 2 : 1
    // 가깝거나 글자가 겹치는 숫자에는 더해서 하나로
    for (const n of this.nums) {
      if (n.boss) continue
      const w = (n.text.length * 4 + 4) * Math.max(n.scale, sc)
      const near = n.age < 0.3 && Math.abs(n.x - e.x) < 12 && Math.abs(n.y - (e.y - 4)) < 16
      const over = Math.abs(n.x - x) < w && Math.abs(n.y - y) < 7 * Math.max(n.scale, sc)
      if (near || over) {
        n.amt += e.amt
        n.text = fmtNum(n.amt)
        if (e.crit && !n.crit) {
          n.crit = true
          n.color = '#ffd84a'
          n.scale = 2
        }
        n.life = Math.max(n.life, 0.5)
        return
      }
    }
    if (!key && Math.random() > rate) return
    if (this.nums.length >= MAX_NUMS) {
      const i = this.nums.findIndex((n) => !n.crit && !n.boss)
      if (i < 0 || !key) return
      this.nums.splice(i, 1)
    }
    this.nums.push({ x, y, vy: -34, amt: e.amt, age: 0, crit: e.crit, boss: false, text: fmtNum(e.amt), color: e.crit ? '#ffd84a' : e.color, life: e.crit ? 0.8 : 0.55, scale: sc })
  }

  private onKill(e: Extract<RunEvent, { type: 'kill' }>, run: Run) {
    const look = this.look
    const big = e.kind === 'boss' || e.kind === 'elite'
    // 몸 색 조각이 튀고 땅에 남는다
    let col = '#b04040'
    if (e.kind !== 'boss') {
      const w = this.walkerFor(e.kind, e.id)
      col = mainColor(w.sheet, 0, 0, 16, 16)
    }
    const n = e.kind === 'boss' ? 50 : e.kind === 'elite' ? 18 : 7
    for (let i = 0; i < n; i++) this.chunk(e.x, e.y - 4, i % 3 === 0 ? '#2a1a22' : col, e.kind === 'boss' ? 140 : 80, big ? 2 : 1)
    if (big || e.id % 2 === 0) this.anim('fx_smoke_smoke', 32, 32, 6, 24, e.x, e.y - 6, { alpha: 0.55 })
    // 땅의 흔적
    const d = this.decal?.getContext('2d')
    if (d) {
      d.globalAlpha = 0.22
      d.fillStyle = look.dark ? '#120818' : '#2a1a1a'
      const r = big ? 10 : 4
      d.beginPath()
      d.ellipse(Math.round(e.x), Math.round(e.y), r + Math.random() * 2, r * 0.55, 0, 0, Math.PI * 2)
      d.fill()
      d.globalAlpha = 1
    }
    if (e.kind === 'elite') {
      this.anim('fx_elemental_explosion', 40, 40, 9, 20, e.x, e.y - 8, {})
      this.shake(4)
    } else if (e.kind === 'boss') {
      for (let i = 0; i < 6; i++)
        this.anim('fx_elemental_explosion', 40, 40, 9, 16, e.x + (Math.random() - 0.5) * 40, e.y - 10 + (Math.random() - 0.5) * 30, { t: -i * 0.12 })
      this.flashT = 0.25
      this.shake(9)
    } else if (run.foes.length > 0) {
      this.shake(0.6)
    }
  }

  private stain(x: number, y: number, r: number, color: string, alpha: number) {
    const d = this.decal?.getContext('2d')
    if (!d) return
    d.globalAlpha = alpha
    d.fillStyle = color
    d.beginPath()
    d.ellipse(Math.round(x), Math.round(y), r, r * 0.6, 0, 0, Math.PI * 2)
    d.fill()
    d.globalAlpha = 1
  }

  private spark(x: number, y: number, color: string, speed: number) {
    const a = Math.random() * Math.PI * 2
    const s = speed * (0.4 + Math.random() * 0.6)
    this.parts.push({ x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: 20 + Math.random() * 40, life: 0.25, max: 0.25, color, size: 1, stick: false })
  }

  private chunk(x: number, y: number, color: string, speed: number, size: number) {
    const a = Math.random() * Math.PI * 2
    const s = speed * (0.3 + Math.random() * 0.7)
    const life = 1.6 + Math.random() * 0.8
    this.parts.push({ x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: 50 + Math.random() * 70, life, max: life, color, size, stick: true })
  }

  /** 적의 겉모습: 같은 역할 안에서도 id로 갈라 섞는다 */
  private walkerFor(kind: Foe['kind'], id: number): Walker {
    const list = this.look.roster[kind === 'boss' ? 'elite' : kind]
    return list[id % list.length]!
  }

  // ===== 그리기 =====
  draw(run: Run, dt: number) {
    this.time += dt
    const g = this.g
    const h = run.hero
    if (this.groundDepth !== run.depth) {
      this.build(run.depth)
      this.cam = { x: h.x, y: h.y }
    }
    const k = Math.min(1, dt * 10)
    this.cam.x += (h.x - this.cam.x) * k
    this.cam.y += (h.y - this.cam.y) * k
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 20)
    const sh = this.shakeAmp
    const sx = Math.round(this.cam.x - this.vw / 2 + (Math.random() - 0.5) * 2 * sh)
    const sy = Math.round(this.cam.y - this.vh / 2 + (Math.random() - 0.5) * 2 * sh)
    const X = (x: number) => Math.round(x - sx)
    const Y = (y: number) => Math.round(y - sy)

    // 땅과 흔적
    g.fillStyle = '#05040a'
    g.fillRect(0, 0, this.vw, this.vh)
    g.drawImage(this.ground!, sx, sy, this.vw, this.vh, 0, 0, this.vw, this.vh)
    g.drawImage(this.decal!, sx, sy, this.vw, this.vh, 0, 0, this.vw, this.vh)
    if (this.cracks.length) {
      g.strokeStyle = this.look.cracks!
      g.lineWidth = 1
      g.globalAlpha = 0.55 + 0.35 * Math.sin(this.time * 2.4)
      g.beginPath()
      for (const [ax, ay, bx, by] of this.cracks) {
        if (ax < sx - 20 || ax > sx + this.vw + 20 || ay < sy - 20 || ay > sy + this.vh + 20) continue
        g.moveTo(X(ax) + 0.5, Y(ay) + 0.5)
        g.lineTo(X(bx) + 0.5, Y(by) + 0.5)
      }
      g.stroke()
      g.globalAlpha = 1
    }

    // 보석과 상자
    for (const gem of run.gems) {
      const x = X(gem.x)
      const y = Y(gem.y)
      if (x < -20 || y < -20 || x > this.vw + 20 || y > this.vh + 20) continue
      if (gem.chest) {
        const bob = Math.round(Math.sin(this.time * 4) * 1.5)
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = 0.35 + 0.2 * Math.sin(this.time * 6)
        g.fillStyle = '#ffd84a'
        g.fillRect(x - 2, y - 40, 4, 34)
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
        g.drawImage(img('chest'), 0, 0, 16, 16, x - 8, y - 14 + bob, 16, 16)
      } else this.drawGem(x, y, gem.v)
    }

    // 수호자의 내리찍기 예고
    for (const t of run.teles) {
      const p = 1 - t.t / t.total
      g.globalAlpha = 0.2 + 0.3 * p
      g.fillStyle = '#c02a20'
      this.disc(X(t.x), Y(t.y), t.r, t.r * 0.55)
      g.globalAlpha = 0.55
      g.fillStyle = '#ff5a3a'
      this.disc(X(t.x), Y(t.y), t.r * p, t.r * p * 0.55)
      g.globalAlpha = 1
      g.strokeStyle = Math.floor(this.time * 12) % 2 ? '#ffd0a0' : '#ff6a5a'
      g.lineWidth = 1
      g.beginPath()
      g.ellipse(X(t.x) + 0.5, Y(t.y) + 0.5, t.r, t.r * 0.55, 0, 0, Math.PI * 2)
      g.stroke()
    }

    // 그림자
    g.fillStyle = 'rgba(8,6,16,0.38)'
    for (const f of run.foes) {
      if (!this.onScreen(f.x - sx, f.y - sy, 40)) continue
      const r = f.kind === 'boss' ? 20 : f.kind === 'elite' ? 11 : 6
      this.disc(X(f.x), Y(f.y), r, r * 0.4)
    }
    this.disc(X(h.x), Y(h.y), 6, 2.5)

    // 주인공 발밑 표시
    g.strokeStyle = 'rgba(255,230,150,0.55)'
    g.beginPath()
    g.ellipse(X(h.x) + 0.5, Y(h.y) + 0.5, 9, 4, 0, 0, Math.PI * 2)
    g.stroke()

    // 몸과 소품: 위에서 아래로
    type Body = { y: number; d: () => void }
    const bodies: Body[] = []
    for (const f of run.foes) if (this.onScreen(f.x - sx, f.y - sy, f.kind === 'boss' ? 90 : 30)) bodies.push({ y: f.y, d: () => this.drawFoe(f, X(f.x), Y(f.y), h.x, h.y) })
    for (const p of this.props) {
      const x = X(p.x)
      const y = Y(p.y)
      if (x < -p.c.width || x > this.vw + p.c.width || y < -4 || y > this.vh + p.c.height + 4) continue
      bodies.push({ y: p.y - (p.big ? 0 : 6), d: () => g.drawImage(p.c, x - (p.c.width >> 1), y - p.c.height) })
    }
    bodies.sort((a, b) => a.y - b.y)
    for (const b of bodies) b.d()

    // 날아가는 것
    const lvK = (id: 'gungnir' | 'apollo' | 'trident') => 1 + ((run.relics[id] ?? 1) - 1) * 0.125
    for (const s of run.shots) this.drawShot(s, X, Y, lvK(s.kind === 'spear' ? 'gungnir' : s.kind === 'arrow' ? 'apollo' : 'trident'))
    // 적이 쏜 것: 어두운 테두리의 붉은 구슬
    for (const b of run.bullets) {
      const x = X(b.x)
      const y = Y(b.y) - 2
      g.fillStyle = '#120a16'
      g.fillRect(x - 2, y - 3, 5, 7)
      g.fillRect(x - 3, y - 2, 7, 5)
      g.fillStyle = '#ff4a5a'
      g.fillRect(x - 2, y - 2, 5, 5)
      g.fillStyle = '#ffd0a0'
      g.fillRect(x - 1, y - 1, 2, 2)
    }

    // 연출: 그림 넘기기
    for (const a of this.anims) {
      a.t += dt
      if (a.t < 0) continue
      const i = Math.floor(a.t * a.fps)
      if (i >= a.n) continue
      const ax = a.follow ? X(h.x) : X(a.x)
      const ay = a.follow ? Y(h.y - 6) : Y(a.y)
      g.save()
      g.translate(ax, ay)
      if (a.rot) g.rotate(a.rot)
      if (a.flip) g.scale(-1, 1)
      g.globalAlpha = a.alpha
      if (a.add) g.globalCompositeOperation = 'lighter'
      const k = a.s ?? 1
      g.drawImage(img(a.sheet), i * a.fw, 0, a.fw, a.fh, -Math.round(a.fw * a.ax * k), -Math.round(a.fh * a.ay * k), Math.round(a.fw * k), Math.round(a.fh * k))
      g.restore()
    }
    this.anims = this.anims.filter((a) => a.t * a.fps < a.n)

    // 번개와 충격파
    this.drawLines(dt, X, Y)
    // 수호자는 연출에 묻히지 않게 반투명하게 한 번 더 그린다
    if (run.boss && this.onScreen(run.boss.x - sx, run.boss.y - sy, 60)) {
      g.globalAlpha = 0.6
      this.drawFoe(run.boss, X(run.boss.x), Y(run.boss.y), h.x, h.y)
      g.globalAlpha = 1
    }
    // 주인공은 연출 위에 그려 늘 보이게 한다
    this.drawHero(run, X(h.x), Y(h.y))

    // 조각과 불티
    for (const p of this.parts) {
      p.life -= dt
      if (p.z > 0 || !p.stick) {
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vz -= 260 * dt
        p.z = Math.max(0, p.z + p.vz * dt)
        if (p.z === 0) {
          p.vx *= 0.5
          p.vy *= 0.5
          if (p.stick && Math.abs(p.vz) > 30) p.vz = -p.vz * 0.35
          else p.vz = 0
        }
      }
      g.globalAlpha = p.stick ? Math.min(1, p.life / 0.4) : Math.min(1, (p.life / p.max) * 2)
      if (p.coin) g.drawImage(img('coin'), (Math.floor(this.time * 10 + p.max * 7) % 4) * 10, 0, 10, 10, X(p.x) - 5, Y(p.y - p.z) - 8, 10, 10)
      else {
        g.fillStyle = p.color
        g.fillRect(X(p.x), Y(p.y - p.z), p.size, p.size)
      }
    }
    g.globalAlpha = 1
    this.parts = this.parts.filter((p) => p.life > 0)
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900)

    // 주인공은 조각·불티보다도 위에
    this.drawHero(run, X(h.x), Y(h.y), true)

    // 공기
    this.drawAir(dt, sx, sy)

    // 세계 끝은 어둡게
    g.fillStyle = 'rgba(5,4,10,0.9)'
    if (sx < 0) g.fillRect(0, 0, -sx, this.vh)
    if (sy < 0) g.fillRect(0, 0, this.vw, -sy)
    if (sx + this.vw > WORLD) g.fillRect(WORLD - sx, 0, this.vw, this.vh)
    if (sy + this.vh > WORLD) g.fillRect(0, WORLD - sy, this.vw, this.vh)

    // 어둠과 가장자리 그늘
    this.drawShade(X(h.x), Y(h.y) - 6, h.hurt > 0)

    // 피해 숫자 (맨 위)
    for (const n of this.nums) {
      n.life -= dt
      n.age += dt
      if (!n.boss) {
        n.y += n.vy * dt
        n.vy += 60 * dt
      } else if (run.boss) n.y = run.boss.y - 52
      g.globalAlpha = Math.min(1, n.life * 4)
      if (n.boss && run.boss) n.x = run.boss.x
      this.text(n.text, X(n.x), Y(n.y), n.color, n.scale)
    }
    g.globalAlpha = 1
    this.nums = this.nums.filter((n) => n.life > 0)

    if (this.flashT > 0) {
      g.globalAlpha = Math.min(0.7, this.flashT * 3)
      g.fillStyle = '#ffffff'
      g.fillRect(0, 0, this.vw, this.vh)
      g.globalAlpha = 1
      this.flashT -= dt
    }

    // 화면에 키워 붙이기
    const o = this.out
    o.imageSmoothingEnabled = false
    const s = this.px
    o.drawImage(this.low, 0, 0, this.vw * s, this.vh * s)
  }

  private onScreen(x: number, y: number, m: number) {
    return x > -m && y > -m && x < this.vw + m && y < this.vh + m
  }

  private drawGem(x: number, y: number, v: number) {
    const g = this.g
    const [hi, mid, lo] = v >= 12 ? ['#ffd0d0', '#ff4a5a', '#8a1a2a'] : v >= 4 ? ['#d8ffd0', '#4ad86a', '#1a6a3a'] : ['#e0f6ff', '#4ab8ff', '#1a4a8a']
    const bob = Math.round(Math.sin(this.time * 5 + x * 0.3) * 0.8)
    const yy = y - 3 + bob
    g.fillStyle = '#120a16'
    g.fillRect(x - 1, yy - 3, 3, 7)
    g.fillRect(x - 2, yy - 2, 5, 5)
    g.fillRect(x - 3, yy - 1, 7, 3)
    g.fillStyle = lo
    g.fillRect(x - 1, yy - 2, 3, 5)
    g.fillRect(x - 2, yy - 1, 5, 3)
    g.fillStyle = mid
    g.fillRect(x - 1, yy - 1, 3, 3)
    g.fillRect(x, yy - 2, 1, 4)
    g.fillStyle = hi
    g.fillRect(x - 1, yy - 1, 1, 1)
    if (Math.sin(this.time * 7 + x) > 0.85) {
      g.fillStyle = '#ffffff'
      g.fillRect(x, yy - 4, 1, 1)
    }
  }

  private drawHero(run: Run, x: number, y: number, top = false) {
    const g = this.g
    const h = run.hero
    const mv = run.move
    const dir = h.moving ? dirOf(mv.x, mv.y) : dirOf(Math.cos(h.face), Math.sin(h.face))
    const step = h.moving ? Math.floor(h.walk) % 4 : 0
    if (run.over && run.result && !run.result.win) {
      // 쓰러짐: 옆으로 눕고 붉게 바랜다
      g.save()
      g.translate(x, y - 4)
      g.rotate(-Math.PI / 2)
      g.drawImage(frame('actor/knight', 0, 0, 16, 16, 'red'), -9, -9)
      g.restore()
      if (top) return
      g.globalAlpha = 0.28
      g.fillStyle = '#6a0010'
      g.fillRect(0, 0, this.vw, this.vh)
      g.globalAlpha = 1
      return
    }
    const variant = h.hurt > 0 && Math.floor(this.time * 20) % 2 === 0 ? 'flash' : 'plain'
    const c = frame('actor/knight', dir * 16, step * 16, 16, 16, variant === 'flash' ? 'flash' : 'light')
    g.drawImage(c, x - 8 - (variant === 'flash' ? 0 : 1), y - 16 - (variant === 'flash' ? 0 : 1))
  }

  private drawFoe(f: Foe, x: number, y: number, hx: number, hy: number) {
    const g = this.g
    const bob = 0
    if (f.kind === 'boss') {
      const b = this.look.boss
      const i = Math.floor(this.time * 8) % b.n
      const variant = f.flash > 0 ? 'flash' : 'plain'
      const a0 = g.globalAlpha
      // 보스 둘레의 기운 (덧그릴 때는 빼고)
      if (a0 >= 1) {
        g.globalAlpha = 0.35 + 0.1 * Math.sin(this.time * 5)
        g.fillStyle = '#12040a'
        this.disc(x, y - 2, b.fw * 0.5, b.fw * 0.18)
        g.globalAlpha = 1
      }
      const c = frame(b.sheet, i * b.fw, 0, b.fw, b.fh, 'dark')
      g.drawImage(c, x - (b.fw >> 1) - 1, y - b.fh + 3)
      if (variant === 'flash') {
        g.globalAlpha = 0.55 * a0
        g.drawImage(frame(b.sheet, i * b.fw, 0, b.fw, b.fh, 'flash'), x - (b.fw >> 1), y - b.fh + 4)
        g.globalAlpha = a0
      }
      return
    }
    const w = this.walkerFor(f.kind, f.id)
    const dir = dirOf(hx - f.x, hy - f.y)
    const step = Math.floor(f.phase) % 4
    const elite = f.kind === 'elite'
    const winding = f.wind > 0
    const c = frame(w.sheet, dir * 16, step * 16, 16, 16, elite ? 'gold' : winding ? 'red' : 'dark')
    const jit = winding ? (Math.floor(this.time * 30) % 2) * 2 - 1 : 0
    // 정예는 두 배 크기로
    const k = elite ? 2 : 1
    g.drawImage(c, x - 9 * k + jit, y - 17 * k + bob, 18 * k, 18 * k)
    if (f.flash > 0) {
      g.globalAlpha = 0.6
      g.drawImage(frame(w.sheet, dir * 16, step * 16, 16, 16, 'flash'), x - 8 * k, y - 16 * k + bob, 16 * k, 16 * k)
      g.globalAlpha = 1
    }
    if (f.bleedT > 0 && Math.floor(this.time * 6 + f.id) % 3 === 0) {
      this.parts.push({ x: f.x + (Math.random() - 0.5) * 6, y: f.y - 1, z: 8, vx: 0, vy: 0, vz: 0, life: 1.2, max: 1.2, color: '#c0182a', size: 1, stick: true })
      if (Math.random() < 0.04) this.stain(f.x + (Math.random() - 0.5) * 4, f.y + 1, 3 + Math.random(), '#5a0814', 0.4)
    }
    if (elite) {
      g.fillStyle = '#1a1220'
      g.fillRect(x - 13, y - 40, 26, 4)
      g.fillStyle = '#ffd84a'
      g.fillRect(x - 12, y - 39, Math.round(24 * Math.max(0, f.hp / f.max)), 2)
    }
  }

  private drawShot(s: Run['shots'][number], X: (v: number) => number, Y: (v: number) => number, k = 1) {
    const g = this.g
    const x = X(s.x)
    const y = Y(s.y) - 6
    const a = Math.atan2(s.vy, s.vx)
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    if (s.kind === 'spear') {
      // 은빛·푸른 꼬리 잔상 + 굵은 창대 + 흰 창끝 (단계가 오를수록 길다)
      g.globalCompositeOperation = 'lighter'
      for (let i = 1; i <= 4; i++) {
        g.globalAlpha = 0.25 - i * 0.05
        g.fillStyle = '#8fd3ff'
        this.thick(x - ca * (10 + i * 5) * k, y - sa * (10 + i * 5) * k, x - ca * (6 + i * 5) * k, y - sa * (6 + i * 5) * k, 3)
      }
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      g.fillStyle = '#6a4228'
      this.thick(x - ca * 14 * k, y - sa * 14 * k, x - ca * 2, y - sa * 2, 2)
      g.fillStyle = '#eaf6ff'
      this.thick(x - ca * 3, y - sa * 3, x + ca * 4 * k, y + sa * 4 * k, 2)
      g.fillStyle = '#8fd3ff'
      g.fillRect(Math.round(x + ca * 4 * k), Math.round(y + sa * 4 * k), 1, 1)
    } else if (s.kind === 'arrow') {
      // 아폴론: 긴 금빛 꼬리를 끄는 빛의 화살
      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = 0.5 - i * 0.14
        g.fillStyle = i === 0 ? '#ffd060' : '#ff8a20'
        this.thick(x - ca * (8 + i * 8) * k, y - sa * (8 + i * 8) * k, x - ca * i * 8 * k, y - sa * i * 8 * k, 3 - i)
      }
      g.globalAlpha = 1
      g.fillStyle = '#fff6c0'
      this.thick(x - ca * 10 * k, y - sa * 10 * k, x + ca * 3 * k, y + sa * 3 * k, 2)
      g.globalAlpha = 0.6
      g.fillStyle = '#ffb030'
      this.disc(x + ca * 3 * k, y + sa * 3 * k, 3 * k, 3 * k)
      g.globalAlpha = 1
      g.fillStyle = '#ffffff'
      g.fillRect(Math.round(x + ca * 3 * k), Math.round(y + sa * 3 * k), 2, 2)
      g.globalCompositeOperation = 'source-over'
    } else {
      const i = Math.floor(this.time * 10) % 4
      g.globalAlpha = Math.min(1, s.life * 2)
      g.save()
      g.translate(x, y + 4)
      g.rotate(a + Math.PI / 2)
      const w = Math.round(24 * k)
      g.drawImage(img('fx_wave_teal'), i * 24, 0, 24, 24, -(w >> 1), -(w >> 1), w, w)
      g.restore()
      g.globalAlpha = 1
      if (Math.random() < 0.4) this.parts.push({ x: s.x, y: s.y, z: 2, vx: 0, vy: 0, vz: 20, life: 0.3, max: 0.3, color: '#4ad8c0', size: 1, stick: false })
    }
  }

  private drawLines(dt: number, X: (v: number) => number, Y: (v: number) => number) {
    const g = this.g
    for (const l of this.lines) {
      l.t -= dt
      const p = 1 - l.t / l.total
      if (l.kind === 'bolt') {
        // 겉은 파랗게 넓게, 속은 하얗게 굵게
        const pts: [number, number][] = []
        for (let i = 0; i < l.pts.length; i++) {
          const [x, y] = l.pts[i]!
          pts.push([X(x), Y(y - 8)])
          if (i < l.pts.length - 1) {
            const [nx, ny] = l.pts[i + 1]!
            for (let k = 1; k < 4; k++) {
              const t = k / 4
              pts.push([X(x + (nx - x) * t + (Math.random() - 0.5) * 12), Y(y + (ny - y) * t - 8 + (Math.random() - 0.5) * 12)])
            }
          }
        }
        const fade = 1 - p
        g.globalCompositeOperation = 'lighter'
        for (const [wdt, col, al] of [
          [5, '#ff9a20', 0.45],
          [3, '#ffe66a', 0.9],
          [1, '#ffffff', 1],
        ] as const) {
          g.globalAlpha = al * fade
          g.fillStyle = col
          for (let i = 1; i < pts.length; i++) this.thick(pts[i - 1]![0], pts[i - 1]![1], pts[i]![0], pts[i]![1], wdt)
        }
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
      } else {
        const r = l.r * (0.3 + 0.7 * Math.min(1, p * 1.6))
        g.globalAlpha = 1 - p
        g.globalCompositeOperation = 'lighter'
        g.fillStyle = 'rgba(255,200,60,0.25)'
        this.disc(X(l.x), Y(l.y), r, r * 0.55)
        g.globalCompositeOperation = 'source-over'
        g.strokeStyle = '#ffe080'
        g.lineWidth = 3
        g.beginPath()
        g.ellipse(X(l.x), Y(l.y), r, r * 0.55, 0, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = '#fff6d0'
        g.lineWidth = 1
        g.beginPath()
        g.ellipse(X(l.x), Y(l.y), r - 4, (r - 4) * 0.55, 0, 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 1
      }
    }
    this.lines = this.lines.filter((l) => l.t > 0)
  }

  private drawAir(dt: number, sx: number, sy: number) {
    const g = this.g
    const want = Math.round((this.vw * this.vh) / 1800)
    while (this.air.length < want) this.air.push({ x: sx + Math.random() * this.vw, y: sy + Math.random() * this.vh, vx: 0, vy: 0, ph: Math.random() * 10 })
    const kind = this.look.air
    for (const a of this.air) {
      a.ph += dt
      if (kind === 'snow') {
        a.x += (Math.sin(a.ph) * 8 - 6) * dt
        a.y += 18 * dt
      } else if (kind === 'ember') {
        a.x += Math.sin(a.ph * 2) * 6 * dt
        a.y -= 16 * dt
      } else if (kind === 'leaf') {
        a.x += (10 + Math.sin(a.ph) * 10) * dt
        a.y += (6 + Math.cos(a.ph * 1.3) * 8) * dt
      } else if (kind === 'wisp') {
        a.x += Math.sin(a.ph * 0.7) * 5 * dt
        a.y -= 5 * dt
      } else {
        a.x += 12 * dt
        a.y += Math.sin(a.ph) * 3 * dt
      }
      // 화면 밖으로 나가면 반대편으로
      if (a.x < sx - 4) a.x += this.vw + 8
      if (a.x > sx + this.vw + 4) a.x -= this.vw + 8
      if (a.y < sy - 4) a.y += this.vh + 8
      if (a.y > sy + this.vh + 4) a.y -= this.vh + 8
      const x = Math.round(a.x - sx)
      const y = Math.round(a.y - sy)
      if (kind === 'snow') {
        g.fillStyle = 'rgba(255,255,255,0.85)'
        g.fillRect(x, y, a.ph % 3 > 1.5 ? 2 : 1, 1)
      } else if (kind === 'ember') {
        g.fillStyle = Math.sin(a.ph * 5) > 0 ? '#ffb040' : '#ff6020'
        g.fillRect(x, y, 1, 1)
      } else if (kind === 'leaf') {
        g.fillStyle = Math.sin(a.ph) > 0 ? '#c8e070' : '#88b040'
        g.fillRect(x, y, 2, 1)
      } else if (kind === 'wisp') {
        g.globalAlpha = 0.35 + 0.35 * Math.sin(a.ph * 2)
        g.fillStyle = '#b090ff'
        g.fillRect(x, y, 1, 2)
        g.globalAlpha = 1
      } else {
        g.fillStyle = 'rgba(255,230,180,0.6)'
        g.fillRect(x, y, 1, 1)
      }
    }
  }

  private drawShade(hx: number, hy: number, hurt: boolean) {
    const g = this.g
    const look = this.look
    if (look.dark > 0) {
      if (!this.dark || this.dark.width !== this.vw || this.dark.height !== this.vh) {
        this.dark = document.createElement('canvas')
        this.dark.width = this.vw
        this.dark.height = this.vh
      }
      const d = this.dark.getContext('2d')!
      d.globalCompositeOperation = 'source-over'
      d.clearRect(0, 0, this.vw, this.vh)
      d.fillStyle = `rgba(4,2,12,${look.dark})`
      d.fillRect(0, 0, this.vw, this.vh)
      d.globalCompositeOperation = 'destination-out'
      const r = Math.min(this.vw, this.vh) * 0.55
      const rg = d.createRadialGradient(hx, hy, r * 0.15, hx, hy, r)
      rg.addColorStop(0, 'rgba(0,0,0,1)')
      rg.addColorStop(1, 'rgba(0,0,0,0)')
      d.fillStyle = rg
      d.fillRect(0, 0, this.vw, this.vh)
      g.drawImage(this.dark, 0, 0)
    }
    const vg = g.createRadialGradient(this.vw / 2, this.vh / 2, Math.min(this.vw, this.vh) * 0.42, this.vw / 2, this.vh / 2, Math.max(this.vw, this.vh) * 0.72)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, hurt ? 'rgba(150,10,20,0.6)' : look.shade)
    g.fillStyle = vg
    g.fillRect(0, 0, this.vw, this.vh)
  }

  /** 굵은 선 (정사각 점을 이어 찍는다) */
  private thick(x0: number, y0: number, x1: number, y1: number, w: number) {
    const g = this.g
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    const o = Math.floor(w / 2)
    for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n) - o, Math.round(y0 + ((y1 - y0) * i) / n) - o, w, w)
  }

  private disc(x: number, y: number, rx: number, ry: number) {
    if (rx <= 0 || ry <= 0) return
    this.g.beginPath()
    this.g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    this.g.fill()
  }

  /** 3×5 숫자 글꼴. 오른쪽 아래로 어두운 그림자를 깔아 구멍이 막히지 않게 한다 */
  private text(s: string, x: number, y: number, color: string, scale: number) {
    const g = this.g
    const w = s.length * 4 * scale - scale
    const x0 = Math.round(x - w / 2)
    const y0 = Math.round(y)
    const paint = (dx: number, dy: number, col: string) => {
      g.fillStyle = col
      let cx = x0
      for (const ch of s) {
        const glyph = DIGITS[ch]
        if (!glyph) continue
        glyph.forEach((row, gy) => {
          for (let gx = 0; gx < row.length; gx++) if (row[gx] === '1') g.fillRect(cx + gx * scale + dx, y0 + gy * scale + dy, scale, scale)
        })
        cx += 4 * scale
      }
    }
    paint(1, 1, '#140c18')
    paint(0, 1, '#140c18')
    paint(1, 0, '#140c18')
    paint(0, 0, color)
  }
}
