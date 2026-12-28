import './pick.css'

import type { Audio } from '../audio/audio'
import { CLASSES, THOR_RELIC_IDS, THOR_RELICS, type ThorRelicId } from '../data/classes'
import { MAX_RELIC_LEVEL, RELICS, type RelicId } from '../data/relics'
import type { PickOption } from '../game/run'
import type { EmblemId } from './emblem'
import { ICON, walk } from './icons'
import { viewOf } from './land'
import { GODS, LastPages } from './last-pages'
import { crisp, thorUrl } from './relics'
import type { Night } from './start'
import { EFFECT, WORDS } from './words'

/**
 * 세상이 멈춘 동안 뜨는 창: 유물 고르기, 토르의 유물 고르기, 끝과 다시 하기. 규칙이 내놓은 것(night.asking · night.over)을 보고 스스로 여닫는다.
 * 사람은 누르거나 숫자 글쇠로 고른다. 봇(?autoplay)도 같은 창이 뜬 뒤 그 칸을 누른다.
 * 창에는 그림과 이름, 숫자, 몇 마디(words.ts)뿐이다. 온전한 설명은 화면을 읽어 주는 기기에만 들려준다 (aria-label).
 */

/** 창이 열린 직후의 누름은 고른 것으로 치지 않는다: 달리던 손가락을 다시 댄 것일 수 있다 (초) */
const GUARD = 0.4
/** 이보다 덜 움직이고 뗀 손가락은 누른 것이다. 더 움직였으면 창을 민 것이다 (px) */
const TAP = 12
/** 봇이 고르기까지, 끝난 뒤 다시 시작하기까지 (초) */
const BOT = { pick: 0.8, end: 2.5 }

/** 이만큼 넘게 아래에 더 있으면 알린다: 창의 아래 여백만 넘친 것은 세지 않는다 (px) */
const MORE = 20

const FROM = { elite: '짚탈이 삼킨 유물', ruin: '유적의 보상', shrine: '비밀 신단의 보상' }
const END: Record<NonNullable<Night['over']>, string> = {
  thor: '토르가 되어 사슴뿔 현자를 이겼다',
  mortal: '토르가 되지 못한 채 숲의 끝에 닿았다. 짚탈이 삼킨 유물에서 메긴교르드를 고르면 토르가 된다',
  fallen: `쓰러졌다. ${WORDS.redo}를 누르면 토르의 유물을 고르는 창이 바로 뜬다`,
  beaten: `쓰러졌다. ${WORDS.fight}를 누르면 고른 유물 그대로 사슴뿔 현자의 터 앞에서 일어난다`,
}
/** 자라는 판의 끝. 책이 어느 신도 안 되었어도 이긴다 */
const GROWN: Partial<typeof END> = {
  thor: '사슴뿔 현자를 이겼다',
  beaten: `쓰러졌다. ${WORDS.fight}를 누르면 모은 책 그대로 사슴뿔 현자의 터 앞에서 일어난다`,
}

/** 문양이 없는 샘물의 그림 */
const SPRING = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24"><path d="M0 -11 C3 -6 8 -1 8 4 A8 7.5 0 0 1 -8 4 C-8 -1 -3 -6 0 -11 Z M-4.6 3 C-4.6 6 -3 8 -.6 8.6 L-.2 7 C-1.8 6.4 -3 5 -3 3 Z" fill="#6fe08a" fill-rule="evenodd"/></svg>')}`

/** 유물의 문양. 고르기 창에는 문양이 있는 데모의 유물만 나온다 (start.ts 의 sift) */
const sign = (id: RelicId | ThorRelicId, side: number) => `<img src="${crisp(id as EmblemId, side)}" alt="">`
/** 묠니르 + 메긴교르드 → 토르 */
const recipe = () => `<span class="recipe">${sign(CLASSES.thor.a, 56)}${ICON.plus}${sign(CLASSES.thor.b, 56)}${ICON.to}<img src="${thorUrl(72)}" alt=""></span>`
const clock = (s: number) => `${Math.floor(s / 60)}:${`${Math.floor(s % 60)}`.padStart(2, '0')}`

export class Pick {
  /** 지금 띄운 것. 규칙이 내놓은 것과 달라지면 새로 그린다 */
  private shown: PickOption[] | Night['over'] = null
  private readonly root = document.createElement('div')
  private readonly buttons: HTMLButtonElement[] = []
  /** 창이 열린 지 흐른 시간 (초) */
  private t = 0
  /** 이 창에서 이미 눌렀나. 화면이 멎은 사이의 두 번째 누름은 버린다: 창은 다음 장에서야 치워진다 */
  private done = false
  /** 방금 「다시 뽑기」를 눌렀나: 새로 그린 창에서도 그 단추를 짚고 있어야, 이어 누른 글쇠가 첫 칸을 고르지 않는다 */
  private again = false
  /** 마지막에 자판을 썼나: 그때만 첫 칸을 미리 짚어 둔다. 손가락으로 노는 사람에게는 이미 골라진 것처럼 보인다 */
  private keyed = false
  /** 자리를 맞춘 화면의 크기 (px) */
  private wide = 0
  private high = 0
  /** 자라는 판의 이긴 끝에 펼쳐지는 세 쪽. 그 창이 떠 있는 동안에만 있다 */
  pages: LastPages | null = null

