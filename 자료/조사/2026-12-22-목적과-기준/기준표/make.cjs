// node make.cjs : 명제.cjs 하나에서 사용자가 볼 쪽(기준표.html) · 판정자에게 줄 글(판정자에게/명제.md) · 표만 볼 사람에게 줄 글(읽는-사람에게/표.md) · 전체 글(명제-전체.md)을 만든다
const fs = require('fs'), path = require('path'), m = require('./명제.cjs'), at = (...p) => path.join(__dirname, ...p)
const all = m.groups.flatMap((g) => g.items), n = (v) => all.filter((i) => i.v === v).length
// ----- 글 -----
const words = '## 낱말\n\n' + m.words.map(([a, b]) => `- **${a}**: ${b}`).join('\n') + '\n', rules = '## 가리는 법\n\n' + m.rules.map((r) => '- ' + r).join('\n') + '\n'
const body = (f) => m.groups.map((g) => `\n## ${g.id}. ${g.name}\n` + g.items.map(f).join('')).join('')
const base = (i) => `\n### ${i.id}\n\n${i.s}\n\n- 이러면 거짓: ${i.no}\n- 재는 법: ${i.how}\n`
for (const d of ['판정자에게/자료', '읽는-사람에게']) fs.mkdirSync(at(d), { recursive: true })
fs.writeFileSync(at('판정자에게/명제.md'), `# ${m.title}\n\n${words}\n${rules}${body(base)}`)
fs.writeFileSync(at('읽는-사람에게/표.md'), `# ${m.title}\n\n${words}${m.groups.map((g) => `\n## ${g.id}. ${g.name}\n\n` + g.items.map((i) => `- ${i.id} ${i.s}\n`).join('')).join('')}`)
fs.writeFileSync(at('명제-전체.md'), `# ${m.title}\n\n참 ${n('참')} · 거짓 ${n('거짓')} · 안 잼 ${n('안 잼')}\n\n${words}\n${rules}${body((i) => base(i) + `- 숫자의 까닭 [${i.src}]: ${i.why}\n- 지금: ${i.v}. ${i.ev}\n`)}`)
// ----- 쪽 -----
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const K = { 참: ['p', '○'], 거짓: ['f', '×'], '안 잼': ['n', '?'] }
const chip = (v) => `<b class="v ${K[v][0]}"><i aria-hidden="true">${K[v][1]}</i>${v}</b>`
const row = (i) => `<details><summary><span class="id">${i.id}</span><span class="s">${esc(i.s)}</span>${chip(i.v)}<span class="ev">${esc(i.ev)}</span></summary>
<dl><dt>이러면 거짓</dt><dd>${esc(i.no)}</dd><dt>재는 법</dt><dd>${esc(i.how)}</dd><dt>숫자의 까닭</dt><dd>${esc(i.why)} <small>[${esc(i.src)}]</small></dd></dl></details>`
fs.writeFileSync(at('기준표.html'), `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>목적과 기준표</title>
<meta name="claude:search" content="게임이 목적을 이루었는지 참과 거짓으로 가리는 기준표. 목적 넷과 기본 하나 아래에 문장 스물세 줄이 있고, 줄마다 지금 답과 잰 값이 보인다. 줄을 누르면 거짓이 되는 때, 재는 법, 숫자의 까닭이 펼쳐진다. 위에 짙은 남색 띠가 있는 표 한 장이다.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#0c1430);--ink:light-dark(#111a3d,#eef2ff);--dim:light-dark(#4a5480,#aab5dd);--line:light-dark(#d5dbef,#2b3970);--soft:light-dark(#f3f6fd,#131e45);--good:light-dark(#08745d,#4be3b5);--bad:light-dark(#c21a56,#ff8db0);--night:#14224f}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.36 "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
h1,h2,p,dl,dd,ul{margin:0}
.w{max-width:1248px;margin:auto;padding-inline:16px}
header{background:var(--night);color:#fff;padding-block:14px}
header .w{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:10px 36px;align-items:center}
h1{font-size:24px;line-height:1.3;text-wrap:balance}
.sum{margin-top:8px;color:#dfe6ff}
.words{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1px 12px;font-size:14px;line-height:1.38}
.words dt{color:#45e0b2;font-weight:700;white-space:nowrap}
h2{font-size:16px;line-height:1.3;margin:8px 0 2px}h2 span{color:var(--good);margin-inline-end:8px}
details{border-top:1px solid var(--line)}
summary{display:grid;grid-template-columns:28px minmax(0,1fr) 62px minmax(0,348px);gap:0 10px;padding:2px 0;cursor:pointer;list-style:none;align-items:start}
summary::-webkit-details-marker{display:none}
summary:hover,details[open]{background:var(--soft)}
summary:focus-visible{outline:2px solid var(--good);outline-offset:-2px}
.id{color:var(--dim);font-size:13px;line-height:20px}
.ev{color:var(--dim);font-size:14px;line-height:20px}
.v{font-size:14px;white-space:nowrap;display:flex;gap:5px;align-items:center;line-height:21px}
.v i{font-style:normal;width:17px;height:17px;display:grid;place-items:center;font-size:13px;line-height:1}
.v.p{color:var(--good)}.v.f{color:var(--bad)}.v.n{color:var(--dim)}
.p i{background:#45e0b2;color:#06261e}.f i{background:#c21a56;color:#fff}.n i{box-shadow:inset 0 0 0 1.5px var(--dim)}
details dl{display:grid;grid-template-columns:86px minmax(0,1fr);gap:4px 12px;padding:4px 16px 12px 42px;font-size:14px}
details dt{color:var(--dim)}small{color:var(--dim);font-size:13px}
footer{margin-top:20px;background:var(--soft);padding-block:14px 30px;font-size:14px}
footer h2{margin-top:0}footer ul{padding-inline-start:18px;display:grid;gap:3px}footer p{margin-top:10px}
@media(max-width:760px){.w{padding-inline:16px}header .w{grid-template-columns:minmax(0,1fr)}h1{font-size:22px}
summary{grid-template-columns:34px minmax(0,1fr);gap:2px 6px;padding:8px 0}.s{grid-column:1/-1;grid-row:2}.v{grid-row:1;grid-column:2;justify-self:end}.ev{grid-column:1/-1}
details dl{grid-template-columns:minmax(0,1fr);gap:1px;padding:2px 10px 12px}details dd{margin-bottom:6px}}
</style></head><body>
<header><div class="w"><div><h1>${esc(m.title)}</h1>
<p class="sum">아래 문장이 모두 참이면 이 목적을 이룬 것이다. 지금은 참 ${n('참')}, 거짓 ${n('거짓')}, 안 잼 ${n('안 잼')}. 줄을 누르면 재는 법과 까닭이 나온다.</p></div>
<dl class="words">${m.words.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div></header>
<main class="w">
${m.groups.map((g) => `<section><h2><span>${g.id}</span>${esc(g.name)}</h2>\n${g.items.map(row).join('\n')}</section>`).join('\n')}
</main>
<footer><div class="w"><h2>가리는 법</h2><ul>${m.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${m.checked ? `<p>${esc(m.checked)}</p>` : ''}
<p>숫자는 앞선 측정과 게임 규칙에서 왔다. 참고작의 사실은 대부분 이용자가 만든 위키와 평론에서 왔다.</p></div></footer>
</body></html>
`)
console.log('줄', all.length, '참', n('참'), '거짓', n('거짓'), '안 잼', n('안 잼'), '| 문장 글자 수', all.map((i) => i.id + ':' + i.s.length).join(' '))
