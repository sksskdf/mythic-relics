import * as THREE from 'three'

import { HERO_R, type Run, type RunEvent } from '../game/run'
import { PARTS, seatsOf, type ShardId } from '../game/shards'
import type { Batch, Painter } from './draw'
import type { Deed } from './feats'
import { Glyphs, GLYPHS, glyphUniforms, type Held } from './glyphs'
import { METER, type Land } from './land'
import { MARK, type Rigged } from './models/doll'
import { Mover, type Seen } from './moves'
import type { Pack } from './pack'
import { B, BONE_COUNT, EXTRAS, pack16 } from './rig'
import { godNow } from './shard-light'
import type { Near } from './tome'

/**
 * 주인공: 큰 이야기책을 진 청년. 규칙이 알려 준 것과 지난 시간을 넣으면 걷고 베고 쓰러지는 몸이 그려진다. 규칙은 읽기만 한다.
 *
 * 끼우는 법
 *   const load = packFrom(location.search)                       // pack.ts: 기본은 책, ?pack=bell 이면 종
 *   const hero = new Hero(painter, land, await bakeHero(load), load)
 *   hero.update(readHero(run, events, land), dt)                 // 규칙이 dt 초 나아간 뒤마다
 *   hero.draw()                                                  // 화면을 그리기 전에 한 번
 * 얼굴 여덟 가운데 하나로 하려면 bakeHero(load, { head: 'head3' }). 아직 고르는 중이면 head 에 다 빚은 머리를 줄 약속을 넣는다
 *
 * 같은 모양을 다른 재질로 한 번 더 그리려면(짙은 테) 그 메시에도 뼈 셈을 건다. 걸지 않으면 차렷한 채로 그려진다
 *   for (const b of hero.parts) 테.onBeforeRender = b.mesh.onBeforeRender
 */

/** 모델(키 1.95)을 규칙의 몸 크기에 맞춘다 */
export const SIZE = 0.9

// ===== 규칙 읽기 =====
/** 이보다 멀리(규칙의 길이) 있는 것은 떠 있는 책의 뒤에 들지 않는다 */
const ROUND = 90
/** 적은 규칙의 반지름보다 이만큼 넓고 높게 그려진다 (foes.ts 의 모델을 잰 값) */
const FOE = { wide: 1.8, high: 5.2 }
/** 적의 불: 떠서 나는 높이와 보이는 크기의 반 (미터, danger.ts), 이만큼(초) 앞까지 내다본다 */
const FIRE = { low: 0.3, high: 0.8, size: 0.25, ahead: 0.14 }

/** 규칙(run.ts moveFoes)의 돌진: 이만큼(초) 동안 제 걸음의 이만큼 배로 내닫는다. 땅에 그려지는 예고 길이 그 길이다 */
const DASH = { run: 0.45, speed: 2.4 }

/** 곁의 적과 적의 불이 화면에서 차지하는 자리. 돌진을 벼르거나 내닫는 적은 그 길도 넣는다 */
function nearBy(run: Run, land: Pick<Land, 'at'>): Near[] {
  const h = run.hero
  const out: Near[] = []
  /** 두 점을 모두 담는 자리 */
  const add = (x: number, y: number, x2: number, y2: number, size: number, low: number, high: number) => {
    const [a, b] = [land.at(x, y), land.at(x2, y2)]
    out.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, wide: Math.abs(a.x - b.x) / 2 + size, deep: Math.abs(a.z - b.z) / 2, low, high })
  }
  for (const f of run.foes) {
    if (f.hp <= 0) continue
    // 멀리서 벼르는 적의 길도 책 뒤까지 온다: 거리로 거르기 전에 넣는다. 벼르고 치는 판에서는 벼를 때 이미 쪽을 정한다
    if (f.wind > 0 || f.dashT > 0) {
      const d = Math.hypot(h.x - f.x, h.y - f.y) || 1
      const [dx, dy] = f.dashT > 0 || run.blows ? [f.vx, f.vy] : [(h.x - f.x) / d, (h.y - f.y) / d]
      const r = f.r + HERO_R
      const far = f.speed * DASH.speed * (f.dashT > 0 ? f.dashT : DASH.run) + r
      add(f.x, f.y, f.x + dx * far, f.y + dy * far, r * METER, 0, 0.1)
    }
    if (Math.abs(f.x - h.x) < ROUND && Math.abs(f.y - h.y) < ROUND) add(f.x, f.y, f.x, f.y, f.r * METER * FOE.wide, 0, f.r * METER * FOE.high)
  }
  for (const b of run.bullets) if (Math.abs(b.x - h.x) < ROUND && Math.abs(b.y - h.y) < ROUND) add(b.x, b.y, b.x + b.vx * FIRE.ahead, b.y + b.vy * FIRE.ahead, FIRE.size, FIRE.low, FIRE.high)
  return out
}

