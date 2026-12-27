/**
 * 유물의 문양. 고르기 창과 책과 땅에 켜지는 빛이 모두 여기 것을 그린다. 다른 파일에 기대지 않는다.
 * 줄로 그린 납작한 그림이다. 룬 글자와 지금 믿는 종교의 표시는 쓰지 않는다 (달은 초승달이 아니라 보름달, 망치는 자루가 아래).
 * 작게 그릴수록 잔선을 빼고, 아주 작으면(창의 20픽셀) 망치와 허리띠는 줄 대신 덩이로 그린다.
 *
 * 쓰는 법
 *   drawEmblem(g, 'hook', x, y, 40)                                   // 캔버스에: (x, y)가 가운데, 40은 반쪽의 픽셀
 *   drawEmblem(g, 'hook', x, y, 40, { color: '#33241a', width: 4 })   // 책장에 먹으로
 *   img.src = emblemUrl('hook', 96)                                   // 창에: 한 변이 96픽셀인 그림
 *   emblem('hook')                                                    // 캔버스 없이: 획의 점들
 */

/** 앞의 일곱과 맨 끝의 nike 는 유물의 이름(data/relics.ts), 그 사이의 셋은 토르의 남은 유물(data/classes.ts 의 THOR_RELICS). 등의 책의 그림판(glyphs.ts)이 DRAW 의 차례로 칸을 쓰므로, 새것은 맨 끝에 더한다 */
export type EmblemId = 'mjolnir' | 'megingjord' | 'aegis' | 'idun' | 'artemis' | 'sleipnir' | 'hermes' | 'gloves' | 'chariot' | 'hook' | 'nike'

/** 저마다의 빛깔. 적의 위험(청록)과 주인공의 옷(빨강)에는 가까이 가지 않는다. 토르의 셋은 토르의 금빛이고, 이둔은 황금 사과라 그보다 옅은 금빛이다: 묠니르와는 꼴(사과와 번개)로 갈린다. 니케의 은백은 아르테미스의 달빛과 가깝다: 고르는 유물 일곱에는 니케가, 모으는 조각 다섯에는 아르테미스가 없어 함께 나오지 않는다 */
export const EMBLEM_COLOR: Readonly<Record<EmblemId, string>> = {
  mjolnir: '#ffc83c',
  megingjord: '#ff7a2c',
  aegis: '#4f8dff',
  idun: '#ffe173',
  artemis: '#d3deff',
  sleipnir: '#a86cff',
  hermes: '#9be04e',
  gloves: '#ffc83c',
  chariot: '#ffc83c',
  hook: '#ffc83c',
  nike: '#e8edf6',
}

/** 문양의 자리: 가로 -1~1, 위가 +y. 화면에서는 세로를 이만큼 늘린다 */
export const TALL = 1.09
export type Point = readonly [number, number]
export interface Stroke {
  /** line 줄, solid 줄 빛깔로 채운 자리, wash 바탕 빛깔로 채운 자리 */
  kind: 'line' | 'solid' | 'wash'
  path: readonly Point[]
  /** 줄 굵기에 곱하는 값 */
  width: number
  closed: boolean
  /** 앞에 놓인 것들의 모양: 이 안에서는 그리지 않는다 */
  behind: readonly (readonly Point[])[]
}

// ===== 획을 모으는 판 =====
class Sketch {
  readonly strokes: Stroke[] = []
  private front: Point[][] = []

  constructor(
    /** 잔선까지 그리나 (작게 그릴 때는 뭉개지므로 줄인다) */
    readonly fine: boolean,
    /** 바깥 줄만 그리나 */
    readonly plain: boolean,
    /** 아주 작아서 줄 사이가 메워지나: 망치와 허리띠는 줄 대신 덩이로 그린다 */
    readonly tiny: boolean,
  ) {}

  line(path: Point[], width = 1, closed = false) {
    this.add('line', path, width, closed)
  }
  solid(path: Point[]) {
    this.add('solid', path)
  }
  /** 바탕을 칠하고 둘레에 줄을 두른다 */
  shape(path: Point[], width = 1, closed = true) {
    this.wash(path)
    this.line(path, width, closed)
  }
  wash(path: Point[]) {
    this.add('wash', path)
  }
  /** 화면에서 둥근 점 */
  dot(x: number, y: number, r: number) {
    this.solid(oval(x, y, r, r / TALL, 0, TURN, 16))
  }
  /** front 뒤로 들어간 것을 그린다 */
  behind(front: Point[][], draw: () => void) {
    this.front = front
    draw()
    this.front = []
  }
  private add(kind: Stroke['kind'], path: Point[], width = 1, closed = true) {
    this.strokes.push({ kind, path, width, closed, behind: this.front })
  }
}

