import './book-menu.css'

/**
 * 책 메뉴: 체력 막대 위에 펼쳐진 책. 양쪽에 자리가 셋씩 있고, 자리마다 아무 유물이나 받는다. 무엇이 될지는 미리 비추지 않는다.
 * 왼쪽 쪽(0 · 1 · 2)과 오른쪽 쪽(3 · 4 · 5)에 무엇을 앉힐지는 부르는 쪽이 정한다. 자리의 크기는 책의 크기를 따라간다: 책을 키우면(--grow) 함께 커진다
 */

/** 책과 자리의 크기, 자리의 가운데 (책의 왼쪽 위에서). 쪽마다 바깥쪽 위, 안쪽 위, 아래의 차례다 */
const [WIDE, TALL, SIDE] = [204, 124, 32]
const SEATS: readonly (readonly [number, number])[] = [[34, 34], [74, 36], [54, 79], [130, 36], [170, 34], [150, 79]]

/** 한쪽 쪽. s 는 -1 왼쪽, 1 오른쪽 */
const page = (s: 1 | -1) => {
  const [mid, out, bend] = [102, 102 + s * 93, 102 + s * 38]
  return `<path d="M${mid} 14Q${bend} 1 ${out} 10V112Q${bend} 104 ${mid} 118z" fill="url(#page${s})"/>`
}
const shade = (s: 1 | -1) => `<linearGradient id="page${s}" gradientUnits="userSpaceOnUse" x1="102" x2="${102 + s * 93}"><stop stop-color="#a08a62"/><stop offset=".22" stop-color="#dccba2"/><stop offset="1" stop-color="#cdb98c"/></linearGradient>`
const BOOK = `<svg viewBox="0 0 ${WIDE} ${TALL}" aria-hidden="true"><defs>${shade(-1)}${shade(1)}</defs><rect width="${WIDE}" height="${TALL}" rx="10" fill="#4a2814" stroke="#e0a040" stroke-width="3"/>${page(-1)}${page(1)}${SEATS.map(([x, y]) => `<rect x="${x - SIDE / 2}" y="${y - SIDE / 2}" width="${SIDE}" height="${SIDE}" rx="8" fill="#8d784f55" stroke="#7a6440" stroke-width="2" stroke-dasharray="5 4"/>`).join('')}</svg>`

export class BookMenu {
  readonly root = document.createElement('div')
  /** 자리 여섯: 0~2 왼쪽 쪽, 3~5 오른쪽 쪽 */
  readonly seats: readonly HTMLElement[]
  private last = -1

  /** before 의 앞에 놓인다. show 를 부르기 전에는 보이지 않는다 */
  constructor(before: Element) {
    this.root.className = 'book'
    this.root.setAttribute('role', 'group')
    this.root.setAttribute('aria-label', '책: 유물 자리 여섯')
    this.root.innerHTML = BOOK
    this.seats = SEATS.map(([x, y]) => {
      const seat = document.createElement('div')
      seat.className = 'seat'
      Object.assign(seat.style, { left: `${((x - SIDE / 2) / WIDE) * 100}%`, top: `${((y - SIDE / 2) / TALL) * 100}%`, width: `${(SIDE / WIDE) * 100}%`, height: `${(SIDE / TALL) * 100}%` })
      this.root.append(seat)
      return seat
    })
    before.before(this.root)
    this.show(0)
  }
  /** 떠오른 정도 (0~1) */
  show(k: number) {
    // 보이는 동안에는 visibility 를 적지 않는다: 적으면 고르는 창이 hud 를 감춰도 책만 비친다
    const now = Math.round(k * 100) / 100
    if (now === this.last) return
    this.last = now
    Object.assign(this.root.style, { opacity: `${now}`, visibility: now ? '' : 'hidden', transform: now < 1 ? `translateY(${((1 - now) * 14).toFixed(1)}px)` : '' })
  }
  /** 자리 하나에 유물의 그림을 앉히거나(그림의 크기는 자리에 맞춰진다) 비운다 */
  put(seat: number, what: Element | null) {
    this.seats[seat]!.replaceChildren(...(what ? [what] : []))
  }
}
