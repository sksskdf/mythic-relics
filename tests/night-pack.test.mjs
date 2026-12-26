// 밤숲 데모의 묶음(scripts/night-pack.mjs)을 실제로 지어 글꼴을 본다: 사람에게 가는 것은 이 폴더다.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/** woff2 에 든 글자들: 표들의 길이를 읽고, 풀어서, 글자표(cmap)의 구간을 늘어놓는다 */
function letters(woff2) {
  let at = 48
  const length = () => {
    for (let n = 0; ; ) {
      const b = woff2[at++]
      n = n * 128 + (b & 127)
      if (b < 128) return n
    }
  }
  let [from, size, total] = [0, 0, 0]
  for (let left = woff2.readUInt16BE(12); left; left--) {
    const flags = woff2[at++]
    const kind = flags & 63
    if (kind === 63) at += 4
    let n = length()
    // 모양(glyf)과 그 자리(loca)는 3이 아니면, 나머지는 0이 아니면 바꿔 담은 길이가 뒤따른다
    if (kind === 10 || kind === 11 ? flags >> 6 !== 3 : flags >> 6) n = length()
    if (kind === 0) [from, size] = [total, n]
    total += n
  }
  const cmap = brotliDecompressSync(woff2.subarray(at, at + woff2.readUInt32BE(20))).subarray(from, from + size)
  const out = new Set()
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const table = cmap.readUInt32BE(8 + i * 8)
    if (cmap.readUInt16BE(table) !== 12) continue
    for (let g = 0; g < cmap.readUInt32BE(table + 12); g++) {
      const [a, b] = [cmap.readUInt32BE(table + 16 + g * 12), cmap.readUInt32BE(table + 20 + g * 12)]
      for (let c = a; c <= b; c++) out.add(String.fromCodePoint(c))
    }
  }
  return out
}

