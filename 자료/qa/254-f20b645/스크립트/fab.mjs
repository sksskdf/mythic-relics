// 조용한 실패 만들기: moment.mjs 의 것을 가져와 꾸밈만 바꿔, review-set 의 shootChrome 과 같은 차례로 찍고 holdReport 를 부른다.
// 사용: node fab.mjs <never|relicoverlap|tail> <outdir> [runs]
//  never: 강타를 영영 풀지 않는다 (want 는 세우되 c_thor=99 를 계속). 제한 4초
//  relicoverlap: 화면 07 의 꾸밈에서 유물 지우기(NO_RELIC)를 뺀 것 + 유물 정예가 72 안에 있을 때만 강타를 부른다 (옛 07 흐름을 억지로)
//  tail: 화면 07 의 꾸밈 그대로에, T 조금 앞에서 한 번 r.pickQueue.push('ruin') (폐허 유물을 주운 것과 같은 길)
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { G, HOLD_INIT, MOMENTS, P, THOR, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'

const [kind, out, runsArg] = process.argv.slice(2)
const runs = Number(runsArg || 1)
mkdirSync(out, { recursive: true })
const M = { ...MOMENTS.strike }
let extra = ''
let timeout = M.timeout
if (kind === 'never') {
  M.js = `${P} ${G} ${THOR} {const H=__hold; H.want={type:"thunder"}; H.tick=(r)=>{r.cds.c_thor=99}}`
  timeout = 4000
} else if (kind === 'relicoverlap') {
  // STRIKE 에서 NO_RELIC 을 빼고, 유물을 가진 산 정예가 72 안에 있을 때 강타를 부른다
  M.js = `${P} ${G} ${THOR} {const H=__hold,t0=performance.now();let armed=false; H.tick=(r)=>{ if(armed||performance.now()-t0<7000)return; const h=r.hero,near=r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-h.x,f.y-h.y)<72).length,rel=r.foes.some(f=>f.hp>0&&f.kind==="elite"&&f.relic&&Math.hypot(f.x-h.x,f.y-h.y)<40); if(rel&&!r.picking&&!r.reveal&&!r.pickQueue.length&&H.hero){r.cds.c_thor=0;armed=true;H.want={type:"thunder"}}else r.cds.c_thor=99}}`
  timeout = 40000
} else if (kind === 'tail') {
  extra = `{const H=__hold,t0=performance.now(),inner=H.tick;let done=false; H.tick=(r)=>{ const h=r.hero; if(!done&&performance.now()-t0>5900&&r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-h.x,f.y-h.y)<72).length>=3&&!r.reveal&&!r.picking){done=true; H.pushedAt=H.frames; r.pickQueue.push('ruin')} inner(r)}}`
} else if (kind === 'overlap5') {
  // 화면 07 꾸밈 그대로, thunder 뒤 5프레임에 유물 줍기를 대기 줄에 넣는다 (끌려온 유물이 빨리 닿은 것과 같은 길)
  extra = `{const H=__hold,inner=H.tick;let done=false; H.tick=(r)=>{ if(!done&&H.ev&&H.since>=5){done=true; H.pushedAt=H.frames; r.pickQueue.push('elite')} inner(r)}}`
} else throw new Error('kind?')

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
    const t0 = Date.now()
    const rec = { run: i }
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(`${M.js} __hold.after=${M.frame};`)
      if (extra) await page.evaluate(extra)
      await page.waitForTimeout(kind === 'never' ? 0 : M.wait)
      await waitHeld(page, timeout)
      await page.screenshot({ path: file })
      // review-set 과 같게 'strike' 이름으로 확인한다 (expect · frame 이 화면 07 의 것)
      const rep = await holdReport(page, file, 'strike')
      rec.result = 'ok'
      rec.at = rep.at
      rec.look = { darkest: rep.look.darkest, far300: rep.look.far300 }
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
      if (e.report) rec.at = e.report.at
    }
    rec.ms = Date.now() - t0
    rec.log = await page.evaluate('__hold.log.filter(e=>e.type!=="kill").slice(-8)').catch(() => null)
    rec.ev = await page.evaluate("__hold.ev").catch(() => null); rec.pushedAt = await page.evaluate("__hold.pushedAt").catch(() => null)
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
