import './hud.css'

import type { Audio } from '../audio/audio'
import { CLASSES, THOR_RELICS } from '../data/classes'
import { REALM_NAME, SETS } from '../data/relics'
import { regionName } from '../game/map'
import type { Run, RunEvent } from '../game/run'
import type { Guide } from './guide'

/** 화면에 얹는 글: 체력, 지역 이름, 다음에 갈 곳과 그쪽 화살표, 레벨과 신앙. 몸에서 떠오르는 숫자는 맞은 만큼이다 */

const el = (parent: Element, tag: string, cls = '') => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  parent.append(e)
  return e
}
const comma = new Intl.NumberFormat('ko-KR')
const count = (n: number) => comma.format(n)
/** 맞으면 체력 막대가 덜컥인다 */
const JOLT = [{ transform: 'none' }, { transform: 'translateX(-6px)', offset: 0.25 }, { transform: 'translateX(5px)', offset: 0.6 }, { transform: 'none' }]
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches

export class Hud {
  private readonly root = document.createElement('div')
  /** 지닌 유물의 문양을 늘어놓을 자리 (relics.ts 가 채운다) */
  readonly shelf: HTMLElement
  private readonly name: HTMLElement
  private readonly goal: HTMLElement
  private readonly life: HTMLElement
  private readonly level: HTMLElement
  private readonly hp: HTMLElement
  private readonly lag: HTMLElement
  private readonly fill: HTMLElement
  private readonly xp: HTMLElement
  private readonly faith: HTMLElement
  private readonly arrow: HTMLElement
  /** 머리 위로 떠오르는 숫자들이 쌓이는 자리 */
  private readonly hits: HTMLElement
  private readonly say: HTMLElement
  private readonly veil: HTMLElement
  private readonly dusk: HTMLElement
  private readonly bar: HTMLElement
  /** 처음 움직일 때까지 보이는 조작 */
  private readonly hint: HTMLElement
  /** 끄는 동안 누른 자리에 놓이는 조이스틱과 그 손잡이 */
  private readonly pad: HTMLElement
  private readonly knob: HTMLElement
  /** 지금 뜬 글을 덜 급한 글이 밀어내지 않는 남은 시간 (초) */
  private keep = 0
  /** 앞의 글이 지나가고 고르는 창도 닫히면 띄울 글: 묶음 효과, 닫힌 신단의 싸움 */
  private later: Parameters<Hud['tell']>[] = []
  /** 지닌 유물의 칸들이 놓인 자리. 화면의 크기나 칸의 수가 바뀔 때만 다시 잰다 */
  private box = new DOMRect()
  /** 마지막으로 쓴 값. 매 장 숫자에 점을 찍고 글을 바꾸는 것만으로 0.3ms가 들어서, 값이 바뀔 때만 쓴다 */
  private readonly shown = new Map<HTMLElement, string | number>()

  constructor(
    audio: Audio,
    private readonly guide: Guide,
  ) {
    this.root.id = 'hud'
    // 걸을 수 있게 되기 전에는 아무것도 보이지 않는다: 걷는 법을 먼저 읽으면 끌어 보고 고장 난 줄 안다
    this.root.className = 'wait'
    document.body.append(this.root)
    this.dusk = el(this.root, 'div', 'dusk')
    this.veil = el(this.root, 'div', 'veil')
    this.veil.innerHTML = '<b>쓰러졌다</b>성소의 불 앞에서 다시 일어난다'
    const place = el(this.root, 'div', 'place')
    this.name = el(place, 'b')
    this.goal = el(place, 'span')
    this.life = el(this.root, 'div', 'life')
    this.shelf = el(this.life, 'div', 'held')
    const row = el(this.life, 'div', 'row')
    this.level = el(row, 'span')
    this.hp = el(row, 'span')
    this.bar = el(this.life, 'div', 'bar')
    this.lag = el(this.bar, 'i', 'lag')
    this.fill = el(this.bar, 'i')
    this.xp = el(el(this.life, 'div', 'xp'), 'i')
    const faith = el(this.root, 'div', 'faith')
    faith.append('신앙 ')
    this.faith = el(faith, 'b')
    this.arrow = el(this.root, 'div', 'arrow')
    this.arrow.innerHTML = '<svg viewBox="-17 -17 34 34"><path d="M13 0 L-8 -11 L-3 0 L-8 11 Z" fill="#eef3fa" stroke="#060b16" stroke-width="3" paint-order="stroke"/></svg>'
    this.hits = el(this.root, 'div', 'hits')
    this.say = el(this.root, 'div', 'say')
    this.hint = el(this.root, 'div', 'hint')
    // 지금 게임의 안내와 같은 글이다 (main.ts startWorld). 다른 페이지에 끼워진 채로 열리면 한 번 누르기 전에는 글쇠가 오지 않는다
    const touch = matchMedia('(pointer: coarse)').matches
    const teach = () => {
      const [how, more] = touch ? ['화면을 끌어서 움직인다', ''] : document.hasFocus() ? ['WASD나 방향키로 움직인다', '마우스로 끌어도 된다 · '] : ['마우스로 끌어서 움직인다', '화면을 한 번 누르면 WASD도 듣는다 · ']
      this.hint.textContent = how
      el(this.hint, 'span').textContent = `${more}공격과 유물은 알아서 나간다`
    }
    teach()
    if (!touch) for (const type of ['focus', 'blur']) addEventListener(type, teach)
    this.pad = el(this.root, 'div', 'pad')
    this.knob = el(this.pad, 'i')
    el(this.root, 'div', 'back').textContent = '누르면 이어집니다'
    const sound = el(document.body, 'button') as HTMLButtonElement
    sound.id = 'sound'
    const label = () => (sound.textContent = audio.enabled ? '소리 끄기' : '소리 켜기')
    label()
    sound.onclick = () => {
      audio.setEnabled(!audio.enabled)
      label()
      sound.blur()
    }
  }

