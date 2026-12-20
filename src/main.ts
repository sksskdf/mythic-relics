import './ui/theme.css'

import { Audio } from './audio/audio'
import { REALM_NAME, RELIC_IDS, RELICS, SETS, SYNERGIES, MAX_RELIC_LEVEL, MAX_RELICS, type RelicId } from './data/relics'
import { STAR_MUL, UPGRADES, depthDef } from './data/world'
import { botMove, botPick, botRevive } from './dev/bot'
import { REGION_COUNT, regionName, regionOf } from './game/map'
import { LOOK_TIERS, buyUpgrade, costOf, craftItem, equip, loadMeta, lookTier, meltItem, offerings, plusItem, powerOf, relicUnlocked, saveMeta, starMul, swordTier, upgradeLevel } from './game/meta'
import { Run, type PickOption, type RunEvent } from './game/run'
import { ASCENSIONS, CLASSES, FUSE_EMBER, CARRY_LEVEL } from './data/classes'
import { RARITY_COL, RARITY_NAME, SLOT_NAME, itemName, type Item, type Slot } from './data/gear'
import { FACILITY_NAME, HERO_TIP, heroPane, chestPane, classIcon, codexPane, forgePane, fuseHint, gearIcon, hallPane, oreBadge, pickCard, type FacilityTab } from './ui/panels'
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
/** 기록을 처음 상태로: 새 기록에 없는 키(이어 갈 유물 같은 것)도 남지 않게 비운 뒤 채운다 */
function wipeMeta() {
  for (const k of Object.keys(meta)) delete (meta as unknown as Record<string, unknown>)[k]
  Object.assign(meta, loadMeta(null))
}
if (params.has('fresh')) wipeMeta()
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
type ScreenName = 'title' | 'world' | 'pick' | 'pause' | 'build'
let screen: ScreenName = 'title'
let altarView: AltarView | null = null
let shrineOpen = -1
/** 지역 띠: 들어온 지 몇 초 지나면 휴대폰에서는 이름만 남긴다 */
let whereName = ''
let whereSince = 0
let shrineTab: 'upg' | 'go' = 'upg'
/** 열린 마을 시설 창 (대장간·신들의 전당·보관함) */
let facOpen: FacilityTab | null = null
let lastFac: string | null = null
let hallSub: 'table' | 'patron' = 'table'
let buildTab: 'build' | 'codex' = 'build'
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
  if ((e.key === 'b' || e.key === 'B' || e.key === 'Tab') && (screen === 'world' || screen === 'build')) {
    e.preventDefault()
    toggleBuild()
  } else if (e.key === 'Escape' && screen === 'build') toggleBuild()
  else if (e.key === 'Escape' && screen === 'world' && facOpen) closeFacility()
  else if (e.key === 'Escape' && screen === 'world' && shrineOpen >= 0) closeShrine()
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
  if (facOpen) closeFacility()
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
    ${cont ? `<p class="dim out" style="margin-top:10px">${esc(regionName(meta.shrine))} 성소부터 · 수호자 별 ${meta.stars}개</p>` : ''}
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
  if (meta.played < 20) banner('움직이기', matchMedia('(pointer: coarse)').matches ? '화면을 끌어서 움직인다' : 'WASD나 방향키로 움직인다', matchMedia('(pointer: coarse)').matches ? '공격과 유물은 알아서 나간다' : '마우스로 끌어도 된다 · 공격과 유물은 알아서 나간다', false, [], true)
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
      <div class="slots" id="slots"></div><div class="clsrow" id="clsrow"></div><div class="combos" id="combos"></div></div></div>
    <div class="where" id="where"><b id="wname"></b><span id="wgoal"></span></div>
    <div class="faith" id="faithbox">${coin(22)}<span id="faith">0</span></div>
    <div class="boss hide" id="bossbar"><img class="face" id="bface" src="" alt=""><div class="col"><div class="name" id="bname"></div><div class="bar"><i id="bghost"></i><i id="bhp"></i><b class="half"></b></div></div></div>
    <button class="pause" id="pausebtn" aria-label="일시 정지"><i></i><i></i></button>
    <button class="buildbtn" id="buildbtn" aria-label="영웅 창 열기 (B)" title="영웅 창 (B)"><img src="${iconUrl('ui_satchel')}" alt=""></button>
    <button class="frame thin gold altarbtn hide" id="altarbtn">제단 열기</button>`
  document.getElementById('pausebtn')!.addEventListener('click', togglePause)
  document.getElementById('buildbtn')!.addEventListener('click', () => {
    audio.unlock()
    toggleBuild()
  })
  document.getElementById('altarbtn')!.addEventListener('click', () => {
    audio.unlock()
    const f = run?.facility()
    if (f && f !== 'altar') return openFacility(f)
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
  const owned = run.slotted().map((id) => [id, run!.relics[id] ?? 0] as [RelicId, number])
  const cls = document.getElementById('clsrow')
  if (cls) {
    const asc = run.ascended ? ASCENSIONS[run.ascended] : null
    cls.innerHTML = [
      ...(asc ? [`<span class="cbadge asc" style="--cc:${asc.col}" title="${esc(asc.name)}"><img src="${iconUrl(classIcon(asc.id))}" alt=""></span>`] : []),
      ...run.classes.map((k) => `<span class="cbadge" style="--cc:${CLASSES[k.id].col}" title="${esc(CLASSES[k.id].name)}"><img src="${iconUrl(classIcon(k.id))}" alt=""><i class="aw">${'◆'.repeat(k.awake)}</i></span>`),
      ...(run.embers ? [`<span class="cbadge ember" title="신의 불씨"><img src="${iconUrl('ember')}" alt=""><i>${run.embers}</i></span>`] : []),
    ].join('')
    cls.classList.toggle('hide', !cls.innerHTML)
  }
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
  setText('hpt', `${Math.min(Math.ceil(h.hp), Math.round(h.max))} / ${Math.round(h.max)}`)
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
  document.getElementById('where')?.classList.toggle('hide', !!boss || screen === 'pick' || run.down > 0 || shrineOpen >= 0 || !!facOpen)
  // 제단 앞인데 창을 닫아 두었으면 다시 여는 단추
  const fac = run.facility()
  const nearFac = fac && fac !== 'altar' ? fac : null
  const abtn = document.getElementById('altarbtn')
  if (abtn) {
    abtn.classList.toggle('hide', !(screen === 'world' && run.down <= 0 && ((nearFac && !facOpen) || (!nearFac && shrineOpen < 0 && run.altar()))))
    const label = nearFac ? `${FACILITY_NAME[nearFac]} 열기` : '제단 열기'
    if (abtn.textContent !== label) abtn.textContent = label
  }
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
  if (hint && !hintGone && title === '움직이기') return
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

const PICK_TITLE = { guardian: '수호자의 유물', elite: '정예가 지닌 유물', ruin: '유적의 보상', shrine: '비밀 신단의 보상', fuse: '신의 힘', start: '첫 유물' } as const
const PICK_SUB = { guardian: '하나를 골라 크게 키우자', elite: '하나를 골라 힘을 더하자', ruin: '유물·단련·장비 가운데 하나를 고르자', shrine: '신단은 유물 대신 다른 힘을 내린다', fuse: '끝까지 키운 두 유물을 하나로 합칠 수 있다', start: '함께 떠날 유물 하나를 2단계로 고르자' } as const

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

/** 왼쪽 가운데에 쌓이는 짧은 알림 (얻은 장비·쇳조각·불씨) */
function toast(html: string, cls = '') {
  let box = document.getElementById('toasts')
  if (!box) {
    box = document.createElement('div')
    box.id = 'toasts'
    hud.appendChild(box)
  }
  // 쇳조각은 이어서 얻으면 한 줄로 합친다
  if (cls === 'ore') box.querySelectorAll('.toast.ore').forEach((el) => el.remove())
  const el = document.createElement('div')
  el.className = `toast frame thin ${cls}`
  el.innerHTML = html
  box.appendChild(el)
  while (box.children.length > 4) box.firstElementChild?.remove()
  setTimeout(() => {
    el.classList.add('out')
    setTimeout(() => el.remove(), 400)
  }, 3200)
}

/** 스크롤 영역 아래에 더 있으면 .more: 아래 끝을 단을 지어 어둡게 해 이어짐을 보인다 (스크롤 · 크기 바뀜마다 다시 잰다) */
function markMore(el: Element | null) {
  if (!el) return
  const upd = () => el.classList.toggle('more', el.scrollTop + el.clientHeight < el.scrollHeight - 4)
  el.addEventListener('scroll', upd, { passive: true })
  new ResizeObserver(upd).observe(el)
}

/** 쓰러졌을 때: 이번 목숨을 한 장으로 돌아보고, 바칠 수 있는 강화를 알린다 */
function fallCard(e: { carry: RelicId | null; t: number; kills: number; faith: number; level: number; region: number; gift: number }) {
  hud.querySelectorAll('.fallcard').forEach((el) => el.remove())
  const can = UPGRADES.filter((u) => upgradeLevel(meta, u.id) < u.max && meta.faith >= costOf(meta, u))
  const m = Math.floor(e.t / 60)
  const sec = Math.floor(e.t % 60)
  const prev = meta.longest ?? 0
  const record = e.t > prev + 0.5 && prev > 0
  meta.longest = Math.max(prev, e.t)
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
  const shrine = meta.shrine === 0 ? '마을 제단' : `${regionName(meta.shrine)} 성소`
  const lost = run ? run.slotted() : []
  const lostCls = run ? run.classes.map((c) => c.id) : []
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
    ${lost.length || lostCls.length ? `<div class="lost"><small>이번 목숨의 빌드</small>${lostCls.map((c) => `<img class="cl" src="${iconUrl(classIcon(c))}" alt="${esc(CLASSES[c].name)}">`).join('')}${lost.map((id) => `<img src="${iconUrl(id)}" alt="${esc(RELICS[id].name)}">`).join('')}</div>` : ''}
    ${lifeGear.length || lifeOre ? `<div class="kept"><small>이번 목숨에서 챙겨 남는 것</small>${lifeGear.slice(-6).map((it) => `<img src="${iconUrl(gearIcon(it))}" alt="${esc(itemName(it))}" style="box-shadow:0 0 0 2px ${RARITY_COL[it.rarity]}">`).join('')}${lifeOre ? `<span class="ore"><img src="${iconUrl('ore')}" alt="">+${lifeOre}</span>` : ''}</div>` : ''}
    ${e.carry ? `<div class="carry"><img src="${iconUrl(e.carry)}" alt=""><span>${esc(josa(RELICS[e.carry].name, '은', '는'))} 다음 목숨에 <b>${CARRY_LEVEL}단계</b>로 이어 간다</span></div>` : ''}
    <div class="keep"><span>남는 것: 신앙 · 수호자 별 · 열린 문 · 장비 · 도감</span><span>새로 모을 것: 레벨 · 유물 · 신의 힘</span></div>
    <div class="rise">곧 ${esc(shrine)}에서 다시 일어난다</div>
    <div class="next">${can.length ? `${esc(shrine)}에서 바칠 수 있는 강화 <b>${can.length}개</b>` : nextGoal()}</div>`
  hud.appendChild(el)
  lifeGear = []
  lifeOre = 0
  fallEl = el
  fallAt = performance.now()
}
/** 마을 건물 위의 이름표: 다가가기 전에도 무엇을 하는 곳인지 보이게 */
const TAG_LINE: Record<string, string> = { altar: '신앙 바치기', forge: '장비 강화', hall: '신의 힘 도감', chest: '장비 갈아입기' }
const TAG_UP: Record<string, number> = { altar: 40, forge: 62, hall: 70, chest: 56 }
let tagEls: HTMLElement[] = []
function townTags(r: Run) {
  const show = screen === 'world' && r.down <= 0 && !facOpen && shrineOpen < 0 && !r.picking
  const fs = r.map.facilities
  if (!tagEls.length || !tagEls[0]!.isConnected) {
    tagEls = fs.map((f) => {
      const el = document.createElement('div')
      el.className = 'towntag'
      el.innerHTML = `<b>${f.id === 'altar' ? '제단' : FACILITY_NAME[f.id as FacilityTab]}</b><small>${TAG_LINE[f.id] ?? ''}</small>`
      hud.appendChild(el)
      return el
    })
  }
  fs.forEach((f, i) => {
    const el = tagEls[i]!
    const p = scene.toScreen(f.x, f.y - (TAG_UP[f.id] ?? 50))
    const on = show && regionOf(r.hero.x) === 0 && p.x > -60 && p.x < innerWidth + 60 && p.y > 40 && p.y < innerHeight
    el.style.display = on ? '' : 'none'
    if (on) el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`
  })
}
/** 이번 목숨에 얻어 남는 것 (쓰러짐 카드에 보인다) */
let lifeGear: Item[] = []
let lifeOre = 0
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
        if (e.secret) {
          if (e.state === 'wave') {
            audio.play('boss')
            banner('비밀 신단의 시련', '시련의 정예가 나타났다', '금빛 테두리의 정예와 졸개를 모두 쓰러뜨리자', false, [], true)
          } else if (e.state === 'won') {
            audio.play('relic')
            banner('시련을 넘겼다', '신단이 보상을 내렸다', '빛기둥으로 가서 줍자. 불씨·단련·장비 가운데 하나를 고른다', false, [], true)
          } else banner('시련이 멈췄다', '신단에서 너무 멀어졌다', '다시 들어서면 처음부터 시작한다', false, [], true)
        } else if (e.state === 'wave') {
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
        // 유물·짝 효과 안내가 떠 있으면 겹치지 않게 띄우지 않는다 (레벨은 왼쪽 위 숫자로 보인다)
        if (banners.some((b) => b.isConnected && !b.classList.contains('hint'))) break
        el.className = 'lvpop'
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
        if (facOpen) closeFacility()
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
        // 쓰러짐 카드가 아직 떠 있으면 같은 말을 겹쳐 띄우지 않는다
        if (!fallEl?.isConnected) banner(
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
      case 'fuse': {
        const c = CLASSES[e.cls]
        audio.play('unlock')
        audio.play('relic')
        freeze = Math.max(freeze, 0.35)
        slow = Math.max(slow, 0.8)
        navigator.vibrate?.([40, 50, 90])
        banner(
          e.first ? '새 신의 힘이 깃들었다 · 신들의 전당에 새겨졌다' : '신의 힘이 깃들었다',
          c.name,
          `${josa(RELICS[c.a].name, '과', '와')} ${josa(RELICS[c.b].name, '이', '가')} 하나로 · ${c.look}${e.patron ? ` · 수호신으로 모셔 다음 목숨부터 ${josa(RELICS[c.a].name, '과', '와')} 신의 불씨를 쥐고 시작한다 (신들의 전당에서 바꾼다)` : ''}`,
          false,
          [c.a, classIcon(c.id), c.b],
        )
        refreshSlots()
        break
      }
      case 'vow': {
        const c = CLASSES[e.cls]
        audio.play('relic')
        banner('갈림길에서 맹세했다', c.name, `${josa(RELICS[c.a].name, '과', '와')} ${josa(RELICS[c.b].name, '을', '를')} 끝까지 키우면 깃든다`, false, [c.a, classIcon(c.id), c.b])
        refreshSlots()
        break
      }
      case 'awake': {
        const c = CLASSES[e.cls]
        audio.play('levelUp')
        banner(`각성 ${e.level}단계`, c.name, c.desc(e.level), false, [classIcon(c.id)])
        refreshSlots()
        break
      }
      case 'ascend': {
        const a = ASCENSIONS[e.asc]
        audio.play('win')
        audio.play('unlock')
        freeze = Math.max(freeze, 0.5)
        slow = Math.max(slow, 1.2)
        navigator.vibrate?.([60, 60, 120])
        banner(e.first ? '처음으로 승천했다' : '승천했다', a.name, a.desc, false, [classIcon(a.id)])
        refreshSlots()
        break
      }
      case 'thunder':
      case 'pillar':
        audio.play('thunder')
        break
      case 'burst':
      case 'meteor':
        audio.play('fire')
        break
      case 'shield':
        if (e.on) audio.play('shock')
        break
      case 'gear':
        lifeGear.push(e.item)
        audio.play('buy')
        toast(`<img src="${iconUrl(gearIcon(e.item))}" alt=""><span><b style="color:${RARITY_COL[e.item.rarity]}">${esc(itemName(e.item))}</b><small>${RARITY_NAME[e.item.rarity]} ${SLOT_NAME[e.item.slot]} · ${e.equipped ? '바로 찼다' : '마을 보관함에 넣었다'}</small></span>`, `r${e.item.rarity}`)
        if (e.equipped) refreshSlots()
        save()
        break
      case 'ore':
        lifeOre += e.amt
        toast(`<img src="${iconUrl('ore')}" alt=""><span><b>쇳조각 +${e.amt}</b><small>가진 것 ${meta.ore ?? 0} · 대장간에서 쓴다</small></span>`, 'ore')
        break
      case 'chest':
        audio.play('chest')
        break
      case 'ember':
        audio.play('unlock')
        toast(`<img src="${iconUrl('ember')}" alt=""><span><b style="color:#ffb35a">신의 불씨 ${e.n}개</b><small>${FUSE_EMBER}단계 두 유물도 합칠 수 있다</small></span>`, 'ember')
        refreshSlots()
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
  if (facOpen) closeFacility()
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
      : `<div class="ways">${ways}</div><p class="dim" style="margin:4px 2px">닿아 본 성소로 바로 건너간다. 앞 지역부터 다시 걸으며 레벨과 유물을 모아 오면 수호자를 이기기 쉽다.</p>`
  const html = `<div class="altar-ui world">
    <div class="altar-top">
      <div class="frame">${coin(32)}<div><b class="gold-t" id="afaith">${fmt(meta.faith)}</b><span>신앙</span></div></div>
      <div class="frame"><div><b><span class="gold-t">별 ${meta.stars}개</span></b><span>${meta.stars > 0 ? `피해와 신앙 ×${starMul(meta).toFixed(2)}` : '수호자를 처음 이기면 받는다'}</span></div></div>
      <div class="frame"><div><b class="gold-t">${ratio.toFixed(1)}배</b><span>처음보다 강해졌다</span></div></div>
    </div>
    <div class="tabs">
      <button class="tab ${shrineTab === 'upg' ? 'on' : ''}" data-tab="upg">신앙 바치기${canBuy ? '<span class="dot">!</span>' : ''}</button>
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
  markMore(pn)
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

// ===== 영웅 창: 주인공 그림 둘레에 장비·신의 힘·유물·짝 효과 (B·Tab·HUD 유물 주머니 그림, 세계는 멈춘다) =====
/** 영웅 창·보관함의 주인공 전신 그림: 창이 열려 있는 동안 망토·기운이 움직이게 다시 그린다 */
let portraitTimer = 0
function heroPortraits() {
  clearInterval(portraitTimer)
  const t0 = performance.now()
  const draw = () => {
    const cvs = [...document.querySelectorAll<HTMLCanvasElement>('canvas.heroport')]
    if (!run || !cvs.length) return clearInterval(portraitTimer)
    for (const cv of cvs) scene.portrait(run, cv, (performance.now() - t0) / 1000)
  }
  draw()
  portraitTimer = window.setInterval(draw, 100)
}
function toggleBuild() {
  if (screen === 'world' && run) {
    screen = 'build'
    renderBuild()
    audio.play('ui')
  } else if (screen === 'build') {
    document.getElementById('buildbox')?.remove()
    screen = 'world'
    audio.play('ui')
  }
}
function renderBuild() {
  if (!run) return
  const top = document.querySelector('#buildbox .bbody')?.scrollTop ?? 0
  document.getElementById('buildbox')?.remove()
  layer.insertAdjacentHTML(
    'beforeend',
    `<div class="overlay buildbox" id="buildbox"><div class="frame bwrap">
      <div class="bhead"><b class="t-title">${buildTab === 'codex' ? '신의 힘 도감' : '영웅'}</b><span class="dim">${esc(run.regionName)} · 레벨 ${run.level} · 처치 ${fmt(run.lifeKills)}</span>
        <div class="tabs"><button class="tab ${buildTab === 'build' ? 'on' : ''}" data-btab="build">영웅</button><button class="tab ${buildTab === 'codex' ? 'on' : ''}" data-btab="codex">도감</button><button class="tab aclose" id="bclose" aria-label="영웅 창 닫기"><i></i><i></i></button></div></div>
      <div class="bbody">${buildTab === 'build' ? heroPane(run, meta) : codexPane(meta)}</div>
      ${buildTab === 'build' ? HERO_TIP : ''}
      <p class="dim bfoot">B 또는 Tab으로 열고 닫는다 · 보는 동안 세계는 멈춘다</p>
    </div></div>`,
  )
  const body = document.querySelector('#buildbox .bbody')
  if (body) body.scrollTop = top
  markMore(body)
  heroPortraits()
  document.getElementById('bclose')!.addEventListener('click', toggleBuild)
  const box = document.getElementById('buildbox')!
  // 그림을 누르거나 위에 올리면 아래 띠에 그 칸의 설명
  const showTip = (el: HTMLElement | null) => {
    const tip = document.getElementById('htip')
    if (!el || !tip) return
    box.querySelectorAll('.picked').forEach((x) => x.classList.remove('picked'))
    el.classList.add('picked')
    tip.classList.remove('idle')
    tip.innerHTML = `<b style="${el.dataset.tc ? `color:${el.dataset.tc}` : ''}">${esc(el.dataset.tn ?? '')}</b><span>${esc(el.dataset.td ?? '')}</span>`
  }
  box.addEventListener('pointerover', (ev) => {
    if ((ev as PointerEvent).pointerType === 'mouse') showTip((ev.target as HTMLElement).closest<HTMLElement>('[data-tn]'))
  })
  box.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement
    if (t.id === 'buildbox') return toggleBuild()
    const tipEl = t.closest<HTMLElement>('[data-tn]')
    if (tipEl) {
      audio.play('ui')
      return showTip(tipEl)
    }
    const b = t.closest<HTMLElement>('[data-btab]')
    if (b) {
      buildTab = b.dataset.btab as typeof buildTab
      audio.play('ui')
      renderBuild()
    }
  })
}

// ===== 마을 시설: 대장간·신들의 전당·보관함 앞에 서면 세계 위에 창이 열린다 =====
let meltArmed = -1
function openFacility(id: FacilityTab) {
  if (shrineOpen >= 0) closeShrine()
  facOpen = id
  meltArmed = -1
  hud.classList.add('altaring')
  if (autoplay) return
  renderFacility()
  audio.play('ui')
}
function closeFacility() {
  facOpen = null
  layer.querySelector('.facility')?.remove()
  if (shrineOpen < 0) {
    hud.classList.remove('altaring')
    scene.lean = { x: 0, y: 0 }
  }
}
const FAC_LINE: Record<FacilityTab, string> = {
  forge: '장비를 벼리는 곳',
  hall: '깨어난 신들을 새긴 곳',
  chest: '장비를 갈아 차는 곳',
}
const FAC_ICON: Record<FacilityTab, string> = { forge: 'gear_hammer', hall: 'class_asgard', chest: 'gear_chain' }
function renderFacility() {
  if (!run || !facOpen) return
  const id = facOpen
  const top = layer.querySelector('.facility .pane')?.scrollTop ?? 0
  const pane = id === 'forge' ? forgePane(meta, meltArmed) : id === 'chest' ? chestPane(meta) : hallPane(meta, hallSub)
  layer.querySelector('.facility')?.remove()
  layer.insertAdjacentHTML(
    'beforeend',
    `<div class="altar-ui world facility fac-${id}">
      <div class="altar-top">
        <div class="frame ftitle"><img class="icon" src="${iconUrl(FAC_ICON[id])}" alt=""><div><b class="gold-t">${FACILITY_NAME[id]}</b><span>${FAC_LINE[id]}</span></div></div>
        ${id !== 'hall' ? `<div class="frame fore">${oreBadge(meta)}</div>` : ''}
        <button class="tab aclose" id="fclose" aria-label="창 닫기"><i></i><i></i></button>
      </div>
      <div class="pane">${pane}</div>
      <p class="leave dim">창 바깥을 누르거나 멀어지면 닫힌다</p>
    </div>`,
  )
  const pn = layer.querySelector('.facility .pane')
  if (pn) pn.scrollTop = top
  markMore(pn)
  heroPortraits()
  document.getElementById('fclose')!.addEventListener('click', () => {
    audio.play('ui')
    closeFacility()
  })
  layer.querySelector('.facility')!.addEventListener('click', (ev) => onFacilityClick(ev.target as HTMLElement))
  const wide = canvas.clientWidth > 760
  scene.lean = wide ? { x: scene.vw * 0.2, y: 0 } : { x: 0, y: scene.vh * 0.22 }
}
function onFacilityClick(t: HTMLElement) {
  if (!run) return
  const b = t.closest<HTMLButtonElement>('button')
  if (!b || b.disabled) return
  audio.unlock()
  const d = b.dataset
  let changed = false
  if (d.plus) {
    if (plusItem(meta, Number(d.plus))) {
      audio.play('slam')
      changed = true
    }
  } else if (d.melt) {
    const uid = Number(d.melt)
    const it = meta.bag?.find((x) => x.uid === uid)
    if (it && it.rarity >= 2 && meltArmed !== uid) {
      meltArmed = uid
      audio.play('ui')
      return renderFacility()
    }
    const v = meltItem(meta, uid)
    if (v) {
      audio.play('gem')
      toast(`<img src="${iconUrl('ore')}" alt=""><span><b>쇳조각 +${v}</b><small>녹여서 돌려받았다</small></span>`, 'ore')
      changed = true
    }
  } else if (d.craft) {
    const it = craftItem(meta, d.craft as Slot)
    if (it) {
      audio.play('chest')
      const worn = meta.eq?.[it.slot] === it.uid
      toast(`<img src="${iconUrl(gearIcon(it))}" alt=""><span><b style="color:${RARITY_COL[it.rarity]}">${esc(itemName(it))}</b><small>${RARITY_NAME[it.rarity]} ${SLOT_NAME[it.slot]} · ${worn ? '바로 찼다' : '보관함에 넣었다'}</small></span>`, `r${it.rarity}`)
      changed = true
    }
  } else if (d.equip) {
    if (equip(meta, Number(d.equip))) {
      audio.play('buy')
      changed = true
    }
  } else if (d.hero !== undefined) {
    // 보관함·전당에서 같은 영웅 창을 연다
    buildTab = d.hero === 'codex' ? 'codex' : 'build'
    if (screen === 'world') toggleBuild()
    return
  } else if (d.hsub) {
    hallSub = d.hsub as typeof hallSub
    audio.play('ui')
  } else if (d.patron !== undefined) {
    meta.patron = (d.patron || undefined) as typeof meta.patron
    audio.play(d.patron ? 'unlock' : 'ui')
    changed = true
  }
  meltArmed = -1
  if (changed) {
    run.refreshBase()
    refreshSlots()
    save()
  }
  renderFacility()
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
  // 출발할 때 고르는 첫 유물은 효과와 될 신 하나만 (짝·갈림길은 두 번째 유물부터)
  const first = run!.pickFrom === 'start'
  layer.innerHTML = `<div class="overlay relicpick ${run!.pickFrom}"><div class="wrap">
    <div class="lvup">${run!.pickFrom === 'fuse' && list[0]?.id === 'ascend' ? '승천' : list[0]?.id === 'vow' ? '갈림길' : PICK_TITLE[run!.pickFrom]}</div><p>${pickSub(list)}</p>
    <div class="cards" style="--n:${list.length}">${list
      .map((o, i) => {
        const delay = `animation-delay:${250 + i * 140}ms`
        if (o.id === 'heal')
          return `<button class="frame pcard" style="${delay}"><div class="icwrap">${icon('heal', 'l')}</div><div class="head"><span class="nm" style="color:var(--heal)">샘물</span></div><span class="d">체력 40% 회복</span><span class="key">${i + 1}</span></button>`
        if (!(o.id in RELICS)) return pickCard(run!, meta, o, i, delay)
        const r = RELICS[o.id as RelicId]
        const pips = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < o.level - 1 ? 'on' : k === o.level - 1 ? 'new' : ''}"></i>`).join('')
        return `<button class="frame pcard ${o.synergy ? 'pink synergy' : r.realm}" style="${delay}">
          <div class="icwrap">${icon(o.id, 'l')}</div>
          <div class="head"><span class="realm ${r.realm}">${REALM_NAME[r.realm]}</span>${!run!.relics[o.id as RelicId] ? `<span class="new">새 유물</span>${o.res ? `<span class="up2 res">짝이 있어 ${o.level}단계로</span>` : ''}` : o.res ? `<span class="up2 res">짝이 있어 +${o.up}단계</span>` : (o.up ?? 1) > 1 ? `<span class="up2">+${o.up}단계</span>` : `<span class="dim">${o.level}단계</span>`}</div>
          <span class="nm ${r.realm}">${r.name}</span>
          <span class="pips">${pips}</span>
          <span class="d">${r.desc(o.level)}</span>
          ${o.synergy ? `<div class="syn"><b>짝 효과 완성: ${o.synergy.name}</b> <span>${o.synergy.desc}</span></div>` : first ? '' : mateHint(o.id as RelicId)}
          ${fuseHint(run!, meta, o.id as RelicId, first ? 1 : 9)}
          <span class="key">${i + 1}</span>
        </button>`
      })
      .join('')}</div>${run!.rerolls > 0 && run!.pickFrom !== 'fuse' ? `<button class="ghost reroll" id="reroll">다시 뽑기 (${run!.rerolls}번 남음)</button>` : ''}</div></div>`
  document.getElementById('reroll')?.addEventListener('click', () => {
    if (!run || screen !== 'pick' || !run.reroll() || !run.picking) return
    audio.play('relic')
    showPick(run.picking)
  })
  // 창이 열린 직후의 손가락(달리던 조이스틱을 뗀 것)은 고른 것으로 치지 않는다
  const openedAt = performance.now()
  layer.querySelectorAll<HTMLButtonElement>('.pcard').forEach((b, i) =>
    b.addEventListener('click', () => {
      if (!run || screen !== 'pick' || performance.now() - openedAt < 400) return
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

/** 고르기 창의 한 줄 설명: 승천이 여럿이거나 합성이 같은 유물을 두고 갈리면 그 사실을 먼저 */
function pickSub(list: PickOption[]) {
  const from = run!.pickFrom
  if (from === 'fuse') {
    const asc = list.filter((o) => o.id === 'ascend').length
    const fuses = list.filter((o) => o.id === 'fuse' && o.cls).map((o) => CLASSES[o.cls!])
    const shared = fuses.some((x, i) => fuses.some((y, j) => i !== j && (x.a === y.a || x.a === y.b || x.b === y.a || x.b === y.b)))
    if (list[0]?.id === 'vow') return `${josa(RELICS[list[0].relic!].name, '과', '와')} 짝을 이룰 신이 둘이다. 어느 신에 바칠지 고르자`
    if (asc > 1) return '짝마다 오를 곳과 끝까지 각성할 두 신이 다르다. 승천은 한 목숨에 하나뿐'
    if (asc) return '각성한 두 신의 힘이 더 높은 곳으로 오를 수 있다'
    if (shared) return '두 신의 힘이 같은 유물을 두고 갈린다. 하나를 고르면 다른 쪽은 이번 목숨에 닫힌다'
  }
  return Object.keys(run!.relics).length || from !== 'elite' ? PICK_SUB[from] : '첫 유물이다. 하나를 고르자'
}

// ===== 멈춤 =====
/** 고르기 카드 아래: 이 유물과 짝이 되는 유물 (아직 짝 효과가 안 열렸을 때) */
function mateHint(id: RelicId): string {
  const s = SYNERGIES.find((x) => (x.a === id || x.b === id) && !run?.syn[x.key])
  if (!s) return ''
  const mate = s.a === id ? s.b : s.a
  const have = run?.relics[mate] ? ' have' : ''
  return `<div class="mate${have}"><img class="icon s" src="${iconUrl(mate)}" alt=""><span>짝 효과 <b class="nb">${esc(s.name)}</b> <small>${have ? `${esc(RELICS[mate].name)} 가짐` : `${esc(josa(RELICS[mate].name, '과', '와'))} 함께`}</small></span></div>`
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
      wipeMeta()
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
          hud.querySelectorAll('.banner.hint').forEach((el) => el.textContent?.includes('움직') && el.remove())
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
      // 마을 시설: 앞으로 걸어 들어오면 열고, 멀어지면 닫는다
      const f0 = run.facility()
      const facId = f0 && f0 !== 'altar' ? f0 : null
      if (facId && facId !== lastFac && facOpen !== facId) openFacility(facId)
      else if (!facId && facOpen) closeFacility()
      lastFac = facId
      fallTick(run)
      const gl = goal()
      scene.target = gl && !run.boss && run.down <= 0 && Number.isFinite(gl.x) ? { x: gl.x, y: gl.y } : null
      saveT += dt
      if (saveT > 4) save()
      pickHold -= dt
      if (run.picking && screen === 'world' && pickHold <= 0) showPick(run.picking)
    }
    scene.draw(run, screen === 'world' ? dt : 0, screen !== 'world')
    townTags(run)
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
