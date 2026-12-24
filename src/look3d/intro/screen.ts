/** 숲 위에 얹는 것: 검은 화면, 느낌표, 곰과 내 체력, 떨어진 책의 이름표, 조작 그림, 책 메뉴. 꼴과 빛깔은 데모의 화면 표시(hud.css)를 따른다. 영상에 함께 담기게 캔버스에 그린다 */

export interface View {
  /** 검은 화면 (0 숲 ~ 1 검정) */
  black: number
  /** 화면 표시가 드러난 정도 */
  hud: number
  /** 곰의 막대가 드러난 정도, 남은 체력과 뒤늦게 따라 주는 체력 (0~1) */
  boss: number
  life: number
  lag: number
  /** 책 메뉴(펼친 빈 책)가 드러난 정도 */
  menu: number
  /** 주인공 발밑의 조작 그림 */
  keys: { x: number; y: number; k: number } | null
  /** 느낌표의 자리(픽셀)와 켜진 뒤 흐른 시간 */
  bang: { x: number; y: number; t: number } | null
  /** 떨어진 책의 이름표 */
  label: { x: number; y: number; k: number } | null
  /** 책이 화면 밖일 때 가장자리에서 가리키는 화살표: 자리와 가리키는 각 */
  point?: { x: number; y: number; turn: number; k: number } | null
}

const TYPE = "Pretendard, 'Malgun Gothic', sans-serif"
const NAME = { bear: '곰', book: '지워진 신화' }
const clamp = (x: number) => Math.max(0, Math.min(1, x))

