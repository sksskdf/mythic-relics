// 검토용 한 벌(review-set.mjs)과 프레임 찍기(probe.mjs)가 함께 쓰는 꾸밈 조각과 「붙잡아 찍기」.
// 화면 07 · 26 과 probe 의 strike · relic 은 여기 MOMENTS 의 같은 꾸밈 · 같은 사건 · 같은 프레임 수로 찍는다 (둘이 어긋나지 않게 한 곳에 둔다).
import { readPng } from './png.mjs'

// 공통 JS 조각: 체력 자동 회복(P), 가방 · 장비(G), 합성 카드(FUSE), 토르 합성 끝(THOR)
// P 는 장면을 꾸미기 전에 깔아 두는 것: 찍는 동안 쓰러지지 않게 체력이 1 아래로 내려가지 않고(수호자의 한 방에도), 60% 아래면 다시 채운다
export const P = 'const r=__game.run,m=__game.meta; {let hp=r.hero.hp; Object.defineProperty(r.hero,"hp",{get:()=>hp,set:(v)=>{hp=Math.max(1,v)}})} setInterval(()=>{if(r.hero.hp<r.hero.max*0.6)r.hero.hp=r.hero.max},40);'
// P 를 쓰는 장면은 「첫 유물」 고르기도 건너뛴다 (유물은 장면이 직접 쥐여 준다).
// 빈손으로 나서는 첫 목숨에는 0.35초 뒤 그 창이 뜨는데, 뜬 뒤에 치우면 때에 따라 남는다(뜨고 0.4초는 누름이 안 먹는다).
// 그래서 페이지가 뜨기 전에 넣어, 매 프레임 앞에서 대기 줄 맨 앞의 'start' 를 뺀다.
export const SKIP_START =
  '{const raf=window.requestAnimationFrame.bind(window); window.requestAnimationFrame=(cb)=>raf((t)=>{const r=window.__game&&window.__game.run; if(r&&r.pickQueue[0]==="start"){r.pickQueue.shift(); r.reveal=0} cb(t)})}'
export const G =
  'm.bag=[{uid:901,slot:"weapon",kind:"hammer",rarity:2,tier:2,plus:3,aff:[{stat:"dmg",v:14},{stat:"crit",v:5}]},{uid:902,slot:"armor",kind:"plate",rarity:1,tier:2,plus:1,aff:[{stat:"hp",v:18}]},{uid:903,slot:"charm",kind:"amulet",rarity:3,tier:3,plus:0,aff:[{stat:"cd",v:-8},{stat:"relic",v:1,relic:"mjolnir"},{stat:"faith",v:20}]},{uid:904,slot:"weapon",kind:"spear",rarity:1,tier:1,plus:0,aff:[{stat:"reach",v:10}]},{uid:905,slot:"armor",kind:"leather",rarity:0,tier:1,plus:0,aff:[{stat:"speed",v:6}]},{uid:906,slot:"charm",kind:"ring",rarity:2,tier:2,plus:2,aff:[{stat:"aspd",v:12}]}]; m.eq={weapon:901,armor:902,charm:903}; m.ore=37; r.refreshBase&&r.refreshBase();'
export const FUSE = 'r.relics.mjolnir=5; r.relics.megingjord=5; r.refreshPower(); r.pickFrom="fuse"; r.picking=r.options("fuse");'
export const THOR =
  'r.relics.mjolnir=5; r.relics.megingjord=5; r.relics.gungnir=3; r.relics.apollo=2; r.relics.hermes=2; r.refreshPower(); r.pickFrom="fuse"; r.choose({id:"fuse",cls:"thor",level:0,synergy:null}); r.picking=null;'
// 화면 06 의 유물 꾸밈
const R1 = 'r.relics.gungnir=2; r.relics.mjolnir=3; r.relics.megingjord=2; r.refreshPower();'

