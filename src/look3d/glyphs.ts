import * as THREE from 'three'

import { drawEmblem, EMBLEM_COLOR, EMBLEM_IDS, type EmblemId } from './emblem'
import { MARK } from './models/doll'
import { OVAL, PAGE } from './pack'

/**
 * 책에 켜지는 문양. 덮은 책은 앞표지에, 펼친 책은 두 쪽에 문양을 켤 빈 자리가 있고, 지닌 유물이 얻은 차례로 하나씩 켜진다.
 * 펼친 왼쪽에는 토르의 문양이, 오른쪽에는 남은 유물 가운데 고른 것이 크게 켜지고, 그 밑의 작은 자리에 나머지 유물이 켜진다.
 * 여섯 칸의 책이 신이 됐으면(#389) 그 신의 두 유물만 두 쪽에 하나씩, 펼쳐지는 대로 함께 켜진다.
 * 그림은 emblem.ts 의 것이다. 여기서는 어느 자리에 무엇이 얼마나 밝게 켜졌는지와, 그것을 책의 면에 칠하는 셈을 맡는다.
 */

/** 자리 하나: 가로 · 세로 · 반지름 (책의 길이). 겉장은 책등에서 책배로, 쪽은 골에서 책배로 재고, 높이는 책의 가운데에서 잰다 */
type Spot = readonly [x: number, y: number, r: number]
/** 겉장: 가운데 그림 자리, 네 귀, 아래 가운데 */
const COVER: readonly Spot[] = [[OVAL.at, 0, 0.165], [0.155, 0.4, 0.085], [0.625, 0.4, 0.085], [0.155, -0.4, 0.085], [0.625, -0.4, 0.085], [0.39, -0.425, 0.07]]
const BIG: Spot = [PAGE.wide * 0.52, 0.115, 0.255]
const ROW: readonly Spot[] = [0.26, 0.445, 0.63].map((x) => [x, -0.36, 0.08])
/** 겉장의 여섯, 왼쪽과 오른쪽의 큰 자리, 왼쪽의 작은 셋과 오른쪽의 작은 셋 (보는 이에게 왼쪽부터) */
const SPOTS = [...COVER, BIG, BIG, ...[...ROW].reverse(), ...ROW]
const LEFT = COVER.length
const RIGHT = LEFT + 1
const SMALL = RIGHT + 1

// ===== 무엇이 얼마나 밝게 켜졌나 =====
/** 책이 지금 어떤 꼴인가: 등을 떠나 있다, 낱장이 다 넘어가 두 쪽이 펼쳐져 있다, 고른 유물의 쪽까지 넘겼다 (tome.ts) */
export interface Leaves {
  readonly aloft: boolean
  readonly ready: boolean
  readonly turned: boolean
}
const SHUT: Leaves = { aloft: false, ready: false, turned: false }
/** 지닌 유물의 이름(얻은 차례), 그 가운데 신으로 합쳐지지 않은 것, 토르의 남은 유물 가운데 고른 것, 신이 된 책의 왼쪽과 오른쪽 쪽에 앉은 유물 */
export interface Held {
  relics?: readonly string[]
  spare?: readonly string[]
  relic?: string | null
  pair?: readonly [string, string] | null
}
const known = (id: string): id is EmblemId => (EMBLEM_IDS as string[]).includes(id)
/** 잇달아 켜질 때 하나와 다음 하나 사이 (초) */
const APART = 0.12

export class Glyphs {
  /** 자리마다 [빛깔 셋에 밝기를 곱한 것, 문양의 번호(비었으면 -1)] */
  readonly lamps = new Float32Array(SPOTS.length * 4)
  private readonly spots = SPOTS.map(() => ({ id: null as EmblemId | null, heat: 0, flash: 0 }))
  private t = 0
  /** 다음 것이 켜지기까지 기다리는 시간 */
  private wait = 0

  update({ relics = [], spare = [], relic, pair }: Held, { aloft, ready, turned }: Leaves = SHUT, dt: number) {
    const first = !this.t
    this.t += dt
    this.wait -= dt
    this.light(0, LEFT, relics, true, first, dt)
    // 등을 떠난 책의 두 쪽: 토르, 고른 유물, 나머지 유물. 신이 된 책이면 그 두 유물뿐이다
    const right = pair?.[1] ?? relic
    this.light(LEFT, 1, aloft ? [pair?.[0] ?? 'mjolnir'] : [], ready, first, dt, !!pair)
    this.light(RIGHT, 1, aloft && right ? [right] : [], pair ? ready : turned, first, dt, !!pair)
    this.light(SMALL, ROW.length * 2, aloft && !pair ? spare : [], ready, first, dt)
    this.spots.forEach((s, i) => {
      const k = s.heat * (1 + 1.9 * s.flash) * (1 + 0.07 * Math.sin(this.t * 2.3 + i))
      const [r, g, b] = s.id ? HUE[s.id] : [0, 0, 0]
      this.lamps.set([r * k, g * k, b * k, s.id ? EMBLEM_IDS.indexOf(s.id) : -1], i * 4)
    })
  }

