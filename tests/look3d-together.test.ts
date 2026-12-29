import type { InstancedBufferGeometry } from 'three'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Audio } from '../src/audio/audio'
import { FIST_GUESS } from '../src/data/fist'
import type { GrowNow } from '../src/game/fist-cue'
import type { Run, RunEvent } from '../src/game/run'
import type { ShardId } from '../src/game/shards'
import { opening } from '../src/look3d/address'
import type { BookMenu } from '../src/look3d/book-menu'
import { Growing, prepare, riteOf } from '../src/look3d/growing'
import type { Guide } from '../src/look3d/guide'
import type { Land } from '../src/look3d/land'
import { GODS, LastPages } from '../src/look3d/last-pages'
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

// 규칙과 그림은 저마다 제 시험이 있다. 여기서는 데모가 그 둘을 옳은 차례와 옳은 시간으로 잇는지만 본다 (#390)
describe('주소로 여는 판', () => {
  const open = (text: string) => opening(new URLSearchParams(text))
  const seats = (text: string) => open(`book=${text}`).start.book

  it('?book= 은 적힌 차례로 여섯까지, 한 유물은 셋까지만 꽂고 모르는 이름은 뺀다', () => {
    expect(seats('mjolnir,aegis')).toEqual(['mjolnir', 'aegis'])
    expect(seats('mjolnir,mjolnir,mjolnir,mjolnir,nike')).toEqual(['mjolnir', 'mjolnir', 'mjolnir', 'nike'])
    expect(seats('nike,mjolnir,sword,nike,mjolnir,aegis,hermes,megingjord')).toEqual(['nike', 'mjolnir', 'nike', 'mjolnir', 'aegis', 'hermes'])
    // 넘친 것은 자리를 세기 앞에 뺀다
    expect(seats('nike,nike,nike,nike,nike,aegis,aegis,aegis')).toEqual(['nike', 'nike', 'nike', 'aegis', 'aegis', 'aegis'])
    expect(seats('')).toEqual([])
  })
  it('책을 들고 열면 인트로도 끝도 없고, 유물의 빛을 그릴 채비를 먼저 마친다. 빈 책도 같다', () => {
    for (const text of ['book=mjolnir', 'book=', 'book=mjolnir&intro=bear', 'book=mjolnir&grow'])
      expect(open(text), text).toEqual({ heavy: false, intro: false, lit: true, start: { book: text.includes('mjolnir') ? ['mjolnir'] : [], endless: true } })
  })
  it('나머지 판은 그대로 열린다. ?thor 와 ?heavy 는 책과 자라는 판을 끈다', () => {
    // 주소를 안 붙이면 자라는 판이다 (#400)
    for (const text of ['', 'grow', 'intro=bear', 'autoplay']) expect(open(text), text).toEqual({ heavy: false, intro: true, lit: false, start: { grow: true, bear: true } })
    expect(open('intro=no')).toEqual({ heavy: false, intro: false, lit: false, start: { grow: true, bear: false } })
    expect(open('grow&intro=no')).toEqual(open('intro=no'))
    // 옛 흐름은 grow=no 다
    expect(open('grow=no')).toEqual({ heavy: false, intro: true, lit: false, start: { thor: false, endless: false, bear: true } })
    expect(open('grow=no&intro=no')).toEqual({ heavy: false, intro: false, lit: false, start: { thor: false, endless: false, bear: false } })
    for (const text of ['thor', 'book=', 'book=mjolnir', 'heavy=tap']) {
      expect(open(text).start.grow, text).toBeUndefined()
      expect(open(text).lit, text).toBe(true)
    }
    for (const more of ['', '&grow', '&book=mjolnir']) {
      expect(open(`thor=hook${more}`)).toEqual({ heavy: false, intro: false, lit: true, start: { thor: 'hook', endless: false, bear: false } })
      expect(open(`heavy${more}`)).toEqual({ heavy: true, intro: false, lit: true, start: { thor: true, endless: true, bear: false } })
    }
  })
  it('데모는 여기서 정한 것으로 판을 열고, 빛의 채비도 여기서 정한 대로 한다', () => {
    const night = source('night')
    expect(night).toContain('const { heavy, intro, start: from, lit } = opening(params)')
    expect(night).toContain('new Night(Math.random, from)')
    expect(night).toContain("let gold: 'no' | 'soon' | 'yes' = lit ? 'yes' : 'no'")
    expect(night).toContain('lit && warm.then(() => painter.ripen())')
  })
})

