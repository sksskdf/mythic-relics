import * as THREE from 'three'

import { THOR_RULE } from '../data/classes'

/**
 * 빛과 표시를 그리는 판들. 땅에 눕는 것(ground)과 화면을 보고 서는 것(air), 묶음 둘로 한 번씩만 그린다.
 * 매 장마다 비우고 다시 채운다: 규칙의 상태를 그대로 옮길 뿐 무엇도 기억하지 않는다.
 * 섞는 법이 하나라(미리 곱한 불투명도) 밝히는 빛과 어둡게 가리는 띠를 한 묶음에 담는다.
 */

/** 모양과 그 뜻 [모양, a, b, c] */
export const SHAPE = {
  /** 알약: a 길이(왼쪽 끝에서 오른쪽 끝까지 가운데 줄), b 반지름, c 차오른 정도 (음수면 테두리만) */
  capsule: 0,
  /** 몸 높이로 휘두른 날 (선 판에 그린다): a 반지름, b 벤 쪽 (laid 가 셈한다), c 지나간 시간 (0~1). 거꾸로 도는 베기는 c 에 2를 더한다 */
  cut: 1,
  /** 고리: a 반지름, b 굵기 */
  ring: 2,
  /** 가운데가 짙은 얼룩: a 가장자리로 사그라드는 세기 */
  glow: 3,
  /** 알갱이: 흰 심과 둘레의 빛 */
  orb: 4,
  /** 적의 불: 오른쪽으로 날고 왼쪽으로 꼬리를 끈다. a 시간 */
  fire: 5,
  /** 한 줄기. c 가 1이면 왼쪽 밑이 넓고 오른쪽 끝이 뾰족한 가시 */
  streak: 6,
  /** 모닥불: a 시간 */
  flame: 7,
  /** 뒤를 어둡게 가리는 그늘 (판을 채우는 타원) */
  shade: 8,

  // 토르와 유물의 빛 (gods.ts · calls.ts · powers.ts)
  /** 번개: 왼쪽 끝에서 오른쪽 끝으로 치며 굵어진다. a 길이의 반, b 굵기의 반, c 꺾이는 꼴을 정하는 정수 */
  bolt: 9,
  /** 바퀴 자국 한 토막: 나란한 두 줄과 그 사이의 발굽. a 길이의 반, b 두 줄 사이의 반, c 왼쪽 끝까지 달려온 거리 */
  rut: 10,
  /** 차오르는 고리: a 반지름, b 굵기, c 찬 정도 (0~1, 뒤쪽에서 시계 방향으로) */
  dial: 11,
  /** 땅에 선 부채꼴 막 (선 판에 그린다): a 바라보는 쪽, b 반지름, c 지나간 시간 (0~1) */
  wall: 12,
  /** 늘어진 줄: a 길이의 반, b 가운데가 처진 깊이, c 팽팽한 정도 (0~1) */
  cord: 13,
  /** 유물의 문양: a SIGNS 의 몇째, b 크기의 반, c 달아오른 정도 (0~1) */
  emblem: 14,
  /** 닫힌 고리 안에 고인 빛과 벼락이 닿는 테: a 테에서 안으로 차오른 거리, b 벼락이 고리 밖으로 닿는 거리, c 친 순간의 번쩍임 (0~1) */
  pool: 15,
  /** 몸의 둘레를 감싸는 오라: a 시간, b 몸에서 번지는 거리 */
  aura: 16,
  /** 하늘에서 땅까지 선 빛기둥 (선 판에 그린다. 자리는 column 이 정한다): a 반지름, b 판의 가운데가 발치에서 올라간 높이, c 지나간 시간 (0~1) */
  beam: 17,
  /** 밀고 나가는 충격파: a 지금 앞 테가 닿은 반지름, b 앞 테의 굵기, c 지나간 시간 (0~1) */
  shock: 18,
  /** 벼락 맞은 땅의 갈라진 자국: a 반지름, b 갈라지는 꼴을 정하는 수, c 식은 정도 (0~1) */
  scar: 19,

  // 데모의 싸움 (feel.ts)
  /** 번개가 된 베기: a · b · c 는 cut 과 같다 */
  slash: 20,
  /** 맞은 자리의 터짐: 오른쪽이 때린 쪽이다. a 반지름, b 가시의 꼴을 정하는 수, c 지나간 시간 (0~1) */
  burst: 21,
  /** 겨눈 쪽으로 눕힌 초승달 (땅에 눕는 판. 자리는 sickle 이 정한다): 왼쪽 끝에서 오른쪽 끝으로 뻗는다. a 굽은 원의 반지름, b 가운데의 두께, c 지나간 시간 (0~1). 굽은 정도는 CURL 하나다 */
  sickle: 22,
  /** 옆으로 뻗은 주먹의 날: a · b · c 는 cut 과 같고, 덮는 각만 그 반이다 (FLANK) */
  flank: 23,
} as const

/**
 * 토르가 되기 전에 쓰는 모양과, 자라는 판이 끝까지 쓰는 모양. 번개도 든다: 묠니르에서 튀는 것과 「폭풍의 방패」는 처음부터 친다. 신이 된 몸의 오라(aura)와 벼락 맞은 땅(scar)은 자라는 판의 것이다.
 * 처음에는 이것만 그리는 셈으로 시작한다: 모두 그리는 셈은 처리기 둘짜리 기기에서 옮기는 데만 2초 가까이 걸린다. 자라는 판은 이 셈으로 끝까지 놀고, 옛 흐름은 걷기 시작한 뒤에 뒤에서 옮기고 다 되면 갈아 끼운다 (draw.ts ripen).
 * 여기 없는 모양은 오류 없이 안 그려진다
 */
export const PLAIN: readonly number[] = [SHAPE.capsule, SHAPE.cut, SHAPE.ring, SHAPE.glow, SHAPE.orb, SHAPE.fire, SHAPE.streak, SHAPE.flame, SHAPE.shade, SHAPE.bolt, SHAPE.emblem, SHAPE.burst, SHAPE.beam, SHAPE.shock, SHAPE.sickle, SHAPE.flank, SHAPE.aura, SHAPE.scar]

