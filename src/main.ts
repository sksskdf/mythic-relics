import './ui/theme.css'

import { Audio } from './audio/audio'
import { MAX_RELIC_LEVEL, MAX_RELICS, REALM_NAME, RELIC_IDS, RELICS, SETS, SYNERGIES, type RelicId } from './data/relics'
import { BOSS_AT, STAR_MUL, UPGRADES, depthDef, depthFaith, depthHp, depthName } from './data/world'
import { botMove, botPick } from './dev/bot'
import { buyUpgrade, costOf, loadMeta, powerOf, relicUnlocked, saveMeta, starMul, upgradeLevel } from './game/meta'
import { Run, type PickOption, type RunEvent } from './game/run'
import { AltarView } from './render/altar'
import { IMG_URL, loadAll } from './render/assets'
import { UPGRADE_ICON, iconUrl } from './render/icons'
import { Scene } from './render/scene'
import { LOOKS } from './render/looks'

/** 화면 흐름: 제목 → 제단 → 원정(레벨업마다 유물 고르기) → 결과 → 제단 */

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
if (!meta.firstPower) meta.firstPower = powerOf(meta)
const audio = new Audio()
audio.enabled = meta.sound
const scene = new Scene(canvas)
let run: Run | null = null
let lastRelics: RelicId[] = []
type ScreenName = 'title' | 'altar' | 'run' | 'pick' | 'end' | 'pause'
let screen: ScreenName = 'title'
let altarView: AltarView | null = null
let altarTab: 'go' | 'upg' | 'codex' = 'go'
let freeze = 0
let slow = 0
let gemStep = 0
let gemLast = 0
const autoplay = params.has('autoplay')

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const icon = (id: string, cls = '') => `<img class="icon ${cls}" src="${iconUrl(id)}" alt="">`
const face = (name: string) => IMG_URL[name] ?? ''
const coin = () => `<img src="${IMG_URL['icon/money']}" alt="" style="width:18px;height:18px">`

/** 검은 막을 내렸다 올리며 화면을 바꾼다 */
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
  if (e.key === 'Escape' && (screen === 'run' || screen === 'pause')) togglePause()
  if ((e.key === 'Enter' || e.key === ' ') && screen === 'title') document.getElementById('begin')?.click()
})
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
addEventListener('blur', () => keys.clear())
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'run') togglePause()
})

