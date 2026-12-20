// 도구 밖에서 붙잡힘 확인: moment.mjs 의 내보낸 것으로 장면을 띄워, 붙잡힌 뒤 1초 간격으로 스크린숏 셋과 캔버스 toDataURL 셋을 얻는다.
// 사용: node holdcheck.mjs <strike|relic> <outdir>
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs, waitHeld } from '../../scripts/shots/moment.mjs'
import { readPng } from '../../scripts/shots/png.mjs'

const [name, out] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const M = MOMENTS[name]
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
let browser
try {
  await waitForServer(url + '/')
  browser = await chromium.launch({ executablePath: findBrowser() })
  const [w, h] = M.size.split('x').map(Number)
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await ctx.newPage()
  await page.addInitScript(HOLD_INIT)
  await page.goto(url + M.path)
  await page.waitForTimeout(1500)
  await page.evaluate(holdJs(name, M.frame))
  await page.waitForTimeout(M.wait)
  const at = await waitHeld(page, M.timeout)
  const urls = [], shots = [], frames = []
  for (let i = 0; i < 3; i++) {
    if (i) await page.waitForTimeout(1000)
    const f = `${out}/s${i}.png`
    await page.screenshot({ path: f })
    shots.push(readPng(f))
    urls.push(await page.evaluate(`(() => { const c=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width*b.height-a.width*a.height)[0]; return c.width+'x'+c.height+'|'+c.toDataURL('image/png') })()`))
    frames.push(await page.evaluate('__hold.frames'))
  }
  const canvasCount = await page.evaluate(`document.querySelectorAll('canvas').length`)
  const diff = (a, b) => {
    let n = 0, box = null
    for (let i = 0; i < a.width * a.height; i++) {
      const o = i * 4
      if (a.data[o] !== b.data[o] || a.data[o + 1] !== b.data[o + 1] || a.data[o + 2] !== b.data[o + 2]) {
        n++
        const x = i % a.width, y = (i / a.width) | 0
        box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y]
      }
    }
    return { n, box }
  }
  const kills = await page.evaluate('(() => { const r = __game.run; return { lifeKills: r.lifeKills, classes: r.classes.map((c) => [c.id, c.awake, c.k0]) } })()')
  const log = await page.evaluate('__hold.log.filter(e=>e.type!=="kill").slice(-6)')
  const res = {
    at, frames, canvasCount, kills, log,
    canvasSize: urls[0].split('|')[0],
    dataUrlSame01: urls[0] === urls[1], dataUrlSame02: urls[0] === urls[2], dataUrlLen: urls.map((u) => u.length),
    shotDiff01: diff(shots[0], shots[1]), shotDiff02: diff(shots[0], shots[2]),
  }
  writeFileSync(`${out}/res.json`, JSON.stringify(res, null, 1))
  console.log(JSON.stringify(res))
  await ctx.close()
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
