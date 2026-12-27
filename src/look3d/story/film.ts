import * as THREE from 'three'

import type { Foe, Run, RunEvent } from '../../game/run'
import { HERO_NEAR, Painter } from '../draw'
import { SWEEP } from '../feel'
import { EMBLEM_IDS } from '../emblem'
import { Troupe, type Mask } from '../foes'
import { glyphUniforms } from '../glyphs'
import { Gods } from '../gods'
import { ARC, FISTS, Grow, type Fist } from '../grow'
import { drawArt, type Piece } from '../grow-art'
import type { Page } from '../grow-book'
import { bakeHero, Hero, SIZE } from '../hero'
import { Kiln, PACK, WOODS } from '../kiln'
import { Land, METER } from '../land'
import { GOLD, Marks, MOON, SHAPE, type Hue, type Lights } from '../marks'
import { clamp, lerp, smoothstep } from '../models/clay'
import { PACKS } from '../pack'
import { HIGH } from '../quality'
import { Night, REGION } from '../start'
import { inside, RIM, rimFoe, SIN, zoom } from './inside'
import { bookBox, HUE, paint, slotAt, type Rise, type View } from './screen'

/** 성장의 스토리보드 (#304 1단계): 대본(scenes.ts)의 장면을 데모의 숲에 세워 그린다. 규칙(Run)은 돌리지 않는다. 그리는 틀은 인트로의 것을 따른다 */

export type Key = readonly [t: number, ...v: number[]]
/** 열쇠 사이를 잇는다 */
export function track(keys: readonly Key[], t: number, soft = true): number[] {
  const i = keys.findIndex(([at]) => at > t)
  if (i < 0) return keys[keys.length - 1]!.slice(1)
  if (i === 0) return keys[0]!.slice(1)
  const [a, b] = [keys[i - 1]!, keys[i]!]
  const k = (t - a[0]) / (b[0] - a[0])
  return a.slice(1).map((v, j) => lerp(v, b[j + 1]!, soft ? smoothstep(0, 1, k) : k))
}

/** 숲길 위의 무대 한가운데. 대본의 자리는 모두 여기서 잰 미터다 (오른쪽 +x, 보는 이 쪽 +z) */
export const STAGE = { x: 18.9, z: 0.5 }

export type Way = 'thor' | 'aegis' | 'sleipnir'
/** 땅에서 솟는 조각 */
export interface Offer {
  id: Piece
  i: number
  x: number
  z: number
}
/** 조각이 책으로 날아가 꽂힌다 */
export interface Insert {
  id: Piece
  i: number
  t0: number
  t1: number
  /** 책이 커진 채로 있는 때까지 */
  hold: number
  from?: { x: number; z: number; up?: number }
}
export interface Scene {
  name: string
  long: number
  /** 스토리보드의 번호와 그 그림의 때 */
  still: readonly (readonly [no: number, t: number])[]
  /** 카메라: 보는 자리와 보이는 넓이의 반 */
  cam: readonly Key[]
  hero: readonly Key[]
  /** 처음에 보는 쪽 */
  yaw?: number
  left?: Piece
  right?: Piece
  got: number
  level: number
  hp: number
  /** 책 테두리에 찬 빛 */
  light: number
  foes: readonly (readonly [kind: string, x: number, z: number, hp?: number])[]
  /** 휘두르는 때 */
  swings: readonly number[]
  way?: Way
  /** 책의 오른쪽 쪽에 함께 앉은 유물들 */
  others?: Page['others']
  /** 싸우는 법을 견주는 장면 (ways.ts): 셋이 같은 주먹을 쓰고, 가장 가까운 몬스터에게 친다 */
  fist?: Fist
  /** 호의 빛깔과, 그 위에 길게 뻗는 호 */
  arc?: { hue: Hue; long?: number }
  /** 걷는 쪽에 선 몬스터를 먼저 친다 */
  ahead?: boolean
  /** 몬스터끼리 이만큼 떨어져 선다 (미터) */
  gap?: number
  /** 책이 커진 채로 있는 정도 */
  zoom?: number
  /** 주먹이 나간 바로 뒤: 한 번 더 터질 자리 */
  strike?: (f: Film, a: number, first: Actor | undefined) => void
  /** 몬스터의 시간이 흐르는 빠르기 */
  rate?: readonly Key[]
  /** 숲과 몬스터가 어두워진 정도 */
  dark?: readonly Key[]
  offers?: { t0: number; list: readonly Offer[]; pick?: number; taken?: number }
  insert?: Insert
  /** 토르인 때부터 */
  thor?: number
  /** 몬스터가 이만큼 떨어져 선다 */
  stop?: number
  on?: (f: Film, at: (when: number) => boolean, t: number, dt: number) => void
}