export type Hue = readonly [number, number, number]
/** 적의 불. 청록은 여기에만 쓴다 */
export const TEAL: Hue = [0.08, 1.15, 0.98]
/** 유물의 빛 */
export const GOLD: Hue = [2.2, 1.35, 0.35]
export const PALE: Hue = [1.15, 1.25, 1.4]
/** 내가 휘두른 빛. 맞은 순간의 흰빛과 헷갈리지 않게 달빛처럼 푸르다 */
export const MOON: Hue = [0.34, 0.72, 1.75]

/** 하늘에서 내려오는 빛의 길이 (미터): 화면 맨 아래에 떨어져도 위쪽 끝이 화면 밖이다 */
export const SKY = 20
/** 화면에서 보이는 길이: 키 1미터는 RISE, 땅의 앞뒤 1미터는 DEEP (35도로 내려다본다) */
export const RISE = Math.cos((35 * Math.PI) / 180)
export const DEEP = Math.sin((35 * Math.PI) / 180)

/** 규칙(run.ts slash)이 베는 부채꼴의 한쪽 각 */
export const SWEEP = 1.25
/** 니케의 옆 주먹이 덮는 한쪽 각: 주먹의 부채꼴 바로 바깥 72도에서 143도까지다 (data/fist.ts 의 sides) */
export const FLANK = 0.625
/** 몸 높이로 휘두른 동그라미가 화면에서 눌리는 정도. 꼭 누운 것(DEEP)보다 조금 세워야 날이 넓게 보인다 */
export const FLAT = 0.66
/** 규칙이 a 쪽으로 벤 날을 tilt 만큼 기울인 선 판에 그릴 때, 그 판에서 벤 쪽의 각 */
export function laid(a: number, tilt: number) {
  const [x, y, c, s] = [Math.cos(a), -Math.sin(a) * DEEP, Math.cos(tilt), Math.sin(tilt)]
  return Math.atan2((x * s - y * c) / FLAT, x * c + y * s)
}

/**
 * 토르와 유물의 빛이 잦아드는 자리 (화면에서 잰 미터). 몸 가운데(땅에서 up)의 아래 low 부터 위 high 까지 선 줄을 두르고,
 * 그 줄에서 dark 안쪽은 옅어지고 clear 밖은 그대로다. 몸의 윤곽(옆 0.5, 머리 0.7, 등의 책 0.8, 발 -0.86)에 바짝 붙은 데만이다:
 * 더 크거나 아주 꺼 버리면 큰 빛 앞에서 주인공 둘레가 까만 방울로 보인다. 윤곽은 주인공이 두른 짙은 테가 지킨다
 */
export const BODY = { up: 1.05, low: -0.45, high: 0.32, dark: 0.5, clear: 0.8 }

/** Marks 의 calm 에 넣는 값: 몸 둘레에서 잦아드는 대신, 번져서 몸의 짙은 테를 덮지는 않는 밝기까지만 낸다. 부호만 뜻이 있다 */
export const CAPPED = -1
/** 빛이 화면에 번지기 시작하는 밝기와 다 번지는 밝기. draw.ts 가 밝은 곳을 골라내는 값과 같아야 한다 */
const BLOOM = { from: 1.3, full: 3.2 }

/** 눕힌 초승달(sickle)이 굽은 정도: 원의 가운데에서 본 한쪽 각 */
export const CURL = 0.8

/** 겹친 알약이 바깥 둘레를 함께 두르는 수: 현자의 뿌리 덫이 원 열셋이다. 테두리의 픽셀마다 지금 있는 알약의 수만큼만 돈다 */
export const WELD = 14

/** 땅에 눕는 판과 선 판은 같은 셈을 쓴다: 갈라 두면 조각 셰이더까지 두 번 옮긴다 */
const VERTEX = /* glsl */ `
attribute vec4 at, box, shape, hue; varying vec2 v, vShade, vAt, vOff; varying vec4 vShape, vHue; uniform float uPen; uniform vec3 uHero; uniform bool uFlat;
void main(){
  vShade = position.xy;
  // at: 자리와, 카메라 쪽으로 당긴 깊이(미터) / box: 돌린 각의 코사인 · 사인, 가로 · 세로의 반
  // 선이 굵어지는 만큼 판도 넓힌다. 위아래를 뒤집은 판(세로가 음수)도 바깥으로 넓힌다
  v = position.xy * (box.zw + sign(box.zw) * .12 * (uPen - 1.)); vShape = shape; vHue = hue;
  vec2 p = vec2(v.x * box.x - v.y * box.y, v.x * box.y + v.y * box.x);
  vec3 w = at.xyz + (uFlat ? vec3(p.x, 0., p.y) : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * p.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * p.y);
  vAt = w.xz; vOff = (viewMatrix * vec4(w - uHero, 0.)).xy; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position.z += projectionMatrix[2][2] * at.w;
}`

/** 문양 판에 늘어놓은 그림들 (gods.ts 가 이 차례로 그린다). 앞의 열과 맨 끝의 nike 는 유물의 문양이고, 그 사이의 넷은 힘의 자취다 (powers.ts PRINTS) */
export const SIGNS = ['mjolnir', 'gloves', 'chariot', 'hook', 'aegis', 'idun', 'artemis', 'sleipnir', 'hermes', 'megingjord', 'hoof', 'feather', 'apple', 'wind', 'nike'] as const
/** 문양의 번호에 더하면 번진 빛이 판의 끝에서 둥글게 잦아든다. 칸에 꽉 찬 바람은 그냥 부르면 거기서 반듯하게 잘려 보인다 */
export const FADED = 0.25
/** 그 판의 칸 */
export const PLATE = { cols: 8, rows: 2 }
export type Sign = (typeof SIGNS)[number]
/** 막이 한쪽으로 벌어진 각과 높이 (미터): 각은 규칙이 마주 걷는다고 치는 각이다 */
export const WALL = { half: Math.acos(THOR_RULE.face), tall: 1.6 }

