import type { RelicId } from '../data/relics'
import type { Run, RunEvent } from '../game/run'
import { EMBLEM_COLOR, TALL, type EmblemId } from './emblem'
import type { Ground, Sheets, Storm } from './gods'
import { METER } from './land'
import { DEEP, GOLD, RISE, SHAPE, SIGNS, span, type Hue, type Sign, type Spot } from './marks'
import { rng } from './models/clay'

/**
 * 유물의 힘이 나오는 순간의 빛. 누구의 힘인지는 빛깔(emblem.ts 의 EMBLEM_COLOR)과 꼴로 갈린다.
 * 규칙이 정한 일(충격파가 미는 데, 달빛이 떨어지는 데)은 규칙의 자리와 크기 그대로 그리고, 걸음과 치명타를 돕는 유물은 달리고 때릴 때 그 빛깔이 따라붙는다.
 * 묠니르의 번개는 토르의 것과 꼴이 같아 gods.ts 가 그린다. gods.ts 의 판에 담으므로 주인공과 적의 예고를 덮지 않는다.
 */

/** 허리띠의 주황은 번지면 주인공의 옷처럼 붉어진다: 창과 칸의 문양은 그대로 두고, 빛으로 켤 때만 노란 쪽으로 옮긴다 */
const LIT: Partial<Record<EmblemId, string>> = { megingjord: '#ff9433' }
/** 문양의 빛깔이 화면에 그대로 나오게 하는 빛의 세기. 마지막 셈(draw.ts 의 tone)이 빛을 눌러 옅게 만드는 것을 거꾸로 푼다. 빨강은 덜 푼다: 다 풀면 번진 빛에 빨강만 남아, 주황도 주인공의 옷처럼 붉어진다 */
const shine = (id: EmblemId) =>
  [1, 3, 5].map((i) => {
    const c = parseInt((LIT[id] ?? EMBLEM_COLOR[id]).slice(i, i + 2), 16) / 255
    const y = Math.min(i === 1 ? 0.86 : 0.93, c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    const [p, q, r] = [2.35 - 2.2 * y, 0.09 - 0.62 * y, -0.16 * y]
    return (-q + Math.sqrt(q * q - 4 * p * r)) / (2 * p) / 0.62
  }) as unknown as Hue
/** 묠니르는 토르의 금빛 그대로다 */
export const SHINE: Readonly<Record<EmblemId, Hue>> = { ...(Object.fromEntries((Object.keys(EMBLEM_COLOR) as EmblemId[]).map((id) => [id, shine(id)])) as Record<EmblemId, Hue>), mjolnir: GOLD, gloves: GOLD, chariot: GOLD, hook: GOLD }

/** 땅에 켜는 문양과 작은 그림의 빛깔: 제 빛깔을 띤 채 조금 희어야 푸른 땅 위에서 줄이 또렷하다 */
const BRIGHT = Object.fromEntries(Object.entries(SHINE).map(([id, hue]) => {
  const top = Math.max(...hue)
  return [id, hue === GOLD ? GOLD : hue.map((c) => c * 0.62 + (c / top) ** 0.33 * top * 0.38)]
})) as unknown as Record<EmblemId, Hue>

type Pen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'bezierCurveTo' | 'ellipse' | 'fill' | 'stroke'> & { lineWidth: number; lineCap: CanvasLineCap; fillStyle: unknown }
/** 문양 말고 힘의 자취로 쓰는 그림. 칸의 가운데가 0, 끝이 1이고 아래가 +y 다. 흰 줄과 회색 속으로 그린다 */
export const PRINTS: Record<'hoof' | 'feather' | 'apple' | 'wind', (g: Pen) => void> = {
  hoof(g) {
    g.lineWidth = 0.27
    g.beginPath()
    g.ellipse(0, 0.02, 0.46, 0.6, 0, 2.25, 0.9 + Math.PI * 2)
    g.stroke()
  },
  feather(g) {
    g.lineWidth = 0.08
    g.fillStyle = '#7d7d7d'
    g.beginPath()
    g.moveTo(0, 0.62)
    g.bezierCurveTo(-0.5, 0.3, -0.4, -0.5, 0.12, -0.88)
    g.bezierCurveTo(0.46, -0.4, 0.4, 0.3, 0, 0.62)
    g.fill()
    g.stroke()
    g.beginPath()
    g.moveTo(-0.04, 0.9)
    g.bezierCurveTo(0, 0.3, 0.02, -0.2, 0.1, -0.7)
    g.stroke()
  },
  apple(g) {
    g.lineWidth = 0.12
    g.fillStyle = '#6c6c6c'
    g.beginPath()
    g.moveTo(0, -0.24)
    g.bezierCurveTo(-0.24, -0.5, -0.78, -0.42, -0.74, 0.12)
    g.bezierCurveTo(-0.7, 0.6, -0.34, 0.86, 0, 0.72)
    g.bezierCurveTo(0.34, 0.86, 0.7, 0.6, 0.74, 0.12)
    g.bezierCurveTo(0.78, -0.42, 0.24, -0.5, 0, -0.24)
    g.fill()
    g.stroke()
    g.beginPath()
    g.moveTo(0, -0.26)
    g.bezierCurveTo(0.02, -0.5, 0.08, -0.62, 0.16, -0.74)
    g.stroke()
    g.fillStyle = '#fff'
    g.beginPath()
    g.ellipse(0.42, -0.68, 0.26, 0.12, -0.4, 0, Math.PI * 2)
    g.fill()
  },
  /** 한 점을 감아 도는 바람: 두 끝이 가는 줄기 여럿. 오른쪽(+x)을 가운데로 벌어지고, 앞선 끝(+y)이 굵다 */
  wind(g) {
    g.fillStyle = '#fff'
    for (const [r, from, to, wide] of [[0.98, -0.75, 0.95, 0.05], [0.87, -1.2, 0.35, 0.038], [0.8, -0.2, 1.25, 0.05], [0.69, -0.95, 0.8, 0.034], [0.6, 0.1, 1.05, 0.03], [0.93, 1.1, 1.45, 0.02], [0.74, -1.5, -1.05, 0.02]] as const) {
      g.beginPath()
      for (let i = 0; i <= 48; i++) {
        const [k, side] = i <= 24 ? [i / 24, 1] : [(48 - i) / 24, -1]
        const a = from + (to - from) * k
        const at = r + side * wide * Math.sin(Math.PI * k ** 1.8)
        g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * at, Math.sin(a) * at)
      }
      g.fill()
    }
  },
}

