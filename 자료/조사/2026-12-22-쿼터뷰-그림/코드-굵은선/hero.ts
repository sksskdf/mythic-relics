import { blend, both, box, carve, chain, cut, egg, lerpHex, limb, noise, place, puff, ring, shape, type F, type Shape, type V3 } from './sdf'
const SHIRT = 0xfdf0cc, SHIRTD = 0xdcc698, SKIN = 0xf2c39c, HAIR = 0x68382a, HAIRL = 0x874e38, BLUE = 0x3560b0, SHOE = 0x7c4a26, SOLE = 0x3a2418, GOLD = 0xffb52a, GOLDD = 0xb86e10, BAG = 0x6a432c, BAGD = 0x5c3c2a, DARK = 0x1a0f12
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** 높이에 따라 바뀌는 반지름: 사이는 부드럽게 잇는다 */
const prof = (ps: [number, number][]) => (y: number) => { if (y <= ps[0]![0]) return ps[0]![1]; for (let i = 1; i < ps.length; i++) if (y <= ps[i]![0]) { let t = (y - ps[i - 1]![0]) / (ps[i]![0] - ps[i - 1]![0]); t = t * t * (3 - 2 * t); return mix(ps[i - 1]![1], ps[i]![1], t) } return ps[ps.length - 1]![1] }
/** 마을에서 막 길을 나선 젊은이. +z 를 본다. 키 약 2 */
export function hero(): Shape {
  const s = shape()
  // 머리: 큰 얼굴, 볼이 통통하고 턱이 둥글다
  const head = blend(.12, egg([0, 1.42, 0], [.455, .44, .43]), egg([0, 1.24, .09], [.35, .25, .32]))
  carve(s, head, [-.6, .9, -.6], [.6, 1.95, .6], .017, { color: (x, y, z) => (z > .2 && Math.hypot(Math.abs(x) - .275, (y - 1.215) * 1.5) < .062 ? 0xe89c7c : SKIN), shine: -2, line: 1 })
  for (const k of [-1, 1]) carve(s, place(egg([0, 0, 0], [.055, .095, .075]), [k * .465, 1.31, .02], [0, k * -.3, k * -.15]), [k * .465 - .13, 1.18, -.12], [k * .465 + .13, 1.44, .16], .012, { color: SKIN, shine: -2, line: .8 })
  // 점 같은 큰 눈 · 짧은 눈썹 · 작은 입
  const face = (x: number, y: number): number => { let z = .8; for (let i = 0; i < 40; i++) { const d = head(x, y, z); if (d < .002) break; z -= d * .8 } return z }
  for (const k of [-1, 1]) { const ex = k * .165, ey = 1.335, ez = face(ex, ey)
    carve(s, place(egg([0, 0, 0], [.056, .088, .030]), [ex, ey, ez], [-.05, k * .36, 0]), [ex - .1, ey - .12, ez - .08], [ex + .1, ey + .12, ez + .08], .0075, { color: DARK, line: .3 })
    carve(s, egg([ex + .020, ey + .040, ez + .026], [.019, .023, .012]), [ex - .02, ey, ez - .02], [ex + .06, ey + .08, ez + .06], .005, { color: 0xffffff, glow: .7, line: 0 })
    const b = (x: number, y: number): V3 => [x, y, face(x, y) + .008]
    carve(s, chain([b(k * .115, 1.505), b(k * .165, 1.508), b(k * .220, 1.476)], (t) => .0185 - .004 * t, .01), [k * .17 - .12, 1.40, .15], [k * .17 + .12, 1.56, .55], .0075, { color: 0x4a2614, line: .2 }) }
  { const m = (x: number, y: number): V3 => [x, y, face(x, y) + .001]; carve(s, chain([m(-.044, 1.188), m(-.016, 1.174), m(.018, 1.174), m(.046, 1.190)], () => .0065, .004), [-.1, 1.12, .2], [.1, 1.23, .6], .006, { color: 0x5a2a20, line: 0 }) }
  carve(s, egg([0, 1.262, face(0, 1.262)], [.030, .026, .026]), [-.06, 1.2, .3], [.06, 1.32, .6], .008, { color: 0xe2a07c, shine: -2, line: 0 })
  // 머리카락: 머리통을 다 덮는 한 덩어리 위에, 가르마에서 옆으로 쓸어 넘긴 굵은 앞머리와 삐친 끝 셋
  const HC: V3 = [0, 1.475, -.035], HR: V3 = [.512, .475, .498]
  const cap = blend(.10, egg(HC, HR), egg([0, 1.30, -.17], [.455, .30, .36]))
  const open: F = (x, y, z) => Math.max((y - 1.665 + (x < .10 ? (.10 - x) * .52 : (x - .10) * .30)) * .9, (.12 + Math.max(0, Math.abs(x) - .40) * .3 - z) * .9), nape: F = (_x, y, z) => (y - 1.12 - Math.max(0, z + .2) * .62) * .8
  // 머리통 겉에 붙여 눕힌다: 끝으로 갈수록 살짝 뜬다
  const lock = (ps: V3[], r: number): F => chain(ps.map((p, i): V3 => { const d = [0, 1, 2].map((j) => (p[j]! - HC[j]!) / HR[j]!), l = Math.hypot(...d), t = i / (ps.length - 1), k = (.88 + .24 * t * t) / l; return [HC[0] + d[0]! * HR[0] * k, HC[1] + d[1]! * HR[1] * k, HC[2] + d[2]! * HR[2] * k] }), (t) => r * Math.pow(1 - t, .9) * (1 + .45 * Math.sin(t * 3)) + .004, .05)
  const flick = (ps: V3[], r: number): F => chain(ps, (t) => r * Math.pow(1 - t, .8) * (1 + .35 * Math.sin(t * 3)) + .004, .05)
  const locks = [
    lock([[.17, 1.80, .24], [.09, 1.73, .38], [.01, 1.63, .45], [-.05, 1.55, .47], [-.13, 1.49, .47]], .088),
    lock([[.15, 1.84, .17], [-.04, 1.79, .33], [-.18, 1.67, .41], [-.27, 1.55, .42], [-.38, 1.45, .39]], .108),
    lock([[.12, 1.87, .08], [-.18, 1.82, .22], [-.36, 1.67, .28], [-.46, 1.50, .29], [-.56, 1.36, .24]], .122),
    lock([[.08, 1.88, -.03], [-.26, 1.81, .04], [-.46, 1.64, .06], [-.54, 1.44, .06], [-.62, 1.27, .02]], .130),
    lock([[.20, 1.80, .23], [.32, 1.72, .31], [.41, 1.60, .32], [.45, 1.46, .29], [.455, 1.30, .25]], .100)]
  const hair = blend(.018, blend(.05, cut(cut(cap, open, .035), nape, .05),
    flick([[.14, 1.84, -.10], [.15, 1.97, -.15], [.09, 2.07, -.16], [-.01, 2.12, -.13], [-.13, 2.12, -.08]], .082), // 정수리
    flick([[-.04, 1.86, -.12], [-.18, 1.93, -.13], [-.32, 1.93, -.11], [-.47, 1.86, -.07]], .080), // 그 옆으로 누운 끝
    flick([[.36, 1.72, -.06], [.49, 1.74, -.02], [.60, 1.68, .02], [.66, 1.57, .05]], .085)), ...locks) // 오른쪽 옆
  carve(s, hair, [-.74, 1.0, -.62], [.72, 2.20, .62], .0118, { color: (x, y, z, n) => { const dx = x - .14, dz = z - .04, r = Math.hypot(dx, dz, (y - 1.88) * .9), th = Math.atan2(dx, dz) + r * .9, g = Math.abs(((th * 7 / Math.PI + 50) % 1) - .5) * 2, w = .13 * (1 - g * 1.4) + .02 * Math.sin(th * 5); return n[1] < -.45 ? 0x4a261e : n[1] > .1 && y < 1.93 ? lerpHex(HAIR, HAIRL, (w - Math.abs(r - .33)) * 70) : HAIR }, shine: -1, line: 1 })
  carve(s, limb([0, .92, -.01], [0, 1.10, .01], .125, .13), [-.2, .82, -.2], [.2, 1.16, .2], .018, { color: SKIN, line: .8 })
  // 헐렁한 셔츠: 띠에서 한 번 조였다가 허벅지까지 퍼진다
  const R = prof([[.30, .430], [.42, .395], [.575, .290], [.67, .355], [.82, .335], [.95, .205], [1.02, .12]])
  const shirt: F = (x, y, z) => { const zz = z / .86, a = Math.atan2(zz, x), low = Math.max(0, Math.min(1, (.56 - y) / .26)), up = Math.max(0, Math.min(1, (.74 - y) / .10)) * Math.max(0, Math.min(1, (y - .60) / .05)), dx = x + low * .05, r = Math.hypot(dx, zz + low * .06)
    const fold = Math.sin(a * 7 + 1.1 + y * 2) * .024 * low + Math.sin(a * 4 + 2) * .018 * low + Math.sin(a * 11 + .4) * .010 * up, hem = .365 + Math.sin(a * 3 + .8) * .022 + Math.sin(a * 7 + 1.1) * .010
    const p = (r - R(y) - fold) * .78, q = Math.max(hem - y, y - 1.0), h = Math.max(.03 - Math.abs(p - q), 0) / .03; return Math.max(p, q) + h * h * .0075 }
  const neckline: F = (x, y, z) => Math.max(Math.abs(x) * .85 - (y - .775) * .62, .05 - z) // 앞이 트인 목
  carve(s, cut(shirt, both(neckline, (x, y, z) => -(shirt(x, y, z) + .035), .01), .012), [-.60, .20, -.56], [.60, 1.06, .56], .0165, { color: (_x, y, _z, n) => { return (n[1] < -.6 && y < .5) ? SHIRTD : SHIRT }, line: 1 })
  carve(s, both(puff(shirt, -.022), puff(neckline, .004), .01), [-.24, .7, 0], [.24, 1.03, .4], .014, { color: SKIN, line: .5 })
  // 금빛 띠: 하나뿐인 유물
  const belt = both((x, _y, z) => (Math.hypot(x, z / .86) - .334) * .9, (x, y) => Math.abs(y - .578 - x * .05) - .048, .022)
  carve(s, belt, [-.46, .48, -.44], [.46, .68, .44], .0095, { color: (x, y, z) => { const a = Math.atan2(z, x) * 14 / 6.2832 + 100; const h = y - .578 - x * .05; return h < -.026 ? GOLDD : GOLD }, shine: .55, glow: .34, line: .8 })
  { const bz = .290, B: V3 = [.02, .580, bz], q: V3 = [Math.PI / 2, 0, 0]
    carve(s, egg(B, [.100, .100, .034]), [-.12, .44, .2], [.16, .72, .44], .0085, { color: GOLDD, shine: 1, glow: .3, line: .9 })
    carve(s, place(ring([0, 0, 0], .080, .022, .026), [B[0], B[1], bz + .018], q), [-.12, .44, .2], [.16, .72, .44], .0085, { color: GOLD, shine: 1, glow: .42, line: .7 })
    carve(s, egg([B[0], B[1], bz + .022], [.044, .044, .032]), [-.06, .5, .24], [.10, .66, .44], .007, { color: 0xffe08a, shine: 1, glow: .5, line: .6 }) }
  // 다리: 가볍게 걷는 걸음
  const leg = (k: number, knee: V3, foot: V3, tip: number) => { const [fx, fy, fz] = foot
    carve(s, blend(.04, limb([k * .12, .42, 0], knee, .125, .108), limb(knee, [fx, fy + .13, fz], .108, .098)), [k * .13 - .28, .06, -.52], [k * .13 + .28, .54, .48], .0175, { color: (_x, y, _z, n) => (n[1] < -.5 && y < .3 ? 0x1f3a78 : BLUE), line: 1 })
    carve(s, place(ring([0, 0, 0], .098, .024, .028), [fx, fy + .135, fz], [tip * .7, 0, 0]), [fx - .15, fy + .02, fz - .16], [fx + .15, fy + .25, fz + .16], .0125, { color: 0x6088d0, line: .7 })
    const T = (f: F) => place(f, [fx, fy, fz], [tip, k * .10, 0])
    carve(s, T(both(blend(.05, egg([0, .075, .0], [.105, .100, .115]), egg([0, .060, .115], [.112, .078, .135])), (_x, y) => .018 - y, .015)), [fx - .2, fy - .16, fz - .28], [fx + .2, fy + .26, fz + .34], .0135, { color: SHOE, line: 1 })
    carve(s, T(both(egg([0, .02, .06], [.122, .05, .205]), (_x, y) => Math.abs(y - .012) - .020, .01)), [fx - .2, fy - .18, fz - .30], [fx + .2, fy + .2, fz + .36], .0125, { color: SOLE, line: .7 }) }
  leg(1, [.15, .28, .15], [.15, .005, .22], -.10); leg(-1, [-.14, .25, .02], [-.14, .085, -.24], .62)
  // 앞으로 내민 빈손: 소매를 걷은 팔, 펼친 손바닥
  const arm = (sh: V3, el: V3, wr: V3, r1: number) => { const b = (p: V3[], m: number): [V3, V3] => [[0, 1, 2].map((i) => Math.min(...p.map((q) => q[i]!)) - m) as V3, [0, 1, 2].map((i) => Math.max(...p.map((q) => q[i]!)) + m) as V3]
    const fore: V3 = [mix(el[0], wr[0], .62), mix(el[1], wr[1], .62), mix(el[2], wr[2], .62)]
    carve(s, limb(el, wr, .062, .050), ...b([el, wr], .09), .0135, { color: SKIN, line: .9 }); carve(s, blend(.05, limb(sh, el, .125, r1), limb(el, fore, r1, .082)), ...b([sh, el, fore], r1 + .05), .0145, { color: SHIRT, line: 1 })
    const c2: V3 = [mix(el[0], wr[0], .70), mix(el[1], wr[1], .70), mix(el[2], wr[2], .70)]; carve(s, limb(fore, c2, .086, .088), ...b([fore, c2], .12), .0115, { color: 0xf4e2b8, line: .8 }) }
  const W1: V3 = [.60, .90, .50]; arm([.25, .845, .02], [.43, .74, .24], W1, .112)
  const pm: V3 = [.655, .955, .56], fin = (x: number, y: number, z: number, r = .030) => limb([pm[0] + x * .35, pm[1] + y * .35, pm[2] + z * .35], [pm[0] + x, pm[1] + y, pm[2] + z], r + .006, r)
  carve(s, blend(.022, egg(pm, [.082, .088, .052]), limb(W1, pm, .05, .055), fin(-.055, .165, .03), fin(.022, .185, .035), fin(.095, .160, .03), fin(.150, .095, .02), fin(-.130, .050, .05, .032)), [.42, .78, .40], [.90, 1.22, .74], .0105, { color: SKIN, line: .8 })
  const W2: V3 = [-.66, .58, -.10]; arm([-.27, .845, -.01], [-.50, .71, -.10], W2, .112)
  carve(s, blend(.030, egg([-.700, .535, -.085], [.052, .072, .066]), ...[-.040, -.012, .016].map((z, i) => chain([[-.715, .500, -.10 + z], [-.735, .435 - (i === 1 ? .012 : 0), -.09 + z * 1.25], [-.722, .385 - (i === 1 ? .015 : 0), -.065 + z * 1.3]], () => .0235)), limb([-.685, .53, -.03], [-.672, .455, .015], .027, .023)), [-.82, .30, -.22], [-.57, .66, .10], .0090, { color: SKIN, line: .8 })
  // 비껴 멘 작은 천 가방
  const strap = both(both(puff(shirt, .058), (x, y) => Math.abs((y - .74) * .78 - x * .62) - .032, .014), (_x, y) => Math.max(.47 - y, y - .985), .01)
  carve(s, strap, [-.48, .42, -.46], [.48, 1.06, .46], .0095, { color: BAGD, line: .8 })
  const BP: V3 = [-.355, .400, .235], BR: V3 = [-.12, -.62, .08]
  carve(s, place(blend(.03, box([0, 0, 0], [.140, .115, .060], .035), egg([0, -.03, .02], [.135, .10, .075])), BP, BR), [-.74, .20, -.20], [-.06, .62, .46], .0135, { color: BAG, line: 1 })
  carve(s, place(both(box([0, .034, .012], [.156, .092, .078], .035), (x, y) => -.012 + Math.abs(x) * .10 - y, .015), BP, BR), [-.74, .22, -.20], [-.04, .64, .48], .0125, { color: 0x80543a, line: .8 })
  carve(s, place(egg([0, .000, .094], [.024, .024, .016]), BP, BR), [-.74, .25, -.15], [-.1, .56, .46], .008, { color: 0xf0dcae, line: .4 })
  return s
}
void lerpHex
