import './ui/theme.css'

import { Audio } from './audio/audio'
import { MAX_RELIC_LEVEL, REALM_NAME, RELIC_IDS, RELICS, SETS, SYNERGIES, type RelicId } from './data/relics'
import { BOSS_AT, STAR_MUL, UPGRADES, depthDef, depthFaith, depthHp, depthName } from './data/world'
import { botMove, botPick } from './dev/bot'
import { buyUpgrade, costOf, loadMeta, powerOf, relicUnlocked, saveMeta, starMul, upgradeLevel } from './game/meta'
import { Run, type PickOption, type RunEvent } from './game/run'
import { AltarView } from './render/altar'
import { Scene } from './render/scene'
import { UPGRADE_ICON, iconUrl } from './render/sprites'

/** 화면 흐름: 제단 → 원정(레벨업마다 유물 고르기) → 결과 → 제단 */

const params = new URLSearchParams(location.search)
const app = document.getElementById('app')!
app.innerHTML = `<canvas id="game"></canvas><div id="hud" class="hide"></div><div id="stick" class="hide"></div><div id="layer"></div>`
const canvas = document.getElementById('game') as HTMLCanvasElement
const hud = document.getElementById('hud')!
const layer = document.getElementById('layer')!
const stickEl = document.getElementById('stick')!

const meta = loadMeta()
if (params.has('fresh')) Object.assign(meta, loadMeta(null))
if (!meta.firstPower) meta.firstPower = powerOf(meta)
const audio = new Audio()
audio.enabled = meta.sound
const scene = new Scene(canvas)
let run: Run | null = null
let lastRelics: RelicId[] = []
let screen: 'altar' | 'run' | 'pick' | 'end' | 'pause' = 'altar'
let altarView: AltarView | null = null
let freeze = 0
let slow = 0
const autoplay = params.has('autoplay')

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// ===== 입력: 키보드와 떠다니는 조이스틱 =====
const keys = new Set<string>()
addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase())
  if (screen === 'pick' && /^[1-4]$/.test(e.key)) {
    const b = layer.querySelectorAll<HTMLButtonElement>('.pick .card')[Number(e.key) - 1]
    b?.click()
  }
  if (e.key === 'Escape' && (screen === 'run' || screen === 'pause')) togglePause()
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
  // 손가락이 멀리 가면 원점이 따라온다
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
  stickEl.innerHTML = `<i style="position:absolute;left:${stick.ox - 40}px;top:${stick.oy - 40}px;width:80px;height:80px;border:3px solid rgba(238,233,247,.35);border-radius:50%"></i><i style="position:absolute;left:${stick.ox + dx - 18}px;top:${stick.oy + dy - 18}px;width:36px;height:36px;background:rgba(238,233,247,.5);border-radius:50%"></i>`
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