describe('자라는 판을 화면에 잇는다', () => {
  const DT = 1 / 60
  const NOW: GrowNow = { phase: 'away', t: 0, spots: [], seats: [], mate: null, rim: 0, level: 1, god: null, big: null, stage: 'fight', left: null, pace: 1, gods: [] }
  /** 부른 차례와 건넨 것을 적는 그림 셋을 단 판. set 으로 규칙의 모습을 바꾼다 */
  function open() {
    let now = NOW
    let reads = 0
    const log: [who: string, what: string, ...rest: unknown[]][] = []
    const fake = (who: string) => {
      const note = (what: string) => (...rest: unknown[]) => void log.push([who, what, ...rest])
      return { quake: 0, sounds: [] as [never, number][], update: note('update'), draw: note('draw'), clear: note('clear'), rehearse: note('rehearse') }
    }
    const [ground, arrows, book] = [fake('땅'), fake('화살표'), fake('책')]
    const grow = new Growing({ get now() { return reads++, now } }, ground, arrows)
    grow.book = book as unknown as NonNullable<Growing['book']>
    return {
      grow, ground, book,
      set: (to: Partial<GrowNow>) => void (now = { ...now, ...to }),
      reads: () => reads,
      take: () => log.splice(0),
      /** 한 걸음: 규칙의 사건과 보일 사건 */
      step: (events: string[] = [], shown = events, dt = DT) => {
        grow.hear(events.map((type) => ({ type })))
        grow.show(shown.map((type) => ({ type })), dt)
        return log.splice(0)
      },
    }
  }
  const spot = (id: ShardId) => ({ id, part: 0, x: 0, y: 0, near: false, hold: 0 })

  it('땅과 화살표와 책은 모두 싸움의 시간으로 가고, 보일 사건과 한 번 읽은 규칙을 받는다', () => {
    const g = open()
    g.set({ level: 2, pace: 0.25 })
    const before = g.reads()
    const told = g.step(['kill'], ['swing'], DT / 4)
    expect(g.reads()).toBe(before + 1)
    const now = g.grow.now
    expect(told).toEqual([['땅', 'update', [{ type: 'swing' }], now, DT / 4], ['화살표', 'update', now, DT / 4], ['책', 'update', [{ type: 'swing' }], now, DT / 4]])
  })

  it('책이 신이 되면 등의 책이 다 펼쳐질 때까지 세상이 서고, 신이 안 된 책은 서지 않는다', () => {
    const rites = { fuse: 1.25, bookGod: FIST_GUESS.calm }
    for (const god of ['thor', 'athena', 'hermes'] as const) expect(riteOf({ type: 'bookGod', god }, rites), god).toBe(FIST_GUESS.calm)
    expect(riteOf({ type: 'bookGod', god: null }, rites)).toBe(0)
    expect(riteOf({ type: 'fuse' }, rites)).toBe(1.25)
    expect(riteOf({ type: 'kill' }, rites)).toBe(0)
  })
  it('세상을 세우는 데는 그 셈을 쓰고, 책이 신이 된 멈춤에만 화면을 어둡게 하지 않는다', () => {
    const night = source('night')
    expect(night).toContain('const RITE = { fuse: 1.25, thorRelic: 0.7, bookGod: FIST_GUESS.calm }')
    expect(night).toContain("const stop = crowd ? 0 : riteOf(e, RITE)\n          if (stop) [rite, crowned] = [stop, e.type === 'bookGod']")
    expect(night).toContain("if (events.some((e) => e.type === 'victory')) crowned = false")
    expect(night).toContain('hud.dim((rite > 0.25 && !crowned) || run.reveal > 0)')
  })

  // 옮기면 빛의 셈이 통째로 바뀐다: 그 앞에 그려 본 것은 헛일이다 (#396)
  it('걷기 앞의 차례: 신의 빛을 다 옮긴 다음에 조각과 책을, 그다음에 주먹의 빛을 그려 본다. 옮기지 못해도 끝까지 가고, 그려 보기의 실패는 알린다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => void error.mockRestore())
    const run = async (broken?: string) => {
      const log: string[] = []
      const job = (name: string) => async () => {
        log.push(`${name} 시작`)
        await new Promise((done) => setTimeout(done, 2))
        if (name === broken) throw new Error(name)
        log.push(`${name} 끝`)
      }
      const end = await prepare(job('옮기기'), job('조각'), job('빛')).then(() => '다 됨', (e: Error) => e.message)
      return [...log, end]
    }
    const rest = ['조각 시작', '조각 끝', '빛 시작', '빛 끝', '다 됨']
    expect(await run()).toEqual(['옮기기 시작', '옮기기 끝', ...rest])
    expect(error).not.toHaveBeenCalled()
    expect(await run('옮기기')).toEqual(['옮기기 시작', ...rest])
    expect(error).toHaveBeenCalledTimes(1)
    expect(await run('조각')).toEqual(['옮기기 시작', '옮기기 끝', '조각 시작', '조각'])
    expect(await run('빛')).toEqual(['옮기기 시작', '옮기기 끝', '조각 시작', '조각 끝', '빛 시작', '빛'])
  })
  it('인트로가 있든 없든 그 차례를 거쳐야 걷는다. 주먹의 빛을 따로 먼저 그려 보지 않고, 기다리는 줄에는 옮기는 몫이 든다', () => {
    const night = source('night')
    expect(night).toContain('prepare(() => painter.ripen().finally(() => fill.add(SHARE.ripen)), things, () => practice(fists!))')
    expect(night).toMatch(/const tried = intro && grow && Promise\.all\(\[face\.chosen, warm\]\)\.then\(\(\) =>\s*ready\(/)
    expect(night).toContain('const plain = !intro && grow && warm.then(() => ready(() => {}))')
    expect(night).toContain('const dark = intro && Promise.all([tuned, tried, ')
    expect(night).toContain('practice(fists)), dark, plain])')
    expect(night).toContain('(from.grow ? SHARE.ripen : 0)')
    expect(night).toContain("if (grow) gold = 'yes'")
    // 부르는 데는 유물을 든 채 여는 판의 것과 그 차례, 둘뿐이다
    expect(night.match(/practice\(fists/g)).toHaveLength(2)
  })

  // 표지: 쓰러졌다 일어난 첫 걸음에는 성소 안이고 산 놈이 없어, 성장은 터를 준다 (#396)
  it('성소 안에 산 놈이 없을 때, 떼의 대목에서는 아무 데도 가리키지 않고 셋이 숨은 대목과 큰 몬스터의 대목에서는 터를 가리켜 나가게 한다', () => {
    const five = ['mjolnir', 'mjolnir', 'mjolnir', 'megingjord', 'megingjord'] as const
    const goal = (stage: 'fight' | 'hidden' | 'titan' | 'flood', book: readonly ShardId[]) => {
      const n = new Night(Math.random, { grow: true })
      n.guide.growth = n.growth
      n.growth!.load({ book, gods: [], stage, up: null, share: 1, whole: false })
      return n.guide.goal(n.run)
    }
    for (const n of [0, 1, 2, 3, 4]) {
      expect(goal('fight', five.slice(0, n)), `${n}`).toMatchObject({ aim: 'foe', arrow: false })
      expect(goal('hidden', five.slice(0, n)), `${n}`).toMatchObject({ aim: 'end', arrow: true })
    }
    expect(goal('flood', [...five, 'megingjord'])).toMatchObject({ aim: 'foe', arrow: false })
    expect(goal('titan', five)).toMatchObject({ aim: 'end', arrow: true })
  })
  it('터를 받아도 가리키는 대목은 셋뿐이다: 숨은 대목 · 큰 몬스터 · 현자', () => {
    const n = new Night(Math.random, { grow: true })
    const lair = (n.guide as unknown as { lair(run: unknown): { x: number; y: number } }).lair(n.run)
    const seen = (['fight', 'pick', 'last', 'flood', 'hidden', 'titan', 'sage'] as const).map((stage) => {
      n.guide.growth = { goal: { x: lair.x, y: lair.y }, now: { ...NOW, stage } } as unknown as NonNullable<Guide['growth']>
      const { aim, arrow } = n.guide.goal(n.run)
      return [stage, aim, arrow]
    })
    expect(seen).toEqual([['fight', 'foe', false], ['pick', 'foe', false], ['last', 'foe', false], ['flood', 'foe', false], ['hidden', 'end', true], ['titan', 'end', true], ['sage', 'end', true]])
  })

  it('다음 걸음의 빠르기는 방금 돈 규칙의 것이다', () => {
    const g = open()
    g.set({ pace: 0.25 })
    expect(g.grow.pace).toBe(1)
    g.step()
    expect(g.grow.pace).toBe(0.25)
    g.set({ pace: 1 })
    g.step()
    expect(g.grow.pace).toBe(1)
  })

  it('다시 일어서면 새 사건을 받기 전에 셋을 걷고, 레벨은 그 자리에서 규칙의 것이 된다', () => {
    const g = open()
    g.set({ level: 5 })
    g.step()
    g.set({ level: 6 })
    g.step(['rimFull'], [])
    g.set({ level: 1 })
    g.grow.hear([{ type: 'revive' }])
    // 인트로의 무대는 보이는 사건을 가르기 앞에 레벨을 적는다
    expect(g.grow.level).toBe(1)
    expect(g.take()).toEqual([['땅', 'clear'], ['화살표', 'clear'], ['책', 'clear']])
    g.set({ level: 2 })
    g.step()
    expect(g.grow.level).toBe(2)
  })

  it('레벨은 테두리가 차 보이는 걸음에 바뀐다. 규칙에서 찬 걸음이 아니다', () => {
    const g = open()
    g.set({ level: 2 })
    g.step(['rimFull'], [])
    for (let i = 0; i < 4; i++) {
      expect(g.grow.level, `${i}`).toBe(1)
      g.step()
    }
    g.step([], ['rimFull'])
    expect(g.grow.level).toBe(2)
    // 유물에 쓰러져 차면 바로 보인다
    g.set({ level: 3 })
    g.step(['rimFull'])
    expect(g.grow.level).toBe(3)
  })

  it('큰 몬스터가 아직 서 보이는 동안 짧은 화살표는 떨군 조각을 가리키지 않는다. 땅과 책은 규칙을 그대로 받는다', () => {
    const g = open()
    g.set({ phase: 'rise', spots: [spot('mjolnir')], stage: 'last' })
    const seen = (told: ReturnType<typeof g.take>) => told.map(([who, , ...rest]) => [who, (rest.find((v) => typeof v === 'object' && !Array.isArray(v)) as GrowNow).spots.length])
    const wait = [['땅', 1], ['화살표', 0], ['책', 1]]
    expect(seen(g.step(['bigDown'], []))).toEqual(wait)
    for (let i = 0; i < 4; i++) expect(seen(g.step()), `${i}`).toEqual(wait)
    const all = [['땅', 1], ['화살표', 1], ['책', 1]]
    expect(seen(g.step([], ['bigDown']))).toEqual(all)
    expect(seen(g.step())).toEqual(all)
  })

  it('보이는 사건이 끝내 안 와도 0.2초만 기다린다', () => {
    const g = open()
    g.set({ level: 2, phase: 'rise', spots: [spot('mjolnir')] })
    let n = 0
    for (g.step(['rimFull', 'bigDown'], []); g.grow.level === 1 && n < 60; n++) g.step()
    expect(n).toBe(12)
    expect((g.step().find(([who]) => who === '화살표')![2] as GrowNow).spots).toHaveLength(1)
  })

  // 책의 울림은 꽂힌 걸음에만 있고 다음 걸음에 0이 된다: 한 장에 세 걸음이면 그릴 때는 벌써 없다
  it('한 장에 여러 걸음이 돌면 그 가운데 가장 센 울림으로 흔들고, 소리는 하나도 빠지지 않는다', () => {
    const g = open()
    g.grow.quake = 0
    g.book.quake = 0.35
    g.book.sounds.push(['unlock' as never, 1])
    g.step()
    g.book.quake = 0
    g.ground.quake = 0.1
    g.ground.sounds.push(['slam' as never, 0.7])
    g.step()
    expect(g.grow.quake).toBe(0.35)
    expect(g.grow.sounds).toEqual([['unlock', 1], ['slam', 0.7]])
    expect([g.book.sounds, g.ground.sounds]).toEqual([[], []])
    const { x, z } = g.grow.shake()
    // 점검 페이지(story/shards.ts)와 같은 식이다
    const t = 2 * DT
    expect(x).toBeCloseTo(Math.sin(t * 91) * 0.35 ** 2 * 0.13, 12)
    expect(z).toBeCloseTo(Math.cos(t * 73) * 0.35 ** 2 * 0.13, 12)
  })

  it('주인공이 아직 없는 장에는 책만 그린다', () => {
    const g = open()
    const eye = { at: (x: number, y: number) => ({ x, z: y }), cx: 0, cz: 0, half: { x: 1, z: 1 } }
    g.grow.draw(eye, null)
    expect(g.take()).toEqual([['책', 'draw', eye]])
    const [core, body] = [{ x: 1, y: 2, z: 3, back: 4 }, { x: 0, y: 0, z: 0, yaw: 0 }]
    g.grow.draw(eye, core, body)
    expect(g.take()).toEqual([['땅', 'draw', eye, core, body], ['화살표', 'draw', eye, body], ['책', 'draw', eye]])
  })

  it('한 걸음의 차례: 느린 빠르기를 곱하고, 규칙을 돌리고, 듣고, 무대가 레벨을 적고, 맞은 티를 가른 다음에 보인다', () => {
    const lines = source('night').split('\n').map((l) => l.trimEnd())
    const find = (what: string) => {
      const at = lines.flatMap((l, i) => (l.trim() === what ? [i] : []))
      expect(at, what).toHaveLength(1)
      return at[0]!
    }
    const order = ['if (grow) grow.quake = 0', 'h = stage.play(h)', 'if (grow) h *= grow.pace', 'rite = Math.max(0, rite - h)', 'grow?.hear(events)', 'if (run.prelude) replay()', 'feel.update(run, all, h)', 'grow.show(feel.shown, h)'].map(find)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    // 울림은 장마다, 나머지는 걸음마다다
    const loop = lines.findIndex((l) => l.includes('for (let i = 0; i < steps; i++)'))
    expect([order[0]! < loop, order[1]! > loop]).toEqual([true, true])
    // 고르는 동안 느린 것은 산 몸뿐이다: 규칙에는 규칙이 벌써 곱했다
    expect(lines.filter((l) => l.includes('run.slow'))).toEqual(['        troupe.update(run, all, rite > 0 || night.still ? 0 : h * run.slow, crowd && [...run.foes, ...crowd.foes], h)'])
  })

  it('옛 판에서는 책 메뉴를, 자라는 판에서는 여섯 칸 책을 띄운다', async () => {
    const blank: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank), set: () => true, apply: () => blank })
    vi.stubGlobal('document', { createElement: () => blank, body: blank, hasFocus: () => false })
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    vi.stubGlobal('devicePixelRatio', 1)
    vi.stubGlobal('DOMRect', class {})
    vi.stubGlobal('ResizeObserver', class { observe() {} })
    onTestFinished(() => void vi.unstubAllGlobals())
    const { Hud } = await import('../src/look3d/hud')
    const [old, hud] = [0, 0].map(() => new Hud({ enabled: true } as Audio, {} as Guide))
    old!.begin(1, 1)
    expect(old!.book).toBeDefined()
    const shown: number[] = []
    hud!.grow = { level: 1, book: { show: (k: number) => void shown.push(k) } as unknown as NonNullable<Growing['book']> }
    hud!.begin(0)
    hud!.begin(1, 0.5, false)
    expect([hud!.book, shown]).toEqual([undefined, [0, 0.5]])
  })

  it.each([
    ['thor', true, ['처음부터']],
    ['thor', false, ['다시 고르기', '처음부터']],
    ['beaten', true, ['다시 싸우기', '처음부터']],
    ['beaten', false, ['다시 싸우기', '처음부터']],
  ] as const)('끝 화면의 단추: %s, 자라는 판 %s', (over, grows, want) => {
    const made: { tag: string; className: string; textContent: string }[] = []
    const element = (tag = ''): unknown => {
      const own = { tag, className: '', textContent: '' }
      if (tag) made.push(own)
      const it: unknown = new Proxy(() => {}, {
        get: (_, k) => (k === Symbol.toPrimitive ? () => '' : it),
        set: (_, k, v) => ((k in own && ((own as Record<string, unknown>)[k as string] = v)), true),
        apply: () => it,
      })
      return it
    }
    vi.stubGlobal('document', { createElement: element, body: element() })
    for (const [name, what] of Object.entries({ addEventListener: () => {}, innerWidth: 390, innerHeight: 844, devicePixelRatio: 1 })) vi.stubGlobal(name, what)
    onTestFinished(() => void vi.unstubAllGlobals())
    const night = { run: { thor: { relic: null }, down: 0 }, tally: { t: 1, kills: 1, calls: 0 }, tried: new Set(), asking: null, over, growth: grows ? { now: { gods: [] } } : undefined }
    new Pick(night as unknown as Night, { play() {} } as unknown as Audio, false).update(1 / 60)
    const buttons = made.filter((e) => e.tag === 'button')
    expect(buttons.map((b) => b.textContent)).toEqual(want)
    // 첫 단추가 눈에 띄는 것이다
    expect(buttons.map((b) => b.className)).toEqual(want.map((_, i) => (i ? 'ghost' : 'btn')))
  })
})

