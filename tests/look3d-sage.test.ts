import { InstancedMesh, OrthographicCamera, Quaternion, Scene, ShaderMaterial, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run } from '../src/game/run'
import { Painter } from '../src/look3d/draw'
import DRAW from '../src/look3d/draw.ts?raw'
import { METER } from '../src/look3d/land'
import { GOLD, type Lights, type Mark } from '../src/look3d/marks'
import { ARM, bakeGround, bakeSage, BONE, BONES, JOINT, SKULL } from '../src/look3d/models/sage'
import { HIGH } from '../src/look3d/quality'
import { FALL, Motion, PRESS, REACH, Sage } from '../src/look3d/sage'
import { nightMeta, REGION } from '../src/look3d/start'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
const DT = 1 / 60
const land = {
  at: (x: number, y: number) => ({ x: (x - regionX0(REGION)) * METER, z: (y - MAP_H / 2) * METER }),
  height: (x: number, z: number) => Math.sin(x * 0.3) * 0.1 + Math.cos(z * 0.4) * 0.1,
}
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

type Body = Pick<Motion, 'update'>
/** 현자의 터에 막 들어선 싸움. 주인공은 쓰러지지 않고, 현자는 지키라고 한 동안 체력이 줄지 않는다 */
function lair(body: Body, seed = 3) {
  const run = new Run(nightMeta(), seeded(seed))
  const { x, y } = run.map.lairs[REGION - 1]!
  Object.assign(run.hero, { x, y: y + 105 })
  const fight = {
    run,
    keep: 1,
    /** 주인공이 가는 쪽 */
    move: () => ({ x: 0, y: 0 }),
    step() {
      while (run.picking) run.choose(botPick(run.picking, run))
      Object.assign(run.hero, { hp: 1e9, max: 1e9 })
      if (run.boss && fight.keep) run.boss.hp = run.boss.max * fight.keep
      run.move = fight.move()
      run.step(DT)
      const events = run.events.splice(0)
      body.update(run, events, DT)
      return events
    },
    /** 그렇게 될 때까지 돌린다 */
    until(done: () => boolean, each = () => {}, seconds = 8) {
      for (let i = 0; !done(); i++) {
        if (i > seconds * 60) throw new Error('기다린 일이 일어나지 않았다')
        fight.step()
        each()
      }
    },
    cast: {
      trap: () => Object.assign(run.boss!, { turn: 0, skill: 0 }),
      rocks: () => Object.assign(run.boss!, { turn: 1, skill: 0 }),
      slam: () => Object.assign(run.boss!, { slam: 0, skill: 5 }),
      /** 성나야 나오는 기술이다 */
      stomp: () => {
        fight.keep = 0.4
        Object.assign(run.boss!, { skill: 0 })
      },
    },
  }
  return fight
}
/** 빚은 자리의 점이 지금 어디 있나 */
const point = (m: Motion, bone: number, p: readonly number[]) => new Vector3(...p).applyMatrix4(m.bones[bone]!)
const wrist = (m: Motion, s: 1 | -1) => {
  const [x, y, z] = JOINT.shoulder(s)
  return point(m, BONE.hand + (s > 0 ? 0 : 1), [x, y - ARM.upper - ARM.fore, z])
}
const above = (p: Vector3) => p.y - land.height(p.x, p.z)
const elbow = (m: Motion, s: 1 | -1) => {
  const [x, y, z] = JOINT.shoulder(s)
  return point(m, BONE.fore + (s > 0 ? 0 : 1), [x, y - ARM.upper, z])
}
/** 몸이 튀는지 볼 점들과, 한 걸음(1/60초)에 움직여도 되는 거리 (미터). 내리치는 손이 가장 빠르다 */
const LIMIT = { head: 0.36, horn: 0.6, back: 0.32, skirt: 0.2, right: 0.7, left: 0.7, elbowR: 0.8, elbowL: 0.8 }
const marks = (m: Motion) => ({ head: point(m, BONE.head, SKULL), horn: point(m, BONE.head, [1.3, 4.6, 0.9]), back: point(m, BONE.waist, [0, 2.86, 0.4]), skirt: point(m, BONE.skirt, [0, 0.1, 1.2]), right: wrist(m, 1), left: wrist(m, -1), elbowR: elbow(m, 1), elbowL: elbow(m, -1) })