export function paint(g: CanvasRenderingContext2D, w: number, h: number, v: View) {
  const u = Math.max(0.8, Math.min(w / 1280, h / 720))
  const round = (x: number, y: number, a: number, b: number, r: number) => {
    g.beginPath()
    g.roundRect(x, y, a, b, r)
  }
  const text = (s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left') => {
    g.font = `${weight} ${size * u}px ${TYPE}`
    g.textAlign = align
    g.textBaseline = 'middle'
    g.shadowColor = '#03070f'
    g.shadowBlur = 5 * u
    g.fillStyle = color
    g.fillText(s, x, y)
    g.fillText(s, x, y)
    g.shadowBlur = 0
  }
  /** 막대 하나: 어두운 바탕, 늦게 따라 주는 옅은 띠, 남은 만큼 */
  const bar = (x: number, y: number, a: number, b: number, k: number, lag: number, color: string) => {
    round(x - 1.5 * u, y - 1.5 * u, a + 3 * u, b + 3 * u, (b + 3 * u) / 2)
    g.fillStyle = '#7f93ad'
    g.fill()
    round(x, y, a, b, b / 2)
    g.fillStyle = '#060b16'
    g.fill()
    g.save()
    round(x, y, a, b, b / 2)
    g.clip()
    g.fillStyle = '#8798b0'
    g.fillRect(x, y, a * clamp(lag), b)
    g.fillStyle = color
    g.fillRect(x, y, a * clamp(k), b)
    g.restore()
  }

  if (v.label && v.label.k > 0) {
    // 디아블로 · 패스 오브 엑자일처럼: 짙은 판에 금빛 테와 금빛 이름
    const { x, y, k } = v.label
    g.globalAlpha = k
    const size = 27
    g.font = `700 ${size * u}px ${TYPE}`
    const [a, b] = [g.measureText(NAME.book).width + 40 * u, 46 * u]
    const [l, t] = [x - a / 2, y - b / 2 - (1 - k) * 8 * u]
    g.shadowColor = '#e8a02c'
    g.shadowBlur = 16 * u
    g.fillStyle = '#1c1004f2'
    g.fillRect(l, t, a, b)
    g.shadowBlur = 0
    g.strokeStyle = '#e0962c'
    g.lineWidth = 2 * u
    g.strokeRect(l, t, a, b)
    text(NAME.book, x, t + b / 2 + u, size, 700, '#ffb545', 'center')
    g.globalAlpha = 1
  }

  if (v.bang) {
    // 톡 튀어 오르며 커졌다가 제 크기로 돌아온다
    const { x, y, t } = v.bang
    const grow = t < 0.1 ? 0.4 + 9 * t : 1.3 - 0.3 * clamp((t - 0.1) / 0.12)
    g.save()
    g.translate(x, y)
    g.scale(grow * u, grow * u)
    g.rotate(0.1)
    g.globalAlpha = 1 - clamp((t - 1.05) / 0.2)
    const mark = () => {
      g.beginPath()
      g.moveTo(-10, -66)
      g.quadraticCurveTo(0, -74, 10, -66)
      g.lineTo(5.5, -24)
      g.quadraticCurveTo(0, -19, -5.5, -24)
      g.closePath()
      g.moveTo(8, -6)
      g.arc(0, -6, 8, 0, Math.PI * 2)
    }
    g.lineJoin = 'round'
    mark()
    g.strokeStyle = '#04070e'
    g.lineWidth = 12
    g.stroke()
    g.fillStyle = '#ffffff'
    g.fill()
    g.restore()
  }

  if (v.boss > 0) {
    const [a, b] = [Math.min(560 * u, w - 32 * u), 18 * u]
    const [x, y] = [(w - a) / 2, 56 * u - (1 - v.boss) * 14 * u]
    g.globalAlpha = v.boss
    text(NAME.bear, w / 2, y - 21 * u, 24, 700, '#eef3fa', 'center')
    bar(x, y, a, b, v.life, v.lag, '#dfe6f0')
    g.globalAlpha = 1
  }
  if (v.hud > 0) {
    g.globalAlpha = v.hud
    const [x, y, a] = [16 * u, h - 40 * u, 300 * u]
    text('레벨 1', x, y - 18 * u, 17, 600, '#eef3fa')
    text('120 / 120', x + a, y - 18 * u, 17, 600, '#eef3fa', 'right')
    bar(x, y, a, 16 * u, 1, 1, '#f1f5fb')
    g.globalAlpha = 1
  }
  if (v.keys && v.keys.k > 0) {
    const [size, gap] = [38 * u, 6 * u]
    for (const [name, col, row] of [['W', 0, 0], ['A', -1, 1], ['S', 0, 1], ['D', 1, 1]] as const) {
      g.globalAlpha = v.keys.k
      g.lineWidth = 2.5 * u
      const [x, y] = [v.keys.x + col * (size + gap) - size / 2, v.keys.y + row * (size + gap)]
      round(x, y, size, size, 8 * u)
      g.fillStyle = '#060b16b0'
      g.fill()
      g.strokeStyle = '#f4f7fc'
      g.stroke()
      text(name, x + size / 2, y + size / 2 + u, 20, 700, '#f4f7fc', 'center')
    }
    g.globalAlpha = 1
  }
  if (v.menu > 0) {
    // 펼친 책: 양쪽에 빈자리만 셋씩 있다
    g.save()
    g.globalAlpha = v.menu
    g.translate(18 * u, h - 208 * u + (1 - v.menu) * 14 * u)
    g.scale(u, u)
    const [a, b] = [204, 124]
    round(0, 0, a, b, 10)
    g.fillStyle = '#4a2814'
    g.fill()
    g.strokeStyle = '#e0a040'
    g.lineWidth = 3
    g.stroke()
    for (const s of [-1, 1]) {
      const [mid, out] = [a / 2, a / 2 + s * (a / 2 - 9)]
      g.beginPath()
      g.moveTo(mid, 14)
      g.quadraticCurveTo(mid + s * 38, 1, out, 10)
      g.lineTo(out, b - 12)
      g.quadraticCurveTo(mid + s * 38, b - 20, mid, b - 6)
      g.closePath()
      const page = g.createLinearGradient(mid, 0, out, 0)
      page.addColorStop(0, '#a08a62')
      page.addColorStop(0.22, '#dccba2')
      page.addColorStop(1, '#cdb98c')
      g.fillStyle = page
      g.fill()
      g.setLineDash([5, 4])
      g.lineWidth = 2
      g.strokeStyle = '#7a6440'
      for (const [cx, cy] of [[28, 36], [68, 34], [48, 79]] as const) {
        round(mid + s * cx - 16, cy - 16, 32, 32, 8)
        g.fillStyle = '#8d784f55'
        g.fill()
        g.stroke()
      }
      g.setLineDash([])
    }
    g.restore()
  }
  if (v.black > 0) {
    g.globalAlpha = v.black
    g.fillStyle = '#000'
    g.fillRect(0, 0, w, h)
    g.globalAlpha = 1
  }
}
