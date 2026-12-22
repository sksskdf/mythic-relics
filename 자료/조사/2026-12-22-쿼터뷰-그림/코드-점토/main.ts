import * as THREE from 'three'
import { Studio, bakeAll, place, printTexture, uni, type Put } from './clay'
const q = new URLSearchParams(location.search), W = innerWidth, H = innerHeight, only = q.get('only')
const st = new Studio(W, H, Number(q.get('ss') ?? 1)); st.opt.expo = Number(q.get('e') ?? 0.52); uni.tPrint.value = printTexture()
export const PITCH = THREE.MathUtils.degToRad(35)
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 140)
/** 화면 세로 vh칸, (r, d) 를 가운데로 */
const aim = (vh: number, r: number, y: number, d: number) => { const a = W / H; Object.assign(cam, { left: (-vh * a) / 2, right: (vh * a) / 2, top: vh / 2, bottom: -vh / 2 }); cam.position.set(r, y + Math.sin(PITCH) * 60, d + Math.cos(PITCH) * 60); cam.lookAt(r, y, d); cam.updateProjectionMatrix(); cam.updateMatrixWorld() }
const C = (h: number, k: number) => new THREE.Color(h).multiplyScalar(k)
uni.uL.value.set(0.5, 0.78, 0.36).normalize(); uni.uKey.value.copy(C(0xfff0dc, 1.0)); uni.uSky.value.copy(C(0x90a8ff, 0.42)); uni.uGnd.value.copy(C(0x6a4a9a, 0.26)); uni.uRimD.value.set(-0.55, 0.45, -0.7).normalize(); uni.uRim.value.copy(C(0x8ab4ff, 0.75)); uni.uFillD.value.set(-0.7, 0.2, 0.7).normalize(); uni.uFill.value.copy(C(0x8a9cff, 0.22))
const run = async () => {
  const t0 = performance.now(); let info: any
  if (only) { const keys = only.split(','), { geo, ms } = await bakeAll(keys, Number(q.get('q') ?? 1)), yaw = Number(q.get('yaw') ?? 0), gap = Number(q.get('gap') ?? 2)
    const puts: Put[] = keys.map((key, i) => ({ key, p: new THREE.Vector3((i - (keys.length - 1) / 2) * gap, 0, 0), yaw, fill: Number(q.get('fill') ?? 0) })); place(st, geo, puts); const { ground } = await import('./ground'); st.scene.add(ground(() => 0, () => [9, 0.3, 0, 1], 12, 12, 0.25))
    if (q.has('sil')) { st.clay.fragmentShader = 'layout(location=0) out highp vec4 o; void main(){ o = vec4(0.,0.,0.,1.); }'; st.gclay.fragmentShader = 'layout(location=0) out highp vec4 o; void main(){ o = vec4(1.); }'; st.opt.bloom = 0 }
    const vh = Number(q.get('vh') ?? 2.6); aim(vh, 0, Number(q.get('y') ?? 0.7), 0); st.opt.dofR = 0; st.opt.vig = 0.1; st.render(cam, [12, 12]); info = { ms } }
  else { const m = await import('./world2'); info = await m.build(st, cam, aim, q) }
  ;(window as any).__info = { ...info, load: Math.round(performance.now() - t0) }; document.title = 'ok' }
run().catch((e) => { console.error(e.stack); document.title = 'ok' })