// 붙잡아 찍기: 페이지가 뜨기 전에 넣는다 (SKIP_START 도 함께 한다).
// - requestAnimationFrame 을 감싸 콜백을 모두 한 줄에 모으고, 진짜 rAF 한 번에 그 줄을 한꺼번에 돌린다 (한 번 = 한 프레임).
// - 페이지가 뜰 때부터 rAF 시각과 performance.now 를 한 프레임에 1/60초씩 가상으로 넘긴다: 컴퓨터가 느리거나 화면 주사율이 달라도
//   한 프레임이 늘 화면 시간 1/60초(게임의 한 걸음)라, 사건이 난 프레임 안의 걸음 수도, 그 뒤 N프레임 = 화면 시간 N/60초도 어디서나 같다.
//   게임 시간(run.t)은 맞음 멈춤 · 유물 연출 동안 서므로 N/60초보다 덜 흐를 수 있다: 붙잡은 기록에 사건 뒤 게임 시간(gameDt)과 멈춘 프레임 수(stopped)를 남긴다.
// - 장면이 __hold.want = { type, test } 를 세우면, run.events 에 그 사건이 들어온 프레임을 0 으로 센다.
// - 사건 뒤 __hold.after 프레임을 그리면 더 돌리지 않고 붙잡은 채 __hold.ready 를 세운다 (캔버스가 그 프레임에 머문다).
//   __game.freeze 는 쓰지 않는다: 멈춘 동안에도 장면이 프레임마다 흔들림을 새로 뽑아 그림이 떨린다.
// - __hold.step(n): 붙잡은 뒤 n 프레임을 더 그리고 다시 붙잡는다 (probe 가 한 프레임씩 넘길 때).
// - __hold.tick(r): 장면이 세우면 프레임마다 게임을 돌리기 전에 부른다 (강타 막기 · 유물 지우기 · 사건 고르기).
// - 장치 안에서 던진 것(tick · want.test)은 __hold.err 에 남는다: 있으면 그 장면은 실패다.
// - 사건 기록(__hold.log): 강타 · 처치 · 유물 줍기 · 레벨 업과, 화면 전체를 덮는 연출의 사건(COVER, 아래)을 프레임 번호와 함께 남긴다.
//   COVER: scene.ts 가 화면 전체에 막이나 번쩍임(flashT), 위아래 띠를 거는 사건 가운데 강타 장면에 끼면 안 되는 것.
//   장면 시간으로 그리는 덮개는 그것을 일으킨 사건의 기록(가상 프레임)으로 막고, 진짜 시계로 도는 DOM 안내(아래 NOTICE)는 문서에 붙어 있는지로 막는다.
//   유물 줍기(시작 유물 빼고: 어둠 막 1.9초 + 번쩍임 0.3) · 합성 fuse · 각성 awake · 승천 ascend(번쩍임 0.08~0.18, 빛기둥) · 다시 일어남 revive ·
//   옮겨 감 travel(번쩍임 0.25 · 0.2, 카메라가 뛴다) · 쓰러짐 down · 문 열림 gate · 수호자 분노 enrage · 속임수 trick · 시련 이김 trial(won) · 수호자 처치(kill 의 kind boss, 번쩍임 0.25) ·
//   수호자 등장 boss(장면 시간 2.0초 동안 위아래 검은 띠와 수호자 둘레만 남긴 어둠 막, riseAt. 진짜 시계로 2.8초 뜨는 .bossin 안내와 따로 막는다).
//   레벨 업(levelUp)은 주인공을 따라가는 작은 빛뿐이라 넣지 않는다. 번개 bolt(흰 번쩍임 0.05초, 막 없음)도 넣지 않는다: 강타와 같은 프레임에 늘 나고,
//   붙잡는 프레임에 걸려도 그림이 막 없는 07 과 구별되지 않는다. 그보다 센 번쩍임은 먼 바닥의 짙은 픽셀 수(MOMENTS.strike.floor.minDark)가 잡는다.
//   덮는 사건은 __hold.log(3000줄에서 잘린다)와 따로 __hold.covers 에 모두 남긴다 (잘려서 「없었다」가 되지 않게).
// - 안내(NOTICE): 화면 가운데나 아래를 덮는 DOM 안내 넷 — 안내 띠 .banner, 지역 이름 .area, 수호자 등장 .bossin, 가운데 외침 .warn.
//   main.ts 가 진짜 시계(setTimeout)로 걷어 내므로 프레임 수로는 셀 수 없다: 문서에 붙어 있는지를 본다.
//   레벨 업 글(.lvpop)과 왼쪽의 작은 알림(#toasts .toast), 늘 떠 있는 HUD 는 넣지 않는다.
// - 주인공 화면 좌표: 장면이 주인공 발밑 고리(반지름 9x4, 색 255,230,150)를 그리는 호출을 가로채 낮은 해상도 좌표를 얻는다 (마지막으로 그린 프레임의 것).
export const NOTICE = '.banner, .area, .bossin, .warn'
export const HOLD_INIT = `(() => {
  const realRaf = window.requestAnimationFrame.bind(window)
  const realNow = performance.now.bind(performance)
  const STEP = 1000 / 60
  const LOG = ['thunder', 'kill', 'relicFound', 'levelUp', 'fuse', 'awake', 'ascend', 'revive', 'travel', 'down', 'gate', 'enrage', 'trick', 'trial', 'boss']
  const COVER = (e) => (e.type === 'relicFound' && e.from !== 'start') || ['fuse', 'awake', 'ascend', 'revive', 'travel', 'down', 'gate', 'enrage', 'trick', 'boss'].includes(e.type) || (e.type === 'trial' && e.state === 'won') || (e.type === 'kill' && e.kind === 'boss')
  const H = (window.__hold = { tick: null, want: null, after: 0, ev: null, since: -1, held: false, ready: false, at: null, frames: 0, vnow: realNow(), log: [], covers: [], hero: null, err: null, stopped: 0, prevT: null })
  let q = [], pending = false, id = 0
  performance.now = () => H.vnow
  const hook = (r) => {
    if (r.__holdHooked) return
    r.__holdHooked = true
    const push = r.events.push
    r.events.push = function (...a) {
      for (const e of a) {
        if (LOG.includes(e.type)) {
          const cover = COVER(e)
          const rec = { type: e.type, from: e.from, kind: e.kind, state: e.state, level: e.level, x: e.x, y: e.y, t: +r.t.toFixed(4), frame: H.frames, cover: cover || undefined }
          H.log.push(rec)
          if (H.log.length > 3000) H.log.splice(0, 1000)
          if (cover) H.covers.push(rec)
        }
        if (H.want && !H.ev && e.type === H.want.type) {
          let ok = true
          try { ok = !H.want.test || H.want.test(e, r) } catch (err) { ok = false; H.err = String(err) }
          if (ok) H.ev = { type: e.type, from: e.from, kind: e.kind, x: e.x, y: e.y, t: +r.t.toFixed(4), frame: H.frames }
        }
      }
      return push.apply(this, a)
    }
  }
  const tick = () => {
    const had = !!H.ev
    if (had) H.since++
    H.frames++
    H.vnow += STEP
    const stamp = H.vnow
    const r = window.__game && window.__game.run
    if (r) {
      if (r.pickQueue && r.pickQueue[0] === 'start') { r.pickQueue.shift(); r.reveal = 0 }
      hook(r)
      if (H.tick) try { H.tick(r) } catch (err) { H.err = String(err) }
    }
    const cbs = q
    q = []
    for (const cb of cbs) cb(stamp)
    if (!had && H.ev) { H.since = 0; H.stopped = 0 }
    else if (had && r && r.t === H.prevT) H.stopped++
    if (r) H.prevT = r.t
    if (H.ev && H.since >= H.after && !H.held) { H.held = true; H.at = H.state(); H.print = H.canvasPrint(); H.ready = true }
    if (H.held && H.ready) H.at = H.state()
  }
  const realTick = () => { pending = false; if (!H.held) tick() }
  window.requestAnimationFrame = (cb) => {
    q.push(cb)
    if (!pending && !H.held) { pending = true; realRaf(realTick) }
    return ++id
  }
  H.step = (n = 1) => { for (let i = 0; i < n; i++) tick(); return H.at }
  /** 화면 캔버스 픽셀의 지문 (getImageData 를 FNV-1a 로 접은 것): 붙잡은 때와 뒤의 캔버스가 같은지 견준다 */
  H.canvasPrint = () => {
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
    if (!c) return null
    const d = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)
    let h = 0x811c9dc5
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 0x01000193)
    return c.width + 'x' + c.height + ':' + (h >>> 0).toString(16)
  }
  H.scale = () => (H.hero ? Math.round(Math.round(innerWidth * Math.min(2, devicePixelRatio || 1)) / H.hero.vw) : null)
  /** 세계 좌표 → 스크린숏 픽셀 (마지막으로 그린 프레임의 카메라로) */
  H.toScreen = (x, y) => {
    const r = window.__game && window.__game.run, hp = H.hero, px = H.scale()
    if (!r || !hp || !px) return null
    return { x: (x - r.hero.x + hp.x - 0.5) * px, y: (y - r.hero.y + hp.y - 0.5) * px }
  }
  H.state = () => {
    const r = window.__game && window.__game.run, hp = H.hero, px = H.scale()
    const hero = hp && px ? { x: Math.round(hp.x * px), y: Math.round((hp.y - 9) * px) } : null
    const ev = H.ev && H.ev.x != null ? H.toScreen(H.ev.x, H.ev.y) : null
    const relic = H.log.filter((e) => e.type === 'relicFound' && e.from !== 'start').pop()
    const covers = H.ev ? H.covers.filter((e) => e.frame >= H.ev.frame && !(e.frame === H.ev.frame && e.type === H.ev.type)).map((e) => ({ type: e.type, from: e.from, kind: e.kind, state: e.state, after: e.frame - H.ev.frame })) : []
    // 잡은 사건 앞에 마지막으로 난 덮는 사건 (ago: 사건 프레임과의 차)
    const pre = H.ev ? H.covers.filter((e) => e.frame < H.ev.frame).pop() : null
    const coverBefore = pre ? { type: pre.type, from: pre.from, kind: pre.kind, state: pre.state, ago: H.ev.frame - pre.frame } : null
    const notice = [...document.querySelectorAll('${NOTICE}')].map((el) => el.className.trim().replace(/\\s+/g, ' '))
    return {
      frames: H.frames, since: H.since, event: H.ev && { type: H.ev.type, from: H.ev.from, kind: H.ev.kind, t: H.ev.t, frame: H.ev.frame },
      t: r ? +r.t.toFixed(4) : null, gameDt: r && H.ev ? +(r.t - H.ev.t).toFixed(4) : null, stopped: H.ev ? H.stopped : null,
      reveal: r ? +(r.reveal || 0).toFixed(4) : null, picking: !!(r && r.picking), level: r ? r.level : null,
      relicAgo: relic ? H.frames - relic.frame : null, covers, coverBefore, notice, err: H.err, px, hero, eventAt: ev && { x: Math.round(ev.x), y: Math.round(ev.y) },
    }
  }
  const E = CanvasRenderingContext2D.prototype.ellipse
  CanvasRenderingContext2D.prototype.ellipse = function (x, y, rx, ry, ...rest) {
    if (rx === 9 && ry === 4 && /255,\\s*230,\\s*150/.test(String(this.strokeStyle))) H.hero = { x, y, vw: this.canvas.width }
    return E.call(this, x, y, rx, ry, ...rest)
  }
})()`

