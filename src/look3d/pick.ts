import './pick.css'

import type { Audio } from '../audio/audio'
import { CLASSES, FUSED_POWER, THOR_RELIC_IDS, THOR_RELICS, type ThorRelicId } from '../data/classes'
import { MAX_RELIC_LEVEL, REALM_NAME, RELICS, SYNERGIES, type RelicId } from '../data/relics'
import type { PickOption } from '../game/run'
import { esc, fuseHint, pickCard } from '../ui/panels'
import type { EmblemId } from './emblem'
import { crisp, thorUrl } from './relics'
import { DEMO_RELICS, type Night } from './start'

/**
 * 세상이 멈춘 동안 뜨는 창: 유물 고르기, 토르의 유물 고르기, 「여기까지」와 다시 하기. 규칙이 내놓은 것(night.asking · night.over)을 보고 스스로 여닫는다.
 * 사람은 누르거나 숫자 글쇠로 고른다. 봇(?autoplay)도 같은 창이 뜬 뒤 그 칸을 누른다.
 */

/** 창이 열린 직후의 누름은 고른 것으로 치지 않는다: 달리던 손가락을 다시 댄 것일 수 있다 (초) */
const GUARD = 0.4
/** 이보다 덜 움직이고 뗀 손가락은 누른 것이다. 더 움직였으면 창을 민 것이다 (px) */
const TAP = 12
/** 봇이 고르기까지, 끝난 뒤 다시 시작하기까지 (초) */
const BOT = { pick: 0.8, end: 2.5 }

/** 이만큼 넘게 아래에 더 있으면 알린다: 창의 아래 여백만 넘친 것은 세지 않는다 (px) */
const MORE = 20

const TITLE = { elite: '짚탈이 삼킨 유물', ruin: '유적의 보상', shrine: '비밀 신단의 보상', fuse: '신의 힘' }
const END: Record<NonNullable<Night['over']>, [title: string, line: string]> = {
  thor: ['여기까지', '토르의 벼락을 부르며 숲의 끝에 닿았다'],
  mortal: ['여기까지', '토르가 되지 못한 채 숲의 끝에 닿았다. 짚탈이 삼킨 유물에서 메긴교르드를 고르면 토르가 된다'],
  fallen: ['쓰러졌다', '고르기 직전부터 다시 할 수 있다'],
}
/** 데모에서 토르의 겉모습. 규칙의 글은 지금 게임의 그림을 말한다 */
const LOOK = '떠올라 펼쳐진 책과 금빛 오라'
/** 토르가 되면 무엇이 달라지나, 한 줄로. 자세한 것은 바로 이어지는 합치는 창에 있다 */
const BOON = '천둥이 저절로 둘레를 친다'