/** 토르와 유물의 빛. 모두 스스로 밝다. 고인 빛은 뒤를 가리지 않고, 오라는 밝은 땅에 묻히지 않을 만큼만 가린다 */
const THOR = /* glsl */ `
uniform sampler2D tEmblem, tPool;
const vec3 HOT = vec3(2.35, 2.05, 1.35);
// 그 빛깔이 가장 뜨거울 때: 어두운 갈래를 끌어올려 제 빛깔을 띤 흰빛이 된다. 금빛을 넣으면 HOT 이다
vec3 blaze(vec3 hue){ float m = max(hue.r, max(hue.g, hue.b)); return pow(hue / m, vec3(.33)) * m * 1.05; }
// 번개가 지나는 길: 굵은 꺾임 위에 잔 꺾임을 얹는다. 두 끝은 제자리다 (x 옆으로 비킨 거리, y 기울기)
vec2 jag(float x, float a, float s){
  float t = clamp(x / a * .5 + .5, 0., 1.); vec2 r = vec2(0.);
  for (int i = 0; i < 2; i++) {
    float n = max(2., floor(a * (i == 0 ? 1.7 : 5.) + .5)), u = t * n, j = floor(u), k = s + float(i) * 7., p = h2(vec2(j, k)) - .5, q = h2(vec2(j + 1., k)) - .5;
    r += (i == 0 ? .95 : .32) * min(1., a * .8) * vec2(mix(p, q, u - j), (q - p) * n / (2. * a));
  }
  return r * min(1., 6. * min(t, 1. - t));
}
void thor(float kind, float a, float b, float c, vec3 hue){
  vec3 hot = blaze(hue);
  if (kind < 9.5) {
    // 넘어오면서 끝자리가 흔들려도 점마다 다른 번개가 되지 않게 다시 정수로 맞춘다
    c = floor(c + .5); float t = v.x / a * .5 + .5, end = max(0., a - abs(v.x)), w = b * uPen * mix(.5, 1., t); vec2 m = jag(v.x, a, c);
    // 두 끝은 뾰족하게 모인다: 번진 빛까지 함께 모으지 않으면 끝이 반듯하게 잘려 보인다.
    // 번진 빛에는 기울기를 넣지 않는다: 꺾이는 마디마다 너비가 튀어 가로줄이 생긴다
    float d = abs(v.y - m.x), tip = w * clamp(end / (w * 2.), .05, 1.), core = smoothstep(tip, tip * .35, d / sqrt(1. + m.y * m.y)), halo = pow(max(0., 1. - d / (w * 6.)), 2.) * smoothstep(0., w * 4., end);
    // 곁가지 둘: 줄기에서 갈라져 나아가다 가늘어지며 끊긴다
    for (int i = 0; i < 2; i++) {
      float s = c + 3. * float(i) + 1., x0 = (h2(vec2(s, 1.)) - .4) * a, l = min(2.2, a * .6) * (.5 + .5 * h2(vec2(s, 2.))), k = (v.x - x0) / l, up = (h2(vec2(s, 3.)) < .5 ? -1. : 1.) * (.45 + .6 * h2(vec2(s, 4.)));
      if (k < 0. || k > 1.) continue;
      float y = jag(x0, a, c).x + up * (v.x - x0) + (abs(fract(k * 3. + s) - .5) - .25) * l * .3 * k, e = abs(v.y - y) / sqrt(1. + up * up), n = w * .6 * (1. - k) + 1e-4;
      core = max(core, smoothstep(n, n * .35, e)); halo = max(halo, .6 * pow(max(0., 1. - e / (n * 5. + .001)), 2.));
    }
    // 굵은 번개에는 가는 줄기 하나가 감기며 따라간다. 줄기는 .83 넘게 비키지 않으므로, 그 빛이 닿을 수 없는 점에서는 셈하지 않는다
    if (b > .07 && abs(v.y) < .83 + w * 1.92 * sqrt(1. + m.y * m.y)) { float n = w * .32, e = abs(v.y - jag(v.x, a, c + 57.).x * 1.3) / sqrt(1. + m.y * m.y); core = max(core, smoothstep(n, n * .4, e)); halo = max(halo, .5 * pow(max(0., 1. - e / (n * 6.)), 2.)); }
    float on = step(0., t) * step(t, 1.); put((mix(hue, hot, core) * core + hue * .30 * halo) * on, core * on);
  }
#ifdef FULL
  else if (kind < 10.5) {
    float y = abs(v.y), w = .034 * uPen, px = fwidth(v.y), d = abs(y - b), line = smoothstep(w + px, w - px, d), s = (c + v.x + a) / .44;
    // 갈라진 발굽이 왼쪽과 오른쪽에 번갈아 찍힌다
    vec2 q = vec2((fract(s) - .5) * .44, v.y - (mod(floor(s), 2.) - .5) * b * .95) / mix(1., uPen, .5); q.y = abs(q.y) - .034 - q.x * .16;
    float hoof = smoothstep(1.25, .75, length(q / vec2(.075, .026)));
    put(hue * (line + .6 * hoof) * step(abs(v.x), a), max(max(line, hoof * .7), .5 * smoothstep(w * 3.4, w * 1.4, d)) * step(abs(v.x), a));
  } else if (kind < 11.5) {
    b *= uPen; float r = length(v), d = abs(r - a), px = fwidth(r), on = smoothstep(b * .5 + px, b * .5 - px, d), t = fract(atan(v.x, -v.y) / 6.2832 + 1.), full = c > .999 ? 1. : step(t, c);
    float tip = c > .999 ? 0. : smoothstep(.05, 0., abs(t - c)) * full;
    put(hue * on * (mix(.13, .95, full) + tip) + hue * .10 * full * pow(max(0., 1. - d / (b * 4.)), 2.), max(on * .92, .6 * smoothstep(b * 1.7, b * .6, d)));
  } else if (kind < 12.5) {
    // 선 판의 한 점이 둥근 막의 앞쪽과 뒤쪽 어디에 닿는지 거꾸로 셈한다
    vec3 l = vec3(0.); float k = 0., tall = ${WALL.tall.toFixed(2)} * smoothstep(-.05, .10, c), gone = 1. - smoothstep(.55, 1., c), hot = 1. + .7 * smoothstep(.3, 0., c), s = sqrt(max(0., 1. - v.x * v.x / (b * b)));
    if (abs(v.x) < b) for (int i = 0; i < 2; i++) {
      float z = i == 0 ? s : -s, u = atan(z, v.x / b) - a, y = (v.y + z * b * ${DEEP.toFixed(3)}) / (${RISE.toFixed(3)} * tall); u = (u - 6.2832 * floor(u / 6.2832 + .5)) / ${WALL.half.toFixed(2)};
      if (abs(u) > 1. || y < -.1 || y > 1.) continue;
      // 발치의 초승달: 가운데가 굵고 두 끝이 뾰족하다. 그 위로 빛의 장막이 서고, 위쪽 테가 한 번 더 보인다
      float e = sqrt(1. - u * u), m = y * tall, w = .075 * e * uPen + 1e-4, foot = smoothstep(w, w * .4, abs(m)), top = .4 + .6 * e, rib = .45 + .55 * n2(vec2(u * 15. + 40., y * 1.4 - c * 4.));
      float body = step(0., m) * smoothstep(top, top * .75, y), lip = smoothstep(.05 * uPen, .01, abs(m - top * tall * .92)) * e;
      l += mix(hue, HOT, foot * .5) * foot * hot + hue * e * body * rib * (.62 - .4 * y) * hot + hue * lip * .9; k = max(k, max(foot, lip * .6));
    }
    put(l * gone, k * gone);
  } else if (kind < 13.5) {
    float t = v.x / a, y = -b * (1. - t * t), m = 2. * b * t / a, w = mix(.030, .052, c) * uPen, d = abs(v.y - y) / sqrt(1. + m * m), px = fwidth(v.y), on = step(abs(t), 1.);
    float line = smoothstep(w + px, w - px, d) * on, twist = mix(.55 + .45 * sin(v.x * 26. + v.y * 40.), 1., c * c), halo = pow(max(0., 1. - d / (w * 5.)), 2.) * on;
    put(mix(hue * .62, mix(hue, HOT, .6), c * c) * line * twist + hue * .4 * c * c * halo, max(line, .55 * smoothstep(w * 2.6, w, d) * on));
  }
#endif
  else if (kind > 13.5 && kind < 14.5) {
    float at = floor(a + .5); vec2 q = (vec2(mod(at, ${PLATE.cols}.), floor(at / ${PLATE.cols}.)) + clamp(vShade * .5 + .5, .03, .97)) / vec2(${PLATE.cols}., ${PLATE.rows}.); float lod = log2(max(1., 256. / (2. * b) * fwidth(v.x)));
    float line = textureLod(tEmblem, q, lod).r, soft = textureLod(tEmblem, q, max(lod, 4.)).r, burn = smoothstep(1.05 - c, 1.35 - c, n2(v * 5. + 20.) * .35 + .5);
    // 번호에 FADED 를 더해 부른 문양은 번진 빛이 판의 끝에서 둥글게 잦아든다
    if (a > at + .1) soft *= smoothstep(1., .87, length(vShade));
    line = smoothstep(.25, .6, line); put(hue * (line * mix(.6, 1.2, c) + soft * .55 * c) * burn, line * burn * .9);
  } else if (kind > 16.5 && kind < 17.5) {
    // 하늘에서 내리꽂히고, 서 있다가, 가운데로 좁아지며 사라진다. 발치는 땅에 누운 둥근 자리고, 거기서는 뒤가 비쳐 맞은 적이 보인다
    float w = a * (1. - .75 * smoothstep(.45, 1., c)), x = v.x / w, p = max(0., 1. - x * x), y = v.y + b, soft = p * p, core = pow(p, 9.);
    float on = step(-${DEEP.toFixed(3)} * w * sqrt(p), y) * step(mix(${SKY.toFixed(1)}, -a * 4., smoothstep(0., .16, c)) + x * x * a * 3., y), up = mix(1., .5, clamp(y / 14., 0., 1.)), gone = 1. - smoothstep(.65, 1., c);
    float ray = n2(vec2(v.x * 5. / a + 40., y * .12 + c * 3.)) * .65 + n2(vec2(v.x * 13. / a + 90., y * .2 - c * 4.)) * .35, lit = soft * mix(.30, 1., ray) + core * .8;
    put(mix(hue, hot, max(core, ray * soft * .5)) * lit * up * on * gone, min(1., .9 * lit) * mix(.45, 1., smoothstep(.4, 2.6, y)) * on * gone);
  } else if (kind > 17.5 && kind < 18.5) {
    // 앞 테는 또렷하고, 지나온 안쪽은 결을 이루며 옅어진다. 앞 테 바로 밖의 짙은 띠가 밝은 땅에서도 갈라 준다.
    // 반지름이 0이면 0을 0으로 나눈다: 깨진 점 하나가 번짐을 타고 까만 네모가 된다
    a = max(a, .05); float r = length(v), d = a - r, px = fwidth(r), gone = 1. - smoothstep(.45, 1., c); vec2 u = v / max(r, 1e-3);
    float ray = .6 * n2(u * 11. + 20.) + .4 * n2(u * 27. + 60.), band = smoothstep(-px, px, d) * smoothstep(b, b * .45, d), tail = step(0., d) * pow(max(0., 1. - d / (a * .85)), 1.7) * (.2 + .9 * ray) * min(1., 2.6 / a);
    put((mix(hue, hot, band * .6) * band + hue * tail * .6) * gone, max(max(band, tail * .5), .55 * smoothstep(-b * .7, 0., d) * step(d, 0.)) * gone);
  }
  else if (kind > 15.5 && kind < 16.5) {
    // 몸(알약)에 붙은 데가 가장 뜨겁고, 결을 이루며 위로 흐른다. 몸과 그 짙은 테는 이 앞에 선다. 뒤를 조금 가려야 밝은 땅 위에서도 금빛으로 남는다
    float d = length(vec2(v.x, v.y - clamp(v.y, -.55, .24))) - .26, f = pow(clamp(1. - d / (b * mix(.75, 1.3, smoothstep(-.8, .7, v.y))), 0., 1.), 1.1) * smoothstep(-1.12, -.62, v.y);
    put(mix(hue * .5, (hue.r >= max(hue.g, hue.b) ? HOT : hot) * .44, pow(f, 5.)) * f * (.55 + .6 * n2(vec2(v.x * 11. + 30., v.y * 1.5 - a * 2.4))), .75 * f);
  } else if (kind > 18.5) {
    // 사방으로 갈라진 금. 부채꼴 칸마다 금 하나가 제 칸 안에서만 꺾이므로 이웃 칸을 보지 않아도 끊기지 않는다. 불빛이 식으면 그을린 금이 남았다가 옅어진다
    float r = length(v), t = atan(v.y, v.x) / 6.2832 + .5, line = 0., halo = 0.;
    for (int i = 0; i < 2; i++) {
      float n = i == 0 ? 7. : 13., s = b + float(i) * 31., j = floor(t * n), h = h2(vec2(j, s)), m = r * (2.3 + h) + h * 9., g = floor(m), tip = a * (i == 0 ? .62 + .38 * h : .2 + .5 * h);
      float bend = (mix(h2(vec2(g, s + j)), h2(vec2(g + 1., s + j)), m - g) - .5) * .5 + (h - .5) * .35, d = abs(t * n - j - .5 - bend) * 6.2832 / n * r, w = mix(.085, .015, r / tip) * uPen * (i == 0 ? 1. : .6), on = step(r, tip);
      line = max(line, smoothstep(w, w * .45, d) * on); halo = max(halo, pow(max(0., 1. - d / (w * 5.)), 2.) * on);
    }
    float heat = pow(1. - c, 1.6), left = 1. - smoothstep(.7, 1., c), burnt = smoothstep(1., .15, r / a);
    put(mix(vec3(1.9, .5, .07), hot, heat * heat) * (line + halo * .4) * heat, max(line * .85, .4 * burnt * burnt) * left);
  }
#ifdef FULL
  else if (kind < 15.5) {
    // 고리까지의 거리(미터, 안이 음수). 안은 테에서 가운데로 차오르고, 밖은 벼락이 닿는 데까지 옅게 번진다
    float d = textureLod(tPool, vShade * .5 + .5, 0.).r, px = max(1e-3, fwidth(d)), in1 = smoothstep(.06, -.06, d), wet = smoothstep(-.4, .1, a + d), out1 = (1. - in1) * smoothstep(0., 2.1, a);
    float body = in1 * wet * (.075 + .10 * n2(v * 2.4 + vec2(0., a * .24)) + .22 * exp(min(0., d) / .35)) * (1. + 1.2 * c);
    // 닿는 끝은 끊어진 선이다. 치는 순간 고리에서 빛이 밀려 나가고, 그 선이 이어져 번쩍인다
    float dash = smoothstep(.20, .26, abs(fract(atan(v.y, v.x) * 4.7747) - .5)), edge = smoothstep(.04 * uPen + px, .04 * uPen - px, abs(d - b)) * max(dash, smoothstep(0., .35, c));
    float push = smoothstep(.30, 0., abs(d - b * (1. - c))) * min(1., c * 3.);
    put(hue * (body + out1 * (.16 * pow(max(0., 1. - d / b), 1.5) + edge * (.46 + .6 * c) + push * .55)), out1 * max(edge * .7, .45 * smoothstep(.15 * uPen, .05 * uPen, abs(d - b)) * dash));
  }
#endif
}`