/** 붙잡혔는지 묻는 식. waitForFunction 의 기본 폴링(rAF)은 붙잡은 동안 돌지 않으므로 시간 간격 폴링으로 묻는다 */
export const HOLD_READY = '!!(window.__hold && window.__hold.ready)'
export const HOLD_POLL = 100

// 사건을 고르는 꾸밈 (프레임마다 __hold.tick 으로 돈다). T 는 꾸밈 JS 를 넣고 사건을 고르기 시작할 때까지의 ms (가상 시각이라 T/1000×60 프레임).
// NO_RELIC: 적이 유물을 떨구지 않게 한다 (새로 나는 정예에도 유물 표시가 붙으므로 프레임마다 지운다)
const NO_RELIC = 'for(const f of r.foes) if(f.relic) f.relic=undefined;'
// 강타: T 전에는 강타를 막지 않는다(저절로 나가는 강타 · 레벨 업은 그대로). T 뒤로는 강타를 막아 두었다가, 아래가 모두 맞으면 c_thor=0 으로 부른다(무장).
//   반지름 72 안에 산 적이 3마리 이상, 고르기 · 유물 연출(reveal) · 대기 줄이 비었음, 지난 강타에서 게임 1초,
//   덮는 사건(COVER, 시작 유물이 아닌 relicFound 포함) 가운데 마지막으로 난 것에서 QUIET 프레임(화면 시간: 유물 연출이 1.9초라 reveal 이 0 이 된 뒤에도 막이 0.8초 남는다),
//   안내(NOTICE)가 문서에 하나도 붙어 있지 않음.
//   잡는 thunder 는 무장한 동안 난 것뿐이다. 그 걸음에 맞은 적이 없어 강타가 나가지 않으면(ready 가 대기를 다시 채워 c_thor>0) 무장을 풀고 조건을 다시 기다린다.
//   맞음 멈춤으로 그 프레임에 걸음이 없으면(c_thor 가 아직 0) 무장한 채 다음 프레임을 본다.
const STRIKE = (T, QUIET) =>
  `{const H=__hold,t0=performance.now();let armed=false; H.waiting="thunder"; H.tick=(r)=>{${NO_RELIC} if(H.ev||performance.now()-t0<${T})return; if(armed){if(r.cds.c_thor>0){armed=false;H.want=null}else return} const h=r.hero,near=r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-h.x,f.y-h.y)<72).length,last=H.log.filter(e=>e.type==="thunder").pop(),lc=H.covers[H.covers.length-1]; if(near>=3&&!r.picking&&!r.reveal&&!r.pickQueue.length&&H.hero&&(!last||r.t-last.t>1)&&(!lc||H.frames-lc.frame>=${QUIET})&&!document.querySelector("${NOTICE}")){r.cds.c_thor=0;armed=true;H.want={type:"thunder",test:()=>armed}}else r.cds.c_thor=99}}`
