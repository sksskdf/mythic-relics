// 꾸밈을 바꾸지 않은 화면 07(strike)을 여러 번: 무장 프레임과 thunder 프레임, 무장 · thunder 때 72 안의 산 적, 붙잡기 전 relicFound, 각성 처치 수, 멈춤 프레임
// 사용: node natural.mjs <outdir> <runs>
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { HOLD_INIT, MOMENTS, holdJs, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'

const [out, runsArg] = process.argv.slice(2)
const runs = Number(runsArg || 8)
mkdirSync(out, { recursive: true })
const M = MOMENTS.strike
// 관찰만 하는 감싸개 (게임 상태는 바꾸지 않는다)
const WATCH = `{const H=__hold,inner=H.tick; H.obs={near:[]}; H.tick=(r)=>{inner(r); const h=r.hero, n=r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-h.x,f.y-h.y)<72).length; H.obs.near.push([H.frames,n]); if(H.obs.near.length>40)H.obs.near.shift(); if(H.want&&H.obs.armAt==null){H.obs.armAt=H.frames;H.obs.armNear=n}}}`
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
let browser
const results = []
try {
  await waitForServer(url + '/')
  browser = await chromium.launch({ executablePath: findBrowser() })
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await ctx.newPage()
    const file = `${out}/r${i}.png`
    const rec = { run: i }
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(holdJs('strike', M.frame))
      await page.evaluate(WATCH)
      await page.waitForTimeout(M.wait)
      await waitHeld(page, M.timeout)
      await page.screenshot({ path: file })
      const rep = await holdReport(page, file, 'strike')
      rec.result = 'ok'
      rec.at = rep.at
      rec.look = { darkest: rep.look.darkest, far300: rep.look.far300.median }
      rec.dtGame = +(rep.at.t - rep.at.event.t).toFixed(4)
      rec.frozenFrames = 15 - Math.round(rec.dtGame * 60)
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
    }
    const d = await page.evaluate(`(() => { const H = __hold, r = __game.run; const ev = H.ev; const nearAtThunder = ev ? (H.obs.near.find(([f]) => f === ev.frame) || [])[1] : null; const nearBefore = ev ? (H.obs.near.find(([f]) => f === ev.frame - 1) || [])[1] : null;
      return { armAt: H.obs.armAt, armNear: H.obs.armNear, thunderFrame: ev && ev.frame, nearAfterThunderStep: nearAtThunder, nearTickBefore: nearBefore,
        killsOnThunderFrame: ev ? H.log.filter((e) => e.type === 'kill' && e.frame === ev.frame).length : null,
        relicFound: H.log.filter((e) => e.type === 'relicFound').map((e) => [e.from, e.frame]),
        events: H.log.filter((e) => e.type !== 'kill').map((e) => [e.type, e.level || e.from || '', e.frame]),
        lifeKills: r.lifeKills, classes: r.classes.map((c) => [c.id, c.awake, c.k0]), err: H.err } })()`).catch((e) => ({ evalErr: String(e) }))
    Object.assign(rec, d)
    results.push(rec)
    console.log(JSON.stringify(rec))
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
