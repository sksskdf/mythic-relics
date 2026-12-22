import { loadWorld } from './world'
const W = await loadWorld(), now = W.now as any, HX = now.hero.x, HY = now.hero.y, k = Math.SQRT1_2
// 화면 축(r 오른쪽, d 앞쪽)으로 돌린다
const rd = (x: number, y: number) => { const a = (x - HX) / 16, b = (y - HY) / 16; return [+((a - (-b) * -1 * -1) * 0 + (a * k + b * k)).toFixed(2), +((-a * k + b * k)).toFixed(2)] }
const items = W.items.map((i) => [i.name, ...rd(i.x, i.y)])
const route = W.map.route.map(([a, b]: any) => rd(a, b)).filter(([r, d]: any) => Math.abs(r) < 26 && Math.abs(d) < 30)
let mask = ''; for (let d = -26; d <= 26; d += .5) { for (let r = -20; r <= 20; r += .5) { const x = r * k - d * k, y = r * k + d * k; mask += W.walk(HX + x * 16, HY + y * 16) ? '.' : '#' } mask += '\n' }
const map = (l: any[]) => l.map((f) => [f.k?.replace(/actor\/(\w+)~.*/, '$1'), ...rd(f.x, f.y)])
;(window as any).__dump = { items, route, mask, foes: map(now.foes), bullets: map(now.bullets), waves: map(now.shots) }
document.title = 'ok'
