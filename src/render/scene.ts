import { equipped, lookTier, swordTier } from '../game/meta'
import { CLASSES, type ClassId } from '../data/classes'
import { RARITY_COL, type Item } from '../data/gear'
import { regionOf, TOWN_DECO } from '../game/map'
import { RECOIL, SAFE_R, type BulletKind, type Foe, type Run, type RelicFrom, type RunEvent } from '../game/run'
import { frame, img, lieFrame, mainColor } from './assets'
import { arenaPost } from './arena'
import { buildChunk, lookOf, marksOf, propsIn, type Chunk } from './ground'
import { LOOKS, dirOf, type Look, type Walker } from './looks'

/**
 * 세계 화면. 낮은 해상도 캔버스(정수 배율)에 그리고 화면에 키워 붙인다.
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
  /** 다른 숫자와 겹치지 않게 위로 비킨 만큼 */
  oy?: number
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
/** 신의 힘마다 망토 빛깔 (어두운 깃, 바탕, 밝은 줄): 없으면 망토 없음 */
const CAPE: Partial<Record<ClassId | 'thor', readonly [string, string, string]>> = {
  thor: ['#7a1020', '#c8283a', '#e8485a'],
  odin: ['#1a2a5a', '#3a5aa8', '#6a8ad8'],
  loki: ['#1a4a1a', '#2e8a3a', '#5ac85a'],
  poseidon: ['#0a4a5a', '#1a8aa0', '#4ad0d8'],
  twins: ['#a8a090', '#e8e2d0', '#ffffff'],
  hades: ['#0a0610', '#2a1a3a', '#6a4a8a'],
  zeus: ['#8a6a10', '#e8c840', '#fff4a0'],
  hermes: ['#1a5a7a', '#4aa8d0', '#9ae8ff'],
  freyja: ['#7a2a4a', '#d0608a', '#ffb0d0'],
  valkyrie: ['#3a4a6a', '#9aaacc', '#e0e8ff'],
}
interface Line {
  pts: [number, number][]
  t: number
  total: number
  kind: 'bolt' | 'ring' | 'beam' | 'gaze' | 'moon' | 'gold' | 'peck' | 'trick' | 'thunder' | 'burst' | 'pillar' | 'meteor' | 'rise'
  /** burst·rise: 빛깔 */
  col?: string
  /** gaze: 바라보는 각도 */
  a?: number
  x: number
  y: number
  r: number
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
  '!': ['010', '010', '010', '000', '010'],
  '-': ['000', '000', '111', '000', '000'],
}

const MAX_NUMS = 14
/** 수호자 탄의 둘레빛 */
const SHOT_COL: Record<BulletKind, string> = { ice: '#8ad8ff', rock: '#ffa860', soul: '#8ae8ff', ember: '#ff8a2a', star: '#ffe85a', venom: '#9aff4a' }
const whites = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()
/** 그림 모양 그대로 짙은 색으로 칠한 판 (흰 테두리 바깥에 한 겹 더 두르는 용도) */
const tints = new Map<string, HTMLCanvasElement>()
/** 그림을 한 빛깔로 칠한 실루엣 (클래스 테두리용) */
function tintOf(c: HTMLCanvasElement, col: string, key: string) {
  const k = key + col
  let w = tints.get(k)
  if (w) return w
  w = document.createElement('canvas')
  w.width = c.width
  w.height = c.height
  const g = w.getContext('2d')!
  g.drawImage(c, 0, 0)
  g.globalCompositeOperation = 'source-atop'
  g.fillStyle = col
  g.fillRect(0, 0, w.width, w.height)
  tints.set(k, w)
  return w
}
function whiteOf(c: HTMLCanvasElement) {
  let w = whites.get(c)
  if (w) return w
  w = document.createElement('canvas')
  w.width = c.width
  w.height = c.height
  const g = w.getContext('2d')!
  g.drawImage(c, 0, 0)
  g.globalCompositeOperation = 'source-atop'
  g.fillStyle = '#12081a'
  g.fillRect(0, 0, w.width, w.height)
  whites.set(c, w)
  return w
}
const fmtNum = (a: number) => {
  const n = Math.max(1, Math.round(a))
  return n >= 10000 ? `${Math.round(n / 1000)}K` : String(n)
}
const ANIM_CAP: Record<string, number> = { fx_splash_teal: 3, fx_claw_red: 5, fx_elemental_flam: 6, fx_magic_circlespark: 6, fx_smoke_smoke: 10, fx_attack_cutx: 4, fx_elemental_thunder: 8 }

type Body = { y: number; d: () => void }


