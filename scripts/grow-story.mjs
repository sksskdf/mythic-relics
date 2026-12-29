/**
 * 성장 스토리보드(#304)를 찍는다 (grow.html). 크롬은 보이지 않게 하나만 띄우고, 끝나면 닫는다.
 *   node scripts/grow-story.mjs still <나올 폴더> [1,2,4]         번호마다 한 장 (번호@시각 이면 그때)
 *   node scripts/grow-story.mjs mute <나올 폴더>                   열다섯 장을 글 없이
 *   node scripts/grow-story.mjs strip <나올 폴더> bare,pick [0.2]  장면을 잘게 훑는다
 *   node scripts/grow-story.mjs film <나올 폴더>  [화질 27]        1~14번을 이은 영상
 *   node scripts/grow-story.mjs pair <나올 폴더>                   15번의 짧은 영상
 *   node scripts/grow-story.mjs way <나올 폴더> charge,rally,graze [27]  싸우는 법 하나씩의 영상
 *   node scripts/grow-story.mjs at <나올 폴더> charge@1.4,rally@1.9     장면의 그 때 그림
 *   node scripts/grow-story.mjs short <나올 폴더> 1+2,3,4 [23] [780]   휴대폰 크기의 짧은 영상과, 1초를 여덟으로 나눠 겹친 그림 (short.ts). 1+2 는 위아래로 붙인 한 편, 끝의 둘은 화질과 가로
 *   node scripts/grow-story.mjs peek <나올 폴더> 1@0.5,4@3.3        짧은 영상의 그 때 그림
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser } from './lib/local.mjs'

const [what, folder, list = '', every = '0.2'] = process.argv.slice(2)
if (!['still', 'mute', 'strip', 'film', 'pair', 'way', 'at', 'short', 'peek'].includes(what) || !folder) throw new Error('쓰는 법은 파일 머리에 있다')
mkdirSync(folder, { recursive: true })
const server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } })
await server.listen()
const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
let bad = 0
const put = (name, data) => writeFileSync(join(folder, name), Buffer.from(data, 'base64'))
const from = Date.now()
const spent = () => `${((Date.now() - from) / 1000).toFixed(1)}초`
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.setDefaultTimeout(0)
  page.on('pageerror', (e) => (bad++, console.error('!!', e.message)))
  page.on('console', (m) => m.type() === 'error' && (bad++, console.error('!!', m.text().slice(0, 1500))))
  const open = async (query = '') => {
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/grow.html${query}`, { waitUntil: 'commit' })
    await page.waitForFunction(() => document.title === 'ok' || document.title === 'bad', null, { timeout: 110000 })
    console.log('섰다', query, spent())
  }
  // 짧은 영상은 하나마다 페이지를 새로 연다
  if (what !== 'short' && what !== 'peek') await open()
  if (what === 'mute') await page.evaluate(() => (window.__film.f.view.mute = true))
  if (what === 'still' || what === 'mute')
    for (const s of list ? list.split(',') : Array.from({ length: 15 }, (_, i) => String(i + 1))) {
      const [no, when] = s.split('@').map(Number)
      put(`${String(no).padStart(2, '0')}${when === undefined ? '' : `@${when}`}.jpg`, (await page.evaluate(([no, when]) => window.__film.still(no, when), [no, when])).split(',')[1])
      console.log(s, spent())
    }
  else if (what === 'peek')
    for (const s of list.split(',')) {
      const [name, t] = s.split('@')
      await open(`?short=${name}`)
      put(`${s}.png`, (await page.evaluate((t) => window.__short.at(t), +t)).split(',')[1])
    }
  else if (what === 'short')
    for (const name of list.split(',')) {
      await open(`?short=${name}${process.argv[6] ? `&wide=${process.argv[6]}` : ''}`)
      const { data, slices, sheet, told, ...rest } = await page.evaluate((q) => window.__short.film(q), process.argv[5] ? +process.argv[5] : 23)
      put(`${name}.mp4`, data)
      put(`${name}.jpg`, sheet.split(',')[1])
      mkdirSync(join(folder, name), { recursive: true })
      slices.forEach((s, i) => put(join(name, `${String(i + 1).padStart(2, '0')}.jpg`), s.split(',')[1]))
      console.log(name, JSON.stringify(rest), `${((data.length * 0.75) / 1e6).toFixed(1)}MB`, spent())
      for (const one of told) console.log(one.map((o) => `${o.at} ${o.what}`).join(' | '))
    }
  else if (what === 'strip')
    for (const name of list.split(',')) {
      const shots = await page.evaluate(([n, e]) => window.__film.strip(n, e), [name, +every])
      shots.forEach((s, i) => put(`${name}-${String(i).padStart(2, '0')}.jpg`, s.split(',')[1]))
      console.log(name, shots.length, spent())
    }
  else if (what === 'at')
    for (const s of list.split(',')) {
      const [name, t] = s.split('@')
      put(`${s}.jpg`, (await page.evaluate(([n, t]) => window.__film.at(n, t), [name, +t])).split(',')[1])
    }
  else if (what === 'way')
    for (const name of list.split(',')) {
      const { data, ...told } = await page.evaluate(([n, q]) => window.__film.way(n, q), [name, process.argv[5] ? +process.argv[5] : 27])
      put(`${name}.mp4`, data)
      console.log(name, JSON.stringify(told), `${((data.length * 0.75) / 1e6).toFixed(1)}MB`, spent())
    }
  else {
    const { data, ...told } = await page.evaluate(([what, list]) => window.__film[what === 'film' ? 'record' : 'pair'](+list || 27), [what, list])
    put(what === 'film' ? '성장.mp4' : '다른-길.mp4', data)
    console.log(JSON.stringify(told), `${((data.length * 0.75) / 1e6).toFixed(1)}MB`, spent())
  }
} finally {
  await Promise.race([Promise.all([browser.close(), server.close()]), new Promise((r) => setTimeout(r, 5000))])
}
process.exit(bad ? 1 : 0)