describe('밤숲 데모의 묶음', () => {
  let dir = ''
  let files = []
  const read = (f) => readFileSync(join(dir, f))
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'night-pack-'))
    const { status, stderr } = spawnSync(process.execPath, ['scripts/night-pack.mjs', dir], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    expect(status, stderr).toBe(0)
    files = readdirSync(dir, { recursive: true }).map(String)
  }, 120_000)
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('글꼴은 프리텐다드 셋뿐이고, 받은 그대로이며, 라이선스 글이 함께 있다', () => {
    const fonts = files.filter((f) => /\.(woff2?|ttf|otf)$/.test(f))
    const given = ['Bold', 'Regular', 'SemiBold'].map((k) => readFileSync(`src/fonts/pretendard/Pretendard-${k}.subset.woff2`))
    expect(fonts.length).toBe(3)
    for (const g of given) expect(fonts.some((f) => read(f).equals(g))).toBe(true)
    expect(files.some((f) => /pretendard.*license/i.test(f) && read(f).includes('SIL OPEN FONT LICENSE'))).toBe(true)
    for (const f of files.filter((f) => /\.(html|css|js)$/.test(f))) expect(read(f).toString(), f).not.toMatch(/galmuri/i)
  })

  it('굵기마다 제 파일을 부르고, 글은 프리텐다드부터 찾는다', () => {
    const page = read('index.html').toString()
    const faces = [...page.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => {
      const file = /url\(["']?\.\/([^"')]+)/.exec(body)[1]
      const same = ['Regular', 'SemiBold', 'Bold'].find((k) => read(file).equals(readFileSync(`src/fonts/pretendard/Pretendard-${k}.subset.woff2`)))
      return [/font-family:\s*["']?([^"';]+)/.exec(body)[1].trim(), Number(/font-weight:\s*(\d+)/.exec(body)[1]), same]
    })
    expect(faces).toEqual([['Pretendard', 400, 'Regular'], ['Pretendard', 600, 'SemiBold'], ['Pretendard', 700, 'Bold']])
    expect(/--type:\s*["']?([^"',;]+)/.exec(page)[1].trim()).toBe('Pretendard')
  })

  it('크게 찍을 때만 쓰는 촘촘한 머리(closeup.ts)가 딸려 오지 않는다', () => {
    // 이름은 묶으면서 사라지지만 수는 남는다: 그 파일에만 있는 수가 묶음에 있는지 본다. 묶음에 드는 head.ts 로 이 방법이 듣는지 함께 본다
    const numbers = (text) => new Set((text.replace(/\/\*[^]*?\*\/|\/\/.*/g, '').match(/(?<![\w.])(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []).map(Number))
    const sources = readdirSync('src', { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.ts'))
    const given = new Map(sources.map((f) => [f, numbers(readFileSync(join('src', f), 'utf8'))]))
    const packed = files.filter((f) => f.endsWith('.js')).map((f) => numbers(read(f).toString()))
    const share = (name) => {
      const own = [...given.get(name)].filter((n) => ![...given].some(([f, has]) => f !== name && has.has(n)))
      // 다른 파일이 우연히 같은 수를 쓰면 하나씩 준다: 비율을 믿을 만큼만 남아 있으면 된다
      expect(own.length, name).toBeGreaterThan(5)
      return own.filter((n) => packed.some((has) => has.has(n))).length / own.length
    }
    expect(share('look3d/models/head.ts')).toBeGreaterThan(0.8)
    expect(share('look3d/models/closeup.ts')).toBeLessThan(0.4)
  })

  it('지금 게임의 픽셀 그림이 딸려 오지 않는다: 그림 파일은 얼굴을 고르는 화면의 열여섯 장뿐이다', () => {
    // src/ui/ 나 src/render/ 의 것을 하나라도 빌려 쓰면 그림 177장이 함께 묶인다
    const pictures = files.filter((f) => /\.(png|jpe?g|webp|gif|svg)$/i.test(f))
    const faces = readdirSync('src/look3d/faces').map((f) => readFileSync(join('src/look3d/faces', f)))
    expect(pictures.filter((f) => !faces.some((g) => read(f).equals(g)))).toEqual([])
    expect([pictures.length, faces.length]).toEqual([16, 16])
  })

  it('데모의 본문이나 꾸밈을 받지 못하면 다시 여는 단추가 뜬다. 남이 끼운 파일을 받지 못했거나 주인공이 이미 섰으면 뜨지 않는다', () => {
    const page = read('index.html').toString()
    const head = /<script>([^]*?)<\/script>/.exec(page)
    // 본문과 꾸밈을 부르는 줄보다 앞에 있어야 그 둘을 받지 못한 것을 듣는다
    for (const late of ['<script type="module"', '<link rel="stylesheet"']) expect(page.indexOf(late), late).toBeGreaterThan(head.index)
    expect(page).toMatch(/<button id="again" aria-label="다시 열기" onclick="location\.reload\(\)">/)
    expect(page).toMatch(/#again\s*{[^}]*display:\s*none/)
    expect(page).toMatch(/\.lost #again\s*{\s*display:\s*grid/)
    const home = 'https://demo.example/night/'
    const script = (url) => ({ localName: 'script', src: new URL(url, home).href })
    const sheet = (url) => ({ localName: 'link', rel: 'stylesheet', href: new URL(url, home).href })
    const lost = (target, readyState = 'complete', note = {}) => {
      const classList = new Set()
      const document = { documentElement: { classList }, baseURI: `${home}index.html?thor`, readyState, getElementById: (id) => (id === 'note' ? note : null) }
      // 파일을 받지 못한 일은 window 까지 올라오지 않는다: 내려가는 길에서(셋째 값 true) 들어야 한다
      new Function('addEventListener', 'document', head[1])((type, hear, down) => type === 'error' && down === true && hear({ target }), document)
      return classList.has('lost')
    }
    const own = [script(/<script type="module"[^>]* src="([^"]+)"/.exec(page)[1]), sheet(/<link rel="stylesheet"[^>]* href="([^"]+)"/.exec(page)[1])]
    expect(own.map((t) => lost(t))).toEqual([true, true])
    // 머리를 읽는 동안에는 #note 가 아직 없고, 주인공이 서면 떼어져 없다
    expect(own.map((t) => lost(t, 'loading', null))).toEqual([true, true])
    for (const later of ['interactive', 'complete']) expect(own.map((t) => lost(t, later, null)), later).toEqual([false, false])
    // 남의 것: 다른 곳의 같은 폴더, 같은 곳의 다른 폴더
    for (const url of ['https://ads.example/night/assets/x', '/cdn-cgi/x', '/assets/x', 'assets-x/x']) expect([script(url), sheet(url)].map((t) => lost(t)), url).toEqual([false, false])
    // 창의 오류, 주소 없이 적힌 스크립트, 그림
    expect([{}, { localName: 'script', src: '' }, { ...sheet('assets/x'), rel: 'icon' }, { ...script('assets/x'), localName: 'img' }].map((t) => lost(t))).toEqual([false, false, false, false])
  })

  it('화면에 나올 수 있는 글자가 세 파일에 모두 있다: 없는 글자만 다른 글꼴로 나와 튀지 않는다', () => {
    const shown = new Set(files.filter((f) => /\.(html|css|js)$/.test(f)).flatMap((f) => [...read(f).toString()].filter((c) => c > ' ')))
    // 묶으면서 글자를 \u 로 바꿔 적으면 아무것도 보지 못한다
    for (const c of '알프헤임 밤숲 · 토르') expect(c === ' ' || shown.has(c), c).toBe(true)
    for (const f of files.filter((f) => f.endsWith('.woff2'))) {
      const has = letters(read(f))
      expect([...shown].filter((c) => !has.has(c)), f).toEqual([])
    }
  })
})
