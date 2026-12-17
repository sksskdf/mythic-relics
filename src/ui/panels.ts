/**
 * 빌드 순환의 화면 조각: 고르기 카드(합성·승천·단련·장비·불씨), 빌드 화면, 마을 시설 창(대장간·신들의 전당·보관함).
 * 여기서는 HTML 글만 만든다. 누르기 처리는 main.ts가 data-* 속성을 보고 한다.
 */
import { ASCENSIONS, ASC_AWAKE, AWAKE_KILLS, CLASSES, CLASS_IDS, FUSE_EMBER, FUSE_LEVEL, classOf, type AscId, type ClassId } from '../data/classes'
import { BAG_MAX, CRAFT_COST, MAX_PLUS, RARITY_COL, RARITY_NAME, SLOTS, SLOT_NAME, affixText, baseOf, itemName, itemScore, meltValue, plusCost, type Affix, type Item, type Slot } from '../data/gear'
import { MAX_RELIC_LEVEL, MAX_RELICS, REALM_NAME, RELICS, RELIC_IDS, SETS, SYNERGIES, type RelicId } from '../data/relics'
import { depthDef } from '../data/world'
import { equipped, gearOf, relicUnlocked, type Meta } from '../game/meta'
import type { PickOption, Run } from '../game/run'
import { classIconId, gearIconId, iconUrl } from '../render/icons'

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const ic = (id: string, cls = '') => `<img class="icon ${cls}" src="${iconUrl(id)}" alt="">`
export const classIcon = (id: ClassId | AscId) => classIconId(id)
export const gearIcon = (it: Item) => gearIconId(it.kind)
const pips = (n: number, max: number, cls = '') => `<span class="pips ${cls}">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`
const josa = (word: string, withFinal: string, without: string) => {
  const c = word.charCodeAt(word.length - 1)
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withFinal : without)
}
const rarityStyle = (it: Item) => `style="color:${RARITY_COL[it.rarity]}"`
/** 장비 능력 줄: 같은 능력은 하나로 더해 보인다 */
const affixes = (it: Item) => {
  const out: Affix[] = []
  for (const a of [...baseOf(it), ...it.aff]) {
    const same = out.find((b) => b.stat === a.stat && b.relic === a.relic)
    if (same) same.v = Math.round((same.v + a.v) * 10) / 10
    else out.push({ ...a })
  }
  return out.map((a) => `<li class="${a.stat === 'relic' ? 'rl' : ''}">${esc(affixText(a))}</li>`).join('')
}

/** 클래스 이름 (발현해 본 적이 없으면 감춘다) */
const knownName = (meta: Meta, c: ClassId) => (meta.found?.includes(c) ? CLASSES[c].name : '???')

/** 유물 카드 아래: 이 유물이 들어가는 합성 */
export function fuseHint(run: Run, meta: Meta, id: RelicId): string {
  const c = classOf(id)
  if (!c || run.hasClass(c.id)) return ''
  const mate = c.a === id ? c.b : c.a
  const have = run.relics[mate] ?? 0
  const known = meta.found?.includes(c.id)
  return `<div class="fhint ${known ? 'known' : ''}"><span class="pair">${ic(c.a, 's')}<b>+</b>${ic(c.b, 's')}</span><span>합성: <b class="nb">${esc(RELICS[c.a].name)}</b> + <b class="nb">${esc(RELICS[c.b].name)}</b> → <b class="cl" style="${known ? `color:${c.col}` : ''}">${esc(knownName(meta, c.id))}</b><br><small>${have ? `짝 유물 ${have}단계를 가졌다 · 둘 다 ${FUSE_LEVEL}단계면 합쳐진다` : `둘 다 ${FUSE_LEVEL}단계까지 키우면 합쳐진다`}</small></span></div>`
}

