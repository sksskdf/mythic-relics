import { describe, expect, it, onTestFinished, vi } from 'vitest'

import type { Audio } from '../src/audio/audio'
import { FUSE_EMBER, THOR_RELIC_IDS, type ThorRelicId } from '../src/data/classes'
import { RELICS, SETS, type RelicId } from '../src/data/relics'
import type { FoeKind } from '../src/data/world'
import { clipAt, moved, PUNCHES } from '../src/dev/fist-clips'
import { GROWS } from '../src/dev/grow-clips'
import type { GrowSave } from '../src/game/growth'
import { CELL, isWalk, MAP_H, MAP_W, REGION_W, regionX0, routeIndex, type WorldMap } from '../src/game/map'
import { worldMap, type Foe, type Run, type RunEvent } from '../src/game/run'
import { Danger, dashZone, fireZone, inside } from '../src/look3d/danger'
import { grain, type Batch, type Painter } from '../src/look3d/draw'
import { Feel, SWEEP } from '../src/look3d/feel'
import { FistLight } from '../src/look3d/fist-light'
import { MASKS, Troupe } from '../src/look3d/foes'
import { Gods, type Sheets } from '../src/look3d/gods'
import { BEYOND, ENOUGH, LAIR_LEFT, LAIR_NEAR, LAIR_STOP, TRY, type Goal, type Guide } from '../src/look3d/guide'
import { Kiln, LATER, PACK, WOODS } from '../src/look3d/kiln'
import { Land, METER, viewOf } from '../src/look3d/land'
import { CURL, Marks, PLAIN, SHAPE, type Lights, type Mark } from '../src/look3d/marks'
import { MODELS } from '../src/look3d/models'
import { rng, type Baked } from '../src/look3d/models/clay'
import { Governor, HIGH, LOW, Meter, pickQuality } from '../src/look3d/quality'
import { Relics } from '../src/look3d/relics'
import { DEMO_RELICS, Night, nightMeta, REGION, sift, type Start } from '../src/look3d/start'
import { Trail } from '../src/look3d/trail'
import { EFFECT, SET_EFFECT } from '../src/look3d/words'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

type Size = readonly [number, number]
/** size 크기의 빈 문서에 hud 를 세우고, 앞 장에서 dt 초 뒤의 한 장을 그린다. 따로 말하지 않으면 화살표가 쉬는 0.7초와 더 기다리는 0.5초가 다 지나도록 1.25초를 보낸다. look 은 화면의 가운데가 주인공에게서 벗어난 만큼과, 고르는 창이 떴나. draw 가 돌려주는 것은 떠 있는 표지의 종류이고, 꺼졌으면 빈 글이다. pose 는 표지의 부리가 도는 각도(라디안, 오른쪽이 0이고 아래가 π/2)와 짙기이고, dots 는 위 가운데에 선 점의 수와 그것이 사라지는 중인가다 */
async function board(run: Run, guide: Guide, size: Size = [390, 844]) {
  // 무엇을 시켜도 받아 준다. 요소는 적은 것을 기억한다
  const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank), set: () => true, apply: () => blank })
  const rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0 }
  const made: { className: string; innerHTML: string; style: Record<string, string> }[] = []
  const createElement = () => {
    const kept = { className: '', innerHTML: '', style: {}, dataset: {}, getBoundingClientRect: () => rect }
    made.push(new Proxy(kept, { get: (e, k) => (k in e ? e[k as 'className'] : blank) }))
    return made.at(-1)
  }
  const page = { document: { createElement, body: blank }, matchMedia: () => ({ matches: true }), ResizeObserver: class { observe() {} }, DOMRect: class {}, screen: {}, innerWidth: size[0], innerHeight: size[1], devicePixelRatio: 1 }
  for (const [k, v] of Object.entries(page)) vi.stubGlobal(k, v)
  onTestFinished(() => void vi.unstubAllGlobals())
  const { Hud } = await import('../src/look3d/hud')
  const hud = new Hud(blank as Audio, guide)
  const [mark, way, task] = ['mark', 'way', 'task'].map((name) => made.find((e) => e.className === name)!) as [typeof made[0], typeof made[0], typeof made[0]]
  const at = (x: number, y: number) => ({ x: x * METER, z: y * METER })
  const look = { x: 0, y: 0, busy: false }
  return {
    hud,
    look,
    draw: (dt = 1.25, events: readonly RunEvent[] = []) => {
      const { x, z } = at(run.hero.x + look.x, run.hero.y + look.y)
      hud.update(events, { x: 0, y: 0 }, dt, look.busy)
      hud.draw(run, at, x, z, viewOf(...size).half)
      return mark.className.replace(/^mark( on )?/, '')
    },
    pose: () => [+way.style.transform!.slice('rotate('.length, -'rad)'.length), +mark.style.opacity!],
    dots: () => [task.innerHTML.split('<i></i>').length - 1, task.className.includes('done')],
  }
}

/** 시작 상태를 한눈에: 저장 전부와 이 목숨이 든 것 */
const state = ({ run }: Night) =>
  structuredClone({ meta: run.meta, relics: run.relics, classes: run.classes, embers: run.embers, level: run.level, xp: run.xp, need: run.need, hp: run.hero.hp, max: run.hero.max, rerolls: run.rerolls, x: run.hero.x, y: run.hero.y, queue: run.pickQueue })

