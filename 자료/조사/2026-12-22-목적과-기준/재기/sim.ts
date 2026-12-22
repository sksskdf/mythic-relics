// 봇 한 판을 새 저장에서 돌리며 기록한다. 규칙은 out/run-inst.ts (src/game/run.ts 에 기록만 더한 복사본)
import { botMove, botPick, botRevive, botShop, playFor } from '../../src/dev/bot'
import { CLASS_DMG, ASC_FX, type ClassId } from '../../src/data/classes'
import { costOf, freshMeta, powerOf, upgradeLevel, type Meta } from '../../src/game/meta'
import { MAP_H, MAP_W, regionOf, regionX0 } from '../../src/game/map'
import { UPGRADES } from '../../src/data/world'
import { Run as RealRun } from '../../src/game/run'
import { ringMove, sideLog, sideMove } from './movers'
import { CRAFT_COST, MAX_PLUS, itemScore, plusCost } from '../../src/data/gear'
import { Run, type Foe, type PickOption, type Tag } from './out/run-inst'

export type Bot = '보통' | '아무거나' | '안 합침' | '처음' | '거리' | '곁길' | '처음·거리'
/** 1280×720 화면(배율 1)에서 게임이 정하는 값: 확대 3배, 세계 427×240 */
export const VIEW = { w: 427, h: 240 }
export const SCREENS = {
  화면: { spawnRadius: Math.hypot(VIEW.w, VIEW.h) / 2 + 14, bossSpot: { rx: Math.min(150, VIEW.w / 2 - 55), ry: Math.min(110, VIEW.h / 2 - 40) } },
  기본값: { spawnRadius: 210, bossSpot: { rx: 150, ry: 100 } },
}
export type Screen = keyof typeof SCREENS
/** 재는 걸음. play 의 hz 로 바꾼다 (실제 게임은 1/60초를 넘지 않는다) */
let DT = 1 / 30
const r1 = (x: number) => Math.round(x * 100) / 100

