import './ui/theme.css'

import { Audio } from './audio/audio'
import { REALM_NAME, RELIC_IDS, RELICS, SETS, SYNERGIES, MAX_RELIC_LEVEL, MAX_RELICS, type RelicId } from './data/relics'
import { STAR_MUL, UPGRADES, depthDef } from './data/world'
import { botMove, botPick, botRevive } from './dev/bot'
import { REGION_COUNT, regionName } from './game/map'
import { LOOK_TIERS, buyUpgrade, costOf, loadMeta, lookTier, offerings, powerOf, relicUnlocked, saveMeta, starMul, swordTier, upgradeLevel } from './game/meta'
import { Run, type PickOption, type RunEvent } from './game/run'
import { ASCENSIONS, CLASSES } from './data/classes'
import { AltarView } from './render/altar'
import { IMG_URL, heroTint, img, loadAll } from './render/assets'
import { lookOf, sights } from './render/ground'
import { UPGRADE_ICON, iconUrl } from './render/icons'
import { Scene } from './render/scene'

/**
 * 화면 흐름: 제목 → 하나로 이어진 세계. 그 뒤로는 화면이 바뀌지 않는다.
 * 유물(정예·수호자·숨은 유적)을 주우면 빛기둥 연출 뒤 고르기 창이 잠깐 뜨고, 성소의 제단 앞에 서면 신앙을 바치는 창이 세계 위에 열린다.
 */

const params = new URLSearchParams(location.search)
const app = document.getElementById('app')!
app.innerHTML = `<canvas id="game"></canvas><div id="hud" class="hide"></div><div id="stick" class="hide"></div><div id="layer"></div><div id="fade"></div>`
const canvas = document.getElementById('game') as HTMLCanvasElement
const hud = document.getElementById('hud')!
const layer = document.getElementById('layer')!
const stickEl = document.getElementById('stick')!
const fadeEl = document.getElementById('fade')!

const meta = loadMeta()
if (params.has('fresh')) Object.assign(meta, loadMeta(null))
// 점검용: ?at=3 이면 세 번째 지역 성소에서 (앞 수호자는 이긴 것으로)
if (params.has('at')) {
  const at = Math.max(0, Math.min(REGION_COUNT, Number(params.get('at')) || 0))
  meta.best = Math.max(meta.best, at - 1)
  meta.stars = Math.max(meta.stars, meta.best)
  meta.reach = Math.max(meta.reach, at)
  meta.shrine = at
}
if (!meta.firstPower) meta.firstPower = powerOf(meta)
const audio = new Audio()
audio.enabled = meta.sound
const scene = new Scene(canvas)
let run: Run | null = null
type ScreenName = 'title' | 'world' | 'pick' | 'pause'
let screen: ScreenName = 'title'
let altarView: AltarView | null = null
let shrineOpen = -1
/** 지역 띠: 들어온 지 몇 초 지나면 휴대폰에서는 이름만 남긴다 */
let whereName = ''
let whereSince = 0
let shrineTab: 'upg' | 'codex' | 'go' = 'upg'
let freeze = 0
let critStop = 0
let killStop = 0
let slow = 0
let gemStep = 0
let gemLast = 0
let saveT = 0
let lastAlt = -1
/** 수호자를 이긴 직후에는 유물 고르기 창을 잠깐 미뤄 문이 열리는 순간을 보여 준다 */
let pickHold = 0
const autoplay = params.has('autoplay')

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const icon = (id: string, cls = '') => `<img class="icon ${cls}" src="${iconUrl(id)}" alt="">`
const toneFaces = new Map<string, string>()
let heroFace = ''
const face = (name: string) => {
  if (name === 'face/knight') return (heroFace ||= heroTint('face/knight').toDataURL())
  if (!name.includes('~')) return IMG_URL[name] ?? ''
  let u = toneFaces.get(name)
  if (!u) {
    const im = img(name)
    const c = document.createElement('canvas')
    c.width = im.width
    c.height = im.height
    c.getContext('2d')!.drawImage(im, 0, 0)
    u = c.toDataURL()
    toneFaces.set(name, u)
  }
  return u
}
const coin = (px = 18) => `<img src="${IMG_URL['icon/money']}" alt="" style="width:${px}px;height:${px}px">`
const fmt = (n: number) => Math.floor(n).toLocaleString()

/** 검은 막을 내렸다 올리며 화면을 바꾼다 (제목에서 세계로 들어갈 때 한 번) */
function fade(f: () => void) {
  if (autoplay) return f()
  fadeEl.classList.add('on')
  setTimeout(() => {
    f()
    requestAnimationFrame(() => fadeEl.classList.remove('on'))
  }, 280)
}

// ===== 입력: 키보드와 떠다니는 조이스틱 =====
const keys = new Set<string>()
addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase())
  if (screen === 'pick' && /^[1-4]$/.test(e.key)) layer.querySelectorAll<HTMLButtonElement>('.pcard')[Number(e.key) - 1]?.click()
  if (e.key === 'Escape' && screen === 'world' && shrineOpen >= 0) closeShrine()
  else if (e.key === 'Escape' && (screen === 'world' || screen === 'pause')) togglePause()
  if ((e.key === 'Enter' || e.key === ' ') && screen === 'title') document.getElementById('begin')?.click()
})
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
addEventListener('blur', () => keys.clear())
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'world') togglePause()
})

const stick = { on: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 }
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock()
  if (screen !== 'world') return
  // 제단 창 바깥(세계)을 누르면 창이 닫히고, 그대로 끌어 걸을 수 있다
  if (shrineOpen >= 0) closeShrine()
  stick.on = true
  stick.id = e.pointerId
  stick.ox = stick.x = e.clientX
  stick.oy = stick.y = e.clientY
  canvas.setPointerCapture(e.pointerId)
  drawStick()
})
canvas.addEventListener('pointermove', (e) => {
  if (!stick.on || e.pointerId !== stick.id) return
  stick.x = e.clientX
  stick.y = e.clientY
  const dx = stick.x - stick.ox
  const dy = stick.y - stick.oy
  const d = Math.hypot(dx, dy)
  if (d > 56) {
    stick.ox = stick.x - (dx / d) * 56
    stick.oy = stick.y - (dy / d) * 56
  }
  drawStick()
})
const release = (e: PointerEvent) => {
  if (e.pointerId !== stick.id) return
  stick.on = false
  drawStick()
}
canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', release)
function drawStick() {
  stickEl.classList.toggle('hide', !stick.on)
  if (!stick.on) return
  const dx = stick.x - stick.ox
  const dy = stick.y - stick.oy
  stickEl.innerHTML = `<i style="position:absolute;left:${stick.ox - 40}px;top:${stick.oy - 40}px;width:80px;height:80px;border:3px solid rgba(241,236,250,.55);background:rgba(20,14,34,.28);border-radius:50%;box-shadow:0 0 0 2px rgba(20,14,34,.4)"></i><i style="position:absolute;left:${stick.ox + dx - 18}px;top:${stick.oy + dy - 18}px;width:36px;height:36px;background:rgba(241,236,250,.7);border:2px solid rgba(20,14,34,.5);border-radius:50%"></i>`
}
stickEl.style.cssText = 'position:absolute;inset:0;pointer-events:none'

