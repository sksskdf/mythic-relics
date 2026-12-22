// out/lateplay · late 를 모아 late.json 과 late.md 를 쓴다
import { readFileSync, writeFileSync } from 'node:fs'
const at = (f) => new URL(f, import.meta.url)
const load = (k) => JSON.parse(readFileSync(at(`./out/${k}.json`)))
const plays = load('lateplay'), rows = load('late'), S60 = [...load('s60a'), ...load('s60b')], old = load('saves')
const BOTS = ['보통', '처음·거리'], KS = [1, 2, 4, 6, 8], AREAS = [6, 8]
const R = (x, n = 1) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 10 ** n) / 10 ** n)
const med = (a) => { a = [...a].sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null }
const st = (a, n = 1) => { const b = a.filter((x) => x !== null && x !== undefined); return { 값: a.map((x) => R(x, n)), '잰 수': b.length, 중앙값: R(med(b), n), 최소: b.length ? R(Math.min(...b), n) : null, 최대: b.length ? R(Math.max(...b), n) : null } }
const cell = (s) => (s['잰 수'] ? `${s.중앙값} (${s.최소}~${s.최대})` : '없음')
const table = (h, r) => `| ${h.join(' | ')} |\n|${h.map(() => ' --- ').join('|')}|\n${r.map((x) => `| ${x.join(' | ')} |`).join('\n')}\n`
/** 저장 하나: 난수 셋의 가운데 값. 넘어간 때는 셋 가운데 둘 넘게 넘어갔을 때만 (못 넘어간 것은 끝없이 늦은 것으로) */
const one = (bot, region, seed, k) => {
  const r = rows.filter((x) => x.bot === bot && x.region === region && x.seed === seed && x.k === k)
  if (!r.length) return null
  const t = med(r.map((x) => x.crossed ?? 1e9))
  return { seed, k, '꺼낸 때(초)': r[0].at, 전투력: R(r[0].power), 강화: r[0].upg, 별: r[0].stars, 장비: r[0].gear, '잡은 수': med(r.map((x) => x.kills)), '쓰러진 수': med(r.map((x) => x.downs)), '넘어가기 전에 쓰러진 수': med(r.map((x) => x.downsBefore)), 넘어감: r.filter((x) => x.crossed !== null).length, '넘어간 때(초)': t < 1e6 ? R(t) : null, 난수마다: r.map((x) => ({ 잡은: x.kills, 쓰러진: x.downs, 넘어간: x.crossed })) }
}
const pack = (a) => ({ '잰 판': a.length, 씨앗: a.map((x) => x.seed), '30분 뒤에 꺼낸 저장': a.filter((x) => x['꺼낸 때(초)'] >= 1800).length, 전투력: st(a.map((x) => x.전투력)), '잡은 수': st(a.map((x) => x['잡은 수'])), '쓰러진 수': st(a.map((x) => x['쓰러진 수'])), '넘어가기 전에 쓰러진 수': st(a.map((x) => x['넘어가기 전에 쓰러진 수'])), '넘어간 돌리기': a.reduce((s, x) => s + x.넘어감, 0), '넘어간 판(난수 셋 가운데 둘 넘게)': a.filter((x) => x.넘어감 >= 2).length, '넘어간 때(초)': st(a.map((x) => x['넘어간 때(초)'])) })
const out = { 조건: '1/60초, 3분, 레벨 1, 이어 가는 유물 · 수호신 없음. 바로 앞 지역까지의 수호자만 이긴 것으로 둠. 저장마다 난수 셋', 검사: {}, 판: plays.map((p) => ({ 봇: p.bot, 씨앗: p.seed, '30분까지 쓰러진 수': p.downs30, '60분까지 쓰러진 수': p.downs, '세계 끝(초)': p.endT, '저장을 꺼낸 때': p.saveT })) }
out.검사['step60 의 판과 30분까지 분마다 같은 판'] = plays.filter((p) => { const q = S60.find((x) => x.bot === p.bot && x.seed === p.seed).prints; return q.every((v, i) => v === p.prints[i]) }).length + '/' + plays.length
{ const o = old.rows.filter((r) => r.k > 0); out.검사['step60 의 「타」에 쓴 저장과 전투력이 같은 저장'] = o.filter((r) => rows.some((x) => x.bot === '보통' && x.seed === r.seed && x.k === r.k && x.power === r.power)).length + '/' + o.length }
const head = (r) => ['저장', '잰 판', '전투력(배)', '잡은 수', '쓰러진 수', '넘어가기 전에 쓰러진 수', `${r + 1}지역으로 넘어간 판`, '넘어간 돌리기', '넘어간 때(초)']
const line = (k, x) => [`${k}번 뒤`, x['잰 판'] + (x['30분 뒤에 꺼낸 저장'] ? ` (${x['30분 뒤에 꺼낸 저장']}판은 30분 뒤의 저장)` : ''), cell(x.전투력), cell(x['잡은 수']), cell(x['쓰러진 수']), cell(x['넘어가기 전에 쓰러진 수']), `${x['넘어간 판(난수 셋 가운데 둘 넘게)']}/${x['잰 판']}`, `${x['넘어간 돌리기']}/${x['잰 판'] * 3}`, cell(x['넘어간 때(초)'])]
let md = ''
for (const b of BOTS) {
  out[b] = {}
  md += `## 「${b}」 판의 저장\n\n`
  for (const r of AREAS) {
    const get = (k, seeds) => [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => !seeds || seeds.includes(s)).map((s) => one(b, r, s, k)).filter(Boolean)
    const has = (ks) => [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => ks.every((k) => one(b, r, s, k)))
    const five = has(KS), four = has([1, 2, 4, 6])
    const o = (out[b][`${r}지역`] = { 모두: {}, '다섯 저장이 다 있는 씨앗': { 씨앗: five }, '1 · 2 · 4 · 6번이 다 있는 씨앗': { 씨앗: four }, '저장마다': KS.flatMap((k) => get(k)) })
    for (const k of KS) o.모두[k] = pack(get(k))
    for (const k of KS) o['다섯 저장이 다 있는 씨앗'][k] = pack(get(k, five))
    for (const k of [1, 2, 4, 6]) o['1 · 2 · 4 · 6번이 다 있는 씨앗'][k] = pack(get(k, four))
    md += `### ${r}지역 성소에서 3분\n\n**잰 판 모두**\n\n${table(head(r), KS.map((k) => line(k, o.모두[k])))}\n`
    md += `**다섯 저장이 다 있는 씨앗끼리** (${five.join(' · ') || '없음'})\n\n${five.length ? table(head(r), KS.map((k) => line(k, o['다섯 저장이 다 있는 씨앗'][k]))) : '다섯 저장이 다 있는 씨앗이 없다.\n'}\n`
    md += `**1 · 2 · 4 · 6번의 네 저장이 다 있는 씨앗끼리** (${four.join(' · ') || '없음'})\n\n${four.length ? table(head(r), [1, 2, 4, 6].map((k) => line(k, o['1 · 2 · 4 · 6번이 다 있는 씨앗'][k]))) : '없다.\n'}\n`
    const all = get(1, four).map((x) => x.seed)
    md += `씨앗마다 (넘어간 때, 초 · 괄호는 저장의 전투력)\n\n${table(['씨앗', ...KS.map((k) => `${k}번 뒤`)], [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => one(b, r, s, 1)).map((s) => [s, ...KS.map((k) => { const x = one(b, r, s, k); return x ? `${x['넘어간 때(초)'] ?? `못 넘어감 ${x.넘어감}/3`} (${x.전투력})` : '-' })]))}\n`
  }
}
// 같은 씨앗에서 앞 저장과 뒤 저장을 짝지어 견준다
const steps = [[1, 2], [2, 4], [4, 6], [6, 8]].flatMap(([x, y]) => BOTS.flatMap((b) => AREAS.map((r) => {
  const L = out[b][`${r}지역`].저장마다, g = (s, k) => L.find((q) => q.seed === s && q.k === k)
  const S = [1, 2, 3, 4, 5, 6, 7, 8].filter((s) => g(s, x) && g(s, y)), d = (k) => S.map((s) => g(s, y)[k] - g(s, x)[k])
  return { 봇: b, 지역: r, 저장: `${x} → ${y}번`, 씨앗: S.length, '전투력(배)': R(med(S.map((s) => g(s, y).전투력 / g(s, x).전투력)), 2), '잡은 수가 늘어난 씨앗': d('잡은 수').filter((v) => v > 0).length, '잡은 수의 차이(가운데 값)': med(d('잡은 수')), '덜 쓰러진 씨앗': d('쓰러진 수').filter((v) => v < 0).length, '더 쓰러진 씨앗': d('쓰러진 수').filter((v) => v > 0).length }
}))).sort((p, q) => BOTS.indexOf(p.봇) - BOTS.indexOf(q.봇) || p.지역 - q.지역)
out['저장 사이의 차이(같은 씨앗끼리)'] = steps
const stepT = table(Object.keys(steps[0]), steps.map((x) => Object.values(x)))
const extra = readFileSync(at('./late-answer.txt'), 'utf8')
writeFileSync(at('./late.json'), JSON.stringify(out, null, 1) + '\n')
writeFileSync(at('./late.md'), `# 영구히 남는 것만의 힘: 6지역과 8지역에서

「타」(step60.md)와 같은 방법이다: 걸음 1/60초, 레벨 1, 이어 가는 유물과 수호신 없음, 3분, 쓰러지면 강화를 사지 않고 같은 성소에서 다시, 새로 얻은 장비와 별은 치움. 강화 · 별 · 장비만 저장마다 다르다. 「시작 유물」 강화도 강화라서 그대로 두었다. 좋다 · 나쁘다는 적지 않는다. 자세한 값은 \`late.json\`, 다시 돌리려면 \`node run.mjs lateplay late latemd\`.

- 땅이 같도록 모든 저장을 바로 앞 지역까지의 수호자만 이긴 것으로 두었다. 그 지역의 수호자를 이겨야 다음 지역으로 넘어간다. 나오는 카드도 같다. 별은 저장에 있던 그대로다.
- 저장은 1 · 2 · 4 · 6 · 8번 쓰러지고 강화를 산 바로 뒤의 것이다. 모자란 저장을 더 얻으려고 판을 60분까지 이어 돌렸다(30분까지는 step60의 판과 같다). 세계 끝에 닿은 판은 더 쓰러지지 않는다.
- 3분을 도는 봇은 어느 저장이든 「보통」의 움직임과 고르기다. 「처음·거리」는 저장을 얻은 판의 봇이다.
- 저장마다 난수 셋(모든 저장에 같은 셋)으로 돌려 가운데 값을 그 저장의 값으로 삼았다. 표는 그 값들의 가운데 값(가장 작은 값~가장 큰 값)이다. 「넘어간 판」은 셋 가운데 둘 넘게 넘어간 저장의 수이고, 「넘어간 때」는 그런 저장끼리의 값이라 못 넘어간 저장은 빠져 있다.
- 넘어간 뒤로는 저장마다 다른 땅을 걸으므로, 잡은 수와 쓰러진 수보다 넘어간 때와 「넘어가기 전에 쓰러진 수」로 견준다. 씨앗이 적어 작은 차이는 읽지 않는다.
- 검사: ${Object.entries(out.검사).map(([k, v]) => `${k} ${v}`).join(', ')}.

${extra}
## 저장 사이의 차이 (같은 씨앗끼리)

1 → 2번은 한 번, 나머지는 두 번 더 쓰러진 사이의 차이다.

${stepT}
${md}`)
console.log(md)
