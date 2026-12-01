import { SAMPLE_ORDER } from '../data/training'
import type { Giant, GiantDanger } from '../enemies/Giant'
import type { Game } from '../game/Game'
import { angleDiff, angleTo, inLine } from '../combat/arc'
import { nextHop, PASSES } from '../data/regions'
import { regionLinks } from '../data/world'
import { OATHS } from '../data/oaths'
import { forgeReady, missing, nextRecipe } from '../gear/forge'
import { MATERIALS } from '../gear/materials'
import { gearScore } from '../gear/roll'
import { type God, godDef, relicDef } from '../relics/data'
import { relicGods } from '../relics/model'
import type { Point2 } from '../world/colliders'
import { type BossFight, BossWatch } from './bossWatch'
import { power } from '../data/powers'
import { bossTurn, type BranchMode, type Hold, holdOf, pickPower, type PickMode, returnBranch, selfReturn, soaksFalling, staysInHold } from './botRules'

/** 판단 간격 (초). 사람의 반응 속도쯤으로 둔다. */
const THINK = 0.25
/** 예고 범위에서 이만큼 더 떨어져야 안전하다고 본다. */
const MARGIN = 0.7
/** 피하거나 물러날 때 출구에서 이만큼은 떨어진다 */
const EXIT_CLEAR = 3.5
/** 대상 붙잡기 (E241): 지금 대상이 가장 가까운 적보다 이만큼(m) 넘게 멀어지기 전에는 바꾸지 않는다 (둘 사이를 지그재그로 오가지 않게) */
const KEEP_TARGET = 3
/** 멈춤 끊기 (E241): 처치 없이 이만큼(초) 싸우면(피하기·물러나기 포함) 지금 대상(목표 적이 아니면)을 STALL_SHUN초 피하고 가장 먼 무리로 간다 */
const STALL_BREAK = 60
const STALL_SHUN = 30
/** 멈춤 끊기로 가장 먼 무리로 가는 길은 이만큼(초)까지만 (닿지 못하면 다시 싸운다) */
const STALL_ROAM = 20
/** 싸우는 생각 단계: 예고 피하기·기다리기·물러나기·쉬기·목표가 아닌 적과 싸우기 (멈춤 끊기가 처치 없이 싸운 시간을 잰다) */
const FIGHT_STEPS = new Set([2, 3, 4, 5, 99])

/**
 * 자동 플레이 검증용 봇.
 * 플레이어와 똑같이 이동 명령(클릭과 같은 hero.moveTo)만 내린다. 공격·스킬·궁극기는 게임이 자동으로 쓴다.
 * 화면에 보이는 정보(예고 범위, 생명력, 유물 빛기둥, 성소 빛기둥)만 보고 판단한다.
 */
export class Autoplayer {
  private thinkTimer = 0
  private patrol = 0
  /** 깊이를 내려가는가 (엔딩 뒤): 원정이 무르익으면 성소 화로에서 귀환하며 귀환 카드에서 「+1」을 고른다 (scripts/playtest.mjs --depth) */
  deepen = false
  /**
   * 맹세를 하는가: 출발 카드가 뜨면 아직 못 지킨 맹세를 건다. 아니면 맹세 없이 떠난다.
   * 한 땅에 서 있는 맹세 봇(stay와 함께, scripts/playtest.mjs --oaths)은 그 땅의 보스를 목표로 친다 (맹세는 스크립트가 건다)
   */
  oaths = false
  /** 끝없는 원정을 내려가는가: 마을에서 나서 층을 깰 때마다 다음 층 문으로 (scripts/playtest.mjs --endless) */
  endless = false
  /** 건 맹세와 건 게임 시각 (맹세 봇) */
  readonly oathLog: { id: keyof typeof OATHS; sworn: number }[] = []
  /** 끝없는 원정 층마다 깬 게임 시각 (층 번호, 시각) */
  readonly endlessFloors: { depth: number; t: number }[] = []
  /** 깊이를 하나씩 처음 내려간 게임 시각 */
  readonly depths: number[] = []
  /** 이 신의 유물만 낀다 (다른 신 유물은 주우면 가방에 넣는다). null이면 가리지 않는다 (scripts/playtest.mjs --god) */
  god: God | null = null
  /** 이 신의 흔적부터 간다 (2026-11-22: 신의 차례가 없다). null이면 서 있는 수호자, 그다음 가장 가까운 흔적 (scripts/playtest.mjs --first) */
  first: God | null = null
  /** 다른 지역으로 가지 않고 이 자리에서만 싸운다 (scripts/enemy-trial.mjs) */
  stay = false
  /** 장 흐름의 목표를 따라간다 (E22-06): 들어설 땅·신 깨우기·귀환·보스·대장간 (scripts/playtest.mjs) */
  chapters = false
  /** 귀환 갈래를 고르는 법 (E307 0C): 승천할 신이 있으면 늘 승천. 옛 고정 차례는 `old` (scripts/playtest.mjs·power-curve.mjs --branch=old) */
  branch: BranchMode = 'ascend'
  /** 힘 카드에서 고르는 법 (P5): 무기 → 궁극기 → 조합을 완성하는 힘 → 첫째 줄. `first`·`last`는 늘 그 줄 (scripts/playtest.mjs·power-curve.mjs --pick=) */
  pick: PickMode = 'rule'
  /** 마지막 생각이 끝난 단계 (멈춤을 찾을 때) */
  step = 0
  /** 붙잡은 싸움 상대 (E241) */
  private engaged: Giant | null = null
  /** 멈춤 끊기 (E241): 피하는 적과 피하기를 끝낼 게임 시각, 마지막 처치 뒤 싸운 시간(초), 읽은 기록 수, 가장 먼 무리로 가는 길 */
  private readonly shunned = new Map<Giant, number>()
  private fightClock = 0
  private logSeen = 0
  private roam: { to: Point2; until: number; region: string } | null = null
  /** 목표 보스의 땅에서 보스를 치지 못하고 기다리기 시작한 때 (`BOSS_PATIENCE`) */
  private bossWait: { region: string; since: number } | null = null
  /** 멈춤 끊기를 한 횟수 (점검용) */
  stallBreaks = 0
  /** 보스·수호자 싸움 재기 (E307 0B): 처음 때린 때·쓰러진 때. 생명만 읽고 봇의 판단에는 쓰지 않는다 */
  private readonly bossWatch = new BossWatch()

