import * as THREE from 'three'
import { Ink } from './ink'
export const Q = new URLSearchParams(location.search), W = innerWidth, H = innerHeight, num = (k: string, d: number) => Number(Q.get(k) ?? d)
export const YAW = -Math.PI / 4, PITCH = (35 * Math.PI) / 180, RIGHT = new THREE.Vector3(Math.cos(YAW), 0, -Math.sin(YAW)), DOWN = new THREE.Vector3(Math.sin(YAW), 0, Math.cos(YAW)), UP = new THREE.Vector3(0, 1, 0)
export const VIEW = DOWN.clone().multiplyScalar(Math.cos(PITCH)).addScaledVector(UP, Math.sin(PITCH))
export const S = (r: number, d: number, y = 0) => new THREE.Vector3().addScaledVector(RIGHT, r).addScaledVector(DOWN, d).setY(y)
export const span = num('span', 15), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera((-span * W) / H / 2, (span * W) / H / 2, span / 2, -span / 2, 1, 131)
const look = S(num('fr', 0), num('fd', 0), num('fy', 0)); cam.position.copy(look).addScaledVector(VIEW, 60); cam.lookAt(look); cam.updateMatrixWorld()
export const ink = new Ink(W, H, num('ss', 2), num('line', 2.6), 1, 131)
let nid = 1
export interface Put { p: THREE.Vector3; yaw?: number; s?: number; tilt?: number; k?: number; sy?: number; mir?: boolean; hit?: number }
/** 같은 모델 여럿을 한 번에 놓는다 */
export function put(geo: THREE.BufferGeometry, kind: number, list: Put[], noShadow = 0) { const g = geo.clone(), m = new THREE.InstancedMesh(g, ink.mat, list.length), a = new Float32Array(list.length * 4), o = new THREE.Object3D(); o.rotation.order = 'YXZ'
  list.forEach((l, i) => { o.position.copy(l.p); o.rotation.set(l.tilt ?? 0, (l.yaw ?? 0) + YAW, 0); o.scale.setScalar(l.s ?? 1); if (l.sy) o.scale.y *= l.sy; if (l.mir) o.scale.x *= -1; o.updateMatrix(); m.setMatrixAt(i, o.matrix); a.set([1 + (nid++ % 2000), kind, l.k ?? 1, l.hit ? .25 * l.hit : noShadow], i * 4) }); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); m.frustumCulled = false; scene.add(m); return m }
const key = new THREE.Vector3().addScaledVector(RIGHT, -.62).addScaledVector(DOWN, .30).addScaledVector(UP, .80).normalize(), u = ink.mat.uniforms
u.uView!.value.copy(VIEW); u.uRim!.value.copy(new THREE.Vector3().addScaledVector(RIGHT, .62).addScaledVector(DOWN, -.62).addScaledVector(UP, .35).normalize()); u.uFocus!.value.copy(look); u.uFlat!.value = num('flat', 0)
ink.setKey(key, look, Math.max(6, span * 1.15)); ink.m.final!.uniforms.vh!.value = span
export { look }
