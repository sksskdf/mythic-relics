// 검토용 스크린숏 한 벌: 게임 화면을 정해진 상태로 꾸며 찍는다.
// 사용법: node scripts/shots/review-set.mjs [--out <폴더>] [--only 3,8,17] [--electron]   (npm run shots)
// 지금 코드로 빌드부터 한다: 옛 dist 로 찍은 화면에 새 커밋 번호가 붙지 않게.
// 크롬이 없는 곳에서는 개발용으로 깔린 Electron 창으로 대신 찍는다 (화면 없는 리눅스에서는 장면마다 xvfb-run 으로 감싼다).
// 크롬으로 찍는 휴대폰 장면은 손가락 입력이 켜진 휴대폰으로 보인다. Electron 은 창 크기와 배율만 맞춘다.
// --electron 을 주면 크롬이 있어도 Electron 으로 찍는다 (그 길을 시험할 때).
// 윈도우의 Electron 창은 모니터보다 커질 수 없어 휴대폰 장면의 아래쪽이 잘린다: 윈도우에서는 크롬으로 찍는다.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { findBrowser, freePort, startPreview, waitForServer } from '../lib/local.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i < 0 ? undefined : process.argv[i + 1]
}
const OUT = arg('--out') ?? 'test-results/review'
const ONLY = arg('--only')?.split(',').map(Number)

// 공통 JS 조각: 체력 자동 회복(P), 가방 · 장비(G), 합성 카드(FUSE), 토르 합성 끝(THOR)
// P 는 장면을 꾸미기 전에 깔아 두는 것: 찍는 동안 쓰러지지 않게 체력이 1 아래로 내려가지 않고(수호자의 한 방에도), 60% 아래면 다시 채운다
const P = 'const r=__game.run,m=__game.meta; {let hp=r.hero.hp; Object.defineProperty(r.hero,"hp",{get:()=>hp,set:(v)=>{hp=Math.max(1,v)}})} setInterval(()=>{if(r.hero.hp<r.hero.max*0.6)r.hero.hp=r.hero.max},40);'
// P 를 쓰는 장면은 「첫 유물」 고르기도 건너뛴다 (유물은 장면이 직접 쥐여 준다).
// 빈손으로 나서는 첫 목숨에는 0.35초 뒤 그 창이 뜨는데, 뜬 뒤에 치우면 때에 따라 남는다(뜨고 0.4초는 누름이 안 먹는다).
// 그래서 페이지가 뜨기 전에 넣어, 매 프레임 앞에서 대기 줄 맨 앞의 'start' 를 뺀다.
const SKIP_START =
  '{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=(cb)=>raf((t)=>{const r=window.__game&&window.__game.run; if(r&&r.pickQueue[0]==="start"){r.pickQueue.shift(); r.reveal=0} cb(t)})}'
const initOf = (js) => (js.startsWith(P) ? SKIP_START : '')
const G =
  'm.bag=[{uid:901,slot:"weapon",kind:"hammer",rarity:2,tier:2,plus:3,aff:[{stat:"dmg",v:14},{stat:"crit",v:5}]},{uid:902,slot:"armor",kind:"plate",rarity:1,tier:2,plus:1,aff:[{stat:"hp",v:18}]},{uid:903,slot:"charm",kind:"amulet",rarity:3,tier:3,plus:0,aff:[{stat:"cd",v:-8},{stat:"relic",v:1,relic:"mjolnir"},{stat:"faith",v:20}]},{uid:904,slot:"weapon",kind:"spear",rarity:1,tier:1,plus:0,aff:[{stat:"reach",v:10}]},{uid:905,slot:"armor",kind:"leather",rarity:0,tier:1,plus:0,aff:[{stat:"speed",v:6}]},{uid:906,slot:"charm",kind:"ring",rarity:2,tier:2,plus:2,aff:[{stat:"aspd",v:12}]}]; m.eq={weapon:901,armor:902,charm:903}; m.ore=37; r.refreshBase&&r.refreshBase();'
const FUSE = 'r.relics.mjolnir=5; r.relics.megingjord=5; r.refreshPower(); r.pickFrom="fuse"; r.picking=r.options("fuse");'
const THOR =
  'r.relics.mjolnir=5; r.relics.megingjord=5; r.relics.gungnir=3; r.relics.apollo=2; r.relics.hermes=2; r.refreshPower(); r.pickFrom="fuse"; r.choose({id:"fuse",cls:"thor",level:0,synergy:null}); r.picking=null;'