/** 헤르메스의 깃털: 풀빛을 조금만 띤 흰빛이다. 푸르면 잎사귀로 보인다 */
const PLUME = BRIGHT.hermes.map((c) => c * 0.25 + 1.3) as unknown as Hue

/** 달빛 여럿이 한꺼번에 떨어질 때 다음 줄기가 늦는 시간 (초). 규칙은 모두 한 걸음에 친다 */
const NEXT = 0.035
/** 문양 판의 아르테미스에서 보름달의 반지름과, 달의 가운데가 칸의 가운데보다 위에 있는 거리가 칸의 반에서 차지하는 몫. 세로로 늘인 것(TALL)은 되돌려 놓고 잰다 */
const FULL_MOON = { r: 0.66, up: 0.074 }
/** 치명타 하나에 터지는 별을 한 걸음에 그리는 수, 그 가운데 사과가 튀는 수: 떼를 베면 한꺼번에 여럿 난다 */
const STARS = 6
const APPLES = 2
/** 별이 맞은 적에게서 등 쪽으로 물러난 거리와, 주인공에게서 적어도 떨어진 거리 (미터): 베기가 지나는 데(1.25)를 벗어난다 */
const BACK = 0.5
const CLEAR = 1.95
/** 아이기스의 올빼미가 서는 데 (주인공의 발치에서 [옆, 앞] 미터). 방금 벤 쪽에서 가장 먼 데를 골라, 베기에 묻히지도 베기를 묻지도 않는다 */
const PERCH = [[0, 1.75], [-2.05, 0.25], [2.05, 0.25]] as const
/** 아이기스의 충격파가 나서는 자리: 방패로 두른 데부터 밀고 나간다. 안쪽은 주인공이 베는 자리다 */
const SHIELD = 0.62
/** 말굽 자국이 찍히는 간격과 남는 시간 (미터, 초), 달리는 말이 다시 나오기까지 (초) */
const STRIDE = 0.55
const PRINT = 1
const HORSE = 2.2
/** 말이 나오기까지 쉬지 않고 달린 거리와, 주인공에게서 화면의 위쪽으로 비켜 선 거리 (미터) */
const WARM = 1.6
const BESIDE = 1.1
const WIND = SIGNS.indexOf('wind')
/** 토르가 되는 순간 두 문양이 주인공의 양옆으로 비켜 뜨는 거리 (미터) */
const PAIR = 2.1
/** 베는 날의 바깥 테(feel.ts)가 규칙의 닿는 거리에서 더 나가는 만큼 (미터): 헤르메스의 바람은 그 테 바로 밖에서 돈다. GALE 은 문양 판의 바람에서 가장 바깥 줄기의 반지름이 칸의 반에서 차지하는 몫 */
const EDGE = 0.3
export const GALE = 0.87
/** 깃털이 떨어지는 간격과 날리는 시간 */
const SHED = 0.8
const FLOAT = 0.85