describe('밤숲 데모의 시작 상태', { timeout: 120_000 }, () => {
  /** 봇 한 판. 사람처럼 0.25초 늦게 움직이고, 현자에게 쓰러지면 다시 싸운다. first 는 메긴교르드가 나온 첫 창에서 그것을 고르나, relic 은 토르의 유물 가운데 무엇을 고르나. 터가 열리기 전에 그 가운데로 가장 가까이 간 거리를 돌려준다 */
  const play = (night: Night, first = true, seen = new Set<string>(), relic?: ThorRelicId) => {
    const { run } = night
    const dt = 1 / 30
    const lag: { x: number; y: number }[] = []
    let near = Infinity
    for (let windows = 0, end = run.t + 420; run.t < end; ) {
      if (night.over === 'beaten') {
        seen.add('beaten')
        night.restart('lair')
      } else if (night.over) break
      if (night.asking) {
        const o = night.botPick(relic)
        const list = night.asking
        // 토르가 될 유물은 고를 때까지 창마다 맨 앞에, 고르면 바로 합쳐지는 단계로 있다
        if (!run.relics.megingjord) expect(list[0]).toMatchObject({ id: 'megingjord', level: FUSE_EMBER })
        night.pick(!first && windows++ === 0 ? list.find((x) => x.id !== 'megingjord')! : o)
        continue
      }
      lag.push(night.botMove())
      for (const e of night.step(dt, lag.length > 0.25 / dt ? lag.shift()! : { x: 0, y: 0 })) seen.add(e.type)
      if (!night.guide.open) near = Math.min(near, Math.hypot(run.hero.x - night.lair.x, run.hero.y - night.lair.y))
    }
    return near
  }
  const night = (seed: number) => {
    const n = new Night(seeded(seed))
    n.run.spawnRadius = 350
    return n
  }

  it('토르가 되어 숲의 끝의 현자를 이기면 끝난다. 처음부터 다시 해도, 쓰러져도 시작 상태로 돌아온다', () => {
    const n = night(31)
    const { run } = n
    const first = state(n)
    expect(first).toMatchObject({ meta: nightMeta(), relics: { mjolnir: 5, aegis: 5, idun: 5 }, classes: [], embers: 1, level: 24 })
    const seen = new Set<string>()
    const near = play(n, true, seen)
    expect(n.over, JSON.stringify({ relics: run.relics, classes: run.classes, t: run.t })).toBe('thor')
    // 터가 열리기 전에는 막는 선까지만 간다
    expect(near).toBeLessThan(LAIR_STOP + 30)
    expect(near).toBeGreaterThanOrEqual(LAIR_STOP)
    expect([...seen]).toEqual(expect.arrayContaining(['relicFound', 'fuse', 'thunder', 'bolt', 'ring', 'bearer', 'thorRelic', 'thorCall', 'boss', 'victory']))
    expect(n.tried).toContain(run.thor!.relic)
    expect(n.calls).toBeGreaterThanOrEqual(TRY)
    expect(Object.keys(run.relics).every((id) => (DEMO_RELICS as string[]).includes(id))).toBe(true)
    // 끝난 동안에는 아무 일도 일어나지 않는다
    const t = run.t
    expect(n.step(1 / 60, { x: 1, y: 0 })).toEqual([])
    expect(run.t).toBe(t)

    const rise = () => {
      for (let i = 0; i < 600; i++) if (n.step(1 / 60, { x: 0, y: 0 }).some((e) => e.type === 'revive')) return
      throw new Error('일어나지 않았다')
    }
    n.restart()
    rise()
    expect([n.asking, n.over]).toEqual([null, null])
    expect(state(n)).toEqual(first)

    // 토르의 유물 앞까지 와 본 뒤로는 쓰러지면 어디서부터 다시 할지 묻는다
    const fall = () => {
      run.hero.hp = -1e9
      for (let i = 0; i < 600 && !n.over; i++) n.step(1 / 60, { x: 0, y: 0 })
      expect(n.over).toBe('fallen')
      expect(run.meta).toEqual(nightMeta())
    }
    fall()
    n.restart()
    rise()
    expect(state(n)).toEqual(first)
    fall()
    n.restart('relic')
    rise()
    expect([run.classes.map((c) => c.id), run.thor!.relic, run.thor!.left(), run.level, n.calls]).toEqual([['thor'], null, 0, 24, 0])
    expect(run.hero.hp).toBe(run.hero.max)
    play(n)
    expect(n.over).toBe('thor')
  })

  it('토르의 유물 앞까지 가 보지 못하고 쓰러지면 묻지 않고 시작 상태로 일어난다', () => {
    const n = night(31)
    const first = state(n)
    // 그 사이 얻은 신앙과 유물은 남지 않는다
    n.run.meta.faith += 90
    n.run.choose({ id: 'megingjord', level: 1, up: 1, synergy: null })
    expect(state(n)).not.toEqual(first)
    n.run.hero.hp = -1e9
    for (let i = 0; i < 600; i++) {
      const up = n.step(1 / 60, { x: 0, y: 0 }).some((e) => e.type === 'revive')
      expect(n.over).toBeNull()
      if (up) break
    }
    expect(state(n)).toEqual(first)
  })

  it('고르기 직전부터 다시 하며 토르의 유물 셋을 잇달아 끝까지 한다', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const n = night(seed * 57)
      THOR_RELIC_IDS.forEach((relic, i) => {
        if (i) n.restart('relic')
        play(n, true, new Set(), relic)
        const why = `씨앗 ${seed * 57}, ${relic}, ${n.run.lifeT.toFixed(0)}초`
        expect([n.over, n.run.thor!.relic], why).toEqual(['thor', relic])
        expect([...n.tried], why).toEqual(THOR_RELIC_IDS.slice(0, i + 1))
      })
    }
  })

  /** 토르가 되어 터 바로 앞에 섰다. 다른 유물은 다 얻은 셈 친다: 봇이 두고 온 것을 가지러 돌아가지 않게 */
  const front = (seed = 9) => {
    const n = new Night(seeded(seed), { thor: true })
    const { run, lair } = n
    const [x, y] = run.map.route.filter(([x, y]) => x < lair.x && Math.hypot(x - lair.x, y - lair.y) > LAIR_STOP + 2).at(-1)!
    run.spawnRadius = 350
    Object.assign(run.hero, { x, y })
    Object.assign(n.guide, { relics: [] })
    return n
  }

  it('터 바로 앞에서 토르의 유물을 골라도 벼락을 불러 보고 나서 터가 열린다. 끝내 못 불러도 한참 싸웠으면 열린다', () => {
    const at = (relic: ThorRelicId) => {
      const n = front()
      n.run.choose({ id: 'thor', thor: relic, level: 0, synergy: null })
      return n
    }
    for (const relic of THOR_RELIC_IDS) {
      const n = at(relic)
      let first = 0
      for (let i = 0; i < 60 * 180 && !n.guide.open; i++) {
        n.run.hero.hp = n.run.hero.max
        if (n.asking) n.pick(n.botPick(relic))
        if (n.step(1 / 60, n.botMove()).some((e) => e.type === 'thorCall')) first ||= n.run.lifeT
      }
      const why = `${relic}, 벼락 ${n.calls}번, 처음 ${first.toFixed(1)}초, ${n.run.lifeT.toFixed(1)}초`
      expect([n.guide.open, n.over], why).toEqual([true, null])
      expect(first, why).toBeGreaterThan(0)
      expect(first, why).toBeLessThan(30)
      expect(n.calls >= TRY || n.run.lifeT > ENOUGH, why).toBe(true)
    }
    // 모여든 적에게 맞아 밀려나도 제자리에 세워 둔다
    const idle = at('chariot')
    const spot = { x: idle.run.hero.x, y: idle.run.hero.y }
    for (let i = 0; i < 60 * 60 && !idle.guide.open; i++) {
      Object.assign(idle.run.hero, spot, { hp: idle.run.hero.max })
      if (idle.asking) idle.pick(idle.botPick())
      idle.step(1 / 60, { x: 0, y: 0 })
    }
    expect([idle.guide.open, idle.calls]).toEqual([true, 0])
    expect(idle.run.lifeT).toBeGreaterThan(ENOUGH)
    expect(idle.run.lifeT).toBeLessThan(ENOUGH + 1)
  })

  it('터는 어디에 서 있든 열린다. 다시 고르면 부른 벼락도 시간도 처음부터 센다', () => {
    const stand = () => {
      const n = front()
      const { run } = n
      const take = () => run.choose({ id: 'thor', thor: 'chariot', level: 0, synergy: null })
      take()
      const near = { x: run.hero.x, y: run.hero.y }
      const [x, y] = run.map.route.filter(([x]) => x < n.lair.x - 700).at(-1)!
      return {
        n,
        take,
        far: { x, y },
        call: (times: number) => run.events.push(...Array.from({ length: times }, () => ({ type: 'thorCall', relic: 'chariot', x: 0, y: 0, r: 64, hits: 1 }) as const)),
        /** 열리거나 sec 초가 지날 때까지 세워 둔다. 지난 시간을 돌려준다 */
        wait: (sec: number, at = near) => {
          const from = run.lifeT
          while (!n.guide.open && run.lifeT < from + sec) {
            Object.assign(run.hero, at, { hp: run.hero.max })
            if (n.asking) n.pick(n.botPick())
            n.step(1 / 60, { x: 0, y: 0 })
          }
          return run.lifeT - from
        },
      }
    }
    // 멀리서 세 번을 다 부르면 그 걸음에
    const done = stand()
    done.wait(5, done.far)
    done.call(TRY - 1)
    expect(done.wait(1, done.far)).toBeCloseTo(1, 1)
    done.call(1)
    expect(done.wait(9, done.far)).toBeLessThan(0.05)
    expect([done.n.guide.open, done.n.over]).toEqual([true, null])
    // 다 못 불렀으면 시간이 되었을 때
    const slow = stand()
    slow.call(1)
    expect(slow.wait(ENOUGH + 9, slow.far)).toBeCloseTo(ENOUGH, 0)
    expect([slow.n.guide.open, slow.n.calls]).toEqual([true, 1])
    // 다시 고르면 닫히고, 고른 때부터 다시 센다
    slow.n.restart('relic')
    for (let i = 0; i < 120 && !slow.n.asking; i++) slow.n.step(1 / 60, { x: 0, y: 0 })
    expect(slow.n.guide.open).toBe(false)
    slow.n.pick(slow.n.botPick('chariot'))
    expect(slow.wait(ENOUGH + 9)).toBeCloseTo(ENOUGH, 0)
    expect([slow.n.guide.open, slow.n.calls]).toEqual([true, 0])
  })

  it('토르의 유물을 고르면 터가 열릴 때까지 적이 화면 밖에서 곁으로 모여든다: 벼락을 세 번 다 불렀어도 현자가 아직 안 왔으면 계속 온다', () => {
    for (const relic of THOR_RELIC_IDS) {
      const n = front()
      const { run } = n
      const { x, y } = run.hero
      const { half, spawn } = viewOf(390, 844)
      n.half = { x: half.x / METER, y: half.z / METER }
      run.spawnRadius = spawn
      // 규칙이 보내는 떠돌이와 박쥐는 끈다
      Object.assign(run, { wanderT: 1e9, swarmT: 1e9 })
      const known = new Set<number>()
      const close = new Set<number>()
      /** 그동안 온 적의 종류 */
      const watch = (seconds: number) => {
        const came: FoeKind[] = []
        for (let i = 0; i < seconds * 60; i++) {
          Object.assign(run.hero, { x, y, hp: run.hero.max })
          // 다 부른 뒤에도 끝나지 않고 지켜본다
          n.over = null
          n.step(1 / 60, { x: 0, y: 0 })
          for (const f of run.foes) if (!f.pack && Math.hypot(f.x - x, f.y - y) < 130) close.add(f.id)
          for (const f of run.foes) {
            if (known.has(f.id)) continue
            known.add(f.id)
            if (f.pack) continue
            came.push(f.kind)
            // 화면 안에서 불쑥 생기지 않고, 벽에 갇히지도 않는다
            expect(Math.abs(f.x - x) > n.half.x || Math.abs(f.y - y) > n.half.y, `${relic} ${(f.x - x).toFixed(0)},${(f.y - y).toFixed(0)}`).toBe(true)
            expect(run.blocked(f.x, f.y)).toBe(false)
          }
        }
        return came
      }
      expect(watch(8), relic).toEqual([])
      run.choose({ id: 'thor', thor: relic, level: 0, synergy: null })
      const came = watch(8)
      expect(came.length, relic).toBeGreaterThanOrEqual(6)
      expect(close.size, relic).toBeGreaterThanOrEqual(6)
      expect(run.foes.filter((f) => f.hp > 0).length, relic).toBeLessThan(40)
      // 쇠장갑은 내달리거나 쏘는 적이 있어야 받을 것이 있다
      if (relic === 'gloves') expect(came.filter((k) => k === 'runner' || k === 'shooter').length).toBeGreaterThan(came.length / 2)
      // 다 불렀는데 현자가 아직 안 왔다. 곁이 차 있으면 더 오지 않으므로, 온 적은 치운다
      n.ready = false
      n.guide.calls = TRY
      run.foes = run.foes.filter((f) => f.pack)
      expect(watch(3).length, `${relic}: 터가 닫혀 있으면 계속 온다`).toBeGreaterThanOrEqual(6)
      expect(n.guide.open).toBe(false)
      // 터는 걸음의 끝에 열린다: 그 걸음까지는 올 수 있다
      n.ready = true
      watch(1 / 60)
      expect(n.guide.open).toBe(true)
      expect([n.asking, watch(8)], `${relic}: 열렸으면 그만 온다`).toEqual([null, []])
    }
    // 컴퓨터에서는 화면 밖이 250 넘게 멀다. 제 걸음(1초에 20~45)으로는 한참 걸리므로 곁까지는 뛰어온다
    const n = front()
    const { x, y } = n.run.hero
    n.run.choose({ id: 'thor', thor: 'hook', level: 0, synergy: null })
    const start = new Map<Foe, { t: number; d: number }>()
    const gains: number[] = []
    for (let i = 0; i < 60 * 4; i++) {
      Object.assign(n.run.hero, { x, y, hp: n.run.hero.max })
      n.step(1 / 60, { x: 0, y: 0 })
      for (const f of n.run.foes) {
        const d = Math.hypot(f.x - x, f.y - y)
        if (f.pack || d < 130) continue
        const from = start.get(f)
        if (!from) start.set(f, { t: i, d })
        else if (i - from.t === 60) gains.push(from.d - d)
      }
    }
    expect(gains.length).toBeGreaterThan(5)
    expect(Math.min(...gains)).toBeGreaterThan(60)
  })

  it('화살표만 보고 곧게 걸어도 첫 유물 앞에서 쓰러지는 판이 스물넷에 넷을 넘지 않는다', () => {
    let fell = 0
    for (let seed = 1; seed <= 24; seed++) {
      const n = new Night(seeded(seed * 57))
      const { run, guide } = n
      const { route } = run.map
      run.spawnRadius = viewOf(390, 844).spawn
      let down = false
      for (let i = 0; i < 60 * 240 && !n.asking; i++) {
        const h = run.hero
        const goal = guide.goal(run)
        const [from, to] = [routeIndex(run.map, h.x, h.y), routeIndex(run.map, goal.x, goal.y)]
        const [x, y] = Math.abs(to - from) > 10 ? route[from + Math.sign(to - from) * 8]! : [goal.x, goal.y]
        const d = Math.hypot(x - h.x, y - h.y) || 1
        if (n.step(1 / 60, { x: (x - h.x) / d, y: (y - h.y) / d }).some((e) => e.type === 'down')) down = true
      }
      expect(n.asking, `씨앗 ${seed * 57}`).toBeTruthy()
      if (down) fell++
    }
    expect(fell).toBeLessThanOrEqual(4)
  })

  it('「다시 고르기」를 누르면 2초 안에 토르의 유물을 고르는 창이 뜬다: 이긴 뒤에도 쓰러진 뒤에도, 앞서 고른 것은 무르고', () => {
    const n = night(31)
    const { run } = n
    /** 끌던 손가락을 그대로 대고 있어도 된다 */
    const redo = (after: Night['over']) => {
      expect(n.over).toBe(after)
      n.restart('relic')
      const seen: string[] = []
      let t = 0
      for (; t < 2 && !n.asking; t += 1 / 60) {
        seen.push(...n.step(1 / 60, { x: 1, y: 0 }).map((e) => e.type))
        // 그사이 다른 데를 가리키지 않는다
        if (!n.asking) expect(n.guide.goal(run)).toMatchObject({ text: '토르의 유물을 고른다', arrow: false, left: 0 })
      }
      expect(n.asking?.map((o) => o.thor), `${t.toFixed(1)}초`).toEqual(THOR_RELIC_IDS)
      // 유물을 주웠을 때처럼 빛기둥이 서고 나서 뜬다
      expect(seen).toEqual(['revive', 'relicFound'])
      expect([run.hasClass('thor'), run.thor!.relic, n.calls, run.safeAt(run.hero.x, run.hero.y)]).toEqual([true, null, 0, true])
    }
    play(n, true, new Set(), 'gloves')
    redo('thor')
    n.pick(n.botPick('hook'))
    expect(run.thor!.relic).toBe('hook')
    for (let i = 0; i < 600 && !n.over; i++) {
      run.hero.hp = -1e9
      n.step(1 / 60, { x: 0, y: 0 })
    }
    redo('fallen')
    // 고르면 끝까지 간다
    play(n, true, new Set(), 'chariot')
    expect([n.over, run.thor!.relic, [...n.tried]]).toEqual(['thor', 'chariot', ['gloves', 'hook', 'chariot']])
  })

  it('토르의 유물을 고른 채 여는 점검용 시작에서도, 다시 고른 뒤 쓰러지면 그 유물부터 다시 할 수 있다', () => {
    const n = new Night(seeded(31), { thor: 'hook' })
    n.restart('relic')
    for (let i = 0; i < 120 && !n.asking; i++) n.step(1 / 60, { x: 0, y: 0 })
    n.pick(n.botPick('chariot'))
    for (let i = 0; i < 600 && !n.over; i++) {
      n.run.hero.hp = -1e9
      n.step(1 / 60, { x: 0, y: 0 })
    }
    expect([n.over, n.run.thor!.relic]).toEqual(['fallen', 'chariot'])
  })

  for (const [name, first] of [['창이 뜨자마자 메긴교르드를 고르는', true], ['첫 창에서는 다른 것을 고르는', false]] as const)
    it(`${name} 봇 열두 판이 모두 토르가 되어 현자를 이긴다`, () => {
      let fell = 0
      for (let seed = 1; seed <= 12; seed++) {
        const n = night(seed * 31)
        const seen = new Set<string>()
        play(n, first, seen)
        expect(n.over, `씨앗 ${seed * 31}, ${n.run.t.toFixed(0)}초, ${JSON.stringify(n.run.relics)}`).toBe('thor')
        if (seen.has('beaten')) fell++
      }
      // 체력이 차는 유물 없이 온 판은 한 번 쓰러지기도 한다
      expect(fell).toBeLessThanOrEqual(2)
    })

  it('토르가 되지 못한 채 유물을 다 고르고 닿으면 그렇게 끝난다. 유물이 남았으면 끝나지 않는다', () => {
    const n = night(31)
    const { run, lair } = n
    const [x, y] = run.map.route.filter(([x, y]) => x < lair.x && Math.hypot(x - lair.x, y - lair.y) > LAIR_STOP + 2).at(-1)!
    Object.assign(run.hero, { x, y })
    expect(n.guide.more(run)).not.toBeNull()
    n.step(1 / 60, { x: 0, y: 0 })
    expect(n.over).toBeNull()
    n.guide.more = () => null
    n.step(1 / 60, { x: 0, y: 0 })
    expect(n.over).toBe('mortal')
  })

  it('터 앞에서 마지막 유물을 주우면, 끝내기 전에 고르기 창이 뜬다. 숲의 끝을 가리키던 화살표는 그동안 꺼져 있다', async () => {
    const n = night(31)
    const { run, lair } = n
    const [x, y] = run.map.route.filter(([x, y]) => x < lair.x && Math.hypot(x - lair.x, y - lair.y) > LAIR_STOP + 2).at(-1)!
    Object.assign(n.guide, { relics: [] })
    const { draw } = await board(run, n.guide)
    expect(draw()).toBe('end')
    Object.assign(run.hero, { x, y })
    run.gems.push({ x, y, v: 0, relic: 'elite' })
    expect(n.guide.more(run)).not.toBeNull()
    const signs = new Set<string>()
    for (let i = 0; i < 120 && !n.asking && !n.over; i++) {
      n.step(1 / 60, { x: 0, y: 0 })
      signs.add(draw(1 / 60))
    }
    expect([n.over, n.asking?.[0]?.id]).toEqual([null, 'megingjord'])
    expect([...signs]).toEqual([''])
    // 고르면 합치는 창을 띄우지 않고 바로 토르가 된다
    n.pick(n.asking![0]!)
    expect(n.step(1 / 60, { x: 0, y: 0 }).map((e) => e.type)).toContain('fuse')
    expect([n.over, n.asking, run.hasClass('thor')]).toEqual([null, null, true])
  })

  it('길잡이는 깨어난 정예를 따라가고, 쓰러지면 떨어진 유물을, 그다음 남은 정예를 가리킨다', () => {
    const n = night(31)
    const { run, guide } = n
    const first = guide.goal(run)
    const pack = run.map.packs.find((p) => p.region === REGION && p.relic && p.x === first.x && p.y === first.y)!
    expect(pack).toBeTruthy()
    const elite = () => run.foes.find((f) => f.relic && f.pack === pack.id)
    for (let i = 0; i < 6000 && !elite()?.aggro; i++) n.step(1 / 60, n.botMove())
    const f = elite()!
    f.x += 20
    expect(guide.goal(run)).toMatchObject({ x: f.x, y: f.y })
    f.hp = 1
    for (let i = 0; i < 1200 && !run.gems.some((g) => g.relic); i++) n.step(1 / 60, n.botMove())
    const gem = run.gems.find((g) => g.relic)!
    expect(guide.goal(run)).toMatchObject({ x: gem.x, y: gem.y })
    run.gems.length = 0
    const next = guide.goal(run)
    expect(next.text).toBe('유물을 삼킨 짚탈을 쓰러뜨린다')
    expect([next.x, next.y]).not.toEqual([pack.x, pack.y])
  })

  it.each(['벼락을 부를 적', '유적의 싸움'])('길잡이는 가리키던 적을 계속 가리킨다. 다른 적이 그 거리의 0.7배 안으로 들어오거나 그 적이 쓰러지면 바꾼다: %s', (what) => {
    const { run, guide } = new Night(seeded(31), what === '유적의 싸움' ? {} : { thor: 'hook' })
    guide.chose = run.lifeT
    run.foes.length = 0
    const h = run.hero
    const [a, b] = [-1, 1].map((k) => run.addFoe('grunt', h.x + k * 200, h.y, REGION, 1, 0)) as [Foe, Foe]
    if (what === '유적의 싸움') {
      run.trial = { ruin: { x: h.x, y: h.y } } as NonNullable<typeof run.trial>
      a.trial = b.trial = true
      // 함께 온 다른 적은 가리키지 않는다
      run.addFoe('grunt', h.x, h.y + 10, REGION, 1, 0)
    }
    /** 왼쪽과 오른쪽의 적이 그만큼 떨어져 있을 때 가리키는 쪽 */
    const at = (left: number, right: number) => {
      a.x = h.x - left
      b.x = h.x + right
      const goal = guide.goal(run)
      expect(goal.aim).toBe('foe')
      return goal.x === a.x ? '왼쪽' : goal.x === b.x ? '오른쪽' : '없음'
    }
    expect(at(200, 210)).toBe('왼쪽')
    // 번갈아 가까워져도 그대로다
    for (const [l, r] of [[200, 190], [190, 200], [180, 150], [200, 141]] as const) expect(at(l, r), `${l} · ${r}`).toBe('왼쪽')
    expect(at(200, 139)).toBe('오른쪽')
    expect(at(140, 180)).toBe('오른쪽')
    b.hp = 0
    expect(at(200, 100)).toBe('왼쪽')
  })

  /** 이 판의 숲의 끝(수호자의 터). 세계의 지도는 판마다 하나를 함께 쓰므로, 옮겨 볼 수 있게 따로 둔다 */
  function ownLair(run: Run) {
    const lairs = run.map.lairs.map((l) => ({ ...l }))
    Object.assign(run, { map: { ...run.map, lairs } })
    return lairs[REGION - 1]!
  }

  /** 적을 가리키는 네 때 */
  const HUNTS = ['달려오는 첫 무리', '유적의 싸움', '토르의 유물까지 남은 수', '벼락을 부를 적']
  /** 그때의 빈 숲. 걷고 있고, 벼락은 한 번 불러 봤다. foe 는 주인공에게서 (x, y)만큼 떨어진 데에 적을 세운다 */
  async function hunting(what: string, size?: Size) {
    const trial = what === '유적의 싸움'
    const { run, guide } = new Night(seeded(31), what === '벼락을 부를 적' ? { thor: 'hook' } : { thor: what === '토르의 유물까지 남은 수' })
    const h = run.hero
    run.first = what === '달려오는 첫 무리'
    run.foes.length = 0
    if (trial) run.trial = { ruin: { x: h.x, y: h.y } } as NonNullable<typeof run.trial>
    h.moving = true
    Object.assign(guide, { relics: [], chose: run.lifeT, calls: 1 })
    const foe = (x: number, y: number) => Object.assign(run.addFoe('grunt', h.x + x, h.y + y, REGION, 1, 0), { x: h.x + x, y: h.y + y, trial })
    return { h, guide, trial, foe, run, ...(await board(run, guide, size)) }
  }

  it.each(HUNTS)('가리키는 적보다 가까운 적이 화면에 보이면 화살표를 끈다: %s', async (what) => {
    const { h, trial, foe, draw } = await hunting(what)
    // 화살표를 끄는 잣대는 화면 반의 0.92다. 휴대폰에서는 옆으로 90, 위아래로 338이다
    const { half } = viewOf(390, 844)
    const [side, up] = [(0.92 * half.x) / METER, (0.92 * half.z) / METER]
    // 왼쪽 화면 밖의 적을 가리키고 있다. 그 적이 보이면 끈다
    const mark = foe(-200, 0)
    expect(draw()).toBe('foe')
    mark.x = h.x - side + 1
    expect(draw()).toBe('')
    mark.x = h.x - 200
    const other = foe(0, 150)
    const put = (x: number, y: number) => {
      Object.assign(other, { x: h.x + x, y: h.y + y })
      return draw()
    }
    expect([put(0, 150), put(0, -190), put(side - 1, 130)]).toEqual(['', '', ''])
    // 보여도 더 멀거나, 가까워도 화면 밖이면 켠다
    expect([put(0, 250), put(150, 0), put(side + 1, 130)]).toEqual(['foe', 'foe', 'foe'])
    mark.x = h.x - 400
    expect([put(0, up - 1), put(0, up + 1)]).toEqual(['', 'foe'])
    // 가리키는 적이 화면을 막 벗어났을 때도, 가까운 적이 같은 쪽에 보일 때도 같다
    mark.x = h.x - side - 5
    expect(put(-60, 40)).toBe('')
    mark.x = h.x - 200
    // 가까운 적이 여럿이면 어느 하나만 보여도 끈다
    const third = foe(160, 0)
    expect([put(150, 0), put(0, 150)]).toEqual(['foe', ''])
    Object.assign(third, { x: h.x, y: h.y + 160 })
    expect(put(150, 0)).toBe('')
    // 안 보이게 되면 잠깐 쉬었다가 켠다
    third.x = h.x + 160
    expect([draw(1 / 60), draw()]).toEqual(['', 'foe'])
    // 쓰러진 적과, 유적의 싸움에 끼지 않은 적은 견주지 않는다
    third.hp = 0
    expect([put(150, 0), put(0, 150)]).toEqual(['foe', ''])
    if (trial) {
      other.trial = false
      expect(draw()).toBe('foe')
      other.trial = true
      expect(draw()).toBe('')
    }
    other.hp = 0
    expect(draw()).toBe('foe')
  })

  it.each(HUNTS)('가리키던 적이 화면에 들어왔다 쓰러지면 0.7초를 쉬고 다음 적을 가리킨다: %s', async (what) => {
    const { h, guide, foe, run, draw } = await hunting(what)
    const [first, next] = [foe(-200, 0), foe(260, 0)]
    expect(draw()).toBe('foe')
    // 얼마나 오래 보이든 꺼져 있고, 안 보이게 된 때부터 센다
    first.x = h.x - 60
    expect([draw(), draw(0.3)]).toEqual(['', ''])
    first.hp = 0
    expect(guide.goal(run)).toMatchObject({ aim: 'foe', x: next.x, closer: [] })
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    // 쓰러지지 않고 도로 나가도 같다. 네 끝 어디로든, 화살표를 끄는 잣대를 조금이라도 넘어 들어왔으면 보인 것이다. 끝 바로 밖에 서면 더 기다리므로 멀찍이 나간다
    const { half } = viewOf(390, 844)
    const [side, up] = [(0.92 * half.x) / METER, (0.92 * half.z) / METER]
    const put = (x: number, y: number, dt: number) => {
      Object.assign(next, { x: h.x + x, y: h.y + y })
      return draw(dt)
    }
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const past = (d: number, dt: number) => put(x * (side + d), y * (up + d), dt)
      expect([past(1, 1.25), past(-1, 1 / 60), past(31, 0.65), draw(0.1)]).toEqual(['foe', '', '', 'foe'])
    }
    // 더 가까운 적이 있어도 화면 밖이면, 보인 것은 가리키는 적이다
    const third = foe(220, 0)
    expect(put(0, 300, 1 / 60)).toBe('')
    expect(guide.goal(run)).toMatchObject({ x: next.x, y: next.y, closer: [third] })
    next.hp = 0
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
  })

  it.each<[string, Size]>(HUNTS.flatMap((what) => [[what, [390, 844]], [what, [1280, 720]]]))('다 쉬었는데 적이 화면 끝에서 30 안에 와 있으면 0.5초까지만 더 기다렸다 가리킨다: %s %j', async (what, size) => {
    const { h, guide, trial, foe, run, draw } = await hunting(what, size)
    const { half } = viewOf(...size)
    const [side, up] = [(0.92 * half.x) / METER, (0.92 * half.z) / METER]
    const next = 1 / 60
    /** 안 보이게 된 뒤 0.65 · 0.75 · 1.15 · 1.25초 */
    const wait = () => [draw(0.65), draw(0.1), draw(0.4), draw(0.1)]
    const [far, near, third] = [foe(-900, 0), foe(0, 900), foe(0, -900)]
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      /** 그쪽 끝에서 k 만큼 밖 */
      const out = (f: Foe, k: number, [u, v]: Size = [x, y]) => Object.assign(f, { x: h.x + u * (side + k), y: h.y + v * (up + k) })
      // 가리키는 적과, 그보다 가까운 두 적의 하나하나. 가까운 적을 볼 때는 반대쪽 끝에서 35 떨어진 적을 가리키고, 나머지 하나는 그 곁에 있다
      for (const [who, one] of Object.entries({ '가리키는 적': far, '가까운 적': near, '가까운 다른 적': third })) {
        near.hp = third.hp = 0
        out(far, 35, [-x, -y])
        expect(draw()).toBe('foe')
        const closer = one === far ? [] : [near, third]
        for (const f of closer) out(Object.assign(f, { hp: f.max }), 32, [-x, -y])
        /** 한 장 보였다가 k 만큼 밖으로 나간다 */
        const leave = (k: number) => {
          out(one, -1)
          expect(draw(next)).toBe('')
          out(one, k)
          expect(guide.goal(run)).toMatchObject({ aim: 'foe', x: far.x, y: far.y, closer })
        }
        const tag = `${who} ${x} ${y}`
        for (const k of [1, 29]) {
          leave(k)
          expect(wait(), `${tag} ${k}`).toEqual(['', '', '', 'foe'])
        }
        // 가만히 서 있어도 다시 꺼지지 않는다
        expect([draw(next), draw(3)]).toEqual(['foe', 'foe'])
        leave(31)
        expect([draw(0.65), draw(0.1)], tag).toEqual(['', 'foe'])
        // 이미 켜졌으면, 끝 바로 밖까지 와도 화면에 보일 때까지 켜 둔다
        out(one, 1)
        expect([draw(next), draw(0.2)], tag).toEqual(['foe', 'foe'])
        // 기다리는 동안 물러나면 바로 켜고, 다시 보이면 처음부터 쉰다
        leave(10)
        expect(draw(0.8)).toBe('')
        out(one, 40)
        expect(draw(next), tag).toBe('foe')
        leave(10)
        expect(draw(0.8)).toBe('')
        leave(10)
        expect(wait(), tag).toEqual(['', '', '', 'foe'])
      }
    }
    /** 가리키는 적만 남아 한 장 보인다 */
    const meet = () => {
      near.hp = third.hp = 0
      Object.assign(far, { x: h.x + 50, y: h.y })
      expect(draw(next)).toBe('')
    }
    // 보이던 적이 쓰러졌을 때 이미 끝 바로 밖에 와 있던 다음 적도 같다
    meet()
    Object.assign(near, { hp: near.max, x: h.x - side - 10, y: h.y })
    far.hp = 0
    expect(wait()).toEqual(['', '', '', 'foe'])
    far.hp = far.max
    // 기다리는 동안 가리키는 적이 바뀌어도 처음부터 다시 기다리지 않는다
    meet()
    far.x = h.x + side + 10
    expect(draw(0.8)).toBe('')
    far.x += 190
    Object.assign(near, { hp: near.max, x: h.x - side - 10, y: h.y })
    expect([draw(0.3), draw(0.15)]).toEqual(['', 'foe'])
    expect(guide.goal(run)).toMatchObject({ x: near.x, closer: [] })
    // 모서리에서는 옆으로도 위아래로도 30 안이어야 한다
    const corner = (x: number, y: number) => {
      meet()
      Object.assign(far, { x: h.x + side + x, y: h.y + up + y })
      return draw(0.75)
    }
    expect([corner(29, 29), corner(31, 29), corner(29, 31)]).toEqual(['', 'foe', 'foe'])
    // 쉬는 동안 멀리서 달려와 끝 바로 밖까지 온 적도 기다린다. 다가오고 있어도 같은 만큼이다: 1.19초에는 꺼져 있고 1.26초에는 켜진다
    meet()
    const come = Array.from({ length: 18 }, (_, i) => {
      far.x = h.x + side + (i < 7 ? 100 : 36 - 2 * i)
      return draw(0.07)
    })
    expect(come).toEqual([...Array(17).fill(''), 'foe'])
    // 막 켜졌는데 훨씬 가까운 적이 끝 바로 밖에 와 그 적으로 바뀌어도 켜 둔다
    meet()
    far.x = h.x - side - 400
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    Object.assign(near, { hp: near.max, x: h.x + side + 10, y: h.y })
    expect(draw(next)).toBe('foe')
    expect(guide.goal(run)).toMatchObject({ x: near.x, closer: [] })
    // 가리키는 적보다 먼 적은 끝 바로 밖에 있어도 기다리지 않는다
    meet()
    Object.assign(near, { hp: near.max, x: h.x + side + 19, y: h.y + up - 16 })
    far.x = h.x - side - 35
    expect(guide.goal(run)).toMatchObject({ x: far.x, closer: [] })
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    // 산 적이 없으면 싸움의 자리나 숲의 끝을 적의 표지로 가리킨다(첫 무리에서는 아무것도 가리키지 않는다). 끝 바로 밖이어도 기다리지 않는다
    if (run.first) return
    const spot = trial ? run.trial!.ruin : ownLair(run)
    /** 위쪽 끝에서 k 만큼 밖 */
    const place = (k: number) => void Object.assign(spot, { x: h.x, y: h.y - up - k })
    meet()
    far.hp = 0
    place(10)
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    // 그 자리가 화면에 들면 끈다. 적이 보인 것은 아니어서 쉬지는 않는다: 다시 나가면 바로 가리킨다
    place(-10)
    expect(draw(next)).toBe('')
    place(10)
    expect(draw(next)).toBe('foe')
    // 마지막 적이 쓰러질 때 그 자리가 이미 화면에 있었어도, 쉬는 시간은 그 적이 안 보이게 된 때부터 센다
    far.hp = far.max
    meet()
    far.hp = 0
    place(-10)
    expect(draw(0.4)).toBe('')
    place(10)
    expect([draw(0.25), draw(0.1)]).toEqual(['', 'foe'])
  })

  it('화면에 보이는지는 주인공이 아니라 카메라로 잰다: 카메라가 늦게 따라와도 보이는 적으로만 끈다', async () => {
    const { run, guide } = new Night(seeded(31), { thor: 'hook' })
    const h = run.hero
    run.foes.length = 0
    guide.chose = run.lifeT
    const { draw, look } = await board(run, guide)
    const { half } = viewOf(390, 844)
    const [side, up] = [(0.92 * half.x) / METER, (0.92 * half.z) / METER]
    const [mark, near] = [-400, 900].map((x) => Object.assign(run.addFoe('grunt', h.x, h.y, REGION, 1, 0), { x: h.x + x })) as [Foe, Foe]
    expect(draw()).toBe('foe')
    /** 카메라를 (x, y)만큼 옮기고 그린다 */
    const from = (x: number, y: number, dt?: number) => {
      Object.assign(look, { x, y })
      return draw(dt)
    }
    /** (ux, uy) 쪽 끝 안에 한 장 보였다가 k 만큼 밖으로 나가고 0.75초 뒤. 카메라는 그쪽으로 c 만큼 벗어나 있다 */
    const brink = (put: (k: number) => void, ux: number, uy: number) => ([[25, 0], [25, -10], [35, 0], [35, 10]] as const).map(([k, c]) => {
      put(-20)
      expect(from(0, 0, 1 / 60)).toBe('')
      put(k)
      return from(ux * c, uy * c, 0.75)
    })
    // 가리키는 적보다 가까운 적. 8만큼 밖에 있어도 그쪽으로 10 옮긴 카메라에는 보이고, 8만큼 안에 있어도 반대로 10 옮기면 안 보인다
    for (const [x, y, ux, uy] of [[side, 290, 1, 0], [-side, 290, -1, 0], [0, up, 0, 1], [0, -up, 0, -1]] as const) {
      const put = (k: number) => {
        Object.assign(near, { x: h.x + x + ux * k, y: h.y + y + uy * k })
        expect(guide.goal(run)).toMatchObject({ x: mark.x, closer: [near] })
      }
      put(8)
      expect([from(0, 0), from(ux * 10, uy * 10)], `밖 ${ux} ${uy}`).toEqual(['foe', ''])
      put(-8)
      expect([from(0, 0), from(ux * -10, uy * -10)], `안 ${ux} ${uy}`).toEqual(['', 'foe'])
      expect(brink(put, ux, uy), `끝 바로 밖 ${ux} ${uy}`).toEqual(['', 'foe', 'foe', ''])
    }
    // 가리키는 적도 같다
    near.hp = 0
    mark.x = h.x - side - 8
    expect([from(0, 0), from(-10, 0)]).toEqual(['foe', ''])
    mark.x = h.x - side + 8
    expect([from(0, 0), from(10, 0)]).toEqual(['', 'foe'])
    expect(brink((k) => (mark.x = h.x - side - k), -1, 0)).toEqual(['', 'foe', 'foe', ''])
  })

  it('표지는 가리키는 그것 쪽을 본다: 더 가까운 적이 반대쪽 끝 바로 밖에 있어도, 닫힌 신단을 알리는 동안에도 그렇다. 적이 화면 끝에 가까우면 옅다', async () => {
    const { h, guide, foe, run, hud, draw, pose } = await hunting('벼락을 부를 적')
    const { half } = viewOf(390, 844)
    const [side, up] = [(0.92 * half.x) / METER, (0.92 * half.z) / METER]
    const far = foe(-side - 10, 0)
    expect([draw(), ...pose()]).toEqual(['foe', 3.142, 0.45])
    Object.assign(far, { x: h.x, y: h.y - up - 60 })
    expect([draw(), ...pose()]).toEqual(['foe', -1.571, 0.5])
    Object.assign(far, { x: h.x - side - 60, y: h.y })
    const near = foe(side + 20, 0)
    expect([draw(), ...pose()]).toEqual(['foe', 3.142, 1])
    expect(guide.goal(run)).toMatchObject({ x: far.x, closer: [near] })
    hud.update([{ type: 'trial', state: 'left', wave: 1, x: h.x, y: h.y - up - 10, secret: true }], { x: 0, y: 0 }, 0, false)
    expect([draw(), ...pose()]).toEqual(['shrine', -1.571, 1])
  })

  it('가운데의 말에 가려 숨은 화살표도 켜져 있는 것이다: 그동안 끝 바로 밖에 온 적 때문에 끄지 않는다', async () => {
    const { h, foe, hud, draw, pose } = await hunting('벼락을 부를 적')
    const { half } = viewOf(390, 844)
    const [side, up] = [(0.92 * half.x) / METER, (0.92 * half.z) / METER]
    const far = foe(0, -60)
    hud.update([{ type: 'fuse', cls: 'thor', x: h.x, y: h.y, first: true, patron: false }], { x: 0, y: 0 }, 0, false)
    expect(draw(1 / 60)).toBe('')
    far.y = h.y - up - 60
    expect([draw(0.75), pose()[1]]).toEqual(['foe', 0])
    foe(side + 10, 0)
    expect([draw(1 / 60), pose()[1]]).toEqual(['foe', 0.45])
  })

  it.each(['토르의 유물까지 남은 수', '벼락을 부를 적'].flatMap((what) => ['숲의 끝에 닿아', '쓰러져'].map((how) => [what, how])))('적을 가리키지 않는 동안에도 화면에 든 적으로 쉬고, 쉬는 시간이 흐른다: %s, %s 있을 때', async (what, how) => {
    const { h, guide, foe, run, draw } = await hunting(what)
    const stop = (on: boolean) => void Object.assign(...(how === '쓰러져' ? [run, { down: on ? 3 : 0 }] : [guide, { near: on }]) as [object, object])
    const out = -(0.92 * viewOf(390, 844).half.x) / METER - 10
    const one = foe(out, 0)
    expect(draw()).toBe('foe')
    stop(true)
    expect(draw(1 / 60)).toBe('')
    /** 그동안 적이 한 장 보였다가 화면 끝 바로 밖으로 나간다 */
    const peek = () => {
      stop(true)
      one.x = h.x - 60
      expect(draw()).toBe('')
      one.x = h.x + out
    }
    peek()
    stop(false)
    expect([draw(0.65), draw(0.1), draw(0.4), draw(0.1)]).toEqual(['', '', '', 'foe'])
    peek()
    expect(draw()).toBe('')
    stop(false)
    expect(draw(1 / 60)).toBe('foe')
  })

  it('잎 떼는 가리키지 않고, 잎이 보인다고 화살표를 끄지도 않는다', async () => {
    for (const thor of ['hook', true] as const) {
      const { run, guide } = new Night(seeded(31), { thor })
      const h = run.hero
      run.foes.length = 0
      Object.assign(guide, { relics: [], chose: run.lifeT })
      const put = (kind: FoeKind, x: number, y: number) => run.addFoe(kind, h.x + x, h.y + y, REGION, 1, 0)
      const { draw } = await board(run, guide)
      // 잎뿐이면 적이 없을 때와 같이 숲의 끝 쪽을 보인다
      const none = guide.goal(run)
      Object.assign(put('bat', 60, 0), { aggro: true, vx: -60 })
      expect(guide.goal(run)).toEqual(none)
      const far = put('grunt', -200, 0)
      expect(guide.goal(run)).toMatchObject({ aim: 'foe', x: far.x, y: far.y, closer: [] })
      expect([draw(), draw(1 / 60)]).toEqual(['foe', 'foe'])
      // 다른 적이 보이면 끈다. 그 적이 안 보이게 되면 잎이 남아 있어도 0.7초 뒤에 켠다
      const near = put('grunt', 0, 150)
      expect(draw(1 / 60)).toBe('')
      near.x = h.x + 160
      expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    }
  })

  /** 왼쪽 화면 밖의 적(far)을 가리키는 판. near 는 화면에 들어오면 더 가까운 적이다. peek 은 그 적을, meet 은 가리키는 적을 화면에 한 장만 보인다. brink 는 가리키는 적이 보였다가 왼쪽 끝에서 10만큼 밖에 서고 0.8초가 지난 때다: 다 쉬고 더 기다리는 중이다. 토르의 유물을 고르기 전이면 유적의 싸움이다 */
  async function peeking(thor: 'hook' | true) {
    const { run, guide } = new Night(seeded(31), { thor })
    const h = run.hero
    run.foes.length = 0
    const lair = ownLair(run)
    const trial = { ruin: { x: h.x, y: h.y } } as NonNullable<typeof run.trial>
    if (thor === true) run.trial = trial
    guide.chose = run.lifeT
    const foe = (x: number, y: number) => Object.assign(run.addFoe('grunt', h.x + x, h.y + y, REGION, 1, 0), { x: h.x + x, y: h.y + y, trial: true })
    const { hud, draw, look } = await board(run, guide)
    const far = foe(-200, 0)
    expect(draw()).toBe('foe')
    const near = foe(0, 0)
    const show = (seen: boolean) => void (near.y = h.y + (seen ? 150 : 900))
    const peek = (sign = '') => {
      show(true)
      expect(draw(1 / 60)).toBe(sign)
      show(false)
    }
    const meet = (sign = '') => {
      far.x += 150
      expect(draw(1 / 60)).toBe(sign)
      far.x -= 150
    }
    const brink = (sign = '') => {
      far.x = h.x - (0.92 * viewOf(390, 844).half.x) / METER - 10
      meet(sign)
      expect(draw(0.8)).toBe(sign)
    }
    show(false)
    return { run, guide, trial, lair, far, near, hud, draw, look, show, peek, meet, brink }
  }

  it('가까운 적이 안 보이게 된 뒤에도 0.7초는 적을 가리키지 않는다: 두 적의 거리가 엎치락뒤치락해도 화살표가 깜박이지 않는다', async () => {
    const { far, near, draw, show, peek, meet } = await peeking('hook')
    peek()
    expect([draw(0.35), draw(0.3), draw(0.1)]).toEqual(['', '', 'foe'])
    // 오래 보이던 적이 화면에 보이는 채로 더 멀어졌을 때도, 그때부터 센다
    show(true)
    expect([draw(), draw()]).toEqual(['', ''])
    near.y += 100
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    show(false)
    // 쉬는 동안 어느 쪽이든 또 보이면 처음부터 다시 쉰다
    for (const again of [peek, meet]) {
      peek()
      expect(draw(0.4)).toBe('')
      again()
      expect([draw(0.4), draw(0.25), draw(0.1)]).toEqual(['', '', 'foe'])
    }
    // 가까운 적이 쓰러져도 쉰다. 산 적이 하나도 없어 숲의 끝 쪽을 보일 때도 적을 찾아가라는 화살표라 마저 쉰다
    peek()
    near.hp = 0
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    near.hp = far.hp
    peek()
    near.hp = far.hp = 0
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    // 싸움에 산 적이 없는 틈에 화면 밖의 유적을 가리킬 때도 같다
    const p = await peeking(true)
    p.trial.ruin.x -= 200
    p.peek()
    p.near.hp = p.far.hp = 0
    expect([p.draw(0.65), p.draw(0.1)]).toEqual(['', 'foe'])
  })

  it('쉬고 기다리는 시간은 고르는 창이 떠 있는 동안에도 흐르고, 시간이 멈춘 장에서는 흐르지 않는다', async () => {
    const { draw, look, peek, brink } = await peeking('hook')
    peek()
    look.busy = true
    expect([draw(0.35), draw(0.3), draw(0.1)]).toEqual(['', '', 'foe'])
    // 창이 뜬 장에서 보인 적으로도 쉬고, 창이 닫히면 남은 만큼만 마저 쉰다
    peek()
    expect(draw(0.35)).toBe('')
    look.busy = false
    expect([draw(0.3), draw(0.1)]).toEqual(['', 'foe'])
    peek()
    for (let i = 0; i < 90; i++) expect(draw(0)).toBe('')
    expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    // 끝 바로 밖의 적을 더 기다리는 0.5초도 같다
    look.busy = true
    brink()
    expect([draw(0.35), draw(0.1)]).toEqual(['', 'foe'])
    look.busy = false
    brink()
    for (let i = 0; i < 90; i++) expect(draw(0)).toBe('')
    expect([draw(0.35), draw(0.1)]).toEqual(['', 'foe'])
  })

  const still = { x: 0, y: 0 }
  /** 화살표가 쉬지 않는 때. 그때가 오는 걸음까지 나아가고, 그 걸음의 사건을 돌려준다. frame 은 그 사건을 받은, 1/60초 뒤의 한 장이다 */
  const MOMENTS: [string, Start, (n: Night, frame: (events?: readonly RunEvent[]) => string, hud: Awaited<ReturnType<typeof board>>['hud']) => readonly RunEvent[]][] = [
    ['켜고 처음 걸을 때', { thor: 'hook' }, ({ run }, _, hud) => {
      hud.wake()
      run.hero.moving = true
      return []
    }],
    ['서 있다가 걷기 시작할 때', { thor: 'hook' }, ({ run }, frame) => {
      for (let i = 0; i < 60; i++) frame()
      run.hero.moving = true
      return []
    }],
    ['곰에게서 책을 얻어 첫 무리가 달려올 때', { bear: true }, (n, frame) => {
      for (let i = 0; i < 7200; i++) {
        const events = n.step(1 / 60, n.botMove())
        if (!n.run.prelude) return events
        expect(frame(events)).toBe('')
      }
      throw new Error('책을 얻지 못했다')
    }],
    ['첫 무리와의 싸움이 끝날 때', { thor: 'hook' }, ({ run }, frame) => {
      run.wake(true)
      for (let i = 0; i < 60; i++) frame()
      run.wake(false)
      return []
    }],
    ['토르가 될 때', {}, (n, frame) => {
      for (let i = 0; i < 60; i++) expect(frame()).toBe('end')
      n.run.choose({ id: 'megingjord', level: FUSE_EMBER, up: FUSE_EMBER, synergy: null })
      const events = n.step(1 / 60, still)
      expect(events.map((e) => e.type)).toContain('fuse')
      return events
    }],
    ['쓰러졌다 다시 일어날 때', { thor: 'hook' }, (n, frame) => {
      n.run.hero.hp = -1e9
      for (let i = 0; i < 600; i++) {
        const events = n.step(1 / 60, still)
        if (events.some((e) => e.type === 'revive')) return events
        n.run.foes = []
        expect(frame(events)).toBe('')
      }
      throw new Error('일어나지 않았다')
    }],
  ]
  it.each(MOMENTS)('적이 보인 적 없으면 화살표는 쉬지 않는다. 이런 때가 와도 바로 그 장부터 화면 밖의 적을 가리킨다: %s', async (_, start, come) => {
    const n = new Night(seeded(31), start)
    const { run, guide } = n
    Object.assign(guide, { relics: [] })
    run.hero.moving = false
    if (!start.bear) run.foes = []
    const { hud, draw } = await board(run, guide)
    const frame = (events: readonly RunEvent[] = []) => {
      const sign = draw(1 / 60, events)
      if (start.bear) hud.begin(1, 1, run.prelude)
      return sign
    }
    const events = come(n, frame, hud)
    const h = run.hero
    run.foes = []
    Object.assign(run.addFoe('grunt', h.x - 200, h.y, REGION, 1, 0), { x: h.x - 200, y: h.y })
    expect(guide.goal(run)).toMatchObject({ aim: 'foe', x: h.x - 200, closer: [] })
    expect([frame(events), frame(), frame()]).toEqual(['foe', 'foe', 'foe'])
  })

  // 토르의 유물을 고르기 전에는 떨어진 유물과 정예를, 고른 뒤에는 숲의 끝과 현자를 가리킨다. turn 은 적이 선 자리(far)에 있는 그것을 가리키게 하거나(on) 적으로 되돌린다. 열린 터는 그 너머를 가리킨다
  const TURNS: [string, string, 'hook' | true, (p: Awaited<ReturnType<typeof peeking>>, on: boolean) => void][] = [
    ['떨어진 유물', 'relic', true, ({ run, far: { x, y } }, on) => (run.gems = on ? [{ x, y, v: 0, relic: 'elite' }] : [])],
    ['유물을 삼킨 정예', 'elite', true, ({ run, guide, trial, far: { x, y } }, on) => {
      Object.assign(guide, { relics: [{ id: 1, x, y }] })
      run.trial = on ? null : trial
    }],
    ['토르의 유물을 삼킨 정예', 'bearer', true, ({ run, far }, on) => (run.thor!.bearer = on ? far : null)],
    ['숲의 끝', 'end', 'hook', ({ guide, lair, far: { x, y } }, on) => {
      Object.assign(lair, { x, y })
      guide.chose += on ? -ENOUGH : ENOUGH
    }],
    ['벼락을 다 부른 뒤 숲의 끝', 'end', 'hook', ({ guide, lair, far: { x, y } }, on) => {
      Object.assign(lair, { x, y })
      guide.calls = on ? TRY : 0
    }],
    ['열린 터', 'end', 'hook', ({ guide, lair, far: { x, y } }, on) => {
      Object.assign(lair, { x, y })
      guide.open = on
    }],
    ['현자', 'foe', 'hook', ({ run, guide, far }, on) => {
      guide.open = on
      run.boss = on ? far : null
    }],
  ]
  it.each(TURNS)('쓰러져 있는 동안에는 무엇을 가리키든 끈다. 숲의 끝에 닿아 있어도 끄지 않는 것은 가리킬 것이 따로 있을 때다: %s', async (what, aim, thor, turn) => {
    const next = 1 / 60
    const p = await peeking(thor)
    const { run, guide, lair, far, draw } = p
    turn(p, true)
    expect(draw()).toBe(aim)
    run.down = 3
    expect(draw(next)).toBe('')
    run.down = 0
    guide.near = true
    expect(draw(next)).toBe(what.endsWith('숲의 끝') ? '' : aim)
    // 토르의 유물을 삼킨 정예가 터 너머에서 오면, 그쪽으로는 못 가므로 맞붙을 때까지 끈다
    if (aim !== 'bearer') return
    lair.x = run.hero.x - 220
    lair.y = run.hero.y
    far.x = run.hero.x - 500
    expect(draw(next)).toBe('')
  })

  it.each(TURNS)('쉬거나 기다리는 동안에도 적이 아닌 것과 현자는 바로 가리키고, 그때 곁에 보인 적이나 화면에 든 그것으로는 쉬지 않는다: %s', async (what, aim, thor, turn) => {
    const next = 1 / 60
    const p = await peeking(thor)
    const { far, draw, show, peek, meet, brink } = p
    for (const seen of [peek, meet]) {
      seen()
      turn(p, true)
      expect(draw(next)).toBe(aim)
      // 적으로 돌아오면 남은 만큼 마저 쉰다
      turn(p, false)
      expect([draw(next), draw()]).toEqual(['', 'foe'])
    }
    turn(p, true)
    show(true)
    expect(draw(next)).toBe(aim)
    turn(p, false)
    show(false)
    expect(draw(next)).toBe('foe')
    // 가리키는 그것이 화면에 들면 꺼진다
    far.x += 150
    turn(p, true)
    expect(draw(next)).toBe(what === '열린 터' ? aim : '')
    turn(p, false)
    far.x -= 150
    expect(draw(next)).toBe('foe')
    // 끝 바로 밖의 적을 더 기다리는 동안에도 바로 가리킨다. 가리키는 그것도 끝 바로 밖에 있다(열린 터만 그 너머라 멀다)
    brink()
    turn(p, true)
    expect(draw(next)).toBe(aim)
    // 적으로 돌아오면 남은 만큼 마저 기다린다. 현자를 가리키던 화살표는 이미 적을 가리키고 있는 것이다
    turn(p, false)
    expect([draw(next), draw(0.3), draw(0.1)]).toEqual([aim === 'foe' ? 'foe' : '', aim === 'foe' ? 'foe' : '', 'foe'])
    // 그것을 한참 가리키다 돌아오면 더 기다릴 것이 없다: 끝 바로 밖의 적도 바로 가리킨다
    turn(p, true)
    expect([draw(next), draw()]).toEqual([aim, aim])
    turn(p, false)
    expect(draw(next)).toBe('foe')
  })

  it.each([['신단', 'shrine', true], ['유적', 'ruin', false]] as const)('쉬거나 기다리는 동안에도 닫힌 %s은 바로 알린다. 그동안에도 그 자리가 아니라 화면에 든 적으로 쉰다', async (_, sign, secret) => {
    const next = 1 / 60
    const { run, hud, draw, peek, meet, brink } = await peeking('hook')
    const { x, y } = run.hero
    /** 왼쪽으로 far 만큼 떨어진 그 자리에서 멀어져 싸움이 닫혔다. 화면은 90까지 보인다 */
    const shut = (far = 200) => hud.update([{ type: 'trial', state: 'left', wave: 1, x: x - far, y, secret }], { x: 0, y: 0 }, 0, false)
    const open = () => hud.update([{ type: 'trial', state: 'wave', wave: 1, x, y }], { x: 0, y: 0 }, 0, false)
    for (const seen of [peek, meet]) {
      seen()
      shut()
      expect(draw(0.1)).toBe(sign)
      open()
      expect([draw(0.55), draw(0.1)]).toEqual(['', 'foe'])
      // 알리는 동안 적이 화면에 들었으면 알리고 나서 쉰다
      shut()
      seen(sign)
      open()
      expect([draw(0.65), draw(0.1)]).toEqual(['', 'foe'])
    }
    // 그 자리만 화면에 있었으면 바로 켠다
    shut(60)
    expect(draw(next)).toBe(sign)
    open()
    expect(draw(next)).toBe('foe')
    // 끝 바로 밖의 적을 더 기다리는 동안에도, 그 자리가 끝 바로 밖이어도 바로 알린다. 알리고 나서 남은 만큼 마저 기다린다
    for (const far of [200, 100]) {
      brink()
      shut(far)
      expect(draw(next)).toBe(sign)
      open()
      expect([draw(0.3), draw(0.1)]).toEqual(['', 'foe'])
    }
  })

  it('유물 · 정예 · 현자 · 숲의 끝을 가리킬 때와 닫힌 신단을 알릴 때는, 곁에 적이 보여도 화살표를 끄지 않는다', async () => {
    const { run, guide } = new Night(seeded(31), { thor: 'hook' })
    const h = run.hero
    run.foes.length = 0
    const far = run.addFoe('grunt', h.x - 200, h.y, REGION, 1, 0)
    const { hud, draw } = await board(run, guide)
    guide.chose = run.lifeT
    expect(draw()).toBe('foe')
    run.addFoe('grunt', h.x, h.y + 150, REGION, 1, 0)
    expect(draw()).toBe('')
    hud.update([{ type: 'trial', state: 'left', wave: 1, x: h.x - 200, y: h.y, secret: true }], { x: 0, y: 0 }, 1 / 60, false)
    expect(draw()).toBe('shrine')
    hud.update([{ type: 'trial', state: 'wave', wave: 1, x: h.x, y: h.y }], { x: 0, y: 0 }, 1 / 60, false)
    expect(draw()).toBe('')
    // 벼락을 부르는 법을 다 말했으면 숲의 끝으로, 터가 열리면 그 안으로 보낸다
    guide.chose -= ENOUGH
    expect(draw()).toBe('end')
    guide.open = true
    expect(draw()).toBe('end')
    run.boss = far
    expect(draw()).toBe('foe')
    // 토르의 유물을 고르기 전에는 정예와 유물을 가리킨다
    const { run: early, guide: way } = new Night(seeded(31), { thor: true })
    const { x, y } = early.hero
    early.foes.length = 0
    early.addFoe('grunt', x, y + 50, REGION, 1, 0)
    const { draw: show } = await board(early, way)
    expect(show()).toBe('elite')
    early.thor!.bearer = early.addFoe('grunt', x - 200, y, REGION, 1, 0)
    expect(show()).toBe('bearer')
    early.gems.push({ x: x - 200, y, v: 0, relic: 'elite' })
    expect(show()).toBe('relic')
  })

  it('신단의 싸움을 남기고 숲의 끝에 서도 토르의 유물을 삼킨 정예가 온다. 신단이 화면에 있는 동안은 싸움이 이어지고 길잡이가 남은 적을 가리킨다', () => {
    const n = front()
    const { run, guide } = n
    const end = { x: run.hero.x, y: run.hero.y }
    const den = run.map.secrets.find((u) => u.region === REGION)!
    // 규칙이 스스로 닫는 거리(520)까지는 갈 데가 없다
    expect(Math.hypot(den.x - end.x, den.y - end.y)).toBeLessThan(480)
    run.classes[0]!.k0 = -99
    const guards = () => run.foes.filter((f) => f.trial)
    const shut: RunEvent[] = []
    /** 그 자리에서 버틴다. 신단의 적은 쓰러지지 않고, 그동안 떨어진 유물은 치운다 */
    const stand = (at: { x: number; y: number }, seconds: number, until: () => unknown = () => false) => {
      let t = 0
      for (; t < seconds && !until(); t += 1 / 60) {
        for (const f of guards()) f.hp = f.max
        run.gems.length = 0
        Object.assign(run.hero, { x: at.x, y: at.y, hp: run.hero.max })
        shut.push(...n.step(1 / 60, { x: 0, y: 0 }).filter((e) => e.type === 'trial' && e.state === 'left'))
      }
      return t
    }
    const road = run.map.route.map(([x, y]) => ({ x, y })).find((p) => p.x > den.x - 130)!
    let most = 0
    for (let again = 0; again < 4; again++) {
      stand(den, 1, () => run.trial)
      expect(run.trial).toMatchObject({ secret: true })
      most = Math.max(most, guards().length)
      // 신단 앞 큰길까지 물러나 싸워도 닫히지 않는다
      stand(road, 12)
      expect(run.trial).toBeTruthy()
      const goal = guide.goal(run)
      expect(goal).toMatchObject({ text: '신단의 짚탈을 모두 쓰러뜨린다', arrow: true })
      expect(guards().some((f) => f.x === goal.x && f.y === goal.y)).toBe(true)
      expect(run.thor!.bearer).toBeNull()
      const left = stand(end, 12, () => !run.trial)
      expect(left).toBeGreaterThan(7)
      expect(left).toBeLessThan(9)
      // 들락거려도 쌓이지 않는다
      expect(guards()).toHaveLength(0)
    }
    expect(most).toBeLessThanOrEqual(8)
    // 닫힐 때마다 그 자리를 한 번씩 알린다: 화면은 이것으로 표지를 띄우고 소리를 낸다
    expect(shut).toEqual(Array(4).fill(expect.objectContaining({ x: den.x, y: den.y, secret: true })))
    expect(stand(end, 60, () => run.thor!.bearer)).toBeLessThan(20)
    expect(guide.goal(run).text).toMatch(/토르의 유물을 삼킨 짚탈/)
  })

  it('길잡이는 토르가 된 뒤 남은 마릿수를 알리고, 찾아온 정예를 가리키고, 유물을 고르면 터로 보낸다', () => {
    const n = new Night(seeded(5), { thor: true })
    const { run, guide } = n
    run.spawnRadius = 350
    // 다른 유물을 가리키는 동안에도 토르의 유물까지 남은 수를 센다. 토르가 아니면 세지 않는다
    expect(guide.goal(run)).toMatchObject({ aim: 'elite', left: run.thor!.left() })
    expect(run.thor!.left()).toBeGreaterThan(0)
    expect(new Night(seeded(5)).guide.goal(new Night(seeded(5)).run).left).toBeUndefined()
    // 다른 유물은 다 얻은 셈 친다 (지도는 다른 시험과 함께 쓰므로 고치지 않는다)
    Object.assign(guide, { relics: [] })
    expect(guide.goal(run)).toMatchObject({ text: `짚탈 ${run.thor!.left()}마리 더 잡으면 토르의 유물이 온다`, left: run.thor!.left(), aim: 'foe', arrow: true })
    run.classes[0]!.k0 = -99
    const go = (until: () => unknown) => {
      for (let i = 0; i < 1800 && !until(); i++) {
        if (n.asking) n.pick(n.botPick())
        n.step(1 / 60, n.botMove())
      }
    }
    // 성소 둘레로는 오지 않는다
    go(() => run.thor!.bearer)
    const b = run.thor!.bearer!
    expect(guide.goal(run)).toMatchObject({ x: b.x, y: b.y, aim: 'bearer', left: 0 })
    b.hp = 1
    go(() => n.asking?.some((o) => o.thor))
    run.gems.length = 0
    expect(guide.goal(run)).toMatchObject({ text: '토르의 유물을 고른다', arrow: false })
    n.pick(n.botPick('hook'))
    n.step(1 / 60, { x: 0, y: 0 })
    // 남은 무리와 떨어진 유물이 있어도 벼락을 부르라고 한다: 끝나는 것은 부른 횟수로 정해진다
    Object.assign(guide, { relics: undefined })
    run.gems.push({ x: run.hero.x - 60, y: run.hero.y, v: 0, relic: 'elite' })
    expect(guide.more(run)).toMatchObject({ text: '떨어진 유물을 줍는다', aim: 'relic' })
    expect(guide.goal(run)).toMatchObject({ text: '붙었다 달아나 벼락을 부른다 0/3', aim: 'foe', calls: 0 })
    run.gems.length = 0
    expect(guide.more(run)).toMatchObject({ text: '유물을 삼킨 짚탈을 쓰러뜨린다', aim: 'elite' })
    expect(guide.goal(run)).toMatchObject({ text: '붙었다 달아나 벼락을 부른다 0/3' })
    // 한참 못 부르면 그래도 끝으로 보낸다
    const now = run.lifeT
    expect(now).toBeGreaterThan(5)
    expect(now - guide.chose).toBeLessThan(0.1)
    run.lifeT = guide.chose + ENOUGH - 0.1
    expect(guide.goal(run)).toMatchObject({ text: '붙었다 달아나 벼락을 부른다 0/3' })
    run.lifeT = guide.chose + ENOUGH
    expect(guide.goal(run)).toMatchObject({ text: '숲의 끝, 수호자의 터로 간다', x: n.lair.x, y: n.lair.y, arrow: true })
    run.lifeT = now
    const call: RunEvent = { type: 'thorCall', relic: 'hook', x: 0, y: 0, r: 64, hits: 1 }
    guide.update(run, [call])
    expect(guide.goal(run)).toMatchObject({ text: `붙었다 달아나 벼락을 부른다 1/${TRY}`, calls: 1 })
    guide.update(run, Array.from({ length: TRY - 1 }, () => call))
    // 위 가운데에는 남은 수도 걸음의 그림도 없다
    const last = guide.goal(run)
    expect(last).toMatchObject({ text: '숲의 끝, 수호자의 터로 간다', aim: 'end', x: n.lair.x, y: n.lair.y, arrow: true })
    expect([last.left, last.calls]).toEqual([undefined, undefined])
  })

  it('화면에 적는 짧은 말은 열두 자 안이고, 숫자가 규칙의 글과 같다', () => {
    const numbers = (s: string) => s.match(/\d+(\.\d+)?/g) ?? []
    // 규칙의 글에서 몇째 숫자를 옮겨 적었나. 적지 않은 것은 맨 앞이다
    const nth: Partial<Record<string, number>> = { mjolnir: 1, aegis: 1, artemis: 1 }
    for (const [id, effect] of Object.entries(EFFECT))
      for (let level = 1; level <= 5; level++) {
        const [short, long] = [effect(level), RELICS[id as RelicId].desc(level)]
        expect(short.length, short).toBeLessThanOrEqual(12)
        expect(numbers(short), short).toHaveLength(1)
        expect(numbers(long)[nth[id] ?? 0], `${short} | ${long}`).toBe(numbers(short)[0])
      }
    for (const { key, desc } of SETS) {
      expect(SET_EFFECT[key]!.length, SET_EFFECT[key]).toBeLessThanOrEqual(12)
      expect(numbers(desc)).toEqual(numbers(SET_EFFECT[key]!))
    }
    // 고르기 창에 나올 수 있는 유물에는 모두 짧은 말이 있다
    expect(Object.keys(EFFECT)).toEqual(expect.arrayContaining([...DEMO_RELICS]))
  })

  it('길잡이는 토르의 유물마다 벼락을 부르는 제 걸음을 말한다', () => {
    const say = (thor: ThorRelicId) => {
      const { guide, run } = new Night(seeded(5), { thor })
      return guide.goal(run).text
    }
    expect([say('gloves'), say('chariot'), say('hook')]).toEqual(['적에게 맞서 벼락을 부른다 0/3', '한 바퀴 돌아 벼락을 부른다 0/3', '붙었다 달아나 벼락을 부른다 0/3'])
  })

  it('숲의 끝에 닿으면 화살표를 끄고 그 자리에서 할 일을 말한다. 가지러 갈 유물이 있으면 그쪽은 가리킨다', () => {
    const { run, guide, lair } = new Night(seeded(5), { thor: true })
    const stand = (far: number) => Object.assign(run.hero, { x: lair.x - far, y: lair.y })
    const say = () => {
      guide.update(run, [])
      return guide.goal(run)
    }
    stand(LAIR_STOP)
    const pack = run.map.packs.find((p) => p.region === REGION && p.relic)!
    expect(pack).toBeTruthy()
    expect(say()).toMatchObject({ text: '유물을 삼킨 짚탈을 쓰러뜨린다', arrow: true })
    // 삼킨 유물은 모두 막히지 않은 쪽에 있다
    for (const p of run.map.packs) if (p.region === REGION && p.relic) expect(Math.hypot(p.x - lair.x, p.y - lair.y)).toBeGreaterThan(LAIR_STOP)
    Object.assign(guide, { relics: [] })
    const want: [() => void, string, string][] = [
      [() => {}, `짚탈 ${run.thor!.left()}마리 더 잡으면 토르의 유물이 온다`, ''],
      [() => (run.classes[0]!.k0 = -99), '토르의 유물을 삼킨 짚탈이 온다', ''],
      [() => run.thor!.take('gloves'), `적에게 맞서 벼락을 부른다 0/${TRY}`, ''],
      // 한참 못 부르고 와도, 여기서 끝날 때까지는 부르는 법을 말한다
      [() => (run.lifeT = ENOUGH), '숲의 끝, 수호자의 터로 간다', `적에게 맞서 벼락을 부른다 0/${TRY}`],
      // 다 불렀는데 현자가 아직 안 왔다: 다 찬 채로 남고, 더 불러도 셋을 넘지 않는다
      [() => (guide.calls = TRY), '숲의 끝, 수호자의 터로 간다', `적에게 맞서 벼락을 부른다 ${TRY}/${TRY}`],
      [() => (guide.calls = TRY + 1), '숲의 끝, 수호자의 터로 간다', `적에게 맞서 벼락을 부른다 ${TRY}/${TRY}`],
    ]
    for (const [then, away, here] of want) {
      then()
      stand(LAIR_LEFT + 1)
      expect(say()).toMatchObject({ text: away, arrow: true })
      stand(LAIR_NEAR + 1)
      expect(say()).toMatchObject({ text: away, arrow: true })
      stand(LAIR_NEAR)
      expect(say()).toMatchObject({ text: here || away, arrow: false })
      // 그 언저리를 오가도 글과 화살표가 깜박이지 않는다
      stand(LAIR_LEFT)
      expect(say()).toMatchObject({ text: here || away, arrow: false })
    }
    // 터가 열리면 그 언저리에서도 켜 둔 채, 가운데를 지나 너머를 가리킨다
    guide.open = true
    for (const far of [LAIR_LEFT + 1, LAIR_NEAR, LAIR_STOP]) {
      stand(far)
      expect(say()).toMatchObject({ text: '열린 터로 들어간다', aim: 'end', x: lair.x + BEYOND, y: lair.y, arrow: true })
    }
    guide.open = false
    // 찾아온 정예가 터 너머에 있으면 벽을 밀게 하지 않고 기다리게 한다
    const thor = run.thor as unknown as { relic: ThorRelicId | null; bearer: { x: number; y: number } | null }
    thor.relic = null
    // 맞붙은 뒤에는 막는 선을 조금 넘어 있어도 쓰러뜨리라고 한다
    const comes: [number, number, boolean][] = [[LAIR_STOP, 150, false], [LAIR_STOP, -500, true], [LAIR_STOP, 65 - LAIR_STOP, false], [LAIR_STOP, 55 - LAIR_STOP, true], [LAIR_STOP, 115 - LAIR_STOP, true], [LAIR_STOP, 125 - LAIR_STOP, false], [LAIR_LEFT + 1, 150, true]]
    for (const [far, east, arrow] of comes) {
      stand(far)
      thor.bearer = { x: lair.x + east, y: lair.y - 5 }
      expect(say(), `${far} ${east}`).toMatchObject({ text: arrow ? '토르의 유물을 삼킨 짚탈을 쓰러뜨린다' : '토르의 유물을 삼킨 짚탈이 온다', arrow })
    }
    run.gems.push({ x: lair.x - 400, y: lair.y, v: 0, relic: 'elite' })
    expect(say()).toMatchObject({ text: '떨어진 유물을 줍는다', x: lair.x - 400, arrow: true })
  })

  it('벼락을 다 부르면 점 셋이 찬 채로 옅어지고, 숲의 끝으로 돌아오면 다시 선다. 다 못 부른 채 끝으로 가라고 하거나 터가 열리면 바로 걷는다', async () => {
    const { guide, draw, dots } = await hunting('벼락을 부를 적')
    /** 그렇게 바꾼 다음 장의 점 */
    const after = (change: Partial<Guide>) => {
      Object.assign(guide, change)
      draw()
      return dots()
    }
    const [stand, fade, none] = [[3, false], [3, true], [0, false]]
    expect(after({})).toEqual(stand)
    expect(after({ calls: TRY })).toEqual(fade)
    // 현자가 아직 안 왔으면 터 앞에서는 다 찬 채로 남는다. 들락거려도 같다
    for (let i = 0; i < 2; i++) expect([after({ near: true }), after({ near: false })]).toEqual([stand, fade])
    expect([after({ near: true }), after({ open: true })]).toEqual([stand, fade])
    // 한참 못 불러 터가 열렸다
    expect([after({ open: false, calls: TRY - 1 }), after({ open: true })]).toEqual([stand, none])
    // 한참 못 불렀는데 현자도 아직 안 왔다
    expect([after({ open: false, near: false }), after({ chose: guide.chose - ENOUGH })]).toEqual([stand, none])
  })

  it('고르기 창의 다른 유물은 메긴교르드, 데모의 유물, 샘물 차례로 바뀐다', () => {
    const { run } = new Night(seeded(1))
    const other = (id: 'nike' | 'loki' | 'medusa') => ({ id, level: 1, up: 1, synergy: null })
    const list = sift([other('nike'), other('loki'), { id: 'later', level: 0, synergy: null }], run, () => 0)
    expect(list.map((o) => o.id)).toEqual(['megingjord', 'artemis', 'later'])
    expect(list[0]).toMatchObject({ level: FUSE_EMBER, up: FUSE_EMBER })
    for (const id of DEMO_RELICS) run.relics[id] = 1
    expect(sift([other('medusa')], run, () => 0).map((o) => o.id)).toEqual(['heal'])
    const thor = THOR_RELIC_IDS.map((id) => ({ id: 'thor' as const, thor: id, level: 0, synergy: null }))
    expect(sift(thor, run, () => 0)).toBe(thor)
  })

  /** 정예가 삼킨 유물을 주워 창이 뜬 판. held 는 앞에서 이미 고른 것 */
  const asked = (seed: number, held: RelicId[] = []) => {
    const n = night(seed)
    for (const id of held) n.run.choose({ id, level: 1, up: 1, synergy: null })
    n.run.pickQueue.push('elite')
    n.run.reveal = 1e-6
    n.step(1 / 60, { x: 0, y: 0 })
    return n
  }
  const ids = (n: Night) => n.asking!.map((o) => o.id)

  it('메긴교르드가 넷째 북유럽 유물이면 묶음 효과와 토르가 한 걸음에 온다: 어긋나면 뒤의 말이 앞의 말을 덮는다', () => {
    const n = asked(5, ['sleipnir'])
    n.pick(n.asking![0]!)
    const events = n.step(1 / 60, { x: 0, y: 0 })
    expect(events.map((e) => (e.type === 'unlock' ? e.name : e.type))).toEqual(expect.arrayContaining([SETS.find((s) => s.key === 'norse4')!.name, 'fuse']))
  })

  it('「다시 뽑기」는 누를 때마다 방금 없던 유물을 내놓고, 메긴교르드는 맨 앞에 남는다', () => {
    // 앞에서 고른 것이 둘이면 그 둘과 메긴교르드로 셋이 찬다: 그래도 남은 하나가 나와야 한다
    for (const held of [[], ['artemis'], ['artemis', 'sleipnir']] as RelicId[][])
      for (let seed = 1; seed <= 30; seed++) {
        const n = asked(seed, held)
        const { run } = n
        expect(run.rerolls).toBe(3)
        for (let left = 2; left >= 0; left--) {
          const before = ids(n)
          expect(n.rerollable).toBe(true)
          expect(n.reroll()).toBe(true)
          expect(run.rerolls).toBe(left)
          expect(n.asking).toHaveLength(3)
          expect(n.asking![0]).toMatchObject({ id: 'megingjord', level: FUSE_EMBER })
          expect(new Set(ids(n)).size, `${held} ${seed}`).toBe(3)
          expect(ids(n).filter((id) => !before.includes(id)).length, `${held} ${seed}`).toBeGreaterThan(0)
          for (const id of ids(n)) expect([...DEMO_RELICS, 'heal']).toContain(id)
        }
        const last = n.asking
        expect(n.rerollable).toBe(false)
        expect(n.reroll()).toBe(false)
        expect(n.asking).toBe(last)
      }
  })

  it('새로 나올 유물이 없으면 다시 뽑지 않고 횟수도 쓰지 않는다', () => {
    for (let seed = 1; seed <= 10; seed++) {
      // 토르가 되고 나면 남은 유물이 셋뿐이다
      const n = asked(seed)
      n.pick(n.asking![0]!)
      while (n.asking || n.run.pickQueue.length) {
        if (n.asking) n.pick(n.asking[0]!)
        else n.step(1 / 60, { x: 0, y: 0 })
      }
      expect(n.run.hasClass('thor')).toBe(true)
      n.run.pickQueue.push('elite')
      n.run.reveal = 1e-6
      n.step(1 / 60, { x: 0, y: 0 })
      const list = n.asking!
      expect(ids(n).sort()).toEqual(['artemis', 'hermes', 'sleipnir'])
      expect(n.rerollable).toBe(false)
      expect(n.reroll()).toBe(false)
      expect([n.asking, n.run.rerolls]).toEqual([list, 3])
    }
  })

  it('화면이 멎은 사이에 두 번 누르면 먼저 누른 것만 받는다', () => {
    const n = asked(3)
    const [, second, third] = n.asking!
    n.pick(second!)
    n.pick(third!)
    n.pick(second!)
    expect(n.run.relics[second!.id as RelicId]).toBe(1)
    expect(n.run.relics[third!.id as RelicId]).toBeUndefined()
  })

  it('토르가 되면 곧바로 첫 천둥이 둘레를 친다', () => {
    const n = asked(5)
    // 곁에 맞을 것이 있어야 친다. 성소 둘레에는 적이 들어오지 못한다
    const [x, y] = n.run.map.route.find(([x]) => x > regionX0(REGION) + 300)!
    Object.assign(n.run.hero, { x, y })
    const f = (n.run as unknown as { addFoe: (kind: FoeKind, x: number, y: number, region: number, k: number, pack: number) => Foe }).addFoe('grunt', x + 25, y, REGION, 0, 0)
    f.hp = f.max = 1e9
    n.pick(n.asking![0]!)
    let since = -1
    let struck = -1
    for (let i = 0; i < 240 && struck < 0; i++) {
      if (n.asking) n.pick(n.asking[0]!)
      const types = n.step(1 / 60, { x: 0, y: 0 }).map((e) => e.type)
      if (since >= 0) since++
      if (types.includes('fuse')) since = 0
      if (types.includes('thunder')) struck = since
    }
    expect(struck).toBeGreaterThanOrEqual(0)
    expect(struck / 60).toBeLessThan(0.1)
  })
})