// 장면: [번호, 파일 이름, 주소 뒤쪽, 크기, 넣을 JS, 기다릴 ms, (있으면) 찍을 때를 고르는 JS 식]. 크기가 390x844 면 휴대폰으로 본다.
// 마지막 식을 주면 기다린 뒤에 그 식이 참이 되는 순간 찍는다 (15초 안에 참이 안 되면 그 장면은 실패)
// 수호자 장면은 공격 예고가 바닥에 떠 있고 주인공이 맞아 번쩍이는 중이 아닐 때 찍는다: 때를 정해 찍으면 예고 사이의 빈 순간이나 맞는 순간이 걸렸다
// 23은 제단 창이 열려 체력 · 민첩 · 신앙 · 시작 유물만 살 수 있을 때, 24는 탈로스의 발 구르기(원형 예고 셋)가 떠 있고 띠 예고가 없을 때, 25는 수호자가 깨어나 다 솟고 등장 카드가 떠 있을 때 찍는다. 24는 기술 차례(turn)를 붙들어 발 구르기만 나오게 한다. 25는 합성 알림 띠(2.2초)가 걷힌 뒤에 터로 옮겨 수호자를 깨운다: 실제 플레이에서는 둘이 겹치지 않는다. 25의 식은 수호자가 맞아 번쩍이는 동안에는 참이 되지 않고, 참을 돌려줄 때 __game.freeze=0.5 로 세계를 멈춘다: 식이 참이 된 뒤 찍히기까지의 틈에 첫 공격이 맞아 수호자가 하얗게 바랜 채 찍히는 것을 막는다.
const BOSS_TELL = '(()=>{const r=__game.run; return !(r.hero.hurt>0) && r.teles.some(t=>t.t>0.3 && t.t<t.total-0.15)})()'
const ALTAR_OPEN = '(()=>{const c=[...document.querySelectorAll(".altar-ui .ucard")]; return c.length===7 && c.filter(e=>e.classList.contains("can")).map(e=>e.dataset.u).join()==="vit,agi,fth,start"})()'
const BOSS_STOMP = '(()=>{const r=__game.run; if(!r.boss || r.hero.hurt>0 || r.teles.some(t=>t.shape==="line")) return false; return r.teles.filter(t=>!t.shape && t.t>0.3 && t.t<t.total-0.15).length>=3})()'
const BOSS_WAKE = '(()=>{const r=__game.run,b=r.boss; const ok=!!b && b.slam>1.2 && b.slam<1.6 && !(r.hero.hurt>0) && !(b.flash>0) && !!document.querySelector(".bossin .card") && !document.querySelector(".banner"); if(ok) __game.freeze=0.5; return ok})()'
const SCENES = [
  [1, '01-title.png', '/?fresh', '1280x720', '', 1500],
  [2, '02-town.png', '/?fresh&world', '1280x720', `${P} const s=r.map.shrines[0]; r.hero.x=s.x-20; r.hero.y=s.y+30`, 1800],
  [3, '03-forge.png', '/?fresh&world', '1280x720', `${P} ${G} const f=r.map.facilities.find(x=>x.id==="forge"); r.hero.x=f.x+9; r.hero.y=f.y+8`, 1800],
  [4, '04-hall.png', '/?fresh&world', '1280x720', `${P} m.found=["thor"]; const f=r.map.facilities.find(x=>x.id==="hall"); r.hero.x=f.x; r.hero.y=f.y+8`, 1800],
  [5, '05-storage.png', '/?fresh&world', '1280x720', `${P} ${G} const f=r.map.facilities.find(x=>x.id==="chest"); r.hero.x=f.x; r.hero.y=f.y+8`, 1800],
  [6, '06-fight-r1.png', '/?fresh&world&at=1&autoplay', '1280x720', `${P} r.relics.gungnir=2; r.relics.mjolnir=3; r.relics.megingjord=2; r.refreshPower();`, 7000],
  [7, '07-thor-fight.png', '/?fresh&world&at=2&autoplay', '1280x720', `${P} ${G} ${THOR} setTimeout(()=>{r.cds.c_thor=0},7700);`, 8000],
  [8, '08-fuse-card.png', '/?fresh&world&at=1', '1280x720', `${P} r.relics.gungnir=2; ${FUSE}`, 1500],
  [9, '09-shrine-reward.png', '/?fresh&world&at=2', '1280x720', `${P} r.relics.mjolnir=3; r.relics.megingjord=4; r.refreshPower(); r.pickFrom="shrine"; r.picking=r.options("shrine");`, 1500],
  [10, '10-build.png', '/?fresh&world&at=3', '1280x720', `${P} ${G} ${THOR} r.relics.huginn=3; r.relics.gungnir=4; r.refreshPower(); r.lifeKills=80; setTimeout(()=>dispatchEvent(new KeyboardEvent("keydown",{key:"b"})),300)`, 1500],
  [11, '11-codex.png', '/?fresh&world&at=3', '1280x720', `${P} m.found=["thor","odin"]; setTimeout(()=>{dispatchEvent(new KeyboardEvent("keydown",{key:"b"})); setTimeout(()=>document.querySelector("[data-btab=codex]").click(),200)},300)`, 1600],
  [12, '12-boss.png', '/?fresh&world&at=3', '1280x720', `${P} ${THOR} const l=r.map.lairs[2]; r.hero.x=l.x-l.r*0.6; r.hero.y=l.y`, 5000, BOSS_TELL],
  [13, '13-asgard.png', '/?fresh&world&at=4&autoplay', '1280x720', `${P} ${G} r.classes=[{id:"thor",k0:0,awake:2},{id:"odin",k0:0,awake:2}]; r.fused.mjolnir="thor";r.fused.megingjord="thor";r.fused.gungnir="odin";r.fused.huginn="odin"; r.ascended="asgard"; r.refreshPower();`, 9000],
  [14, '14-secret-shrine.png', '/?fresh&world&at=1', '1280x720', `${P} const s=r.map.secrets.find(x=>x.region===1); r.hero.x=s.x-20; r.hero.y=s.y+40`, 1500],
  [15, '15-region6.png', '/?fresh&world&at=6&autoplay', '1280x720', `${P} r.relics.trident=3; r.relics.aegis=2; r.relics.apollo=3; r.refreshPower();`, 6000],
  [16, '16-fall.png', '/?fresh&world&at=1&autoplay', '1280x720', 'const r=__game.run; setTimeout(()=>{r.giveItem(2,r.hero.x,r.hero.y); r.giveOre(6,r.hero.x,r.hero.y)},2500); setTimeout(()=>{r.hero.hp=-1e9},9000)', 10000],
  [17, '17-phone-fight.png', '/?fresh&world&at=2&autoplay', '390x844', `${P} ${G} ${THOR}`, 8000],
  [18, '18-phone-build.png', '/?fresh&world&at=3', '390x844', `${P} ${G} ${THOR} r.relics.huginn=3; r.refreshPower(); setTimeout(()=>dispatchEvent(new KeyboardEvent("keydown",{key:"b"})),300)`, 1500],
  [19, '19-phone-fuse.png', '/?fresh&world&at=1', '390x844', `${P} ${FUSE}`, 1500],
  [20, '20-phone-forge.png', '/?fresh&world', '390x844', `${P} ${G} const f=r.map.facilities.find(x=>x.id==="forge"); r.hero.x=f.x+9; r.hero.y=f.y+8`, 1800],
  [21, '21-phone-town.png', '/?fresh&world', '390x844', `${P} const s=r.map.shrines[0]; r.hero.x=s.x-40; r.hero.y=s.y-30`, 1800],
  [22, '22-storage-hero.png', '/?fresh&world', '1280x720', `${P} ${G} ${THOR} const f=r.map.facilities.find(x=>x.id==="chest"); r.hero.x=f.x; r.hero.y=f.y+8; setTimeout(()=>document.querySelector(".herolink").click(),1200); setTimeout(()=>{const e=document.querySelectorAll(".rslot")[0]; e.dispatchEvent(new PointerEvent("pointerover",{bubbles:true,pointerType:"mouse"}))},1500)`, 2000],
  [23, '23-altar.png', '/?fresh&world', '1280x720', `${P} m.best=2; m.stars=2; m.upg={str:4,vit:3,agi:2,fth:1}; m.faith=150; r.refreshBase(); setTimeout(()=>document.getElementById("altarbtn").click(),300)`, 1500, ALTAR_OPEN],
  [24, '24-boss-stomp.png', '/?fresh&world&at=3', '1280x720', `${P} ${THOR} const l=r.map.lairs[2]; r.hero.x=l.x-l.r*0.6; r.hero.y=l.y; setInterval(()=>{const b=r.boss; if(b) b.turn=1},20)`, 3000, BOSS_STOMP],
  [25, '25-boss-wake.png', '/?fresh&world&at=3', '1280x720', `${P} ${THOR} setTimeout(()=>{const l=r.map.lairs[2]; r.hero.x=l.x-l.r*0.6; r.hero.y=l.y},3500)`, 0, BOSS_WAKE],
]