/** 데모의 싸움: 베기와 맞은 자리 */
const FIGHT = /* glsl */ `
// 맞은 자리의 별은 번지고, 날의 테는 번지기 바로 앞에서 멈춘다: 번진 빛이 날을 두른 짙은 띠를 덮으면 날이 부옇게 묻힌다
const vec3 WHITE = vec3(2.1, 2.45, 2.9), EDGE = vec3(1.55, 1.62, 1.70);
// 선 판의 점을 몸 높이에 누운 부채꼴로 옮긴다: 벤 쪽이 +x 가 되고, 어느 팔로 베든 날은 각이 커지는 쪽으로 돈다
vec2 lay(float mid, inout float c){
  float back = step(1.5, c), s = sin(mid), k = cos(mid); c -= 2. * back;
  vec2 q = vec2(v.x, -v.y / ${FLAT.toFixed(2)}); return vec2(q.x * k + q.y * s, (q.y * k - q.x * s) * (1. - 2. * back));
}
// 날: 벤 쪽(mid)의 양옆으로 side 만큼 덮는다. 바깥 테가 희게 타고 안으로 붓 자국처럼 갈라진다. 처음부터 반쯤 쓸고 나와 곧 다 쓸고, 꼬리가 따라잡으며 사라진다. 끝까지 얇아질 뿐 흐려지지 않는다
void cut(float a, float mid, float c, float side, vec3 hue){
  vec2 q = lay(mid, c); float r = length(q), px = fwidth(r), s = atan(q.y, q.x) / (2. * side) + .5;
  float head = mix(.45, 1.02, smoothstep(0., .25, c)), tail = 1.02 * pow(smoothstep(.22, 1., c), 1.2), k = (s - tail) / max(.05, head - tail), on = step(0., k) * step(k, 1.);
  k = clamp(k, 0., 1.); float fat = a * .30 * pow(k, .7) * min(1., (1. - k) * 7.) * (1. - .5 * smoothstep(.3, 1., c)) + 1e-3, d = a - r;
  float n = n2(vec2(r * 24., s * 3.5 + mid * 3.)), torn = smoothstep(.16, .30, 1. - d / fat + (n - .5) * .75), blade = smoothstep(-px, px, d) * smoothstep(fat + px, fat - px, d) * on;
  float lip = blade * smoothstep(1., .55, d / (min(fat, .05 * uPen + fat * .22))), dark = on * max(smoothstep(.15 * uPen, .03 * uPen, -d) * step(d, 0.), smoothstep(.13 * uPen, .02 * uPen, d - fat) * step(fat, d));
  put(mix(hue * (.45 + .55 * torn), EDGE, lip) * blade * mix(torn, 1., lip), max(dark * .95, blade * .95));
}
// 맞은 자리: 때린 쪽으로 길게 뻗은 별이 터지고, 속이 비며 밖으로 흩어진다
void burst(float a, float b, float c, vec3 hue){
  b = floor(b + .5); float r = length(v) / a, px = fwidth(r), t = atan(v.y, v.x), u = t / 6.2832 * 11., f = 1. - abs(fract(u) * 2. - 1.), way = .5 + .5 * cos(t);
  float rim = mix(.20, mix(.45, 1., h2(vec2(mod(floor(u), 11.), b))) * mix(.62, 1., way * way), f * f * f) * (.7 + .3 * min(1., c * 4.)), hole = rim * smoothstep(.25, 1., c);
  float in1 = smoothstep(rim + px, rim - px, r) * smoothstep(hole - px, hole + px, r + .02);
  put(mix(hue, WHITE, smoothstep(rim, rim * .5, r)) * in1, max(in1, .8 * smoothstep(rim + .16, rim + .03, r) * smoothstep(hole - .1, hole, r) * (1. - c * c)));
}
// 겨눈 쪽으로 눕힌 초승달: 왼쪽 끝에서 뻗어 나가고, 다 뻗은 다음 안쪽에서부터 얇아지며 사라진다. 자라는 동안의 두께는 그때까지의 길이를 따른다: 다 뻗은 두께로 그리면 앞끝이 뚝 잘려 보인다. 판의 가운데가 두 끝을 잇는 줄과 등의 한가운데다
void sickle(float a, float b, float c, vec3 hue){
  const float curl = ${CURL.toFixed(2)};
  vec2 q = vec2(v.x, a * ${((1 + Math.cos(CURL)) / 2).toFixed(4)} - v.y); float r = length(q), px = fwidth(r), t = atan(q.x, q.y), s = t / curl * .5 + .5, head = min(.3 + c * 1.7, 1.), gone = smoothstep(1., .85, c);
  float thick = .05 * uPen + b * head * sin(3.1416 * clamp(s / head, 0., 1.)) * (1. - smoothstep(.35, 1., c)), d = a - r;
  float blade = smoothstep(-px, px, d) * smoothstep(thick + px, thick - px, d) * smoothstep(curl + .02, curl - .02, abs(t)) * smoothstep(head + .02, head - .04, s);
  float dark = max(smoothstep(.12 * uPen, .04 * uPen, -d) * step(d, 0.), smoothstep(.12 * uPen, .03 * uPen, d - thick) * step(0., d)) * smoothstep(curl + .06, curl, abs(t)) * smoothstep(head + .06, head, s) * (1. - blade);
  put(hue * blade * gone, (blade + dark * .8) * gone);
}
#ifdef FULL
// 마디마다 꺾이는 줄: 돌려주는 값은 -.5 ~ .5
float zig(float u, float k){ float j = floor(u); return mix(h2(vec2(j, k)), h2(vec2(j + 1., k)), u - j) - .5; }
// 바깥 테를 번개가 달리고, 그 안의 짙은 호박빛 속을 가는 번개가 한 줄 더 지난다. 빛나는 것은 번개뿐이라 금빛 짚 앞에서도 두 줄이 또렷하다
void slash(float a, float aim, float c, vec3 hue){
  vec2 q = lay(aim, c); float r = length(q), px = fwidth(r), s = atan(q.y, q.x) / ${(2 * SWEEP).toFixed(2)} + .5, swept = mix(.45, 1., min(1., c * 4.)), thin = 1. - .6 * smoothstep(.4, 1., c), gone = smoothstep(1., .86, c), k = floor(c * 5.) * 3.;
  float e = sqrt(max(0., sin(3.1416 * clamp(s, 0., 1.)))), on = step(0., s) * smoothstep(swept + .02, swept - .04, s);
  float rim = a + (zig(s * 8., k) * .40 + zig(s * 21., k + 2.) * .14) * e, deep = a * .40 * e * mix(1., .55, c) + .03, in1 = clamp(1. - (rim - r) / deep, 0., 1.) * step(r, rim);
  float w = (.022 + .052 * e) * uPen * thin, d = abs(r - rim), core = smoothstep(w + px, w - px, d);
  float mid = rim - deep * .6 + zig(s * 9. + 3., k + 1.) * .36 * e, w2 = (.010 + .026 * e) * uPen * thin, core2 = smoothstep(w2 + px, w2 - px, abs(r - mid)) * step(.06, s) * step(s, .94);
  // 달려 나가는 끝을 더 뜨겁게 하지 않는다: 번진 빛이 짙은 띠를 넘어가 막 휘두른 짧은 날이 부옇게 보인다
  float hot = max(core, core2), white = max(smoothstep(w * .75, w * .3, d), smoothstep(w2 * .75, w2 * .3, abs(r - mid)));
  vec3 l = mix(hue * 1.1, HOT, white) * hot + hue * in1 * .06 * (1. - hot);
  float dark = max(smoothstep(w + .17 * uPen, w + .06 * uPen, d) * step(rim, r), smoothstep(deep + .15 * uPen, deep + .03 * uPen, rim - r) * step(r, rim));
  put(l * on * gone, max(hot, max(dark * .9, smoothstep(0., .35, in1) * .84)) * on * gone);
}
#endif`