// ===== 제단 =====
function showAltar() {
  screen = 'altar'
  run = null
  hud.classList.add('hide')
  audio.music('altar')
  const maxD = meta.best + 1
  const sel = Math.min(meta.depth || 1, maxD)
  meta.depth = sel
  const power = powerOf(meta)
  const ratio = meta.firstPower ? power / meta.firstPower : 1
  const upg = UPGRADES.map((u) => {
    const l = upgradeLevel(meta, u.id)
    const max = l >= u.max
    const cost = costOf(meta, u)
    return `<button class="card" data-u="${u.id}" ${max || meta.faith < cost ? 'disabled' : ''}>
      <img class="pix" src="${iconUrl(UPGRADE_ICON[u.id]!)}" alt="">
      <span class="t">${u.name} <span class="tag" style="color:var(--dim)">${l}</span></span>
      <span class="d">${max ? u.desc(l) + ' (끝)' : u.desc(l + 1)}</span>
      <span class="c">${max ? '' : `신앙 ${cost.toLocaleString()}`}</span></button>`
  }).join('')
  const codex = RELIC_IDS.map((id) => {
    const r = RELICS[id]
    return relicUnlocked(meta, id)
      ? `<div class="card"><img class="pix" src="${iconUrl(id)}" alt=""><span class="t ${r.realm}">${r.name}<span class="tag">${REALM_NAME[r.realm]}</span></span><span class="d">${r.desc(1)}</span></div>`
      : `<div class="card" style="opacity:.5"><img class="pix" src="${iconUrl(id)}" alt="" style="filter:brightness(0)"><span class="t">잠긴 유물</span><span class="d">깊이 ${r.unlock}의 수호자를 처음 쓰러뜨리면 원정에 나온다</span></div>`
  }).join('')
  const combos = [
    ...SETS.map((s) => `<div class="card"><img class="pix" src="${iconUrl(s.realm === 'norse' ? 'mjolnir' : 'aegis')}" alt=""><span class="t ${s.realm}">${s.name}</span><span class="d">${REALM_NAME[s.realm]} 유물 ${s.n}개: ${s.desc}</span></div>`),
    ...SYNERGIES.map((s) => {
      const open = relicUnlocked(meta, s.a) && relicUnlocked(meta, s.b)
      return `<div class="card"><img class="pix" src="${iconUrl(s.a)}" alt=""><span class="t syntag">${s.name}</span><span class="d">${open ? `${RELICS[s.a].name} + ${RELICS[s.b].name}` : '잠긴 유물이 필요하다'}: ${s.desc}</span></div>`
    }),
  ].join('')
  layer.innerHTML = `<div class="screen"><div class="wrap">
    <div class="altar">
      <div>
        <h1>제단</h1>
        <canvas id="altar"></canvas>
        <div class="stats" style="margin-top:10px">
          <div class="stat"><b>${meta.faith.toLocaleString()}</b><span>신앙</span></div>
          <div class="stat"><b>${meta.stars}</b><span>별 (×${starMul(meta).toFixed(2)})</span></div>
          <div class="stat"><b class="power">×${ratio.toFixed(1)}</b><span>처음보다 강해진 힘</span></div>
        </div>
      </div>
      <div>
        <h3 style="margin-top:8px">원정 깊이</h3>
        <div class="depths">${Array.from({ length: maxD }, (_, i) => i + 1).map((d) => `<button data-d="${d}" class="${d === sel ? 'sel' : ''}">${d}</button>`).join('')}</div>
        <p>${esc(depthName(sel))} · 수호자 「${esc(depthDef(sel).boss)}」 · 적 체력 ×${depthHp(sel).toFixed(1)} · 신앙 ×${depthFaith(sel).toFixed(1)}${sel > meta.best ? ' · 아직 이긴 적 없음' : ''}</p>
        <div class="go"><button class="btn" id="start">원정 떠나기</button><span style="color:var(--dim)">${Math.floor(BOSS_AT / 60)}분 버티면 수호자가 나온다</span></div>
        <h3>신앙 바치기</h3>
        <div class="grid">${upg}</div>
      </div>
    </div>
    <h3>유물</h3><div class="grid">${codex}</div>
    <h3>묶음과 시너지</h3><div class="grid">${combos}</div>
    <p style="margin-top:18px">움직이기: WASD·방향키, 또는 화면을 누른 채 끌기. 공격과 유물은 저절로 나간다. 수호자의 붉은 원은 피한다.</p>
    <div class="go"><button class="ghost" id="sound">소리 ${meta.sound ? '켜짐' : '꺼짐'}</button><button class="ghost" id="wipe">처음부터 다시</button><span id="wipeq" style="color:var(--blood)"></span></div>
  </div></div>`
  altarView = new AltarView(document.getElementById('altar') as HTMLCanvasElement)
  layer.querySelectorAll<HTMLButtonElement>('[data-u]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock()
      if (buyUpgrade(meta, b.dataset.u as never)) {
        audio.play('buy')
        saveMeta(meta)
        keepScroll(showAltar)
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
    startRun(sel)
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
  const top = layer.querySelector('.screen')?.scrollTop ?? 0
  f()
  const s = layer.querySelector('.screen')
  if (s) s.scrollTop = top
}

// ===== 원정 =====
function startRun(depth: number) {
  run = new Run(meta, depth)
  scene.resize()
  run.spawnRadius = Math.hypot(scene.vw, scene.vh) / 2 + 12
  screen = 'run'
  layer.innerHTML = ''
  altarView = null
  hud.classList.remove('hide')
  audio.music('run')
  buildHud()
  if (meta.runs === 0) banner('움직이기', '누른 채 끌거나 WASD', '공격과 유물은 저절로 나간다', false, [])
}

let banners: HTMLElement[] = []
function buildHud() {
  hud.innerHTML = `<div class="bars"><div class="bar"><i id="hp"></i></div><div class="bar xp"><i id="xp"></i></div><span class="lvl" id="lvl"></span></div>
    <div class="timer" id="timer"><b id="tleft"></b><span id="tname"></span></div>
    <div class="boss hide" id="bossbar"><span id="bname"></span><div class="bar"><i id="bhp"></i></div></div>
    <div class="slots" id="slots"></div><div class="chips" id="chips"></div>
    <button class="pause" id="pausebtn" aria-label="멈춤"><i></i><i></i></button>`
  document.getElementById('pausebtn')!.addEventListener('click', togglePause)
  refreshSlots()
}

function refreshSlots() {
  if (!run) return
  const slots = document.getElementById('slots')
  const chips = document.getElementById('chips')
  if (!slots || !chips) return
  slots.innerHTML = (Object.entries(run.relics) as [RelicId, number][])
    .map(([id, l]) => `<div class="slot ${RELICS[id].realm}"><img class="pix" src="${iconUrl(id, 2)}" alt="${RELICS[id].name}"><div class="pips">${Array.from({ length: MAX_RELIC_LEVEL }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div>`)
    .join('')
  chips.innerHTML = [
    ...SYNERGIES.filter((s) => run!.syn[s.key]).map((s) => `<span class="chip syn">${s.name}</span>`),
    ...SETS.filter((s) => run!.sets[s.key]).map((s) => `<span class="chip ${s.realm}">${s.name}</span>`),
  ].join('')
}

function updateHud() {
  if (!run) return
  const h = run.hero
  setW('hp', h.hp / h.max)
  setW('xp', run.xp / run.need)
  setText('lvl', `레벨 ${run.level}`)
  const boss = run.boss
  document.getElementById('bossbar')?.classList.toggle('hide', !boss)
  document.getElementById('timer')?.classList.toggle('hide', !!boss)
  if (boss) {
    setText('bname', depthDef(run.depth).boss)
    setW('bhp', boss.hp / boss.max)
  } else {
    const left = Math.max(0, BOSS_AT - run.t)
    setText('tleft', `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`)
    setText('tname', `${depthName(run.depth)} · 처치 ${run.kills}`)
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

function banner(title: string, name: string, desc: string, synergy: boolean, icons: string[]) {
  const el = document.createElement('div')
  el.className = `banner${synergy ? ' syn' : ''}`
  el.style.top = `${22 + banners.length * 14}%`
  el.innerHTML = `${icons.length ? `<div class="icons">${icons.map((i) => `<img class="pix" src="${iconUrl(i)}" alt="">`).join('')}</div>` : ''}<small>${esc(title)}</small><b>${esc(name)}</b><small>${esc(desc)}</small>`
  hud.appendChild(el)
  banners.push(el)
  setTimeout(() => {
    el.remove()
    banners = banners.filter((b) => b !== el)
  }, 2600)
}

function handle(events: RunEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case 'swing':
        audio.play('swing')
        break
      case 'hit':
        audio.play(e.crit ? 'crit' : 'hit')
        if (e.crit) freeze = Math.max(freeze, 0.03)
        break
      case 'kill':
        if (e.kind === 'boss' || e.kind === 'elite') {
          audio.play('killBig')
          freeze = Math.max(freeze, e.kind === 'boss' ? 0.25 : 0.08)
          if (e.kind === 'boss') slow = 1.2
        } else audio.play('kill')
        break
      case 'bolt':
        audio.play('thunder')
        break
      case 'ring':
        audio.play('shock')
        break
      case 'throw':
        audio.play(e.kind === 'wave' ? 'wave' : 'throw')
        break
      case 'gem':
        audio.play('gem')
        break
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
        banner(e.title, e.name, e.desc, e.synergy, s ? [s.a, s.b] : set ? [set.realm === 'norse' ? 'mjolnir' : 'aegis'] : [])
        refreshSlots()
        freeze = Math.max(freeze, 0.15)
        break
      }
      case 'boss':
        audio.play('boss')
        audio.music('boss')
        banner('수호자 등장', depthDef(run!.depth).boss, '쓰러뜨리면 원정 성공', false, [])
        scene.shake(4)
        break
      case 'slam':
        audio.play('slam')
        break
      case 'end':
        audio.play(e.win ? 'win' : 'lose')
        break
    }
  }
}

// ===== 유물 고르기 =====
function showPick(list: PickOption[]) {
  screen = 'pick'
  if (autoplay) {
    run!.choose(botPick(list))
    screen = 'run'
    return
  }
  layer.innerHTML = `<div class="screen pick"><div class="wrap">
    <h2>레벨 ${run!.level}</h2><p>유물 하나를 고르세요</p>
    <div class="cards">${list
      .map((o, i) => {
        if (o.id === 'heal')
          return `<button class="card" style="animation-delay:${i * 60}ms"><img class="pix" src="${iconUrl('heal')}" alt=""><span class="t" style="color:var(--heal)">샘물</span><span class="d">체력 40% 회복</span></button>`
        const r = RELICS[o.id]
        const pips = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < o.level - 1 ? 'on' : k === o.level - 1 ? 'new' : ''}"></i>`).join('')
        return `<button class="card${o.synergy ? ' synergy' : ''}" style="animation-delay:${i * 60}ms">
          <img class="pix" src="${iconUrl(o.id)}" alt="">
          <span class="t ${r.realm}">${r.name}</span>
          <span class="k">${REALM_NAME[r.realm]} · ${o.level === 1 ? '새 유물' : `${o.level}단계`}</span>
          <span class="lv">${pips}</span>
          <span class="d">${r.desc(o.level)}</span>
          ${o.synergy ? `<span class="c syntag">시너지 완성: ${o.synergy.name}</span><span class="d">${o.synergy.desc}</span>` : ''}
        </button>`
      })
      .join('')}</div>
    <p class="keys">숫자 키로도 고를 수 있다</p></div></div>`
  layer.querySelectorAll<HTMLButtonElement>('.pick .card').forEach((b, i) =>
    b.addEventListener('click', () => {
      if (!run || screen !== 'pick') return
      const o = list[i]!
      run.choose(o)
      if (o.id !== 'heal') audio.play('relic')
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
  audio.music(null)
  const mm = Math.floor(r.time / 60)
  const ss = String(Math.floor(r.time % 60)).padStart(2, '0')
  layer.innerHTML = `<div class="screen pick"><div class="wrap">
    <h2>${r.win ? '원정 성공' : '쓰러졌다'}</h2>
    <p>${r.win ? `${esc(depthDef(run!.depth).boss)}을 쓰러뜨렸다.` : '제단으로 돌아가 신앙을 바치고 다시 떠나자.'}</p>
    <div class="stats" style="justify-content:center">
      <div class="stat"><b>${mm}:${ss}</b><span>버틴 시간</span></div>
      <div class="stat"><b>${r.kills.toLocaleString()}</b><span>처치</span></div>
      <div class="stat"><b style="color:var(--gold)">+${r.gain.toLocaleString()}</b><span>얻은 신앙</span></div>
      <div class="stat"><b>${r.relics}</b><span>모은 유물</span></div>
    </div>
    ${r.notes.length ? `<ul class="log" style="text-align:left;display:inline-block">${r.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <div class="go" style="justify-content:center"><button class="btn" id="back">제단으로</button></div>
  </div></div>`
  document.getElementById('back')!.addEventListener('click', () => {
    audio.play('ui')
    showAltar()
  })
}

