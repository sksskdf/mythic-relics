import type { ThorRelicId } from '../data/classes'
import type { Aim } from './guide'

/** 글을 대신하는 작은 그림들. 화면의 표시(hud.ts)와 창(pick.ts)이 함께 쓴다. 유물의 문양은 emblem.ts 에 있다 */

/** 그림의 짙은 테와, 짚으로 엮은 적 · 벼락 · 신의 빛의 빛깔 */
const INK = '#060b16'
const STRAW = '#d9b978'
const ZAP = '#fff3b8'
const GOLD = '#ffd84a'

const svg = (box: string, body: string, cls = '') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${body}</svg>`
const stroke = (d: string, width: number, color = 'currentColor') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
/** 모서리가 둥근 덩이 */
const solid = (d: string, round = 2, color = 'currentColor') => `<path d="${d}" fill="${color}" stroke="${color}" stroke-width="${round}" stroke-linejoin="round"/>`
const icon = (body: string) => svg('0 0 24 24', body)

/** 짚탈: 휘어진 두 뿔과 아래로 좁아지는 얼굴, 빈 눈 */
const MASK = `<g stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" fill="${STRAW}"><path d="M8 11.4C3.2 11.2 1 7.4 2.6 2.6c.8 3 3 4.6 6.6 4.9zM16 11.4c4.8-.2 7-4 5.4-8.8-.8 3-3 4.6-6.6 4.9z"/><path d="M12 6.8c4 0 6.2 1.9 6.2 4.9 0 3.8-2.6 9.9-6.2 9.9s-6.2-6.1-6.2-9.9c0-3 2.2-4.9 6.2-4.9z"/></g><path d="M8 12.2l3 1.3-.7 1.6c-1.3 0-2.3-1.2-2.3-2.9zM16 12.2l-3 1.3.7 1.6c1.3 0 2.3-1.2 2.3-2.9z" fill="${INK}"/>`
/** 여덟 갈래로 뻗는 빛살: 유물이 있다. 땅에 떨어진 유물과 같은 꼴이다 (relics.ts 의 pillar) */
const RAYS = (from: number, to: number, width: number) =>
  Array.from({ length: 8 }, (_, i) => {
    const [x, y] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]
    const far = i % 2 ? to * 0.86 : to
    return stroke(`M${(12 + x * from).toFixed(1)} ${(12 + y * from).toFixed(1)}L${(12 + x * far).toFixed(1)} ${(12 + y * far).toFixed(1)}`, width, GOLD)
  }).join('')

export const ICON = {
  play: icon(solid('M8.5 5.5v13l10.5-6.5z', 3)),
  again: icon(stroke('M19.6 13.4a7.7 7.7 0 1 1-1.9-6.6', 2.6) + stroke('M18.6 2.6v4.8h-4.8', 2.6)),
  clock: icon(`<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2.4"/>${stroke('M12 7.4V12l3 2', 2.4)}`),
  foe: icon(MASK),
  bolt: icon(`<path d="M14.4 1.8L4.8 13.4h6L8.6 22.2l10.6-12.6h-6.4z" fill="${ZAP}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`),
  check: icon(stroke('M5 12.8l4.6 4.6L19.2 7.4', 3.6)),
  plus: icon(stroke('M12 5.5v13M5.5 12h13', 3)),
  to: icon(stroke('M4 12h15M13 6l6 6-6 6', 2.8)),
  book: icon(`<path d="M5 3.4h13.4v17.2H5z" fill="#7a4522" stroke="${GOLD}" stroke-width="1.7" stroke-linejoin="round"/><path d="M8.4 3.4v17.2" stroke="${GOLD}" stroke-width="1.3"/><circle cx="13.4" cy="12" r="2.7" fill="#fff2b0"/>`),
  next: icon(solid('M4 6v12l7-6zM12 6v12l7-6z', 2.4) + stroke('M21 6v12', 2.6)),
  sound: icon(solid('M4.2 9.6h3.2l4.4-3.8v12.4l-4.4-3.8H4.2z') + stroke('M15.6 9.2a4 4 0 0 1 0 5.6M18.4 6.6a7.7 7.7 0 0 1 0 10.8', 2)),
  mute: icon(solid('M4.2 9.6h3.2l4.4-3.8v12.4l-4.4-3.8H4.2z') + stroke('M16 9.6l4.8 4.8M20.8 9.6L16 14.4', 2)),
}