const FRAGMENT = /* glsl */ `
varying vec2 v, vShade, vAt, vOff; varying vec4 vShape, vHue; uniform float uPen, uCalm, uWeldR[${WELD}]; uniform vec4 uWeld[${WELD}]; uniform int uWelds; layout(location = 0) out highp vec4 o;
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
// 빛 l 과 가림 k 를 내보낸다. 토르와 유물의 빛은 주인공의 몸(BODY)에 바짝 붙은 데서 판마다 정한 몫만큼 옅어진다: 윤곽은 주인공이 두른 짙은 테가 지킨다.
// 세기가 음수면 몸에 붙은 것(Mark.mine)이라 그대로 둔다. 예고와 베기를 담은 판(uCalm 0)에는 아무것도 하지 않는다
// 몸에서 나는 빛의 판(CAPPED)은 몸 곁에서 화면에 번지기 시작하는 밝기를 넘지 않는다: 넘으면 번진 빛이 몸의 짙은 테를 덮는다. 테의 자리(.65)를 벗어나면 천천히 풀려 오라의 바깥(1.2)에서는 제 밝기를 낸다
void put(vec3 l, float k){
  float on = vHue.a, body = length(vec2(vOff.x, vOff.y - clamp(vOff.y, ${BODY.low.toFixed(2)}, ${BODY.high.toFixed(2)})));
  if (uCalm > 0.) on = on < 0. ? -on : on * (1. - uCalm * smoothstep(${BODY.clear.toFixed(2)}, ${BODY.dark.toFixed(2)}, body));
  if (uCalm < 0.) l *= min(1., mix(${BLOOM.from.toFixed(1)}, ${BLOOM.full.toFixed(1)}, smoothstep(.65, 1.2, body)) / max(1e-3, max(l.r, max(l.g, l.b))));
  o = vec4(l * on, clamp(k * on, 0., 1.));
}
${THOR}
${FIGHT}
void main(){
  o = vec4(0.);
  float kind = vShape.x, a = vShape.y, b = vShape.z, c = vShape.w; vec3 hue = vHue.rgb;
  if (kind < .5) {
    float d = length(vec2(v.x - clamp(v.x, -a * .5, a * .5), v.y)) - b, px = fwidth(d), u = d;
    // 겹친 예고는 테두리를 저마다 두르지 않고 바깥 둘레 하나로 두른다: 그 안이 모두 위험하다
    if (d > -.15 * uPen) for (int i = 0; i < uWelds; i++) { vec2 q = vAt - uWeld[i].xy, e = uWeld[i].zw; u = min(u, length(q - e * clamp(dot(q, e) / max(dot(e, e), 1e-4), 0., 1.)) - uWeldR[i]); }
    float in1 = smoothstep(px, 0., d), inU = smoothstep(px, 0., u), edge = smoothstep(-.075 * uPen - px, -.06 * uPen, u) * inU, out1 = smoothstep(.12 * uPen, .05 * uPen, u) * (1. - inU);
    float head = a * .5 + b, full = smoothstep(0., .06, mix(-head, head, c) - v.x);
    if (c < 0.) { put(hue * edge, max(edge, (out1 + inU * smoothstep(-.14 * uPen, -.08 * uPen, u)) * .7)); return; }
    put(hue * (edge + in1 * (.02 + .10 * full)), out1 * .92 + in1 * (.55 + .1 * full) + edge * .45);
  } else if (kind < 1.5) {
    cut(a, b, c, ${SWEEP.toFixed(3)}, hue);
  } else if (kind < 2.5) {
    b *= uPen; float d = abs(length(v) - a), px = fwidth(d); put(hue * smoothstep(b * .5 + px, b * .5 - px, d), .5 * smoothstep(b * 1.6, b * .6, d));
  } else if (kind < 3.5) {
    put(hue * pow(max(0., 1. - length(v / b)), a), 0.);
  } else if (kind < 4.5) {
    float r = length(v) / a; put(hue * (smoothstep(.42, .30, r) + .35 * pow(max(0., 1. - r), 2.)), .8 * smoothstep(.62, .42, r));
  } else if (kind < 5.5) {
    // 앞은 둥글고 뒤로 갈수록 갈라지는 불. 둘레의 짙은 띠가 밝은 짚 앞에서도 갈라 놓는다
    float tail = max(0., -v.x / b), w = b * mix(1., .25, min(1., tail * .4)), n = n2(vec2(v.x * 9. / b * .3 + a * 14., v.y * 6. / b * .3)) - .5;
    float d = length(vec2(max(v.x, 0.) + min(v.x, 0.) * .32, v.y + n * b * .7 * min(1., tail * .5))) / w;
    float body = smoothstep(1., .8, d), core = smoothstep(.62, .3, d);
    put(mix(hue, vec3(1.3, 1.9, 1.8), core) * body, .94 * smoothstep(1. + .6 * uPen, 1. + .25 * uPen, d));
  } else if (kind < 6.5) {
    float t = v.x / a * .5 + .5, w = b * (c > .5 ? 1. - t : sin(3.1416 * pow(clamp(t, 0., 1.), 1.6))), d = abs(v.y) - w, px = fwidth(v.y);
    put(hue * smoothstep(px, -px, d), .85 * smoothstep(b * .7, 0., d) * step(0., t) * step(t, 1.));
  } else if (kind > 22.5) {
    cut(a, b, c, ${FLANK.toFixed(3)}, hue);
  } else if (kind > 21.5) {
    sickle(a, b, c, hue);
  } else if (kind > 20.5) {
    burst(a, b, c, hue);
  } else if (kind > 19.5) {
#ifdef FULL
    slash(a, b, c, hue);
#endif
  } else if (kind > 8.5) {
    thor(kind, a, b, c, hue);
  } else if (kind > 7.5) {
    put(vec3(0.), smoothstep(1., .45, length(vShade)));
  } else {
    float y = v.y / b * .5 + .5, n = n2(vec2(v.x * 5., v.y * 4. - a * 5.)) * .6 + n2(vec2(v.x * 11., v.y * 8. - a * 9.)) * .4, w = .8 * (1. - y) * smoothstep(-.05, .22, y);
    float f = smoothstep(0., .35, w - abs(v.x / b * 1.5 + (n - .5) * y * 1.4) - n * y * .5); put(mix(vec3(2.4, .55, .08), vec3(3.2, 2.1, .7), f * (1.2 - y)) * f, f * .5);
  }
}`

