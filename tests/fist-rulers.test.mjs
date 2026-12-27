import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

import { RISE_RULE } from '../src/data/fist'
import { CELLS, gather, lineOf, rowsOf } from './fist-picks'
import { stageRun } from './fist-run'

/** 유물의 값을 재는 명령 (scripts/fist-rulers.mjs, #369): 판정이 받는 꼴로 적나, 재는 동안 값을 안 보이나, 멈출 때 멈추나. 정말로 불러서 본다 */

describe('재는 명령', { timeout: 120_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'fist-rulers-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const call = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/fist-rulers.mjs', ...args], { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
    return { status, lines: stdout.trim().split('\n'), stderr }
  }
  const read = (file) => rowsOf(readFileSync(file, 'utf8'), file)

  it('적은 줄이 판정의 칸에 그대로 앉고, 화면에는 끝난 판 · 못 끝낸 판 · 걸린 시간만 나온다. 다시 부르면 남은 판만 돈다', () => {
    const file = join(dir, '자7.jsonl')
    const one = call('자7', '1', file, '--씨앗', '1')
    expect(one.status, one.stderr).toBe(0)
    for (const line of one.lines) expect(line).toMatch(/^자7 \d+\/2판 · 못 끝낸 판 0 · \d+초$/)
    const first = readFileSync(file, 'utf8')
    const two = call('자7', '2', file, '--씨앗', '2')
    expect([two.status, two.lines[0]], two.stderr).toEqual([0, expect.stringMatching(/^자7 2\/4판/)])
    expect(readFileSync(file, 'utf8').startsWith(first)).toBe(true)
    const rows = read(file)
    expect(rows.map((r) => `${r.walk} ${r.seed}`).sort()).toEqual(['봇 1', '봇 2', '화살표 1', '화살표 2'])
    // 모자라다고만 하고, 정하지 않은 줄이나 수가 빠진 줄은 없다
    const { why, got } = gather(rows, CELLS[7], 1)
    expect(why).toEqual([expect.stringContaining('판이 모자라다: 2/2칸')])
    expect(got.map((g) => [...g.done.slice(0, 3)])).toEqual([[1, 1, 0], [1, 1, 0]])
    const { fists, sec, lost, slow, healable } = stageRun(2, 4, { book: [] })
    expect(rows.find((r) => r.walk === '봇' && r.seed === 2)).toMatchObject({ ruler: '한 판', stage: 4, how: '이어', book: [], done: true, fists, sec, lost, slow, healable })
    // 한도를 달리하면 다른 판이라 같은 파일에 섞지 않는다
    const cut = call('자7', '1', file, '--씨앗', '3', '--한도', '1')
    expect([cut.status, cut.stderr.includes('다른 코드나 다른 한도')]).toEqual([1, true])
    expect(read(file).length).toBe(4)
  })
  it('못 끝낸 판은 어느 판인지 바로 찍고, 판정이 안 나올 수가 되면 멈춘다', () => {
    const cut = call('자7', '1', join(dir, '짧게.jsonl'), '--씨앗', '9', '--한도', '1')
    expect(cut.status).toBe(1)
    const lame = cut.lines.filter((l) => l.startsWith('못 끝냈다'))
    // 192판 가운데 둘이면 100에 하나를 넘는다. 화살표의 판은 적기만 하는 것이라 세지 않는다
    expect(lame).toEqual(['못 끝냈다: 한 판 · 단계 4 · 봇 · 빈손 · 씨앗 1', '못 끝냈다: 한 판 · 단계 4 · 화살표 · 빈손 · 씨앗 1', '못 끝냈다: 한 판 · 단계 4 · 봇 · 빈손 · 씨앗 2'])
    expect(cut.lines.at(-1)).toMatch(/^멈춘다: 못 끝낸 판이 100에 하나를 넘는/)
  })
  it('자 4는 첫 토막에서 하나라도 못 끝내면 멈춘다. 그 뒤의 것은 100에 하나까지 봐준다', () => {
    const cut = call('자4', '1', join(dir, '자4-짧게.jsonl'), '--책', '묠', '--씨앗', '2', '--한도', '1')
    expect([cut.status, cut.lines.filter((l) => l.startsWith('못 끝냈다'))]).toEqual([1, [1, 2].map((seed) => `못 끝냈다: 한 판 · 단계 1 · 봇 · 묠 · 씨앗 ${seed}`)])
    expect(cut.lines.at(-1)).toMatch(/^멈춘다: 첫 토막\(씨앗 1에서 24\)/)
    const file = join(dir, '자4.jsonl')
    expect(call('자4', '1', file, '--책', '묠', '--씨앗', '1').status).toBe(0)
    const [row] = read(file)
    writeFileSync(file, [row, { ...row, seed: 25, done: false }].map(lineOf).join(''))
    expect([call('자4', '1', file, '--책', '묠', '--씨앗', '2').status, read(file).map((r) => r.seed)]).toEqual([0, [1, 25, 2]])
  })
  it('훑기는 무엇이 걸린 판이 몇인지만, 아는답은 같은지만 찍는다. 하나라도 걸리면 재지 말라고 한다', () => {
    const file = join(dir, '훑기.jsonl')
    const [clean, bad] = [[], ['--일부러']].map((more) => call('훑기', '2', file, '--책', '묠', ...more))
    expect([clean.status, clean.lines.at(-1)], clean.stderr).toEqual([0, '모두 0이다'])
    expect([bad.status, bad.lines.at(-1)]).toEqual([1, expect.stringMatching(/^0이 아닌 것이 있다: 재지 말고 멈춘다/)])
    expect(bad.lines).toContain('어긋났다: 단계 1 · 묠 · 씨앗 1: 나에게로 민 것')
    expect(bad.lines).toContain('  나에게로 민 것: 1판')
    for (const line of [...clean.lines, ...bad.lines.slice(0, -1)]) expect(line).toMatch(/^(훑기 \d\/2판|어긋났다: .+: [^\d]+|  .+: (0|\d판)|모두 0이다)$/)
    const [same, off] = [[], ['--일부러']].map((more) => call('아는답', '2', '--책', '묠', ...more))
    expect([same.status, same.lines], same.stderr).toEqual([0, ['빈 책은 조각을 안 켠 판과 같다: 0/0', '이어 터지는 유물이 하나뿐인 책은 이어와 함께가 같다: 2/2', '덩치 하나가 쓰러지는 대수가 셈과 같다: 1/1', '모두 같다']])
    expect([off.status, off.lines[0], off.lines.at(-1)]).toEqual([1, '다르다: 덩치 · 묠', '다른 것이 있다: 재지 말고 멈춘다'])
    // 이어 터지는 유물이 둘이면 이어와 함께가 다른 것이 맞으니 견주지 않는다
    const two = call('아는답', '2', '--책', '묠신')
    expect([two.status, two.lines.slice(1)], two.stderr).toEqual([0, ['이어 터지는 유물이 하나뿐인 책은 이어와 함께가 같다: 0/0', '덩치 하나가 쓰러지는 대수가 셈과 같다: 1/1', '모두 같다']])
  })
  it('맞추기: 처음 맞고 쓰러질 때까지의 평균이 8에서 15초 밖일 때만 대수를 바꾸라고 한다. 두 번째에는 적기만 한다', () => {
    // 다 돈 파일을 꾸며 놓으면 판을 돌지 않는다. 코드의 표는 한 판만 돈 파일에서 얻는다
    const one = join(dir, '한 판.jsonl')
    expect(call('빈손', '1', one, '--단계', '1', '--씨앗', '1').status).toBe(0)
    const [{ code }] = read(one)
    const say = (first, sec) => {
      const file = join(dir, `맞추기-${first}-${sec(['mjolnir'], 0)}.jsonl`)
      const cells = CELLS[4].filter((c) => c.stage === 5)
      writeFileSync(file, cells.flatMap(({ runs: _, ...where }) => [0, 1, 2, 3].map((k) => lineOf({ ...where, seed: first + k, done: true, fists: 99, sec: sec(where.book, k), lost: 9, slow: 0, healable: 0, code }))).join(''))
      // 안 적으면 2001부터다: 자 4의 씨앗과 겹치지 않는다
      const { status, lines, stderr } = call('맞추기', '1', file, ...(first === 2001 ? [] : ['--첫씨앗', String(first)]))
      expect(status, stderr).toBe(0)
      return lines.at(-1)
    }
    // 첫 조각이 묠니르일 몫은 꼭 셋에 하나다
    const slow = (book, k) => (book[0] === 'mjolnir' ? 36 : 9) + 2 * k - 1
    const [head, big] = ['큰 몬스터가 처음 맞고 쓰러질 때까지 평균', RISE_RULE.big]
    expect(say(2001, slow)).toBe(`${head} 20.00초 (빈손 ${big}대, 씨앗 2001에서 2004). 8에서 15초 밖이라 빈손 ${big / 2}대로 한 번 바꾼다`)
    expect(say(2005, slow)).toBe(`${head} 20.00초 (빈손 ${big}대, 씨앗 2005에서 2008). 적기만 한다`)
    const next = (sec) => say(2001, () => sec).split('. ')[1]
    // 대수는 열 단위로 맞춘다: 17초면 70.6이 아니라 70이다
    expect([7.99, 8.01, 14.99, 15.01, 17].map(next)).toEqual(['8에서 15초 밖이라 빈손 150대로 한 번 바꾼다', ...Array(2).fill(`8에서 15초 안이라 빈손 ${big}대 그대로 둔다`), ...[80, 70].map((n) => `8에서 15초 밖이라 빈손 ${n}대로 한 번 바꾼다`)])
  })
  it('판정은 줄 파일을 모아 한 번에 말하고, 빈손을 나란히 적는다. 깨진 줄은 파일과 줄 번호를 댄다', () => {
    const [two, bare, trip] = ['자2', '빈손', '확인'].map((name) => join(dir, `${name}.jsonl`))
    const put = (file, list) => writeFileSync(file, list.map(lineOf).join(''))
    const rows = CELLS[2].flatMap(({ runs, ...where }) => Array.from({ length: runs }, (_, i) => ({ ...where, seed: i + 1, done: true, fists: where.how === '이어' ? 8 : 10, sec: 5, lost: 0, slow: 0.05, healable: 0 })))
    put(two, rows)
    put(bare, [16, 18].map((fists, i) => ({ ruler: '떼', walk: '봇', how: '이어', book: [], seed: i + 1, done: true, fists, sec: 8, lost: 0.5, slow: 0.1 + i / 5, healable: 0 })))
    // 씨앗 2는 셋째 단계를, 3은 큰 몬스터를 못 끝냈다: 견주지 않는다
    put(trip, [[1, 6, 6], [2, 4, 3], [3, 6, 5]].flatMap(([seed, legs, whole]) => Array.from({ length: legs }, (_, stage) => ({ ruler: '이어 도는 판', walk: '봇', how: '이어', who: '아무거나', stage, book: Array(stage).fill('aegis'), seed, done: stage < whole, fists: 10 + stage, sec: 2, lost: 0, slow: 0, healable: 0 }))))
    const said = call('판정', two, trip, '--빈손', bare)
    expect(said.status, said.stderr).toBe(0)
    const text = said.lines.join('\n')
    expect(text).toContain('자 2: 넘었다 (다시 뽑아 뒤집힌 몫 0.0%) · 못 끝낸 판 0\n  이어가 덜 든 몫 0.200, 문턱 0.1: 넘음')
    expect(text).toContain('자 3: 판정하지 않는다')
    expect(text).toContain('떼 · 봇: 2판, 주먹 17.000 · 초 8.000 · 잃은 체력 0.500 · 주먹 사이가 0.6초를 넘은 몫 0.200')
    // 첫 무리(단계 0)는 표에 없어 뺀다
    expect(text).toContain('봇 · 아무거나: 끝까지 1/3판, 주먹 65.000 · 초 10.000')
    const table = readFileSync(join(dir, '칸마다.tsv'), 'utf8').split('\n')
    expect([table[0].split('\t').at(-1), table.at(-2)]).toEqual(['돌아올 수 있던 몫', expect.stringContaining('「잃은 체력」에는 니케가 돌려준 것이 안 들어 있')])
    expect(table).toContain(['떼', '봇', '', '이어', '묠아', 96, 0, '8.000', '5.000', '0.000', '0.050', '0.200', '0.000'].join('\t'))
    expect(table).toContain(['이어 도는 판', '봇', 3, '이어', '아아아', 3, 1, '13.000', '2.000', '0.000', '0.000', '', '0.000'].join('\t'))
    const bad = join(dir, '깨진.jsonl')
    writeFileSync(bad, `${JSON.stringify(rows[0])}\n{"fists":987654,"sec"\n`)
    const broken = call('판정', two, bad)
    expect([broken.status, broken.stderr.includes('깨진.jsonl:2 깨진 줄이다'), broken.stderr.includes('987654')]).toEqual([1, true, false])
  })
})
