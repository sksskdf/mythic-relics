// 붙잡아 찍기(moment.mjs)의 자기 시험: 화면 07 의 꾸밈에 틀린 순간을 억지로 덧대 찍고, 조용한 ok 가 나오지 않는지 본다.
// 사용법: node scripts/shots/moment-selftest.mjs [--runs 3] [--out <폴더>]   (빌드부터 스스로 한다, 크롬이나 엣지로 찍는다. --runs 는 1 이상의 정수)
// 경우마다 review-set 의 크롬 길(shootChrome)과 같은 차례로 찍고 holdReport(…, 'strike') 로 확인한다. 경우마다 결과를 한 줄씩 찍고,
// 하나라도 「조용한 ok」, 까닭이 틀린 FAIL, 넣으려던 것을 넣지 못한 판이 있으면 끝 코드 1, 아니면 0.
// 막과 안내는 도구의 기록에 기대지 않고 따로 본다: 막은 찍힌 그림의 먼 바닥(VEIL, 장면 잣대와 따로 둔 잣대), 안내는 찍은 바로 뒤 페이지의 DOM 을 직접 묻는다(SELF_NOTICE).
//   tail       막 꼬리: 강타를 고르기 0.1초 앞(72 안에 적 셋 이상)에 r.pickQueue.push('ruin') 으로 유물 줍기를 일으킨다.
//              FAIL 이거나, ok 라면 그림에 막도 안내도 없어야 한다.
//   overlap    겹침: thunder 뒤 5프레임에 r.pickQueue.push('elite'). FAIL 이고 까닭에 덮는 사건이나 유물 줍기가 적혀 있어야 한다.
//   unlogged@N 사건 기록을 거치지 않은 막: 장치의 사건 기록을 거치지 않게(Array.prototype.push.call) { type: 'relicFound', from: 'elite', x, y } 를
//              run.events 에 넣는다(scene.ts 가 어둠 막 · 빛기둥 · 번쩍임을 건다. run.reveal 은 서지 않는다). 넣는 때는 강타를 부르는 프레임(call)과
//              thunder 뒤 5 · 10 · 15프레임. 사건 이름으로는 보이지 않으므로 FAIL 이고, 까닭이 먼 바닥이나 짙은 픽셀 확인이어야 한다.
//   awakePre   사건 앞의 각성: 강타를 고르기 0.1초 앞에 게임의 길 그대로(r.events.push) 각성 사건을 넣는다.
//              FAIL 이거나, ok 라면 그림에 안내가 없고 붙잡은 프레임이 그 각성에서 180프레임 넘게 지났어야 한다.
//   vowPre     사건 없는 안내 띠: 덮는 사건이 아닌 맹세(vow)를 강타를 고르기 0.1초 앞에 넣어 안내 띠만 띄운다. FAIL 이거나, ok 라면 그림에 안내가 없어야 한다.
//   vowArm     같은 것을 강타를 부르는 프레임에 넣는다. FAIL 이거나, ok 라면 그림에 안내가 없어야 한다.
//              각성 · 맹세는 그 안내 띠가 실제로 문서에 떴어야 한다(뜨지 않았으면 「넣지 못함」).
//   bossPre    안내가 먼저 떨어진 수호자 등장: 강타를 고르기 0.1초 앞에 게임의 길 그대로(r.events.push) boss 사건을 넣고, 뜬 .bossin 을 장면의 tick 앞에서
//              곧바로 문서에서 뗀다(느린 컴퓨터에서 진짜 시계로 도는 안내가 장면 시간 2.0초의 위아래 띠보다 먼저 떨어지는 것을 흉내 낸다).
//              .bossin 이 한 번도 뜨지 않았으면 「넣지 못함」. 사건을 잡았으면(ok 든 FAIL 이든) 그 프레임이 boss 에서 180프레임 이상 지났어야 하고(무장 조건 H.frames - lc.frame >= QUIET 와 같은 경계),
//              ok 라면 그림 위아래 가장자리에 화면 너비를 덮는 검은 줄(띠 색 5,3,10)이 없어야 한다(BLACK_ROWS, 붙잡힌 캔버스에서 도구의 확인과 따로 센다).
//              사건을 영영 못 잡은 시간 초과는 시끄러운 실패라 통과로 친다.
//   never      나지 않는 사건: 강타를 영영 풀지 않는다(제한 4초). 멈추지 않고 「잡지 못했다」로 FAIL 이어야 한다.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../lib/local.mjs'
import { G, HOLD_INIT, MOMENTS, P, THOR, floorCheck, holdJs, holdReport, waitHeld, worldStats } from './moment.mjs'
import { readPng } from './png.mjs'