/** 발치 p 에 반지름 r 로 선 빛기둥에서, 화면의 위쪽으로 from 부터 until 까지 (미터) 의 토막. 판은 카메라를 보고 선다 */
export function column(p: Spot, r: number, from: number, until: number, k: number): Pick<Mark, 'x' | 'y' | 'z' | 'w' | 'h' | 'shape'> {
  const up = (from + until) / 2
  return { x: p.x, y: p.y + up * RISE, z: p.z - up * DEEP, w: r + 0.02, h: (until - from) / 2, shape: [SHAPE.beam, r, up, k] }
}

/**
 * p 에서 a 쪽으로 from 부터 until 까지 (미터) 누운 초승달. fat 은 가운데의 두께다.
 * 두 끝은 겨눈 줄에서 a + 90도 쪽으로 비켜 있고 (SIDE: 활의 높이가 1일 때의 몫), 등은 그 줄을 넘어 a - 90도 쪽에 온다. 짧아지면 비킨 거리도 같은 몫으로 준다
 */
export function sickle(p: Spot, a: number, from: number, until: number, fat: number, k: number): Pick<Mark, 'x' | 'y' | 'z' | 'turn' | 'w' | 'h' | 'shape'> {
  const half = (until - from) / 2
  const high = half * Math.tan(CURL / 2)
  const [mid, off] = [from + half, high * (SIDE - 0.5)]
  return {
    x: p.x + Math.cos(a) * mid - Math.sin(a) * off, y: p.y, z: p.z + Math.sin(a) * mid + Math.cos(a) * off, turn: a,
    w: half + 0.2, h: Math.max(high / 2, fat - high / 2) + 0.25, shape: [SHAPE.sickle, half / Math.sin(CURL), fat, k],
  }
}
const SIDE = 0.34

