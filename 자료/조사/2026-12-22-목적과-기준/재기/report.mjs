// out/*.json 을 모아 result.json 과 report.md 를 쓴다
import { readFileSync, writeFileSync } from 'node:fs'
const at = (f) => new URL(f, import.meta.url)
const load = (k) => JSON.parse(readFileSync(at(`./out/${k}.json`)))
const main = load('play'), base = load('base'), check = load('check'), { teles, world } = load('world'), gods = [load('god3'), load('god6')]
const BOTS = ['보통', '아무거나', '안 합침']
const GOD = { thor: '토르', odin: '오딘', loki: '로키', athena: '아테나', poseidon: '포세이돈', twins: '쌍둥이 신', hades: '하데스', hephaestus: '헤파이스토스', zeus: '제우스', hermes: '헤르메스', freyja: '프레이야', valkyrie: '발키리' }
const RELIC = { mjolnir: '묠니르', megingjord: '메긴교르드', aegis: '아이기스', hermes: '헤르메스의 신발', gungnir: '궁니르', apollo: '아폴론의 활', fenrir: '펜리르의 송곳니', trident: '포세이돈의 삼지창', brisingamen: '브리싱가멘', medusa: '메두사의 머리', draupnir: '드라우프니르', artemis: '아르테미스의 달빛', huginn: '후긴과 무닌', hephaestus: '헤파이스토스의 모루', loki: '로키의 가면', hades: '하데스의 투구' }
const EXTRA = { stormShield: '폭풍의 방패', sunSpear: '태양창', bloodTide: '피의 조수', galeMight: '질풍의 힘', sunMoon: '해와 달', goldStone: '황금 석상', stormHoof: '멈춘 시간의 번개', goldenAge: '황금 화살', stillNight: '달리는 달빛', victorySpear: '승리의 창', windHoof: '바람의 발굽', goldTide: '황금 물결', endlessFire: '꺼지지 않는 불', huntVictory: '사냥의 승리', ravenStorm: '전령의 날개', forgeFire: '대장간의 불', trickSoul: '속임수의 넋', norse4: '라그나로크(묶음)', asgard: '아스가르드의 왕', olympus: '올림포스의 주인', twilight: '신들의 황혼' }
const R = (x, n = 1) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10 ** n) / 10 ** n)
const med = (a) => { a = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null }
const st = (a, n = 1) => { const b = a.filter((x) => x !== null && x !== undefined); return { '씨앗마다': a.map((x) => R(x, n)), '잰 수': b.length, 중앙값: R(med(b), n), 최소: b.length ? R(Math.min(...b), n) : null, 최대: b.length ? R(Math.max(...b), n) : null } }
const cell = (s, u = '') => (s['잰 수'] ? `${s.중앙값}${u} (${s.최소}~${s.최대})` : '없음')
const celln = (s, u = '') => cell(s, u) + (s['잰 수'] < s['씨앗마다'].length && s['잰 수'] ? ` · ${s['잰 수']}/${s['씨앗마다'].length}판` : '')
const sum = (a) => a.reduce((x, y) => x + y, 0)
const count = (a) => { const o = {}; for (const x of a) o[x] = (o[x] ?? 0) + 1; return Object.fromEntries(Object.entries(o).sort((x, y) => y[1] - x[1])) }
const table = (head, rows) => `| ${head.join(' | ')} |\n|${head.map(() => ' --- ').join('|')}|\n${rows.map((r) => `| ${r.map((c) => c ?? '없음').join(' | ')} |`).join('\n')}\n`
const REG = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const horizon = (p) => p.endT ?? p.minutes * 60

const FIRST = ['첫 유물(출발)', '피해를 줌', '처치', '레벨 오름', '정예의 유물', '수호자와 싸움 시작', '수호자를 이김', '장비', '합성', '쓰러짐', '승천']
function gaps(p, level) {
  const H = horizon(p)
  const ts = p.fresh.filter((f) => f.t <= H && (level || f.k !== '레벨')).map((f) => f.t).sort((a, b) => a - b)
  const merged = []
  for (const t of ts) if (!merged.length || t - merged.at(-1) > 1) merged.push(t)
  const out = [[], [], []]
  const put = (from, to) => out[Math.min(2, Math.floor((to - 1e-6) / 600))].push(to - from)
  let prev = 0
  for (const t of merged) { if (t > 0.5) put(prev, t); prev = t }
  const last = H - prev
  return { mids: out.map((g) => (g.length ? med(g) : null)), longs: out.map((g, i) => { const tail = Math.min(2, Math.floor((H - 1e-6) / 600)) === i ? last : 0; return g.length || tail ? Math.max(0, ...g, tail) : null }), n: merged.length }
}
const group = (k) => (k === 'slash' ? '베기' : k.startsWith('relic:') ? '유물' : k.startsWith('class:') ? '신의 기술' : k.startsWith('asc:') ? '승천' : '짝과 묶음')
const nameOf = (k) => { const [a, b] = k.split(':'); return a === 'slash' ? '베기' : a === 'relic' ? RELIC[b] : a === 'class' ? GOD[b] + '의 기술' : a === 'asc' ? '승천 ' + EXTRA[b] : '짝·묶음 ' + EXTRA[b] }
const G = ['베기', '유물', '신의 기술', '승천', '짝과 묶음']
const share = (o) => { const t = sum(Object.values(o)); const g = {}; for (const [k, v] of Object.entries(o)) g[group(k)] = (g[group(k)] ?? 0) + v; return t ? Object.fromEntries(G.map((k) => [k, ((g[k] ?? 0) / t) * 100])) : null }