/** 쇠장갑: 마주 걷는 쪽에서 오는 것이 이만큼(규칙의 길이) 안에 들면 손을 내민다. 탄과, 몸으로 치려는 적 */
const COMING = { shot: 45, dash: 62 }
/** 규칙에서 (dx, dy) 쪽이 세계의 어느 방향인가 */
const yawOf = (dx: number, dy: number) => Math.atan2(dx, dy)
/** 고른 유물이 시키는 것: 규칙이 받아 주고 당겨 주는 조건을 그대로 본다 */
function deedOf(run: Run, events: readonly RunEvent[]): Deed {
  const thor = run.thor
  if (!thor?.relic) return {}
  const { hero: h, move } = run
  const out: Deed = { chariot: thor.relic === 'chariot' }
  if (thor.relic === 'gloves') {
    const { x, y } = thor.stride
    let near = Infinity
    /** (dx, dy) 쪽에 있는 것이 다가온다: 그쪽으로 걷고 있으면 가장 가까운 것을 본다 */
    const see = (dx: number, dy: number, far: number) => {
      const d = Math.hypot(dx, dy)
      if (d > far || d >= near || x * dx + y * dy < 0.4 * d) return
      near = d
      out.guard = yawOf(dx, dy)
    }
    for (const b of run.bullets) if ((h.x - b.x) * b.vx + (h.y - b.y) * b.vy > 0) see(b.x - h.x, b.y - h.y, COMING.shot)
    for (const f of run.foes) if (f.hp > 0 && (f.dashT > 0 || f.wind > 0 || f.blow)) see(f.x - h.x, f.y - h.y, COMING.dash)
  }
  const l = thor.line
  if (l && h.moving && move.x * (l.x2 - l.x) + move.y * (l.y2 - l.y) < 0) out.line = { yaw: yawOf(l.x2 - l.x, l.y2 - l.y), k: l.k }
  for (const e of events) {
    if (e.type === 'thorCatch' && (!out.caught || e.called)) out.caught = { yaw: yawOf(e.dx, e.dy), called: e.called }
    // 이 사건의 자리는 적의 것이다
    else if (e.type === 'thorPull') out.haul = yawOf(e.x - h.x, e.y - h.y)
  }
  return out
}

/** 신이 된 책의 두 쪽에 앉은 유물: 왼쪽과 오른쪽의 첫 자리다 */
function pairOf(book: readonly ShardId[]): [ShardId, ShardId] {
  const seats = seatsOf(book)
  const [left, right] = [0, PARTS].map((n) => seats.find((s) => s.seat === n)!.id)
  return [left!, right!]
}

/** 규칙과 이번 걸음의 사건에서 주인공이 할 몸짓과 책에 켜질 것을 읽는다 (자리는 미터) */
export function readHero(run: Run, events: readonly RunEvent[], land: Pick<Land, 'at'>): Seen & Held {
  const now: Seen & Held = { ...land.at(run.hero.x, run.hero.y), down: run.down > 0, thor: godNow(run) !== null, relics: run.fist ? [...new Set(run.fist.book)] : Object.keys(run.relics), spare: run.slotted(), relic: run.thor?.relic ?? null, pair: run.fist?.god ? pairOf(run.fist.book) : null, ...deedOf(run, events) }
  // 책이 등을 떠나 있는 동안에만 본다
  if (now.thor) now.near = nearBy(run, land)
  // 고른 유물로 부른 벼락은 땅을 눌러 부른 것이 아니다
  const relic = events.some((e) => e.type === 'thorCall')
  for (const e of events) {
    if (e.type === 'swing') now.slash = Math.atan2(Math.cos(e.a), Math.sin(e.a))
    else if (e.type === 'hurt') now.hurt = e.big ? 1 : 0.4
    else if (e.type === 'thunder' && !relic) now.call = true
  }
  return now
}