  constructor(private readonly game: Game) {}

  /** 보스·수호자 싸움마다 처음 때린 때와 쓰러진 때 (점검 스크립트가 판 기록에 남긴다, `scripts/lib/curve.mjs`의 `bossFights`) */
  get bossFights(): readonly BossFight[] {
    return this.bossWatch.fights
  }

  /**
   * 게임 시간 seconds초 동안 자동으로 플레이하고 흐른 초를 돌려준다.
   * stopOn이 참이 되면 그 걸음에서 멈춘다 (E306 D24: 90분 스크린숏이 고르는 카드를 봇이 닫기 전에 찍을 때)
   */
  run(seconds: number, stopOn?: () => boolean): number {
    const step = 1 / 30
    let t = 0
    for (; t < seconds; t += step) {
      this.thinkTimer -= step
      if (this.thinkTimer <= 0) {
        this.thinkTimer = THINK
        this.think()
        if (FIGHT_STEPS.has(this.step)) this.fightClock += THINK
      }
      this.game.advance(step, step)
      if (stopOn?.()) return t + step
    }
    return t
  }

  /** 벼리기에 실패한 신화 (재료가 늘면 다시 해 본다) */
  private readonly forgeBlocked = new Set<God>()
  /** 줍으러 간 것과 처음 간 때 (게임 초): 20초 넘게 닿지 못하면(막힌 자리에 떨어진 것) 버려 둔다 */
  private readonly pickupSince = new Map<string, number>()
  private forgeMaterials = 0

  /** 봇이 벼릴 신화: 고른 신화, 그다음 열린 신화 (실패한 것은 재료가 늘 때까지 빼고) */
  private forgeGods(): God[] {
    const total = [...this.game.powers.loadout.materials.values()].reduce((a, b) => a + b, 0)
    if (total !== this.forgeMaterials) {
      this.forgeMaterials = total
      this.forgeBlocked.clear()
    }
    const chosen = this.game.powers.manifested
    const open = this.game.progress.opened.filter((g) => g !== chosen)
    return (chosen ? [chosen, ...open] : open).filter((g) => !this.forgeBlocked.has(g))
  }

  /** 가야 할 필드 (E7): 장 목표의 땅, 벼릴 재료가 차면 마을, 한 신만 쓰면 그 신의 땅, 아니면 지금 필드(마을이면 미드가르드) */
  private wantRegion(): string {
    const { powers, region, regions } = this.game
    // 그 신화권의 입구 들판 (들판 사이 길목인 고개는 빼고, E241)
    const fieldOf = (god: God) => Object.values(regions).find((r) => r.realm === godDef(god).realm && r.zone === 'entrance' && !PASSES.has(r.id))?.id
    const manifested = powers.manifested
    if (this.chapters) {
      // 수호자·장 보스를 이긴 원정이고 이 땅에 성소가 있으면 떠나기 전에 귀환한다
      if (this.returnDue()) return region.id
      const goal = this.chapterRegion()
      if (goal) return goal
    }
    // 벼릴 재료가 차면 마을 대장간으로 (E13-08)
    const hub = Object.values(regions).find((r) => r.kind === 'hub')?.id ?? region.id
    if (this.forgeGods().some((god) => forgeReady(powers.loadout, god, powers.maxStage()))) return hub
    // 깊이 봇 (E305-03): 손의 신(없으면 북유럽)의 입구 들판에서 싸우고 그 땅의 성소 화로에서 귀환한다
    if (this.deepen) return fieldOf(manifested ?? 'thor') ?? 'midgard'
    const here = region.kind === 'field' ? region.id : 'midgard'
    // 히든 신화는 자기 땅이 없어 지금 필드(마을이면 미드가르드)에서 싸운다
    if (this.god) return fieldOf(this.god) ?? here
    return here
  }

