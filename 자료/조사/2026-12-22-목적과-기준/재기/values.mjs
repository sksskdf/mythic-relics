// step60 과 seeds24 가 함께 쓰는 셈: 봇 하나의 판들을 받아 표의 칸을 모두 낸다
const R = (x, n = 1) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10 ** n) / 10 ** n)
const med = (a) => { a = a.filter((x) => x !== null && x !== undefined).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null }
const st = (a, n = 1) => { const b = a.filter((x) => x !== null && x !== undefined); return { 값: a.map((x) => R(x, n)), '잰 수': b.length, 중앙값: R(med(b), n), 최소: b.length ? R(Math.min(...b), n) : null, 최대: b.length ? R(Math.max(...b), n) : null } }
const cell = (s) => (s['잰 수'] ? `${s.중앙값} (${s.최소}~${s.최대})` + (s['잰 수'] < s.값.length ? ` · ${s['잰 수']}/${s.값.length}판` : '') : '없음')
const part = (n, d, extra = {}) => ({ 수: n, 모두: d, '몫(%)': d ? R((n / d) * 100) : null, ...extra })
const pc = (x) => (x.모두 ? `${x['몫(%)']}% (${x.수}/${x.모두})` : '없음')
const sum = (a) => a.reduce((x, y) => x + y, 0)
const table = (h, rows) => `| ${h.join(' | ')} |\n|${h.map(() => ' --- ').join('|')}|\n${rows.map((r) => `| ${r.map((c) => c ?? '없음').join(' | ')} |`).join('\n')}\n`
const REG = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const ten = (p) => Math.min(600, p.endT ?? 600)
const WHY = ['수호자의 몸', '예고 공격', '수호자의 탄', '수호자가 아닌 적']
const why = (s) => (s.startsWith('닿음:boss') ? WHY[0] : s.startsWith('예고') ? WHY[1] : s === '탄:수호자' ? WHY[2] : WHY[3])
/** 멈춘 때: 0.5초 안에 잇따른 창은 하나 */
const stops = (p) => { const o = []; let last = -9; for (const w of p.windows) { if (w.t > ten(p)) break; if (w.t - last > 0.5) o.push(w.t); last = w.t } return o }
/** 새것이 없는 가장 긴 구간 (처음 10분, 앞 보고서와 같은 새것) */
const dry = (p, lv) => { let prev = 0, m = 0; for (const f of p.fresh) { if (f.t > ten(p)) break; if (!lv && f.k === '레벨') continue; m = Math.max(m, f.t - prev); prev = f.t } return Math.max(m, ten(p) - prev) }
const cutBy30 = (p, l) => !l.dead && p.endT === null
const farOf = (p, l) => { const r = p.passes.filter((x) => x.life === l.life).map((x) => x.r); return r.length ? Math.max(...r) : null }