describe('화살표가 가리키는 길', () => {
  /** 터가 닫혀 있는 숲의 걸을 수 있는 칸과, 거기서 가리키는 자리 셋: 숲의 끝과, 유물을 삼킨 두 정예가 선 자리 */
  const forest = () => {
    const night = new Night(seeded(1), { thor: true })
    const { run, guide, lair } = night
    const { outside, hold } = night as unknown as Record<'outside' | 'hold', (x: number, y: number) => boolean>
    const free = (x: number, y: number) => !run.blocked(x, y) && !outside.call(night, x, y)
    const cells: { x: number; y: number }[] = []
    for (let x = CELL * Math.ceil(regionX0(REGION) / CELL) + CELL / 2; x < MAP_W; x += CELL) for (let y = CELL / 2; y < MAP_H; y += CELL) if (free(x, y)) cells.push({ x, y })
    const goals: Goal[] = [{ x: lair.x, y: lair.y, aim: 'end', text: '', arrow: true }]
    for (const { region, relic, x, y } of run.map.packs) if (region === REGION && relic) goals.push({ x, y, aim: 'elite', text: '', arrow: true })
    expect(goals).toHaveLength(3)
    return { run, guide, cells, goals, free, hold: hold.bind(night) }
  }

  it('어느 칸에서든 화면의 화살표와 나란히 엄지를 끌기만 하면 그곳에 닿는다: 벽에 걸리지도, 돌아가지도 않는다', () => {
    const { run, guide, cells, goals, free, hold } = forest()
    const h = run.hero
    const key = (x: number, y: number) => Math.floor(x / CELL) * 1000 + Math.floor(y / CELL)
    const { half } = viewOf(390, 844)
    // 느린 휴대폰처럼 1초에 스무 장을 그린다: 한 장에 가장 멀리 걷는다
    const pace = run.stats().speed / 20
    const ease = 1 - Math.exp(-9 / 20)
    const back = [...cells].reverse()
    let late = 0
    for (const goal of goals) {
      /** 화살표가 꺼지는 데까지 왔나 */
      const there = (to: object) => (goal.aim === 'end' ? Math.hypot(goal.x - h.x, goal.y - h.y) <= LAIR_NEAR : to === goal && Math.abs(goal.x - h.x) < 90)
      // 칸의 가운데를 이어서 잰 남은 길. 닫힌 터 너머처럼 걸어서 갈 수 없는 칸은 Infinity 로 남는다
      const left = new Map<number, number>()
      for (const c of cells) {
        Object.assign(h, c)
        left.set(key(c.x, c.y), there(guide.toward(run, goal)) ? 0 : Infinity)
      }
      for (let [more, turn] = [true, 0]; more; turn++) {
        more = false
        for (const { x, y } of turn % 2 ? back : cells)
          for (const i of [-CELL, 0, CELL])
            for (const j of [-CELL, 0, CELL]) {
              const far = (left.get(key(x + i, y + j)) ?? Infinity) + Math.hypot(i, j)
              if (far >= left.get(key(x, y))! || !free(x + i, y) || !free(x, y + j)) continue
              left.set(key(x, y), far)
              more = true
            }
      }
      // 앞서 닿은 걸음이 지난 칸에 들어서면 거의 같은 길이라 더 걷지 않는다. 돌아가지 않는지는 아흔일곱 칸에 하나씩 끝까지 걸어서 본다
      const done = new Set<number>()
      for (const [n, c] of cells.entries()) {
        const far = left.get(key(c.x, c.y))!
        if (far === Infinity) continue
        Object.assign(h, c)
        run.t++
        const eye = { ...c }
        const past: number[] = []
        const whole = n % 97 === 0
        for (let to = guide.toward(run, goal); !there(to) && (whole || !done.has(key(h.x, h.y))); to = guide.toward(run, goal)) {
          if (past.push(key(h.x, h.y)) > 1000) expect.fail(`${goal.x},${goal.y} 로 가다 갇혔다: ${c.x},${c.y} 에서 떠나 ${h.x.toFixed(1)},${h.y.toFixed(1)}`)
          // 화면의 가운데는 늦게 따라오는 카메라이고 발보다 0.9m 위다. 땅의 세로는 눌려 보이는데, 엄지는 보이는 각도 그대로 땅을 걷게 한다
          const turn = Math.atan2((((to.y - eye.y) * METER + 0.9) / half.z) * 844, (((to.x - eye.x) * METER) / half.x) * 390)
          const { x, y } = h
          run.slide(h, Math.cos(turn) * pace, Math.sin(turn) * pace)
          hold(x, y)
          run.t += 1 / 20
          eye.x += (h.x - eye.x) * ease
          eye.y += (h.y - eye.y) * ease
        }
        for (const cell of past) done.add(cell)
        if (whole && far > 90) late = Math.max(late, (past.length * pace) / far)
      }
    }
    expect(late).toBeLessThan(1.1)
  }, 20_000)

  it('갈 곳까지 막힌 것이 없으면 갈 곳 그대로를 가리키고, 하나라도 막혔으면 다른 쪽을 가리킨다. 열린 터는 그 가운데까지 막혔나로 정한다. 걸어서 갈 수 없는 데를 가리킬 때도 갈 곳 그대로다', () => {
    const { run, guide, cells, goals, free } = forest()
    const odd: string[] = []
    for (const goal of goals)
      for (const c of cells) {
        Object.assign(run.hero, c)
        // 선이 칸의 경계를 넘는 데마다 끊고, 토막의 가운데가 모두 걸을 수 있는 땅인지 본다
        const cuts = [0, 1]
        for (const by of ['x', 'y'] as const) for (let at = CELL * Math.ceil(Math.min(c[by], goal[by]) / CELL); at < Math.max(c[by], goal[by]); at += CELL) cuts.push((at - c[by]) / (goal[by] - c[by]))
        cuts.sort((a, b) => a - b)
        const open = cuts.slice(1).every((k, i) => isWalk(run.map, c.x + ((goal.x - c.x) * (k + cuts[i]!)) / 2, c.y + ((goal.y - c.y) * (k + cuts[i]!)) / 2))
        if ((guide.toward(run, goal) === goal) !== open) odd.push(`${c.x},${c.y} → ${goal.x},${goal.y} ${open ? '트임' : '막힘'}`)
      }
    expect(odd).toEqual([])
    guide.open = true
    for (const c of cells) {
      Object.assign(run.hero, c)
      const goal = guide.goal(run)
      const [far, near] = [goal, goals[0]!].map((g) => (run.t++, guide.toward(run, g)))
      const turn = (p: { x: number; y: number }) => Math.atan2(p.y - c.y, p.x - c.x)
      if ((far === goal) !== (near === goals[0]) || (far !== goal && Math.abs(turn(far!) - turn(near!)) > 1e-6)) odd.push(`열린 터 ${c.x},${c.y}`)
    }
    expect(odd).toEqual([])
    const wall = { ...goals[1]!, x: regionX0(REGION) + CELL * 40, y: CELL / 2 }
    expect(free(wall.x, wall.y)).toBe(false)
    for (const c of cells) expect(guide.toward(Object.assign(run, { hero: Object.assign(run.hero, c) }), wall)).toBe(wall)
  })

  /** 칸으로 적은 자리에서 자리로 갈 때 볼 쪽을 찾는다. 땅은 첫 지역의 왼쪽 위에 그렸고 #가 벽이다 */
  const finder = (...land: string[]) => {
    const left = regionX0(1) / CELL
    const cols = left + Math.ceil(REGION_W / CELL) + 1
    const walk = new Uint8Array(cols * land.length)
    land.forEach((row, j) => [...row].forEach((c, i) => (walk[j * cols + left + i] = +(c === '.'))))
    const trail = new Trail({ walk, cols, h: land.length * CELL } as unknown as WorldMap, 1)
    const at = (i: number, j: number) => ({ x: (left + i) * CELL, y: j * CELL })
    return (x: number, y: number, tx: number, ty: number) => trail.way(at(x, y), at(tx, ty))
  }

  it('벽을 따라 걸으면 벽에서 조금 떨어지는 쪽을 보고, 모퉁이를 돌 때는 고르게 돈다. 벽에 꼭 붙어 서도 같다. 벽 둘이 비스듬히 맞닿은 틈으로는 가리키지 않고, 벽에 붙어 선 갈 곳은 막혔다고 하지 않는다', () => {
    const wall = finder('..........', '..........', '....######', '..........')
    expect(Math.sin(wall(8.5, 1.99, 8.5, 3.5)!)).toBeLessThan(-0.15)
    // 왼쪽에서 아래로 백 도쯤을 도는데, 한 장의 걸음 남짓(1.6)에 20도 넘게는 돌지 않는다
    const turns = Array.from({ length: 20 }, (_, k) => wall(5 - k / 10, 1.9, 8.5, 3.5)!)
    const steps = turns.slice(1).map((b, k) => Math.atan2(Math.sin(b - turns[k]!), Math.cos(b - turns[k]!)))
    expect(steps.reduce((a, b) => a + b)).toBeLessThan(-1.7)
    for (const step of steps) expect(Math.abs(step)).toBeLessThan(Math.PI / 9)
    const side = finder('..........', '..#.......', '..#.......', '..#.......', '..#.......')
    for (const at of [3, 3 + 1e-9]) expect(side(at, 3.5, 1.5, 3.5)).toBeCloseTo(side(3.001, 3.5, 1.5, 3.5)!, 1)
    expect(side(2 - 1e-9, 3.5, 3.5, 3.5)).toBeCloseTo(side(1.999, 3.5, 3.5, 3.5)!, 1)
    // 곧 트일 모퉁이 앞에 붙어 섰을 때도 벽 쪽으로 기울지 않는다
    const post = finder('..........', '..........', '..........', '....#.....', '..........')
    expect(Math.cos(post(3.95, 3.2, 7.5, 0.5)!)).toBeLessThan(0.3)
    const way = finder('..........', '....#.....', '....#.....', '.....#####', '..........')
    expect(Math.sin(way(5.5, 2.5, 4.5, 3.5)!)).toBeLessThan(-0.9)
    expect(way(8.5, 1.3, 5, 1.5)).toBeUndefined()
  })

  it('벽 안으로 조금 들어가 떨어진 유물은 바로 곁의 땅까지로 찾는다. 벽 깊숙이 있어 길이 없던 갈 곳도 나오면 다시 찾는다', () => {
    const way = finder('..........', '..........', '....######', '....######', '....######', '..........')
    const under = way(8.5, 1.5, 8.5, 5.05)!
    expect(Math.cos(under)).toBeLessThan(-0.9)
    expect(way(8.5, 1.5, 8.5, 3.5)).toBeUndefined()
    expect(way(8.5, 1.5, 8.5, 4.75)).toBeCloseTo(under, 1)
    // 벽의 이쪽 끝이면 트인 것이다
    expect(way(8.5, 1.5, 8.5, 2.25)).toBeUndefined()
    const side = finder('..........', '.....#....', '.....#....', '.....#....', '..........')
    expect(side(8.5, 2.5, 5.25, 2.5)).toBeCloseTo(side(8.5, 2.5, 4.99, 2.5)!, 1)
  })

  it('벽의 바로 뒤로 돌아갈 때 모퉁이 앞에서 맴돌지 않는다. 막 트이려 할 때는 이미 거의 곧은 쪽을 본다', () => {
    const land = ['..........', '..........', '..........', '....##....', '..........', '..........', '..........']
    const free = (x: number, y: number) => land[Math.floor(y)]![Math.floor(x)] === '.'
    const way = finder(...land)
    for (let i = 3.1; i < 8; i += 0.2)
      for (let j = 4.05; j < 6; j += 0.2) {
        let [x, y, k] = [i, j, 0]
        for (let turn = way(x, y, 5, 2.5); turn !== undefined && k < 100; k++, turn = way(x, y, 5, 2.5)) {
          // 1/60초의 걸음. 규칙처럼 가로와 세로가 따로 막힌다
          const [u, v] = [x + Math.cos(turn) * 0.08, y + Math.sin(turn) * 0.08]
          if (free(u, y)) x = u
          if (free(x, v)) y = v
        }
        expect(k, `${i.toFixed(1)},${j.toFixed(2)}`).toBeLessThan(100)
      }
    const wall = finder('..........', '..........', '....######', '..........', '..........', '..........', '..........')
    for (const [x, y, tx, ty] of [[3.1, 2.89, 8.5, 3.5], [3.7, 1.95, 5, 6.5]] as const) {
      expect(wall(x, y + 0.03, tx, ty)).toBeUndefined()
      expect(Math.abs(wall(x, y, tx, ty)! - Math.atan2(ty - y, tx - x))).toBeLessThan(Math.PI / 10)
    }
  })

  it('지역의 맨 왼쪽과 맨 오른쪽 칸에만 난 틈으로도 돌아간다', () => {
    const n = Math.ceil(REGION_W / CELL)
    const way = finder('.'.repeat(n), `.${'#'.repeat(n - 2)}.`, '.'.repeat(n))
    expect(Math.cos(way(9, 0.5, 9, 2.5)!)).toBeLessThan(-0.9)
    expect(Math.cos(way(n - 9, 0.5, n - 9, 2.5)!)).toBeGreaterThan(0.9)
  })

  it('막힌 동안 화살표는 바늘처럼 가까운 쪽으로 돈다. 꺼졌다 다시 떴거나, 가리키는 것이 바뀌었거나, 갈 곳까지 트이면 바로 그쪽을 본다', () => {
    const { run, guide, goals } = forest()
    const [, other, goal] = goals as [Goal, Goal, Goal]
    /** 앞의 물음에서 dt 초 지나, 그 자리에서 볼 때 화살표가 가리키는 쪽 (도) */
    const look = ([x, y]: readonly [number, number], dt: number, at = goal) => {
      Object.assign(run.hero, { x, y })
      run.t += dt
      const to = guide.toward(run, at)
      return (Math.atan2(to.y - y, to.x - x) * 180) / Math.PI
    }
    const from = (p: number, q: number) => ((((q - p + 180) % 360) + 360) % 360) - 180
    // 막다른 보물 숲의 동쪽 끝에서는 왼쪽으로, 가운데에서는 아래로 나간다. 숲의 끝 앞에서는 조금 아래의, 그보다 앞에서는 조금 위의 왼쪽이다
    const [east, middle, low, high, seen] = [[10495, 266], [10424, 232], [11472, 472], [11072, 408], [10600, 400]] as const
    for (const [p, q, turn] of [[east, middle, -89], [middle, east, 89], [low, high, 17]] as const) {
      const [a, b] = [look(p, 9), look(q, 9)]
      expect(from(a, b)).toBeCloseTo(turn, -0.5)
      look(p, 9)
      const one = look(q, 1 / 60)
      expect(from(a, one) * 60).toBeCloseTo(Math.sign(turn) * 100, 3)
      // 느린 휴대폰의 한 장도, 달리는 적을 가리킬 때도 같은 빠르기다
      const two = look(q, 1 / 20)
      expect(from(one, two) * 20).toBeCloseTo(Math.sign(turn) * 100, 3)
      expect(from(two, look(q, 1 / 60, { ...goal, y: goal.y + 1 })) * 60).toBeCloseTo(Math.sign(turn) * 100, 3)
      expect(look(q, 0.2)).toBeCloseTo(b, 6)
    }
    const there = look(east, 9, other)
    look(middle, 9)
    expect(look(east, 1 / 60, other)).toBeCloseTo(there, 6)
    // 정예까지 트인 자리. 다시 막히면 거기서부터 돈다
    look(middle, 9)
    const straight = look(seen, 1 / 60)
    expect(straight).toBeCloseTo((Math.atan2(goal.y - seen[1], goal.x - seen[0]) * 180) / Math.PI, 6)
    expect(Math.abs(from(straight, look(middle, 1 / 60))) * 60).toBeCloseTo(100, 3)
  })

  it('막다른 데에서는 무엇을 가리키든 벽 너머가 아니라 나가는 길 쪽을 본다. 켜고 끄는 것은 갈 곳의 자리로 정하고, 닫힌 신단을 알릴 때는 막혔어도 곧장 그 신단을 본다', async () => {
    const { run, guide } = forest()
    const h = run.hero
    const { hud, draw, pose } = await board(run, guide)
    const { half } = viewOf(390, 844)
    /** 부리가 그쪽에서 얼마나 벗어났나 (라디안) */
    const off = (out: number) => Math.abs(Math.atan2(Math.sin(pose()[0]! - out), Math.cos(pose()[0]! - out)))
    const elite = guide.goal(Object.assign(run, { hero: Object.assign(h, { x: 10495, y: 266 }) }))
    expect([elite.aim, Math.round(elite.x), Math.round(elite.y)]).toEqual(['elite', 10640, 346])
    // 보물 숲. 정예는 오른쪽에 있는데, 동쪽 끝에서는 왼쪽으로, 가운데에서는 아래로 나간다. 가운데에서 나가는 쪽의 자리는 화면 안에 든다: 그래도 끄지 않는다
    for (const [x, y, out] of [[10495, 266, Math.PI], [10424, 232, Math.PI / 2]] as const) {
      Object.assign(h, { x, y })
      const straight = Math.atan2((((elite.y - y) * METER) / half.z) * 844, (((elite.x - x) * METER) / half.x) * 390)
      expect(Math.abs(straight)).toBeLessThan(Math.PI / 6)
      const aims = vi.spyOn(guide, 'goal')
      for (const aim of ['elite', 'relic', 'bearer', 'foe'] as const) {
        run.t++
        aims.mockReturnValue({ ...elite, aim })
        expect(draw()).toBe(aim)
        expect(off(out), `${aim} ${x},${y}`).toBeLessThan(Math.PI / 8)
        expect(pose()[1]).toBe(1)
      }
      run.t++
      run.boss = run.addFoe('grunt', elite.x, elite.y, REGION, 1, 0)
      expect(draw()).toBe('foe')
      expect(off(out), `현자 ${x},${y}`).toBeLessThan(Math.PI / 8)
      run.boss = null
      aims.mockRestore()
      hud.update([{ type: 'trial', state: 'left', wave: 1, x: elite.x, y: elite.y, secret: true }], { x: 0, y: 0 }, 0, false)
      expect(draw()).toBe('shrine')
      expect(pose()[0]).toBeCloseTo(straight, 2)
      hud.update([{ type: 'trial', state: 'wave', wave: 1, x: elite.x, y: elite.y }], { x: 0, y: 0 }, 0, false)
    }
    // 비밀 신단의 오른쪽 벽 앞. 열린 터는 벽 너머 오른쪽인데, 나가는 길은 왼쪽 위의 좁은 길 하나다
    Object.assign(h, { x: 10727, y: 644 })
    guide.open = true
    run.t++
    expect(draw()).toBe('end')
    expect(off((-Math.PI * 5) / 6)).toBeLessThan(Math.PI / 8)
  })
})

