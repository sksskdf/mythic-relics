import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { HULL, Painter, RIM } from '../src/look3d/draw'
import { Marks } from '../src/look3d/marks'

/** 그래픽 카드 없이 add · ripen · pen 만 부를 수 있는 Painter */
const bare = () => Object.assign(Object.create(Painter.prototype), { scene: new THREE.Scene(), quiet: [], r: { setRenderTarget() {}, compileAsync: async () => {} }, hull: { uniforms: { uHull: { value: 0 } } } }) as Painter
const added = <M extends THREE.Material>(material: M) => {
  bare().add(new THREE.Mesh(new THREE.BufferGeometry(), material))
  return material
}
/** 빛깔만 섞고 알파는 그대로 두는 꼴 */
const kept = { blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }

describe('몬스터의 검은 윤곽선', () => {
  it('주인공의 것과 굵기가 같고, 함께 굵어진다', () => {
    expect(RIM).toBe(HULL)
    const painter = bare()
    painter.pen = 1.5
    expect(painter).toMatchObject({ rim: RIM * 1.5, hull: { uniforms: { uHull: { value: HULL * 1.5 } } } })
  })

  // 선은 다 그린 화면의 알파에 적힌 앞뒤 차례로 찾는다. 빛 하나라도 알파를 고치면 그 자리의 선이 끊기거나, 빛의 네모난 판을 따라 선이 선다
  it('비치는 것은 알파에 적힌 앞뒤 차례를 건드리지 않고, 빛깔은 하던 대로 섞는다', () => {
    const { OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor } = THREE
    expect(added(new THREE.ShaderMaterial({ transparent: true }))).toMatchObject({ ...kept, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor })
    expect(added(new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending }))).toMatchObject({ ...kept, blendSrc: SrcAlphaFactor, blendDst: OneFactor })
    expect(added(new THREE.ShaderMaterial({ transparent: true, blending: THREE.CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }))).toMatchObject({ ...kept, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
  })

  it('묶어서 넣은 것도, 뒤에서 갈아 끼우는 것도 차례를 건드리지 않는다', async () => {
    const light = () => new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending }))
    const [inside, late, full] = [light(), light(), light().material]
    late.userData.full = full
    const painter = bare()
    painter.add(new THREE.Group().add(inside, late))
    expect(inside.material).toMatchObject(kept)
    await painter.ripen()
    expect(late.material).toBe(full)
    expect(full).toMatchObject(kept)
  })

  it('빛을 담는 판은 모두 비치는 것이다: 땅에 눕는 판도, 선 판도 차례를 지운 채 그려지지 않는다', () => {
    for (const flat of [true, false]) {
      const { mesh } = new Marks(flat, 4, 4)
      bare().add(mesh)
      expect(mesh.material).toMatchObject({ transparent: true, depthWrite: false, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })
    }
  })

  // 윈도우의 WebGL은 flat 을 흉내 내느라 삼각형마다 일을 더 한다: 적의 앞뒤 차례를 그렇게 건네자 내장 그래픽의 한 장이 25 → 45ms가 됐다
  it('어느 셰이더도 값을 flat 으로 건네지 않는다', () => {
    const files = Object.entries(import.meta.glob<string>('../src/look3d/**/*.ts', { query: '?raw', import: 'default', eager: true }))
    expect(files.length).toBeGreaterThan(20)
    expect(files.filter(([, text]) => /\bflat\s+(centroid\s+)?(varying|in|out)\b/.test(text)).map(([name]) => name)).toEqual([])
  })
})