/** 신단과, 그것이 부서진 꼴인 유적을 이루는 돌. 가운데에 든 빛(lit)은 거기 있는 유물이다 */
const slab = (d: string) => `<path d="${d}" fill="#b9c6d8" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>`
const lit = (d: string) => `<path class="lit" d="${d}" fill="#fff2b0" stroke="${GOLD}" stroke-width="1.5" stroke-linejoin="round"/>`

/** 표지에 담는 그림: 갈 곳과, 싸움을 남기고 떠나 닫힌 신단 · 유적. 토르의 유물을 삼킨 적은 토르의 문양으로 가리킨다 (hud.ts) */
export const MARK: Record<Exclude<Aim, 'bearer'> | 'shrine' | 'ruin', string> = {
  relic: icon(`${RAYS(7.6, 11.2, 1.9)}<circle cx="12" cy="12" r="4.9" fill="#fff2b0" stroke="${GOLD}" stroke-width="1.6"/>`),
  elite: icon(`${RAYS(8, 11.9, 1.7)}<g transform="translate(3.6 3.4) scale(.7)">${MASK}</g>`),
  foe: ICON.foe,
  end: icon(`${stroke('M6 21.4V3.4', 2.4)}${solid('M7 4.6c3.8-1.8 6.6 1.8 12 0v8.2c-5.4 1.8-8.2-1.8-12 0z', 1.6)}`),
  shrine: icon(`${slab('M2.4 8.2L12 1.8l9.6 6.4v2H2.4z')}${slab('M4.4 10.4h3.4v8.4H4.4z')}${slab('M16.2 10.4h3.4v8.4h-3.4z')}${slab('M2.4 18.8h19.2v3.2H2.4z')}${lit('M12 11l1.9 3.1L12 17.2l-1.9-3.1z')}`),
  ruin: icon(`${slab('M3.4 6.4v13h4.2v-13z')}${slab('M16.4 6.4v13h4.2v-13z')}${slab('M1.6 2.6h9.6l-1.4 1.9l1.2 2.1H1.6z')}${slab('M15 4.4l7-1.6l.8 3.8h-8.4z')}${slab('M1.8 19.2h20.4v3H1.8z')}${lit('M12 8.8l2.2 3.7L12 16.2l-2.2-3.7z')}`),
}
/** 표지의 둥근 판 밑에서 갈 쪽으로 뾰족하게 나온 부리. 왼쪽 끝이 판의 가운데다 */
export const WAY = svg('0 0 46 36', `<path d="M12 3.5L45 18L12 32.5z" fill="currentColor" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`)