  constructor(
    private readonly night: Night,
    private readonly audio: Audio,
    private readonly bot: boolean,
  ) {
    this.root.id = 'pick'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.tabIndex = -1
    addEventListener('pointerdown', () => (this.keyed = false))
    addEventListener('keydown', (e) => {
      this.keyed = true
      if (!this.shown) return
      if (e.repeat) {
        // 누르고 있는 Enter 는 되풀이해서 눌린다: 다음에 뜬 창의 첫 칸까지 고른다
        if (e.key === 'Enter') e.preventDefault()
        return
      }
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1]
      if (n) this.buttons[Number(n) - 1]?.click()
      const step = { ArrowRight: 1, ArrowDown: 1, KeyD: 1, KeyS: 1, ArrowLeft: -1, ArrowUp: -1, KeyA: -1, KeyW: -1 }[e.code]
      if (!step) return
      const all = this.buttons.length
      const now = this.buttons.indexOf(document.activeElement as HTMLButtonElement)
      // 아직 아무 칸도 짚지 않았으면 첫 칸부터
      this.buttons[now < 0 ? 0 : (now + step + all) % all]?.focus()
    })
  }

  /** 장마다: 고를 것이나 끝이 생겼으면 띄우고, 없어졌으면 치운다 */
  update(dt: number) {
    const { night } = this
    const want = night.asking ?? night.over
    if (want !== this.shown) {
      this.shown = want
      this.t = 0
      this.done = false
      this.root.replaceChildren()
      this.buttons.length = 0
      this.pages = null
      if (night.asking) this.ask(night.asking)
      else if (night.over) this.end(night.over)
      else {
        this.root.remove()
        return document.body.classList.remove('picking', 'alone', 'ended')
      }
      if (!this.root.isConnected) document.body.append(this.root)
      document.body.classList.add('picking')
      this.root.scrollTop = 0
      const at = this.again ? this.root.querySelector<HTMLElement>('.again') : this.keyed ? this.buttons[0] : null
      this.again = false
      ;(at ?? this.root).focus({ preventScroll: true })
      // 세 쪽은 놓인 너비를 재어 굽는다: 창이 페이지에 붙은 뒤에 연다
      this.spread()
    }
    if (!want) return
    this.t += dt
    const turned = this.wide !== innerWidth || this.high !== innerHeight
    if (turned) this.pages ? this.spread() : this.fit()
    // 새로 구웠으면 첫 쪽부터 다시 넘기지 않고 넘기던 데로 간다
    this.pages?.update(turned ? this.t : dt)
    // 넘치면 아래 끝을 흐리게 한다: 밀기 막대를 숨겨서 더 있는 줄 모른다
    this.root.classList.toggle('more', this.root.scrollHeight - this.root.clientHeight - this.root.scrollTop > MORE)
    if (!this.bot || this.t < (night.asking ? BOT.pick : BOT.end)) return
    this.buttons[night.asking ? night.asking.indexOf(night.botPick()) : 0]!.click()
  }

  /** 세 쪽을 지금 크기로 연다. 그동안 화면의 책은 감춘다: 같은 책이 둘로 보인다 (pick.css) */
  private spread() {
    document.body.classList.toggle('ended', !!this.pages)
    if (!this.pages) return
    // 여는 장에 크기까지 바뀌어 있으면 두 번 굽는다: 먼저 맞춰 둔다
    this.fit()
    this.pages.open(this.night.growth!.now.gods)
  }

  /**
   * 검은 화면 동안 이긴 끝을 한 번 그려 보고, 숲이 서면 치운다 (board.ts rehearse 와 같은 때). 처음 뜰 때는 옛 흐름이면 문양 넷을, 자라는 판이면 책 넷과 금빛을 굽고, 글을 놓을 자리와 칠할 셈을 옮기느라 화면이 0.1초 넘게 두 번 멎는다.
   * 나중에 뜰 모습 그대로여야 한다: 옅게 하거나 옮겨 두면 브라우저가 다른 셈으로 칠한다. 그래서 검은 막 바로 아래에 깐다 (pick.css)
   */
  rehearse(on: boolean) {
    const { root } = this
    root.inert = on
    if (!on) {
      this.pages = null
      root.replaceChildren()
      return root.remove()
    }
    // 숲을 열지 못해 막을 벌써 치웠으면(night.ts broken) 그려 보지 않는다: 덮어 줄 것이 없다
    const cover = document.querySelector('#intro')
    if (!cover) return
    const old = !this.night.growth
    this.end('thor', { relic: old ? 'hook' : null, tried: new Set(old ? ['hook'] : []), lying: false, tally: { t: 0, kills: 0, calls: 1 } })
    this.buttons.length = 0
    this.fit()
    cover.before(root)
    if (!this.pages) return
    // 금빛 쪽도 넘어가는 장도 다 그려 본다: 이때는 아직 어느 신도 되지 않았다
    this.pages.open(GODS)
    while (!this.pages.done) this.pages.update(0.05)
  }

  /** 끝 화면은 가운데에 선 주인공을 비켜 놓인다: 그 화면에서 1미터가 몇 픽셀인지 알린다 (pick.css) */
  private fit() {
    this.wide = innerWidth
    this.high = innerHeight
    this.root.style.setProperty('--m', `${innerWidth / 2 / viewOf(innerWidth, innerHeight).half.x}px`)
  }

  /** 창의 뼈대. 제목은 읽어 주기만 한다 */
  private frame(cls: string, label: string, html = '') {
    this.root.className = cls
    // 토르의 유물은 지닌 것과 견줄 것이 없다
    document.body.classList.toggle('alone', cls === 'thors')
    this.root.setAttribute('aria-label', label)
    this.root.innerHTML = `<div class="wrap">${html}</div>`
    return this.root.firstElementChild!
  }
  private press(b: HTMLButtonElement, act: () => unknown) {
    this.buttons.push(b)
    const fire = () => {
      if (this.done || this.t < GUARD) return
      this.done = act() !== false
      // 누른 티를 바로 낸다: 느린 기기에서는 토르의 빛이 채비될 때까지 창이 남아 있다
      b.classList.toggle('pressed', this.done)
    }
    b.addEventListener('click', fire)
    // 달리던 손가락을 댄 채 다른 손가락으로 누르면 브라우저가 click 을 보내지 않는다. 창을 밀면 pointerup 대신 pointercancel 이 온다
    let from: PointerEvent | null = null
    b.addEventListener('pointerdown', (e) => (from = e.isPrimary ? null : e))
    b.addEventListener('pointerup', (e) => {
      if (from?.pointerId === e.pointerId && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < TAP) fire()
    })
  }

  private ask(list: PickOption[]) {
    const { night, audio } = this
    const { run } = night
    const thor = list[0]!.id === 'thor'
    const wrap = thor
      ? this.frame('thors', '토르의 유물. 벼락을 부르는 법을 하나 고른다')
      : this.frame('gain', `${FROM[run.pickFrom as keyof typeof FROM] ?? FROM.elite}. 하나를 골라 힘을 더하자`)
    wrap.innerHTML = `<div class="cards" style="--n:${list.length}">${list.map((o) => (o.thor ? this.power(o.thor) : o.id === 'heal' ? this.heal() : this.relic(o))).join('')}</div>`
    wrap.querySelectorAll('button').forEach((b, i) => {
      b.style.setProperty('--i', `${i}`)
      this.press(b, () => {
        audio.play('relic')
        night.pick(list[i]!)
      })
    })
    if (thor || !night.rerollable) return
    const again = document.createElement('button')
    again.className = 'ghost again'
    again.innerHTML = `${ICON.again}${run.rerolls}`
    again.setAttribute('aria-label', `다시 뽑기 (${run.rerolls}번 남음)`)
    this.press(again, () => {
      if (!night.reroll()) return false
      this.again = this.keyed
      audio.play('relic')
    })
    wrap.append(again)
  }

  /** 유물 칸. 단련(temper)은 가진 유물을 몇 단계 올리는 것이라 같은 꼴이다. 메긴교르드는 고르는 그 자리에서 토르가 되므로 그것만 말한다 */
  private relic(o: PickOption) {
    const { run } = this.night
    const id = (o.relic ?? o.id) as keyof typeof EFFECT
    const { name, realm, desc } = RELICS[id]
    const had = run.relics[id] ?? 0
    if (id === 'megingjord' && !run.hasClass('thor'))
      return `<button class="pcard thor" aria-label="${name}. 고르면 합쳐져 토르가 된다. 천둥이 저절로 둘레를 친다">
        <div class="merge">${WORDS.thor}</div>
        <div class="icwrap">${sign(id, 96)}</div>
        <span class="nm">${name}</span>
        ${recipe()}</button>`
    const pips = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < had ? 'on' : k < o.level ? 'new' : ''}"></i>`).join('')
    return `<button class="pcard ${realm}" aria-label="${name}, ${had ? `${o.level}단계` : '새 유물'}. ${desc(o.level)}${o.synergy ? `. 짝 효과 완성: ${o.synergy.desc}` : ''}">
      <div class="icwrap">${sign(id, 96)}</div>
      <span class="nm">${name}</span>
      <span class="pips">${pips}</span>
      <span class="d">${EFFECT[id](o.level)}</span></button>`
  }
  /** 토르의 유물 칸: 문양, 벼락을 부르는 걸음의 그림과 한마디. 해 본 것에는 표가 붙는다 */
  private power(id: ThorRelicId) {
    const { name, walk: how, desc } = THOR_RELICS[id]
    const been = this.night.tried.has(id)
    return `<button class="pcard power" aria-label="${name}. ${how}. ${desc}${been ? '. 해 봤다' : ''}">
      <div class="icwrap">${sign(id, 96)}</div>
      <span class="nm">${name}</span>
      ${walk(id)}
      <span class="d">${how}</span>
      ${been ? `<i class="been">${ICON.check}</i>` : ''}</button>`
  }
  private heal() {
    return `<button class="pcard spring" aria-label="${WORDS.spring}. 체력 40% 회복"><div class="icwrap"><img src="${SPRING}" alt=""></div><span class="nm">${WORDS.spring}</span><span class="d">${WORDS.heal}</span></button>`
  }

  /** 끝 화면에 적을 것 */
  private get ended() {
    const { run, tally, tried } = this.night
    return { relic: run.thor!.relic, tried: tried as ReadonlySet<ThorRelicId>, lying: run.down > 0, tally }
  }
  private end(how: NonNullable<Night['over']>, { relic, tried, lying, tally: { t, kills, calls } } = this.ended) {
    const { night, audio } = this
    const facts: [icon: string, label: string, n: string][] = [[ICON.clock, '걸린 시간', clock(t)], [ICON.foe, '쓰러뜨린 적', `${kills}`]]
    if (relic) facts.push([ICON.bolt, '벼락', `${calls}`])
    const left = THOR_RELIC_IDS.filter((id) => !tried.has(id))
    const hint = relic && !calls ? `<div role="img" aria-label="${THOR_RELICS[relic].desc}">${walk(relic)}</div>` : ''
    const rest = how !== 'beaten' && tried.size && left.length ? `<div class="tried" role="img" aria-label="아직 안 해 본 유물: ${left.map((id) => THOR_RELICS[id].name).join(', ')}">${THOR_RELIC_IDS.map((id) => `<span class="${tried.has(id) ? '' : 'yet'}">${sign(id, 48)}${tried.has(id) ? `<i class="been">${ICON.check}</i>` : ''}</span>`).join('')}</div>` : ''
    const paged = how === 'thor' && !!night.growth
    // 주인공의 위에 한 마디(자라는 판을 이기면 책의 세 쪽)와 숫자, 아래에 그 나머지를 둔다. 누운 주인공은 낮고 길어서 비우는 자리가 다르다: 이기고 쓰러졌을 수도 있어 끝이 아니라 몸을 보고 정한다
    const low = this.frame(
      `end${lying ? ' lying' : ''}${hint ? ' busy' : ''}${paged ? ' paged' : ''}`,
      (night.growth && GROWN[how]) || END[how],
      `<div class="head">${paged ? '<div class="leaves"></div>' : how === 'mortal' ? recipe() : how === 'thor' ? `<h2 class="won"><img src="${thorUrl(84)}" alt="">${WORDS.thor}</h2>` : `<h2>${WORDS.fallen}</h2>`}
      <div class="facts">${facts.map(([icon, label, n]) => `<span role="img" aria-label="${label} ${n}">${icon}${n}</span>`).join('')}</div></div>
      <div class="foot">${hint || rest ? `<div class="more">${hint}${rest}</div>` : ''}</div>`,
    ).lastElementChild!
    if (paged) this.pages = new LastPages(this.root.querySelector('.leaves')!)
    const go = (cls: string, text: string, from?: 'relic' | 'lair') => {
      const b = document.createElement('button')
      b.className = cls
      b.textContent = text
      this.press(b, () => {
        audio.play('ui')
        night.restart(from)
      })
      low.append(b)
    }
    // 자라는 판에는 다시 고를 토르의 유물이 없다
    if (how === 'mortal' || (how === 'thor' && night.growth)) go('btn', WORDS.anew)
    else {
      if (how === 'beaten') go('btn', WORDS.fight, 'lair')
      else go('btn', WORDS.redo, 'relic')
      go('ghost', WORDS.anew)
    }
    // 이긴 소리는 현자가 쓰러질 때 났다 (feel.ts)
    if (how !== 'thor') audio.play('unlock')
  }
}
