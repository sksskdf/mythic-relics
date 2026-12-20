// 억지 경우 (5b037d1 용): 화면 07 꾸밈(holdJs('strike'))에 덧대 review-set 의 shootChrome 과 같은 차례로 찍고 holdReport(…,'strike') 를 그대로 부른다.
// 사용: node fab3.mjs <kind> <outdir> [runs] [throttle]
// 게임의 길: 감싼 r.events.push 나 r.pickQueue.push 로만 넣는다. 기록만: unl* · bolt15 (Array.prototype.push.call 등)
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { G, HOLD_INIT, MOMENTS, P, THOR, holdJs, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'

const [kind, out, runsArg, thr] = process.argv.slice(2)
const runs = Number(runsArg || 1)
mkdirSync(out, { recursive: true })
const M = MOMENTS.strike
const NEAR3 = 'r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-r.hero.x,f.y-r.hero.y)<72).length>=3'
// 강타를 고르기 0.1초 앞 (장면은 7000ms 부터 고른다)
const PRE = (ms = 6900) => `!done&&performance.now()-t0>${ms}&&${NEAR3}&&!r.reveal&&!r.picking&&!r.pickQueue.length&&r.classes&&r.classes[0]`
const AT = (n) => `!done&&H.ev&&H.since>=${n}&&r.classes&&r.classes[0]`
const W = ({ before = '', after = '' }) => `{const H=__hold,t0=performance.now(),inner=H.tick;let done=false; H.arms=0; H.f0=null; let prevWant=null; H.tick=(r)=>{ if(H.f0==null){H.f0=H.frames;H.r0=Date.now()} H.lastReal=Date.now(); ${before} inner(r); ${after} if(H.want&&H.want!==prevWant){H.arms++;H.armAt=H.frames} prevWant=H.want; if(H.bossAt!=null&&H.bossSeen==null&&document.querySelector('.bossin'))H.bossSeen=H.frames; if(H.bossSeen!=null&&H.bossGone==null&&!document.querySelector('.bossin')){H.bossGone=H.frames;H.bossGoneReal=Date.now()-H.bossReal} if(H.pushedAt!=null&&H.noticeSeen==null&&document.querySelector('.banner,.area,.bossin,.warn'))H.noticeSeen=H.frames; }}`
const P_ = (code) => `{done=true;H.pushedAt=H.frames;${code}}`
const ev = (o) => `r.events.push(${o})`
const CLS = `r.classes[0].id`
const BOLT = `r.events.push({type:'bolt',pts:[[r.hero.x+40,r.hero.y-120],[r.hero.x+30,r.hero.y-60],[r.hero.x+40,r.hero.y]]})`
const URF = `Array.prototype.push.call(r.events,{type:'relicFound',from:'elite',x:r.hero.x,y:r.hero.y})`
const UNLOCK = (n) => ev(`{type:'unlock',title:'묶음 효과',name:'시험 ${n}',desc:'억지로 넣은 안내',synergy:false}`)
let js = holdJs('strike', M.frame), extra = '', timeout = M.timeout, wait = M.wait
const C = {
  tail: { before: `if(${PRE()})${P_(`r.pickQueue.push('ruin')`)}` },
  awakePre: { before: `if(${PRE(6700)})${P_(ev(`{type:'awake',cls:${CLS},level:2,x:r.hero.x,y:r.hero.y}`))}` },
  fusePre: { before: `if(${PRE(6700)})${P_(ev(`{type:'fuse',cls:${CLS},x:r.hero.x,y:r.hero.y,first:false,patron:false}`))}` },
  vowPre: { before: `if(${PRE()})${P_(ev(`{type:'vow',cls:${CLS},x:r.hero.x,y:r.hero.y}`))}` },
  vow5: { before: `if(${AT(5)})${P_(ev(`{type:'vow',cls:${CLS},x:r.hero.x,y:r.hero.y}`))}` },
  ambush3: { before: `if(${AT(3)})${P_(ev(`{type:'ambush',x:r.hero.x,y:r.hero.y}`))}` },
  ambushPre: { before: `if(${PRE()})${P_(ev(`{type:'ambush',x:r.hero.x,y:r.hero.y}`))}` },
  overlap5: { before: `if(${AT(5)})${P_(`r.pickQueue.push('elite')`)}` },
  awake8: { before: `if(${AT(8)})${P_(ev(`{type:'awake',cls:${CLS},level:2,x:r.hero.x,y:r.hero.y}`))}` },
  shrinePre: { before: `if(${PRE()})${P_(ev(`{type:'shrine',region:2,first:true,x:r.hero.x+30,y:r.hero.y}`))}` },
  shrine5: { before: `if(${AT(5)})${P_(ev(`{type:'shrine',region:2,first:true,x:r.hero.x+30,y:r.hero.y}`))}` },
  unlock2Pre: { before: `if(${PRE()})${P_(`${UNLOCK(1)};${UNLOCK(2)}`)}` },
  unlock14: { before: `if(${AT(14)})${P_(UNLOCK(1))}` },
  unlock15: { before: `if(${AT(15)})${P_(UNLOCK(1))}` },
  regionPre: { before: `if(${PRE()})${P_(ev(`{type:'region',region:2,name:'x'}`))}` },
  region5: { before: `if(${AT(5)})${P_(ev(`{type:'region',region:2,name:'x'}`))}` },
  gatePre: { before: `if(${PRE()})${P_(ev(`{type:'gate',region:2,x:r.hero.x+60,y:r.hero.y}`))}` },
  bossPre: { before: `if(${PRE()})${P_(`H.bossAt=H.frames;H.bossReal=Date.now();${ev(`{type:'boss',name:'x',region:2,x:r.hero.x+60,y:r.hero.y}`)}`)}` },
  bossVic: { before: `if(${PRE()})${P_(`H.bossAt=H.frames;H.bossReal=Date.now();${ev(`{type:'boss',name:'x',region:2,x:r.hero.x+60,y:r.hero.y}`)}`)} if(H.bossAt!=null&&H.vic==null&&H.frames-H.bossAt>=(+H.vicLo||98)&&H.frames-H.bossAt<=(+H.vicHi||104)&&${NEAR3}&&!r.reveal&&!r.picking){H.vic=H.frames;${ev(`{type:'victory',x:r.hero.x+3000,y:r.hero.y,foes:[]}`)}}` },
  boss5: { before: `if(${AT(5)})${P_(`H.bossAt=H.frames;${ev(`{type:'boss',name:'x',region:2,x:r.hero.x+60,y:r.hero.y}`)}`)}` },
  // 기록만
  unlCall: { after: `if(!done&&H.want&&!H.ev)${P_(URF)}` },
  unl5: { before: `if(${AT(5)})${P_(URF)}` },
  unl10: { before: `if(${AT(10)})${P_(URF)}` },
  unl15: { before: `if(${AT(15)})${P_(URF)}` },
  bolt15: { before: `if(${AT(15)})${P_(BOLT)}` },
}
if (kind === 'never') { js = `${P} ${G} ${THOR} {const H=__hold; H.want={type:"thunder"}; H.tick=(r)=>{r.cds.c_thor=99}} __hold.after=${M.frame};`; timeout = 4000; wait = 0 }
else if (C[kind]) extra = W(C[kind])
else throw new Error('kind?')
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
    if (thr) { const s = await ctx.newCDPSession(page); await s.send('Emulation.setCPUThrottlingRate', { rate: Number(thr) }) }
    const file = `${out}/${kind}${thr ? '-thr' + thr : ''}-${i + 1}.png`
    const t0 = Date.now()
    const rec = { kind, thr: thr ?? null, run: i + 1, file }
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(js)
      if (extra) await page.evaluate(extra)
      await page.waitForTimeout(wait)
      await waitHeld(page, timeout)
      await page.screenshot({ path: file })
      rec.selfNotice = await page.evaluate('[...document.querySelectorAll(".banner,.area,.bossin,.warn")].map((el) => el.className.trim() + ":" + el.textContent.slice(0,20))')
      const rep = await holdReport(page, file, 'strike')
      rec.result = 'ok'
      rec.rep = rep
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
      if (e.report) rec.rep = e.report
    }
    rec.ms = Date.now() - t0
    rec.x = await page.evaluate(`(() => { const H = __hold; const fps = H.lastReal && H.r0 && H.lastReal > H.r0 ? +(((H.at ? H.at.frames : H.frames) - H.f0) / (H.lastReal - H.r0) * 1000).toFixed(1) : null; return { pushedAt: H.pushedAt ?? null, armAt: H.armAt ?? null, arms: H.arms ?? null, noticeSeen: H.noticeSeen ?? null, bossAt: H.bossAt ?? null, bossSeen: H.bossSeen ?? null, bossGone: H.bossGone ?? null, bossGoneReal: H.bossGoneReal ?? null, vic: H.vic ?? null, sinceBossAtHold: H.bossAt != null && H.at ? +((H.at.frames - H.bossAt) / 60).toFixed(3) : null, fps, ev: H.ev && H.ev.frame, frames: H.frames, log: H.log.filter((e) => e.type !== 'kill').slice(-8).map((e) => [e.type, e.from || e.state || e.level || '', e.frame]) } })()`).catch(() => null)
    rec.pageErrors = pe
    rec.inj = rec.x && rec.x.pushedAt != null ? 'pushed' : 'NOT-INJECTED'
    results.push(rec)
    const a = rec.rep?.at || {}, L = rec.rep?.look || {}
    console.log(`${kind}${thr ? ' thr' + thr : ''} ${i + 1}: ${rec.result}${rec.msg ? ' — ' + rec.msg.slice(0, 400) : ''} | ${rec.ms}ms | ev ${a.event?.type}@${a.event?.frame} since ${a.since} reveal ${a.reveal} covers ${JSON.stringify(a.covers)} cb ${JSON.stringify(a.coverBefore)} notice ${JSON.stringify(a.notice)} nShot ${JSON.stringify(rec.rep?.noticeShot)} self ${JSON.stringify(rec.selfNotice)} | mode ${JSON.stringify(L.far300?.mode)} share ${L.far300?.share} u40 ${L.under40} | ${rec.inj} pe ${JSON.stringify(pe)} | x ${JSON.stringify(rec.x)}`)
    await ctx.close()
  }
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  writeFileSync(`${out}/res-${kind}${thr ? '-thr' + thr : ''}.json`, JSON.stringify(results, null, 1))
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
