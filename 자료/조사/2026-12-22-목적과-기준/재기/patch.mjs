// src/game/run.ts 의 복사본에 기록만 더한다 (규칙 · 난수 소비는 그대로). 바꿀 자리를 하나라도 못 찾으면 멈춘다.
// 새 자리: 피해마다 꼬리표(tag), 받은 피해의 출처, 적이 처음 맞은 때. 기록은 run.rec 로 나간다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
let s = readFileSync(join(here, '../../src/game/run.ts'), 'utf8').replace(/\r\n/g, '\n')
let done = 0
/** from 이 꼭 n 번 나와야 한다 */
const sub = (from, to, n = 1) => {
  const c = s.split(from).length - 1
  if (c !== n) throw new Error(`바꿀 자리 ${c}곳 (바란 것 ${n}): ${from.slice(0, 90)}`)
  s = s.split(from).join(to)
  done += n
}
sub("from '../data/", "from '../../../src/data/", 4)
sub("from './map'", "from '../../../src/game/map'")
sub("from './meta'", "from '../../../src/game/meta'")
sub('export class Run {', `/** 꼬리표: 문자열 하나, 또는 [꼬리표, 몫] 여럿 */
export type Tag = string | [string, number][]
export interface Rec {
  deal?(run: Run, f: Foe, eff: number, raw: number, tag: Tag): void
  take?(run: Run, amt: number, src: string): void
}
export class Run {
  rec: Rec | null = null`)
sub('  defer?: number\n}', '  defer?: number\n  fh?: number\n  bleedTag?: string\n}')
sub('  hit: Set<number>\n}', '  hit: Set<number>\n  tag?: string\n}')
sub('  total: number\n  dmg: number\n}', '  total: number\n  dmg: number\n  tag?: string\n}')
sub('  kind?: BulletKind\n}', '  kind?: BulletKind\n  tag?: string\n}')
sub('pools: { x: number; y: number; r: number; t: number; total: number; tick: number }[]', 'pools: { x: number; y: number; r: number; t: number; total: number; tick: number; cls?: boolean }[]')

