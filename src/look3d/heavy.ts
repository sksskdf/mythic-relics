import * as THREE from 'three'

import { THOR_RELIC_IDS } from '../data/classes'
import type { FoeKind } from '../data/world'
import type { Bullet, Foe, RunEvent } from '../game/run'

/** ?heavy: 만날 수 있는 가장 붐비는 싸움보다 무거운 장면. 적 107마리가 화면 안을 돌며 돌진하고 불을 쏘고, 토르의 천둥이 규칙보다 네 배 자주 치고, 토르의 유물 셋을 돌아가며 쓰고, 화면을 두 겹 반 덮는 빛이 얹힌다 */

const COUNT = 107
const KINDS: FoeKind[] = ['grunt', 'grunt', 'runner', 'shooter', 'grunt', 'runner', 'brute', 'grunt', 'bat', 'elite']
/** 화면의 반을 덮는 빛이 다섯 */
const LIGHTS = 5
const FIRES = 16
/** 천둥과 튀는 번개 사이 (초). 규칙은 5초와 2초다 */
const STORM = 1.2
/** 토르의 유물 하나를 쓰는 시간 (초): 1분에 셋을 모두 잰다 */
const TURN = 20

/** 화면(view)을 누르면 잰다고 알리고, 누르면 시작한다 */
export function invite(el: HTMLElement, view: HTMLElement, start: () => void) {
  el.className = 'big'
  el.innerHTML = '<b>화면을 누르면 시작합니다</b><p>1분 동안 붐비는 싸움을 돌려 빠르기를 잽니다.</p><p>저전력 모드는 꺼 주세요. 화면이 어두워지려 하면 살짝 누르면 됩니다.</p>'
  view.addEventListener('pointerup', () => {
    el.className = el.textContent = ''
    start()
  }, { once: true })
}

/** 재는 동안 화면이 저절로 꺼지지 않게 붙든다. 못 붙들게 하는 기기나 자리도 있다 */
export class Awake {
  held = false
  private lock?: WakeLockSentinel
  async hold() {
    try {
      this.lock = await navigator.wakeLock.request('screen')
      this.held = true
      // 화면이 가려지면 브라우저가 놓는다
      this.lock.addEventListener('release', () => (this.held = false))
    } catch {
      this.held = false
    }
  }
  drop() {
    void this.lock?.release()
  }
}

/** 휴대폰을 들고도 읽히게 큰 글씨로 적은 결과. 기준에 못 미친 줄은 빛깔이 다르다 */
export function showResult(el: HTMLElement, r: { fps: number; slow: number; worst: number; under: number; open: number }, detail: string) {
  const rows: [name: string, value: string, good: boolean, want: string][] = [
    ['평균', `${r.fps.toFixed(0)}장`, true, '1초에 그린 수'],
    // 사파리는 시각을 1ms로 깎아 적는다: 고르게 30장을 그려도 33과 34가 섞인다
    ['느린 5%', `${r.slow.toFixed(0)}ms`, r.slow < 34.5, '33ms 안 (±1)'],
    ['가장 느린 1초', `${r.worst.toFixed(0)}장`, !r.under, '30장 위'],
    ['뜨는 데', `${(r.open / 1000).toFixed(1)}초`, r.open <= 8000, '8초 안'],
  ]
  el.className = 'big done'
  el.innerHTML = `<b>${rows.every(([, , good]) => good) ? '기준을 모두 넘었습니다' : '기준에 못 미친 것이 있습니다'}</b><dl>${rows.map(([name, value, good, want]) => `<div${good ? '' : ' class="low"'}><dt>${name}<small>${want}</small></dt> <dd>${value}</dd></div>`).join(' ')}</dl><p></p>`
  el.querySelector('p')!.textContent = `30장 아래로 떨어진 1초 ${r.under}번 · ${detail}`
}

/** 규칙 밖의 꼭두각시 적. 주인공 둘레의 화면 안을 돌고, 차례로 쓰러졌다 다시 선다 */
export class Crowd {
  readonly foes: Foe[]
  readonly bullets: Bullet[]
  readonly lights = new THREE.Group()
  private readonly mat: THREE.ShaderMaterial
  private t = 0
  private due = 0
  private storm = 0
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

  /** 지금 쓸 토르의 유물 */
  get relic() {
    return THOR_RELIC_IDS[Math.floor(this.t / TURN) % THOR_RELIC_IDS.length]!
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
    this.storm -= dt
    if (this.storm <= 0) {
      this.storm = STORM
      const near = [...this.foes].sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y)).slice(0, 12)
      out.push({ type: 'thunder', x: hero.x, y: hero.y, r: 64 }, { type: 'ring', x: hero.x, y: hero.y, r: 50 })
      for (const f of near) out.push({ type: 'hit', x: f.x, y: f.y - 6, amt: 1, crit: true, color: '', big: false, src: 'storm', boss: false })
      for (let i = 0; i < 3; i++) out.push({ type: 'bolt', pts: near.slice(i * 4, i * 4 + 4).map((f) => [f.x, f.y]) })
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