function moveInput() {
  let x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0)
  let y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0)
  if (stick.on) {
    const dx = stick.x - stick.ox
    const dy = stick.y - stick.oy
    const d = Math.hypot(dx, dy)
    if (d > 6) {
      const k = Math.min(1, d / 40)
      x = (dx / d) * k
      y = (dy / d) * k
    }
  }
  return { x, y }
}

// ===== 제목 =====
function showTitle() {
  screen = 'title'
  hud.classList.add('hide')
  altarView = new AltarView(canvas)
  const cont = meta.played > 0
  layer.innerHTML = `<div class="title v5"><div><div class="logo">MYTHIC RELICS<small>신화의 유물</small></div>
    <p class="tag out">북유럽과 그리스의 유물을 모아<br class="mb"> 끝없이 강해져라</p></div><div></div><div>
    <button class="btn" id="begin">${cont ? '이어하기' : '시작하기'}</button>
    ${cont ? `<p class="dim out" style="margin-top:10px">${esc(regionName(meta.shrine))} 성소부터 · 별 ${meta.stars}개</p>` : ''}
    <div class="row"><button class="ghost" id="tsound">소리: ${meta.sound ? '켬' : '끔'}</button></div>
    <div class="trelics" title="유물 도감">${RELIC_IDS.map((id) => `<img class="${relicUnlocked(meta, id) ? 'on' : ''}" src="${iconUrl(id)}" alt="">`).join('')}<small>유물 도감 ${RELIC_IDS.filter((id) => relicUnlocked(meta, id)).length} / ${RELIC_IDS.length}</small></div>
  </div></div>`
  document.getElementById('begin')!.addEventListener('click', () => {
    audio.unlock()
    audio.play('ui')
    fade(startWorld)
  })
  document.getElementById('tsound')!.addEventListener('click', () => {
    audio.unlock()
    meta.sound = !meta.sound
    audio.setEnabled(meta.sound)
    saveMeta(meta)
    showTitle()
  })
  audio.music('title')
}

// ===== 세계 =====
function startWorld() {
  run = new Run(meta)
  lastAlt = run.altar()?.region ?? -1
  scene.resize()
  fitRun()
  screen = 'world'
  layer.innerHTML = ''
  altarView = null
  bannerQueue = []
  hud.classList.remove('hide')
  audio.music(run.region === 0 ? 'altar' : 'run')
  buildHud()
  if (meta.played < 20) banner('움직이기', '화면을 끌어서 움직인다', 'WASD 키도 된다 · 공격과 유물은 알아서 나간다', false, [], true)
  else areaTitle(run.region)
}

/** 화면 크기에 맞춰 떠도는 적이 나오는 거리와 수호자가 나올 거리를 정한다 */
function fitRun() {
  if (!run) return
  run.spawnRadius = Math.hypot(scene.vw, scene.vh) / 2 + 14
  run.bossSpot = { rx: Math.max(60, Math.min(150, scene.vw / 2 - 55)), ry: Math.max(40, Math.min(110, scene.vh / 2 - 40)) }
}

let banners: HTMLElement[] = []
function buildHud() {
  hud.innerHTML = `<div class="xpbar"><i id="xp"></i></div>
    <div class="who"><img class="face" src="${face('face/knight')}" alt=""><span class="lv" id="lvl"></span>
      <div><div class="hp"><i class="lag" id="hplag"></i><i id="hp" style="position:relative"></i><span id="hpt"></span></div>
      <div class="slots" id="slots"></div><div class="combos" id="combos"></div></div></div>
    <div class="where" id="where"><b id="wname"></b><span id="wgoal"></span></div>
    <div class="faith" id="faithbox">${coin(22)}<span id="faith">0</span></div>
    <div class="boss hide" id="bossbar"><img class="face" id="bface" src="" alt=""><div class="col"><div class="name" id="bname"></div><div class="bar"><i id="bghost"></i><i id="bhp"></i><b class="half"></b></div></div></div>
    <button class="pause" id="pausebtn" aria-label="일시 정지"><i></i><i></i></button>
    <button class="frame thin gold altarbtn hide" id="altarbtn">제단 열기</button>`
  document.getElementById('pausebtn')!.addEventListener('click', togglePause)
  document.getElementById('altarbtn')!.addEventListener('click', () => {
    audio.unlock()
    const alt = run?.altar()
    if (alt) openShrine(alt.region)
  })
  refreshSlots()
}

function refreshSlots() {
  if (!run) return
  const slots = document.getElementById('slots')
  const combos = document.getElementById('combos')
  if (!slots || !combos) return
  const owned = Object.entries(run.relics) as [RelicId, number][]
  slots.innerHTML =
    owned
      .map(
        ([id, l]) =>
          `<div class="slot ${RELICS[id].realm}"><img src="${iconUrl(id)}" alt="${RELICS[id].name}"><div class="p">${Array.from({ length: MAX_RELIC_LEVEL }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div>`,
      )
      .join('') + Array.from({ length: MAX_RELICS - owned.length }, () => '<div class="slot empty"></div>').join('')
  const nOn = SYNERGIES.filter((s) => run!.syn[s.key]).length + SETS.filter((s) => run!.sets[s.key]).length
  combos.classList.toggle('icons', nOn > 3)
  combos.innerHTML = [
    ...SYNERGIES.filter((s) => run!.syn[s.key]).map((s) => `<span class="combo" title="${s.name}"><img src="${iconUrl(s.a)}" alt=""><img src="${iconUrl(s.b)}" alt=""><b>${s.name}</b></span>`),
    ...SETS.filter((s) => run!.sets[s.key]).map((s) => `<span class="combo set" title="${s.name}"><img src="${iconUrl(s.realm)}" alt=""><b>${s.name}</b></span>`),
  ].join('')
}