interface Bit {
  x: number
  y: number
  z: number
  t: number
  /** 자국은 향한 각, 깃털은 도는 빠르기와 처음 각 */
  a: number
}

export class Powers {
  private t = 0
  private was?: { x: number; z: number }
  /** 달리는 정도 (0~1)와 달리는 쪽. 멈추면 천천히 잦아든다 */
  private pace = 0
  private way = { x: 1, z: 0 }
  private far = 0
  private printed = 0
  private shed = 0
  private horse = 0
  /** 방금 벤 쪽 */
  private cut = -Math.PI / 2
  /** 쉬지 않고 달린 거리 */
  private straight = 0
  private prints: Bit[] = []
  private feathers: Bit[] = []
  /** 마지막으로 얻은 유물의 문양 */
  private sign?: ReturnType<Storm['show']>
  private readonly dice = rng(297)

  constructor(
    private readonly land: Ground,
    private readonly storm: Storm,
  ) {}

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다 */
  update(run: Run, events: readonly RunEvent[], dt: number) {
    this.t += dt
    let [moons, stars] = [0, 0]
    for (const e of events) {
      if (e.type === 'ring') this.aegis(run, e)
      else if (e.type === 'moon') this.artemis(e, moons++ * NEXT)
      else if (e.type === 'hit' && e.crit && run.relics.idun && stars < STARS) this.idun(run, e, stars++)
      else if (e.type === 'swing') {
        this.cut = e.a
        if (run.relics.hermes) this.gust(e)
      }
      // 단련은 한 걸음에 두 단계를 올리며 사건도 둘을 낸다: 얻는 장면은 하나다
      else if (e.type === 'relic' && events.find((o) => o.type === 'relic' && o.id === e.id) === e) this.gain(run, e.id)
      else if (e.type === 'down' || e.type === 'revive' || e.type === 'travel') this.clear()
    }
    this.move(run, dt)
  }
  clear() {
    this.prints = []
    this.feathers = []
    this.pace = 0
    this.was = undefined
  }

  /** 유물을 고른 순간: 그 유물의 빛이 하늘에서 주인공에게 내리고, 문양이 머리 위에 크게 떴다가 몸으로 스며든다. 메긴교르드는 고르면 곧 토르가 되므로 그 장면이 맡는다 */
  private gain(run: Run, id: RelicId) {
    if (!(SIGNS as readonly string[]).includes(id) || id === 'megingjord') return
    const { x, z } = this.land.at(run.hero.x, run.hero.y)
    const hue = SHINE[id as EmblemId]
    this.storm.pillar(x, z, 1.25, 1.1, hue)
    // 잇달아 얻으면(첫 무리를 이기면 0.35초마다 하나씩) 앞의 문양은 바로 걷는다: 같은 자리라 뒤의 것에 덮였다가, 그 판이 옅어지면 다시 비친다
    if (this.sign) this.storm.clear(this.sign)
    this.sign = this.storm.show(id as Sign, 1.5, 1.9, hue, BRIGHT[id as EmblemId])
    this.storm.shock(x, z, 5, 0.7, 0.9, hue)
    this.storm.embers(x, z, 1.8, 18, hue, 1.3)
  }

