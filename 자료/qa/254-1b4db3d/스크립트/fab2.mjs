// 억지 경우 (1b4db3d 용, 자기 시험과 다른 손): 화면 07 꾸밈(holdJs('strike'))에 덧대 review-set 의 shootChrome 과 같은 차례로 찍고 holdReport(…,'strike') 를 그대로 부른다.
// 사용: node fab2.mjs <kind> <outdir> [runs]
//  tail        T 0.1초 앞(72 안 적 셋 이상, 연출 없음)에 r.pickQueue.push('ruin')
//  overlap5    thunder 뒤 5프레임에 r.pickQueue.push('elite')
//  never       강타를 영영 풀지 않음 (want 만 세움), 제한 4초
//  unlogged10  thunder 뒤 10프레임에 Array.prototype.push.call(r.events, relicFound elite) (장치 기록을 피함)
//  unloggedArm 무장한 프레임에 같은 것 (자기 시험과 같은 자리)
//  miss        처음 무장한 프레임에 72 안의 적을 모두 400 밖으로 옮겨 강타를 헛나가게 한다 → 무엇이 잡히나
//  bolt13      thunder 뒤 13프레임에 bolt 사건(주인공 둘레) → 붙잡는 프레임에 번쩍임 0.05-2/60
//  bolt15      thunder 뒤 15프레임(붙잡는 프레임)에 bolt 사건 → 번쩍임 0.05 그대로
//  awake8      thunder 뒤 8프레임에 awake 사건(기록을 거침) → covers 로 FAIL 이어야
//  fuse3       thunder 뒤 3프레임에 fuse 사건(기록을 거침) → covers 로 FAIL 이어야
//  awakePre    T 0.3초 앞에 awake 사건 → 사건 앞의 오르는 빛이 남은 채 ok 인지 본다 (기준 밖, 본 대로 적는다)
//  throw3      thunder 뒤 3프레임에 장면 tick 이 던진다 → __hold.err 로 FAIL 이어야
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { G, HOLD_INIT, MOMENTS, P, THOR, holdJs, holdReport, waitHeld } from '../../scripts/shots/moment.mjs'

