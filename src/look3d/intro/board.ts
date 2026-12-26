import './board.css'

import { DRAG, ICON, MOUSE, WAY } from '../icons'
import { WORDS } from '../words'
import type { View } from './screen'

/**
 * 인트로 동안 숲 위에 얹는 것: 검은 화면, 느낌표, 곰의 이름과 체력, 떨어진 책의 이름표, 발밑의 조작 그림, 넘기기. 무엇을 얼마나 보일지는 무대(stage.ts)가 정하고 여기서는 놓기만 한다.
 * 내 체력은 hud.ts 가 그린다. 스토리보드의 그림(screen.ts)과 같은 꼴이다
 */

/** 인트로를 본 적이 있다는 표시. 지금 게임의 저장과 섞이지 않는 이름이다 */
const KEY = 'mythic-night-intro'
/** 누르면 넘기기 그림이 이만큼 남는다 (초) */
const STAY = 3
/** 조작 그림과 조이스틱의 가운데가 이만큼(픽셀) 안에 들면 그림이 머리 위로 비킨다 */
const CLOSE = 110
/** 발밑에서 머리 위까지 (픽셀, 비킬 때) */
const HOP = 190

function seenBefore() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
function remember() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* 남기지 못하는 곳에서는 늘 처음처럼 한다 */
  }
}

const div = (parent: Element, cls: string, body = '') => {
  const e = document.createElement('div')
  e.className = cls
  e.innerHTML = body
  parent.append(e)
  return e
}
/** 느낌표 (screen.ts 의 것과 같은 꼴) */
const BANG = '<svg viewBox="-20 -84 40 92" aria-hidden="true"><path d="M-10-66Q0-74 10-66L5.5-24Q0-19-5.5-24zM8-6A8 8 0 1 1-8-6A8 8 0 1 1 8-6z" fill="#fff" stroke="#04070e" stroke-width="12" stroke-linejoin="round" paint-order="stroke"/></svg>'

export class Board {
  private readonly root = document.createElement('div')
  private readonly black: HTMLElement
  private readonly boss: HTMLElement
  private readonly fill: HTMLElement
  private readonly lag: HTMLElement
  private readonly bang: HTMLElement
  /** 떨어진 책의 이름표와, 책이 화면 밖일 때 가리키는 것과 그 부리 */
  private readonly label: HTMLElement
  private readonly point: HTMLElement
  private readonly way: HTMLElement
  private readonly keys: HTMLElement
  private readonly next: HTMLButtonElement
  private readonly seen = seenBefore()
  /** 넘기기 그림이 남아 있을 시간 (초) */
  private stay = 0
  private on = false
  private done = false
  /** 마지막으로 쓴 값: 바뀔 때만 쓴다 */
  private readonly wrote = new Map<string, string>()

  /** skip 은 넘기기를 눌렀을 때 할 일 */
  constructor(private readonly skip: () => void) {
    const { root } = this
    root.id = 'intro'
    this.black = div(root, 'black')
    this.boss = div(root, 'boss', `<b>${WORDS.bear}</b><div class="bar"><i class="lag"></i><i></i></div>`)
    this.lag = this.boss.querySelector('.lag')!
    this.fill = this.boss.querySelector('i:not(.lag)')!
    this.bang = div(root, 'bang', BANG)
    this.label = div(root, 'label', `<b>${WORDS.book}</b>`)
    this.point = div(root, 'point', `<div class="way">${WAY}</div><div class="what">${ICON.book}</div>`)
    this.point.setAttribute('role', 'img')
    this.point.setAttribute('aria-label', '떨어진 책이 있는 쪽')
    this.way = this.point.querySelector('.way')!
    this.keys = div(root, 'teach')
    this.teach()
    this.next = document.createElement('button')
    this.next.type = 'button'
    this.next.className = 'next'
    this.next.innerHTML = ICON.next
    this.next.setAttribute('aria-label', '넘기기')
    this.next.addEventListener('click', this.pass)
    root.append(this.next)
    document.body.append(root)
  }

  /** 검은 화면 동안, 나중에 뜰 것을 눈에 띄지 않게 미리 그려 둔다 (board.css). 그동안은 눌리지도 읽히지도 않는다 */
  rehearse() {
    // 숲을 열지 못해 벌써 치웠으면(night.ts broken) 도로 끼우지 않는다: 다시 여는 단추를 덮는다
    if (!this.root.isConnected) return
    // 막대와 책을 덮는다. 소리 단추는 검은 화면 위에 남는다
    document.querySelector('#sound')!.before(this.root)
    this.dry(true)
  }
  private dry(on: boolean) {
    for (const e of [this.root, document.querySelector<HTMLElement>('#hud')]) if (e) e.inert = on
    document.body.classList.toggle('dry', on)
  }

