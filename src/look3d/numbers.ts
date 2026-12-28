import type { Run } from '../game/run'
import type { Land } from './land'
import { DEEP, RISE, type Spot } from './marks'

/**
 * 맞은 적의 머리 위에 뜨는 피해 숫자. 한 적에게 하나뿐이고, 잇달아 맞으면 그 숫자에 더하다가 1초마다 새로 센다.
 * 화면의 글이라 그림을 작게 그리는 기기에서도 또렷하다. 시간은 규칙의 시간으로 흘러, 세상이 멈추면 함께 멈춘다.
 */

/** 한꺼번에 떠 있는 수. 베기가 아니라 유물에만 맞은 것은 그 가운데 relic 까지다 */
export const MOST = { all: 6, relic: 3 }
/** 글자 크기 (휴대폰의 픽셀): 보통과 치명타. 이보다 커지는 순간이 없다 */
export const TYPE = { hit: 13, crit: 17 }
/** 휴대폰에서 1미터가 차지하는 픽셀. 이보다 크게 보이는 화면에서는 글자도 함께 키우되 grow 배까지만 */
const PHONE = { meter: 38.5, grow: 1.4 }
/** 마지막으로 맞은 뒤 떠 있는 시간 (초) */
export const LIFE = 0.7
/** 한 숫자에 더하는 것은 처음 맞은 뒤 이만큼까지다 (초). 그 뒤에 맞으면 새 숫자로 시작한다: 끊이지 않고 맞으며 오래 버티는 적의 숫자가 싸우는 내내 불어나면, 한 대가 얼마나 센지 읽히지 않는다 */
export const SUM = 1
/** 머리 위에 뜨는 높이와, 그 자리로 튀어 오르는 거리, 겹쳐서 밀려나도 되는 거리 (화면에서 잰 미터). 더 밀리면 누구의 것인지 알 수 없어 띄우지 않는다 */
const RISEN = { to: 0.34, by: 0.2, most: 0.8 }
/** 숫자가 비켜 가는 주인공의 몸 (화면에서 잰 미터): 가로의 반, 발치에서 위로. 막 다쳤으면 머리 위에 뜬 잃은 체력(hud.ts)까지다 */
const BODY = { half: 0.45, low: -0.1, high: 1.5, hurt: 3 }
/** 밝은 짚 앞에서도 읽히게 글자 둘레를 어둡게 받친다 */
const SHADE = '0 0 2px #03070f, 0 0 4px #03070f, 0 0 4px #03070f, 0 0 8px #03070f'
const LAYER = `position:fixed;inset:0;overflow:hidden;contain:strict;pointer-events:none;color:#fff;font-family:var(--type,Pretendard,-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif);font-weight:700;font-variant-numeric:tabular-nums;line-height:1;text-shadow:${SHADE}`

interface Pop {
  /** 맞은 적. 누구인지 모르면 맞은 자리에 머문다 */
  id: number | undefined
  /** 그 적의 머리 (미터). 살아 있는 동안, 쓰러졌으면 그 몸이 나는 동안 따라간다 */
  at: Spot
  /** 발에서 머리까지 */
  tall: number
  amt: number
  crit: boolean
  /** 베기에 맞았나. 자리가 모자라면 유물이 준 것부터 비운다 */
  cut: boolean
  /** 마지막으로 맞은 뒤 지난 시간 */
  t: number
  /** 이 숫자로 처음 맞은 뒤 지난 시간 */
  age: number
  /** 머리에서 비켜난 거리 (화면에서 잰 미터). 아직 자리를 잡지 않았으면 없다 */
  off?: { u: number; v: number }
  el?: HTMLElement
}
/** 땅의 자리와 높이를 화면의 가로 · 세로로 (미터) */
const flat = (at: Spot) => ({ u: at.x, v: at.y * RISE - at.z * DEEP })

export class Numbers {
  readonly list: Pop[] = []
  /** 화면에 적을 때 곱하는 값 (start.ts 의 told) */
  scale = 1
  /** 그놈이 지금 떠 있는 높이 (미터). feel.ts 가 넘긴다 */
  high: (id: number) => number = () => 0
  /** 글자의 1픽셀이 화면에서 몇 미터인가 */
  private unit = 1 / PHONE.meter
  private layer: HTMLElement | undefined
  private readonly spare: HTMLElement[] = []

  /** 맞았다. at 은 발, tall 은 머리까지의 높이 (미터) */
  hit(id: number | undefined, at: Spot, tall: number, amt: number, crit: boolean, cut: boolean) {
    const had = id === undefined ? undefined : this.list.find((p) => p.id === id)
    if (had) {
      // 자리와 글자는 이어 쓴다: 숫자가 둘로 보이거나 깜박이지 않는다. 걸음을 더한 시간이라 1초에 아주 조금 못 미치기도 한다
      if (had.age > SUM - 1e-6) return void Object.assign(had, { amt, crit, cut, t: 0, age: 0 })
      had.amt += amt
      had.crit ||= crit
      had.cut ||= cut
      had.t = 0
      return
    }
    const relics = this.list.filter((p) => !p.cut)
    if (this.list.length >= MOST.all || (!cut && relics.length >= MOST.relic)) {
      // 유물이 준 것부터, 그 가운데서는 오래된 것부터 비운다. 벤 것은 유물에 밀리지 않고, 한 번에 여럿을 베면 먼저 온 것이 남는다
      const old = (relics.length ? relics : this.list).reduce((a, p) => (p.t > a.t ? p : a))
      if (cut ? old.cut && old.t < 0.1 : old.cut || old.t < LIFE / 2) return
      this.drop(old)
    }
    this.list.push({ id, at: { ...at, y: at.y + tall + (id === undefined ? 0 : this.high(id)) }, tall, amt, crit, cut, t: 0, age: 0 })
  }
  private drop(p: Pop) {
    this.list.splice(this.list.indexOf(p), 1)
    if (!p.el) return
    p.el.style.opacity = '0'
    this.spare.push(p.el)
  }
  clear() {
    while (this.list[0]) this.drop(this.list[0])
  }