  /**
   * 장 흐름의 목표가 정하는 땅 (E22-06). 벼리기 목표인데 재료가 모자라면 그 재료가 나오는 가장 최근 장의 땅에서 모은다.
   * 목표가 없으면(엔딩 뒤) null
   */
  private chapterRegion(): string | null {
    const { chapters, powers } = this.game
    const goal = chapters.goal
    if (!goal) return null
    // 신 깨우기 (E238): 서 있는 수호자의 땅, 없으면 가장 가까운 응답하는 흔적의 땅 (`first`가 있으면 그 신의 것)
    if (goal.kind === 'awaken') return this.game.awakening.target(goal.region, this.first, goal.realm)?.region ?? goal.region
    // 맹세 (E306 D6): 기다리지 않고 그 장의 다음 할 일 땅으로 (맹세는 귀환 3의 출발 카드에서 걸어 티폰에서 지킨다). 합치기는 그 땅에서 사냥한다
    if (goal.kind === 'oath') {
      const steps = chapters.chapter?.steps ?? []
      return steps.slice(steps.indexOf(goal) + 1).find((s) => s.kind !== 'oath' && s.kind !== 'merge')?.region ?? goal.region
    }
    if (goal.kind !== 'forge') return goal.region
    const god = powers.manifested
    if (!god || forgeReady(powers.loadout, god, powers.maxStage())) return goal.region
    const recipe = nextRecipe(powers.loadout, god, powers.maxStage())
    const realm = recipe ? missing(powers.loadout, recipe).map((m) => MATERIALS[m.id]?.realm).find((r) => r) : undefined
    const lands = chapters.chapters.flatMap((c) => Object.keys(c.lands)).filter((id) => chapters.isOpen(id) && this.game.regions[id]?.realm === realm && !this.game.regions[id]?.finale)
    return lands.at(-1) ?? goal.region
  }

  /** 다른 지역으로 가야 하면 이웃으로 가는 통로를 따라 걸어 넘어간다 (마을을 거쳐 간다, E19). 걸었으면 true */
  private travel(): boolean {
    const { region, hero } = this.game
    if (this.stay || this.endless) return false
    const want = this.wantRegion()
    if (want === region.id) return false
    const hop = nextHop(region.id, want, this.game.regions)
    const links = regionLinks(this.game.regions, region.id)
    const link = links.find((l) => l.to === hop) ?? links.find((l) => this.game.regions[l.to]?.kind === 'hub')
    if (!link) return false
    // 통로 저쪽 끝을 누른다: 가운데를 지나면 그 땅으로 바뀌고, 다음 생각에서 그 땅의 할 일을 고른다
    const r = link.rect
    const across =
      link.axis === 'x'
        ? { x: link.dir > 0 ? r.maxX - 0.5 : r.minX + 0.5, z: (r.minZ + r.maxZ) / 2 }
        : { x: (r.minX + r.maxX) / 2, z: link.dir > 0 ? r.maxZ - 0.5 : r.minZ + 0.5 }
    if (!hero.isMoving || dist(hero.goal ?? across, across) > 1) hero.moveTo(across)
    // 먼 걸음이면 탈것에 오른다 (E241: 사람이 멀리 누르는 것과 같다)
    this.game.orders.tryRide()
    return true
  }