  /** 대본이 돌기 시작한다. 넘기기는 여기서부터 듣는다: 얼굴을 고른 누름이 인트로를 넘기지 않는다 */
  begin() {
    this.on = true
    this.dry(false)
    addEventListener('pointerdown', this.call)
    addEventListener('keydown', this.type)
  }

  /** 휴대폰은 끄는 손가락, 컴퓨터는 글쇠 넷, 글쇠가 아직 오지 않는 컴퓨터(다른 페이지에 끼워진 때)는 끄는 마우스 */
  private teach() {
    const touch = matchMedia('(pointer: coarse)').matches
    const show = () => {
      const keys = !touch && document.hasFocus()
      this.keys.innerHTML = touch ? DRAG : keys ? '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>' : MOUSE
      this.keys.classList.toggle('keys', keys)
      this.keys.setAttribute('role', 'img')
      this.keys.setAttribute('aria-label', keys ? 'WASD나 방향키로 움직인다. 화면을 끌어도 된다. 공격은 알아서 나간다' : '화면을 끌어서 움직인다. 공격은 알아서 나간다')
    }
    show()
    if (!touch) for (const type of ['focus', 'blur']) addEventListener(type, show)
  }

  private readonly pass = () => {
    if (!this.on || this.done) return
    this.skip()
    this.over()
  }
  private readonly call = () => void (this.stay = STAY)
  private readonly type = (e: KeyboardEvent) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (this.ready && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) {
      e.preventDefault()
      return this.pass()
    }
    this.call()
  }
  private get ready() {
    return this.on && !this.done && (this.seen || this.stay > 0)
  }
  /** 더는 넘길 것이 없다: 조작이 넘어왔다 */
  over() {
    if (this.done) return
    this.done = true
    remember()
    removeEventListener('pointerdown', this.call)
    removeEventListener('keydown', this.type)
  }

  private write(e: HTMLElement, key: 'opacity' | 'transform', value: string) {
    const name = `${e.className} ${key}`
    if (this.wrote.get(name) === value) return
    this.wrote.set(name, value)
    e.style[key] = value
    if (key === 'opacity') e.style.visibility = value === '0' ? 'hidden' : 'visible'
  }
  private fade(e: HTMLElement, k: number) {
    this.write(e, 'opacity', `${Math.round(Math.max(0, Math.min(1, k)) * 100) / 100}`)
  }

  /** 이번 장의 것을 놓는다. pad 는 누르고 있는 자리 (픽셀) */
  put(view: View, dt: number, pad: { x: number; y: number } | null) {
    this.stay = Math.max(0, this.stay - dt)
    this.fade(this.black, view.black)
    this.fade(this.next, this.ready ? 1 : 0)
    this.fade(this.boss, view.boss)
    const wide = (e: HTMLElement, k: number) => this.write(e, 'transform', `scaleX(${Math.round(Math.max(0, Math.min(1, k)) * 500) / 500})`)
    wide(this.fill, view.life)
    wide(this.lag, view.lag)
    const { bang, keys, label, point } = view
    this.fade(this.bang, bang ? 1 - Math.max(0, bang.t - 1.05) / 0.2 : 0)
    if (bang) {
      // 톡 튀어 오르며 커졌다가 제 크기로 돌아온다
      const grow = bang.t < 0.1 ? 0.4 + 9 * bang.t : 1.3 - 0.3 * Math.min(1, (bang.t - 0.1) / 0.12)
      this.write(this.bang, 'transform', `translate(${bang.x.toFixed(1)}px, ${bang.y.toFixed(1)}px) rotate(6deg) scale(${grow.toFixed(3)})`)
    }
    this.fade(this.label, label?.k ?? 0)
    if (label) this.write(this.label, 'transform', `translate(${label.x.toFixed(1)}px, ${(label.y - (1 - label.k) * 8).toFixed(1)}px)`)
    this.fade(this.point, point?.k ?? 0)
    if (point) {
      this.write(this.point, 'transform', `translate(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px)`)
      this.write(this.way, 'transform', `rotate(${point.turn.toFixed(3)}rad)`)
    }
    this.fade(this.keys, keys?.k ?? 0)
    if (keys) {
      const under = pad && Math.hypot(pad.x - keys.x, pad.y - keys.y - 40) < CLOSE
      this.write(this.keys, 'transform', `translate(${keys.x.toFixed(1)}px, ${(keys.y - (under ? HOP : 0)).toFixed(1)}px)`)
    }
  }
}
