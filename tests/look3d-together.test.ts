import type { InstancedBufferGeometry } from 'three'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Audio } from '../src/audio/audio'
import type { Run, RunEvent } from '../src/game/run'
import type { ShardId } from '../src/game/shards'
import type { BookMenu } from '../src/look3d/book-menu'
import type { Guide } from '../src/look3d/guide'
import type { Land } from '../src/look3d/land'
import { Marks, rehearse } from '../src/look3d/marks'
import { Pick } from '../src/look3d/pick'
import { Governor } from '../src/look3d/quality'
import { crisp, Relics } from '../src/look3d/relics'
import { HELD, Night } from '../src/look3d/start'

/** 싸움을 떠나지 않는 봇은 알아볼 수 있는 걸음으로 바꿔 둔다: 어느 판이 그 봇으로 걷는지 본다 */
const STAY = { x: 9, y: 9 }
vi.mock('../src/dev/bot', async (real) => ({ ...(await real<typeof import('../src/dev/bot')>()), botStay: () => () => STAY }))

const files = import.meta.glob<string>('../src/look3d/*.ts', { query: '?raw', import: 'default', eager: true })
const source = (name: string) => files[`../src/look3d/${name}.ts`]!

// 글은 저절로 합쳐지지만 그대로 두면 어긋나는 데와, 두 갈래가 같은 자리를 고쳐 손으로 고른 데가 있다. 되돌리면 여기서 떨어진다
describe('갈래를 합치며 맞춘 줄', () => {
  // 내달리는 적은 떼에 파묻히지 않게 카메라 쪽으로 당겨 그리고(#305), 윤곽선은 적마다의 번호로 누가 앞인지 가린다(#303). 번호가 땅의 자리만 보면 뛰어오른 적과 그 몸에 덮인 떼 사이에 선이 서지 않는다
  it('카메라 쪽으로 당겨 그린 적은 윤곽선의 앞뒤 차례도 그만큼 앞선다', () => {
    const rule = /vWho = ([^;]+);/.exec(source('draw'))![1]!
    const js = rule.replaceAll('instanceMatrix[3].z', 'z').replaceAll('instanceMatrix[0][3]', 'ahead').replaceAll('tint.w', 'own').replaceAll('act.w', '0.')
    const who = new Function('z', 'ahead', 'own', 'uMid', 'floor', 'smoothstep', `return ${js}`) as (...x: unknown[]) => number
    const at = (z: number, ahead: number, own: number) => who(z, ahead, own, 0, Math.floor, () => 0)
    for (const z of [-6, 0, 6])
      for (const own of [0, 0.5, 1]) {
        // 1미터 당겨 그리면 반 미터 앞에 선 떼까지 덮는다
        expect(at(z, 1, own), `${z} ${own}`).toBeGreaterThan(at(z + 0.5, 0, own))
        expect(at(z, 0, own), `${z} ${own}`).toBeLessThan(at(z + 0.5, 0, own))
      }
  })

  // 맞음은 날이 적에게 닿아 보일 때까지 미뤄 보인다(#296). 규칙의 사건을 그대로 받으면 이둔의 별과 벼락의 자국(#297)이 칼보다 먼저 뜬다
  it('유물과 신의 빛은 날이 닿아 보일 때의 사건을 받는다', () => {
    const given = [...source('night').matchAll(/\b(gods|fists|relics)\??\.update\(run, ([\w.]+), /g)].map(([, who, what]) => [who, what])
    expect(given).toEqual([['gods', 'feel.shown'], ['fists', 'feel.shown'], ['relics', 'feel.shown']])
  })

  // 빈손의 데모에는 책의 규칙(run.fist)이 없다. 그때도 만들면 판 셋을 그래픽 카드에 더 올린다. 데우기(warm)보다 늦으면 처음 터지는 순간에 셈을 옮긴다 (#382)
  it('주먹의 빛은 책을 든 판에만, 셈을 데우기 전에 만들고, 신의 빛까지 옮긴 셈으로 한 장 그려 본다', () => {
    const night = source('night')
    const made = [...night.matchAll(/^.*new FistLight\(.*$/gm)]
    expect(made.map(([line]) => line!.trim())).toEqual(['const fists = run.fist && new FistLight(painter, land)'])
    expect(made[0]!.index).toBeLessThan(night.indexOf('painter.warm('))
    // 신의 빛을 옮기면(ripen) 셈이 통째로 바뀐다: 그보다 먼저 그려 본 것은 헛일이다
    expect(night).toContain('painter.ripen()).then(() => fists && practice(fists))')
  })

  // 잇지 않으면 몸은 날아가는데 벼락과 별과 숫자는 땅에 남는다 (#382)
  it('떠 있는 높이는 그려진 몸의 것을 주먹의 빛과 맞은 티가 함께 쓴다', () => {
    expect(source('night')).toContain('if (fists) fists.high = feel.high = troupe.high')
  })

  // 다시 일어서면 화면이 성소로 옮겨 간다. 앞 목숨의 벼락과 고리가 남아 있으면 그 화면의 빈 땅에 뜬다. 인트로의 무대가 없는 판에서도 걷는다 (#382)
  it('다시 일어서면 주먹의 남은 빛을 그 걸음에, 새 사건을 받기 전에 걷는다', () => {
    const lines = source('night').split('\n')
    const find = (what: string) => {
      const at = lines.flatMap((l, i) => (l.includes(what) ? [i] : []))
      expect(at, what).toHaveLength(1)
      return at[0]!
    }
    const [step, clear, update] = [find('night.step(h,'), find('fists?.clear()'), find('fists?.update(')]
    expect(lines[clear]!.trim()).toBe("if (events.some((e) => e.type === 'revive')) fists?.clear()")
    expect(step < clear && clear < update).toBe(true)
    // 무대가 있을 때만 도는 줄 안에 들어 있지 않다
    const indent = (i: number) => /^ */.exec(lines[i]!)![0].length
    expect([indent(clear), indent(update)]).toEqual([indent(step), indent(step)])
  })

  describe('책을 꽂고 시작한 판 (Start.book)', () => {
    const DT = 1 / 60
    const open = (book?: ShardId[]) => {
      let s = 7
      return new Night(() => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, book ? { book, endless: true } : {})
    }

    // 정예가 떨군 옛 유물을 그 걸음에 주우면 규칙은 주웠다고 알린 다음에야 시작 상태가 거둔다: 그대로 넘기면 화면에 유물의 빛기둥이 선다 (#382)
    it('옛 유물을 주웠다는 말이 나가지 않는다. 책 없는 판에서는 나간다', () => {
      const told = (night: Night) => {
        night.run.pickQueue.push('elite')
        return night.step(DT, { x: 0, y: 0 }).map((e) => e.type)
      }
      expect(told(open())).toContain('relicFound')
      for (const book of [[], ['mjolnir']] as ShardId[][]) expect(told(open(book)), `${book}`).not.toContain('relicFound')
    })

    it('봇은 책을 들었거나 자라는 판에서만 싸움을 떠나지 않는 걸음(botStay)으로 걷는다', () => {
      expect(open(['aegis']).botMove()).toEqual(STAY)
      expect(open([]).botMove()).toEqual(STAY)
      expect(new Night(undefined, { grow: true }).botMove()).toEqual(STAY)
      expect(open().botMove()).not.toEqual(STAY)
    })
  })

  // 유물을 줍고 고르는 동안(night.still)과 힘을 얻는 순간(rite)에는 세상이 멈춰 한 장이 가볍다. 화질 조절기(#285)가 그것까지 재면 넉넉한 줄 알고 크기를 올려 두어, 돌아온 싸움을 버거운 크기로 7초 넘게 한다
  it('세상이 멈춘 동안에는 화질을 재지 않는다: 고르고 돌아온 싸움이 버거운 크기로 이어지지 않는다', () => {
    const lines = source('night').split('\n').filter((l) => l.includes('governor.feed('))
    expect(lines).toHaveLength(1)
    const tick = new Function('night', 'governor', 'painter', 'gap', 'rite', 'waiting', 'busy', 'gold', lines[0]!)
    // 뒤에서 빚거나 옮기느라 끊긴 장도 재지 않는다
    const fed = ({ still = false, rite = 0, waiting = false, busy = false, gold = 'yes' }) => {
      let n = 0
      tick({ still }, { feed: () => void n++ }, null, 16, rite, waiting, busy, gold)
      return n
    }
    expect([fed({}), fed({ gold: 'no' })]).toEqual([1, 1])
    expect([fed({ still: true }), fed({ rite: 0.1 }), fed({ waiting: true }), fed({ busy: true }), fed({ gold: 'soon' })]).toEqual([0, 0, 0, 0, 0])
    const beat = 1000 / 60
    let [worst, apart] = [0, 0]
    // 1배로는 버겁고, 한 칸이나 두 칸 줄이면 넉넉한 기기 (싸움의 한 장에 드는 ms)
    for (const cost of [(s: number) => 9 + 10 * s * s, (s: number) => 6 + 18 * s * s])
      for (let fight = 6; fight <= 60; fight += 6)
        for (let stop = 1; stop <= 40; stop += 3) {
          const governor = new Governor()
          const painter = { scale: 1, rescale: (s: number) => void (painter.scale = s) }
          let debt = 0
          /** secs 초를 그리고, 그 가운데 버거운 크기로 그린 시간을 돌려준다 (초). 멈춘 장은 싸움의 0.55배, 힘을 얻는 순간의 장은 빛이 있어 0.9배 무겁다고 친다 */
          const play = (secs: number, { still = false, rite = 0 } = {}) => {
            let hard = 0
            for (let t = 0; t < secs; ) {
              const load = cost(painter.scale) * (still ? 0.55 : rite ? 0.9 : 1)
              debt = Math.max(0, debt + load - beat)
              const missed = Math.floor(debt / beat)
              debt -= missed * beat
              t += (beat * (1 + missed)) / 1000
              if (load > 18.5) hard += (beat * (1 + missed)) / 1000
              tick({ still }, governor, painter, beat * (1 + missed), rite, false, false, 'yes')
              // 멈춘 동안 조절기만 크기를 바꾸고 그림은 그대로 두면, 그 뒤로는 그리지 않는 크기를 잰다
              if (painter.scale !== governor.scale) apart++
            }
            return hard
          }
          play(fight)
          play(stop, { still: true })
          play(1.25, { rite: 1 })
          worst = Math.max(worst, play(12))
        }
    expect(apart).toBe(0)
    // 가끔 올려 보는 것은 남는다: 줄이 없으면 7초를 넘는다
    expect(worst).toBeLessThan(1.5)
  })

  // 힘의 빛을 powers.ts 로 옮기며 여러 줄을 지운 바로 그 자리에(#297) 책에 앉히는 줄이 있다(#302). 함께 지워지면 새겨지는 순간에 칸이 아직 없어 번쩍이지 않는다
  it('책에 새로 새겨지는 유물은 그 순간에 번쩍인다', () => {
    let lit = 0
    // 문양의 칸은 문서에 놓인다: 무엇을 시켜도 받아 주는 빈 문서를 준다
    const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'animate' ? () => lit++ : blank), set: () => true, apply: () => blank })
    vi.stubGlobal('document', { createElement: () => blank })
    vi.stubGlobal('devicePixelRatio', 1)
    onTestFinished(() => void vi.unstubAllGlobals())
    const relics = new Relics({} as Land, blank as HTMLElement, { put() {} } as unknown as BookMenu)
    const run = { classes: [], slotted: () => ['mjolnir'], relics: { mjolnir: 1 } } as unknown as Run
    relics.update(run, [{ type: 'relic', id: 'mjolnir', level: 1 } as RunEvent], 1 / 60)
    expect(lit).toBe(1)
  })

  // 셈을 옮겨 두기만 해서는 모자라다. 인트로에서 주인공이 일어서며 그늘을 처음 그리는 장에 그래픽 카드가 0.1~0.3초 멎었다(#343)
  it('얼굴을 고르는 동안 빛과 그늘의 묶음 셋을 모두 한 번 그려 보고 치운다', () => {
    const lights = { shade: new Marks(false, 8, 3), ground: new Marks(true, 8, 4), air: new Marks(false, 8, 5) }
    const drawn: string[][] = []
    rehearse(lights, 15, -1, () => {
      const shown = Object.entries(lights).filter(([, { mesh }]) => {
        const { instanceCount, attributes: { box, hue } } = mesh.geometry as InstancedBufferGeometry
        return mesh.visible && instanceCount === 1 && box!.getZ(0) * box!.getW(0) * hue!.getW(0) > 0
      })
      drawn.push(shown.map(([k]) => k))
    })
    expect(drawn).toEqual([['shade', 'ground', 'air']])
    expect(Object.values(lights).map((m) => m.mesh.visible)).toEqual([false, false, false])
    // 셈을 다 맡긴 바로 뒤, 화면이 덮여 있는 인트로에서만 한다
    expect(files['../src/look3d/night.ts']).toMatch(/void warm\.then\(\(\) => \{\s*(?:\/\/.*\s*)?if \(intro\) rehearse\(lights, eye\.x, eye\.z, \(\) => painter\.draw\(eye\.x, eye\.z\)\)/)
  })

  // 칸이 처음 새겨질 때 브라우저가 문양을 굽고 칠할 셈을 옮기느라 화면이 0.1~0.5초 멎었다(#329): 검은 화면 뒤에서 한 번 겪어 둔다
  it('검은 화면 동안 책에 첫 유물 셋을 미리 새겨 보고, 걷히기 전에 치운다. 진짜로 얻으면 같은 자리에 새 칸이 번쩍이며 앉고, 문양은 다시 굽지 않는다', () => {
    const made: { tag: string; className: string; wait: string; lit: number[]; gone: number }[] = []
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        const own = { tag, className: '', wait: '', lit: [] as number[], gone: 0 }
        const it: unknown = new Proxy(() => {}, {
          get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'animate' ? (_: unknown, { iterations = 1 }: KeyframeAnimationOptions) => own.lit.push(iterations) : k === 'remove' ? () => own.gone++ : it),
          set: (_, k, v) => ((k === 'className' && (own.className = v as string)), (k === 'animationDelay' && (own.wait = v as string)), true),
          apply: () => it,
        })
        made.push(own)
        return it
      },
    })
    // 구운 문양은 크기마다 남는다: 다른 시험이 굽지 않는 크기로 센다
    vi.stubGlobal('devicePixelRatio', 2.5)
    onTestFinished(() => void vi.unstubAllGlobals())
    const cells = () => made.filter((e) => e.className === 'cell').map(({ lit, gone }) => [lit, gone])
    const drawn = () => made.filter((e) => e.tag === 'canvas').length
    const seats: number[] = []
    const relics = new Relics({} as Land, {} as HTMLElement, { put: (seat: number) => void seats.push(seat) } as unknown as BookMenu)
    relics.rehearse(HELD)
    // 번쩍임이 있고 없고에 따라 칠하는 셈이 달라서, 하나는 번쩍임 없이 앉힌다. 걷힐 때까지 되풀이하면 숲이 늦게 서므로 두 번에서 멈춘다
    expect(cells()).toEqual([[[], 0], [[2], 0], [[2], 0]])
    expect(new Set(made.filter((e) => e.className === 'cell').map((e) => e.wait)).size).toBe(3)
    expect(drawn()).toBe(3)
    relics.rehearse([])
    expect(cells()).toEqual([[[], 1], [[2], 1], [[2], 1]])
    const run = { classes: [], slotted: () => HELD.map(([id]) => id), relics: Object.fromEntries(HELD) } as unknown as Run
    relics.update(run, HELD.map(([id, level]) => ({ type: 'relic', id, level }) as RunEvent), 1 / 60)
    expect(cells().slice(3)).toEqual([[[1], 0], [[1], 0], [[1], 0]])
    expect(seats).toHaveLength(6)
    expect(seats.slice(3)).toEqual(seats.slice(0, 3))
    expect(drawn()).toBe(3)
  })

  it('구운 문양은 크기마다 따로 둔다: 책의 작은 그림이 고르는 창에 늘어나지 않는다', () => {
    let baked = 0
    vi.stubGlobal('document', {
      createElement: () => {
        const own = { width: 0 }
        const it: unknown = new Proxy(() => {}, {
          get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'toDataURL' ? () => (baked++, `${own.width}px`) : k === 'width' ? own.width : it),
          set: (_, k, v) => ((k === 'width' && (own.width = v as number)), true),
          apply: () => it,
        })
        return it
      },
    })
    vi.stubGlobal('devicePixelRatio', 1)
    onTestFinished(() => void vi.unstubAllGlobals())
    expect([crisp('idun', 38), crisp('idun', 96), crisp('idun', 38), crisp('idun', 96)]).toEqual(['38px', '96px', '38px', '96px'])
    expect(baked).toBe(2)
  })

  // 끝 화면이 처음 뜰 때 문양 넷을 굽고 칠할 셈을 옮기느라 화면이 0.1초 넘게 두 번 멎었다(#332)
  it('검은 화면 동안 이긴 끝을 미리 그려 보고 치운다. 진짜로 이기면 문양을 다시 굽지 않고, 적는 숫자는 그 판의 것이다', () => {
    let [page, canvases, inert, removed] = ['', 0, false, 0]
    const blank: unknown = new Proxy(() => {}, {
      get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'remove' ? () => removed++ : blank),
      set: (_, k, v) => ((k === 'innerHTML' && (page = v as string), k === 'inert' && (inert = v as boolean)), true),
      apply: () => blank,
    })
    vi.stubGlobal('document', { createElement: (tag: string) => (tag === 'canvas' && canvases++, blank), querySelector: () => blank, body: blank })
    for (const [name, what] of Object.entries({ addEventListener: () => {}, innerWidth: 390, innerHeight: 844, devicePixelRatio: 2.25 })) vi.stubGlobal(name, what)
    onTestFinished(() => void vi.unstubAllGlobals())
    const heard: string[] = []
    // 그려 볼 때는 유물도 셈도 아직 없다
    const night = { run: { thor: { relic: null as string | null }, down: 0 }, tally: { t: 0, kills: 0, calls: 0 }, tried: new Set<string>(), asking: null, over: null as string | null }
    const pick = new Pick(night as unknown as Night, { play: (cue: string) => heard.push(cue) } as unknown as Audio, false)
    pick.rehearse(true)
    expect([canvases, inert, page.match(/<img/g)?.length]).toEqual([4, true, 4])
    pick.rehearse(false)
    expect([inert, removed]).toEqual([false, 1])
    pick.update(1 / 60)
    page = ''
    Object.assign(night, { over: 'thor', tally: { t: 83, kills: 41, calls: 5 }, tried: new Set(['gloves', 'hook']) })
    night.run.thor.relic = 'gloves'
    pick.update(1 / 60)
    expect(canvases).toBe(4)
    expect([...page.matchAll(/([\d:]+)<\/span>/g)].map(([, n]) => n)).toEqual(['1:23', '41', '5'])
    expect(heard).toEqual([])
  })

  it('창에서 유물을 고르면 누를 때 새겨지는 소리가 한 번 나고, 다시 뽑아도 난다. 창이 막 열렸을 때와 두 번째 누름에는 나지 않는다', () => {
    type Click = () => void
    /** 이 창에 놓인 단추들. 칸은 글로 놓이고, 다시 뽑기는 만들어서 붙는다 */
    let shown: Click[] = []
    const element = (): unknown => {
      let cards = 0
      const it: unknown = new Proxy(() => {}, {
        get: (_, k) => {
          if (k === Symbol.toPrimitive) return () => ''
          if (k === 'addEventListener') return (type: string, act: Click) => type === 'click' && shown.push(act)
          if (k === 'querySelectorAll') return () => Array.from({ length: cards }, element)
          return k === 'firstElementChild' ? wrap : it
        },
        set: (_, k, v) => ((k === 'innerHTML' && (cards = (v as string).split('<button').length - 1)), true),
        apply: () => it,
      })
      return it
    }
    const wrap = element()
    vi.stubGlobal('document', { createElement: element, body: element() })
    for (const [name, what] of Object.entries({ addEventListener: () => {}, innerWidth: 390, innerHeight: 844, devicePixelRatio: 1 })) vi.stubGlobal(name, what)
    onTestFinished(() => void vi.unstubAllGlobals())
    const heard: string[] = []
    const took: string[] = []
    const list = (...ids: string[]) => ids.map((id) => ({ id, level: 1, synergy: null }) as object)
    const night = { run: { relics: {}, rerolls: 1, pickFrom: 'elite', hasClass: () => false }, asking: list('mjolnir', 'idun'), over: null, rerollable: true, tried: new Set(), pick: (o: { id: string }) => took.push(o.id), reroll: () => !!(night.asking = list('idun', 'heal')) }
    const pick = new Pick(night as unknown as Night, { play: (cue: string) => heard.push(cue) } as unknown as Audio, false)
    /** 창을 새로 띄우고 0.5초 둔다. 뜨자마자 누른 것은 아무것도 하지 않는다 */
    const open = () => {
      shown = []
      pick.update(1 / 60)
      for (const press of shown) press()
      expect([heard, took]).toEqual([[], []])
      pick.update(0.5)
    }
    open()
    expect(shown).toHaveLength(3)
    shown[2]!()
    expect([heard.splice(0), took]).toEqual([['relic'], []])
    open()
    shown[1]!()
    shown[0]!()
    expect([heard.splice(0), took.splice(0)]).toEqual([['relic'], ['heal']])
    night.asking = [{ id: 'thor', thor: 'hook', level: 0, synergy: null }]
    open()
    shown[0]!()
    expect([heard, took]).toEqual([['relic'], ['thor']])
  })

  it('숲을 열지 못해 검은 막을 벌써 치웠으면 이긴 끝을 미리 그려 보지 않는다: 덮어 줄 것이 없다', () => {
    const made: string[] = []
    vi.stubGlobal('document', { createElement: (tag: string) => (made.push(tag), { setAttribute() {}, addEventListener() {} }), querySelector: () => null })
    vi.stubGlobal('addEventListener', () => {})
    onTestFinished(() => void vi.unstubAllGlobals())
    const pick = new Pick({} as Night, {} as Audio, false)
    const before = made.length
    pick.rehearse(true)
    expect(made.length).toBe(before)
  })

  // 0.9998 에 멈추면 막대와 책이 판 내내 층 하나를 더 거쳐 그려지고, 처음 맞을 때 그 셈을 옮기느라 또 멎었다(#329)
  it('다 떠오른 체력 막대는 꼭 1에서 멈춘다', async () => {
    const life = { opacity: '' }
    const blank = (style?: object): unknown => {
      let name = ''
      const it: unknown = new Proxy(() => {}, {
        get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'style' && name === 'life' ? life : style && k in style ? style[k as never] : it),
        set: (_, k, v) => ((k === 'className' && (name = v as string)), true),
        apply: () => it,
      })
      return it
    }
    vi.stubGlobal('document', { createElement: () => blank(), body: blank(), hasFocus: () => false })
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    vi.stubGlobal('devicePixelRatio', 1)
    vi.stubGlobal('DOMRect', class {})
    vi.stubGlobal('ResizeObserver', class { observe() {} })
    onTestFinished(() => void vi.unstubAllGlobals())
    // 불러오는 순간에 화면의 설정을 읽는다
    const { Hud } = await import('../src/look3d/hud')
    const hud = new Hud({ enabled: true } as Audio, {} as Guide)
    const seen: string[] = []
    for (const k of [0, 0.5, 0.99981, 1]) {
      hud.begin(k)
      seen.push(life.opacity)
    }
    expect(seen).toEqual(['0', '0.5', '1', '1'])
  })
})