  /** 메긴교르드: 토르가 되는 순간, 힘의 허리띠가 주황빛으로 조여들며 벼락을 불러들인다. 방금 얻은 허리띠와 지녀 온 묠니르가 양옆에 떴다가 한 몸으로 모여들어, 둘이 만나 토르가 되었음을 알린다 */
  belt(x: number, z: number) {
    const hue = SHINE.megingjord
    for (const [id, side] of [['megingjord', -PAIR], ['mjolnir', PAIR]] as const) this.storm.show(id, 1.15, 1.05, SHINE[id], BRIGHT[id], { over: 0.5, side })
    this.storm.add(0.55, (to, k) => {
      for (const [i, late] of [0, 0.16, 0.32].entries()) {
        const c = Math.min(1, Math.max(0, (k - late) / 0.68))
        const [r, gone] = [0.55 + 3.6 * (1 - c) ** 1.6, k < late ? 0 : 1 - Math.max(0, c - 0.85) / 0.15]
        to.ground.add({ ...this.storm.on(x, z, 0.5 + i * 0.3), w: r + 0.6, h: r + 0.6, shape: [SHAPE.ring, r, 0.26 - i * 0.05, 0], hue, alpha: gone, near: 0.8 })
      }
    })
  }

  /** 아이기스: 규칙이 미는 데까지 파란 충격파가 밀고 나가고, 베지 않는 쪽 땅에 올빼미가 켜진다. 토르가 되면 땅의 문양은 토르의 것이다 */
  private aegis(run: Run, e: { x: number; y: number; r: number }) {
    const { x, z } = this.land.at(e.x, e.y)
    this.storm.shock(x, z, e.r * METER, 0.36, 0.55, SHINE.aegis, 0, SHIELD)
    if (run.hasClass('thor')) return
    const [u, v] = [Math.cos(this.cut), Math.sin(this.cut)]
    const near = (at: readonly [number, number]) => (at[0] * u + at[1] * v) / Math.hypot(...at)
    const [side, front] = [...PERCH].sort((a, b) => near(a) - near(b))[0]!
    this.storm.sign('aegis', x + side, z, 1, 0.7, BRIGHT.aegis, front)
  }

  /** 아르테미스: 규칙이 치는 넓이만큼 달빛이 내리꽂히고, 그 땅에 사슴이 뛰는 보름달이 뜬다 */
  private artemis(e: { x: number; y: number; r: number }, wait: number) {
    const { x, z } = this.land.at(e.x, e.y)
    const r = e.r * METER
    const hue = SHINE.artemis
    this.storm.pillar(x, z, r * 0.8, 0.7, hue, wait)
    const at = this.storm.on(x, z, 0.06)
    this.storm.add(1, (to, k) => {
      const [gone, size] = [1 - k ** 3, r / FULL_MOON.r]
      to.ground.add({ ...at, w: r * 2, h: r * 2, shape: [SHAPE.glow, 1.4, r * 2, 0], hue, alpha: 0.55 * gone, near: 0.35 })
      // 달의 가운데와 둥근 테가 규칙이 친 자리에 놓인다
      to.ground.add({ ...at, z: at.z + size * FULL_MOON.up, w: size, h: size / TALL, shape: [SHAPE.emblem, SIGNS.indexOf('artemis'), size, k < 0.1 ? 0.5 + k * 5 : gone], hue, alpha: gone, near: 0.45 })
    }, wait)
  }