describe('밤숲의 땅', () => {
  const map = worldMap()
  const land = new Land(map, REGION)
  const slope = 1 / Math.tan((35 * Math.PI) / 180)
  const VIEWS = [viewOf(1280, 720), viewOf(390, 844)]

  it('보이는 넓이와 적이 나타나는 거리가 두 크기에서 정한 값이다', () => {
    expect(VIEWS.map((v) => Math.round((v.half.x * 2) / METER))).toEqual([480, 195])
    expect(VIEWS.map((v) => v.spawn)).toEqual([350, 395])
  })

  it('나무가 뒤쪽 길을 가리지 않는다', () => {
    expect(land.trunks.length).toBeGreaterThan(500)
    const hiding = land.trunks.filter((t) => {
      for (let y = 0; y <= t.height; y += 0.4) if (land.open(t.x, t.z - y * slope) > 0.5) return true
      return false
    })
    expect(hiding).toEqual([])
  })

  it('흙길과 막힌 칸이 한 칸 넘게 어긋나지 않는다', () => {
    const x0 = regionX0(REGION)
    const around = (x: number, y: number, want: boolean) => [-CELL, 0, CELL].some((dx) => [-CELL, 0, CELL].some((dy) => isWalk(map, x + dx, y + dy) === want))
    for (let y = CELL; y < MAP_H - CELL; y += 5)
      for (let x = x0; x < Math.min(MAP_W, x0 + 1800); x += 5) {
        const p = land.at(x, y)
        expect(around(x, y, land.soil(p.x, p.z) > 0.5), `${x}, ${y}`).toBe(true)
      }
  })

  it('걷는 동안 화면에 걸친 나무가 빠지지 않는다', () => {
    const x0 = regionX0(REGION)
    for (const { half } of VIEWS)
      for (const [x, y] of map.route.filter(([x]) => x > x0 + 30 && x < x0 + 1370).filter((_, i) => i % 6 === 0)) {
        const eye = land.at(x, y)
        const drawn = new Set<string>()
        for (const p of land.near(eye.x, eye.z, half, true)) drawn.add(`${p.x},${p.z}`)
        const missing = land.trunks.filter((t) => {
          const inside = Math.abs(t.x - eye.x) < half.x + 2 && t.z > eye.z - half.z && t.z - t.height * slope < eye.z + half.z
          return inside && ![...drawn].some((k) => { const [px, pz] = k.split(',').map(Number) as [number, number]; return t.x >= px && t.x < px + 8 && t.z >= pz && t.z < pz + 8 })
        })
        expect(missing, `${x}, ${y}`).toEqual([])
      }
  })
})