// ===== 선 =====
const TURN = Math.PI * 2
/** 점들을 지나는 부드러운 선 */
function curve(points: Point[], closed = false, steps = 8): Point[] {
  const n = points.length
  const at = (i: number) => (closed ? points[(i + n) % n]! : points[Math.max(0, Math.min(n - 1, i))]!)
  const out: Point[] = []
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const mix = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
      out.push([mix(0), mix(1)])
    }
  }
  if (!closed) out.push(points[n - 1]!)
  return out
}
/** 타원, 또는 from 에서 to 까지의 호 */
function oval(x: number, y: number, rx: number, ry: number, from = 0, to = TURN, steps = 48): Point[] {
  const open = to - from < TURN - 0.01
  return Array.from({ length: open ? steps + 1 : steps }, (_, i): Point => {
    const a = from + ((to - from) * i) / steps
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]
  })
}
/** 그림을 화면에서 시계 반대 방향으로 a 만큼 돌린다 (세로로 늘려 그리는 몫을 셈에 넣는다) */
const lean = (path: Point[], a: number): Point[] => path.map(([x, y]): Point => [x * Math.cos(a) - y * TALL * Math.sin(a), (x * Math.sin(a)) / TALL + y * Math.cos(a)])
/** 선에서 옆으로 far(몇째 점, 0~1로 어디쯤) 만큼 비켜 간 선 */
const beside = (path: Point[], far: (i: number, t: number) => number): Point[] =>
  path.map(([x, y], i) => {
    const a = path[Math.max(0, i - 1)]!
    const b = path[Math.min(path.length - 1, i + 1)]!
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const k = far(i, i / (path.length - 1))
    return [x - ((b[1] - a[1]) / l) * k, y + ((b[0] - a[0]) / l) * k]
  })

