// 성장을 화면 없이 여러 판 돌려 잰다. 판을 도는 코드는 tests/fist-run.ts 에, 돌 판의 목록과 판정은 tests/fist-picks.ts 에 있다.
//
// 1. 바탕 (#344): 빈손의 표, 떼가 제대로 오나, 자 셋을 믿을 수 있나, 한 걸음의 셈. 책이 없는 판이라 값을 바로 찍는다
//   node scripts/fist-rulers.mjs <맨손|떼|자|한 판|걸음> [일꾼 수, 안 적으면 2] [결과를 한 줄에 한 판씩 적을 파일] [한 묶음의 판 수, 안 적으면 24] [첫 씨앗, 안 적으면 1]
// 자는 씨앗 24개씩(고칠 수 있다) 네 묶음을 돌려 가운데 값이 얼마나 흔들리는지 본다. 걸음은 빠르기를 재는 것이라 늘 하나씩, 둘을 번갈아 돌린다.
// 시간은 걸음 말고는 모두 규칙의 시간이다. 파일은 새로 쓰지만, 2의 명령이 남긴 기록은 덮지 않는다
//
// 2. 유물의 값 (#369): #304의 「유물의 값을 재는 법」을 따른다. 값은 파일에만 적고, 화면에는 끝난 판 · 못 끝낸 판 · 걸린 시간만 찍는다
//   node scripts/fist-rulers.mjs <맞추기|빈손|자2|자3|자7|자4|확인> [일꾼 수, 안 적으면 2] [파일, 안 적으면 test-results/fist-rulers/<명령>.jsonl]
//     --첫씨앗 1001  고친 뒤 다시 잴 때. 맞추기는 2001부터이고, 대수를 바꾼 뒤에 한 번 더 볼 때는 2005, 고친 뒤에는 3001이다. 뒤의 둘은 평균을 적기만 한다
//     --표 <파일>    확인에서 보고와 거꾸로가 볼 자 4의 파일. 안 적으면 자4.jsonl. 같은 코드로 돈 것이라야 한다
//     --뺄 <파일>    못 끝낸 까닭이 흠이 아니라서 빼기로 한 판. 멈출지 · 판정할지를 셀 때만 빠지고, 끝까지 간 판은 받지 않는다. 자2 · 자3 · 자7 · 자4 · 확인 · 판정 에 같은 파일을 준다
//                    한 줄에 하나씩 「한 판 · 단계 4 · 봇 · 묠아아묠 · 씨앗 17 | 까닭」. 앞은 「못 끝냈다: 」 뒤에 찍힌 글 그대로다 (「함께」가 없으면 이어 터지는 판)
//     --책 묠묠아아, --단계 4, --씨앗 1, --한도 5  그 책, 그 단계, 앞의 씨앗 몇 개, 몇 초까지만. 못 끝낸 판 하나를 다시 볼 때 쓴다
// 같은 파일로 다시 부르면 남은 판만 돈다. 그사이 코드나 한도가 달라졌으면 돌지 않는다: 한 파일에는 같은 코드로 돈 판만 둔다
//   node scripts/fist-rulers.mjs <훑기|아는답> [일꾼 수, 안 적으면 2] [파일] [--책 묠묠아아] [--한도 5]  재기 앞에 부른다. 훑기는 있어서는 안 되는 것이 0인지, 아는답은 답을 아는 판이 그 답과 같은지만 찍는다. 훑기는 파일을 새로 쓰고, 위의 명령이 남긴 기록은 덮지 않는다
//     --일부러  둘이 살아 있는지 본다. 훑기는 첫 판에서 유물에 맞은 놈을 나에게로 끌어오고, 아는답은 마지막 셈을 하나 틀리게 한다
//   node scripts/fist-rulers.mjs 판정 <파일…> [--첫씨앗 1001] [--빈손 <파일>] [--뺄 <파일>] [--섞은코드]  판이 다 찬 뒤에 한 번 부른다. 유물의 값은 여기서만 보이고, 판정하지 않은 자의 값은 여기서도 안 보인다
//     빈손의 파일(안 적으면 빈손.jsonl)은 나란히 적기만 하므로 <파일…>에 넣지 않는다. 칸마다의 평균은 첫 파일 곁의 칸마다.tsv 에 적는다
//     --섞은코드  돈 코드가 둘 이상이면 값을 하나도 안 내고 멈춘다. 알고 섞었을 때만 준다
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const RULERS = { 떼: 'crowd', 덩치: 'brute' }
const FISTS = { 빈손: {}, '피해 두 배': { power: 2 }, '닿는 거리 66': { reach: 66 } }
// 책을 적으면 빈 책이라도 조각만의 판에서 돈다
for (const [name, fist] of Object.entries(FISTS)) FISTS[`조각만의 판 ${name}`] = { ...fist, book: [] }