function values(ps) {
  const o = {}
  for (const [n, k] of [['첫 처치(초)', '처치'], ['첫 정예의 유물(초)', '정예의 유물'], ['첫 수호자를 이김(초)', '수호자를 이김'], ['첫 합성(초)', '합성']]) o[n] = st(ps.map((p) => p.first[k] ?? null))
  o['10분 안에 합친 판'] = part(ps.filter((p) => (p.first['합성'] ?? 1e9) <= 600).length, ps.length)
  const lives = ps.flatMap((p) => p.lives)
  const nGod = [['0', (l) => l.gods.length === 0], ['1', (l) => l.gods.length === 1], ['2개 이상', (l) => l.gods.length >= 2]]
  for (const [w, ls] of [['모든 목숨', lives], ['끝난 목숨만', lives.filter((l) => l.dead)]]) for (const [n, f] of nGod) o[`완성한 신 ${n} · ${w}`] = part(ls.filter(f).length, ls.length)
  let diff = 0, pairs = 0
  for (const p of ps) { const g = p.lives.filter((l) => l.gods.length).map((l) => l.gods[0]); for (let i = 1; i < g.length; i++) { pairs++; if (g[i] !== g[i - 1]) diff++ } }
  o['첫 신이 바로 앞의 그런 목숨과 다른 몫'] = part(diff, pairs)
  o['판마다 나온 신의 가짓수'] = st(ps.map((p) => new Set(p.lives.flatMap((l) => l.gods)).size))
  const ss = ps.map(stops)
  o['처음 10분에 세계가 멈춘 횟수'] = st(ss.map((s) => s.length))
  o['멈춤 사이 간격의 가운데 값(초)'] = st(ss.map((s) => med(s.slice(1).map((t, i) => t - s[i]))))
  o['처음 10분에 새것이 없는 가장 긴 구간(초) · 레벨 오름 빼고'] = st(ps.map((p) => dry(p, false)))
  o['처음 10분에 새것이 없는 가장 긴 구간(초) · 레벨 오름 넣고'] = st(ps.map((p) => dry(p, true)))
  o['처음 10분에 적이 없는 화면의 가장 긴 길이(초)'] = st(ps.map((p) => Math.max(0, ...p.more.gapsOut.filter((g) => g.t <= ten(p)).map((g) => g.len))))
  o['이긴 수호자(30분)'] = st(ps.map((p) => p.best))
  o['쓰러진 횟수(30분)'] = st(ps.map((p) => p.downs.length))
  o['쓰러진 횟수 · 세계 끝에 닿기 전 10분에'] = st(ps.map((p) => (p.downs.filter((d) => d.t <= (p.endT ?? 1800)).length / (p.endT ?? 1800)) * 600))
  o['세계 끝에 닿은 때(초)'] = st(ps.map((p) => p.endT))
  // 마: 둘째 목숨부터. 쓰러져 끝났거나 세계 끝에 닿은 목숨만 (30분에 끊긴 목숨은 어디까지 갈지 모른다)
  let further = 0, all = 0, skip = 0, top = 0
  for (const p of ps) for (let i = 1; i < p.lives.length; i++) { if (cutBy30(p, p.lives[i])) { skip++; continue } const a = farOf(p, p.lives[i - 1]), b = farOf(p, p.lives[i]); if (a === null || b === null) { skip++; continue } all++; if (a === 10) top++; if (b > a) further++ }
  o['바로 앞 목숨보다 먼 지역까지 간 목숨'] = part(further, all, { '뺀 수': skip, '앞 목숨이 이미 10지역까지 간 것': top })
  // 바
  let win3 = 0, known = 0, unknown = 0
  for (const p of ps) for (const r of REG) { const f = p.fights.filter((x) => x.r === r && x.end !== '물러남'); const i = f.findIndex((x) => x.end === '쓰러짐'); if (i < 0) continue; const next = f.slice(i + 1, i + 4); if (next.some((x) => x.end === '이김')) { win3++; known++ } else if (next.length === 3) known++; else unknown++ }
  o['처음 진 수호자를 세 번 안에 이긴 몫'] = part(win3, known, { '뺀 수': unknown })
  const downs = ps.flatMap((p) => p.downs)
  o['쓰러질 때 살 강화가 있었던 몫'] = part(downs.filter((d) => d.buys > 0).length, downs.length)
  const backs = ps.flatMap((p) => p.more.backs)
  const soon = backs.filter((b) => b.full !== null && b.full <= 120).length
  const cut = backs.filter((b) => !(b.full !== null && b.full <= 120) && b.lasted < 120 && b.end !== '쓰러짐').length
  o['2분 안에 센 정도를 되찾은 목숨'] = part(soon, backs.length - cut, { '뺀 수': cut })
  for (const k of WHY) o[`쓰러진 까닭 · ${k}`] = part(downs.filter((d) => why(d.last) === k).length, downs.length)
  const six = downs.filter((d) => d.region <= 6)
  for (const k of WHY) o[`쓰러진 까닭(앞 여섯 지역) · ${k}`] = part(six.filter((d) => why(d.last) === k).length, six.length)
  for (const r of REG) { const f = ps.flatMap((p) => p.fights.filter((x) => x.r === r)); o[`${r}지역 이긴 싸움의 길이(초)`] = { ...st(f.filter((x) => x.end === '이김').map((x) => x.dt)), 이김: f.filter((x) => x.end === '이김').length, 짐: f.filter((x) => x.end === '쓰러짐').length } }
  const long = REG.filter((r) => (o[`${r}지역 이긴 싸움의 길이(초)`].중앙값 ?? 0) >= 20)
  o['가운데 값이 20초 이상인 지역의 수'] = { 수: long.length, 지역: long }
  for (const r of REG) o[`${r}지역 다시 지날 때 ÷ 처음`] = (() => { const x = ps.flatMap((p) => { const a = p.passes.filter((q) => q.r === r && q.toLair !== null); return a.slice(1).map((q) => q.toLair / a[0].toLair) }); return st(x, 2) })()
  // more.md 의 3 · 4 · 5번에서 봇의 걸음에 기대는 것
  o['덧: 센 정도가 직전만큼 되돌아온 때(초, 되돌아온 목숨만)'] = st(backs.filter((b) => b.full !== null).map((b) => b.full))
  for (const k of ['강화', '벼리기', '갈아 끼우기', '수호신 바꾸기']) o[`덧: 마을의 ${k}가 처음 쓸모 있는 때(초)`] = st(ps.map((p) => p.more.town[k]?.t ?? null))
  o['덧: 이긴 수호자(10분)'] = st(ps.map((p) => p.more.best10))
  o['덧: 영구 전투력(10분, 배)'] = st(ps.map((p) => p.powers[10].x))
  o['덧: 영구 전투력(30분, 배)'] = st(ps.map((p) => p.powers.at(-1).x))
  // 그 밖: 닿음과 속도, 실제로 시작한 지역
  const T = ps.map((p) => p.more.touch), hz = ps[0].more.hz, fight = sum(T.map((t) => t.fight))
  o['수호자와 싸운 시간 가운데'] = { '붙어 선 몫(%)': R((sum(T.map((t) => t.near)) / fight) * 100), '닿은 피해를 받은 몫(%)': R((sum(T.map((t) => t.hits + t.dashHits)) / hz / fight) * 100), '평균 속도': R(sum(T.map((t) => t.speed)) / fight) }
  const mob = ps.flatMap((p) => p.downs.filter((d) => why(d.last) === WHY[3]).map((d) => ({ from: d.life === 1 ? 0 : p.more.froms[d.life], at: d.region })))
  const n = (k) => Object.fromEntries([...new Set(mob.map((m) => m[k]))].sort((a, b) => a - b).map((v) => [v, mob.filter((m) => m[k] === v).length]))
  o['수호자가 아닌 적에게 쓰러진 것'] = { '목숨이 시작한 지역마다': n('from'), '쓰러진 지역마다': n('at') }
  return o
}
export { R, med, st, cell, part, pc, sum, table, REG, ten, WHY, why, stops, dry, cutBy30, farOf, values }
