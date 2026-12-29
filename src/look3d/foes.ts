import * as THREE from 'three'

import { FIST_RULE } from '../data/fist'
import type { FoeKind } from '../data/world'
import { HOP } from '../game/blows'
import type { Air } from '../game/fist-cue'
import { HERO_R, type Foe, type Run, type RunEvent } from '../game/run'
import { DASH } from './danger'
import type { Batch, Painter } from './draw'
import { REACHED, whose } from './feel'
import type { Baked } from './models/clay'
import { METER, type Land } from './land'
import { DEEP, GOLD, RISE as TALL, SHAPE, type Hue, type Lights } from './marks'
import { CHEST } from './models/wild'

/** 규칙의 적을 짚탈로 그린다. 규칙은 자리만 알려 주므로 보는 쪽 · 걸음 · 흔들림은 움직인 자취에서 만든다 */

export const MASKS = ['goat', 'wolf', 'birch', 'troll', 'crouch', 'eliteGoat', 'eliteTroll', 'leafMask'] as const
export type Mask = (typeof MASKS)[number]
/** 그림보다 작게: 규칙의 몸보다 두 배 넘게 커서 그대로는 서로 파묻힌다 */
const SIZE = 0.65
/** 유물을 지니지 않은 정예는 큰 염소다 */
const LOOK: Record<Exclude<FoeKind, 'boss' | 'bear'>, { mask: Mask; size: number }> = {
  grunt: { mask: 'goat', size: 1 },
  runner: { mask: 'wolf', size: 1 },
  shooter: { mask: 'birch', size: 1 },
  brute: { mask: 'troll', size: 1.05 },
  elite: { mask: 'goat', size: 1.75 },
  bat: { mask: 'leafMask', size: 1 },
}
/** 유물을 삼킨 정예. 무리마다 다르다 */
const SWOLLEN = [
  { mask: 'eliteGoat', size: 1.25 },
  { mask: 'eliteTroll', size: 1.25 },
] as const
/** 아직 빚는 중일 때 대신 세우는 탈. 적지 않은 것은 염소다 */
const STAND_IN: Partial<Record<Mask, Mask>> = { crouch: 'wolf', eliteTroll: 'troll' }
/** 쓰러질 때 풀리는 버릇 (draw.ts 점 셰이더) */
const UNDO: Record<Mask, number> = { goat: 0, eliteGoat: 0, leafMask: 1, wolf: 1, crouch: 1, birch: 2, troll: 3, eliteTroll: 3 }
/** 잎 탈이 나는 높이 (미터) */
const HOVER = 0.55
/** 스칠 길이면 이만큼(초) 앞에서 솟구쳤다가 내려꽂힌다. 솟는 높이와 내려가는 높이 (미터) */
const DIVE = { ahead: 0.5, rise: 0.5, drop: 0.12 }
/**
 * 벼르고 치는 몸짓. 규칙이 벼르는 동안(Foe.blow) 뒤로 젖혔다가 끝의 down 초에 덮친다: 때리지 않을 때는 때리는 몸짓도 없다.
 * lean 은 젖히고 숙이는 각, thrust 는 물러났다 내미는 거리(미터), press 는 늘어났다 눌리는 몫이다
 */
const STRIKE = {
  small: { down: HOP, lean: [0.6, 0.55], thrust: [0.2, 0.06], press: [0.12, 0.1] },
  big: { down: 0.1, lean: [0.55, 0.62], thrust: [0.22, 0.22], press: [0.2, 0.12] },
} as const
/** 내달리는 것은 뛰어오르고(미터), 그동안 떼의 앞에 그린다: 떼에 파묻히면 맞고도 누가 들이받았는지 모른다. ahead 는 카메라 쪽으로 당기는 깊이다 (미터, 화면의 자리와 그림자는 그대로다) */
const POUNCE = { high: 0.3, ahead: 1 }
/** 덮친 채로 멈춰 있는 시간과 몸을 일으키는 시간 (초) */
const HELD = 0.07
const RISE = 0.28
/** 벼르다 끊긴 몸이 풀리는 시간 (초). 유물을 고르고 나면 곧바로 다시 벼르는데, 그 몸짓에 바로 맞추면 젖혔던 몸이 한 장 만에 선다 */
const LOOSE = 0.15
/** 벼르고 치는 규칙을 끈 판: 닿은 적이 들이받는 박자와, 덩치가 몸을 세웠다 내리누르는 박자 (초) */
const BUTT = 0.6
const REAR = 1.2
/** 다 흩어져 사라지기까지 (초). draw.ts 의 점 셰이더가 이 안에 사그라뜨린다 */
const SCATTER = 1.2
/** 쓰러진 것의 밝기 */
const FALLEN = 0.62
/** 쓰러지는 순간: 흩어지기 전에 하얗게 부풀어 있는 시간 (초) */
const POP = 0.05
/** 맞고 움찔하는 시간 (초). 규칙의 번쩍임과 같다 */
const FLASH = 0.14
/** 베기에 맞은 몸: 하얗게 번쩍이는 시간, 홱 밀리는 시간, 돌아오는 시간 (초) */
const WHITE = 0.15
const PUSH = 0.025
const BACK = 0.24
/** 밀려나는 거리 (미터): 닿음 · 치명타 */
const SHOVE = { hit: 0.24, crit: 0.4 }
const MAX = 320

