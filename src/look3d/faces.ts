import './faces.css'

import { bakeApart } from './hero'
import type { Rigged } from './models/doll'

/**
 * 얼굴을 고르는 화면. 데모를 열면 먼저 뜨고, 그 뒤에서 밤숲이 지어진다. 짚은 얼굴의 머리를 미리 빚어 두므로 기다리는 시간이 늘지 않는다.
 * 글을 적지 않는다: 얼굴 여덟과 고른 얼굴, 시작하는 단추의 그림뿐이다. 하는 일은 aria-label 로만 알린다.
 * 고른 얼굴은 이 기기에 남아 다음에 열면 골라져 있다. 판을 다시 시작하는 일은 페이지 안에서 일어나므로 다시 묻지 않는다.
 *
 * 끼우는 법 (night.ts)
 *   const face = chooseFace(params, start)             // params 바로 밑에서. start 는 시작을 누른 그 처리 안에서 부른다
 *   face.shown.then(open).catch(broken)                // open().catch(broken) 대신
 *   const body = bakeHero(load, { head: face.head })   // 고를 때까지 주인공이 서지 않고, 규칙도 돌지 않는다
 *   await breathe()                                    // 화면을 오래 붙드는 두 일(땅과 그림판) 사이에서
 *   face.close()                                       // 밤숲이 다 서서 #note 를 치우는 자리와, 그리지 못한다고 적는 자리(broken)에서
 *
 * 점검: ?face=3 은 묻지 않고 그 얼굴로 연다. ?autoplay 와 ?heavy 는 묻지 않고 첫째로 연다
 */

/** 그림은 scripts/night-faces.mjs 로 찍는다: 큰 그림(1.webp)과 머리만 가까이 본 작은 칸의 그림(1-small.webp) */
const shots = import.meta.glob('./faces/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
/** 얼굴의 차례. 이름은 화면을 읽어 주는 기기만 읽는다 */
const FACES = ['헝클어진 앞머리', '옆으로 넘긴 앞머리', '뒤로 넘긴 물결 머리', '짧게 깎은 머리', '곱슬머리', '뒤로 묶은 머리', '가르마를 탄 긴 머리', '갈기 같은 머리와 수염']
const COLS = 4
/** 지금 게임의 저장과 섞이지 않는 이름 */
const KEY = 'mythic-night-face'
/** 이만큼(초/1000) 머문 얼굴만 미리 빚는다 */
const LINGER = 350
/** 밤숲을 짓기 전에 그림을 이만큼까지 기다린다 (초/1000): 받는 데, 그리고 받은 것을 화면에 내보내는 데 */
const PATIENCE = { load: 1500, draw: 4000 }

const within = (job: Promise<unknown>, most: number) => Promise.race([job, new Promise((done) => setTimeout(done, most))])
/** 그림을 다 받았다 (못 받았어도 넘어간다) */
const came = (e: HTMLImageElement) => (e.complete ? undefined : new Promise((done) => (e.onload = e.onerror = done)))
/** 화면을 n장 그린 뒤 */
const frames = (n: number): Promise<unknown> => new Promise((done) => requestAnimationFrame(() => (n > 1 ? frames(n - 1).then(done) : setTimeout(done))))

/** 밤숲을 짓는 큰 일 사이의 숨: 붙들려 있던 동안 누른 얼굴을 한 장 그리고 간다. 쉬지 않고 지으면 느린 기기에서 첫 누름이 몇 초씩 묻힌다. 고르는 화면이 없거나 가려져 있으면 쉬지 않는다 */
export const breathe = (): Promise<unknown> => (document.hidden || !document.querySelector('#faces') ? Promise.resolve() : within(frames(3), 500))

const known = (n: number) => Number.isInteger(n) && n >= 1 && n <= FACES.length

/** 이 기기에 남은 얼굴의 번호. 없거나, 읽지 못하거나, 엉뚱한 것이 적혀 있으면 첫째 */
export function recallFace(): number {
  try {
    const n = Number(localStorage.getItem(KEY))
    return known(n) ? n : 1
  } catch {
    return 1
  }
}
/** 저장이 막힌 곳에서도 놀 수 있다: 다음에 다시 고를 뿐이다 */
function keepFace(n: number) {
  try {
    localStorage.setItem(KEY, String(n))
  } catch {
    /* 비워 둔다 */
  }
}

/** 댄 데서 이만큼 안에서 뗀 손가락은 누른 것이다 (픽셀). 고르기 창(pick.ts)과 같다 */
const TAP = 12

const STEP: Record<string, number> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1, ArrowUp: -COLS, KeyW: -COLS, ArrowDown: COLS, KeyS: COLS }
/** 글쇠를 누르면 어느 얼굴로 가나. 끝에서 더 가면 반대쪽으로 돌아온다. 고르는 글쇠가 아니면 그대로 */
export function stepFace(now: number, code: string): number {
  const n = Number(/^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1])
  if (known(n)) return n
  const all = FACES.length
  return ((now - 1 + (STEP[code] ?? 0) + all) % all) + 1
}

