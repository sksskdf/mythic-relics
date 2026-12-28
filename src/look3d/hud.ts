import './hud.css'

import type { Audio } from '../audio/audio'
import { SETS } from '../data/relics'
import { regionName } from '../game/map'
import type { Run, RunEvent } from '../game/run'
import { BookMenu } from './book-menu'
import { TRY, type Goal, type Guide } from './guide'
import type { Growing } from './growing'
import { DRAG, ICON, KEYS, MARK, walk, WAY } from './icons'
import { Perch } from './perch'
import { thorUrl } from './relics'
import { SET_EFFECT, WORDS } from './words'

/**
 * 화면에 얹는 것: 체력, 레벨, 지닌 유물, 갈 곳을 가리키는 표지, 토르의 유물이 올 때까지 남은 수, 벼락을 부르는 걸음, 깨어난 현자의 체력.
 * 문장은 없다: 그림과 숫자, 몇 마디(words.ts)뿐이다. 할 일의 말은 화면을 읽어 주는 기기에만 들려준다 (aria-label).
 */

const el = (parent: Element, tag: string, cls = '') => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  parent.append(e)
  return e
}
/** 그림만 있는 것에 읽어 줄 말을 단다 */
const name = (e: Element, label: string) => {
  e.setAttribute('role', 'img')
  e.setAttribute('aria-label', label)
}
/** 맞으면 체력 막대가 덜컥이고, 레벨이 오르면 숫자가 한 번 튄다 */
const JOLT = [{ transform: 'none' }, { transform: 'translateX(-6px)', offset: 0.25 }, { transform: 'translateX(5px)', offset: 0.6 }, { transform: 'none' }]
const HOP = [{ transform: 'none' }, { transform: 'scale(1.45)', color: '#ffd84a', boxShadow: 'inset 0 0 0 2px #ffd84a, 0 0 16px #ffd84a', offset: 0.3 }, { transform: 'none' }]
/** 하나 쓰러뜨릴 때마다 남은 수가 통 튄다 */
const TICK = [{ transform: 'scale(1.2)' }, { transform: 'none' }]
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches

/** 가운데에 뜬 말의 반과 표지의 반을 더한 너비 */
const SPOKEN = 124
/** 갈 곳이 화면에 들어오기 전 이만큼부터(화면 반에 대한 몫) 표지가 옅어진다: 거기까지 온 적 떼를 가리지 않는다 */
const FADE = 0.55
/** 가리키는 적이나 그보다 가까운 적이 화면에 보였으면, 그렇지 않게 된 뒤에도 이만큼(초)은 적을 가리키지 않는다. 짧으면 화살표가 켜지자마자 다음 적이 화면에 들어와 다시 꺼진다 */
const LULL = 0.7
/** 다 쉬었어도 그 적들이 보인다고 치는 끝(화면 반의 0.92)에서 이만큼(미터) 안에 와 있으면, 이만큼(초)까지 더 기다렸다 켠다: 바로 켜면 곧 들어와 꺼진다. 끝 바로 밖에 가만히 선 적도 있어 한없이 기다리지는 않는다 */
const BRINK = 1.56
const LINGER = 0.5
/** 싸움을 남기고 떠나 닫혔을 때 읽어 줄 말 */
const SHUT = { shrine: '신단에서 멀어져 싸움이 닫혔다. 다시 들어서면 처음부터다', ruin: '유적에서 멀어져 싸움이 닫혔다. 다시 들어서면 처음부터다' }