function items(ps) {
  const o = {}
  o['1 처음 일어난 때(초)'] = Object.fromEntries(FIRST.map((k) => [k, st(ps.map((p) => p.first[k] ?? null))]))
  o['2 새것의 간격(초)'] = Object.fromEntries([['레벨 오름 빼고', false], ['레벨 오름 넣고', true]].map(([n, lv]) => {
    const g = ps.map((p) => gaps(p, lv))
    return [n, { ...Object.fromEntries(['0~10분', '10~20분', '20~30분'].map((b, i) => [b, { 중앙값: st(g.map((x) => x.mids[i])), '가장 긴 간격': st(g.map((x) => x.longs[i])) }])), '새것의 수': st(g.map((x) => x.n), 0) }]
  }))
  o['2 세계 끝에 닿아 더 새것이 없는 때(초)'] = st(ps.map((p) => p.endT))
  const dead = (p) => p.lives.filter((l) => l.dead)
  const kind = (w) => (w.from === 'start' ? '첫 유물' : w.from === 'elite' ? '정예의 유물' : w.from === 'guardian' ? '수호자의 유물' : w.from === 'fuse' ? (w.got.startsWith('vow') ? '갈림길 맹세' : w.got.startsWith('fuse') ? '합성' : w.got.startsWith('ascend') ? '승천' : '합성·맹세 창에서 나중에') : '유적·신단')
  o['3 고르기 창'] = {
    '처음 10분': st(ps.map((p) => p.windows.filter((w) => w.t < 600).length), 0),
    '10분에 (세계 끝에 닿기 전까지)': st(ps.map((p) => (p.windows.filter((w) => w.t <= horizon(p)).length / horizon(p)) * 600)),
    '종류마다 10분에': Object.fromEntries(['첫 유물', '정예의 유물', '수호자의 유물', '합성', '승천', '갈림길 맹세', '합성·맹세 창에서 나중에'].map((k) => [k, st(ps.map((p) => (p.windows.filter((w) => w.t <= horizon(p) && kind(w) === k).length / horizon(p)) * 600), 2)])),
  }
  o['3 목숨'] = {
    '30분에 쓰러진 횟수': st(ps.map((p) => p.downs.length), 0),
    '10분에 쓰러진 횟수(세계 끝에 닿기 전까지)': st(ps.map((p) => (p.downs.filter((d) => d.t <= horizon(p)).length / horizon(p)) * 600)),
    '끊긴 마지막 목숨까지 넣은 길이(초, 끊긴 것은 그때까지)': st(ps.map((p) => med(p.lives.map((l) => Math.min(l.t1, horizon(p)) - l.t0)))),
    '목숨 하나의 길이(초), 씨앗마다 중앙값': st(ps.map((p) => med(dead(p).map((l) => l.t1 - l.t0)))),
    '끝난 목숨 모두': st(ps.flatMap((p) => dead(p).map((l) => l.t1 - l.t0))),
    '첫 목숨의 길이(초)': st(ps.map((p) => p.lives[0].t1 - p.lives[0].t0)),
  }
  o['3 화면에 적이 없는 시간'] = {
    '몫(%)': st(ps.map((p) => ((p.empty.t - p.empty.town) / p.empty.playOut) * 100)),
    '가장 긴 구간(초)': st(ps.map((p) => p.empty.longestOut)),
    '구간 길이의 중앙값(초)': st(ps.map((p) => med(p.empty.runs)), 2),
    '세계 끝에 서 있던 시간(초, 위에서 뺌)': st(ps.map((p) => p.endStand)),
  }
  const lives = ps.flatMap((p) => p.lives.map((l) => ({ ...l, seed: p.seed })))
  const godLives = Object.fromEntries(Object.keys(GOD).map((g) => [GOD[g], lives.filter((l) => l.gods.includes(g)).length]))
  const total = sum(Object.values(godLives))
  const top = Object.entries(godLives).sort((a, b) => b[1] - a[1])[0]
  const by = (ls) => ({ '목숨 수': ls.length, '0개(%)': R((ls.filter((l) => !l.gods.length).length / ls.length) * 100), '1개(%)': R((ls.filter((l) => l.gods.length === 1).length / ls.length) * 100), '2개 이상(%)': R((ls.filter((l) => l.gods.length >= 2).length / ls.length) * 100) })
  o['4 신'] = {
    '목숨마다': ps.map((p) => ({ 씨앗: p.seed, 목숨: p.lives.map((l) => ({ 번호: l.life, '끝났나': l.dead, 신: l.gods.map((g) => GOD[g]), 승천: l.asc, '가장 멀리': l.far })) })),
    '신마다 나온 목숨 수': godLives,
    '씨앗마다': Object.fromEntries(Object.keys(GOD).map((g) => [GOD[g], ps.map((p) => p.lives.filter((l) => l.gods.includes(g)).length)])),
    '가장 자주 나온 신': total ? { 신: top[0], '완성한 신 가운데 몫(%)': R((top[1] / total) * 100), '목숨 가운데 몫(%)': R((top[1] / lives.length) * 100) } : null,
    '완성한 신 모두': total, '모든 목숨': by(lives), '끝난 목숨만': by(lives.filter((l) => l.dead)),
    '2개 이상 완성한 목숨의 몫(%), 씨앗마다': st(ps.map((p) => (p.lives.filter((l) => l.gods.length >= 2).length / p.lives.length) * 100)),
    '승천한 목숨 수': lives.filter((l) => l.asc).length,
  }
  const parts = (key) => Object.fromEntries(['전', '후'].map((w) => {
    const sh = ps.map((p) => share(p[key][w]))
    return [w === '전' ? '첫 합성 전' : '첫 합성 뒤', Object.fromEntries(G.map((g) => [g, st(sh.map((s) => s?.[g] ?? null))]))]
  }))
  const each = (key) => Object.fromEntries(['전', '후'].map((w) => {
    const keys = [...new Set(ps.flatMap((p) => Object.keys(p[key][w])))]
    return [w === '전' ? '첫 합성 전' : '첫 합성 뒤', Object.fromEntries(keys.map((k) => [nameOf(k), st(ps.map((p) => { const t = sum(Object.values(p[key][w])); return t ? ((p[key][w][k] ?? 0) / t) * 100 : null }))]).sort((a, b) => sum(b[1]['씨앗마다']) - sum(a[1]['씨앗마다'])))]
  }))
  o['5 피해의 몫(%)'] = {
    '피해 그대로': parts('dmg'), '적의 최대 체력으로 나눈 것': parts('norm'), '피해 그대로, 출처마다': each('dmg'), '적의 최대 체력으로 나눈 것, 출처마다': each('norm'),
    '그 목숨에 신이 있나로 나눔': Object.fromEntries(['합성 전', '합성 뒤'].map((w) => { const sh = ps.map((p) => share(p.byLife[w])); return [w === '합성 전' ? '신이 없는 동안' : '신이 있는 동안', Object.fromEntries(G.map((g) => [g, st(sh.map((s) => s?.[g] ?? null))]))] })),
    '곱에 숨은 몫': Object.fromEntries(['전', '후'].map((w) => [w === '전' ? '첫 합성 전' : '첫 합성 뒤', Object.fromEntries(['신의 배율', '승천의 배율', '메긴교르드'].map((k) => [k, st(ps.map((p) => (p.hidden[w]['모두'] ? (p.hidden[w][k] / p.hidden[w]['모두']) * 100 : null)))]))])),
  }
  o['6 결과'] = { '가장 멀리 간 지역': st(ps.map((p) => p.maxRegion), 0), '이긴 수호자': st(ps.map((p) => p.best), 0), '열 번째 수호자까지 이긴 판': ps.filter((p) => p.best >= 10).length, '처치한 수': st(ps.map((p) => p.kills), 0) }
  // 8
  const nth = (r, k) => ps.map((p) => p.passes.filter((x) => x.r === r && x.toLair !== null)[k]?.toLair ?? null)
  o['8 같은 지역을 다시 지나는 시간(초)'] = Object.fromEntries(REG.map((r) => [r, {
    '입구에서 터까지, 지날 때마다': Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`${k}번째`, st(nth(r, k - 1))])),
    '마지막 ÷ 첫 번째': st(ps.map((p) => { const a = p.passes.filter((x) => x.r === r && x.toLair !== null); return a.length > 1 ? a.at(-1).toLair / a[0].toLair : null }), 2),
    '레벨 1로 그 입구에서 시작한 통과': (() => { const a = ps.map((p) => p.passes.filter((x) => x.r === r && x.toLair !== null && x.level0 === 1).map((x) => x.toLair)); return { '첫 번째': st(a.map((x) => x[0] ?? null)), 마지막: st(a.map((x) => (x.length > 1 ? x.at(-1) : null))), '마지막 ÷ 첫 번째': st(a.map((x) => (x.length > 1 ? x.at(-1) / x[0] : null)), 2) } })(),
    '이긴 목숨에서 입구부터 이길 때까지': st(ps.map((p) => p.passes.find((x) => x.r === r && x.toWin !== null)?.toWin ?? null)),
    '처음 닿은 때부터 이길 때까지(여러 목숨)': st(ps.map((p) => (p.won[r] ? p.won[r].t - (p.reached[r] ?? 0) : null))),
    '이기기까지 싸움 수': st(ps.map((p) => p.won[r]?.tries ?? null), 0),
  }]))
  o['8 지나간 기록'] = ps.map((p) => ({ 씨앗: p.seed, 지나감: p.passes.map((x) => ({ 지역: x.r, 목숨: x.life, '들어선 때': R(x.t), '터까지': x.toLair, '이길 때까지': x.toWin, '전투력 배': x.power, '들어선 레벨': x.level0 })) }))
  o['8 전투력(처음의 몇 배)'] = Object.fromEntries([0, 5, 10, 20, 30].map((m) => [`${m}분`, st(ps.map((p) => p.powers.find((x) => x.t === m).x))]))
  // 9
  o['9 쓰러질 때 살 수 있는 강화의 수'] = {
    ...Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`${k}번째`, st(ps.map((p) => p.downs[k - 1]?.buys ?? null), 0)])),
    '첫 쓰러짐, 선물을 빼면': st(ps.map((p) => p.downs[0]?.buysNoGift ?? null), 0),
    '하나도 못 사는 쓰러짐(처음 다섯 번)': { 수: sum(ps.map((p) => p.downs.slice(0, 5).filter((d) => !d.buys).length)), 모두: sum(ps.map((p) => Math.min(5, p.downs.length))) },
    '하나도 못 사는 쓰러짐(30분 모두)': { 수: sum(ps.map((p) => p.downs.filter((d) => !d.buys).length)), 모두: sum(ps.map((p) => p.downs.length)) },
  }
  // 10
  const common = ['grunt', 'runner', 'shooter', 'brute']
  o['10 지역마다 싸움'] = Object.fromEntries(REG.map((r) => {
    const T = (ks) => ps.map((p) => med(p.ttk.filter((x) => x.r === r && ks.includes(x.kind)).map((x) => x.dt)))
    return [r, {
      '화면 안 적(중앙값)': st(ps.map((p) => (p.seen[r] ? med(p.seen[r]) : null))),
      '화면 안 적(가장 많을 때)': st(ps.map((p) => (p.seen[r] ? Math.max(...p.seen[r]) : null)), 0),
      '보통 적을 맞힌 때부터 쓰러질 때까지(초)': st(T(common), 2), '그 가운데 한 번에 쓰러진 몫(%)': st(ps.map((p) => { const a = p.ttk.filter((x) => x.r === r && common.includes(x.kind)); return a.length ? (a.filter((x) => x.dt < 0.05).length / a.length) * 100 : null })),
      '덩치(초)': st(T(['brute']), 2), '정예(초)': st(T(['elite']), 2),
      '1분에 처치': st(ps.map((p) => (p.regionT[r] > 5 ? ((p.regionKills[r] ?? 0) / p.regionT[r]) * 60 : null))),
      '머문 시간(초)': st(ps.map((p) => p.regionT[r] ?? null), 0),
    }]
  }))
  // 11
  const ds = ps.flatMap((p) => p.downs)
  const broad = (s) => (s.startsWith('닿음:boss') ? '수호자에 닿음' : s.startsWith('닿음:') ? '적 무리에 닿음' : s === '탄:수호자' ? '수호자의 탄' : s.startsWith('탄:') ? '쏘는 적의 탄' : '수호자의 예고 공격')
  o['11 쓰러짐'] = {
    '쓰러진 수': ds.length, '마지막 피해': count(ds.map((d) => broad(d.last))), '마지막 피해(자세히)': count(ds.map((d) => d.last)), '절반 아래로 간 뒤 가장 많이 받은 피해': count(ds.map((d) => broad(d.most))),
    '수호자와 싸우다 쓰러진 몫(%)': R((ds.filter((d) => d.boss).length / ds.length) * 100),
    '체력 절반에서 쓰러질 때까지(초), 씨앗마다 중앙값': st(ps.map((p) => med(p.downs.map((d) => d.fromHalf))), 2), '쓰러짐 모두': st(ds.map((d) => d.fromHalf), 2), '1초 안에 쓰러진 몫(%)': R((ds.filter((d) => d.fromHalf < 1).length / ds.length) * 100),
  }
  o['11 수호자마다'] = Object.fromEntries(REG.map((r) => { const f = ps.flatMap((p) => p.fights.filter((x) => x.r === r)); return [r, { '이긴 싸움의 길이(초)': st(ps.map((p) => p.fights.find((x) => x.r === r && x.end === '이김')?.dt ?? null)), '싸움 수': f.length, 이김: f.filter((x) => x.end === '이김').length, 쓰러짐: f.filter((x) => x.end === '쓰러짐').length, 물러남: f.filter((x) => x.end === '물러남').length, '진 싸움의 길이(초)': st(f.filter((x) => x.end === '쓰러짐').map((x) => x.dt)) }] }))
  return o
}
const CAVEATS = `
## 봇이 사람과 달라 숫자가 속일 수 있는 점

- **수호자에게 붙어 선다.** 봇은 수호자 몸에 닿을 때까지 다가가 벤다. 쓰러짐이 모두 수호자 앞에서 나고 까닭의 3분의 2가 「닿음」인 데는 이 버릇이 크다. 거리를 두는 사람이라면 11번의 까닭, 3번의 쓰러진 횟수, 진 싸움의 길이가 달라진다.
- **곁길에 들르지 않는다.** 숨은 유적 · 보물 숲 · 비밀 신단을 일부러 찾아가지 않으므로 1 · 2 · 3번의 유물 · 장비 · 고르기 창은 다 둘러보는 사람보다 적다.
- **창에서 시간을 쓰지 않는다.** 모든 초는 세계가 흐른 시간이다. 사람은 고르기 창마다 읽는 시간이 더 들어 실제 시계로는 간격이 길어진다.
- **보통 봇은 짝을 아는 사람이다.** 합성에 유리한 카드를 늘 고른다. 처음 하는 사람은 「보통」과 「아무거나」 사이에 있을 것이다. 「아무거나」는 합성 · 맹세 창에서도 둘이나 셋에 하나꼴로 「나중에」를 고른다.
- **수호신을 바꾸지 않는다.** 처음 합친 신이 저절로 수호신이 되어 그 유물을 다음 목숨마다 들고 시작하고, 가장 키운 유물도 이어진다. 4번의 신 쏠림에는 이것이 섞여 있다. 장비를 갈아 끼우거나 벼리지도 않는다.
- **늦게 열리는 신은 나올 틈이 적다.** 로키 · 하데스는 여섯 번째 수호자를 이긴 뒤, 오딘 · 헤파이스토스는 다섯 번째 뒤에야 유물이 나온다. 0번 나온 것이 곧 고르기 싫은 신이라는 뜻은 아니다.
- **30분이 너무 길거나 짧은 판이 있다.** 보통 봇의 세 판은 7~12분에 세계 끝에 닿아 그 뒤의 값이 없다. 그래서 2번의 뒤쪽 구간은 잘 풀리지 않은 판들의 값이다. 8번의 20 · 30분 전투력에는 끝에 닿아 멈춘 판이 들어 있다.
- **한자리에서 맴도는 판이 있다.** 가로 320 안에서 3분 넘게 나아가지 못한 판이 24판 가운데 셋이다(아무거나 씨앗 4의 21~28분, 안 합침 씨앗 2 · 6). 2번의 「아무거나」 가장 큰 값 719초는 이것이고 게임의 간격이 아니다. 보통 봇에는 없었다.
- **7번의 3지역은 적이 모자란다.** 센 신은 지역을 몇 바퀴 돌아 나온 적을 거의 다 잡으므로 차이가 눌린다. 신끼리는 6지역으로 견주는 편이 낫다. 처치만 셌으므로 막고 버티는 신(아테나 · 제우스)의 힘은 쓰러진 횟수에만 드러난다.
- **화면은 주인공을 가운데 두고 셌다.** 실제 카메라는 가는 쪽을 가로 화면의 16%까지 더 보여 준다.
- 봇은 1/30초마다 한 걸음, 실제 게임은 1/60초 아래로 나눠 돈다.

## 못 잰 것

- 이미 이긴 수호자가 있는 지역을 다시 지나 「수호자를 이길 때까지」: 수호자는 저장마다 한 번만 나온다. 대신 터에 들어설 때까지를 쟀다.
- 공격 속도 · 대기 시간 · 치명타를 올리는 유물과 묶음(전사의 피, 신들의 왕, 크로노스, 헤르메스의 신발, 이둔의 사과)이 피해에서 차지하는 몫: 다른 피해에 섞여 있어 나눌 수 없다. 베기와 유물의 몫에 들어 있다.
- 로키 · 하데스가 실제 판에서 어떻게 쓰이는지: 한 번도 나오지 않아 7번의 따로 잰 값만 있다.
- 사람이 고르는 데 쓰는 시간, 재미와 손맛.
`
const pick = (a, b) => a.filter((p) => p.bot === b)
const M = Object.fromEntries(BOTS.map((b) => [b, items(pick(main, b))]))
const B = Object.fromEntries(BOTS.map((b) => [b, items(pick(base, b))]))
const godTable = gods.map(({ arena, rows }) => {
  const of = (id, f) => rows.filter((r) => r.id === id && r.fused === f)
  const none = of(null, false)
  const n0 = med(none.map((r) => r.kills))
  const line = (rs) => ({ 처치: st(rs.map((r) => r.kills), 0), '신이 없을 때의 몇 배': R(med(rs.map((r) => r.kills)) / n0, 2), '쓰러진 횟수': st(rs.map((r) => r.deaths), 0) })
  return { 조건: arena, '신 없음(유물도 없음)': line(none), 신: Object.fromEntries(Object.keys(GOD).map((g) => [GOD[g], { '신 하나(각성 1)': line(of(g, true)), '합치지 않은 두 유물 5단계': line(of(g, false)) }])) }
})
const result = { 조건: { 새저장: true, 분: 30, 씨앗: [1, 2, 3, 4, 5, 6, 7, 8], dt: '1/30', 화면: '1280×720 → 세계 427×240', '떠도는 적이 나오는 거리': R(main[0] && 258.9, 1) }, '감싼 판과 원래 판이 같은가': check, 봇: M, '7 신마다의 세기': godTable, '11 수호자 기술의 예고 시간': teles, '12 세계': world, '덧: 시뮬 기본값(나오는 거리 210)으로 돌린 판': B }
writeFileSync(at('./result.json'), JSON.stringify(result, null, 1).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (m, x) => `[${x.replace(/\s*\n\s*/g, ' ')}]`) + '\n')