const DIR = 'test-results/fist-rulers'
const hash = (...files) => files.reduce((h, f) => h.update(readFileSync(f)), createHash('sha1')).digest('hex').slice(0, 8)
/** 코드 파일 하나를 묶고 그 자리를 돌려준다. 이름에 내용의 표를 넣는다: 도는 사이에 코드를 고쳐 다른 명령이 새로 묶어도, 돌던 판은 끝까지 제 것을 읽는다 */
async function pack(from) {
  const { build } = await import('vite')
  mkdirSync(DIR, { recursive: true })
  const name = basename(from, '.ts')
  const raw = `${name}-${process.pid}.mjs`
  await build({ configFile: false, logLevel: 'error', publicDir: false, build: { ssr: from, outDir: DIR, emptyOutDir: false, rollupOptions: { output: { entryFileNames: raw } } } })
  const to = `${DIR}/${name}-${hash(`${DIR}/${raw}`)}.mjs`
  if (existsSync(to)) rmSync(`${DIR}/${raw}`)
  else renameSync(`${DIR}/${raw}`, to)
  return to
}
/** 일꾼 수를 읽는다. 하나도 안 뜨면 아무것도 안 돌고 조용히 끝난다: 훑기라면 「모두 0이다」가 거짓으로 나온다 */
const crew = (text = '2') => {
  const n = Number(text)
  if (!Number.isInteger(n) || n < 1) throw new Error(`일꾼 수는 1 이상의 정수로 적는다. 파일은 그다음 자리다: ${text}`)
  return n
}
/** 유물의 값을 재는 명령이 남긴 기록은 덮지 않는다: 「자2」를 「자」로 잘못 치거나 파일을 잘못 적으면 몇 시간의 기록이 지워진다. 그 줄에만 code 가 있다 */
const keep = (file) => {
  if (existsSync(file) && readFileSync(file, 'utf8').includes('"code":')) throw new Error(`${file} 은 재는 명령이 남긴 기록이라 덮지 않는다: 다른 이름을 적는다`)
}
/** 일꾼들에게 일을 차례로 준다. take 가 거짓을 돌려주면 돌던 것만 마저 받고 그친다 */
async function deal(code, jobs, workers, take) {
  const left = [...jobs]
  await Promise.all(Array.from({ length: Math.min(workers, left.length) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: pathToFileURL(code).href })
    const next = () => (left.length ? w.postMessage(left.shift()) : void w.terminate().then(done))
    w.on('message', (row) => {
      if (take(row) === false) left.length = 0
      next()
    })
    w.on('error', fail)
    next()
  })))
}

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
    '한 판': (job) => DO.자(job),
    // 처리기의 쓰임은 이 판을 도는 동안 컴퓨터 전체의 것이다
    걸음: ({ seed, table }) => {
      const load = () => cpus().map((c) => c.times).reduce(([idle, all], t) => [idle + t.idle, all + t.idle + t.user + t.sys + t.nice + t.irq], [0, 0])
      const from = load()
      const steps = run.pace(seed, table ? tables[table] : null)
      const to = load()
      return { steps, most: table ? tables[table].most : 0, busy: 1 - (to[0] - from[0]) / (to[1] - from[1]) }
    },
    // 유물의 값
    값: ({ where, books, long }) => run.rowsFor(where, { books, long }),
    훑기: ({ book, seed, together, spoil, long }) => run.sweep(seed, book, { together, long, spoil: spoil && run.pull }),
    // 같은가만 돌려준다: 값은 본 스레드로도 보내지 않는다
    아는답: ({ check, seed, walk, stage, book, want }) => {
      const { shards: _, ...off } = run.WORTH
      const tell = (fist, play) => JSON.stringify(stage ? run.stageRun(seed, stage, fist, walk, '컴퓨터', play) : run.crowdRun(seed, fist, walk, '컴퓨터', play))
      if (check === '빈책') return tell({ book: [] }) === tell({ book: [] }, { rules: off })
      if (check === '하나') return tell({ book }) === tell({ book, together: true })
      return run.pinned(book) === want
    },
  }
  parentPort.on('message', (job) => parentPort.postMessage({ ...job, out: DO[job.what](job) }))
} else if (['빈손', '자2', '자3', '자7', '맞추기', '자4', '확인', '훑기', '아는답', '판정'].includes(process.argv[2])) {
  await worth()
} else {
  const [what, workers, file, size = '24', first = '1'] = process.argv.slice(2)
  const each = Number(size)

  const seeds = (n) => Array.from({ length: n }, (_, i) => i + Number(first))
  const cross = (...lists) => lists.reduce((a, l) => a.flatMap((x) => l.map((y) => ({ ...x, ...y }))), [{ what }])
  const of = (key, list) => list.map((v) => ({ [key]: v }))
  const SIZE = of('size', ['컴퓨터', '휴대폰'])
  const JOBS = {
    맨손: () => cross(of('walk', ['봇', '화살표', '멈칫']), SIZE, of('seed', seeds(each))),
    떼: () => cross(of('table', ['one']), of('walk', ['봇', '화살표']), SIZE, of('seed', seeds(each))),
    자: () => cross(of('ruler', ['떼', '덩치']), of('fist', Object.keys(FISTS)), of('walk', ['봇', '화살표']), of('seed', seeds(each * 4))),
    '한 판': () => cross([{ ruler: '한 판' }], of('fist', ['빈손', '조각만의 판 빈손']), of('table', ['one']), of('walk', ['봇', '화살표']), of('seed', seeds(each * 4))),
    걸음: () => cross(of('seed', seeds(9)), of('table', [null, 'one'])),
  }
  if (!JOBS[what]) throw new Error('맨손 · 떼 · 자 · 한 판 · 걸음, 또는 빈손 · 자2 · 자3 · 자7 · 맞추기 · 자4 · 확인 · 훑기 · 아는답 · 판정 가운데 하나를 적는다')
  if (file) keep(file)
  const run = await pack('tests/fist-run.ts')
  const rows = []
  await deal(run, JOBS[what](), what === '걸음' ? 1 : crew(workers), (row) => void rows.push(row))
  rows.sort((a, b) => a.seed - b.seed)
  if (file) writeFileSync(file, rows.map((r) => `${JSON.stringify(r)}\n`).join(''))

  const mid = (v) => {
    const s = [...v].sort((a, b) => a - b)
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN
  }
  const sum = (v) => v.reduce((a, b) => a + b, 0)
  const mean = (v) => sum(v) / v.length
  const pct = (v) => `${(v * 100).toFixed(1)}%`
  const groups = (...keys) => Map.groupBy(rows, (r) => keys.map((k) => r[k]).filter(Boolean).join(' · '))
  if (what === '맨손') {
    const { hitsTo } = await import(pathToFileURL(run).href)
    for (const [name, rules] of [['지금', { sure: true, blows: true }], ['칸을 켜면', undefined]])
      console.log(`${name} 빈손 몇 대 (서쪽 끝 · 가운데 · 동쪽 끝): ${['grunt', 'runner', 'shooter', 'brute', 'elite'].map((k) => `${k} ${[0, 0.5, 1].map((p) => hitsTo(k, p, {}, rules)).join(' · ')}`).join(', ')}`)
    for (const [name, list] of groups('walk', 'size')) {
      const o = list.map((r) => r.out)
      const min = (k) => mid(o.map((r) => (r[k] / r.sec) * 60)).toFixed(1)
      console.log(`${name}: 한 주먹에 ${mid(o.map((r) => r.hits / r.fists)).toFixed(2)}마리(잎은 따로 ${mid(o.map((r) => r.leaves / r.fists)).toFixed(2)}), 만난 것의 ${pct(mid(o.map((r) => r.kills / r.met)))}를 잡음, 1분에 만남 ${min('met')} 잡음 ${min('kills')} 주먹 ${min('fists')}, 1분에 체력 ${pct(mid(o.map((r) => (r.lost / r.sec) * 60)))}를 잃음, 채우지 않았으면 쓰러졌을 판 ${o.filter((r) => r.falls).length}/${o.length}`)
    }
  }
  if (what === '떼')
    for (const [name, list] of groups('table', 'walk', 'size')) {
      const o = list.map((r) => r.out)
      const long = (sec) => o.filter((r) => r.blank > sec).length
      const odd = list.filter((r) => r.out.pops.length || r.out.stages < 5 || r.out.blank > 3)
      console.log(`${name}: 끝까지 ${o.filter((r) => r.stages === 5).length}/${o.length}, 갑자기 나타난 것 ${sum(o.map((r) => r.pops.length))}, 떼로 보낸 것이 곁에 가장 많았던 수 ${Math.max(...o.map((r) => r.near))}, 10초 안에 온 것 ${pct(1 - sum(o.map((r) => r.late)) / sum(o.map((r) => r.comes)))}, 안 보인 시간이 1초를 넘은 판 ${long(1)} · 2초 ${long(2)} · 2.5초 ${long(2.5)} · 3초 ${long(3)}, 가장 길게 ${Math.max(...o.map((r) => r.blank)).toFixed(2)}초, 한 판에 다시 세운 횟수 가운데 ${mid(o.map((r) => r.moves))} 많게 ${Math.max(...o.map((r) => r.moves))}, 가운데 값 ${mid(o.map((r) => r.sec)).toFixed(0)}초 · ${mid(o.map((r) => r.fists))}주먹, 유적이나 신단이 열린 판 ${o.filter((r) => r.trial).length} (그때 곁에 가장 많았던 수 ${Math.max(...o.map((r) => r.trial))}), 채우지 않았으면 쓰러졌을 판 ${o.filter((r) => r.falls).length}, 겹친 쌍이 한 장에 가장 많은 판 ${Math.max(...o.map((r) => r.pairs / r.shots)).toFixed(3)}, 한 점에 많게 ${Math.max(...o.map((r) => r.pile))}, 한 걸음에 튄 것 ${sum(o.map((r) => r.leaps))}`)
      if (odd.length) console.log(`  볼 판: ${odd.map((r) => `씨앗 ${r.seed} (단계 ${r.out.stages}, 안 보임 ${r.out.blank.toFixed(1)}초${r.out.pops.length ? `, ${r.out.pops[0]}` : ''})`).join(' / ')}`)
    }
  if (what === '자' || what === '한 판')
    for (const [name, list] of groups('ruler', 'table', 'fist', 'walk')) {
      const whole = (r) => (r.table ? { fists: sum(r.out.map((c) => c.fists)), sec: sum(r.out.map((c) => c.sec)), lost: sum(r.out.map((c) => c.lost)) } : r.out)
      const done = list.filter((r) => r.out)
      // 네 묶음의 값이 서로 얼마나 벌어지나. 기준은 가운데 값에 걸고, 평균은 나란히 적는다
      const four = (k, of) => {
        const v = [0, 1, 2, 3].map((q) => of(done.filter((r) => Math.floor((r.seed - Number(first)) / each) === q).map((r) => whole(r)[k])))
        return `${v.map((n) => n.toFixed(k === 'fists' ? 1 : 2)).join(' ')}, 벌어짐 ${pct((Math.max(...v) - Math.min(...v)) / Math.min(...v))}`
      }
      const part = (k) => `${mid(done.map((r) => whole(r)[k])).toFixed(k === 'fists' ? 1 : 2)} (네 묶음 ${four(k, mid)} / 평균은 ${four(k, mean)})`
      console.log(`${name}: 주먹 ${part('fists')} · 초 ${part('sec')} · 잃은 체력 ${part('lost')}${done.length < list.length ? ` · 못 끝낸 판 ${list.length - done.length}` : ''}`)
      if (list[0].table) console.log(`  단계마다 주먹 ${[0, 1, 2, 3, 4].map((s) => mid(done.map((r) => r.out[s].fists))).join(' · ')} / 평균은 ${[0, 1, 2, 3, 4].map((s) => mean(done.map((r) => r.out[s].fists)).toFixed(1)).join(' · ')}`)
    }
  if (what === '걸음')
    for (const [name, all] of groups('table')) {
      const list = all.filter((r) => r.seed > Number(first))
      const steps = list.flatMap((r) => r.out.steps)
      const { most } = list[0].out
      // 떼는 한도의 아홉 할이 넘게 함께 있을 때, 지금 데모는 산 적이 가장 많은 열에 하나의 걸음
      const full = most ? steps.filter((v) => v[2] >= most * 0.9) : steps.sort((a, b) => b[0] - a[0]).slice(0, Math.ceil(steps.length / 10))
      const at = (k, p) => full.map((v) => v[k]).sort((a, b) => a - b)[Math.floor((full.length - 1) * p)]
      const busy = list.map((r) => r.out.busy)
      console.log(`${name || '지금 데모'}: 산 적 ${at(0, 0)}에서 ${at(0, 1)}마리(잎까지, 가운데 ${at(0, 0.5)})${most ? `, 떼로 보낸 것 ${at(2, 0)}에서 ${at(2, 1)}` : ''}일 때 한 걸음에 가운데 ${at(1, 0.5).toFixed(2)}ms, 느린 1% ${at(1, 0.99).toFixed(2)}ms (${full.length}걸음, 그동안 처리기 ${pct(Math.min(...busy))}에서 ${pct(Math.max(...busy))})`)
    }
}

