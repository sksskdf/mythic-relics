import * as THREE from 'three'

import type { Batch, Painter } from '../draw'

/** 그리는 쪽(draw.ts)을 고치지 않고 빌려 쓰는 속. 스토리보드의 화면(카메라의 거리, 몬스터의 검은 테)만 이것을 쓴다 */
export interface Inside {
  scene: THREE.Scene
  cam: THREE.OrthographicCamera
  sun: THREE.OrthographicCamera
  mats: Record<string, THREE.ShaderMaterial>
  depths: Record<string, THREE.ShaderMaterial>
  reach: number
  put: (mesh: THREE.Mesh, kind: string, casts: boolean) => void
}
export const inside = (p: Painter) => p as unknown as Inside

export const SIN = Math.sin((35 * Math.PI) / 180)
/** 그 넓이를 보일 때 그림자가 덮어야 하는 반지름 (draw.ts resize) */
export const reachOf = (half: { x: number; z: number }) => Math.hypot(half.x, half.z) + 1
/** 화면에 보이는 넓이의 반(가로, 미터)을 바꾼다. 버퍼를 새로 만들지 않아 매 장 불러도 된다. 그림자는 적어도 least 미터까지 덮는다: 넓이가 바뀌는 동안 늘 같은 값이면 그림자의 가장자리가 기어 다니지 않는다 */
export function zoom(p: Painter, x: number, aspect: number, least = 0) {
  const at = inside(p)
  const half = { x, z: x / aspect / SIN }
  const tall = half.z * SIN
  Object.assign(at.cam, { left: -x, right: x, top: tall, bottom: -tall })
  at.cam.updateProjectionMatrix()
  const reach = (at.reach = Math.max(least, reachOf(half)))
  Object.assign(at.sun, { left: -reach, right: reach, top: reach, bottom: -reach })
  at.sun.updateProjectionMatrix()
  at.mats.still!.uniforms.uShadowSoft!.value = 0.05 / reach
  return half
}

const INK = 'layout(location = 0) out highp vec4 o; void main(){ o = vec4(.002, .004, .009, 1.); }'
/** 테의 굵기 (미터). 주인공의 테(draw.ts HULL)와 같은 값에서 시작한다 */
export const RIM = { value: 0.075 }
/** 몸을 부풀린 뒷면을 몸보다 back 미터 뒤에 그리는 재질 */
export const rimOf = (vertexShader: string, defines: Record<string, number>, uniforms: Record<string, THREE.IUniform> = {}, back = 0.35) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader: INK, defines: { ...defines, HULL: 1, NEAR: -back }, uniforms: { ...uniforms, uHull: RIM }, side: THREE.BackSide })

/** 몬스터의 묶음에 검은 테를 두른다 */
export function rim(p: Painter, b: Batch, mat: THREE.ShaderMaterial) {
  const m = new THREE.InstancedMesh(b.mesh.geometry, mat, b.cap)
  m.instanceMatrix = b.mesh.instanceMatrix
  m.frustumCulled = false
  m.onBeforeRender = () => void (m.count = b.count)
  p.add(m)
  return m
}
export const rimFoe = (p: Painter) => {
  const mat = rimOf(inside(p).mats.foe!.vertexShader, { FOE: 1 }, {}, 0.3)
  return (b: Batch) => rim(p, b, mat)
}