/** 지금 할 일과 그곳 (화면 가장자리 화살표가 가리킨다) */
function goal(): { text: string; x: number; y: number } | null {
  if (!run) return null
  const m = run.map
  if (meta.best >= REGION_COUNT) return { text: '모든 수호자를 이겼다', x: NaN, y: NaN }
  const next = meta.best + 1
  const lair = m.lairs[meta.best]!
  const boss = depthDef(next).boss
  if (run.region < next) return { text: `동쪽으로: ${regionName(next)}`, x: lair.x, y: lair.y }
  const say = `길 끝에서 ${josa(boss, '이', '가')} 문을 지킨다`
  return { text: say, x: lair.x, y: lair.y }
}

let faithShown = -1
let gateHintAt = -99
function updateHud() {
  if (!run) return
  const h = run.hero
  // 닫힌 돌문 앞에 서면 무엇을 해야 열리는지 알려 준다
  const gate = run.map.gates[run.meta.best]
  if (gate && Math.abs(h.x - gate.x) < 70 && Math.abs(h.y - gate.y) < 90 && performance.now() / 1000 - gateHintAt > 9) {
    gateHintAt = performance.now() / 1000
    const boss = depthDef(run.meta.best + 1).boss
    banner('닫힌 돌문', `${josa(boss, '을', '를')} 쓰러뜨리면 열린다`, '수호자는 횃불이 선 돌바닥에서 기다린다', false, [], true)
  }
  setW('hp', h.hp / h.max)
  setW('hplag', h.hp / h.max)
  setText('hpt', `${Math.ceil(h.hp)} / ${Math.round(h.max)}`)
  setW('xp', run.xp / run.need)
  setText('lvl', String(run.level))
  if (Math.floor(meta.faith) !== faithShown) {
    faithShown = Math.floor(meta.faith)
    setText('faith', fmt(meta.faith))
    // 바칠 수 있는 강화가 있으면 신앙 옆에 작은 표시
    const can = UPGRADES.some((u) => upgradeLevel(meta, u.id) < u.max && meta.faith >= costOf(meta, u))
    document.getElementById('faithbox')?.classList.toggle('can', can)
  }
  const boss = run.boss
  document.getElementById('bossbar')?.classList.toggle('hide', !boss)
  document.getElementById('where')?.classList.toggle('hide', !!boss || screen === 'pick' || run.down > 0 || shrineOpen >= 0)
  // 제단 앞인데 창을 닫아 두었으면 다시 여는 단추
  document.getElementById('altarbtn')?.classList.toggle('hide', !(screen === 'world' && shrineOpen < 0 && run.down <= 0 && run.altar()))
  if (boss) {
    setText('bname', depthDef(boss.region).boss)
    const img = document.getElementById('bface') as HTMLImageElement | null
    const src = face(lookOf(boss.region).boss.face)
    if (img && img.getAttribute('src') !== src) img.src = src
    setW('bhp', boss.hp / boss.max)
    setW('bghost', boss.hp / boss.max)
  } else {
    if (run.regionName !== whereName) {
      whereName = run.regionName
      whereSince = performance.now()
    }
    document.getElementById('where')?.classList.toggle('quiet', performance.now() - whereSince > 7000 && !run.altar())
    setText('wname', run.regionName)
    const gl = goal()
    setText('wgoal', run.altar() && meta.faith >= 1 ? '제단: 신앙을 바치면 영원히 강해진다' : (gl?.text ?? ''))
  }
}
const setW = (id: string, v: number) => {
  const el = document.getElementById(id)
  if (el) el.style.width = `${(Math.round(Math.max(0, Math.min(1, v)) * 1000) / 10).toFixed(1)}%`
}
const setText = (id: string, t: string) => {
  const el = document.getElementById(id)
  if (el && el.textContent !== t) el.textContent = t
}

function banner(title: string, name: string, desc: string, synergy: boolean, icons: string[], hint = false) {
  // 안내는 한 번에 하나씩, 화면 위쪽에 차례로 보인다
  if (!hint && banners.some((b) => !b.classList.contains('hint'))) {
    bannerQueue.push(() => banner(title, name, desc, synergy, icons))
    return
  }
  // 안내끼리 겹치지 않게: 새 안내가 오면 앞의 안내는 걷는다
  if (hint) for (const b of banners.filter((b) => b.classList.contains('hint'))) { b.remove(); banners = banners.filter((x) => x !== b) }
  const el = document.createElement('div')
  el.className = `banner frame ${synergy ? 'syn pink' : 'gold'} ${hint ? 'hint' : ''}`
  el.innerHTML = `${icons.length ? `<div class="icons">${icons.map((i) => `<img src="${iconUrl(i)}" alt="">`).join('')}</div>` : ''}<small>${esc(title)}</small><b>${esc(name)}</b><small>${esc(desc)}</small>`
  hud.appendChild(el)
  banners.push(el)
  // 움직이기 안내는 실제로 걸어 볼 때까지 남긴다 (걷기 시작하면 frame에서 걷어 낸다)
  if (hint && !hintGone && desc.includes('WASD')) return
  setTimeout(
    () => {
      el.remove()
      banners = banners.filter((b) => b !== el)
      if (!hint) bannerQueue.shift()?.()
    },
    hint ? 4000 : 2200,
  )
}
let bannerQueue: (() => void)[] = []
let movedT = 0
let hintGone = false
let hintFrom: { x: number; y: number } | null = null

function pickLabel(o: PickOption): string {
  if (o.id === 'fuse' && o.cls) return `합성: ${CLASSES[o.cls].name}`
  if (o.id === 'ascend' && o.asc) return `승천: ${ASCENSIONS[o.asc].name}`
  if (o.id === 'later') return '나중에'
  if (o.id === 'temper' && o.relic) return `단련: ${RELICS[o.relic].name} +2단계`
  if (o.id === 'gear') return '장비'
  if (o.id === 'ember') return '신의 불씨'
  return String(o.id)
}
const PICK_TITLE = { guardian: '수호자의 유물', elite: '정예가 지닌 유물', ruin: '유적의 보상', shrine: '신단의 보상', fuse: '신의 힘' } as const

/** 지역에 들어설 때 화면 가운데에 크게 뜨는 이름 */
function areaTitle(r: number) {
  hud.querySelectorAll('.area').forEach((el) => el.remove())
  const el = document.createElement('div')
  el.className = 'area'
  const sub = r === 0 ? '성소와 제단이 있는 곳' : r > meta.best ? `수호자 ${depthDef(r).boss}` : '수호자를 이긴 곳'
  el.innerHTML = `<small>${r === 0 ? '마을' : `지역 ${r}`}</small><b>${esc(regionName(r))}</b><span>${esc(sub)}</span>`
  hud.appendChild(el)
  // 큰 이름이 떠 있는 동안 위쪽의 작은 지역 이름은 숨긴다 (두 번 보이지 않게)
  hud.classList.add('titling')
  setTimeout(() => {
    el.remove()
    if (!hud.querySelector('.area')) hud.classList.remove('titling')
  }, 3000)
}