const N = M['보통']
let md = ''
const sec = (t, how, ...tables) => (md += `\n## ${t}\n\n어떻게 쟀나: ${how}\n\n${tables.join('\n')}`)
md += `# 지금 게임을 봇으로 잰 값 (2026-12-22)

- 게임은 커밋 34698a8. 새 저장에서 게임 시간 30분, 씨앗 1~8, dt 1/30. 고르기 창과 유물을 주운 뒤 멈추는 시간(1.1초)에는 게임 시간이 흐르지 않는다.
- 봇 셋: **보통**(지금 봇 그대로), **아무거나**(움직임은 같고 고르기 창에서 무작위. 「나중에」도 뽑힌다), **안 합침**(합성 창에서 늘 「나중에」. 같은 창에서 묻는 갈림길 맹세도 함께 미뤄진다. 기존 테스트의 봇과 같다).
- 1280×720 화면에서 게임이 스스로 정하는 값을 넣었다: 보이는 세계 427×240, 떠도는 적이 나오는 거리 259. 기존 성장 테스트는 이 거리가 210이라 같은 씨앗이라도 판이 다르다. 210으로 돌린 판은 맨 끝에 견준다.
- 표의 값은 「중앙값 (가장 작은 값~가장 큰 값)」이고 씨앗 여덟의 값이다. 「5/8판」은 그 일이 일어난 판의 수다. 씨앗마다의 값은 \`result.json\` 에 있다.
- 피해의 출처를 보려고 규칙 파일의 복사본에 기록만 더했다. 원래 규칙과 분마다(자리 · 체력 · 처치 · 신앙 · 목숨 · 레벨) 견줬고 씨앗 ${check.filter((c) => c.same).length}/${check.length}개가 30분 내내 같았다.
- **세계 끝**: 보통 봇은 ${N['6 결과']['열 번째 수호자까지 이긴 판']}판에서 30분이 되기 전에 열 번째 수호자를 이기고 동쪽 끝에 닿았다(${N['2 세계 끝에 닿아 더 새것이 없는 때(초)']['씨앗마다'].map((x, i) => (x === null ? null : `씨앗 ${i + 1} ${Math.round(x)}초`)).filter(Boolean).join(', ')}). 그 뒤로는 갈 곳이 없어 서 있기만 한다. 2 · 3 · 5 · 10번은 그 서 있는 시간을 뺐고, 8번의 전투력은 멈춘 값이 그대로 들어 있다.
`
sec('1. 처음 일어난 때 (초)', '그 일을 알리는 이벤트가 처음 나온 게임 시간. 첫 유물은 마을에서 출발할 때 고르는 것이라 따로 적었다. 장비는 처음 얻은 때다.',
  table(['', ...BOTS], FIRST.map((k) => [k, ...BOTS.map((b) => celln(M[b]['1 처음 일어난 때(초)'][k]))])))
