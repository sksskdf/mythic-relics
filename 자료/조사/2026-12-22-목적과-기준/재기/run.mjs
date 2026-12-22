// 다시 돌리기: node test-results/measure-1222/run.mjs [단계…]   (저장소 뿌리에서, npm run setup 뒤)
// 단계: play(봇 판 24개 · 1280×720 화면 값) check(감싸지 않은 판과 대조) base(봇 판 24개 · 시뮬 기본값) god3 · god6(신마다의 세기: 3 · 6 지역) sights(큰 볼거리의 자리: 빌드를 먼저) world(배치 · 예고 시간) report(집계)
// 안 적으면 모두 차례로 돌린다. 단계마다 out/<단계>.json 에 남기고, report 가 그것들로 result.json · report.md 를 쓴다.
import { spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const node = (...a) => { if (spawnSync(process.execPath, a, { cwd: here, stdio: 'inherit' }).status) process.exit(1) }
const want = process.argv.slice(2)
const on = (k) => !want.length || want.includes(k)
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
const BOTS = ['보통', '아무거나', '안 합침']
/** 신마다의 세기를 재는 두 조건: 실제 판에서 3 · 6 지역에 들어설 때의 중앙값(레벨 15, 전투력 처음의 7.6 · 79배)에 가깝게 */
const ARENAS = [
  { region: 3, level: 15, stars: 2, upg: { str: 6, vit: 6, agi: 6 }, seconds: 180 },
  { region: 6, level: 15, stars: 5, upg: { str: 20, vit: 20, agi: 15 }, seconds: 180 },
]
if (want.some((k) => !['report', 'more', 'step60', 'latemd', 'seeds24', 'awakemd'].includes(k)) || !want.length) {
  node('patch.mjs')
  node('build.mjs', 'worker.ts', 'out/worker.mjs')
}
const { pool } = await import('./pool.mjs')
const stage = async (k, f) => {
  if (!on(k)) return
  const t = Date.now()
  writeFileSync(join(here, `out/${k}.json`), JSON.stringify(await f()))
  console.log(k, Math.round((Date.now() - t) / 1000) + '초')
}
const plays = (sc) => pool(SEEDS.flatMap((s) => BOTS.map((b) => ({ fn: 'play', args: [b, s, 30, sc] }))))
await stage('play', () => plays('화면'))
await stage('check', async () => {
  const a = JSON.parse(readFileSync(join(here, 'out/play.json')))
  const b = await pool(SEEDS.map((s) => ({ fn: 'plain', args: [s, 30, '화면'] })))
  return SEEDS.map((seed, i) => { const p = a.find((x) => x.bot === '보통' && x.seed === seed).prints; return { seed, minutes: b[i].length, same: p.length === b[i].length && p.every((v, k) => v === b[i][k]) } })
})
await stage('base', () => plays('기본값'))
for (const a of ARENAS)
  await stage(`god${a.region}`, async () => {
    const [gods] = await pool([{ fn: 'godList', args: [] }])
    const jobs = SEEDS.flatMap((s) => [{ fn: 'god', args: [null, false, null, s, a] }, ...gods.flatMap((g) => [true, false].map((f) => ({ fn: 'god', args: [g.id, f, g.pair, s, a] })))])
    return { arena: a, rows: await pool(jobs) }
  })
// 큰 볼거리의 자리는 그림을 그릴 때 정해져서 실제 게임을 띄워 읽는다 (dist/ 가 있어야 한다: npx vite build)
if (on('sights')) node('sights.mjs')
await stage('world', async () => { const [teles, world] = await pool([{ fn: 'telegraphs', args: [] }, { fn: 'world', args: [JSON.parse(readFileSync(join(here, 'out/sights.json')))] }]); return { teles, world } })
// 더 잰 것 (more.md): 이름을 적어야만 돈다. more1(보통 · 처음) more2(거리 · 곁길) more(집계)
const some = (bots) => pool(SEEDS.flatMap((s) => bots.map((b) => ({ fn: 'play', args: [b, s, 30, '화면'] }))))
if (want.includes('more1')) await stage('more1', () => some(['보통', '처음']))
if (want.includes('more2')) await stage('more2', () => some(['거리', '곁길']))
if (want.includes('more')) node('more.mjs')
// 걸음 1/60초로 다시 잰 것 (step60.md): 이름을 적어야만 돈다. press(파고들기) s30(봇 다섯, 1/30초) s60a · s60b(1/60초) check60(감싸지 않은 판과 대조) step60(집계)
const FIVE = ['보통', '처음', '거리', '곁길', '처음·거리']
const five = (hz, seeds) => pool(seeds.flatMap((s) => FIVE.map((b) => ({ fn: 'play', args: [b, s, 30, '화면', hz] }))))
if (want.includes('press')) await stage('press', () => pool(['서 있음', '다가옴', '싸움'].flatMap((how) => [1, 6].flatMap((r) => [68, 78.2, 88.4, 98.6, 108.8, 119, 129.2, 150, 200].flatMap((v) => [30, 60, 120, 144].map((hz) => ({ fn: 'press', args: [how, r, hz, v] })))))))
if (want.includes('s30')) await stage('s30', () => five(30, SEEDS))
if (want.includes('s60a')) await stage('s60a', () => five(60, SEEDS.slice(0, 4)))
if (want.includes('s60b')) await stage('s60b', () => five(60, SEEDS.slice(4)))
if (want.includes('check60')) await stage('check60', () => pool(SEEDS.map((s) => ({ fn: 'plain', args: [s, 30, '화면', 60] }))))
if (want.includes('god60')) await stage('god60', async () => {
  const [gods] = await pool([{ fn: 'godList', args: [] }]), a = ARENAS[1]
  return { arena: a, rows: await pool(SEEDS.flatMap((s) => [{ fn: 'god', args: [null, false, null, s, a, 60] }, ...gods.flatMap((g) => [true, false].map((f) => ({ fn: 'god', args: [g.id, f, g.pair, s, a, 60] })))])) }
})
// 저장만의 힘: 「보통」 판에서 0 · 2 · 4 · 8번 쓰러진 뒤의 저장을 꺼내 셋째 지역에서 3분
if (want.includes('saves')) await stage('saves', async () => {
  const ps = await pool(SEEDS.map((s) => ({ fn: 'play', args: ['보통', s, 30, '화면', 60] })))
  const jobs = ps.flatMap((p) => [0, 2, 4, 8].filter((k) => p.more.saves[k]).map((k) => ({ k, fn: 'hold', args: [p.more.saves[k], p.seed, 180, 60] })))
  const rows = await pool(jobs)
  return { prints: ps.map((p) => p.prints), downs: ps.map((p) => p.downs.length), rows: rows.map((x, i) => ({ k: jobs[i].k, ...x })) }
})
if (want.includes('step60')) node('step60.mjs')
// 저장만의 힘을 6 · 8지역에서 (late.md): lateplay(저장 꺼내기: 8번째 쓰러짐까지 보려고 60분) late(돌리기) latemd(집계)
const KS = [1, 2, 4, 6, 8]
if (want.includes('lateplay')) await stage('lateplay', async () => (await pool(SEEDS.flatMap((s) => ['보통', '처음·거리'].map((b) => ({ fn: 'play', args: [b, s, 60, '화면', 60] }))))).map((p) => ({ bot: p.bot, seed: p.seed, prints: p.prints, downs: p.downs.length, downs30: p.downs.filter((d) => d.t < 1800).length, endT: p.endT, saves: p.more.saves, saveT: p.more.saveT })))
if (want.includes('late')) await stage('late', async () => {
  const ps = JSON.parse(readFileSync(join(here, 'out/lateplay.json')))
  const jobs = ps.flatMap((p) => KS.filter((k) => p.saves[k]).flatMap((k) => [6, 8].flatMap((r) => [0, 1, 2].map((salt) => ({ bot: p.bot, k, at: p.saveT[k], fn: 'hold', args: [p.saves[k], p.seed, 180, 60, r, salt] })))))
  const rows = await pool(jobs)
  return rows.map((x, i) => ({ bot: jobs[i].bot, k: jobs[i].k, at: jobs[i].at, ...x }))
})
if (want.includes('latemd')) node('late.mjs')
// 씨앗 스물넷 (seeds24.md): s24a · s24b · s24c(씨앗 1~8 · 9~16 · 17~24, 봇 다섯) check24(감싸지 않은 판과 대조, 씨앗 9~24) seeds24(집계)
for (const [k, from] of [['s24a', 1], ['s24b', 9], ['s24c', 17]]) if (want.includes(k)) await stage(k, () => five(60, SEEDS.map((s) => s + from - 1)))
if (want.includes('check24')) await stage('check24', () => pool(SEEDS.flatMap((s) => [s + 8, s + 16]).map((s) => ({ fn: 'plain', args: [s, 30, '화면', 60] }))).then((x) => x.map((prints, i) => ({ seed: SEEDS.flatMap((s) => [s + 8, s + 16])[i], prints }))))
if (want.includes('seeds24')) node('seeds24.mjs')
// 각성을 푼 신 견줌(godfree → god-awake.md) · 가만히 서 있는 봇(still → still.md) · awakemd(둘의 집계)
if (want.includes('godfree')) await stage('godfree', async () => {
  const [gods] = await pool([{ fn: 'godList', args: [] }]), a = ARENAS[1]
  return { arena: a, rows: await pool(SEEDS.flatMap((s) => [{ fn: 'god', args: [null, false, null, s, a, 60, true] }, ...gods.flatMap((g) => [true, false].map((f) => ({ fn: 'god', args: [g.id, f, g.pair, s, a, 60, true] })))])) }
})
if (want.includes('still')) await stage('still', () => pool(SEEDS.flatMap((s) => ['길', '수호자'].flatMap((w) => [1, 4, 7].flatMap((r) => [true, false].map((off) => ({ fn: 'still', args: [w, r, s, off] })))))))
if (want.includes('awakemd')) node('awake.mjs')
if (on('report')) node('report.mjs')