/** 화면 가운데의 짧은 외침 (에워싸였다, 쓰러졌다) */
function shout(text: string, cls = '') {
  const el = document.createElement('div')
  el.className = `warn ${cls}`
  el.textContent = text
  hud.appendChild(el)
  setTimeout(() => el.remove(), 1700)
}

/** 쓰러졌을 때: 이번 목숨을 한 장으로 돌아보고, 바칠 수 있는 강화를 알린다 */
function fallCard(e: { t: number; kills: number; faith: number; level: number; region: number; gift: number }) {
  hud.querySelectorAll('.fallcard').forEach((el) => el.remove())
  const can = UPGRADES.filter((u) => upgradeLevel(meta, u.id) < u.max && meta.faith >= costOf(meta, u))
  const m = Math.floor(e.t / 60)
  const sec = Math.floor(e.t % 60)
  const prev = meta.longest ?? 0
  const record = e.t > prev + 0.5 && prev > 0
  meta.longest = Math.max(prev, e.t)
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
  const shrine = meta.shrine === 0 ? '마을 제단' : `${regionName(meta.shrine)} 성소`
  const lost = run ? (Object.keys(run.relics) as RelicId[]) : []
  const el = document.createElement('div')
  el.className = 'fallcard frame'
  el.innerHTML = `<b class="t">쓰러졌다</b>
    <div class="fwhere">${esc(regionName(e.region))}${record ? ' · <b class="rec">새 최고 기록!</b>' : prev > 0 ? ` · 최고 기록 ${clock(meta.longest)}` : ''}</div>
    <div class="stats">
      <div><small>버틴 시간</small><b>${m}:${String(sec).padStart(2, '0')}</b></div>
      <div><small>처치</small><b>${e.kills}</b></div>
      <div><small>레벨</small><b>${e.level}</b></div>
      <div class="gold"><small>얻은 신앙</small><b>${e.faith > 0 ? `+${fmt(e.faith)}` : '없음'}</b></div>
    </div>${e.gift > 0 ? `<div class="gift">첫 쓰러짐 선물: 신앙 <b>+${fmt(e.gift)}</b></div>` : ''}
    ${Math.round(meta.faith) !== Math.round(e.faith + e.gift) ? `<div class="purse">가진 신앙 <b>${fmt(meta.faith)}</b></div>` : ''}
    ${lost.length ? `<div class="lost"><small>이번 목숨의 유물</small>${lost.map((id) => `<img src="${iconUrl(id)}" alt="${esc(RELICS[id].name)}">`).join('')}</div>` : ''}
    <div class="keep"><span>남는 것: 신앙 · 별 · 열린 문</span><span>새로 모을 것: 레벨 · 유물</span></div>
    <div class="rise">곧 ${esc(shrine)}에서 다시 일어난다</div>
    <div class="next">${can.length ? `${esc(shrine)}에서 바칠 수 있는 강화 <b>${can.length}개</b>` : nextGoal()}</div>`
  hud.appendChild(el)
  fallEl = el
  fallAt = performance.now()
}
let fallEl: HTMLElement | null = null
let fallAt = 0
/** 쓰러짐 카드는 다시 일어나 제단 곁을 떠날 때(또는 오래 지나면) 걷힌다 */
function fallTick(r: Run) {
  if (!fallEl) return
  const age = (performance.now() - fallAt) / 1000
  // 다시 일어나면 카드는 아래로 비켜나 주인공과 제단을 가리지 않는다
  if (r.down <= 0) fallEl.classList.add('risen')
  if ((r.down <= 0 && !r.altar() && age > 4) || age > 14) {
    const el = fallEl
    fallEl = null
    el.classList.add('out')
    setTimeout(() => el.remove(), 500)
  }
}

/** 쓰러짐 카드의 다음 목표: 가장 싼 강화 이름, 오를 값, 모인 정도 막대 */
function nextGoal(): string {
  const left = UPGRADES.filter((u) => upgradeLevel(meta, u.id) < u.max)
  if (!left.length) return '모든 강화를 마쳤다'
  const u = left.reduce((a, b) => (costOf(meta, b) < costOf(meta, a) ? b : a))
  const l = upgradeLevel(meta, u.id)
  const cost = costOf(meta, u)
  const p = Math.min(1, meta.faith / cost)
  return `다음 강화: <span class="nw">${fromTo(u, l)}</span>
    <div class="gbar"><i style="width:${Math.round(p * 100)}%"></i></div><small class="dim">신앙 ${fmt(meta.faith)} / ${fmt(cost)}</small>`
}

/** 수호자 등장: 화면 위쪽 띠에 이름과 얼굴을 한 번에 보인다 */
function bossIntro(region: number) {
  const el = document.createElement('div')
  el.className = 'bossin'
  el.innerHTML = `<div class="band"></div><div class="card"><img src="${face(lookOf(region).boss.face)}" alt=""><div><small>수호자가 깨어났다</small><b>${esc(depthDef(region).boss)}</b></div></div><div class="band"></div>`
  hud.appendChild(el)
  setTimeout(() => el.remove(), 2800)
}

/** 강화 한 단계가 바꾸는 값: 처음 올리는 +수치는 '+0 →' 없이 새 값만 보인다 */
function fromTo(u: (typeof UPGRADES)[number], l: number) {
  const was = u.val(l)
  if (/^\+0(%|$)/.test(was)) return `${u.what} <b class="next">${u.val(l + 1)}</b>`
  return `${u.what} <span class="was">${was}</span> → <b class="next">${u.val(l + 1)}</b>`
}

/** 받침에 따라 조사를 고른다: josa('탈로스', '을', '를') → '탈로스를' */
function josa(word: string, withFinal: string, without: string) {
  const c = word.charCodeAt(word.length - 1)
  const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0
  return word + (has ? withFinal : without)
}