/** 유물이 아닌 고르기 카드 (합성·승천·나중에·단련·장비·불씨) */
export function pickCard(run: Run, meta: Meta, o: PickOption, i: number, delay: string): string {
  const key = `<span class="key">${i + 1}</span>`
  if (o.id === 'fuse' && o.cls) {
    const c = CLASSES[o.cls]
    const la = run.relics[c.a] ?? 0
    const lb = run.relics[c.b] ?? 0
    const ember = la < FUSE_LEVEL || lb < FUSE_LEVEL
    const first = !meta.found?.includes(c.id)
    return `<button class="frame pcard fusecard" style="${delay};--cc:${c.col}">
      <div class="recipe">${ic(c.a)}<b>+</b>${ic(c.b)}<b class="to">→</b><span class="icwrap">${ic(classIcon(c.id), 'l')}</span></div>
      <div class="head"><span class="ctag">신의 힘</span>${first ? '<span class="new">처음 발현</span>' : ''}</div>
      <span class="nm" style="color:${c.col}">${esc(c.name)}</span>
      <span class="d">${esc(c.desc(1))}</span>
      <div class="awk">두 유물이 칸을 비우고 하나로 합쳐진다. 겉모습: ${esc(c.look)}<br>쓰러뜨릴수록 각성: ${AWAKE_KILLS[0]}마리 → 2단계, ${AWAKE_KILLS[1]}마리 → 3단계</div>
      ${ember ? `<div class="emb">${ic('ember', 's')}신의 불씨 하나를 쓴다 (${FUSE_EMBER}단계로 합성)</div>` : ''}
      ${key}</button>`
  }
  if (o.id === 'ascend' && o.asc) {
    const a = ASCENSIONS[o.asc]
    const two = run.classes.filter((c) => c.awake >= ASC_AWAKE).slice(0, 2)
    return `<button class="frame pcard fusecard asc" style="${delay};--cc:${a.col}">
      <div class="recipe">${two.map((c) => ic(classIcon(c.id))).join('<b>+</b>')}<b class="to">→</b><span class="icwrap">${ic(classIcon(a.id), 'l')}</span></div>
      <div class="head"><span class="ctag gold">승천</span>${meta.asc?.includes(a.id) ? '' : '<span class="new">처음 승천</span>'}</div>
      <span class="nm" style="color:${a.col}">${esc(a.name)}</span>
      <span class="d">${esc(a.desc)}</span>
      <div class="awk">머리 위에 금빛 고리가 뜬다. 두 클래스의 힘은 그대로 남는다</div>
      ${key}</button>`
  }
  if (o.id === 'later')
    return `<button class="frame pcard later" style="${delay}"><div class="icwrap">${ic('upgrade', 'l')}</div><span class="nm">나중에</span><span class="d">유물을 더 키운 뒤에 합친다. 다음 유물을 얻으면 다시 묻는다</span>${key}</button>`
  if (o.id === 'temper' && o.relic) {
    const r = RELICS[o.relic]
    const have = run.relics[o.relic] ?? 0
    const p = Array.from({ length: MAX_RELIC_LEVEL }, (_, k) => `<i class="${k < have ? 'on' : k < o.level ? 'new' : ''}"></i>`).join('')
    return `<button class="frame pcard ${r.realm}" style="${delay}">
      <div class="icwrap">${ic(o.relic, 'l')}</div>
      <div class="head"><span class="ctag">단련</span><span class="up2">+${o.up ?? 2}단계</span></div>
      <span class="nm ${r.realm}">${esc(r.name)}</span>
      <span class="pips">${p}</span>
      <span class="d">${esc(r.desc(o.level))}</span>
      ${fuseHint(run, meta, o.relic)}
      ${key}</button>`
  }
  if (o.id === 'gear' && o.item) {
    const it = o.item
    const worn = equipped(meta)[it.slot]
    const diff = worn ? itemScore(it) - itemScore(worn) : 0
    return `<button class="frame pcard gearcard r${it.rarity}" style="${delay};--rc:${RARITY_COL[it.rarity]}">
      <div class="icwrap">${ic(gearIcon(it), 'l')}</div>
      <div class="head"><span class="ctag">${SLOT_NAME[it.slot]}</span><span class="rar" ${rarityStyle(it)}>${RARITY_NAME[it.rarity]}</span></div>
      <span class="nm" ${rarityStyle(it)}>${esc(itemName(it))}</span>
      <ul class="aff">${affixes(it)}</ul>
      <span class="cmp ${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${worn ? `찬 것보다 ${diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : '비슷함'} · 마을 보관함에 넣는다` : `${SLOT_NAME[it.slot]} 칸이 비어 바로 찬다`}</span>
      ${key}</button>`
  }
  if (o.id === 'ember')
    return `<button class="frame pcard embcard" style="${delay}">
      <div class="icwrap">${ic('ember', 'l')}</div>
      <div class="head"><span class="ctag gold">신단의 불씨</span>${run.embers ? `<span class="dim">가진 것 ${run.embers}개</span>` : ''}</div>
      <span class="nm" style="color:#ffb35a">신의 불씨</span>
      <span class="d">합성 짝인 두 유물이 ${FUSE_EMBER}단계만 되어도 합칠 수 있다. 체력을 모두 채운다</span>
      ${key}</button>`
  return `<button class="frame pcard" style="${delay}"><span class="nm">${esc(String(o.id))}</span>${key}</button>`
}