// ===== 빚기 =====
/** 부품 하나를 워커에서 빚는다. 이름은 models/hero.ts 의 것이고(얼굴 여덟은 head1 ~ head8), coarse 를 키우면 면이 준다 (느린 기기) */
export const bakeApart = (name: string, coarse = 1) =>
  new Promise<Rigged>((resolve, reject) => {
    const w = new Worker(new URL('./models/hero-bake.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<Rigged>) => {
      w.terminate()
      resolve(e.data)
    }
    w.onerror = (e) => {
      w.terminate()
      reject(new Error(`주인공을 빚지 못함: ${e.message}`))
    }
    w.postMessage({ name, coarse })
  })
/** 몸 · 머리 · 등에 진 것을 워커 셋이 나눠 빚는다. head 가 약속이면 몸과 등짐은 그동안 빚는다 */
export const bakeHero = (pack: Pack, { head = 'head', coarse = 1 }: { head?: string | Promise<Rigged>; coarse?: number } = {}): Promise<Rigged[]> =>
  Promise.all([bakeApart('body', coarse), typeof head === 'string' ? bakeApart(head, coarse) : head, bakeApart(pack.model, coarse)])

// ===== 뼈로 그리기 =====
const MAIN = 'void main(){'
const REST = 'vec3 p = position, n = normal;'
const BEND = /* glsl */ `
#ifdef HULL
  n = crease;
#endif
  if (weight.x > 0.) {
    mat4 bone = uBones[int(joint.x)] * weight.x + uBones[int(joint.y)] * weight.y + uBones[int(joint.z)] * weight.z + uBones[int(joint.w)] * weight.w;
    p = (bone * vec4(p, 1.)).xyz; n = mat3(bone) * n;
    tuck = uTuck * dot(weight, step(LEGS.x, joint) * step(joint, LEGS.yyyy)) * smoothstep(.12, .3, position.y);
  }`
/** 옷 밑의 다리는 화면에서의 자리는 그대로 두고 깊이만 이만큼(미터) 물려 그린다: 홱 돌 때 무릎이 자락을 몇 cm 넘어서도 옷이 앞에 온다 */
const TUCK = 0.06
const LAST = /* glsl */ `
${MAIN}
  place();
#ifdef HULL
  // 각진 모서리는 맞닿은 면마다 테의 굵기만큼 넘어서도록 더 민다
  gl_Position.xy += (projectionMatrix * vec4((mat3(viewMatrix) * vNormal).xy * uHull * (clamp(length(crease), 1., 1.3) - 1.), 0., 0.)).xy;
#endif
  gl_Position.z = (gl_Position.z - projectionMatrix[2][2] * tuck) / (gl_Position.w - projectionMatrix[2][3] * tuck) * gl_Position.w;
  // 걸쇠와 갈피끈은 펼친 책에는 없다: 화면 밖으로 보낸다
  if (abs(mat.w - ${MARK.shut}.) < .5 && uOpen > .05) gl_Position = vec4(0., 0., 2., 1.);
  vMark = mat.w;
  vGlass = uGlass * step(${EXTRAS[0]}., joint.x + .5) * step(joint.x, ${EXTRAS[3]}.5);
}`
/** 조각 셰이더에서 칠하기 시작하는 줄과, 그 앞에 끼우는 셈. 뼈 여럿이 크게 벌려 놓은 천은 점마다 섞인 방향이 실제 면과 어긋나 결의 잔무늬가 흰 점으로 번쩍인다: 어긋난 만큼 실제 면의 방향을 쓴다 */
const PAINT = 'vec3 color = vColor'
const TRUER = /* glsl */ `vec3 G = cross(dFdx(vWorld), dFdy(vWorld)) + V * 1e-7;
  G = normalize(G * sign(dot(G, V)));
  if (abs(vMark - ${MARK.cloth}.) < .5) N0 = normalize(mix(G, N0, smoothstep(.1, .65, dot(N0, G))));
  // 책의 겉가죽은 가장자리가 하얗게 빛나지 않는다: 짙은 테두리가 붉은 옷과 책을 가른다
  if (vMark > ${MARK.hide - 0.5} && vMark < ${MARK.cover + 0.5}) N0 = normalize(N0 + V);
  `
/** 점에서 화소로 건네는 값들. 머리카락처럼 가는 면의 가장자리 화소에서는 이 값이 면 밖으로 튀어 걷는 동안 흰 점이 반짝인다: 방향 · 색 · 윤기는 면이 덮은 자리에서 읽는다 */
const SENT = 'varying vec3 vWorld, vNormal, vLocal, vColor; varying vec4 vData, vMat;'
const STEADY = 'varying vec3 vWorld, vLocal; centroid varying vec3 vNormal, vColor; centroid varying vec4 vData; varying vec4 vMat;'
/** 책이 가장 옅을 때 남는 짙기와, 그때 책장이 내는 빛의 몫. 책장은 밝아서 옅어도 뒤의 것을 뿌옇게 덮으므로 숲의 땅만큼 어둡게도 한다 (표본이 둘뿐인 낮은 화질에서 특히 그렇다) */
const FAINT = { solid: 0.25, light: 0.15 }
/**
 * 옅어진 책의 화소를 내는 셈. 섞어 그리지 않고 화소 안의 표본 몇만 덮는다(alphaToCoverage): 그리는 차례를 바꾸지 않아도, 나중에 그리는 적의 불까지 비친다.
 * 표본의 수로 나누어떨어지지 않는 짙기는 이웃한 네 화소가 나눠 낸다. 표본이 하나뿐이면 화소를 솎는 것이 된다
 */
const thinned = (out: string, lit: boolean) => /* glsl */ `
void main(){
  paint();
  ${lit ? `${out}.rgb = ${out}.rgb * mix(1., ${FAINT.light}, vGlass) + shine * mix(1., .7, vGlass);` : ''}
  if (vGlass < .004) return;
  float a = 1. - vGlass * (1. - ${lit ? `max(${FAINT.solid}, keep)` : FAINT.solid}), n = max(uSamples, 1.);
  vec2 q = mod(floor(gl_FragCoord.xy), 2.);
  float k = floor(a * n + .125 + .5 * abs(q.x - q.y) + .25 * q.y);
  if (k < .5) discard;
  ${out}.a = (k + .01) / n;
}`
/**
 * draw.ts 의 점 셰이더를 쓰는 재질(칠하기 · 그림자 · 테)에 뼈로 옮기는 셈을 한 번 끼운다. 뼈가 없는 모델은 그대로 그려진다.
 * 처음 그릴 때 저절로 끼우지만, 셰이더를 미리 옮겨 두려면 그 앞에 주인공을 그릴 재질마다 부른다
 */
export function addBones(mat: THREE.ShaderMaterial) {
  if (mat.uniforms.uBones) return
  if (![MAIN, REST, SENT].every((line) => mat.vertexShader.includes(line))) throw new Error('draw.ts 의 점 셰이더에서 주인공의 뼈를 끼울 줄을 찾지 못했다')
  const head = `attribute vec4 joint, weight; attribute vec3 crease; uniform mat4 uBones[${BONE_COUNT}]; uniform float uTuck, uOpen, uGlass; varying float vMark, vGlass; float tuck = 0.; const vec2 LEGS = vec2(${B.legL}, ${B.footR});\n`
  mat.vertexShader = mat.vertexShader.replace(MAIN, `${head}void place(){`).replace(REST, REST + BEND).replace(SENT, STEADY) + LAST
  mat.fragmentShader = mat.fragmentShader.replace(SENT, STEADY)
  Object.assign(mat.uniforms, { uBones: { value: new Float32Array(BONE_COUNT * 16) }, uTuck: { value: 0 }, uOpen: { value: 0 }, uGlass: { value: 0 }, uSamples: { value: 0 } })
  // 칠하기와 짙은 테만 옅어진다. 그림자는 그대로 둔다
  const lit = mat.fragmentShader.includes(PAINT)
  const out = /out highp vec4 (\w+)/.exec(mat.fragmentShader)?.[1]
  if (out && (lit || 'HULL' in mat.defines)) {
    const paint = lit ? mat.fragmentShader.replace(MAIN, GLYPHS + MAIN).replace(PAINT, `${TRUER}vec3 color = inked(vColor, vMat.yz, dFdx(vMat.yz), dFdy(vMat.yz))`) : mat.fragmentShader
    mat.fragmentShader = `varying float vMark, vGlass; uniform float uSamples;\n${paint.replace(MAIN, 'void paint(){')}${thinned(out, lit)}`
    mat.alphaToCoverage = true
    if (lit) Object.assign(mat.uniforms, glyphUniforms())
  }
  mat.needsUpdate = true
}
/** 그리는 때마다 재질에 건네는 것: 뼈, 물려 그릴 깊이, 책이 펼쳐진 정도와 옅어진 정도, 켜진 문양 */
interface Look {
  bones: Float32Array
  tuck: number
  open: number
  glass: number
  lamps: Float32Array
}
/** 지금 그리는 몸의 것을 건넨다. 재질은 하나를 나눠 쓰므로 그릴 때마다 건네야, 주인공을 새로 만들어도(다른 머리, 다른 짐) 앞의 몸을 따라 움직이지 않는다 */
function pose(r: THREE.WebGLRenderer, mat: THREE.Material, look: Look) {
  if (!(mat instanceof THREE.ShaderMaterial)) return
  addBones(mat)
  const u = mat.uniforms
  u.uBones!.value = look.bones
  u.uTuck!.value = look.tuck
  u.uOpen!.value = look.open
  u.uGlass!.value = look.glass
  u.uSamples!.value = r.getRenderTarget()?.samples ?? 0
  if (u.uLamp) u.uLamp.value = look.lamps
  mat.uniformsNeedUpdate = true
}
/** 발밑 그늘: 떠 보이지 않게 땅에 까는 어두운 얼룩 (foes.ts 와 같은 것) */
const shadeOf = () => {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40,
      vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 v; void main(){ gl_FragColor = vec4(0., 0., 0., .72 * smoothstep(0., 1., 1. - min(1., length(v)))); }',
    }),
  )
  m.frustumCulled = false
  m.renderOrder = 2
  return m
}

