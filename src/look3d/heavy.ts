import * as THREE from 'three'

import type { FoeKind } from '../data/world'
import type { Bullet, Foe, RunEvent } from '../game/run'

/** ?heavy: 만날 수 있는 가장 붐비는 싸움보다 무거운 장면. 적 107마리가 화면 안을 돌며 돌진하고 불을 쏘고, 화면을 두 겹 반 덮는 빛이 얹힌다 */

const COUNT = 107
const KINDS: FoeKind[] = ['grunt', 'grunt', 'runner', 'shooter', 'grunt', 'runner', 'brute', 'grunt', 'bat', 'elite']
/** 화면의 반을 덮는 빛이 다섯 */
const LIGHTS = 5
const FIRES = 16

/** 규칙 밖의 꼭두각시 적. 주인공 둘레의 화면 안을 돌고, 차례로 쓰러졌다 다시 선다 */
export class Crowd {
  readonly foes: Foe[]
  readonly bullets: Bullet[]
  readonly lights = new THREE.Group()
  private readonly mat: THREE.ShaderMaterial
  private t = 0
  private due = 0
  private next = 0
  private id = -1

  constructor() {
    this.foes = Array.from({ length: COUNT }, (_, i) => ({ id: this.id--, kind: KINDS[i % KINDS.length], hp: 1, aggro: true, x: 0, y: 0, r: 5, speed: 60, flash: 0, wind: 0, dashT: 0, vx: 0, vy: 0, cd: 0, pack: i, relic: i % 40 === 9 }) as Foe)
    this.bullets = Array.from({ length: FIRES }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 1, dmg: 0 }))
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { t: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 v; uniform float t;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main(){ float a = n(v * 6. + t) * .6 + n(v * 17. - t) * .4, bolt = .012 / (abs(v.x - .5 + (a - .5) * .4) + .012); gl_FragColor = vec4(vec3(1., .72, .3) * (.05 * a + .35 * bolt * smoothstep(.5, .2, abs(v.y - .5))), 1.); }`,
    })
    for (let i = 0; i < LIGHTS; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat)
      m.frustumCulled = false
      m.renderOrder = 9
      this.lights.add(m)
    }
  }

  /** half 는 규칙의 길이로 잰 화면의 반. 쓰러뜨린 것을 규칙의 사건 꼴로 돌려준다 */
  step(dt: number, hero: { x: number; y: number }, half: { x: number; y: number }): RunEvent[] {
    this.t += dt
    this.due -= dt
    const out: RunEvent[] = []
    if (this.due <= 0) {
      this.due = 0.12
      const f = this.foes[this.next++ % COUNT]!
      out.push({ type: 'kill', x: f.x, y: f.y, kind: f.kind, id: f.id, region: 6 } as RunEvent)
      f.id = this.id--
    }
    this.foes.forEach((f, i) => {
      const a = i * 2.4 + this.t * (0.25 + (i % 5) * 0.06)
      const r = Math.sqrt((i + 0.5) / COUNT) * 0.92
      f.x = hero.x + Math.cos(a) * r * half.x
      f.y = hero.y + Math.sin(a) * r * half.y
      // 저마다 다른 박자로 맞고, 웅크리고, 내달리고, 불을 모은다
      const beat = (this.t + i * 0.37) % 1.6
      f.flash = Math.max(0, 0.14 - (beat % 0.5))
      f.wind = beat < 0.45 ? 0.45 - beat : 0
      f.dashT = beat >= 0.45 && beat < 0.9 ? 0.9 - beat : 0
      f.vx = -Math.sin(a)
      f.vy = Math.cos(a)
      f.cd = beat
    })
    this.bullets.forEach((b, i) => {
      const a = i * 1.9 + this.t * 0.9
      const r = 0.25 + 0.6 * ((i * 0.618) % 1)
      Object.assign(b, { x: hero.x + Math.cos(a) * r * half.x, y: hero.y + Math.sin(a) * r * half.y, vx: -Math.sin(a) * 62, vy: Math.cos(a) * 62 })
    })
    return out
  }

  /** 빛을 화면 앞에 세운다 (미터) */
  shine(x: number, z: number, half: { x: number; z: number }, camera: THREE.Quaternion) {
    this.mat.uniforms.t!.value = this.t * 3
    this.lights.children.forEach((m, i) => {
      m.position.set(x + Math.sin(i * 2.1 + this.t) * half.x * 0.5, 1, z)
      m.quaternion.copy(camera)
      m.scale.set(half.x, half.z * 2, 1)
    })
  }
}
