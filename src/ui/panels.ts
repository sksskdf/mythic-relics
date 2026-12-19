/**
 * 빌드 순환의 화면 조각: 고르기 카드(합성·승천·단련·장비·불씨), 영웅 창, 마을 시설 창(대장간·신들의 전당·보관함).
 * 여기서는 HTML 글만 만든다. 누르기 처리는 main.ts가 data-* 속성을 보고 한다.
 */
import { ASCENSIONS, ASC_AWAKE, ASC_ECHO, AWAKE_KILLS, CLASSES, CLASS_IDS, CLASS_DMG, FUSED_POWER, FUSE_EMBER, FUSE_LEVEL, classesOf, mateIn, type AscId, type ClassId } from '../data/classes'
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

/** 유물 카드 아래: 이 유물이 들어가는 합성 (갈림길이면 둘 다) */
export function fuseHint(run: Run, meta: Meta, id: RelicId, max = 9): string {
  const cs = classesOf(id).filter((c) => !run.hasClass(c.id) && !run.fused[mateIn(c, id)]).slice(0, max)
  if (!cs.length) return ''
  const fork = classesOf(id).filter((c) => !run.hasClass(c.id) && !run.fused[mateIn(c, id)]).length > 1
  return cs
    .map((c) => {
      const have = run.relics[mateIn(c, id)] ?? 0
      const known = meta.found?.includes(c.id)
      // 한 줄: 두 유물 그림 → 될 신 이름 (짝을 가졌으면 그 단계, 갈림길이면 표시)
      const note = have ? `짝 ${have}단계` : fork ? '갈림길' : `둘 다 ${FUSE_LEVEL}단계`
      return `<div class="fhint ${known ? 'known' : ''} ${have ? 'on' : ''}"><span class="pair">${ic(c.a, 's')}<b>+</b>${ic(c.b, 's')}</span><span>→ <b class="cl" style="color:${c.col}">${esc(c.name)}</b> <small>${note}</small></span></div>`
    })
    .join('')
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
      <div class="awk gain">칸 둘이 비고, 주는 피해 ×${CLASS_DMG}, 겉모습: ${esc(c.look)}</div>
      <div class="awk cost">대가: 두 유물 효과가 ${FUSED_POWER}단계로 줄어든다. 적을 ${AWAKE_KILLS[0]}마리, ${AWAKE_KILLS[1]}마리 쓰러뜨릴 때마다 한 단계씩 돌아온다</div>
      ${ember ? `<div class="emb">${ic('ember', 's')}신의 불씨 하나를 쓴다 (${FUSE_EMBER}단계로 합성)</div>` : ''}
      ${key}</button>`
  }
  if (o.id === 'ascend' && o.asc) {
    const a = ASCENSIONS[o.asc]
    const two = o.pair ?? run.classes.filter((c) => c.awake >= ASC_AWAKE).slice(0, 2).map((c) => c.id)
    // 짝에 들지 않는 클래스: 같은 승천이라도 짝마다 무엇이 남는지가 다르다
    const rest = run.classes.map((c) => c.id).filter((c) => !two.includes(c))
    const echo = two.filter((c) => ASC_ECHO[c])
    return `<button class="frame pcard fusecard asc" style="${delay};--cc:${a.col}">
      <div class="recipe">${two.map((c) => ic(classIcon(c))).join('<b>+</b>')}<b class="to">→</b><span class="icwrap">${ic(classIcon(a.id), 'l')}</span></div>
      <div class="head"><span class="ctag gold">승천</span>${meta.asc?.includes(a.id) ? '' : '<span class="new">처음 승천</span>'}</div>
      <span class="nm" style="color:${a.col}">${esc(a.name)}</span>
      <span class="d">${esc(a.desc)}</span>
      <div class="awk gain">${two.map((c) => `<b style="color:${CLASSES[c].col}">${esc(CLASSES[c].name)}</b>`).join(' + ')} 끝까지 각성${echo.length ? `, 6초마다 ${esc(echo.map((c) => CLASSES[c].name).join('·'))}의 기술도 함께 터진다` : ''}</div>
      ${rest.length ? `<div class="awk cost">${esc(josa(rest.map((c) => CLASSES[c].name).join('·'), '은', '는'))} 지금 단계로 남는다</div>` : ''}
      ${key}</button>`
  }
  if (o.id === 'vow' && o.cls && o.relic) {
    const c = CLASSES[o.cls]
    const mate = c.a === o.relic ? c.b : c.a
    const lm = run.relics[mate] ?? 0
    const cost = run.vowCost(o.relic, o.cls)
    const lose = [
      cost.drop ? `${josa(RELICS[cost.drop].name, '을', '를')} 잃고` : '',
      `${josa(cost.closes.map((x) => CLASSES[x].name).join('·'), '은', '는')} 이번 목숨에 닫힌다`,
    ].filter(Boolean).join(' ')
    return `<button class="frame pcard fusecard vow" style="${delay};--cc:${c.col}">
      <div class="recipe">${ic(o.relic)}<b>+</b>${ic(mate)}<b class="to">→</b><span class="icwrap">${ic(classIcon(c.id), 'l')}</span></div>
      <div class="head"><span class="ctag">갈림길</span>${meta.found?.includes(c.id) ? '' : '<span class="new">처음 보는 신</span>'}</div>
      <span class="nm" style="color:${c.col}">${esc(c.name)}</span>
      <span class="d">${esc(c.desc(1))}</span>
      <div class="awk gain">${esc(lm ? `${josa(RELICS[mate].name, '이', '가')} ${Math.min(MAX_RELIC_LEVEL, lm + 1)}단계로 오르고` : `${josa(RELICS[mate].name, '을', '를')} 새로 얻고`)}, 합성하면 곧바로 각성 2단계</div>
      <div class="awk cost">${esc(lose)}</div>
      ${key}</button>`
  }
  if (o.id === 'later')
    return `<button class="frame pcard later" style="${delay}"><div class="icwrap">${ic('upgrade', 'l')}</div><span class="nm">나중에</span><span class="d">지금은 그대로 둔다. 다음 유물을 얻을 때 다시 묻는다</span>${key}</button>`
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

// ===== 영웅 창 =====
function gearRows(meta: Meta): string {
  const eq = equipped(meta)
  return SLOTS.map((s) => {
    const it = eq[s]
    if (!it) return `<div class="grow empty"><span class="gslot">${SLOT_NAME[s]}</span><span class="dim">비었다 · 상자와 신단에서 얻는다</span></div>`
    return `<div class="grow r${it.rarity}" style="--rc:${RARITY_COL[it.rarity]}">${ic(gearIcon(it))}<div><b ${rarityStyle(it)}>${esc(itemName(it))}</b><span class="gslot">${SLOT_NAME[s]} · ${RARITY_NAME[it.rarity]}</span><ul class="aff">${affixes(it)}</ul></div></div>`
  }).join('')
}

/** 보관함·전당 위쪽: 주인공 그림과 영웅 창으로 가는 단추 */
function heroLink(line: string, tab: 'build' | 'codex' = 'build') {
  return `<button class="frame thin herolink" data-hero="${tab}"><canvas class="heroport" width="40" height="44"></canvas><span><b>영웅 창 열기</b><small>${esc(line)}</small></span>${ic('ui_satchel')}</button>`
}

/** 칸을 누르면 아래 설명 띠에 보일 글 */
const tipAttr = (name: string, desc: string, col = '') => `data-tn="${esc(name)}" data-td="${esc(desc)}"${col ? ` data-tc="${col}"` : ''}`

export const HERO_TIP = '<div class="htip idle" id="htip"><b>그림을 누르면 설명이 나온다</b><span>장비·신의 힘·유물·짝 효과 어느 것이든</span></div>'

/** 영웅 창: 주인공 전신 그림 둘레에 장비·신의 힘, 옆에 유물 주머니·합성 길·짝 효과 (그림 위주, 글은 누르면 아래 띠에) */
const GHOST: Record<Slot, string> = { weapon: 'sword', armor: 'leather', charm: 'ring' }

export function heroPane(run: Run, meta: Meta): string {
  const eq = equipped(meta)
  const gslot = (sl: Slot) => {
    const it = eq[sl]
    if (!it) return `<button class="hslot gear empty" ${tipAttr(`${SLOT_NAME[sl]} 칸`, '비었다. 수호자·보물 상자·신단에서 장비를 얻으면 바로 찬다. 바꿔 끼기는 마을 보관함에서.')}>${ic(gearIconId(GHOST[sl]), 'l ghost')}<small>${SLOT_NAME[sl]}</small></button>`
    const lines = [...baseOf(it), ...it.aff].map((a) => affixText(a)).join(' · ')
    return `<button class="hslot gear r${it.rarity}" style="--rc:${RARITY_COL[it.rarity]}" ${tipAttr(itemName(it), `${RARITY_NAME[it.rarity]} ${SLOT_NAME[sl]}${it.plus ? ` +${it.plus}` : ''} · ${lines}`, RARITY_COL[it.rarity])}>${ic(gearIcon(it), 'l')}${it.plus ? `<b class="plus">+${it.plus}</b>` : ''}<small>${SLOT_NAME[sl]}</small></button>`
  }
  // 신의 힘 문장: 승천 하나와 클래스 둘까지 (빈 자리는 흐린 문장 틀)
  const asc = run.ascended ? ASCENSIONS[run.ascended] : null
  const crests = [
    ...(asc ? [`<button class="crest asc" style="--cc:${asc.col}" ${tipAttr(`${asc.name} (승천)`, asc.desc, asc.col)}>${ic(classIcon(asc.id), 'l')}<small>승천</small></button>`] : []),
    ...run.classes.map((k) => {
      const c = CLASSES[k.id]
      const left = run.awakeLeft(k.id)
      const more = left > 0 ? `다음 각성까지 ${left}마리` : k.awake > AWAKE_KILLS.length ? '끝까지 각성했다' : '곧 각성한다'
      return `<button class="crest" style="--cc:${c.col}" ${tipAttr(`${c.name} · 각성 ${k.awake}단계`, `${c.desc(k.awake)} (${RELICS[c.a].name} + ${RELICS[c.b].name} 합침, ${more})`, c.col)}>${ic(classIcon(c.id), 'l')}${pips(k.awake, 3, 'awk')}</button>`
    }),
  ]
  while (crests.length < 2) crests.push(`<button class="crest empty" ${tipAttr('신의 힘 자리', `합성 짝인 두 유물을 ${FUSE_LEVEL}단계까지 키우면 합쳐져 신의 힘이 깃든다. 각성 ${ASC_AWAKE}단계 신의 힘 둘이면 승천.`)}><span class="q">?</span></button>`)
  // 유물 주머니: 칸마다 유물 그림과 단계 눈금, 합성 짝이 있으면 그 신의 문장 배지
  const slots = run.slotted()
  const bag = Array.from({ length: MAX_RELICS }, (_, i) => {
    const id = slots[i]
    if (!id) return `<button class="rslot empty" ${tipAttr('빈 유물 칸', '정예·수호자·숨은 유적에서 유물을 얻는다.')}></button>`
    const r = RELICS[id]
    const lv = run.relics[id] ?? 0
    const p = run.pw[id] ?? lv
    // 갈림길이면 짝을 가진 쪽을 배지로 보인다
    const cs = classesOf(id).filter((x) => !run.hasClass(x.id) && !run.fused[mateIn(x, id)])
    const c = cs.find((x) => (run.relics[mateIn(x, id)] ?? 0) > 0) ?? cs[0] ?? null
    const ready = !!c && (run.relics[mateIn(c, id)] ?? 0) > 0
    const badge = c ? `<span class="mate ${ready ? 'on' : ''}" style="--cc:${CLASSES[c.id].col}">${meta.found?.includes(c.id) ? ic(classIcon(c.id), 's') : '<b>?</b>'}</span>` : ''
    const fuse = cs.map((x) => ` · 합성: ${RELICS[x.a].name} + ${RELICS[x.b].name} → ${knownName(meta, x.id)}`).join('')
    return `<button class="rslot ${r.realm} ${lv >= MAX_RELIC_LEVEL ? 'max' : ''}" ${tipAttr(`${r.name} ${lv}단계${p > lv ? ` (장비 +${p - lv})` : ''}`, `${r.desc(p)}${fuse}`)}>${ic(id, 'l')}${badge}${pips(lv, MAX_RELIC_LEVEL)}</button>`
  }).join('')
  // 합성까지: 짝 유물 하나라도 가진 신의 힘
  const roads = CLASS_IDS.filter((c) => !run.hasClass(c) && !run.fused[CLASSES[c].a] && !run.fused[CLASSES[c].b] && (run.relics[CLASSES[c].a] || run.relics[CLASSES[c].b]))
    .map((c) => ({ c, n: (run.relics[CLASSES[c].a] ?? 0) + (run.relics[CLASSES[c].b] ?? 0) }))
    .sort((x, y) => y.n - x.n)
    .slice(0, 3)
    .map(({ c }) => {
      const d = CLASSES[c]
      const known = meta.found?.includes(c)
      const half = (id: RelicId) => {
        const l = run.relics[id] ?? 0
        return `<span class="half ${l ? '' : 'miss'}">${ic(id, 's')}<i>${l}/${FUSE_LEVEL}</i></span>`
      }
      return `<div class="road" ${tipAttr(d.name, known ? d.desc(1) : '두 유물을 끝 단계까지 키워 처음 합치면 이 신의 힘이 드러난다.', d.col)}>${half(d.a)}<b>+</b>${half(d.b)}<b>→</b><span class="out" style="--cc:${known ? d.col : '#5a4a6e'}">${known ? ic(classIcon(c), 's') : '<b>?</b>'}</span><em class="rname" style="color:${d.col}">${esc(d.name)}</em></div>`
    })
    .join('')
  // 짝 효과: 켜진 것은 밝게, 하나만 더 모으면 되는 것은 흐리게
  const on = SYNERGIES.filter((x) => run.syn[x.key])
  const near = SYNERGIES.filter((x) => !run.syn[x.key] && (run.relics[x.a] || run.relics[x.b])).slice(0, Math.max(0, 4 - on.length))
  const sets = SETS.filter((x) => run.sets[x.key])
  const links = [
    ...sets.map((x) => `<div class="link on" ${tipAttr(x.name, x.desc)}>${ic(x.realm, 's')}<b class="${x.realm}">${esc(x.name)}</b></div>`),
    ...on.map((x) => `<div class="link on" ${tipAttr(x.name, x.desc)}><span class="pair">${ic(x.a, 's')}${ic(x.b, 's')}</span><b class="syntag">${esc(x.name)}</b></div>`),
    ...near.map((x) => `<div class="link off" ${tipAttr(`${x.name} (꺼짐)`, `${RELICS[run.relics[x.a] ? x.b : x.a].name}만 더 모으면: ${x.desc}`)}><span class="pair">${ic(x.a, 's')}${ic(x.b, 's')}</span><b>${esc(x.name)}</b></div>`),
  ].join('')
  const st = run.stats()
  const stat = (icon: string, v: string, name: string, desc: string, short = name) => `<span class="st" ${tipAttr(`${name} ${v}`, desc)}>${ic(icon, 's')}<b>${v}</b><small>${short}</small></span>`
  return `<div class="hsheet">
    <div class="doll">
      <div class="crests">${crests.join('')}</div>
      <div class="dmid">
        <div class="gcol">${gslot('weapon')}${gslot('charm')}</div>
        <div class="stage"><canvas class="heroport big" width="40" height="44"></canvas>${run.embers ? `<span class="emb" ${tipAttr(`신의 불씨 ${run.embers}개`, `합성 짝인 두 유물이 ${FUSE_EMBER}단계만 되어도 합칠 수 있다.`)}>${ic('ember', 's')}<b>${run.embers}</b></span>` : ''}</div>
        <div class="gcol">${gslot('armor')}<div class="hpbox" ${tipAttr(`체력 ${Math.ceil(Math.min(run.hero.hp, run.hero.max))} / ${Math.round(run.hero.max)}`, st.regen > 0 ? `초당 최대 체력의 ${(st.regen * 100).toFixed(1)}%씩 돌아온다.` : '지금은 저절로 돌아오지 않는다. 니케의 날개나 장비로 회복을 얻는다.')}><i style="height:${Math.round((100 * run.hero.hp) / Math.max(1, run.hero.max))}%"></i><b>${Math.round(run.hero.max)}</b><small>체력</small></div></div>
      </div>
      <div class="stline">${stat('magicweapon', `${Math.round(st.dmg)}`, '주는 피해', '한 번 벨 때 주는 피해. 유물의 피해도 이 값을 따라 커진다.', '피해')}${stat('counter', `${st.interval.toFixed(2)}초`, '공격 간격', `${st.interval.toFixed(2)}초마다 한 번 벤다. 짧을수록 빠르다.`, '간격')}${stat('explosion', `${Math.round(st.crit * 100)}%`, '치명타', `${Math.round(st.crit * 100)}% 확률로 ${st.critX.toFixed(1)}배 피해를 준다.`, '치명')}${stat('upgrade', `${Math.round(st.cdMul * 100)}%`, '유물 대기 시간', `유물이 원래 대기 시간의 ${Math.round(st.cdMul * 100)}%마다 터진다. 낮을수록 자주 터진다.`, '대기')}${stat('helmet', `${Math.round(st.armor * 100)}%`, '받는 피해', `맞을 때 원래 피해의 ${Math.round(st.armor * 100)}%만 받는다. 낮을수록 단단하다.`, '받는 피해')}</div>
    </div>
    <div class="pouch">
      <div class="sec">${ic('ui_satchel', 's')}유물 주머니 <span class="dim">${slots.length} / ${MAX_RELICS}</span></div>
      <div class="rgrid">${bag}</div>
      ${roads ? `<div class="sec">합성까지</div><div class="roads">${roads}</div>` : ''}
      ${links ? `<div class="sec">짝 효과</div><div class="links">${links}</div>` : ''}
    </div>
  </div>`
}

/** 도감: 신의 힘·승천과 유물, 묶음과 짝 효과 (영웅 창과 신들의 전당이 함께 쓴다) */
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
  return `${heroLink('장비를 바꾸면 영웅 창의 모습도 바로 바뀐다')}<div class="sec">찬 장비</div>${gearRows(meta)}
    ${sum.length || rel.length ? `<div class="gsum">${[...sum, ...rel].join('')}</div>` : ''}
    <div class="sec">가방 <span class="dim">${meta.bag?.length ?? 0} / ${BAG_MAX}</span></div>
    ${bag.map((it) => itemRow(meta, it, `<button class="btn sm" data-equip="${it.uid}">차기</button>`)).join('') || '<p class="empty">가방이 비었다. 새로 얻은 장비는 빈 칸이 아니면 여기로 온다.</p>'}
    <p class="lead">가방이 차면 가장 약한 장비가 저절로 녹아 쇳조각이 된다.</p>`
}

/** 신들의 전당: 합성표, 수호신 모시기, 도감 */
export function hallPane(meta: Meta, sub: 'table' | 'patron'): string {
  const tabs = `<div class="subtabs"><button class="${sub === 'table' ? 'on' : ''}" data-hsub="table">합성표와 도감</button><button class="${sub === 'patron' ? 'on' : ''}" data-hsub="patron">수호신 모시기</button></div>`
  if (sub === 'table') return `${tabs}${heroLink('지금 깃든 신의 힘과 합성 길은 영웅 창에서 본다', 'build')}<p class="lead">합성 짝은 처음부터 보인다. 무엇이 되는지는 처음 합쳐 볼 때 알게 된다.</p>${codexPane(meta)}`
  const found = meta.found ?? []
  const rows = found
    .map((c) => {
      const d = CLASSES[c]
      const on = meta.patron === c
      return `<div class="frame thin ctile ${on ? 'on' : ''}" style="--cc:${d.col}">${ic(classIcon(c))}<div><b style="color:${d.col}">${esc(d.name)}</b><span class="rec">${ic(d.a, 's')}${esc(RELICS[d.a].name)} + ${ic(d.b, 's')}${esc(RELICS[d.b].name)}</span></div>
        <button class="${on ? 'ghost' : 'btn'} sm" data-patron="${on ? '' : c}">${on ? '모시는 중 (그만두기)' : '모시기'}</button></div>`
    })
    .join('')
  return `${tabs}<p class="lead">수호신으로 모신 신의 첫 유물 하나와 신의 불씨(4단계 짝으로 합성)를 쥐고 새 목숨을 시작한다. 쓰러진 뒤 다시 일어날 때부터 적용된다.</p>
    ${rows || '<p class="empty">아직 발현해 본 신의 힘이 없다. 원정에서 두 유물을 합쳐 보자.</p>'}`
}
