import { Film, type Scene } from './film'
import { OTHERS, SCENES } from './scenes'
import { openShort } from './short'
import { Tape } from './tape'
import { WAYS } from './ways'

/** 성장 스토리보드를 찍는 페이지 (grow.html). 찍는 스크립트(scripts/grow-story.mjs)가 __film 을 부른다 */
const film = document.querySelector<HTMLCanvasElement>('#film')!
film.width = 1280
film.height = 720
const STEP = 1 / 60
const FPS = 30
/** 장면과 장면 사이가 어두워졌다 밝아지는 시간 (초) */
const DIP = 0.1

async function open() {
  await Promise.all(['600', '700'].map((w) => document.fonts.load(`${w} 20px Pretendard`, '레벨 묠니르 메긴교르드 아이기스 슬레이프니르 0123')))
  const f = await Film.open(document.createElement('canvas'), film)
  const g = film.getContext('2d')!
  const start = (s: Scene) => {
    f.extra = f.after = null
    f.play(s)
    f.aim()
  }
  /** 그리지 않고 장면의 시각 t 까지 나아간다 */
  const to = (t: number) => {
    while (f.t < t - 1e-6) {
      f.step(Math.min(STEP, t - f.t))
      f.aim()
    }
  }
  /** 한 화면의 가운데 절반 두 장을 어두운 띠로 나눠 붙인다 */
  const halves: HTMLCanvasElement[] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: 640, height: 720 }))
  const cut = (i: number) => {
    f.half = true
    f.draw()
    f.half = false
    halves[i]!.getContext('2d')!.drawImage(film, 320, 0, 640, 720, 0, 0, 640, 720)
  }
  const join = (parts: CanvasImageSource[]) => {
    g.drawImage(parts[0]!, 0, 0)
    g.drawImage(parts[1]!, 640, 0)
    g.fillStyle = '#05090f'
    g.fillRect(634, 0, 12, 720)
  }
  const all: Scene[] = [...SCENES]
  Object.assign(window, {
    __film: {
      f,
      names: SCENES.map((s) => s.name),
      stills: () => [...all.flatMap((s) => s.still.map(([no]) => no)), 15],
      /** 스토리보드의 no 번 그림 */
      still(no: number, when?: number) {
        if (no === 15) {
          OTHERS.forEach((s, i) => {
            start(s)
            to(when ?? s.still[0]![1])
            cut(i)
          })
          join(halves)
        } else {
          const s = all.find((o) => o.still.some(([n]) => n === no))!
          start(s)
          to(when ?? s.still.find(([n]) => n === no)![1])
          f.draw()
        }
        return film.toDataURL('image/jpeg', 0.93)
      },
      /** 장면 하나를 처음부터 끝까지 every 초마다 */
      strip(name: string, every: number) {
        const s = [...all, ...OTHERS, ...WAYS].find((o) => o.name === name)!
        const out: string[] = []
        const small = Object.assign(document.createElement('canvas'), { width: 426, height: 240 })
        start(s)
        for (let t = every / 2; t < s.long; t += every) {
          to(t)
          f.draw()
          small.getContext('2d')!.drawImage(film, 0, 0, 426, 240)
          out.push(small.toDataURL('image/jpeg', 0.85))
        }
        return out
      },
      /** 1~14번을 이은 영상 */
      async record(quality: number) {
        const tape = new Tape(film, quality, FPS)
        for (const [i, s] of all.entries()) {
          start(s)
          const n = Math.round(s.long * FPS)
          for (let k = 0; k < n; k++) {
            to(k / FPS)
            const [a, b] = [k / FPS, (n - k) / FPS]
            f.view.black = Math.max(0, i || a > 0 ? 1 - a / DIP : 1 - a / DIP, i < all.length - 1 ? 1 - b / DIP : 0) * 0.85
            f.draw()
            // 새 장면의 첫 장과, 다 밝아진 장은 온 그림으로 담는다
            await tape.take(k === 0 || k === 3)
          }
        }
        return tape.done()
      },
      /** 싸우는 법 하나의 영상 (ways.ts) */
      async way(name: string, quality: number) {
        const s = WAYS.find((o) => o.name === name)!
        const tape = new Tape(film, quality, FPS)
        start(s)
        for (let k = 0; k < Math.round(s.long * FPS); k++) {
          to(k / FPS)
          f.draw()
          await tape.take()
        }
        return tape.done()
      },
      /** 장면의 시각 t 의 그림 */
      at(name: string, t: number) {
        start([...all, ...OTHERS, ...WAYS].find((o) => o.name === name)!)
        to(t)
        f.draw()
        return film.toDataURL('image/jpeg', 0.93)
      },
      /** 15번: 두 판을 나란히 놓은 짧은 영상 */
      async pair(quality: number) {
        const n = Math.round(OTHERS[0].long * FPS)
        const shots: Blob[][] = []
        for (const [i, s] of OTHERS.entries()) {
          start(s)
          shots.push([])
          for (let k = 0; k < n; k++) {
            to(k / FPS)
            cut(i)
            shots[i]!.push(await new Promise<Blob>((ok) => halves[i]!.toBlob((b) => ok(b!), 'image/jpeg', 0.96)))
          }
        }
        const tape = new Tape(film, quality, FPS)
        for (let k = 0; k < n; k++) {
          const parts = await Promise.all(shots.map((s) => createImageBitmap(s[k]!)))
          join(parts)
          for (const p of parts) p.close()
          await tape.take()
        }
        return tape.done()
      },
    },
  })
  document.title = 'ok'
}
// 휴대폰 크기의 짧은 영상 넷은 스토리보드를 세우지 않고 데모의 부품만으로 찍는다 (short.ts)
;(new URLSearchParams(location.search).has('short') ? openShort(film) : open()).catch((e) => {
  console.error(e)
  document.title = 'bad'
})