describe('현자의 몸짓은 규칙의 때와 맞는다', { timeout: 60_000 }, () => {
  for (const kinds of [['trap'], ['stomp'], ['slam', 'slam']] as const) {
    it(`예고가 터지는 걸음에 손이 땅을 짚고, 친 자리에 붙어 있다 (${kinds.join(' · ')})`, () => {
      const m = new Motion(land)
      const f = lair(m)
      const used = new Set<number>()
      for (const kind of kinds) {
        f.move = () => ({ x: 0, y: 0 })
        f.until(() => m.act === 'walk' && flat(m.root, land.at(f.run.hero.x, f.run.hero.y)) < 2.5)
        f.cast[kind]()
        f.until(() => m.act === kind)
        const aim = m.aim!
        const hands = kind === 'slam' ? [m.side] : ([1, -1] as const)
        used.add(m.side)
        let before = Infinity
        while (f.run.teles.includes(aim)) {
          before = Math.min(...hands.map((s) => above(wrist(m, s))))
          f.step()
        }
        expect(before).toBeGreaterThan(PRESS + 0.2)
        for (const s of hands) expect(Math.abs(above(wrist(m, s)) - PRESS), kind).toBeLessThan(0.02)
        const to = land.at(aim.x, aim.y)
        if (kind === 'slam') {
          expect(flat(to, m.root)).toBeLessThan(REACH)
          expect(flat(wrist(m, m.side), to)).toBeLessThan(aim.r * METER * 0.5)
        }
        // 주인공이 달아나 몸이 따라가도 친 손은 미끄러지지 않는다
        const held = hands.map((s) => wrist(m, s))
        f.move = () => ({ x: 0, y: 1 })
        for (let i = 0; i < 12; i++) f.step()
        expect(m.act).toBe(kind)
        hands.forEach((s, i) => expect(wrist(m, s).distanceTo(held[i]!)).toBeLessThan(0.02))
      }
      // 내리찍기는 두 손을 번갈아 쓴다
      expect(used.size).toBe(kinds.length)
    })
  }

  it('사라진 예고는 치지 않는다', () => {
    const m = new Motion(land)
    const f = lair(m)
    f.until(() => m.act === 'walk')
    f.cast.slam()
    f.until(() => m.act === 'slam' && m.t > 0.5)
    m.hits = []
    f.run.teles = []
    f.step()
    expect(m.act).toBe('walk')
    for (let i = 0; i < 40; i++) f.step()
    // 걸으며 짚는 손만 남는다
    expect(m.hits.every((h) => h.k < 0.5)).toBe(true)
  })

  it('일어나 걷고, 기술 넷을 쓰고, 성나고, 맞고, 쓰러질 때까지 몸이 튀지 않는다', () => {
    const m = new Motion(land)
    const f = lair(m)
    // 주인공은 현자의 둘레를 돈다
    f.move = () => {
      const { boss, hero, t } = f.run
      if (!boss) return { x: 0, y: 0 }
      const [x, y] = [boss.x + Math.cos(t * 0.9) * 74 - hero.x, boss.y + Math.sin(t * 0.9) * 74 - hero.y]
      const far = Math.hypot(x, y)
      return far < 6 ? { x: 0, y: 0 } : { x: x / far, y: y / far }
    }
    const seen: string[] = []
    let last: ReturnType<typeof marks> | null = null
    let speed: Record<string, Vector3> | null = null
    let act = 'none'
    const look = () => {
      if (m.act === 'none') return
      const now = marks(m)
      if (m.act !== act) seen.push(m.act)
      if (last) {
        const v = Object.fromEntries(Object.entries(now).map(([k, p]) => [k, p.clone().sub(last![k as keyof typeof now])]))
        for (const [k, p] of Object.entries(v)) {
          const what = `${act} → ${m.act} ${m.t.toFixed(2)}초 ${k}`
          expect(Number.isFinite(p.length()), what).toBe(true)
          expect(p.length(), what).toBeLessThan(LIMIT[k as keyof typeof LIMIT])
          // 몸짓이 바뀌는 걸음에는 빠르기도 이어진다
          if (m.act !== act && speed) expect(p.distanceTo(speed[k]!), what).toBeLessThan(0.26)
        }
        speed = v
      }
      last = now
      act = m.act
    }
    const go = (done: () => boolean) => f.until(done, look)
    go(() => m.act === 'walk')
    f.cast.slam()
    go(() => m.act === 'slam' && m.t > 0.55)
    // 내리찍는 동안 다음 기술이 끼어든다
    f.cast.trap()
    go(() => m.act === 'trap')
    go(() => m.act === 'walk')
    f.cast.rocks()
    go(() => m.act === 'rocks')
    go(() => m.act === 'walk')
    f.keep = 0.4
    go(() => m.act === 'stomp')
    go(() => m.act === 'walk')
    expect(m.rage).toBeGreaterThan(0.9)
    f.keep = 0
    f.run.hurtFoe(f.run.boss!, 1e12, '#ffffff', false)
    go(() => m.act === 'fall' && m.t > FALL.done + 0.3)
    // 사이사이 저절로 나온 내리찍기는 건너뛰고, 차례대로 다 지나왔다
    const order = ['rise', 'walk', 'slam', 'trap', 'walk', 'rocks', 'walk', 'rage', 'stomp', 'walk', 'fall']
    expect(seen.reduce((k, a) => (a === order[k] ? k + 1 : k), 0), seen.join(' ')).toBe(order.length)
  })

  it('멀리 달아나면 땅으로 꺼지고, 다시 만나면 다시 일어난다', () => {
    const m = new Motion(land)
    const f = lair(m)
    f.until(() => m.act === 'walk')
    const { hero } = f.run
    const home = { x: hero.x, y: hero.y }
    hero.x -= 460
    f.step()
    expect(f.run.boss).toBeNull()
    expect(m.act).toBe('sink')
    f.until(() => m.act === 'none')
    expect(point(m, BONE.head, SKULL).y).toBeLessThan(-1)
    Object.assign(hero, home)
    f.until(() => m.act === 'rise')
    f.until(() => m.act === 'walk')
    expect(above(point(m, BONE.head, SKULL))).toBeGreaterThan(2)
  })

  it('세상이 멈춘 동안에는 쓰러지는 것만 나아간다', () => {
    const m = new Motion(land)
    const f = lair(m)
    f.until(() => m.act === 'walk')
    const still = m.bones.map((b) => b.clone())
    m.update(f.run, [], 0, DT)
    m.bones.forEach((b, i) => expect(b.equals(still[i]!)).toBe(true))
    f.keep = 0
    f.run.hurtFoe(f.run.boss!, 1e12, '#ffffff', false)
    f.until(() => m.act === 'fall')
    const t = m.t
    for (let i = 0; i < 30; i++) m.update(f.run, [], 0, DT)
    expect(m.t).toBeCloseTo(t + 0.5, 6)
  })

  // 주인공이 현자에게서 어디에 섰나 (미터: 화면 오른쪽, 화면 아래쪽)
  for (const [where, x, z] of [['바로 앞', 0, 2.6], ['몇 걸음 앞', 0.9, 3.9], ['비스듬히 옆', 2.7, 2.3]] as const) it(`쓰러지면 다시 솟지 않고 낮게 눕고, 탈은 주인공과 책에 가려지지 않는 데로 떨어진다 (${where})`, () => {
    const m = new Motion(land)
    const f = lair(m)
    const hero = () => land.at(f.run.hero.x, f.run.hero.y)
    f.until(() => m.act === 'walk')
    Object.assign(f.run.hero, { x: f.run.hero.x + (m.root.x + x - hero().x) / METER, y: f.run.hero.y + (m.root.z + z - hero().z) / METER })
    f.keep = 0
    f.run.hurtFoe(f.run.boss!, 1e12, '#ffffff', false)
    f.until(() => m.fallen > 0)
    let head = Infinity
    f.until(() => m.t > FALL.done, () => {
      const y = above(point(m, BONE.head, SKULL))
      // 땅에 닿을 때 조금 되튀고, 하늘을 보고 구를 때 조금 들린다
      expect(y).toBeLessThan(head + 0.2)
      head = Math.min(head, y)
    })
    const { head: skull, right, left } = marks(m)
    for (const p of [skull, right, left]) expect(above(p)).toBeLessThan(0.8)
    if (hero().z - skull.z < 4.4) expect(Math.abs(skull.x - hero().x)).toBeGreaterThan(1.5)
    expect(flat(skull, m.root)).toBeLessThan(2.2)
    // 얼굴은 하늘 쪽을 보고, 턱은 화면 아래쪽을 향한다
    const turn = new Quaternion().setFromRotationMatrix(m.bones[BONE.head]!)
    expect(new Vector3(0, 0, 1).applyQuaternion(turn).y).toBeGreaterThan(0.7)
    expect(new Vector3(0, -1, 0).applyQuaternion(turn).z).toBeGreaterThan(0.5)
  })
})