/** 그림의 한 점 (미터) */
export interface Spot {
  x: number
  y: number
  z: number
}
/** 두 점을 잇는 선 판: 가운데, 화면에서 기운 각, 길이의 반 */
export function span(a: Spot, b: Spot) {
  const [dx, dy] = [b.x - a.x, (b.y - a.y) * RISE - (b.z - a.z) * DEEP]
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, turn: Math.atan2(dy, dx), half: Math.hypot(dx, dy) / 2 }
}

export interface Mark {
  x: number
  y: number
  z: number
  /** 가로로 놓인 축을 돌린 각 (땅에서는 +x에서 +z 쪽으로, 선 판에서는 반시계로) */
  turn?: number
  /** 판의 가로 · 세로의 반 (미터) */
  w: number
  h: number
  shape: readonly [number, number, number, number]
  hue: Hue
  alpha?: number
  /** 카메라 쪽으로 이만큼 당겨 그린다 (미터): 가까이 겹친 것 위로 올라온다 */
  near?: number
  /** 주인공의 몸에 붙어 있거나 몸에서 나가는 것, 무엇이 어디 있는지 알리는 것: 토르의 판에서도 몸 둘레에서 잦아들지 않는다 */
  mine?: boolean
}

/** 한 장에 수백 번 부르므로 배열을 새로 만들지 않고 바로 적는다 */
function write(to: THREE.InstancedBufferAttribute, i: number, x: number, y: number, z: number, w: number) {
  const a = to.array
  a[i] = x
  a[i + 1] = y
  a[i + 2] = z
  a[i + 3] = w
}

