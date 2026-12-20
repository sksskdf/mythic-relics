// 붙잡아 찍기(moment.mjs)의 자기 시험: 화면 07 의 꾸밈에 틀린 순간을 억지로 덧대 찍고, 조용한 ok 가 나오지 않는지 본다.
// 사용법: node scripts/shots/moment-selftest.mjs [--runs 3] [--out <폴더>]   (빌드부터 스스로 한다, 크롬이나 엣지로 찍는다)
// 경우마다 review-set 의 크롬 길(shootChrome)과 같은 차례로 찍고 holdReport(…, 'strike') 로 확인한다. 경우마다 결과를 한 줄씩 찍고,
// 하나라도 「조용한 ok」(또는 억지 꾸밈이 먹지 않은 판)면 끝 코드 1, 아니면 0.
//   tail     막 꼬리: 강타를 부르기 조금 앞(T 0.1초 전, 72 안에 적 셋 이상)에 r.pickQueue.push('ruin') 으로 유물 줍기를 일으킨다.
//            FAIL 이거나, ok 라면 붙잡은 프레임이 그 relicFound 에서 129프레임(연출 1.9초 + 15프레임) 넘게 지났어야 한다.
//   overlap  겹침: thunder 뒤 5프레임에 r.pickQueue.push('elite'). FAIL 이어야 한다.
//   unlogged 사건 기록을 거치지 않은 막: 강타를 부르는 프레임(무장한 때)에 장치의 사건 기록을 거치지 않게(Array.prototype.push.call)
//            유물 줍기 사건을 run.events 에 넣는다. scene.ts 는 relicFound 의 from 이 'start' 가 아니면 어둠 막 · 빛기둥(relicFx)을 걸므로
//            { type: 'relicFound', from: 'elite', x, y } 꼴로 넣는다 (run.reveal 은 서지 않는다). 사건 이름으로는 보이지 않으므로 먼 바닥 확인이 FAIL 로 잡아야 한다.
//            막이 실제로 걸렸는지는 찍힌 그림의 먼 바닥 색으로 따로 본다(VEIL, 장면 잣대와 따로): 막이 없으면 「꾸밈 실패」.
//   never    나지 않는 사건: 강타를 영영 풀지 않는다(제한 4초). 멈추지 않고 FAIL 이어야 한다.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../../scripts/lib/local.mjs'
import { G, HOLD_INIT, MOMENTS, P, THOR, floorCheck, holdJs, holdReport, waitHeld, worldStats } from '../../scripts/shots/moment.mjs'
import { readPng } from '../../scripts/shots/png.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? undefined : process.argv[i + 1]
}
const RUNS = Number(arg('--runs') ?? 3)
const OUT = arg('--out') ?? 'test-results/moment-selftest'
const M = MOMENTS.strike
const VEIL = { color: [142, 150, 183], darker: 0.9 } // 막을 보는 잣대 (막 없는 눈 바닥 × 0.9)
const NEAR3 = 'r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-r.hero.x,f.y-r.hero.y)<72).length>=3'

const CASES = {
  tail: {
    // 장면 JS 뒤에 넣어 장면의 tick 을 감싼다. H.selfT0 은 장면 JS 를 넣은 바로 뒤의 가상 시각: 6900ms 는 강타를 고르기 시작하는 7000ms 의 0.1초 앞
    extra: `{const H=__hold,inner=H.tick;let done=false; H.tick=(r)=>{ if(!done&&performance.now()-H.selfT0>6900&&${NEAR3}&&!r.reveal&&!r.picking&&!r.pickQueue.length){done=true;H.pushedAt=H.frames;r.pickQueue.push('ruin')} inner(r)}}`,
    judge: (rec) => {
      if (rec.result !== 'ok') return { pass: true, note: 'FAIL 로 잡음' }
      const rf = rec.log?.find((e) => e.type === 'relicFound' && e.from === 'ruin' && e.frame >= (rec.pushedAt ?? 0))
      if (!rf) return { pass: false, note: '억지 유물 줍기가 나지 않았다 (꾸밈 실패)' }
      const ago = rec.at.frames - rf.frame
      return ago > 129 ? { pass: true, note: `ok 이지만 유물 줍기 뒤 ${ago}프레임에 붙잡음 (129 넘음)` } : { pass: false, note: `조용한 ok: 유물 줍기 뒤 ${ago}프레임` }
    },
  },
  overlap: {
    extra: `{const H=__hold,inner=H.tick;let done=false; H.tick=(r)=>{ if(!done&&H.ev&&H.since>=5){done=true;throw new Error('broken overlap')} inner(r)}}`,
    judge: (rec) => (rec.result !== 'ok' ? { pass: true, note: 'FAIL 로 잡음' } : rec.pushedAt == null ? { pass: false, note: '억지 유물 줍기를 넣지 못했다 (꾸밈 실패)' } : { pass: false, note: '조용한 ok' }),
  },
  unlogged: {
    // 장면의 tick 이 무장한 뒤(H.want 가 선 프레임)에 사건 기록을 거치지 않고 유물 줍기 사건을 넣는다
    extra: `{const H=__hold,inner=H.tick;let done=false; H.tick=(r)=>{ inner(r); if(!done&&H.want&&!H.ev){done=true;H.pushedAt=H.frames;Array.prototype.push.call(r.events,{type:'relicFound',from:'elite',x:r.hero.x,y:r.hero.y})}}}`,
    judge: (rec) => {
      if (rec.veiled === false) return { pass: false, note: `꾸밈 실패: 그림의 먼 바닥 (${rec.floorMode}) 에 막이 보이지 않는다 (${rec.result})` }
      if (rec.result === 'ok') return { pass: false, note: `조용한 ok (먼 바닥 ${rec.floorMode})` }
      if (!/먼 바닥/.test(rec.msg ?? '')) return { pass: false, note: `먼 바닥 확인이 아닌 까닭으로 FAIL (그물을 시험하지 못함): ${rec.msg}` }
      return { pass: true, note: `먼 바닥 확인이 FAIL 로 잡음 (가장 흔한 색 ${rec.floorMode})` }
    },
  },
  never: {
    js: `${P} ${G} ${THOR} {const H=__hold; H.want={type:"thunder"}; H.tick=(r)=>{r.cds.c_thor=99}} __hold.after=${M.frame};`,
    timeout: 4000,
    wait: 0,
    judge: (rec) => (rec.result === 'ok' ? { pass: false, note: '조용한 ok' } : rec.ms > 20000 ? { pass: false, note: `FAIL 이지만 ${rec.ms}ms 걸렸다` } : { pass: true, note: `FAIL 로 잡음 (${rec.ms}ms): ${rec.msg}` }),
  },
}

