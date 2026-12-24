import './faces.css'

import { bakeApart } from './hero'
import type { Rigged } from './models/doll'

/**
 * 얼굴을 고르는 화면. 데모를 열면 먼저 뜨고, 그 뒤에서 밤숲이 지어진다. 짚은 얼굴의 머리를 미리 빚어 두므로 기다리는 시간이 늘지 않는다.
 * 글을 적지 않는다: 얼굴 여덟과 고른 얼굴, 시작하는 단추의 그림뿐이다. 하는 일은 aria-label 로만 알린다.
 * 고른 얼굴은 이 기기에 남아 다음에 열면 골라져 있다. 판을 다시 시작하는 일은 페이지 안에서 일어나므로 다시 묻지 않는다.
 *
 * 끼우는 법 (night.ts)
 *   const face = chooseFace(params)                    // params 바로 밑에서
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
  /** 고르는 화면이 그림까지 한 번 보인 때. 밤숲을 짓는 첫 일이 1초 남짓 화면을 붙들므로 그 뒤에 짓기 시작한다 */
  shown: Promise<unknown>
  /** 고른 때. 머리는 이때부터 마저 빚는다 */
  chosen: Promise<unknown>
  /** 밤숲이 다 섰거나 그리지 못하게 됐으면 부른다: 고르는 화면이 걷힌다 */
  close: () => void
}

export function chooseFace(params: URLSearchParams): Choice {
  const asked = Number(params.get('face'))
  if (known(asked) || params.has('autoplay') || params.has('heavy')) return { head: `head${known(asked) ? asked : 1}`, shown: Promise.resolve(), chosen: Promise.resolve(), close: () => {} }

  let now = recallFace()
  let chosen = false
  const root = document.createElement('div')
  root.id = 'faces'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', '얼굴 고르기')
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
    keepFace(now)
    root.classList.add('chosen')
    picked()
    settle(bake(now))
  }
  // 고르는 동안의 누름과 글쇠는 뒤에서 깨어난 게임에 가지 않는다: 얼굴을 넘기다 싸움 곡이 나온다. 시작할 때의 것만 보내 그때 소리가 켜진다
  const starts = (e: Event) => !!(e.target as Element).closest?.('.go')
  for (const type of ['pointerdown', 'pointerup', 'touchend']) root.addEventListener(type, (e) => starts(e) || e.stopPropagation())
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault()
      return e.repeat ? undefined : go()
    }
    if (!starts(e)) e.stopImmediatePropagation()
    const n = stepFace(now, e.code)
    if (n === now) return
    e.preventDefault()
    show(n)
    small[n - 1]!.focus({ preventScroll: true })
  }

  small.forEach((e, i) => e.addEventListener('click', () => i + 1 !== now && show(i + 1)))
  root.querySelector('.go')!.addEventListener('click', go)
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