const stick = { on: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 }
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock()
  if (screen !== 'run') return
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
  stickEl.innerHTML = `<i style="position:absolute;left:${stick.ox - 40}px;top:${stick.oy - 40}px;width:80px;height:80px;border:3px solid rgba(241,236,250,.35);border-radius:50%"></i><i style="position:absolute;left:${stick.ox + dx - 18}px;top:${stick.oy + dy - 18}px;width:36px;height:36px;background:rgba(241,236,250,.5);border-radius:50%"></i>`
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
  layer.innerHTML = `<div class="title"><div>
    <div class="logo">MYTHIC RELICS<small>신화의 유물</small></div>
    <p class="tag out">북유럽과 그리스의 유물을 모아<br class="mb"> 끝없이 강해져라</p>
    <button class="btn" id="begin">시작하기</button>
    <div class="row"><button class="ghost" id="tsound">소리 ${meta.sound ? '켜짐' : '꺼짐'}</button></div>
  </div></div>`
  document.getElementById('begin')!.addEventListener('click', () => {
    audio.unlock()
    audio.play('ui')
    fade(showAltar)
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

// ===== 제단 =====
function showAltar() {
  screen = 'altar'
  run = null
  hud.classList.add('hide')
  if (!altarView) altarView = new AltarView(canvas)
  audio.music('altar')
  const maxD = meta.best + 1
  const sel = Math.min(meta.depth || 1, maxD)
  meta.depth = sel
  const ratio = meta.firstPower ? powerOf(meta) / meta.firstPower : 1
  const canBuy = UPGRADES.some((u) => upgradeLevel(meta, u.id) < u.max && meta.faith >= costOf(meta, u))

  const depthCards = Array.from({ length: maxD }, (_, i) => i + 1)
    .reverse()
    .map((d) => {
      const def = depthDef(d)
      const boss = LOOKS[depthDef(d).look].boss.face
      const won = d <= meta.best
      return `<button class="frame depth ${d === sel ? 'gold sel' : ''}" data-d="${d}">
        <img class="face" src="${face(boss)}" alt="">
        <span class="n">깊이 ${d} <span class="${won ? 'won' : 'chip2 hot'}" style="font-size:16px;vertical-align:3px">${won ? '★ 이김' : '첫 도전'}</span></span>
        <span class="gold-t" style="text-align:right">신앙 ×${depthFaith(d).toFixed(1)}</span>
        <span>${esc(depthName(d))}<br><span class="dim nw">수호자 ${esc(def.boss)}</span></span>
        <span class="dim" style="text-align:right">적 체력 ×${depthHp(d).toFixed(1)}</span>
      </button>`
    })
    .join('')

  const upgCards = UPGRADES.map((u) => {
    const l = upgradeLevel(meta, u.id)
    const max = l >= u.max
    const cost = costOf(meta, u)
    const can = !max && meta.faith >= cost
    return `<button class="frame thin ucard ${can ? 'can gold' : ''} ${max ? 'maxed' : ''}" data-u="${u.id}" ${can ? '' : 'disabled'}>
      ${icon(UPGRADE_ICON[u.id]!)}
      <span class="t-title">${u.name} <span class="dim">${l}/${u.max}</span></span>
      <span class="dim">${max ? `${u.desc(l)} (끝)` : u.desc(l + 1)}</span>
      <span class="cost">${max ? '' : `${coin()} ${cost.toLocaleString()}`}</span>
    </button>`
  }).join('')

  const codex = RELIC_IDS.map((id) => {
    const r = RELICS[id]
    const open = relicUnlocked(meta, id)
    return `<div class="frame thin rtile ${open ? r.realm : 'locked'}" title="${open ? esc(r.desc(1)) : ''}"><div class="ic">${icon(id)}${open ? '' : '<i class="lock"></i>'}</div>
      <span class="nm ${open ? r.realm : 'dim'}">${open ? r.name : '잠김'}</span>
      <span class="dim">${open ? REALM_NAME[r.realm] : `깊이 ${r.unlock} 수호자`}</span></div>`
  }).join('')
  const combos = [
    ...SETS.map((s) => `<div class="crow"><img class="icon s" src="${iconUrl(s.realm)}" alt=""><b class="${s.realm}">${s.name}</b><span class="dim">${REALM_NAME[s.realm]} ${s.n}개 · ${s.desc}</span></div>`),
    ...SYNERGIES.map((s) => `<div class="crow"><span class="pair"><img class="icon s" src="${iconUrl(s.a)}" alt=""><img class="icon s" src="${iconUrl(s.b)}" alt=""></span><b class="syntag">${s.name}</b><span class="dim">${s.desc}</span></div>`),
  ].join('')

  const pane =
    altarTab === 'go'
      ? `${depthCards}<p class="dim" style="margin:4px 2px">움직이기는 WASD·방향키, 또는 화면을 누른 채 끌기. 공격과 유물은 저절로 나간다. ${Math.floor(BOSS_AT / 60)}분을 버티면 수호자가 나온다.</p>`
      : altarTab === 'upg'
        ? `<div class="grid2">${upgCards}</div><p class="dim" style="margin:4px 2px">바친 신앙은 모든 원정에 영구히 남는다. 수호자를 처음 이기면 별을 얻어 피해와 신앙이 ×${STAR_MUL}씩 곱해진다.</p>`
        : `<div class="grid4">${codex}</div><div class="sec">묶음과 시너지</div><div class="combos2">${combos}</div>`

  layer.innerHTML = `<div class="altar-ui">
    <div class="altar-top">
      <div class="frame">${coin().replace('18px;height:18px', '32px;height:32px')}<div><b class="gold-t">${meta.faith.toLocaleString()}</b><span>신앙</span></div></div>
      <div class="frame"><span class="t-title gold-t">★${meta.stars}</span><div><b>×${starMul(meta).toFixed(2)}</b><span>별 배율</span></div></div>
      <div class="frame"><div><b class="gold-t">×${ratio.toFixed(1)}</b><span>처음보다 강함</span></div></div>
    </div>
    <div class="tabs">
      <button class="tab ${altarTab === 'go' ? 'on' : ''}" data-tab="go">원정</button>
      <button class="tab ${altarTab === 'upg' ? 'on' : ''}" data-tab="upg">신앙 바치기${canBuy ? '<span class="dot"></span>' : ''}</button>
      <button class="tab ${altarTab === 'codex' ? 'on' : ''}" data-tab="codex">유물 도감</button>
    </div>
    <div class="pane">${pane}</div>
    <div class="altar-go">
      <button class="btn" id="start">깊이 ${sel} 원정 떠나기</button>
      <button class="ghost" id="sound" aria-label="소리">${meta.sound ? '소리 켬' : '소리 끔'}</button>
    </div>
    <div style="text-align:right"><button class="ghost" id="wipe" style="min-height:32px;padding:2px 10px;font-size:16px">기록 지우기</button> <span id="wipeq" style="color:var(--blood)"></span></div>
  </div>`

  layer.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      audio.play('ui')
      altarTab = b.dataset.tab as typeof altarTab
      showAltar()
    }),
  )
  layer.querySelectorAll<HTMLButtonElement>('[data-u]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      if (buyUpgrade(meta, b.dataset.u as never)) {
        audio.play('buy')
        saveMeta(meta)
        keepScroll(showAltar)
        // 산 칸과 신앙 숫자가 튀고, 제단 빛줄기가 밝아진다
        altarView?.pulse()
        layer.querySelector(`[data-u="${b.dataset.u}"]`)?.classList.add('bought')
        layer.querySelector('.altar-top .gold-t')?.classList.add('bought')
      }
    }),
  )
  layer.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      audio.play('ui')
      meta.depth = Number(b.dataset.d)
      saveMeta(meta)
      keepScroll(showAltar)
    }),
  )
  document.getElementById('start')!.addEventListener('click', () => {
    audio.unlock()
    audio.play('relic')
    fade(() => startRun(sel))
  })
  document.getElementById('sound')!.addEventListener('click', () => {
    audio.unlock()
    meta.sound = !meta.sound
    audio.setEnabled(meta.sound)
    saveMeta(meta)
    keepScroll(showAltar)
  })
  let armed = false
  document.getElementById('wipe')!.addEventListener('click', () => {
    if (!armed) {
      armed = true
      document.getElementById('wipeq')!.textContent = '한 번 더 누르면 모든 기록이 지워집니다'
      return
    }
    Object.assign(meta, loadMeta(null))
    meta.firstPower = powerOf(meta)
    lastRelics = []
    saveMeta(meta)
    showAltar()
  })
}