  private think(): void {
    const { hero, combat, encounter, pickups, sanctuary, progress, powers } = this.game
    this.noteKills()
    // 무너지는 중인 적까지 본다 (encounter.alive는 쓰러진 적을 뺀다)
    this.bossWatch.note(this.game.time, this.game.region.id, encounter.giants)
    // 힘 카드 (P5): 뜨면 무엇보다 먼저 고른다 (사람은 카드가 뜬 동안 게임이 멈춘다)
    const card = this.game.powerPicks.current
    if (card) {
      const rows = card.rows.map((r) => ({ ...r, kind: power(r.id)!.kind }))
      const id = pickPower(rows, this.game.powerPicks.slots, this.pick)
      if (id) this.game.powerPicks.choose(id)
      return void (this.step = 23)
    }
    if (!combat.alive) return void (this.step = 1)
    const p = hero.object.position
    const here = { x: p.x, z: p.z }
    const enemies = encounter.alive

    // 0. 맹세 (E305-01): 출발 카드가 뜨면 아직 못 지킨 맹세를 건다(맹세 봇, 지금 장에 맹세 할 일이 남았으면, E306 D6), 아니면 맹세 없이.
    // 무엇보다 먼저 고른다: 귀환한 뒤 줍기·떠나기로 화로에서 걸어 나가면 맹세 없이 떠나게 된다 (E306 리뷰)
    if (this.game.oathCardOpen) {
      const { chapters } = this.game
      const owed = this.chapters && (chapters.chapter?.steps.some((s) => s.kind === 'oath' && !chapters.done(s)) ?? false)
      const id = this.oaths || owed ? (this.game.oathSystem.available().find((o) => !this.game.oaths.has(o)) ?? null) : null
      this.game.hideCards()
      this.game.oathSystem.swear(id)
      if (id) this.oathLog.push({ id, sworn: this.game.time })
      this.step = 12
      return
    }

    // 다른 땅으로 떠나는 길이면 생명이 넉넉한 동안 예고를 피하지 않고 통로로 걸어간다 (E19: 통로를 다 걸어야 넘어가므로
    // 피하기를 되풀이하면 쫓아오는 무리에 막혀 떠나지 못한다. 사람도 그냥 걸어 나간다)
    const hp = combat.health.ratio
    const leaving = hp >= 0.5 && !this.stay && !this.endless && this.wantRegion() !== this.game.region.id

    // 신 깨우기 (E239): 흔적·수호자 자리가 멀면 예고를 피하지 않고 걸어간다 (물러서며 던지는 적이 많은 땅에서 둘레가 비기를 기다리면 닿지 못한다)
    const wake = this.awakenSpot()
    const toWake = wake !== null && hp >= 0.6 && dist(here, wake) > 6
    // 수호자와 싸울 때 (E239): 생명이 넉넉하면 떨어지는 것(독·화살·불덩이)은 맞으며 붙는다. 멀리서 던지는 수호자를 피하기만 하면 끝나지 않는다.
    // 싸움에 끼어든 목표 보스도 같다 (E307 0C)
    const bossFight = this.bossGoal() && encounter.bossEngaged ? encounter.boss : null
    const soak = soaksFalling(this.game.awakening.fighting ? 'guardian' : bossFight ? 'boss' : null, hp)
    // 목표 보스와 싸우는 동안은 보스를 줄 밖으로 끌고 나가지 않는다 (E307 0C): 피하고 물러나는 자리를 보스 집에서 줄의 LEASH_REENGAGE 안으로 (`holdOf`)
    const hold = bossFight ? holdOf(bossFight) : null
    // 1. 예고 범위 안에 있으면 빠져나간다.
    const dangers = leaving || toWake ? [] : enemies.flatMap((g) => g.dangers).filter((d) => !soak || d.kind !== 'circle')
    if (dangers.some((d) => inDanger(here, d, MARGIN))) {
      const escape = this.findEscape(here, dangers, hold)
      if (escape) hero.moveTo(escape)
      this.step = 2
      return
    }
    // 피했으면 예고가 끝날 때까지 다시 들어가지 않는다.
    if (dangers.length > 0 && hero.isMoving) return void (this.step = 3)

    // 2. 생명력이 낮으면 물러나 회복한다.
    const near = enemies.filter((g) => dist(g, here) < 9)
    if (hp < 0.35 && near.length > 0) {
      hero.moveTo(this.retreatPoint(here, near, hold))
      this.step = 4
      return
    }
    if (hp < 0.7 && near.length === 0 && !hero.isMoving) return void (this.step = 5)

    // 3. 정한 신이 있으면 그 신화가 열리는 대로 고른다 (사람은 마을·성소에서 고른다)
    if (this.god && powers.manifested !== this.god && this.game.progress.isOpen(this.god)) this.game.dev.choose(this.god)
    // 깨달음이 있으면 수련 마디를 찍는다 (E236): 힘 갈래를 먼저 끝까지, 그다음 몸·손. 수련은 엔딩 뒤에 열린다 (P6: 사람도 그 전에는 못 찍는다)
    if (this.game.ending.has('training')) for (const id of SAMPLE_ORDER) if (this.game.training.unspent > 0) this.game.dev.train(id)
    // 가방에 셋이 모이면 합친다 (E303): 낮은 등급부터
    for (const group of powers.loadout.mergeable()) this.game.dev.merge(group.map((i) => i.uid))
    // 녹이기 대비책 (E306 D17): 가방이 찼는데 합칠 묶음이 없으면 하나를 녹여 자리를 낸다 (사람은 장비 탭의 「녹이기」)
    if (powers.loadout.bagFull && powers.loadout.mergeable().length === 0) {
      const melt = this.meltPick()
      if (melt) this.game.dev.melt(melt)
    }
    // 가방의 일반 장비가 더 좋으면 바꿔 낀다 (빈 칸이면 그냥 낀다) (E13-08)
    for (const id of [...powers.loadout.bag]) {
      const item = powers.loadout.gear.get(id)
      if (!item) continue
      const slots = powers.loadout.slots.map((_, i) => i).filter((i) => powers.loadout.fits(id, i))
      const target = slots.find((i) => powers.loadout.slots[i] === null) ?? slots.find((i) => {
        const worn = powers.loadout.gear.get(powers.loadout.slots[i] ?? '')
        return worn !== undefined && gearScore(worn) < gearScore(item)
      })
      if (target !== undefined) this.game.dev.wield(id, target)
    }
    // 마을에 있으면 벼릴 수 있는 것을 모두 벼린다 (고른 신화부터)
    // 벼리기에 실패한 신화는 재료가 바뀔 때까지 건너뛴다 (마을에 갇히지 않게)
    if (this.game.region.kind === 'hub') {
      for (const god of this.forgeGods()) if (forgeReady(powers.loadout, god, powers.maxStage()) && !this.game.dev.forge(god)) this.forgeBlocked.add(god)
    }
    // 칸이 차 있어도 줍는다 (가방에 들어가고, 모이면 바꿔 낀다)
    const t = this.game.time
    const reachable = (id: string) => t - (this.pickupSince.get(id) ?? t) < 20
    const pickup = nearest(pickups.list.filter((i) => !powers.loadout.has(i.id) && reachable(i.id) && (i.gear !== undefined || !this.god || relicGods(relicDef(i.id)).includes(this.god))), here)
    if (pickup && near.length < 3) {
      if (!this.pickupSince.has(pickup.id)) this.pickupSince.set(pickup.id, t)
      hero.moveTo(pickup)
      this.step = 6
      return
    }

    // 3.5 빛 (P5): 수호자·장 보스가 쓰러진 자리의 빛을 밟으러 간다 (싸움이 풀려야 카드가 뜨니 둘레가 비었을 때). 빛이 남은 땅은 떠나지 않는다
    // 빛 위에 섰는데 카드가 뜨지 않으면(둘레에 깨어 있는 적·멀리서 맞음) 아래 싸움으로 간다: 서서 기다리기만 하면 싸움이 풀리지 않는다
    const light = this.lightSpot(here)
    if (light && hp > 0.5 && near.length === 0 && dist(here, light) > 0.8) {
      if (!hero.isMoving || dist(hero.goal ?? here, light) > 0.5) hero.moveTo(light)
      this.step = 22
      return
    }

    // 4. 다른 땅으로 가야 하면 출구로 (마을에서 시작하면 필드로, 승급할 때가 되면 그 신의 땅으로)
    if (!light && this.travel()) return void (this.step = 7)

    // 4.4 끝없는 원정 (E17 균열 → E305-03): 층을 깼으면 다음 층 문으로, 마을이면 나선다
    if (this.endless) {
      const rs = this.game.endlessSystem
      const run = rs.run
      if (!run && rs.canEnter && hp > 0.9) {
        rs.enter()
        this.step = 13
        return
      }
      if (run && run.cleared) {
        // 층을 깬 때를 처음 한 번 적는다
        if (this.endlessFloors.at(-1)?.depth !== run.depth) this.endlessFloors.push({ depth: run.depth, t: this.game.time })
        if (hp > 0.6) {
          if (!hero.isMoving || dist(here, run.floor.portal) > 2) hero.moveTo(run.floor.portal)
          this.step = 14
          return
        }
      }
    }

    // 4.7 신 깨우기 (E238): 생명이 넉넉하면 흔적·수호자 자리로 간다 (지키는 무리·수호자와의 싸움은 아래 싸움이 맡는다).
    // 멀면 둘레의 적을 달고서라도 가고, 가까우면 둘레가 빌 때 간다
    if (wake && (toWake || (hp > 0.75 && near.length === 0))) {
      if (dist(here, wake) > 1.5 && (!hero.isMoving || dist(hero.goal ?? here, wake) > 1)) hero.moveTo(wake)
      this.game.orders.tryRide()
      this.step = 17
      return
    }

    // 4.8 탈것 (E241): 목표가 고개지기를 만나는 것이면 그에게 걸어간다 (가까이 가면 산양을 준다)
    const meet = this.chapters ? this.game.chapters.goal : null
    if (meet?.kind === 'mount' && meet.region === this.game.region.id && hp > 0.6) {
      const keeper = this.game.goalSpot()
      if (keeper && dist(here, keeper) > 1.5) {
        if (!hero.isMoving || dist(hero.goal ?? here, keeper) > 1) hero.moveTo(keeper)
        this.step = 19
        return
      }
    }

    // 4.9 귀환 (E304): 장 목표가 귀환이면(깊이 봇은 원정이 무르익을 때마다) 성소 화로로 가서, 카드가 뜨면 갈래를 고른다 (`returnBranch`: 손의 신 승천, 없으면 불꽃 불씨).
    // 깊이 봇은 귀환 카드에서 「+1」도 고른다 (E305-03)
    const goalNow = this.chapters ? this.game.chapters.goal : null
    const returning = (goalNow?.kind === 'return' && goalNow.region === this.game.region.id) || (this.deepen && this.wantRegion() === this.game.region.id) || this.returnDue()
    if (returning && sanctuary.present && this.game.expeditionSystem.canReturn && hp > 0.5) {
      if (this.game.returnCardOpen) {
        const ids = this.game.expeditionSystem.branches().map((b) => b.id)
        const hand = progress.pantheon.hand
        const { depth } = this.game
        const deeper = this.deepen && depth.level < depth.max ? depth.level + 1 : undefined
        // 승천할 신이 있으면 늘 승천한다 (E307 0C, 손의 신부터). 옛 고정 차례(E306 D15)는 장 흐름 봇이 `branch = 'old'`일 때만
        const branch = returnBranch(ids, hand, this.game.expedition.returns, this.deepen ? 'ascend' : this.branch)
        this.game.hideCards()
        this.game.expeditionSystem.returnNow(branch, deeper)
        if (deeper !== undefined && depth.level === deeper) this.depths.push(this.game.time)
      } else {
        if (dist(here, sanctuary.center) > 1.2 && (!hero.isMoving || dist(hero.goal ?? here, sanctuary.center) > 1)) hero.moveTo(sanctuary.center)
        this.game.orders.tryRide()
      }
      this.step = 16
      return
    }

    // 6. 싸울 상대를 고른다. 거인 왕은 유물이 둘 이상이고 생명력이 넉넉할 때만 건드린다.
    const worn = powers.loadout.slots.filter((id) => id !== null).length
    const boss = encounter.boss
    // 장 흐름 (E22-06): 이 땅의 보스가 목표면 생명이 넉넉할 때 보스를 친다. 보스가 멀고 아직 쉬고 있으면 둘레의 적을 먼저 치운다
    // (보스로 곧장 가면 가는 길의 무리가 던지는 공격을 피하느라 왔다 갔다만 하고 닿지 못한다)
    const bossGoal = this.bossGoal()
    const bossOk = (bossGoal || worn >= 2) && hp > 0.6
    // 보스가 20m 안이거나 싸움에 끼어들었으면 둘레의 적과 상관없이 보스를 친다 (E307 0C `bossTurn`: 수호자 규칙과 같게.
    // 졸개를 치우다 보스가 줄 끝에서 돌아가 생명이 되차던 것)
    const strays = near.filter((g) => g !== boss).length
    // 보스를 목표로 둔 채 보스를 치지 못한 초 (보스를 치거나 보스가 싸움에 끼어들면 처음부터)
    if (!bossGoal || !boss?.alive || encounter.bossEngaged || this.bossWait?.region !== this.game.region.id) this.bossWait = bossGoal && boss?.alive ? { region: this.game.region.id, since: t } : null
    const waited = this.bossWait ? t - this.bossWait.since : 0
    if (bossGoal && boss?.alive && bossTurn({ hp, distance: dist(here, boss), engaged: encounter.bossEngaged, strays, waited })) {
      this.step = 16
      this.engage(here, boss)
      return
    }
    // 신의 수호자 (E238): 나타났으면 둘레에 졸개가 있어도 수호자를 친다 (졸개를 쫓다 수호자 자리에서 멀리 벗어나면 수호자가 물러나고 그동안 상처가 아물어서, E239)
    const guardian = this.game.awakening.fighting
    if (guardian && hp > 0.5) {
      this.step = 18
      this.engage(here, guardian)
      return
    }
    let candidates = enemies.filter((g) => {
      if (g === boss) return bossOk
      return !boss || !boss.alive || bossOk || dist(g, boss) > 18
    })
    // 거인 왕 둘레의 무리밖에 남지 않았으면 생명력이 넉넉할 때 그 졸개들과 싸운다 (빈 진지만 맴돌지 않게)
    if (candidates.length === 0 && hp > 0.6) candidates = enemies.filter((g) => g !== boss)
    // 멈춤 끊기 (E241): 피하는 중인 적은 고르지 않는다 (목표 적은 늘 고른다)
    const goalFoes = this.goalFoes(bossGoal)
    candidates = candidates.filter((g) => goalFoes.has(g) || (this.shunned.get(g) ?? 0) <= t)
    // 가장 먼 무리로 가는 중이면 (목표 적이 둘레에 없는 동안) 걷는다. 걷는 동안은 싸우지 않으니 쫓아오는 적은 거기서 맞는다
    if (this.roam && (t > this.roam.until || this.roam.region !== this.game.region.id || dist(here, this.roam.to) < 3 || candidates.some((g) => goalFoes.has(g)))) this.roam = null
    if (this.roam) {
      if (!hero.isMoving || dist(hero.goal ?? here, this.roam.to) > 1) hero.moveTo(this.roam.to)
      this.game.orders.tryRide()
      this.step = 21
      return
    }
    const target = this.pickTarget(candidates, here)
    // 처치 없이 오래 싸우면 (멀리서 맴도는 적·줄 끝에서 돌아가는 적에 붙들림) 그 적을 잠시 피하고 가장 먼 무리로 간다
    if (target && this.stalled(target, goalFoes)) {
      for (const [giant, until] of this.shunned) if (until <= t || !giant.alive) this.shunned.delete(giant)
      this.shunned.set(target, t + STALL_SHUN)
      this.fightClock = 0
      this.engaged = null
      this.stallBreaks += 1
      const far = this.farthestCamp(here)
      if (far) this.roam = { to: far, until: t + STALL_ROAM, region: this.game.region.id }
      this.step = 20
      return
    }
    if (!target) {
      // 적이 없으면 무리 자리 근처를 돌며 다시 나타나기를 기다린다 (너무 붙으면 무리가 다시 나타나지 않는다)
      const patrol = this.patrolPoints()
      if (patrol.length === 0) return void (this.step = 9)
      const point = patrol[this.patrol % patrol.length]!
      if (dist(here, point) < 2) this.patrol += 1
      else if (!hero.isMoving) hero.moveTo(point)
      this.step = 10
      return
    }
    this.step = 99
    this.engage(here, target)
  }

