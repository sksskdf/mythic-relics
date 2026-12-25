// 밤숲 데모의 끝에서 사슴뿔 현자와 싸우는 것을 화면 없이 여러 판 돌려, 얼마나 걸리고 얼마나 쓰러지는지 잰다.
//   node scripts/sage-fight.mjs [1-24] [결과를 한 줄에 한 판씩 적을 파일]
// 씨앗마다 처음(곰)부터 끝 화면까지 간다. 화살표만 따라가는 사람과 곁에 서 있기만 하는 사람은 유물을 봇처럼 고르는 것과 아무거나 고르는 것 둘 다 돈다.
// 배수(src/look3d/start.ts 의 LORD)나 토르의 힘을 바꾸면 이것으로 다시 잰다. 시간은 모두 규칙의 시간이다. 스물네 판에 3분쯤 걸린다
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

if (!isMainThread) {
  const { whole } = await import(workerData)
  parentPort.on('message', ([seed, size, name, pick]) => parentPort.postMessage(whole(seed, size, name, pick, { once: name === '서기' })))
} else {
  const { build } = await import('vite')
  const [seeds = '1-24', out] = process.argv.slice(2)
  const [from, to] = seeds.split('-').map(Number)
  const dir = 'test-results/sage-fight'
  mkdirSync(dir, { recursive: true })
  await build({ configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'tests/sage-run.ts', outDir: dir, emptyOutDir: false, rollupOptions: { output: { entryFileNames: 'run.mjs' } } } })
  const file = pathToFileURL(`${dir}/run.mjs`).href

  const WHO = [['봇', '봇처럼'], ['화살표', '봇처럼'], ['화살표', '아무거나'], ['서기', '봇처럼'], ['서기', '아무거나']]
  const jobs = []
  for (let seed = from; seed <= to; seed++) for (const size of ['컴퓨터', '휴대폰']) for (const who of WHO) jobs.push([seed, size, ...who])
  const rows = []
  // 다른 일이 함께 도는 컴퓨터라 처리기를 다 쓰지 않는다
  await Promise.all(Array.from({ length: Math.min(6, availableParallelism() - 2) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: file })
    const next = () => (jobs.length ? w.postMessage(jobs.shift()) : void w.terminate().then(done))
    w.on('message', (row) => {
      rows.push(row)
      next()
    })
    w.on('error', fail)
    next()
  })))
  if (out) writeFileSync(out, rows.map((r) => `${JSON.stringify(r)}\n`).join(''))

  const mid = (v) => {
    const s = [...v].sort((a, b) => a - b)
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN
  }
  for (const [name, pick] of WHO)
    for (const size of ['컴퓨터', '휴대폰']) {
      const mine = rows.filter((r) => r.name === name && r.pick === pick && r.size === size)
      const won = mine.flatMap((r) => r.fights.slice(0, 1)).filter((f) => f.end === 'won').map((f) => f.sec)
      const lost = mine.filter((r) => r.fights[0]?.end === 'fell').length
      const ended = mine.filter((r) => r.over === 'thor')
      const tries = [...Map.groupBy(ended, (r) => r.tries)].sort((a, b) => a[0] - b[0]).map(([n, l]) => `${n}번째 ${l.length}`)
      console.log(`${name} (${pick}) ${size}: 첫 싸움에 쓰러진 판 ${lost}/${mine.length} · 이긴 첫 싸움 가운데 ${mid(won).toFixed(1)}초${won.length ? ` (${Math.min(...won)}~${Math.max(...won)})` : ''}${name === '서기' ? '' : ` · 이긴 판 ${ended.length}/${mine.length} (${tries.join(' · ')}) · 현자를 만난 때 ${mid(mine.map((r) => r.met)).toFixed(0)}초, 끝까지 ${mid(ended.map((r) => r.real)).toFixed(0)}초 (가장 늦은 판 ${Math.max(...ended.map((r) => r.real))}초)`}`)
      const odd = mine.filter((r) => !r.fights.length)
      if (odd.length) console.log(`  현자를 만나지 못한 판: ${odd.map((r) => `씨앗 ${r.seed} ${r.over}`).join(', ')}`)
    }
}