describe('짚탈', () => {
  it('넷 모두 다발마다 따로 날아갈 수 있게 조각나 있고, 탈은 통째로 한 조각이다', () => {
    for (const name of ['goat', 'wolf', 'birch', 'troll']) {
      const { pos, mat, piece, idx } = MODELS[name]!.make().bake()
      expect(idx.length, name).toBeGreaterThan(3000)
      expect([...pos].every(Number.isFinite), name).toBe(true)
      // 번호가 음수인 것은 쓰러지자마자 사그라드는 속의 어둠이다
      const ids = (mask: boolean) => new Set(Array.from({ length: pos.length / 3 }, (_, i) => i).filter((i) => piece![i * 4 + 3]! >= 0 && (mat[i * 4 + 3] === 1) === mask).map((i) => piece![i * 4 + 3]!))
      expect(ids(true).size, name).toBe(name === 'troll' ? 3 : 1)
      expect(ids(false).size, name).toBeGreaterThan(25)
    }
  })
  it('풀릴 때 속의 어둠이 덩어리째 굴러 나오지 않는다', () => {
    for (const name of MASKS) {
      const { dat, mat, piece } = MODELS[name]!.make().bake()
      /** 탈이 아닌 날아가는 조각마다 점의 수 */
      const flying = new Map<number, number>()
      let [core, wrong] = [0, 0]
      for (let i = 0; i < mat.length / 4; i++) {
        const [id, mask] = [piece![i * 4 + 3]!, mat[i * 4 + 3] === 1]
        // 윤기가 0인 것은 속의 어둠과 빛나는 눈뿐이다: 날아가는 조각에 붙어 있으면 안 되고, 탈의 겉은 거꾸로 속에 들면 안 된다
        const hollow = dat[i * 4 + 3] === 0
        if (mask ? hollow !== id < 0 : hollow && id >= 0) wrong++
        if (id < 0) core++
        else if (!mask) flying.set(id, (flying.get(id) ?? 0) + 1)
      }
      expect(wrong, name).toBe(0)
      expect(core, name).toBeGreaterThan(50)
      // 다발과 끈은 300점을 넘지 않는다. 그보다 크면 속을 메우던 덩어리가 통째로 날아가는 것이다
      expect(Math.max(...flying.values()), name).toBeLessThan(500)
    }
  })
})