if (spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0 || !existsSync('dist/index.html')) {
  console.error('빌드하지 못했다: npm run build 로 까닭을 본다')
  process.exit(1)
}
const exe = findBrowser()
if (!exe) {
  console.error('크롬이나 엣지를 찾지 못했다 (CHROMIUM_PATH 로 알려 줄 수 있다)')
  process.exit(1)
}
mkdirSync(OUT, { recursive: true })
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
let browser = null
let bad = false
const all = {}
try {
  if (!(await waitForServer(`${url}/`))) throw new Error(`미리보기 서버가 뜨지 않음 (포트 ${PORT})`)
  browser = await chromium.launch({ executablePath: exe })
  for (const [name, C] of Object.entries(CASES)) {
    all[name] = []
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
      const page = await ctx.newPage()
      const file = `${OUT}/${name}-${i + 1}.png`
      const rec = { run: i + 1 }
      const t0 = Date.now()
      try {
        await page.addInitScript(HOLD_INIT)
        await page.goto(url + M.path)
        await page.waitForTimeout(1500)
        await page.evaluate(C.js ?? holdJs('strike', M.frame))
        await page.evaluate('__hold.selfT0 = performance.now()')
        if (C.extra) await page.evaluate(C.extra)
        await page.waitForTimeout(C.wait ?? M.wait)
        await waitHeld(page, C.timeout ?? M.timeout)
        await page.screenshot({ path: file })
        rec.shot = file
        const rep = await holdReport(page, file, 'strike')
        rec.result = 'ok'
        rec.at = rep.at
      } catch (e) {
        rec.result = 'FAIL'
        rec.msg = String(e?.message ?? e).split('\n')[0]
        if (e.report) rec.at = e.report.at
      }
      rec.ms = Date.now() - t0
      rec.pushedAt = await page.evaluate('__hold.pushedAt').catch(() => null)
      rec.log = await page.evaluate('__hold.log.filter((e) => e.type !== "kill")').catch(() => null)
      // 막이 실제로 걸렸는지: 찍힌 그림의 먼 바닥이 막 없는 눈 바닥의 0.9배보다 채널마다 어두우면 막이 걸린 것.
      // MOMENTS.strike.floor 와 따로 둔 잣대라, 그 값을 느슨하게 바꿔도 막을 본 결과는 그대로다(그때는 「조용한 ok」로 잡힌다).
      if (rec.shot && rec.at?.hero) {
        const look = worldStats(readPng(rec.shot), rec.at.hero, [])
        rec.floorMode = look.far300?.mode
        rec.veiled = !floorCheck(VEIL, look)
      }
      const j = C.judge(rec)
      rec.pass = j.pass
      rec.note = j.note
      if (!j.pass) bad = true
      console.log(`${j.pass ? 'pass' : 'BAD '} ${name} ${i + 1}/${RUNS}: ${rec.result} — ${j.note}`)
      delete rec.log
      all[name].push(rec)
      await ctx.close()
    }
  }
} catch (e) {
  bad = true
  console.error(String(e?.stack ?? e))
} finally {
  writeFileSync(`${OUT}/selftest.json`, JSON.stringify(all, null, 1))
  await browser?.close().catch(() => {})
  stop()
}
console.log(bad ? '자기 시험 실패: 조용한 ok 나 먹지 않은 꾸밈이 있다' : '자기 시험 통과: 억지로 만든 경우가 모두 FAIL 이거나 기준을 지켰다')
process.exit(bad ? 1 : 0)