  /**
   * 녹일 장비 (E306 D17): 가방의 일반 장비 가운데 영웅·전설이 아니면서 등급이 가장 낮고, 합칠 짝(보통·좋음은 같은 등급, 희귀는 같은 등급·부위)이 가장 적은 것
   */
  private meltPick(): string | null {
    const { loadout } = this.game.powers
    const items = loadout.bag.flatMap((id) => {
      const item = loadout.gear.get(id)
      return item && item.grade !== 'hero' && item.grade !== 'legend' ? [item] : []
    })
    const rank = (g: string) => ['common', 'good', 'rare'].indexOf(g)
    const mates = (i: (typeof items)[number]) => items.filter((o) => o.grade === i.grade && (i.grade !== 'rare' || o.part === i.part)).length
    return [...items].sort((a, b) => rank(a.grade) - rank(b.grade) || mates(a) - mates(b))[0]?.uid ?? null
  }

  /** 이 땅의 보스가 목표인가: 장 흐름의 보스 할 일. 맹세 봇은 서 있는 땅의 보스 (맹세는 보스를 이겨야 지킨다, `--oaths`) */
  private bossGoal(): boolean {
    if (this.oaths && this.stay) return this.game.encounter.boss !== null
    const goal = this.chapters ? this.game.chapters.goal : null
    return goal?.kind === 'boss' && goal.region === this.game.region.id
  }