describe('켤 때', { timeout: 60_000 }, () => {
  it('걷는 데 있어야 하는 것부터 빚고, 나머지는 걷기 시작한 뒤에 빚는다', async () => {
    const asked: string[] = []
    let ended = 0
    /** 맡은 것을 한 박자 뒤에 돌려주는 일꾼 */
    const hire = () => {
      const hand = {
        onmessage: null as ((e: MessageEvent) => void) | null,
        onerror: null,
        postMessage({ name }: { name: string }) {
          asked.push(name)
          void Promise.resolve().then(() => hand.onmessage!({ data: { name, baked: name } } as MessageEvent))
        },
        terminate: () => void ended++,
      }
      return hand as unknown as Worker
    }
    const kiln = new Kiln(1, 2, hire)
    const first = await kiln.take([...WOODS, ...PACK])
    // 이름마다 제 것이 온다
    for (const [name, baked] of first) expect(baked as unknown as string).toBe(name)
    await new Promise((r) => setTimeout(r))
    expect([...asked].sort()).toEqual([...WOODS, ...PACK].sort())
    expect(ended).toBe(0)
    kiln.go()
    await kiln.take(LATER)
    await new Promise((r) => setTimeout(r))
    expect(asked.slice(first.size)).toEqual(LATER)
    expect(ended).toBe(2)
    // 빠뜨린 모델도, 두 번 빚는 것도 없다
    expect([...asked].sort()).toEqual(Object.keys(MODELS).sort())
  })

  it('하나를 빚다 실패해도 나머지는 이어서 빚는다', async () => {
    const hire = () => {
      const hand = {
        onmessage: null as ((e: MessageEvent) => void) | null,
        onerror: null as ((e: ErrorEvent) => void) | null,
        postMessage: ({ name }: { name: string }) => void Promise.resolve().then(() => (name === 'crouch' ? hand.onerror!({ message: '일부러' } as ErrorEvent) : hand.onmessage!({ data: { name, baked: name } } as MessageEvent))),
        terminate() {},
      }
      return hand as unknown as Worker
    }
    const kiln = new Kiln(1, 1, hire)
    await kiln.take(PACK)
    kiln.go()
    await expect(kiln.take(['crouch'])).rejects.toThrow('crouch')
    const rest = LATER.filter((name) => name !== 'crouch')
    expect([...(await kiln.take(rest)).keys()]).toEqual(rest)
  })

  it('화면에 드는 적은 언제나 탈을 쓰고 있다: 아직 빚는 중이면 가까운 것으로 대신 선다', () => {
    const land = new Land(worldMap(), REGION)
    /** 이 장에 선 몸들. 몸마다 다른 버릇 값(foes.ts 의 own)으로 누구인지 알아본다. 흩어지는 중인 것(act 의 끝이 0보다 크다)은 뺀다 */
    const stood = new Set<number>()
    let own = 0
    const batch = { count: 0, next: () => 0, send() {}, mesh: { setMatrixAt() {} }, tint: { array: { set: (v: number[]) => (own = v[3]!) } }, sway: { array: { set() {} } }, act: { array: { set: (v: number[]) => v[3]! > 0 || stood.add(own) } } } as unknown as Batch
    const none = { add: () => {} }
    /** 제 탈이 아직 없는 채로 화면에 든 적의 수: 하나도 없었으면 아무것도 시험하지 못한 것이다 */
    let early = 0
    for (const [w, h] of [[390, 844], [1280, 720]] as const)
      for (const seed of [1, 2, 3]) {
        const night = new Night(seeded(seed))
        const { run } = night
        const { half, spawn } = viewOf(w, h)
        run.spawnRadius = spawn
        const troupe = new Troupe({ add() {}, batch: () => batch } as unknown as Painter, land)
        const come = (list: readonly string[]) => { for (const m of list) if ((MASKS as readonly string[]).includes(m)) troupe.join(m as (typeof MASKS)[number], {} as Baked) }
        come(PACK)
        for (let i = 0; i < 60 * 12; i++) {
          // 느린 기기에서는 나머지가 몇 초 뒤에 온다
          if (i === 60 * 8) come(LATER)
          const { x, z } = land.at(run.hero.x, run.hero.y)
          troupe.update(run, night.step(1 / 60, night.botMove()), 1 / 60)
          stood.clear()
          troupe.draw({ shade: none, ground: none, air: none } as unknown as Lights, x, z, half)
          const seen = run.foes.filter((f) => f.hp > 0 && f.kind !== 'boss' && Math.abs(land.at(f.x, f.y).x - x) < half.x && Math.abs(land.at(f.x, f.y).z - z) < half.z)
          expect(seen.filter((f) => !stood.has((f.id * 0.618) % 1)).map((f) => f.kind), `${w} ${seed} ${i}`).toEqual([])
          if (i < 60 * 8) early += seen.filter((f) => f.kind === 'brute' || f.kind === 'bat' || f.relic || f.wind > 0).length
        }
      }
    expect(early).toBeGreaterThan(0)
  })

  it('적이 한꺼번에 솟으면 소리가 나고 발치에서 검불이 튄다: 글이 없으므로 이것이 유일한 신호다', () => {
    const land = new Land(worldMap(), REGION)
    const { run } = new Night(seeded(4))
    run.spawnRadius = 350
    const add = (run as unknown as { addFoe: (kind: FoeKind, x: number, y: number, region: number, k: number, pack: number) => Foe }).addFoe.bind(run)
    const { x, y } = run.hero
    // 매복은 규칙이 세우는 자리(보이는 거리의 0.6)에, 신단의 물결은 신단 둘레에 솟는다
    const near = add('grunt', x + 350 * 0.6, y, REGION, 0, 0)
    near.aggro = true
    const guard = add('grunt', x + 40, y, REGION, 0, 0)
    guard.trial = true
    const wave = (state: 'wave' | 'left'): RunEvent => ({ type: 'trial', state, wave: 1, x, y, secret: true })
    const cases: [RunEvent, Foe | null][] = [[{ type: 'ambush', x, y }, near], [wave('wave'), guard], [wave('left'), null]]
    for (const [event, foe] of cases) {
      const played: string[] = []
      const feel = new Feel(land, { play: (id: string) => void played.push(id) } as unknown as Audio)
      feel.update(run, [event], 1 / 60)
      expect(played, event.type).toEqual(foe ? ['boss'] : [])
      const { sparks } = feel as unknown as { sparks: { x: number; z: number }[] }
      expect(sparks.length > 0, event.type).toBe(!!foe)
      const at = foe && land.at(foe.x, foe.y)
      for (const s of sparks) expect(Math.hypot(s.x - at!.x, s.z - at!.z)).toBeLessThan(0.5)
    }
  })

  it('토르가 되기 전에 그리는 것과 자라는 판이 끝까지 그리는 것은 모두 처음부터 옮겨 두는 가벼운 셈에 있다', () => {
    const land = new Land(worldMap(), REGION)
    const used = new Set<number>()
    const sheet = { add: (m: Mark) => void used.add(m.shape[0]), send() {} } as unknown as Marks
    const to: Lights = { shade: sheet, ground: sheet, air: sheet }
    const sheets: Sheets = { ground: sheet, air: sheet, body: sheet, skin: sheet, dial: sheet, tell: sheet }
    // 문서가 있으면 문양 판까지 구우므로 토르의 빛부터 세운다
    const plays = [1, 2, 3].map((seed) => ({ seed, gods: new Gods({ add() {} }, land, sheets) }))
    // 지닌 유물의 칸은 문서에 놓인다: 무엇을 시켜도 받아 주는 빈 문서를 준다
    const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank), set: () => true, apply: () => blank })
    vi.stubGlobal('document', { createElement: () => blank })
    vi.stubGlobal('devicePixelRatio', 1)
    onTestFinished(() => void vi.unstubAllGlobals())
    for (const { seed, gods } of plays) {
      const night = new Night(seeded(seed))
      const { run } = night
      run.spawnRadius = 350
      const [danger, feel] = [new Danger(land), new Feel(land, { play() {} } as unknown as Audio)]
      const troupe = new Troupe({ add() {}, batch: () => undefined } as unknown as Painter, land)
      const relics = new Relics(land, blank as HTMLElement)
      /** 메긴교르드를 고르지 않고 버티는 판: 다른 유물의 빛도 가벼운 셈으로 그린다 */
      const mortal = seed === 3
      for (let i = 0; i < 60 * (mortal ? 100 : 150) && !run.hasClass('thor') && !night.over; i++) {
        if (night.asking) night.pick(mortal ? night.asking.find((o) => o.id !== 'megingjord')! : night.botPick())
        const events = night.step(1 / 60, night.botMove())
        troupe.update(run, events, 1 / 60)
        feel.update(run, events, 1 / 60)
        gods.update(run, events, 1 / 60)
        relics.update(run, events, 1 / 60)
        if (run.hasClass('thor')) break
        const { x, y } = run.hero
        const at = land.at(x, y)
        danger.draw(to, run, run.foes, run.bullets, () => true)
        feel.draw(to, run, () => true, { ...at, y: 0, yaw: 0 })
        troupe.draw(to, at.x, at.z, { x: 12, z: 12 })
        gods.draw(run)
        relics.draw(to)
      }
      expect(run.hasClass('thor'), `${seed}`).toBe(!mortal)
    }
    // 성장의 편: 토르의 빛을 옮기기 앞에 첫 조각이 신발일 수도 있다. 이어 터지는 유물의 빛도 모두 처음부터 보여야 한다
    const { run: base } = new Night(seeded(1))
    const { x, y } = base.hero
    for (const clip of [...PUNCHES, ...GROWS]) {
      const [fist, feel] = [new FistLight({ add() {} }, land, { ...sheets, half: sheet }), new Feel(land, { play() {} } as unknown as Audio)]
      for (let i = 0; i / 60 < clip.long; i++) {
        // 편을 통째로 옮기지 않는다: 주먹의 편은 걷는 길이 비어 주인공이 (0, 0)에 남는다
        const { hero, foes } = moved(clipAt(clip, i / 60), x, y)
        const run = Object.create(base, { hero: { value: { ...base.hero, x: hero[0], y: hero[1] } }, foes: { value: foes }, fist: { value: null } }) as Run
        const events = moved(clip.steps.filter((s) => s.t > (i - 1) / 60 + 1e-9 && s.t <= i / 60 + 1e-9).flatMap((s) => s.events), x, y)
        feel.update(run, events, 1 / 60)
        fist.update(run, feel.shown, 1 / 60)
        fist.draw(run)
        feel.draw(to, run, () => true, { ...land.at(run.hero.x, run.hero.y), y: 0, yaw: 0 })
      }
    }
    // 책이 신이 된 몸의 오라. 자라는 판은 신의 빛을 뒤에서 옮기지 않으므로 이것도 처음부터 있어야 보인다
    expect(used).toContain(SHAPE.scar)
    expect(used).not.toContain(SHAPE.aura)
    const risen = Object.create(base, { fist: { value: { god: 'athena' } } }) as Run
    for (let i = 0; i < 60; i++) plays[0]!.gods.update(risen, [], 1 / 60)
    plays[0]!.gods.draw(risen)
    expect(used).toContain(SHAPE.aura)
    expect(used).toContain(SHAPE.sickle)
    // 묠니르의 튀는 번개는 처음부터 친다: 여기서 빠지면 토르가 되기 전의 번개가 화면에 하나도 안 나온다
    expect(used).toContain(SHAPE.bolt)
    // 성소의 모닥불(night.ts campfire)은 그림이 있어야 켜진다
    for (const k of [SHAPE.glow, SHAPE.flame]) used.add(k)
    expect([...used].sort((a, b) => a - b)).toEqual([...PLAIN].sort((a, b) => a - b))
    // 가벼운 셈에서 빠지는 것은 옛 토르의 유물과 번개 베기뿐이다
    expect(Object.values(SHAPE).filter((k) => !PLAIN.includes(k)).every((k) => k > SHAPE.shade)).toBe(true)
    const { mesh } = new Marks(true, 8, 4)
    const [plain, full] = [mesh.material as import('three').ShaderMaterial, mesh.userData.full as import('three').ShaderMaterial]
    expect(full.defines).toMatchObject({ FULL: 1 })
    expect(plain.defines).not.toHaveProperty('FULL')
    expect([full.fragmentShader, full.vertexShader, full.uniforms]).toEqual([plain.fragmentShader, plain.vertexShader, plain.uniforms])
    // 가벼운 셈의 글(FULL 을 덜어 낸 것)에도 그 모양을 그리는 갈래가 있다. 없으면 그리라고 해도 아무것도 나오지 않는다
    const bare = plain.fragmentShader.replace(/#ifdef FULL[\s\S]*?#endif/g, '')
    /** 셈 name 에서 kind 를 처음으로 받는 갈래가 무엇이라도 그리나 */
    const drawn = (name: string, kind: number): boolean => {
      const code = bare.slice(bare.indexOf(`void ${name}(`)).split(/\n}/)[0]!
      const [, ...parts] = code.split(/if \((kind [^)]*)\) \{/)
      for (let i = 0; i < parts.length; i += 2) {
        const taken = [...parts[i]!.matchAll(/kind ([<>]) ([\d.]+)/g)].every(([, way, at]) => (way === '<' ? kind < Number(at) : kind > Number(at)))
        if (!taken) continue
        if (/\bthor\(/.test(parts[i + 1]!)) return drawn('thor', kind)
        // 부르는 함수도 가벼운 셈 안에 있어야 한다
        const by = /\b(put|cut|burst|slash|sickle)\(/.exec(parts[i + 1]!)?.[1]
        return !!by && bare.includes(`void ${by}(`)
      }
      return false
    }
    for (const kind of PLAIN.filter((k) => k !== SHAPE.flame)) expect(drawn('main', kind), `모양 ${kind}`).toBe(true)
    // 눕힌 초승달은 제 셈으로 그린다: 갈래가 별의 것보다 뒤에 있으면 맞은 자리의 별이 나온다
    expect(bare).toMatch(/kind > 21\.5\) \{\s+sickle\(/)
    // 자라는 동안에도 앞끝이 뾰족하다: 두께가 그때까지의 길이를 따른다
    expect(bare).toContain('b * head * sin(3.1416 * clamp(s / head, 0., 1.))')
    // look3d-fist.test.ts 의 cover() 는 이 식을 다시 셈한 것이다. 볼록한 쪽, 0.11초에 다 뻗는 빠르기, 꺼지기 앞에 옅어지는 것은 여기서 지킨다
    expect(bare).toContain(`vec2 q = vec2(v.x, a * ${((1 + Math.cos(CURL)) / 2).toFixed(4)} - v.y); float r = length(q)`)
    expect(bare).toContain('head = min(.3 + c * 1.7, 1.), gone = smoothstep(1., .85, c)')
    expect(bare).toContain('put(hue * blade * gone, (blade + dark * .8) * gone)')
    expect(bare.indexOf('kind > 21.5')).toBeLessThan(bare.indexOf('kind > 20.5'))
    // 옆 주먹의 날은 주먹의 날과 같은 셈이고 덮는 각만 그 반이다. 이것도 초승달의 갈래보다 앞에 있어야 한다
    expect(bare).toMatch(/kind < 1\.5\) \{\s+cut\(a, b, c, 1\.250, hue\)/)
    expect(bare).toMatch(/kind > 22\.5\) \{\s+cut\(a, b, c, 0\.625, hue\)/)
    expect(bare.indexOf('kind > 22.5')).toBeLessThan(bare.indexOf('kind > 21.5'))
    // 토르가 된 뒤의 것은 거기 없다: 이 확인이 무엇이나 그린다고 하지 않는다
    for (const kind of [SHAPE.slash, SHAPE.rut, SHAPE.dial, SHAPE.wall, SHAPE.cord, SHAPE.pool]) expect(drawn('main', kind), `모양 ${kind}`).toBe(false)
  })

  it('땅의 결은 점마다 네 귀를 읽어 셈하던 것과 한 바이트도 다르지 않다', () => {
    const size = 96
    const layer = (gx: number, gy: number, seed: number) => {
      const r = rng(seed)
      const v = Float32Array.from({ length: gx * gy }, () => r())
      const ease = (t: number) => t * t * (3 - 2 * t)
      return (x: number, y: number) => {
        const [X, Y] = [(x / size) * gx, (y / size) * gy]
        const [i, j] = [Math.floor(X), Math.floor(Y)]
        const [u, w] = [ease(X - i), ease(Y - j)]
        const at = (p: number, q: number) => v[(q % gy) * gx + (p % gx)]!
        return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w
      }
    }
    const channels = [
      [[layer(64, 5, 1), 0.35], [layer(170, 9, 2), 0.4], [layer(400, 22, 3), 0.25]],
      [[layer(11, 11, 4), 0.5], [layer(29, 29, 5), 0.32], [layer(73, 73, 6), 0.18]],
      [[layer(4, 4, 7), 0.65], [layer(9, 9, 8), 0.35]],
      [[layer(190, 190, 9), 0.55], [layer(420, 420, 10), 0.45]],
    ] as const
    const want = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) channels.forEach((c, k) => (want[(y * size + x) * 4 + k] = c.reduce((sum, [f, w]) => sum + f(x, y) * w, 0) * 255))
    expect(grain(size)).toEqual(want)
  })

  it('땅은 화면에 들기 전에 깔려 있고, 한 장에 하나씩만 미리 깐다', () => {
    const land = new Land(worldMap(), REGION)
    let laid = 0
    const forest = land.build({ ground: () => void laid++ }, () => ({ count: 0, mesh: { instanceMatrix: { array: { set() {} } } }, tint: { array: { set() {} } }, send() {} }) as unknown as Batch)
    const bare = (forest as unknown as { bare: Set<unknown> }).bare
    const { half } = viewOf(1280, 720)
    const start = land.at(...worldMap().route.find(([x]) => x > regionX0(REGION) + 60)!)
    forest.look(start.x, start.z, half)
    const first = laid
    expect(first).toBeLessThan(land.plots.length / 4)
    // 걸음보다 빠르게(한 장에 0.12미터, 1초에 7미터) 옮겨도 화면 안에 갓 까는 땅이 없다
    for (let i = 1; i < 300; i++) {
      const [x, before] = [start.x + i * 0.12, laid]
      const late = [...land.near(x, start.z, half, false)].filter((p) => bare.has(p))
      expect(late, `${i}`).toEqual([])
      forest.look(x, start.z, half)
      expect(laid - before).toBeLessThanOrEqual(1)
    }
    expect(laid).toBeGreaterThan(first)
  })
})