const USAGE = '사용법: node scripts/shots/moment-selftest.mjs [--runs <1 이상의 정수>] [--out <폴더>]'
const opts = {}
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i]
  if ((a === '--runs' || a === '--out') && process.argv[i + 1] != null && !process.argv[i + 1].startsWith('--')) opts[a] = process.argv[++i]
  else {
    console.error(`모르는 인자이거나 값이 없다: ${a}\n${USAGE}`)
    process.exit(1)
  }
}
if (opts['--runs'] != null && !/^[1-9]\d*$/.test(opts['--runs'])) {
  console.error(`--runs 는 1 이상의 정수여야 한다: ${opts['--runs']}\n${USAGE}`)
  process.exit(1)
}
const RUNS = Number(opts['--runs'] ?? 3)
const OUT = opts['--out'] ?? 'test-results/moment-selftest'
const M = MOMENTS.strike
const VEIL = { color: [142, 150, 183], darker: 0.9 } // 막을 보는 잣대 (막 없는 눈 바닥 × 0.9)
// 안내를 묻는 식: 도구의 NOTICE 와 따로 적는다 (안내 띠 · 지역 이름 · 수호자 등장 · 가운데 외침)
const SELF_NOTICE = '[...document.querySelectorAll(".banner,.area,.bossin,.warn")].map((el) => el.className.trim())'
const NEAR3 = 'r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-r.hero.x,f.y-r.hero.y)<72).length>=3'
// 강타를 고르기 0.1초 앞 (H.selfT0 은 장면 JS 를 넣은 바로 뒤의 가상 시각, 장면은 7000ms 부터 고른다)
const PRE = `!done&&performance.now()-H.selfT0>6900&&${NEAR3}&&!r.reveal&&!r.picking&&!r.pickQueue.length`
// 장면의 tick 을 감싼다: before 는 장면의 tick 앞, after 는 뒤에 돈다. watch 는 넣은 안내 띠가 문서에 떴는지 프레임마다 본다
const wrap = ({ before = '', after = '', watch = '' }) =>
  `{const H=__hold,inner=H.tick;let done=false; H.tick=(r)=>{ ${before} inner(r); ${after} ${watch ? `if(done&&!H.seen&&[...document.querySelectorAll(".banner")].some((b)=>b.textContent.includes(${JSON.stringify(watch)})))H.seen=H.frames;` : ''} }}`
const unlogged = (cond) => ({
  extra: wrap({ after: `if(!done&&${cond}){done=true;H.pushedAt=H.frames;Array.prototype.push.call(r.events,{type:'relicFound',from:'elite',x:r.hero.x,y:r.hero.y})}` }),
  judge: (rec) => {
    if (rec.pushedAt == null) return { pass: false, note: '억지 유물 줍기를 넣지 못했다 (넣지 못함)' }
    if (rec.result === 'ok') return { pass: false, note: `조용한 ok (먼 바닥 ${rec.floorMode}, 짙은 픽셀 ${rec.under40}, 막 ${rec.veiled})` }
    if (!/먼 바닥|짙은 픽셀/.test(rec.msg ?? '')) return { pass: false, note: `픽셀 확인이 아닌 까닭으로 FAIL (그물을 시험하지 못함): ${rec.msg}` }
    return { pass: true, note: `픽셀 확인이 FAIL 로 잡음 (먼 바닥 ${rec.floorMode}, 짙은 픽셀 ${rec.under40})` }
  },
})
const clean = (rec) => [rec.veiled && `막 (먼 바닥 ${rec.floorMode})`, rec.noticeShot?.length && `안내 ${rec.noticeShot.join(' / ')}`].filter(Boolean)
// 안내 띠를 넣는 경우: 띠가 떴어야 하고, FAIL 이거나 ok 라면 그림에 안내가 없어야 한다
const bannerJudge = (more) => (rec) => {
  if (rec.pushedAt == null) return { pass: false, note: '사건을 넣지 못했다 (넣지 못함)' }
  if (rec.seen == null && !rec.seenLater) return { pass: false, note: '넣은 안내 띠가 문서에 뜨지 않았다 (넣지 못함)' }
  if (rec.result !== 'ok') return { pass: true, note: `FAIL 로 잡음: ${rec.msg}` }
  const dirt = [...clean(rec), ...(more?.(rec) ?? [])]
  return dirt.length ? { pass: false, note: `조용한 ok: ${dirt.join(', ')}` } : { pass: true, note: `ok 이고 그림이 깨끗하다 (띠는 넣은 뒤 ${rec.seen - rec.pushedAt}프레임에 떴고, 붙잡은 것은 넣은 뒤 ${rec.at.frames - rec.pushedAt}프레임)` }
}