sec('2. 새것의 간격 (초)', '새것 = 유물 고르기(첫 유물 포함) · 합성 · 승천 · 각성 · 장비 · 새 지역(처음 밟는 지역) · 수호자를 이김. 1초 안에 잇따른 것은 하나로 셌다. 간격은 끝나는 때가 든 구간에 넣고, 마지막 새것 뒤 30분(또는 세계 끝에 닿은 때)까지도 가장 긴 간격에 넣었다.',
  ...['레벨 오름 빼고', '레벨 오름 넣고'].map((n) => `**${n}**\n\n` + table(['', ...BOTS.flatMap((b) => [`${b} 중앙값`, `${b} 가장 긴 간격`])], ['0~10분', '10~20분', '20~30분'].map((t) => [t, ...BOTS.flatMap((b) => { const x = M[b]['2 새것의 간격(초)'][n][t]; return [celln(x.중앙값), celln(x['가장 긴 간격'])] })]))))
const w3 = (b) => M[b]
sec('3. 고르기 창 · 목숨 · 빈 화면', '고르기 창은 세계가 멈추고 뜨는 창 모두(유물 · 합성 · 승천 · 맹세). 쓰러져 끝난 목숨만 세면 끝까지 살아남은 긴 목숨이 빠져 짧게 나오므로, 30분이나 세계 끝에서 끊긴 마지막 목숨까지 넣은 길이를 함께 적었다. 30분에 쓰러진 횟수는 세계 끝에 닿은 세 판에서는 실제로 7~12분 동안의 횟수라, 놀 수 있던 시간으로 나눈 값도 적었다. 빈 화면은 주인공을 가운데 둔 427×240 안에 산 적이 하나도 없는 시간이고, 마을과 쓰러져 있는 3.4초는 뺐다.',
  table(['', ...BOTS], [
    ['고르기 창, 처음 10분', ...BOTS.map((b) => cell(w3(b)['3 고르기 창']['처음 10분'], '번'))],
    ['고르기 창, 10분에 (판 전체)', ...BOTS.map((b) => cell(w3(b)['3 고르기 창']['10분에 (세계 끝에 닿기 전까지)'], '번'))],
    ...['정예의 유물', '수호자의 유물', '합성', '갈림길 맹세', '승천', '합성·맹세 창에서 나중에'].map((k) => [`└ ${k}, 10분에`, ...BOTS.map((b) => cell(w3(b)['3 고르기 창']['종류마다 10분에'][k]))]),
    ['30분에 쓰러진 횟수', ...BOTS.map((b) => cell(w3(b)['3 목숨']['30분에 쓰러진 횟수'], '번'))],
    ['└ 놀 수 있던 시간 10분에', ...BOTS.map((b) => cell(w3(b)['3 목숨']['10분에 쓰러진 횟수(세계 끝에 닿기 전까지)'], '번'))],
    ['끊긴 마지막 목숨까지 넣은 길이', ...BOTS.map((b) => cell(w3(b)['3 목숨']['끊긴 마지막 목숨까지 넣은 길이(초, 끊긴 것은 그때까지)'], '초'))],
    ['목숨 하나의 길이(쓰러져 끝난 것만)', ...BOTS.map((b) => cell(w3(b)['3 목숨']['목숨 하나의 길이(초), 씨앗마다 중앙값'], '초'))],
    ['첫 목숨의 길이', ...BOTS.map((b) => cell(w3(b)['3 목숨']['첫 목숨의 길이(초)'], '초'))],
    ['화면에 적이 없는 몫', ...BOTS.map((b) => cell(w3(b)['3 화면에 적이 없는 시간']['몫(%)'], '%'))],
    ['그런 구간의 가장 긴 길이', ...BOTS.map((b) => cell(w3(b)['3 화면에 적이 없는 시간']['가장 긴 구간(초)'], '초'))],
  ]))