export class Marks {
  /** 선과 띠의 굵기에 곱하는 값 (land.ts viewOf 의 pen) */
  static readonly pen = { value: 1 }
  /** 함께 두를 알약들: 한쪽 끝과 거기서 다른 끝까지 (x, z), 반지름, 그 수 */
  static readonly weld = { at: { value: new Float32Array(WELD * 4) }, r: { value: new Float32Array(WELD) }, n: { value: 0 } }
  /** 유물의 문양과 힘의 자취를 늘어놓은 판(PLATE)과, 닫힌 고리까지의 거리를 적은 판 */
  static readonly emblems = { value: null as THREE.Texture | null }
  static readonly pool = { value: null as THREE.Texture | null }
  /** 주인공의 몸 가운데 (BODY.up) */
  static readonly hero = { value: new THREE.Vector3() }
  readonly mesh: THREE.Mesh
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly attrs: THREE.InstancedBufferAttribute[]
  private n = 0

  /** calm: 주인공의 몸 둘레에서 빛이 잦아드는 정도 (0~1), 또는 CAPPED */
  constructor(flat: boolean, private readonly cap: number, order: number, private readonly calm = 0) {
    const plane = new THREE.PlaneGeometry(2, 2)
    this.geo.setAttribute('position', plane.getAttribute('position'))
    this.geo.setIndex(plane.getIndex())
    this.attrs = ['at', 'box', 'shape', 'hue'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)
      this.geo.setAttribute(name, a)
      return a
    })
    const uniforms = { uPen: Marks.pen, uWeld: Marks.weld.at, uWeldR: Marks.weld.r, uWelds: Marks.weld.n, tEmblem: Marks.emblems, tPool: Marks.pool, uHero: Marks.hero, uCalm: { value: calm }, uFlat: { value: flat } }
    const paint = (defines: Record<string, number>) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines, uniforms, side: THREE.DoubleSide,
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      })
    this.mesh = new THREE.Mesh(this.geo, paint({}))
    // 토르의 빛까지 모두 그리는 재질
    this.mesh.userData.full = paint({ FULL: 1 })
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
  }

  add(m: Mark) {
    if (this.n >= this.cap) return
    const i = this.n++ * 4
    const turn = m.turn ?? 0
    const [at, box, shape, hue] = this.attrs
    write(at!, i, m.x, m.y, m.z, m.near ?? 0)
    write(box!, i, turn ? Math.cos(turn) : 1, turn ? Math.sin(turn) : 0, m.w, m.h)
    write(shape!, i, m.shape[0], m.shape[1], m.shape[2], m.shape[3])
    write(hue!, i, m.hue[0], m.hue[1], m.hue[2], (m.alpha ?? 1) * (this.calm > 0 && m.mine ? -1 : 1))
  }

  /** 채운 것을 올려 보내고 비운다 */
  send() {
    this.geo.instanceCount = this.n
    this.mesh.visible = this.n > 0
    if (!this.n) return
    for (const a of this.attrs) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.n * 4)
      a.needsUpdate = true
    }
    this.n = 0
  }
}

/** 묶음들을 함께 건넨다. shade 는 가장 먼저 그려 예고와 베기를 가리지 않는다: 주인공 뒤의 그늘과 적이 삼킨 유물의 빛 */
export interface Lights {
  shade: Marks
  ground: Marks
  air: Marks
}

/**
 * 묶음마다 하나씩 넣고 한 번 그려 본 뒤(draw) 치운다. 셈을 미리 옮겨 두어도(draw.ts 의 warm) 처음 그리는 장에는 그래픽 카드가 0.1~0.3초 멎는다:
 * 인트로에서 주인공이 일어서며 뒤에 그늘이 질 때 그랬다. 얼굴을 고르는 동안 겪어 둔다
 */
export function rehearse(lights: Lights, x: number, z: number, draw: () => void) {
  const all = Object.values(lights) as Marks[]
  for (const m of all) {
    m.add({ x, y: 1, z, w: 1, h: 1, shape: [SHAPE.shade, 0, 0, 0], hue: [0, 0, 0], alpha: 0.5 })
    m.send()
  }
  draw()
  for (const m of all) m.send()
}