// ===== 그리는 쪽 =====
/** draw.ts 의 셰이더 글. 밖으로 내놓지 않은 것이라 파일의 글에서 떼어 온다 */
const glsl = (name: string) => DRAW.replaceAll('\r\n', '\n').split(`const ${name} = /* glsl */ \``)[1]!.split('`\n')[0]!
/** 그래픽 카드 없이 그리는 차례만 밟는 화가 */
function painter() {
  const own = Object.create(Painter.prototype) as Painter
  const drawn: { material: unknown; count: number }[] = []
  const mats = { foe: new ShaderMaterial({ vertexShader: glsl('VERTEX'), fragmentShader: glsl('FRAGMENT'), defines: { TAPS: 4, FOE: 1 } }) }
  const inside = {
    scene: new Scene(), casts: [] as { mesh: InstancedMesh }[], quiet: [], mats, depths: { foe: new ShaderMaterial() }, sun: new OrthographicCamera(), quality: HIGH, reach: 10, shadowMap: null,
    r: { setRenderTarget() {}, setClearColor() {}, clear() {}, render: () => inside.casts.forEach(({ mesh }) => drawn.push({ material: mesh.material, count: mesh.geometry.drawRange.count })) },
  }
  Object.assign(own, inside)
  return { own, drawn, mesh: () => inside.casts[0]!.mesh, scene: inside.scene, shadows: () => (own as unknown as { shadows(x: number, z: number): void }).shadows(0, 0) }
}
function sheet() {
  const seen: Mark[] = []
  const one = { add: (m: Mark) => void seen.push(m), send() {} }
  return { seen, to: { shade: one, ground: one, air: one } as unknown as Lights }
}
const model = bakeSage(2)
const kit = { sage: model, ground: bakeGround(2) }

