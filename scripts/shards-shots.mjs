/**
 * 땅에 솟은 조각과 여섯 칸 책의 점검 페이지(shards.html, #375 · #379)를 찍는다. 크롬은 보이지 않게 하나만 띄우고, 끝나면 닫는다.
 *   node scripts/shards-shots.mjs all <나올 폴더> [첫 셋, 묠니르;가라앉았다 다시]   편마다 390×844 · 844×390 · 1280×720으로, 신의 빛을 옮기기(painter.ripen) 앞과 뒤를 따로
 *   node scripts/shards-shots.mjs at <나올 폴더> "첫 셋, 묠니르@1.35;마지막 조각, 토르@1.5" [390x844] [주소에 더할 것]   그때의 화면을 또렷하게
 *   node scripts/shards-shots.mjs count <나올 폴더>   미리 그려 본(rehearse) 뒤 모든 편을 다 트는 동안 늘어난 셰이더와 텍스처를, 이 일의 것을 뺀 때와 견준다
 * 찍는 때는 편의 사건에서 읽는다: 솟는 가운데 · 다 솟은 뒤 · 다가간 뒤 · 집은 뒤 · 꽂힌 뒤 · 터진 뒤 · 넘긴 뒤. 페이지에 오류가 나거나 셈이 다르면 끝 코드가 1이다.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [what, folder, list = '', size = '390x844', query = ''] = process.argv.slice(2)
if (!['all', 'at', 'count'].includes(what) || !folder) throw new Error('쓰는 법은 파일 머리에 있다')
const SIZES = { 세로: [390, 844], 가로: [844, 390], 컴퓨터: [1280, 720] }

/** 페이지 안에서 돈다: 편의 사건마다 볼 때 */
const moments = (name) => {
  const { all: clips, up } = window.__shards
  const clip = clips.find((c) => c.name === name)
  const after = { shardRise: [up / 2, up + 0.3], shardSink: [0.5], shardSet: [0.15], bookGod: [0.5], bigCome: [0.9], bigDown: [0.2], fistBurst: [0.04], bookPage: [0.65] }
  const all = clip.steps.flatMap((s) => s.events.flatMap((e) => (after[e.type] ?? []).map((d) => s.t + d)))
  for (const v of clip.views ?? []) if (v.view.spots.some((s) => s.near) && !v.view.spots.some((s) => s.hold)) all.push(v.t + 0.2)
  const times = [...new Set(all.map((t) => Math.min(clip.long, t).toFixed(2)))].sort((a, b) => a - b)
  return times.length ? times.map(Number) : [clip.long / 2]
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
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/shards.html?${query}`, { waitUntil: 'commit' })
  await page.waitForFunction(() => document.title === 'ok' || document.title === 'bad', null, { timeout: 110000 })
  await page.evaluate(() => {
    document.body.classList.add('bare')
    window.__night.seen.still = true
  })
  return page
}
const show = (page, name, t) => page.evaluate(([name, t]) => (window.__shards.go(name, t), window.__shards.draw()), [name, t])

async function all([way, size]) {
  const page = await open(size, 'ripe=no')
  const names = list ? list.split(';') : await page.evaluate(() => window.__shards.names)
  for (const when of ['앞', '뒤']) {
    if (when === '뒤') await page.evaluate(() => window.__night.painter.ripen())
    const to = join(folder, `${way}-${when}`)
    mkdirSync(to, { recursive: true })
    for (const name of names)
      for (const t of await page.evaluate(moments, name)) {
        await show(page, name, t)
        await page.screenshot({ path: join(to, `${name}-${t.toFixed(2)}.jpg`), type: 'jpeg', quality: 80, scale: 'css' })
      }
    say(way, when)
  }
}

async function at() {
  const page = await open(size.split('x').map(Number), query)
  for (const s of list.split(';')) {
    const [name, t] = s.split('@')
    await show(page, name, +t)
    await page.screenshot({ path: join(folder, `${name}-${(+t).toFixed(2)}.png`) })
  }
  say('찍음')
}

/** 모든 편을 다 트는 동안 늘어난 셰이더와 텍스처의 수 */
async function count() {
  const grown = []
  for (const query of ['', 'bare']) {
    const page = await open(SIZES.세로, query)
    grown.push(
      await page.evaluate(() => {
        const { names, go, draw, pictures, book } = window.__shards
        const { info } = window.__night
        const read = () => [info.programs.length, info.memory.textures]
        for (const p of [...Object.values(pictures ?? {}), book]) p?.rehearse(true)
        draw()
        const text = [...document.querySelectorAll('.shard-names b')].map((b) => b.textContent)
        for (const p of [...Object.values(pictures ?? {}), book]) p?.rehearse(false)
        const was = read()
        for (const name of names) for (let t = 0; t < 7.5; t += 0.25) (go(name, t), draw())
        return { was, now: read(), text }
      }),
    )
    await page.close()
  }
  const more = grown.map((g) => g.now.map((n, i) => n - g.was[i]))
  if (more[0].join() !== more[1].join()) bad++
  say(`늘어난 셰이더 · 텍스처: 이 일의 것을 넣으면 ${more[0].join(' · ')}, 빼면 ${more[1].join(' · ')}. 미리 그린 이름: ${grown[0].text.join(' / ')} /`)
}

try {
  if (what === 'at') await at()
  else if (what === 'count') await count()
  else await Promise.all(Object.entries(SIZES).map(all))
} finally {
  await Promise.race([Promise.all([browser.close(), server.close()]), new Promise((r) => setTimeout(r, 5000))])
}
process.exit(bad ? 1 : 0)