function keepScroll(f: () => void) {
  const top = layer.querySelector('.pane')?.scrollTop ?? 0
  f()
  const s = layer.querySelector('.pane')
  if (s) s.scrollTop = top
}

// ===== 원정 =====
function startRun(depth: number) {
  run = new Run(meta, depth)
  scene.resize()
  run.spawnRadius = Math.hypot(scene.vw, scene.vh) / 2 + 14
  run.bossSpot = scene.vw >= scene.vh ? { r: Math.min(120, scene.vw / 2 - 40), side: true } : { r: Math.min(120, scene.vh / 2 - 50), side: false }
  screen = 'run'
  layer.innerHTML = ''
  altarView = null
  bannerQueue = []
  hud.classList.remove('hide')
  audio.music('run')
  buildHud()
  if (meta.runs === 0) banner('움직이기', '누른 채 끌거나 WASD', '공격과 유물은 저절로 나간다', false, [], true)
}

let banners: HTMLElement[] = []
function buildHud() {
  hud.innerHTML = `<div class="xpbar"><i id="xp"></i></div>
    <div class="who"><img class="face" src="${face('face/knight')}" alt=""><span class="lv" id="lvl"></span>
      <div><div class="hp"><i class="lag" id="hplag"></i><i id="hp" style="position:relative"></i><span id="hpt"></span></div>
      <div class="slots" id="slots"></div><div class="combos" id="combos"></div></div></div>
    <div class="timer" id="timer"><b id="tleft"></b><span id="tname"></span></div>
    <div class="kills"><i></i><span id="kills">0</span></div>
    <div class="boss hide" id="bossbar"><img class="face" src="${face(LOOKS[depthDef(run!.depth).look].boss.face)}" alt=""><div class="col"><div class="name" id="bname"></div><div class="bar"><i id="bhp"></i></div></div></div>
    <button class="pause" id="pausebtn" aria-label="멈춤"><i></i><i></i></button>`
  document.getElementById('pausebtn')!.addEventListener('click', togglePause)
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
  combos.innerHTML = [
    ...SYNERGIES.filter((s) => run!.syn[s.key]).map((s) => `<span class="combo" title="${s.name}"><img src="${iconUrl(s.a)}" alt=""><img src="${iconUrl(s.b)}" alt=""></span>`),
    ...SETS.filter((s) => run!.sets[s.key]).map((s) => `<span class="combo set" title="${s.name}"><img src="${iconUrl(s.realm)}" alt="">${s.n}</span>`),
  ].join('')
}