const [kind, out, runsArg] = process.argv.slice(2)
const runs = Number(runsArg || 1)
mkdirSync(out, { recursive: true })
const M = MOMENTS.strike
const NEAR3 = 'r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-r.hero.x,f.y-r.hero.y)<72).length>=3'
const W = (body, after = false) => `{const H=__hold,t0=performance.now(),inner=H.tick;let done=false; H.arms=0; let prevWant=null; H.tick=(r)=>{ ${after ? 'inner(r);' : ''} ${body} ${after ? '' : 'inner(r);'} if(H.want&&H.want!==prevWant)H.arms++; prevWant=H.want }}`
const BOLT = `r.events.push({type:'bolt',pts:[[r.hero.x+40,r.hero.y-120],[r.hero.x+30,r.hero.y-60],[r.hero.x+40,r.hero.y]]})`
let js = holdJs('strike', M.frame), extra = '', timeout = M.timeout, wait = M.wait
switch (kind) {
  case 'tail': extra = W(`if(!done&&performance.now()-t0>6900&&${NEAR3}&&!r.reveal&&!r.picking&&!r.pickQueue.length){done=true;H.pushedAt=H.frames;r.pickQueue.push('ruin')}`); break
  case 'overlap5': extra = W(`if(!done&&H.ev&&H.since>=5){done=true;H.pushedAt=H.frames;r.pickQueue.push('elite')}`); break
  case 'never': js = `${P} ${G} ${THOR} {const H=__hold; H.want={type:"thunder"}; H.tick=(r)=>{r.cds.c_thor=99}} __hold.after=${M.frame};`; timeout = 4000; wait = 0; break
  case 'unlogged10': extra = W(`if(!done&&H.ev&&H.since>=10){done=true;H.pushedAt=H.frames;Array.prototype.push.call(r.events,{type:'relicFound',from:'elite',x:r.hero.x,y:r.hero.y})}`); break
  case 'unloggedArm': extra = W(`if(!done&&H.want&&!H.ev){done=true;H.pushedAt=H.frames;Array.prototype.push.call(r.events,{type:'relicFound',from:'elite',x:r.hero.x,y:r.hero.y})}`, true); break
  case 'miss': extra = W(`if(!done&&H.want&&!H.ev){done=true;H.pushedAt=H.frames;H.moved=0;for(const f of r.foes){const d=Math.hypot(f.x-r.hero.x,f.y-r.hero.y); if(d<120){f.x=r.hero.x+(f.x-r.hero.x)/(d||1)*400;f.y=r.hero.y+(f.y-r.hero.y)/(d||1)*400;H.moved++}}}`, true); break
  case 'bolt13': extra = W(`if(!done&&H.ev&&H.since>=13){done=true;H.pushedAt=H.frames;${BOLT}}`); break
  case 'bolt15': extra = W(`if(!done&&H.ev&&H.since>=15){done=true;H.pushedAt=H.frames;${BOLT}}`); break
  case 'awake8': extra = W(`if(!done&&H.ev&&H.since>=8){done=true;H.pushedAt=H.frames;r.events.push({type:'awake',cls:'thor',level:1,x:r.hero.x,y:r.hero.y})}`); break
  case 'fuse3': extra = W(`if(!done&&H.ev&&H.since>=3){done=true;H.pushedAt=H.frames;r.events.push({type:'fuse',cls:'thor',x:r.hero.x,y:r.hero.y,first:false,patron:false})}`); break
  case 'awakePre': extra = W(`if(!done&&performance.now()-t0>6700){done=true;H.pushedAt=H.frames;r.events.push({type:'awake',cls:'thor',level:1,x:r.hero.x,y:r.hero.y})}`); break
  case 'throw3': extra = W(`if(!done&&H.ev&&H.since>=3){done=true;H.pushedAt=H.frames;throw new Error('fab throw')}`); break
  default: {
    // unl<N>: thunder 뒤 N프레임에 기록을 피한 relicFound. tailF<초×10>: tail 과 같되, ruin relicFound 가 난 다음 프레임에 __game.freeze 를 걸어 막의 시계를 세운다
    const u = kind.match(/^unl(\d+)$/), tf = kind.match(/^tailF(\d+)$/)
    if (u) extra = W(`if(!done&&H.ev&&H.since>=${u[1]}){done=true;H.pushedAt=H.frames;Array.prototype.push.call(r.events,{type:'relicFound',from:'elite',x:r.hero.x,y:r.hero.y})}`)
    else if (tf) extra = W(`if(!done&&performance.now()-t0>6900&&${NEAR3}&&!r.reveal&&!r.picking&&!r.pickQueue.length){done=true;H.pushedAt=H.frames;r.pickQueue.push('ruin')} if(done&&!H.froze&&H.log.some(e=>e.type==='relicFound'&&e.from==='ruin')){H.froze=H.frames;__game.freeze=${Number(tf[1]) / 10}}`)
    else throw new Error('kind?')
  }
}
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
    const file = `${out}/${kind}-${i + 1}.png`
    const t0 = Date.now()
    const rec = { kind, run: i + 1, file }
    try {
      await page.addInitScript(HOLD_INIT)
      await page.goto(url + M.path)
      await page.waitForTimeout(1500)
      await page.evaluate(js)
      if (extra) await page.evaluate(extra)
      await page.waitForTimeout(wait)
      await waitHeld(page, timeout)
      await page.screenshot({ path: file })
      const rep = await holdReport(page, file, 'strike')
      rec.result = 'ok'
      rec.at = rep.at; rec.far = rep.look.far300
    } catch (e) {
      rec.result = 'FAIL'
      rec.msg = String(e?.message ?? e).split('\n')[0]
      if (e.report) { rec.at = e.report.at; rec.far = e.report.look?.far300 }
    }
    rec.ms = Date.now() - t0
    rec.x = await page.evaluate(`(() => { const H = __hold; return { pushedAt: H.pushedAt ?? null, arms: H.arms ?? null, moved: H.moved ?? null, ev: H.ev, frames: H.frames, log: H.log.filter((e) => e.type !== 'kill').slice(-10).map((e) => [e.type, e.from || e.state || e.level || '', e.frame]) } })()`).catch(() => null)
    results.push(rec)
    const a = rec.at || {}
    console.log(`${kind} ${i + 1}: ${rec.result}${rec.msg ? ' — ' + rec.msg : ''} | ${rec.ms}ms | ev ${a.event?.type}@${a.event?.frame} since ${a.since} reveal ${a.reveal} gameDt ${a.gameDt} stopped ${a.stopped} relicAgo ${a.relicAgo} covers ${JSON.stringify(a.covers)} err ${a.err} | mode ${JSON.stringify(rec.far?.mode)} share ${rec.far?.share} | hero ${JSON.stringify(a.hero)} | x ${JSON.stringify(rec.x)}`)
    await ctx.close()
  }
} catch (e) {
  console.error(String(e?.stack ?? e))
  process.exitCode = 1
} finally {
  writeFileSync(`${out}/res-${kind}.json`, JSON.stringify(results, null, 1))
  await browser?.close().catch(() => {})
  stop()
}
process.exit(process.exitCode ?? 0)