// ===== 문양 열하나 =====
const DRAW: Record<EmblemId, (s: Sketch) => void> = {
  /** 묠니르: 자루가 아래로 온 대장장이의 망치. 한쪽은 네모진 머리, 한쪽은 쐐기다. 자루를 위로 두면 지금도 걸고 다니는 목걸이로 보인다 */
  mjolnir(s) {
    const r = (path: Point[]) => lean(path, 0.42).map(([x, y]): Point => [x + 0.27, y])
    const face: Point[] = [[-0.94, 0.96], [-0.78, 1.01], [-0.62, 0.99], [-0.62, 0.19], [-0.78, 0.17], [-0.94, 0.22]]
    const head: Point[] = [...face.slice(0, 3), ...curve([[-0.5, 0.87], [-0.16, 0.92], [0.2, 0.89], [0.58, 0.74], [0.94, 0.5]]), ...curve([[0.92, 0.36], [0.54, 0.38], [0.18, 0.29], [-0.18, 0.29], [-0.5, 0.33]]), ...face.slice(3)]
    s.behind([r(head)], () => s.shape(r([[-0.14, 0.3], [-0.12, -0.2], [-0.16, -0.72], [-0.21, -0.98], [0.21, -0.98], [0.16, -0.72], [0.12, -0.2], [0.14, 0.3]]), 1, false))
    s.shape(r(head))
    if (s.plain) return
    s.solid(r(s.tiny ? head : face))
    if (s.tiny) return
    // 나무판화처럼 그늘진 아래쪽에 칼자국을 낸다
    for (const [i, long] of [0.2, 0.3, 0.22, 0.28, 0.16].entries()) {
      const x = -0.28 + i * 0.2
      const low = 0.3 + Math.max(0, x - 0.2) * 0.2
      s.line(r([[x, low + 0.04], [x + 0.07, low + long]]), 0.6)
    }
    for (const y of [-0.46, -0.62, -0.78]) s.line(r([[-0.14, y - 0.04], [0.14, y + 0.04]]), 0.7)
  },

  /** 메긴교르드: 힘의 허리띠. 넓은 띠가 큰 고리쇠를 지나 구멍 난 뾰족한 끝으로 나온다. 한 바퀴 두른 모습은 작으면 전구나 반지로 보인다 */
  megingjord(s) {
    // 아주 작을 때는 곧게 편다: 휘면 픽셀에 뭉개진다
    const [tall, x0] = s.tiny ? [0.3, -0.3] : [0.32, -0.36]
    const up = (x: number) => (s.tiny ? 0 : 0.16 * (x * x - 0.3))
    /** 띠를 따라 a 에서 b 까지, 가운데 줄에서 off 만큼 떨어진 선 */
    const along = (a: number, b: number, off: number) => Array.from({ length: 13 }, (_, i): Point => {
      const x = a + ((b - a) * i) / 12
      return [x, up(x) + off]
    })
    const box = (x: number, w: number, h: number): Point[] => [[x - w, up(x - w) + h], [x + w, up(x + w) + h], [x + w, up(x + w) - h], [x - w, up(x - w) - h]]
    const hole = (x: number, r: number) => oval(x, up(x), r, r / TALL, 0, TURN, 12)
    const band = [...along(-1.05, 0.82, tall), [1.1, up(1.1)] as Point, ...along(0.82, -1.05, -tall)]
    const clasp = box(x0, 0.34, 0.6)
    if (s.tiny) {
      // 띠와 고리쇠를 한 덩이로 채우고, 고리쇠의 창과 구멍만 비운다
      s.behind([box(x0, 0.18, 0.36), hole(0.4, 0.1), hole(0.72, 0.1)], () => {
        s.solid(band)
        s.solid(clasp)
      })
      return s.line([[x0 - 0.2, up(x0)], [x0 + 0.05, up(x0)]], 0.75)
    }
    const keeper = box(0.2, 0.09, tall + 0.08)
    s.behind([clasp, keeper], () => {
      s.shape(band)
      if (s.plain) return
      for (const side of [1, -1]) s.line(along(-1, 0.78, side * (tall - 0.11)), 0.45)
    })
    s.shape(clasp, 1.3)
    if (s.plain) return
    s.shape(keeper, 0.8)
    s.line([[x0 - 0.32, up(x0)], [x0 + 0.24, up(x0)]], 1.1)
    for (const x of [0.46, 0.66, 0.86]) s.solid(hole(x, 0.06))
  },

  /** 아이기스: 비늘 가죽을 두른 아테나의 올빼미가 뱀 위에 앉았다. 방패로 그리지 않는다 */
  aegis(s) {
    const { fine } = s
    const half: Point[] = [[0, 0.8], [0.22, 0.84], [0.42, 0.98], [0.5, 0.96], [0.52, 0.74], [0.5, 0.46], [0.6, 0.2], [0.7, -0.14], [0.66, -0.46], [0.52, -0.7], [0.44, -0.5], [0.3, -0.62], [0.14, -0.68], [0, -0.7]]
    const owl = [...curve(half), ...curve(half.map(([x, y]): Point => [-x, y]).reverse())]
    s.behind([owl], () => s.line(curve([[-0.98, -0.62], [-0.86, -0.8], [-0.56, -0.92], [-0.22, -0.8], [0.12, -0.92], [0.46, -0.84], [0.74, -0.92], [0.92, -0.76], [0.84, -0.58]]), 1.2))
    s.solid([[0.72, -0.6], [0.8, -0.46], [0.92, -0.4], [0.96, -0.52], [0.9, -0.64]])
    s.shape(owl)
    if (s.plain) return
    for (const side of [-1, 1]) {
      s.line(oval(side * 0.235, 0.56, 0.185, 0.175), 0.8, true)
      s.dot(side * 0.225, 0.56, fine ? 0.075 : 0.085)
      s.line(curve([[side * 0.48, 0.34], [side * 0.4, 0.02], [side * 0.42, -0.3], [side * 0.5, -0.56]]), 0.7)
    }
    s.solid([[-0.075, 0.46], [0.075, 0.46], [0, 0.27]])
    // 비늘은 줄마다 반 칸씩 엇갈린다
    const [wide, top, drop] = fine ? [0.185, 0.1, 0.18] : [0.27, 0.04, 0.3]
    for (let row = 0; row < (fine ? 4 : 2); row++) {
      const n = fine ? 4 - (row % 2) : 2 + (row % 2)
      for (let i = 0; i < n; i++)
        s.line(Array.from({ length: 9 }, (_, j): Point => {
          const t = j / 4 - 1
          return [(i - (n - 1) / 2 + t / 2) * wide, top - row * drop - (1 - t * t) * wide * 0.62]
        }), fine ? 0.5 : 0.65)
    }
  },

  /** 이둔: 젊음의 사과를 담은 나무 상자. 사과 하나만 따로 그리지 않는다 */
  idun(s) {
    const box: Point[] = [
      ...oval(0, -0.12, 0.92, 0.2, Math.PI, TURN, 24),
      ...curve([[0.92, -0.12], [0.89, -0.42], [0.82, -0.72]]),
      ...oval(0, -0.72, 0.82, 0.2, TURN, Math.PI, 24),
      ...curve([[-0.82, -0.72], [-0.89, -0.42], [-0.92, -0.12]]),
    ]
    const skin: Point[] = [[0, 0.24], [0.14, 0.31], [0.31, 0.22], [0.34, 0], [0.24, -0.26], [0.08, -0.33], [-0.08, -0.33], [-0.24, -0.26], [-0.34, 0], [-0.31, 0.22], [-0.14, 0.31]]
    const apple = (x: number, y: number) => curve(skin.map(([a, b]): Point => [x + a, y + b]), true)
    const put = (x: number, y: number) => {
      s.shape(apple(x, y))
      if (s.plain) return
      s.line(curve([[x, y + 0.2], [x + 0.01, y + 0.32], [x + 0.06, y + 0.41]]), 0.7)
      s.line(curve([[x - 0.2, y + 0.08], [x - 0.22, y - 0.06], [x - 0.16, y - 0.18]]), 0.45)
    }
    s.behind([box, apple(-0.43, 0.1), apple(0.43, 0.1)], () => put(0, 0.5))
    s.behind([box], () => {
      put(-0.43, 0.1)
      put(0.43, 0.1)
    })
    s.shape(box)
    if (s.plain) return
    s.line(curve([[0.06, 0.88], [0.22, 1], [0.4, 0.94], [0.24, 0.84], [0.06, 0.88]]), 0.6)
    s.line(oval(0, -0.28, 0.9, 0.2, Math.PI, TURN, 24), 0.5)
    s.line(oval(0, -0.6, 0.845, 0.2, Math.PI, TURN, 24), 0.5)
    for (const y of [-0.57, -0.7]) for (const x of [-0.1, 0.1]) s.dot(x, y, 0.032)
  },

  /** 아르테미스: 보름달 앞을 뛰어넘는 뿔 달린 암사슴. 활은 그리지 않는다 */
  artemis(s) {
    s.shape(oval(0, 0.1, 0.86, 0.86))
    const low = (path: Point[]) => path.map(([x, y]): Point => [x, y - 0.02])
    s.solid(low([
      ...curve([[-0.62, 0.02], [-0.7, 0.12], [-0.6, 0.11], [-0.4, 0.16], [-0.05, 0.1], [0.2, 0.17], [0.32, 0.34], [0.4, 0.52], [0.46, 0.58], [0.58, 0.53], [0.74, 0.43], [0.71, 0.37], [0.54, 0.38], [0.48, 0.26], [0.42, 0.06], [0.34, -0.06]]),
      ...curve([[0.52, -0.02], [0.72, -0.12], [0.92, -0.03], [0.93, -0.07], [0.72, -0.2], [0.5, -0.13], [0.3, -0.14]]),
      ...curve([[0.44, -0.24], [0.62, -0.38], [0.8, -0.36], [0.62, -0.44], [0.4, -0.33], [0.18, -0.17], [-0.1, -0.12], [-0.32, -0.12]]),
      ...curve([[-0.52, -0.26], [-0.62, -0.42], [-0.92, -0.62], [-0.95, -0.59], [-0.7, -0.4], [-0.64, -0.24], [-0.62, -0.1]]),
      ...curve([[-0.72, -0.2], [-0.86, -0.32], [-1, -0.36], [-1, -0.32], [-0.84, -0.24], [-0.74, -0.1], [-0.62, 0.02]]),
    ]))
    const antlers: [Point[], number][] = [
      [[[0.44, 0.56], [0.34, 0.74], [0.38, 0.94]], 0.6],
      [[[0.37, 0.7], [0.22, 0.78]], 0.45],
      [[[0.36, 0.82], [0.24, 0.94]], 0.45],
      [[[0.47, 0.57], [0.5, 0.74], [0.6, 0.9]], 0.6],
      [[[0.5, 0.72], [0.62, 0.74]], 0.45],
      [[[0.38, 0.52], [0.26, 0.54]], 0.8],
    ]
    for (const [path, width] of antlers) s.line(low(curve(path)), width)
    if (s.plain) return
    for (const [x, y, r] of [[-0.4, 0.56, 0.13], [-0.1, 0.74, 0.07], [-0.14, 0.44, 0.05], [0.26, -0.56, 0.08], [-0.12, -0.52, 0.13]] as const) s.line(oval(x, y, r, r * 0.82), 0.4, true)
  },

  /** 슬레이프니르: 다리가 여덟인 말 */
  sleipnir(s) {
    const { fine } = s
    /** 다리와, 발굽이 놓인 쪽 */
    const legs: [Point[], number][] = [
      [[[0.48, 0.04], [0.8, 0.08], [0.99, -0.12]], 1],
      [[[0.44, -0.04], [0.76, -0.16], [0.9, -0.46]], 1],
      [[[0.36, -0.08], [0.6, -0.38], [0.58, -0.78]], 1],
      [[[0.24, -0.1], [0.34, -0.5], [0.16, -0.84]], -1],
      [[[-0.3, -0.06], [-0.12, -0.44], [-0.2, -0.84]], 1],
      [[[-0.42, -0.08], [-0.38, -0.48], [-0.56, -0.82]], -1],
      [[[-0.56, -0.06], [-0.66, -0.38], [-0.9, -0.62]], -1],
      [[[-0.62, 0.02], [-0.84, -0.14], [-1.02, -0.32]], -0.8],
    ]
    for (const [leg, side] of legs) {
      const [x, y] = leg[2]!
      s.line(curve(leg), fine ? 1.05 : 0.72)
      s.line([[x, y], [x + side * 0.075, y - 0.03]], fine ? 1.45 : 0.9)
    }
    s.shape(curve([[-0.62, 0.2], [-0.4, 0.32], [-0.1, 0.24], [0.14, 0.3], [0.32, 0.52], [0.46, 0.8], [0.55, 0.92], [0.58, 0.8], [0.72, 0.68], [0.95, 0.46], [0.9, 0.35], [0.76, 0.38], [0.62, 0.44], [0.56, 0.26], [0.5, 0.02], [0.34, -0.12], [0.02, -0.14], [-0.3, -0.08], [-0.56, -0.1], [-0.7, 0.04], [-0.62, 0.2]]))
    s.line(curve([[-0.64, 0.16], [-0.84, 0.34], [-0.98, 0.26], [-1.02, 0.08]]), 1.1)
    if (s.plain) return
    s.line(curve([[-0.66, 0.1], [-0.8, 0.22], [-0.88, 0.14]]), 0.6)
    s.dot(0.66, 0.62, 0.035)
    for (let i = 0; i < 5; i += fine ? 1 : 2) {
      const [x, y] = [0.46 - i * 0.075, 0.8 - i * 0.11]
      s.line(curve([[x, y], [x - 0.14, y + 0.07], [x - 0.27, y - 0.01 + 0.03 * i]]), 0.65)
    }
    s.line(curve([[-0.44, 0.18], [-0.34, 0.06], [-0.42, -0.02]]), 0.45)
    s.line(curve([[0.24, 0.24], [0.34, 0.08], [0.26, -0.02]]), 0.45)
  },

  /** 헤르메스: 끈 달린 샌들 한 켤레를 위에서 본 것. 발목 바깥에 작은 날개. 옆에서 본 날개 발은 이름난 상표와 같아서 쓰지 않는다 */
  hermes(s) {
    const [cos, sin] = [Math.cos(0.09), Math.sin(0.09)]
    for (const side of [-1, 1]) {
      const foot = (path: Point[]) => path.map(([x, y]): Point => [side * (0.375 + (x * cos + y * sin) * 0.94), (y * cos - x * sin) * 0.98])
      s.shape(foot([
        ...curve([[0.18, -0.26], [0.4, -0.12], [0.6, 0.1], [0.74, 0.18]]),
        ...curve([[0.74, 0.18], [0.8, 0.08], [0.76, -0.08], [0.64, -0.2]]),
        ...curve([[0.64, -0.2], [0.76, -0.22], [0.74, -0.38], [0.58, -0.46]]),
        ...curve([[0.58, -0.46], [0.62, -0.58], [0.44, -0.66], [0.18, -0.62]]),
      ]), 0.85, false)
      s.shape(foot(curve([[0.02, 0.98], [0.2, 0.92], [0.31, 0.68], [0.31, 0.38], [0.23, 0.06], [0.2, -0.26], [0.23, -0.58], [0.15, -0.86], [-0.02, -0.95], [-0.19, -0.86], [-0.25, -0.58], [-0.21, -0.26], [-0.23, 0.06], [-0.29, 0.38], [-0.27, 0.68], [-0.15, 0.92]], true)))
      if (s.plain) continue
      const strap = (path: Point[], width: number) => s.line(foot(curve(path)), width)
      strap([[-0.28, 0.24], [-0.17, 0.46], [-0.04, 0.68]], s.fine ? 1.1 : 0.95)
      strap([[0.29, 0.24], [0.13, 0.46], [-0.04, 0.68]], s.fine ? 1.1 : 0.95)
      strap([[-0.23, -0.4], [-0.01, -0.24], [0.22, -0.4]], s.fine ? 0.9 : 0.8)
      if (s.fine) strap([[-0.22, 0], [0, 0.1], [0.22, 0]], 0.8)
    }
  },

  /** 쇠장갑(야른그레이프르): 넓은 소맷부리에 마디마다 쇠판을 댄 왼손의 손등. 엄지가 옆으로 벌어졌다 */
  gloves(s) {
    /** 손가락마다 뿌리, 끝, 굵기의 반 */
    const fingers: [number, number, number, number, number][] = [[-0.42, 0.1, -0.6, 0.62, 0.115], [-0.16, 0.18, -0.21, 0.9, 0.125], [0.12, 0.18, 0.16, 0.94, 0.125], [0.38, 0.08, 0.5, 0.7, 0.115]]
    /** 손가락을 따라 t (0 뿌리 ~ 1 끝), 옆으로 k (-1~1) */
    const on = ([x0, y0, x1, y1, w]: (typeof fingers)[number]) => {
      const l = Math.hypot(x1 - x0, y1 - y0)
      return (t: number, k: number): Point => [x0 + (x1 - x0) * t + ((y1 - y0) / l) * k * w, y0 + (y1 - y0) * t - ((x1 - x0) / l) * k * w]
    }
    const palm: Point[] = [[-0.55, 0.12], [-0.3, 0.22], [0, 0.26], [0.28, 0.22], [0.52, 0.08], [0.54, -0.2], [0.4, -0.44], [-0.38, -0.44], [-0.54, -0.18]]
    s.behind([palm], () => {
      for (const f of fingers) {
        const p = on(f)
        s.shape([p(0, -1), p(0.86, -1), ...curve([p(0.86, -1), p(0.98, -0.62), p(1.03, 0), p(0.98, 0.62), p(0.86, 1)]), p(0, 1)], 1, false)
      }
      s.shape(curve([[0.46, -0.36], [0.7, -0.2], [0.86, 0.02], [0.98, 0.18], [1.06, 0.12], [1.04, -0.04], [0.9, -0.3], [0.7, -0.5], [0.46, -0.56]]), 1, false)
    })
    s.shape(palm)
    s.shape([[-0.42, -0.46], [0.44, -0.46], [0.66, -0.94], [0.3, -1], [-0.28, -1], [-0.64, -0.94]])
    if (s.plain) return
    for (const f of fingers) for (const t of [0.42, 0.72]) s.line([on(f)(t, -0.8), on(f)(t + 0.05, 0), on(f)(t, 0.8)], 0.6)
    s.line(curve([[-0.5, -0.02], [-0.2, 0.06], [0.2, 0.06], [0.5, -0.04]]), 0.6)
    s.line(curve([[-0.48, -0.22], [-0.2, -0.16], [0.2, -0.16], [0.48, -0.24]]), 0.6)
    s.line([[0.84, -0.14], [0.94, -0.08]], 0.6)
    s.line([[-0.52, -0.7], [0.54, -0.7]], 0.6)
    for (const x of [-0.36, -0.12, 0.12, 0.36]) s.dot(x, -0.85, 0.042)
  },

  /** 염소 수레: 뿔이 말린 염소가 살 여섯짜리 바퀴의 수레를 끈다 */
  chariot(s) {
    const { fine } = s
    s.line([[-0.24, 0.1], [0.16, 0.04]], 0.9)
    const legs: Point[][] = fine
      ? [[[0.12, -0.12], [0.06, -0.42], [-0.06, -0.74]], [[0.24, -0.16], [0.32, -0.46], [0.24, -0.76]], [[0.58, -0.14], [0.6, -0.46], [0.48, -0.74]], [[0.68, -0.08], [0.86, -0.3], [0.96, -0.62]]]
      : [[[0.16, -0.12], [0.18, -0.42], [0.1, -0.74]], [[0.64, -0.1], [0.72, -0.42], [0.82, -0.72]]]
    for (const leg of legs) s.line(curve(leg), 1.1)
    s.shape(curve([[0.06, 0.12], [0.3, 0.16], [0.52, 0.18], [0.62, 0.36], [0.7, 0.52], [0.82, 0.52], [1.02, 0.34], [0.99, 0.26], [0.86, 0.28], [0.8, 0.16], [0.74, -0.06], [0.56, -0.18], [0.22, -0.18], [0.04, -0.06]], true))
    s.line(curve([[0.72, 0.52], [0.62, 0.74], [0.42, 0.78], [0.32, 0.62], [0.4, 0.48], [0.5, 0.54]]), 1.1)
    if (!s.plain) {
      s.dot(0.84, 0.41, 0.034)
      s.line(curve([[0.92, 0.26], [0.92, 0.12], [0.86, 0.04]]), 0.7)
      s.line(curve([[0.06, 0.08], [-0.02, 0.2], [0.02, 0.28]]), 0.8)
    }
    s.shape([
      ...curve([[-1.02, 0.52], [-0.98, 0.26], [-0.9, 0.02]]),
      ...curve([[-0.24, 0.02], [-0.2, 0.3], [-0.1, 0.5]]),
      ...curve([[-0.1, 0.5], [-0.34, 0.34], [-0.62, 0.32], [-1.02, 0.52]]),
    ])
    const [x, y] = [-0.62, -0.34]
    s.shape(oval(x, y, 0.4, 0.4), 1.1)
    if (s.plain) return
    const spokes = fine ? 6 : 4
    for (let i = 0; i < spokes; i++) {
      const a = (i * TURN) / spokes + (fine ? 0.26 : 0.785)
      s.line([[x + Math.cos(a) * 0.09, y + Math.sin(a) * 0.09], [x + Math.cos(a) * 0.36, y + Math.sin(a) * 0.36]], 0.65)
    }
    s.dot(x, y, 0.085)
    if (fine) s.line(curve([[-0.94, 0.2], [-0.6, 0.16], [-0.24, 0.2]]), 0.55)
  },

  /** 낚싯바늘: 히미르의 뱃전에서 던진 굵은 갈고리와 미늘, 귀에 묶은 꼰 줄 */
  hook(s) {
    const rope = curve([[0.3, 0.76], [0.2, 0.96], [-0.06, 1], [-0.3, 0.84], [-0.56, 0.74], [-0.84, 0.86], [-1.02, 1]])
    if (s.plain) s.line(rope, 1.8)
    else for (const side of [1, -1]) s.line(beside(rope, (i) => side * 0.052 * Math.sin(i * 0.72)), 0.72)
    // 허리는 굵고 끝으로 갈수록 가늘다
    const bend = curve([[0.3, 0.52], [0.3, 0.1], [0.3, -0.28], [0.16, -0.6], [-0.16, -0.72], [-0.46, -0.56], [-0.58, -0.26], [-0.6, -0.04]])
    const side = (k: number) => beside(bend, (_, t) => k * 0.115 * (t < 0.72 ? 1 : 1 - ((t - 0.72) / 0.28) * 0.62))
    s.shape([...side(1), [-0.62, 0.02], [-0.66, 0.22], [-0.5, 0.06], [-0.24, -0.16], [-0.5, -0.12], ...side(-1).reverse().slice(3)])
    s.line(oval(0.3, 0.64, 0.15, 0.14), 1.05, true)
    if (s.plain) return
    for (const y of [0.4, 0.3, 0.2]) s.line([[0.17, y - 0.03], [0.43, y + 0.03]], 0.6)
    s.line(curve([[0.3, 0.02], [0.3, -0.26], [0.18, -0.5], [-0.1, -0.62], [-0.34, -0.54]]), 0.4)
  },

  /** 니케: 뒤로 쓸린 날개 하나. 굽은 어깨에서 긴 깃 다섯이 층층이 겹쳐 뻗고, 위의 것일수록 길다. 신발에 달린 작은 날개와 달리 날개 하나로 자리가 꽉 찬다 */
  nike(s) {
    /** 깃 하나: 뿌리 · 허리 · 끝을 지나는 휜 잎. 끝이 둥글게 맺힌다 */
    const quill = (a: Point, b: Point, c: Point, w: number) => {
      const mid = curve([a, b, c], false, 12)
      const half = (_: number, t: number) => w * (1 - (Math.max(0, t - 0.45) / 0.55) ** 2) ** 0.7
      return [...beside(mid, half), ...beside(mid, (i, t) => -half(i, t)).reverse()]
    }
    const long = [
      quill([-0.5, 0.68], [0.3, 0.86], [1.09, 0.56], 0.165),
      quill([-0.5, 0.42], [0.3, 0.58], [1.01, 0.14], 0.19),
      quill([-0.54, 0.17], [0.2, 0.26], [0.81, -0.26], 0.19),
      quill([-0.6, -0.08], [0.06, -0.06], [0.52, -0.6], 0.185),
      quill([-0.66, -0.32], [-0.14, -0.38], [0.17, -0.89], 0.175),
    ]
    // 어깨: 앞날을 따라 굽은 좁은 덩이. 뒤쪽 가장자리가 깃 다섯에 맞춰 물결친다
    const mass = [
      ...curve([[-0.58, -0.94], [-0.84, -0.66], [-0.99, -0.2], [-0.97, 0.28], [-0.78, 0.68], [-0.42, 0.92], [0.04, 0.98]]),
      ...curve([[0.04, 0.98], [0.12, 0.84], [0.04, 0.72], [-0.1, 0.7]]).slice(1),
      ...curve([[-0.1, 0.7], [-0.04, 0.54], [-0.12, 0.42], [-0.26, 0.4]]).slice(1),
      ...curve([[-0.26, 0.4], [-0.2, 0.22], [-0.28, 0.1], [-0.41, 0.09]]).slice(1),
      ...curve([[-0.41, 0.09], [-0.36, -0.1], [-0.43, -0.22], [-0.54, -0.24]]).slice(1),
      ...curve([[-0.54, -0.24], [-0.48, -0.5], [-0.5, -0.76], [-0.58, -0.94]]).slice(1),
    ]
    for (let i = long.length - 1; i >= 0; i--) s.behind([mass, ...long.slice(0, i)], () => s.shape(long[i]!))
    s.shape(mass)
    if (s.plain || s.tiny) return
    // 어깨의 작은 깃
    for (const [x, y] of [[-0.4, 0.62], [-0.58, 0.33], [-0.71, 0.02], [-0.76, -0.31]] as const) s.line(curve([[x - 0.02, y + 0.15], [x + 0.1, y + 0.08], [x + 0.09, y - 0.05], [x - 0.05, y - 0.09]]), 0.7)
    if (!s.fine) return
    // 긴 깃의 대
    const ribs: Point[][] = [
      [[0.36, 0.79], [0.6, 0.76], [0.84, 0.66]],
      [[0.34, 0.54], [0.54, 0.49], [0.74, 0.39]],
      [[0.2, 0.22], [0.4, 0.15], [0.59, 0.03]],
      [[0.04, -0.08], [0.22, -0.17], [0.38, -0.31]],
      [[-0.14, -0.4], [0, -0.48], [0.11, -0.61]],
    ]
    for (const rib of ribs) s.line(curve(rib), 0.4)
  },
}