/**
 * 메긴교르드에 맞아 날아가는 몸 (#304). 자리는 규칙이 옮긴다(run.fist.air): 0.25초에 2m를 날고 0.4초 눕는다. 높이와 각은 규칙이 센 때 s(던져진 뒤의 초)로만 셈한다: 1초를 몇 장으로 나눠도 같다.
 * 옆으로 멎은 뒤에도 떠 있다가 눕는 동안에 마저 내려온다: 함께 내리면 0.3m밖에 못 떠, 날지 않고 미끄러진다
 */
const FLIGHT = {
  /** 땅에 닿는 때 (초)와 떨어지는 힘의 반 (m/s²). [바탕, 저마다 더하는 것] */
  lands: [0.52, 0.1], fall: 21,
  /** 던져지는 장에 벌써 넘어가 있는 각과, 1초에 더 넘어가는 각 (라디안) */
  tip: 0.3, spin: [4, 3.4],
  /** 넘어갈 때 도는 가운데의 높이 (몸 크기의 몫) */
  core: 0.75,
  /** 날아온 놈에 부딪힌 몸이 눕는 시간과, 누운 몸이 서는 시간 (초) */
  trip: 0.1, rise: 0.15,
} as const
/** 날아간 몸 뒤의 흰 줄 둘 (미터). 이야기 영상(story/film.ts)의 것이다: up 넘게 떠 있는 동안, 주인공의 위아래(옆으로 clear 안)가 아닌 데서만 긋는다. 던져진 자리에서 gone 넘게 간 다음부터다: 벽에 막힌 몸은 제자리에서 솟으니, 그으면 안 간 길을 날아온 것으로 보인다. rise 는 줄을 눕힐 때 적어도 이만큼 오르는 것으로 치는 빠르기 (m/s) */
const TRAIL = { up: 0.2, gone: 0.5, clear: 1.8, back: 0.95, apart: 0.28, high: 0.75, alpha: 0.55, rise: 1.5 }
const DUSK: Hue = [0.55, 0.6, 0.68]
/** 주인공보다 화면 아래에 있는 큰 몬스터와 나는 몸을 키 1m마다 뒤로 물리는 깊이 (미터): 그대로 두면 주인공을 덮고, 통째로 물리면 발이 땅에 묻힌다 */
const SINK = 1.22
/** 화면 밖에 섰어도 그리는 데 (미터): 왼쪽 바깥에 선 것은 그림자가 들고, 아래 바깥에 선 것은 머리가 걸친다 */
const SPILL = { left: 3.5, down: 4.5 }
const SPILL_CORE = { left: 5.2, down: 7.5 }

interface Body {
  id: number
  mask: Mask
  size: number
  x: number
  z: number
  yaw: number
  /** 걸음: 움직인 거리만큼 나아간다 */
  step: number
  /** 지금 빠르기 (미터/초, 천천히 따라간다) */
  speed: number
  age: number
  /** 저마다 다른 버릇 (0~1) */
  own: number
  flies: boolean
  relic: boolean
  /** 삼킨 것이 토르의 유물인가 */
  gift: boolean
  /** 책의 마지막 조각을 가슴에 박고 온 큰 몬스터인가 */
  core: boolean
  /** 맞고 움찔하는 정도 (0~1)와, 규칙이 마지막으로 알린 번쩍임 */
  flash: number
  told: number
  /** 날이 닿은 뒤로 흐른 시간과 밀려난 쪽 · 거리 (미터) */
  hit: number
  shove: { x: number; z: number }
  /** 휘두른 날이 닿기까지 남은 시간과, 닿으면 밀려날 쪽 · 거리 */
  due: number
  next: { x: number; z: number }
  /** 앞으로 숙인 정도 (라디안, 뒤로 젖히면 음수) */
  lean: number
  /** 앞으로 내민 몸 (미터) */
  thrust: number
  /** 닿아서 싸운 시간 */
  fight: number
  /** 규칙이 쳤다고 한 뒤로 흐른 시간과, 벼르며 보는 쪽 */
  dealt: number
  aim: number
  /** 지금 벼르는 것과, 벼르기 시작할 때 주인공이 있던 자리 */
  blow?: Foe['blow']
  from: { x: number; y: number }
  /** 벼르다 끊긴 몸이 풀리는 데 남은 시간 (초) */
  loose: number
  /** 벼르고 치는 몸이 눌린 몫 (젖히면 늘어나 음수, 덮치면 납작해져 양수)과 뛰어오른 높이 (미터) */
  press: number
  leap: number
  /** 버티고 선 정도 (0~1): 벼르는 동안에는 맞아도 하얘지기만 하고 밀리거나 꺾이지 않는다 */
  brace: number
  /** 내려꽂히는 정도 (0~1) */
  dive: number
  /** 마지막으로 던져진 것: 그 뒤로 규칙이 센 때, 가는 쪽, 던져질 때의 높이와 각. 부딪혀 넘어진 것(trip)은 뜨지 않는다 */
  toss?: { s: number; dx: number; dz: number; up: number; lift: number; roll: number; trip: boolean }
  /** 규칙이 마지막으로 던진 자리 */
  spot?: { x: number; z: number }
  /** 지금 뜬 높이 (미터)와 가는 쪽으로 넘어간 각 (라디안) */
  up: number
  roll: number
}