describe('화질', () => {
  it('만지는 기기와 내장 그래픽은 낮음에서 시작하고, 주소로 고를 수 있다', () => {
    expect([pickQuality(null, true, ''), pickQuality(null, false, 'NVIDIA GeForce'), pickQuality('high', true, ''), pickQuality('low', false, '')]).toEqual([LOW, HIGH, HIGH, LOW])
    expect(pickQuality(null, false, 'ANGLE (Intel, Intel(R) UHD Graphics)')).toBe(LOW)
  })

  /** 크기에 따라 걸리는 시간을 주고 한참 그린 뒤의 해상도 */
  const settle = (cost: (scale: number) => number) => {
    const g = new Governor()
    for (let i = 0; i < 1500; i++) g.feed(cost(g.scale))
    return g.scale
  }
  it('느리면 해상도를 내리고, 넉넉해지면 멈춘다', () => {
    expect(settle(() => 16.7)).toBe(1)
    expect(settle((s) => 8 + 18 * s * s)).toBe(0.7)
    expect(settle((s) => 90 * s * s)).toBe(0.45)
  })
  it('내려도 빨라지지 않으면 되돌리고, 창을 가렸던 틈은 세지 않는다', () => {
    expect(settle(() => 40)).toBe(1)
    const g = new Governor()
    for (let i = 0; i < 900; i++) g.feed(i % 20 ? 16.7 : 900)
    expect(g.scale).toBe(1)
  })
  it('1초마다 장수를 세고, 30장 아래로 떨어진 1초를 찾는다', () => {
    const m = new Meter()
    let now = 0
    m.tick(now)
    for (const ms of [...Array(200).fill(20), ...Array(30).fill(40)]) m.tick((now += ms))
    const r = m.report()
    expect(m.seconds.slice(0, 4)).toEqual([50, 50, 50, 50])
    expect([r.worst, r.under, r.slow]).toEqual([25, 1, 40])
  })
})

