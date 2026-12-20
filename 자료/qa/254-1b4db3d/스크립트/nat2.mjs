// 고치지 않은 화면 07(strike) · 26(relic)을 여러 번: review-set 의 shootChrome 과 같은 차례로 찍고 도구의 holdReport 를 그대로 부른다.
// 덧붙여 (게임을 바꾸지 않고) 도구와 같은 DOM 사각형으로 먼 바닥의 1 · 2 · 3위 색과 몫을 따로 센다, 사건 앞뒤의 덮는 사건 · 각성 · 합성을 적는다.
// 사용: node nat2.mjs <strike|relic> <outdir> <runs>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'
import { readPng } from '../../scripts/shots/png.mjs'

const [name, out, runsArg] = process.argv.slice(2)
const runs = Number(runsArg || 3)
mkdirSync(out, { recursive: true })
const M = MOMENTS[name]
const src = readFileSync('scripts/shots/moment.mjs', 'utf8')
const DOM_RECTS_RAW = src.slice(src.indexOf('const DOM_RECTS = `') + 'const DOM_RECTS = `'.length, src.indexOf('`', src.indexOf('const DOM_RECTS = `') + 20))
const DOM_RECTS = new Function('return `' + DOM_RECTS_RAW + '`')()
const inRects = (rects, x, y) => rects.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)
function top3(img, hero, rects) {
  const { width: W, height: H, data } = img
  const c = new Map(); let n = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (hero && x >= hero.x - 50 && x < hero.x + 50 && y >= hero.y - 50 && y < hero.y + 50) continue
    if (inRects(rects, x, y)) continue
    if ((x - hero.x) ** 2 + (y - hero.y) ** 2 <= 300 * 300) continue
    const o = (y * W + x) * 4, k = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2]
    c.set(k, (c.get(k) ?? 0) + 1); n++
  }
  return [...c].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => [[k >> 16, (k >> 8) & 255, k & 255], +(v / n).toFixed(3)])
}
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
let browser
const results = []
try {
  await waitForServer(url + '/')
  browser = await chromium.launch({ executablePath: findBrowser() })
  for (let i = 0; i < runs; i++) {
    const [w, h] = M.size.split('x').map(Number)
    const ctx = await browser.newContext({ viewport: { width: w, height: h } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const file = `${out}/r${i + 1}.png`
    const rec = { run: i + 1, file }
    const t0 = Date.now()
    let rects = null
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(holdJs(name, M.frame))
      await page.waitForTimeout(M.wait)
      await waitHeld(page, M.timeout)
      await page.screenshot({ path: file })
      rects = await page.evaluate(DOM_RECTS)
      const rep = await holdReport(page, file, name)
      rec.result = 'ok'
      rec.at = rep.at; rec.far = rep.look.far300; rec.still = { canvasSame: rep.still.canvasSame, shotDiff: rep.still.shotDiff, outside: rep.still.shotDiffOutsideDom }
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
      if (e.report) { rec.at = e.report.at; rec.far = e.report.look?.far300 }
    }
    rec.ms = Date.now() - t0
    try { if (rects && rec.at?.hero) rec.top3 = top3(readPng(file), rec.at.hero, rects) } catch (e) { rec.top3err = String(e) }
    rec.ctx = await page.evaluate(`(() => { const H = __hold, ev = H.ev; if (!ev) return null; return H.log.filter((e) => e.type !== 'kill' && e.frame >= ev.frame - 240).map((e) => [e.type, e.from || e.state || e.level || '', e.frame - ev.frame]) })()`).catch(() => null)
    rec.pageErrors = errors
    rec.lifeKills = await page.evaluate('__game.run.lifeKills').catch(() => null)
    results.push(rec)
    const a = rec.at || {}
    console.log(`${name} ${i + 1}: ${rec.result}${rec.msg ? ' ' + rec.msg : ''} | ev ${a.event?.type}${a.event?.from ? ':' + a.event.from : ''} since ${a.since} reveal ${a.reveal} gameDt ${a.gameDt} stopped ${a.stopped} relicAgo ${a.relicAgo} covers ${JSON.stringify(a.covers)} err ${a.err} | mode ${JSON.stringify(rec.far?.mode)} share ${rec.far?.share} | top3 ${JSON.stringify(rec.top3)} | hero ${JSON.stringify(a.hero)} | kills ${rec.lifeKills} | ctx ${JSON.stringify(rec.ctx)}`)
    await ctx.close()
  }
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  writeFileSync(`${out}/res.json`, JSON.stringify(results, null, 1))
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
