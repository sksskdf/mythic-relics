// 수호자 등장 막의 대조 시험 (f505ccd 검증용). verify-254c/fab3.mjs 의 bossPre 를 고쳐 쓴 것.
// 화면 07 꾸밈(holdJs('strike',15))에 덧대 review-set 의 shootChrome 과 같은 차례로 찍고 holdReport(…,'strike') 를 그대로 부른다.
// 사용: node fab4.mjs <bossPre|boss5> <outdir> <runs> [old]
//   old 를 주면 5b037d1 의 moment.mjs (./old/, git show 로 꺼낸 사본) 를 불러 쓴다.
// bossPre: 강타를 고르기 0.1초 앞(장면은 7000ms 부터 고른다)에 r.events.push({type:'boss',…}) (장치가 감싼 길).
//          그 뒤 프레임마다 장면의 tick 앞에서 .bossin 을 떼고 처음 본 프레임을 적는다.
// boss5:   잡은 강타 뒤 5프레임에 boss 를 넣는다 (.bossin 은 떼지 않는다).
// 멈춘 프레임: boss 뒤 tick 마다 r.t 가 앞 tick 과 같으면 1 (앞 프레임의 게임 걸음이 시간을 나아가게 하지 않았다).
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'

const [kind, out, runsArg, which] = process.argv.slice(2)
const MOD = which === 'old' ? './old/moment.mjs' : '../../scripts/shots/moment.mjs'
const { HOLD_INIT, MOMENTS, holdJs, holdReport, waitHeld } = await import(MOD)
const runs = Number(runsArg || 1)
mkdirSync(out, { recursive: true })
const M = MOMENTS.strike
const NEAR3 = 'r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-r.hero.x,f.y-r.hero.y)<72).length>=3'
const PRE = `!done&&performance.now()-t0>6900&&${NEAR3}&&!r.reveal&&!r.picking&&!r.pickQueue.length`
const AT = (n) => `!done&&H.ev&&H.since>=${n}`
const BOSS = `H.bossAt=H.frames;H.pushedAt=H.frames;H.bossReal=Date.now();r.events.push({type:'boss',name:'x',region:2,x:r.hero.x+60,y:r.hero.y})`
const REMOVE = `{const bs=document.querySelectorAll('.bossin'); if(bs.length){if(H.bossSeen==null&&H.bossAt!=null)H.bossSeen=H.frames; if(H.bossAt==null)H.bossEarly=(H.bossEarly||0)+1; bs.forEach((el)=>el.remove())}}`
const STOPC = `if(H.bossAt!=null&&!H.held){H.bTicks=(H.bTicks||0)+1; if(H.bPrevT!=null&&r.t===H.bPrevT)H.bStop=(H.bStop||0)+1; H.bPrevT=r.t}`
const C = {
  bossPre: { before: `${REMOVE} ${STOPC} if(${PRE}){done=true;${BOSS}}` },
  boss5: { before: `${STOPC} if(${AT(5)}){done=true;${BOSS}} if(H.bossAt!=null&&H.bossSeen==null&&document.querySelector('.bossin'))H.bossSeen=H.frames;` },
}
if (!C[kind]) throw new Error('kind?')
const js = holdJs('strike', M.frame)
const extra = `{const H=__hold,t0=performance.now(),inner=H.tick;let done=false; H.tick=(r)=>{ ${C[kind].before} inner(r); }}`
const BLACK_ROWS = `(() => {
  const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
  if (!c) return null
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data
  const rows = (y0, y1) => {
    let n = 0
    for (let y = y0; y < y1; y++) {
      let k = 0
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4
        if (Math.abs(d[o] - 5) <= 12 && Math.abs(d[o + 1] - 3) <= 12 && Math.abs(d[o + 2] - 10) <= 12) k++
      }
      if (k > W * 0.95) n++
    }
    return n
  }
  // 가장자리에서 이어진 줄 (화면 너비 95% 넘게 거의 검정 max<20)
  const edge = (from, dir) => {
    let n = 0
    for (let y = from; y >= 0 && y < H; y += dir) {
      let k = 0
      for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; if (Math.max(d[o], d[o + 1], d[o + 2]) < 20) k++ }
      if (k > W * 0.95) n++; else break
    }
    return n
  }
  return { top: rows(0, Math.round(H * 0.15)), bottom: rows(Math.round(H * 0.85), H), edgeTop: edge(0, 1), edgeBottom: edge(H - 1, -1), height: H, width: W }
})()`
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
    const pe = []
    page.on('pageerror', (e) => pe.push(e.message))
    const file = `${out}/${kind}${which === 'old' ? '-old' : ''}-${i + 1}.png`
    const t0 = Date.now()
    const rec = { kind, mod: which === 'old' ? '5b037d1' : 'HEAD', run: i + 1, file }
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(js)
      await page.evaluate(extra)
      await page.waitForTimeout(M.wait)
      await waitHeld(page, M.timeout)
      await page.screenshot({ path: file })
      rec.shot = true
      rec.black = await page.evaluate(BLACK_ROWS)
      const rep = await holdReport(page, file, 'strike')
      rec.result = 'ok'
      rec.rep = rep
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
      if (e.report) rec.rep = e.report
      if (rec.shot && !rec.black) rec.black = await page.evaluate(BLACK_ROWS).catch(() => null)
    }
    rec.ms = Date.now() - t0
    rec.x = await page.evaluate(`(() => { const H = __hold, r = __game.run; const lastStop = H.held && H.bPrevT != null && H.at && r.t === H.bPrevT ? 1 : 0; return { bossAt: H.bossAt ?? null, bossSeen: H.bossSeen ?? null, bossEarly: H.bossEarly ?? 0, ev: H.ev && H.ev.frame, heldAt: H.at ? H.at.frames : null, frames: H.frames, bTicks: H.bTicks ?? null, bStop: H.bStop != null || H.bossAt != null ? (H.bStop || 0) + lastStop : null, coversTail: H.covers.slice(-3).map((e) => [e.type, e.frame]), bossInLog: H.log.filter((e) => e.type === 'boss').map((e) => e.frame) } })()`).catch((e) => ({ err: String(e) }))
    rec.pageErrors = pe
    if (rec.shot) {
      const py = spawnSync('python', ['-I', new URL('./bars.py', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), file], { encoding: 'utf8' })
      rec.shotBars = (py.stdout || py.stderr || '').trim().split(' ').slice(-4).join(' ')
    }
    const x = rec.x || {}
    rec.diff = x.ev != null && x.bossAt != null ? x.ev - x.bossAt : null
    results.push(rec)
    const a = rec.rep?.at || {}, L = rec.rep?.look || {}
    console.log(`${kind}${which === 'old' ? ' [5b037d1]' : ' [HEAD]'} ${i + 1}: ${rec.result}${rec.msg ? ' — ' + rec.msg.slice(0, 500) : ''} | ${rec.ms}ms | boss@${x.bossAt} seen@${x.bossSeen} early ${x.bossEarly} ev@${x.ev} diff ${rec.diff} held@${x.heldAt} stoppedSinceBoss ${x.bStop}/${x.heldAt != null && x.bossAt != null ? x.heldAt - x.bossAt : '?'} | cb ${JSON.stringify(a.coverBefore)} covers ${JSON.stringify(a.covers)} notice ${JSON.stringify(a.notice)} nShot ${JSON.stringify(rec.rep?.noticeShot)} gameDt ${a.gameDt} | mode ${JSON.stringify(L.far300?.mode)} u40 ${L.under40} | canvasBlack ${JSON.stringify(rec.black)} shotBars ${rec.shotBars} | bossLog ${JSON.stringify(x.bossInLog)} pe ${JSON.stringify(pe)}`)
    await ctx.close()
  }
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  writeFileSync(`${out}/res-${kind}${which === 'old' ? '-old' : ''}.json`, JSON.stringify(results, null, 1))
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
