import { InstancedMesh, OrthographicCamera, Quaternion, Scene, ShaderMaterial, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type RunEvent } from '../src/game/run'
import { Painter, type Batch } from '../src/look3d/draw'
import DRAW from '../src/look3d/draw.ts?raw'
import { METER } from '../src/look3d/land'
import { GOLD, SHAPE, TEAL, type Lights, type Mark, type Marks } from '../src/look3d/marks'
import { ARM, bakeGround, bakeSage, BONE, BONES, JOINT, SKULL } from '../src/look3d/models/sage'
import { HIGH } from '../src/look3d/quality'
import { LOFT, thrown, type Skill } from '../src/look3d/roots'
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
/** 카메라가 내려다보는 각도 */
const TILT = (+DRAW.match(/PITCH = THREE\.MathUtils\.degToRad\((\d+)\)/)![1]! * Math.PI) / 180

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

  it('곁에 있는 다른 적의 예고에는 손을 들지 않는다', () => {
    const m = new Motion(land)
    const f = lair(m)
    f.until(() => m.act === 'walk')
    m.casts = []
    const { hero, boss } = f.run
    f.run.teles.push({ x: hero.x, y: hero.y, r: 24, t: 0.8, total: 0.8, dmg: 0, by: boss!.id + 1 })
    for (let i = 0; i < 12; i++) f.step()
    expect(f.run.teles).toHaveLength(1)
    expect(m.act).toBe('walk')
    expect(m.casts).toHaveLength(0)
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

  it('기술을 쓰는 사이에 성나면, 그 기술이 끝난 뒤에 몸을 연다', () => {
    const m = new Motion(land)
    const f = lair(m)
    f.until(() => m.act === 'walk')
    f.cast.trap()
    f.until(() => m.act === 'trap' && m.t > 0.3)
    f.keep = 0.4
    const seen = new Set<string>()
    f.until(() => m.act === 'rage', () => seen.add(m.act), 3)
    expect([...seen]).toEqual(expect.arrayContaining(['trap']))
    f.until(() => m.act !== 'rage')
    // 한 번만 한다
    f.until(() => f.run.boss!.skill < 0.1 || m.act === 'stomp', () => expect(m.act).not.toBe('rage'))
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
    for (let i = 0; i < 30; i++) {
      sage.update(f.run, [], 0, DT)
      sage.draw(to, f.run, { x: root.x, y: 0, z: root.z - 3 })
    }
    const glass = material(p.mesh().material)
    expect(glass.alphaToCoverage).toBe(true)
    p.shadows()
    expect(p.mesh().material).toBe(glass)
    // 셋 다 미리 옮길 수 있게 무대에 올라 있다. 점은 적의 바람(FOE) 대신 뼈로 움직이고, 조각은 적의 것이라 하얗게 번쩍이고 검은 테를 두른다
    const depth = material(p.drawn[0]!.material)
    const all = p.scene.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh).map((o) => o.material)
    expect(all).toEqual(expect.arrayContaining([glass, depth]))
    expect(new Set([solid, glass, depth]).size).toBe(3)
    for (const m of [solid, glass, depth]) {
      expect(m.vertexShader).toMatch(/^#undef FOE\n/)
      expect(m.vertexShader.split('uBones[').length).toBeGreaterThan(2)
      expect(m.defines).toHaveProperty('FOE')
      expect(m.vertexShader).toMatch(/varying float vFlash, vWho;[^]*void main\(\)\{[^]*vFlash = [^]*vWho = /)
      if (m !== depth) for (const name of ['vFlash', 'vWho']) expect(m.fragmentShader).toContain(name)
    }
  })

  it('구멍 너머로 비치는 제 뒤쪽 몸은 테를 두르지 않고, 몸통 밖으로 나온 뿔은 그대로 두른다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    f.until(() => sage.motion.act === 'walk')
    // 현자가 한참 걷는 동안, 주인공은 늘 그 뒤(화면 위쪽)에 있다
    f.move = () => ({ x: 0, y: -1 })
    let seen = 0
    for (let i = 0; i < 90; i++) {
      f.step()
      const { root } = sage.motion
      sage.draw(sheet().to, f.run, { x: root.x, y: 0, z: root.z - 3 })
      const glass = material(p.mesh().material)
      if (!glass.alphaToCoverage) continue
      // 셰이더의 글에서 가르는 식을 읽어, 화면에서 몸통에 겹친 데인지 같은 셈으로 가린다
      const rule = glass.fragmentShader.match(/if \(g > \.01 && length\(\(mat3\(viewMatrix\) \* \(vWorld - uTorso\)\)\.xy \/ vec2\(([\d.]+), ([\d.]+)\)\) < 1\.\) outColor\.a = 1\.;/)!
      const torso = glass.uniforms.uTorso!.value as Vector3
      const inside = (at: Vector3) => {
        const { x, y } = at.clone().sub(torso).applyAxisAngle(new Vector3(1, 0, 0), TILT)
        return Math.hypot(x / +rule[1]!, y / +rule[2]!) < 1
      }
      for (const [x, z] of [[0, -1.1], [1.1, 0], [-1.1, 0], [0, 1.1]]) expect(inside(point(sage.motion, BONE.skirt, [x!, 0.2, z!])), '치마').toBe(true)
      for (const s of [1, -1]) expect(inside(point(sage.motion, BONE.head, [1.3 * s, 4.6, 0.9])), '뿔').toBe(false)
      seen++
    }
    expect(seen).toBeGreaterThan(60)
    // 바위에는 뒤쪽 몸이 없다
    expect(material((sage.roots as unknown as Ground).rock.mesh.material).fragmentShader).toContain('if (g > .01 && false)')
  })

  it('날아가는 바위는 현자가 어디 있든 주인공을 가린 데서 비친다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    const { mesh } = (sage.roots as unknown as Ground).rock
    const veil = material(mesh.material)
    expect(veil.alphaToCoverage).toBe(true)
    // 바위는 뼈가 없다: 점은 적의 것 그대로 둔다
    expect(veil.vertexShader).toBe(glsl('VERTEX'))
    f.until(() => sage.motion.act === 'walk')
    const { root } = sage.motion
    // 몸이 가릴 때(-3)도, 주인공이 앞으로 나와(3) 몸의 구멍이 닫힌 뒤(5)에도 바위의 구멍은 주인공을 따라가며 열려 있다
    for (const z of [-3, 3, 5]) {
      for (let i = 0; i < 60; i++) {
        sage.update(f.run, [], 0, DT)
        sage.draw(sheet().to, f.run, { x: root.x, y: 0, z: root.z + z })
      }
      expect((veil.uniforms.uHole!.value as { x: number }).x).toBe(1)
      expect((veil.uniforms.uHero!.value as Vector3).z).toBeCloseTo(root.z + z, 5)
    }
    expect(veil.uniforms.uSamples).toBe(material(p.mesh().material).uniforms.uSamples)
  })

  it('제 재질은 모델이 온 뒤에야 옮기고, 다 옮긴 다음에 나타난다: 시작하는 때를 늦추지 않는다', async () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    const own = () => new Set(p.scene.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh).map((o) => material(o.material)).filter((m) => /uBones|uHole/.test(m.vertexShader + m.fragmentShader))).size
    f.until(() => sage.motion.act === 'walk')
    sage.draw(sheet().to, f.run, { x: 0, y: 0, z: 0 })
    expect(own()).toBe(0)
    let asked = 0
    vi.stubGlobal('Worker', class {
      onmessage = (_: unknown) => {}
      terminate() {}
      postMessage(coarse: number) {
        asked = coarse
        this.onmessage({ data: kit })
      }
    })
    const warm = vi.fn(async () => {
      expect(own()).toBe(4)
      sage.draw(sheet().to, f.run, { x: 0, y: 0, z: 0 })
      expect(p.mesh().count).toBe(0)
    })
    p.own.warm = warm
    await sage.load()
    vi.unstubAllGlobals()
    expect(asked).toBe(2)
    expect(warm).toHaveBeenCalledOnce()
    sage.draw(sheet().to, f.run, { x: 0, y: 0, z: 0 })
    expect(p.mesh().count).toBe(1)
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

  it('되살아나거나 땅으로 꺼지면 몸도 발치의 그늘도 남지 않는다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    const draw = () => sage.draw(sheet().to, f.run, { ...land.at(f.run.hero.x, f.run.hero.y), y: 0 })
    const shown = () => p.scene.children.filter((o) => o.visible).length
    f.until(() => sage.motion.act === 'walk', draw)
    // 몸과 그늘
    expect(shown()).toBe(2)
    f.run.boss = null
    sage.update(f.run, [{ type: 'revive' }] as unknown as RunEvent[], DT)
    expect(sage.motion.act).toBe('none')
    draw()
    expect(shown()).toBe(0)
  })

  it('검은 테는 몸이 다 모인 동안만 두른다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    const ink = () => {
      sage.draw(sheet().to, f.run, land.at(f.run.hero.x, f.run.hero.y) as never)
      return material(p.mesh().material).uniforms.uInk!.value as number
    }
    f.until(() => sage.motion.act === 'rise')
    expect(ink()).toBe(0)
    f.until(() => sage.motion.act === 'walk')
    expect(ink()).toBe(1)
    f.keep = 0
    f.run.hurtFoe(f.run.boss!, 1e12, '#ffffff', false)
    f.until(() => sage.motion.act === 'fall')
    expect(ink()).toBe(1)
    f.until(() => sage.motion.t > FALL.fly)
    expect(ink()).toBe(0)
  })

  it('맞은 티는 규칙이 아니라 건네받은 사건의 때에 났다가 바로 걷힌다: 베인 것은 날이 닿은 때다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    const after = (s: number, events: unknown[] = []) => {
      sage.update(f.run, events as RunEvent[], DT)
      for (let i = 1; i < s / DT; i++) sage.update(f.run, [], DT)
      sage.draw(sheet().to, f.run, land.at(f.run.hero.x, f.run.hero.y) as never)
      return material(p.mesh().material).uniforms.uWhite!.value as number
    }
    f.until(() => sage.motion.act === 'walk')
    after(0.2)
    f.run.hurtFoe(f.run.boss!, 1, '#ffffff', false)
    expect(after(DT)).toBe(0)
    expect(after(DT, [{ type: 'hit', boss: true }])).toBeGreaterThan(0.1)
    expect(after(0.2)).toBe(0)
  })

  it('주인공이 비치는 구멍은 장 수가 아니라 흐른 시간만큼 열린다', () => {
    const open = (fps: number) => {
      const p = painter()
      const sage = new Sage(p.own, land as never, 2)
      const f = lair(sage)
      sage.join(kit)
      f.until(() => sage.motion.act === 'walk')
      const { root } = sage.motion
      for (let i = 0; i < fps / 10; i++) {
        sage.update(f.run, [], 0, 1 / fps)
        sage.draw(sheet().to, f.run, { x: root.x, y: 0, z: root.z - 3 })
      }
      return (material(p.mesh().material).uniforms.uHole!.value as { x: number }).x
    }
    expect(open(120)).toBeCloseTo(open(30), 1)
    expect(open(60)).toBeGreaterThan(0.5)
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

interface Ground {
  thorn: Batch
  slab: Batch
  rock: Batch
  chunk: Batch
  over: Marks
}
/** 묶음에 놓인 것마다: 번호와, 자리를 옮긴 점들 */
function pieces(b: Batch) {
  const at = b.mesh.geometry.getAttribute('position')
  const m = b.mesh.instanceMatrix.array
  return Array.from({ length: b.count }, (_, i) => {
    const [k, spot] = [i * 16, new Vector3(m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14])]
    const points = Array.from({ length: at.count }, (_, j) => {
      const [x, y, z] = [at.getX(j), at.getY(j), at.getZ(j)]
      return new Vector3(m[k]! * x + m[k + 4]! * y + m[k + 8]! * z, m[k + 1]! * x + m[k + 5]! * y + m[k + 9]! * z, m[k + 2]! * x + m[k + 6]! * y + m[k + 10]! * z).add(spot)
    })
    return { rand: b.tint.array[i * 4 + 3]!, spot, points }
  })
}
/** 현자가 땅의 기술을 쓰는 싸움. step 은 한 걸음 나아가 그린 뒤 그 장의 땅 그림을 준다 */
function lairs(seed = 3) {
  const p = painter()
  const sage = new Sage(p.own, land as never, 2)
  const f = lair(sage, seed)
  sage.join(kit)
  const { roots, motion } = sage
  const inside = roots as unknown as Ground
  const marks: Mark[] = []
  const add = inside.over.add.bind(inside.over)
  vi.spyOn(inside.over, 'add').mockImplementation((m) => (marks.push(m), add(m)))
  const draw = () => {
    marks.length = 0
    const { to, seen } = sheet()
    sage.draw(to, f.run, { ...land.at(f.run.hero.x, f.run.hero.y), y: 0 })
    return { marks: [...marks], sparks: seen.filter((m) => m.shape[0] === SHAPE.orb) }
  }
  f.until(() => motion.act === 'walk', draw)
  return {
    f, sage, roots, motion, inside, draw,
    /** 기술 하나를 쓰게 하고, 그 땅이 다 가라앉을 때까지 걸음마다 본다 */
    play(kind: Skill, look: (frame: ReturnType<typeof draw>) => void, seconds = 6) {
      f.until(() => motion.act === 'walk' && !roots.patches.length, draw)
      f.cast[kind]()
      f.until(() => roots.patches.some((q) => q.skill === kind), draw)
      f.until(() => !roots.patches.some((q) => q.skill === kind), () => look(draw()), seconds)
    },
  }
}
const SKILLS = ['trap', 'rocks', 'stomp', 'slam'] as const

describe('땅의 기술은 규칙이 치는 자리와 때 그대로다', { timeout: 60_000 }, () => {
  for (const kind of SKILLS) it(`땅 위로 나온 것은 모두 규칙의 원 안에 있다 (${kind})`, () => {
    const { roots, inside, play } = lairs()
    let [frames, seen] = [0, 0]
    play(kind, ({ marks }) => {
      if (frames++ % 3) return
      // 그사이 저절로 나온 내리찍기도 제 원 안에 있다
      const zones = roots.patches
      const out = (x: number, z: number) => Math.min(...zones.map((q) => Math.hypot(x - q.x, z - q.z) - q.r))
      for (const b of [inside.thorn, inside.slab]) for (const { points } of pieces(b)) for (const v of points) if (above(v) > 0.02) {
        seen++
        expect(out(v.x, v.z)).toBeLessThan(0.02)
      }
      // 금의 두 끝, 구멍과 빛의 둘레. 바위가 뜯겨 나온 자리는 치는 자리가 아니다
      for (const m of marks) {
        if (zones.some((q) => q.torn.x === m.x && q.torn.z === m.z)) continue
        const turn = m.turn ?? 0
        if (m.shape[0] === SHAPE.streak) for (const s of [1, -1]) expect(out(m.x + Math.cos(turn) * m.w * s, m.z + Math.sin(turn) * m.w * s)).toBeLessThan(0)
        else expect(out(m.x, m.z) + m.w).toBeLessThan(0.02)
      }
    })
    if (kind !== 'rocks') expect(seen).toBeGreaterThan(500)
  })

  it('뿌리는 맞는 걸음에 다 솟고, 그 앞에는 싹만 보이고, 곧 땅속으로 돌아간다', () => {
    const { roots, inside, play } = lairs()
    const order: number[] = []
    let burst = 0
    play('trap', () => {
      const all = pieces(inside.thorn)
      for (const q of roots.patches.filter((o) => o.skill === 'trap')) {
        // 겹친 자리의 뿌리와 섞이지 않게 제 가운데의 것만 본다
        const mid = all.filter((o) => Math.hypot(o.spot.x - q.x, o.spot.z - q.z) < 0.05)
        const tall = Math.max(-1, ...mid.flatMap((o) => o.points.map(above)))
        const u = q.tele.t
        if (q.after > 0 && q.after < 0.02) {
          burst++
          order.push(q.nth)
          expect(tall).toBeGreaterThan(0.75)
        } else if (!q.after && u > 0.05) expect(tall).toBeLessThan(u > 0.6 ? 0.01 : 0.3)
        else if (q.after > 0.75) expect(tall).toBeLessThan(0.01)
      }
    })
    expect(burst).toBe(13)
    // 가운데부터 바깥으로 차례로
    expect(order.map((n) => (n ? ((n - 1) % 3) + 1 : 0))).toEqual([0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3])
  })

  for (const cut of [false, true]) it(`바위는 튀지 않고 날아가 예고가 끝나는 걸음에 한가운데에 박힌다${cut ? ' (들고 있는 사이에 손을 내리쳐도)' : ''}`, () => {
    const { f, roots, motion, inside, play } = lairs()
    const last = new Map<number, Vector3>()
    let [landed, slammed, high] = [0, false, 0]
    play('rocks', () => {
      const rocks = roots.patches.filter((q) => q.skill === 'rocks')
      if (!cut) f.run.boss!.slam = 5
      else if (!slammed && motion.t > 0.3) f.run.boss!.slam = 0
      slammed ||= motion.act === 'slam'
      // 통째인 것과 갈라진 첫 조각은 번호가 정수다
      for (const { rand, spot } of [...pieces(inside.rock), ...pieces(inside.chunk)]) {
        if (rand % 1) continue
        const was = last.get(rand)
        if (was) expect(spot.distanceTo(was)).toBeLessThan(0.45)
        else expect(above(spot)).toBeLessThan(0.3)
        last.set(rand, spot)
        high = Math.max(high, above(spot))
        const q = rocks.find((r) => r.nth === rand)!
        if (q.after > 0 && q.after < 0.02) {
          landed++
          expect(Math.hypot(spot.x - q.x, spot.z - q.z)).toBeLessThan(0.01)
          expect(above(spot)).toBeCloseTo(0.3, 1)
        }
      }
    })
    expect(landed).toBe(3)
    expect(slammed).toBe(cut)
    expect(high).toBeGreaterThan(3.5)
  })

  it('던진 바위는 끝에 겨눈 자리로 곧게 떨어진다', () => {
    const [from, to] = [{ x: 0, y: 4, z: 0 }, { x: 5, y: 0, z: -2 }]
    expect(thrown(from, to, 0)).toEqual(from)
    for (const f of [0.76, 0.9, 1]) expect(thrown(from, to, f)).toMatchObject({ x: 5, z: -2 })
    expect(LOFT).toBeGreaterThan(0.5)
  })

  it('거둬진 예고는 터지지 않고 스러진다', () => {
    for (const kind of SKILLS) {
      const { f, roots, inside, draw } = lairs()
      f.cast[kind]()
      f.until(() => roots.patches.some((q) => q.skill === kind && q.tele.t < 0.3), draw)
      const light = () => Math.max(0, ...draw().marks.map((m) => Math.max(...m.hue) * (m.alpha ?? 1)))
      const was = light()
      f.run.teles = []
      for (let i = 0; i < 24; i++) {
        f.step()
        f.run.teles = f.run.teles.filter((t) => t.t > 5)
        expect(light(), kind).toBeLessThan(was + 0.01)
        expect(roots.hits).toEqual([])
      }
      expect(roots.patches, kind).toEqual([])
      expect([inside.thorn.count, inside.slab.count, inside.rock.count, inside.chunk.count], kind).toEqual([0, 0, 0, 0])
    }
  })

  it('세상이 멈춘 장에는 땅도 멈춘다', () => {
    for (const kind of SKILLS) {
      const { f, sage, roots, inside, draw } = lairs()
      f.cast[kind]()
      f.until(() => roots.patches.some((q) => q.skill === kind && q.after > 0.1), draw)
      const shot = () => {
        const { marks } = draw()
        return JSON.stringify([marks, ...[inside.thorn, inside.slab, inside.rock, inside.chunk].map((b) => [...b.mesh.instanceMatrix.array.slice(0, b.count * 16)])])
      }
      const was = shot()
      for (let i = 0; i < 5; i++) sage.update(f.run, [], 0, DT)
      expect(shot() === was, kind).toBe(true)
    }
  })

  it('기술이 잇달아 겹쳐도 담을 수 있는 수를 넘지 않고, 빛은 청록과 흙빛뿐이다', () => {
    const { f, roots, inside, draw } = lairs(5)
    const most = { thorn: 0, slab: 0, rock: 0, chunk: 0, over: 0 }
    const earth: number[][] = []
    for (let i = 0; i < 60 * 14; i++) {
      // 규칙보다 훨씬 잦게 쓴다
      if (i % 75 === 0) Object.assign(f.run.boss!, { skill: 0, slam: 0 })
      if (i === 60 * 7) f.keep = 0.4
      f.step()
      const { marks, sparks } = draw()
      for (const k of ['thorn', 'slab', 'rock', 'chunk'] as const) {
        most[k] = Math.max(most[k], inside[k].count / inside[k].cap)
        expect(inside[k].mesh.instanceMatrix.array.slice(0, inside[k].count * 16).every(Number.isFinite)).toBe(true)
      }
      most.over = Math.max(most.over, marks.length / 384)
      for (const m of [...marks, ...sparks]) {
        expect([m.x, m.y, m.z, m.w, m.h, m.alpha ?? 1, ...m.shape, ...m.hue].every(Number.isFinite)).toBe(true)
        const top = Math.max(...m.hue)
        if (top) earth.push(m.hue.map((c) => c / top))
      }
    }
    expect(new Set(roots.patches.map((q) => q.skill)).size).toBeGreaterThan(0)
    for (const [k, v] of Object.entries(most)) expect(v, k).toBeLessThan(1)
    const kinds = [...new Set(earth.map((h) => h.map((c) => c.toFixed(2)).join(' ')))]
    const teal = TEAL.map((c) => (c / Math.max(...TEAL)).toFixed(2)).join(' ')
    expect(kinds.sort()).toEqual([teal, '1.00 0.53 0.32'].sort())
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
