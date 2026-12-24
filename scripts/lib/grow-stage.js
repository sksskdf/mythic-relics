// 페이지 안의 무대 (scripts/grow-shots.mjs 가 끼운다): 자리를 잡고, 적을 세우고, 단계마다 똑같이 한 번 휘두른다
;(() => {
  const N = window.__night
  const { run, grow, STEPS, night } = N
  N.governor.feed = () => false
  for (const e of document.querySelectorAll('body > *')) if (!e.querySelector?.('#view') && e.id !== 'view' && e.tagName !== 'SCRIPT') e.style.display = 'none'
  const draw = N.painter.draw.bind(N.painter)
  let show = true
  N.painter.draw = (x, z) => show && draw(x, z)
  // 규칙이 저절로 하는 것을 끈다: 적을 부르지 않고, 유물도 줍지 않는다
  for (const f of ['spawn', 'places', 'relicActs']) run[f] = () => {}
  const stats = run.stats.bind(run)
  run.stats = () => ({ ...stats(), reach: STEPS[grow.stage].reach, interval: 0.75, crit: 0 })
  // 넓은 길 한가운데, 성소가 아닌 자리
  const open = (x, y, r) => {
    for (let i = 0; i < 24; i++) for (const k of [0.35, 0.7, 1]) if (run.blocked(x + Math.cos(i * 0.2618) * r * k, y + Math.sin(i * 0.2618) * r * k * 0.62)) return false
    return !run.safeAt(x, y)
  }
  const spots = run.map.route.filter(([x, y]) => x > run.hero.x + 60 && x < run.hero.x + 1500 && open(x, y, 120))
  let now = 1e8
  const tick = () => window.__tick((now += 1000 / 60 - 1e-3))

  window.__still = ({ n, foes, when, book }) => {
    const h = run.hero
    grow.stage = n
    ;[h.x, h.y] = spots[Math.min(spots.length - 1, 2)]
    h.face = 0
    run.foes.length = run.gems.length = run.bullets.length = 0
    if (n === STEPS.length - 1 && !run.hasClass('thor')) {
      run.choose({ id: 'mjolnir', level: 5, up: 5, synergy: null })
      run.choose({ id: 'megingjord', level: 5, up: 5, synergy: null })
      run.choose({ id: 'fuse', cls: 'thor', level: 0, synergy: null })
      run.pickQueue.length = run.reveal = 0
      run.picking = null
    }
    const list = foes.map(([kind, x, y]) => {
      const f = run.addFoe(kind, h.x + x, h.y + y, 6, 0.5, 0)
      f.aggro = true
      f.hp = f.max = 1e6
      return f
    })
    const at = [h.x, h.y]
    /** 적을 제자리에 붙든다: 단계마다 같은 그림이어야 빛만 견준다 */
    const pin = () => {
      list.forEach((f, i) => Object.assign(f, { x: at[0] + foes[i][1], y: at[1] + foes[i][2], kx: 0, ky: 0, cd: 9, wind: 0, dashT: 0 }))
      ;[h.x, h.y, h.hp, h.hurt] = [...at, h.max, 9]
    }
    window.__hit = null
    show = false
    // 서서 숨을 고르고, 신이 되는 순간의 빛이 다 가실 때까지 기다린다
    for (let i = 0; i < 260; i++) {
      run.atk = 99
      night.asking = night.over = null
      pin()
      tick()
    }
    const { mover } = N.hero
    mover.slash.arm = -1
    mover.slash.t = 0.3
    window.__hit = (g) => g.struck.forEach((f) => (f.flash = 0.14))
    run.atk = 0
    const steps = Math.round(when * 60) + 1
    for (let i = 0; i < steps; i++) {
      show = i === steps - 1
      pin()
      tick()
    }
    const v = document.querySelector('#view')
    const c = document.createElement('canvas')
    ;[c.width, c.height] = [v.width, v.height]
    const g = c.getContext('2d')
    g.drawImage(v, 0, 0)
    if (book) {
      // 왼쪽 아래의 책: 조각 없음 · 하나 · 둘 · 셋 · 다섯 · 여섯
      const { drawBook, BOOK } = window.__book
      const got = [0, 1, 2, 3, 5, 6][n]
      g.translate(24, c.height - 24 - BOOK.h * book)
      g.scale(book, book)
      drawBook(g, { ...(got ? { left: 'mjolnir', right: 'megingjord' } : {}), got, fresh: got && got < 6 ? 1 : 0, whole: got === 6 ? 1 : 0 })
    }
    return { url: c.toDataURL('image/jpeg', 0.93), foes: run.foes.length, spots: spots.length, swings: N.feel.swings.length, thor: run.hasClass('thor'), over: night.over }
  }
})()