  private fresh(e: HTMLElement, value: string | number) {
    if (this.shown.get(e) === value) return false
    this.shown.set(e, value)
    return true
  }
  private text(e: HTMLElement, s: string) {
    if (this.fresh(e, s)) e.textContent = s
  }
  private scale(e: HTMLElement, k: number) {
    const s = Math.round(Math.max(0, Math.min(1, k)) * 500) / 500
    if (this.fresh(e, s)) e.style.transform = `scaleX(${s})`
  }
  /** 움직임을 처음부터 다시 */
  private again(e: HTMLElement, cls: string) {
    e.classList.remove(cls)
    void e.offsetWidth
    e.classList.add(cls)
  }
  /** keep 초 동안은 덜 급한 글이 덮지 않는다 */
  private tell(title: string, more = '', cls = '', keep = 1.3) {
    this.keep = keep
    this.say.replaceChildren()
    this.say.className = `say ${cls}`
    el(this.say, 'b').textContent = title
    if (more) el(this.say, 'span').textContent = more
    this.again(this.say, 'on')
  }
  /** 세상이 멈춘 동안 둘레가 어두워져 주인공 둘레의 빛만 남는다 */
  dim(on: boolean) {
    if (this.fresh(this.dusk, on ? 1 : 0)) this.dusk.classList.toggle('on', on)
  }

  /** 걸을 수 있게 되었다 */
  wake() {
    this.root.classList.remove('wait')
  }
  /** 가려졌다 돌아온 뒤 누를 때까지 */
  away(on: boolean) {
    if (this.fresh(this.root, on ? 1 : 0)) this.root.classList.toggle('away', on)
  }

  /** 누른 자리(o)와 손가락의 지금 자리(p). id 가 음수면 누르지 않았다 */
  stick(drag: { id: number; ox: number; oy: number; px: number; py: number }) {
    const on = drag.id >= 0
    if (this.fresh(this.pad, on ? 1 : 0)) this.pad.classList.toggle('on', on)
    if (!on) return
    this.pad.style.transform = `translate(${drag.ox}px, ${drag.oy}px)`
    this.knob.style.transform = `translate(${drag.px - drag.ox}px, ${drag.py - drag.oy}px)`
  }