// 베기: 질풍의 힘으로 한 번 더 나가는 것은 짝 효과
sub('const swing = () => {', "const swing = (tag: string = 'slash') => {")
sub("this.applyBleed(o, S.dmg)\n          this.hurtFoe(o, S.dmg, '#ffffff', true)", "this.applyBleed(o, S.dmg, 'relic:fenrir')\n          this.hurtFoe(o, S.dmg, '#ffffff', true, 'slash', tag)")
sub('this.later.push({ t: 0.12, f: swing })', "this.later.push({ t: 0.12, f: () => swing('syn:galeMight') })")
// 번개
sub('this.chain(h, 2, S.dmg * 1.2)', "this.chain(h, 2, S.dmg * 1.2, () => 'syn:windHoof')")
sub('(this.syn.stormHoof ? 3 : 0), S.dmg * 1.4)', "(this.syn.stormHoof ? 3 : 0), S.dmg * 1.4, (i) => (i >= 2 + r.mjolnir! ? 'syn:stormHoof' : 'relic:mjolnir'))")
sub('this.chain(h, 3, S.dmg * 1.4)', "this.chain(h, 3, S.dmg * 1.4, () => 'syn:stormShield')")
sub('this.chain(f, 2, S.dmg * 1.4)', "this.chain(f, 2, S.dmg * 1.4, () => 'class:thor')")
sub('jumps: number, dmg: number) {', 'jumps: number, dmg: number, tag: (i: number) => Tag) {')
sub("this.hurtFoe(f, dmg, '#8fd3ff', false, 'bolt')", "this.hurtFoe(f, dmg, '#8fd3ff', false, 'bolt', tag(i))")
sub("'#f4cc52', false, 'ring')", "'#f4cc52', false, 'ring', 'relic:aegis')")
// 쏘는 것: 만들 때 꼬리표를 붙인다
sub("99, 1.1, false))\n        this.events.push({ type: 'throw', kind: 'spear' })\n      }\n    }", "99, 1.1, false, da ? 'syn:victorySpear' : 'relic:gungnir'))\n        this.events.push({ type: 'throw', kind: 'spear' })\n      }\n    }")
sub('sun ? 4 : 1, 1.0, false))', "sun ? 4 : 1, 1.0, false, i < r.apollo ? 'relic:apollo' : i < r.apollo + (this.syn.goldenAge ? 2 : 0) ? 'syn:goldenAge' : 'class:twins'))")
sub('S.dmg * 1.5, 99, 1.4, !!this.syn.bloodTide))', "S.dmg * 1.5, 99, 1.4, !!this.syn.bloodTide, i < 2 + r.trident ? 'relic:trident' : 'syn:goldTide'))")
sub('99, 1.3, !!this.syn.bloodTide))', "99, 1.3, !!this.syn.bloodTide, 'class:poseidon'))")
sub("240, 5, S.dmg * (2 + w('valkyrie')), 99, 1.1, false))", "240, 5, S.dmg * (2 + w('valkyrie')), 99, 1.1, false, 'class:valkyrie'))")
sub('S.dmg * 1.6, 3, 1.2, false))', "S.dmg * 1.6, 3, 1.2, false, 'syn:trickSoul'))")
sub('this.stats().dmg * 1.6, 1, 1.1, false))', "this.stats().dmg * 1.6, 1, 1.1, false, i ? 'class:hades' : 'relic:hades'))")
sub('pierce: number, life: number, bleed: boolean): Shot {', 'pierce: number, life: number, bleed: boolean, tag: string): Shot {')
sub('pierce, life, bleed, hit: new Set() }', 'pierce, life, bleed, tag, hit: new Set() }')
// 태양창: 첫 적은 피해의 1/3, 꿰뚫고 맞힌 적은 모두 짝 효과
sub("if (s.bleed) this.applyBleed(f, S.dmg)", "if (s.bleed) this.applyBleed(f, S.dmg, 'syn:bloodTide')")
sub("s.kind === 'wave' && !!this.syn.goldTide, s.kind)", "s.kind === 'wave' && !!this.syn.goldTide, s.kind, s.kind === 'arrow' && s.dmg > S.dmg * 1.3 ? (s.hit.size > 1 ? 'syn:sunSpear' : [[s.tag!, 2 / 3], ['syn:sunSpear', 1 / 3]]) : s.tag!)")
// 신의 기술
sub("S.dmg * (3 + w('thor')), '#ffe066', false, 'storm')", "S.dmg * (3 + w('thor')), '#ffe066', false, 'storm', 'class:thor')")
sub("S.dmg * 2, '#c9b8ff', true, 'peck')", "S.dmg * 2, '#c9b8ff', true, 'peck', 'class:odin')")
sub("Math.hypot(o.x - f.x, o.y - f.y) < 22 + o.r) this.hurtFoe(o, S.dmg * 2.2, '#e8f0ff', false, 'moon')", "Math.hypot(o.x - f.x, o.y - f.y) < 22 + o.r) this.hurtFoe(o, S.dmg * 2.2, '#e8f0ff', false, 'moon', 'class:twins')")
sub("S.dmg * (2 + w('hephaestus')), '#ff8a3a', false, 'fire')", "S.dmg * (2 + w('hephaestus')), '#ff8a3a', false, 'fire', 'class:hephaestus')")
sub("'#fff07a', false, 'storm')", "'#fff07a', false, 'storm', 'class:zeus')")
sub("'#9ae8ff', true, 'trick')", "'#9ae8ff', true, 'trick', 'class:hermes')")
sub("'#ffd04a', false, 'fire')", "'#ffd04a', false, 'fire', 'class:freyja')")
// 승천
sub("S.dmg * 3, '#ffe066', false, 'storm')", "S.dmg * 3, '#ffe066', false, 'storm', 'asc:asgard')")
sub("'#fff6d0', false, 'moon')", "'#fff6d0', false, 'moon', 'asc:olympus')")
sub("'#ff7a4a', false, 'fire')", "'#ff7a4a', false, 'fire', 'asc:twilight')")
// 까마귀: 전령의 날개는 두 배 빨리 쪼므로 절반을 짝 효과로
sub("S.dmg * 0.9, '#c9b8ff', false, 'peck')", "S.dmg * 0.9, '#c9b8ff', false, 'peck', this.syn.ravenStorm ? [['relic:huginn', 0.5], ['syn:ravenStorm', 0.5]] : 'relic:huginn')")
// 쇳물: 신의 불꽃 구슬이 남긴 것은 신, 대장간의 불로 넓어진 자리 · 늘어난 시간은 짝 효과
sub("S.dmg * 1.5, '#ff8a3a', false, 'fire')", "S.dmg * 1.5, '#ff8a3a', false, 'fire', Math.hypot(f.x - h.x, f.y - h.y) < 26 + f.r ? 'relic:hephaestus' : 'syn:forgeFire')")
sub("this.hurtFoe(f, tick, '#ff8a3a', false, 'fire')", "this.hurtFoe(f, tick, '#ff8a3a', false, 'fire', p.cls ? 'class:hephaestus' : p.total > 2.5 && (p.t < 1.5 || Math.hypot(f.x - p.x, (f.y - p.y) * 1.4) >= 26 + f.r) ? 'syn:forgeFire' : 'relic:hephaestus')")
sub('t: 1.5, total: 1.5, tick: 0.5 })', 't: 1.5, total: 1.5, tick: 0.5, cls: true })')
// 로키의 허수아비와 금빛 고리
sub("'#7be36a', false, 'trick')", "'#7be36a', false, 'trick', lk ? [['relic:loki', 1 / (1 + 0.25 * lk)], ['class:loki', 1 - 1 / (1 + 0.25 * lk)]] : 'relic:loki')")
sub('if (lk) this.goldRing(d.x, d.y)', "if (lk) this.goldRing(d.x, d.y, 'class:loki')")
sub('private goldRing(x: number, y: number) {', 'private goldRing(x: number, y: number, tag: string) {')
sub("this.hurtFoe(o, dmg, '#ffd84a', false, 'gold')", "this.hurtFoe(o, dmg, '#ffd84a', false, 'gold', tag)")
sub('this.goldRing(f.x, f.y)', "this.goldRing(f.x, f.y, this.syn.goldStone && f.stone > 0 ? 'syn:goldStone' : 'relic:draupnir')")
// 불꽃 구슬: 신이 늘린 구슬, 짝 효과가 늘린 구슬을 자리 차례로 나눈다
sub('for (const [ox, oy] of orbs)\n', "const lv = r.brisingamen ? 1 + r.brisingamen : 0\n    const extra = (this.hasClass('twins') ? 2 : 0) + (this.hasClass('freyja') ? 2 : 0)\n    for (const [oi, [ox, oy]] of orbs.entries())\n")
sub("'#ffa040', false, 'orb')", "'#ffa040', false, 'orb', oi < lv ? 'relic:brisingamen' : oi < lv + extra ? (this.hasClass('freyja') && (oi >= lv + 2 || !this.hasClass('twins')) ? 'class:freyja' : 'class:twins') : this.syn.sunMoon && oi < lv + extra + 2 ? 'syn:sunMoon' : 'syn:endlessFire')")
sub("'#c8d0b8', false, 'gaze')", "'#c8d0b8', false, 'gaze', 'relic:medusa')")
sub('for (const [x, y] of spots) {', 'const nm = spots.length - (this.syn.sunMoon ? orbs.length : 0)\n      for (const [si, [x, y]] of spots.entries()) {')
sub("Math.hypot(f.x - x, f.y - y) < 22 + f.r) this.hurtFoe(f, S.dmg * 2.2, '#e8f0ff', false, 'moon')", "Math.hypot(f.x - x, f.y - y) < 22 + f.r) this.hurtFoe(f, S.dmg * 2.2, '#e8f0ff', false, 'moon', si >= nm ? 'syn:sunMoon' : si >= 1 + r.artemis ? 'syn:stillNight' : 'relic:artemis')")
sub("this.hurtFoe(o, dmg, '#8fd3ff', false, 'storm')", "this.hurtFoe(o, dmg, '#8fd3ff', false, 'storm', 'set:norse4')")
// 피 흘림: hit 알림 없이 체력만 깎이므로 여기서 적는다
sub('private applyBleed(f: Foe, dmg: number) {', 'private applyBleed(f: Foe, dmg: number, tag: string) {\n    f.bleedTag = tag')
sub('this.applyBleed(o, this.stats().dmg)', "this.applyBleed(o, this.stats().dmg, 'class:hades')")
sub('f.hp -= f.bleed * dt\n', "this.rec?.deal?.(this, f, Math.min(f.hp, f.bleed * dt), f.bleed * dt, f.bleedTag ?? 'relic:fenrir')\n        f.hp -= f.bleed * dt\n")
sub("canCrit: boolean, src: HitSrc = 'slash') {", "canCrit: boolean, src: HitSrc, tag: Tag) {")
sub('    f.hp -= dealt\n', "    f.fh ??= this.t\n    this.rec?.deal?.(this, f, Math.min(f.hp, dealt), dealt, stone === 2 ? [...(typeof tag === 'string' ? ([[tag, 1]] as [string, number][]) : tag).map(([k, v]) => [k, v / 2] as [string, number]), ['class:poseidon', 0.5]] : tag)\n    f.hp -= dealt\n")
// 받은 피해 세 갈래: 닿음, 예고(수호자), 탄
sub('        h.hp -= took\n        this.touch.amt += took', '        h.hp -= took\n        this.rec?.take?.(this, took, `닿음:${f.kind}`)\n        this.touch.amt += took')
sub('          h.hp -= took\n          this.heroHit(took, tg.x, tg.y, true)', '          h.hp -= took\n          this.rec?.take?.(this, took, `예고:${tg.tag ?? "?"}`)\n          this.heroHit(took, tg.x, tg.y, true)')
sub('          h.hp -= took\n          this.heroHit(took, b.x', '          h.hp -= took\n          this.rec?.take?.(this, took, b.kind ? "탄:수호자" : "탄:shooter")\n          this.heroHit(took, b.x')
sub('      const deep = ((f.region - 1) % 10) + 1\n      // 예고', '      for (let i = n0; i < this.teles.length; i++) this.teles[i]!.tag = `${f.region}번 수호자 기술 ${move + 1}`\n      const deep = ((f.region - 1) % 10) + 1\n      // 예고')
sub('total: 0.9, dmg: f.dmg * 3 })', 'total: 0.9, dmg: f.dmg * 3, tag: `${f.region}번 수호자 내리찍기` })')
// 꼬리표 없는 피해 자리가 남았는지 (정의 한 곳은 뺀다)
const left = s.split('\n').filter((l) => /this\.hurtFoe\(/.test(l) && !/(tag|'(relic|class|asc|syn|set):[a-zA-Z0-9]+'\)?|tag\(i\))\)/.test(l) && !/relic:|class:|s\.tag/.test(l))
if (left.length) throw new Error('꼬리표 없는 피해:\n' + left.join('\n'))
mkdirSync(join(here, 'out'), { recursive: true })
writeFileSync(join(here, 'out/run-inst.ts'), s)
console.log(`기록을 더한 복사본: ${done}곳`)