export interface Actor extends Foe {
  mx: number
  mz: number
  vx2: number
  vz2: number
  up: number
  vup: number
  /** 떠서 넘어간 각도와 도는 빠르기 */
  roll: number
  spin: number
  /** 멈춰 서는 거리와 걷는 빠르기 (미터) */
  stop: number
  pace: number
}
interface Dust { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; hue: Hue; spin?: boolean }
interface Swing { x: number; z: number; a: number; t: number; r: number; way: Way; full: boolean; hue?: Hue; long?: number }
export const EARTH: Hue = [0.32, 0.38, 0.46]
export const STRAW: Hue = [0.6, 0.46, 0.28]
/** 펼친 책에 켜지는 허리띠도 화면의 책과 같은 그림으로 바꾼다 (glyphs.ts 의 그림판에서 그 칸만) */
function sameBelt() {
  const sheet = glyphUniforms().uSign.value
  const { data, width: n } = sheet.image as { data: Uint8Array; width: number }
  const c = Object.assign(document.createElement('canvas'), { width: n, height: n })
  const g = c.getContext('2d', { willReadFrequently: true })!
  for (const [set, pen] of [[0, 0.16], [1, 0.1]] as const) {
    g.fillStyle = '#000'
    g.fillRect(0, 0, n, n)
    drawArt(g, 'megingjord', n / 2, n / 2, n * 0.4, { color: '#f00', fill: '#0f0', deep: '#0f0', width: n * 0.4 * pen, plain: true })
    const px = g.getImageData(0, 0, n, n).data
    let k = (set * EMBLEM_IDS.length + EMBLEM_IDS.indexOf('megingjord')) * n * n * 2
    for (let i = 0; i < px.length; i += 4) {
      data[k++] = px[i]!
      data[k++] = px[i + 1]!
    }
  }
  sheet.needsUpdate = true
}
/** 하늘로 뜬 몬스터는 그늘을 땅에 두고 간다: 한 장에서 몸이 먼저 높이를 묻고 그늘이 나중에 묻는다 (foes.ts draw) */
class Lifted {
  readonly up = new Map<string, number>()
  private asked = new Set<string>()
  constructor(private readonly land: Land) {}
  static key = (x: number, z: number) => `${x.toFixed(3)},${z.toFixed(3)}`
  /** 뜬 몸은 제 가운데를 두고 날아가는 쪽으로 넘어가며 돈다. 그늘은 땅에 남는다 */
  tumble(troupe: Troupe, foes: () => readonly Actor[]) {
    const t = troupe as unknown as { o: THREE.Object3D; put: (b: { id?: number; x: number; z: number }, size: number, ...rest: unknown[]) => void; bodies: Map<number, { x: number; z: number }> }
    const put = t.put.bind(troupe)
    const [axis, turn, core, off] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()]
    t.put = (b, size, ...rest) => {
      const f = foes().find((o) => o.up > 0 && t.bodies.get(o.id) === b)
      if (!f) return put(b, size, ...rest)
      turn.setFromAxisAngle(axis.set(f.vz2, 0, -f.vx2).normalize(), f.roll)
      t.o.quaternion.premultiply(turn)
      core.set(0, 0.75, 0)
      off.copy(core).sub(core.clone().applyQuaternion(turn))
      const [x, z] = [b.x, b.z]
      b.x += off.x
      b.z += off.z
      this.up.set(Lifted.key(b.x, b.z), f.up + off.y)
      put(b, size, ...rest)
      Object.assign(b, { x, z })
    }
  }
  begin() {
    this.up.clear()
    this.asked.clear()
  }
  at(x: number, y: number) {
    return this.land.at(x, y)
  }
  height(x: number, z: number) {
    const key = Lifted.key(x, z)
    const up = this.up.get(key)
    const base = this.land.height(x, z)
    if (up === undefined || this.asked.has(key)) return base
    this.asked.add(key)
    return base + up
  }
}

export class Film {
  scene!: Scene
  t = 0
  readonly view: View = { black: 0, dark: 0, level: 1, hp: 1, book: { got: 0 }, zoom: 0, hero: { x: 0, y: 0 }, rises: [], motes: [], shard: null, spark: 0, turn: 0, clear: [], px: 1 }
  foes: Actor[] = []
  quake = 0
  hero = { x: 0, z: 0 }
  private dust: Dust[] = []
  private swings: Swing[] = []
  private events: RunEvent[] = []
  private seed = 1
  private nth = 1
  private wide = 8.4
  private look = { x: 0, z: 0 }

  private constructor(
    private readonly painter: Painter,
    readonly land: Land,
    private readonly forest: ReturnType<Land['build']>,
    private readonly body: Hero,
    private readonly troupe: Troupe,
    private readonly lifted: Lifted,
    readonly grow: Grow,
    private readonly gods: Gods,
    private readonly run: Run,
    readonly lights: Lights,
    private readonly gl: HTMLCanvasElement,
    private readonly g: CanvasRenderingContext2D,
    private readonly origin: { x: number; y: number },
  ) {}

