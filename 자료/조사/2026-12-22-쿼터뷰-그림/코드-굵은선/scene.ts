import * as THREE from 'three'
import { KIND } from './ink'
import { geometry, shape, type Shape } from './sdf'
import { hero } from './hero'
import { bear, mushroom, owl, snake } from './foes'
import { fight } from './fight'
import { H, Q, S, W, cam, ink, look, num, put, scene, span } from './kit'
const who = Q.get('who')
if (who) { const plane = shape(); plane.pos.push(-20, 0, -20, 20, 0, -20, 20, 0, 20, -20, 0, 20); for (let i = 0; i < 4; i++) { plane.nor.push(0, 1, 0); plane.col.push(0, 0, 0); plane.par.push(0, 0, 0, 0) } plane.idx.push(0, 2, 1, 0, 3, 2); put(geometry(plane), KIND.ground, [{ p: new THREE.Vector3() }])
  const M: Record<string, () => Shape> = { hero, mushroom, snake, bear, owl, mushroom2: () => mushroom(1), snake2: () => snake(1), bear2: () => bear(1), owl2: () => owl(1) }, list = who.split(','), t0 = performance.now()
  list.forEach((w, i) => { const g = geometry(M[w]!()), foe = w !== 'hero', cols = num('cols', 4); put(g, foe ? KIND.foe : KIND.hero, [{ p: S(((i % cols) - (Math.min(cols, list.length) - 1) / 2) * num('gap', 2.3), Math.floor(i / cols) * 3), yaw: num('yaw', .35) }]) })
  ;(window as never as Record<string, unknown>).__info = { ms: Math.round(performance.now() - t0) } }
else fight(ink, look, span, W / H)
ink.render(scene, cam); ink.render(scene, cam); if (Q.get('hud')) (await import('./hud')).hud()
;(window as never as Record<string, unknown>).__measure = async (n: number) => { const gl = ink.r.getContext(), px = new Uint8Array(4), t: number[] = []; ink.r.info.autoReset = false; ink.r.info.reset(); ink.render(scene, cam); const tri = ink.r.info.render.triangles, calls = ink.r.info.render.calls; for (let i = 0; i < n + 5; i++) { const a = performance.now(); ink.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i >= 5) t.push(performance.now() - a) } t.sort((a, b) => a - b); const e = gl.getExtension('WEBGL_debug_renderer_info'); return { mid: t[n >> 1], max: t[n - 1], tri, calls, gpu: gl.getParameter(e!.UNMASKED_RENDERER_WEBGL) } }
;(window as never as Record<string, unknown>).__info = [Math.round(performance.now()), Math.round((globalThis as never as { __t: number }).__t)]; document.title = 'ok'