  /** 처치 기록을 읽어 처치가 있었으면 싸운 시간을 0으로 (E241, 지난번에 읽은 뒤부터만) */
  private noteKills(): void {
    const log = this.game.log
    for (; this.logSeen < log.length; this.logSeen++) {
      const type = log[this.logSeen]!.type
      if (type === 'kill' || type === 'bossKill') this.fightClock = 0
    }
  }

  /** 멈춤 끊기에서도 피하지 않는 적 (E241): 흔적을 지키는 무리·수호자·목표인 보스. 끝없는 원정에서는 층의 적 모두 */
  private goalFoes(bossGoal: boolean): Set<Giant> {
    const { awakening, encounter } = this.game
    if (this.endless) return new Set(encounter.alive)
    const out = new Set<Giant>(awakening.guards)
    if (awakening.fighting) out.add(awakening.fighting)
    if (bossGoal && encounter.boss) out.add(encounter.boss)
    return out
  }

  /**
   * 싸울 상대 (E241 대상 붙잡기): 지금 대상이 살아 있고 후보이고 집으로 돌아가는 중이 아니며
   * 가장 가까운 적보다 KEEP_TARGET m 넘게 멀지 않으면 그대로, 아니면 가장 가까운 적
   */
  private pickTarget(candidates: Giant[], here: Point2): Giant | null {
    const closest = nearest(candidates, here)
    const kept = this.engaged
    const keep = kept !== null && kept.alive && kept.state !== 'return' && candidates.includes(kept) && closest !== null && dist(kept, here) <= dist(closest, here) + KEEP_TARGET
    this.engaged = keep ? kept : closest
    return this.engaged
  }