function handle(events: RunEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case 'swing':
        audio.play('swing')
        break
      case 'hit':
        audio.play(e.crit ? 'crit' : 'hit')
        // 치명타는 잠깐 멈춘다 (정예·수호자는 더 길게, 잦으면 끊겨 보이니 0.25초에 한 번)
        if (e.crit && performance.now() - critStop > 250) {
          freeze = Math.max(freeze, e.big ? 0.07 : 0.045)
          critStop = performance.now()
        }
        break
      case 'kill':
        if (e.kind === 'boss' || e.kind === 'elite') {
          audio.play('killBig')
          freeze = Math.max(freeze, e.kind === 'boss' ? 0.3 : 0.08)
          if (e.kind === 'boss') slow = 1.4
        } else {
          audio.play('kill')
          // 잡을 때마다 아주 짧게 멈춘다 (잦으면 끊겨 보이니 0.16초에 한 번만)
          if (performance.now() - killStop > 160) {
            freeze = Math.max(freeze, 0.03)
            killStop = performance.now()
          }
        }
        break
      case 'bolt':
        audio.play('thunder')
        break
      case 'ring':
        audio.play('shock')
        break
      case 'throw':
        audio.play(e.kind === 'wave' ? 'wave' : e.kind === 'arrow' ? 'fire' : 'throw')
        break
      case 'gaze':
        audio.play('shock')
        break
      case 'moon':
        audio.play('fire')
        break
      case 'gold':
        audio.play('shock')
        break
      case 'anvil':
      case 'trick':
        audio.play('shock')
        break
      case 'gem': {
        // 연달아 주우면 반음씩 올라간다 (최대 8단)
        const now = performance.now()
        gemStep = now - gemLast < 500 ? Math.min(8, gemStep + 1) : 0
        gemLast = now
        audio.play('gem', Math.pow(2, gemStep / 12))
        break
      }
      case 'relicFound':
        audio.play('chest')
        audio.play('levelUp')
        navigator.vibrate?.([30, 60, 80])
        break
      case 'trial':
        if (e.state === 'wave') {
          audio.play('boss')
          banner('숨은 유적의 시험', `물결 ${e.wave} / 2`, e.wave === 1 ? '에워싼 적을 모두 쓰러뜨리면 유물이 나온다' : '마지막 물결이다', false, [], true)
        } else if (e.state === 'won') {
          audio.play('relic')
          banner('시험을 넘겼다', '유적 가운데에 유물이 나타났다', '빛기둥으로 가서 줍자', false, [], true)
        } else banner('시험이 멈췄다', '유적에서 너무 멀어졌다', '다시 들어서면 처음부터 시작한다', false, [], true)
        break
      case 'hurt': {
        audio.play('hurt')
        // 체력 띠가 흔들리며 붉게 번쩍이고, 휴대폰은 짧게 떨린다
        const bar = document.querySelector('#hud .hp')
        if (bar) {
          bar.classList.remove('hit')
          void (bar as HTMLElement).offsetWidth
          bar.classList.add('hit')
        }
        if (e.big || e.amt >= 6) navigator.vibrate?.(e.big ? 60 : 25)
        break
      }
      case 'levelUp': {
        audio.play('levelUp')
        // 레벨은 고르기 없이 조금 강해진다: 주인공 머리 위에 짧게 띄운다
        hud.querySelectorAll('.lvpop').forEach((el) => el.remove())
        const el = document.createElement('div')
        // 유물·짝 효과 안내가 떠 있으면 겹치지 않게 주인공 발밑 쪽으로
        el.className = banners.some((b) => b.isConnected && !b.classList.contains('hint')) ? 'lvpop low' : 'lvpop'
        const sword = swordTier(e.level) > swordTier(e.level - 1) ? (swordTier(e.level) === 2 ? '칼이 금빛으로 바뀌었다' : '칼이 푸르게 바뀌었다') : '피해·체력이 조금 올랐다'
        el.innerHTML = `<b>레벨 ${e.level}</b><small>${sword}</small>`
        hud.appendChild(el)
        setTimeout(() => el.remove(), 1600)
        break
      }
      case 'relic':
        refreshSlots()
        break
      case 'unlock': {
        audio.play('unlock')
        const s = SYNERGIES.find((x) => x.name === e.name)
        const set = SETS.find((x) => x.name === e.name)
        banner(e.title, e.name, e.desc, e.synergy, s ? [s.a, s.b] : set ? [set.realm] : [])
        refreshSlots()
        freeze = Math.max(freeze, 0.15)
        break
      }
      case 'boss':
        audio.play('boss')
        audio.music('boss')
        // 수호자 등장 띠와 겹치지 않게 떠 있던 안내는 걷는다
        hud.querySelectorAll('.banner.hint').forEach((el) => el.remove())
        banners = banners.filter((b) => b.isConnected)
        bossIntro(e.region)
        break
      case 'bossLeave':
        hud.querySelectorAll('.bossin').forEach((el) => el.remove())
        audio.music('run')
        banner('수호자가 제자리로 돌아갔다', '다시 다가가면 깨어난다', '오래 떨어져 있으면 체력이 다시 찬다', false, [], true)
        break
      case 'slam':
        audio.play('slam')
        break
      case 'beam':
        audio.play('thunder')
        break
      case 'enrage':
        audio.play('boss')
        // 등장 알림이 떠 있으면 겹치지 않게 그쪽이 끝난 뒤에
        if (!hud.querySelector('.bossin')) shout('수호자가 성났다!', 'enr')
        else setTimeout(() => { if (run) shout('수호자가 성났다!', 'enr') }, 1800)
        break
      case 'bossStrike':
        // 내지른 순간은 아주 잠깐 멈춘다 (묵직하게)
        freeze = Math.max(freeze, 0.06)
        audio.play('slam')
        break
      case 'bossSkill':
        audio.play(e.kind === 'ice' ? 'wave' : e.kind === 'fire' ? 'fire' : e.kind === 'spin' ? 'swing' : 'boss')
        break
      case 'victory':
        pickHold = 2.4
        hud.querySelectorAll('.bossin').forEach((el) => el.remove())
        audio.play('win')
        audio.music('run')
        save()
        break
      case 'gate':
        banner('문이 열렸다', regionName(e.region + 1), '동쪽으로 더 나아갈 수 있다', false, [])
        save()
        break
      case 'shrine':
        audio.play('relic')
        if (e.first && e.region > 0) banner('성소에 닿았다', regionName(e.region), '쓰러지면 여기서 다시 일어난다. 제단 앞에 서면 신앙을 바친다', false, [])
        save()
        break
      case 'region':
        areaTitle(e.region)
        audio.music(e.region === 0 ? 'altar' : 'run')
        break
      case 'ambush':
        shout('에워싸였다!')
        audio.play('boss')
        break
      case 'down':
        audio.play('lose')
        slow = Math.max(slow, 0.9)
        fallCard(e)
        hud.querySelectorAll('.bossin').forEach((el) => el.remove())
        if (screen === 'pick') {
          layer.innerHTML = ''
          screen = 'world'
          hud.classList.remove('picking')
        }
        save()
        break
      case 'revive':
        refreshSlots()
        audio.music(run && run.region === 0 ? 'altar' : 'run')
        banner(
          '마지막 성소에서 다시 일어났다',
          meta.faith >= 1 ? '모은 신앙은 그대로 남았다' : '적을 쓰러뜨려 신앙을 모으자',
          run && run.life <= 3 ? '레벨과 유물은 새로 모은다. 제단에 신앙을 바쳐 더 강해지자' : '레벨과 유물은 새로 모은다',
          false,
          [],
          true,
        )
        if (autoplay && run) botRevive(run)
        if (run) {
          lastAlt = run.altar()?.region ?? -1
          // 바칠 신앙이 있으면 일어난 자리에서 제단을 바로 연다
          const alt = run.altar()
          if (alt && UPGRADES.some((u) => upgradeLevel(meta, u.id) < u.max && meta.faith >= costOf(meta, u))) openShrine(alt.region)
        }
        break
      case 'travel':
        audio.play('relic')
        areaTitle(run!.region)
        break
      default:
        break
    }
  }
}