// ===== 빌드 화면 =====
const STAT_ROWS = (run: Run) => {
  const s = run.stats()
  return [
    ['주는 피해', `${Math.round(s.dmg)}`],
    ['공격 간격', `${s.interval.toFixed(2)}초`],
    ['치명타', `${Math.round(s.crit * 100)}% · ${s.critX.toFixed(1)}배`],
    ['유물 대기 시간', `${Math.round(s.cdMul * 100)}%`],
    ['받는 피해', `${Math.round(s.armor * 100)}%`],
    ['초당 회복', `${(s.regen * 100).toFixed(1)}%`],
    ['이동 속도', `${Math.round(s.speed)}`],
    ['베기 거리', `${Math.round(s.reach)}`],
  ]
}

/** 지금 가진 클래스 줄 */
function classRows(run: Run): string {
  if (!run.classes.length) return `<p class="empty">아직 깃든 신의 힘이 없다. 합성 짝인 두 유물을 ${FUSE_LEVEL}단계까지 키우면 합쳐진다.</p>`
  const asc = run.ascended ? ASCENSIONS[run.ascended] : null
  return `${asc ? `<div class="crow2 asc" style="--cc:${asc.col}">${ic(classIcon(asc.id), 'l')}<div><b style="color:${asc.col}">${esc(asc.name)}</b><span class="tag gold">승천</span><p>${esc(asc.desc)}</p></div></div>` : ''}
    ${run.classes
      .map((k) => {
        const c = CLASSES[k.id]
        const left = run.awakeLeft(k.id)
        return `<div class="crow2" style="--cc:${c.col}">${ic(classIcon(c.id), 'l')}<div><b style="color:${c.col}">${esc(c.name)}</b>${pips(k.awake, 3, 'awk')}<span class="tag">각성 ${k.awake}단계</span>
          <p>${esc(c.desc(k.awake))}</p>
          <small>${ic(c.a, 's')}${ic(c.b, 's')} ${esc(RELICS[c.a].name)} · ${esc(RELICS[c.b].name)} 합침 · ${left > 0 ? `다음 각성까지 <b>${left}마리</b>` : k.awake > AWAKE_KILLS.length ? '끝까지 각성했다' : '곧 각성한다'}</small></div></div>`
      })
      .join('')}`
}

/** 합성까지 남은 길: 짝 유물 중 하나라도 가진 클래스 */
function fuseProgress(run: Run, meta: Meta): string {
  const rows = CLASS_IDS.filter((c) => !run.hasClass(c) && (run.relics[CLASSES[c].a] || run.relics[CLASSES[c].b]))
    .map((c) => ({ c, n: (run.relics[CLASSES[c].a] ?? 0) + (run.relics[CLASSES[c].b] ?? 0) }))
    .sort((x, y) => y.n - x.n)
  const asc = !run.ascended && run.classes.length
    ? `<div class="frow"><span class="pair">${ic('class_asgard', 's')}</span><span>승천: 각성 ${ASC_AWAKE}단계 클래스 둘 (지금 ${run.classes.filter((c) => c.awake >= ASC_AWAKE).length}개)</span></div>`
    : ''
  if (!rows.length && !asc) return ''
  const half = (id: RelicId) => {
    const l = run.relics[id] ?? 0
    return `<span class="half ${l ? '' : 'miss'}">${ic(id, 's')}<i>${l}/${FUSE_LEVEL}</i></span>`
  }
  return `<div class="sec">합성까지</div>${rows
    .map(({ c }) => {
      const d = CLASSES[c]
      const known = meta.found?.includes(c)
      return `<div class="frow">${half(d.a)}<b>+</b>${half(d.b)}<b>→</b><span class="cl" style="${known ? `color:${d.col}` : ''}">${known ? ic(classIcon(c), 's') : ''}${esc(knownName(meta, c))}</span></div>`
    })
    .join('')}${asc}${run.embers ? `<div class="frow">${ic('ember', 's')}<span>신의 불씨 ${run.embers}개: ${FUSE_EMBER}단계 두 유물도 합칠 수 있다</span></div>` : ''}`
}