describe('자라는 판의 끝 (#400)', () => {
  /** 끝 화면을 여닫는 판. 세 쪽은 언제 무엇을 받는지만 적는다: 그림은 제 시험이 있다 (look3d-shard-book) */
  function stage(grows = true) {
    const body = new Set<string>()
    const clicks: (() => void)[] = []
    const roots: ReturnType<typeof element>[] = []
    const canvas: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : canvas), apply: () => canvas, set: () => true })
    const element = () => {
      const own = {
        id: '', className: '', innerHTML: '', textContent: '', inert: false, tabIndex: 0, isConnected: false, scrollTop: 0, scrollHeight: 0, clientHeight: 0,
        style: { setProperty() {} }, classList: { toggle() {} }, attrs: {} as Record<string, string>,
        setAttribute: (k: string, v: string) => void (own.attrs[k] = v),
        addEventListener: (type: string, f: () => void) => void (type === 'click' && clicks.push(f)),
        append() {}, focus() {}, replaceChildren: () => void (own.innerHTML = ''), remove: () => void (own.isConnected = false),
        querySelector: () => element(),
        get firstElementChild(): unknown { return element() },
        get lastElementChild(): unknown { return element() },
      }
      return own
    }
    const join = (e: { isConnected: boolean }) => void (e.isConnected = true)
    const classList = {
      add: (...c: string[]) => c.forEach((x) => body.add(x)),
      remove: (...c: string[]) => c.forEach((x) => body.delete(x)),
      toggle: (c: string, on: boolean) => void (on ? body.add(c) : body.delete(c)),
    }
    vi.stubGlobal('document', { createElement: (tag: string) => (tag === 'canvas' ? canvas : (roots.push(element()), roots.at(-1))), querySelector: () => ({ before: join }), body: { append: join, classList }, activeElement: null })
    const size = (w: number, h: number) => (vi.stubGlobal('innerWidth', w), vi.stubGlobal('innerHeight', h))
    size(390, 844)
    vi.stubGlobal('devicePixelRatio', 1)
    vi.stubGlobal('addEventListener', () => {})
    onTestFinished(() => (vi.unstubAllGlobals(), void vi.restoreAllMocks()))
    const opened: { gods: readonly string[]; there: boolean }[] = []
    let [t, updates] = [0, 0]
    // 창의 뿌리는 Pick 이 맨 처음 만든다
    vi.spyOn(LastPages.prototype, 'open').mockImplementation((gods) => ((t = 0), void opened.push({ gods: [...gods], there: roots[0]!.isConnected })))
    vi.spyOn(LastPages.prototype, 'update').mockImplementation((dt) => ((t += dt), void updates++))
    vi.spyOn(LastPages.prototype, 'done', 'get').mockImplementation(() => t >= 2.2)
    const now = { gods: ['hermes'] as string[] }
    const night = {
      run: { thor: { relic: null }, down: 0 }, tally: { t: 83, kills: 41, calls: 0 }, tried: new Set(), asking: null, over: null as Night['over'], growth: grows ? { now } : undefined,
      restart: vi.fn(() => void (night.over = null)),
    }
    const pick = new Pick(night as unknown as Night, { play() {} } as unknown as Audio, false)
    return { pick, night, now, body, opened, size, root: roots[0]!, press: (i = 0) => clicks[i]!(), clear: () => (clicks.length = 0), get t() { return t }, get updates() { return updates } }
  }
  const DT = 1 / 60

  it('미리 그려 본 다음 같은 크기에서 이겨도 세 쪽이 한 번 열린다. 창이 페이지에 붙은 뒤이고, 그때까지 된 신을 받는다', () => {
    const s = stage()
    s.pick.rehearse(true)
    s.pick.rehearse(false)
    s.opened.length = 0
    s.pick.update(DT)
    s.night.over = 'thor'
    for (let i = 0; i < 30; i++) s.pick.update(DT)
    expect(s.opened).toEqual([{ gods: ['hermes'], there: true }])
    expect(s.t).toBeCloseTo(30 * DT, 9)
  })
  it('넘기는 가운데 크기가 바뀌면 새로 열고, 첫 쪽부터가 아니라 넘기던 데로 간다', () => {
    const s = stage()
    s.night.over = 'thor'
    for (let i = 0; i < 60; i++) s.pick.update(DT)
    s.size(844, 390)
    s.pick.update(DT)
    expect(s.opened).toHaveLength(2)
    expect(s.t).toBeCloseTo(61 * DT, 9)
    s.pick.update(DT)
    expect(s.opened).toHaveLength(2)
    expect(s.t).toBeCloseTo(62 * DT, 9)
  })
  // 하나만 넘기면 두 번째로 이긴 판에서 먼저 된 신의 금빛이 사라진다 (#408)
  it('된 신이 둘이면 둘 다 넘긴다. 크기가 바뀌어 새로 열 때도 그렇다', () => {
    const s = stage()
    s.now.gods = ['thor', 'hermes']
    s.night.over = 'thor'
    s.pick.update(DT)
    s.size(844, 390)
    s.pick.update(DT)
    expect(s.opened.map((o) => o.gods)).toEqual([['thor', 'hermes'], ['thor', 'hermes']])
  })
  // 휴대폰의 주소창이 여닫힐 때다. 쪽의 너비가 화면의 높이에도 달렸다 (pick.css .leaves)
  it('높이만 바뀌어도 새로 굽는다', () => {
    const s = stage()
    s.night.over = 'thor'
    s.pick.update(DT)
    s.size(390, 664)
    s.pick.update(DT)
    expect(s.opened).toHaveLength(2)
    expect(s.t).toBeCloseTo(2 * DT, 9)
  })
  it('이긴 바로 뒤에 쓰러져 누웠어도 세 쪽이 나온다', () => {
    const s = stage()
    s.night.run.down = 1
    s.night.over = 'thor'
    s.pick.update(DT)
    expect([s.root.className, s.opened.length, s.body.has('ended')]).toEqual(['end lying paged', 1, true])
  })
  it('미리 그려 볼 때는 세 신의 금빛을 모두 끝까지 넘겨 보고, 벼락도 옛 유물도 없고, 화면의 책을 감추지 않는다', () => {
    const s = stage()
    s.pick.rehearse(true)
    expect(s.opened).toEqual([{ gods: [...GODS], there: true }])
    expect(s.pick.pages!.done).toBe(true)
    expect(s.root.innerHTML).toContain('class="leaves"')
    expect(s.root.innerHTML).not.toMatch(/<img|벼락|class="tried"|class="walk"/)
    expect([...s.body]).toEqual([])
    s.pick.rehearse(false)
    expect([s.pick.pages, s.root.isConnected, s.root.innerHTML]).toEqual([null, false, ''])
  })
  it('이긴 창이 떠 있는 동안에만 화면의 책을 감춘다. 「처음부터」로 치우면 세 쪽이 더 안 넘어가고, 다음 판을 져도 그렇다', () => {
    const s = stage()
    s.night.over = 'thor'
    for (let i = 0; i < 40; i++) s.pick.update(DT)
    expect(s.body.has('ended')).toBe(true)
    s.press()
    expect(s.night.restart).toHaveBeenCalledOnce()
    const [opens, updates] = [s.opened.length, s.updates]
    const still = () => expect([s.pick.pages, s.body.has('ended'), s.opened.length, s.updates]).toEqual([null, false, opens, updates])
    for (let i = 0; i < 10; i++) s.pick.update(DT)
    still()
    s.night.over = 'beaten'
    for (let i = 0; i < 10; i++) s.pick.update(DT)
    s.size(844, 390)
    s.pick.update(DT)
    still()
    // 이긴 창에서 치우는 장 없이 바로 진 창이 되어도 그렇다
    s.night.over = 'thor'
    s.pick.update(DT)
    expect(s.body.has('ended')).toBe(true)
    s.night.over = 'beaten'
    s.pick.update(DT)
    expect([s.pick.pages, s.body.has('ended')]).toEqual([null, false])
  })
  it.each([
    [true, 'thor', '사슴뿔 현자를 이겼다'],
    [true, 'beaten', '쓰러졌다. 다시 싸우기를 누르면 모은 책 그대로 사슴뿔 현자의 터 앞에서 일어난다'],
    [false, 'thor', '토르가 되어 사슴뿔 현자를 이겼다'],
    [false, 'beaten', '쓰러졌다. 다시 싸우기를 누르면 고른 유물 그대로 사슴뿔 현자의 터 앞에서 일어난다'],
  ] as const)('읽어 주는 글: 자라는 판 %s, %s', (grows, over, want) => {
    const s = stage(grows)
    s.night.over = over
    s.pick.update(DT)
    expect(s.root.attrs['aria-label']).toBe(want)
    // 옛 흐름과 진 끝에는 세 쪽이 없다
    const paged = grows && over === 'thor'
    expect([!!s.pick.pages, s.body.has('ended'), s.opened.length]).toEqual([paged, paged, paged ? 1 : 0])
  })
  it('큰 몬스터의 가슴에 붙은 조각은 방금 그린 몸의 자리를 받는다', () => {
    const lines = source('night').split('\n').map((l) => l.trim())
    const drawn = lines.filter((l) => l.startsWith('grow?.draw({'))
    expect(drawn).toEqual(['grow?.draw({ at: (x, y) => land.at(x, y), cx: lookX, cz: lookZ, half }, troupe.core, body)'])
    expect(lines.indexOf(drawn[0]!)).toBeGreaterThan(lines.indexOf('troupe.draw(lights, cx, cz, half)'))
  })
})