/** 끄는 손. 누른 자리에 동그라미가 남고 손이 옆으로 간다 */
const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const DRAG = svg(
  '0 0 76 48',
  `<circle cx="20" cy="17" r="12" fill="none" stroke="currentColor" stroke-width="2.4" opacity=".55"/>${stroke('M38 17h30M60 9l8 8-8 8', 3)}<g transform="translate(${CALM ? 22 : 6} 12)">${CALM ? '' : '<animateTransform attributeName="transform" type="translate" values="6 12;6 12;34 12;34 12" keyTimes="0;.2;.75;1" dur="1.7s" repeatCount="indefinite"/>'}<path d="M11.4 16.2V5.4a2.7 2.7 0 0 1 5.4 0v8.2a2.4 2.4 0 0 1 4.6 1 2.3 2.3 0 0 1 4.4 1 2.2 2.2 0 0 1 4.2 1.3v6.2c0 5.8-3.8 9.9-9.4 9.9h-2c-3 0-5.2-1.2-6.8-3.6L6.4 21.6c-1.6-2.4 1.4-4.8 3.4-2.8z" fill="#fff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></g>`,
  'drag',
)
/** 누른 채 끄는 마우스 */
export const MOUSE = svg(
  '0 0 76 48',
  `${stroke('M44 17h24M60 9l8 8-8 8', 3)}<g transform="translate(${CALM ? 14 : 4} 4)">${CALM ? '' : '<animateTransform attributeName="transform" type="translate" values="4 4;4 4;26 4;26 4" keyTimes="0;.2;.75;1" dur="1.7s" repeatCount="indefinite"/>'}<rect x="1.5" y="1.5" width="25" height="37" rx="12.5" fill="#eef3fa" stroke="${INK}" stroke-width="2.4"/><path d="M14 2.7v13.6H2.7V14A11.3 11.3 0 0 1 14 2.7z" fill="#7f93ad"/></g>`,
  'drag',
)
/** 걷는 글쇠 넷 */
const key = (x: number, y: number, c: string) => `<rect x="${x}" y="${y}" width="20" height="20" rx="5" fill="#eef3fa"/><text x="${x + 10}" y="${y + 14.6}" text-anchor="middle" font-size="13" font-weight="700" fill="${INK}">${c}</text>`
export const KEYS = svg('0 0 66 44', key(23, 0, 'W') + key(0, 23, 'A') + key(23, 23, 'S') + key(46, 23, 'D'), 'keys')

/**
 * 벼락을 부르는 걸음의 그림. 붉은 점이 주인공이고 금빛 줄이 걷는 길이다: 탄에 마주 나아가 되돌려주기, 적들 둘레를 한 바퀴, 붙었다가 줄을 당기며 달아나기.
 * 걸음을 마친 다음에야 적에게 벼락이 내리꽂힌다: 늘 떠 있으면 적이 쓰는 번개로 읽힌다. 움직임을 줄여 달라고 한 기기에서는 모두 보인 채로 서 있다.
 * 때는 한 바퀴를 1로 본 것이다.
 */