// 유물 줍기: 처음부터 relicFound(from 이 'start' 가 아닌 것)를 잡는다. 부른 강타가 쓰러뜨린 정예의 유물이라는 보장은 없다(지금까지 찍은 판은 모두 그랬다). T 뒤로는 강타를 막아 두었다가 유물을 가진 산 정예가 주인공 40 안에 오면(떨군 유물이 끌려오는 46 안) c_thor=0 으로 부른다
const RELIC = (T) =>
  `{const H=__hold,t0=performance.now();let fired=false; H.want={type:"relicFound",test:(e)=>e.from!=="start"}; H.tick=(r)=>{if(fired||H.ev||performance.now()-t0<${T})return; const h=r.hero,near=r.foes.some(f=>f.hp>0&&f.kind==="elite"&&f.relic&&Math.hypot(f.x-h.x,f.y-h.y)<40); if(near&&!r.picking&&!r.reveal){r.cds.c_thor=0;fired=true}else r.cds.c_thor=99}}`
// 보통 적이 쓰러지는 순간: T 뒤로, 주인공 중심에서 220px 안이고 화면 가장자리에서 떨어진 곳에서 쓰러진 정예 · 수호자 아닌 적을 잡는다
// who: 어떤 적을 잡나 (거짓이면 return false 하는 JS 조각). where: 어디서 쓰러진 것을 잡나 (e 를 받아 참 · 거짓을 return 하는 조각, 주인공은 __game.run.hero 로 읽는다. 기본은 주인공 220px 안 · 화면 가장자리 밖)
const KILL_WHO = 'if(e.kind==="elite"||e.kind==="boss")return false;'
const KILL_WHERE =
  'const p=H.toScreen(e.x,e.y),s=H.state(); if(!p||!s.hero)return false; const W=innerWidth*Math.min(2,devicePixelRatio||1),Hh=innerHeight*Math.min(2,devicePixelRatio||1); return Math.hypot(p.x-s.hero.x,p.y-s.hero.y)<220&&p.x>W*0.15&&p.x<W*0.85&&p.y>Hh*0.2&&p.y<Hh*0.85'
const KILL = (T, extra = '', who = KILL_WHO, where = KILL_WHERE) =>
  `{const H=__hold,t0=performance.now(); H.tick=(r)=>{${extra} if(H.want||performance.now()-t0<${T})return; H.want={type:"kill",test:(e)=>{${who} ${where}}}}}`
// 무리 위 강타 (probe 의 kill-crowd 만 쓴다. 화면 07 의 STRIKE 는 그대로 둔다): 유물 표시를 지우고 레벨 업을 막고 강타를 처음부터 막아 두었다가,
//   T 뒤로 반지름 72 안에 산 적이 N마리 이상이고 고르기 · 유물 연출 · 대기 줄이 비었고 지난 강타에서 게임 1초가 지났으면 c_thor=0 으로 부른다(무장).
//   부른 강타만 잡는 법(무장했다가 헛나가면 풀기)은 STRIKE 와 같다. 부른 프레임(그 프레임의 걸음 앞)의 산 적 수는 __hold.crowdNear, 강타 사건을 고른 순간(같은 걸음의
//   베기 · 유물이 먼저 쓰러뜨린 것은 빠진다)의 수는 __hold.crowdHit, 기다리는 동안 가장 많이 모였던 수는 __hold.crowdMax 에 남는다.
const CROWD = (T, N) =>
  `{const H=__hold,t0=performance.now();let armed=false; H.waiting="thunder"; H.tick=(r)=>{${NO_RELIC} r.need=1e9; if(H.ev)return; if(armed){if(r.cds.c_thor>0){armed=false;H.want=null}else return} if(performance.now()-t0<${T}){r.cds.c_thor=99;return} const h=r.hero,near=r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-h.x,f.y-h.y)<72).length,last=H.log.filter(e=>e.type==="thunder").pop(); H.crowdMax=Math.max(H.crowdMax||0,near); if(near>=${N}&&!r.picking&&!r.reveal&&!r.pickQueue.length&&H.hero&&(!last||r.t-last.t>1)){r.cds.c_thor=0;armed=true;H.crowdNear=near;H.want={type:"thunder",test:(e,r)=>{if(armed){const h=r.hero;H.crowdHit=r.foes.filter(f=>f.hp>0&&Math.hypot(f.x-h.x,f.y-h.y)<72).length} return armed}}}else r.cds.c_thor=99}}`
