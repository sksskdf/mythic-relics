// 고치지 않은 화면 07(strike) · 26(relic)을 여러 번 (5b037d1 용): review-set 의 shootChrome 과 같은 차례로 찍고 holdReport 를 그대로 부른다.
// 사용: node nat3.mjs <strike|relic> <outdir> <runs> [throttle]
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'

const [name, out, runsArg, thr] = process.argv.slice(2)
const runs = Number(runsArg || 3)
mkdirSync(out, { recursive: true })
const M = MOMENTS[name]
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
    if (thr) { const s = await ctx.newCDPSession(page); await s.send('Emulation.setCPUThrottlingRate', { rate: Number(thr) }) }
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const file = `${out}/r${i + 1}.png`
    const rec = { name, run: i + 1, file }
    const t0 = Date.now()
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(holdJs(name, M.frame))
      await page.waitForTimeout(M.wait)
      await waitHeld(page, M.timeout)
      await page.screenshot({ path: file })
      rec.selfNotice = await page.evaluate('[...document.querySelectorAll(".banner,.area,.bossin,.warn")].map((el) => el.className.trim())')
      const rep = await holdReport(page, file, name)
      rec.result = 'ok'
      rec.rep = rep
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
      if (e.report) rec.rep = e.report
    }
    rec.ms = Date.now() - t0
    rec.pageErrors = errors
    results.push(rec)
    const a = rec.rep?.at || {}, L = rec.rep?.look || {}
    console.log(`${name} ${i + 1}: ${rec.result}${rec.msg ? ' ' + rec.msg : ''} | ${rec.ms}ms | ev ${a.event?.type}${a.event?.from ? ':' + a.event.from : ''}@${a.event?.frame} since ${a.since} reveal ${a.reveal} gameDt ${a.gameDt} stopped ${a.stopped} covers ${JSON.stringify(a.covers)} coverBefore ${JSON.stringify(a.coverBefore)} notice ${JSON.stringify(a.notice)} noticeShot ${JSON.stringify(rec.rep?.noticeShot)} self ${JSON.stringify(rec.selfNotice)} | mode ${JSON.stringify(L.far300?.mode)} share ${L.far300?.share} u40 ${L.under40} | canvasSame ${rec.rep?.still?.canvasSame} | err ${a.err} pe ${errors.length}`)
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