const scenes = SCENES.filter(([n]) => !ONLY || ONLY.includes(n))
if (!scenes.length) {
  console.error(`찍을 장면이 없다: --only ${arg('--only')} (장면 번호는 1~${SCENES.length})`)
  process.exit(1)
}
if (spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0 || !existsSync('dist/index.html')) {
  console.error('빌드하지 못했다: npm run build 로 까닭을 본다')
  process.exit(1)
}
mkdirSync(OUT, { recursive: true })
const PORT = await freePort()
const { url, stop } = startPreview(PORT)
const exe = process.argv.includes('--electron') ? null : findBrowser()
const shotMain = fileURLToPath(new URL('./shot.mjs', import.meta.url))

/** 크롬: 장면마다 새 컨텍스트(저장이 섞이지 않게)로 찍는다. 돌려주는 것: 페이지 오류 목록 */
async function shootChrome(browser, [, name, path, size, js, wait, until]) {
  const [w, h] = size.split('x').map(Number)
  const phone = size === '390x844'
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(phone ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) })
  try {
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    if (initOf(js)) await page.addInitScript(initOf(js))
    await page.goto(url + path)
    await page.waitForTimeout(1500)
    if (js) await page.evaluate(js)
    await page.waitForTimeout(wait)
    if (until) await page.waitForFunction(until, null, { timeout: 15000 })
    await page.screenshot({ path: `${OUT}/${name}` })
    return errors
  } finally {
    await ctx.close()
  }
}