  /** 이둔: 치명타가 난 자리에 금빛 별이 터지고 사과가 튀어 오른다. 별은 맞은 적의 등 쪽에서 주인공의 반대쪽으로 길게 터져, 그 앞을 지나는 베기를 묻지 않는다 */
  private idun(run: Run, e: { x: number; y: number; big: boolean }, nth: number) {
    // 사건은 규칙이 몸의 가운데로 치는 자리(발에서 6 위)를 알려 준다
    const { x, z } = this.land.at(e.x, e.y + 6)
    const hero = this.land.at(run.hero.x, run.hero.y)
    const far = Math.hypot(x - hero.x, z - hero.z) || 1
    const [dx, dz] = [(x - hero.x) / far, (z - hero.z) / far]
    // 앞(화면 아래)의 적에게서는 낮게 터진다: 높으면 화면에서는 주인공의 발치로 되돌아온다
    const back = Math.max(BACK, CLEAR - far)
    const at = this.storm.on(x + dx * back, z + dz * back, 1.05 - 0.9 * Math.max(0, dz))
    const away = Math.atan2(-dz * DEEP, dx)
    const [big, turn, hue] = [e.big ? 1.3 : 1, (this.dice() - 0.5) * 0.5, SHINE.idun]
    this.storm.add(0.42, (to, k) => {
      const [out, a] = [big * (0.55 + 0.55 * (1 - (1 - Math.min(1, k * 3)) ** 2)), 1 - k ** 3]
      const near = this.storm.under(at, 2.4)
      to.air.add({ ...at, w: 0.9 * big, h: 0.9 * big, shape: [SHAPE.glow, 1.7, 0.9 * big, 0], hue, alpha: 0.8 * (1 - k), near })
      for (let i = 0; i < 4; i++) {
        const long = out * (i % 2 ? 0.62 : 1) * (1 - k * 0.35)
        const wide = 0.15 * big * (1 - k * 0.85)
        const dir = turn + (i * Math.PI) / 4
        const lean = 0.6 * long * Math.cos(dir - away)
        to.air.add({ ...at, x: at.x + Math.cos(dir) * lean, y: at.y + (Math.sin(dir) * lean) / RISE, turn: dir, w: long, h: wide * 1.8, shape: [SHAPE.streak, long, wide, 0], hue, alpha: a, near })
      }
    })
    if (nth >= APPLES) return
    const side = this.dice() < 0.5 ? -1 : 1
    this.storm.add(0.75, (to, k) => {
      const p = { x: x + side * (0.2 + k * 0.7), y: at.y + 0.3 + 2.3 * k - 2 * k * k, z }
      const size = 0.46 * big * Math.min(1, 0.4 + k * 5)
      to.air.add({ ...p, w: size * 0.95, h: size * 0.95, shape: [SHAPE.shade, 0, 0, 0], hue, alpha: 0.75 * (1 - k ** 4), near: this.storm.under(p, 2.3) })
      to.air.add({ ...p, turn: side * -k * 0.9, w: size, h: -size, shape: [SHAPE.emblem, SIGNS.indexOf('apple'), size, 1 - k ** 4 * 0.7], hue: BRIGHT.idun, alpha: 1 - k ** 4, near: this.storm.under(p, 2.4) })
    }, 0.05)
  }

  /** 헤르메스: 휘두를 때마다 날의 바깥 테를 스치며 풀빛 바람이 감아 돈다. 날과 같은 가슴 높이에 뜨고, 날은 feel.ts 가 그 위에 그린다 */
  private gust(e: { x: number; y: number; a: number; r: number }) {
    const { x, z } = this.land.at(e.x, e.y)
    const at = this.storm.on(x, z, 0.86)
    this.storm.add(0.42, (to, k) => {
      const [size, spin] = [(e.r * METER + EDGE + 0.15 + 0.35 * k) / GALE, e.a - 0.5 + 1.1 * (1 - (1 - k) ** 2)]
      to.ground.add({ ...at, turn: spin, w: size, h: size, shape: [SHAPE.emblem, WIND, size, 1 - k * 0.7], hue: SHINE.hermes, alpha: 1 - k ** 3, near: 1.4 })
    })
  }

