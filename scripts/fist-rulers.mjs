// 성장의 바탕(#344)을 화면 없이 여러 판 돌려 잰다: 빈손의 표, 떼가 제대로 오나, 자 셋을 믿을 수 있나, 한 걸음의 셈.
//   node scripts/fist-rulers.mjs <맨손|떼|자|걸음> [일꾼 수, 안 적으면 2] [결과를 한 줄에 한 판씩 적을 파일]
// 자는 씨앗 24개씩 네 묶음을 돌려 가운데 값이 얼마나 흔들리는지 본다. 걸음은 빠르기를 재는 것이라 늘 하나씩 돌린다.
// 판을 도는 코드는 tests/fist-run.ts 에 있다. 시간은 걸음 말고는 모두 규칙의 시간이다
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const RULERS = { 떼: 'crowd', 덩치: 'brute' }
const FISTS = { 빈손: {}, '피해 두 배': { power: 2 }, '닿는 거리 66': { reach: 66 } }

if (!isMainThread) {
  const run = await import(workerData)
  const tables = run.HORDES
  const DO = {
    맨손: ({ seed, size, walk }) => run.bare(seed, walk, size),
    떼: ({ seed, size, walk, table }) => {
      const { comes, ...r } = run.sent(seed, tables[table], walk, size)
      return { ...r, comes: comes.length, late: comes.filter((t) => t === Infinity).length }
    },
    자: ({ seed, ruler, fist, walk, table }) => (table ? run.round(seed, tables[table], FISTS[fist], walk) : run[RULERS[ruler]](seed, FISTS[fist], walk)),
    걸음: ({ seed, table }) => run.pace(seed, table ? tables[table] : null),
  }
  parentPort.on('message', (job) => parentPort.postMessage({ ...job, out: DO[job.what](job) }))
} else {
  const { build } = await import('vite')
  const [what, workers = '2', file] = process.argv.slice(2)
  const dir = 'test-results/fist-rulers'
  mkdirSync(dir, { recursive: true })
  await build({ configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'tests/fist-run.ts', outDir: dir, emptyOutDir: false, rollupOptions: { output: { entryFileNames: 'run.mjs' } } } })
  const url = pathToFileURL(`${dir}/run.mjs`).href

  const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1)
  const cross = (...lists) => lists.reduce((a, l) => a.flatMap((x) => l.map((y) => ({ ...x, ...y }))), [{ what }])
  const of = (key, list) => list.map((v) => ({ [key]: v }))
  const SIZE = of('size', ['컴퓨터', '휴대폰'])
  const JOBS = {
    맨손: () => cross(of('walk', ['봇', '화살표', '멈칫']), SIZE, of('seed', seeds(24))),
    떼: () => cross(of('table', ['one', 'two']), of('walk', ['봇', '화살표']), SIZE, of('seed', seeds(24))),
    자: () => [
      ...cross(of('ruler', ['떼', '덩치']), of('fist', Object.keys(FISTS)), of('walk', ['봇', '화살표']), of('seed', seeds(96))),
      ...cross([{ ruler: '한 판', fist: '빈손' }], of('table', ['one', 'two']), of('walk', ['봇', '화살표']), of('seed', seeds(96))),
    ],
    걸음: () => cross(of('table', [null, 'one', 'two']), of('seed', seeds(3))),
  }
  if (!JOBS[what]) throw new Error('맨손 · 떼 · 자 · 걸음 가운데 하나를 적는다')
  const jobs = JOBS[what]()
  const rows = []
  await Promise.all(Array.from({ length: what === '걸음' ? 1 : Number(workers) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: url })
    const next = () => (jobs.length ? w.postMessage(jobs.shift()) : void w.terminate().then(done))
    w.on('message', (row) => {
      rows.push(row)
      next()
    })
    w.on('error', fail)
    next()
  })))
  rows.sort((a, b) => a.seed - b.seed)
  if (file) writeFileSync(file, rows.map((r) => `${JSON.stringify(r)}\n`).join(''))

  const mid = (v) => {
    const s = [...v].sort((a, b) => a - b)
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN
  }
  const sum = (v) => v.reduce((a, b) => a + b, 0)
  const pct = (v) => `${(v * 100).toFixed(1)}%`
  const groups = (...keys) => Map.groupBy(rows, (r) => keys.map((k) => r[k]).filter(Boolean).join(' · '))
  if (what === '맨손')
    for (const [name, list] of groups('walk', 'size')) {
      const o = list.map((r) => r.out)
      const min = (k) => mid(o.map((r) => (r[k] / r.sec) * 60)).toFixed(1)
      console.log(`${name}: 한 주먹에 ${mid(o.map((r) => r.hits / r.fists)).toFixed(2)}마리, 만난 것의 ${pct(mid(o.map((r) => r.kills / r.met)))}를 잡음, 1분에 만남 ${min('met')} 잡음 ${min('kills')} 주먹 ${min('fists')}, 1분에 체력 ${pct(mid(o.map((r) => (r.lost / r.sec) * 60)))}를 잃음, 채우지 않았으면 쓰러졌을 판 ${o.filter((r) => r.falls).length}/${o.length}`)
    }
  if (what === '떼')
    for (const [name, list] of groups('table', 'walk', 'size')) {
      const o = list.map((r) => r.out)
      const odd = list.filter((r) => r.out.pops.length || r.out.trial || r.out.stages < 5 || r.out.blank > 3)
      console.log(`${name}: 끝까지 ${o.filter((r) => r.stages === 5).length}/${o.length}, 갑자기 나타난 것 ${sum(o.map((r) => r.pops.length))}, 곁의 가장 많은 수 ${Math.max(...o.map((r) => r.near))}, 10초 안에 온 것 ${pct(1 - sum(o.map((r) => r.late)) / sum(o.map((r) => r.comes)))}, 안 보인 가장 긴 시간 ${Math.max(...o.map((r) => r.blank)).toFixed(1)}초, 가운데 값 ${mid(o.map((r) => r.sec)).toFixed(0)}초 · ${mid(o.map((r) => r.fists))}주먹, 유적이나 신단이 열린 판 ${o.filter((r) => r.trial).length}, 채우지 않았으면 쓰러졌을 판 ${o.filter((r) => r.falls).length}`)
      if (odd.length) console.log(`  볼 판: ${odd.map((r) => `씨앗 ${r.seed} (단계 ${r.out.stages}, 안 보임 ${r.out.blank.toFixed(1)}초${r.out.trial ? ', 유적이나 신단' : ''}${r.out.pops.length ? `, ${r.out.pops[0]}` : ''})`).join(' / ')}`)
    }
  if (what === '자')
    for (const [name, list] of groups('ruler', 'table', 'fist', 'walk')) {
      const whole = (r) => (r.table ? { fists: sum(r.out.map((c) => c.fists)), sec: sum(r.out.map((c) => c.sec)), lost: sum(r.out.map((c) => c.lost)) } : r.out)
      const done = list.filter((r) => r.out)
      const part = (k) => {
        const four = [0, 1, 2, 3].map((q) => mid(done.filter((r) => Math.floor((r.seed - 1) / 24) === q).map((r) => whole(r)[k])))
        return `${mid(done.map((r) => whole(r)[k])).toFixed(k === 'fists' ? 1 : 2)} (네 묶음 ${four.map((v) => v.toFixed(k === 'fists' ? 1 : 2)).join(' ')}, 벌어짐 ${pct((Math.max(...four) - Math.min(...four)) / Math.min(...four))})`
      }
      console.log(`${name}: 주먹 ${part('fists')} · 초 ${part('sec')} · 잃은 체력 ${part('lost')}${done.length < list.length ? ` · 못 끝낸 판 ${list.length - done.length}` : ''}`)
      if (list[0].table) console.log(`  단계마다 주먹 ${[0, 1, 2, 3, 4].map((s) => mid(done.map((r) => r.out[s].fists))).join(' · ')}`)
    }
  if (what === '걸음')
    for (const [name, list] of groups('table')) {
      const all = list.flatMap((r) => r.out)
      // 가장 붐비는 때: 산 적이 많은 쪽의 열에 하나
      const busy = all.sort((a, b) => b[0] - a[0]).slice(0, Math.ceil(all.length / 10))
      const ms = busy.map((v) => v[1]).sort((a, b) => a - b)
      console.log(`${name || '지금 데모'}: 산 적 ${busy.at(-1)[0]}에서 ${busy[0][0]}마리일 때 한 걸음에 가운데 ${mid(ms).toFixed(2)}ms, 느린 1% ${ms[Math.floor(ms.length * 0.99)].toFixed(2)}ms (${busy.length}걸음)`)
    }
}