// ===== 유물의 값 =====
async function worth() {
  const { values: opt, positionals: [what, ...rest] } = parseArgs({ allowPositionals: true, options: { ...Object.fromEntries(['첫씨앗', '표', '빈손', '뺄', '책', '단계', '씨앗', '한도'].map((k) => [k, { type: 'string' }])), 일부러: { type: 'boolean' }, 섞은코드: { type: 'boolean' } } })
  const picked = await pack('tests/fist-picks.ts')
  const picks = await import(pathToFileURL(picked).href)
  const { PICKERS, PLANS, PUNCHES, punchKey } = picks
  const read = (f) => picks.rowsOf(readFileSync(f, 'utf8'), f)
  const SIGNS = { 묠: 'mjolnir', 메: 'megingjord', 아: 'aegis', 니: 'nike', 신: 'hermes' }
  const signs = (book) => book.map((id) => Object.keys(SIGNS).find((k) => SIGNS[k] === id)).join('') || '빈손'
  const number = (k, whole = true) => {
    const n = Number(opt[k])
    if (opt[k] !== undefined && !(n > 0 && (!whole || Number.isInteger(n)))) throw new Error(`--${k} 에는 ${whole ? '1 이상의 정수를' : '0보다 큰 수를'} 적는다`)
    return opt[k] === undefined ? undefined : n
  }
  const first = number('첫씨앗') ?? (what === '맞추기' ? 2001 : 1)
  const [stage, each = Infinity, long] = [number('단계'), number('씨앗'), number('한도', false)]
  for (const s of opt.책 ?? '') if (!SIGNS[s]) throw new Error(`--책 의 「${s}」는 모르는 유물이다. ${Object.keys(SIGNS).join(' · ')} 로 적는다`)
  const wanted = (book) => !opt.책 || punchKey(book) === punchKey([...opt.책].map((s) => SIGNS[s]))
  /** 돌 판이 하나도 없으면 던진다: 그대로 가면 아무것도 안 돌고 잘 끝난 것처럼 보인다 */
  const some = (list) => {
    if (!list.length) throw new Error('그런 책이나 단계의 판은 이 명령에 없다')
    return list
  }
  const placeOf = (r) => [r.ruler, r.stage !== undefined && `단계 ${r.stage}`, r.walk, r.how === '함께' && r.how, r.who, signs(r.book)].filter(Boolean).join(' · ')
  const nameOf = (r) => `${placeOf(r)} · 씨앗 ${r.seed}`
  /** 빼기로 한 판의 이름과 까닭 */
  const spare = new Map()
  if (opt.뺄 && !['자2', '자3', '자7', '자4', '확인', '판정'].includes(what)) throw new Error('--뺄 은 자2 · 자3 · 자7 · 자4 · 확인 · 판정 에만 준다')
  for (const [i, line] of (opt.뺄 ? readFileSync(opt.뺄, 'utf8') : '').split('\n').entries()) {
    const [, name, why] = line.match(/^\s*(.+?)\s*\|\s*(\S.*?)\s*$/) ?? []
    if (why) spare.set(name, why)
    else if (line.trim()) throw new Error(`${opt.뺄}:${i + 1} 「판 | 까닭」으로 적는다. 판은 「못 끝냈다: 」 뒤에 찍힌 글 그대로다`)
  }
  /** 못 끝낸 판만 뺀다: 끝까지 간 판을 뺄 수 있으면 값을 보고 판을 고르는 길이 된다. mine 은 여기 있어야 하는 판인가다 */
  const onlyLame = (rows, mine) => {
    const done = new Map(spare.size ? rows.map((r) => [nameOf(r), r.done]) : [])
    for (const name of spare.keys()) {
      if (done.get(name)) throw new Error(`끝까지 간 판은 빼지 않는다: ${name}`)
      if (!done.has(name) && mine(name.replace(/ · 씨앗 \d+$/, ''))) throw new Error(`줄에 없는 판은 빼지 않는다: ${name}`)
    }
  }
  const marked = (rows) => (spare.size ? rows.map((r) => ({ ...r, spared: spare.has(nameOf(r)) })) : rows)
  if (what === '판정') return judge()
  const workers = crew(rest[0])
  if (what === '훑기') return sweep()
  if (what === '아는답') return known()

  // ----- 돌 판 -----
  const cells = some(PLANS[what].filter((c) => wanted(c.book) && (!stage || c.stage === stage)))
  // 씨앗의 차례로 돈다: 자 4의 첫 토막은 씨앗 스물넷으로 도는 모든 주먹이다
  const jobs = Array.from({ length: Math.max(...cells.map((c) => c.runs)) }, (_, k) => cells.filter((c) => k < c.runs && k < each).map(({ runs: _, ...c }) => ({ ...c, seed: first + k })))
  const HEAD = what === '자4' ? 24 : 0

  // ----- 앞서 돈 판 -----
  const run = await pack('tests/fist-run.ts')
  let code = hash(run)
  /** 확인에서 집는 차례. 보고와 거꾸로는 자 4의 표를 본다 */
  let books = () => undefined
  let seen = []
  if (what === '확인') {
    const table = opt.표 ?? `${DIR}/자4.jsonl`
    const rows = read(table)
    if (rows.some((r) => r.code !== code)) throw new Error(`${table} 은 지금과 다른 코드로 돈 판이다: 보고와 거꾸로는 같은 코드로 돈 자 4의 표를 본다`)
    const paths = picks.pathsFrom(marked(rows), first)
    seen = rows
    books = ({ who, seed }) => paths(who, seed)
    // 집는 차례도 판의 하나다: 고르는 코드나 표가 달라졌으면 같은 파일에 이어 적지 않는다
    code += ` 표 ${hash(picked, table)}`
  }
  if (long) code += ` (${long}초까지만)`
  const file = rest[1] ?? `${DIR}/${what}.jsonl`
  const cellOf = (r) => [r.ruler, r.who ?? [r.stage, r.how, punchKey(r.book)], r.walk].join(' ')
  const ran = new Set()
  /** 칸마다 못 끝낸 판의 씨앗. 빼기로 한 것은 수만 센다 */
  const undone = new Map()
  let cut = 0
  const note = (r) => {
    ran.add(`${cellOf(r)} ${r.seed}`)
    if (r.done) return
    if (spare.has(nameOf(r))) cut++
    else undone.set(cellOf(r), [...(undone.get(cellOf(r)) ?? []), r.seed])
  }
  const old = existsSync(file) ? read(file) : []
  for (const r of old) {
    if (r.code !== code) throw new Error(`${file} 에 다른 코드나 다른 한도로 돈 판이 있다: 다른 이름을 적거나 그 파일을 치운다`)
    note(r)
  }
  // 파일 하나에 여러 명령의 판을 적을 수 있다: 다른 명령의 것은 지나친다. 확인의 판은 집은 책을 미리 알 수 없다
  onlyLame([...old, ...seen], (place) => {
    if (place.startsWith('이어 도는 판 · ')) return what === '확인'
    if (!Object.values(PLANS).flat().some((c) => placeOf(c) === place)) throw new Error(`어느 명령에도 없는 판이다: ${place}`)
    return cells.some((c) => placeOf(c) === place)
  })

  // ----- 돌기 -----
  const all = jobs.flat()
  const from = Date.now()
  const lame = (upto = Infinity) => [...undone.values()].flat().filter((seed) => seed < first + upto).length
  const spent = () => (Date.now() - from < 120_000 ? `${Math.round((Date.now() - from) / 1000)}초` : `${Math.round((Date.now() - from) / 60_000)}분`)
  let done = all.filter((j) => ran.has(`${cellOf(j)} ${j.seed}`)).length
  const say = () => console.log(`${what} ${done}/${all.length}판 · 못 끝낸 판 ${lame() + cut}${cut ? ` (뺀 판 ${cut})` : ''} · ${spent()}`)
  if (done) say()
  /** 이 칸은 이제 판정이 안 나온다. 빈손과 확인, 자 7의 화살표는 적기만 하는 판이라 그래도 돈다 */
  const runsOf = new Map(cells.map((c) => [cellOf(c), what === '빈손' || what === '확인' || (what === '자7' && c.walk === '화살표') ? Infinity : c.runs]))
  const spoiled = () => [...undone].some(([cell, seeds]) => seeds.length * 100 > (runsOf.get(cell) ?? Infinity))
  const go = (list, hold) =>
    deal(run, list.filter((j) => !ran.has(`${cellOf(j)} ${j.seed}`)).map((where) => ({ what: '값', where, books: books(where), long })), workers, ({ out }) => {
      appendFileSync(file, out.map((r) => picks.lineOf({ ...r, code })).join(''))
      for (const r of out) {
        note(r)
        if (!r.done) console.log(`못 끝냈다: ${nameOf(r)}`)
      }
      if (Math.floor((++done * 20) / all.length) > Math.floor(((done - 1) * 20) / all.length)) say()
      return hold || !spoiled()
    })
  if (HEAD) await go(jobs.slice(0, HEAD).flat(), true)
  if (lame(HEAD)) return stop(`첫 토막(씨앗 ${first}에서 ${first + HEAD - 1})에서 못 끝낸 판이 나왔다`)
  if (!spoiled()) await go(jobs.slice(HEAD).flat(), false)
  if (spoiled()) return stop('못 끝낸 판이 100에 하나를 넘는 칸이 있어 판정이 나오지 않는다')
  function stop(why) {
    say()
    console.log(`멈춘다: ${why}. 까닭부터 찾는다`)
    process.exitCode = 1
  }

  // ----- 큰 몬스터 맞추기: 화면에 나오는 값은 이 평균 하나다 -----
  if (what === '맞추기' && done === PUNCHES.filter((p) => p.stage === 5).length * 4) {
    const { RISE_RULE } = await import(pathToFileURL(await pack('src/data/fist.ts')).href)
    const any = picks.sharesOf(PICKERS.아무거나)
    const at = new Map(PUNCHES.map((p, i) => [p.key, any[i]]))
    const mean = read(file).filter((r) => r.seed >= first && r.seed < first + 4).reduce((s, r) => s + (at.get(punchKey(r.book)) * r.sec) / 4, 0)
    const next = mean >= 8 && mean <= 15 ? `8에서 15초 안이라 빈손 ${RISE_RULE.big}대 그대로 둔다` : `8에서 15초 밖이라 빈손 ${Math.round((RISE_RULE.big * 10) / mean / 10) * 10}대로 한 번 바꾼다`
    console.log(`큰 몬스터가 처음 맞고 쓰러질 때까지 평균 ${mean.toFixed(2)}초 (빈손 ${RISE_RULE.big}대, 씨앗 ${first}에서 ${first + 3}). ${first === 2001 ? next : '적기만 한다'}`)
  }

  // ----- 재기 앞에 보는 것 -----
  /** 책마다 씨앗 둘씩, 제 단계에서 돈다 */
  async function sweep() {
    const FAULTS = {
      broken: '사건끼리 어긋난 것 (5m 밖으로 나간 터짐, 한 주먹에 같은 유물을 두 번 맞은 놈이 여기 든다)',
      missed: '닿는데 안 맞았거나 안 닿는데 맞은 놈',
      late: '어긋난 차례',
      picked: '글과 다른 놈에게서 터졌거나 안 터진 것',
      apart: '함께 터지는 판에서 유물이 서로 다른 놈에게서 터진 주먹',
      pulled: '나에게로 민 것',
      stuck: '못 가는 땅에 선 놈',
      odd: '숫자가 아닌 값',
      silent: '유물이 한 번도 안 터진 판',
      undone: '못 끝낸 판',
    }
    const jobs = some(picks.SWEEPS.filter((b) => wanted(b.book))).flatMap((b) => [0, 1].map((k) => ({ what, ...b, seed: first + k, long })))
    if (opt.일부러) jobs[0].spoil = true
    const file = rest[1] ?? `${DIR}/훑기.jsonl`
    keep(file)
    // 화면에는 걸린 판의 수만 찍는다: 주먹마다 하나씩 어긋나면 어긋난 수가 곧 주먹 수다
    const total = Object.fromEntries(Object.keys(FAULTS).map((k) => [k, 0]))
    let done = 0
    writeFileSync(file, '')
    await deal(await pack('tests/fist-run.ts'), jobs, workers, ({ book, together, seed, out }) => {
      appendFileSync(file, picks.lineOf({ book, together, seed, ...out }))
      const bad = Object.keys(FAULTS).filter((k) => out[k])
      for (const k of bad) total[k]++
      if (bad.length) console.log(`어긋났다: 단계 ${book.length} · ${signs(book)}${together ? ' · 함께' : ''} · 씨앗 ${seed}: ${bad.map((k) => FAULTS[k].split(' (')[0]).join(' · ')}`)
      if (Math.floor((++done * 10) / jobs.length) > Math.floor(((done - 1) * 10) / jobs.length)) console.log(`훑기 ${done}/${jobs.length}판`)
    })
    for (const [k, name] of Object.entries(FAULTS)) console.log(`  ${name}: ${total[k] ? `${total[k]}판` : 0}`)
    const clean = Object.values(total).every((n) => n === 0)
    console.log(clean ? '모두 0이다' : `0이 아닌 것이 있다: 재지 말고 멈춘다. 자가 짚은 줄은 ${file} 에 있다`)
    if (!clean) process.exitCode = 1
  }
  async function known() {
    const { FISTS } = await import(pathToFileURL(await pack('src/data/horde.ts')).href)
    const { power, strong } = await import(pathToFileURL(await pack('src/data/fist.ts')).href)
    /** 주먹과 닿은 유물이 한꺼번에 치는 셈. 혼자 온 덩치에게는 니케도 앞을 한 번 더 친 것으로 든다 */
    const want = (book) => Math.ceil(FISTS.brute / (power(book) * (1 + [...new Set(book)].filter((id) => id !== 'megingjord').reduce((s, id) => s + strong(id, book.filter((b) => b === id).length), 0))) - 1e-6)
    const all = PUNCHES.filter((p) => wanted(p.book))
    const seeds = [0, 1].map((k) => first + k)
    const CHECKS = {
      빈책: ['빈 책은 조각을 안 켠 판과 같다', (wanted([]) ? seeds : []).flatMap((seed) => [...['봇', '화살표'].map((walk) => ({ walk, seed })), ...[1, 2, 3, 4, 5].map((stage) => ({ walk: '봇', stage, seed }))])],
      하나: ['이어 터지는 유물이 하나뿐인 책은 이어와 함께가 같다', all.filter((p) => !p.key.includes('>')).flatMap((p) => seeds.map((seed) => ({ walk: '봇', book: p.book, seed })))],
      덩치: ['덩치 하나가 쓰러지는 대수가 셈과 같다', all.map((p) => ({ book: p.book, want: want(p.book) }))],
    }
    const off = Object.fromEntries(Object.keys(CHECKS).map((k) => [k, 0]))
    const jobs = some(Object.entries(CHECKS).flatMap(([check, [, list]]) => list.map((job) => ({ what, check, ...job }))))
    if (opt.일부러) jobs.at(-1).want++
    await deal(await pack('tests/fist-run.ts'), jobs, workers, ({ check, out, walk, stage, book, seed }) => {
      if (out) return
      off[check]++
      console.log(`다르다: ${[check, stage && `단계 ${stage}`, walk, book && signs(book), seed && `씨앗 ${seed}`].filter(Boolean).join(' · ')}`)
    })
    for (const [k, [name, list]] of Object.entries(CHECKS)) console.log(`${name}: ${list.length - off[k]}/${list.length}`)
    const clean = Object.values(off).every((n) => n === 0)
    console.log(clean ? '모두 같다' : '다른 것이 있다: 재지 말고 멈춘다')
    if (!clean) process.exitCode = 1
  }

  // ----- 판정 -----
  function judge() {
    if (!rest.length) throw new Error('판정할 줄 파일을 적는다')
    const lots = rest.map((f) => [f, read(f)])
    const lines = lots.flatMap(([, list]) => list)
    onlyLame(lines, () => true)
    const rows = marked(lines)
    const beside = opt.빈손 ?? `${DIR}/빈손.jsonl`
    if (opt.빈손 !== undefined && !existsSync(beside)) throw new Error(`--빈손 에 적은 ${beside} 이 없다`)
    const bares = existsSync(beside) ? read(beside) : []
    if (bares.some((r) => r.book.length)) throw new Error(`${beside} 에 책이 든 줄이 있다: 빈손의 파일이 아니다`)
    const codeOf = (r) => r.code?.replace(/ 표 \w+/, '')
    const codes = [...new Set([...rows, ...bares].map(codeOf))]
    // 값은 한 번 보면 되돌릴 수 없다: 모르고 섞었으면 하나도 내지 않는다
    if (codes.length > 1 && !opt.섞은코드) {
      const each = [...lots, [beside, bares]].flatMap(([f, list]) => [...Map.groupBy(list, codeOf)].map(([code, l]) => `  ${f}: ${code ?? '코드 없음'} ${l.length}줄`))
      throw new Error(`돈 코드가 하나가 아니라 판정하지 않는다. 알고 섞었으면 --섞은코드 를 준다\n${each.join('\n')}`)
    }
    if (spare.size) console.log(`${[`뺀 판 ${spare.size}`, ...[...spare].map(([name, why]) => `  ${name} | ${why}`)].join('\n')}\n`)
    console.log(`${rest.join(' · ')}: ${rows.length}줄, 씨앗 ${first}부터, 빈손은 ${bares.length ? beside : '없다'}, 돈 코드 ${codes.join(' · ')}${codes.length > 1 ? '. 코드가 하나가 아니다' : ''}`)
    const num = (v) => (Number.isFinite(v) ? v.toFixed(3) : `${v}`)
    const verdicts = Object.fromEntries(Object.entries(picks.JUDGES).map(([n, look]) => [n, look(rows, { first })]))
    for (const [n, v] of Object.entries(verdicts)) {
      console.log(`\n자 ${n}: ${v.ok === null ? '판정하지 않는다' : v.ok ? '넘었다' : '못 넘었다'}${v.ok === null ? '' : ` (다시 뽑아 뒤집힌 몫 ${(v.flips * 100).toFixed(1)}%${v.close ? ', 문턱에 붙었다' : ''})`} · 못 끝낸 판 ${v.undone}`)
      for (const w of v.why) console.log(`  ${w}`)
      for (const m of v.marks) console.log(`  ${m.what} ${num(m.value)}${m.who ? ` (${m.who})` : ''}, 문턱 ${m.bar}: ${m.ok ? '넘음' : '못 넘음'}`)
      const notes = Object.entries(v.notes)
      if (notes.length) console.log(`  적기만 하는 것: ${notes.map(([k, x]) => `${k} ${num(x)}`).join(' · ')}`)
    }
    const mean = (list, k) => list.reduce((s, r) => s + r[k], 0) / list.length
    const sum = (list) => list.reduce((a, b) => a + b, 0)

    // 판정하지 않은 자의 값은 아래 어디에도 내지 않는다
    const shown = picks.shownBy(verdicts)
    const sums = shown({ who: '아무거나' }) ? picks.sumsFrom(rows, first) : null
    if (sums) console.log('\n표에서 더한 단계마다의 초 (적기만 한다. 단계 1에서 5, 끝은 합)')
    for (const who of sums ? Object.keys(PICKERS) : []) {
      const { sec } = sums(who)
      console.log(`  ${who}: ${sec.map((v) => v.toFixed(1)).join(' · ')}, ${sum(sec).toFixed(1)}`)
    }

    // 확인 판: 다섯 단계를 다 끝낸 판만 견준다
    const trips = Map.groupBy(rows.filter((r) => r.who), (r) => `${r.walk} · ${r.who}`)
    if (trips.size) console.log(`\n이어 도는 판이 단계 1에서 5까지 든 것 (${sums ? '적기만 한다' : '자 4에서 6이 다 판정된 뒤에 적는다'})`)
    for (const [name, list] of trips) {
      const runs = [...Map.groupBy(list, (r) => r.seed).values()]
      const whole = runs.filter((legs) => legs.filter((l) => l.done && l.stage).length === 5).map((legs) => Object.fromEntries(['fists', 'sec', 'lost'].map((k) => [k, sum(legs.filter((l) => l.stage).map((l) => l[k]))])))
      const { walk, who } = list[0]
      const table = sums && walk === '봇' ? sum(sums(who).fists) : 0
      const off = table ? ` (표에서 더한 것 ${num(table)}, 그보다 ${((mean(whole, 'fists') / table - 1) * 100).toFixed(1)}%)` : ''
      console.log(`  ${name}: 끝까지 ${whole.length}/${runs.length}판${sums ? `, 주먹 ${num(mean(whole, 'fists'))}${off} · 초 ${num(mean(whole, 'sec'))} · 잃은 체력 ${num(mean(whole, 'lost'))}` : ''}`)
    }

    // 칸마다의 평균. 책마다 주먹이 끊긴 몫을 같은 자리의 빈손과 나란히 적는다
    const place = (r) => [r.ruler === '떼' ? '떼' : '한 판', r.walk, r.stage ?? '']
    const cells = [...Map.groupBy([...bares.map((r) => ({ ...r, from: '빈손' })), ...rows], (r) => JSON.stringify([r.from ?? r.ruler, ...place(r), r.how, punchKey(r.book)])).values()].map((list) => {
      const done = list.filter((r) => r.done)
      return { ...list[0], open: list[0].from !== undefined || shown(list[0]), runs: list.length, undone: list.length - done.length, ...Object.fromEntries(['fists', 'sec', 'lost', 'slow', 'healable'].map((k) => [k, mean(done, k)])) }
    })
    const idle = cells.filter((c) => c.from)
    if (idle.length) console.log('\n빈손 (끝난 판의 평균)')
    for (const c of idle) console.log(`  ${place(c).filter((v) => v !== '').join(' · ')}: ${c.runs}판${c.undone ? `, 못 끝낸 판 ${c.undone}` : ''}, 주먹 ${num(c.fists)} · 초 ${num(c.sec)} · 잃은 체력 ${num(c.lost)} · 주먹 사이가 0.6초를 넘은 몫 ${num(c.slow)}`)
    const table = join(dirname(rest[0]), '칸마다.tsv')
    const HEADS = ['어느 판', '걸음', '단계', '어떻게', '책', '판', '못 끝낸 판', '주먹', '초', '잃은 체력', '주먹 사이가 0.6초를 넘은 몫', '같은 자리 빈손의 그 몫', '돌아올 수 있던 몫']
    const HIDDEN = '값이 빈 칸은 판정하지 않은 자의 것이다: 못 끝낸 판을 뺄지는 값을 보기 앞에 정한다'
    const NOTE = '재는 판은 걸음마다 체력을 가득 채운다: 「잃은 체력」에는 니케가 돌려준 것이 안 들어 있고, 「돌아올 수 있던 몫」은 체력이 가득 차 있어도 센 것이다'
    const notes = cells.every((c) => c.open) ? [NOTE] : [NOTE, HIDDEN]
    writeFileSync(table, [HEADS, ...cells.map((c) => {
      const bare = idle.find((o) => `${place(o)}` === `${place(c)}`)
      const values = [num(c.fists), num(c.sec), num(c.lost), num(c.slow), bare ? num(bare.slow) : '', num(c.healable)]
      return [c.from ?? c.ruler, c.walk, c.stage ?? '', c.how, signs(c.book), c.runs, c.undone, ...(c.open ? values : values.map(() => ''))]
    }), ...notes.map((n) => [n])].map((line) => `${line.join('\t')}\n`).join(''))
    console.log(`\n칸마다의 평균: ${table} (${cells.length}칸)\n${notes.join('\n')}`)
  }
}