function save() {
  saveT = 0
  saveMeta(meta)
}

// ===== 제단: 성소의 제단 앞에 서면 세계 위에 열린다 =====
function openShrine(region: number) {
  shrineOpen = region
  hud.classList.add('altaring')
  if (autoplay) return
  renderShrine()
  audio.play('ui')
}
function closeShrine() {
  shrineOpen = -1
  hud.classList.remove('altaring')
  layer.querySelector('.altar-ui')?.remove()
  scene.lean = { x: 0, y: 0 }
}

/** 제단 강화 위에 한 줄: 바친 횟수와 다음 겉모습까지 */
function lookLine() {
  const n = offerings(meta)
  const next = LOOK_TIERS.find((t) => n < t.n)
  const have = LOOK_TIERS.filter((t) => n >= t.n).map((t) => t.name)
  return `<div class="frame thin lookline"><span>바친 횟수 <b class="gold-t">${n}번</b>${have.length ? ` · 지금 ${esc(have[have.length - 1]!)}` : ''}</span><span class="dim">${next ? `${next.n - n}번 더 바치면 ${esc(next.name)}` : '겉모습을 모두 얻었다'}</span></div>`
}

function renderShrine() {
  if (!run || shrineOpen < 0) return
  const top = layer.querySelector('.pane')?.scrollTop ?? 0
  const ratio = meta.firstPower ? powerOf(meta) / meta.firstPower : 1
  const canBuy = UPGRADES.some((u) => upgradeLevel(meta, u.id) < u.max && meta.faith >= costOf(meta, u))
  const upgCards = UPGRADES.map((u) => {
    const l = upgradeLevel(meta, u.id)
    const max = l >= u.max
    const cost = costOf(meta, u)
    const can = !max && meta.faith >= cost
    return `<button class="frame thin ucard ${can ? 'can gold' : ''} ${max ? 'maxed' : ''}" data-u="${u.id}" ${can ? '' : 'disabled'}>
      ${icon(UPGRADE_ICON[u.id]!)}
      <span class="t-title">${u.name}</span>
      <span class="dim">${max ? `${u.desc(l)} (끝)` : fromTo(u, l)}</span>
      <span class="cost">${max ? '' : `<span class="amt">${coin()} ${cost.toLocaleString()}</span>`}<span class="lvl">${l}/${u.max}</span></span>
    </button>`
  }).join('')
  const codex = RELIC_IDS.map((id) => {
    const r = RELICS[id]
    const open = relicUnlocked(meta, id)
    return `<div class="frame thin rtile ${open ? r.realm : 'locked'}"><div class="ic">${icon(id)}${open ? '' : '<i class="lock"></i>'}</div>
      <span class="nm ${open ? r.realm : 'dim'}">${open ? r.name : '잠김'}</span>
      <span class="rd">${open ? esc(r.desc(1)) : `${esc(josa(depthDef(r.unlock).boss, '을', '를'))} 이기면 나온다`}</span></div>`
  }).join('')
  const combos = [
    ...SETS.map((s) => `<div class="crow"><img class="icon s" src="${iconUrl(s.realm)}" alt=""><b class="${s.realm}">${s.name}</b><span class="dim">${REALM_NAME[s.realm]} ${s.n}개 · ${s.desc}</span></div>`),
    ...SYNERGIES.map((s) => `<div class="crow"><span class="pair"><img class="icon s" src="${iconUrl(s.a)}" alt=""><img class="icon s" src="${iconUrl(s.b)}" alt=""></span><b class="syntag">${s.name}</b><span class="dim">${s.desc}</span></div>`),
  ].join('')
  const ways = run.map.shrines
    .filter((s) => s.region <= meta.reach)
    .map((s) => {
      const here = s.region === shrineOpen
      const r = s.region
      const won = r > 0 && r <= meta.best
      return `<button class="frame thin way ${here ? 'gold' : ''}" data-go="${r}" ${here ? 'disabled' : ''}>
        <img class="face" src="${face(r === 0 ? 'face/knight' : lookOf(r).boss.face)}" alt="">
        <span class="t-title">${esc(regionName(r))}</span>
        <span class="dim">${here ? '지금 여기' : r === 0 ? '마을' : won ? '★ 수호자를 이긴 곳' : '수호자가 기다린다'}</span>
      </button>`
    })
    .join('')
  const pane =
    shrineTab === 'upg'
      ? `${lookLine()}<div class="grid2">${upgCards}</div><p class="dim" style="margin:4px 2px">제단 강화는 쓰러져도 남는다. 수호자를 처음 이기면 별을 얻고, 별 하나마다 주는 피해와 얻는 신앙이 ${STAR_MUL}배가 된다.</p>`
      : shrineTab === 'codex'
        ? `<div class="grid4">${codex}</div><div class="sec">묶음과 짝 효과</div><div class="combos2">${combos}</div>`
        : `<div class="ways">${ways}</div><p class="dim" style="margin:4px 2px">닿아 본 성소로 바로 건너간다. 앞 지역부터 다시 걸으며 레벨과 유물을 모아 오면 수호자를 이기기 쉽다.</p>`
  const html = `<div class="altar-ui world">
    <div class="altar-top">
      <div class="frame">${coin(32)}<div><b class="gold-t" id="afaith">${fmt(meta.faith)}</b><span>신앙</span></div></div>
      <div class="frame"><div><b><span class="gold-t">별 ${meta.stars}개</span></b><span>${meta.stars > 0 ? `피해와 신앙 ×${starMul(meta).toFixed(2)}` : '수호자를 처음 이기면 받는다'}</span></div></div>
      <div class="frame"><div><b class="gold-t">${ratio.toFixed(1)}배</b><span>처음보다 강해졌다</span></div></div>
    </div>
    <div class="tabs">
      <button class="tab ${shrineTab === 'upg' ? 'on' : ''}" data-tab="upg">신앙 바치기${canBuy ? '<span class="dot">!</span>' : ''}</button>
      <button class="tab ${shrineTab === 'codex' ? 'on' : ''}" data-tab="codex">유물 도감</button>
      <button class="tab ${shrineTab === 'go' ? 'on' : ''}" data-tab="go">성소로 이동</button>
      <button class="tab aclose" id="aclose" aria-label="제단 창 닫기"><i></i><i></i></button>
    </div>
    <div class="pane">${pane}</div>
    <p class="leave dim">창 바깥을 누르거나 제단에서 멀어지면 닫힌다</p>
  </div>`
  layer.querySelector('.altar-ui')?.remove()
  layer.insertAdjacentHTML('beforeend', html)
  const pn = layer.querySelector('.pane')
  if (pn) pn.scrollTop = top
  document.getElementById('aclose')?.addEventListener('click', () => {
    audio.play('ui')
    closeShrine()
  })
  layer.querySelectorAll<HTMLButtonElement>('.altar-ui [data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      audio.play('ui')
      shrineTab = b.dataset.tab as typeof shrineTab
      renderShrine()
    }),
  )
  layer.querySelectorAll<HTMLButtonElement>('.altar-ui [data-u]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      const tier0 = lookTier(meta)
      if (!run || !buyUpgrade(meta, b.dataset.u as never)) return
      audio.play('buy')
      if (lookTier(meta) > tier0) {
        shout(`겉모습이 바뀌었다: ${LOOK_TIERS[lookTier(meta) - 1]!.name}`, 'look')
        audio.play('unlock')
      }
      run.refreshBase()
      save()
      renderShrine()
      scene.pulse()
      layer.querySelector(`[data-u="${b.dataset.u}"]`)?.classList.add('bought')
      layer.querySelector('#afaith')?.classList.add('bought')
    }),
  )
  layer.querySelectorAll<HTMLButtonElement>('.altar-ui [data-go]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      if (!run || !run.travel(Number(b.dataset.go))) return
      save()
      closeShrine()
      shrineOpen = run.meta.shrine
      hud.classList.add('altaring')
      renderShrine()
    }),
  )
  // 창에 가리지 않게 주인공을 한쪽으로 비켜 보인다
  const wide = canvas.clientWidth > 760
  scene.lean = wide ? { x: scene.vw * 0.2, y: 0 } : { x: 0, y: scene.vh * 0.22 }
}