  /** 규칙이 dt 초 나아가며 낸 사건을 받는다. head 는 주인공 머리 위의 화면 자리 (픽셀), busy 는 고르는 창이 떴거나 뜨려는 참인가 */
  update(events: readonly RunEvent[], head: { x: number; y: number }, dt: number, busy: boolean) {
    this.keep -= dt
    for (const e of events) {
      if (e.type === 'hurt') {
        if (!CALM) this.bar.animate(JOLT, 220)
        // 새 숫자는 맨 아래에 붙는다: 잇달아 맞으면 앞의 숫자를 위로 밀어 올려 겹치지 않는다
        const n = el(this.hits, 'div', e.big ? 'num big' : 'num')
        n.textContent = `-${Math.max(1, Math.round(e.amt))}`
        n.addEventListener('animationend', () => n.remove())
        this.hits.style.left = `${head.x}px`
        this.hits.style.top = `${head.y}px`
      } else if (e.type === 'levelUp') {
        if (this.keep <= 0) this.tell(`레벨 ${e.level}`, '', '', 0)
      } else if (e.type === 'trial' && e.state === 'left') {
        // 물러나며 싸우다 보면 거의 다 쓰러뜨리고도 싸움이 닫힌다: 말이 없으면 다시 갔을 때 왜 처음부터인지 모른다
        this.later.push([`${e.secret ? '신단' : '유적'}에서 멀어졌다`, '다시 들어서면 처음부터 싸운다', '', 2])
      } else if (e.type === 'fuse') this.tell(CLASSES[e.cls].name, '천둥이 둘레를 내리친다', 'god', 2)
      else if (e.type === 'bearer' && e.state === 'come') this.tell('토르의 유물을 삼킨 짚탈이 온다')
      else if (e.type === 'thorRelic') this.tell(THOR_RELICS[e.relic].name, THOR_RELICS[e.relic].desc, 'god long', 3.2)
      // 토르의 유물을 고르면 함께 자란다: 유물의 이름 하나만 알린다
      else if (e.type === 'awake' && !events.some((o) => o.type === 'thorRelic')) this.tell(`각성 ${e.level}단계`, `${CLASSES[e.cls].name}이 커졌다`, 'god', 2)
      else if (e.type === 'unlock') {
        // 짝 효과는 고르는 칸에 적혀 있었다. 묶음 효과는 여기서 처음 알린다
        const set = SETS.find((s) => s.name === e.name)
        if (set) this.later.push([e.name, `${REALM_NAME[set.realm]} 유물 ${set.n > 2 ? '넷' : '둘'}이 모였다:\n${e.desc}`, 'set', 2.6])
      } else if (e.type === 'down') this.veil.classList.add('on')
      else if (e.type === 'revive') {
        this.veil.classList.remove('on')
        this.later = []
      }
    }
    if (this.later.length && this.keep <= 0 && !busy) this.tell(...this.later.shift()!)
  }

  /** 화면의 가운데(미터)와 보이는 넓이의 반으로 화살표의 자리를 잡는다 */
  draw(run: Run, at: (x: number, y: number) => { x: number; z: number }, cx: number, cz: number, half: { x: number; z: number }) {
    const h = run.hero
    if (h.moving) this.hint.classList.add('off')
    this.text(this.name, regionName(run.region))
    const goal = this.guide.goal(run)
    this.text(this.goal, goal.text)
    if (this.fresh(this.level, run.level)) this.level.textContent = `레벨 ${run.level}`
    const max = Math.round(h.max)
    const hp = Math.max(0, Math.min(Math.ceil(h.hp), max))
    if (this.fresh(this.hp, hp + max * 1e6)) this.hp.textContent = `${count(hp)} / ${count(max)}`
    this.scale(this.fill, h.hp / h.max)
    this.scale(this.lag, h.hp / h.max)
    if (this.fresh(this.life, h.hp < h.max * 0.3 ? 1 : 0)) this.life.classList.toggle('low', h.hp < h.max * 0.3)
    this.scale(this.xp, run.xp / run.need)
    const faith = Math.floor(run.meta.faith)
    if (this.fresh(this.faith, faith)) this.faith.textContent = count(faith)
    // 화면 밖이면 가장자리에서 그쪽을 가리킨다
    const p = at(goal.x, goal.y)
    const [u, v] = [(p.x - cx) / half.x, (p.z - cz) / half.z]
    const off = !goal.arrow || Math.max(Math.abs(u), Math.abs(v)) < 0.92 || run.down > 0
    if (this.fresh(this.arrow, off ? 1 : 0)) this.arrow.style.visibility = off ? 'hidden' : 'visible'
    if (off) return
    const [w, t] = [innerWidth / 2, innerHeight / 2]
    if (this.fresh(this.shelf, `${w} ${t} ${this.shelf.childElementCount}`)) this.box = this.shelf.getBoundingClientRect()
    const { left, right, top } = this.box
    // 위아래의 글과 겹치지 않는 안쪽 네모에 붙인다. 가로로 들면 노치만큼 더 들어온다
    const k = Math.min((w - left - 14) / Math.max(1, Math.abs(u) * w), (t - 110) / Math.max(1, Math.abs(v) * t))
    const x = w + u * w * k
    // 왼쪽 아래에서는 지닌 유물의 칸 위로 비켜 간다
    const y = Math.min(t + v * t * k, top - 24 + Math.max(0, x - right - 20))
    this.arrow.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(v * t, u * w).toFixed(3)}rad)`
  }
}