const svg = (color: string, path: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24"><path d="${path}" fill="${color}" fill-rule="evenodd"/></svg>`)}`
/** 문양이 없는 것들의 작은 그림: 신의 불씨, 샘물 */
const EMBER = svg('#ff9a3a', 'M1 -11 C2 -5 8 -3 8 3 A8 8 0 0 1 -8 3 C-8 -1 -5 -2 -4 -6 C-2 -5 -1 -3 -1 -1 C1 -4 2 -7 1 -11 Z M0 9 A3.4 3.4 0 0 0 3.4 5.4 C3.4 3 1 2.4 .6 0 C-1 2 -3.4 3 -3.4 5.4 A3.4 3.4 0 0 0 0 9 Z')
const SPRING = svg('#6fe08a', 'M0 -11 C3 -6 8 -1 8 4 A8 7.5 0 0 1 -8 4 C-8 -1 -3 -6 0 -11 Z M-4.6 3 C-4.6 6 -3 8 -.6 8.6 L-.2 7 C-1.8 6.4 -3 5 -3 3 Z')

/**
 * 벼락을 부르는 걸음의 그림. 붉은 점이 주인공이고 금빛 줄이 걷는 길이다: 마주 나아가는 선, 한 바퀴 고리, 붙었다 달아나는 선.
 * 점이 길을 따라 되풀이해 움직인다. 움직임을 줄여 달라고 한 기기에서는 서 있다.
 */
const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const along = (path: string, dur: number, points = '0;1', times = '0;1') => (CALM ? '' : `<animateMotion dur="${dur}s" repeatCount="indefinite" path="${path}" keyPoints="${points}" keyTimes="${times}" calcMode="linear"/>`)
const me = (x: number, y: number, move: string) => `<g transform="translate(${CALM ? x : 0} ${CALM ? y : 0})"><circle r="8" fill="#ff4a3a" stroke="#060b16" stroke-width="3">${move}</circle></g>`
const foe = (x: number, y: number, r: number, move = '') => `<g>${move}<circle cx="${x}" cy="${y}" r="${r}" fill="#c9a765" stroke="#060b16" stroke-width="3"/><path d="M${x - r * 0.8} ${y - r * 0.6}q-${r * 0.5} -${r * 0.7} 0 -${r}M${x + r * 0.8} ${y - r * 0.6}q${r * 0.5} -${r * 0.7} 0 -${r}" fill="none" stroke="#c9a765" stroke-width="3" stroke-linecap="round"/></g>`
const zap = (x: number, y: number) => `<path d="M${x + 5} ${y - 34}l-11 18h8l-6 16l15 -21h-8l8 -13z" fill="#fff3b8" stroke="#060b16" stroke-width="2" stroke-linejoin="round"/>`
const way = (d: string, more = '') => `<path d="${d}" fill="none" stroke="#ffd84a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
const WALKS: Record<ThorRelicId, string> = {
  gloves: `${way('M22 52H104M94 43l11 9l-11 9')}<path d="M122 26q20 26 0 52" fill="none" stroke="#fff3b8" stroke-width="5" stroke-linecap="round"/><path d="M150 52q9 -8 17 0q-8 8 -17 0zM174 52h14" fill="#3fe0cf" stroke="#3fe0cf" stroke-width="3" stroke-linecap="round"/>${foe(212, 54, 12)}${zap(212, 40)}${me(22, 52, along('M22 52H104', 1.6, '0;1;1', '0;0.7;1'))}`,
  chariot: `${foe(104, 48, 9)}${foe(130, 56, 9)}${foe(128, 36, 8)}${way('M58 62A62 30 0 1 1 78 74', 'opacity="1"')}${way('M88 65l-11 9l12 7')}${zap(150, 44)}${me(58, 62, along('M78 74A62 30 0 1 0 58 62', 2.2, '1;0;0', '0;0.85;1'))}`,
  hook: `<path d="M52 60H196" stroke="#fff3b8" stroke-width="2"/>${way('M52 40H150', 'stroke-dasharray="3 9"')}${way('M150 60H52M63 51l-11 9l11 9')}${foe(200, 56, 17)}${zap(200, 36)}${me(52, 60, along('M52 40H158V60H52', 2.2, '0;0.46;0.54;1;1', '0;0.35;0.45;0.85;1'))}`,
}

/** 유물의 문양. 고르기 창에는 문양이 있는 데모의 유물만 나온다 (start.ts 의 sift) */
const sign = (id: RelicId, side: number) => crisp(id as EmblemId, side)
/** 합쳐져 토르가 되는 두 유물 */
const THOR_PAIR: readonly RelicId[] = [CLASSES.thor.a, CLASSES.thor.b]
const clock = (s: number) => (s < 60 ? `${Math.floor(s)}초` : `${Math.floor(s / 60)}분 ${Math.floor(s % 60)}초`)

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
      if (night.asking) this.ask(night.asking)
      else if (night.over) this.end(night.over)
      else {
        this.root.remove()
        return document.body.classList.remove('picking', 'alone')
      }
      if (!this.root.isConnected) document.body.append(this.root)
      document.body.classList.add('picking')
      this.root.scrollTop = 0
      const at = this.again ? this.root.querySelector<HTMLElement>('.again') : this.keyed ? this.buttons[0] : null
      this.again = false
      ;(at ?? this.root).focus({ preventScroll: true })
    }
    if (!want) return
    this.t += dt
    // 넘치면 아래 끝을 흐리게 한다: 밀기 막대를 숨겨서 더 있는 줄 모른다
    this.root.classList.toggle('more', this.root.scrollHeight - this.root.clientHeight - this.root.scrollTop > MORE)
    if (!this.bot || this.t < (night.asking ? BOT.pick : BOT.end)) return
    this.buttons[night.asking ? night.asking.indexOf(night.botPick()) : 0]!.click()
  }

  /** 창의 뼈대: 제목, 한 줄, 그 아래 놓을 것 */
  private frame(cls: string, title: string, line: string) {
    this.root.className = cls
    // 토르의 유물은 지닌 것과 견줄 것이 없다
    document.body.classList.toggle('alone', cls === 'thors')
    this.root.setAttribute('aria-label', title)
    this.root.innerHTML = `<div class="wrap"><h2>${esc(title)}</h2><p>${esc(line)}</p></div>`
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
    const from = night.run.pickFrom as keyof typeof TITLE
    const thor = list[0]!.id === 'thor'
    const wrap = thor
      ? this.frame('thors', '토르의 유물', '벼락을 부르는 법을 하나 고른다')
      : this.frame(from === 'fuse' ? 'fuse' : 'gain', TITLE[from] ?? TITLE.elite, from === 'fuse' ? '묠니르와 메긴교르드가 하나로 합쳐진다' : '하나를 골라 힘을 더하자')
    const cards = document.createElement('div')
    cards.className = 'cards'
    cards.style.setProperty('--n', `${list.length}`)
    list.forEach((o, i) => {
      const b = this.card(o, i)
      this.press(b, () => {
        audio.play('relic')
        night.pick(o)
      })
      cards.append(b)
    })
    wrap.append(cards)
    if (thor || from === 'fuse' || !night.rerollable) return
    const again = document.createElement('button')
    again.className = 'ghost again'
    again.textContent = `다시 뽑기 (${night.run.rerolls}번 남음)`
    this.press(again, () => {
      if (!night.reroll()) return false
      this.again = this.keyed
      audio.play('relic')
    })
    wrap.append(again)
  }

  private card(o: PickOption, i: number): HTMLButtonElement {
    const { run } = this.night
    // 붙이기 전에는 그림을 받아 오지 않는 틀에서 만들어, 지금 게임의 그림을 문양으로 바꾼 뒤에 꺼낸다
    const mold = document.createElement('template')
    mold.innerHTML = (o.thor ? this.power(o.thor, i) : o.id in RELICS ? this.relic(o.id as RelicId, o, i) : o.id === 'heal' ? this.heal(i) : pickCard(run, run.meta, o, i, `--i:${i}`)).trim()
    const b = mold.content.firstElementChild as HTMLButtonElement
    const put = (where: string, ...urls: string[]) => b.querySelectorAll<HTMLImageElement>(where).forEach((img, k) => (img.src = urls[k] ?? ''))
    if (o.id === 'fuse' && o.cls === 'thor') {
      // 칸이 하나뿐이면 읽는 글로 보인다: 누르는 것임을 띠로 알린다
      b.insertAdjacentHTML('afterbegin', '<div class="merge">누르면 <b>토르</b>가 된다</div>')
      put('.recipe > img', crisp('mjolnir', 48), crisp('megingjord', 48))
      put('.recipe .icwrap img', thorUrl(96))
      put('.emb img', EMBER)
      const gain = b.querySelector('.awk.gain')!
      gain.textContent = gain.textContent!.replace(CLASSES.thor.look, LOOK)
      b.querySelector('.awk.cost')!.textContent = `대가: 두 유물 효과가 ${FUSED_POWER}단계로 줄어든다. 적을 ${run.thor!.kills}마리 쓰러뜨리면 토르의 남은 유물이 찾아온다`
    } else if (o.id === 'temper') {
      put('.icwrap img', sign(o.relic!, 88))
      // 데모의 신은 토르뿐이다: 다른 신이 되는 합성을 망치와 허리띠의 그림으로 알리지 않는다
      if (!THOR_PAIR.includes(o.relic!)) b.querySelectorAll('.fhint').forEach((e) => e.remove())
    }
    put('.pair img', crisp('mjolnir', 32), crisp('megingjord', 32))
    return b
  }

  /** 유물 칸. 메긴교르드는 고르면 바로 토르가 되므로 그 말을 가장 크게 적는다 */
  private relic(id: RelicId, o: PickOption, i: number) {
    const { run } = this.night
    const r = RELICS[id]
    const had = run.relics[id] ?? 0
    const thor = id === 'megingjord' && !run.hasClass('thor')
    // 메긴교르드는 고르는 그 자리에서 합쳐진다: 단계를 말하면 처음 보는 사람은 무엇의 단계인지 모른다
    const tag = had ? (o.res ? `<span class="up">짝이 있어 +${o.up}단계</span>` : `<span class="dim">${o.level}단계</span>`) : `<span class="new">새 유물</span>${o.res && !thor ? `<span class="up">짝이 있어 ${o.level}단계로</span>` : ''}`
    const pips = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < had ? 'on' : k < o.level ? 'new' : ''}"></i>`).join('')
    return `<button class="pcard ${thor ? 'thor' : r.realm}" style="--i:${i}">
      ${thor ? '<div class="merge">고르면 합쳐져 <b>토르</b></div>' : ''}
      <div class="icwrap"><img src="${sign(id, 88)}" alt=""></div>
      <div class="head"><span class="realm ${r.realm}">${REALM_NAME[r.realm]}</span>${tag}</div>
      <span class="nm">${esc(r.name)}</span>
      <span class="pips">${pips}</span>
      <span class="d">${esc(r.desc(o.level))}</span>
      ${o.synergy ? `<div class="syn"><b>짝 효과 완성: ${esc(o.synergy.name)}</b> <span>${esc(o.synergy.desc)}</span></div>` : thor ? '' : this.mate(id)}
      ${thor ? `${fuseHint(run, run.meta, id)}<span class="boon">${BOON}</span>` : ''}
      <span class="key">${i + 1}</span></button>`
  }
  /** 짝이 되는 유물. 짝도 데모에 나오는 것일 때만 알린다 */
  private mate(id: RelicId) {
    const s = SYNERGIES.find((x) => (x.a === id || x.b === id) && !this.night.run.syn[x.key] && DEMO_RELICS.includes(x.a) && DEMO_RELICS.includes(x.b))
    if (!s) return ''
    return `<div class="mate">짝 효과 <b>${esc(s.name)}</b> · ${esc(RELICS[s.a === id ? s.b : s.a].name)}</div>`
  }
  /** 토르의 유물 칸: 문양, 벼락을 부르는 걸음의 그림과 그 말 */
  private power(id: ThorRelicId, i: number) {
    const r = THOR_RELICS[id]
    return `<button class="pcard power" style="--i:${i}">
      <div class="icwrap"><img src="${crisp(id, 88)}" alt=""></div>
      <span class="nm">${esc(r.name)}</span>
      <svg class="walk" viewBox="0 0 240 88" aria-hidden="true">${WALKS[id]}</svg>
      <span class="how">${esc(r.walk)}</span>
      <span class="d">${esc(r.desc)}</span>
      ${this.night.tried.has(id) ? '<span class="been">해 봤다</span>' : ''}
      <span class="key">${i + 1}</span></button>`
  }
  private heal(i: number) {
    return `<button class="pcard" style="--i:${i}"><div class="icwrap"><img src="${SPRING}" alt=""></div><span class="nm" style="color:#6fe08a">샘물</span><span class="d">체력 40% 회복</span><span class="key">${i + 1}</span></button>`
  }

  private end(how: NonNullable<Night['over']>) {
    const { night, audio } = this
    const { run } = night
    const relic = run.thor!.relic
    const [title, line] = END[how]
    const wrap = this.frame('end', title, how === 'thor' && !night.calls ? '토르가 되어 숲의 끝에 닿았다' : line)
    const rows: [string, string][] = [['걸린 시간', clock(run.lifeT)], ['쓰러뜨린 적', `${run.lifeKills}마리`]]
    if (relic) rows.push([`${THOR_RELICS[relic].name}`, `벼락 ${night.calls}번`])
    const dl = document.createElement('dl')
    dl.innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')
    wrap.append(dl)
    const add = (text: string) => (wrap.appendChild(document.createElement('p')).textContent = text)
    // 한 번도 못 불렀으면 부르는 법을 다시 알린다: 고를 때 읽고 지나쳤을 수 있다
    if (relic && !night.calls) add(THOR_RELICS[relic].desc)
    const left = THOR_RELIC_IDS.filter((id) => !night.tried.has(id)).map((id) => THOR_RELICS[id].name)
    if (night.tried.size && left.length) add(`아직 안 해 본 유물: ${left.join(', ')}`)
    const go = (cls: string, text: string, redo: boolean) => {
      const b = document.createElement('button')
      b.className = cls
      b.textContent = text
      this.press(b, () => {
        audio.play('ui')
        night.restart(redo)
      })
      wrap.append(b)
    }
    if (how === 'mortal') go('btn', '처음부터 다시', false)
    else {
      go('btn', '고르기 직전부터 다시', true)
      go('ghost', '처음부터', false)
    }
    audio.play(how === 'thor' ? 'win' : 'unlock')
  }
}