// kill-near 의 사건 고르기: 주인공에서 세계 칸으로 hypot(dx, dy×1.6) < 12 (정예 · 수호자 아님은 KILL_WHO)
const NEAR_WHERE = 'const h=__game.run.hero; return Math.hypot(e.x-h.x,(e.y-h.y)*1.6)<12'
// kill-near 는 기다리지 않고 만들어 낸다 (그런 처치는 이 꾸밈에서 저절로 거의 나지 않는다: 150초에 처치 433번 가운데 0번).
//   T 뒤로 정예 · 수호자 · 박쥐(날아다니고 따로 그려진다)가 아닌 가장 가까운 산 적 하나를 프레임마다(게임 걸음 앞) 주인공 왼 · 오른 D칸에 붙들고 체력을 1로 낮춘다.
//   처치는 게임의 제 길(주인공의 공격이 맞음 → 밀림 → 처치)로 난다: kill 사건을 밀어 넣지 않는다. 붙든 적이 사건 고르기에 걸러지는 자리에서 쓰러지면 다음 적을 고른다.
//   사건이 선 뒤에는 손대지 않는다. 한 일(고른 적의 id · 종류 · 옮기기 전 자리, 붙든 쪽, 붙든 프레임 수, 잡힌 처치가 붙든 적이었는지)은 __hold.made 에 남는다.
//   D 를 3으로 두는 까닭: kill 사건의 자리는 맞아 밀린 뒤의 자리다(밀림 3칸, 치명타 6칸). 그 프레임에 주인공이 물러나는 몫(많아야 2.2칸)을 더해도 3 + 2.2 + 6 = 11.2 < 12.
const NEAR_PIN = (T, D) =>
  `if(H.ev){const m=H.made,g=H.pinned; if(m&&g&&m.caught==null){m.caught=g.hp<=0&&g.x===H.ev.x&&g.y===H.ev.y; m.caughtId=m.caught?g.id:null}} else if(performance.now()-t0>=${T}){const h=r.hero,m=H.made||(H.made={pin:${D},picks:[],lost:0,held:0}); let g=H.pinned; if(g&&(g.hp<=0||!r.foes.includes(g))){m.lost++;g=null} if(!g){let bd=1e9; for(const f of r.foes){if(f.hp<=0||f.kind==="elite"||f.kind==="boss"||f.kind==="bat")continue; const d=Math.hypot(f.x-h.x,f.y-h.y); if(d<bd){bd=d;g=f}} H.pinned=g; if(g)m.picks.push({id:g.id,kind:g.kind,from:[+(g.x-h.x).toFixed(1),+(g.y-h.y).toFixed(1)],hp:+g.hp.toFixed(1),frame:H.frames})} if(g){const s=g.id%2?1:-1; g.x=h.x+s*${D}; g.y=h.y; g.kx=0; g.ky=0; g.hp=Math.min(g.hp,1); m.side=s; m.held++; m.last={frame:H.frames,hero:[+h.x.toFixed(1),+h.y.toFixed(1)]}}}`
// kill-elite 의 사건 고르기: 정예이고 화면 가장자리 밖(kill 과 같은 상자: 가로 15~85%, 세로 20~85%). 주인공 220px 조건은 뺀다
const SCREEN_BOX =
  'const p=H.toScreen(e.x,e.y); if(!p)return false; const W=innerWidth*Math.min(2,devicePixelRatio||1),Hh=innerHeight*Math.min(2,devicePixelRatio||1); return p.x>W*0.15&&p.x<W*0.85&&p.y>Hh*0.2&&p.y<Hh*0.85'
// 화면 13 · 15 의 꾸밈 (review-set.mjs 의 그 줄과 같은 글자)
const S13 = 'r.classes=[{id:"thor",k0:0,awake:2},{id:"odin",k0:0,awake:2}]; r.fused.mjolnir="thor";r.fused.megingjord="thor";r.fused.gungnir="odin";r.fused.huginn="odin"; r.ascended="asgard"; r.refreshPower();'
const S15 = 'r.relics.trident=3; r.relics.aegis=2; r.relics.apollo=3; r.refreshPower();'