const tween = (attr: string, dur: number, values: string, times: string) => (CALM ? '' : `<animate attributeName="${attr}" values="${values}" keyTimes="${times}" dur="${dur}s" repeatCount="indefinite"/>`)
const along = (path: string, dur: number, points: string, times: string) => (CALM ? '' : `<animateMotion dur="${dur}s" repeatCount="indefinite" path="${path}" keyPoints="${points}" keyTimes="${times}" calcMode="linear"/>`)
/** from 부터 to 까지만 보인다 */
const during = (dur: number, from: number, to: number) => tween('opacity', dur, '0;0;1;1;0;0', `0;${from};${from + 0.02};${to};${to + 0.03};1`)
/** 움직이는 것 하나. (x, y)는 서 있을 때의 자리다 */
const mover = (x: number, y: number, move: string, body: string) => `<g ${CALM ? `transform="translate(${x} ${y})"` : ''}>${move}${body}</g>`
const ME = `<circle r="8" fill="#ff4a3a" stroke="${INK}" stroke-width="3"/>`
/** 짚탈을 (x, y)에, 얼굴의 반이 r 만큼 되게 */
const foe = (x: number, y: number, r: number) => `<g transform="translate(${x - 1.55 * r} ${y - 1.75 * r}) scale(${(r / 7.75).toFixed(3)})">${MASK}</g>`
/** 걸음이 끝난 뒤(at) 벼락을 맞는 짚탈: 위에서 내리꽂히고 둘레가 번쩍인다 */
const struck = (x: number, y: number, r: number, dur: number, at: number) => {
  const k = r / 12
  const h = y - r * 0.5
  const flash = during(dur, at, 0.92)
  return `<circle cx="${x}" cy="${y - r * 0.2}" r="${r * 1.9}" fill="${ZAP}" opacity="${CALM ? 0.4 : 0}">${tween('opacity', dur, '0;0;.75;.3;.3;0;0', `0;${at};${at + 0.02};${at + 0.09};.92;.95;1`)}</circle>${foe(x, y, r)}
    <path d="M${x + 4 * k} 0L${x - 9 * k} ${h * 0.56}h${9 * k}L${x - 3 * k} ${h}L${x + 12 * k} ${h * 0.4}h${-9 * k}L${x + 14 * k} 0z" fill="${ZAP}" stroke="${INK}" stroke-width="2" stroke-linejoin="round">${flash}</path>`
}
const way = (d: string, more = '') => `<path d="${d}" fill="none" stroke="${GOLD}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
/** 적이 쏜 탄. 되돌아갈 때는 금빛이다 */
const shot = (color: string, side: number) => `<path transform="scale(${side} 1)" d="M0 0q10 -9 19 0q-9 9 -19 0zM26 0h13" fill="${color}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`
const DUR = { gloves: 2.6, chariot: 3.2, hook: 3.2 }
const WALKS: Record<ThorRelicId, string> = {
  // 주인공이 앞에 막을 세우고 나아가 탄을 받는다. 탄은 쏜 적에게 되돌아간다
  gloves: `${way('M22 52H92M82 43l11 9l-11 9')}${struck(212, 54, 12, DUR.gloves, 0.6)}
    ${mover(140, 52, along('M190 52H120', DUR.gloves, '0;0;1;1', '0;.1;.4;1') + during(DUR.gloves, 0.1, 0.4), shot('#3fe0cf', 1))}
    ${CALM ? '' : mover(0, 0, along('M124 52H200', DUR.gloves, '0;0;1;1', '0;.42;.6;1') + during(DUR.gloves, 0.42, 0.6), shot(GOLD, -1))}
    ${mover(92, 52, along('M22 52H92', DUR.gloves, '0;1;1', '0;.4;1'), `<path d="M13 -25q20 25 0 50" fill="none" stroke="${ZAP}" stroke-width="5" stroke-linecap="round">${tween('stroke-width', DUR.gloves, '5;5;10;5;5', '0;.4;.43;.55;1')}</path>${ME}`)}`,
  // 고리를 다 이으면 안의 적이 모두 맞는다
  chariot: `${way('M58 62A62 30 0 1 1 78 74')}${way('M88 65l-11 9l12 7')}${struck(96, 54, 9, DUR.chariot, 0.66)}${struck(120, 46, 9, DUR.chariot, 0.69)}${struck(144, 55, 9, DUR.chariot, 0.72)}
    ${mover(58, 62, along('M78 74A62 30 0 1 0 58 62', DUR.chariot, '1;0;0', '0;.66;1'), ME)}`,
  // 붙으면 줄이 걸리고, 달아나며 당기면 걸린 적이 맞는다
  hook: `${way('M52 38H146', 'stroke-dasharray="3 9"')}${way('M140 30l9 8l-9 8')}${way('M150 62H52M63 53l-11 9l11 9')}
    <line x1="${CALM ? 52 : 158}" y1="62" x2="190" y2="62" stroke="${ZAP}" stroke-width="3">${tween('x1', DUR.hook, '158;158;52;52', '0;.36;.66;1')}${during(DUR.hook, 0.34, 0.92)}</line>${struck(200, 56, 17, DUR.hook, 0.68)}
    ${mover(52, 62, along('M52 38H158V62H52', DUR.hook, '0;.45;.55;1;1', '0;.28;.36;.66;1'), ME)}`,
}
export const walk = (id: ThorRelicId) => svg('0 0 240 88', WALKS[id], 'walk')