  /** 이번 걸음에 맞은 것을 다 받은 뒤에 부른다. hero 는 주인공의 발 (미터), hurt 는 주인공이 막 다쳤나 */
  update(run: Run, land: Land, hero: Spot, dt: number, hurt = false) {
    for (const p of [...this.list]) {
      p.t += dt
      p.age += dt
      if (p.t >= LIFE) this.drop(p)
      const f = run.foes.find((f) => f.id === p.id && f.hp > 0) ?? run.fist?.air.find((f) => f.id === p.id)
      if (!f) continue
      const { x, z } = land.at(f.x, f.y)
      p.at = { x, y: land.height(x, z) + p.tall + this.high(f.id), z }
    }
    this.spread(flat(hero), hurt ? BODY.hurt : BODY.high, 1 - Math.exp(-dt * 22))
  }
  /** 화면에 적는 수 */
  private told(p: Pop) {
    return String(Math.max(1, Math.round(p.amt * this.scale)))
  }
  private size(p: Pop) {
    const font = (p.crit ? TYPE.crit : TYPE.hit) * this.unit
    // 프리텐다드의 굵은 숫자는 한 자가 글자 크기의 0.66배다. 옆 숫자와 붙어 한 수로 읽히지 않게 조금 띄운다
    return { w: (this.told(p).length * 0.66 + 0.3) * font, h: font }
  }
  /** 먼저 뜬 것부터 제자리에 놓고, 겹치는 것은 위로 민다: 적이 앞뒤로 엇갈려도 숫자끼리 자리를 바꾸지 않는다. 주인공의 얼굴은 덮지 않는다 */
  private spread(hero: { u: number; v: number }, high: number, ease: number) {
    const set: { u: number; v: number; w: number; h: number }[] = []
    for (const p of [...this.list]) {
      const at = flat(p.at)
      const { w, h } = this.size(p)
      let [u, v] = [at.u, at.v + RISEN.to]
      const clear = BODY.half + w / 2
      // 밀 때마다 위로만 가므로 놓인 것마다 많아야 한 번 민다. 밀려 올라가다 주인공의 몸에 닿으면 옆으로 비킨다
      for (;;) {
        if (Math.abs(u - hero.u) < clear && v > hero.v + BODY.low && v < hero.v + high) u = hero.u + (u < hero.u ? -clear : clear)
        const on = set.find((q) => Math.abs(q.u - u) < (q.w + w) / 2 && Math.abs(q.v - v) < (q.h + h) / 2 - 1e-6)
        if (!on) break
        v = on.v + (on.h + h) / 2
      }
      if (!p.off && v - at.v - RISEN.to > RISEN.most) {
        this.drop(p)
        continue
      }
      set.push({ u, v, w, h })
      // 처음부터 제자리 바로 밑에서 튀어 오른다: 머리에서부터 올라가면 다른 숫자를 지나간다
      const off = (p.off ??= { u: u - at.u, v: v - at.v - RISEN.by })
      off.u += (u - at.u - off.u) * ease
      off.v += (v - at.v - off.v) * ease
    }
  }

  /** 화면에 놓는다. (cx, cz)는 화면의 가운데, half 는 보이는 너비의 반 (미터) */
  show(cx: number, cz: number, half: number) {
    const meter = innerWidth / 2 / half
    const grow = Math.min(PHONE.grow, Math.max(1, meter / PHONE.meter))
    this.unit = grow / meter
    if (!this.list.length) return
    if (!this.layer) {
      this.layer = document.createElement('div')
      this.layer.style.cssText = LAYER
      this.layer.ariaHidden = 'true'
      // 화면의 글과 창은 모두 이 위에 뜬다
      document.querySelector('canvas')!.after(this.layer)
    }
    const eye = flat({ x: cx, y: 0, z: cz })
    const round = (n: number) => Math.round(n * devicePixelRatio) / devicePixelRatio
    for (const p of this.list) {
      if (!p.off) continue
      const el = (p.el ??= this.spare.pop() ?? this.layer.appendChild(document.createElement('b')))
      const { u, v } = flat(p.at)
      const text = this.told(p)
      if (el.textContent !== text) el.textContent = text
      const [x, y] = [innerWidth / 2 + (u + p.off.u - eye.u) * meter, innerHeight / 2 - (v + p.off.v - eye.v) * meter]
      // 맞을 때마다 작아졌다가 튀듯 제 크기로 돌아온다
      const size = 0.65 + 0.35 * Math.min(1, p.t / 0.09)
      el.style.cssText = `position:absolute;left:0;top:0;will-change:transform;font-size:${((p.crit ? TYPE.crit : TYPE.hit) * grow).toFixed(1)}px;color:${p.crit ? '#ffd84a' : 'inherit'};opacity:${(1 - Math.max(0, p.t / LIFE - 0.6) / 0.4).toFixed(2)};transform:translate(${round(x)}px,${round(y)}px) translate(-50%,-50%) scale(${size.toFixed(2)})`
    }
  }
}