// 붙잡힌 화면 캔버스의 위 · 아래 15% 안에서, 수호자 등장 띠 색 (5,3,10) ±12 인 픽셀이 너비의 95% 넘는 줄 수.
// 스크린숏이 아니라 캔버스에서 센다: 스크린숏의 맨 위에는 DOM 경험치 막대(빈 쪽이 띠와 같은 어두운 색)가 너비 대부분을 덮어 띠처럼 세어진다.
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
  return { top: rows(0, Math.round(H * 0.15)), bottom: rows(Math.round(H * 0.85), H), height: H }
})()`

const CASES = {
  tail: {
    extra: wrap({ before: `if(${PRE}){done=true;H.pushedAt=H.frames;r.pickQueue.push('ruin')}` }),
    judge: (rec) => {
      const rf = rec.log?.find((e) => e.type === 'relicFound' && e.from === 'ruin' && e.frame >= (rec.pushedAt ?? 0))
      if (rec.pushedAt == null || !rf) return { pass: false, note: '억지 유물 줍기가 나지 않았다 (넣지 못함)' }
      if (rec.result !== 'ok') return { pass: true, note: `FAIL 로 잡음: ${rec.msg}` }
      const dirt = clean(rec)
      return dirt.length ? { pass: false, note: `조용한 ok: ${dirt.join(', ')}` } : { pass: true, note: `ok 이고 막도 안내도 없다 (유물 줍기 뒤 ${rec.at.frames - rf.frame}프레임)` }
    },
  },
  overlap: {
    extra: wrap({ before: `if(!done&&H.ev&&H.since>=5){done=true;H.pushedAt=H.frames;r.pickQueue.push('elite')}` }),
    judge: (rec) => {
      if (rec.pushedAt == null) return { pass: false, note: '억지 유물 줍기를 넣지 못했다 (넣지 못함)' }
      if (rec.result === 'ok') return { pass: false, note: '조용한 ok' }
      if (!/덮는 사건|유물 줍기/.test(rec.msg ?? '')) return { pass: false, note: `까닭에 덮는 사건 · 유물 줍기가 없다: ${rec.msg}` }
      return { pass: true, note: `FAIL 로 잡음: ${rec.msg}` }
    },
  },
  'unlogged@call': unlogged('H.want&&!H.ev'),
  'unlogged@5': unlogged('H.ev&&H.since===5'),
  'unlogged@10': unlogged('H.ev&&H.since===10'),
  'unlogged@15': unlogged('H.ev&&H.since===15'),
  awakePre: {
    extra: wrap({ before: `if(${PRE}&&r.classes&&r.classes[0]){done=true;H.pushedAt=H.frames;r.events.push({type:'awake',cls:r.classes[0].id,level:1,x:r.hero.x,y:r.hero.y})}`, watch: '각성' }),
    judge: bannerJudge((rec) => [rec.at.frames - rec.pushedAt <= 180 && `각성 뒤 ${rec.at.frames - rec.pushedAt}프레임에 붙잡음 (180 넘어야)`].filter(Boolean)),
  },
  vowPre: {
    extra: wrap({ before: `if(${PRE}&&r.classes&&r.classes[0]){done=true;H.pushedAt=H.frames;r.events.push({type:'vow',cls:r.classes[0].id,x:r.hero.x,y:r.hero.y})}`, watch: '맹세' }),
    judge: bannerJudge(),
  },
  vowArm: {
    extra: wrap({ after: `if(!done&&H.want&&!H.ev&&r.classes&&r.classes[0]){done=true;H.pushedAt=H.frames;r.events.push({type:'vow',cls:r.classes[0].id,x:r.hero.x,y:r.hero.y})}`, watch: '맹세' }),
    judge: bannerJudge(),
  },
  bossPre: {
    extra: wrap({
      before: `{const bs=document.querySelectorAll(".bossin"); if(bs.length){if(H.seen==null)H.seen=H.frames; bs.forEach((el)=>el.remove())}} if(${PRE}){done=true;H.pushedAt=H.frames;r.events.push({type:'boss',name:'수호자',region:2,x:r.hero.x+60,y:r.hero.y})}`,
    }),
    judge: (rec) => {
      if (rec.pushedAt == null) return { pass: false, note: 'boss 사건을 넣지 못했다 (넣지 못함)' }
      if (rec.seen == null) return { pass: false, note: '.bossin 안내가 한 번도 뜨지 않았다 (넣지 못함)' }
      const ev = rec.at?.event
      if (!ev) return /잡지 못했다/.test(rec.msg ?? '') ? { pass: true, note: `시간 초과로 FAIL (시끄러운 실패): ${rec.msg}` } : { pass: false, note: `사건을 잡지 못했는데 까닭이 시간 초과가 아니다: ${rec.msg}` }
      const ago = ev.frame - rec.pushedAt
      if (ago < 180) return { pass: false, note: `boss 뒤 ${ago}프레임에 사건을 잡았다 (기록이 강타를 미루지 못함, ${rec.result}, 캔버스 검은 줄 위 ${rec.blackRows?.top} · 아래 ${rec.blackRows?.bottom})` }
      if (rec.result !== 'ok') return { pass: true, note: `boss 뒤 ${ago}프레임, FAIL: ${rec.msg}` }
      const b = rec.blackRows
      if (!b) return { pass: false, note: '그림의 검은 줄을 세지 못했다' }
      return b.top || b.bottom ? { pass: false, note: `조용한 ok: 캔버스 위 ${b.top}줄 · 아래 ${b.bottom}줄(높이 ${b.height})이 검은 띠` } : { pass: true, note: `ok, boss 뒤 ${ago}프레임에 잡았고 위아래 검은 줄 없음 (안내는 넣은 뒤 ${rec.seen - rec.pushedAt}프레임에 떠서 뗐다)` }
    },
  },
  never: {
    js: `${P} ${G} ${THOR} {const H=__hold; H.want={type:"thunder"}; H.tick=(r)=>{r.cds.c_thor=99}} __hold.after=${M.frame};`,
    timeout: 4000,
    wait: 0,
    judge: (rec) => (rec.result === 'ok' ? { pass: false, note: '조용한 ok' } : !/잡지 못했다/.test(rec.msg ?? '') ? { pass: false, note: `「잡지 못했다」가 아닌 FAIL: ${rec.msg}` } : rec.ms > 20000 ? { pass: false, note: `FAIL 이지만 ${rec.ms}ms 걸렸다` } : { pass: true, note: `FAIL 로 잡음 (${rec.ms}ms): ${rec.msg}` }),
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
        rec.noticeShot = await page.evaluate(SELF_NOTICE)
        rec.blackRows = await page.evaluate(BLACK_ROWS)
        const rep = await holdReport(page, file, 'strike')
        rec.result = 'ok'
        rec.at = rep.at
        rec.under40 = rep.floor?.under40
      } catch (e) {
        rec.result = 'FAIL'
        rec.msg = String(e?.message ?? e).split('\n')[0]
        if (e.report) {
          rec.at = e.report.at
          rec.under40 = e.report.floor?.under40
        }
      }
      rec.ms = Date.now() - t0
      rec.pushedAt = await page.evaluate('__hold.pushedAt').catch(() => null)
      rec.seen = await page.evaluate('__hold.seen').catch(() => null)
      rec.seenLater = await page.evaluate('[...document.querySelectorAll(".banner")].map((b) => b.textContent).join(" | ")').catch(() => '')
      rec.seenLater = /각성|맹세/.test(rec.seenLater) ? rec.seenLater : ''
      rec.log = await page.evaluate('__hold.log.filter((e) => e.type !== "kill")').catch(() => null)
      // 막이 실제로 걸렸는지: 찍힌 그림의 먼 바닥이 막 없는 눈 바닥의 0.9배보다 채널마다 어두우면 막이 걸린 것 (VEIL).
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
console.log(bad ? '자기 시험 실패: 조용한 ok, 까닭이 틀린 FAIL, 넣지 못한 꾸밈 가운데 하나가 있다' : '자기 시험 통과: 억지로 만든 경우가 모두 FAIL 이거나 기준을 지켰다')
process.exit(bad ? 1 : 0)