// ===== 유물 고르기 =====
function showPick(list: PickOption[]) {
  screen = 'pick'
  hud.classList.add('picking')
  hud.querySelectorAll('.banner.hint').forEach((el) => el.remove())
  banners = banners.filter((b) => b.isConnected)
  if (autoplay) {
    run!.choose(botPick(list))
    screen = 'world'
    hud.classList.remove('picking')
    return
  }
  layer.innerHTML = `<div class="overlay relicpick ${run!.pickFrom}"><div class="wrap">
    <div class="lvup">${PICK_TITLE[run!.pickFrom]}</div><p>${Object.keys(run!.relics).length ? '하나를 골라 힘을 더하자' : '첫 유물이다. 하나를 고르자'}</p>
    <div class="cards" style="--n:${list.length}">${list
      .map((o, i) => {
        const delay = `animation-delay:${250 + i * 140}ms`
        if (o.id === 'heal')
          return `<button class="frame pcard" style="${delay}"><div class="icwrap">${icon('heal', 'l')}</div><div class="head"><span class="nm" style="color:var(--heal)">샘물</span></div><span class="d">체력 40% 회복</span><span class="key">${i + 1}</span></button>`
        // 인계: 합성·승천·나중에·단련·장비·불씨 카드는 아직 임시 모양 (docs/handoff-v5.md 참고)
        if (!(o.id in RELICS)) return `<button class="frame pcard" style="${delay}"><span class="nm">${pickLabel(o)}</span><span class="key">${i + 1}</span></button>`
        const r = RELICS[o.id as RelicId]
        const pips = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < o.level - 1 ? 'on' : k === o.level - 1 ? 'new' : ''}"></i>`).join('')
        return `<button class="frame pcard ${o.synergy ? 'pink synergy' : r.realm}" style="${delay}">
          <div class="icwrap">${icon(o.id, 'l')}</div>
          <div class="head"><span class="realm ${r.realm}">${REALM_NAME[r.realm]}</span>${o.level === 1 ? '<span class="new">새 유물</span>' : `<span class="dim">${o.level}단계</span>`}</div>
          <span class="nm ${r.realm}">${r.name}</span>
          <span class="pips">${pips}</span>
          <span class="d">${r.desc(o.level)}</span>
          ${o.synergy ? `<div class="syn"><b>짝 효과 완성: ${o.synergy.name}</b>${o.synergy.desc}</div>` : mateHint(o.id as RelicId)}
          <span class="key">${i + 1}</span>
        </button>`
      })
      .join('')}</div>${run!.rerolls > 0 ? `<button class="ghost reroll" id="reroll">다시 뽑기 (${run!.rerolls}번 남음)</button>` : ''}</div></div>`
  document.getElementById('reroll')?.addEventListener('click', () => {
    if (!run || screen !== 'pick' || !run.reroll() || !run.picking) return
    audio.play('relic')
    showPick(run.picking)
  })
  layer.querySelectorAll<HTMLButtonElement>('.pcard').forEach((b, i) =>
    b.addEventListener('click', () => {
      if (!run || screen !== 'pick') return
      const o = list[i]!
      run.choose(o)
      audio.play('relic')
      layer.innerHTML = ''
      screen = 'world'
      hud.classList.remove('picking')
      stick.on = false
      drawStick()
    }),
  )
}

// ===== 멈춤 =====
/** 고르기 카드 아래: 이 유물과 짝이 되는 유물 (아직 짝 효과가 안 열렸을 때) */
function mateHint(id: RelicId): string {
  const s = SYNERGIES.find((x) => (x.a === id || x.b === id) && !run?.syn[x.key])
  if (!s) return ''
  const mate = s.a === id ? s.b : s.a
  const have = run?.relics[mate] ? ' have' : ''
  return `<div class="mate${have}"><img class="icon s" src="${iconUrl(mate)}" alt=""><span>짝: <b class="nb">${esc(RELICS[mate].name)}</b>${have ? ' (가졌다)' : ''}<br><small>둘 다 모으면 짝 효과: <b class="nb">${esc(s.name)}</b></small></span></div>`
}

/** 멈춤 화면에 보일 지금의 빌드: 유물과 단계, 켜진 시너지·묶음 */
function buildList() {
  if (!run) return ''
  const owned = Object.entries(run.relics) as [RelicId, number][]
  const rows = owned.map(([id, l]) => `<div class="b ${RELICS[id].realm}"><img src="${iconUrl(id)}" alt=""><span>${esc(RELICS[id].name)}</span><i>${l}단계</i></div>`).join('')
  const on = [...SYNERGIES.filter((x) => run!.syn[x.key]).map((x) => x.name), ...SETS.filter((x) => run!.sets[x.key]).map((x) => x.name)]
  return `<div class="build">${rows || '<p>아직 유물이 없다</p>'}</div>${on.length ? `<div class="onlist">${on.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}`
}

