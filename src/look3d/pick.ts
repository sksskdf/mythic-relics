import './pick.css'

import type { Audio } from '../audio/audio'
import { CLASSES } from '../data/classes'
import { MAX_RELIC_LEVEL, REALM_NAME, RELICS, SYNERGIES, type RelicId } from '../data/relics'
import type { PickOption } from '../game/run'
import { esc, fuseHint, pickCard } from '../ui/panels'
import type { EmblemId } from './emblem'
import { crisp, thorUrl } from './relics'
import { DEMO_RELICS, type Night } from './start'

/**
 * 세상이 멈춘 동안 뜨는 창: 유물 고르기와 「여기까지」. 규칙이 내놓은 것(night.asking · night.over)을 보고 스스로 여닫는다.
 * 사람은 누르거나 숫자 글쇠로 고른다. 봇(?autoplay)도 같은 창이 뜬 뒤 그 칸을 누른다.
 */

/** 창이 열린 직후의 누름은 고른 것으로 치지 않는다: 달리던 손가락을 다시 댄 것일 수 있다 (초) */
const GUARD = 0.4
/** 봇이 고르기까지, 끝난 뒤 다시 시작하기까지 (초) */
const BOT = { pick: 0.8, end: 2.5 }

const TITLE = { elite: '짚탈이 삼킨 유물', ruin: '유적의 보상', shrine: '비밀 신단의 보상', fuse: '신의 힘' }
/** 데모에서 토르의 겉모습. 규칙의 글은 지금 게임의 그림을 말한다 */
const LOOK = '떠올라 펼쳐진 책과 금빛 오라'
/** 토르가 되면 무엇이 달라지나, 한 줄로. 자세한 것은 바로 이어지는 합치는 창에 있다 */
const BOON = '천둥이 저절로 둘레를 친다'

