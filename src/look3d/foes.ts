import * as THREE from 'three'

import type { FoeKind } from '../data/world'
import type { Foe, Run, RunEvent } from '../game/run'
import type { Batch, Painter } from './draw'
import type { Land } from './land'

/** 규칙의 적을 짚탈로 그린다. 규칙은 자리만 알려 주므로 보는 쪽 · 걸음 · 흔들림은 움직인 자취에서 만든다 */

export type Mask = 'goat' | 'wolf' | 'birch' | 'troll'
/** 그림보다 작게: 규칙의 몸보다 두 배 넘게 커서 그대로는 서로 파묻힌다 */
const SIZE = 0.65
/** 정예와 박쥐 떼는 제 그림이 생길 때까지 염소를 키우고 줄여 쓴다 */
const LOOK: Record<Exclude<FoeKind, 'boss'>, { mask: Mask; size: number }> = {
  grunt: { mask: 'goat', size: 1 },
  runner: { mask: 'wolf', size: 1 },
  shooter: { mask: 'birch', size: 1 },
  brute: { mask: 'troll', size: 1.05 },
  elite: { mask: 'goat', size: 1.75 },
  bat: { mask: 'goat', size: 0.5 },
}
/** 다 흩어져 사라지기까지 (초). draw.ts 의 점 셰이더가 이 안에 사그라뜨린다 */
const SCATTER = 1.2
const MAX = 320

interface Body {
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
}

/** 짧은 쪽으로 k 만큼 돌린다 */
const turnTo = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k

export class Troupe {
  private readonly bodies = new Map<number, Body>()
  private readonly fallen: (Body & { t: number })[] = []
  private readonly batches: Record<Mask, Batch>
  private readonly shades: THREE.InstancedMesh
  private readonly o = new THREE.Object3D()

  constructor(
    painter: Painter,
    private readonly land: Land,
    batch: (model: Mask, cap: number) => Batch,
  ) {
    this.o.rotation.order = 'YXZ'
    this.batches = { goat: batch('goat', MAX), wolf: batch('wolf', MAX), birch: batch('birch', MAX), troll: batch('troll', MAX) }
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

  private enter(f: Foe, x: number, z: number, hero: { x: number; z: number }): Body {
    const own = (f.id * 0.618) % 1
    const look = LOOK[f.kind as Exclude<FoeKind, 'boss'>]
    const body = { mask: look.mask, size: look.size * SIZE * (0.9 + own * 0.22), x, z, yaw: Math.atan2(hero.x - x, hero.z - z), step: own * 10, speed: 0, age: 0, own }
    this.bodies.set(f.id, body)
    return body
  }

  /** 규칙이 dt 초 나아간 뒤의 모습으로 옮긴다 */
  update(run: Run, events: RunEvent[], dt: number, foes: readonly Foe[] = run.foes) {
    for (const e of events) {
      if (e.type === 'revive') {
        this.bodies.clear()
        this.fallen.length = 0
      } else if (e.type === 'kill') {
        // 규칙이 쓰러뜨렸다고 한 것만 흩어진다. 멀어져 돌아간 적은 조용히 없어진다
        const b = this.bodies.get(e.id)
        if (b) this.fallen.push({ ...b, t: 0 })
        this.bodies.delete(e.id)
      }
    }
    const hero = this.land.at(run.hero.x, run.hero.y)
    const alive = new Set<number>()
    for (const f of foes) {
      if (f.hp <= 0 || f.kind === 'boss') continue
      alive.add(f.id)
      const { x, z } = this.land.at(f.x, f.y)
      const b = this.bodies.get(f.id) ?? this.enter(f, x, z, hero)
      const [dx, dz] = [x - b.x, z - b.z]
      const moved = Math.hypot(dx, dz)
      Object.assign(b, { x, z })
      b.age += dt
      if (dt > 0) b.speed += (Math.min(6, moved / dt) - b.speed) * (1 - Math.exp(-dt * 8))
      b.step += moved * 5 + dt * 1.3
      // 알아챈 적은 주인공을 보고, 떼로 지나가는 것과 어슬렁거리는 것은 가는 쪽을 본다
      const facing = f.aggro && f.kind !== 'bat' && run.down <= 0 ? Math.atan2(hero.x - x, hero.z - z) : moved > 0.002 ? Math.atan2(dx, dz) : b.yaw
      b.yaw = turnTo(b.yaw, facing, 1 - Math.exp(-dt * 10))
    }
    for (const id of this.bodies.keys()) if (!alive.has(id)) this.bodies.delete(id)
    for (const b of this.fallen) b.t += dt
    while (this.fallen[0] && this.fallen[0].t > SCATTER) this.fallen.shift()
  }

  /** (cx, cz)를 가운데에 둔 화면에 걸치는 것만 그린다 */
  draw(cx: number, cz: number, half: { x: number; z: number }) {
    // 왼쪽 바깥에 선 것은 그림자가 들고, 아래 바깥에 선 것은 머리가 걸친다
    const seen = (b: Body) => b.x > cx - half.x - 3.5 && b.x < cx + half.x + 2 && b.z > cz - half.z - 2 && b.z < cz + half.z + 4.5
    for (const b of Object.values(this.batches)) b.count = 0
    let n = 0
    for (const b of this.bodies.values()) {
      if (!seen(b)) continue
      const heavy = b.mask === 'troll'
      const hop = Math.min(1, b.speed / 1.6) * (heavy ? 0.12 : 0.42)
      const up = Math.max(0, Math.sin(b.step)) * hop
      const roll = Math.sin(b.own * 9 + b.step * 0.5) * 0.13
      // 나타날 때는 땅에서 자라나듯 커진다
      const size = b.size * Math.min(1, 0.2 + b.age * 3.2)
      this.o.rotation.set((heavy ? 0.05 : 0.2) + up * 0.3, b.yaw, roll)
      this.put(b, size, up * size, [Math.sin(b.step - 0.7) * 0.1, -0.2 - 0.7 * up, up, b.step * 1.3], [Math.sin(b.step * 0.5) * 0.3, -roll * 0.5, 0.12, 0])
      if (n >= MAX) continue
      const wide = b.size * (heavy ? 1.35 : 0.95)
      this.o.position.set(b.x, this.land.height(b.x, b.z) + 0.03, b.z)
      this.o.rotation.set(0, 0, 0)
      this.o.scale.set(wide, 1, wide)
      this.o.updateMatrix()
      this.shades.setMatrixAt(n++, this.o.matrix)
    }
    for (const b of this.fallen) {
      if (!seen(b)) continue
      this.o.rotation.set(0, b.yaw, 0)
      this.put(b, b.size, 0, [0, 0, 0, 0], [0, 0, 0, Math.max(1e-3, b.t)])
    }
    for (const b of Object.values(this.batches)) b.send()
    this.shades.count = n
    this.shades.instanceMatrix.needsUpdate = true
  }

  /** 방향(o.rotation)은 미리 정해 둔다 */
  private put(b: Body, size: number, lift: number, sway: number[], act: number[]) {
    const batch = this.batches[b.mask]
    const i = batch.next()
    if (i < 0) return
    this.o.position.set(b.x, this.land.height(b.x, b.z) + lift, b.z)
    this.o.scale.setScalar(size)
    this.o.updateMatrix()
    batch.mesh.setMatrixAt(i, this.o.matrix)
    batch.tint.array.set([0.84, 0.86, 0.9, b.own], i * 4)
    batch.sway!.array.set(sway, i * 4)
    batch.act!.array.set(act, i * 4)
  }
}