  // ===== 달릴 때 =====
  private move(run: Run, dt: number) {
    const at = this.land.at(run.hero.x, run.hero.y)
    const [dx, dz] = this.was ? [at.x - this.was.x, at.z - this.was.z] : [0, 0]
    this.was = at
    const d = Math.hypot(dx, dz)
    const on = run.hero.moving && run.down <= 0 && d > 1e-4 && d < 1
    this.pace += ((on ? 1 : 0) - this.pace) * (1 - Math.exp(-dt * (on ? 8 : 5)))
    this.horse -= dt
    for (const b of [...this.prints, ...this.feathers]) b.t += dt
    this.prints = this.prints.filter((p) => p.t < PRINT)
    this.feathers = this.feathers.filter((p) => p.t < FLOAT)
    this.straight = on ? this.straight + d : Math.max(0, this.straight - dt * 8)
    if (!on) return
    const k = 1 - Math.exp(-dt * 10)
    this.way = { x: this.way.x + (dx / d - this.way.x) * k, z: this.way.z + (dz / d - this.way.z) * k }
    this.far += d
    if (run.relics.sleipnir) this.gallop(at, dx / d, dz / d)
    if (run.relics.hermes && this.far - this.shed > SHED) {
      this.shed = this.far
      const side = this.dice() < 0.5 ? -1 : 1
      this.feathers.push({ x: at.x - this.way.x * 0.4 - this.way.z * side * 0.3, y: 0.2 + this.dice() * 0.4, z: at.z - this.way.z * 0.4 + this.way.x * side * 0.3, t: 0, a: this.dice() * 6 })
    }
  }

  /** 슬레이프니르: 여덟 다리로 내달린 자국이 보랏빛으로 남고, 달리는 동안 말의 넋이 곁을 앞질러 달려 나간다 */
  private gallop(at: { x: number; z: number }, x: number, z: number) {
    const a = Math.atan2(z, x)
    if (this.far - this.printed > STRIDE * 3) this.printed = this.far - STRIDE
    while (this.far - this.printed >= STRIDE) {
      this.printed += STRIDE
      for (const side of [-1, 1]) {
        const back = 0.35 + (side > 0 ? 0.26 : 0)
        this.prints.push({ x: at.x - x * back - z * side * 0.24, y: 0, z: at.z - z * back + x * side * 0.24, t: 0, a })
      }
    }
    if (this.horse > 0 || this.straight < WARM) return
    this.horse = HORSE
    const [dir, from] = [x < 0 ? -1 : 1, { x: at.x - x * 0.8, z: at.z - z * 0.8 - BESIDE }]
    this.storm.add(1.1, (to, k) => {
      const seen = Math.min(1, k * 7) * (1 - k ** 4)
      // 잔상 둘이 뒤따라야 서 있는 그림이 아니라 달리는 말로 보인다
      for (const [late, alpha] of [[0.7, 0.25], [0.35, 0.45], [0, 1]] as const) {
        const go = 7.4 * k - late
        const p = this.storm.on(from.x + x * go, from.z + z * go, 1.3 + 0.16 * Math.abs(Math.sin(k * 10)))
        to.air.add({ ...p, w: dir * 1.3, h: -1.3, shape: [SHAPE.emblem, SIGNS.indexOf('sleipnir'), 1.3, k < 0.6 ? 1 : 1 - (k - 0.6)], hue: late ? SHINE.sleipnir : BRIGHT.sleipnir, alpha: alpha * seen, near: this.storm.under(p, 1.4) })
      }
    })
  }