export interface Choice {
  /** bakeHero 에 넣을 머리 */
  head: string | Promise<Rigged>
  /** 고르는 화면의 그림을 다 받고 세 장을 그린 때. 밤숲을 짓는 일은 화면을 붙들므로 그 뒤에 짓기 시작한다 */
  shown: Promise<unknown>
  /** 고른 때. 머리는 이때부터 마저 빚는다 */
  chosen: Promise<unknown>
  /** 밤숲이 다 섰거나 그리지 못하게 됐으면 부른다: 고르는 화면이 걷힌다 */
  close: () => void
}

export function chooseFace(params: URLSearchParams, start = () => {}): Choice {
  const asked = Number(params.get('face'))
  if (known(asked) || params.has('autoplay') || params.has('heavy')) return { head: `head${known(asked) ? asked : 1}`, shown: Promise.resolve(), chosen: Promise.resolve(), close: () => {} }

  let now = recallFace()
  let chosen = false
  const root = document.createElement('div')
  root.id = 'faces'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', '얼굴 고르기')
  root.tabIndex = -1
  const img = (name: string, later = false) => `<img src="${shots[`./faces/${name}.webp`]}" alt="" draggable="false"${later ? ' fetchpriority="low"' : ''}>`
  root.innerHTML = `
    <div class="big" aria-hidden="true">${FACES.map((_, i) => img(`${i + 1}`, i + 1 !== now)).join('')}</div>
    <div class="side">
      <div class="all" role="radiogroup" aria-label="얼굴">${FACES.map((name, i) => `<button type="button" role="radio" aria-label="${name}">${img(`${i + 1}-small`)}</button>`).join('')}</div>
      <button type="button" class="go" aria-label="이 얼굴로 시작"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6L18.8 12z"/></svg></button>
    </div>`
  const big = [...root.querySelectorAll<HTMLImageElement>('.big img')]
  const small = [...root.querySelectorAll<HTMLButtonElement>('.all button')]

  // 미리 빚기: 한 번에 하나씩, 잠깐이라도 머문 얼굴만. 밤숲을 짓는 워커들과 자리를 다투지 않는다
  const baked = new Map<number, Promise<Rigged>>()
  const bake = (n: number) => {
    const old = baked.get(n)
    if (old) return old
    const fresh = bakeApart(`head${n}`)
    baked.set(n, fresh)
    // 빚다가 넘어졌으면 고를 때 다시 빚는다
    fresh.catch(() => baked.delete(n))
    return fresh
  }
  let baking = false
  let timer = 0
  const ahead = async () => {
    await shown
    const n = now
    if (baking || chosen || baked.has(n)) return
    baking = true
    await bake(n).catch(() => {})
    baking = false
    // 빚는 사이에 옮겨 간 얼굴을 이어서 빚는다. 넘어진 것을 쉬지 않고 되풀이하지는 않는다
    if (now !== n) void ahead()
  }

  const show = (n: number) => {
    if (chosen) return
    const old = big[now - 1]!
    now = n
    big.forEach((e, i) => (e.className = i === n - 1 ? 'on' : e === old ? 'was' : ''))
    small.forEach((e, i) => {
      e.setAttribute('aria-checked', String(i === n - 1))
      e.tabIndex = i === n - 1 ? 0 : -1
    })
    clearTimeout(timer)
    timer = window.setTimeout(ahead, LINGER)
  }

  /** 더는 고르지 않는다 */
  const done = () => {
    chosen = true
    clearTimeout(timer)
    removeEventListener('keydown', key)
  }
  let settle!: (head: Promise<Rigged>) => void
  const head = new Promise<Rigged>((resolve) => (settle = resolve))
  let picked!: () => void
  const picking = new Promise<void>((resolve) => (picked = resolve))
  const go = () => {
    if (chosen) return
    done()
    start()
    keepFace(now)
    root.classList.add('chosen')
    // 고를 것이 사라졌다: 화면을 읽어 주는 기기는 숲이 차오르는 줄로 옮겨 간다
    root.removeAttribute('aria-modal')
    wait.focus({ preventScroll: true })
    picked()
    settle(bake(now))
  }
  /** 숲이 차오르는 줄 (night.html). 얼마나 찼는지는 --came 으로만 적히므로 읽어 줄 수로도 옮긴다 */
  const wait = document.querySelector<HTMLElement>('#note [role=progressbar]') ?? root
  const note = wait.parentElement!
  const count = () => wait.setAttribute('aria-valuenow', `${Math.round(100 * Number(note.style.getPropertyValue('--came')))}`)
  if (wait !== root) {
    wait.tabIndex = -1
    count()
    // 창이 걷힌 뒤에도 숲이 덜 섰으면 이어서 읽힌다. 숲이 서면 #note 와 함께 사라진다
    new MutationObserver(count).observe(note, { attributes: true, attributeFilter: ['style'] })
  }
  // 고르는 동안의 누름과 글쇠는 뒤에서 깨어난 게임에 가지 않는다: 얼굴을 넘기다 싸움 곡이 나온다. 시작할 때의 것만 보내 그때 소리가 켜진다
  const starts = (e: Event) => !!(e.target as Element).closest?.('.go')
  for (const type of ['pointerdown', 'pointerup', 'touchend']) root.addEventListener(type, (e) => starts(e) || e.stopPropagation())
  const key = (e: KeyboardEvent) => {
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey
    if (plain && (e.code === 'Enter' || e.code === 'NumpadEnter' || (e.code === 'Space' && starts(e)))) {
      e.preventDefault()
      if (!e.repeat) return go()
    }
    e.stopImmediatePropagation()
    // 브라우저의 단축 글쇠는 브라우저가 받는다
    if (!plain) return
    const n = stepFace(now, e.code)
    if (n === now) return
    e.preventDefault()
    show(n)
    small[n - 1]!.focus({ preventScroll: true })
  }

  // 엄지를 댄 채 다른 손가락으로 누르면 브라우저가 click 을 보내지 않는다: 떼는 것을 보고 누른 것으로 친다
  const press = (e: HTMLElement, act: () => void) => {
    e.addEventListener('click', act)
    let from: PointerEvent | null = null
    e.addEventListener('pointerdown', (p) => (from = p.isPrimary ? null : p))
    e.addEventListener('pointerup', (p) => {
      if (from?.pointerId === p.pointerId && Math.hypot(p.clientX - from.clientX, p.clientY - from.clientY) < TAP) act()
    })
  }
  small.forEach((e, i) => press(e, () => i + 1 !== now && show(i + 1)))
  const begin = root.querySelector<HTMLElement>('.go')!
  press(begin, go)
  // 다른 손가락으로 시작했으면 click 이 없다. 아이폰은 pointerup 에서 켠 소리를 막으므로 이어서 오는 touchend 에서 한 번 더 부른다
  begin.addEventListener('touchend', () => chosen && start())
  addEventListener('keydown', key)
  // 얼굴이 먼저다: 화면에 나오기 전에 밤숲을 짓기 시작하면, 느린 기기에서는 다 지을 때까지 화면이 빈다. 받은 그림이 나오기까지 세 장이 걸린다.
  // 뒤에서 열린 탭은 그리지 않으므로 기다리지 않는다
  const first = Promise.all([big[now - 1]!, ...root.querySelectorAll<HTMLImageElement>('.all img')].map(came))
  const shown = within(first, PATIENCE.load).then(() => (document.hidden ? undefined : within(frames(3), PATIENCE.draw)))
  // 나머지 큰 그림은 이어서 풀어 두어 넘길 때 비지 않는다
  void shown.then(() => big.forEach((e) => e.decode().catch(() => {})))
  show(now)
  void ahead()
  // #note 보다 앞에 두어, 고르는 동안 그 글을 숨긴다 (faces.css)
  document.body.prepend(root)
  // 칸이 아니라 창에 둔다: 창이 뜬 것이 읽히고, 칸에 테가 켜지지 않는다. 방향키를 누르면 칸으로 옮겨 간다
  root.focus({ preventScroll: true })

  return {
    head,
    shown,
    chosen: picking,
    close: () => {
      done()
      root.classList.add('out')
      setTimeout(() => root.remove(), 500)
    },
  }
}