function gearRows(meta: Meta): string {
  const eq = equipped(meta)
  return SLOTS.map((s) => {
    const it = eq[s]
    if (!it) return `<div class="grow empty"><span class="gslot">${SLOT_NAME[s]}</span><span class="dim">비었다 · 상자와 신단에서 얻는다</span></div>`
    return `<div class="grow r${it.rarity}" style="--rc:${RARITY_COL[it.rarity]}">${ic(gearIcon(it))}<div><b ${rarityStyle(it)}>${esc(itemName(it))}</b><span class="gslot">${SLOT_NAME[s]} · ${RARITY_NAME[it.rarity]}</span><ul class="aff">${affixes(it)}</ul></div></div>`
  }).join('')
}

/** 빌드 화면의 '빌드' 쪽 */
export function buildPane(run: Run, meta: Meta): string {
  const slots = run.slotted()
  const relics = slots
    .map((id) => {
      const r = RELICS[id]
      const lv = run.relics[id] ?? 0
      const p = run.pw[id] ?? lv
      return `<div class="rrow ${r.realm}">${ic(id)}<div><b class="${r.realm}">${esc(r.name)}</b>${pips(lv, MAX_RELIC_LEVEL)}${p > lv ? `<span class="tag">장비 +${p - lv}</span>` : ''}<p>${esc(r.desc(p))}</p></div></div>`
    })
    .join('')
  const syn = SYNERGIES.filter((s) => run.syn[s.key])
  const sets = SETS.filter((s) => run.sets[s.key])
  const near = SYNERGIES.filter((s) => !run.syn[s.key] && (run.relics[s.a] || run.relics[s.b])).slice(0, 4)
  const combos = [
    ...sets.map((s) => `<div class="crow on">${ic(s.realm, 's')}<b class="${s.realm}">${esc(s.name)}</b><span>${esc(s.desc)}</span></div>`),
    ...syn.map((s) => `<div class="crow on"><span class="pair">${ic(s.a, 's')}${ic(s.b, 's')}</span><b class="syntag">${esc(s.name)}</b><span>${esc(s.desc)}</span></div>`),
    ...near.map((s) => {
      const miss = run.relics[s.a] ? s.b : s.a
      return `<div class="crow off"><span class="pair">${ic(s.a, 's')}${ic(s.b, 's')}</span><b>${esc(s.name)}</b><span>${esc(RELICS[miss].name)}만 더 모으면: ${esc(s.desc)}</span></div>`
    }),
  ].join('')
  return `<div class="bcols">
    <div class="bcol">
      <div class="sec">신의 힘</div>${classRows(run)}
      ${fuseProgress(run, meta)}
      <div class="sec">유물 <span class="dim">${slots.length} / ${MAX_RELICS}칸</span></div>${relics || '<p class="empty">아직 유물이 없다. 정예와 수호자를 쓰러뜨리면 나온다.</p>'}
    </div>
    <div class="bcol">
      ${combos ? `<div class="sec">짝 효과와 묶음</div>${combos}` : ''}
      <div class="sec">장비</div>${gearRows(meta)}
      <div class="sec">능력치</div><div class="stats2">${STAT_ROWS(run).map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    </div></div>`
}