  /** from 부터 자리 n개에 ids 를 켠다. 켜진 것은 제자리를 지키고, 새것은 앞에서부터 빈 자리에 먹으로 그린 듯 어둡게 놓였다가 켜져도 될 때(on) 하나씩 켜진다. now 면 앞의 것을 기다리지 않는다 */
  private light(from: number, n: number, ids: readonly string[], on: boolean, first: boolean, dt: number, now = false) {
    const spots = this.spots.slice(from, from + n)
    for (const id of ids.filter(known)) {
      const free = !spots.some((s) => s.id === id) && spots.find((s) => !s.id)
      if (free) free.id = id
    }
    for (const s of spots) {
      const held = !!s.id && ids.includes(s.id)
      if (held && on && s.heat < 0.02 && (first || now || this.wait <= 0)) {
        Object.assign(s, first ? { heat: 1 } : { heat: 0.02, flash: 1 })
        this.wait = APART
      }
      if (s.heat > 0) s.heat += (held && on ? 1 - s.heat : -s.heat) * (1 - Math.exp(-dt * (held && on ? 16 : 7)))
      s.flash *= Math.exp(-dt * 3.2)
      if (!held && s.heat < 0.02) Object.assign(s, { id: null, heat: 0 })
    }
  }
}
/** 문양의 빛깔: 가장 밝은 칸이 1이 되게 */
const HUE = Object.fromEntries(EMBLEM_IDS.map((id) => {
  const c = new THREE.Color(EMBLEM_COLOR[id]).toArray()
  const top = Math.max(...c)
  return [id, c.map((v) => v / top)]
})) as Record<EmblemId, [number, number, number]>

// ===== 문양의 그림 =====
/** 그림 한 칸의 화소와, 그 가운데 문양의 반이 차지하는 몫 */
const CELL = 96
const HALF = 0.4
/** 문양마다 두 벌: 작게 보일 때의 굵은 줄, 크게 보일 때의 줄 (문양의 반에 견준 굵기) */
const PENS = [0.21, 0.12]
let sheet: THREE.DataArrayTexture | undefined
/** 문양을 한 칸씩 담은 그림: R 줄, G 줄 안쪽의 바탕 */
function signs() {
  if (sheet) return sheet
  const c = document.createElement('canvas')
  c.width = c.height = CELL
  const g = c.getContext('2d', { willReadFrequently: true })!
  const data = new Uint8Array(CELL * CELL * 2 * EMBLEM_IDS.length * PENS.length)
  let k = 0
  for (const pen of PENS)
    for (const id of EMBLEM_IDS) {
      g.fillStyle = '#000'
      g.fillRect(0, 0, CELL, CELL)
      drawEmblem(g, id, CELL / 2, CELL / 2, CELL * HALF, { color: '#f00', fill: '#0f0', width: CELL * HALF * pen })
      const px = g.getImageData(0, 0, CELL, CELL).data
      for (let i = 0; i < px.length; i += 4) {
        data[k++] = px[i]!
        data[k++] = px[i + 1]!
      }
    }
  sheet = new THREE.DataArrayTexture(data, CELL, CELL, EMBLEM_IDS.length * PENS.length)
  sheet.format = THREE.RGFormat
  sheet.magFilter = THREE.LinearFilter
  sheet.minFilter = THREE.LinearMipmapLinearFilter
  sheet.generateMipmaps = true
  sheet.anisotropy = 4
  sheet.needsUpdate = true
  return sheet
}

// ===== 책의 면에 칠하기 =====
export const glyphUniforms = () => ({ uSign: { value: signs() }, uLamp: { value: new Float32Array(SPOTS.length * 4) } })
const f = (v: number) => v.toFixed(4)
/**
 * 조각 셰이더에 끼우는 셈. inked 는 책의 면의 빛깔에 자리와 먹을 그려 돌려주고, 켜진 빛은 shine 에, 책이 옅어져도 남을 몫은 keep 에 적는다.
 * q 는 면의 자리(models/book.ts 가 mat 에 적은 것), qx · qy 는 그 자리가 옆 화소와 달라지는 만큼이다
 */