// 사건 하나를 붙잡는 꾸밈. path · size · js 는 review-set 의 장면 줄과 같은 뜻, wait 는 js 를 넣은 뒤 표시를 묻기 시작할 때까지 ms, timeout 은 그 뒤 표시를 기다리는 ms.
// frame: 화면 한 장으로 찍을 때 사건 뒤 몇 프레임째를 찍나. expect: 붙잡은 순간의 상태가 맞는지 (틀리면 그 장면은 실패)
// floor: 먼 바닥 확인(화면 한 장으로 찍을 때만). 주인공에서 300px 넘게 떨어진 픽셀(DOM 자리 빼고) 가운데 가장 흔한 색을 막 없는 바닥 color 와 견준다.
//   near: 채널마다 ±near 안이어야 한다(막 · 번쩍임이 없다). darker: 채널마다 color×darker 보다 어두워야 한다(막이 걸렸다).
//   minDark: 주인공 둘레와 DOM 자리를 뺀 세계에서 세 채널이 모두 40 아래인 픽셀(look.under40)이 이만큼은 있어야 한다. 흰 번쩍임은 모든 픽셀을 밝혀
//   짙은 픽셀을 지운다(막 없는 07 은 4만 개 남짓, 번개의 첫 프레임이 걸린 판은 8천 개 남짓, 유물 줍기 번쩍임이 걸린 판은 0~1천 개 남짓).
//   사건 이름에 기대지 않는 그물이다. 바닥 그림이 바뀌면 여기서 시끄럽게 실패하므로 그때 값을 고친다.
// noNotice: 붙잡은 순간(__hold.at.notice)과 찍은 바로 뒤에 안내(NOTICE)가 문서에 붙어 있으면 실패다 (안내는 진짜 시계로 뜨고 걷히므로 둘 다 본다).
const SNOW = [142, 150, 183] // 2지역 눈 바닥, 막 없는 색
const QUIET = 180
export const MOMENTS = {
  // 화면 07: 2지역 토르 합성, 강타만 있는 싸움 (유물 없음, 레벨 업은 둔다)
  strike: {
    path: '/?fresh&world&at=2&autoplay', size: '1280x720', js: `${P} ${G} ${THOR} ${STRIKE(7000, QUIET)}`, wait: 7000, timeout: 30000, frame: 15, floor: { color: SNOW, near: 12, minDark: 4000 }, noNotice: true,
    expect: (s) => s.event?.type === 'thunder' && s.reveal === 0 && (s.relicAgo == null || s.relicAgo >= QUIET) && !s.covers?.length && !(s.coverBefore && s.coverBefore.ago < QUIET) && !!s.notice && !s.notice.length,
    why: (s) => [
      s.event?.type !== 'thunder' && `잡은 사건이 ${s.event?.type}`,
      s.reveal !== 0 && `reveal ${s.reveal}`,
      s.relicAgo != null && s.relicAgo < QUIET && `유물 줍기 뒤 ${s.relicAgo}프레임 (${QUIET} 넘어야)`,
      s.covers?.length && `사건 뒤 화면을 덮는 사건: ${s.covers.map((c) => `${c.type}${c.from ? ':' + c.from : ''}@+${c.after}`).join(', ')}`,
      s.coverBefore && s.coverBefore.ago < QUIET && `사건 앞 ${QUIET}프레임 안의 덮는 사건: ${s.coverBefore.type}${s.coverBefore.from ? ':' + s.coverBefore.from : ''}@-${s.coverBefore.ago}`,
      !s.notice ? '안내를 재지 못했다' : s.notice.length && `붙어 있는 안내: ${s.notice.join(' / ')}`,
    ].filter(Boolean),
  },
  // 화면 26: 옛 07 흐름. 강타가 유물을 가진 정예를 쓰러뜨리고 유물이 끌려와 주워진 뒤 0.8초 (세계가 멈춘 가운데)
  relic: {
    path: '/?fresh&world&at=2&autoplay', size: '1280x720', js: `${P} ${G} ${THOR} ${RELIC(7000)}`, wait: 2000, timeout: 40000, frame: 48, floor: { color: SNOW, darker: 0.75 },
    expect: (s) => s.event?.type === 'relicFound' && s.event.from !== 'start' && s.reveal > 0,
  },
  // 화면 06 의 꾸밈에서 보통 적이 쓰러지는 순간부터
  kill: { path: '/?fresh&world&at=1&autoplay', size: '1280x720', js: `${P} ${R1} ${KILL(7000)}`, wait: 7000, timeout: 30000, frame: 0, expect: (s) => s.event?.type === 'kill' },
  // 화면 07 의 지역 · 유물 꾸밈에서 강타 없이 같은 것
  'kill-snow': { path: '/?fresh&world&at=2&autoplay', size: '1280x720', js: `${P} ${G} ${THOR} ${KILL(7000, `${NO_RELIC} r.cds.c_thor=99;`)}`, wait: 7000, timeout: 30000, frame: 0, expect: (s) => s.event?.type === 'kill' },
  // 아래 다섯은 probe 이름으로만 쓴다 (review-set.mjs 의 장면 목록에는 없다. probe 는 expect 를 부르지 않으므로 두지 않는다)
  // 화면 15 의 꾸밈(알프헤임의 어두운 바닥)에서 kill 과 같은 사건
  'kill-dark': { path: '/?fresh&world&at=6&autoplay', size: '1280x720', js: `${P} ${S15} ${KILL(7000)}`, wait: 7000, timeout: 90000, frame: 0 },
  // kill 의 꾸밈에서 주인공 바로 곁(세계 칸으로 hypot(dx, dy×1.6) < 12)에서 쓰러지는 보통 적. 가장 가까운 적을 주인공 곁 3칸에 붙들어 만들어 낸다(NEAR_PIN)
  'kill-near': { path: '/?fresh&world&at=1&autoplay', size: '1280x720', js: `${P} ${R1} ${KILL(7000, NEAR_PIN(7000, 3), KILL_WHO, NEAR_WHERE)}`, wait: 7000, timeout: 30000, frame: 0 },
  // 2지역 토르 합성, 유물 표시 지움, 레벨 업 막음: 주인공 72칸 안에 산 적이 8마리 이상 모이면 부른 강타 (사건은 thunder)
  'kill-crowd': { path: '/?fresh&world&at=2&autoplay', size: '1280x720', js: `${P} ${G} ${THOR} ${CROWD(7000, 8)}`, wait: 7000, timeout: 90000, frame: 0 },
  // kill 의 꾸밈에서 정예가 화면 가장자리에서 떨어진 곳에서 쓰러지는 순간 (주인공 220px 조건은 뺀다. 유물 표시를 지워 유물 줍기 연출이 끼지 않게)
  'kill-elite': { path: '/?fresh&world&at=1&autoplay', size: '1280x720', js: `${P} ${R1} ${KILL(7000, NO_RELIC, 'if(e.kind!=="elite")return false;', SCREEN_BOX)}`, wait: 7000, timeout: 120000, frame: 0 },
  // 화면 13 의 꾸밈(하데스의 문, 어둠 0.55)에서 해골 · 파랑해골(grunt · shooter)이 쓰러지는 순간. 토르 강타는 막는다(c_thor 99: 막지 않으면 세 판 가운데 둘이 강타가 한꺼번에 쓸어 간 순간에 잡혔다. 화면 13 의 꾸밈 글자열은 그대로)
  'kill-hades': { path: '/?fresh&world&at=4&autoplay', size: '1280x720', js: `${P} ${G} ${S13} ${KILL(7000, 'r.cds.c_thor=99;', 'if(e.kind!=="grunt"&&e.kind!=="shooter")return false;')}`, wait: 7000, timeout: 60000, frame: 0 },
}
MOMENTS['strike-phone'] = { ...MOMENTS.strike, size: '390x844' }

/** 그 사건 뒤 after 프레임째에 붙잡는 꾸밈 JS */
export const holdJs = (name, after) => `${MOMENTS[name].js} __hold.after=${after};`

/** review-set 의 장면 줄 뒤쪽 [주소, 크기, JS, 기다림, 식]: 식 자리에 { hold: 이름 } 을 둔다 */
export const holdScene = (name) => {
  const m = MOMENTS[name]
  return [m.path, m.size, holdJs(name, m.frame), m.wait, { hold: name }]
}

/** 붙잡혔다는 표시를 기다린다 (시간 간격 폴링). 돌려주는 것: 붙잡은 순간의 상태 */
export async function waitHeld(page, timeout) {
  try {
    await page.waitForFunction(HOLD_READY, null, { timeout, polling: HOLD_POLL })
  } catch (e) {
    const s = await page.evaluate(`window.__hold && { want: __hold.want ? __hold.want.type : __hold.waiting || null, armed: !!__hold.want, ev: __hold.ev, frames: __hold.frames, err: __hold.err,
      lastCover: (({ type, from, frame }) => ({ type, from, frame }))(__hold.covers[__hold.covers.length - 1] || {}), notice: [...document.querySelectorAll('${NOTICE}')].map((el) => el.className.trim()) }`).catch(() => null)
    throw new Error(`사건${s?.want ? `(${s.want})` : ''}을 ${timeout / 1000}초 안에 잡지 못했다 (${JSON.stringify(s)})`)
  }
  return page.evaluate('__hold.at')
}