function togglePause() {
  if (screen === 'world') {
    screen = 'pause'
    layer.insertAdjacentHTML(
      'beforeend',
      `<div class="overlay" id="pausebox"><div class="frame result"><h2 style="color:var(--frost)">일시 정지</h2>
      ${buildList()}
      <p>${esc(run?.regionName ?? '')} · 목숨 ${run?.life ?? 1}번째 · 처치 ${fmt(run?.kills ?? 0)}</p>
      <div style="display:grid;gap:8px"><button class="btn" id="resume">계속하기</button>
      <div style="display:flex;gap:8px"><button class="ghost" id="psound" style="flex:1">소리: ${meta.sound ? '켬' : '끔'}</button><button class="ghost" id="wipe" style="flex:1">기록 지우기</button></div>
      <span id="wipeq" style="color:var(--blood)"></span></div></div></div>`,
    )
    document.getElementById('resume')!.addEventListener('click', togglePause)
    document.getElementById('psound')!.addEventListener('click', () => {
      meta.sound = !meta.sound
      audio.setEnabled(meta.sound)
      save()
      document.getElementById('psound')!.textContent = `소리: ${meta.sound ? '켬' : '끔'}`
    })
    let armed = false
    document.getElementById('wipe')!.addEventListener('click', () => {
      if (!armed) {
        armed = true
        document.getElementById('wipeq')!.textContent = '한 번 더 누르면 모든 기록이 지워지고 처음부터 시작한다'
        return
      }
      Object.assign(meta, loadMeta(null))
      meta.firstPower = powerOf(meta)
      saveMeta(meta)
      location.reload()
    })
  } else if (screen === 'pause') {
    document.getElementById('pausebox')?.remove()
    screen = 'world'
  }
}

// ===== 한 프레임 =====
const iconImgs = new Map<string, HTMLImageElement>()
const iconImg = (id: string) => {
  let i = iconImgs.get(id)
  if (!i) {
    i = new Image()
    i.src = iconUrl(id)
    iconImgs.set(id, i)
  }
  return i
}
let last = performance.now()
function frame(now: number) {
  let dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (run && screen !== 'title') {
    if (screen === 'world') {
      if (freeze > 0) {
        freeze -= dt
        dt = 0
      } else if (slow > 0) {
        slow -= dt
        dt *= 0.3
      }
      run.move = autoplay ? botMove(run) : moveInput()
      // 처음 움직임 안내는 한동안 걸어 보면 걷어 낸다 (싸움 중 화면 가운데를 가리지 않게)
      if (!hintFrom) hintFrom = { x: run.hero.x, y: run.hero.y }
      if ((run.move && (run.move.x || run.move.y)) || Math.hypot(run.hero.x - hintFrom.x, run.hero.y - hintFrom.y) > 48) {
        movedT += dt
        if (!hintGone && (movedT > 1.2 || Math.hypot(run.hero.x - hintFrom.x, run.hero.y - hintFrom.y) > 48)) {
          hintGone = true
          hud.querySelectorAll('.banner.hint').forEach((el) => el.textContent?.includes('WASD') && el.remove())
          banners = banners.filter((b) => b.isConnected)
        }
      }
      const speed = autoplay && params.has('fast') ? 4 : 1
      let left = dt * speed
      while (left > 1e-6 && !run.picking) {
        const s = Math.min(1 / 60, left)
        run.step(s)
        left -= s
      }
      meta.played += dt * speed
      const events = run.events.splice(0)
      handle(events)
      scene.consume(events, run)
      updateHud()
      // 제단 앞으로 걸어 들어올 때만 연다 (시작하거나 다시 일어난 자리에서 바로 덮지 않게)
      const alt = run.altar()
      const altR = alt ? alt.region : -1
      if (alt && altR !== lastAlt && shrineOpen !== altR) openShrine(altR)
      else if (!alt && shrineOpen >= 0) closeShrine()
      else if (alt && shrineOpen >= 0) {
        const el = document.getElementById('afaith')
        if (el) el.textContent = fmt(meta.faith)
      }
      lastAlt = altR
      fallTick(run)
      const gl = goal()
      scene.target = gl && !run.boss && run.down <= 0 && Number.isFinite(gl.x) ? { x: gl.x, y: gl.y } : null
      saveT += dt
      if (saveT > 4) save()
      pickHold -= dt
      if (run.picking && screen === 'world' && pickHold <= 0) showPick(run.picking)
    }
    scene.draw(run, screen === 'world' ? dt : 0)
  } else if (altarView) {
    const shown = (['mjolnir', 'aegis', 'megingjord'] as RelicId[]).slice(0, Math.min(3, meta.stars + 1))
    altarView.draw(dt, meta.stars, shown, 0.5, iconImg)
  }
  requestAnimationFrame(frame)
}

new ResizeObserver(() => {
  scene.resize()
  fitRun()
}).observe(canvas)
scene.resize()
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveMeta(meta)
})
void loadAll().then(() => {
  if (autoplay || params.has('world')) startWorld()
  else showTitle()
  requestAnimationFrame(frame)
})

// 점검 스크립트가 읽는 것
;(window as unknown as Record<string, unknown>).__game = {
  meta,
  get run() {
    return run
  },
  get screen() {
    return screen
  },
  startWorld,
  STAR_MUL,
  sights,
  /** 점검용: 세계를 잠깐 멈춘다 (초) */
  set freeze(v: number) {
    freeze = v
  },
}