  /** 처치 없이 STALL_BREAK초 싸웠고, 그 적이 목표 적·보스·수호자가 아니고, 갈 무리가 있다 (마을 시험장에서는 끊지 않는다) */
  private stalled(target: Giant, goalFoes: Set<Giant>): boolean {
    if (this.fightClock <= STALL_BREAK) return false
    if (goalFoes.has(target) || target.spec.role === 'boss' || target.spec.role === 'guardian') return false
    return this.game.encounter.spots.camps.length > 0
  }

  /** 무리 자리마다 시작점 쪽으로 11m 당긴 자리 (너무 붙으면 무리가 다시 나타나지 않는다) */
  private patrolPoints(): Point2[] {
    const spawn = this.game.region.spawn
    return this.game.encounter.spots.camps.map((c) => {
      const len = dist(c, spawn) || 1
      const k = Math.min(1, 11 / len)
      return { x: c.x + (spawn.x - c.x) * k, z: c.z + (spawn.z - c.z) * k }
    })
  }

  /** 가장 먼 무리 자리 (멈춤 끊기) */
  private farthestCamp(here: Point2): Point2 | null {
    let best: Point2 | null = null
    for (const point of this.patrolPoints()) if (!best || dist(point, here) > dist(best, here)) best = point
    return best
  }

  /**
   * 스스로 귀환할 때인가 (2026-11-22: 장 할 일이 귀환을 시키지 않는다): 장 흐름 봇이 이번 원정에서 수호자·장 보스를 이겼고
   * 지금 땅에 성소가 있으며 귀환할 수 있다. 수호자 → 귀환 → 다음 흔적
   */
  private returnDue(): boolean {
    const { expedition, expeditionSystem, sanctuary } = this.game
    return selfReturn({ chapters: this.chapters, deepen: this.deepen, bosses: expedition.bosses, sanctuary: sanctuary.present, canReturn: expeditionSystem.canReturn })
  }

  /** 지금 땅에서 기다리는 빛 가운데 가장 가까운 것 (P5). 장 흐름을 따르는 봇만 (점검 봇은 제 자리에서 잰다) */
  private lightSpot(here: Point2): Point2 | null {
    if (!this.chapters) return null
    return nearest([...this.game.powerPicks.spots], here)
  }

  /** 신 깨우기 목표에서 걸어갈 자리 (지금 땅의 흔적, 수호자가 아직 안 나온 수호자 자리). 장 흐름을 따르지 않으면 null */
  private awakenSpot(): Point2 | null {
    const goal = this.chapters ? this.game.chapters.goal : null
    if (goal?.kind !== 'awaken') return null
    // 수호자를 이긴 원정이면 다음 흔적보다 귀환이 먼저다 (같은 땅에 흔적이 남아 있어도: 로키 → 요툰헤임의 프레이)
    if (this.returnDue()) return null
    const { awakening } = this.game
    const target = awakening.target(goal.region, this.first, goal.realm)
    if (!target || target.region !== this.game.region.id) return null
    if (target.kind === 'guardian' && awakening.fighting) return null
    if (target.kind === 'trace' && awakening.roused) return null
    return awakening.placed(target)
  }