// 캔버스 밖 DOM 이 칠하는 곳: 글자(::before · ::after 포함)가 있거나 바탕 · 테 · 그림자 · 그림이 있는 보이는 요소의 사각형 (둘레 2px, 글자는 글꼴이 줄 상자 밖으로 나오므로 4px, 글자 · 상자 그림자가 있으면 그만큼 더 넉넉히, 스크린숏 픽셀)
const DOM_RECTS = `(() => {
  const dpr = Math.min(2, devicePixelRatio || 1), out = []
  const main = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
  // 그림자 목록(쉼표로 이음)에서 가장 멀리 번지는 길이: max(|x|, |y|) + 흐림 + 퍼짐
  const spread = (v) => (!v || v === 'none' ? 0 : Math.max(0, ...v.replace(/rgba?\\([^)]*\\)/g, '').split(',').map((g) => {
    const n = (g.match(/-?[\\d.]+px/g) || []).map(parseFloat)
    return Math.max(Math.abs(n[0] || 0), Math.abs(n[1] || 0)) + Math.max(0, n[2] || 0) + Math.max(0, n[3] || 0)
  })))
  for (const el of document.body.querySelectorAll('*')) {
    if (el === main) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue
    const b = el.getBoundingClientRect()
    if (b.width < 1 || b.height < 1 || b.right < 0 || b.bottom < 0 || b.left > innerWidth || b.top > innerHeight) continue
    const pseudo = ['::before', '::after'].some((p) => !/^(none|normal)$/.test(getComputedStyle(el, p).content))
    const text = pseudo || [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    const paint = text || ['IMG', 'SVG', 'CANVAS', 'svg'].includes(el.tagName) || !/rgba\\(0, 0, 0, 0\\)|transparent/.test(cs.backgroundColor) || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderLeftWidth) > 0 || cs.boxShadow !== 'none' || cs.outlineStyle !== 'none'
    // 글자 그림자(테두리로 쓰는 것) · 상자 그림자는 상자 밖으로 번지므로 그 길이(어긋남 + 흐림 + 퍼짐)만큼 더 넓힌다
    const pad = (text ? 4 : 2) + Math.max(text ? spread(cs.textShadow) : 0, spread(cs.boxShadow))
    if (paint) out.push([Math.floor((b.left - pad) * dpr), Math.floor((b.top - pad) * dpr), Math.ceil((b.right + pad) * dpr), Math.ceil((b.bottom + pad) * dpr)])
  }
  return out
})()`

const inRects = (rects, x, y) => rects.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)

/** 주인공 중심 둘레 100x100 의 순백(세 채널 > 235) · 짙은(세 채널 < 40) 픽셀 수, 반지름 150 원 안의 평균 밝기 */
export function heroStats(img, hero) {
  if (!hero) return { white: null, dark: null, lum150: null }
  const { width: W, height: H, data } = img
  let white = 0, dark = 0, sum = 0, n = 0
  for (let y = hero.y - 150; y <= hero.y + 150; y++)
    for (let x = hero.x - 150; x <= hero.x + 150; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue
      const o = (y * W + x) * 4, r = data[o], g = data[o + 1], b = data[o + 2]
      if (x >= hero.x - 50 && x < hero.x + 50 && y >= hero.y - 50 && y < hero.y + 50) {
        if (r > 235 && g > 235 && b > 235) white++
        if (r < 40 && g < 40 && b < 40) dark++
      }
      if ((x - hero.x) ** 2 + (y - hero.y) ** 2 <= 150 * 150) {
        sum += 0.299 * r + 0.587 * g + 0.114 * b
        n++
      }
    }
  return { white, dark, lum150: n ? +(sum / n).toFixed(1) : null }
}

/** 주인공 둘레 100x100 과 DOM 사각형을 뺀 세계: 가장 어두운 픽셀(세 채널 가운데 큰 값이 가장 작은 것), 세 채널 모두 40 아래인 픽셀 수,
 *  주인공에서 300px 넘게 떨어진 픽셀의 채널별 중앙값과 가장 흔한 색(mode, 그 몫 share) */
export function worldStats(img, hero, rects) {
  const { width: W, height: H, data } = img
  let darkest = null, dk = 1e9, under40 = 0
  const far = [[], [], []]
  const count = new Map()
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (hero && x >= hero.x - 50 && x < hero.x + 50 && y >= hero.y - 50 && y < hero.y + 50) continue
      if (inRects(rects, x, y)) continue
      const o = (y * W + x) * 4, r = data[o], g = data[o + 1], b = data[o + 2]
      const m = Math.max(r, g, b)
      if (m < dk) { dk = m; darkest = [r, g, b] }
      if (m < 40) under40++
      if (hero && (x - hero.x) ** 2 + (y - hero.y) ** 2 > 300 * 300) {
        far[0].push(r); far[1].push(g); far[2].push(b)
        const k = (r << 16) | (g << 8) | b
        count.set(k, (count.get(k) ?? 0) + 1)
      }
    }
  const med = (a) => (a.length ? a.sort((p, q) => p - q)[a.length >> 1] : null)
  let mk = -1, mn = 0
  for (const [k, n] of count) if (n > mn) { mk = k; mn = n }
  const mode = mk < 0 ? null : [mk >> 16, (mk >> 8) & 255, mk & 255]
  return { darkest, under40, far300: far[0].length ? { n: far[0].length, median: far.map(med), mode, share: +(mn / far[0].length).toFixed(3) } : null }
}