sec('4. 목숨마다 완성한 신', `씨앗 여덟의 목숨을 모두 모았다(30분에 끊긴 마지막 목숨도 넣음. 끝난 목숨만 본 값은 \`result.json\`). 목숨마다의 목록도 거기에 있다.`,
  table(['', '보통', '아무거나'], [
    ['목숨 수', ...['보통', '아무거나'].map((b) => M[b]['4 신']['모든 목숨']['목숨 수'])],
    ...['0개(%)', '1개(%)', '2개 이상(%)'].map((k) => [`신 ${k}`, ...['보통', '아무거나'].map((b) => M[b]['4 신']['모든 목숨'][k])]),
    ['완성한 신 모두', ...['보통', '아무거나'].map((b) => M[b]['4 신']['완성한 신 모두'])],
    ['가장 자주 나온 신', ...['보통', '아무거나'].map((b) => { const t = M[b]['4 신']['가장 자주 나온 신']; return `${t.신} (완성한 신의 ${t['완성한 신 가운데 몫(%)']}%, 목숨의 ${t['목숨 가운데 몫(%)']}%)` })],
    ['승천한 목숨', ...['보통', '아무거나'].map((b) => M[b]['4 신']['승천한 목숨 수'])],
  ]),
  table(['신', '보통: 나온 목숨', '보통: 나온 판', '아무거나: 나온 목숨'], Object.values(GOD).sort((a, b) => N['4 신']['신마다 나온 목숨 수'][b] - N['4 신']['신마다 나온 목숨 수'][a]).map((g) => [g, N['4 신']['신마다 나온 목숨 수'][g], `${N['4 신']['씨앗마다'][g].filter(Boolean).length}/8`, M['아무거나']['4 신']['신마다 나온 목숨 수'][g]])))