  static async open(gl: HTMLCanvasElement, canvas: HTMLCanvasElement): Promise<Film> {
    const [w, h] = [canvas.width, canvas.height]
    let dice = 304
    const night = new Night(() => (dice = (dice * 16807) % 2147483647) / 2147483647)
    const land = new Land(night.run.map, REGION)
    const kiln = new Kiln(1, 3)
    kiln.go()
    const painter = new Painter(gl, { ...HIGH, pixels: 3_200_000 })
    painter.resize(w, h, w <= 1280 ? 1.5 : 1, { x: 12.5, z: 12.5 / (w / h) / SIN })
    const lights = { shade: new Marks(false, 64, 3), ground: new Marks(true, 512, 4), air: new Marks(false, 768, 5) }
    for (const m of Object.values(lights)) painter.add(m.mesh)
    const lifted = new Lifted(land)
    const troupe = new Troupe(painter, lifted as unknown as Land)
    const [still, pack, parts] = await Promise.all([kiln.take(WOODS), kiln.take([...PACK, 'crouch', 'eliteGoat']), bakeHero(PACKS.book)])
    const forest = land.build(painter, (model, cap, casts) => painter.batch(still.get(model)!, 'still', cap, casts))
    const edge = rimFoe(painter)
    for (const [name, b] of pack) {
      troupe.join(name as Mask, b)
      edge((troupe as unknown as { batches: Record<string, Parameters<typeof edge>[0]> }).batches[name]!)
    }
    sameBelt()
    const hero = new Hero(painter, land, parts, PACKS.book)
    for (const b of hero.parts) painter.outline(b)
    let film: Film | null = null
    lifted.tumble(troupe, () => film?.foes ?? [])
    const grow = new Grow(painter, land)
    const gods = new Gods(painter, land)
    // 뒤에 갈아 끼우지 않고 처음부터 모두 그리는 셈을 쓴다
    inside(painter).scene.traverse((o) => {
      const full = o.userData.full as THREE.Material | undefined
      if (!full) return
      full.depthFunc = ((o as THREE.Mesh).material as THREE.Material).depthFunc
      ;(o as THREE.Mesh).material = full
    })
    const at = land.at(0, 0)
    return (film = new Film(painter, land, forest, hero, troupe, lifted, grow, gods, night.run, lights, gl, canvas.getContext('2d')!, { x: at.x, y: at.z }))
  }

  // ===== 장면 =====
  /** 장면을 처음 상태로 세운다 */
  play(scene: Scene) {
    this.scene = scene
    this.t = 0
    this.foes = []
    this.dust = []
    this.swings = []
    this.events = []
    this.seed = 304
    this.fell = []
    this.quake = 0
    this.grow.storm.clear()
    Object.assign(this.view, { black: 0, level: scene.level, hp: scene.hp, book: { left: scene.left, right: scene.right, got: scene.got, light: scene.light, others: scene.others }, zoom: scene.zoom ?? 0, rises: [], motes: [], shard: null, spark: 0, turn: 0, clear: [] })
    for (const [kind, x, z, hp] of scene.foes) this.foe(kind, x, z, hp)
    const [x, z] = track(scene.hero, 0, false) as [number, number]
    this.hero = { x: x + STAGE.x, z: z + STAGE.z }
    // 먼 데 갔다가 돌아와 서면 앞 장면의 걸음이 남지 않는다
    this.body.update({ x: this.hero.x + 60, z: this.hero.z, relics: [] }, 1 / 60)
    this.body.mover.face(scene.yaw ?? 1.2)
    for (let i = 0; i < 100; i++) {
      this.body.update({ ...this.hero, relics: this.relics(0), thor: (scene.thor ?? 9) <= 0, relic: (scene.thor ?? 9) <= 0 ? 'megingjord' : null }, 1 / 60)
      this.troop(1 / 60)
    }
    this.look = { x: 0, z: 0 }
  }
  private relics(t: number) {
    return t >= (this.scene.thor ?? 1e9) ? ['mjolnir', 'megingjord'] : []
  }

