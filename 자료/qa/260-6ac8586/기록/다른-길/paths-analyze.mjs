// 검증 #260: paths.json 을 읽어 길마다 확인할 것을 늘어놓는다. 제단은 흔든 판에서 흔들지 않은 판을 프레임마다 빼 흔들림만 남긴다.
import { readFileSync } from 'node:fs'
const rg = (a) => (a.length ? +(Math.max(...a) - Math.min(...a)).toFixed(2) : null)
for (const dir of process.argv.slice(2)) {
  const J = JSON.parse(readFileSync(`${dir}/paths.json`, 'utf8'))
  const C = J.cases
  console.log(`\n== ${dir} (${J.size}, ${J.dist.includes('before') ? '고치기 전' : '고친 뒤'})`)
  const errs = Object.values(C).filter((c) => c.error || c.errors?.length || c.otherEvents?.length).map((c) => `${c.case}: ${c.error ?? ''} ${JSON.stringify(c.errors ?? [])} ${JSON.stringify(c.otherEvents ?? [])}`)
  console.log(`  오류 · 페이지 오류 · 다른 사건: ${errs.length ? errs.join(' / ') : '없음'}`)
  const f = C.fuseChain
  if (f && !f.error) {
    console.log(`  fuseChain: 첫 카드 ${f.firstOpen.cards}장(합성 가능 ${f.firstOpen.fusable}), 누른 뒤 ${f.afterClick.screen} 클래스 ${f.afterClick.classes}, fuse 사건 프레임 ${f.fuseEventFrames} → 둘째 카드가 뜬 프레임 ${f.secondOpenFrame}(${f.secondOpenScreen}), sameFrame ${f.sameFrame}, 30프레임 모두 pick ${f.allPick}, 둘째 카드 ${f.secondCards.length}장`)
    console.log(`    첫 카드 30 ${f.ranges.first30.x}/${f.ranges.first30.y}  둘째 카드 30 ${f.ranges.second30.x}/${f.ranges.second30.y}  (둘째 카드 첫 프레임 off ${f.secondFrames[0].off.x},${f.secondFrames[0].off.y})`)
    const fr = f.closedFrames
    const firstT = fr.findIndex((r, i) => i > 0 && r.t !== fr[0].t)
    console.log(`    둘째 카드를 고른 뒤(세계) 1-10 ${f.ranges.closed1_10.x}/${f.ranges.closed1_10.y}  21-30 ${f.ranges.closed21_30.x}/${f.ranges.closed21_30.y}  (fuse 사건 ${f.afterSecondFuse}, 세계 시각이 다시 흐른 프레임 ${firstT + 1}째, 마지막 off ${fr[29].off.x},${fr[29].off.y})`)
  } else if (f) console.log(`  fuseChain 오류: ${f.error}`)
  for (const k of ['autoPause', 'hudPause', 'hudBuild', 'keyPause']) {
    const c = C[k]
    if (!c || c.error) { console.log(`  ${k} 오류: ${c?.error}`); continue }
    const scr = [...new Set(c.open.map((r) => r.screen))].join(',')
    console.log(`  ${k.padEnd(9)} 흔든 프레임 off ${c.shakeOff.x},${c.shakeOff.y}  열기 ${c.openBy ?? ''}${c.screenAfterHide ? `(숨김 뒤 ${c.screenAfterHide})` : ''} 화면 ${scr}  창 30 ${c.ranges.open30.x}/${c.ranges.open30.y}  닫기 ${c.closeBy ?? 'Escape'}  닫은 뒤 10 ${c.ranges.closed10.x}/${c.ranges.closed10.y}  30 ${c.ranges.closed30.x}/${c.ranges.closed30.y}  drift ${c.camDrift.x}/${c.camDrift.y}`)
  }
  const s = C.shrine, t = C.shrineStill
  if (s && t && !s.error && !t.error) {
    console.log(`  shrine: 제단 앞 ${s.atAltar} 단추 보임 ${s.altarBtnShown} 열기 ${s.openBy} 화면 ${s.screenOpen} 창 ${s.altarUi} 60프레임 모두 world ${s.allWorld}  흔든 프레임 off ${s.shakeOff.x},${s.shakeOff.y}  자리(흔든 판 ${s.rest.x},${s.rest.y} / 대조 ${t.rest.x},${t.rest.y})`)
    // 카메라는 lean 으로 옮겨 가므로, 흔든 판 − 대조 판 (같은 열린 뒤 프레임끼리, 쉬는 자리 차를 뺀다)
    const d = s.open.map((r, i) => ({ x: +((r.x - s.rest.x) - (t.open[i].x - t.rest.x)).toFixed(2), y: +((r.y - s.rest.y) - (t.open[i].y - t.rest.y)).toFixed(2) }))
    const win = (a, b) => `${rg(d.slice(a, b).map((v) => v.x))}/${rg(d.slice(a, b).map((v) => v.y))}`
    const lastNZ = d.reduce((m, v, i) => (v.x || v.y ? i + 1 : m), 0)
    console.log(`    흔들림만(차): 1-10 ${win(0, 10)}  11-20 ${win(10, 20)}  21-30 ${win(20, 30)}  31-60 ${win(30, 60)}  마지막으로 0이 아닌 프레임 ${lastNZ}째`)
    console.log(`    차 앞 24프레임: ${d.slice(0, 24).map((v) => `${v.x},${v.y}`).join(' ')}`)
  } else console.log(`  shrine 오류: ${s?.error} / ${t?.error}`)
}