  /** 켜져 있는 빛: 떨어진 유물의 기둥 · 자국 · 바람 · 깃털 · 끌려오는 구슬. body 는 그려진 주인공이 선 자리다 */
  draw(to: Sheets, run: Run, body: Spot) {
    // 땅에 떨어진 유물은 멀리서도 보이게 하늘까지 금빛 기둥이 선다
    for (const g of run.gems) {
      if (!g.relic) continue
      const at = this.land.at(g.x, g.y)
      this.storm.tower(to, this.storm.on(at.x, at.z, 0.05), 0.42, 0.3 + 0.05 * Math.sin(this.t * 5), { hue: GOLD, alpha: 0.9 }, 1)
    }
    for (const p of this.prints) {
      const k = p.t / PRINT
      const at = this.storm.on(p.x, p.z, 0.06)
      to.ground.add({ ...at, w: 0.62, h: 0.62, shape: [SHAPE.glow, 1.4, 0.62, 0], hue: SHINE.sleipnir, alpha: 0.42 * (1 - k), near: 0.3 })
      to.ground.add({ ...at, turn: p.a + Math.PI / 2, w: 0.3, h: 0.36, shape: [SHAPE.emblem, SIGNS.indexOf('hoof'), 0.3, 1 - k * 0.6], hue: BRIGHT.sleipnir, alpha: 1 - k ** 2, near: 0.35 })
    }
    for (const f of this.feathers) {
      const k = f.t / FLOAT
      const p = this.storm.on(f.x - this.way.x * k * 0.5, f.z, f.y + k * 1.1)
      to.air.add({ ...p, turn: f.a + Math.sin(f.t * 7) * 0.7, w: 0.3, h: 0.3, shape: [SHAPE.emblem, SIGNS.indexOf('feather'), 0.3, 1 - k * 0.4], hue: PLUME, alpha: 1 - k ** 3, near: this.storm.under(p, 1.4) })
    }
    if (this.pace > 0.05 && run.relics.hermes) this.wind(to, body)
    if (run.relics.sleipnir) this.pull(to, run, body)
  }

  /** 헤르메스: 달리는 동안 발밑에 바람이 감아 돌고, 몸의 뒤로 풀빛 줄기가 길게 갈라진다 */
  private wind(to: Sheets, body: Spot) {
    const { x: dx, z: dz } = this.way
    const hue = SHINE.hermes
    for (let i = 0; i < 9; i++) {
      const [up, side] = [0.12 + i * 0.17, (i % 2 ? 1 : -1) * (0.18 + ((i * 5) % 4) * 0.09)]
      const long = this.pace * (1.5 + ((i * 7) % 5) * 0.42) * (0.85 + 0.15 * Math.sin(this.t * 19 + i * 2.3))
      const a = { x: body.x - dx * 0.2 - dz * side, y: body.y + up, z: body.z - dz * 0.2 + dx * side }
      const b = { x: a.x - dx * long, y: a.y + Math.sin(this.t * 11 + i) * 0.1, z: a.z - dz * long }
      const { half, ...at } = span(a, b)
      if (half > 0.05) to.air.add({ ...at, w: half, h: 0.12, shape: [SHAPE.streak, half, 0.045, 1], hue, alpha: 0.95 * this.pace, near: this.storm.under(at, 1.2) })
    }
    const at = this.storm.on(body.x, body.z, 0.1)
    for (const [size, turn] of [[0.74, this.t * 9], [0.56, this.t * 9 + 2.6]] as const)
      to.ground.add({ ...at, turn, w: size, h: size, shape: [SHAPE.emblem, WIND, size, 1], hue, alpha: 0.9 * this.pace, near: 0.4, mine: true })
  }

  /** 슬레이프니르: 멀리서 끌려오는 구슬이 보랏빛 꼬리를 끈다 */
  private pull(to: Sheets, run: Run, body: Spot) {
    let n = 0
    for (const g of run.gems) {
      const d = Math.hypot(g.x - run.hero.x, g.y - run.hero.y)
      if (g.relic || d < 8 || d > 46 * (1 + 0.4 * (run.pw.sleipnir ?? 0)) || n++ >= 16) continue
      const { x, z } = this.land.at(g.x, g.y)
      const a = this.storm.on(x, z, 0.22)
      const [ux, uz] = [(x - body.x) / (d * METER), (z - body.z) / (d * METER)]
      const long = Math.min(1.5, 0.25 + d * METER * 0.45)
      const { half, ...at } = span(a, { x: x + ux * long, y: a.y, z: z + uz * long })
      if (half > 0.03) to.air.add({ ...at, w: half, h: 0.14, shape: [SHAPE.streak, half, 0.07, 1], hue: SHINE.sleipnir, alpha: 0.9, near: 0.24 })
    }
  }
}
