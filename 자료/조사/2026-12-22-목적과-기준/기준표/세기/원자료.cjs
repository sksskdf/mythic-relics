// 판정자에게 줄 「플레이에서 잰 값」을 만든다 (좋다 · 나쁘다 없이).   node 세기/원자료.cjs <measure-1222 폴더> <쓸 파일>
const fs = require('fs'), cp = require('child_process'), path = require('path'), D = process.argv[2] + '/', J = (f) => JSON.parse(fs.readFileSync(D + 'out/' + f + '.json'))
const med = (a) => { a = [...a].sort((x, y) => x - y); const n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : null }
const N = { 보통: '짝을 앎 · 붙어 싸움', 거리: '짝을 앎 · 떨어져 싸움', 처음: '아무거나 · 붙어 싸움', '처음·거리': '아무거나 · 떨어져 싸움' }, B = Object.keys(N)
const run = (f) => cp.execFileSync('node', [path.join(__dirname, f), process.argv[2]], { encoding: 'utf8' })
const A = run('again.cjs'), a = JSON.parse(A.slice(0, A.lastIndexOf('}') + 1)), a2 = run('again2.cjs').split('\n')
const old = ['s24a', 's24b', 's24c'].flatMap(J), c24 = J('c24'), g4 = J('god4').rows
const { empty, busy } = require('./again3.cjs')
let o = `# 플레이에서 잰 값\n\n게임 커밋 34698a8 · 봇마다 24판 · 한 판은 30분. 좋다 · 나쁘다는 적지 않는다. 봇은 게임을 고치기 전부터 정해 둔 한 판본이다.\n`
const T = (h, r) => `\n| ${h.join(' | ')} |\n|${h.map(() => ' --- |').join('')}\n${r.map((x) => `| ${x.join(' | ')} |`).join('\n')}\n`
o += `\n## 가. 쓰러져서 끝난 목숨\n` + T(['봇', '끝난 목숨', '신이 된 것', '신이 되어 60초 넘게 싸운 것'], B.map((b) => [N[b], a[b]['1-1'].끝난목숨, a[b]['1-1'].신, a[b]['1-1'].신60초]))
o += `\n## 나. 신이 된 목숨만 차례로 늘어놓고 처음 된 신을 견준 것\n` + T(['봇', '앞의 두 번과 모두 다른 것 / 견준 것', '바로 앞과 다른 것 / 견준 것'], B.map((b) => [N[b], a[b]['1-5'].앞의둘과다름, a[b]['1-5'].바로앞과다름]))
const nm = { thor: '토르', odin: '오딘', loki: '로키', athena: '아테나', poseidon: '포세이돈', twins: '쌍둥이 신', hades: '하데스', hephaestus: '헤파이스토스', zeus: '제우스', hermes: '헤르메스', freyja: '프레이야', valkyrie: '발키리' }
o += `\n## 다. 신마다의 싸움\n\n6지역에서 3분, 씨앗 여덟. 합친 쪽과 합치지 않은 쪽의 레벨 · 유물은 같다(두 유물 4단계: 신의 불씨를 쓰면 합칠 수 있는 가장 낮은 단계). 붙어 싸우는 봇 하나. 잡은 수는 여덟 번의 한가운데, 쓰러진 횟수는 여덟 번을 더한 것이다.\n` +
  T(['신', '잡은 수: 합침', '합치지 않음', '나눈 값', '쓰러진 횟수: 합침', '합치지 않음'], Object.keys(nm).map((g) => { const f = g4.filter((x) => x.id === g && x.fused), u = g4.filter((x) => x.id === g && !x.fused), s = (x) => x.reduce((t, q) => t + q.deaths, 0), p = med(f.map((x) => x.kills)), q = med(u.map((x) => x.kills)); return [nm[g], p, q, (p / q).toFixed(2), s(f), s(u)] }))