function updateHud() {
  if (!run) return
  const h = run.hero
  setW('hp', h.hp / h.max)
  setW('hplag', h.hp / h.max)
  setText('hpt', `${Math.ceil(h.hp)} / ${Math.round(h.max)}`)
  setW('xp', run.xp / run.need)
  setText('lvl', String(run.level))
  setText('kills', run.kills.toLocaleString())
  const boss = run.boss
  document.getElementById('bossbar')?.classList.toggle('hide', !boss)
  document.getElementById('timer')?.classList.toggle('hide', !!boss || run.bossDown || run.over || screen === 'pick')
  if (boss) {
    setText('bname', depthDef(run.depth).boss)
    setW('bhp', boss.hp / boss.max)
  } else {
    const left = Math.max(0, BOSS_AT - run.t)
    setText('tleft', `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`)
    setText('tname', left <= 10 ? '수호자가 온다' : depthName(run.depth))
    document.getElementById('timer')?.classList.toggle('soon', left <= 10)
  }
}
const setW = (id: string, v: number) => {
  const el = document.getElementById(id)
  if (el) el.style.width = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`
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
  const el = document.createElement('div')
  el.className = `banner frame ${synergy ? 'syn pink' : 'gold'} ${hint ? 'hint' : ''}`
  el.innerHTML = `${icons.length ? `<div class="icons">${icons.map((i) => `<img src="${iconUrl(i)}" alt="">`).join('')}</div>` : ''}<small>${esc(title)}</small><b>${esc(name)}</b><small>${esc(desc)}</small>`
  hud.appendChild(el)
  banners.push(el)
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

/** 수호자 등장: 화면 위쪽 띠에 이름과 얼굴을 한 번에 보인다 */
function bossIntro() {
  if (!run) return
  const el = document.createElement('div')
  el.className = 'bossin'
  el.innerHTML = `<div class="band"></div><div class="card"><img src="${face(LOOKS[depthDef(run.depth).look].boss.face)}" alt=""><div><small>수호자 등장</small><b>${esc(depthDef(run.depth).boss)}</b></div></div><div class="band"></div>`
  hud.appendChild(el)
  setTimeout(() => el.remove(), 2800)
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
        if (e.crit) freeze = Math.max(freeze, 0.025)
        break
      case 'kill':
        if (e.kind === 'boss' || e.kind === 'elite') {
          audio.play('killBig')
          freeze = Math.max(freeze, e.kind === 'boss' ? 0.3 : 0.08)
          if (e.kind === 'boss') slow = 1.4
        } else audio.play('kill')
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
      case 'gem': {
        // 연달아 주우면 반음씩 올라간다 (최대 8단)
        const now = performance.now()
        gemStep = now - gemLast < 500 ? Math.min(8, gemStep + 1) : 0
        gemLast = now
        audio.play('gem', Math.pow(2, gemStep / 12))
        break
      }
      case 'chest':
        audio.play('chest')
        break
      case 'hurt':
        audio.play('hurt')
        break
      case 'levelUp':
        audio.play('levelUp')
        break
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
        bossIntro()
        break
      case 'slam':
        audio.play('slam')
        break
      case 'victory':
        hud.querySelectorAll('.bossin').forEach((el) => el.remove())
        audio.play('chest')
        break
      case 'end':
        audio.play(e.win ? 'win' : 'lose')
        // 쓰러질 때는 잠깐 느리게 보여 준 뒤 결과로
        if (!e.win) slow = Math.max(slow, 0.9)
        break
    }
  }
}

// ===== 유물 고르기 =====
function showPick(list: PickOption[]) {
  screen = 'pick'
  document.getElementById('timer')?.classList.add('hide')
  if (autoplay) {
    run!.choose(botPick(list))
    screen = 'run'
    return
  }
  layer.innerHTML = `<div class="overlay"><div class="wrap">
    <div class="lvup">레벨 ${run!.level}!</div><p>유물 하나를 고르세요</p>
    <div class="cards" style="--n:${list.length}">${list
      .map((o, i) => {
        const delay = `animation-delay:${i * 70}ms`
        if (o.id === 'heal')
          return `<button class="frame pcard" style="${delay}"><div class="icwrap">${icon('heal', 'l')}</div><div class="head"><span class="nm" style="color:var(--heal)">샘물</span></div><span class="d">체력 40% 회복</span><span class="key">${i + 1}</span></button>`
        const r = RELICS[o.id]
        const pips = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < o.level - 1 ? 'on' : k === o.level - 1 ? 'new' : ''}"></i>`).join('')
        return `<button class="frame pcard ${o.synergy ? 'pink synergy' : r.realm}" style="${delay}">
          <div class="icwrap">${icon(o.id, 'l')}</div>
          <div class="head"><span class="realm ${r.realm}">${REALM_NAME[r.realm]}</span>${o.level === 1 ? '<span class="new">새 유물</span>' : `<span class="dim">${o.level}단계</span>`}</div>
          <span class="nm ${r.realm}">${r.name}</span>
          <span class="pips">${pips}</span>
          <span class="d">${r.desc(o.level)}</span>
          ${o.synergy ? `<div class="syn"><b>시너지 완성: ${o.synergy.name}</b>${o.synergy.desc}</div>` : ''}
          <span class="key">${i + 1}</span>
        </button>`
      })
      .join('')}</div></div></div>`
  layer.querySelectorAll<HTMLButtonElement>('.pcard').forEach((b, i) =>
    b.addEventListener('click', () => {
      if (!run || screen !== 'pick') return
      const o = list[i]!
      run.choose(o)
      audio.play('relic')
      layer.innerHTML = ''
      screen = 'run'
      stick.on = false
      drawStick()
    }),
  )
}

// ===== 결과 =====
function showEnd() {
  const r = run!.result!
  lastRelics = Object.keys(run!.relics) as RelicId[]
  saveMeta(meta)
  screen = 'end'
  hud.classList.add('hide')
  scene.clearFx()
  audio.music(null)
  const mm = Math.floor(r.time / 60)
  const ss = String(Math.floor(r.time % 60)).padStart(2, '0')
  const rows: [string, string, string][] = [
    ['버틴 시간', `${mm}:${ss}`, ''],
    ['처치', r.kills.toLocaleString(), ''],
    ['모은 유물', String(r.relics), ''],
    ['얻은 신앙', `+${r.gain.toLocaleString()}`, 'faith'],
  ]
  layer.innerHTML = `<div class="overlay"><div class="frame ${r.win ? 'gold' : ''} result ${r.win ? 'win' : 'lose'}">
    <h2>${r.win ? '원정 성공!' : '쓰러졌다'}</h2>
    <p>${r.win ? `${esc(josa(depthDef(run!.depth).boss, '을', '를'))} 쓰러뜨렸다` : '신앙을 바쳐 더 강해진 뒤 다시 떠나자'}</p>
    <div class="rows">${rows.map(([k, v, c], i) => `<div class="${c}" style="animation-delay:${200 + i * 260}ms"><span>${k}</span><b data-count="${c === 'faith' ? r.gain : ''}">${v}</b></div>`).join('')}</div>
    ${r.notes.length ? `<ul class="notes">${r.notes.map((n, i) => `<li style="animation-delay:${1300 + i * 300}ms">${esc(n)}</li>`).join('')}</ul>` : ''}
    <button class="btn" id="back">제단으로</button>
  </div></div>`
  // 신앙 숫자를 세어 올린다
  const el = layer.querySelector<HTMLElement>('[data-count]:not([data-count=""])')
  if (el) {
    const target = r.gain
    const t0 = performance.now() + 980
    const tick = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - t0) / 700))
      el.textContent = `+${Math.round(target * p).toLocaleString()}`
      if (p > 0 && p < 1 && Math.random() < 0.3) audio.play('gem')
      if (p < 1 && screen === 'end') requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  document.getElementById('back')!.addEventListener('click', () => {
    audio.play('ui')
    fade(showAltar)
  })
}

// ===== 멈춤 =====
/** 멈춤 화면에 보일 지금의 빌드: 유물과 단계, 켜진 시너지·묶음 */
function buildList() {
  if (!run) return ''
  const owned = Object.entries(run.relics) as [RelicId, number][]
  const rows = owned.map(([id, l]) => `<div class="b ${RELICS[id].realm}"><img src="${iconUrl(id)}" alt=""><span>${esc(RELICS[id].name)}</span><i>${l}단계</i></div>`).join('')
  const on = [...SYNERGIES.filter((x) => run!.syn[x.key]).map((x) => x.name), ...SETS.filter((x) => run!.sets[x.key]).map((x) => x.name)]
  return `<div class="build">${rows || '<p>아직 유물이 없다</p>'}</div>${on.length ? `<div class="onlist">${on.map((n) => `<span>${esc(n)}</span>`).join('')}</div>` : ''}`
}

function togglePause() {
  if (screen === 'run') {
    screen = 'pause'
    layer.innerHTML = `<div class="overlay"><div class="frame result"><h2 style="color:var(--frost)">멈춤</h2>
      ${buildList()}
      <p>포기하면 쓰러진 것처럼 지금까지 얻은 신앙만 가져간다</p>
      <div style="display:grid;gap:8px"><button class="btn" id="resume">계속하기</button><button class="ghost" id="quit">원정 포기하고 돌아가기</button></div></div></div>`
    document.getElementById('resume')!.addEventListener('click', togglePause)
    document.getElementById('quit')!.addEventListener('click', () => {
      run?.giveUp()
      layer.innerHTML = ''
      screen = 'run'
    })
  } else if (screen === 'pause') {
    layer.innerHTML = ''
    screen = 'run'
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
  if (run && (screen === 'run' || screen === 'pick' || screen === 'pause' || screen === 'end')) {
    if (screen === 'run') {
      if (freeze > 0) {
        freeze -= dt
        dt = 0
      } else if (slow > 0) {
        slow -= dt
        dt *= 0.3
      }
      run.move = autoplay ? botMove(run) : moveInput()
      const speed = autoplay && params.has('fast') ? 4 : 1
      let left = dt * speed
      while (left > 1e-6 && !run.over && !run.picking) {
        const s = Math.min(1 / 60, left)
        run.step(s)
        left -= s
      }
      const events = run.events.splice(0)
      handle(events)
      scene.consume(events, run)
      updateHud()
      if (run.picking && screen === 'run') showPick(run.picking)
      else if (run.over && screen === 'run' && freeze <= 0 && slow <= 0) showEnd()
    }
    scene.draw(run, screen === 'run' ? dt : 0)
  } else if (altarView) {
    const wide = canvas.clientWidth > 760
    const shown = lastRelics.length ? lastRelics : (['mjolnir', 'aegis', 'megingjord'] as RelicId[]).slice(0, Math.min(3, meta.runs))
    altarView.draw(dt, meta.stars, shown, screen === 'altar' && wide ? 0.3 : 0.5, iconImg)
  }
  requestAnimationFrame(frame)
}

new ResizeObserver(() => scene.resize()).observe(canvas)
scene.resize()
void loadAll().then(() => {
  if (autoplay) {
    showAltar()
    startRun(meta.depth)
  } else if (params.has('altar')) showAltar()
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
  startRun,
  showAltar,
  STAR_MUL,
}
