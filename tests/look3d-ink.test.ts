import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { HULL, Painter, RIM } from '../src/look3d/draw'
import { viewOf } from '../src/look3d/land'
import { Marks } from '../src/look3d/marks'

/** 그래픽 카드 없이 add · ripen · pen 만 부를 수 있는 Painter */
const bare = () => Object.assign(Object.create(Painter.prototype), { scene: new THREE.Scene(), quiet: [], r: { setRenderTarget() {}, compileAsync: async () => {} }, hull: { uniforms: { uHull: { value: 0 } } } }) as Painter
const added = <M extends THREE.Material>(material: M) => {
  bare().add(new THREE.Mesh(new THREE.BufferGeometry(), material))
  return material
}
const [SOURCE] = Object.values(import.meta.glob<string>('../src/look3d/draw.ts', { query: '?raw', import: 'default', eager: true })) as [string]
/** 마지막 패스의 글에서, 화소의 차례와 네 이웃의 차례를 보고 선을 얼마나 그을지 정하는 대목을 떼어 온다. 1이면 다 긋고 0이면 비운다 */
const inked = (() => {
  const [start, gather, hero, body] = [/lo = me, low = (.+?), f;/, /LOOK\(d \* px\) (.+?) d = vec2/, /if \((a > \.2.+?)\) return 0\.;/, /float body = (.+?);/].map((r) => r.exec(SOURCE)![1])
  return new Function('a', 'beside', `const { abs, max, min } = Math; let me = abs(a), lo = me, low = ${start}, side = 0; for (const f of beside) { side = max(side, f); ${gather} } return ${hero} ? 0 : 1 - (${body})`) as (a: number, beside: number[]) => number
})()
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

  it('가는 가지의 끝을 메울 판과, 테를 찾을 둘레를 고르는 판을 물려 준다', () => {
    const pass = () => ({ mat: { uniforms: {} as Record<string, THREE.IUniform> }, run() {} })
    const target = (width: number) => ({ width, height: width, texture: new THREE.Texture() })
    const finish = (width: number) => {
      const [out, mips] = [pass(), [2, 4, 8, 16].map((k) => target(width / k))]
      for (const name of ['t', 'bloom', 'near', 'crowd', 'rim', 'px', 'first']) out.mat.uniforms[name] = { value: new THREE.Vector2() }
      const painter = Object.assign(bare(), { hdr: target(width), mips, down: { ...pass(), mat: out.mat }, up: { ...pass(), mat: out.mat }, out, cam: { right: 5, top: 5 }, pen: 1 })
      ;(painter as unknown as { finish(): void }).finish()
      const at = (name: string) => mips.findIndex((m) => m.texture === out.mat.uniforms[name]!.value)
      return { near: at('near'), crowd: at('crowd') }
    }
    // 테가 굵은 화면(화소로 여섯 넘게)은 한 칸 더 넓게 번진 판에서 고른다
    expect(finish(600)).toEqual({ near: 0, crowd: 2 })
    expect(finish(1000)).toEqual({ near: 0, crowd: 3 })
  })

  it('빛을 번지게 하는 패스도 알파를 건드리지 않는다: 테를 찾을 둘레가 그 판의 알파에 적혀 있다', () => {
    expect(SOURCE).toContain('over(this.up.mat)')
  })

  // 문턱 하나로는 두 화면을 함께 맞출 수 없다: 51이면 휴대폰 맨 위의 적이 옅어지는 조각으로 읽혀 선이 흐려지고, 45면 컴퓨터에서 넷 가운데 셋이 덮인 화소가 온몸으로 읽혀 선의 안쪽이 톱니가 된다
  it('반만 덮인 화소는 어느 화면의 어디에 선 적이든 덮인 만큼 비우고, 온전한 몸은 그대로 둔다', () => {
    for (const [w, h] of [[1280, 720], [1920, 1080], [390, 844], [360, 640], [844, 390]] as const) {
      const deep = viewOf(w, h).half.z / 2
      for (const who of [60 - deep, 60, 60 + deep]) {
        // 뒤가 땅일 때와, 조금 뒤에 선 나무나 풀일 때. 바로 뒤에 선 것과 반씩 섞이면 주인공의 몸과 같은 값(1)이 된다
        for (const back of [0, 4 - who, 2 - who]) {
          for (const covered of [0.25, 0.5, 0.75]) {
            const a = who * covered + back * (1 - covered)
            expect(inked(a, [who, a, back, a]), `${w}×${h} ${who} ${back} ${covered}`).toBeCloseTo(1 - covered, 1)
          }
          expect(inked(who, [who, who, back, who])).toBe(1)
          // 바로 앞에 다른 적이 겹쳐 서도 온몸이다
          expect(inked(who, [who + 3, who, back, who])).toBe(1)
          // 적의 곁을 지나는 가는 풀잎은 네 이웃보다 뒤에 있다: 다 긋되, 넘치면 빛깔이 음수가 되어 회색 점으로 남는다
          expect(inked(back - 6, [who, back, back, back])).toBe(1)
        }
        // 주인공의 몸은 적의 곁에서도, 나무 앞에서도 비운다
        expect(inked(1, [who, 1, 0, 1])).toBe(0)
        expect(inked(1, [1, 1, 4 - who, 1])).toBe(0)
      }
    }
  })

  // 윈도우의 WebGL은 flat 을 흉내 내느라 삼각형마다 일을 더 한다: 적의 앞뒤 차례를 그렇게 건네자 내장 그래픽의 한 장이 25 → 45ms가 됐다
  it('어느 셰이더도 값을 flat 으로 건네지 않는다', () => {
    const files = Object.entries(import.meta.glob<string>('../src/look3d/**/*.ts', { query: '?raw', import: 'default', eager: true }))
    expect(files.length).toBeGreaterThan(20)
    expect(files.filter(([, text]) => /\bflat\s+(centroid\s+)?(varying|in|out)\b/.test(text)).map(([name]) => name)).toEqual([])
  })
})