export class Hero {
  readonly mover: Mover
  /** 그리는 묶음 셋: 몸 · 머리 · 등에 진 것 */
  readonly parts: Batch[]
  private readonly bones = new Float32Array(BONE_COUNT * 16)
  private readonly glyphs = new Glyphs()
  private readonly shade = shadeOf()

  constructor(
    painter: Painter,
    private readonly land: Pick<Land, 'height'>,
    parts: Rigged[],
    pack: Pack,
  ) {
    this.mover = new Mover((x, z) => land.height(x * SIZE, z * SIZE) / SIZE, pack)
    this.mover.face(1) // 켜지면 오른쪽 아래를 비스듬히 보고 서 있다
    this.parts = parts.map((p) => {
      const b = painter.batch(p, 'hero', 1, true)
      // 뼈 번호도 소수로 싣는다: 정수로 실으면 드라이버가 처음 그릴 때 셰이더를 다시 옮기느라 눈에 띄게 멎는다
      b.mesh.geometry.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(p.joint), 4))
      b.mesh.geometry.setAttribute('weight', new THREE.BufferAttribute(p.weight, 4))
      b.mesh.geometry.setAttribute('crease', new THREE.BufferAttribute(p.crease, 3))
      b.mesh.onBeforeRender = (r, _s, _c, _g, mat) => {
        const { flat, tome } = this.mover
        pose(r, mat, { bones: this.bones, tuck: TUCK * (1 - flat), open: tome?.open ?? 0, glass: tome?.glass ?? 0, lamps: this.glyphs.lamps })
      }
      b.count = 1
      b.tint.array.set([1, 1, 1, 0])
      return b
    })
    painter.add(this.shade)
  }

  /** 규칙이 dt 초 나아간 뒤의 몸으로 옮긴다 */
  update(now: Seen & Held, dt: number) {
    const near = now.near?.map((o) => ({ x: o.x / SIZE, z: o.z / SIZE, wide: o.wide / SIZE, deep: o.deep / SIZE, low: o.low / SIZE, high: o.high / SIZE }))
    const { tome } = this.mover
    // 책은 몸과 함께 한 걸음 간다: 두 쪽을 다 펴 둘지는 그 앞에서 알린다
    if (tome) tome.pair = !!now.pair
    this.mover.update({ ...now, near, x: now.x / SIZE, z: now.z / SIZE }, dt)
    this.glyphs.update(now, tome, dt)
  }

  draw() {
    const { root, bones, flat } = this.mover
    pack16(bones, this.bones)
    const [c, s] = [Math.cos(root.yaw) * SIZE, Math.sin(root.yaw) * SIZE]
    for (const b of this.parts) {
      b.mesh.instanceMatrix.array.set([c, 0, -s, 0, 0, SIZE, 0, 0, s, 0, c, 0, root.x * SIZE, root.y * SIZE, root.z * SIZE, 1])
      b.send()
    }
    // 엎어지면 그늘도 몸을 따라 길어진다
    const [x, z] = [root.x * SIZE + s * flat * 0.8, root.z * SIZE + c * flat * 0.8]
    this.shade.position.set(x, this.land.height(x, z) + 0.03, z)
    this.shade.rotation.y = root.yaw
    this.shade.scale.set(0.62 + flat * 0.2, 1, 0.62 + flat * 0.5)
  }
}