/** 던져진 뒤 땅에 닿기까지 (초) */
const lands = ({ own }: Body) => FLIGHT.lands[0] + FLIGHT.lands[1] * own
/** 짧은 쪽으로 k 만큼 돌린다 */
const turnTo = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k

/** 흰 줄이 세상이 선 동안 다 옅어지는 시간과, 다시 돌 때 돌아오는 시간 (초) */
const STREAK = { gone: 0.2, back: 0.1 }

export class Troupe {
  private readonly bodies = new Map<number, Body>()
  /** 쓰러져 흩어지는 몸: 흐른 시간과, 벼르다 쓰러졌나 */
  private readonly fallen: (Body & { t: number; wound: boolean })[] = []
  private readonly batches: Partial<Record<Mask, Batch>> = {}
  private readonly shades: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()
  /** 방금 놓은 몸의 가슴 */
  private readonly heart = new THREE.Vector3()
  private readonly tip = { turn: new THREE.Quaternion(), axis: new THREE.Vector3(), off: new THREE.Vector3() }
  private home = { x: 0, z: 0 }
  /** 날아가는 몸 뒤의 흰 줄이 보이는 정도 (0~1): 세상이 선 동안에는 옅어져 없다. 그대로 두면 긁힌 자국으로 보인다 */
  private streak = 1
  /** 산 큰 몬스터의 가슴: 거기 박힌 조각을 그리는 쪽이 draw 뒤에 읽는다. 없거나 화면 밖이면 null 이다. back 은 그 가슴이 뒤로 물려 그려진 깊이 (미터, 안 물리면 0): 거기 놓는 것도 그만큼 물려야 앞에 선 것 위로 뜨지 않는다 */
  core: { x: number; y: number; z: number; back: number } | null = null