describe('현자를 그리는 차례', { timeout: 60_000 }, () => {
  const material = (m: unknown) => m as ShaderMaterial

  it('그림자는 앞쪽 점들만, 몸은 다 그리고, 주인공을 가릴 때만 비치는 재질로 바꾼다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    f.until(() => sage.motion.act === 'walk')
    const { to } = sheet()
    const { root } = sage.motion
    sage.draw(to, f.run, { x: root.x, y: 0, z: root.z + 3 })
    const solid = material(p.mesh().material)
    expect(solid.alphaToCoverage).toBe(false)
    p.shadows()
    expect(p.drawn).toHaveLength(1)
    expect(p.drawn[0]!.count).toBe(model.cast)
    expect(material(p.drawn[0]!.material).fragmentShader).not.toContain('outColor')
    expect(p.mesh().material).toBe(solid)
    expect(p.mesh().geometry.drawRange.count).toBe(Infinity)
    // 주인공이 현자의 뒤(화면 위쪽)에 있다
    for (let i = 0; i < 30; i++) sage.draw(to, f.run, { x: root.x, y: 0, z: root.z - 3 })
    const glass = material(p.mesh().material)
    expect(glass.alphaToCoverage).toBe(true)
    p.shadows()
    expect(p.mesh().material).toBe(glass)
    // 셋 다 미리 옮길 수 있게 무대에 올라 있고, 안개(FOE)와 상관없이 제 몸만 그린다
    const all = p.scene.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh).map((o) => material(o.material))
    expect(new Set([...all, solid]).size).toBe(3)
    for (const m of [...all, solid]) {
      expect(m.defines).not.toHaveProperty('FOE')
      expect(m.vertexShader.split('uBones[').length).toBeGreaterThan(2)
    }
  })

  it('모델이 오기 전에 깨어나도 그 자리에서 이어 선다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    const { to, seen } = sheet()
    const body = () => land.at(f.run.hero.x, f.run.hero.y)
    f.until(() => sage.motion.act === 'walk', () => sage.draw(to, f.run, { ...body(), y: 0 }))
    expect(seen).toHaveLength(0)
    expect(p.mesh().count).toBe(0)
    sage.join(kit)
    sage.draw(to, f.run, { ...body(), y: 0 })
    expect(p.mesh().count).toBe(1)
  })

  it('이긴 뒤의 금빛은 속이 드러난 다음에 솟았다가 사라지고, 몸은 남는다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    f.until(() => sage.motion.act === 'walk')
    f.keep = 0
    f.run.hurtFoe(f.run.boss!, 1e12, '#ffffff', false)
    const lit: number[] = []
    let falls = 0
    f.until(() => sage.motion.act === 'fall' && sage.motion.t > 4, () => {
      const { to, seen } = sheet()
      sage.draw(to, f.run, { ...land.at(f.run.hero.x, f.run.hero.y), y: 0 })
      for (const m of seen) expect(Object.values(m).flat().every((v) => typeof v !== 'number' || Number.isFinite(v))).toBe(true)
      if (seen.some((m) => m.hue === GOLD && (m.alpha ?? 1) > 0.01)) lit.push(sage.motion.t)
      if (sage.falling) falls = sage.motion.t
    })
    // 탈이 땅에 닿고 얼굴이 하늘로 구른 다음이다
    expect(Math.min(...lit)).toBeGreaterThan(FALL.face + 0.1)
    expect(Math.max(...lit)).toBeLessThan(FALL.done + 0.05)
    expect(Math.max(...lit)).toBeGreaterThan(FALL.fly)
    expect(falls).toBeCloseTo(FALL.done, 1)
    expect(p.mesh().count).toBe(1)
  })
})