/** 먼 바닥 확인: 돌려주는 것은 맞지 않는 까닭(맞으면 null) */
export function floorCheck(floor, look) {
  if (!floor) return null
  const mode = look.far300?.mode
  if (!mode) return '먼 바닥을 재지 못했다 (주인공 자리를 모른다)'
  if (floor.near != null && mode.some((v, i) => Math.abs(v - floor.color[i]) > floor.near)) return `먼 바닥의 가장 흔한 색 (${mode}) 이 막 없는 바닥 (${floor.color}) ±${floor.near} 밖이다 (막이나 번쩍임이 걸렸다)`
  if (floor.darker != null && mode.some((v, i) => v >= floor.color[i] * floor.darker)) return `먼 바닥의 가장 흔한 색 (${mode}) 이 (${floor.color})×${floor.darker} 보다 어둡지 않다 (막이 걸리지 않았다)`
  if (floor.minDark != null && !(look.under40 >= floor.minDark)) return `짙은 픽셀(세 채널 모두 40 아래)이 ${look.under40}개로 ${floor.minDark}개보다 적다 (번쩍임이나 흰 막이 걸렸다)`
  return null
}

/** 붙잡은 채 찍은 뒤의 확인과 기록. 틀린 것이 있으면 던진다.
 *  - 실패로 치는 것: 사건 뒤 프레임 수, 붙잡은 순간의 상태(MOMENTS.expect), 장치 안에서 던진 것(__hold.err), 먼 바닥(MOMENTS.floor), 찍은 때의 안내(MOMENTS.noNotice),
 *    캔버스 내용. 캔버스는 표시가 선 때의 지문(__hold.print)과 0.5초 뒤 캔버스에서 다시 읽은 지문이 다르면 실패다.
 *  - 기록만 하는 것: 0.5초 뒤 다시 찍은 스크린숏과 견준 다른 픽셀 수 · 범위, 그 가운데 어림한 DOM 영역 밖의 것. DOM 글자(떠오르는 알림 글,
 *    깜빡이는 「강화 가능」 표)는 실시간으로 움직이므로 다를 수 있고, DOM 영역은 어림이라 실패 조건에 쓰지 않는다.
 *  돌려주는 것: shots.json 의 그 장면 줄에 남길 { moment, frame, at, still, look } */
export async function holdReport(page, file, name) {
  const m = MOMENTS[name]
  // 찍은 바로 뒤에 붙어 있는 안내 (붙잡은 뒤에도 안내 띠는 진짜 시계로 줄지어 뜨고 걷힌다)
  const noticeShot = await page.evaluate(`[...document.querySelectorAll('${NOTICE}')].map((el) => el.className.trim().replace(/\\s+/g, ' '))`)
  const at = await page.evaluate('__hold.at')
  const rects = await page.evaluate(DOM_RECTS)
  await page.waitForTimeout(500)
  const mid = await page.evaluate(DOM_RECTS)
  const again = await page.screenshot()
  const print0 = await page.evaluate('__hold.print')
  const print1 = await page.evaluate('__hold.canvasPrint()')
  const canvasSame = !!print0 && print0 === print1
  const at2 = await page.evaluate('__hold.at')
  // 움직이는 DOM(떠오르는 알림 글 같은 것)은 두 때의 자리를 모두 DOM 으로 친다
  const both = [...rects, ...mid, ...(await page.evaluate(DOM_RECTS))]
  const a = readPng(file), b = readPng(again)
  const grow = (bx, x, y) => (bx ? [Math.min(bx[0], x), Math.min(bx[1], y), Math.max(bx[2], x), Math.max(bx[3], y)] : [x, y, x, y])
  let diff = 0, diffOutsideDom = 0, box = null, outBox = null
  if (a.width === b.width && a.height === b.height) {
    for (let i = 0; i < a.width * a.height; i++) {
      const o = i * 4
      if (a.data[o] !== b.data[o] || a.data[o + 1] !== b.data[o + 1] || a.data[o + 2] !== b.data[o + 2]) {
        diff++
        const x = i % a.width, y = Math.floor(i / a.width)
        box = grow(box, x, y)
        if (!inRects(both, x, y)) {
          diffOutsideDom++
          outBox = grow(outBox, x, y)
        }
      }
    }
  } else diff = diffOutsideDom = -1
  const look = { ...heroStats(a, at.hero), ...worldStats(a, at.hero, rects) }
  // 스크린숏 차이의 범위는 [왼, 위, 오른, 아래] (스크린숏 픽셀). 기록만 한다
  const still = { canvasSame, canvasPrint: [print0, print1], framesSame: at2.frames === at.frames, shotDiff: diff, shotDiffBox: box, shotDiffOutsideDom: diffOutsideDom, shotDiffOutsideBox: outBox }
  const err = at2.err ?? at.err
  const floorBad = floorCheck(m.floor, look)
  const out = { moment: name, frame: m.frame, at, still, look, floor: m.floor ? { ...m.floor, mode: look.far300?.mode ?? null, under40: look.under40, ok: !floorBad } : undefined, noticeShot, domRects: rects.length }
  const bad = []
  if (at.since !== m.frame) bad.push(`사건 뒤 ${at.since}프레임에 붙잡혔다 (${m.frame}이어야)`)
  if (!m.expect(at)) bad.push(`붙잡은 순간의 상태가 다르다: ${(m.why?.(at) ?? []).join(', ') || JSON.stringify({ event: at.event, reveal: at.reveal })}`)
  if (err) bad.push(`장치 안에서 던졌다: ${err}`)
  if (floorBad) bad.push(floorBad)
  if (m.noNotice && noticeShot.length) bad.push(`찍은 때 붙어 있는 안내: ${noticeShot.join(' / ')}`)
  if (!canvasSame || !still.framesSame) bad.push(`붙잡은 뒤에도 캔버스가 바뀌었다 (지문 ${print0} → ${print1})`)
  if (bad.length) {
    const e = new Error(bad.join('; '))
    e.report = out
    throw e
  }
  return out
}