  foe(kind: string, x: number, z: number, hp = 9): Actor {
    const big = kind === 'elite'
    const f = { id: this.nth++, kind, x: 0, y: 0, vx: 0, vy: 0, hp, r: 6, aggro: true, speed: 40, cd: 9, wind: 0, dashT: 0, flash: 0, relic: big, mx: x + STAGE.x, mz: z + STAGE.z, vx2: 0, vz2: 0, up: 0, vup: 0, roll: 0, spin: 0, stop: big ? 2 : (this.scene.stop ?? 1.25), pace: kind === 'runner' ? 2.6 : big ? 1.6 : 1.9 } as unknown as Actor
    this.foes.push(f)
    this.sync(f)
    return f
  }
  private sync(f: Actor) {
    f.x = (f.mx - this.origin.x) / METER
    f.y = (f.mz - this.origin.y) / METER
  }
  rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647
  }
  puff(x: number, z: number, n: number, hue: Hue, fast: number, size: number, up = 1) {
    const y = this.land.height(x, z)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand()
      const k = 0.5 + this.rand()
      this.dust.push({ x: x + Math.cos(a) * fast * 0.2, y: y + 0.1, z: z + Math.sin(a) * fast * 0.2, vx: Math.cos(a) * fast * k, vy: (1 + this.rand() * 1.6) * up, vz: Math.sin(a) * fast * k, t: 0, life: 0.5 + this.rand() * 0.5, size: size * (0.6 + this.rand() * 0.8), hue })
    }
  }
  /** 둘레의 몬스터를 far 까지 밀어낸다 */
  shove(far: number, fast: number) {
    for (const f of this.foes) {
      const [dx, dz] = [f.mx - this.hero.x, f.mz - this.hero.z]
      const d = Math.hypot(dx, dz) || 1
      if (d > far) continue
      const v = fast * (1.15 - d / far / 2)
      f.vx2 = (dx / d) * v
      f.vz2 = (dz / d) * v
    }
  }
  kill(f: Actor, light = 0) {
    if (f.hp <= -900) return
    f.hp = -999
    this.events.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 0 } as RunEvent)
    this.puff(f.mx, f.mz, 6, STRAW, 2, 0.11, 1.8)
    // 몬스터가 삼켰던 빛이 책의 테로 돌아간다
    if (light) for (let i = 0; i < 6; i++) this.view.motes.push({ ...this.on(f.mx, 0.7 + f.up, f.mz), t: -i * 0.075, life: 0.62, gain: light / 6, turn: this.rand() - 0.5 })
  }

  /** 가까운 몬스터 쪽으로 휘두른다. 돌려주는 것은 몸이 도는 쪽 */
  private swing(): number {
    const { scene, hero, grow } = this
    const way = scene.way ?? 'thor'
    const got = this.view.book.got
    const fist = scene.fist ?? FISTS[way === 'thor' ? got : 0]!
    const live = this.foes.filter((f) => f.hp > 0)
    // 주먹을 견주는 장면은 모두 같은 쪽(오른쪽)으로 친다
    const [px, pz] = track(scene.hero, this.t - 0.05, false) as [number, number]
    const [gx, gz] = [hero.x - STAGE.x - px, hero.z - STAGE.z - pz]
    const going = Math.hypot(gx, gz)
    const back = (o: { dx: number; dz: number }) => (scene.ahead && going > 0.03 && (o.dx * gx + o.dz * gz) / going / (Math.hypot(o.dx, o.dz) || 1) < 0.75 ? 9 : 0)
    const far = (o: { dx: number; dz: number }) => back(o) + Math.hypot(o.dx, o.dz) + (way === 'thor' && !scene.fist ? Math.max(0, 0.9 - o.dx) * 3 : 0)
    const near = live.map((f) => ({ f, dx: f.mx - hero.x, dz: f.mz - hero.z })).sort((a, b) => far(a) - far(b))
    const a = near[0] ? Math.atan2(near[0].dz, near[0].dx) : 0.3
    const r = way === 'aegis' ? 2.5 : way === 'sleipnir' ? 3.3 : ARC * fist.wide
    const full = way === 'aegis'
    this.swings.push({ x: hero.x, z: hero.z, a, t: 0, r, way, full, ...scene.arc })
    const god = way === 'thor' && got >= 6
    const hit = near.filter(({ dx, dz }) => Math.hypot(dx, dz) < r + 0.45 && (full || Math.cos(Math.atan2(dz, dx) - a) > 0.25)).map((n) => n.f)
    const first = hit[0]
    if (god) this.wrath(a)
    else if (first && way === 'thor' && fist.spark) grow.bolts(grow.chain(first, live, fist.hops, (o) => Math.cos(Math.atan2(o.mz - hero.z, o.mx - hero.x) - a) > 0.45 && Math.hypot(o.mx - first.mx, o.mz - first.mz) > 1.7), fist)
    for (const f of hit) {
      const [dx, dz] = [f.mx - hero.x, f.mz - hero.z]
      const d = Math.hypot(dx, dz) || 1
      f.flash = 0.14
      f.hp -= way === 'thor' ? 5 : 3
      this.puff(f.mx, f.mz, 6, STRAW, 1.8, 0.11, 1.8)
      if (f.kind === 'elite') continue
      const push = way === 'aegis' ? 8 : fist.toss ? 6 + this.rand() * 4 : 1.6
      f.vx2 += (dx / d) * push
      f.vz2 += (dz / d) * push
      if (fist.toss || way === 'aegis') f.hp = Math.max(f.hp, 1)
      if (fist.toss) Object.assign(f, { vup: 11 + this.rand() * 3.6, spin: 4 + this.rand() * 3.4, roll: 0.3 })
      if (way === 'aegis') this.puff(f.mx, f.mz, 5, EARTH, 1.4, 0.24)
      if (f.hp <= 0) this.kill(f)
    }
    scene.strike?.(this, a, first)
    return Math.PI / 2 - a
  }
  /** wait 초 뒤에 쓰러진다 */
  fall(f: Actor, wait: number) {
    if (f.hp <= 0 || f.kind === 'elite' || this.fell.some((o) => o.f === f)) return
    f.flash = 0.14
    this.fell.push({ f, t: this.t + wait })
  }
  /** 토르: 온 화면의 몬스터에게 벼락이 내리꽂힌다. 주인공의 둘레와 뻗은 팔은 비운다 */
  private wrath(a: number) {
    const { hero, grow } = this
    grow.storm.wave(hero.x, hero.z, 5.4, 0.22, 0.5)
    this.quake = 0.7
    // 몬스터가 없는 데에도 쳐서 온 화면이 번쩍인다
    for (let i = 0; i < 12; i++) {
      const [x, z] = [(i % 2 ? 1 : -1) * (2.6 + ((i * 0.618) % 1) * 5.6), -3.2 + ((i * 0.381) % 1) * 6]
      grow.sky(hero.x + x, hero.z + z, i % 4 ? 0.05 : 0.12, 0.02 + i * 0.012)
    }
    let n = 0
    for (const f of this.foes) {
      if (f.hp <= 0) continue
      const [dx, dz] = [f.mx - hero.x, f.mz - hero.z]
      const d = Math.hypot(dx, dz)
      if (d > 10) continue
      const bare = d < 4 && Math.cos(Math.atan2(dz, dx) - a) > 0.3
      const over = Math.abs(dx) < 1.5 && dz > -5.5 && dz < 0.6
      if (!bare && !over) grow.sky(f.mx, f.mz, n % 3 ? 0.055 : 0.1, n * 0.004)
      n++
      f.flash = 0.14
      f.vx2 = (dx / d) * 2
      f.vz2 = (dz / d) * 2
      this.fell.push({ f, t: this.t + 0.1 + n * 0.004 })
    }
  }
  private fell: { f: Actor; t: number }[] = []

  /** dt 초 나아간다 */
  step(dt: number) {
    const was = this.t
    const t = (this.t += dt)
    const at = (when: number) => was < when && t >= when
    const { scene, view } = this
    const rate = scene.rate ? track(scene.rate, t)[0]! : 1
    this.quake = Math.max(0, this.quake - dt * 2.2)
    const [x, z] = track(scene.hero, t, false) as [number, number]
    this.hero = { x: x + STAGE.x, z: z + STAGE.z }
    const slash = scene.swings.some((s) => at(s)) ? this.swing() : undefined
    const thor = t >= (scene.thor ?? 1e9)
    this.body.update({ ...this.hero, slash, relics: this.relics(t), thor, relic: thor ? 'megingjord' : null, near: [] }, dt)
    this.fell = this.fell.filter((e) => {
      if (e.t > t) return true
      if (e.f.hp > -900) this.kill(e.f)
      return false
    })
    scene.on?.(this, at, t, dt)
    this.walk(dt * rate)
    this.troop(dt * rate)
    this.grow.update(dt, this.hero)
    const stub = this.stub(thor && scene.name === 'thor')
    this.gods.update(stub, [], dt)

    // ===== 화면 =====
    view.dark = scene.dark ? track(scene.dark, t)[0]! : 0
    this.offer(t, at)
    this.insertion(t, at)
    view.spark = Math.max(0, view.spark - dt * 1.7)
    for (const m of view.motes) {
      const before = m.t
      m.t += dt
      if (before < m.life && m.t >= m.life) view.book.light = Math.min(1, (view.book.light ?? 0) + m.gain)
    }
    view.motes = view.motes.filter((m) => m.t < m.life)

    for (const d of this.dust) {
      d.t += dt
      d.vy -= 5 * dt
      d.vx *= Math.exp(-dt * 2)
      d.vz *= Math.exp(-dt * 2)
      d.x += d.vx * dt
      d.y = Math.max(0.06, d.y + d.vy * dt)
      d.z += d.vz * dt
    }
    this.dust = this.dust.filter((d) => d.t < d.life)
    for (const s of this.swings) s.t += dt
    this.swings = this.swings.filter((s) => s.t < 0.36)
  }
  private stub(thor: boolean): Run {
    return Object.create(this.run, { hero: { value: { ...this.run.hero, ...this.rule(this.hero.x, this.hero.z) } }, foes: { value: this.foes }, down: { value: 0 }, hasClass: { value: () => thor }, thor: { value: { relic: null } } }) as Run
  }
  private rule(x: number, z: number) {
    return { x: (x - this.origin.x) / METER, y: (z - this.origin.y) / METER }
  }

  /** 조각 셋이 솟고, 하나를 집으면 나머지는 가라앉는다 */
  private offer(t: number, at: (when: number) => boolean) {
    const o = this.scene.offers
    if (!o) return
    this.view.rises = o.list.flatMap((s, i): Rise[] => {
      const [x, z] = [s.x + STAGE.x, s.z + STAGE.z]
      const t0 = o.t0 + i * 0.09
      if (at(t0)) this.puff(x, z, 12, EARTH, 2, 0.28, 1.4)
      const up = smoothstep(t0, t0 + 0.45, t)
      const gone = o.taken === undefined ? 0 : i === o.pick ? (t >= o.taken ? 1 : 0) : smoothstep(o.taken + 0.15, o.taken + 0.95, t)
      if (up <= 0 || gone >= 1) return []
      return [{ ...s, ...this.on(x, 0.95, z), k: up, gone, mx: x, mz: z, bob: Math.sin(t * 2.6 + i * 2) * 0.05 }]
    })
  }
  private insertion(t: number, at: (when: number) => boolean) {
    const { view } = this
    const n = this.scene.insert
    if (!n) return
    view.zoom = smoothstep(n.t0 - 0.05, n.t0 + 0.25, t) * (1 - smoothstep(n.hold, n.hold + 0.3, t))
    if (at(n.t1)) {
      if (n.id === 'mjolnir' && view.book.got === 0) Object.assign(view.book, { left: 'mjolnir', right: 'megingjord' })
      view.book.got++
      view.spark = 1
      view.book.light = 0
      this.quake = Math.max(this.quake, 0.35)
    }
    view.shard = null
    if (t < n.t0 || t >= n.t1) return
    const k = smoothstep(0, 1, (t - n.t0) / (n.t1 - n.t0))
    const src = n.from ? this.on(n.from.x + STAGE.x, n.from.up ?? 0.95, n.from.z + STAGE.z) : this.on(this.hero.x, 1.6, this.hero.z)
    const box = bookBox(this.g.canvas.width, this.g.canvas.height, view.zoom)
    const to = slotAt(box, n.id === 'megingjord' ? 1 : -1)
    const from = 0.62 * view.px
    view.shard = { id: n.id, i: n.i, x: lerp(src.x, to.x, k), y: lerp(src.y, to.y, k) - Math.sin(Math.PI * k) * 90, size: lerp(from, to.size, k), k }
  }

  /** 몬스터가 다가오고, 밀리고, 뜬다 */
  private walk(dt: number) {
    if (dt <= 0) return
    const { hero, foes } = this
    for (const f of foes) {
      if (f.hp <= -900) continue
      const [dx, dz] = [hero.x - f.mx, hero.z - f.mz]
      const d = Math.hypot(dx, dz) || 1
      const pushed = Math.hypot(f.vx2, f.vz2)
      if (f.up <= 0 && pushed < 0.6 && d > f.stop) {
        let [ux, uz] = [dx / d, dz / d]
        // 서로 파묻히지 않게 비켜 선다
        for (const o of foes) {
          if (o === f || o.hp <= 0) continue
          const [ax, az] = [f.mx - o.mx, f.mz - o.mz]
          const e = Math.hypot(ax, az)
          if (e < 1.05 && e > 0) {
            ux += (ax / e) * (1.05 - e) * 2.4
            uz += (az / e) * (1.05 - e) * 2.4
          }
        }
        f.mx += ux * f.pace * dt
        f.mz += uz * f.pace * dt
      }
      f.mx += f.vx2 * dt
      f.mz += f.vz2 * dt
      const drag = Math.exp(-dt * (f.up > 0 ? 0.7 : 4.5))
      f.vx2 *= drag
      f.vz2 *= drag
      if (f.up > 0 || f.vup > 0) {
        f.up += f.vup * dt
        f.vup -= 42 * dt
        f.roll += f.spin * dt
        if (f.up <= 0) {
          f.up = f.vup = 0
          this.puff(f.mx, f.mz, 9, EARTH, 2, 0.26)
          f.hp = 0
          this.kill(f)
        }
      } else if (pushed > 3 && this.rand() < dt * 30) this.puff(f.mx, f.mz, 1, EARTH, 0.8, 0.3, 0.7)
      f.flash = Math.max(0, f.flash - dt)
    }
    const gap = this.scene.gap
    if (gap)
      for (const [i, f] of foes.entries())
        for (const o of foes.slice(i + 1)) {
          if (f.hp <= 0 || o.hp <= 0) continue
          const [ax, az] = [f.mx - o.mx, (f.mz - o.mz) * 1.25]
          const e = Math.hypot(ax, az) || 1
          if (e >= gap) continue
          const k = ((gap - e) / e) * Math.min(0.5, dt * 7)
          f.mx += ax * k
          f.mz += az * k
          o.mx -= ax * k
          o.mz -= az * k
        }
    // 솟은 조각의 자리는 비운다
    for (const r of this.view.rises)
      if (r.gone <= 0)
        for (const f of foes) {
          const [ax, az] = [f.mx - r.mx, f.mz - r.mz]
          const e = Math.hypot(ax, az) || 1
          if (e > 2.3) continue
          // 주인공 쪽이 아니라 바깥으로 비킨다
          const [bx, bz] = [f.mx - hero.x, f.mz - hero.z]
          const b = Math.hypot(bx, bz) || 1
          f.mx += ((ax / e) * 0.6 + bx / b) * (2.3 - e) * dt * 50
          f.mz += ((az / e) * 0.6 + bz / b) * (2.3 - e) * dt * 50
        }
    this.foes = foes.filter((f) => f.hp > -900)
    for (const f of this.foes) this.sync(f)
  }
  private troop(dt: number) {
    const events = this.events.splice(0)
    this.troupe.update({ hero: this.rule(this.hero.x, this.hero.z), down: 0, foes: this.foes } as unknown as Run, events, dt)
    const bodies = (this.troupe as unknown as { bodies: Map<number, { x: number; z: number; size: number; lean: number; relic: boolean; huge?: boolean }> }).bodies
    for (const f of this.foes) {
      const b = bodies.get(f.id)
      if (!b) continue
      if (f.kind === 'elite' && !b.huge) Object.assign(b, { size: b.size * 1.7, huge: true })
      if (f.up <= 0) continue
      b.lean = 0
    }
  }

  // ===== 그리기 =====
  /** 세계의 자리를 화면의 픽셀로 */
  on(x: number, up: number, z: number) {
    const [w, h] = [this.g.canvas.width, this.g.canvas.height]
    const { x: cx, z: cz } = this.look
    const y = this.land.height(x, z) + up
    return { x: ((x - cx) / this.wide) * (w / 2) + w / 2, y: h / 2 - (((y * Math.cos((35 * Math.PI) / 180) - (z - cz) * SIN) / this.wide) * w) / 2 }
  }
  /** 다음 걸음이 화면의 자리를 셈하기 전에 카메라를 옮긴다 */
  aim() {
    const [cx, cz, wide] = track(this.scene.cam, this.t) as [number, number, number]
    this.look = { x: cx + STAGE.x, z: cz + STAGE.z }
    this.wide = wide
    this.view.px = this.g.canvas.width / 2 / wide
  }

  draw() {
    const { painter, lights, body, view, t, g, gl, look, wide } = this
    const [w, h] = [g.canvas.width, g.canvas.height]
    const half = zoom(painter, wide, w / h)
    const pen = 1.25 * (wide / 12.5) ** 0.72
    painter.pen = pen
    Marks.pen.value = Math.max(0.6, pen)
    RIM.value = 0.082 * pen
    this.forest.look(look.x, look.z, half)
    body.draw()
    this.lifted.begin()
    this.troupe.draw(lights, look.x, look.z, half)
    this.glow()
    const { root } = body.mover
    this.gods.draw(this.stub(t >= (this.scene.thor ?? 1e9) + 0 && this.scene.name === 'thor'), { x: root.x * SIZE, y: root.y * SIZE, z: root.z * SIZE, yaw: root.yaw })
    this.grow.storm.stand({ z: root.z * SIZE })
    this.grow.draw()
    for (const m of Object.values(lights)) m.send()
    const k = this.quake * this.quake * 0.13 * Math.min(1, wide / 9)
    painter.draw(look.x + Math.sin(t * 91) * k, look.z + Math.cos(t * 73) * k)
    g.drawImage(gl, 0, 0, w, h)
    view.hero = this.on(root.x * SIZE, 0.95, root.z * SIZE)
    paint(g, w, h, view, this.half, () => this.after?.(g))
  }
  /** 화면의 가운데 절반만 쓴다: 책과 막대를 그 안에 그린다 */
  half = false
  /** 장면이 숲 위에 얹는 그림. 책보다 먼저 그린다 */
  after: ((g: CanvasRenderingContext2D) => void) | null = null

  private glow() {
    const { lights, land, body } = this
    const y = (x: number, z: number) => land.height(x, z)
    const { root } = body.mover
    const [hx, hz] = [root.x * SIZE, root.z * SIZE]
    lights.shade.add({ x: hx, y: root.y * SIZE + 1.05, z: hz, w: 1, h: 1.4, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.5, near: HERO_NEAR - 0.75 })
    for (const r of this.view.rises) {
      const k = r.k * (1 - r.gone)
      const hue = HUE[r.id]
      const here = { x: r.mx, z: r.mz, y: y(r.mx, r.mz) }
      lights.ground.add({ ...here, y: here.y + 0.05, w: 1.5, h: 1.5, shape: [SHAPE.glow, 1.4, 1.5, 0], hue, alpha: 0.5 * k, near: 0.1 })
      lights.ground.add({ ...here, y: here.y + 0.06, w: 1.2, h: 1.2, shape: [SHAPE.ring, 0.95, 0.055, 0], hue, alpha: 0.95 * k, near: 0.1 })
    }
    for (const s of this.swings) {
      const base = { x: s.x, y: y(s.x, s.z) + 0.08, z: s.z, turn: s.a, near: 2 }
      const k = s.t / 0.2
      const pad = 0.14 + s.r * 0.04
      if (s.way === 'thor' && this.view.book.got >= 6) {
        // 같은 호가 속까지 금빛으로 찬다
        const slow = k / 1.5
        if (slow < 0.86) {
          lights.ground.add({ ...base, w: s.r + pad, h: s.r + pad, shape: [SHAPE.sweep, s.r, SWEEP, slow], hue: [1.9, 1.32, 0.42], near: 2.8 })
          lights.ground.add({ ...base, w: s.r + 1, h: s.r + 1, shape: [SHAPE.glow, 1.2, s.r + 1, 0], hue: GOLD, alpha: 0.35 * (1 - slow), near: 0.4 })
        }
      } else if (s.way === 'thor') {
        // 넓은 호는 조금 더 오래 남는다: 날아가는 몸과 함께 보인다
        const slow = s.r > ARC ? k / (this.view.book.got >= 5 ? 1.95 : 1.45) : k
        // 다른 유물의 빛이 든 호는 에워싼 몬스터 위로 보인다
        const lit = s.hue ? { ...base, hue: s.hue, near: 3.4 } : { ...base, hue: MOON }
        if (s.long) {
          if (k < 1.7) lights.ground.add({ ...lit, w: s.long + pad, h: s.long + pad, shape: [SHAPE.sweep, s.long, 0.85, k / 1.7] })
        } else if (slow < 0.86) lights.ground.add({ ...lit, w: s.r + pad, h: s.r + pad, shape: [SHAPE.sweep, s.r, SWEEP, slow] })
      } else if (s.way === 'aegis') {
        // 온 둘레로 둥글어진 파란 호: 바깥으로 퍼지며 민다
        const f = Math.min(1, s.t / 0.26)
        const now = s.r * (0.45 + 0.55 * (1 - (1 - f) ** 2))
        const hue = HUE.aegis
        lights.ground.add({ ...base, w: now + 0.8, h: now + 0.8, shape: [SHAPE.ring, now, 0.34 * (1 - f * 0.6), 0], hue, alpha: 1 - f ** 3, near: 1.2 })
        lights.ground.add({ ...base, w: now + 0.4, h: now + 0.4, shape: [SHAPE.ring, now * 0.72, 0.09, 0], hue, alpha: 0.8 * (1 - f), near: 1.2 })
        lights.ground.add({ ...base, w: now, h: now, shape: [SHAPE.glow, 0.5, now, 0], hue, alpha: 0.35 * (1 - f), near: 0.3 })
      } else if (k < 1.3) lights.ground.add({ ...base, w: s.r + pad, h: s.r + pad, shape: [SHAPE.sweep, s.r, 0.72, k / 1.3], hue: HUE.sleipnir })
    }
    for (const d of this.dust) {
      const k = d.t / d.life
      if (d.hue === STRAW) lights.air.add({ x: d.x, y: d.y, z: d.z, turn: d.life * 40 + d.t * 9, w: d.size * 2, h: d.size, shape: [SHAPE.streak, d.size * 2, d.size * 0.5, 0], hue: STRAW, alpha: 1 - k * k, near: 0.5 })
      else lights.air.add({ x: d.x, y: d.y, z: d.z, w: d.size * (1 + k), h: d.size * (1 + k), shape: d.hue === EARTH ? [SHAPE.glow, 1.1, d.size * (1 + k), 0] : [SHAPE.orb, d.size, 0, 0], hue: d.hue, alpha: (1 - k * k) * (d.hue === EARTH ? 0.5 : 1), near: 0.5 })
    }
    // 날아가는 몸 뒤에 지나온 길이 남는다
    for (const f of this.foes) {
      if (f.up < 0.2 || this.scene.thor === 0 || Math.abs(f.mx - this.hero.x) < 1.8) continue
      const fast = Math.hypot(f.vx2, f.vz2) || 1
      const rise = Math.max(f.vup, 1.5)
      const [bx, by] = [f.vx2, rise * 0.8 - f.vz2 * SIN]
      const tilt = Math.atan2(by, bx)
      for (const off of [-0.28, 0.28]) lights.air.add({ x: f.mx - Math.cos(tilt) * 0.95 - Math.sin(tilt) * off, y: y(f.mx, f.mz) + 0.75 + f.up - Math.sin(tilt) * 0.95 + Math.cos(tilt) * off, z: f.mz + 0.1, turn: tilt, w: 0.85, h: 0.1, shape: [SHAPE.streak, 0.8, 0.035, 0], hue: [0.55, 0.6, 0.68], alpha: Math.min(1, fast / 4) * 0.55, near: 0.2 })
    }
    this.extra?.()
  }
  /** 장면이 따로 얹는 빛 */
  extra: (() => void) | null = null

  /** 달린 자리에 남는 줄기 */
  gallop(t: number, hue: Hue = HUE.sleipnir) {
    const { lights, land, scene } = this
    for (let i = 1; i <= 9; i++) {
      const [a, b] = [track(scene.hero, t - i * 0.035, false), track(scene.hero, t - (i + 1) * 0.035, false)]
      const [dx, dz] = [a[0]! - b[0]!, a[1]! - b[1]!]
      if (Math.hypot(dx, dz) < 0.02) continue
      const [x, z] = [a[0]! + STAGE.x, a[1]! + STAGE.z]
      for (const up of [0.35, 0.8, 1.25]) lights.air.add({ x, y: land.height(x, z) + up, z: z - 0.1, turn: Math.atan2(-dz, dx), w: 0.5, h: 0.2, shape: [SHAPE.streak, 0.48, 0.12 * (1 - i / 11), 0], hue, alpha: 1 - i / 10, near: -0.3 })
    }
  }
  /** 땅에 선 빛기둥 */
  pillar(x: number, z: number, k: number) {
    const { lights, land, t } = this
    const y = land.height(x, z)
    const beat = 1 + 0.06 * Math.sin(t * 5)
    lights.ground.add({ x, y: y + 0.05, z, w: 1.6, h: 1.6, shape: [SHAPE.glow, 1.4, 1.6, 0], hue: GOLD, alpha: 0.6 * k * beat, near: 0.1 })
    lights.ground.add({ x, y: y + 0.06, z, w: 1.2, h: 1.2, shape: [SHAPE.ring, 0.95, 0.05, 0], hue: GOLD, alpha: 0.9 * k, near: 0.1 })
    const tall = 7 * k
    for (const [wide, alpha] of [[0.75, 0.16], [0.4, 0.2], [0.08, 0.6]] as const) lights.air.add({ x, y: y + tall * 1.1, z: z - 0.3, turn: Math.PI / 2, w: tall, h: wide * 1.6, shape: [SHAPE.streak, tall, wide * beat, 0], hue: GOLD, alpha: alpha * k, near: 0 })
  }
  beat(k: number) {
    return clamp(0.55 + 0.45 * Math.sin(k))
  }
}