export const GLYPHS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uSign; uniform vec4 uLamp[${SPOTS.length}];
const vec3 SPOTS[${SPOTS.length}] = vec3[${SPOTS.length}](${SPOTS.map((s) => `vec3(${s.map(f)})`)});
vec3 shine = vec3(0.); float keep = 0.;
// 굵기의 반이 w 인 줄. 화소보다 가는 줄은 그만큼 옅다
float line(float d, float w, float px){ return clamp((w - abs(d)) / px + .5, 0., 1.) * min(1., 2.5 * w / px); }
vec3 inked(vec3 c, vec2 q, vec2 qx, vec2 qy){
  if (vMark < ${f(MARK.cover - 0.5)}) return c;
  const vec3 INK = vec3(.022, .010, .005), BRASS = vec3(.62, .30, .035);
  bool page = vMark > ${f(MARK.cover + 0.5)}, left = vMark < ${f(MARK.left + 0.5)};
  if (page) { vec2 k = vec2(${f(PAGE.wide)}, ${f(PAGE.tall * 2)}); q = q * k - vec2(0., ${f(PAGE.tall)}); qx *= k; qy *= k; }
  float px = max(sqrt(abs(qx.x * qy.y - qx.y * qy.x)), 1e-5), far;
  // 이 화소에서 가장 가까운 자리
  int main = page ? (left ? ${LEFT} : ${RIGHT}) : 0, from = page ? (left ? ${SMALL} : ${SMALL + ROW.length}) : 1, to = from + (page ? ${ROW.length} : ${COVER.length - 1}), on = main;
  far = length(q - SPOTS[main].xy) / SPOTS[main].z;
  for (int i = from; i < to; i++) { float d = length(q - SPOTS[i].xy) / SPOTS[i].z; if (d < far) { far = d; on = i; } }
  vec3 s = SPOTS[on]; vec4 lamp = uLamp[on]; bool big = on == main;
  // 넘어가는 낱장의 앞쪽은 아직 비어 있다
  if (big && vMark > ${f(MARK.leaf - 0.5)}) lamp = vec4(0., 0., 0., -1.);
  float lit = clamp(max(lamp.r, max(lamp.g, lamp.b)), 0., 1.), rim = (far - 1.) * s.z, inside = clamp(.5 - rim / px, 0., 1.);
  if (page) {
    // 쪽의 테두리 두 줄
    float edge = min(min(q.x - .05, ${f(PAGE.wide)} - q.x), ${f(PAGE.tall)} - abs(q.y));
    c = mix(c, INK, .55 * line(edge - .055, .009, px) + .35 * line(edge - .085, .004, px));
  }
  if (big && !page) inside = clamp(.5 + (1. - length((q - s.xy) / vec2(${f(OVAL.wide)}, ${f(OVAL.tall)}))) * ${f(OVAL.wide)} / px, 0., 1.);
  // 켜진 자리는 속이 그을려 문양이 도드라진다
  if (!big || !page) c = mix(c, INK, inside * (page ? .6 : .8) * lit);
  if (!big) {
    // 작은 자리: 겉장에서는 놋쇠 고리, 쪽에서는 먹으로 그린 고리
    float ring = line(rim, .015, px);
    c = mix(c, page ? INK : BRASS, ring * (page ? .5 : 1.));
    if (!page) shine += mix(BRASS * .35, lamp.rgb * .5, lit) * ring;
  }
  if (lamp.w < -.5 || far > 1.7) return c;
  float grow = 1. / (big ? s.z : s.z * .72);
  vec2 way = vec2(page && left ? -${f(HALF)} : ${f(HALF)}, -${f(HALF)}) * grow, gx = qx * way, gy = qy * way;
  vec3 at = vec3((q - s.xy) * way + .5, lamp.w);
  vec2 m = mix(textureGrad(uSign, at, gx, gy).rg, textureGrad(uSign, at + vec3(0., 0., ${f(EMBLEM_IDS.length)}), gx, gy).rg, smoothstep(9., 15., 1. / (px * grow)));
  // 칸의 끝에서는 그림이 되풀이되지 않게 끊는다
  vec2 cell = abs(at.xy - .5);
  float halo = smoothstep(.01, .24, textureLod(uSign, at, 4.).r) * smoothstep(.5, .4, max(cell.x, cell.y));
  m *= step(max(cell.x, cell.y), .49) * (big ? 1. : inside);
  if (!page) halo *= inside;
  // 꺼져 있을 때는 먹이고, 켜지면 둘레가 그을리고 줄이 빛난다
  c = mix(c, INK, m.r * .8 * (1. - lit));
  if (big && page) c = mix(c, c * vec3(.14, .075, .04), halo * lit);
  shine += lamp.rgb * (m.r * 1.9 + m.g * .06 + (big ? halo * .07 : inside * .3));
  keep = max(keep, lit * m.r * .5);
  return c;
}
`