const five = N['5 피해의 몫(%)']
sec('5. 준 피해의 몫 (%, 보통 봇)', '남은 체력까지만 센 피해를 출처별로 나눴다(피 흘림 포함). 「전 · 뒤」는 그 판의 첫 합성이 기준이다. 피해 숫자는 깊은 지역일수록 몇 배로 커져 마지막 몇 분이 몫을 거의 정하므로, 적의 최대 체력으로 나눈 몫(적 하나 = 1)을 함께 적는다. 짝 효과가 늘린 화살 · 창 · 구슬은 늘어난 몫만 짝에 넣었다. 칸마다 중앙값이라 세로로 더해도 100이 되지 않는다.',
  table(['', '피해 그대로: 전', '피해 그대로: 뒤', '체력으로 나눔: 전', '체력으로 나눔: 뒤'], G.map((g) => [g, ...['피해 그대로', '적의 최대 체력으로 나눈 것'].flatMap((k) => ['첫 합성 전', '첫 합성 뒤'].map((w) => cell(five[k][w][g])))])),
  '**유물마다 (적의 최대 체력으로 나눈 몫)**\n\n' + table(['유물', '전', '뒤'], [...new Set([...Object.keys(five['적의 최대 체력으로 나눈 것, 출처마다']['첫 합성 전']), ...Object.keys(five['적의 최대 체력으로 나눈 것, 출처마다']['첫 합성 뒤'])])].filter((k) => Object.values(RELIC).includes(k)).map((k) => [k, ...['첫 합성 전', '첫 합성 뒤'].map((w) => { const x = five['적의 최대 체력으로 나눈 것, 출처마다'][w][k]; return x ? cell(x) : '0' })])),
  `곱해지는 힘은 위의 몫에 드러나지 않는다: 첫 합성 뒤의 피해 가운데 신의 배율(하나마다 ×1.35)이 없었다면 사라질 몫은 ${cell(five['곱에 숨은 몫']['첫 합성 뒤']['신의 배율'], '%')}, 승천의 배율은 ${cell(five['곱에 숨은 몫']['첫 합성 뒤']['승천의 배율'], '%')}, 메긴교르드는 ${cell(five['곱에 숨은 몫']['첫 합성 뒤']['메긴교르드'], '%')}. 이 셋은 위의 표와 겹치므로 더하지 않는다.\n`)
sec('6. 고르기가 결과를 바꾸나', '30분 뒤 밟아 본 가장 먼 지역과 이긴 수호자 수. 지역이 열이라 보통 봇은 천장에 닿은 판이 있다.',
  table(['', ...BOTS], [['가장 멀리 간 지역', ...BOTS.map((b) => cell(M[b]['6 결과']['가장 멀리 간 지역']))], ['이긴 수호자', ...BOTS.map((b) => cell(M[b]['6 결과']['이긴 수호자']))], ['열 번째까지 이긴 판', ...BOTS.map((b) => `${M[b]['6 결과']['열 번째 수호자까지 이긴 판']}/8`)]]),
  table(['씨앗', ...BOTS.map((b) => `${b}: 이긴 수호자`)], [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i + 1, ...BOTS.map((b) => M[b]['6 결과']['이긴 수호자']['씨앗마다'][i])])))