  constructor(
    private readonly painter: Painter,
    private readonly land: Land,
  ) {
    this.o.rotation.order = 'YXZ'
    // 발밑 그늘: 떠 보이지 않게 땅에 까는 어두운 얼룩
    this.shades = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40,
        vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec2 v; void main(){ gl_FragColor = vec4(0., 0., 0., .72 * smoothstep(0., 1., 1. - min(1., length(v)))); }',
      }),
      MAX,
    )
    this.shades.frustumCulled = false
    this.shades.renderOrder = 2
    painter.add(this.shades)
  }

  /** 다 빚은 탈을 들인다. 정예의 탈은 늦게 온다 */
  join(mask: Mask, baked: Baked) {
    this.batches[mask] = this.painter.batch(baked, 'foe', mask.startsWith('elite') ? 24 : MAX, true)
  }

  private enter(f: Foe, x: number, z: number, hero: { x: number; z: number }): Body {
    const own = (f.id * 0.618) % 1
    const look = f.core ? SWOLLEN[0] : f.relic || f.gift ? SWOLLEN[(f.pack ?? 0) % 2]! : LOOK[f.kind as Exclude<FoeKind, 'boss' | 'bear'>]
    const body: Body = { id: f.id, mask: look.mask, size: look.size * SIZE * (0.9 + own * 0.22) * (f.core ? FIST_RULE.bulk : 1), x, z, yaw: Math.atan2(hero.x - x, hero.z - z), step: own * 10, speed: 0, age: 0, own, flies: f.kind === 'bat', relic: !!f.relic || !!f.gift || !!f.core, gift: !!f.gift, core: !!f.core, flash: 0, told: 0, hit: 9, shove: { x: 0, z: 0 }, due: 0, next: { x: 0, z: 0 }, lean: 0, thrust: 0, fight: 0, dealt: 9, aim: 0, from: { x: 0, y: 0 }, loose: 0, press: 0, leap: 0, brace: 0, dive: 0, up: 0, roll: 0 }
    this.bodies.set(f.id, body)
    return body
  }

  /** 규칙이 dt 초 나아간 뒤의 모습으로 옮긴다. 세상이 멈춘 동안에도 fall 초만큼 맞은 것은 마저 돌아오고 쓰러진 것은 마저 흩어진다: 하얗게 선 채로 굳으면 유물을 얻는 주인공을 가린다 */
  update(run: Run, events: RunEvent[], dt: number, foes: readonly Foe[] = run.foes, fall = dt) {
    const hero = (this.home = this.land.at(run.hero.x, run.hero.y))
    this.streak = Math.max(0, Math.min(1, this.streak + (dt > 0 ? fall / STREAK.back : -fall / STREAK.gone)))
    events.forEach((e, i) => {
      if (e.type === 'revive') {
        this.bodies.clear()
        this.fallen.length = 0
      } else if (e.type === 'hit' && e.src === 'slash') {
        const id = whose(events, i, foes)
        const b = id === undefined ? undefined : this.bodies.get(id)
        if (!b) return
        const far = Math.hypot(b.x - hero.x, b.z - hero.z) || 1
        const k = (e.crit || events[i + 1]?.type === 'kill' ? SHOVE.crit : SHOVE.hit) * (e.big ? 0.5 : 1)
        b.due = REACHED
        b.next = { x: ((b.x - hero.x) / far) * k, z: ((b.z - hero.z) / far) * k }
      } else if (e.type === 'kill') {
        // 규칙이 쓰러뜨렸다고 한 것만 흩어진다. 멀어져 돌아간 적은 조용히 없어진다
        const b = this.bodies.get(e.id)
        if (b) this.fallen.push({ ...b, flash: 0, wound: Math.abs(b.press) + b.leap > 0.01, t: -Math.max(0, b.due) - POP })
        this.bodies.delete(e.id)
      } else if (e.type === 'blow') {
        const b = this.bodies.get(e.id)
        if (b) b.dealt = 0
      } else if (e.type === 'fistToss') {
        const b = this.find(e.id)
        if (b) b.spot = this.land.at(e.x, e.y)
      }
    })
    const alive = new Set<number>()
    // 날거나 누운 몸. 이미 쓰러져 run.foes 에서 빠진 몸도 다 누울 때까지 여기 있다
    const tossed = new Map(run.fist?.air.map((a) => [a.id, a] as const))
    const [ease, turn, snap] = [1 - Math.exp(-dt * 8), 1 - Math.exp(-dt * 10), 1 - Math.exp(-dt * 40)]
    for (const f of foes) {
      if (f.hp <= 0 || f.kind === 'boss' || f.kind === 'bear') continue
      alive.add(f.id)
      const air = tossed.get(f.id)
      const { x, z } = this.land.at((air ?? f).x, (air ?? f).y)
      const b = this.bodies.get(f.id) ?? this.enter(f, x, z, hero)
      const [dx, dz] = [x - b.x, z - b.z]
      const moved = Math.hypot(dx, dz)
      b.x = x
      b.z = z
      b.age += dt
      this.pass(b, fall)
      if (b.due <= 0 && f.flash > b.told) b.flash = 1
      b.told = f.flash
      this.fly(b, air?.air, dt)
      if (air) {
        // 발이 떨어진 몸은 걷지도 돌아보지도 치지도 않는다. 벼르거나 맞아 휜 것은 풀린다
        b.speed = 0
        for (const k of ['brace', 'lean', 'thrust', 'press', 'leap'] as const) b[k] *= Math.exp(-dt * 24)
        continue
      }
      if (dt > 0) b.speed += (Math.min(6, moved / dt) - b.speed) * ease
      b.step += moved * 5 + dt * 1.3
      // 치려는 적은 겨눈 자리를 본다: 벼르는 동안 주인공이 비켜도 따라 돌지 않는다. 걷는 주인공의 앞을 겨눴으면 주인공이 있던 데서 그 자리로 눈을 옮긴다
      if (f.blow && f.blow !== b.blow) b.from = { x: run.hero.x, y: run.hero.y }
      b.loose = b.blow && f.blow !== b.blow ? LOOSE : b.loose - dt
      b.blow = f.blow
      if (f.blow) {
        const k = 1 - f.blow.t / f.blow.total
        b.aim = Math.atan2(b.from.x + (f.blow.x - b.from.x) * k - f.x, b.from.y + (f.blow.y - b.from.y) * k - f.y)
      }
      const set = f.dashT > 0 || (!!run.blows && f.wind > 0) ? Math.atan2(f.vx, f.vy) : f.blow || b.dealt < HELD + RISE ? b.aim : undefined
      // 알아챈 적은 주인공을 보고, 떼로 지나가는 것과 어슬렁거리는 것은 가는 쪽을 본다
      const facing = f.aggro && f.kind !== 'bat' && run.down <= 0 ? Math.atan2(hero.x - x, hero.z - z) : moved > 0.002 ? Math.atan2(dx, dz) : b.yaw
      b.yaw = turnTo(b.yaw, set ?? facing, f.dashT > 0 ? snap : turn)
      this.act(b, f, run, dt)
    }
    for (const id of this.bodies.keys()) if (!alive.has(id)) this.bodies.delete(id)
    for (const b of this.fallen) {
      const air = tossed.get(b.id)
      if (air) Object.assign(b, this.land.at(air.x, air.y), { wound: true })
      // 떠 있는 동안에는 흩어지지 않는다. 땅에 닿은 장부터 곧게 선 꼴로 부풀고 흩어진다. 날이 닿는 장까지는 누운 그대로 둔다: 그러지 않으면 그 주먹에 다시 던져지는 몸이 한 장 벌떡 섰다가 난다
      b.t = this.fly(b, air?.air, fall) ? Math.min(-POP, b.t + fall) : b.t + fall
      if (b.t > -POP && b.due <= 0) b.roll = 0
      // 벼르다 쓰러진 몸은 날이 닿을 때까지 버티던 것을 풀고 선다. 날아간 몸도 그렇다. 그냥 맞고 쓰러진 몸은 젖혀진 그대로다
      for (const k of b.wound ? (['brace', 'lean', 'press', 'leap'] as const) : (['brace'] as const)) b[k] *= Math.exp(-fall * 24)
      this.pass(b, fall)
    }
    while (this.fallen[0] && this.fallen[0].t > SCATTER) this.fallen.shift()
  }

  /** 날아가고, 눕고, 선다. air 는 규칙이 그 몸을 옮기고 눕혀 두는 동안에만 있다. 아직 땅에 안 닿았으면 참이다 */
  private fly(b: Body, air: Air | undefined, dt: number) {
    if (!air) {
      // 다음에 목록에 들면 늘 새로 던져진 것이다
      if (b.toss) b.toss.s = Infinity
      b.up = 0
      b.roll = Math.max(0, b.roll - ((dt / FLIGHT.rise) * Math.PI) / 2)
      return false
    }
    const { fall, tip, spin } = FLIGHT
    const [s, end] = [air.t + (air.lie ?? 0), lands(b)]
    // 떠 있거나 누운 몸이 또 던져지면 그 높이와 각에서 이어 난다. 부딪혀 넘어진 몸은 규칙이 처음부터 누운 것으로 준다
    if (!b.toss || s < b.toss.s) {
      // 땅에서 던져졌을 때의 꼭대기. 떠 있던 몸도 거기까지만 오른다: 새로 뜰 것을 그대로 더하면 주먹마다 맞는 놈이 3.4m까지 쌓여 오른다
      const top = (fall * end * end) / 4
      const lift = (Math.sqrt(top) + Math.sqrt(Math.max(0, top - b.up))) ** 2
      b.toss = { s, dx: air.dx, dz: air.dy, up: b.up, lift, roll: b.roll, trip: air.lie !== null }
    }
    const { up, lift, roll, trip } = b.toss
    b.toss.s = s
    // 웅크린 탈은 눕히면 땅에 묻힌다
    if (b.mask === 'crouch') b.mask = 'wolf'
    const aloft = !trip && s < end
    b.up = aloft ? (1 - s / end) * (up + (lift * s) / end) : 0
    b.roll = Math.min(Math.PI / 2, trip ? Math.max(roll, ((air.lie ?? 0) / FLIGHT.trip) * (Math.PI / 2)) : Math.max(tip, roll) + (spin[0] + spin[1] * b.own) * s)
    return aloft
  }
  /** 그놈이 지금 떠 있는 높이 (미터): 그 몸에 붙는 별 · 숫자 · 벼락이 update 뒤에 읽는다. 쓰러져 나는 몸도 알고, 모르는 번호면 0이다 */
  readonly high = (id: number) => this.find(id)?.up ?? 0
  private find(id: number) {
    return this.bodies.get(id) ?? this.fallen.find((b) => b.id === id)
  }

  /** 맞은 티가 흐른다. 규칙은 휘두르는 순간에 맞았다고 하지만 몸은 날이 닿은 때부터 하얘지고 밀린다. feel.ts 보다 한 장 먼저 닿아, 세상이 멈추는 장에는 이미 맞은 꼴이다 */
  private pass(b: Body, dt: number) {
    b.flash = Math.max(0, b.flash - dt / FLASH)
    b.hit += dt
    if (b.due <= 0 || (b.due -= dt) > 0) return
    // 잇달아 베이면 아직 밀려나 있는 데서 이어 밀린다: 처음부터 밀면 한 장 동안 제자리로 튄다
    const far = this.struck(b) * Math.hypot(b.shove.x, b.shove.z)
    b.hit = Math.max(-b.due, Math.min(1, far / (Math.hypot(b.next.x, b.next.z) || 1)) * PUSH)
    b.shove = b.next
    b.flash = 1
  }

  /** 규칙의 상태를 몸짓으로: 맞으면 젖혀지고, 돌진 전에는 낮추고, 벼르면 젖혔다가 덮친다 */
  private act(b: Body, f: Foe, run: Run, dt: number) {
    const alive = run.down <= 0
    if (f.kind === 'runner') b.mask = f.wind > 0 || f.dashT > 0 ? 'crouch' : 'wolf'
    const heavy = f.kind === 'brute' || f.kind === 'elite'
    // 벼르고 치는 규칙을 끈 판에서는 닿은 적이 들이받기를 되풀이한다. 덩치와 정예는 닿기 조금 전부터 몸을 세운다
    const near = !run.blows && alive && f.aggro && !b.flies && Math.hypot(run.hero.x - f.x, run.hero.y - f.y) < f.r + HERO_R + (heavy ? 9 : 2)
    b.fight = near ? b.fight + dt : 0
    b.dealt += dt
    b.brace += ((f.blow || (run.blows && f.wind > 0) ? 1 : 0) - b.brace) * (1 - Math.exp(-dt * 24))
    if (b.flies) this.plunge(b, f, run, dt)
    const how = STRIKE[heavy ? 'big' : 'small']
    const k = this.strike(b, f, how.down)
    const press = k * how.press[k < 0 ? 0 : 1]
    const arc = (left: number, high: number) => Math.sin(Math.max(0, 1 - left) * Math.PI) * high
    const leap = heavy ? Math.max(0, -k) * 0.22 : f.dashT > 0 && f.stone <= 0 ? arc(f.dashT / DASH.run, POUNCE.high) : f.blow && f.blow.t < how.down ? arc(f.blow.t / how.down, 0.3) : 0
    let lean = 0
    let thrust = 0
    if (b.mask === 'crouch') {
      // 뒤로 웅크렸다가 내달린다
      if (f.wind > 0) thrust = -0.22 * (1 - f.wind / DASH.wind)
    } else if (k) {
      lean = k * how.lean[k < 0 ? 0 : 1]
      thrust = k * how.thrust[k < 0 ? 0 : 1]
    } else if (near) {
      const beat = heavy ? REAR : BUTT
      const t = ((b.fight + (heavy ? 0 : b.own * beat)) % beat) / beat
      const up = heavy ? 0.6 : 0.45
      // 천천히 젖혔다가 빠르게 내리누른다
      const k = t < up ? -Math.sin((t / up) * Math.PI * 0.5) : Math.sin(Math.min(1, (t - up) / 0.18) * Math.PI) * 1.1 - Math.max(0, 1 - (t - up) / 0.08)
      lean = k * (heavy ? 0.42 : 0.24)
      thrust = k * (heavy ? 0.1 : 0.14)
    }
    lean -= Math.max(b.flash * 0.5, this.struck(b)) * (heavy ? 0.2 : 0.62) * (1 - b.brace)
    // 덮치는 것은 규칙의 때에 꼭 맞추고, 벼르다 끊긴 몸은 튀지 않고 풀린다
    const quick = 1 - Math.exp(-dt * ((f.blow && b.loose <= 0) || b.dealt < HELD ? 90 : 24))
    b.lean += (lean - b.lean) * quick
    b.thrust += (thrust - b.thrust) * quick
    b.press += (press - b.press) * quick
    b.leap += (leap - b.leap) * quick
  }

  /** 벼르고 치는 몸: -1 은 다 젖힌 것, 1 은 덮친 것, 0 은 그냥 선 것 */
  private strike(b: Body, f: Foe, down: number) {
    const w = f.blow
    if (!w) return b.dealt < HELD ? 1 : Math.max(0, 1 - (b.dealt - HELD) / RISE) ** 2
    if (w.t < down) return 2 * (1 - Math.max(0, w.t) / down) ** 2 - 1
    // 벼르는 시간의 앞 일곱 몫에 다 젖히고, 남은 동안 그대로 겨눈다
    return -Math.sin(Math.min(1, (w.total - w.t) / (w.total - down) / 0.7) * Math.PI * 0.5)
  }
  /** 나는 것은 주인공을 스칠 길일 때만 솟구쳤다가 내려꽂힌다. 스치고 나면 다시 떠오른다 */
  private plunge(b: Body, f: Foe, run: Run, dt: number) {
    const v = Math.hypot(f.vx, f.vy) || 1
    const [dx, dy] = [run.hero.x - f.x, run.hero.y - f.y]
    // 이대로 날면 얼마나 비껴가나, 몸이 닿기까지 몇 초 남았나
    const miss = Math.abs(dx * f.vy - dy * f.vx) / v
    const soon = ((dx * f.vx + dy * f.vy) / v - Math.sqrt(Math.max(0, (f.r + HERO_R) ** 2 - miss * miss))) / v
    if (run.blows && run.down <= 0 && !f.spent && miss < f.r + HERO_R && soon > -0.05 && soon < DIVE.ahead) b.dive = Math.max(b.dive, Math.min(1, 1 - soon / DIVE.ahead))
    else b.dive = Math.max(0, b.dive - dt * 5)
  }

  /** 베기에 맞아 밀려난 정도 (0~1): 한 장에 홱 밀렸다가 천천히 돌아온다 */
  private struck(b: Body) {
    return b.hit < PUSH ? b.hit / PUSH : Math.max(0, 1 - (b.hit - PUSH) / BACK) ** 2
  }
  /** 하얗게 번쩍이는 세기 (0~1): 베기에 맞으면 온통 하얗고, 유물에 맞으면 그보다 옅다 */
  private white(b: Body) {
    return Math.max(b.flash * 0.55, Math.min(1, 1 - (b.hit - 0.05) / (WHITE - 0.05)))
  }

  /** (cx, cz)를 가운데에 둔 화면에 걸치는 것만 그린다 */
  draw(to: Lights, cx: number, cz: number, half: { x: number; z: number }) {
    const seen = (b: Body) => {
      const { left, down } = b.core ? SPILL_CORE : SPILL
      return b.x > cx - half.x - left && b.x < cx + half.x + 2 && b.z > cz - half.z - 2 && b.z < cz + half.z + down
    }
    this.core = null
    for (const b of Object.values(this.batches)) b.count = 0
    let n = 0
    /** 선 몸. pop 은 쓰러지는 순간 하얗게 부푼 정도 (0~1) */
    const stand = (b: Body, pop = 0) => {
      const heavy = b.mask === 'troll' || b.relic
      const low = b.mask === 'crouch'
      // 맞은 적은 멈칫한다: 뛰던 걸음이 끊긴다
      const hop = Math.min(1, b.speed / 1.6) * (low ? 0 : heavy ? 0.12 : 0.42) * (1 - b.flash)
      const up = Math.max(0, Math.sin(b.step)) * hop
      const roll = Math.sin(b.own * 9 + b.step * 0.5) * 0.13
      // 나타날 때는 땅에서 자라나듯 커진다
      const size = b.size * Math.min(1, 0.2 + b.age * 3.2) * (1 + 0.16 * pop)
      const lit = pop > 0 ? -1 : -this.white(b)
      if (b.flies) {
        // 솟구쳤다가 내려꽂힌다: 날개를 치켜 접고 머리부터 기울어진다
        const d = b.dive
        this.o.rotation.set(-0.35 - Math.sin(Math.min(1, d * 2) * Math.PI) * 0.35 + 1.35 * d * d, b.yaw, Math.sin(b.age * 5 + b.own * 9) * 0.25 * (1 - d))
        const beat = Math.sin(b.age * 26 + b.own * 9)
        this.put(b, size, HOVER + Math.sin(b.age * 7 + b.own * 9) * 0.08 * (1 - d) + Math.sin(d * Math.PI) * DIVE.rise - d * d * DIVE.drop, [0, 0, 0, Math.asin(beat + (1 - beat) * Math.min(1, d * 2))], [0, 0, 0, lit])
      } else if (low) {
        this.o.rotation.set(0, b.yaw, 0)
        this.put(b, size, b.leap, [0, -0.12 * Math.min(1, b.speed / 3), 0.6 * pop, b.step * 1.3], [0, 0, 0, lit], 1, POUNCE.ahead * Math.min(1, (b.leap / POUNCE.high) * 3))
      } else {
        this.o.rotation.set((heavy ? 0.05 : 0.2) + up * 0.3 + b.lean, b.yaw, heavy ? roll * 0.4 : roll)
        this.put(b, size, up * size + Math.max(0, -b.lean) * 0.25 + b.leap, [Math.sin(b.step - 0.7) * 0.1, -0.2 - 0.7 * up, up + 0.6 * pop, b.step * 1.3], [Math.sin(b.step * 0.5) * 0.3, -roll * 0.5, 0.12, lit])
      }
      // 마지막 조각은 제 빛깔로 가슴에 놓인다 (shard-ground.ts): 금빛까지 겹치면 하얗게 씻긴다
      if (b.relic && !b.core) this.chest(to, b, size)
      if (b.up > TRAIL.up) this.trail(to, b)
      if (n >= MAX) return
      const wide = b.size * (heavy ? 1.35 : b.flies ? 0.55 : 0.95)
      this.o.position.set(b.x, this.land.height(b.x, b.z) + 0.03, b.z)
      this.o.rotation.set(0, 0, 0)
      this.o.scale.set(wide, 1, wide)
      this.o.updateMatrix()
      this.shades.setMatrixAt(n++, this.o.matrix)
    }
    for (const b of this.bodies.values()) {
      if (!seen(b)) continue
      stand(b)
      if (b.core) this.core = { x: this.heart.x, y: this.heart.y, z: this.heart.z, back: this.sink(b) * (this.heart.y - this.land.height(b.x, b.z)) }
    }
    for (const b of this.fallen) {
      if (!seen(b)) continue
      // 날이 닿을 때까지는 서 있다가, 닿으면 하얗게 부풀고, 그대로 터지며 흩어진다
      if (b.t < 0) {
        stand(b, Math.max(0, 1 + b.t / POP))
        continue
      }
      this.o.rotation.set(0, b.yaw, 0)
      this.put(b, b.size, b.flies ? HOVER : 0, [UNDO[b.mask], 0, 0, 0], [0, 0, 0, Math.max(1e-3, b.t)], FALLEN)
    }
    for (const b of Object.values(this.batches)) b.send()
    this.shades.count = n
    this.shades.instanceMatrix.needsUpdate = true
  }

  /** 날아온 길이 몸 뒤에 남는다. 위로는 지금 오르는 빠르기, 옆으로는 던져진 빠르기로 기울인다: 규칙의 몸은 0.25초에 옆으로 멎어, 그때의 빠르기로 그으면 곧추선다 */
  private trail(to: Lights, b: Body) {
    const { gone, clear, back, apart, high, alpha, rise } = TRAIL
    const { s, dx, dz, up, lift } = b.toss!
    const { x, z } = b.spot ?? b
    if (Math.hypot(b.x - x, b.z - z) < gone || Math.abs(b.x - this.home.x) < clear) return
    const [fast, end] = [(FIST_RULE.toss.far * METER) / FIST_RULE.toss.t, lands(b)]
    const turn = Math.atan2(Math.max(rise, (lift * (1 - (2 * s) / end) - up) / end) * TALL - dz * fast * DEEP, dx * fast)
    const [c, d] = [Math.cos(turn), Math.sin(turn)]
    const y = this.land.height(b.x, b.z) + high + b.up
    for (const off of [-apart, apart]) to.air.add({ x: b.x - c * back - d * off, y: y - d * back + c * off, z: b.z + 0.1, turn, w: 0.85, h: 0.1, shape: [SHAPE.streak, 0.8, 0.035, 0], hue: DUSK, alpha: alpha * this.streak, near: 0.2 })
  }

  /** 삼킨 유물의 빛: 가슴에서 새어 나와 발치의 땅까지 물들인다. 넓게 번지면 곁에 선 주인공보다 먼저 눈에 띈다. 예고와 베기보다 먼저 그려 그 짙은 테를 씻어 내지 않는다 */
  private chest(to: Lights, b: Body, size: number) {
    if (b.gift) this.storm(to, b, size)
    // 토르의 유물은 더 크고 밝게 샌다: 떼를 데리고 멀리서 올 때부터 눈에 든다
    const [big, lit] = b.gift ? [1.8, 1.5] : [1, 1]
    const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)]
    const ground = this.land.height(b.x, b.z)
    const beat = 0.85 + 0.15 * Math.sin(b.age * 3)
    // 방금 세운 몸의 가슴이다: 젖히고 덮치고 밀려나도 몸에서 떨어지지 않는다
    const at = this.heart
    to.ground.add({ x: b.x + s * 0.5, y: ground + 0.04, z: b.z + c * 0.5, w: 1.7 * big, h: 1.7 * big, shape: [SHAPE.glow, 1.8, 1.7 * big, 0], hue: GOLD, alpha: 0.28 * lit * beat, near: 0.1 })
    to.shade.add({ x: at.x, y: at.y, z: at.z, w: 0.85 * big, h: 0.85 * big, shape: [SHAPE.glow, 2.2, 0.85 * big, 0], hue: GOLD, alpha: 0.55 * lit * beat, near: 0.9 })
  }
  /** 토르의 유물을 삼킨 몸에서는 잔번개가 새어 나온다 */
  private storm(to: Lights, b: Body, size: number) {
    const ground = this.land.height(b.x, b.z)
    for (let i = 0; i < 3; i++) {
      const beat = b.age * 3.4 + i / 3
      const [seed, k] = [Math.floor(beat) * 3 + i, beat % 1]
      const a = seed * 2.4
      const long = (0.3 + 0.16 * Math.sin(seed * 7.3)) * size
      to.air.add({ x: b.x + Math.cos(a) * 0.5 * size, y: ground + (0.75 + 0.5 * Math.sin(seed * 1.7)) * size, z: b.z + 0.3, turn: Math.PI / 2 + Math.cos(a) * 0.9, w: long, h: long, shape: [SHAPE.bolt, long, 0.028, (seed * 13) % 90], hue: GOLD, alpha: 1 - k * k, near: 1 })
    }
  }

  /** 키 1m마다 뒤로 물리는 깊이 */
  private sink(b: Body) {
    return (b.core || b.up > 0) && b.z > this.home.z ? SINK : 0
  }

  /** 놓은 몸을 띄우고, 제 가운데를 두고 가는 쪽으로 넘어뜨린다 */
  private topple({ toss, up, roll }: Body, size: number) {
    const { turn, axis, off } = this.tip
    turn.setFromAxisAngle(axis.set(toss!.dz, 0, -toss!.dx), roll)
    this.o.quaternion.premultiply(turn)
    this.o.position.add(off.set(0, FLIGHT.core * size + up, 0)).sub(off.set(0, FLIGHT.core * size, 0).applyQuaternion(turn))
  }

  /** 방향(o.rotation)은 미리 정해 둔다 */
  private put(b: Body, size: number, lift: number, sway: number[], act: number[], shade = 1, ahead = 0) {
    const back = this.struck(b) * (1 - b.brace)
    this.o.position.set(b.x + Math.sin(b.yaw) * b.thrust + b.shove.x * back, this.land.height(b.x, b.z) + lift, b.z + Math.cos(b.yaw) * b.thrust + b.shove.z * back)
    // 맞은 순간 납작해졌다가 길어지며 돌아온다. 벼르면 늘어나고 덮치면 눌린다
    const flat = (b.hit > 0.2 ? 0 : Math.cos((b.hit / 0.2) * Math.PI * 1.5) * (1 - b.hit / 0.2) * 0.16 * (1 - b.brace)) + b.press
    this.o.scale.set(size * (1 + flat * 0.6), size * (1 - flat), size * (1 + flat * 0.6))
    if (b.up > 0 || b.roll > 0) this.topple(b, size)
    this.o.updateMatrix()
    // 아래의 칸을 싣기 앞에 셈한다: 점을 옮기는 셈이 그 칸들로 나눈다
    if (b.relic) this.heart.set(...CHEST).applyMatrix4(this.o.matrix)
    // 앞으로 당길 깊이는 행렬의 빈 칸에 싣는다 (draw.ts). 자리를 옮겨서 당기면 달그림자가 발밑에서 떨어진다
    const { elements } = this.o.matrix
    elements[3] = ahead
    if (this.sink(b)) [elements[7], elements[11]] = [SINK, this.land.height(b.x, b.z)]
    // 아직 빚는 중인 탈은 가까운 것으로 대신 세운다
    const batch = this.batches[b.mask] ?? this.batches[STAND_IN[b.mask] ?? 'goat'] ?? this.batches.goat
    const i = batch?.next() ?? -1
    if (!batch || i < 0) return
    batch.mesh.setMatrixAt(i, this.o.matrix)
    // 풀리는 탈은 어둡게 가라앉아 산 적과 갈린다
    batch.tint.array.set([0.84 * shade, 0.86 * shade, 0.9 * shade, b.own], i * 4)
    batch.sway!.array.set(sway, i * 4)
    batch.act!.array.set(act, i * 4)
  }
}