export class Hud {
  private readonly root = document.createElement('div')
  /** 지닌 유물의 문양을 늘어놓을 자리 (relics.ts 가 채운다) */
  readonly shelf: HTMLElement
  /** 위 가운데: 토르의 유물이 올 때까지 남은 수, 또는 벼락을 부르는 걸음과 부른 수 */
  private readonly task: HTMLElement
  /** 위 가운데: 깨어난 현자의 이름과 체력. 떠 있는 동안 할 일의 판은 숨는다 (hud.css) */
  private readonly lord: HTMLElement
  private readonly foe: { name: HTMLElement; lag: HTMLElement; fill: HTMLElement }
  /** 책 메뉴. 인트로로 시작한 판에만 있다 */
  book?: BookMenu
  /** 떼에서 떼로 자라는 판이면 그 책이 옛 책의 자리에 서고, 레벨도 그쪽의 것을 적는다. begin 앞에 넣는다 */
  grow?: Pick<Growing, 'level' | 'book'>
  private readonly life: HTMLElement
  private readonly level: HTMLElement
  /** 남은 체력의 수 (인트로로 시작한 판에서만 보인다) */
  private readonly hp: HTMLElement
  private readonly bar: HTMLElement
  private readonly lag: HTMLElement
  private readonly fill: HTMLElement
  private readonly xp: HTMLElement
  /** 갈 곳의 표지: 가리키는 것의 그림과, 그 둘레를 돌며 쪽을 가리키는 부리 */
  private readonly mark: HTMLElement
  private readonly what: HTMLElement
  private readonly way: HTMLElement
  /** 머리 위로 떠오르는 숫자가 놓이는 자리 */
  private readonly hits: HTMLElement
  private readonly say: HTMLElement
  private readonly veil: HTMLElement
  private readonly dusk: HTMLElement
  /** 처음 움직일 때까지 보이는 조작 */
  private readonly hint: HTMLElement
  /** 끄는 동안 누른 자리에 놓이는 조이스틱과 그 손잡이 */
  private readonly pad: HTMLElement
  private readonly knob: HTMLElement
  private readonly thor = `<img src="${thorUrl(44)}" alt="">`
  /** 떠 있는 숫자에 모인, 잃은 체력. big 은 그 가운데 크게 맞은 것이 있나 */
  private lost = { amt: 0, big: false }
  /** 지금 뜬 말이 남은 시간 (초) */
  private keep = 0
  /** 적을 가리키지 않고 쉬는 시간의 남은 것 (초). 다 쉰 뒤에도 0 아래로 계속 줄어, 얼마나 더 기다렸는지도 이것으로 잰다 */
  private lull = 0
  /** 앞의 말이 지나가고 고르는 창도 닫히면 띄울 묶음 효과 */
  private later: string[] = []
  /** 지닌 유물의 칸들이 놓인 자리. 화면의 크기나 칸의 수가 바뀔 때만 다시 잰다 */
  private box = new DOMRect()
  /** 노치와 아래 막대가 차지하지 않은 자리, 그리고 위 가운데의 판이 놓인 자리. 칸과 함께 잰다 */
  private safe = new DOMRect()
  private lid = new DOMRect()
  private readonly free: HTMLElement
  private readonly perch = new Perch()
  /** 싸움을 남기고 떠나 방금 닫힌 신단이나 유적. 표지가 잠깐 그쪽을 가리키며 빛이 꺼진다: 돌아가면 싸움이 처음부터다 */
  private shut: { aim: keyof typeof SHUT; x: number; y: number } | null = null
  /** 마지막으로 쓴 값. 매 장 글과 그림을 바꾸는 것만으로 0.3ms가 들어서, 값이 바뀔 때만 쓴다 */
  private readonly shown = new Map<HTMLElement, string | number>()