/** 도감: 신의 힘·승천과 유물, 묶음과 짝 효과 (빌드 화면과 신들의 전당이 함께 쓴다) */
export function codexPane(meta: Meta, withRecipes = true): string {
  const found = meta.found ?? []
  const classes = CLASS_IDS.map((c) => {
    const d = CLASSES[c]
    const k = found.includes(c)
    return `<div class="frame thin ctile ${k ? '' : 'locked'}" style="--cc:${d.col}">${ic(classIcon(c))}<div><b style="${k ? `color:${d.col}` : ''}">${k ? esc(d.name) : '???'}</b>
      ${withRecipes ? `<span class="rec">${ic(d.a, 's')}${esc(RELICS[d.a].name)} + ${ic(d.b, 's')}${esc(RELICS[d.b].name)}</span>` : ''}
      <small>${k ? esc(d.desc(1)) : '두 유물을 끝 단계까지 키워 합치면 알게 된다'}</small></div></div>`
  }).join('')
  const ascs = (Object.keys(ASCENSIONS) as AscId[])
    .map((a) => {
      const d = ASCENSIONS[a]
      const k = meta.asc?.includes(a)
      return `<div class="frame thin ctile ${k ? '' : 'locked'}" style="--cc:${d.col}">${ic(classIcon(a))}<div><b style="${k ? `color:${d.col}` : ''}">${k ? esc(d.name) : '???'}</b><span class="rec">${esc(d.when)}, 각성 ${ASC_AWAKE}단계</span><small>${k ? esc(d.desc) : '두 신의 힘을 각성시키면 알게 된다'}</small></div></div>`
    })
    .join('')
  const relics = RELIC_IDS.map((id) => {
    const r = RELICS[id]
    const open = relicUnlocked(meta, id)
    return `<div class="frame thin rtile ${open ? r.realm : 'locked'}"><div class="ic">${ic(id)}${open ? '' : '<i class="lock"></i>'}</div>
      <span class="nm ${open ? r.realm : 'dim'}">${open ? esc(r.name) : '잠김'}</span>
      <span class="rd">${open ? esc(r.desc(1)) : `${esc(josa(depthDef(r.unlock).boss, '을', '를'))} 이기면 나온다`}</span></div>`
  }).join('')
  const combos = [
    ...SETS.map((s) => `<div class="crow"><img class="icon s" src="${iconUrl(s.realm)}" alt=""><b class="${s.realm}">${esc(s.name)}</b><span class="dim">${REALM_NAME[s.realm]} ${s.n}개 · ${esc(s.desc)}</span></div>`),
    ...SYNERGIES.map((s) => `<div class="crow"><span class="pair">${ic(s.a, 's')}${ic(s.b, 's')}</span><b class="syntag">${esc(s.name)}</b><span class="dim">${esc(s.desc)}</span></div>`),
  ].join('')
  return `<div class="sec">신의 힘 <span class="dim">${found.length} / ${CLASS_IDS.length}</span></div><div class="cgrid">${classes}</div>
    <div class="sec">승천 <span class="dim">${meta.asc?.length ?? 0} / 3</span></div><div class="cgrid">${ascs}</div>
    <div class="sec">유물</div><div class="grid4">${relics}</div>
    <div class="sec">묶음과 짝 효과</div><div class="combos2">${combos}</div>`
}

// ===== 마을 시설 =====
export type FacilityTab = 'forge' | 'hall' | 'chest'
export const FACILITY_NAME: Record<FacilityTab, string> = { forge: '대장간', hall: '신들의 전당', chest: '보관함' }

export const oreBadge = (meta: Meta) => `<span class="ore">${ic('ore', 's')}<b>${meta.ore ?? 0}</b><small>쇳조각</small></span>`

function itemRow(meta: Meta, it: Item, actions: string): string {
  const worn = equipped(meta)[it.slot]
  const on = worn?.uid === it.uid
  const diff = worn && !on ? itemScore(it) - itemScore(worn) : 0
  return `<div class="frame thin irow r${it.rarity} ${on ? 'worn' : ''}" style="--rc:${RARITY_COL[it.rarity]}">${ic(gearIcon(it))}
    <div class="info"><b ${rarityStyle(it)}>${esc(itemName(it))}</b><span class="gslot">${SLOT_NAME[it.slot]} · ${RARITY_NAME[it.rarity]}${on ? ' · <b class="wtag">찬 것</b>' : diff ? ` · <span class="${diff > 0 ? 'up' : 'down'}">${diff > 0 ? `▲${diff}` : `▼${-diff}`}</span>` : ''}</span><ul class="aff">${affixes(it)}</ul></div>
    <div class="acts">${actions}</div></div>`
}

const bagSorted = (meta: Meta) => {
  const eq = new Set(Object.values(meta.eq ?? {}))
  return [...(meta.bag ?? [])].sort((a, b) => (eq.has(b.uid) ? 1 : 0) - (eq.has(a.uid) ? 1 : 0) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || itemScore(b) - itemScore(a))
}

