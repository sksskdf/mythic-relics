import { InstancedMesh, Matrix4, OrthographicCamera, Quaternion, Scene, ShaderMaterial, Vector3 } from 'three'
import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { botPick } from '../src/dev/bot'
import { MAP_H, regionX0 } from '../src/game/map'
import { Run, type RunEvent } from '../src/game/run'
import { again } from '../src/look3d/again'
import { Painter, type Batch } from '../src/look3d/draw'
import DRAW from '../src/look3d/draw.ts?raw'
import { METER } from '../src/look3d/land'
import { GOLD, SHAPE, TEAL, type Lights, type Mark, type Marks } from '../src/look3d/marks'
import { ARM, bakeGround, bakeSage, BONE, BONES, JOINT, SKULL } from '../src/look3d/models/sage'
import { HIGH } from '../src/look3d/quality'
import { LOFT, thrown, type Skill } from '../src/look3d/roots'
import { drape, FALL, Motion, PATIENCE, PRESS, REACH, Sage } from '../src/look3d/sage'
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
/** 손끝과, 어깨를 덮은 짚의 끝 */
const finger = (m: Motion, s: 1 | -1) => {
  const [x, y, z] = JOINT.shoulder(s)
  return point(m, BONE.hand + (s > 0 ? 0 : 1), [x, y - ARM.upper - ARM.fore - 0.66, z - 0.09])
}
const straw = (m: Motion, s: 1 | -1) => {
  const [x, y, z] = JOINT.shoulder(s)
  return point(m, BONE.shoulder + (s > 0 ? 0 : 1), [x + s * 0.36, y - 0.76, z])
}
/** 손바닥이 보는 쪽의 위아래: -1이면 땅을 똑바로 본다 */
const palm = (m: Motion, s: 1 | -1) => new Vector3(0, 0, -1).transformDirection(m.bones[BONE.hand + (s > 0 ? 0 : 1)]!).y
/** 몸이 튀는지 볼 점들과, 한 걸음(1/60초)에 움직여도 되는 거리 (미터). 내리치는 손이 가장 빠르다 */
const LIMIT = { head: 0.36, horn: 0.6, back: 0.32, skirt: 0.2, right: 0.7, left: 0.7, elbowR: 0.8, elbowL: 0.8, fingerR: 0.85, fingerL: 0.85, strawR: 0.4, strawL: 0.4 }
/** 뼈가 한 걸음에 돌아도 되는 각 (도): 내리치는 팔이 가장 빠르고, 나머지는 모두 천천히 돈다 */
const spin = (bone: number) => (bone >= BONE.upper && bone < BONE.hand ? 55 : 20)
const facing = (m: Motion) => m.bones.map((b) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(b)))
const marks = (m: Motion) => ({ head: point(m, BONE.head, SKULL), horn: point(m, BONE.head, [1.3, 4.6, 0.9]), back: point(m, BONE.waist, [0, 2.86, 0.4]), skirt: point(m, BONE.skirt, [0, 0.1, 1.2]), right: wrist(m, 1), left: wrist(m, -1), elbowR: elbow(m, 1), elbowL: elbow(m, -1), fingerR: finger(m, 1), fingerL: finger(m, -1), strawR: straw(m, 1), strawL: straw(m, -1) })
/** 걸음마다 look 을 부르면 몸이 튀지 않았는지 본다. 지나온 몸짓은 seen 에 남는다 */
function smooth(m: Motion) {
  const seen: string[] = []
  let last: ReturnType<typeof marks> | null = null
  let faced: Quaternion[] = []
  let speed: Record<string, Vector3> | null = null
  let act = 'none'
  const look = () => {
    if (m.act === 'none') return
    const now = marks(m)
    const turned = facing(m)
    if (m.act !== act) seen.push(m.act)
    if (last) {
      turned.forEach((q, i) => expect((q.angleTo(faced[i]!) * 180) / Math.PI, `${m.act} ${m.t.toFixed(2)}초에 뼈 ${i} 이 돈 각`).toBeLessThan(spin(i)))
      const v = Object.fromEntries(Object.entries(now).map(([k, p]) => [k, p.clone().sub(last![k as keyof typeof now])]))
      for (const [k, p] of Object.entries(v)) {
        const what = `${act} → ${m.act} ${m.t.toFixed(2)}초 ${k}`
        expect(Number.isFinite(p.length()), what).toBe(true)
        expect(p.length(), what).toBeLessThan(LIMIT[k as keyof typeof LIMIT])
        // 몸짓이 바뀌는 걸음에는 빠르기도 이어진다. 빠르게 내리치던 손도 한 걸음에 3분의 2 넘게 멎지 않는다. 진 걸음에만 그 자리에 굳는다: 맞은 흔들림이 조금 남을 뿐이다
        if (m.act === 'fall' && act !== 'fall') expect(p.length(), what).toBeLessThan(0.16)
        else if (m.act !== act && speed) expect(p.distanceTo(speed[k]!), what).toBeLessThan(Math.max(0.26, 0.66 * speed[k]!.length()))
      }
      speed = v
    }
    last = now
    faced = turned
    act = m.act
  }
  return { seen, look }
}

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
        for (const s of hands) {
          expect(Math.abs(above(wrist(m, s)) - PRESS), kind).toBeLessThan(0.02)
          expect(palm(m, s), `${kind}: 손바닥으로 친다`).toBeLessThan(-0.95)
        }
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

  it('팔이 어느 쪽으로 뻗어 있든 어깨의 짚은 팔이 움직인 만큼 따라 눕고, 홱 넘어가지 않는다', () => {
    // 위에서 a, 둘레로 b 만큼 돌아간 쪽 (라디안)
    const to = (a: number, b: number) => new Vector3(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b))
    const D = Math.PI / 180
    for (const s of [1, -1] as const)
      for (let a = 0.5 * D; a < Math.PI; a += 3 * D)
        for (let b = 0; b < 2 * Math.PI; b += 6 * D) {
          const arm = to(a, b)
          for (const next of [to(a + D, b), to(a, b + D / Math.sin(a))])
            expect(drape(arm, s).angleTo(drape(next, s)) / arm.angleTo(next), `위에서 ${(a / D).toFixed(0)}°, 둘레 ${(b / D).toFixed(0)}°`).toBeLessThan(4)
        }
    // 내린 팔에는 그대로 늘어진다
    expect(drape(new Vector3(0, -1, 0), 1).y).toBeLessThan(-0.999)
  })

  it('어깨를 덮은 짚은 가슴이 아니라 팔을 따라 들린다', () => {
    const m = new Motion(land)
    const f = lair(m)
    f.until(() => m.act === 'walk')
    let most = 0
    for (const kind of ['trap', 'rocks', 'slam', 'stomp'] as const) {
      f.cast[kind]()
      f.until(() => m.act === kind)
      f.until(() => m.act !== kind, () => {
        const chest = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m.bones[BONE.waist]!))
        for (const s of [1, -1] as const) {
          const i = s > 0 ? 0 : 1
          const top = point(m, BONE.upper + i, JOINT.shoulder(s))
          const down = new Vector3(0, -1, 0)
          const lies = down.clone().transformDirection(m.bones[BONE.shoulder + i]!)
          const want = drape(elbow(m, s).sub(top).normalize().applyQuaternion(chest.clone().invert()), s).applyQuaternion(chest)
          expect((lies.angleTo(want) * 180) / Math.PI, `${kind} ${m.t.toFixed(2)}초 ${s}`).toBeLessThan(3)
          expect(point(m, BONE.shoulder + i, JOINT.shoulder(s)).distanceTo(top)).toBeLessThan(0.02)
          most = Math.max(most, (lies.angleTo(down.applyQuaternion(chest)) * 180) / Math.PI)
        }
      })
    }
    // 팔을 드는 기술에서는 가슴에서 실제로 크게 들린다
    expect(most).toBeGreaterThan(60)
  })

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
    const { seen, look } = smooth(m)
    const go = (done: () => boolean) => f.until(done, look)
    go(() => m.act === 'walk')
    // 두 손으로 한 번씩 끝까지 내리찍는다
    for (const _ of [1, 2]) {
      f.cast.slam()
      go(() => m.act === 'slam')
      go(() => m.act === 'walk')
    }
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
    const order = ['rise', 'walk', 'slam', 'walk', 'slam', 'walk', 'slam', 'trap', 'walk', 'rocks', 'walk', 'rage', 'stomp', 'walk', 'fall']
    expect(seen.reduce((k, a) => (a === order[k] ? k + 1 : k), 0), seen.join(' ')).toBe(order.length)
  })

  it('어느 기술을 쓰다가 져도 그 자세에서부터 튀지 않고 쓰러진다', () => {
    for (const kind of ['trap', 'rocks', 'slam', 'stomp'] as const)
      for (const at of [0.15, 0.4, 0.75]) {
        const m = new Motion(land)
        const f = lair(m)
        const { look } = smooth(m)
        f.until(() => m.act === 'walk')
        f.cast[kind]()
        f.until(() => m.act === kind && m.t > at, look)
        f.keep = 0
        f.run.hurtFoe(f.run.boss!, 1e12, '#ffffff', false)
        f.until(() => m.act === 'fall' && m.t > FALL.done, look)
      }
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
    // 다 열 때까지 아무것도 끊지 않는다
    Object.assign(f.run.boss!, { slam: 5, skill: 5 })
    f.until(() => m.act !== 'rage')
    // 한 번만 한다
    f.until(() => f.run.boss!.skill < 0.1 || m.act === 'stomp', () => expect(m.act).not.toBe('rage'))
  })

  it('몸을 활짝 열기 전에 다음 기술이 끊으면, 그 기술이 끝난 뒤에 다시 연다', () => {
    for (const [cut, again] of [[0.2, true], [0.6, false]] as const) {
      const m = new Motion(land)
      const f = lair(m)
      f.until(() => m.act === 'walk')
      Object.assign(f.run.boss!, { slam: 9, skill: 9 })
      f.keep = 0.4
      f.until(() => m.act === 'rage')
      Object.assign(f.run.boss!, { slam: 9, skill: 9 })
      f.until(() => m.t > cut)
      expect(m.act).toBe('rage')
      f.cast.slam()
      f.until(() => m.act === 'slam')
      f.until(() => m.act !== 'slam')
      Object.assign(f.run.boss!, { slam: 9, skill: 9 })
      let most = 0
      for (let i = 0; i < 90; i++) {
        f.step()
        if (m.act === 'rage') most = Math.max(most, m.t)
      }
      expect(most > 0.6, `${cut}초에 끊겼을 때`).toBe(again)
      expect(m.act).toBe('walk')
    }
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
/** 구멍을 뚫는 셰이더의 셈을 글 그대로 돌린다. 주인공의 가슴에서 화면으로 (x, y) 미터 떨어지고 ahead 미터 앞에 뜬 점이 얼마나 남고(keep) 얼마나 밝은가(light). 이웃한 네 픽셀의 평균이다 */
function punch(mat: ShaderMaterial) {
  const main = mat.fragmentShader.split('void main(){').at(-1)!
  const lines = main
    .slice(main.indexOf('float d = '), main.lastIndexOf('}'))
    .replace(/length\(\(mat3[^<]*< 1\./, 'false')
    .replace(/\b(?:float|vec2) (?=\w+ = )/g, 'let ')
    .replaceAll('discard', 'return [0, 1]')
    .replaceAll('return;', 'return [1, outColor.rgb];')
  const pixel = new Function('q', 'ahead', 'uHole', 'uSamples', 'gl_FragCoord', `
    const { abs, max, min } = Math, r = 0, uView = 0, outColor = { rgb: 1, a: 1 }
    const vec2 = (x, y) => ({ x, y }), length = (v) => Math.hypot(v.x, v.y), each = (f, v) => (v.x === undefined ? f(v) : vec2(f(v.x), f(v.y)))
    const clamp = (v, a, b) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k, floor = (v) => each(Math.floor, v), mod = (v, k) => each((n) => n - k * Math.floor(n / k), v), dot = () => ahead
    const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
    ${lines}
    return [uSamples > 1 ? Math.floor(outColor.a * uSamples) / uSamples : 1, outColor.rgb]`) as (...a: unknown[]) => [number, number]
  return (x: number, y: number, ahead: number, samples = 4) => {
    const four = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([px, py]) => pixel({ x, y }, ahead, mat.uniforms.uHole!.value, samples, { xy: { x: px! + 6.5, y: py! + 2.5 } }))
    const [keep, light] = [0, 1].map((k) => four.reduce((sum, v) => sum + v[k]!, 0) / 4)
    return { keep: keep!, light: light! }
  }
}
/** 가슴에서 잰 주인공의 몸: 발, 무릎, 가슴, 머리와 두 어깨 (화면의 미터) */
const BODY = [[0, -0.86], [0.2, -0.5], [0, 0], [0, 0.55], [0.35, 0.3], [-0.35, 0.3]] as const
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
    const shown = () => p.scene.children.filter((o) => o.visible)
    // 한 번도 그리지 않았어도 보이는 것이 없다
    expect(shown()).toHaveLength(0)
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
      // 아직 다 옮기지 않은 재질을 입은 것이 하나라도 보이면, 다 옮겨질 때까지 그 장이 멎는다
      expect(shown()).toHaveLength(0)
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

  /** 이번 장에 정말로 그려지는 것들의 재질. 그림자에 그린 것이 앞이다 */
  function look(p: ReturnType<typeof painter>, sage: Sage, run: Run) {
    sage.draw(sheet().to, run, { x: 0, y: 0, z: 0 })
    p.drawn.length = 0
    p.shadows()
    const main = p.scene.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh && o.visible).map((o) => o.material)
    const list = [...(p.mesh().visible ? p.drawn.map((d) => d.material) : []), ...main].map(material).filter((m) => m.visible)
    const name = (m: ShaderMaterial) => (!/uBones|uHole/.test(m.vertexShader + m.fragmentShader) ? '땅' : !/uBones/.test(m.vertexShader) ? '바위' : m.alphaToCoverage ? '비치는 몸' : m.fragmentShader.includes('outColor') ? '몸' : '그림자')
    return [...new Set(list.map(name))]
  }

  it('모델이 오면 처음 그리는 것을 한 장에 하나씩만 미리 그려 본다. 다 그려 본 뒤에는 아무것도 그리지 않는다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const run = new Run(nightMeta(), seeded(3))
    sage.join(kit)
    // 첫 장에는 점들만 올라간다: 묶음은 보이고 재질은 아무것도 그리지 않는다
    expect([look(p, sage, run), p.mesh().visible]).toEqual([[], true])
    const frames = Array.from({ length: 7 }, () => look(p, sage, run))
    expect(frames).toEqual([['그림자'], ['몸'], ['비치는 몸'], ['바위'], ['땅'], [], []])
    expect(p.mesh().visible).toBe(false)
  })

  it('미리 그려 보는 것은 모두 한 점으로 줄어 있어 보이지 않고, 싸움에 나오는 바위 · 뿌리 · 흙판 · 깨진 조각이 하나도 빠지지 않는다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const run = new Run(nightMeta(), seeded(3))
    const { roots } = sage as unknown as { roots: Record<'rock' | 'thorn' | 'slab' | 'chunk', Batch> }
    sage.join(kit)
    /** 크기를 정하는 아홉 칸 가운데 가장 큰 것 */
    const size = (m: ArrayLike<number>) => Math.max(...[0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => Math.abs(m[i]!)))
    const tried = Array.from({ length: 6 }, () => {
      look(p, sage, run)
      if (p.mesh().visible) for (const b of sage.motion.bones) expect(size(b.elements)).toBe(0)
      const shown = (['rock', 'thorn', 'slab', 'chunk'] as const).filter((k) => roots[k].mesh.visible)
      for (const k of shown) expect([k, roots[k].mesh.count, size(roots[k].mesh.instanceMatrix.array)]).toEqual([k, 1, 0])
      return [p.mesh().visible, ...shown]
    })
    expect(tried).toEqual([[true], [true], [true], [true], [false, 'rock'], [false, 'thorn', 'slab', 'chunk']])
  })

  it('미리 그려 보다가 현자가 깨어나면 그 장부터 온전히 선다', () => {
    for (const tried of [0, 1, 2, 3, 4, 5]) {
      const p = painter()
      const sage = new Sage(p.own, land as never, 2)
      const f = lair(sage)
      sage.join(kit)
      for (let i = 0; i < tried; i++) look(p, sage, f.run)
      f.until(() => sage.motion.act !== 'none')
      expect(look(p, sage, f.run), `${tried}장 뒤`).toEqual(['그림자', '몸'])
      expect(look(p, sage, f.run)).toEqual(['그림자', '몸'])
    }
  })

  it('일꾼이 답도 오류도 없으면 때가 지나 거두고 다시 부르며, 그때마다 두 배를 기다린다. 오류가 난 것은 기다린 것이 아니라서 늘리지 않는다', async () => {
    vi.useFakeTimers()
    const hands: { onmessage: (e: unknown) => void; onerror: (e: unknown) => void; gone: boolean }[] = []
    vi.stubGlobal('Worker', class {
      onmessage = () => {}
      onerror = () => {}
      gone = false
      constructor() {
        hands.push(this)
      }
      postMessage() {}
      terminate() {
        this.gone = true
      }
    })
    onTestFinished(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })
    const p = painter()
    p.own.warm = async () => {}
    const sage = new Sage(p.own, land as never, 2)
    const why: string[] = []
    const got = again(() => sage.load(), (e) => why.push((e as Error).message), async () => {})
    expect(PATIENCE).toBeGreaterThanOrEqual(60_000)
    // 끊긴 것은 바로 다시 받고, 기다리는 시간은 그대로다
    hands[0]!.onerror({ message: '끊김' })
    await vi.advanceTimersByTimeAsync(PATIENCE - 1)
    expect([hands.length, hands[0]!.gone, hands[1]!.gone]).toEqual([2, true, false])
    await vi.advanceTimersByTimeAsync(1)
    expect([hands.length, hands[1]!.gone]).toEqual([3, true])
    await vi.advanceTimersByTimeAsync(2 * PATIENCE - 1)
    expect([hands.length, hands[2]!.gone]).toEqual([3, false])
    await vi.advanceTimersByTimeAsync(1)
    expect([hands.length, hands[2]!.gone]).toEqual([4, true])
    await vi.advanceTimersByTimeAsync(4 * PATIENCE - 1)
    expect([hands.length, hands[3]!.gone, p.mesh().geometry.drawRange.count]).toEqual([4, false, Infinity])
    hands[3]!.onmessage({ data: kit })
    await got
    expect([look(p, sage, new Run(nightMeta(), seeded(3))), p.mesh().visible, hands[3]!.gone, vi.getTimerCount()]).toEqual([[], true, true, 0])
    expect(why).toEqual([expect.stringContaining('끊김'), expect.stringContaining(` ${PATIENCE / 1000}초`), expect.stringContaining(` ${(2 * PATIENCE) / 1000}초`)])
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

  it('구멍은 주인공의 온몸을 드러내고, 곁에 예고가 있으면 피할 자리까지 넓어진다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    f.until(() => sage.motion.act === 'walk')
    const { root } = sage.motion
    const body = { x: root.x, y: 0, z: root.z - 3 }
    /** 예고가 주인공에게서 옆으로 away 미터 떨어져 있을 때의 구멍 */
    const open = (away: number) => {
      const at = { x: f.run.hero.x + (body.x + away - land.at(f.run.hero.x, 0).x) / METER, y: f.run.hero.y + (body.z - land.at(0, f.run.hero.y).z) / METER }
      f.run.teles = [{ ...at, r: 24, t: 1, total: 1, dmg: 0, by: -1 }] as never
      for (let i = 0; i < 90; i++) {
        sage.update(f.run, [], 0, DT)
        sage.draw(sheet().to, f.run, body)
      }
      return punch(material(p.mesh().material))
    }
    const calm = open(9)
    for (const [x, y] of BODY) {
      expect(calm(x, y, 3).keep, `${x}, ${y}`).toBeLessThan(0.1)
      // 주인공보다 뒤나 바로 곁에 있는 몸은 뚫지 않는다
      expect(calm(x, y, 1)).toEqual({ keep: 1, light: 1 })
    }
    // 구멍은 몸만큼이다. 그 밖의 현자는 그대로 보이고, 테두리에서는 어두워지며 성겨진다
    for (const [x, y] of [[1.4, 0], [-1.4, 0], [0, 1.8], [0, -1.8]] as const) expect(calm(x, y, 3)).toEqual({ keep: 1, light: 1 })
    const rim = calm(1.08, 0, 3)
    expect(rim.keep).toBeGreaterThan(0.3)
    expect(rim.keep).toBeLessThan(0.8)
    expect(rim.light).toBeLessThan(0.85)
    // 한 픽셀을 몇 번 나눠 찍든, 나눠 찍지 못하는 기기에서도 이웃한 네 픽셀이 나눠 맡아 남는 몫이 같다
    for (const n of [1, 2, 4, 8])
      for (let x = 0.9; x < 1.3; x += 0.05) expect(Math.abs(calm(x, 0, 3, n).keep - calm(x, 0, 3, 64).keep), `${n}번 ${x.toFixed(2)}`).toBeLessThan(0.15 / n)
    // 예고가 곁에 있을 때만 두 걸음 옆까지 드러난다. 구멍은 하나라 넓히기 전에 먼저 잰다
    for (const s of [1, -1]) expect(calm(1.2 * s, -0.7, 3).keep).toBeGreaterThan(0.6)
    const wary = open(1.5)
    for (const s of [1, -1]) expect(wary(1.2 * s, -0.7, 3).keep).toBeLessThan(0.1)
    // 바위는 몸에 겹친 데만, 다 걷지 않고 뚫는다: 머리 위로 떨어지는 것이 보여야 한다
    const rock = punch(material((sage.roots as unknown as Ground).rock.mesh.material))
    expect(rock(0, 0, 3).keep).toBeGreaterThan(0.2)
    expect(rock(0, 0, 3).keep).toBeLessThan(0.45)
    expect(rock(0.85, 0, 3)).toEqual({ keep: 1, light: 1 })
  })

  it('뿔 끝이 발을 가리는 데까지 구멍이 열려 있다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    const { motion } = sage
    const n = model.pos.length / 3
    /** 지금 몸짓이 뒤로 몇 미터에 선 발까지 가리나. 비스듬히 내려다보니 높은 것일수록 멀리 가린다 */
    const cover = () => {
      const [a, b, floor] = [new Vector3(), new Vector3(), land.height(motion.root.x, motion.root.z)]
      let far = 0
      for (let i = 0; i < n; i += 5) {
        const [u, v, share] = model.bone.subarray(i * 4, i * 4 + 3) as unknown as [number, number, number]
        b.fromArray(model.pos, i * 3)
        a.copy(b).applyMatrix4(motion.bones[u]!)
        a.lerp(b.applyMatrix4(motion.bones[v]!), share)
        far = Math.max(far, (a.y - floor) / Math.tan(TILT) - (a.z - motion.root.z))
      }
      return far
    }
    const opened = (behind: number) => {
      for (let i = 0; i < 40; i++) {
        sage.update(f.run, [], 0, DT)
        sage.draw(sheet().to, f.run, { x: motion.root.x, y: 0, z: motion.root.z - behind })
      }
      return material(p.mesh().material).alphaToCoverage
    }
    f.until(() => motion.act === 'walk')
    for (const kind of ['trap', 'rocks', 'slam', 'stomp'] as const) {
      f.until(() => motion.act === 'walk')
      f.cast[kind]()
      f.until(() => motion.act === kind && motion.t > 0.4)
      const far = cover()
      expect(far, kind).toBeGreaterThan(5)
      expect(opened(far - 0.05), `${kind} ${far.toFixed(1)}m`).toBe(true)
      expect(opened(0.2), kind).toBe(true)
    }
    expect(opened(14)).toBe(false)
    expect(opened(-1)).toBe(false)
  })

  it('구멍은 옆으로 몸과 두 팔이 가리는 데까지만 열린다', () => {
    const p = painter()
    const sage = new Sage(p.own, land as never, 2)
    const f = lair(sage)
    sage.join(kit)
    const { motion } = sage
    f.until(() => motion.act === 'walk')
    /** 뒤에 선 주인공을 옆으로 몇 미터까지 가리나 */
    const wide = () => {
      const [a, b, floor] = [new Vector3(), new Vector3(), land.height(motion.root.x, motion.root.z)]
      let far = 0
      for (let i = 0; i < model.pos.length / 3; i += 5) {
        const [u, v, share] = model.bone.subarray(i * 4, i * 4 + 3) as unknown as [number, number, number]
        b.fromArray(model.pos, i * 3)
        a.copy(b).applyMatrix4(motion.bones[u]!)
        a.lerp(b.applyMatrix4(motion.bones[v]!), share)
        if ((a.y - floor) / Math.tan(TILT) - (a.z - motion.root.z) > 1.5) far = Math.max(far, Math.abs(a.x - motion.root.x))
      }
      return far
    }
    const opened = (aside: number) => {
      for (let i = 0; i < 40; i++) {
        sage.update(f.run, [], 0, DT)
        sage.draw(sheet().to, f.run, { x: motion.root.x + aside, y: 0, z: motion.root.z - 3 })
      }
      return material(p.mesh().material).alphaToCoverage
    }
    for (const kind of ['trap', 'rocks', 'slam', 'stomp'] as const) {
      f.until(() => motion.act === 'walk')
      f.cast[kind]()
      f.until(() => motion.act === kind && motion.t > 0.4)
      const far = wide()
      expect(far, kind).toBeGreaterThan(2)
      for (const s of [1, -1]) {
        expect(opened(s * (far - 0.1)), `${kind} ${far.toFixed(1)}m`).toBe(true)
        expect(opened(s * (far + 1.5)), `${kind} ${far.toFixed(1)}m`).toBe(false)
      }
    }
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
      const zones = roots.patches.map(({ tele, torn }) => ({ ...land.at(tele.x, tele.y), r: tele.r * METER, torn }))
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

  it('바위가 떨어질 자리에는 다가올수록 넓고 짙은 그늘이 진다', () => {
    const { roots, play } = lairs()
    const seen = new Map<number, { u: number; w: number; alpha: number }[]>()
    play('rocks', ({ marks }) => {
      for (const q of roots.patches) {
        if (q.skill !== 'rocks' || q.after) continue
        const at = land.at(q.tele.x, q.tele.y)
        const shade = marks.filter((m) => m.shape[0] === SHAPE.shade && Math.hypot(m.x - at.x, m.z - at.z) < 0.01)
        expect(shade).toHaveLength(1)
        seen.set(q.nth, [...(seen.get(q.nth) ?? []), { u: q.tele.t, w: shade[0]!.w / (q.tele.r * METER), alpha: shade[0]!.alpha! }])
      }
    })
    expect(seen.size).toBe(3)
    for (const list of seen.values()) {
      const [first, last] = [list[0]!, list.at(-1)!]
      expect(first.w).toBeLessThan(0.5)
      expect(first.alpha).toBeLessThan(0.45)
      expect(last.u).toBeLessThan(0.03)
      expect(last.w).toBeGreaterThan(0.75)
      expect(last.alpha).toBeGreaterThan(0.8)
      list.forEach((v, i) => i && expect(v.w >= list[i - 1]!.w && v.alpha >= list[i - 1]!.alpha, `${v.u}`).toBe(true))
    }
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