  constructor(
    private readonly audio: Audio,
    private readonly guide: Guide,
    /** 화면에 적는 숫자 (start.ts) */
    private readonly told = { level: 0, life: 1 },
  ) {
    this.root.id = 'hud'
    // 걸을 수 있게 되기 전에는 아무것도 보이지 않는다: 걷는 법을 먼저 읽으면 끌어 보고 고장 난 줄 안다
    this.root.className = 'wait'
    document.body.append(this.root)
    this.dusk = el(this.root, 'div', 'dusk')
    this.veil = el(this.root, 'div', 'veil')
    this.veil.textContent = WORDS.fallen
    this.lord = el(this.root, 'div', 'lord')
    const who = el(this.lord, 'b')
    const left = el(this.lord, 'div', 'bar')
    this.foe = { name: who, lag: el(left, 'i', 'lag'), fill: el(left, 'i') }
    this.task = el(this.root, 'div', 'task')
    this.life = el(this.root, 'div', 'life')
    this.shelf = el(this.life, 'div', 'held')
    const row = el(this.life, 'div', 'row')
    this.level = el(row, 'b')
    this.hp = el(row, 'span')
    const bars = el(row, 'div')
    this.bar = el(bars, 'div', 'bar')
    this.lag = el(this.bar, 'i', 'lag')
    this.fill = el(this.bar, 'i')
    this.xp = el(el(bars, 'div', 'xp'), 'i')
    this.mark = el(this.root, 'div', 'mark')
    this.way = el(this.mark, 'div', 'way')
    this.way.innerHTML = WAY
    this.what = el(this.mark, 'div', 'what')
    this.mark.addEventListener('animationend', () => (this.shut = null))
    this.hits = el(this.root, 'div', 'hits')
    this.hits.addEventListener('animationend', () => this.wipe())
    this.say = el(this.root, 'div', 'say')
    this.hint = el(this.root, 'div', 'hint')
    // 옅어지고 나면 뗀다: 보이지 않아도 그림 속의 움직임은 계속 돈다
    this.hint.addEventListener('transitionend', () => this.hint.remove())
    // 빈 판까지 거둔다: 「처음부터」에서 감췄다 다시 보이면 사라지는 움직임이 처음부터 돌아 빈 판이 비친다
    this.task.addEventListener('animationend', (e) => {
      if (e.animationName !== 'gone') return
      this.task.replaceChildren()
      this.task.className = 'task'
    })
    // 다른 페이지에 끼워진 채로 열리면 한 번 누르기 전에는 글쇠가 오지 않는다: 듣는 때에만 글쇠를 그린다
    const touch = matchMedia('(pointer: coarse)').matches
    const teach = () => {
      const keys = !touch && document.hasFocus()
      this.hint.innerHTML = `${DRAG}${WORDS.move}${keys ? KEYS : ''}`
      name(this.hint, `화면을 끌어서 움직인다. ${keys ? 'WASD나 방향키도 듣는다. ' : ''}공격과 유물은 알아서 나간다`)
    }
    teach()
    if (!touch) for (const type of ['focus', 'blur']) addEventListener(type, teach)
    this.free = el(this.root, 'div', 'free')
    // 안전 자리는 화면의 크기가 그대로여도 바뀐다: 켠 직후에는 0이었다가 정해지기도 한다
    new ResizeObserver(() => this.shown.delete(this.shelf)).observe(this.free)
    this.pad = el(this.root, 'div', 'pad')
    this.knob = el(this.pad, 'i')
    const back = el(this.root, 'div', 'back')
    back.innerHTML = ICON.play
    name(back, '누르면 이어집니다')
    const sound = el(document.body, 'button') as HTMLButtonElement
    sound.id = 'sound'
    const label = () => {
      sound.innerHTML = audio.enabled ? ICON.sound : ICON.mute
      sound.setAttribute('aria-label', audio.enabled ? '소리 끄기' : '소리 켜기')
    }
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
  private scale(e: HTMLElement, k: number) {
    const s = Math.round(Math.max(0, Math.min(1, k)) * 500) / 500
    if (this.fresh(e, s)) e.style.transform = `scaleX(${s})`
  }
  /** 가운데에 뜨는 한마디. keep 초 동안은 묶음 효과가 덮지 않는다 */
  private tell(text: string, cls: string, keep: number) {
    this.keep = keep
    this.say.textContent = text
    this.say.className = `say ${cls}`
    void this.say.offsetWidth
    this.say.classList.add('on')
  }
  /** 세상이 멈춘 동안 둘레가 어두워져 주인공 둘레의 빛만 남는다 */
  dim(on: boolean) {
    if (this.fresh(this.dusk, on ? 1 : 0)) this.dusk.classList.toggle('on', on)
  }

  /**
   * 인트로로 시작한다: 내 체력만 k(0~1)만큼 떠오르고, 갈 곳과 할 일은 책을 낄 때까지(early) 감춘다.
   * 레벨과 체력을 글과 수로 적는다. menu 는 책 메뉴가 떠오른 정도
   */
  begin(k: number, menu = 0, early = true) {
    if (this.fresh(this.veil, early ? 1 : 0)) {
      this.root.classList.add('first')
      this.root.classList.toggle('early', early)
    }
    const book = this.grow ? this.grow.book! : (this.book ??= new BookMenu(this.shelf))
    book.show(menu)
    // 꼭 1에서 멈춘다: 0.9998 로 남으면 막대와 책이 판 내내 층 하나를 더 거쳐 그려진다
    const now = Math.round(k * 100) / 100
    if (this.fresh(this.life, now)) this.life.style.opacity = `${now}`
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
    this.lull -= dt
    for (const e of events) {
      // 더 급한 일이 생기면 닫힌 자리를 가리키던 표지를 거둔다
      if (e.type === 'bearer' || e.type === 'down' || e.type === 'revive') this.shut = null
      if (e.type === 'hurt') {
        if (!CALM) this.bar.animate(JOLT, 220)
        // 숫자는 늘 하나다: 떠 있는 동안 또 잃으면 거기에 더한다. 맞을 때마다 하나씩 띄우면 떼에 닿은 동안 탑처럼 쌓인다
        this.lost.amt += e.amt
        this.lost.big ||= e.big
        // 새것으로 갈아 끼워야 떠오르는 움직임이 처음부터 다시 돈다
        this.hits.replaceChildren()
        el(this.hits, 'div', this.lost.big ? 'num big' : 'num').textContent = `-${Math.max(1, Math.round(this.lost.amt * this.told.life))}`
        this.hits.style.left = `${head.x}px`
        this.hits.style.top = `${head.y}px`
      } else if (e.type === 'levelUp') {
        if (!this.grow) this.hop()
      } else if (e.type === 'fuse') this.tell(WORDS.thor, 'god', 2)
      else if (e.type === 'boss') this.foe.name.textContent = e.name
      // 쓰러뜨린 장에는 규칙에 현자가 이미 없다: 막대를 비우고 사라지게 한다
      else if (e.type === 'victory') this.drain(0)
      else if (e.type === 'unlock') {
        // 짝 효과는 말하지 않는다: 싸우는 모습이 달라진다
        const set = SETS.find((s) => s.name === e.name)
        if (set) this.later.push(SET_EFFECT[set.key]!)
      } else if (e.type === 'trial') {
        this.shut = e.state === 'left' ? { aim: e.secret ? 'shrine' : 'ruin', x: e.x, y: e.y } : null
        // 유물을 고를 때의 소리를 낮고 느리게 내면 꺼지는 것처럼 내려간다. 쓰러지는 소리를 빌리면 바로 뒤에 쓰러질 때 그 소리가 빠진다 (audio.ts 의 gap)
        if (this.shut) this.audio.play('relic', 0.6)
      } else if (e.type === 'down') this.veil.classList.add('on')
      else if (e.type === 'revive') {
        this.veil.classList.remove('on')
        this.later = []
      }
    }
    if (busy) this.wipe()
    else if (this.later.length && this.keep <= 0) this.tell(this.later.shift()!, 'set', 2.6)
  }
  /** 레벨의 숫자가 한 번 튄다 */
  hop() {
    if (!CALM) this.level.animate(HOP, { duration: 620, easing: 'ease-out' })
  }
  /** 머리 위의 숫자를 걷고 새로 센다 */
  private wipe() {
    this.hits.replaceChildren()
    this.lost = { amt: 0, big: false }
  }

  /** 위 가운데의 할 일. 토르의 유물을 삼킨 정예가 와서 표지가 그쪽을 가리키면 남은 수의 자리는 비운다 */
  private lead(run: Run, { left, calls, text, aim, arrow }: Goal) {
    const { task } = this
    const relic = calls === undefined ? undefined : run.thor!.relic!
    if (!this.fresh(task, [text, left, relic, calls].join())) return
    name(task, `${regionName(run.region)}. ${text}${left && !text.includes('더 잡으면') ? `. 짚탈 ${left}마리 더 잡으면 토르의 유물이 온다` : ''}`)
    const kind = relic ?? (left === undefined || (aim === 'bearer' && arrow) ? '' : 'count')
    if (task.dataset.kind !== kind) {
      // 마지막 점이 차는 것까지 보이고 사라진다
      const done = !kind && this.guide.calls >= TRY
      task.dataset.kind = kind
      task.className = `task ${relic ? 'walks' : kind}${done ? 'walks done' : ''}`
      if (!done) task.innerHTML = relic ? `${walk(relic)}<span>${'<i></i>'.repeat(TRY)}</span>` : kind && `${ICON.foe}<b></b>${ICON.to}${this.thor}`
    }
    if (relic) [...task.querySelectorAll('i')].forEach((dot, i) => dot.classList.toggle('on', i < calls!))
    else if (kind) {
      const n = task.querySelector('b')!
      // 수는 그대로인데 가리키는 곳만 바뀌기도 한다
      if (!CALM && n.textContent !== `${left}`) n.animate(TICK, 200)
      n.textContent = `${left}`
      task.classList.toggle('soon', !left)
    }
  }

  /** 깨어나 있는 동안만 현자의 막대를 띄운다 */
  private duel({ boss }: Run) {
    if (this.fresh(this.lord, boss ? 1 : 0)) this.lord.classList.toggle('on', !!boss)
    if (boss) this.drain(boss.hp / boss.max)
  }
  private drain(share: number) {
    const { name: who, lag, fill } = this.foe
    if (this.fresh(who, Math.ceil(share * 20))) name(this.lord, `${who.textContent}. 체력 ${Math.ceil(share * 20) * 5}%`)
    this.scale(fill, share)
    this.scale(lag, share)
  }

  /** 레벨과 체력을 적는다 */
  tally(run: Run) {
    const h = run.hero
    const level = this.grow ? this.grow.level : run.level - this.told.level
    if (this.fresh(this.level, level)) {
      this.level.textContent = `${level}`
      this.level.dataset.word = WORDS.level
      name(this.level, `레벨 ${level}`)
    }
    if (this.told.level) {
      const [now, all] = [h.hp, h.max].map((v) => Math.ceil(v * this.told.life - 1e-6)) as [number, number]
      if (this.fresh(this.hp, `${now} ${all}`)) this.hp.textContent = `${now} / ${all}`
    }
    const share = Math.max(0, h.hp / h.max)
    if (this.fresh(this.bar, Math.ceil(share * 20))) name(this.bar, `체력 ${Math.ceil(share * 20) * 5}%`)
    this.scale(this.fill, share)
    this.scale(this.lag, share)
    this.life.classList.toggle('low', share < 0.3)
    this.scale(this.xp, run.xp / run.need)
  }
  /** 화면의 가운데(미터)와 보이는 넓이의 반으로 표지의 자리를 잡는다 */
  draw(run: Run, at: (x: number, y: number) => { x: number; z: number }, cx: number, cz: number, half: { x: number; z: number }) {
    if (run.hero.moving) this.hint.classList.add('off')
    this.tally(run)
    if (run.prelude) return
    this.duel(run)
    const goal = this.guide.goal(run)
    const { shut } = this
    this.lead(run, shut ? { ...goal, text: SHUT[shut.aim] } : goal)
    /** 화면의 반을 1로 잰 자리와, 보이는 데에서 벗어난 만큼(far). out 은 벗어난 만큼을 미터로 잰 것이다. 보이면 둘 다 0보다 작다 */
    const see = ({ x, y }: { x: number; y: number }) => {
      const p = at(x, y)
      const [u, v] = [(p.x - cx) / half.x, (p.z - cz) / half.z]
      const [side, up] = [Math.abs(u) - 0.92, Math.abs(v) - 0.92]
      return { u, v, far: Math.max(side, up), out: Math.max(side * half.x, up * half.z) }
    }
    // 갈 곳이 화면 밖이면 가장자리에 켠다. 부리가 볼 쪽은 걸어갈 길로 따로 정한다(아래). 적을 가리킬 때는, 그 적이나 그보다 가까운 적이 화면에 보이면 끄고 잠깐 쉰다. 현자를 가리킬 때는 쉬지 않는다
    const { aim } = shut ?? goal
    const { far } = see(shut ?? goal)
    // closer 는 산 적을 가리킬 때만 있다. 닫힌 신단을 알리는 동안에도 신단이 아니라 그 적으로 잰다
    const out = goal.closer ? Math.min(...[goal, ...goal.closer].map((f) => see(f).out)) : Infinity
    if (out < 0) this.lull = LULL
    // 끝 바로 밖까지 온 적은 켤 때만 기다린다: 이미 적을 가리키고 있으면 그 적이 화면에 보일 때까지 켜 둔다
    const wait = out < BRINK && this.shown.get(this.mark) !== 'foe' ? LINGER : 0
    const off = !shut && (!goal.arrow || far < 0 || run.down > 0 || (aim === 'foe' && !run.boss && this.lull + wait > 0))
    if (this.fresh(this.mark, off ? '' : aim)) {
      this.mark.className = off ? 'mark' : `mark on ${aim}`
      if (!off) this.what.innerHTML = aim === 'bearer' ? this.thor : MARK[aim]
    }
    if (off) return this.perch.rest()
    const [w, t] = [innerWidth / 2, innerHeight / 2]
    // 메긴교르드를 맨 먼저 고르면 칸의 수는 그대로인데 토르의 칸이 더 높다. 책 메뉴가 있으면 유물은 거기에 앉는다
    if (this.fresh(this.shelf, `${w} ${t} ${this.shelf.childElementCount} ${this.shelf.firstElementChild?.className} ${this.task.className} ${this.lord.className} ${screen.orientation?.angle}`)) {
      this.box = ((this.grow ? this.grow.book : this.book)?.root ?? this.shelf).getBoundingClientRect()
      this.safe = this.free.getBoundingClientRect()
      this.lid = (run.boss ? this.lord : this.task).getBoundingClientRect()
    }
    const { box, safe, lid } = this
    // 닫힌 신단의 표지는 걸어갈 데가 아니라 닫힌 자리를 알린다: 길을 따지지 않는다
    const { u, v } = see(shut ?? this.guide.toward(run, goal))
    const { x, y, turn } = this.perch.put(u * w, v * t, { w, t, box, safe, lid })
    // 가운데에 말이 떠 있는 동안, 그 자리에 드는 위쪽 표지는 숨는다
    const seen = this.keep > 0 && v < 0 && Math.abs(x - w) < SPOKEN ? 0 : shut ? 1 : Math.round(Math.min(1, 0.3 + (0.7 * far) / FADE) * 20) / 20
    if (this.fresh(this.way, seen)) {
      this.mark.style.opacity = `${seen}`
      // 숨은 동안 꺼지는 움직임이 혼자 지나가지 않게 떼어 둔다: 말이 지나가면 처음부터 뜬다
      this.mark.hidden = !seen
    }
    this.mark.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    this.way.style.transform = `rotate(${turn.toFixed(3)}rad)`
  }
}