const svg = (color: string, path: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24"><path d="${path}" fill="${color}" fill-rule="evenodd"/></svg>`)}`
/** 문양이 없는 것들의 작은 그림: 신의 불씨, 샘물, 나중에 */
const EMBER = svg('#ff9a3a', 'M1 -11 C2 -5 8 -3 8 3 A8 8 0 0 1 -8 3 C-8 -1 -5 -2 -4 -6 C-2 -5 -1 -3 -1 -1 C1 -4 2 -7 1 -11 Z M0 9 A3.4 3.4 0 0 0 3.4 5.4 C3.4 3 1 2.4 .6 0 C-1 2 -3.4 3 -3.4 5.4 A3.4 3.4 0 0 0 0 9 Z')
const SPRING = svg('#6fe08a', 'M0 -11 C3 -6 8 -1 8 4 A8 7.5 0 0 1 -8 4 C-8 -1 -3 -6 0 -11 Z M-4.6 3 C-4.6 6 -3 8 -.6 8.6 L-.2 7 C-1.8 6.4 -3 5 -3 3 Z')
const LATER = svg('#c3d0e2', 'M-8 -2 H-4 V2 H-8 Z M-2 -2 H2 V2 H-2 Z M4 -2 H8 V2 H4 Z')

/** 유물의 문양. 고르기 창에는 문양이 있는 데모의 유물만 나온다 (start.ts 의 sift) */
const sign = (id: RelicId, side: number) => crisp(id as EmblemId, side)
const clock = (s: number) => (s < 60 ? `${Math.floor(s)}초` : `${Math.floor(s / 60)}분 ${Math.floor(s % 60)}초`)

export class Pick {
  /** 지금 띄운 것. 규칙이 내놓은 것과 달라지면 새로 그린다 */
  private shown: PickOption[] | Night['over'] = null
  private readonly root = document.createElement('div')
  private readonly buttons: HTMLButtonElement[] = []
  /** 창이 열린 지 흐른 시간 (초) */
  private t = 0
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
      if (!this.shown || e.repeat) return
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
      this.root.replaceChildren()
      this.buttons.length = 0
      if (night.asking) this.ask(night.asking)
      else if (night.over) this.end(night.over)
      else {
        this.root.remove()
        return document.body.classList.remove('picking')
      }
      if (!this.root.isConnected) document.body.append(this.root)
      document.body.classList.add('picking')
      this.root.scrollTop = 0
      ;(this.keyed ? this.buttons[0]! : this.root).focus({ preventScroll: true })
    }
    if (!want) return
    this.t += dt
    if (!this.bot || this.t < (night.asking ? BOT.pick : BOT.end)) return
    this.buttons[night.asking ? night.asking.indexOf(night.botPick()) : 0]!.click()
  }

  /** 창의 뼈대: 제목, 한 줄, 그 아래 놓을 것 */
  private frame(cls: string, title: string, line: string) {
    this.root.className = cls
    this.root.setAttribute('aria-label', title)
    this.root.innerHTML = `<div class="wrap"><h2>${esc(title)}</h2><p>${esc(line)}</p></div>`
    return this.root.firstElementChild!
  }
  private press(b: HTMLButtonElement, act: () => void) {
    this.buttons.push(b)
    b.addEventListener('click', () => {
      if (this.t >= GUARD) act()
    })
  }

  private ask(list: PickOption[]) {
    const { night, audio } = this
    const from = night.run.pickFrom as keyof typeof TITLE
    const wrap = this.frame(from === 'fuse' ? 'fuse' : '', TITLE[from] ?? TITLE.elite, from === 'fuse' ? '묠니르와 메긴교르드가 하나로 합쳐진다' : '하나를 골라 힘을 더하자')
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
    if (from === 'fuse' || night.run.rerolls <= 0) return
    const again = document.createElement('button')
    again.className = 'ghost'
    again.textContent = `다시 뽑기 (${night.run.rerolls}번 남음)`
    this.press(again, () => night.reroll() && audio.play('relic'))
    wrap.append(again)
  }

  private card(o: PickOption, i: number): HTMLButtonElement {
    const { run } = this.night
    // 붙이기 전에는 그림을 받아 오지 않는 틀에서 만들어, 지금 게임의 그림을 문양으로 바꾼 뒤에 꺼낸다
    const mold = document.createElement('template')
    mold.innerHTML = (o.id in RELICS ? this.relic(o.id as RelicId, o, i) : o.id === 'heal' ? this.heal(i) : pickCard(run, run.meta, o, i, `--i:${i}`)).trim()
    const b = mold.content.firstElementChild as HTMLButtonElement
    const put = (where: string, ...urls: string[]) => b.querySelectorAll<HTMLImageElement>(where).forEach((img, k) => (img.src = urls[k] ?? ''))
    if (o.id === 'fuse' && o.cls === 'thor') {
      put('.recipe > img', crisp('mjolnir', 48), crisp('megingjord', 48))
      put('.recipe .icwrap img', thorUrl(96))
      put('.emb img', EMBER)
      const gain = b.querySelector('.awk.gain')!
      gain.textContent = gain.textContent!.replace(CLASSES.thor.look, LOOK)
    } else if (o.id === 'later') put('.icwrap img', LATER)
    else if (o.id === 'temper') put('.icwrap img', sign(o.relic!, 88))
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
  private heal(i: number) {
    return `<button class="pcard" style="--i:${i}"><div class="icwrap"><img src="${SPRING}" alt=""></div><span class="nm" style="color:#6fe08a">샘물</span><span class="d">체력 40% 회복</span><span class="key">${i + 1}</span></button>`
  }

  private end(how: NonNullable<Night['over']>) {
    const { night, audio } = this
    const { run } = night
    const wrap = this.frame('end', '여기까지', how === 'thor' ? '토르가 되어 숲의 끝에 닿았다' : '토르가 되지 못한 채 숲의 끝에 닿았다. 짚탈이 삼킨 유물에서 메긴교르드를 고르면 토르가 된다')
    const dl = document.createElement('dl')
    dl.innerHTML = `<div><dt>걸린 시간</dt><dd>${clock(run.lifeT)}</dd></div><div><dt>쓰러뜨린 적</dt><dd>${run.lifeKills}</dd></div>`
    const again = document.createElement('button')
    again.className = 'btn'
    again.textContent = '처음부터 다시'
    this.press(again, () => {
      audio.play('ui')
      night.restart()
    })
    wrap.append(dl, again)
    audio.play(how === 'thor' ? 'win' : 'unlock')
  }
}