const order = Object.values(GOD).sort((a, b) => godTable[1].신[b]['신 하나(각성 1)'].처치.중앙값 - godTable[1].신[a]['신 하나(각성 1)'].처치.중앙값)
sec('7. 신마다의 세기 (3분 동안 처치한 수)', `그 신의 두 유물만 5단계로 쥐여 합치고 각성을 1단계에 묶었다. 레벨 15 고정, 수호자 · 새 유물 · 장비 없음, 지역 끝에 닿으면 입구로 돌려보내 같은 지역만 걷게 했다. 강화는 실제 판에서 그 지역에 들어설 때의 중앙값에 가깝게: 3지역은 힘 · 체력 · 민첩 6씩에 별 2, 6지역은 힘 · 체력 20, 민첩 15에 별 5. 쓰러지면 같은 것을 쥐고 다시 일어난다. 봇이 가끔 서쪽 앞 지역으로 되돌아 걸은 판이 있고(${gods.map((g) => `${g.arena.region}지역 ${g.rows.length}판 가운데 ${g.rows.filter((r) => r.outside > 0).length}판, 가장 길게 ${Math.round(Math.max(...g.rows.map((r) => r.outside)))}초`).join(' · ')}), 그 판은 처치가 적게 나와 3지역의 가장 작은 값과 「없음」에 영향을 준다.`,
  table(['신', '6지역 처치', '없을 때의 몇 배', '6지역 쓰러짐', '3지역 처치', '없을 때의 몇 배', '6지역: 합치지 않은 두 유물'], [...order.map((g) => { const [a, b] = godTable.map((t) => t.신[g]['신 하나(각성 1)']); return [g, cell(b.처치), b['신이 없을 때의 몇 배'], cell(b['쓰러진 횟수']), cell(a.처치), a['신이 없을 때의 몇 배'], cell(godTable[1].신[g]['합치지 않은 두 유물 5단계'].처치)] }), ['없음 (유물도 없음)', cell(godTable[1]['신 없음(유물도 없음)'].처치), 1, cell(godTable[1]['신 없음(유물도 없음)']['쓰러진 횟수']), cell(godTable[0]['신 없음(유물도 없음)'].처치), 1, '']]))
const e8 = N['8 같은 지역을 다시 지나는 시간(초)']
sec('8. 되풀이할수록 빨라지나 (보통 봇)', '수호자는 저장마다 한 번만 이기므로 이긴 뒤에 다시 지날 때는 수호자가 없다. 그래서 모든 통과에서 똑같이 잴 수 있는 「입구 성소를 지난 때부터 수호자의 터에 들어설 때까지」를 견주고, 이길 때까지의 시간은 따로 적었다. 터에 닿기 전에 쓰러진 통과는 뺐다.',
  table(['지역', '1번째', '2번째', '3번째', '5번째', '마지막 ÷ 첫 번째', '이긴 목숨에서 입구→이김', '처음 닿은 때→이김', '이기기까지 싸움'], REG.map((r) => { const x = e8[r]; const k = x['입구에서 터까지, 지날 때마다']; return [r, ...['1번째', '2번째', '3번째', '5번째'].map((n) => celln(k[n])), celln(x['마지막 ÷ 첫 번째']), celln(x['이긴 목숨에서 입구부터 이길 때까지']), celln(x['처음 닿은 때부터 이길 때까지(여러 목숨)']), celln(x['이기기까지 싸움 수'])] })),
  '3지역부터는 「마지막 ÷ 첫 번째」가 1보다 크다. 처음 지난 것은 앞 지역부터 유물과 레벨을 쌓아 온 목숨이고, 그 뒤의 것은 쓰러진 뒤 레벨 1로 그 근처에서 새로 시작한 목숨이기 때문이다. 조건을 맞춰, 레벨 1로 그 지역 입구에서 시작한 통과끼리만 견주면 이렇다.\n',
  table(['지역', '레벨 1로 시작한 첫 번째', '마지막', '마지막 ÷ 첫 번째'], REG.filter((r) => e8[r]['레벨 1로 그 입구에서 시작한 통과']['첫 번째']['잰 수']).map((r) => { const x = e8[r]['레벨 1로 그 입구에서 시작한 통과']; return [r, celln(x['첫 번째']), celln(x.마지막), celln(x['마지막 ÷ 첫 번째'])] })),
  table(['전투력이 처음의 몇 배', '0분', '5분', '10분', '20분', '30분'], BOTS.map((b) => [b, ...['0분', '5분', '10분', '20분', '30분'].map((m) => cell(M[b]['8 전투력(처음의 몇 배)'][m]))])))
const e9 = '9 쓰러질 때 살 수 있는 강화의 수'
sec('9. 쓰러질 때 살 수 있는 강화의 수', '쓰러진 순간의 신앙으로 봇처럼 싼 것부터 사면 몇 번 살 수 있는지(실제로 사지는 않고 셈). 첫 쓰러짐의 선물은 넣었다.',
  table(['', ...BOTS], [...[1, 2, 3, 4, 5].map((k) => [`${k}번째 쓰러짐`, ...BOTS.map((b) => celln(M[b][e9][`${k}번째`]))]), ['첫 쓰러짐, 선물을 빼면', ...BOTS.map((b) => cell(M[b][e9]['첫 쓰러짐, 선물을 빼면']))], ['하나도 못 산 쓰러짐, 처음 다섯 번', ...BOTS.map((b) => { const x = M[b][e9]['하나도 못 사는 쓰러짐(처음 다섯 번)']; return `${x.수}/${x.모두}` })], ['하나도 못 산 쓰러짐, 30분 모두', ...BOTS.map((b) => { const x = M[b][e9]['하나도 못 사는 쓰러짐(30분 모두)']; return `${x.수}/${x.모두}` })]]))
sec('10. 지역마다 싸움 (보통 봇)', '화면 안 적은 0.5초마다 셌다. 맞힌 때부터 쓰러질 때까지는 보통 적(쫓는 적 · 돌진하는 적 · 쏘는 적 · 덩치)이고 박쥐 · 정예 · 수호자는 뺐다. 0은 맞은 그 걸음(1/30초)에 쓰러졌다는 뜻이다. 처치는 주인공이 그 지역에 있던 시간으로 나눴다.',
  table(['지역', '화면 안 적', '가장 많을 때', '맞힌 때→쓰러짐(초)', '맞자마자 쓰러진 몫(%)', '정예(초)', '1분에 처치', '머문 시간(초)'], REG.map((r) => { const x = N['10 지역마다 싸움'][r]; return [r, celln(x['화면 안 적(중앙값)']), cell(x['화면 안 적(가장 많을 때)']), cell(x['보통 적을 맞힌 때부터 쓰러질 때까지(초)']), cell(x['그 가운데 한 번에 쓰러진 몫(%)']), cell(x['정예(초)']), cell(x['1분에 처치']), cell(x['머문 시간(초)'])] })))