/** 대장간: 강화, 만들기, 녹이기 */
export function forgePane(meta: Meta, armed = -1): string {
  const craft = SLOTS.map(
    (s: Slot) => `<button class="frame thin craft" data-craft="${s}" ${(meta.ore ?? 0) >= CRAFT_COST ? '' : 'disabled'}>${ic(s === 'weapon' ? 'gear_sword' : s === 'armor' ? 'gear_chain' : 'gear_amulet')}<span>${SLOT_NAME[s]} 만들기</span><small>${ic('ore', 's')}${CRAFT_COST}</small></button>`,
  ).join('')
  const worn = new Set(Object.values(meta.eq ?? {}))
  const rows = bagSorted(meta)
    .map((it) => {
      const c = plusCost(it)
      const can = it.plus < MAX_PLUS && (meta.ore ?? 0) >= c
      const plus = it.plus >= MAX_PLUS ? '<span class="dim">끝까지 강화</span>' : `<button class="btn sm" data-plus="${it.uid}" ${can ? '' : 'disabled'}>강화 ${ic('ore', 's')}${c}</button>`
      const melt = worn.has(it.uid) ? '' : `<button class="ghost sm ${armed === it.uid ? 'armed' : ''}" data-melt="${it.uid}">${armed === it.uid ? '한 번 더 누르면 녹는다' : `녹이기 +${meltValue(it)}`}</button>`
      return itemRow(meta, it, plus + melt)
    })
    .join('')
  return `<p class="lead">쇳조각으로 장비를 강화하고 새로 만든다. 쓰지 않는 장비는 녹여 쇳조각으로 돌려받는다. 쇳조각은 정예·수호자·상자에서 나온다.</p>
    <div class="sec">만들기</div><div class="crafts">${craft}</div>
    <div class="sec">강화와 녹이기</div>${rows || '<p class="empty">아직 장비가 없다. 보물 숲의 상자를 열어 보자.</p>'}`
}

/** 보관함: 찬 장비와 가방, 바꿔 차기 */
export function chestPane(meta: Meta): string {
  const g = gearOf(meta)
  const sum = (['dmg', 'aspd', 'hp', 'crit', 'cd', 'armor', 'speed', 'regen', 'faith', 'reach'] as const)
    .filter((k) => g[k])
    .map((k) => `<span>${esc(affixText({ stat: k, v: Math.round(g[k] * 10) / 10 }))}</span>`)
  const rel = (Object.entries(g.relic) as [RelicId, number][]).filter(([, v]) => v).map(([id, v]) => `<span class="rl">${esc(RELICS[id].name)} +${v}단계</span>`)
  const worn = new Set(Object.values(meta.eq ?? {}))
  const bag = bagSorted(meta).filter((it) => !worn.has(it.uid))
  return `<div class="sec">찬 장비</div>${gearRows(meta)}
    ${sum.length || rel.length ? `<div class="gsum">${[...sum, ...rel].join('')}</div>` : ''}
    <div class="sec">가방 <span class="dim">${meta.bag?.length ?? 0} / ${BAG_MAX}</span></div>
    ${bag.map((it) => itemRow(meta, it, `<button class="btn sm" data-equip="${it.uid}">차기</button>`)).join('') || '<p class="empty">가방이 비었다. 새로 얻은 장비는 빈 칸이 아니면 여기로 온다.</p>'}
    <p class="lead">가방이 차면 가장 약한 장비가 저절로 녹아 쇳조각이 된다.</p>`
}

/** 신들의 전당: 합성표, 수호신 모시기, 도감 */
export function hallPane(meta: Meta, sub: 'table' | 'patron'): string {
  const tabs = `<div class="subtabs"><button class="${sub === 'table' ? 'on' : ''}" data-hsub="table">합성표와 도감</button><button class="${sub === 'patron' ? 'on' : ''}" data-hsub="patron">수호신 모시기</button></div>`
  if (sub === 'table') return `${tabs}<p class="lead">합성 짝은 처음부터 보인다. 무엇이 되는지는 처음 합쳐 볼 때 알게 된다.</p>${codexPane(meta)}`
  const found = meta.found ?? []
  const rows = found
    .map((c) => {
      const d = CLASSES[c]
      const on = meta.patron === c
      return `<div class="frame thin ctile ${on ? 'on' : ''}" style="--cc:${d.col}">${ic(classIcon(c))}<div><b style="color:${d.col}">${esc(d.name)}</b><span class="rec">${ic(d.a, 's')}${esc(RELICS[d.a].name)} + ${ic(d.b, 's')}${esc(RELICS[d.b].name)}</span></div>
        <button class="${on ? 'ghost' : 'btn'} sm" data-patron="${on ? '' : c}">${on ? '모시는 중 (그만두기)' : '모시기'}</button></div>`
    })
    .join('')
  return `${tabs}<p class="lead">수호신으로 모신 신의 두 유물을 1단계로 들고 새 목숨을 시작한다. 쓰러진 뒤 다시 일어날 때부터 적용된다.</p>
    ${rows || '<p class="empty">아직 발현해 본 신의 힘이 없다. 원정에서 두 유물을 합쳐 보자.</p>'}`
}