export class Scene {
  readonly low = document.createElement('canvas')
  private g = this.low.getContext('2d')!
  private readonly out: CanvasRenderingContext2D
  vw = 320
  vh = 180
  /** 낮은 해상도 한 칸 = 화면 몇 픽셀 */
  private px = 4
  cam = { x: 0, y: 0 }
  private shakeAmp = 0
  private flashT = 0
  /** 주인공이 맞았을 때 화면 가장자리가 붉게 번쩍이는 시간 */
  private hurtT = 0
  private hurtK = 1
  /** 유물을 주운 자리와 때 (빛기둥 연출) */
  private relicFx: { x: number; y: number; from: RelicFrom; at: number } | null = null
  /** 수호자가 땅에서 솟기 시작한 때 */
  private riseAt = -9
  private parts: Particle[] = []
  private nums: Num[] = []
  private anims: Anim[] = []
  private lines: Line[] = []
  /** 기본 베기의 굵은 초승달 자국 (주인공을 따라간다) */
  private arcs: { a: number; r: number; t: number }[] = []
  /** 맞은 적 몸에 남는 베인 자국 (잠깐) */
  private cuts: { x: number; y: number; a: number; t: number; crit: boolean }[] = []
  /** 적이 쓰러질 때 번쩍 터지는 흰 별 */
  private pops: { x: number; y: number; t: number; max: number; big: boolean }[] = []
  /** 쓰러져 날아가는 몸 */
  private bodies: { c: HTMLCanvasElement; fl: HTMLCanvasElement; lie: HTMLCanvasElement; col: string; x: number; y: number; vx: number; vy: number; z: number; vz: number; t: number; k: number; spin: number }[] = []
  /** 주인공이 칼을 휘두르기 시작한 때와 방향 */
  private swingAt = -9
  private swingA = 0
  private air: Air[] = []
  private chunks = new Map<number, Chunk>()
  private gateT = new Map<number, number>()
  private look: Look = LOOKS.field
  private started = false
  private time = 0
  /** 제단 창이 열렸을 때 주인공을 화면 한쪽으로 비켜 보이게 하는 카메라 치우침 */
  lean = { x: 0, y: 0 }
  private leanNow = { x: 0, y: 0 }
  /** 걷는 쪽을 조금 더 보여 주는 카메라 앞당김 */
  private lead = { x: 0, y: 0 }
  private frame = { x: 0, y: 0 }
  /** 지금 가야 할 곳 (화면 밖이면 가장자리에 화살표) */
  target: { x: number; y: number } | null = null
  private pulseT = 0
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
    // 세로 휴대폰은 가로가 너무 좁아지지 않게 가로 기준으로 키운다 (앞이 170픽셀 남짓 보이게, 주인공이 잘 보이도록)
    // 화면이 작아 정수배로는 너무 멀리 보일 때만 소수 배율을 쓴다 (픽셀 크기가 조금 고르지 않아도 가까이 보이는 편이 낫다)
    const want = H > W * 1.2 ? W / 215 : Math.min(W, H) / 270
    this.px = want < 2 ? Math.max(1, want) : Math.round(want)
    this.vw = Math.ceil(W / this.px)
    this.vh = Math.ceil(H / this.px)
    this.low.width = this.vw
    this.low.height = this.vh
    this.g.imageSmoothingEnabled = false
    this.dark = null
  }

  /** 마지막으로 그린 화면 왼쪽 위의 세계 좌표 */
  private viewX = 0
  private viewY = 0
  /** 세계 좌표를 화면(CSS 픽셀) 좌표로 (마을 건물 이름표용) */
  toScreen(wx: number, wy: number) {
    const r = this.canvas.getBoundingClientRect()
    const k = (this.px * r.width) / this.canvas.width
    return { x: (wx - this.viewX) * k, y: (wy - this.viewY) * k }
  }

  toWorld(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect()
    const sx = this.canvas.width / r.width
    const lx = ((clientX - r.left) * sx) / this.px
    const ly = ((clientY - r.top) * sx) / this.px
    return { x: lx - this.vw / 2 + this.cam.x, y: ly - this.vh / 2 + this.cam.y }
  }

  /** 제단에서 무언가를 바쳤을 때 주인공 둘레가 한 번 빛난다 */
  pulse() {
    this.pulseT = 0.6
  }

  shake(a: number) {
    this.shakeAmp = Math.max(this.shakeAmp, a)
  }

  /** 결과 화면 전에 숫자와 연출을 치운다 */
  clearFx() {
    this.nums = []
    this.hurtT = 0
    this.relicFx = null
    this.lines = []
    this.arcs = []
    this.cuts = []
    this.pops = []
    this.bodies = []
  }

  // ===== 땅: 지역 하나씩, 가까이 갈 때 그려 둔다 =====
  private groundOf(run: Run, region: number): Chunk {
    let c = this.chunks.get(region)
    if (!c) {
      c = buildChunk(run.map, region)
      this.chunks.set(region, c)
      // 멀리 있는 지역의 그림은 놓아준다 (쓰러진 적의 흔적도 함께)
      for (const k of [...this.chunks.keys()]) if (Math.abs(k - region) > 2) this.chunks.delete(k)
    }
    return c
  }
  private chunkAt(x: number) {
    return this.chunks.get(regionOf(x)) ?? null
  }

  // ===== 성소·문·수호자의 터 =====
  private landmarks(run: Run, sx: number, sy: number, bodies: Body[]) {
    const map = run.map
    const vis = (x: number, y: number, m: number) => this.onScreen(x - sx, y - sy, m)
    for (const s of map.shrines) {
      if (!vis(s.x, s.y, 80)) continue
      const on = s.region <= run.meta.reach
      const here = run.meta.shrine === s.region
      bodies.push({ y: s.y, d: () => this.drawShrine(Math.round(s.x - sx), Math.round(s.y - sy), on, here, s.region === 0, run.meta.stars) })
      // 양옆 화로
      for (const side of [-1, 1]) bodies.push({ y: s.y - 6, d: () => this.drawBrazier(Math.round(s.x + side * 28 - sx), Math.round(s.y - 6 - sy), on, 18) })
      if (s.region === 0)
        for (const [dx, dy] of [
          [-70, -40],
          [70, -40],
          [-90, 50],
          [90, 50],
        ] as const)
          bodies.push({ y: s.y + dy, d: () => this.drawBrazier(Math.round(s.x + dx - sx), Math.round(s.y + dy - sy), true, 22) })
    }
    // 모닥불 마을: 성소 곁의 모닥불과 천막 두 채, 통나무 걸상
    const town = map.shrines.find((s) => s.region === 0)
    if (town) {
      const draw: ((x: number, y: number) => void)[] = [
        (x, y) => this.drawCampfire(x, y),
        (x, y) => this.drawLog(x, y),
        (x, y) => this.drawTent(x, y, '#c8503c', '#8a2c24'),
        (x, y) => this.drawTent(x, y, '#4c78b4', '#2c4878'),
        (x, y) => this.drawTent(x, y, '#d8a040', '#8a6020'),
      ]
      for (const [i, [dx, dy]] of TOWN_DECO.entries()) {
        const d = draw[i]!
        const x = town.x + dx
        const y = town.y + dy
        if (!vis(x, y, 40) || run.blocked(x, y)) continue
        bodies.push({ y, d: () => d(Math.round(x - sx), Math.round(y - sy)) })
      }
    }
    // 마을 시설: 대장간·신들의 전당·보관함 (제단은 성소가 맡는다)
    const at = run.facility()
    for (const f of map.facilities) {
      const id = f.id
      if (id === 'altar' || !vis(f.x, f.y - 30, 90)) continue
      const by = f.y - 2
      // 문 앞 발판은 몸보다 먼저 (바닥)
      bodies.push({ y: f.y - 40, d: () => this.drawFacilityMat(id, Math.round(f.x - sx), Math.round(f.y + 8 - sy), at === f.id) })
      bodies.push({ y: by, d: () => this.drawFacility(id, Math.round(f.x - sx), Math.round(by - sy), at === f.id) })
      if (f.id === 'forge') bodies.push({ y: f.y + 4, d: () => this.drawAnvil(Math.round(f.x - 24 - sx), Math.round(f.y + 4 - sy)) })
    }
    // 보물 숲의 상자와 비밀 신단
    for (const c of map.chests) {
      if (!vis(c.x, c.y, 40)) continue
      const open = run.chestOpen(c.id)
      bodies.push({ y: c.y, d: () => this.drawWorldChest(Math.round(c.x - sx), Math.round(c.y - sy), open) })
    }
    for (const se of map.secrets) {
      if (!vis(se.x, se.y, se.r + 40)) continue
      const won = run.ruinWon(se.id)
      const live = run.trial?.ruin.id === se.id
      bodies.push({ y: se.y, d: () => this.drawSecretShrine(Math.round(se.x - sx), Math.round(se.y - sy), won, live) })
    }
    for (const gt of map.gates) {
      if (!vis(gt.x, gt.y, 90)) continue
      const open = run.beaten(gt.region)
      // 막 열린 문은 창살이 땅으로 내려간다
      const t0 = this.gateT.get(gt.region)
      const sink = !open ? 0 : t0 === undefined ? 1 : Math.min(1, (this.time - t0) / 1.4)
      if (sink < 1) bodies.push({ y: gt.y + 30, d: () => this.drawBars(Math.round(gt.x - sx), Math.round(gt.y - sy), sink) })
      for (const side of [-1, 1]) {
        const py = gt.y + side * 48
        bodies.push({ y: py, d: () => this.drawPillar(Math.round(gt.x - sx), Math.round(py - sy), open) })
      }
      if (!open) bodies.push({ y: gt.y + 40, d: () => this.drawBarrier(Math.round(gt.x - sx), Math.round(gt.y - sy)) })
    }
    for (const l of map.lairs) {
      if (!vis(l.x, l.y, l.r + 40)) continue
      const awake = !run.beaten(l.region)
      const marks = marksOf(l.region)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5
        const tx = l.x + Math.cos(a) * l.r * 0.62
        const ty = l.y + Math.sin(a) * l.r * 0.42
        // 길이 들어오는 서쪽은 비워 둔다 (들어선 주인공 앞을 가리지 않게, 문처럼 트인 자리)
        if (Math.cos(a) < -0.8) continue
        if (run.blocked(tx, ty)) continue
        // 수호자 몸 앞에 선 횃불은 비쳐 보이게 (몸통을 꿰뚫어 보이지 않게)
        const b = run.boss
        const hh = run.hero
        const veil = (b && Math.abs(tx - b.x) < 34 && ty > b.y - 6 && ty < b.y + 46) || (Math.abs(tx - hh.x) < 14 && ty > hh.y - 4 && ty < hh.y + 34)
        bodies.push({ y: ty, d: () => {
          if (veil) this.g.globalAlpha = 0.28
          arenaPost(this.g, marks, Math.round(tx - sx), Math.round(ty - sy), awake, this.time, i, img('fx_particle_fire'))
          this.g.globalAlpha = 1
        } })
      }
    }
  }

  private drawShrine(x: number, y: number, on: boolean, here: boolean, town: boolean, stars: number) {
    const g = this.g
    const w = town ? 26 : 20
    // 돌 단
    g.fillStyle = '#0b0818'
    g.fillRect(x - w - 1, y - 9, w * 2 + 2, 13)
    g.fillStyle = '#4a4070'
    g.fillRect(x - w, y - 8, w * 2, 11)
    g.fillStyle = '#6c5fa0'
    g.fillRect(x - w, y - 8, w * 2, 2)
    g.fillStyle = '#2c2450'
    g.fillRect(x - w, y + 1, w * 2, 2)
    if (on) for (let k = -w + 4; k < w - 2; k += 6) {
      g.fillStyle = '#ffd25a'
      g.fillRect(x + k, y - 3, 2, 1)
    }
    // 받침과 구슬
    g.drawImage(img('tile/dungeon'), 5 * 16, 2 * 16, 16, 16, x - 8, y - 22, 16, 16)
    if (town) {
      for (const side of [-1, 1]) g.drawImage(frame('actor/goldstatue', side < 0 ? 48 : 32, 0, 16, 16), x + side * 18 - 8, y - 22)
    }
    g.globalCompositeOperation = 'lighter'
    const pulse = 0.5 + 0.15 * Math.sin(this.time * 3)
    const col = on ? `rgba(150,215,255,${here ? pulse : pulse * 0.6})` : 'rgba(120,110,150,0.18)'
    const gl = g.createRadialGradient(x, y - 16, 1, x, y - 16, town ? 30 : 22)
    gl.addColorStop(0, col)
    gl.addColorStop(1, 'rgba(150,215,255,0)')
    g.fillStyle = gl
    g.fillRect(x - 32, y - 48, 64, 50)
    // 빛줄기: 지금 일어날 자리인 성소
    if (here) {
      const ray = g.createLinearGradient(0, y - 90, 0, y - 10)
      ray.addColorStop(0, 'rgba(255,220,140,0)')
      ray.addColorStop(1, `rgba(255,220,140,${0.16 + stars * 0.01})`)
      g.fillStyle = ray
      g.fillRect(x - 6, y - 90, 12, 80)
    }
    g.globalCompositeOperation = 'source-over'
  }

  private drawCampfire(x: number, y: number) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.4)'
    this.disc(x, y + 1, 11, 4)
    // 둘레 돌
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const px = Math.round(x + Math.cos(a) * 9)
      const py = Math.round(y + Math.sin(a) * 4)
      g.fillStyle = '#1a1424'
      g.fillRect(px - 2, py - 2, 5, 4)
      g.fillStyle = i % 2 ? '#8a8090' : '#a49ab0'
      g.fillRect(px - 1, py - 2, 3, 3)
    }
    // 엇갈린 장작
    g.fillStyle = '#2a1408'
    g.fillRect(x - 7, y - 3, 14, 4)
    g.fillStyle = '#7a4420'
    g.fillRect(x - 6, y - 3, 12, 2)
    g.fillStyle = '#5a3016'
    g.fillRect(x - 2, y - 6, 4, 8)
    // 불꽃 두 겹
    const f = Math.floor(this.time * 12) % 12
    g.drawImage(img('fx_particle_fire'), f * 8, 0, 8, 12, x - 6, y - 15, 12, 18)
    g.drawImage(img('fx_particle_fire'), ((f + 5) % 12) * 8, 0, 8, 12, x - 3, y - 12, 8, 12)
    g.globalCompositeOperation = 'lighter'
    const r = 34 + Math.sin(this.time * 7) * 3
    const gl = g.createRadialGradient(x, y - 4, 1, x, y - 4, r)
    gl.addColorStop(0, 'rgba(255,170,70,0.45)')
    gl.addColorStop(1, 'rgba(255,120,40,0)')
    g.fillStyle = gl
    g.fillRect(x - r, y - 4 - r, r * 2, r * 2)
    g.globalCompositeOperation = 'source-over'
    // 오르는 불티
    for (let i = 0; i < 3; i++) {
      const t = (this.time * 0.8 + i / 3) % 1
      g.fillStyle = t < 0.5 ? '#ffd25a' : '#ff8a2a'
      g.fillRect(Math.round(x + Math.sin(this.time * 3 + i * 2) * 3), Math.round(y - 14 - t * 22), 1, 1)
    }
  }

  private drawTent(x: number, y: number, cloth: string, dark: string) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.35)'
    this.disc(x, y + 1, 20, 5)
    const W = 18
    const Hh = 22
    for (let r = 0; r <= Hh; r++) {
      const half = Math.round((r / Hh) * W)
      const yy = y - Hh + r
      g.fillStyle = '#1a1020'
      g.fillRect(x - half - 1, yy, half * 2 + 2, 1)
      g.fillStyle = cloth
      g.fillRect(x - half, yy, half * 2, 1)
      g.fillStyle = dark
      g.fillRect(x, yy, half, 1)
    }
    // 줄무늬와 열린 입구
    g.fillStyle = 'rgba(255,240,220,0.35)'
    for (let r = 4; r < Hh; r += 6) g.fillRect(x - Math.round((r / Hh) * W) + 1, y - Hh + r, Math.round((r / Hh) * W) - 1, 1)
    g.fillStyle = '#1a1020'
    for (let r = 10; r <= Hh; r++) {
      const half = Math.round(((r - 10) / (Hh - 10)) * 5)
      g.fillRect(x - half, y - Hh + r, half * 2 + 1, 1)
    }
    // 꼭대기 깃대
    g.fillStyle = '#3a2418'
    g.fillRect(x, y - Hh - 5, 1, 6)
    g.fillStyle = cloth
    g.fillRect(x + 1, y - Hh - 5, 4, 2)
  }

  /** 마을 시설 건물: 바닥 가운데가 (x, y) */
  private drawFacility(id: 'forge' | 'hall' | 'chest', x: number, y: number, near: boolean) {
    const g = this.g
    const im = img(id === 'forge' ? 'town/forge' : id === 'hall' ? 'town/hall' : 'town/storage')
    const w = im.width
    const hh = im.height
    g.fillStyle = 'rgba(8,6,16,0.35)'
    this.disc(x, y + 1, w * 0.5, 6)
    g.drawImage(im, x - (w >> 1), y - hh)
    g.globalCompositeOperation = 'lighter'
    if (id === 'forge') {
      // 화덕 불빛이 일렁이고 굴뚝에서 연기가 오른다
      const r = 20 + Math.sin(this.time * 9) * 2 + Math.sin(this.time * 23) * 1
      const gl = g.createRadialGradient(x - 10, y - 8, 1, x - 10, y - 8, r)
      gl.addColorStop(0, 'rgba(255,150,50,0.55)')
      gl.addColorStop(1, 'rgba(255,90,30,0)')
      g.fillStyle = gl
      g.fillRect(x - 10 - r, y - 8 - r, r * 2, r * 2)
      const f = Math.floor(this.time * 12) % 12
      g.drawImage(img('fx_particle_fire'), f * 8, 0, 8, 12, x - 14, y - 16, 8, 12)
    } else if (id === 'hall') {
      g.globalAlpha = 0.25 + 0.12 * Math.sin(this.time * 2)
      const gl = g.createRadialGradient(x, y - 22, 1, x, y - 22, 26)
      gl.addColorStop(0, 'rgba(255,230,150,0.8)')
      gl.addColorStop(1, 'rgba(255,200,90,0)')
      g.fillStyle = gl
      g.fillRect(x - 26, y - 48, 52, 52)
      g.globalAlpha = 1
    } else {
      g.globalAlpha = 0.35 + 0.15 * Math.sin(this.time * 1.6)
      const gl = g.createRadialGradient(x, y - 31, 1, x, y - 31, 8)
      gl.addColorStop(0, 'rgba(255,220,130,0.9)')
      gl.addColorStop(1, 'rgba(255,200,90,0)')
      g.fillStyle = gl
      g.fillRect(x - 8, y - 39, 16, 16)
      g.globalAlpha = 1
    }
    g.globalCompositeOperation = 'source-over'
    if (id === 'forge') {
      for (let i = 0; i < 4; i++) {
        const t = (this.time * 0.35 + i / 4) % 1
        const px = Math.round(x + 14 + Math.sin(this.time * 1.3 + i * 1.7) * 2 + t * 6)
        const py = Math.round(y - 54 - t * 26)
        const s = 2 + Math.round(t * 3)
        g.globalAlpha = 0.55 * (1 - t)
        g.fillStyle = '#c8c0d0'
        g.fillRect(px - (s >> 1), py - (s >> 1), s, s)
      }
      g.globalAlpha = 1
    }
    // 가까이 서 있으면 지붕 위에 작은 금빛 표식
    if (near) {
      const by = y - hh - 8 + Math.round(Math.sin(this.time * 4) * 1.5)
      g.fillStyle = '#0a0610'
      g.fillRect(x - 3, by - 1, 7, 7)
      g.fillStyle = '#ffd84a'
      g.fillRect(x - 2, by, 5, 5)
      g.fillStyle = '#fff4c0'
      g.fillRect(x - 1, by + 1, 2, 2)
    }
  }

  /** 문 앞 발판: 들어서면 시설 창이 열린다 */
  private drawFacilityMat(id: 'forge' | 'hall' | 'chest', x: number, y: number, near: boolean) {
    const g = this.g
    const cx = id === 'forge' ? x + 9 : x
    const col = id === 'forge' ? '#ffa050' : id === 'hall' ? '#ffd84a' : '#6ad8c0'
    g.fillStyle = 'rgba(60,40,30,0.45)'
    this.disc(cx, y, 15, 6)
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = near ? 0.75 : 0.25 + 0.12 * Math.sin(this.time * 2.4)
    g.strokeStyle = col
    g.setLineDash([3, 2])
    g.lineDashOffset = -Math.floor(this.time * 5)
    g.beginPath()
    g.ellipse(cx + 0.5, y + 0.5, 14, 5.5, 0, 0, Math.PI * 2)
    g.stroke()
    g.setLineDash([])
    g.lineDashOffset = 0
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
  }

  private drawAnvil(x: number, y: number) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.35)'
    this.disc(x, y + 1, 9, 3)
    g.drawImage(img('town/anvil'), x - 10, y - 14)
    // 가끔 튀는 불티
    const t = (this.time * 1.1) % 1
    if (t < 0.3)
      for (let i = 0; i < 3; i++) {
        g.fillStyle = i % 2 ? '#ffd25a' : '#ff8a2a'
        g.fillRect(Math.round(x + (i - 1) * (2 + t * 14)), Math.round(y - 13 - t * 16 + t * t * 30), 1, 1)
      }
  }

  /** 보물 숲의 상자: 닫혀 있으면 금빛이 숨 쉬고, 열리면 뚜껑이 젖혀진다 */
  private drawWorldChest(x: number, y: number, open: boolean) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.4)'
    this.disc(x, y + 1, 11, 4)
    if (!open) {
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = 0.3 + 0.18 * Math.sin(this.time * 3)
      g.fillStyle = '#ffd84a'
      this.disc(x, y - 6, 16, 11)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      g.drawImage(img('chest'), 0, 0, 16, 16, x - 12, y - 22, 24, 24)
      for (let i = 0; i < 3; i++) {
        const t = (this.time * 0.7 + i / 3) % 1
        g.fillStyle = '#fff4c0'
        g.globalAlpha = 1 - t
        g.fillRect(Math.round(x - 9 + i * 9 + Math.sin(this.time * 2 + i) * 2), Math.round(y - 14 - t * 18), 1, 1)
      }
      g.globalAlpha = 1
    } else {
      // 열린 상자: 어두운 속과 젖혀진 뚜껑
      g.fillStyle = '#1a0e08'
      g.fillRect(x - 11, y - 12, 22, 13)
      g.fillStyle = '#7a4420'
      g.fillRect(x - 10, y - 11, 20, 11)
      g.fillStyle = '#2a1408'
      g.fillRect(x - 8, y - 11, 16, 4)
      g.fillStyle = '#c89a40'
      g.fillRect(x - 10, y - 7, 20, 1)
      g.fillStyle = '#1a0e08'
      g.fillRect(x - 11, y - 19, 22, 7)
      g.fillStyle = '#9a5a2a'
      g.fillRect(x - 10, y - 18, 20, 5)
      g.fillStyle = '#c89a40'
      g.fillRect(x - 1, y - 18, 2, 5)
    }
  }

  /** 비밀 신단: 좁은 샛길 끝의 푸른 돌 오벨리스크와 둥근 단 */
  private drawSecretShrine(x: number, y: number, won: boolean, live: boolean) {
    const g = this.g
    const col = live ? '#ff5a4a' : won ? '#6a7a88' : '#5af0c0'
    // 둥근 단
    g.fillStyle = '#16202a'
    this.disc(x, y + 2, 30, 13)
    g.fillStyle = '#3a4a58'
    this.disc(x, y + 1, 28, 11)
    g.fillStyle = '#4c5e6e'
    this.disc(x, y, 24, 9)
    // 단 가장자리의 글자 돌 여섯
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + this.time * (won ? 0 : 0.3)
      const px = Math.round(x + Math.cos(a) * 21)
      const py = Math.round(y + Math.sin(a) * 7)
      g.fillStyle = won ? '#3a4a58' : col
      g.globalAlpha = won ? 1 : 0.6 + 0.4 * Math.sin(this.time * 3 + i)
      g.fillRect(px - 1, py - 1, 3, 2)
    }
    g.globalAlpha = 1
    // 오벨리스크
    g.fillStyle = '#0a0e16'
    g.fillRect(x - 6, y - 34, 13, 34)
    g.fillRect(x - 4, y - 38, 9, 4)
    g.fillStyle = '#4a6070'
    g.fillRect(x - 5, y - 33, 11, 32)
    g.fillRect(x - 3, y - 37, 7, 4)
    g.fillStyle = '#6a8494'
    g.fillRect(x - 5, y - 33, 3, 32)
    g.fillStyle = '#2e3c4a'
    g.fillRect(x + 4, y - 33, 2, 32)
    // 빛나는 새김 글자
    g.fillStyle = col
    for (const [dx, dy] of [
      [0, -30],
      [-1, -26],
      [1, -26],
      [0, -22],
      [0, -18],
      [-1, -14],
      [1, -12],
      [0, -8],
    ] as const)
      g.fillRect(x + dx, y + dy, 1, 2)
    if (!won) {
      g.globalCompositeOperation = 'lighter'
      const r = 22 + Math.sin(this.time * 3) * 3
      const gl = g.createRadialGradient(x, y - 20, 1, x, y - 20, r)
      gl.addColorStop(0, live ? 'rgba(255,90,70,0.5)' : 'rgba(90,240,190,0.45)')
      gl.addColorStop(1, 'rgba(90,240,190,0)')
      g.fillStyle = gl
      g.fillRect(x - r, y - 20 - r, r * 2, r * 2)
      g.globalCompositeOperation = 'source-over'
    }
  }

  private drawLog(x: number, y: number) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.35)'
    this.disc(x, y + 1, 12, 3)
    g.fillStyle = '#1a0e08'
    g.fillRect(x - 11, y - 6, 22, 7)
    g.fillStyle = '#7a4a26'
    g.fillRect(x - 10, y - 5, 20, 5)
    g.fillStyle = '#9a6234'
    g.fillRect(x - 10, y - 5, 20, 1)
    g.fillStyle = '#c89060'
    g.fillRect(x + 7, y - 5, 3, 5)
    g.fillStyle = '#7a4a26'
    g.fillRect(x + 8, y - 4, 1, 3)
  }

  private drawBrazier(x: number, y: number, lit: boolean, hgt: number) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.38)'
    this.disc(x, y + 1, 6, 2.5)
    g.fillStyle = '#0b0818'
    g.fillRect(x - 4, y - hgt, 8, hgt + 2)
    g.fillStyle = '#3a3160'
    g.fillRect(x - 3, y - hgt + 1, 6, hgt)
    g.fillStyle = '#5a4e8a'
    g.fillRect(x - 3, y - hgt + 1, 2, hgt)
    g.drawImage(img('tile/dungeon'), 2 * 16, 2 * 16, 16, 16, x - 8, y - hgt - 14, 16, 16)
    if (!lit) return
    const f = Math.floor(this.time * 12 + x) % 12
    g.drawImage(img('fx_particle_fire'), f * 8, 0, 8, 12, x - 4, y - hgt - 20, 8, 12)
    g.globalCompositeOperation = 'lighter'
    const r = 20 + Math.sin(this.time * 9 + x) * 2
    const gl = g.createRadialGradient(x, y - hgt - 12, 1, x, y - hgt - 12, r)
    gl.addColorStop(0, 'rgba(255,170,60,0.4)')
    gl.addColorStop(1, 'rgba(255,120,40,0)')
    g.fillStyle = gl
    g.fillRect(x - r, y - hgt - 12 - r, r * 2, r * 2)
    g.globalCompositeOperation = 'source-over'
  }

  /** 지역 사이 문의 큰 돌기둥 */
  private drawPillar(x: number, y: number, open: boolean) {
    const g = this.g
    g.fillStyle = 'rgba(8,6,16,0.4)'
    this.disc(x, y + 2, 15, 4)
    // 받침돌
    g.fillStyle = '#0b0818'
    g.fillRect(x - 14, y - 7, 28, 10)
    g.fillStyle = '#4a4460'
    g.fillRect(x - 13, y - 6, 26, 8)
    g.fillStyle = '#6a6484'
    g.fillRect(x - 13, y - 6, 26, 2)
    // 몸통: 쌓은 돌
    g.fillStyle = '#0b0818'
    g.fillRect(x - 11, y - 62, 22, 57)
    g.fillStyle = '#5a5470'
    g.fillRect(x - 10, y - 61, 20, 55)
    g.fillStyle = '#7a7494'
    g.fillRect(x - 10, y - 61, 4, 55)
    g.fillStyle = '#3a3450'
    g.fillRect(x + 7, y - 61, 3, 55)
    for (let k = -52, i = 0; k < -8; k += 11, i++) {
      g.fillRect(x - 10, y + k, 20, 1)
      g.fillRect(x + (i % 2 ? -3 : 3), y + k - 10, 1, 10)
    }
    // 머릿돌
    g.fillStyle = '#0b0818'
    g.fillRect(x - 14, y - 70, 28, 10)
    g.fillStyle = '#8a84a4'
    g.fillRect(x - 13, y - 69, 26, 8)
    g.fillStyle = '#aaa4c4'
    g.fillRect(x - 13, y - 69, 26, 2)
    g.fillStyle = '#5a5470'
    g.fillRect(x - 13, y - 62, 26, 1)
    // 새긴 무늬: 열리면 푸르게, 닫혀 있으면 붉게 빛난다
    const lit = open ? '#8fd3ff' : Math.floor(this.time * 4) % 2 ? '#ff5a4a' : '#c02a20'
    g.fillStyle = lit
    g.fillRect(x - 1, y - 50, 2, 10)
    g.fillRect(x - 4, y - 46, 8, 2)
    g.fillRect(x - 3, y - 32, 6, 2)
    g.fillRect(x - 1, y - 34, 2, 8)
    g.globalCompositeOperation = 'lighter'
    const gl = g.createRadialGradient(x, y - 42, 1, x, y - 42, 14)
    gl.addColorStop(0, open ? 'rgba(140,210,255,0.35)' : 'rgba(255,80,60,0.35)')
    gl.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = gl
    g.fillRect(x - 14, y - 56, 28, 28)
    g.globalCompositeOperation = 'source-over'
  }

  /** 닫힌 문의 쇠창살 (sink 0이면 닫힘, 1이면 땅속으로 다 내려감) */
  private drawBars(x: number, y: number, sink: number) {
    const g = this.g
    const top = y - 48 - 30
    const bottom = y + 48
    const drop = Math.round(sink * 60)
    g.save()
    g.beginPath()
    g.rect(x - 8, top - 4, 16, bottom - top + 6)
    g.clip()
    for (let yy = top + drop; yy < bottom + drop; yy += 8) {
      // 가로대
      g.fillStyle = '#0b0818'
      g.fillRect(x - 6, yy, 12, 3)
      g.fillStyle = '#4a4058'
      g.fillRect(x - 5, yy + 1, 10, 1)
    }
    for (const dx of [-4, 0, 4]) {
      g.fillStyle = '#0b0818'
      g.fillRect(x + dx - 1, top + drop, 3, bottom - top)
      g.fillStyle = '#6a6078'
      g.fillRect(x + dx, top + drop, 1, bottom - top)
    }
    g.restore()
    if (sink > 0 && sink < 1) {
      // 내려가며 흙먼지가 인다
      g.fillStyle = 'rgba(200,190,170,0.5)'
      for (let i = 0; i < 6; i++) g.fillRect(x - 8 + ((i * 5 + Math.floor(this.time * 30)) % 16), bottom - 2 - (i % 3), 2, 2)
    }
  }

  /** 닫힌 문의 붉은 막 */
  private drawBarrier(x: number, y: number) {
    const g = this.g
    g.globalCompositeOperation = 'lighter'
    for (let yy = y - 44; yy < y + 44; yy += 2) {
      const w = 2 + Math.round(1.5 * Math.sin(this.time * 6 + yy * 0.3))
      g.fillStyle = `rgba(255,70,50,${0.18 + 0.12 * Math.sin(this.time * 3 + yy * 0.15)})`
      g.fillRect(x - w, yy - 30, w * 2, 2)
    }
    for (let i = 0; i < 4; i++) {
      const yy = y - 74 + ((this.time * 20 + i * 22) % 88)
      g.fillStyle = 'rgba(255,180,120,0.7)'
      g.fillRect(x - 1 + (i % 2 ? 2 : -2), Math.round(yy), 1, 2)
    }
    g.globalCompositeOperation = 'source-over'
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
            fps: 28,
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
          // 같은 베기를 한 번 더 밝게 덧그려 번쩍이게
          this.anims.push({ ...this.anims[this.anims.length - 1]!, add: true, alpha: 0.7 })
          this.arcs.push({ a: e.a, r: e.r * 1.15, t: 0.22 })
          this.swingAt = this.time
          this.swingA = e.a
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
        case 'gaze':
          this.lines.push({ pts: [], t: 0.45, total: 0.45, kind: 'gaze', x: e.x, y: e.y, r: e.r, a: e.a })
          this.shake(1.5)
          break
        case 'moon':
          this.lines.push({ pts: [], t: 0.5, total: 0.5, kind: 'moon', x: e.x, y: e.y, r: e.r })
          for (let i = 0; i < 8; i++) this.spark(e.x + (Math.random() - 0.5) * e.r, e.y, '#e8f0ff', 60)
          this.shake(1)
          break
        case 'peck':
          this.lines.push({ pts: [[e.x, e.y], [e.x2, e.y2]], t: 0.18, total: 0.18, kind: 'peck', x: 0, y: 0, r: 0 })
          for (let i = 0; i < 3; i++) this.spark(e.x2, e.y2, i ? '#c9b8ff' : '#ffffff', 50)
          this.feather(e.x2, e.y2)
          break
        case 'anvil':
          // 망치가 내리치는 불꽃과 쇳물이 튄다
          this.anim('fx_elemental_explosion', 40, 40, 9, 26, e.x, e.y - 2, { s: e.r / 30 })
          for (let i = 0; i < 14; i++) this.chunk(e.x, e.y, i % 2 ? '#ff8a3a' : '#ffd060', 80, 2)
          this.shake(2.5)
          break
        case 'thunder': {
          // 토르의 천둥 강타: 하늘에서 번개 다섯 줄기가 둘레에 내리꽂히고 땅이 갈라진다
          this.lines.push({ pts: [], t: 0.7, total: 0.7, kind: 'thunder', x: e.x, y: e.y, r: e.r })
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + Math.random() * 0.6
            const bx = e.x + Math.cos(a) * e.r * 0.7
            const by = e.y + Math.sin(a) * e.r * 0.4
            this.lines.push({ pts: [[bx + 8, by - 140], [bx - 6, by - 70], [bx + 4, by - 30], [bx, by]], t: 0.42, total: 0.42, kind: 'bolt', x: 0, y: 0, r: 0 })
            this.anim('fx_elemental_thunder', 20, 28, 8, 30, bx, by - 8, { ay: 0.8, add: true, s: 1.4 })
          }
          this.crack(e.x, e.y, e.r * 0.6)
          this.flashT = Math.max(this.flashT, 0.12)
          this.shake(5)
          break
        }
        case 'burst':
          this.lines.push({ pts: [], t: 0.5, total: 0.5, kind: 'burst', x: e.x, y: e.y, r: e.r, col: e.col })
          for (let i = 0; i < 16; i++) this.chunk(e.x, e.y - 4, i % 2 ? e.col : '#ffffff', 90, 2)
          this.shake(2.5)
          break
        case 'pillar':
          this.lines.push({ pts: [], t: 0.6, total: 0.6, kind: 'pillar', x: e.x, y: e.y, r: e.r })
          for (let i = 0; i < 10; i++) this.spark(e.x + (Math.random() - 0.5) * e.r, e.y, i % 2 ? '#fff6d0' : '#ffd84a', 80)
          this.shake(2)
          break
        case 'meteor':
          // 불비: 하늘에서 불덩이가 비스듬히 떨어져 터진다
          this.lines.push({ pts: [], t: 0.32, total: 0.32, kind: 'meteor', x: e.x, y: e.y, r: e.r })
          this.anim('fx_elemental_explosion', 40, 40, 9, 22, e.x, e.y - 4, { t: -0.24, s: 0.9 })
          break
        case 'shield':
          if (e.on) this.anim('fx_magic_shieldyellow', 24, 26, 6, 18, e.x, e.y - 10, { s: 1.6 })
          else for (let i = 0; i < 12; i++) this.chunk(e.x, e.y - 8, i % 2 ? '#ffe680' : '#ffffff', 90, 1)
          break
        case 'fuse':
        case 'awake':
        case 'ascend': {
          // 신의 힘이 깃드는 순간: 주인공에게 빛기둥이 솟고 둘레에 빛 고리
          const col = e.type === 'ascend' ? '#fff0a0' : CLASSES[e.cls].col
          this.lines.push({ pts: [], t: 1.1, total: 1.1, kind: 'rise', x: e.x, y: e.y, r: e.type === 'awake' ? 34 : 48, col })
          for (let i = 0; i < 26; i++) this.spark(e.x + (Math.random() - 0.5) * 30, e.y - 4, i % 2 ? col : '#ffffff', 110)
          this.flashT = Math.max(this.flashT, e.type === 'awake' ? 0.08 : 0.18)
          this.shake(e.type === 'awake' ? 2 : 4)
          break
        }
        case 'decoy':
          for (let i = 0; i < 12; i++) this.spark(e.x, e.y - 8, i % 2 ? '#7be36a' : '#e8ffd0', 60)
          break
        case 'trick':
          this.lines.push({ pts: [], t: 0.45, total: 0.45, kind: 'trick', x: e.x, y: e.y, r: e.r })
          this.anim('fx_elemental_explosion', 40, 40, 9, 22, e.x, e.y - 4, { s: 1.4 })
          for (let i = 0; i < 18; i++) this.chunk(e.x, e.y - 6, ['#7be36a', '#c0a050', '#3e9a46'][i % 3]!, 110, 2)
          this.flashT = Math.max(this.flashT, 0.06)
          this.shake(4)
          break
        case 'gold':
          this.lines.push({ pts: [], t: 0.4, total: 0.4, kind: 'gold', x: e.x, y: e.y, r: e.r })
          this.coins(e.x, e.y, 2, 30)
          for (let i = 0; i < 10; i++) this.spark(e.x, e.y - 4, '#ffd84a', 90)
          this.shake(2)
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
        case 'beam':
          this.lines.push({ pts: [[e.x, e.y], [e.x2, e.y2]], t: 0.35, total: 0.35, kind: 'beam', x: 0, y: 0, r: 0 })
          for (let i = 0; i < 10; i++) {
            const t = Math.random()
            this.spark(e.x + (e.x2 - e.x) * t, e.y + (e.y2 - e.y) * t, '#ffd060', 50)
          }
          this.shake(4)
          break
        case 'enrage':
          this.anim('fx_magic_boost', 53, 35, 8, 14, e.x, e.y - 20, { add: true })
          for (let i = 0; i < 30; i++) this.spark(e.x + (Math.random() - 0.5) * 50, e.y - 20 + (Math.random() - 0.5) * 40, '#ff4a3a', 70)
          this.flashT = Math.max(this.flashT, 0.1)
          this.shake(6)
          break
        case 'bossSkill':
          if (e.kind === 'spin') this.anim('fx_slashslash02', 66, 50, 6, 18, e.x, e.y - 10, { ay: 0.6 })
          if (e.kind === 'ice') for (let i = 0; i < 12; i++) this.spark(e.x, e.y - 12, '#bfe8ff', 60)
          this.shake(2)
          break
        case 'bossStrike': {
          // 내지른 순간: 몸이 하얗게 번쩍이고(그리는 쪽), 발밑에서 흙먼지와 조각이 터지고, 땅이 갈라진다
          this.strikeAt = this.time
          this.strikeDir = { x: e.lx, y: e.ly }
          const col = Scene.CAST_COL[e.kind] ?? '#ffffff'
          const fw = lookOf(e.region).boss.fw
          for (let i = 0; i < 3; i++) this.anim('fx_smoke_smoke', 32, 32, 6, 20, e.x + (i - 1) * fw * 0.32, e.y + 2, { alpha: 0.7, t: -i * 0.03 })
          for (let i = 0; i < 16; i++) this.chunk(e.x + (Math.random() - 0.5) * fw * 0.8, e.y, i % 3 ? col : '#2a1a22', 110, i % 4 ? 1 : 2)
          for (let i = 0; i < 10; i++) this.spark(e.x, e.y - 8, '#ffffff', 120)
          this.crack(e.x, e.y + 2, fw * 0.5)
          this.shake(e.kind === 'slam' || e.kind === 'charge' ? 7 : 5)
          break
        }
        case 'spit':
          for (let i = 0; i < 3; i++) this.spark(e.x, e.y - 4, '#ff6a5a', 30)
          break
        case 'hurt': {
          // 맞은 티: 붉은 번쩍임, 흔들림, 머리 위 붉은 숫자, 붉은 조각
          // 얼마나 아픈가(최대 체력에 견준 몫)에 따라 붉은 화면의 세기를 바꾼다: 무리에 스치는 정도로는 화면을 덮지 않게
          const sev = Math.min(1, e.amt / Math.max(1, run.hero.max))
          // 최대 체력의 3%에 못 미치는 스침은 붉은 테두리 없이 숫자만
          const k = sev < 0.03 ? (e.big ? 0.3 : 0) : e.big ? Math.max(0.7, Math.min(1, 0.5 + sev * 5)) : Math.min(1, sev * 8)
          if (k > 0) {
            this.hurtT = e.big ? 0.42 : 0.3
            this.hurtK = Math.max(this.hurtT > 0 ? this.hurtK * 0.6 : 0, k)
          }
          this.shake(e.big ? 6 : 2 + 2 * k)
          const amt = Math.max(1, Math.round(e.amt))
          // 숫자는 주인공 머리 오른쪽 위로 비켜 띄운다 (주인공 몸을 가리지 않게)
          // 잇달아 맞으면 앞 숫자에 더한다 (붉은 숫자가 줄줄이 쌓여 주인공을 덮지 않게)
          const prev = this.nums.find((n) => n.color === '#ff4a5a' && n.age < 0.35)
          if (prev) {
            prev.amt += amt
            prev.text = '-' + fmtNum(prev.amt)
            prev.life = Math.max(prev.life, 0.5)
          } else this.nums.push({ x: e.x + 16, y: e.y - 34, vy: -40, amt, age: 0, crit: false, boss: false, text: '-' + fmtNum(amt), color: '#ff4a5a', life: 0.7, scale: 1 })
          for (let i = 0; i < (e.big ? 12 : 5); i++) this.spark(e.x, e.y - 6, i % 2 ? '#ff5a64' : '#ffffff', 70)
          break
        }
        case 'levelUp':
          this.anim('fx_magic_boost', 53, 35, 8, 16, run.hero.x, run.hero.y - 8, { add: true, follow: true })
          break
        case 'relicFound': {
          // 출발할 때 고르는 첫 유물: 빛기둥 없이 작은 고리만 (첫 화면을 빛으로 덮지 않게)
          if (e.from === 'start') {
            this.lines.push({ pts: [], t: 0.6, total: 0.6, kind: 'ring', x: e.x, y: e.y, r: 40 })
            break
          }
          // 유물을 주운 순간: 세계가 멈추고, 하늘에서 빛기둥이 내리꽂히고, 빛 조각이 솟는다
          this.relicFx = { x: e.x, y: e.y, from: e.from, at: this.time }
          const col = e.from === 'ruin' ? '#9fe8ff' : '#ffd84a'
          this.flashT = Math.max(this.flashT, 0.3)
          this.shake(6)
          this.anim('fx_magic_boost', 53, 35, 8, 12, e.x, e.y - 10, { add: true })
          this.lines.push({ pts: [], t: 0.8, total: 0.8, kind: 'ring', x: e.x, y: e.y, r: 70 })
          for (let i = 0; i < 46; i++) this.spark(e.x + (Math.random() - 0.5) * 20, e.y - Math.random() * 30, i % 3 ? col : '#ffffff', 110)
          break
        }
        case 'trial':
          if (e.state === 'wave') {
            this.lines.push({ pts: [], t: 0.7, total: 0.7, kind: 'ring', x: e.x, y: e.y, r: 90 })
            for (let i = 0; i < 30; i++) this.spark(e.x + (Math.random() - 0.5) * 80, e.y + (Math.random() - 0.5) * 50, '#ff6a5a', 60)
            this.shake(4)
          } else if (e.state === 'won') {
            this.anim('fx_magic_boost', 53, 35, 8, 12, e.x, e.y - 10, { add: true })
            for (let i = 0; i < 40; i++) this.spark(e.x + (Math.random() - 0.5) * 30, e.y - 10, '#9fe8ff', 90)
            this.flashT = Math.max(this.flashT, 0.12)
          }
          break
        case 'boss':
          // 땅을 뚫고 올라온다
          this.riseAt = this.time
          this.anim('fx_elemental_rockspike', 54, 48, 10, 18, e.x, e.y + 8, { ay: 0.85 })
          this.anim('fx_smoke_smoke', 32, 32, 6, 14, e.x - 14, e.y - 4, { alpha: 0.8 })
          this.anim('fx_smoke_smoke', 32, 32, 6, 14, e.x + 14, e.y - 4, { alpha: 0.8 })
          for (let i = 0; i < 30; i++) this.chunk(e.x + (Math.random() - 0.5) * 50, e.y + (Math.random() - 0.5) * 20, '#5a4436', 90, 2)
          this.shake(7)
          break
        case 'faith':
          this.coins(e.x, e.y, e.big ? 8 : 1, e.big ? 60 : 24)
          break
        case 'gate':
          this.gateT.set(e.region, this.time)
          this.anim('fx_magic_boost', 53, 35, 8, 12, e.x, e.y - 10, { add: true })
          for (let i = 0; i < 40; i++) this.spark(e.x + (Math.random() - 0.5) * 20, e.y + (Math.random() - 0.5) * 120, '#9fd8ff', 80)
          this.flashT = Math.max(this.flashT, 0.08)
          this.shake(4)
          break
        case 'shrine':
          for (let i = 0; i < (e.first ? 30 : 10); i++) this.spark(e.x + (Math.random() - 0.5) * 16, e.y - 10, '#bfe8ff', 60)
          if (e.first) this.anim('fx_magic_boost', 53, 35, 8, 14, e.x, e.y - 10, { add: true })
          break
        case 'revive':
          this.cam = { x: e.x, y: e.y }
          this.clearFx()
          this.lines.push({ pts: [], t: 0.6, total: 0.6, kind: 'ring', x: e.x, y: e.y, r: 40 })
          this.anim('fx_magic_boost', 53, 35, 8, 12, e.x, e.y - 8, { add: true, follow: true })
          this.flashT = Math.max(this.flashT, 0.25)
          break
        case 'travel':
          this.cam = { x: e.x, y: e.y }
          this.clearFx()
          this.anim('fx_magic_boost', 53, 35, 8, 12, e.x, e.y - 8, { add: true, follow: true })
          this.flashT = Math.max(this.flashT, 0.2)
          break
        case 'ambush':
          this.lines.push({ pts: [], t: 0.5, total: 0.5, kind: 'ring', x: e.x, y: e.y, r: 120 })
          this.shake(3)
          break
        case 'down':
          this.shake(5)
          this.flashT = Math.max(this.flashT, 0.12)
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

  /** 신앙 동전이 튀어 올랐다 떨어진다 */
  private coins(x: number, y: number, n: number, sp0: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = sp0 * (0.3 + Math.random() * 0.7)
      const life = 0.7 + Math.random() * 0.4
      this.parts.push({ x, y, z: 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: 70 + Math.random() * 60, life, max: life, color: '#ffd84a', size: 2, stick: false, coin: true })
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
        if (this.cuts.length < 24) this.cuts.push({ x: e.x, y: e.y - 6, a: Math.random() < 0.5 ? -0.6 : 0.6, t: 0.18, crit: !!e.crit })
        // 펜리르: 검붉은 발톱 자국
        if (run.relics.fenrir && Math.random() < 0.6) this.anim('fx_claw_red', 32, 32, 4, 20, e.x, e.y + 2, { s: 1 + (run.relics.fenrir - 1) * 0.125 })
        if (e.crit) {
          this.anim('fx_attack_cutx', 32, 32, 4, 24, e.x, e.y + 2, { add: true })
          this.shake(1.2)
          // 이둔: 치명타에 금빛 사과 조각이 터진다
          if (run.relics.idun) for (let i = 0; i < 6; i++) this.spark(e.x, e.y + 2, i % 2 ? '#ffd44a' : '#ff6a4a', 80)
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
      const bf = run.boss
      const ba = bf ? lookOf(bf.region).boss : null
      // 수호자 얼굴을 덮지 않게 몸 오른쪽 어깨 높이에
      const top = bf && ba ? bf.y - ba.fh * 0.62 : e.y - 54
      this.nums.push({ x: bf && ba ? bf.x + (ba.fw >> 1) + 12 : e.x, y: top, vy: 0, amt: e.amt, age: 0, crit: e.crit, boss: true, text: fmtNum(e.amt), color: '#ffd84a', life: 0.9, scale: 1 })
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
      if (n.boss || n.color === '#ff4a5a') continue
      const w = (n.text.length * 4 + 4) * Math.max(n.scale, sc)
      const near = n.age < 0.3 && Math.abs(n.x - e.x) < 16 && Math.abs(n.y - (e.y - 4)) < 16
      const over = Math.abs(n.x - x) < w && Math.abs(n.y - y) < 7 * Math.max(n.scale, sc)
      if (near || over) {
        n.amt += e.amt
        n.text = fmtNum(n.amt)
        if (e.crit && !n.crit) {
          n.crit = true
          n.color = '#ffee4a'
          n.scale = 2
        }
        if (n.crit) n.text += '!'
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
    this.nums.push({ x, y, vy: -34, amt: e.amt, age: 0, crit: e.crit, boss: false, text: fmtNum(e.amt) + (e.crit ? '!' : ''), color: e.crit ? '#ffee4a' : '#ffffff', life: e.crit ? 0.8 : 0.6, scale: sc })
  }

  private onKill(e: Extract<RunEvent, { type: 'kill' }>, run: Run) {
    const look = this.look
    const big = e.kind === 'boss' || e.kind === 'elite'
    // 몸 색 조각이 튀고 땅에 남는다
    let col = '#b04040'
    if (e.kind !== 'boss') {
      const w = this.walkerFor(e.kind, e.id, e.region)
      col = mainColor(w.sheet, 0, 0, 16, 16)
    }
    const n = e.kind === 'boss' ? 50 : e.kind === 'elite' ? 18 : 7
    const [ox, oy] = e.kind === 'elite' ? [0, 0] : this.keepOff(e.x, e.y, run.hero.x, run.hero.y, e.id)
    if (e.kind !== 'boss' && this.pops.length < 16) this.pops.push({ x: e.x + ox, y: e.y + oy - 6, t: big ? 0.22 : 0.16, max: big ? 0.22 : 0.16, big })
    // 쓰러진 몸: 짙은 테 안이 하얗게 번쩍인 뒤 제 그림이 납작하게 눌려 누운 채 주인공 반대쪽으로 날아가고, 조각으로 흩어진다
    if (e.kind !== 'boss' && this.bodies.length < 16) {
      const w = this.walkerFor(e.kind, e.id, e.region)
      const h = run.hero
      const dx = e.x - h.x
      const dy = e.y - h.y
      const d = Math.hypot(dx, dy) || 1
      const sp = e.kind === 'elite' ? 50 : 110
      const sx = dirOf(-dx, -dy) * 16
      // 누운 낱장은 늘 주인공 쪽을 보는 옆모습으로 굽는다: 눕혔을 때 얼굴이 위로 온다
      const lie = lieFrame(w.sheet, dirOf(dx < 0 ? 1 : -1, 0) * 16, 0, 16, 16)
      this.bodies.push({ c: frame(w.sheet, sx, 0, 16, 16, 'dark'), fl: frame(w.sheet, sx, 0, 16, 16, 'flash'), lie, col, x: e.x + ox, y: e.y + oy, vx: (dx / d) * sp, vy: (dy / d) * sp * 0.6, z: 0, vz: 70, t: 0, k: e.kind === 'elite' ? 2 : 1, spin: dx < 0 ? -1 : 1 })
    }
    for (let i = 0; i < n; i++) this.chunk(e.x, e.y - 4, i % 3 === 0 ? '#2a1a22' : col, e.kind === 'boss' ? 140 : 80, 2)
    // 땅의 흔적
    const r = big ? 10 : 4
    this.stain(e.x, e.y, r + Math.random() * 2, look.dark ? '#120818' : '#2a1a1a', 0.22, 0.55)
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

  private stain(x: number, y: number, r: number, color: string, alpha: number, flat = 0.6) {
    const ch = this.chunkAt(x)
    const d = ch?.c.getContext('2d')
    if (!ch || !d) return
    d.globalAlpha = alpha
    d.fillStyle = color
    d.beginPath()
    d.ellipse(Math.round(x - ch.x0), Math.round(y), r, r * flat, 0, 0, Math.PI * 2)
    d.fill()
    d.globalAlpha = 1
  }

  /** 땅이 갈라진 자국: 가운데서 뻗는 들쭉날쭉한 금 여러 줄 (바닥 그림에 남는다) */
  private crack(x: number, y: number, r: number) {
    const ch = this.chunkAt(x)
    const d = ch?.c.getContext('2d')
    if (!ch || !d) return
    const cx = Math.round(x - ch.x0)
    const cy = Math.round(y)
    d.globalAlpha = 0.5
    d.fillStyle = '#0c0610'
    const n = 7
    for (let k = 0; k < n; k++) {
      let a = (k / n) * Math.PI * 2 + Math.random() * 0.5
      let px = cx
      let py = cy
      const len = r * (0.6 + Math.random() * 0.5)
      for (let s = 0; s < len; s += 1) {
        a += (Math.random() - 0.5) * 0.35
        px += Math.cos(a)
        py += Math.sin(a) * 0.5
        d.fillRect(Math.round(px), Math.round(py), s < len * 0.4 ? 2 : 1, 1)
      }
    }
    d.globalAlpha = 0.25
    d.beginPath()
    d.ellipse(cx, cy, r * 0.45, r * 0.2, 0, 0, Math.PI * 2)
    d.fill()
    d.globalAlpha = 1
  }

  /** 영웅 창의 전신 그림 그리는 중 (세계에 불티를 흩뿌리지 않게) */
  private still = false
  /** 영웅 창: 주인공 전신을 작은 캔버스에 그린다 (지금 찬 장비·신의 힘 겉모습 그대로) */
  portrait(run: Run, cv: HTMLCanvasElement, t: number) {
    const g = cv.getContext('2d')!
    g.imageSmoothingEnabled = false
    g.clearRect(0, 0, cv.width, cv.height)
    const keep = { g: this.g, vw: this.vw, vh: this.vh, time: this.time, swingAt: this.swingAt }
    const h = run.hero
    const hk = { face: h.face, moving: h.moving, hurt: h.hurt }
    this.g = g
    this.vw = cv.width
    this.vh = cv.height
    this.time = t
    this.swingAt = -9
    this.still = true
    h.face = Math.PI / 2
    h.moving = false
    h.hurt = 0
    try {
      const x = cv.width >> 1
      const y = cv.height - 7
      // 받침돌
      g.fillStyle = '#12081a'
      this.disc(x, y + 2, 16, 5)
      g.fillStyle = '#3a2c4a'
      this.disc(x, y + 1, 15, 4)
      g.fillStyle = '#5a4a6e'
      this.disc(x, y, 13, 3)
      this.drawHero(run, x, y)
    } finally {
      Object.assign(this, keep)
      Object.assign(h, hk)
      this.still = false
    }
  }

  private spark(x: number, y: number, color: string, speed: number) {
    if (this.still) return
    const a = Math.random() * Math.PI * 2
    const s = speed * (0.4 + Math.random() * 0.6)
    this.parts.push({ x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: 20 + Math.random() * 40, life: 0.25, max: 0.25, color, size: 1, stick: false })
  }

  private chunk(x: number, y: number, color: string, speed: number, size: number) {
    if (this.still) return
    const a = Math.random() * Math.PI * 2
    const s = speed * (0.3 + Math.random() * 0.7)
    const life = 1.6 + Math.random() * 0.8
    this.parts.push({ x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6, vz: 50 + Math.random() * 70, life, max: life, color, size, stick: true })
  }

  /** 적의 겉모습: 같은 역할 안에서도 id로 갈라 섞는다 */
  private walkerFor(kind: Foe['kind'], id: number, region: number): Walker {
    const list = lookOf(region).roster[kind === 'boss' ? 'elite' : kind]
    return list[id % list.length]!
  }

  // ===== 그리기 =====
  draw(run: Run, dt: number, held = false) {
    this.time += dt
    const g = this.g
    const h = run.hero
    const map = run.map
    if (!this.started) {
      this.started = true
      this.cam = { x: h.x, y: h.y }
    }
    this.look = lookOf(run.region)
    const k = Math.min(1, dt * 10)
    const kl = Math.min(1, dt * 5)
    this.leanNow.x += (this.lean.x - this.leanNow.x) * kl
    this.leanNow.y += (this.lean.y - this.leanNow.y) * kl
    const kd = Math.min(1, dt * 1.6)
    // 가는 쪽으로 카메라를 당긴다: 세로 휴대폰은 좌우가 좁으니 가로로 더 많이 당기고 세로는 덜
    const tall = this.vh > this.vw * 1.2
    // 세로 휴대폰은 서 있을 때도 가야 할 쪽(다음 수호자)을 조금 더 보여 준다
    let baseX = 0
    if (tall && this.target && !run.boss) {
      const gx = this.target.x - h.x
      if (Math.abs(gx) > this.vw * 0.6) baseX = Math.sign(gx) * this.vw * 0.12
    }
    const wantX = h.moving ? run.move.x * this.vw * (tall ? 0.2 : 0.16) + baseX * (1 - Math.abs(run.move.x)) : baseX
    this.lead.x += (wantX - this.lead.x) * kd
    this.lead.y += ((h.moving ? run.move.y : 0) * this.vh * (tall ? 0.12 : 0.12) - this.lead.y) * kd
    // 수호자와 싸울 때는 주인공과 수호자 사이를 비춘다: 수호자의 머리와 몸 전체, 주인공이 함께 화면에 들게
    let fx = 0
    let fy = 0
    const bo = run.boss
    if (bo && bo.hp > 0 && Math.abs(bo.x - h.x) < this.vw * 1.2 && Math.abs(bo.y - h.y) < this.vh * 1.2) {
      const bh = lookOf(bo.region).boss.fh
      const mx = tall ? 0.22 : 0.3
      fx = Math.max(-this.vw * mx, Math.min(this.vw * mx, (bo.x - h.x) * 0.45))
      fy = Math.max(-this.vh * 0.25, Math.min(this.vh * 0.25, (bo.y - bh * 0.45 - h.y) * 0.45))
    }
    this.frame.x += (fx - this.frame.x) * kd
    this.frame.y += (fy - this.frame.y) * kd
    const tx = h.x + this.leanNow.x + this.lead.x * (bo ? 0.4 : 1) + this.frame.x
    const ty = h.y + this.leanNow.y + this.lead.y * (bo ? 0.4 : 1) + this.frame.y
    this.cam.x += (tx - this.cam.x) * k
    this.cam.y += (ty - this.cam.y) * k
    // 멀리 건너뛰면 (다시 일어나기, 성소 건너가기) 카메라도 바로 옮긴다
    if (Math.abs(tx - this.cam.x) > 400 || Math.abs(ty - this.cam.y) > 300) this.cam = { x: tx, y: ty }
    // 창이 떠 세계가 멈추면(held) dt가 0이라 세기가 줄지 않고 창 뒤가 내내 떤다: 흔들림을 버린다
    this.shakeAmp = held ? 0 : Math.max(0, this.shakeAmp - dt * 20)
    const sh = this.shakeAmp
    const cx = Math.max(this.vw / 2, Math.min(map.w - this.vw / 2, this.cam.x))
    const cy = this.vh >= map.h ? map.h / 2 : Math.max(this.vh / 2, Math.min(map.h - this.vh / 2, this.cam.y))
    const sx = Math.round(cx - this.vw / 2 + (Math.random() - 0.5) * 2 * sh)
    const sy = Math.round(cy - this.vh / 2 + (Math.random() - 0.5) * 2 * sh)
    const X = (x: number) => Math.round(x - sx)
    const Y = (y: number) => Math.round(y - sy)
    this.viewX = sx
    this.viewY = sy

    // 땅과 흔적: 화면에 걸친 지역들
    g.fillStyle = '#05040a'
    g.fillRect(0, 0, this.vw, this.vh)
    const r0 = regionOf(Math.max(0, sx))
    const r1 = regionOf(Math.min(map.w - 1, sx + this.vw))
    const near: Chunk[] = []
    for (let r = r0; r <= r1; r++) near.push(this.groundOf(run, r))
    // 가는 쪽 다음 지역은 미리 그려 둔다 (넘어갈 때 멈칫하지 않게)
    if (this.time % 1 < dt) this.groundOf(run, Math.min(map.shrines.length - 1, run.region + 1))
    for (const ch of near) {
      const a = Math.max(sx, ch.x0)
      const b = Math.min(sx + this.vw, ch.x0 + ch.w)
      if (b <= a) continue
      const top = Math.max(0, sy)
      const hh = Math.min(this.vh - (top - sy), ch.c.height - top)
      if (hh > 0) g.drawImage(ch.c, a - ch.x0, top, b - a, hh, a - sx, top - sy, b - a, hh)
    }
    const cracks = near.flatMap((ch) => ch.cracks)
    if (cracks.length) {
      const path = () => {
        g.beginPath()
        for (const [ax, ay, bx, by] of cracks) {
          if (ax < sx - 20 || ax > sx + this.vw + 20 || ay < sy - 20 || ay > sy + this.vh + 20) continue
          g.moveTo(X(ax) + 0.5, Y(ay) + 0.5)
          g.lineTo(X(bx) + 0.5, Y(by) + 0.5)
        }
      }
      // 검게 그을린 테 위에 달아오른 금
      g.strokeStyle = '#140403'
      g.lineWidth = 3
      g.globalAlpha = 0.5
      path()
      g.stroke()
      g.strokeStyle = this.look.cracks ?? '#ff8a2a'
      g.lineWidth = 1
      g.globalAlpha = 0.65 + 0.35 * Math.sin(this.time * 2.4)
      path()
      g.stroke()
      g.globalAlpha = 1
    }
    // 용암 웅덩이가 숨 쉬듯 빛난다
    if (this.look.air === 'ember') {
      g.globalCompositeOperation = 'lighter'
      for (const ch of near)
        for (const [px, py, r] of ch.pools) {
          if (!this.onScreen(px - sx, py - sy, r + 20)) continue
          g.globalAlpha = 0.16 + 0.1 * Math.sin(this.time * 1.8 + px * 0.01)
          g.fillStyle = '#ff5a10'
          this.disc(X(px), Y(py), r + 8, (r + 8) * 0.6)
        }
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
    }
    // 성소 둘레 안전한 곳 (닿아 본 성소만)
    // 숨은 유적: 무너진 돌기둥이 둘러선 돌바닥, 가운데 받침돌에 빛나는 글자
    for (const ru of map.ruins) {
      if (!this.onScreen(ru.x - sx, ru.y - sy, ru.r + 30)) continue
      const cx = X(ru.x)
      const cy = Y(ru.y)
      const won = run.ruinWon(ru.id)
      const live = run.trial?.ruin.id === ru.id
      g.fillStyle = '#2a2634'
      g.beginPath()
      g.ellipse(cx + 0.5, cy + 0.5, ru.r, ru.r * 0.55, 0, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#4a4458'
      g.beginPath()
      g.ellipse(cx + 0.5, cy + 0.5, ru.r - 3, ru.r * 0.55 - 2, 0, 0, Math.PI * 2)
      g.fill()
      // 돌판 이음새
      g.fillStyle = '#38324a'
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        this.thick(cx + Math.cos(a) * 12, cy + Math.sin(a) * 7, cx + Math.cos(a) * (ru.r - 4), cy + Math.sin(a) * (ru.r * 0.55 - 3), 1)
      }
      g.strokeStyle = '#38324a'
      g.beginPath()
      g.ellipse(cx + 0.5, cy + 0.5, ru.r * 0.55, ru.r * 0.3, 0, 0, Math.PI * 2)
      g.stroke()
      // 글자 고리: 평소엔 푸르게 숨 쉬고, 시험 중엔 붉게 번쩍인다
      if (!won) {
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = live ? 0.5 + 0.4 * (Math.floor(this.time * 8) % 2) : 0.25 + 0.15 * Math.sin(this.time * 2.4)
        g.strokeStyle = live ? '#ff4a3a' : '#6ad8ff'
        g.setLineDash([3, 2])
        g.lineDashOffset = -Math.floor(this.time * 6)
        g.beginPath()
        g.ellipse(cx + 0.5, cy + 0.5, ru.r * 0.78, ru.r * 0.43, 0, 0, Math.PI * 2)
        g.stroke()
        g.setLineDash([])
        g.lineDashOffset = 0
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
      }
    }

    for (const sh of map.shrines) {
      if (!this.onScreen(sh.x - sx, sh.y - sy, SAFE_R + 10) || sh.region > run.meta.reach) continue
      g.globalAlpha = 0.22 + 0.08 * Math.sin(this.time * 2)
      g.strokeStyle = '#9fd8ff'
      g.setLineDash([2, 3])
      g.beginPath()
      g.ellipse(X(sh.x) + 0.5, Y(sh.y + 8) + 0.5, SAFE_R * 0.8, SAFE_R * 0.5, 0, 0, Math.PI * 2)
      g.stroke()
      g.setLineDash([])
      g.globalAlpha = 1
    }

    // 보석과 상자
    for (const gem of run.gems) {
      const x = X(gem.x)
      const y = Y(gem.y)
      if (x < -20 || y < -20 || x > this.vw + 20 || y > this.vh + 20) continue
      if (gem.relic) {
        // 유물: 화면 위까지 닿는 빛기둥 속 상자 (멀리서도 보이게)
        const bob = Math.round(Math.sin(this.time * 4) * 1.5)
        const col = gem.relic === 'ruin' ? '#9fe8ff' : gem.relic === 'shrine' ? '#5af0c0' : '#ffd84a'
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = 0.35 + 0.12 * Math.sin(this.time * 6)
        g.fillStyle = col
        g.fillRect(x - 7, 0, 14, y - 4)
        g.globalAlpha = 0.85
        g.fillRect(x - 3, 0, 6, y - 4)
        g.fillStyle = '#ffffff'
        g.globalAlpha = 0.7 + 0.3 * Math.sin(this.time * 6)
        g.fillRect(x - 1, 0, 2, y - 4)
        g.fillStyle = col
        g.globalAlpha = 0.35
        g.beginPath()
        g.ellipse(x + 0.5, y + 1.5, 14 + Math.sin(this.time * 5) * 2, 6, 0, 0, Math.PI * 2)
        g.fill()
        g.globalAlpha = 1
        if (Math.random() < 0.5) this.parts.push({ x: gem.x + (Math.random() - 0.5) * 10, y: gem.y, z: 2, vx: 0, vy: 0, vz: 30 + Math.random() * 30, life: 0.9, max: 0.9, color: col, size: 1, stick: false })
        g.globalCompositeOperation = 'source-over'
        g.drawImage(img('chest'), 0, 0, 16, 16, x - 8, y - 14 + bob, 16, 16)
      } else this.drawGem(x, y, gem.v)
    }

    // 수호자의 내리찍기 예고
    for (const t of run.teles) {
      const p = 1 - t.t / t.total
      if (t.shape === 'line') {
        // 곧은 띠: 바탕이 점점 진해지고, 가운데 줄이 끝까지 차오르면 쏜다
        const ax = X(t.x)
        const ay = Y(t.y)
        const bx = X(t.x2!)
        const by = Y(t.y2!)
        const hot = t.dmg > 0
        g.globalAlpha = 0.55
        g.fillStyle = '#1a0508'
        this.thick(ax, ay, bx, by, t.r + 2)
        g.globalAlpha = 0.32 + 0.3 * p
        g.fillStyle = hot ? '#c02a20' : '#c07a20'
        this.thick(ax, ay, bx, by, t.r)
        g.globalAlpha = 0.7
        g.fillStyle = hot ? '#ff5a3a' : '#ffb03a'
        this.thick(ax, ay, ax + (bx - ax) * p, ay + (by - ay) * p, Math.max(2, t.r * 0.35))
        // 수호자마다 다른 것이 띠를 따라 흘러간다 (먼지, 얼음 조각, 불꽃, 넋, 물방울 …)
        if (hot) {
          const len = Math.hypot(bx - ax, by - ay) || 1
          const ux = (bx - ax) / len
          const uy = (by - ay) / len
          const mk = marksOf(run.region)
          g.globalAlpha = 0.55 + 0.4 * p
          for (let d = (this.time * 40) % 12; d < len * Math.min(1, p + 0.25); d += 12) {
            const side = (Math.floor(d / 12) % 3) - 1
            this.motif(mk, ax + ux * d - uy * side * t.r * 0.3, ay + uy * d + ux * side * t.r * 0.3, Math.floor(d))
          }
        }
        g.globalAlpha = 1
        continue
      }
      g.globalAlpha = 0.34 + 0.3 * p
      g.fillStyle = '#c02a20'
      this.disc(X(t.x), Y(t.y), t.r, t.r * 0.55)
      g.globalAlpha = 0.7
      g.fillStyle = '#ff5a3a'
      this.disc(X(t.x), Y(t.y), t.r * p, t.r * p * 0.55)
      g.globalAlpha = 0.8
      g.strokeStyle = '#1a0508'
      g.lineWidth = 3
      g.beginPath()
      g.ellipse(X(t.x) + 0.5, Y(t.y) + 0.5, t.r + 1, t.r * 0.55 + 1, 0, 0, Math.PI * 2)
      g.stroke()
      // 수호자마다 다른 무늬: 빨간 판은 같고 안에 새긴 무늬로 누구의 기술인지 구분한다
      {
        const mx = X(t.x) + 0.5
        const my = Y(t.y) + 0.5
        const kind = run.region % 5
        const spin = this.time * 0.8
        g.globalAlpha = 0.35 + 0.4 * p
        g.strokeStyle = '#ffe8c8'
        g.fillStyle = '#ffe8c8'
        g.lineWidth = 1
        g.beginPath()
        if (kind === 0 || kind === 3) {
          const n = kind === 0 ? 6 : 8
          for (let i = 0; i < n; i++) {
            const a = spin * (kind === 3 ? -1 : 1) + (i / n) * Math.PI * 2
            g.moveTo(mx + Math.cos(a) * t.r * 0.2, my + Math.sin(a) * t.r * 0.11)
            g.lineTo(mx + Math.cos(a) * t.r * 0.85, my + Math.sin(a) * t.r * 0.47)
          }
          g.stroke()
        } else if (kind === 1) {
          for (let i = 0; i < 10; i++) {
            const a = spin + (i / 10) * Math.PI * 2
            g.fillRect(Math.round(mx + Math.cos(a) * t.r * 0.62) - 1, Math.round(my + Math.sin(a) * t.r * 0.34) - 1, 2, 2)
          }
          g.ellipse(mx, my, t.r * 0.3, t.r * 0.165, 0, 0, Math.PI * 2)
          g.stroke()
        } else if (kind === 2) {
          for (const k of [0.3, 0.55, 0.8]) g.ellipse(mx, my, t.r * k, t.r * k * 0.55, 0, 0, Math.PI * 2)
          g.stroke()
        } else {
          for (let i = 0; i < 4; i++) {
            const a = spin + (i / 4) * Math.PI * 2
            g.moveTo(mx + Math.cos(a) * t.r * 0.8, my + Math.sin(a) * t.r * 0.44)
            g.lineTo(mx + Math.cos(a + Math.PI / 2) * t.r * 0.8, my + Math.sin(a + Math.PI / 2) * t.r * 0.44)
          }
          g.stroke()
        }
      }
      // 판 둘레를 도는 수호자의 무늬 (지역마다 다른 것)
      {
        const mk = marksOf(run.region)
        const n = Math.max(6, Math.round(t.r / 5))
        g.globalAlpha = 0.5 + 0.45 * p
        for (let i = 0; i < n; i++) {
          const a = this.time * 1.4 + (i / n) * Math.PI * 2
          this.motif(mk, X(t.x) + Math.cos(a) * t.r * 0.78, Y(t.y) + Math.sin(a) * t.r * 0.43, i * 7)
        }
        g.globalAlpha = 1
      }
      // 바깥에서 조여 오는 고리: 고리가 테에 닿으면 내리친다
      const cr = t.r * (1 + (1 - p) * 0.7)
      g.globalAlpha = 0.85
      g.strokeStyle = '#fff0d0'
      g.lineWidth = 1
      g.beginPath()
      g.ellipse(X(t.x) + 0.5, Y(t.y) + 0.5, cr, cr * 0.55, 0, 0, Math.PI * 2)
      g.stroke()
      g.globalAlpha = 1
      g.strokeStyle = Math.floor(this.time * 12) % 2 ? '#ffd0a0' : '#ff6a5a'
      g.lineWidth = 1
      g.beginPath()
      g.ellipse(X(t.x) + 0.5, Y(t.y) + 0.5, t.r, t.r * 0.55, 0, 0, Math.PI * 2)
      g.stroke()
    }

    // 그림자
    g.fillStyle = 'rgba(8,6,16,0.5)'
    for (const f of run.foes) {
      if (!this.onScreen(f.x - sx, f.y - sy, 40)) continue
      const r = f.kind === 'boss' ? 20 : f.kind === 'elite' ? 11 : 7
      this.disc(X(f.x), Y(f.y), r, r * 0.4)
    }
    this.disc(X(h.x), Y(h.y), 6, 2.5)

    // 유물을 지닌 정예: 발밑에 금빛 고리가 돌고 빛 조각이 솟는다
    for (const f of run.foes) {
      if (!f.relic || !this.onScreen(f.x - sx, f.y - sy, 40)) continue
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = 0.45 + 0.25 * Math.sin(this.time * 5)
      g.strokeStyle = '#ffd84a'
      g.beginPath()
      g.ellipse(X(f.x) + 0.5, Y(f.y) + 0.5, 15, 6, 0, 0, Math.PI * 2)
      g.stroke()
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      if (Math.random() < 0.35) this.parts.push({ x: f.x + (Math.random() - 0.5) * 22, y: f.y, z: 2, vx: 0, vy: 0, vz: 40 + Math.random() * 30, life: 0.7, max: 0.7, color: '#ffe27a', size: 1, stick: false })
    }

    this.drawPools(run, X, Y)

    // 주인공 발밑 표시
    g.strokeStyle = 'rgba(255,230,150,0.55)'
    g.beginPath()
    g.ellipse(X(h.x) + 0.5, Y(h.y) + 0.5, 9, 4, 0, 0, Math.PI * 2)
    g.stroke()

    // 적 발밑 그림자: 같은 무리가 붙어 서도 한 마리씩 떨어져 보이게
    g.fillStyle = '#0a0612'
    for (const f of run.foes) {
      if (f.kind === 'boss' || f.kind === 'bat' || !this.onScreen(f.x - sx, f.y - sy, 30)) continue
      const big = f.kind === 'elite' ? 2 : 1
      g.globalAlpha = 0.34
      this.disc(X(f.x), Y(f.y) + 1, 6 * big, 2.5 * big)
    }
    g.globalAlpha = 1

    // 몸과 소품: 위에서 아래로
    const bodies: Body[] = []
    for (const f of run.foes) if (this.onScreen(f.x - sx, f.y - sy, f.kind === 'boss' ? 90 : 30)) bodies.push({ y: f.y, d: () => this.drawFoe(f, X(f.x), Y(f.y), h.x, h.y) })
    const dc = run.decoy
    if (dc) bodies.push({ y: dc.y, d: () => this.drawDecoy(dc, X(dc.x), Y(dc.y)) })
    for (const ru of map.ruins) {
      if (!this.onScreen(ru.x - sx, ru.y - sy, ru.r + 40)) continue
      const won = run.ruinWon(ru.id)
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3
        const px = ru.x + Math.cos(a) * ru.r * 0.86
        const py = ru.y + Math.sin(a) * ru.r * 0.47
        const tall = [22, 13, 26, 9, 20, 16, 24][i]!
        bodies.push({ y: py, d: () => this.pillar(X(px), Y(py), tall) })
      }
      bodies.push({ y: ru.y, d: () => this.pedestal(X(ru.x), Y(ru.y), won) })
    }
    for (const p of near.flatMap((ch) => propsIn(ch.props, sx - 40, sx + this.vw + 40))) {
      const x = X(p.x)
      const y = Y(p.y)
      if (x < -p.c.width || x > this.vw + p.c.width || y < -4 || y > this.vh + p.c.height + 4) continue
      bodies.push({ y: p.y - (p.big ? 0 : 6), d: () => g.drawImage(p.c, x - (p.c.width >> 1), y - p.c.height) })
    }
    this.landmarks(run, sx, sy, bodies)
    bodies.sort((a, b) => a.y - b.y)
    for (const b of bodies) b.d()
    this.drawCuts(dt, X, Y)
    this.drawDeaths(dt, X, Y)

    // 날아가는 것
    const lvK = (id: 'gungnir' | 'apollo' | 'trident') => 1 + ((run.relics[id] ?? 1) - 1) * 0.125
    for (const s of run.shots) this.drawShot(s, X, Y, s.kind === 'soul' ? 1 : lvK(s.kind === 'spear' ? 'gungnir' : s.kind === 'arrow' ? 'apollo' : 'trident'))
    // 적이 쏜 것: 어두운 테두리의 붉은 구슬
    for (const b of run.bullets) {
      const x = X(b.x)
      const y = Y(b.y) - 2
      // 붉은 땅에서도 보이게: 검은 테두리, 밝은 테, 흰 심 (9픽셀)
      const blink = Math.floor(this.time * 10) % 2
      if (b.kind === 'ice') {
        // 얼음 조각: 마름모, 검은 테두리에 하늘색과 흰 심
        g.fillStyle = '#0a0610'
        g.fillRect(x - 1, y - 5, 3, 11)
        g.fillRect(x - 3, y - 3, 7, 7)
        g.fillRect(x - 5, y - 1, 11, 3)
        g.fillStyle = blink ? '#7fd8ff' : '#b8ecff'
        g.fillRect(x, y - 4, 1, 9)
        g.fillRect(x - 2, y - 2, 5, 5)
        g.fillRect(x - 4, y, 9, 1)
        g.fillStyle = '#ffffff'
        g.fillRect(x - 1, y - 1, 2, 2)
        continue
      }
      if (b.kind) {
        this.drawBossShot(b.kind, x, y, b.vx, b.vy, blink)
        continue
      }
      // 날아온 쪽으로 꼬리: 줍는 것과 달리 움직이는 탄이라는 것이 보이게
      {
        const sp = Math.hypot(b.vx, b.vy) || 1
        const tx = -b.vx / sp
        const ty = -b.vy / sp
        for (let k = 1; k <= 3; k++) {
          g.globalAlpha = 0.5 - k * 0.13
          g.fillStyle = '#ff3a9a'
          const s2 = 5 - k
          g.fillRect(Math.round(x + tx * k * 5) - (s2 >> 1), Math.round(y + ty * k * 5) - (s2 >> 1), s2, s2)
        }
        g.globalAlpha = 1
      }
      // 어디서나 같은 모양과 색: 검은 테의 둥근 자홍 구슬, 흰 심, 둘레에 빛 (색으로 '맞으면 아프다'를 익히게)
      g.globalAlpha = 0.28 + blink * 0.14
      g.fillStyle = '#ff3a9a'
      g.fillRect(x - 4, y - 7, 9, 15)
      g.fillRect(x - 7, y - 4, 15, 9)
      g.fillRect(x - 6, y - 6, 13, 13)
      g.globalAlpha = 1
      g.fillStyle = '#0a0610'
      g.fillRect(x - 2, y - 5, 5, 11)
      g.fillRect(x - 5, y - 2, 11, 5)
      g.fillRect(x - 4, y - 4, 9, 9)
      g.fillStyle = blink ? '#ff2a8a' : '#ff5aa8'
      g.fillRect(x - 2, y - 4, 5, 9)
      g.fillRect(x - 4, y - 2, 9, 5)
      g.fillRect(x - 3, y - 3, 7, 7)
      g.fillStyle = '#ffc0e0'
      g.fillRect(x - 2, y - 2, 3, 2)
      g.fillStyle = '#ffffff'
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

    // 예고 테두리를 몸과 소품 위에 한 번 더: 무리나 나무에 가려도 피할 자리가 보이게
    for (const t of run.teles) {
      const p = 1 - t.t / t.total
      const blink = Math.floor(this.time * 12) % 2 === 0
      g.globalAlpha = 0.75
      g.strokeStyle = blink ? '#fff0d0' : '#ff5a3a'
      g.lineWidth = 1
      if (t.shape === 'line') {
        const ax = X(t.x)
        const ay = Y(t.y)
        const bx = X(t.x2!)
        const by = Y(t.y2!)
        const len = Math.hypot(bx - ax, by - ay) || 1
        const nx = (-(by - ay) / len) * (t.r / 2)
        const ny = ((bx - ax) / len) * (t.r / 2)
        g.beginPath()
        g.moveTo(ax + nx + 0.5, ay + ny + 0.5)
        g.lineTo(bx + nx + 0.5, by + ny + 0.5)
        g.moveTo(ax - nx + 0.5, ay - ny + 0.5)
        g.lineTo(bx - nx + 0.5, by - ny + 0.5)
        g.stroke()
      } else {
        g.beginPath()
        g.ellipse(X(t.x) + 0.5, Y(t.y) + 0.5, t.r, t.r * 0.55, 0, 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 0.18 + 0.12 * p
        g.fillStyle = '#ff3a2a'
        this.disc(X(t.x), Y(t.y), t.r, t.r * 0.55)
      }
      g.globalAlpha = 1
    }

    // 번개와 충격파
    this.drawLines(dt, X, Y)
    this.drawArcs(dt, X(h.x), Y(h.y) - 6)
    // 수호자는 연출에 묻히지 않게 반투명하게 한 번 더 그린다
    if (run.boss && this.onScreen(run.boss.x - sx, run.boss.y - sy, 60)) {
      g.globalAlpha = 0.74
      this.drawFoe(run.boss, X(run.boss.x), Y(run.boss.y), h.x, h.y)
      g.globalAlpha = 1
    }
    // 주인공은 연출 위에 그려 늘 보이게 한다
    this.drawHero(run, X(h.x), Y(h.y))
    this.drawOrbs(run, X, Y)
    this.drawRavens(run, X, Y)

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
    if (this.look.fog) this.drawFog(sx, sy)

    // 어둠과 가장자리 그늘
    this.drawShade(X(h.x), Y(h.y) - 6, h.hurt > 0)

    // 피해 숫자 (맨 위)
    // 주인공 몸 자리를 먼저 차지해 두어, 숫자가 주인공을 덮지 않고 머리 위로 비키게 한다
    const placed: [number, number, number, number][] = run.down ? [] : [[X(h.x) - 11, X(h.x) + 11, Y(h.y) - 27, Y(h.y) + 3]]
    for (const n of this.nums) {
      n.life -= dt
      n.age += dt
      if (!n.boss) {
        n.y += n.vy * dt
        n.vy += 60 * dt
      } else if (run.boss) {
        // 수호자 얼굴을 덮지 않게 몸 오른쪽 어깨 높이를 따라간다
        const ba = lookOf(run.boss.region).boss
        n.y = run.boss.y - ba.fh * 0.62
        n.x = run.boss.x + (ba.fw >> 1) + 12
      }
      // 흐려지며 색이 탁해지지 않게 마지막 순간에만 사라진다
      g.globalAlpha = n.life > 0.08 ? 1 : Math.max(0, n.life / 0.08)
      // 처음 몇 프레임은 한 단계 크게 (튀어나오는 느낌)
      // 수호자 숫자는 위쪽 체력 띠에 가리지 않게 화면 위 가장자리에서 띄운다
      const ny = n.boss ? Math.max(Math.ceil((100 * Math.min(2, window.devicePixelRatio || 1)) / this.px), Y(n.y)) : Y(n.y)
      const sc = n.scale + (n.age < 0.12 ? 1 : 0)
      const half = (n.text.length * 4 * sc) / 2 + 2
      // 화면 밖으로 잘리지 않게 안쪽으로 당긴다
      const nx = Math.max(half, Math.min(this.vw - half, X(n.x)))
      // 먼저 뜬 숫자와 글자가 겹치면 그 위로 비킨다 (비킨 만큼은 기억해 되돌아가지 않게)
      let yy = ny + (n.oy ?? 0)
      if (!n.boss) {
        const hh = 6 * sc + 3
        for (let k = 0; k < 4; k++) {
          const o = placed.find((r) => nx - half < r[1] && nx + half > r[0] && yy - 2 < r[3] && yy + hh > r[2])
          if (!o) break
          yy = o[2] - hh
        }
        n.oy = yy - ny
        placed.push([nx - half, nx + half, yy - 2, yy + hh])
      }
      this.text(n.text, nx, yy, n.color, sc)
    }
    g.globalAlpha = 1
    this.nums = this.nums.filter((n) => n.life > 0)

    if (this.pulseT > 0) {
      const p = 1 - this.pulseT / 0.6
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = (1 - p) * 0.8
      g.strokeStyle = '#ffd84a'
      g.lineWidth = 2
      g.beginPath()
      g.ellipse(X(h.x) + 0.5, Y(h.y) - 4.5, 8 + p * 40, 4 + p * 22, 0, 0, Math.PI * 2)
      g.stroke()
      g.lineWidth = 1
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      this.pulseT -= dt
    }
    if (!run.down) this.drawThreats(run, sx, sy)
    if (this.target && !run.down) this.drawArrow(this.target.x - sx, this.target.y - sy)

    // 유물을 주운 순간: 둘레가 어두워지고 하늘에서 빛기둥이 내리꽂힌다
    if (this.relicFx) {
      const fx = this.relicFx
      const age = this.time - fx.at
      if (age > 1.9) this.relicFx = null
      else {
        const k = age < 0.2 ? age / 0.2 : age > 1.4 ? Math.max(0, (1.9 - age) / 0.5) : 1
        const px = X(fx.x)
        const py = Y(fx.y)
        const col = fx.from === 'ruin' ? '#9fe8ff' : '#ffd84a'
        g.globalAlpha = 0.6 * k
        g.fillStyle = '#05030a'
        g.beginPath()
        g.rect(0, 0, this.vw, this.vh)
        g.ellipse(px, py - 20, 46 + age * 20, 40 + age * 16, 0, 0, Math.PI * 2)
        g.fill('evenodd')
        g.globalCompositeOperation = 'lighter'
        // 돌아가는 빛살
        g.fillStyle = col
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + age * 0.8
          g.globalAlpha = 0.1 * k
          g.beginPath()
          // 빛살은 주인공 둘레 28칸 바깥에서 시작한다 (주인공을 덮지 않게)
          g.moveTo(px + Math.cos(a) * 28, py - 14 + Math.sin(a) * 28)
          g.lineTo(px + Math.cos(a - 0.06) * 110, py - 14 + Math.sin(a - 0.06) * 110)
          g.lineTo(px + Math.cos(a + 0.06) * 110, py - 14 + Math.sin(a + 0.06) * 110)
          g.closePath()
          g.fill()
        }
        // 빛기둥: 처음엔 굵게 내리꽂히고 점점 가늘어진다
        const w = Math.round(age < 0.15 ? 18 : 18 - Math.min(10, (age - 0.15) * 14))
        // 빛기둥은 머리 위에서 멈춘다
        const top = Math.max(0, py - 34)
        g.globalAlpha = 0.3 * k
        g.fillRect(px - (w >> 1), 0, w, top)
        g.globalAlpha = 0.9 * k
        g.fillStyle = '#ffffff'
        g.fillRect(px - (w >> 3) - 1, 0, (w >> 2) + 2, top)
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
        // 어두워진 화면 위에 주인공을 한 번 더 (빛 연출 속에서도 내 자리가 보이게)
        if (!run.down) this.drawHero(run, X(h.x), Y(h.y), true)
      }
    }

    // 수호자 등장: 위아래 검은 띠가 닫히고, 수호자 둘레만 남기고 어두워진다
    const since = this.time - this.riseAt
    if (since < 2.0) {
      const boss = run.foes.find((f) => f.kind === 'boss')
      const k = since < 0.3 ? since / 0.3 : since > 1.5 ? Math.max(0, (2.0 - since) / 0.5) : 1
      const bar = Math.round(this.vh * 0.09 * k)
      if (boss) {
        const bx = X(boss.x)
        const by = Y(boss.y) - 24
        g.globalAlpha = 0.5 * k
        g.fillStyle = '#05030a'
        g.beginPath()
        g.rect(0, 0, this.vw, this.vh)
        g.ellipse(bx, by, 70, 52, 0, 0, Math.PI * 2)
        g.fill('evenodd')
      }
      g.globalAlpha = 1
      g.fillStyle = '#05030a'
      g.fillRect(0, 0, this.vw, bar)
      g.fillRect(0, this.vh - bar, this.vw, bar)
      // 어두워진 화면에서도 주인공은 밝게 (내 자리를 놓치지 않게)
      if (!run.down) this.drawHero(run, X(h.x), Y(h.y), true)
    }

    if (this.hurtT > 0) {
      // 화면 테두리만 두껍게 붉힌다 (맞은 순간을 놓치지 않되, 화면 가운데의 싸움은 가리지 않게)
      const k = (this.hurtT / 0.42) * this.hurtK
      g.fillStyle = '#ff1a2e'
      g.globalAlpha = Math.min(0.85, k * 1.2)
      const t = Math.max(2, Math.round(Math.min(this.vw, this.vh) * 0.025))
      g.fillRect(0, 0, this.vw, t)
      g.fillRect(0, this.vh - t, this.vw, t)
      g.fillRect(0, 0, t, this.vh)
      g.fillRect(this.vw - t, 0, t, this.vh)
      g.globalAlpha = 1
      this.hurtT -= dt
    }

    if (this.flashT > 0) {
      // 화면 전체 번쩍임은 옅게만 (흰 화면이 주인공과 맞는 순간을 덮지 않게)
      g.globalAlpha = Math.min(0.35, this.flashT * 1.6)
      g.fillStyle = '#ffffff'
      g.fillRect(0, 0, this.vw, this.vh)
      g.globalAlpha = 1
      // 번쩍임 위에 주인공을 한 번 더 (흰 막이 주인공의 짙은 테를 씻지 않게)
      if (!run.down && this.flashT > 0.1) this.drawHero(run, X(h.x), Y(h.y), true)
      this.flashT -= dt
    }

    // 화면에 키워 붙이기
    const o = this.out
    o.imageSmoothingEnabled = false
    const s = this.px
    o.drawImage(this.low, 0, 0, this.vw * s, this.vh * s)
  }

  /** 가야 할 곳이 화면 밖이면 그쪽 가장자리에 금빛 화살표를 깜박인다 */
  /** 화면 밖에서 다가오는 적: 화면 가장자리에 그쪽을 가리키는 붉은 점 (가까울수록 크고 진하게, 정예는 금빛) */
  private drawThreats(run: Run, sx: number, sy: number) {
    const g = this.g
    const m = 6
    const top = 22
    const h = run.hero
    const seen: number[] = []
    for (const f of run.foes) {
      if (f.hp <= 0 || f.kind === 'boss' || (!f.aggro && f.kind !== 'elite')) continue
      const fx = f.x - sx
      const fy = f.y - sy - 6
      // 화면 안에 보이는 적은 (위쪽 띠 뒤라도) 표시하지 않는다: 보이는 적 위에 점이 찍히지 않게
      if (fx > -6 && fy > -10 && fx < this.vw + 6 && fy < this.vh + 6) continue
      const d = Math.hypot(f.x - h.x, f.y - h.y)
      if (d > 300) continue
      // 가장자리의 어느 점에 찍을지: 화면 가운데에서 적 쪽으로 그은 선이 가장자리와 만나는 곳
      const cx = this.vw / 2
      const cy = (this.vh + top) / 2
      const a = Math.atan2(fy - cy, fx - cx)
      // 같은 쪽의 적 여럿은 하나로
      if (seen.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.12)) continue
      seen.push(a)
      if (seen.length > 10) break
      const kx = (this.vw / 2 - m) / Math.max(1e-6, Math.abs(Math.cos(a)))
      const ky = ((this.vh - top) / 2 - m) / Math.max(1e-6, Math.abs(Math.sin(a)))
      const r = Math.min(kx, ky)
      const x = Math.round(cx + Math.cos(a) * r)
      const y = Math.round(cy + Math.sin(a) * r)
      const near = 1 - Math.min(1, (d - 100) / 200)
      const sz = near > 0.6 ? 3 : 2
      const blink = near > 0.75 && Math.floor(this.time * 8) % 2 ? 1 : 0
      g.globalAlpha = 0.55 + 0.45 * near
      // 적이 있는 쪽을 가리키는 작은 세모 (검은 테두리)
      const tri = (k: number, col: string) => {
        const L = sz + 3 + k
        const W = sz + 1 + k
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        g.fillStyle = col
        g.beginPath()
        g.moveTo(x + ca * L, y + sa * L)
        g.lineTo(x - ca * 2 - sa * W, y - sa * 2 + ca * W)
        g.lineTo(x - ca * 2 + sa * W, y - sa * 2 - ca * W)
        g.closePath()
        g.fill()
      }
      tri(1.5, '#12081a')
      tri(0, f.kind === 'elite' ? '#ffd84a' : blink ? '#ffffff' : '#ff3a5a')
      g.globalAlpha = 1
    }
  }

  private drawArrow(tx: number, ty: number) {
    const m = 14
    if (tx > m && ty > m && tx < this.vw - m && ty < this.vh - m) return
    const cx = this.vw / 2
    const cy = this.vh / 2
    const a = Math.atan2(ty - cy, tx - cx)
    const kx = (this.vw / 2 - m) / Math.max(1e-6, Math.abs(Math.cos(a)))
    const ky = (this.vh / 2 - m - 10) / Math.max(1e-6, Math.abs(Math.sin(a)))
    const d = Math.min(kx, ky) - 2 + Math.sin(this.time * 6) * 2
    const x = Math.round(cx + Math.cos(a) * d)
    const y = Math.round(cy + Math.sin(a) * d)
    const g = this.g
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.fillStyle = '#2a1a10'
    g.beginPath()
    g.moveTo(7, 0)
    g.lineTo(-5, -6)
    g.lineTo(-2, 0)
    g.lineTo(-5, 6)
    g.closePath()
    g.fill()
    g.fillStyle = '#ffd84a'
    g.beginPath()
    g.moveTo(5, 0)
    g.lineTo(-4, -4)
    g.lineTo(-1.5, 0)
    g.lineTo(-4, 4)
    g.closePath()
    g.fill()
    g.restore()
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
    if (run.down > 0) {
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
    const hurt = h.hurt > 0 && Math.floor(this.time * 20) % 2 === 0
    if (!top) {
      // 발밑의 밝은 고리: 혼잡한 곳에서도 주인공 자리가 보이게
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = 0.42 + 0.12 * Math.sin(this.time * 5)
      g.fillStyle = '#9fd8ff'
      this.disc(x, y, 13, 6)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
    } else {
      // 맨 위에 한 번 더: 나무나 무리에 가려도 자리가 보이는 얇은 고리
      let near = 0
      for (const f of run.foes) if (f.hp > 0 && Math.abs(f.x - h.x) < 26 && Math.abs(f.y - h.y) < 20) near++
      // 무리 속에서는 고리를 검은 테로 두르고 밝은 크림색으로 (어느 지역 색과도 겹치지 않게)
      if (near >= 3) {
        g.strokeStyle = 'rgba(18,8,26,0.85)'
        g.lineWidth = 3
        g.beginPath()
        g.ellipse(x + 0.5, y + 0.5, 15, 7, 0, 0, Math.PI * 2)
        g.stroke()
      }
      g.strokeStyle = hurt ? 'rgba(255,120,120,0.95)' : near >= 3 ? '#fff6c8' : 'rgba(170,225,255,0.85)'
      g.lineWidth = 1
      g.beginPath()
      g.ellipse(x + 0.5, y + 0.5, near >= 3 ? 15 : 14, near >= 3 ? 7 : 6.5, 0, 0, Math.PI * 2)
      g.stroke()
      // 무리에 둘러싸이면 머리 위에 작은 표시
      if (near >= 3 || run.boss) {
        const by = y - 24 + Math.round(Math.sin(this.time * 6))
        g.fillStyle = '#12081a'
        g.fillRect(x - 3, by - 1, 7, 2)
        g.fillRect(x - 2, by + 1, 5, 2)
        g.fillRect(x - 1, by + 3, 3, 2)
        g.fillStyle = hurt ? '#ff7a7a' : '#ffffff'
        g.fillRect(x - 2, by, 5, 1)
        g.fillRect(x - 1, by + 1, 3, 2)
        g.fillRect(x, by + 3, 1, 1)
      }
    }
    // 신의 힘을 발현하면 발밑에 그 신의 빛깔 기운이 돌고 빛 알갱이가 오른다
    const auraCls = run.classes.length ? run.classes[run.classes.length - 1]!.id : null
    const auraCol = auraCls ? CLASSES[auraCls].col : null
    if (auraCol && !top) {
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = 0.5 + 0.15 * Math.sin(this.time * 4)
      g.fillStyle = auraCol
      this.disc(x, y, 19, 8)
      g.globalAlpha = 0.9
      g.strokeStyle = auraCol
      g.lineWidth = 1
      g.beginPath()
      g.ellipse(x + 0.5, y + 0.5, 21, 9, 0, 0, Math.PI * 2)
      g.stroke()
      for (let i = 0; i < 5; i++) {
        const a = this.time * 1.6 + (i / 5) * Math.PI * 2
        const ph = (this.time * 0.9 + i * 0.37) % 1
        g.globalAlpha = 0.9 * (1 - ph)
        g.fillRect(Math.round(x + Math.cos(a) * 16), Math.round(y + Math.sin(a) * 7 - ph * 22), 2, 2)
      }
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
    }
    const r = run.relics
    // 크로노스: 발밑에 모래시계 눈금이 천천히 돈다
    if (r.kronos && !top) {
      g.fillStyle = '#ffd86a'
      for (let i = 0; i < 6; i++) {
        const a = this.time * 0.8 + (i / 6) * Math.PI * 2
        g.globalAlpha = 0.55
        g.fillRect(Math.round(x + Math.cos(a) * 13), Math.round(y + Math.sin(a) * 6), i === 0 ? 2 : 1, 1)
      }
      g.globalAlpha = 1
    }
    // 니케: 등 뒤의 작은 흰 날개가 퍼덕인다
    if (r.nike) {
      const fl = Math.floor(this.time * (h.moving ? 10 : 4)) % 2
      for (const sd of [-1, 1]) {
        const wx = x + sd * 7
        g.fillStyle = '#12081a'
        g.fillRect(sd < 0 ? wx - 4 : wx, y - 14 - fl, 5, 4 + fl)
        g.fillStyle = '#ffffff'
        g.fillRect(sd < 0 ? wx - 3 : wx, y - 13 - fl, 4, 2 + fl)
        g.fillStyle = '#c8e0ff'
        g.fillRect(sd < 0 ? wx - 3 : wx + 3, y - 11, 1, 1)
      }
    }
    // 슬레이프니르: 달리면 발굽 불티가 뒤에 남는다
    if (r.sleipnir && h.moving && !top && Math.random() < 0.35) this.spark(h.x - run.move.x * 6, h.y + 2, '#ffe08a', 12)
    // 칼을 휘두르는 동안은 휘두른 쪽을 보고 팔을 뻗은 그림으로
    const sw = (this.time - this.swingAt) / 0.2
    const swinging = sw >= 0 && sw < 1
    const d2 = swinging ? dirOf(Math.cos(this.swingA), Math.sin(this.swingA)) : dir
    const row = swinging ? (sw < 0.5 ? 4 : 5) : step
    const c = frame('actor/knight', d2 * 16, row * 16, 16, 16, hurt ? 'herohurt' : 'hero')
    const behind = d2 === 1 || (!swinging && d2 === 2)
    // 되풀이할수록 강해진 것이 몸에 보이게: 제단에 바친 횟수로 깃털·망토·뿔, 이번 목숨의 레벨로 칼 빛깔
    const tier = lookTier(run.meta)
    this.swTier = swordTier(run.level)
    // 신의 힘이 겉모습을 바꾼다: 가장 최근에 발현한 힘의 투구 장식, 망토가 있는 힘의 망토 빛깔
    const cls = run.classes.length ? run.classes[run.classes.length - 1]!.id : null
    const capeCls = [...run.classes].reverse().find((c) => CAPE[c.id])?.id ?? null
    const cape = capeCls ? CAPE[capeCls]! : tier >= 2 ? CAPE.thor! : null
    const eq = equipped(run.meta)
    this.weapon = eq.weapon ?? null
    if (cape && d2 !== 1) this.drawCape(run, x, y, tier, cape)
    if (cls === 'athena' && d2 !== 0) this.drawBackShield(x, y, d2)
    if (d2 !== 1) this.drawGear(run, x, y, d2, true)
    if (behind) this.drawSword(x, y, d2, swinging ? sw : -1)
    if (top) {
      // 스티커 테: 바깥은 밝은 크림색 두 칸, 안쪽은 짙은 한 칸. 흰 빛 속에서도 어두운 무리 속에서도 주인공 모양이 끊기지 않는다
      // 그 뒤에 옅은 그늘 판을 깔아 둘레 빛이 주인공 바로 뒤에서는 한 단계 죽는다
      g.globalAlpha = 0.38
      g.fillStyle = '#05030a'
      this.disc(x, y - 8, 12, 13)
      g.globalAlpha = 1
      const glow = tintOf(c, hurt ? '#ff9a9a' : '#fff6c8', `st${d2}_${row}`)
      for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) g.drawImage(glow, x - 9 + ox, y - 17 + oy)
      const sil = whiteOf(c)
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) g.drawImage(sil, x - 9 + ox, y - 17 + oy)
    } else if (cls) {
      // 신의 힘을 발현한 몸은 그 신의 빛깔로 테를 두른다
      const sil = tintOf(c, CLASSES[cls].col, `k${d2}_${row}_${hurt ? 1 : 0}`)
      g.globalAlpha = 0.75 + 0.25 * Math.sin(this.time * 6)
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) g.drawImage(sil, x - 9 + ox, y - 17 + oy)
      g.globalAlpha = 1
    }
    g.drawImage(c, x - 9, y - 17)
    this.drawArmor(eq.armor ?? null, eq.charm ?? null, x, y, d2)
    if (cls === 'hephaestus' && d2 !== 1) this.drawApron(x, y)
    if (cape && d2 === 1) this.drawCape(run, x, y, tier, cape)
    if (cls === 'athena' && d2 === 0) this.drawBackShield(x, y, d2)
    if (cls) this.drawClassHead(cls, x, y, d2)
    else if (tier >= 1) this.drawCrest(x, y, tier, d2)
    if (run.ascended) this.drawHalo(x, y)
    if (run.shieldHp > 0 && !top) this.drawBubble(x, y, run.shieldHp / Math.max(1, run.hero.max))
    if (this.swTier >= 2 && !top && Math.random() < 0.12) this.spark(h.x + (Math.random() - 0.5) * 10, h.y - 4, '#ffe46a', 14)
    if (d2 === 1) this.drawGear(run, x, y, d2, true)
    this.drawGear(run, x, y, d2, false)
    if (!behind) this.drawSword(x, y, d2, swinging ? sw : -1)
  }

  /** 칼 빛깔 단계 (그리는 중인 주인공의 레벨로 정한다) */
  private swTier = 0

  /** 망토: 어깨에서 늘어져 걸으면 뒤로 나부낀다. 넷째 단계부터 금테 */
  /** 지금 든 무기 (그리는 중인 주인공의 장비) */
  private weapon: Item | null = null

  /** 둥근 방패 (아테나): 등에 멘다 */
  private drawBackShield(x: number, y: number, dir: number) {
    const g = this.g
    const sx = x + (dir === 2 ? 5 : dir === 3 ? -7 : -1)
    const sy = y - 9
    g.fillStyle = '#12081a'
    this.disc(sx + 0.5, sy + 0.5, 5.5, 5.5)
    g.fillStyle = '#c8a040'
    this.disc(sx + 0.5, sy + 0.5, 4.5, 4.5)
    g.fillStyle = '#3a5aa8'
    this.disc(sx + 0.5, sy + 0.5, 3, 3)
    g.fillStyle = '#fff0b0'
    g.fillRect(sx, sy, 1, 1)
  }

  /** 가죽 앞치마 (헤파이스토스) */
  private drawApron(x: number, y: number) {
    const g = this.g
    g.fillStyle = '#12081a'
    g.fillRect(x - 5, y - 7, 7, 6)
    g.fillStyle = '#8a5230'
    g.fillRect(x - 4, y - 7, 5, 5)
    g.fillStyle = '#b07040'
    g.fillRect(x - 4, y - 7, 5, 1)
    g.fillStyle = '#ff8a3a'
    if (Math.floor(this.time * 3) % 4 === 0) g.fillRect(x - 2, y - 4, 1, 1)
  }

  /** 승천: 머리 위의 금빛 고리 */
  private drawHalo(x: number, y: number) {
    const g = this.g
    const hy = y - 25 + Math.round(Math.sin(this.time * 2.5))
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = 0.45
    g.fillStyle = '#ffe680'
    this.disc(x - 0.5, hy + 0.5, 8, 3.5)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
    g.strokeStyle = '#12081a'
    g.lineWidth = 3
    g.beginPath()
    g.ellipse(x - 0.5, hy + 0.5, 6, 2, 0, 0, Math.PI * 2)
    g.stroke()
    g.strokeStyle = '#ffd84a'
    g.lineWidth = 1
    g.stroke()
  }

  /** 아테나의 방패막: 남은 만큼 짙은 금빛 거품 */
  private drawBubble(x: number, y: number, k: number) {
    const g = this.g
    const r = 15 + Math.sin(this.time * 4)
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = 0.12 + 0.25 * Math.min(1, k * 3)
    g.fillStyle = '#ffe680'
    this.disc(x - 0.5, y - 9, r, r)
    g.globalAlpha = 0.6
    g.strokeStyle = '#fff4c0'
    g.lineWidth = 1
    g.beginPath()
    g.arc(x - 0.5, y - 9, r, Math.PI * 1.1 + this.time, Math.PI * 1.6 + this.time)
    g.stroke()
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
  }

  /** 신의 힘마다 다른 투구 장식 */
  private drawClassHead(cls: ClassId, x: number, y: number, dir: number) {
    const g = this.g
    const O = '#12081a'
    const cx = x - 1
    const hy = y - 16
    const P = (px: number, py: number, w: number, h: number, col: string) => {
      g.fillStyle = O
      g.fillRect(px - 1, py - 1, w + 2, h + 2)
      g.fillStyle = col
      g.fillRect(px, py, w, h)
    }
    const both = (f: (sd: number) => void) => {
      f(-1)
      f(1)
    }
    const back = dir === 2 ? 1 : dir === 3 ? -1 : 0
    if (cls === 'thor') {
      // 날개 투구: 머리 양옆의 흰 날개
      const fl = Math.floor(this.time * 3) % 2
      both((sd) => {
        const wx = sd < 0 ? x - 11 : x + 7
        P(wx, hy + 4, 2, 3, '#ffffff')
        P(sd < 0 ? wx - 2 : wx + 1, hy + 1 - fl, 3, 3, '#ffffff')
        g.fillStyle = '#c8d8f0'
        g.fillRect(sd < 0 ? wx - 2 : wx + 3, hy + 1 - fl, 1, 3)
      })
    } else if (cls === 'odin') {
      // 챙 넓은 모자
      P(cx - 7, hy - 1, 15, 2, '#2a3a6a')
      P(cx - 4, hy - 5, 9, 4, '#34487a')
      g.fillStyle = '#c8a040'
      g.fillRect(cx - 4, hy - 2, 9, 1)
      g.fillStyle = '#5a72b0'
      g.fillRect(cx - 4, hy - 5, 2, 3)
    } else if (cls === 'loki' || cls === 'hades') {
      // 뿔 투구: 로키는 초록, 하데스는 보랏빛 (더 길다)
      const col = cls === 'loki' ? '#5ac85a' : '#9a5ad8'
      const hi = cls === 'loki' ? '#b8f0a0' : '#d8b0ff'
      const long = cls === 'hades' ? 2 : 0
      both((sd) => {
        const hx = cx + sd * 5
        P(hx - (sd < 0 ? 1 : 0), hy - 1, 2, 2, col)
        P(hx + sd * 1 - (sd < 0 ? 1 : 0), hy - 4 - long, 2, 3 + long, col)
        P(hx + sd * 2 - (sd < 0 ? 1 : 0) - sd, hy - 6 - long, 1, 2, col)
        g.fillStyle = hi
        g.fillRect(hx + sd * 1 - (sd < 0 ? 1 : 0), hy - 4 - long, 1, 1)
      })
      if (cls === 'hades') {
        g.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 4)
        g.fillStyle = '#c88aff'
        g.fillRect(cx - 2, hy + 4, 1, 1)
        g.fillRect(cx + 2, hy + 4, 1, 1)
        g.globalAlpha = 1
      }
    } else if (cls === 'athena') {
      // 깃털: 높이 솟아 뒤로 늘어진 푸른 깃
      const sway = Math.round(Math.sin(this.time * 5))
      P(cx - 1, hy - 5, 3, 5, '#4a7ad8')
      P(cx - 1 + back * 3 + sway, hy - 6, 3, 3, '#4a7ad8')
      g.fillStyle = '#c8e0ff'
      g.fillRect(cx, hy - 5, 1, 4)
    } else if (cls === 'poseidon') {
      // 물빛 관: 가시 셋
      P(cx - 5, hy - 1, 11, 2, '#4ad0d8')
      for (const dx of [-4, 0, 4]) P(cx + dx, hy - (dx === 0 ? 5 : 4), 1, dx === 0 ? 4 : 3, '#4ad0d8')
      g.fillStyle = '#e0ffff'
      g.fillRect(cx, hy - 5, 1, 1)
    } else if (cls === 'twins') {
      // 금빛 월계관: 머리 둘레의 잎
      for (const [dx, dy] of [
        [-6, 2],
        [-6, 0],
        [-5, -2],
        [-3, -3],
        [5, 2],
        [5, 0],
        [4, -2],
        [2, -3],
      ] as const) P(cx + dx, hy + dy, 2, 1, '#ffd04a')
    } else if (cls === 'hephaestus') {
      // 그을린 머리띠와 이마의 불티
      P(cx - 5, hy + 1, 11, 1, '#5a3a24')
      g.fillStyle = '#ff8a3a'
      g.fillRect(cx, hy + 1, 1, 1)
    } else if (cls === 'zeus') {
      // 번개 관: 금빛 띠 위로 지그재그 가시, 가운데 가시가 번쩍인다
      P(cx - 5, hy, 11, 2, '#e8c840')
      P(cx - 4, hy - 3, 2, 3, '#e8c840')
      P(cx + 3, hy - 3, 2, 3, '#e8c840')
      P(cx - 1, hy - 6, 2, 3, '#fff07a')
      P(cx, hy - 4, 2, 2, '#fff07a')
      const fl = Math.floor(this.time * 5) % 3 === 0
      g.fillStyle = fl ? '#ffffff' : '#fff8c0'
      g.fillRect(cx - 1, hy - 6, 1, 2)
    } else if (cls === 'hermes') {
      // 날개 달린 둥근 모자: 머리 위 둥근 챙, 옆으로 작은 하늘빛 날개
      P(cx - 5, hy - 1, 11, 2, '#4aa8d0')
      P(cx - 3, hy - 4, 7, 3, '#6ac0e0')
      const fl = Math.floor(this.time * 4) % 2
      both((sd) => {
        const wx = sd < 0 ? cx - 8 : cx + 6
        P(wx, hy - 2 - fl, 3, 2, '#ffffff')
        g.fillStyle = '#9ae8ff'
        g.fillRect(sd < 0 ? wx : wx + 2, hy - 1 - fl, 1, 1)
      })
    } else if (cls === 'freyja') {
      // 꽃 머리띠: 분홍·노랑 꽃잎이 머리 둘레에
      for (const [dx, dy, col] of [
        [-6, 1, '#ff8ab8'],
        [-4, -2, '#ffd04a'],
        [-1, -3, '#ff8ab8'],
        [2, -3, '#ffffff'],
        [4, -1, '#ffd04a'],
        [5, 1, '#ff8ab8'],
      ] as const)
        P(cx + dx, hy + dy, 2, 2, col)
    } else if (cls === 'valkyrie') {
      // 은빛 투구와 위로 솟은 큰 날개 (토르의 작은 흰 날개와 다르게)
      P(cx - 4, hy - 2, 9, 3, '#b8c4dc')
      g.fillStyle = '#ffffff'
      g.fillRect(cx - 3, hy - 2, 2, 1)
      const fl = Math.floor(this.time * 3) % 2
      both((sd) => {
        const wx = sd < 0 ? cx - 7 : cx + 5
        P(wx, hy - 2, 3, 2, '#e0e8ff')
        P(sd < 0 ? wx - 1 : wx + 1, hy - 5 - fl, 3, 3, '#e0e8ff')
        P(sd < 0 ? wx - 2 : wx + 2, hy - 8 - fl, 3, 3, '#e0e8ff')
        g.fillStyle = '#8a9ac0'
        g.fillRect(sd < 0 ? wx - 2 : wx + 4, hy - 8 - fl, 1, 3)
      })
    }
  }

  /** 갑옷은 어깨받이 빛깔로, 장신구는 가슴의 작은 빛으로 보인다 */
  private drawArmor(armor: Item | null, charm: Item | null, x: number, y: number, dir: number) {
    const g = this.g
    if (armor) {
      // 투구 아래 몸통을 갑옷 빛깔로 덮고, 드묾 이상은 아랫단에 등급 빛 띠
      const col = { leather: '#8a5a32', chain: '#9aa2b4', scale: '#4a9a7a', plate: '#d0d8e8' }[armor.kind as 'leather'] ?? '#9aa2b4'
      const dk = { leather: '#5a3a20', chain: '#646a7a', scale: '#2e6a52', plate: '#8a94a8' }[armor.kind as 'leather'] ?? '#646a7a'
      g.fillStyle = col
      g.fillRect(x - 6, y - 7, 9, 3)
      g.fillStyle = dk
      g.fillRect(x - 6, y - 5, 9, 1)
      if (armor.kind === 'chain' || armor.kind === 'scale') for (let i = 0; i < 4; i++) g.fillRect(x - 5 + i * 2, y - 6, 1, 1)
      if (armor.kind === 'plate') {
        g.fillStyle = '#ffffff'
        g.fillRect(x - 5, y - 7, 2, 1)
      }
      if (armor.rarity >= 1) {
        g.fillStyle = RARITY_COL[armor.rarity]
        g.fillRect(x - 6, y - 4, 9, 1)
      }
    }
    if (charm && dir !== 1) {
      const col = RARITY_COL[charm.rarity]
      const cx = x - 2
      const cy = y - 6
      if (charm.rarity >= 1) {
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = 0.3 + 0.2 * Math.sin(this.time * 3)
        g.fillStyle = col
        this.disc(cx + 0.5, cy + 0.5, 4, 4)
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
      }
      g.fillStyle = '#12081a'
      g.fillRect(cx - 1, cy - 1, 3, 3)
      g.fillStyle = col
      g.fillRect(cx, cy, 1, 1)
    }
  }

  private drawCape(run: Run, x: number, y: number, tier: number, pal: readonly [string, string, string]) {
    const g = this.g
    const mv = run.hero.moving ? run.move : { x: 0, y: 0 }
    const wave = Math.round(Math.sin(this.time * (run.hero.moving ? 14 : 4)) * 1)
    const bx = Math.round(-mv.x * 4)
    const by = Math.round(-mv.y * 2)
    const rows: [number, number][] = []
    for (let i = 0; i <= 9; i++) {
      const half = 3 + Math.round(i * 0.45)
      const sway = Math.round(((bx + (i > 5 ? wave : 0)) * i) / 9)
      rows.push([sway - half, sway + half])
    }
    const top = y - 12
    g.fillStyle = '#12081a'
    rows.forEach(([a, b], i) => g.fillRect(x + a - 1, top + i + Math.round((by * i) / 9), b - a + 3, 1))
    g.fillRect(x + rows[9]![0] - 1, top + 10 + by, rows[9]![1] - rows[9]![0] + 3, 1)
    rows.forEach(([a, b], i) => {
      const yy = top + i + Math.round((by * i) / 9)
      g.fillStyle = i < 2 ? pal[0] : pal[1]
      g.fillRect(x + a, yy, b - a + 1, 1)
      g.fillStyle = pal[2]
      g.fillRect(x + a + 1, yy, 1, 1)
      if (tier >= 3 && i === 9) {
        g.fillStyle = '#ffd04a'
        g.fillRect(x + a, yy, b - a + 1, 1)
      }
    })
  }

  /** 투구 장식: 깃털(붉은색, 셋째 단계부터 금색), 넷째 단계는 금빛 뿔 */
  private drawCrest(x: number, y: number, tier: number, dir: number) {
    const g = this.g
    const sway = Math.round(Math.sin(this.time * 5))
    const back = dir === 2 ? 1 : dir === 3 ? -1 : 0
    const col = tier >= 3 ? '#ffd04a' : '#e8283a'
    const hi = tier >= 3 ? '#fff4b0' : '#ff8a8a'
    const hx = x - 1
    const hy = y - 17
    g.fillStyle = '#12081a'
    g.fillRect(hx - 1, hy - 3, 4, 5)
    g.fillRect(hx + back * 2 + sway - 1, hy - 5, 4, 4)
    g.fillStyle = col
    g.fillRect(hx, hy - 2, 2, 3)
    g.fillRect(hx + back * 2 + sway, hy - 4, 2, 3)
    g.fillStyle = hi
    g.fillRect(hx + back * 2 + sway, hy - 4, 1, 1)
    if (tier >= 4) {
      for (const sd of [-1, 1]) {
        const ax = x + sd * 6 - (sd < 0 ? 2 : 0)
        g.fillStyle = '#12081a'
        g.fillRect(ax - 1, y - 15, 4, 3)
        g.fillRect(ax + sd - 1 + (sd < 0 ? 0 : 1), y - 18, 3, 4)
        g.fillStyle = '#ffd04a'
        g.fillRect(ax, y - 14, 2, 1)
        g.fillRect(ax + sd + (sd < 0 ? 0 : 1), y - 17, 1, 3)
      }
    }
  }

  /** 고른 유물이 주인공 몸에 보인다: 등에 멘 창과 활, 팔의 방패, 허리띠, 발의 날개, 머리 위 달과 고리 */
  private drawGear(run: Run, x: number, y: number, dir: number, back: boolean) {
    const g = this.g
    const r = run.relics
    const O = '#12081a'
    const px = (cx: number, cy: number, w: number, h: number, col: string) => {
      g.fillStyle = col
      g.fillRect(Math.round(cx), Math.round(cy), w, h)
    }
    const line = (x0: number, y0: number, x1: number, y1: number, col: string) => {
      g.fillStyle = O
      this.thick(x0, y0, x1, y1, 3)
      g.fillStyle = col
      this.thick(x0, y0, x1, y1, 1)
    }
    const flip = dir === 2 ? -1 : 1
    if (back) {
      // 궁니르: 등에 비스듬히 멘 창
      if (r.gungnir) {
        line(x - 7 * flip, y - 3, x + 6 * flip, y - 22, '#c8a070')
        px(x + 6 * flip - 1, y - 24, 3, 3, '#e8f4ff')
      }
      // 아폴론의 활: 등 뒤의 금빛 활
      if (r.apollo) {
        g.fillStyle = O
        for (let k = -6; k <= 6; k++) g.fillRect(Math.round(x - 8 * flip + Math.cos(k / 4) * 3 * flip) - 1, y - 11 + k - 1, 3, 3)
        g.fillStyle = '#ffd04a'
        for (let k = -6; k <= 6; k++) g.fillRect(Math.round(x - 8 * flip + Math.cos(k / 4) * 3 * flip), y - 11 + k, 1, 1)
        g.fillStyle = '#fff6d0'
        g.fillRect(Math.round(x - 8 * flip), y - 17, 1, 13)
      }
      // 포세이돈의 삼지창: 창이 없으면 등에 삼지창
      if (r.trident && !r.gungnir) {
        line(x + 7 * flip, y - 3, x - 5 * flip, y - 21, '#5ab8d8')
        px(x - 5 * flip - 2, y - 24, 1, 3, '#bff4ff')
        px(x - 5 * flip, y - 25, 1, 4, '#bff4ff')
        px(x - 5 * flip + 2, y - 24, 1, 3, '#bff4ff')
      }
      // 펜리르의 송곳니: 붉은 목도리가 뒤로 나부낀다
      if (r.fenrir) {
        const wv = Math.round(Math.sin(this.time * 9) * 1.5)
        const bx = dir === 3 ? -1 : dir === 2 ? 1 : 0
        px(x - 4 + bx * 4, y - 9, 8, 3, O)
        px(x - 3 + bx * 4, y - 8, 6, 1, '#d83040')
        if (bx) {
          px(x + bx * 9 - 2, y - 9 + wv, 5, 3, O)
          px(x + bx * 9 - 1, y - 8 + wv, 3, 1, '#d83040')
        }
      }
      return
    }
    // 메긴교르드: 허리의 금빛 띠
    if (r.megingjord && dir !== 1) {
      px(x - 6, y - 6, 12, 1, '#ffd04a')
      px(x - 1, y - 7, 3, 3, '#fff0a0')
    }
    // 아이기스: 칼 반대쪽 팔에 둥근 방패
    if (r.aegis) {
      const sx = x + (dir === 3 ? -7 : dir === 2 ? 7 : dir === 1 ? 6 : -7)
      const sy = y - 7
      g.fillStyle = O
      this.disc(sx + 0.5, sy + 0.5, 4.5, 4.5)
      g.fillStyle = '#d89a3a'
      this.disc(sx + 0.5, sy + 0.5, 3.5, 3.5)
      px(sx - 1, sy - 1, 3, 3, '#fff0b0')
      px(sx, sy, 1, 1, '#8a4a10')
    }
    // 헤르메스의 신발: 발목의 작은 흰 날개
    if (r.hermes) {
      const fl = Math.floor(this.time * 10) % 2
      for (const sd of [-1, 1]) {
        px(x + sd * 5 - (sd < 0 ? 3 : 0), y - 3 - fl, 4, 3, O)
        px(x + sd * 5 - (sd < 0 ? 2 : 0), y - 2 - fl, 2, 1, '#ffffff')
      }
    }
    // 묠니르: 허리춤의 작은 망치와 가끔 튀는 불꽃
    if (r.mjolnir) {
      const mx = x + (dir === 2 ? 5 : -6)
      px(mx - 2, y - 7, 5, 4, O)
      px(mx - 1, y - 6, 3, 2, '#a8b4c8')
      px(mx, y - 3, 1, 3, '#8a5a2a')
      if (Math.floor(this.time * 7 + x) % 9 === 0) px(mx + 2, y - 10, 1, 2, '#bff0ff')
    }
    // 이둔의 황금 사과: 어깨 옆에 둥실
    if (r.idun) {
      const ay = y - 20 + Math.round(Math.sin(this.time * 3) * 1.5)
      const ax = x + 10
      g.fillStyle = O
      this.disc(ax + 0.5, ay + 0.5, 3, 3)
      g.fillStyle = '#ffc830'
      this.disc(ax + 0.5, ay + 0.5, 2, 2)
      px(ax, ay - 3, 1, 2, '#3a8a2a')
    }
    // 아르테미스의 달빛: 머리 위 작은 초승달
    if (r.artemis) {
      const my = y - 30 + Math.round(Math.sin(this.time * 2) * 1)
      g.fillStyle = O
      this.disc(x - 7.5, my + 0.5, 3.5, 3.5)
      g.fillStyle = '#e8f0ff'
      this.disc(x - 7.5, my + 0.5, 2.5, 2.5)
      g.fillStyle = O
      this.disc(x - 6, my - 0.5, 2, 2)
    }
    // 드라우프니르: 머리 위를 도는 금빛 고리
    if (r.draupnir) {
      const a = this.time * 2.4
      for (let k = 0; k < 8; k++) {
        const b = a + (k / 8) * Math.PI * 2
        px(x + Math.cos(b) * 6 - 0.5, y - 23 + Math.sin(b) * 2, 2, 1, Math.sin(b) > 0 ? '#ffd04a' : '#a87010')
      }
    }
    // 메두사의 머리: 투구 위로 초록 뱀 머리카락이 꿈틀댄다
    if (r.medusa) {
      for (let k = -1; k <= 1; k++) {
        const wv = Math.round(Math.sin(this.time * 6 + k * 2) * 1)
        px(x + k * 3 - 1, y - 21 + wv, 3, 4, O)
        px(x + k * 3, y - 20 + wv, 1, 2, '#6ad86a')
      }
    }
    // 로키의 가면: 투구 양옆에 금빛 뿔
    if (r.loki) {
      for (const sd of [-1, 1]) {
        px(x + sd * 7 - 1, y - 23, 3, 4, O)
        px(x + sd * 8 - 1, y - 26, 3, 4, O)
        px(x + sd * 7, y - 22, 1, 2, '#e0c060')
        px(x + sd * 8, y - 25, 1, 2, '#f0e0a0')
      }
    }
    // 헤파이스토스의 모루: 손에 쥔 붉게 달아오른 대장장이 망치 (칼 반대쪽)
    if (r.hephaestus && !r.aegis) {
      const hx = x + (dir === 3 ? -8 : dir === 2 ? 8 : dir === 1 ? 7 : -8)
      px(hx - 1, y - 10, 3, 8, O)
      px(hx, y - 9, 1, 6, '#8a5a2a')
      px(hx - 3, y - 13, 7, 4, O)
      px(hx - 2, y - 12, 5, 2, Math.floor(this.time * 6) % 2 ? '#ff8a3a' : '#ffb050')
    }
    // 하데스의 투구: 어깨 둘레를 맴도는 작은 푸른 넋
    if (r.hades) {
      for (let k = 0; k < 2; k++) {
        const a = this.time * 2.2 + k * Math.PI
        const wx = x + Math.cos(a) * 11
        const wy = y - 14 + Math.sin(a) * 4 + Math.sin(this.time * 7 + k) * 1.5
        g.fillStyle = O
        this.disc(wx + 0.5, wy + 0.5, 2.5, 2.5)
        g.fillStyle = '#90e0ff'
        this.disc(wx + 0.5, wy + 0.5, 1.5, 1.5)
        px(wx - Math.cos(a) * 3, wy + 1, 1, 1, '#5ab8ff')
      }
    }
  }

  /** 주인공의 작은 칼: 평소엔 손에 세워 들고, 휘두를 때는 반원을 그린다 */
  private drawSword(x: number, y: number, dir: number, sw: number) {
    const g = this.g
    const side = dir === 2 || dir === 1 ? -1 : 1
    let hx = x + side * 6
    let hy = y - 6
    let a: number
    let len = 9 + this.swTier
    if (sw >= 0) {
      // 빠르게 시작해 끝에서 멈칫하는 휘두르기
      const e = 1 - (1 - sw) * (1 - sw)
      const sgn = Math.cos(this.swingA) < 0 ? -1 : 1
      a = this.swingA - sgn * 1.4 + sgn * 2.8 * e
      hx = x + Math.cos(this.swingA) * 4
      hy = y - 7 + Math.sin(this.swingA) * 2
      len = 11 + this.swTier
    } else {
      a = -Math.PI / 2 + side * 0.5
    }
    const wk = this.weapon?.kind ?? 'sword'
    if (wk === 'spear') len += 5
    if (wk === 'axe' || wk === 'hammer') len -= 1
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const bx = hx + ca * 2
    const by = hy + sa * 2
    const tx = hx + ca * (2 + len)
    const ty = hy + sa * (2 + len)
    const st0 = this.swTier
    const metal = st0 === 2 ? '#ffe46a' : st0 === 1 ? '#7ad4ff' : '#d8e4f4'
    const rar = this.weapon && this.weapon.rarity >= 1 ? RARITY_COL[this.weapon.rarity] : null
    if (wk !== 'sword') {
      // 도끼·창·망치: 나무 자루 끝에 쇠붙이
      g.fillStyle = '#12081a'
      this.thick(hx - ca, hy - sa, tx + ca, ty + sa, 3)
      g.fillStyle = '#8a5a2a'
      this.thick(hx, hy, tx, ty, 1)
      if (wk === 'spear') {
        const kx = tx + ca * 3
        const ky = ty + sa * 3
        g.fillStyle = '#12081a'
        this.thick(tx - sa * 2, ty + ca * 2, kx, ky, 3)
        this.thick(tx + sa * 2, ty - ca * 2, kx, ky, 3)
        g.fillStyle = metal
        this.thick(tx - sa, ty + ca, kx, ky, 1)
        this.thick(tx + sa, ty - ca, kx, ky, 1)
        g.fillStyle = '#ffffff'
        g.fillRect(Math.round(kx), Math.round(ky), 1, 1)
      } else {
        // 머리: 도끼는 한쪽으로 넓은 날, 망치는 양쪽으로 뭉툭한 쇳덩이
        const w0 = wk === 'axe' ? 0 : -3
        const w1 = wk === 'axe' ? 5 : 3
        const k0x = tx - ca * 3
        const k0y = ty - sa * 3
        g.fillStyle = '#12081a'
        for (let k = -1; k <= 3; k++) this.thick(k0x + ca * k - sa * (w0 - 1), k0y + sa * k + ca * (w0 - 1), k0x + ca * k - sa * (w1 + 1), k0y + sa * k + ca * (w1 + 1), 2)
        g.fillStyle = wk === 'hammer' ? '#a8b4c8' : metal
        for (let k = 0; k <= 2; k++) this.thick(k0x + ca * k - sa * w0, k0y + sa * k + ca * w0, k0x + ca * k - sa * w1, k0y + sa * k + ca * w1, 1)
        g.fillStyle = '#ffffff'
        g.fillRect(Math.round(k0x - sa * w1), Math.round(k0y + ca * w1), 1, 1)
      }
      if (rar) {
        g.fillStyle = rar
        g.fillRect(Math.round(hx + ca * 2), Math.round(hy + sa * 2), 1, 1)
        if (this.weapon!.rarity >= 2 && Math.floor(this.time * 5) % 3 === 0) g.fillRect(Math.round(tx) - 1, Math.round(ty), 3, 1)
      }
      return
    }
    g.fillStyle = '#12081a'
    this.thick(hx - ca, hy - sa, tx + ca, ty + sa, 3)
    this.thick(bx - sa * 3, by + ca * 3, bx + sa * 3, by - ca * 3, 3)
    // 칼날: 쇠 → 푸른 칼 → 금빛 칼 (레벨이 오르면 칼이 바뀐다)
    const st = this.swTier
    g.fillStyle = st === 2 ? '#ffe46a' : st === 1 ? '#7ad4ff' : '#d8e4f4'
    this.thick(bx + ca, by + sa, tx, ty, st > 0 ? 2 : 1)
    if (st > 0) {
      g.fillStyle = '#ffffff'
      this.thick(bx + ca * 2, by + sa * 2, tx - ca, ty - sa, 1)
    }
    g.fillStyle = '#ffffff'
    g.fillRect(Math.round(tx), Math.round(ty), 1, 1)
    if (st === 2 && Math.floor(this.time * 6) % 3 === 0) {
      g.fillRect(Math.round(tx) - 1, Math.round(ty), 3, 1)
      g.fillRect(Math.round(tx), Math.round(ty) - 1, 1, 3)
    }
    g.fillStyle = rar ?? (st === 2 ? '#ff7a3a' : '#ffd04a')
    this.thick(bx - sa * 2, by + ca * 2, bx + sa * 2, by - ca * 2, 1)
    g.fillStyle = '#8a5a2a'
    g.fillRect(Math.round(hx), Math.round(hy), 1, 1)
  }

  /** 수호자 기술의 빛깔 */
  private static CAST_COL: Record<string, string> = {
    slam: '#ffffff', charge: '#ffb04a', ice: '#8ad8ff', beam: '#ffe46a', spin: '#c88aff', fire: '#ff7a2a',
    d6: '#8aff9a', d7: '#d8d0ff', d8: '#5ae8e8', d9: '#c89aff', d10: '#b4ff5a',
  }

  private bossBuf: HTMLCanvasElement | null = null
  /** 수호자가 마지막으로 내지른 때와 쪽 */
  private strikeAt = -9
  private strikeDir = { x: 0, y: 1 }

  /** 윗몸을 꺾는 각도 (+는 주인공 쪽): 기를 모을 땐 뒤로 젖히고, 내지르면 앞으로 확 숙인다 */
  private bossBend(f: Foe, p: number) {
    if ((f.cast ?? 0) > 0) {
      if (f.castKind === 'charge') return 0.32 * Math.sin((p * Math.PI) / 2)
      if (f.castKind === 'spin') return Math.sin(this.time * 18) * 0.3 * p
      const shake = p >= 1 ? Math.sin(this.time * 60) * 0.06 : 0
      return -(f.castKind === 'slam' ? 0.56 : 0.42) * Math.sin((p * Math.PI) / 2) + shake
    }
    if (f.recoil) {
      const r = f.recoil / RECOIL
      // 빠르게 숙였다가 천천히 돌아온다
      return (f.castKind === 'slam' ? 0.78 : 0.6) * Math.pow(r, 0.6)
    }
    // 평소: 숨 쉬듯 아주 조금
    return Math.sin(this.time * 2.2 + f.id) * 0.025
  }

  /** 수호자가 내지른 쪽으로 그리는 굵은 초승달 */
  private bossSwipe(x: number, y: number, fw: number, side: number, r: number, col: string) {
    const g = this.g
    const R = fw * 0.62
    const a0 = side > 0 ? -1.2 : Math.PI + 1.2
    const sweep = side > 0 ? 2.4 : -2.4
    const prog = 1 - r
    const n = 26
    for (let k = 0; k <= n; k++) {
      const u = k / n
      if (u > 0.25 + prog * 1.2) break
      const a = a0 + sweep * u
      const th = Math.max(1, Math.round((1 - Math.abs(u - 0.55) * 1.8) * 7 * r))
      const px = Math.round(x + Math.cos(a) * R)
      const py = Math.round(y + Math.sin(a) * R * 0.7)
      g.globalAlpha = Math.min(1, r * 1.6)
      g.fillStyle = '#12081a'
      g.fillRect(px - 1 - (th >> 1), py - 1 - (th >> 1), th + 2, th + 2)
      g.fillStyle = u > 0.4 ? '#ffffff' : col
      g.fillRect(px - (th >> 1), py - (th >> 1), th, th)
    }
    g.globalAlpha = 1
  }

  /** 자세 그림의 몇째 장을 쓸지: 0은 기 모으기, 1은 내지르기, -1은 평소 그림 */
  private bossArt(f: Foe, pe: number) {
    if ((f.cast ?? 0) > 0) return pe >= 0.2 ? 0 : -1
    if (f.recoil || (f.dashT > 0 && f.wind <= 0)) return 1
    return -1
  }

  /** 수호자 그림의 자세: 늘이기·숙이기·움찔하기 */
  private bossPose(f: Foe) {
    const out = { sx: 1, sy: 1, skew: 0, dx: 0, dy: 0, p: 0, pe: 0, glow: '' }
    const cast = f.cast ?? 0
    if (cast > 0 && f.castT) {
      out.p = 1 - cast / f.castT
      // 몸 자세는 준비 시간의 앞쪽 절반 남짓에 다 갖추고, 남은 동안은 그 자세로 떨며 버틴다 (자세가 오래 보이게)
      const p = Math.min(1, out.p / 0.5)
      out.pe = p
      const shake = out.p > 0.5 ? (Math.floor(this.time * 40) % 2 ? 1 : -1) : 0
      if (f.castKind === 'charge') {
        // 돌진 준비: 몸을 낮추고 달려갈 쪽으로 숙인다
        out.sy = 1 - 0.14 * p
        out.sx = 1 + 0.1 * p
        out.skew = -(f.lx ?? 0) * 0.45 * p
        out.dx = Math.round(-(f.lx ?? 0) * 3 * p) + shake
        out.glow = Scene.CAST_COL.charge!
      } else if (f.castKind === 'slam') {
        // 내리찍기 준비: 몸을 높이 치켜든다
        out.sy = 1 + 0.16 * p
        out.sx = 1 - 0.08 * p
        out.dy = -Math.round(4 * p)
        out.dx = shake
      } else {
        // 기술: 떠오르듯 늘어나며 기운을 빨아들인다
        out.sy = 1 + 0.1 * p
        out.sx = 1 - 0.05 * p
        out.dy = -Math.round(3 * p + Math.sin(this.time * 10) * p)
        out.dx = shake
        out.glow = Scene.CAST_COL[f.castKind ?? ''] ?? '#ffffff'
      }
    } else if (f.recoil) {
      // 내지른 순간: 납작하게 눌렸다가 돌아온다
      const r = f.recoil / RECOIL
      out.sy = 1 - 0.16 * r
      out.sx = 1 + 0.18 * r
      out.dx = Math.round((Math.floor(this.time * 50) % 2 ? 2 : -2) * r)
    }
    return out
  }

  /** 수호자 바깥 테 색: 바닥과 반대되는 밝은 색 (지역 번호 % 10) */
  static RIM: Record<number, string> = { 1: '#fff0c0', 2: '#ffffff', 3: '#fff4d8', 4: '#d8c0ff', 5: '#ffd27a', 6: '#c8ff9a', 7: '#e0f4ff', 8: '#bff4ff', 9: '#ffb0b0', 0: '#fff4b0' }

  /** 그림 모양 그대로 한 색으로 칠한 사본 (기술 색 테두리용) */
  private tints = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>()
  private tinted(c: HTMLCanvasElement, col: string) {
    let m = this.tints.get(c)
    if (!m) this.tints.set(c, (m = new Map()))
    let t = m.get(col)
    if (!t) {
      t = document.createElement('canvas')
      t.width = c.width
      t.height = c.height
      const tg = t.getContext('2d')!
      tg.drawImage(c, 0, 0)
      tg.globalCompositeOperation = 'source-atop'
      tg.fillStyle = col
      tg.fillRect(0, 0, t.width, t.height)
      m.set(col, t)
    }
    return t
  }

  /** 수호자 기술 예고 위에 찍는 지역별 작은 무늬 (3~5픽셀) */
  private motif(marks: string, fx: number, fy: number, seed: number) {
    const g = this.g
    const x = Math.round(fx)
    const y = Math.round(fy)
    const px = (c: string, dx: number, dy: number, w = 1, h = 1) => {
      g.fillStyle = c
      g.fillRect(x + dx, y + dy, w, h)
    }
    const flick = (Math.floor(this.time * 10) + seed) % 2
    switch (marks) {
      case 'field': // 흙덩이
        px('#2a1408', -2, -1, 4, 3)
        px('#a8743a', -1, -1, 2, 2)
        break
      case 'snow': // 바위 조각
        px('#1a1420', -2, -2, 4, 4)
        px('#8a8aa0', -1, -2, 2, 2)
        px('#c8c8d8', -1, -2, 1, 1)
        break
      case 'marble': // 청동 불티
        px('#5a3a10', -1, -1, 3, 3)
        px(flick ? '#ffe48a' : '#ffb030', 0, -1, 1, 2)
        break
      case 'underworld': // 보랏빛 넋
        px('#2a0a3a', -1, -3, 3, 4)
        px('#c88aff', 0, -3, 1, 3)
        px('#f0d8ff', 0, -3, 1, 1)
        break
      case 'ember': // 불꽃
        px('#3a0a00', -1, -3, 3, 4)
        px('#ff7a1a', 0, -3 + flick, 1, 3 - flick)
        px('#ffe04a', 0, -1, 1, 1)
        break
      case 'elf': // 빛나는 잎
        px('#0a2a10', -1, -1, 3, 3)
        px('#9aff6a', 0, -1, 1, 2)
        px('#e8ffb0', 0, -1, 1, 1)
        break
      case 'mist': // 눈송이
        px('#1a2a3a', -2, -2, 5, 5)
        px('#d8f0ff', 0, -2, 1, 5)
        px('#d8f0ff', -2, 0, 5, 1)
        break
      case 'coral': // 물방울
        px('#062a3a', -1, -2, 3, 4)
        px('#7ae0ff', 0, -2, 1, 3)
        px('#ffffff', 0, -2, 1, 1)
        break
      case 'abyss': // 붉은 별
        px('#1a0008', -1, -1, 3, 3)
        px(flick ? '#ff3a3a' : '#ffa0a0', 0, -1, 1, 3)
        px('#ff3a3a', -1, 0, 3, 1)
        break
      default: // 아스가르드: 번개 불티
        px('#3a2a00', -1, -2, 3, 4)
        px('#fff4a0', 0, -2, 1, 2)
        px('#ffd44a', -1 + flick, 0, 1, 2)
    }
  }

  /** 기를 모으는 발밑 고리와 빨려 드는 빛 알갱이 */
  private castGlow(x: number, y: number, fw: number, fh: number, col: string, p: number) {
    const g = this.g
    const cy = y - fh * 0.45
    g.globalCompositeOperation = 'lighter'
    const r = fw * (0.6 + 0.25 * p)
    const gl = g.createRadialGradient(x, cy, 2, x, cy, r)
    gl.addColorStop(0, col)
    gl.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalAlpha = 0.25 + 0.4 * p
    g.fillStyle = gl
    g.fillRect(x - r, cy - r, r * 2, r * 2)
    g.globalCompositeOperation = 'source-over'
    // 발밑에 오그라드는 빛 고리 두 겹
    g.strokeStyle = col
    g.lineWidth = 2
    for (const k of [0, 0.5]) {
      const q = (p * 2 + k) % 1
      g.globalAlpha = 0.9 * (1 - q) * Math.min(1, p * 4)
      g.beginPath()
      g.ellipse(x, y + 1, fw * (1 - q * 0.7), fw * 0.32 * (1 - q * 0.7), 0, 0, Math.PI * 2)
      g.stroke()
    }
    // 둘레에서 몸으로 빨려 드는 빛 알갱이
    g.globalAlpha = 1
    for (let k = 0; k < 16; k++) {
      const ph = (this.time * 1.8 + k * 0.0625) % 1
      const a = k * 2.399 + Math.floor(this.time * 1.8 + k * 0.0625) * 1.3
      const d = fw * 1.1 * (1 - ph)
      const px = Math.round(x + Math.cos(a) * d)
      const py = Math.round(cy + Math.sin(a) * d * 0.75)
      g.fillStyle = '#0d0816'
      g.fillRect(px - 1, py - 1, 4, 4)
      g.fillStyle = ph > 0.6 ? '#ffffff' : col
      g.fillRect(px, py, 2, 2)
    }
  }

  /** 주인공 몸 위로 겹친 적을 그릴 자리: 주인공 22칸(세로는 ×1.6으로 잰다) 안이면 바깥으로 비켜 낸 만큼 (산 적과 쓰러지는 몸이 함께 쓴다) */
  private keepOff(fx: number, fy: number, hx: number, hy: number, id: number): [number, number] {
    const ex = fx - hx
    const ey = (fy - hy) * 1.6
    const ed = Math.hypot(ex, ey)
    const keep = 22
    if (ed >= keep) return [0, 0]
    const ux = ed > 0.01 ? ex / ed : id % 2 ? 1 : -1
    const uy = ed > 0.01 ? ey / ed : 0
    return [Math.round(ux * (keep - ed)), Math.round((uy * (keep - ed)) / 1.6)]
  }

  private drawFoe(f: Foe, x: number, y: number, hx: number, hy: number) {
    const g = this.g
    const bob = 0
    if (f.kind === 'boss') {
      const b = lookOf(f.region).boss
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
      // 공격 자세: 기를 모을 때와 내지를 때(돌진하는 동안 포함)는 수호자마다 따로 그린 자세 그림으로 바꾼다
      const pose = this.bossPose(f)
      const art = this.bossArt(f, pose.pe)
      const sheet = art < 0 ? b.sheet : b.sheet.replace(/^([^~]+)/, '$1_pose')
      const fi = art < 0 ? i : art
      // 성나면 붉은 테두리로 깜박인다
      const c = frame(sheet, fi * b.fw, 0, b.fw, b.fh, f.enraged && Math.floor(this.time * 6) % 2 ? 'red' : 'dark')
      // 깨어난 처음 0.8초는 땅 밑에서 밀려 올라온다 (땅선 아래는 잘라 낸다)
      const rise = Math.min(1, (this.time - this.riseAt) / 0.8)
      if (rise < 1) {
        const p = 1 - Math.pow(1 - rise, 3)
        const sink = Math.round((1 - p) * b.fh)
        g.save()
        g.beginPath()
        g.rect(x - b.fw, y - b.fh * 2, b.fw * 2, b.fh * 2 + 4)
        g.clip()
        g.drawImage(c, x - (b.fw >> 1) - 1 + (Math.floor(this.time * 40) % 2), y - b.fh + 3 + sink)
        g.restore()
        return
      }
      // 자세 그림이 몸짓을 맡으면 늘이기·꺾기는 덜어 낸다 (두 번 겹쳐 과해 보이지 않게)
      if (art >= 0) {
        pose.sx = 1 + (pose.sx - 1) * 0.4
        pose.sy = 1 + (pose.sy - 1) * 0.4
        pose.skew *= 0.4
      }
      // 내지른 첫 순간(0.16초): 크게 튀어나왔다 돌아온다, 처음 0.1초는 몸이 하얗게 번쩍인다
      const imp = art === 1 && f.recoil ? this.time - this.strikeAt : 9
      if (imp < 0.16) {
        const q = 1 - imp / 0.16
        pose.sx *= 1 + 0.16 * q
        pose.sy *= 1 - 0.1 * q
      }
      if (pose.glow && a0 >= 1) this.castGlow(x, y, b.fw, b.fh, pose.glow, pose.p)
      // 돌진하는 동안 뒤로 잔상이 셋 남는다
      if (a0 >= 1 && f.dashT > 0 && f.wind <= 0 && (f.vx || f.vy)) {
        const ghost = this.tinted(c, Scene.CAST_COL.charge!)
        for (let k = 3; k >= 1; k--) {
          g.globalAlpha = 0.14 * (4 - k)
          g.drawImage(ghost, Math.round(x - (b.fw >> 1) - 1 - f.vx * 12 * k), Math.round(y + 3 - b.fh - f.vy * 8 * k))
        }
        g.globalAlpha = 1
      }
      // 기 모으기에서 내지르기로 넘어가는 사이: 기 모으던 자세가 기술 색 잔상으로 두 겹 남는다 (가운데 장)
      if (a0 >= 1 && imp < 0.12) {
        const wind = this.tinted(frame(sheet, 0, 0, b.fw, b.fh, 'dark'), Scene.CAST_COL[f.castKind ?? ''] ?? '#ffffff')
        const sx2 = this.strikeDir.x < 0 ? 1 : -1
        for (let k = 2; k >= 1; k--) {
          g.globalAlpha = (k === 1 ? 0.55 : 0.3) * (1 - imp / 0.12)
          g.drawImage(wind, Math.round(x - (b.fw >> 1) - 1 + sx2 * k * 3), Math.round(y + 3 - b.fh - k * 5))
        }
        g.globalAlpha = 1
      }
      // 몸 전체를 따로 그려 두고, 허리를 축으로 윗몸만 젖히거나 내지른다 (공격 동작)
      const BW = b.fw + 10
      const BH = b.fh + 10
      if (!this.bossBuf || this.bossBuf.width < BW || this.bossBuf.height < BH) {
        this.bossBuf = document.createElement('canvas')
        this.bossBuf.width = BW
        this.bossBuf.height = BH
      }
      const bb = this.bossBuf
      const bg = bb.getContext('2d')!
      bg.imageSmoothingEnabled = false
      bg.clearRect(0, 0, bb.width, bb.height)
      bg.save()
      bg.translate((b.fw >> 1) + 5, b.fh + 5)
      // 기를 모으는 동안 기술 색 테두리가 두껍게 빛난다
      if (pose.glow && a0 >= 1) {
        const t = this.tinted(c, pose.glow)
        bg.globalAlpha = 0.5 + 0.5 * pose.p
        const w = pose.p > 0.5 ? 2 : 1
        for (const [ox, oy] of [[-w, 0], [w, 0], [0, -w], [0, w]]) bg.drawImage(t, -(b.fw >> 1) - 1 + ox!, -b.fh + oy!)
        bg.globalAlpha = 1
      } else if (a0 >= 1) {
        // 늘 두르는 밝은 바깥 테: 어두운 수호자도 바닥에서 떠 보이게
        const t = this.tinted(c, Scene.RIM[f.region % 10] ?? '#fff0d8')
        bg.globalAlpha = 0.7
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) bg.drawImage(t, -(b.fw >> 1) - 1 + ox!, -b.fh + oy!)
        bg.globalAlpha = 1
      }
      bg.drawImage(c, -(b.fw >> 1) - 1, -b.fh)
      if (imp < 0.1 && a0 >= 1) {
        bg.globalAlpha = 0.9 * (1 - imp / 0.1)
        bg.drawImage(this.tinted(c, '#ffffff'), -(b.fw >> 1) - 1, -b.fh)
        bg.globalAlpha = 1
      }
      if (variant === 'flash') {
        bg.globalAlpha = 0.28
        bg.drawImage(frame(sheet, fi * b.fw, 0, b.fw, b.fh, 'flash'), -(b.fw >> 1), -b.fh + 1)
        bg.globalAlpha = 1
      }
      // 기를 다 모아 갈수록 기술 색으로 몸이 물든다
      if (pose.glow && pose.p > 0.45 && a0 >= 1) {
        bg.globalAlpha = (pose.p - 0.45) * 0.8 * (Math.floor(this.time * 20) % 2 ? 1 : 0.55)
        bg.drawImage(this.tinted(c, pose.glow), -(b.fw >> 1) - 1, -b.fh)
        bg.globalCompositeOperation = 'source-over'
        bg.globalAlpha = 1
      }
      bg.restore()
      const side = (f.lx ?? 0) < 0 ? -1 : 1
      const bend = art >= 0 ? 0 : this.bossBend(f, pose.pe) * side
      const waist = Math.round(b.fh * 0.5)
      g.save()
      g.translate(x + pose.dx, y + 3 + pose.dy)
      g.transform(pose.sx, 0, pose.skew, pose.sy, 0, 0)
      // 아랫몸
      g.drawImage(bb, 0, BH - waist - 5, BW, waist + 5, -(b.fw >> 1) - 5, -waist, BW, waist + 5)
      // 윗몸: 허리에서 꺾인다
      // 기를 모으는 동안 윗몸을 치켜들고, 내지를 때는 앞으로 낮게 숙인다
      const lift = (f.cast ?? 0) > 0 && f.castKind !== 'charge' && f.castKind !== 'spin' ? Math.round(6 * Math.sin((pose.pe * Math.PI) / 2)) : f.recoil ? -Math.round(4 * (f.recoil / RECOIL)) : 0
      g.translate(0, -waist + 2 - (art >= 0 ? 0 : lift))
      g.rotate(bend)
      g.drawImage(bb, 0, 0, BW, BH - waist - 3, -(b.fw >> 1) - 5, -(BH - waist - 3), BW, BH - waist - 3)
      g.restore()
      g.globalAlpha = a0
      // 내지르는 순간: 앞쪽으로 큰 초승달 궤적
      // 자세 그림으로 내지를 때: 발밑에서 땅 울림 고리가 퍼져 나간다
      if (art === 1 && f.recoil && a0 >= 1) {
        const r = f.recoil / RECOIL
        const R = b.fw * (0.4 + (1 - r) * 0.5)
        g.globalAlpha = Math.min(1, r * 1.5)
        g.strokeStyle = '#12081a'
        g.lineWidth = 4
        g.beginPath()
        g.ellipse(x, y + 2, R, R * 0.36, 0, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = Scene.CAST_COL[f.castKind ?? ''] ?? '#ffffff'
        g.lineWidth = 2
        g.stroke()
        g.globalAlpha = 1
        g.lineWidth = 1
      }
      // 내지른 순간: 발밑에서 바깥으로 튀는 굵은 빛살
      if (imp < 0.22 && a0 >= 1) {
        const q = imp / 0.22
        const col = Scene.CAST_COL[f.castKind ?? ''] ?? '#ffffff'
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + 0.13
          const r0 = b.fw * (0.32 + q * 0.42)
          const r1 = r0 + 10 * (1 - q) + 3
          const x0 = x + Math.cos(a) * r0
          const y0 = y + 2 + Math.sin(a) * r0 * 0.45
          const x1 = x + Math.cos(a) * r1
          const y1 = y + 2 + Math.sin(a) * r1 * 0.45
          g.fillStyle = '#12081a'
          this.thick(x0, y0, x1, y1, 4)
          g.fillStyle = k % 2 ? col : '#ffffff'
          this.thick(x0, y0, x1, y1, 2)
        }
      }
      if (art < 0 && f.recoil && a0 >= 1 && f.castKind !== 'charge') this.bossSwipe(x, y + 3 - waist, b.fw, side, f.recoil / RECOIL, Scene.CAST_COL[f.castKind ?? ''] ?? '#ffffff')
      return
    }
    const w = this.walkerFor(f.kind, f.id, f.region)
    // 주인공 몸 위로 겹친 적은 그림만 바깥으로 비켜 그린다 (닿은 피해는 그대로): 무리 속에서도 주인공이 보이게
    if (f.kind !== 'elite') {
      const [ox, oy] = this.keepOff(f.x, f.y, hx, hy, f.id)
      x += ox
      y += oy
    }
    const dir = dirOf(hx - f.x, hy - f.y)
    const step = Math.floor(f.phase) % 4
    const elite = f.kind === 'elite'
    const winding = f.wind > 0
    const stone = f.stone > 0
    const c = frame(w.sheet, dir * 16, stone ? 0 : step * 16, 16, 16, stone ? 'stone' : elite ? 'gold' : winding ? 'red' : 'dark')
    const jit = winding ? (Math.floor(this.time * 30) % 2) * 2 - 1 : 0
    // 정예는 두 배 크기로
    const k = elite ? 2 : 1
    // 맞으면 잠깐 납작하게 눌렸다 펴진다
    const sq = f.flash > 0 ? 1 + (f.flash / 0.14) * 0.3 : 1
    const sw = Math.round(18 * k * sq)
    const sh = Math.round((18 * k) / sq)
    // 맞은 순간 주인공 반대쪽으로 그림만 몇 픽셀 튕겨 나간다 (실제 위치는 그대로라 균형은 안 바뀐다)
    if (f.flash > 0 && !elite) {
      const dx = f.x - hx
      const dy = f.y - hy
      const dl = Math.hypot(dx, dy) || 1
      const kb = Math.round((f.flash / 0.14) * 5)
      x += Math.round((dx / dl) * kb)
      y += Math.round((dy / dl) * kb * 0.6)
    }
    // 어두운 지역에서는 적에게 엷은 밝은 테를 둘러 바닥에 묻히지 않게
    if (!stone && this.look.dark >= 0.3) {
      const t = this.tinted(c, elite ? '#ffe9a0' : '#c8b8e8')
      g.globalAlpha = 0.55
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.drawImage(t, x - (sw >> 1) + jit + ox!, y + 1 - sh + bob + oy!, sw, sh)
      g.globalAlpha = 1
    }
    // 돌진하는 적: 뒤로 바람 줄이 남는다
    if (f.kind === 'runner' && f.dashT > 0 && (f.vx || f.vy)) {
      g.fillStyle = '#fff4d8'
      for (let k = 1; k <= 3; k++) {
        g.globalAlpha = 0.6 - k * 0.15
        const lx = Math.round(x - f.vx * 6 * k)
        const ly = Math.round(y - 7 - f.vy * 4 * k + (k - 2) * 3)
        g.fillRect(lx - 3, ly, 6, 1)
      }
      g.globalAlpha = 1
    }
    g.drawImage(c, x - (sw >> 1) + jit, y + 1 - sh + bob, sw, sh)
    // 무리 속에서 한 마리씩 갈라 보이도록 둘에 하나는 조금 어둡게
    if (!elite && !stone && !winding && f.flash <= 0 && f.id % 2 === 1) {
      g.globalAlpha = 0.26
      g.drawImage(this.tinted(c, '#0a0612'), x - (sw >> 1), y + 1 - sh + bob, sw, sh)
      g.globalAlpha = 1
    }
    // 들판 적의 공격 예고: 돌진 직전엔 머리 위 느낌표와 달려올 길, 쏘기 직전엔 입 앞에 붉은 구슬이 부푼다
    if (f.kind === 'runner' && winding) {
      const dx = hx - f.x
      const dy = hy - f.y
      const dl = Math.hypot(dx, dy) || 1
      const ux = dx / dl
      const uy = dy / dl
      const p = 1 - f.wind / 0.45
      g.globalAlpha = 0.3 + 0.35 * p
      g.fillStyle = '#ff3a2a'
      for (let t = 6; t < 6 + 46 * Math.min(1, p * 1.6); t += 3) this.disc(x + ux * t, y + uy * t * 0.7, 2.5, 1.2)
      g.globalAlpha = 1
      this.bang(x, y - sh - 5 + bob)
    }
    if (f.kind === 'shooter' && f.cd < 0.55 && Math.hypot(hx - f.x, hy - f.y) < 150) {
      const p = 1 - f.cd / 0.55
      const dx = hx - f.x
      const dy = hy - f.y
      const dl = Math.hypot(dx, dy) || 1
      const ox = Math.round(x + (dx / dl) * 7)
      const oy = Math.round(y - 7 + (dy / dl) * 4)
      const r = 1 + Math.round(p * 2.5)
      g.fillStyle = '#12081a'
      g.fillRect(ox - r - 1, oy - r - 1, 2 * r + 3, 2 * r + 3)
      g.fillStyle = Math.floor(this.time * 16) % 2 ? '#ff5a3a' : '#ffb08a'
      g.fillRect(ox - r, oy - r, 2 * r + 1, 2 * r + 1)
      g.fillStyle = '#ffffff'
      g.fillRect(ox, oy, 1, 1)
    }
    if (f.flash > 0) {
      // 맞은 순간: 몸 전체가 하얗게 번쩍이고, 맞은 자리에 작은 별 모양 불꽃이 튄다
      g.globalAlpha = f.flash > 0.07 ? 0.95 : 0.6
      g.drawImage(frame(w.sheet, dir * 16, step * 16, 16, 16, 'flash'), x - (sw >> 1) + k, y - sh + k + bob, sw - 2 * k, sh - 2 * k)
      g.globalAlpha = 1
      if (f.flash > 0.06) {
        const hx2 = x + (hx < f.x ? -4 : 4)
        const hy2 = y - (sh >> 1) + bob
        const r = f.flash > 0.1 ? 4 : 3
        g.fillStyle = '#12081a'
        g.fillRect(hx2 - r - 1, hy2 - 1, 2 * r + 3, 3)
        g.fillRect(hx2 - 1, hy2 - r - 1, 3, 2 * r + 3)
        g.fillStyle = '#fff6c8'
        g.fillRect(hx2 - r, hy2, 2 * r + 1, 1)
        g.fillRect(hx2, hy2 - r, 1, 2 * r + 1)
        g.fillStyle = '#ffffff'
        g.fillRect(hx2 - 1, hy2 - 1, 3, 3)
      }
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
      // 유물을 지닌 정예: 체력 띠 위에 빛나는 상자가 떠 있다
      if (f.relic) {
        const by = y - 56 + Math.round(Math.sin(this.time * 4) * 1.5)
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = 0.35 + 0.2 * Math.sin(this.time * 6)
        g.fillStyle = '#ffd84a'
        g.beginPath()
        g.ellipse(x + 0.5, by + 8, 11, 9, 0, 0, Math.PI * 2)
        g.fill()
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
        g.drawImage(img('chest'), 0, 0, 16, 16, x - 8, by, 16, 16)
      }
    }
  }

  /** 머리 위 노란 느낌표 (검은 테두리) */
  private bang(x: number, y: number) {
    const g = this.g
    const bx = Math.round(x)
    const by = Math.round(y) - (Math.floor(this.time * 12) % 2)
    g.fillStyle = '#12081a'
    g.fillRect(bx - 2, by - 7, 5, 7)
    g.fillRect(bx - 2, by + 1, 5, 4)
    g.fillStyle = '#ffd84a'
    g.fillRect(bx - 1, by - 6, 3, 5)
    g.fillRect(bx - 1, by + 2, 3, 2)
  }

  /** 수호자가 쏜 탄: 수호자마다 생김새가 다르다 (돌·넋·불씨·별·독). 검은 테와 밝은 둘레빛은 같게 두어 '맞으면 아프다'가 읽히게 */
  private drawBossShot(kind: BulletKind, x: number, y: number, vx: number, vy: number, blink: number) {
    const g = this.g
    const col = SHOT_COL[kind] ?? '#ff3a9a'
    const sp = Math.hypot(vx, vy) || 1
    const tx = -vx / sp
    const ty = -vy / sp
    // 꼬리
    for (let k = 1; k <= 4; k++) {
      g.globalAlpha = 0.6 - k * 0.13
      g.fillStyle = col
      const s2 = 6 - k
      g.fillRect(Math.round(x + tx * k * 4) - (s2 >> 1), Math.round(y + ty * k * 4) - (s2 >> 1), s2, s2)
    }
    // 둘레빛
    g.globalAlpha = 0.3 + blink * 0.14
    g.fillStyle = col
    g.fillRect(x - 6, y - 6, 13, 13)
    g.fillRect(x - 4, y - 8, 9, 17)
    g.fillRect(x - 8, y - 4, 17, 9)
    g.globalAlpha = 1
    const O = '#0a0610'
    const P = (pts: number[][], c: string) => {
      g.fillStyle = c
      for (const [a, b2, w, h] of pts) g.fillRect(x + a!, y + b2!, w!, h!)
    }
    const spin = Math.floor(this.time * 8) % 2
    if (kind === 'rock') {
      // 돌덩이: 모난 바위, 아래는 어둡게
      P([[-4, -3, 9, 7], [-3, -4, 6, 9], [-5, -2, 11, 4]], O)
      P([[-3, -2, 7, 5], [-2, -3, 4, 7], [-4, -1, 9, 2]], '#a8968a')
      P([[-3, 1, 7, 1], [-2, 2, 5, 1]], '#6a5a52')
      P([[-2, -2, 2, 1], [-1, -3, 2, 1]], '#e8dcd0')
      P([[1, 0, 1, 1]], col)
    } else if (kind === 'soul') {
      // 넋: 작은 해골 불꽃, 꼬리가 하늘거린다
      P([[-4, -4, 9, 8], [-3, -5, 7, 10], [-2, 4, 5, 2]], O)
      P([[-3, -4, 7, 7], [-2, -5, 5, 9], [-1, 4, 3, 1]], '#d8f8ff')
      P([[-2, -2, 2, 2], [1, -2, 2, 2]], '#1a3a5a')
      P([[-1, 2, 1, 1], [1, 2, 1, 1]], '#7ab8d8')
    } else if (kind === 'ember') {
      // 불씨: 위로 너울대는 불꽃, 속은 노랗게
      P([[-4, -3, 9, 8], [-3, -5 - spin, 7, 10 + spin], [-1, -6 - spin, 3, 2]], O)
      P([[-3, -2, 7, 6], [-2, -4 - spin, 5, 8 + spin], [0, -5 - spin, 1, 1]], '#ff6a1a')
      P([[-2, -1, 5, 4], [-1, -3, 3, 5]], '#ffc83a')
      P([[-1, 0, 2, 2]], '#ffffff')
    } else if (kind === 'star') {
      // 별빛: 네 갈래 별이 반짝이며 돈다
      if (spin) {
        P([[-1, -6, 3, 13], [-6, -1, 13, 3], [-3, -3, 7, 7]], O)
        P([[0, -5, 1, 11], [-5, 0, 11, 1], [-2, -2, 5, 5]], '#ffe85a')
      } else {
        P([[-5, -5, 3, 3], [3, -5, 3, 3], [-5, 3, 3, 3], [3, 3, 3, 3], [-3, -3, 7, 7], [-1, -5, 3, 11], [-5, -1, 11, 3]], O)
        P([[-4, -4, 2, 2], [3, -4, 2, 2], [-4, 3, 2, 2], [3, 3, 2, 2], [-2, -2, 5, 5], [0, -4, 1, 9], [-4, 0, 9, 1]], '#ffe85a')
      }
      P([[-1, -1, 3, 3]], '#ffffff')
    } else {
      // 독: 초록 물방울
      P([[-1, -6, 3, 3], [-3, -4, 7, 4], [-4, -2, 9, 7], [-3, 4, 7, 2]], O)
      P([[0, -5, 1, 2], [-2, -3, 5, 3], [-3, -1, 7, 5], [-2, 4, 5, 1]], '#7ae83a')
      P([[-1, 1, 4, 2]], '#3a8a1a')
      P([[-2, -1, 2, 2]], '#e8ffc8')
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
    } else if (s.kind === 'soul') {
      // 하데스: 꼬리를 끄는 푸른 넋 (흔들리며 날아간다)
      const wob = Math.sin(this.time * 18 + s.x * 0.1) * 1.5
      g.globalCompositeOperation = 'lighter'
      for (let i = 1; i <= 4; i++) {
        g.globalAlpha = 0.4 - i * 0.08
        g.fillStyle = '#5ab8ff'
        this.disc(x - ca * i * 4 - sa * wob * (i / 4), y - sa * i * 4 + ca * wob * (i / 4), 4 - i * 0.6, 4 - i * 0.6)
      }
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      g.fillStyle = '#0a1830'
      this.disc(x, y, 4, 4)
      g.fillStyle = '#90e0ff'
      this.disc(x, y, 3, 3)
      g.fillStyle = '#ffffff'
      g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2)
      g.fillStyle = '#0a1830'
      g.fillRect(Math.round(x - sa * 1.5) - 1, Math.round(y - 1), 1, 1)
      g.fillRect(Math.round(x + sa * 1.5) + 1, Math.round(y - 1), 1, 1)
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

  /** 헤파이스토스의 쇳물 웅덩이: 땅에 붉게 끓는 타원, 거품이 오른다 */
  private drawPools(run: Run, X: (v: number) => number, Y: (v: number) => number) {
    const g = this.g
    for (const p of run.pools) {
      const x = X(p.x)
      const y = Y(p.y)
      const k = Math.min(1, (p.total - p.t) * 8) * Math.min(1, p.t * 2)
      const r = p.r * (0.6 + 0.4 * k)
      g.fillStyle = '#1a0a08'
      this.disc(x, y, r + 1, (r + 1) * 0.5)
      g.fillStyle = '#a02a10'
      this.disc(x, y, r, r * 0.5)
      g.fillStyle = '#ff7a20'
      this.disc(x, y - 0.5, r * 0.78, r * 0.36)
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = 0.5 + 0.2 * Math.sin(this.time * 9 + p.x)
      g.fillStyle = '#ffd060'
      this.disc(x - r * 0.15, y - 1, r * 0.45, r * 0.18)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
      if (Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2
        const d = Math.random() * r * 0.8
        this.parts.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.5, z: 1, vx: 0, vy: 0, vz: 18 + Math.random() * 20, life: 0.4, max: 0.4, color: Math.random() < 0.5 ? '#ffd060' : '#ff8a3a', size: 1, stick: false })
      }
    }
  }

  /** 로키의 허수아비: 짚 몸통에 초록 가면, 흔들리다 터지기 직전엔 깜빡인다 */
  private drawDecoy(d: NonNullable<Run['decoy']>, x: number, y: number) {
    const g = this.g
    const wob = Math.round(Math.sin(this.time * 12) * (d.t < 0.6 ? 2 : 1))
    const blink = d.t < 0.6 && Math.floor(this.time * 16) % 2 === 0
    // 끌어당기는 고리
    g.globalAlpha = 0.5 * Math.min(1, d.t)
    g.strokeStyle = '#7be36a'
    g.beginPath()
    const rr = 10 + ((this.time * 30) % 20)
    g.ellipse(x + 0.5, y + 0.5, rr, rr * 0.45, 0, 0, Math.PI * 2)
    g.stroke()
    g.globalAlpha = 1
    g.fillStyle = 'rgba(8,6,16,0.5)'
    this.disc(x, y, 6, 2.5)
    // 막대
    g.fillStyle = '#12081a'
    g.fillRect(x - 2, y - 14, 4, 15)
    g.fillStyle = '#7a4a24'
    g.fillRect(x - 1, y - 13, 2, 13)
    // 짚 몸통과 팔
    g.fillStyle = '#12081a'
    g.fillRect(x - 9 + wob, y - 17, 18, 5)
    g.fillRect(x - 5 + wob, y - 20, 10, 10)
    g.fillStyle = blink ? '#ffffff' : '#d8b050'
    g.fillRect(x - 8 + wob, y - 16, 16, 3)
    g.fillStyle = blink ? '#ffffff' : '#b08a30'
    g.fillRect(x - 4 + wob, y - 19, 8, 8)
    // 가면
    g.fillStyle = '#12081a'
    g.fillRect(x - 5 + wob, y - 28, 10, 9)
    g.fillRect(x - 6 + wob, y - 30, 2, 3)
    g.fillRect(x + 4 + wob, y - 30, 2, 3)
    g.fillStyle = blink ? '#ffffff' : '#5ac04a'
    g.fillRect(x - 4 + wob, y - 27, 8, 7)
    g.fillStyle = '#c0a050'
    g.fillRect(x - 5 + wob, y - 29, 1, 2)
    g.fillRect(x + 4 + wob, y - 29, 1, 2)
    g.fillStyle = '#12081a'
    g.fillRect(x - 3 + wob, y - 25, 2, 2)
    g.fillRect(x + 1 + wob, y - 25, 2, 2)
    g.fillRect(x - 2 + wob, y - 22, 4, 1)
  }

  /** 후긴과 무닌: 둘레를 나는 까마귀 (날갯짓 두 장) */
  private drawRavens(run: Run, X: (v: number) => number, Y: (v: number) => number) {
    const rv = run.ravens()
    if (!rv.length) return
    const g = this.g
    for (let i = 0; i < rv.length; i++) {
      const [rx, ry] = rv[i]!
      const x = X(rx)
      const y = Y(ry)
      const dir = Math.sin(-run.t * 1.7 + (i * Math.PI * 2) / rv.length) > 0 ? 1 : -1
      const up = Math.floor(this.time * 10 + i * 2) % 2 === 0
      g.fillStyle = 'rgba(8,6,16,0.35)'
      this.disc(x, Y(ry + 18), 3, 1.2)
      // 어두운 땅에서도 보이게 연보랏빛 테 → 검은 몸 → 날개 결 순서로 겹쳐 그린다
      const ty = up ? y - 5 : y + 1
      const tx = up ? 5 : 6
      const wing = (wd: number) => {
        this.thick(x, y - 1, x - tx, ty, wd)
        this.thick(x, y - 1, x + tx, ty, wd)
      }
      g.fillStyle = '#d8ccff'
      wing(4)
      this.disc(x + 0.5, y + 0.5, 4, 3)
      this.disc(x + dir * 3 + 0.5, y - 1.5, 3, 3)
      g.fillStyle = '#0a0812'
      wing(2)
      this.disc(x + 0.5, y + 0.5, 3, 2)
      this.disc(x + dir * 3 + 0.5, y - 1.5, 2, 2)
      g.fillStyle = up ? '#6a6aa0' : '#44446e'
      wing(1)
      g.fillStyle = '#3a3a5e'
      g.fillRect(x - 1, y, 3, 1)
      g.fillStyle = '#ffe060'
      g.fillRect(x + dir * 3 + (dir > 0 ? 1 : -1), y - 2, 1, 1)
      g.fillStyle = '#e0b040'
      g.fillRect(x + dir * 5 - (dir > 0 ? 0 : 1), y - 1, 2, 1)
    }
  }

  /** 까마귀 깃털 한 장이 팔랑이며 떨어진다 */
  private feather(x: number, y: number) {
    this.parts.push({ x, y, z: 12, vx: (Math.random() - 0.5) * 20, vy: 0, vz: 10, life: 0.6, max: 0.6, color: '#2a2a44', size: 1, stick: false })
  }

  /** 브리싱가멘의 불꽃 구슬 */
  private drawOrbs(run: Run, X: (v: number) => number, Y: (v: number) => number) {
    const orbs = run.orbs()
    if (!orbs.length) return
    const g = this.g
    for (let i = 0; i < orbs.length; i++) {
      const [ox, oy] = orbs[i]!
      const x = X(ox)
      const y = Y(oy) - 6
      g.globalCompositeOperation = 'lighter'
      const gl = g.createRadialGradient(x, y, 1, x, y, 12)
      gl.addColorStop(0, 'rgba(255,170,60,0.7)')
      gl.addColorStop(1, 'rgba(255,90,20,0)')
      g.fillStyle = gl
      g.fillRect(x - 12, y - 12, 24, 24)
      g.globalCompositeOperation = 'source-over'
      const f = Math.floor(this.time * 14 + i * 3) % 12
      g.drawImage(img('fx_particle_fire'), f * 8, 0, 8, 12, x - 6, y - 12, 12, 18)
      g.fillStyle = '#fff4c0'
      g.fillRect(x - 1, y - 2, 3, 3)
      if (Math.random() < 0.3) this.parts.push({ x: ox, y: oy, z: 6, vx: (Math.random() - 0.5) * 10, vy: 0, vz: 20, life: 0.35, max: 0.35, color: '#ff9a30', size: 1, stick: false })
    }
  }

  /** 베인 자국: 맞은 적 위에 굵은 흰 빗금이 잠깐 남는다 */
  private drawCuts(dt: number, X: (v: number) => number, Y: (v: number) => number) {
    const g = this.g
    for (const c of this.cuts) {
      c.t -= dt
      const p = 1 - Math.max(0, c.t) / 0.18
      const len = (c.crit ? 11 : 8) * (0.6 + p * 0.4)
      const dx = Math.cos(c.a) * len
      const dy = Math.sin(c.a) * len
      const x = X(c.x)
      const y = Y(c.y)
      g.globalAlpha = 1 - p * 0.8
      g.fillStyle = '#12081a'
      this.thick(x - dx, y - dy, x + dx, y + dy, 4)
      g.fillStyle = c.crit ? '#ffe9a0' : '#ffffff'
      this.thick(x - dx, y - dy, x + dx, y + dy, 2)
    }
    g.globalAlpha = 1
    this.cuts = this.cuts.filter((c) => c.t > 0)
  }

  /** 쓰러지는 적: 반투명 없이 모양만 바뀐다. 몸(흰 번쩍임 → 납작하게 누운 제 그림 → 조각)을 먼저, 쓰러진 자리 별을 그 위에 */
  private drawDeaths(dt: number, X: (v: number) => number, Y: (v: number) => number) {
    const g = this.g
    g.globalAlpha = 1
    const BODY_T = 0.24
    // 맞은 적의 진한 번쩍임(flash > 0.07)과 같은 길이만큼 서서 하얗고, 그 뒤 눕는다
    const WHITE_T = 0.07
    for (const b of this.bodies) {
      b.t += dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.vz -= 420 * dt
      b.z = Math.max(0, b.z + b.vz * dt)
      const lying = b.t >= WHITE_T
      g.save()
      // 가운데: 서 있는 동안은 산 적이 그려지는 상자(18칸)의 가운데, 누우면 12칸 높이의 몸이 같은 발 높이에 놓이는 자리
      g.translate(X(b.x), Y(b.y) - Math.round(b.z) + 1 - (lying ? 6 : 9) * b.k)
      // 정확히 90°: 정수 행렬로 줘서 칸이 섞이지 않게 (rotate(π/2)는 cos가 0으로 떨어지지 않는다)
      if (lying) g.transform(0, b.spin, -b.spin, 0, 0, 0)
      if (b.k !== 1) g.scale(b.k, b.k)
      if (lying) g.drawImage(b.lie, -6, -9)
      else {
        g.drawImage(b.c, -9, -9)
        g.drawImage(b.fl, -8, -8)
      }
      g.restore()
      if (b.t >= BODY_T) {
        for (let i = 0; i < 5; i++) this.spark(b.x, b.y - 6 - b.z, '#ffffff', 60)
        for (let i = 0; i < 4; i++) this.chunk(b.x, b.y - 4 - b.z, i % 2 ? b.col : '#2a1a22', 60, 2)
      }
    }
    this.bodies = this.bodies.filter((b) => b.t < BODY_T)
    // 쓰러진 자리 별: 흰 심 → 큰 십자 → 팔 끝만 남고 끊긴다. 살아 있는 별이 넷을 넘으면 팔을 줄인다 (무리 처치 때 흰 더미가 되지 않게)
    const R = this.pops.length > 4 ? 7 : 10
    for (const p of this.pops) {
      p.t -= dt
      const a = p.max - Math.max(0, p.t)
      const m = p.big ? 1.5 : 1
      const r = Math.round(R * m)
      const x = X(p.x)
      const y = Y(p.y)
      if (a < 0.15 * p.max) {
        this.popArms(x, y, 0, Math.round(6 * m))
        g.fillStyle = '#12081a'
        g.fillRect(x - 4, y - 4, 9, 9)
        g.fillStyle = '#ffffff'
        g.fillRect(x - 3, y - 3, 7, 7)
      } else if (a < 0.55 * p.max) {
        this.popArms(x, y, 0, r)
        this.popDots(x, y, Math.round(r * 0.55), 2)
      } else {
        this.popArms(x, y, r - 4, r)
        this.popDots(x, y, r - 3, 1)
      }
    }
    this.pops = this.pops.filter((p) => p.t > 0)
  }
  /** 별의 팔: 가운데에서 r0~r1칸 구간 네 쪽, 짙은 테 1칸 + 흰 심 3칸 (테를 다 칠한 뒤 심을 얹는다) */
  private popArms(x: number, y: number, r0: number, r1: number) {
    const g = this.g
    const L = r1 - r0 + 1
    g.fillStyle = '#12081a'
    for (const s of [-1, 1]) {
      g.fillRect((s > 0 ? x + r0 : x - r1) - 1, y - 2, L + 2, 5)
      g.fillRect(x - 2, (s > 0 ? y + r0 : y - r1) - 1, 5, L + 2)
    }
    g.fillStyle = '#ffffff'
    for (const s of [-1, 1]) {
      g.fillRect(s > 0 ? x + r0 : x - r1, y - 1, L, 3)
      g.fillRect(x - 1, s > 0 ? y + r0 : y - r1, 3, L)
    }
  }
  /** 별의 대각 네 점: s칸 흰 점에 짙은 테 1칸 */
  private popDots(x: number, y: number, d: number, s: number) {
    const g = this.g
    const o = d - s + 1
    for (const [dx, dy] of [[-d, -d], [o, -d], [-d, o], [o, o]] as const) {
      g.fillStyle = '#12081a'
      g.fillRect(x + dx - 1, y + dy - 1, s + 2, s + 2)
      g.fillStyle = '#ffffff'
      g.fillRect(x + dx, y + dy, s, s)
    }
  }

  /** 베기 자국: 가운데가 굵고 끝이 가는 흰 초승달이 바깥으로 번지며 사라진다 */
  private drawArcs(dt: number, cx: number, cy: number) {
    const g = this.g
    for (const s of this.arcs) {
      s.t -= dt
      const p = 1 - Math.max(0, s.t) / 0.22
      const rr = s.r * (0.75 + p * 0.25)
      const n = 30
      for (let i = 0; i <= n; i++) {
        const u = i / n
        const a = s.a - 1.15 + u * 2.3
        const thick = Math.max(1, Math.round((1 - Math.abs(u - 0.5) * 2) * 7 * (1 - p * 0.5)))
        const x = Math.round(cx + Math.cos(a) * rr)
        const y = Math.round(cy + Math.sin(a) * rr * 0.8)
        g.globalAlpha = 1 - p * 0.7
        // 눈밭 같은 밝은 땅에서도 보이게 어두운 테를 먼저 깐다
        g.fillStyle = 'rgba(10,20,40,0.55)'
        g.fillRect(x - 2, y - 1, thick + 3, thick + 3)
        g.fillStyle = '#9fe6ff'
        g.fillRect(x - 1, y - 1, thick + 1, thick + 1)
        g.fillStyle = '#ffffff'
        g.fillRect(x, y, thick, thick)
      }
    }
    g.globalAlpha = 1
    this.arcs = this.arcs.filter((s) => s.t > 0)
  }

  private drawLines(dt: number, X: (v: number) => number, Y: (v: number) => number) {
    const g = this.g
    for (const l of this.lines) {
      l.t -= dt
      const p = 1 - l.t / l.total
      if (l.kind === 'beam') {
        // 탈로스의 빛줄기: 굵고 하얗게 번쩍였다가 가늘어진다
        const fade = 1 - p
        const [[ax, ay], [bx, by]] = l.pts as [[number, number], [number, number]]
        g.globalCompositeOperation = 'lighter'
        for (const [wdt, col, al] of [
          [14, '#ff7a20', 0.4],
          [8, '#ffd060', 0.8],
          [3, '#ffffff', 1],
        ] as const) {
          g.globalAlpha = al * fade
          g.fillStyle = col
          this.thick(X(ax), Y(ay), X(bx), Y(by), wdt * (0.5 + fade * 0.5))
        }
        g.globalAlpha = 1
        g.globalCompositeOperation = 'source-over'
      } else if (l.kind === 'gaze') {
        // 메두사의 눈길: 앞쪽 부채꼴이 잿빛 초록으로 번쩍인다
        const a = l.a ?? 0
        const fade = 1 - p
        g.globalAlpha = 0.45 * fade
        g.fillStyle = '#b8e0a0'
        g.beginPath()
        g.moveTo(X(l.x), Y(l.y - 6))
        for (let k = -6; k <= 6; k++) {
          const b = a + (k / 6) * 0.62
          g.lineTo(X(l.x + Math.cos(b) * l.r * (0.4 + 0.6 * Math.min(1, p * 3))), Y(l.y - 6 + Math.sin(b) * l.r * 0.7 * (0.4 + 0.6 * Math.min(1, p * 3))))
        }
        g.closePath()
        g.fill()
        g.globalAlpha = fade
        g.strokeStyle = '#e8ffd8'
        g.lineWidth = 1
        g.stroke()
        // 눈: 가운데에 뱀눈 하나
        g.fillStyle = '#d8ff60'
        g.fillRect(X(l.x + Math.cos(a) * 14) - 2, Y(l.y - 10 + Math.sin(a) * 8) - 1, 5, 3)
        g.fillStyle = '#0d0816'
        g.fillRect(X(l.x + Math.cos(a) * 14), Y(l.y - 10 + Math.sin(a) * 8) - 1, 1, 3)
        g.globalAlpha = 1
      } else if (l.kind === 'moon') {
        // 달빛: 하늘에서 하얀 기둥이 내리꽂히고 땅에 둥근 빛이 남는다
        const fade = 1 - p
        const w = Math.max(2, Math.round(l.r * 0.7 * (p < 0.25 ? p * 4 : fade)))
        g.globalCompositeOperation = 'lighter'
        const col = g.createLinearGradient(0, Y(l.y) - 120, 0, Y(l.y))
        col.addColorStop(0, 'rgba(180,200,255,0)')
        col.addColorStop(1, `rgba(220,235,255,${0.5 * fade})`)
        g.fillStyle = col
        g.fillRect(X(l.x) - w, Y(l.y) - 120, w * 2, 120)
        g.fillStyle = `rgba(255,255,255,${fade})`
        g.fillRect(X(l.x) - 1, Y(l.y) - 120, 2, 120)
        g.fillStyle = `rgba(200,220,255,${0.14 * fade})`
        this.disc(X(l.x), Y(l.y), l.r, l.r * 0.5)
        g.globalCompositeOperation = 'source-over'
        g.globalAlpha = fade
        g.strokeStyle = '#e8f0ff'
        g.lineWidth = 2
        g.beginPath()
        g.ellipse(X(l.x), Y(l.y), l.r, l.r * 0.5, 0, 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 1
      } else if (l.kind === 'peck') {
        // 까마귀가 내리꽂힌 자취: 보랏빛 검은 줄
        const [a0, a1] = l.pts as [[number, number], [number, number]]
        g.globalAlpha = 1 - p
        g.fillStyle = '#141428'
        this.thick(X(a0[0]), Y(a0[1]) - 6, X(a1[0]), Y(a1[1]) - 6, 3)
        g.fillStyle = '#c9b8ff'
        this.thick(X(a0[0] + (a1[0] - a0[0]) * p), Y(a0[1] + (a1[1] - a0[1]) * p) - 6, X(a1[0]), Y(a1[1]) - 6, 1)
        g.globalAlpha = 1
      } else if (l.kind === 'trick') {
        // 허수아비가 터진 초록 고리
        const r = l.r * (0.3 + 0.7 * Math.min(1, p * 2))
        g.globalAlpha = 1 - p
        g.globalCompositeOperation = 'lighter'
        g.fillStyle = 'rgba(120,230,100,0.18)'
        this.disc(X(l.x), Y(l.y), r, r * 0.55)
        g.globalCompositeOperation = 'source-over'
        g.strokeStyle = '#7be36a'
        g.lineWidth = 3
        g.beginPath()
        g.ellipse(X(l.x), Y(l.y), r, r * 0.55, 0, 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 1
      } else if (l.kind === 'gold') {
        // 금빛 고리: 두 겹 고리가 퍼진다
        const r = l.r * (0.2 + 0.8 * Math.min(1, p * 1.8))
        g.globalAlpha = 1 - p
        g.globalCompositeOperation = 'lighter'
        g.fillStyle = 'rgba(255,200,40,0.18)'
        this.disc(X(l.x), Y(l.y), r, r * 0.55)
        g.globalCompositeOperation = 'source-over'
        for (const [rr, col, lw] of [
          [r, '#ffb020', 3],
          [r * 0.7, '#fff0a0', 2],
        ] as const) {
          g.strokeStyle = col
          g.lineWidth = lw
          g.beginPath()
          g.ellipse(X(l.x), Y(l.y), rr, rr * 0.55, 0, 0, Math.PI * 2)
          g.stroke()
        }
        g.globalAlpha = 1
      } else if (l.kind === 'thunder') {
        // 천둥 강타: 노란 고리가 퍼지며 바닥이 번쩍인다
        const r = l.r * (0.35 + 0.65 * Math.min(1, p * 2.2))
        g.globalAlpha = 1 - p
        g.globalCompositeOperation = 'lighter'
        g.fillStyle = 'rgba(255,230,90,0.16)'
        this.disc(X(l.x), Y(l.y), r, r * 0.55)
        g.globalCompositeOperation = 'source-over'
        for (const [rr, col, lw] of [
          [r, '#ffd84a', 3],
          [r * 0.8, '#ffffff', 1],
        ] as const) {
          g.strokeStyle = col
          g.lineWidth = lw
          g.beginPath()
          g.ellipse(X(l.x), Y(l.y), rr, rr * 0.55, 0, 0, Math.PI * 2)
          g.stroke()
        }
        g.globalAlpha = 1
      } else if (l.kind === 'burst') {
        // 빛깔 고리 (해일은 물빛, 대장장이의 불꽃은 주황)
        const r = l.r * (0.25 + 0.75 * Math.min(1, p * 1.8))
        const col = l.col ?? '#ffffff'
        g.globalAlpha = 1 - p
        g.globalCompositeOperation = 'lighter'
        g.fillStyle = col
        g.globalAlpha = 0.16 * (1 - p)
        this.disc(X(l.x), Y(l.y), r, r * 0.55)
        g.globalAlpha = 1 - p
        g.globalCompositeOperation = 'source-over'
        g.strokeStyle = '#12081a'
        g.lineWidth = 4
        g.beginPath()
        g.ellipse(X(l.x), Y(l.y), r, r * 0.55, 0, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = col
        g.lineWidth = 2
        g.stroke()
        g.globalAlpha = 1
      } else if (l.kind === 'pillar' || l.kind === 'rise') {
        // 올림포스의 빛기둥 / 신의 힘이 깃드는 빛: 하늘까지 닿는 기둥과 땅의 고리
        const rise = l.kind === 'rise'
        const fade = 1 - p
        const open = p < 0.2 ? p * 5 : 1
        const w = Math.max(2, Math.round(l.r * (rise ? 0.45 : 0.6) * open * (rise ? 1 : fade + 0.2)))
        const col = l.col ?? '#fff0a0'
        g.globalCompositeOperation = 'lighter'
        const gr = g.createLinearGradient(0, Y(l.y) - 160, 0, Y(l.y))
        gr.addColorStop(0, 'rgba(255,240,180,0)')
        gr.addColorStop(1, rise ? col : `rgba(255,236,150,${0.9 * fade})`)
        g.globalAlpha = rise ? 0.75 * fade : 1
        g.fillStyle = gr
        g.fillRect(X(l.x) - w, Y(l.y) - 160, w * 2, 160)
        g.globalAlpha = fade
        g.fillStyle = '#ffffff'
        g.fillRect(X(l.x) - 1, Y(l.y) - 160, 2, 160)
        g.fillStyle = col
        g.globalAlpha = 0.18 * fade
        this.disc(X(l.x), Y(l.y), l.r * (0.6 + 0.4 * open), l.r * 0.3 * (0.6 + 0.4 * open))
        g.globalCompositeOperation = 'source-over'
        g.globalAlpha = fade
        g.strokeStyle = col
        g.lineWidth = 2
        const rr = l.r * (0.6 + p * 0.8)
        g.beginPath()
        g.ellipse(X(l.x), Y(l.y), rr, rr * 0.5, 0, 0, Math.PI * 2)
        g.stroke()
        g.globalAlpha = 1
      } else if (l.kind === 'meteor') {
        // 떨어지는 불덩이: 오른쪽 위에서 비스듬히, 꼬리를 끌며
        if (p < 0.78) {
          const q = p / 0.78
          const fx = X(l.x + (1 - q) * 70)
          const fy = Y(l.y - (1 - q) * 150) - 4
          g.globalCompositeOperation = 'lighter'
          for (let k = 0; k < 6; k++) {
            g.globalAlpha = 0.7 - k * 0.11
            g.fillStyle = k < 2 ? '#ffd060' : '#ff6a2a'
            const s = 5 - Math.floor(k * 0.7)
            g.fillRect(Math.round(fx + k * 4 - s / 2), Math.round(fy - k * 9 - s / 2), s, s)
          }
          g.globalAlpha = 1
          g.globalCompositeOperation = 'source-over'
          g.fillStyle = '#12081a'
          g.fillRect(Math.round(fx) - 3, Math.round(fy) - 3, 6, 6)
          g.fillStyle = '#ffe8a0'
          g.fillRect(Math.round(fx) - 2, Math.round(fy) - 2, 4, 4)
          // 떨어질 자리의 그림자
          g.fillStyle = 'rgba(40,8,8,0.35)'
          this.disc(X(l.x), Y(l.y), l.r * 0.5 * q, l.r * 0.25 * q)
        } else {
          g.globalAlpha = 1 - (p - 0.78) / 0.22
          g.globalCompositeOperation = 'lighter'
          g.fillStyle = 'rgba(255,120,40,0.5)'
          this.disc(X(l.x), Y(l.y), l.r, l.r * 0.55)
          g.globalCompositeOperation = 'source-over'
          g.globalAlpha = 1
        }
      } else if (l.kind === 'bolt') {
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
        g.fillStyle = 'rgba(255,200,60,0.15)'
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

  /** 니플헤임: 세계에 붙은 안개 덩이가 천천히 흘러간다 (낮은 해상도라 저절로 계단진 테두리) */
  private drawFog(sx: number, sy: number) {
    const g = this.g
    const step = 96
    const drift = this.time * 7
    const x0 = Math.floor((sx - drift) / step) - 1
    const y0 = Math.floor(sy / step) - 1
    for (let j = y0; j <= y0 + Math.ceil(this.vh / step) + 2; j++)
      for (let i = x0; i <= x0 + Math.ceil(this.vw / step) + 2; i++) {
        const h = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1
        if (h < 0.2) continue
        const wx = i * step + drift + h * 60
        const wy = j * step + ((h * 7) % 1) * 70
        const rx = 40 + h * 34
        const ry = 10 + h * 7
        g.globalAlpha = 0.16 + 0.06 * Math.sin(this.time * 0.6 + h * 9)
        g.fillStyle = '#e4e6ff'
        this.disc(Math.round(wx - sx), Math.round(wy - sy), rx, ry)
        g.globalAlpha *= 0.9
        this.disc(Math.round(wx - sx + rx * 0.4), Math.round(wy - sy - ry * 0.5), rx * 0.6, ry * 0.8)
      }
    g.globalAlpha = 1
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
        g.fillStyle = this.look.airColor ?? '#b090ff'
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
  /** 무너진 돌기둥 하나 */
  private pillar(x: number, y: number, tall: number) {
    const g = this.g
    g.fillStyle = '#140c18'
    g.fillRect(x - 5, y - tall - 1, 10, tall + 2)
    g.fillStyle = '#8a8296'
    g.fillRect(x - 4, y - tall, 8, tall)
    g.fillStyle = '#b4acc0'
    g.fillRect(x - 4, y - tall, 2, tall)
    g.fillStyle = '#5a5268'
    g.fillRect(x + 2, y - tall, 2, tall)
    for (let yy = y - tall + 5; yy < y - 2; yy += 6) g.fillRect(x - 4, yy, 8, 1)
    // 위가 깨진 자리
    g.fillStyle = '#140c18'
    g.fillRect(x - 1 + (tall % 3), y - tall, 2, 2)
    g.fillStyle = '#5a7a4a'
    g.fillRect(x - 4, y - 3, 3, 3)
  }

  /** 유적 가운데 받침돌: 시험을 넘기기 전엔 글자가 푸르게 빛난다 */
  private pedestal(x: number, y: number, won: boolean) {
    const g = this.g
    g.fillStyle = '#140c18'
    g.fillRect(x - 10, y - 11, 20, 13)
    g.fillStyle = '#6a6278'
    g.fillRect(x - 9, y - 10, 18, 11)
    g.fillStyle = '#9a92a8'
    g.fillRect(x - 9, y - 10, 18, 3)
    if (won) return
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = 0.6 + 0.35 * Math.sin(this.time * 3)
    g.fillStyle = '#6ad8ff'
    g.fillRect(x - 5, y - 5, 2, 3)
    g.fillRect(x - 1, y - 6, 2, 4)
    g.fillRect(x + 3, y - 5, 2, 3)
    g.globalAlpha = 0.2 + 0.1 * Math.sin(this.time * 3)
    g.fillRect(x - 3, y - 40, 6, 30)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
  }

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
    // 큰 숫자는 테두리도 두 칸으로 굵게: 갈색 땅이나 무리 위에서도 읽히게
    const o = scale >= 2 ? 2 : 1
    for (let dy = -o; dy <= o + 1; dy++) for (let dx = -o; dx <= o; dx++) if (dx || dy) paint(dx, dy, '#140c18')
    paint(0, 0, color)
  }
}