export const EMBLEM_IDS = Object.keys(DRAW) as EmblemId[]

/** 문양의 획들, 뒤에 놓인 것부터. fine 이면 잔선까지, plain 이면 바깥 줄만, tiny 면 아주 작은 크기의 것 */
export function emblem(id: EmblemId, { fine = true, plain = false, tiny = false } = {}): readonly Stroke[] {
  const s = new Sketch(fine, plain, tiny && !plain)
  DRAW[id](s)
  return s.strokes
}

// ===== 캔버스에 그리기 =====
export interface Ink {
  /** 줄 빛깔 (없으면 그 문양의 빛깔) */
  color?: string
  /** 줄 굵기의 픽셀 (없으면 크기에 맞춘다: 작을수록 굵어진다) */
  width?: number
  /** 바탕 빛깔 (없으면 비운다) */
  fill?: string
  /** 바깥 줄만 */
  plain?: boolean
}
/** 줄이 문양의 크기에 견줘 이보다 굵으면 잔선을 줄이고, 이보다 더 굵으면 아주 작은 크기의 것을 그린다 */
const FINE = 0.095
const TINY = 0.15

/** 문양을 (x, y)를 가운데로 그린다. size 는 문양 가로의 반 (세로는 TALL 배) */
export function drawEmblem(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, id: EmblemId, x: number, y: number, size: number, ink: Ink = {}) {
  const { color = EMBLEM_COLOR[id], width = 1.4 + size * 0.06, fill, plain } = ink
  const trace = (path: readonly Point[], closed: boolean) => {
    path.forEach(([u, v], i) => (i ? g.lineTo(x + u * size, y - v * size * TALL) : g.moveTo(x + u * size, y - v * size * TALL)))
    if (closed) g.closePath()
  }
  for (const s of emblem(id, { fine: width / size < FINE, plain, tiny: width / size > TINY })) {
    if (s.kind === 'wash' && !fill) continue
    g.save()
    for (const front of s.behind) {
      g.beginPath()
      g.rect(x - size * 3, y - size * 3, size * 6, size * 6)
      trace(front, true)
      g.clip('evenodd')
    }
    g.beginPath()
    trace(s.path, s.closed)
    if (s.kind === 'line') {
      g.lineJoin = g.lineCap = 'round'
      g.strokeStyle = color
      g.lineWidth = width * s.width
      g.stroke()
    } else {
      g.fillStyle = s.kind === 'solid' ? color : fill!
      g.fill()
    }
    g.restore()
  }
}

/** 문양 하나만 든 투명한 정사각형 그림의 주소 (`<img>` 나 CSS 에). side 는 한 변의 픽셀: 촘촘한 화면이면 devicePixelRatio 를 곱해 준다 */
export function emblemUrl(id: EmblemId, side: number, ink?: Ink) {
  const c = document.createElement('canvas')
  c.width = c.height = side
  drawEmblem(c.getContext('2d')!, id, side / 2, side / 2, side * 0.4, ink)
  return c.toDataURL()
}