  /** 사거리 안까지 다가가 멈춘다. 멈추면 기본 공격이 자동으로 나간다. 탄 채면 내린다 (E241: 적을 누르는 것과 같다) */
  private engage(here: Point2, target: Giant): void {
    const { hero, orders } = this.game
    hero.riding = false
    orders.wantRide = false
    const d = dist(here, target)
    const reach = 2 + target.radius
    if (d <= reach - 0.3) {
      hero.stop()
      return
    }
    const want = reach - 0.6
    const k = (d - want) / d
    hero.moveTo({ x: here.x + (target.x - here.x) * k, z: here.z + (target.z - here.z) * k })
  }

  /**
   * 모든 예고 범위 밖이면서 가장 가까운 곳. 붙드는 보스가 있으면(hold) 그 원 안에서 먼저 찾고, 없을 때만 원 밖도 본다
   */
  private findEscape(here: Point2, dangers: GiantDanger[], hold: Hold | null): Point2 | null {
    return this.escapeIn(here, dangers, hold) ?? (hold ? this.escapeIn(here, dangers, null) : null)
  }

  private escapeIn(here: Point2, dangers: GiantDanger[], hold: Hold | null): Point2 | null {
    let best: Point2 | null = null
    let bestCost = Infinity
    for (const r of [1.5, 2.5, 3.5, 5, 7]) {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2
        const point = { x: here.x + Math.sin(a) * r, z: here.z + Math.cos(a) * r }
        if (dangers.some((d) => inDanger(point, d, MARGIN))) continue
        if (this.nearExit(point)) continue
        if (!staysInHold(point, here, hold)) continue
        // 쉬고 있는 거인 왕 쪽으로는 피하지 않는다 (깨우면 무리와 함께 몰려온다)
        const boss = this.game.encounter.boss
        const cost = r + (boss?.alive && boss.state === 'idle' && dist(boss, point) < 18 ? 10 : 0)
        if (cost < bestCost) {
          bestCost = cost
          best = point
        }
      }
      if (best) return best
    }
    return null
  }

  /** 출구 가까이는 피하거나 물러날 곳으로 고르지 않는다 (밟으면 다른 땅으로 넘어간다) */
  private nearExit(point: Point2): boolean {
    return this.game.region.exits.some((e) => dist(e, point) < EXIT_CLEAR)
  }

  /**
   * 물러날 곳: 둘레 열두 방향 가운데 가까운 적에게서 가장 멀고, 거인 왕을 깨우지 않고, 맵 안인 곳.
   * 붙드는 보스가 있으면(hold) 그 원 안에서 고르고, 그런 곳이 없을 때만 원 밖도 본다
   */
  private retreatPoint(here: Point2, near: Giant[], hold: Hold | null): Point2 {
    return this.retreatIn(here, near, hold) ?? (hold ? this.retreatIn(here, near, null) : null) ?? here
  }

  private retreatIn(here: Point2, near: Giant[], hold: Hold | null): Point2 | null {
    const { encounter, region } = this.game
    const boss = encounter.boss
    const half = region.halfExtent - 2
    let best: Point2 | null = null
    let bestScore = -Infinity
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const point = { x: here.x + Math.sin(a) * 10, z: here.z + Math.cos(a) * 10 }
      if (Math.abs(point.x) > half || Math.abs(point.z) > half) continue
      if (!staysInHold(point, here, hold)) continue
      // 가는 길에 출구를 밟지 않게 (끝없는 원정에서는 나가는 문을 밟으면 끝난다)
      if ([0.25, 0.5, 0.75, 1].some((t) => this.nearExit({ x: here.x + (point.x - here.x) * t, z: here.z + (point.z - here.z) * t }))) continue
      let score = Math.min(...near.map((g) => dist(g, point)))
      if (boss?.alive && !near.includes(boss) && dist(boss, point) < 18) score -= 20
      if (score > bestScore) {
        bestScore = score
        best = point
      }
    }
    return best
  }

}

function dist(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function nearest<T extends Point2>(items: readonly T[], from: Point2): T | null {
  let best: T | null = null
  let bestDist = Infinity
  for (const item of items) {
    const d = dist(item, from)
    if (d < bestDist) {
      best = item
      bestDist = d
    }
  }
  return best
}

/** 예고 범위 안인가. 충격파(ring)는 안전한 안쪽 원 밖에서 13m 안쪽이 위험하다. */
function inDanger(p: Point2, d: GiantDanger, margin: number): boolean {
  const r = dist(p, d)
  switch (d.kind) {
    case 'circle':
      return r <= d.radius + margin
    case 'sector': {
      if (r > d.radius + margin) return false
      if (r < 1) return true
      return Math.abs(angleDiff(angleTo(d.x, d.z, p.x, p.z), d.facing)) <= d.halfAngle + 0.35
    }
    case 'ring':
      return r > d.radius - margin && r < 13
    case 'line':
      return inLine(d.x, d.z, d.facing, d.length, d.width + margin * 2, p.x, p.z, 0.4)
  }
}
