/**
 * 주먹에서 이어 터지는 빛의 점검 페이지(fist.html, #364)를 찍고, 주인공이 읽히는 장을 센다. 크롬은 보이지 않게 하나만 띄우고, 끝나면 닫는다.
 *   node scripts/fist-shots.mjs all <나올 폴더> [묠아,신 1]    편마다 390×844와 844×390으로, 신의 빛을 옮기기(painter.ripen) 앞과 뒤를 따로
 *   node scripts/fist-shots.mjs read <나올 폴더> [묠아,신 1]   주먹 서른다섯 편의 세 때에 주인공이 읽히나. 빛을 켠 장과 끈 장을 함께 세고, 안 읽힌 장은 남긴다
 *   node scripts/fist-shots.mjs at <나올 폴더> "신 2@0.2,아 2@0.22" [390x844] [주소에 더할 것]   그때의 화면을 또렷하게. 큰 몬스터를 세우고(big=0,3.5) 미리 나가는 주먹을 진짜처럼 그리고(ghost=1) 이어 터지는 유물을 빼는(chain=no) 손잡이는 story/fist.ts 의 머리에 있다
 * 읽히는 장이 100장에 95장이 안 되고 빛을 끈 때보다 두 장 넘게 적으면, 또는 페이지에 오류가 나면 끝 코드가 1이다.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [what, folder, list = '', size = '390x844', query = ''] = process.argv.slice(2)
if (!['all', 'read', 'at'].includes(what) || !folder) throw new Error('쓰는 법은 파일 머리에 있다')
const SIZES = { 세로: [390, 844], 가로: [844, 390] }
/** 주먹이 닿은 바로 뒤, 둘째 유물의 뒤, 셋째 유물의 뒤 (초). 마지막 조각을 꽂는 편은 길어 따로 고른다 */
const TIMES = [0.1, 0.22, 0.34]
const LONG = [1.5, 3, 5]

/** 페이지 안에서 돈다. 셈(edge)은 night-contrast.mjs 의 것을 옮겨 적었다: 그 파일은 내보내는 것이 없고, 들이면 그대로 돈다 */
const setup = () => {
  const { painter, hero } = window.__night
  const { beams, go, draw } = window.__fist
  const gl = painter.r.getContext()
  /** 주인공을 그리는 묶음 셋(hero.ts 의 parts) 가운데 책과 멜빵 */
  const BOOK = 2
  let hide = ''
  let dark = false
  const shadows = painter.shadows.bind(painter)
  painter.shadows = (x, z) => {
    shadows(x, z)
    hero.parts.forEach((b, i) => (b.mesh.visible = hide !== 'hero' && !(hide === 'book' && i === BOOK)))
    if (dark) for (const m of beams) m.visible = false
  }
  /** 주인공은 늘 화면 한가운데에 있다: 둘레 3.5m만 읽는다 */
  const shot = (what) => {
    hide = what
    draw()
    const [W, H] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    const [w, h] = [W, H].map((v) => Math.min(v, Math.round((W / (painter.cam.right * 2)) * 7)))
    const px = new Uint8Array(w * h * 4)
    gl.readPixels((W - w) >> 1, (H - h) >> 1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    return { w, h, px, dense: W / innerWidth }
  }
  const lin = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  /** a 와 b 가 다른 곳이 모양이고(난 구멍은 메운다), 밝기는 seen(실제 화면)에서 읽는다. 윤곽 가운데 안과 2픽셀 바깥의 밝기 비가 3 대 1을 넘는 몫을 준다 */
  const edge = (a, b, seen, from = 2) => {
    const { w, h, px, dense } = seen
    const mask = new Uint8Array(w * h)
    let area = 0
    for (let i = 0; i < w * h; i++) {
      const d = Math.max(...[0, 1, 2].map((k) => Math.abs(a.px[i * 4 + k] - b.px[i * 4 + k])))
      if (d > 40) area += mask[i] = 1
    }
    if (area < 60) return null
    const out = new Uint8Array(w * h)
    const next = [0]
    while (next.length) {
      const i = next.pop()
      if (mask[i] || out[i]) continue
      out[i] = 1
      if (i % w) next.push(i - 1)
      if (i % w < w - 1) next.push(i + 1)
      if (i >= w) next.push(i - w)
      if (i < w * (h - 1)) next.push(i + w)
    }
    out.forEach((v, i) => (mask[i] = 1 - v))
    const lum = (x, y) => {
      const i = (Math.round(y) * w + Math.round(x)) * 4
      return 0.2126 * lin[px[i]] + 0.7152 * lin[px[i + 1]] + 0.0722 * lin[px[i + 2]]
    }
    const rim = Math.ceil((from + 1) * dense) + 1
    let all = 0
    let good = 0
    for (let y = rim; y < h - rim; y++)
      for (let x = rim; x < w - rim; x++) {
        const i = y * w + x
        if (!mask[i] || (mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w])) continue
        let gx = 0
        let gy = 0
        for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (mask[i + v * w + u]) [gx, gy] = [gx + u, gy + v]
        const l = Math.hypot(gx, gy)
        if (!l) continue
        const at = (d) => lum(x + (gx / l) * d * dense, y + (gy / l) * d * dense)
        const inner = (at(1) + at(2)) / 2
        const outer = (at(-from) + at(-from - 1)) / 2
        all++
        if ((Math.max(inner, outer) + 0.05) / (Math.min(inner, outer) + 0.05) >= 3) good++
      }
    return all < 30 ? null : good / all
  }
  /** 같은 순간을 빛을 켠 채와 끈 채로 잰다. 뒤에 적이 들어 반 넘게 옅어진 책은 주인공으로 치지 않는다 */
  window.__read = (name, t) => {
    go(name, t)
    const [lit, bare] = [false, true].map((off) => {
      dark = off
      const [seen, none] = [shot(''), shot('hero')]
      return edge((hero.mover.tome?.glass ?? 0) > 0.5 ? shot('book') : seen, none, seen)
    })
    dark = false
    hide = ''
    draw()
    return { lit, bare }
  }
}