// ===== 멈춤 =====
function togglePause() {
  if (screen === 'run') {
    screen = 'pause'
    layer.innerHTML = `<div class="screen pick"><div class="wrap"><h2>멈춤</h2>
      <div class="go" style="justify-content:center"><button class="btn" id="resume">계속</button><button class="ghost" id="quit">원정 포기하고 돌아가기</button></div>
      <p>포기하면 쓰러진 것처럼 지금까지 얻은 신앙만 가져간다.</p></div></div>`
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
let last = performance.now()
function frame(now: number) {
  let dt = Math.min(0.05, (now - last) / 1000)
  last = now
  audio.tick()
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
      // 고정 걸음으로 나눠 돌린다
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
    altarView.draw(dt, meta.stars, lastRelics.length ? lastRelics : (['mjolnir', 'aegis', 'megingjord'] as RelicId[]).slice(0, Math.min(3, meta.runs)))
    const o = canvas.getContext('2d')!
    o.fillStyle = '#0b0a12'
    o.fillRect(0, 0, canvas.width, canvas.height)
  }
  requestAnimationFrame(frame)
}

new ResizeObserver(() => scene.resize()).observe(canvas)
scene.resize()
showAltar()
if (autoplay) startRun(meta.depth)
requestAnimationFrame(frame)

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