const e11 = N['11 쓰러짐']
const keys = [...new Set([...Object.keys(e11['마지막 피해']), ...Object.keys(e11['절반 아래로 간 뒤 가장 많이 받은 피해'])])]
const tele = (r, m) => { const t = teles.find((x) => x.region === r && x.move === m); return t.all.length ? (t.all[0] !== t.all.at(-1) ? `${t.all[0]}~${t.all.at(-1)}` : `${t.all[0]}`) : `${t.first}*` }
sec('11. 쓰러진 까닭과 수호자 (보통 봇)', '마지막 피해는 쓰러진 걸음에 마지막으로 받은 것. 닿은 피해는 걸음마다 조금씩 들어와 마지막 자리를 차지하기 쉬우므로, 체력이 절반 아래로 간 뒤 가장 많이 받은 것도 적었다. 예고 시간은 수호자의 기술을 하나씩 직접 불러 읽은 코드의 값이다.',
  table(['', '마지막 피해', '절반 아래에서 가장 많이 받은 피해'], keys.map((k) => [k, `${e11['마지막 피해'][k] ?? 0}/${e11['쓰러진 수']}`, `${e11['절반 아래로 간 뒤 가장 많이 받은 피해'][k] ?? 0}/${e11['쓰러진 수']}`])),
  `체력 절반에서 쓰러질 때까지: 쓰러짐 ${e11['쓰러진 수']}번의 중앙값 ${cell(e11['쓰러짐 모두'], '초')}, 1초 안에 쓰러진 몫 ${e11['1초 안에 쓰러진 몫(%)']}%. 수호자와 싸우다 쓰러진 몫 ${e11['수호자와 싸우다 쓰러진 몫(%)']}%.\n`,
  table(['수호자(지역)', '이긴 싸움의 길이(초)', '이김 / 쓰러짐 / 물러남', '진 싸움의 길이(초)', '고유 기술 예고(초)', '둘째 기술', '성났을 때 셋째', '내리찍기'], REG.map((r) => { const x = N['11 수호자마다'][r]; return [r, celln(x['이긴 싸움의 길이(초)']), `${x.이김} / ${x.쓰러짐} / ${x.물러남}`, cell(x['진 싸움의 길이(초)']), ...['기술 1', '기술 2', '기술 3', '내리찍기'].map((m) => tele(r, m))] })),
  '`*` 는 바닥에 예고가 그려지지 않고 수호자가 기를 모으는 자세만 0.55초 보이는 기술이다. 범위로 적은 것은 여러 곳이 차례로 터지는 기술의 첫 예고와 마지막 예고다. 예고 시간은 성나기 전 값이고 셋째 기술만 성났을 때다. 기술 사이는 5.6~6.6초(성나면 3.6~4.6초), 내리찍기 사이는 3.4초(성나면 2.6초).\n')
sec('12. 세계의 배치', `지도를 만드는 코드의 결과를 셌다. 걷는 시간은 길의 길이를 기본 속도 ${world.speed}으로 나눈 것이고 싸우는 시간은 없다. 곁길에 있는 곳은 길에서 가장 가까운 점을 그 자리로 봤다. 큰 볼거리는 실제 게임을 띄워 놓인 자리를 읽었다. 「가장 오래」는 그 지역에 들어선 자리나 어떤 곳에서 출발해 다음 곳까지 걷는 가장 긴 시간(초)이다(다음 지역으로 넘어가기도 한다). 무엇이든 = 무리 · 정예 · 에워싸는 곳 · 성소 · 수호자 · 곁길 · 볼거리.`,
  table(['지역', '유적', '보물 숲', '비밀 신단', '큰 볼거리', '정예', '무리', '에워싸는 곳', '걸어서 지나는 시간(초)', '가장 오래: 무엇이든', '가장 오래: 무리를 뺀 것', '가장 오래: 곁길과 볼거리만'], world.regions.map((x) => [`${x.r} ${x.name}`, ...['숨은 유적', '보물 숲', '비밀 신단', '큰 볼거리', '정예', '무리', '에워싸는 싸움터'].map((k) => x.count[k]), x.walk, x.longest['무엇이든'], x.longest['무리를 뺀 것'], x.longest['곁길과 볼거리만']])),
  '큰 볼거리는 1~5지역에는 그림이 없고, 8지역(아틀란티스의 석상)은 그림은 있으나 놓을 만한 빈터를 코드가 찾지 못해 실제 게임에도 나오지 않는다.\n')
md += `\n## 덧: 기존 성장 테스트의 값(떠도는 적이 나오는 거리 210)으로 돌리면\n\n${table(['', ...BOTS.map((b) => `${b} (1280×720)`), ...BOTS.map((b) => `${b} (210)`)], [
  ['이긴 수호자', ...[M, B].flatMap((X) => BOTS.map((b) => cell(X[b]['6 결과']['이긴 수호자'])))],
  ['첫 수호자를 이김(초)', ...[M, B].flatMap((X) => BOTS.map((b) => celln(X[b]['1 처음 일어난 때(초)']['수호자를 이김'])))],
  ['첫 합성(초)', ...[M, B].flatMap((X) => BOTS.map((b) => celln(X[b]['1 처음 일어난 때(초)']['합성'])))],
  ['쓰러진 횟수', ...[M, B].flatMap((X) => BOTS.map((b) => cell(X[b]['3 목숨']['30분에 쓰러진 횟수'])))],
  ['30분 전투력(배)', ...[M, B].flatMap((X) => BOTS.map((b) => cell(X[b]['8 전투력(처음의 몇 배)']['30분'])))],
])}`
md += CAVEATS
writeFileSync(at('./report.md'), md)
console.log('result.json · report.md', md.length)