/** tests/balance.test.ts 와 같은 난수 */
export function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
/** 고르기 전용 난수: 세계의 난수 줄기를 건드리지 않는다 */
function own(seed: number) {
  let s = (seed * 7919 + 12345) >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const newMeta = () => {
  const m = freshMeta()
  m.firstPower = powerOf(m)
  return m
}
/** 지금 신앙으로 봇(싼 것부터)이 사는 강화의 수 */
function buys(m: Meta, faith = m.faith) {
  const c: Meta = { ...m, faith, upg: { ...m.upg } }
  const before = Object.values(c.upg).reduce((a, b) => a + b, 0)
  botShop(c)
  return Object.values(c.upg).reduce((a, b) => a + b, 0) - before
}
const add = (o: Record<string, number>, k: string, v: number) => (o[k] = (o[k] ?? 0) + v)

export function play(bot: Bot, seed: number, minutes: number, screen: Screen, hz = 30) {
  DT = 1 / hz
  const meta = newMeta()
  const run = new Run(meta, seeded(seed))
  Object.assign(run, structuredClone(SCREENS[screen]))
  const dice = own(seed)
  const choose = (list: PickOption[]) => {
    if (bot === '아무거나') return list[Math.floor(dice() * list.length)]!
    // 처음: 유물 카드는 무작위, 합성 · 맹세 · 승천 창은 늘 받는다
    if (bot === '처음' || bot === '처음·거리') {
      const l = run.pickFrom === 'fuse' ? list.filter((o) => o.id !== 'later') : list
      return l[Math.floor(dice() * l.length)]!
    }
    if (bot === '안 합침') return list.find((o) => o.id === 'later') ?? botPick(list as never, run as never)
    return botPick(list as never, run as never)
  }

  const first: Record<string, number> = {}
  const mark = (k: string) => (first[k] ??= r1(run.t))
  const fresh: { t: number; k: string }[] = []
  const windows: { t: number; from: string; got: string }[] = []
  const prints: string[] = []
  const powers: { t: number; x: number }[] = [{ t: 0, x: 1 }]
  // 목숨
  /** 열 번째 수호자까지 이기고 동쪽 끝에 닿아 더 갈 곳이 없는 때 */
  let endT: number | null = null
  let endStand = 0
  const newLife = () => ({ life: run.life, t0: run.t, t1: 0, dead: false, start: run.region, far: run.region, level: 1, kills: 0, gods: [] as ClassId[], asc: null as string | null, power: powerOf(meta) / meta.firstPower, best0: meta.best, patron: meta.patron ?? null, carry: meta.carry ?? null, relics: 0 })
  let life = newLife()
  const lives: (typeof life)[] = []
  const downs: { t: number; life: number; region: number; last: string; dash: boolean; most: string; mostShare: number; fromHalf: number; boss: boolean; faith: number; buys: number; buysNoGift: number; gift: number }[] = []
  // 피해
  const dmg = { 전: {} as Record<string, number>, 후: {} as Record<string, number> }
  const raw = { 전: {} as Record<string, number>, 후: {} as Record<string, number> }
  /** 적의 최대 체력으로 나눈 피해: 깊은 지역의 큰 숫자가 몫을 덮지 않게 (적 하나 = 1) */
  const norm = { 전: {} as Record<string, number>, 후: {} as Record<string, number> }
  const bossDmg = {} as Record<string, number>
  /** 곱에 숨은 몫: 신 하나마다 ×1.35, 승천의 피해 배율, 메긴교르드 */
  const hidden = { 전: {} as Record<string, number>, 후: {} as Record<string, number> }
  let fusedEver = false
  let lifeFused = false
  const byLife = { '합성 전': {} as Record<string, number>, '합성 뒤': {} as Record<string, number> }
  // 싸움
  const seen: Record<number, number[]> = {}
  const regionT: Record<number, number> = {}
  const regionKills: Record<number, number> = {}
  const ttk: { r: number; kind: string; dt: number }[] = []
  const fights: { r: number; life: number; t0: number; dt: number; end: string; hp0: number }[] = []
  let fight: (typeof fights)[number] | null = null
  // 화면이 빈 시간
  const empty = { t: 0, town: 0, longest: 0, longestOut: 0, play: 0, playOut: 0, runs: [] as number[] }
  const gapsOut: { t: number; len: number }[] = []
  const froms: Record<number, number> = {}
  /** 0 · 2 · 4 · 8번 쓰러지고 강화를 산 뒤의 저장 */
  const saves: Record<number, Meta> = { 0: structuredClone(meta) }
  const saveT: Record<number, number> = { 0: 0 }
  let gap = 0
  let gapOut = 0
  const endGap = () => {
    if (gap > 0) empty.runs.push(r1(gap))
    empty.longest = Math.max(empty.longest, gap)
    empty.longestOut = Math.max(empty.longestOut, gapOut)
    if (gapOut > 1) gapsOut.push({ t: r1(run.t), len: r1(gapOut) })
    gap = gapOut = 0
  }
  // 지역 지나기
  const passes: { r: number; life: number; t: number; toLair: number | null; toWin: number | null; fought: boolean; power: number; level0: number; low: number; lowT: number; hp0: number; lowOut: number; died: boolean }[] = []
  let pass: (typeof passes)[number] | null = null
  const reached: Record<number, number> = {}
  const won: Record<number, { t: number; tries: number }> = {}
  // 받은 피해
  const taken: { t: number; src: string; amt: number }[] = []
  const takenAll: Record<string, number> = {}
  let halfT = 0
  let maxRegion = 0

  // ----- 더 잰 것 (more.md) -----
  /** 지금 센 정도: 전투력 식(피해 × 공격 속도 × 버티는 힘의 제곱근)에 이번 목숨의 레벨 · 유물 · 신까지 넣은 것 */
  const now = () => { const S = run.stats(); return (S.dmg / S.interval) * Math.sqrt(run.hero.max / 100) }
  /** 빌드: 유물 단계의 합 (합친 유물은 5단계씩) */
  const build = () => Object.values(run.relics).reduce((a, b) => a + b, 0)
  type Back = { t: number; life: number; region: number; hit: number | null; start: number; peak: number; half: number | null; full: number | null; build: number | null; build0: number; end: string; lasted: number }
  const backs: Back[] = []
  let back: Back | null = null
  let was = 0
  const town: Record<string, { t: number; life: number; region: number }> = {}
  const useful = (k: string) => (town[k] ??= { t: r1(run.t), life: run.life, region: run.region })
  /** 수호자와 싸운 시간, 그 가운데 몸이 닿은 시간 */
  const touch = { fight: 0, near: 0, hits: 0, dashHits: 0, speed: 0 }
  const bossTaken: Record<string, number> = {}
  let lastDash = false

  run.rec = {
    deal(_r, f: Foe, eff, rw, tag: Tag) {
      mark('피해를 줌')
      // 세계 끝에 서 있는 동안의 피해는 세지 않는다
      if (back && back.hit === null && eff > 0 && run.down <= 0 && run.life > back.life) back.hit = r1(run.t - back.t)
      if (meta.best >= 10 && run.hero.x > MAP_W - 90) return
      const when = fusedEver ? '후' : '전'
      for (const [k, v] of typeof tag === 'string' ? ([[tag, 1]] as [string, number][]) : tag) {
        add(dmg[when], k, eff * v)
        add(raw[when], k, rw * v)
        add(norm[when], k, (eff * v) / f.max)
        add(byLife[lifeFused ? '합성 뒤' : '합성 전'], k, eff * v)
        if (f.kind === 'boss') add(bossDmg, k, eff * v)
      }
      add(hidden[when], '모두', eff)
      add(hidden[when], '신의 배율', eff * (1 - 1 / CLASS_DMG ** run.classes.length))
      add(hidden[when], '승천의 배율', eff * (1 - 1 / (run.ascended ? ASC_FX[run.ascended].dmg : 1)))
      add(hidden[when], '메긴교르드', eff * (1 - 1 / (1 + 0.3 * (run.pw.megingjord ?? 0))))
    },
    take(_r, amt, src) {
      if (amt <= 0) return
      taken.push({ t: run.t, src, amt })
      lastDash = src === '닿음:boss' && (run.boss?.dashT ?? 0) > 0
      if (src === '닿음:boss') touch[lastDash ? 'dashHits' : 'hits']++
      if (run.boss) add(bossTaken, lastDash ? '닿음:boss(돌진)' : src, amt)
      add(takenAll, src, amt)
    },
  }

  const foesBefore = new Map<number, { fh: number }>()
  const end = minutes * 60
  let nextMin = 60
  let sampleT = 0
  while (run.t < end) {
    if (run.picking) {
      const from = run.pickFrom
      const o = choose(run.picking)
      windows.push({ t: r1(run.t), from, got: o.id === 'fuse' || o.id === 'vow' ? `${o.id}:${o.cls}` : o.id === 'ascend' ? `ascend:${o.asc}` : o.id })
      if (from !== 'fuse') {
        fresh.push({ t: run.t, k: '유물' })
        life.relics++
        if (from === 'elite') mark('정예의 유물')
        if (from === 'start') mark('첫 유물(출발)')
      }
      run.choose(o)
    }
    // 적이 처음 맞은 때를 쓰러지기 전에 적어 둔다
    run.move = bot === '거리' || bot === '처음·거리' ? ringMove(run) : bot === '곁길' ? sideMove(run) : botMove(run as never)
    const before = run.foes
    const t0 = run.t
    run.step(DT)
    for (const f of before) if (f.hp <= 0 && f.fh !== undefined && !foesBefore.has(f.id)) foesBefore.set(f.id, { fh: f.fh })
    const dt = run.t - t0
    const h = run.hero
    if (h.hp > h.max * 0.5) halfT = run.t
    if (run.boss && run.down <= 0 && dt > 0) {
      touch.fight += dt
      touch.speed += dt * run.stats().speed
      // 게임이 몸을 23 밖으로 밀어내므로, 붙어 서 있으면 24 안이다
      if (Math.hypot(run.boss.x - h.x, run.boss.y - h.y) < run.boss.r + 8) touch.near += dt
    }
    for (const e of run.events) {
      switch (e.type) {
        case 'kill': {
          mark('처치')
          life.kills++
          if (!(meta.best >= 10 && h.x > MAP_W - 90)) add(regionKills as Record<string, number>, String(run.region), 1)
          const fh = foesBefore.get(e.id)?.fh
          if (fh !== undefined) ttk.push({ r: e.region, kind: e.kind, dt: r1(run.t - fh) })
          break
        }
        case 'levelUp':
          mark('레벨 오름')
          fresh.push({ t: run.t, k: '레벨' })
          life.level = e.level
          break
        case 'gear':
          mark('장비')
          fresh.push({ t: run.t, k: '장비' })
          break
        case 'boss':
          mark('수호자와 싸움 시작')
          fight = { r: e.region, life: run.life, t0: r1(run.t), dt: 0, end: '', hp0: run.boss ? r1(run.boss.hp / run.boss.max) : 1 }
          if (pass && pass.r === e.region) pass.fought = true
          break
        case 'bossLeave':
          if (fight) fights.push({ ...fight, dt: r1(run.t - fight.t0), end: '물러남' })
          fight = null
          break
        case 'victory':
          mark('수호자를 이김')
          fresh.push({ t: run.t, k: '수호자' })
          if (fight) {
            fights.push({ ...fight, dt: r1(run.t - fight.t0), end: '이김' })
            won[fight.r] = { t: r1(run.t), tries: fights.filter((f) => f.r === fight!.r).length }
          }
          fight = null
          if (pass) pass.toWin ??= r1(run.t - pass.t)
          break
        case 'fuse':
          mark('합성')
          fresh.push({ t: run.t, k: '합성' })
          life.gods.push(e.cls)
          fusedEver = lifeFused = true
          break
        case 'ascend':
          mark('승천')
          fresh.push({ t: run.t, k: '승천' })
          life.asc = e.asc
          break
        case 'awake':
          fresh.push({ t: run.t, k: '각성' })
          break
        case 'down': {
          mark('쓰러짐')
          if (pass && pass.toLair === null) {
            pass.low = pass.lowOut = 0
            pass.died = true
          }
          if (back) backs.push({ ...back, end: '쓰러짐', lasted: r1(run.t - back.t) })
          was = now()
          back = { t: r1(run.t), life: run.life, region: e.region, hit: null, start: 0, peak: 0, half: null, full: null, build: null, build0: build(), end: '', lasted: 0 }
          endGap()
          const since = taken.filter((x) => x.t >= halfT)
          const sum: Record<string, number> = {}
          for (const x of since) add(sum, x.src, x.amt)
          const all = Object.values(sum).reduce((a, b) => a + b, 0) || 1
          const most = Object.entries(sum).sort((a, b) => b[1] - a[1])[0] ?? ['?', 0]
          downs.push({ t: r1(run.t), life: run.life, region: e.region, last: taken.at(-1)?.src ?? '?', most: most[0], mostShare: r1(most[1] / all), fromHalf: r1(run.t - halfT), boss: !!fight, dash: lastDash, faith: Math.round(meta.faith), buys: buys(meta), buysNoGift: buys(meta, meta.faith - e.gift), gift: e.gift })
          if (fight) fights.push({ ...fight, dt: r1(run.t - fight.t0), end: '쓰러짐' })
          fight = null
          life.t1 = r1(run.t)
          life.dead = true
          break
        }
        case 'revive':
          botRevive(run as never)
          lives.push(life)
          life = newLife()
          // life.start 는 옮겨 가기 전의 지역이 적힌다. 실제로 시작하는 지역은 따로 적는다
          if ([1, 2, 4, 6, 8].includes(downs.length)) {
            saves[downs.length] = structuredClone(meta)
            saveT[downs.length] = r1(run.t)
          }
          froms[run.life] = regionOf(run.hero.x)
          lifeFused = false
          pass = null
          taken.length = 0
          halfT = run.t
          break
      }
    }
    run.events.length = 0
    foesBefore.clear()
    if (back && run.life > back.life && run.down <= 0) {
      const k = now() / was
      if (!back.start) back.start = r1(k)
      back.peak = Math.max(back.peak, r1(k))
      if (k >= 0.5) back.half ??= r1(run.t - back.t)
      if (k >= 1) back.full ??= r1(run.t - back.t)
      if (build() >= back.build0) back.build ??= r1(run.t - back.t)
    }
    // 마을에서만 할 수 있는 일이 처음 쓸모 있는 때 (봇은 쓰지 않으므로 모인 것이 줄지 않는다)
    const bag = meta.bag ?? []
    if (!town['강화'] && bag.some((it) => it.plus < MAX_PLUS && (meta.ore ?? 0) >= plusCost(it))) useful('강화')
    if (!town['벼리기'] && (meta.ore ?? 0) >= CRAFT_COST) useful('벼리기')
    if (!town['갈아 끼우기'] && bag.some((it) => { const w = bag.find((x) => x.uid === meta.eq?.[it.slot]); return w && w !== it && itemScore(it) > itemScore(w) })) useful('갈아 끼우기')
    if (!town['수호신 바꾸기'] && (meta.found?.length ?? 0) >= 2) useful('수호신 바꾸기')
    if (run.region > maxRegion) {
      maxRegion = run.region
      if (maxRegion > 0) fresh.push({ t: run.t, k: '새 지역' })
      reached[maxRegion] = r1(run.t)
    }
    life.far = Math.max(life.far, run.region)
    // 지역 지나기: 입구 성소 옆(동서로 40 안)을 처음 지난 때부터 터(반지름의 0.85배)에 들어설 때까지
    if (run.down <= 0) {
      const r = run.region
      const s = run.map.shrines[r]
      if (r > 0 && s && (!pass || r > pass.r) && h.x >= s.x - 40) {
        pass = { r, life: run.life, t: run.t, toLair: null, toWin: null, fought: false, power: r1(powerOf(meta) / meta.firstPower), level0: run.level, low: 1, lowT: 0, hp0: r1(h.hp / h.max), lowOut: 1, died: false }
        passes.push(pass)
      }
      // 길의 위험: 터에 들어서기 전까지 체력이 가장 낮아진 정도 (길에서 쓰러지면 0)
      if (pass && pass.toLair === null && h.hp / h.max < pass.low) {
        pass.low = Math.max(0, h.hp / h.max)
        pass.lowT = r1(run.t - pass.t)
      }
      // 앞 싸움에서 깎인 채 성소에 들어온 것을 가르려고, 성소의 회복 둘레를 벗어난 뒤의 값도 따로 적는다
      if (pass && pass.toLair === null && r === pass.r && s && h.x > s.x && !run.safeAt(h.x, h.y)) pass.lowOut = Math.min(pass.lowOut, Math.max(0, h.hp / h.max))
      const l = pass && run.map.lairs[pass.r - 1]
      if (pass && l && r === pass.r && pass.toLair === null && Math.hypot(l.x - h.x, l.y - h.y) < l.r * 0.85) pass.toLair = r1(run.t - pass.t)
    }
    // 화면 안의 적: 주인공을 가운데 둔 427×240 (지도 끝에서는 화면이 멈춘다)
    const atEnd = meta.best >= 10 && h.x > MAP_W - 90
    if (atEnd) endT ??= r1(run.t)
    if (atEnd && dt > 0) {
      endStand += dt
      endGap()
    }
    if (dt > 0 && run.down <= 0 && !atEnd) {
      const cx = Math.max(VIEW.w / 2, Math.min(MAP_W - VIEW.w / 2, h.x))
      const cy = Math.max(VIEW.h / 2, Math.min(MAP_H - VIEW.h / 2, h.y))
      let n = 0
      for (const f of run.foes) if (f.hp > 0 && Math.abs(f.x - cx) < VIEW.w / 2 && Math.abs(f.y - cy) < VIEW.h / 2) n++
      empty.play += dt
      if (run.region > 0) empty.playOut += dt
      add(regionT as Record<string, number>, String(run.region), dt)
      if (n === 0) {
        gap += dt
        empty.t += dt
        if (run.region > 0) {
          gapOut += dt
        } else {
          empty.town += dt
          gapOut = 0
        }
      } else if (gap > 0) endGap()
      sampleT -= dt
      if (sampleT <= 0) {
        sampleT += 0.5
        ;(seen[run.region] ??= []).push(n)
      }
    }
    if (run.t >= nextMin) {
      prints.push(finger(run, meta))
      powers.push({ t: Math.round(nextMin / 60), x: r1(powerOf(meta) / meta.firstPower) })
      nextMin += 60
    }
  }
  endGap()
  life.t1 = r1(run.t)
  lives.push(life)
  if (back) backs.push({ ...back, end: endT !== null ? '세계 끝' : '30분', lasted: r1(run.t - back.t) })
  return {
    bot, seed, minutes, screen, first, fresh: fresh.map((f) => ({ t: r1(f.t), k: f.k })), windows, lives: lives.map((l) => ({ ...l, t0: r1(l.t0), power: r1(l.power) })), downs, dmg, raw, norm, byLife, bossDmg, hidden, takenAll, seen, regionT, regionKills, ttk, fights, empty, passes: passes.map((p) => ({ ...p, t: r1(p.t) })), reached, won, maxRegion, best: meta.best, stars: meta.stars, upg: meta.upg, powers, prints, kills: run.kills, endT, endStand: r1(endStand),
    more: { backs, town, touch, bossTaken, sides: sideLog(run), hz, gapsOut, froms, saves, saveT, best10: Number(prints[9]?.split('/').at(-1) ?? NaN) },
  }
}

const finger = (run: { hero: { x: number; y: number; hp: number }; kills: number; life: number; level: number }, meta: Meta) => [run.hero.x.toFixed(3), run.hero.y.toFixed(3), run.hero.hp.toFixed(3), run.kills, meta.total.toFixed(3), run.life, run.level, meta.best].join('/')

/** 감싸지 않은 src 의 Run 을 봇 그대로(playFor) 돌린 분마다의 지문 */
export function plain(seed: number, minutes: number, screen: Screen, hz = 30) {
  DT = 1 / hz
  const meta = newMeta()
  const run = new RealRun(meta, seeded(seed))
  Object.assign(run, structuredClone(SCREENS[screen]))
  const out: string[] = []
  // playFor 를 한 걸음씩 부른다: 분의 경계에서 지문을 찍는 때가 같게
  let nextMin = 60
  while (run.t < minutes * 60) {
    playFor(run, 1e-9, DT)
    if (run.t >= nextMin) {
      out.push(finger(run, meta))
      nextMin += 60
    }
  }
  return out
}

/** 신마다의 세기: 같은 강화 · 레벨 · 지역에서 신 하나만 각성 1단계로 쥐고 seconds 초 동안 처치한 수 */
export interface Arena { region: number; level: number; upg: Meta['upg']; stars: number; seconds: number }
export function god(id: ClassId | null, fused: boolean, pair: [string, string] | null, seed: number, a: Arena, hz = 30, free = false) {
  DT = 1 / hz
  const meta = newMeta()
  meta.best = 10
  meta.stars = a.stars
  meta.upg = { ...a.upg }
  meta.reach = 10
  meta.shrine = a.region
  meta.gift = true
  const run = new Run(meta, seeded(seed)) as any
  Object.assign(run, structuredClone(SCREENS['화면']))
  const noPlaces = { ...run.map, ruins: [], secrets: [], chests: [] }
  run.map = noPlaces
  let deaths = 0
  /** 각성 단계마다 처음 된 때, 그 단계로 있던 시간 */
  const awakeT: Record<number, number> = {}
  const awakeFor: Record<number, number> = {}
  const equip = () => {
    run.pickQueue = []
    run.reveal = 0
    run.picking = null
    run.level = a.level
    run.need = Infinity
    run.relics = {}
    run.sets = {}
    run.syn = {}
    if (pair) for (const p of pair) for (let i = 0; i < 5; i++) run.addRelic(p as never, true)
    if (id && fused) run.fuse(id)
    meta.patron = undefined
    meta.carry = undefined
    run.refreshPower()
    run.hero.max = run.base.hp * run.levelHp()
    run.hero.hp = run.hero.max
    run.pickQueue = []
  }
  equip()
  const x1 = regionX0(a.region + 1) - 60
  const s = run.map.shrines[a.region]!
  let laps = 0
  let left = 0
  while (run.t < a.seconds) {
    run.move = botMove(run as never)
    run.step(DT)
    // 각성은 1단계에 묶는다 (free 면 풀어 둔다: 합친 순간부터 120 · 360마리). 떨어진 유물 · 장비는 치운다
    if (!free) for (const c of run.classes) c.k0 = run.lifeKills
    const aw = run.classes[0]?.awake ?? 0
    if (aw) awakeT[aw] ??= r1(run.t)
    if (aw) awakeFor[aw] = (awakeFor[aw] ?? 0) + DT
    run.gems = run.gems.filter((g: { relic?: string }) => !g.relic)
    run.pickQueue = []
    run.reveal = 0
    run.picking = null
    if (meta.bag?.length) {
      meta.bag = []
      meta.eq = {}
      run.refreshBase()
    }
    for (const e of run.events) {
      if (e.type === 'down') {
        deaths++
        meta.carry = undefined
      }
      if (e.type === 'revive') equip()
    }
    run.events.length = 0
    // 지역 끝에 닿으면 입구로 돌아가 같은 지역을 다시 걷는다 (무리는 다시 깨어난다)
    if (run.down <= 0 && run.hero.x > x1) {
      laps++
      run.hero.x = s.x
      run.hero.y = s.y + 22
      run.life++
      run.foes = []
      run.gems = []
      run.woke.clear()
      run.left.clear()
      run.ambushed.clear()
      run.relicTaken.clear()
    }
    if (run.region !== a.region) left += DT
  }
  return { id, fused, seed, kills: run.kills, deaths, laps, outside: r1(left), awake: run.classes[0]?.awake ?? 0, awakeT, awakeFor }
}

/** 수호자 기술의 예고: 수호자의 기술 하나를 직접 부르고 예고가 터지기까지의 시간을 읽는다 (규칙을 베끼지 않는다) */
export function telegraphs() {
  DT = 1 / 30
  const out: { region: number; move: string; enraged: boolean; first: number; all: number[]; how: string; next: string }[] = []
  for (let region = 1; region <= 10; region++)
    for (const move of [0, 1, 2, 3]) {
      const meta = newMeta()
      meta.best = region - 1
      meta.shrine = region
      meta.reach = region
      const run = new Run(meta, seeded(1)) as any
      run.pickQueue = []
      const f = run.addFoe('boss', run.hero.x + 100, run.hero.y, region, 1, 0)
      if (move === 2) Object.assign(f, { enraged: true, hp: f.max * 0.4 })
      f.turn = move
      f.skill = move === 3 ? 99 : 0
      f.slam = move === 3 ? 0 : 99
      run.boss = f
      run.bossAct(f, 100, -1, 0, DT)
      const all = run.teles.map((t: { total: number }) => r1(t.total)).sort((a: number, b: number) => a - b)
      const wind = f.wind > 0 ? f.wind : 0
      const defer = f.defer ?? 0
      out.push({ region, move: move === 3 ? '내리찍기' : `기술 ${move + 1}`, enraged: move === 2, first: r1(all[0] ?? (wind || defer)), all, how: all.length ? '바닥 예고' : '기 모으는 자세만', next: move === 3 ? `${3.4}초 (성나면 2.6초)` : '5.6~6.6초 (성나면 3.6~4.6초)' })
    }
  return out
}
export { UPGRADES, costOf, upgradeLevel, botShop }