describe('예고와 규칙이 어긋나지 않는다', () => {
  /** 다른 적도, 유물의 힘도, 베기도 없는 빈 길 위의 판 */
  const stage = () => {
    const { run } = new Night(seeded(7))
    const inner = run as unknown as { atk: number; addFoe: (kind: FoeKind, x: number, y: number, region: number, k: number, pack: number) => Foe; woke: Set<number>; wanderT: number; swarmT: number }
    for (const p of run.map.packs) inner.woke.add(p.id)
    Object.assign(inner, { atk: 1e9, wanderT: 1e9, swarmT: 1e9 })
    run.pw = {}
    // 사방으로 트인 자리: 벽에 막히면 길이 짧아진다
    const [x, y] = run.map.route.find(([x, y]) => x > regionX0(REGION) + 300 && [-90, -45, 0, 45, 90].every((dx) => [-40, 0, 40].every((dy) => !run.blocked(x + dx, y + dy))))!
    Object.assign(run.hero, { x, y })
    const step = () => {
      run.hero.hp = run.hero.max
      run.step(1 / 120)
      run.events.length = 0
      return run.hero.hp < run.hero.max - 0.01
    }
    return { run, inner, x, y, step }
  }

  it('돌진이 쓸고 가는 자리는 웅크린 동안 그린 예고와 1 안쪽으로 같다', () => {
    let [hits, misses] = [0, 0]
    // 곧게 달려드는 것과 비스듬히 달려드는 것
    for (const [east, south] of [[-40, 0], [-32, -24]] as const)
      for (let across = -16; across <= 16; across += 4)
        for (const along of [-20, 0, 25, 50, 75, 95]) {
          const { run, inner, x, y, step } = stage()
          const f = inner.addFoe('runner', x + east, y + south, REGION, 0, 0)
          Object.assign(f, { aggro: true, cd: 0 })
          // 사람이 보고 피하는 것은 내닫기 전의 그림이다
          const drawn: NonNullable<ReturnType<typeof dashZone>>[] = []
          for (let i = 0; i < 300 && f.dashT <= 0; i++) {
            if (f.wind > 0) drawn.push(dashZone(f, run)!)
            step()
          }
          const zone = drawn.at(-1)!
          expect(drawn[0]!.fill, '웅크린 처음').toBeCloseTo(0, 1)
          expect(zone.fill, '웅크린 끝').toBeGreaterThan(0.9)
          // 내닫은 뒤에 그리는 길과, 달려서 실제로 멈춘 자리도 그 예고의 끝이다
          const going = dashZone(f, run)!
          expect(Math.hypot(going.x2 - zone.x2, going.y2 - zone.y2), '내달리는 길의 끝').toBeLessThan(1)
          const at = { x: f.x + along * f.vx - across * f.vy, y: f.y + along * f.vy + across * f.vx }
          Object.assign(run.hero, at)
          let touched = false
          while (f.dashT > 0) touched = step() || touched
          if (!touched) expect(Math.hypot(f.x - zone.x2, f.y - zone.y2), '멈춘 자리').toBeLessThan(2)
          const [wide, slim] = [{ ...zone, r: zone.r + 1 }, { ...zone, r: zone.r - 1 }]
          const where = `${east},${south} · ${along},${across}`
          if (touched) expect(inside(wide, at.x, at.y), `맞았는데 길 밖 ${where}`).toBe(true)
          else expect(inside(slim, at.x, at.y), `안 맞았는데 길 안 ${where}`).toBe(false)
          if (touched) hits++
          else misses++
        }
    expect(Math.min(hits, misses)).toBeGreaterThan(10)
  })

  it('적의 불은 땅을 비추는 자리에서 맞는다', () => {
    const flat = { at: (x: number, y: number) => ({ x, z: y }), height: () => 0 } as unknown as Land
    for (let across = -12; across <= 12; across += 0.75) {
      const { run, x, y, step } = stage()
      const b = { x: x - 40, y: y + across, vx: 62, vy: 0, life: 3, dmg: 100 }
      run.bullets.push(b)
      let shown = false
      let touched = false
      const painted: Mark[] = []
      const keep = { add: (m: Mark) => painted.push(m) }
      for (let i = 0; i < 160 && !touched; i++) {
        touched = step()
        painted.length = 0
        new Danger(flat).draw({ shade: keep, ground: keep, air: keep } as unknown as Lights, run, [], [b], () => true)
        const glow = painted.find((m) => m.shape[0] === SHAPE.glow)!
        // 맞으면 주인공이 밀려나므로 서 있던 자리로 견준다
        shown ||= Math.hypot(glow.x - x, glow.z - y) < fireZone(b).r
      }
      expect(touched, `${across}`).toBe(shown)
    }
  })

  it('쇠장갑으로 받아 낸 소리는 충격파와 이름이 다르다: 이름이 같으면 겹칠 때 하나가 나지 않는다', () => {
    const { run, x, y } = stage()
    const land = new Land(worldMap(), REGION)
    const heard = (e: RunEvent) => {
      const cues: string[] = []
      new Feel(land, { play: (cue: string) => cues.push(cue) } as unknown as Audio).update(run, [e], 0)
      return cues
    }
    const shock = heard({ type: 'ring', x, y, r: 60 })
    const caught = heard({ type: 'thorCatch', what: 'slam', x, y, dx: 1, dy: 0, called: false })
    expect([shock.length, caught.length]).toEqual([1, 1])
    expect(caught).not.toEqual(shock)
  })

  it('베기는 그린 부채꼴에 몸이 걸친 적만 맞힌다', () => {
    const { run, inner, x, y } = stage()
    const reach = run.stats().reach
    const foes = Array.from({ length: 48 }, (_, i) => inner.addFoe('grunt', x + Math.cos(i * 0.7) * (8 + i * 1.3), y + Math.sin(i * 0.7) * (8 + i * 1.3), REGION, 0, 0))
    for (const f of foes) f.hp = f.max = 1e9
    const before = foes.map((f) => ({ x: f.x, y: f.y, r: f.r }))
    inner.atk = 0
    run.step(1e-6)
    const swing = run.events.find((e) => e.type === 'swing')!
    expect(swing.r).toBe(reach)
    const hit = foes.map((f) => f.hp < 1e9)
    before.forEach((f, i) => {
      const off = Math.atan2(f.y - swing.y, f.x - swing.x) - swing.a
      const turn = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
      expect(hit[i], `${i}`).toBe(turn < SWEEP && Math.hypot(f.x - swing.x, f.y - swing.y) - f.r <= swing.r)
    })
    expect(new Set(hit).size).toBe(2)
  })
})

// 어디인지는 성장이 정하고(tests/growth.test.ts), 여기서는 그것을 무엇으로 가리키는지 본다 (#390)
describe('자라는 판의 큰 화살표와 레벨', { timeout: 120_000 }, () => {
  const STILL = { x: 0, y: 0 }
  const FIVE = ['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord'] as const
  /** 그 대목에서 시작하는 판. 성소에서 떨어진, 큰길 위의 트인 데다. shrine 이면 성소 안이다 */
  function at(from: Partial<GrowSave>, shrine = false) {
    const n = new Night(seeded(5), { grow: true })
    n.guide.growth = n.growth
    if (!shrine) Object.assign(n.run.hero, { x: 10270, y: 499 })
    n.growth!.load({ book: [], gods: [], stage: 'fight', up: null, share: 1, whole: false, ...from } satisfies GrowSave)
    n.run.events.length = 0
    return n
  }
  const go = (n: Night, until: () => boolean, move = () => STILL, most = 60 * 30) => {
    for (let i = 0; i < most && !until(); i++) n.step(1 / 60, move())
    expect(until()).toBe(true)
  }
  const up = ({ growth }: Night) => growth!.now.phase === 'rise' || growth!.now.phase === 'up'

  it('떼와 싸울 때는 몬스터를, 셋이 솟아 있는 동안에는 아무것도 가리키지 않는다. 첫 무리를 만나기 앞도 성장이 정한다', () => {
    const n = at({})
    go(n, () => n.run.foes.some((f) => f.hp > 0 && f.kind !== 'bat'))
    expect(n.guide.goal(n.run)).toMatchObject({ aim: 'foe', arrow: true, text: '달려오는 짚탈을 쓰러뜨린다' })
    const p = at({ book: ['mjolnir'], stage: 'hidden' })
    go(p, () => up(p))
    const { x, y } = p.run.hero
    expect(p.guide.goal(p.run)).toEqual({ aim: 'foe', arrow: false, text: '솟은 유물 하나를 고른다', x, y })
  })

  it('가리키던 놈보다 조금 가까운 놈이 와도 표지가 옮겨 가지 않는다', () => {
    const n = at({})
    const { run, guide } = n
    run.foes.length = 0
    const { x, y } = run.hero
    run.addFoe('grunt', x + 200, y, REGION, 1, 0)
    n.step(1 / 60, STILL)
    const [was] = run.foes
    expect(guide.goal(run)).toMatchObject({ aim: 'foe', x: was!.x })
    run.addFoe('grunt', x - 190, y, REGION, 1, 0)
    n.step(1 / 60, STILL)
    const near = run.foes.at(-1)!
    // 성장이 말하는 가장 가까운 놈은 벌써 새로 온 놈이다
    expect(n.growth!.goal).toMatchObject({ x: near.x })
    expect(guide.goal(run)).toMatchObject({ aim: 'foe', x: was!.x })
  })

  it('떨군 마지막 조각은 땅에 있는 동안에만 가리킨다: 집어서 날아가는 동안에도 그 대목이지만 표지가 몬스터 위에 뜨지 않는다', () => {
    const n = at({ book: FIVE, stage: 'last' })
    go(n, () => up(n))
    const [spot] = n.growth!.now.spots
    expect(n.guide.goal(n.run)).toMatchObject({ aim: 'relic', arrow: true, x: spot!.x, y: spot!.y, text: '떨어진 유물을 줍는다' })
    let flown = 0
    go(n, () => {
      if (n.growth!.stage === 'last' && !up(n)) {
        flown++
        expect(n.guide.goal(n.run).aim).not.toBe('relic')
      }
      return n.growth!.stage !== 'last'
    }, () => n.botMove())
    expect(flown).toBeGreaterThan(30)
  })

  it('큰 몬스터가 살아 있으면 그놈을, 쓰러졌으면 다른 것을 가리킨다', () => {
    const n = at({ book: FIVE, stage: 'titan' })
    const big = () => n.run.foes.find((f) => f.id === n.growth!.now.big?.id)
    go(n, () => !!big())
    const f = big()!
    n.run.addFoe('grunt', n.run.hero.x + 30, n.run.hero.y, REGION, 1, 0)
    expect(n.guide.goal(n.run)).toMatchObject({ aim: 'elite', arrow: true, x: f.x, y: f.y })
    f.hp = 0
    expect(n.guide.goal(n.run).aim).toBe('foe')
  })

  it.each([[390, 844], [1280, 720]] as const)('셋이 숨은 채 성소 안에 서면, 곁에 몬스터가 있어도 터 쪽을 가리켜 나가게 한다: %i×%i', async (...size) => {
    const n = at({ book: ['mjolnir'], stage: 'hidden' }, true)
    const h = n.run.hero
    n.run.addFoe('grunt', h.x - 60, h.y, REGION, 1, 0)
    n.step(1 / 60, STILL)
    expect([n.growth!.stage, up(n), n.run.safeAt(h.x, h.y)]).toEqual(['hidden', false, true])
    const page = await board(n.run, n.guide, size)
    expect(page.draw()).toBe('end')
    const goal = n.guide.goal(n.run)
    expect([goal.x, goal.y]).toEqual([n.lair.x, n.lair.y])
    expect(n.guide.toward(n.run, goal).x).toBeGreaterThan(h.x)
  })

  it('끝의 떼가 지났는데 현자가 아직 안 왔으면 터 앞에서 표지가 꺼지고, 터가 열리면 옛 판처럼 안을 가리킨다', () => {
    const n = at({ book: [...FIVE, 'megingjord'], stage: 'sage' })
    n.ready = false
    n.step(1 / 60, STILL)
    expect(n.guide.goal(n.run)).toMatchObject({ aim: 'end', arrow: true })
    Object.assign(n.run.hero, { x: n.lair.x - LAIR_NEAR + 5, y: n.lair.y })
    n.guide.update(n.run, [])
    expect(n.guide.goal(n.run)).toMatchObject({ aim: 'end', arrow: false })
    n.guide.open = true
    const { text, arrow } = n.guide.goal(n.run)
    expect([text, arrow]).toEqual(['열린 터로 들어간다', true])
  })

  it('레벨은 성장의 것을 적는다', async () => {
    const n = at({})
    const { hud } = await board(n.run, n.guide)
    const text = () => (hud['level'] as unknown as { textContent: string }).textContent
    hud.tally(n.run)
    expect(text()).toBe(`${n.run.level}`)
    hud.grow = { level: 1 }
    hud.tally(n.run)
    expect(text()).toBe('1')
    hud.grow = { level: 4 }
    hud.tally(n.run)
    expect(text()).toBe('4')
  })
})