mkdirSync(folder, { recursive: true })
const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } })
await server.listen()
const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
let bad = 0
const from = Date.now()
const say = (...words) => console.log(...words, `${((Date.now() - from) / 1000).toFixed(1)}초`)
const open = async ([width, height], query = '') => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  page.setDefaultTimeout(0)
  page.on('pageerror', (e) => (bad++, console.error('!!', e.message)))
  page.on('console', (m) => m.type() === 'error' && (bad++, console.error('!!', m.text().slice(0, 1500))))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/fist.html?${query}`, { waitUntil: 'commit' })
  await page.waitForFunction(() => document.title === 'ok' || document.title === 'bad', null, { timeout: 110000 })
  await page.evaluate(() => {
    document.body.classList.add('bare')
    window.__night.seen.still = true
  })
  return page
}
const show = (page, name, t) => page.evaluate(([name, t]) => (window.__fist.go(name, t), window.__fist.draw()), [name, t])
/** 고른 편들. 안 고르면 다 */
const picked = async (page, key) => {
  const names = await page.evaluate((key) => window.__fist[key], key)
  return list ? list.split(',') : names
}

/** 편마다 세 때를, 신의 빛을 옮기기 앞과 뒤로 */
async function all([way, size]) {
  const page = await open(size, 'ripe=no')
  const punches = await page.evaluate(() => window.__fist.punches)
  for (const when of ['앞', '뒤']) {
    if (when === '뒤') await page.evaluate(() => window.__night.painter.ripen())
    const to = join(folder, `${way}-${when}`)
    mkdirSync(to, { recursive: true })
    for (const name of await picked(page, 'names'))
      for (const t of punches.includes(name) ? TIMES : LONG) {
        await show(page, name, t)
        await page.screenshot({ path: join(to, `${name}-${t.toFixed(2)}.jpg`), type: 'jpeg', quality: 80, scale: 'css' })
      }
    say(way, when)
  }
}

/** 주인공이 읽히는 장을 센다 */
async function read([way, size]) {
  const page = await open(size)
  await page.evaluate(setup)
  const rows = []
  for (const name of await picked(page, 'punches'))
    for (const t of TIMES) {
      const r = { name, t, ...(await page.evaluate(([name, t]) => window.__read(name, t), [name, t])) }
      rows.push(r)
      if (!(r.lit > 0.5)) await page.screenshot({ path: join(folder, `${way}-${name}-${t.toFixed(2)}.jpg`), type: 'jpeg', quality: 90 })
    }
  const [lit, bare] = ['lit', 'bare'].map((k) => rows.filter((r) => r[k] > 0.5).length)
  if (lit < rows.length * 0.95 && lit < bare - 2) bad++
  const worst = [...rows].sort((a, b) => a.lit - b.lit).slice(0, 5)
  say(`${way}: ${rows.length}장 가운데 ${lit}장이 읽힌다. 빛을 끄면 ${bare}장. 가장 낮은 다섯: ${worst.map((r) => `${r.name} ${r.t} ${(r.lit ?? 0).toFixed(2)}(끄면 ${(r.bare ?? 0).toFixed(2)})`).join(', ')} /`)
}

async function at() {
  const page = await open(size.split('x').map(Number), query)
  for (const s of list.split(',')) {
    const [name, t] = s.split('@')
    await show(page, name, +t)
    await page.screenshot({ path: join(folder, `${name}-${(+t).toFixed(2)}.png`) })
  }
  say('찍음')
}

try {
  // 두 크기는 서로 기다릴 것이 없다
  if (what === 'at') await at()
  else await Promise.all(Object.entries(SIZES).map(what === 'all' ? all : read))
} finally {
  await Promise.race([Promise.all([browser.close(), server.close()]), new Promise((r) => setTimeout(r, 5000))])
}
process.exit(bad ? 1 : 0)