const wall = (r) => { const w = r.fights.filter((f) => f.end === '이김').map((f) => ({ r: f.r, t: f.t0 + f.dt })), e = w.find((x) => x.r === 10)?.t ?? 1800, t = [0, ...w.map((x) => x.t).filter((x) => x <= e), e]; return Math.max(...t.slice(1).map((x, i) => x - t[i])) / 60 }
o += `\n## 라. 새 수호자를 이긴 때와 때 사이가 가장 벌어진 곳(분)\n\n판의 시작부터 첫 승리까지, 마지막 승리부터 판의 끝까지를 넣었다. 열째 수호자를 이긴 판은 거기까지만 본다.\n` + T(['봇', '한가운데', '10분을 넘지 않은 판'], B.map((b) => { const w = old.filter((r) => r.bot === b).map(wall); return [N[b], med(w).toFixed(1), w.filter((x) => x <= 10).length + '/' + w.length] }))
o += `\n## 마. 쓰러져 레벨 1로 다시 시작한 목숨이 지역 하나를 지나는 데 걸린 시간\n\n입구 성소부터 수호자의 터까지. 같은 성소에서 다시 시작한 바로 앞의 목숨과 견준다. 가다가 쓰러진 것은 늦은 것으로 셌고, 두 번 다 걷는 시간의 1.2배 안인 것은 뺐다.\n` + T(['봇', '빨라진 것 / 견준 것', '걸린 시간 ÷ 지난번(한가운데)'], B.map((b) => { const l = a2.find((x) => x.startsWith(b + ' |')); return [N[b], l.match(/빨라짐 (\S+)/)[1], l.match(/지난번 (\S+)/)[1]] }))
const side = old.filter((r) => r.bot === '곁길'), won = side.map((r) => ({ f: r.fights.find((f) => f.r === 10 && f.end === '이김' && f.life === 1) })).filter((x) => x.f)
o += `\n## 바. 짝을 알고 곁길까지 다 들르는 봇\n\n첫 목숨에 열째 수호자까지 이긴 판: ${won.length}/${side.length}. 그 판들이 걸린 시간의 한가운데 ${(med(won.map((x) => x.f.t0 + x.f.dt)) / 60).toFixed(1)}분.\n`
o += `\n## 사. 아무것도 얻지 못하고 보낸 1분이 한 판에 몇 번인가\n\n얻는 것: 유물(단계가 오른 것도) · 합치기 · 승천 · 각성 · 얻자마자 바로 찬 더 나은 장비 · 처음 밟는 지역 · 처음 이긴 수호자. 레벨은 세지 않는다. 긴 틈은 1분마다 한 번으로 셌다. 수호자와 싸우는 동안은 시계를 멈췄다. 열째 수호자를 이긴 뒤는 보지 않는다.\n` + T(['봇', '한가운데', '세 번 이하인 판', '판마다의 횟수'], B.map((b) => { const n = c24.filter((r) => r.bot === b).map((r) => empty(r)).sort((x, y) => x - y); return [N[b], med(n), n.filter((x) => x <= 3).length + '/' + n.length, n.join(' ')] }))
o += `\n## 아. 가장 잦은 10분에 고르는 창이 떠서 게임이 멈춘 횟수\n\n유물 · 합치기 · 승천 · 갈림길 창을 모두, 잇따라 고른 것도 하나씩 셌다. 알림이나 연출로 멈춘 것은 넣지 않았다.\n` + T(['봇', '한가운데', '가장 적은 판', '가장 많은 판'], B.map((b) => { const w = old.filter((r) => r.bot === b).map(busy); return [N[b], med(w), Math.min(...w), Math.max(...w)] }))
o += `\n## 자. 쓰러진 때부터 다시 적을 때릴 때까지(초)\n\n모두 96판. 쓰러지고 나서 몇 초 안에 판의 30분이 끝나 다시 때리는 것을 못 본 것이 하나 있다.\n` + T(['봇', '쓰러진 횟수', '한가운데', '가장 늦은 것'], B.map((b) => [N[b], a[b]['3-4'].수, a[b]['3-4'].한가운데, a[b]['3-4'].가장늦은것]))
o += `\n## 차. 처음 이긴 싸움에서 수호자가 터뜨린 공격의 가짓수\n\n수호자의 공격은 저마다 네 가지다. 칸은 「네 가지를 다 터뜨린 싸움 / 이긴 싸움」이다.\n` + T(['봇', ...Array.from({ length: 10 }, (_, i) => i + 1 + '지역')], B.map((b) => [N[b], ...Array.from({ length: 10 }, (_, i) => { const v = c24.filter((r) => r.bot === b).map((r) => { const f = r.fights.find((x) => x.r === i + 1 && x.end === '이김'); return f && r.moves.find((m) => m.r === i + 1 && Math.abs(m.t0 - f.t0) < 0.02) }).filter(Boolean); return v.filter((m) => m.hit.length === 4).length + '/' + v.length })]))
fs.writeFileSync(process.argv[3], o)