describe('현자의 모델', () => {
  for (const [name, m, most] of [['낮은 화질', model, 22_000], ['높은 화질', bakeSage(1), 46_000]] as const) {
    it(`점마다 뼈에 묶여 있고, 면이 뒤집히지 않았다 (${name})`, () => {
      const n = m.pos.length / 3
      expect(m.idx.length / 3).toBeLessThan(most)
      expect(m.cast % 3).toBe(0)
      expect(m.cast).toBeLessThan(m.idx.length)
      for (const list of [m.pos, m.nor, m.col, m.dat, m.mat, m.piece, m.bone]) expect(list.every(Number.isFinite)).toBe(true)
      expect(m.idx.every((i) => i < n)).toBe(true)
      for (let i = 0; i < n; i++) {
        const [a, b, share, loose] = m.bone.subarray(i * 4, i * 4 + 4)
        if (!(a! < BONES && b! < BONES && share! >= 0 && share! <= 1 && loose! >= 0 && loose! <= 1)) throw new Error(`점 ${i}: ${[a, b, share, loose]}`)
      }
      // 두 팔: 면이 보는 쪽과 점이 보는 쪽이 같다 (왼팔은 오른팔을 뒤집어 빚은 것이라 면이 뒤집히기 쉽다)
      const at = (list: Float32Array, i: number) => new Vector3().fromArray(list, i * 3)
      for (const side of [0, 1]) {
        let [ok, all] = [0, 0]
        for (let t = 0; t < m.idx.length; t += 3) {
          const [i, j, k] = m.idx.subarray(t, t + 3) as unknown as [number, number, number]
          if (![BONE.upper, BONE.fore, BONE.hand].some((b) => m.bone[i * 4] === b + side)) continue
          const face = at(m.pos, j).sub(at(m.pos, i)).cross(at(m.pos, k).sub(at(m.pos, i)))
          if (face.length() < 1e-9) continue
          all++
          if (face.dot(at(m.nor, i).add(at(m.nor, j)).add(at(m.nor, k))) > 0) ok++
        }
        expect(all).toBeGreaterThan(500)
        expect(ok / all).toBeGreaterThan(0.97)
      }
    })
  }
})