/** Electron: shot.mjs 를 장면마다 따로 띄운다. 돌려주는 것: 페이지 오류 목록 */
function shootElectron([, name, path, size, js, wait, until]) {
  const phone = size === '390x844'
  // 화면 없는 리눅스: 휴대폰 장면(배율 2, 780×1688)이 다 들어가는 가상 화면으로 감싼다
  const xvfb = process.platform === 'linux' && !process.env.DISPLAY ? ['xvfb-run', '-a', '-s', '-screen 0 1600x1800x24'] : []
  const [cmd, ...pre] = [...xvfb, process.execPath]
  const r = spawnSync(cmd, [...pre, shotMain, url + path, size, `${OUT}/${name}`, js, String(wait)], {
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, ...(phone ? { DPR: '2' } : {}), INIT_JS: initOf(js), UNTIL_JS: until ?? '' },
  })
  if (r.error) throw new Error(r.error.code === 'ETIMEDOUT' ? '120초 안에 끝나지 않았다' : `${cmd} 를 부르지 못했다: ${r.error.message}`)
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || `종료 코드 ${r.status}`).trim().split('\n')[0])
  // shot.mjs 는 마지막 줄에 `shot <파일> <오류들 | 로 이음>` 을 찍는다
  const rest = (r.stdout.trim().split('\n').pop() ?? '').slice(`shot ${OUT}/${name}`.length).trim()
  return rest ? rest.split(' | ') : []
}

const results = []
let failed = false
try {
  if (!(await waitForServer(`${url}/`))) throw new Error(`미리보기 서버가 뜨지 않음 (포트 ${PORT})`)
  const browser = exe ? await chromium.launch({ executablePath: exe }) : null
  try {
    for (const scene of scenes) {
      const [, name, path, size] = scene
      let errors = []
      try {
        errors = browser ? await shootChrome(browser, scene) : shootElectron(scene)
        console.log(`ok ${name}${errors.length ? ` (페이지 오류: ${errors.join(' | ')})` : ''}`)
      } catch (e) {
        failed = true
        errors = [`FAIL: ${String(e?.message ?? e).split('\n')[0]}`]
        console.log(`FAIL ${name}: ${errors[0].slice(6)}`)
      }
      results.push({ file: name, url: url + path, size, errors })
    }
  } finally {
    await browser?.close()
  }
} catch (e) {
  failed = true
  console.error(String(e?.stack ?? e))
} finally {
  stop()
}
// 어느 커밋의 화면인지 함께 남긴다 (검토 결과는 커밋에 묶어 둔다). dirty 면 커밋하지 않은 것이 섞인 화면이다
const git = (...args) => (spawnSync('git', args, { encoding: 'utf8' }).stdout ?? '').trim()
writeFileSync(`${OUT}/shots.json`, JSON.stringify({ commit: git('rev-parse', 'HEAD'), dirty: Boolean(git('status', '--porcelain')), shots: results }, null, 2))
process.exit(failed ? 1 : 0)
