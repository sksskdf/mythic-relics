import base from './vite.config.mjs'
// 3D 견본용 서버: 땅에 박아 넣던 안쪽 나무를 따로 내놓고(그림자 타원 없이), 표지물의 바닥 그림자도 뺀다. 디스크의 src 는 그대로다
const patch = {
  name: 'look-3d', enforce: 'pre',
  transform(code, id) {
    const f = id.replaceAll('\\', '/')
    const swap = (rep) => { for (const [a, b] of rep) { if (!code.includes(a)) throw new Error('못 찾음: ' + a); code = code.replace(a, b) } return code }
    if (f.endsWith('/src/render/ground.ts') && !f.includes('3d-clay')) return swap([
      ['g.drawImage(p, Math.round(x - (p.width >> 1)), Math.round(y - p.height))', 'props.push({ x: x0 + x, y, c: p, big: true })'],
      ["g.drawImage(mask, 0, 0)", 'if (!(globalThis as any).__noMask) g.drawImage(mask, 0, 0)'],
    ])
    if (f.endsWith('/src/render/landmarks.ts') && !f.includes('3d-clay')) return swap([['function shadow(g: CanvasRenderingContext2D, cx: number, y: number, rx: number) {', 'function shadow(g: CanvasRenderingContext2D, cx: number, y: number, rx: number) {\n  return']])
  },
}
export default { ...base, plugins: [patch], server: { ...base.server, port: 5201 }, cacheDir: base.cacheDir + '-look' }
