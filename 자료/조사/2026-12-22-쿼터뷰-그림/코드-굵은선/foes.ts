import { ball, blend, both, box, carve, chain, cut, egg, join, lerpHex, limb, noise, place, puff, ring, shape, sheet, type F, type Shape, type V3 } from './sdf'
const AMBER = 0xffb020, BONE = 0xf6e7bf, DARK = 0x0a0d14
const eyes = (s: Shape, x: number, y: number, z: number, r: number, slant = .5, c = AMBER) => { for (const k of [-1, 1]) carve(s, place(both(egg([0, 0, 0], [r, r * .8, r * .55]), (_x, yy) => yy - r * .18, .01), [k * x, y, z], [-.15, k * .25, k * slant]), [k * x - r * 1.5, y - r * 1.5, z - r * 1.5], [k * x + r * 1.5, y + r * 1.5, z + r * 1.5], r / 6, { color: c, glow: .8, line: .7 }) }
/** 버섯: 넓게 젖혀진 갓, 통통한 자루, 성난 얼굴 */
export function mushroom(p = 0): Shape {
  const s = shape(), t: V3 = [p ? -.08 : -.22, 0, p ? -.14 : .10], cp: V3 = [0, .60, 0]
  const cap = blend(.10, both(egg([0, 0, 0], [.60, .43, .60]), (x, y, z) => .055 - y + .06 * Math.sin(Math.atan2(z, x) * 5) * Math.hypot(x, z), .05), ring([0, .06, 0], .53, .085, .075), egg([.05, .36, -.03], [.20, .13, .20]))
  carve(s, place(cap, cp, t), [-.8, .3, -.8], [.8, 1.25, .8], .021, { color: (x, y, z) => lerpHex(0x2f7a24, 0x8fc62c, (y - .62 + noise(x * 5, y * 5, z * 5) * .16) * 3.2), line: 1.1 })
  carve(s, place(both(egg([0, .10, 0], [.50, .17, .50]), (_x, y) => y - .07, .02), cp, t), [-.7, .35, -.7], [.7, .95, .7], .018, { color: (x, _y, z) => (Math.sin(Math.atan2(z, x) * 30) > .1 ? 0xc9b98a : 0x6d5a4e), line: .6 })
  for (const [x, z, r] of [[.05, .36, .13], [-.33, .18, .10], [.36, .10, .11], [-.12, -.02, .12], [.20, -.25, .12], [-.38, -.18, .09], [.43, -.16, .07], [-.20, .43, .06], [.30, .38, .055]] as V3[]) { const h = Math.sqrt(Math.max(0, 1 - (x * x + z * z) / .36)) * .43 + (Math.hypot(x, z) < .2 ? .05 : 0), n: V3 = [x / .36, h / .185, z / .36], rx = Math.atan2(Math.hypot(n[0], n[2]), n[1]), ry = Math.atan2(n[0], n[2]), dot: F = (X, Y, Z) => { const c = Math.cos(-ry), q = Math.sin(-ry), a = X * c + Z * q, b = -X * q + Z * c, e = Math.cos(rx), f = Math.sin(rx); return egg([0, 0, 0], [r, .035, r])(a, Y * e + b * f, -Y * f + b * e) }
    carve(s, place(place(dot, [x, h, z]), cp, t), [x - .22, .45, z - .25], [x + .22, 1.25, z + .25], .0145, { color: BONE, line: .7 }) }
  carve(s, blend(.07, egg([0, .30, 0], [.27, .29, .25]), egg([0, .13, .0], [.31, .16, .28])), [-.4, -.04, -.4], [.4, .66, .4], .019, { color: (_x, y) => lerpHex(0xb79a6c, 0xe6d3a0, y * 2.2) })
  for (const k of [-1, 1]) { carve(s, egg([k * .17, .05, .16], [.12, .075, .16]), [k * .17 - .15, -.04, -.05], [k * .17 + .15, .16, .36], .015, { color: 0x6b4a30 }); carve(s, limb([k * .26, .30, .06], [k * .43, p ? .42 : .22, .20], .065, .085), [k * .36 - .22, .08, -.06], [k * .36 + .22, .56, .36], .016, { color: 0xd8c08a }) }
  eyes(s, .105, .355, .235, .075, .45); carve(s, both(egg([0, .21, .25], [.10, .045, .05]), (_x, y) => y - .235), [-.13, .14, .16], [.13, .28, .33], .010, { color: DARK, line: .7 })
  return s
}
/** 뱀: 똬리를 틀고 목덜미를 부채처럼 편다 */
export function snake(p = 0): Shape {
  const s = shape(), pts: V3[] = [], lean = p * .22
  for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * 10.2 + 1.9, R = .43 - .17 * t; pts.push([Math.cos(a) * R, .115 + .25 * t * t + .03 * Math.sin(t * 9), Math.sin(a) * R]) }
  const l = pts[40]!; const up: V3[] = [[l[0], l[1] - .03, l[2]], [l[0] * .5, .42, l[2] * .5 - .06], [.02, .60, -.10], [0, .90, -.06 + lean * .4], [0, 1.15, .06 + lean]]
  carve(s, chain(pts, (t) => .045 + .095 * Math.min(1, t * 2.4), .03), [-.62, -.04, -.62], [.62, .56, .62], .019, { color: (x, y, z) => (Math.sin(Math.atan2(z, x) * 11 + y * 9) > .35 ? 0x0d5a4c : 0x1fb060), shine: .35, line: 1.1 })
  carve(s, chain(up, (t) => .125 - .01 * t, .05), [-.45, .1, -.45], [.45, 1.32, .45], .019, { color: (x, y) => (Math.sin(y * 34) > .4 ? 0x0d5a4c : 0x1fb060), shine: .35 })
  carve(s, chain([[.30, .08, .34], [.46, .09, .30], [.62, .12, .16], [.70, .26, .06], [.66, .42, .02], [.72, .54, 0]], (t) => .085 * (1 - t) + .012, .02), [.1, -.02, -.15], [.85, .62, .5], .014, { color: (_x, y) => (y > .34 ? 0xc8e050 : Math.sin(y * 60) > .4 ? 0x0d5a4c : 0x1fb060), line: .9 })
  carve(s, egg([0, .10, 0], [.30, .14, .30]), [-.36, -.05, -.36], [.36, .28, .36], .03, { color: 0x0d5a4c, line: .6 })
  const hz = -.03 + lean * .55
  carve(s, blend(.06, place(egg([0, 0, 0], [.41, .34, .055]), [0, .93, hz], [.12, 0, 0]), egg([0, .66, hz - .05], [.17, .22, .08])), [-.5, .4, -.3], [.5, 1.35, .45], .016, { color: (x, y, _z, n) => (n[2] > .1 ? (Math.abs(x) < .13 ? (Math.sin(y * 44) > .2 ? 0xd9c25a : BONE) : Math.hypot(Math.abs(x) - .25, (y - .95) * .8) < .062 ? 0xf08a20 : 0x17905a) : Math.hypot(Math.abs(x) - .17, y - .95) < .075 ? 0xf08a20 : 0x0f6a50), line: 1.1 })
  const hd: V3 = [0, 1.20, .17 + lean]
  carve(s, blend(.06, egg(hd, [.185, .125, .21]), egg([0, 1.16, hd[2] + .15], [.115, .075, .13])), [-.3, .98, -.1], [.3, 1.4, .85], .0145, { color: (_x, y) => (y < 1.14 ? BONE : 0x27bd62), shine: .35 })
  eyes(s, .115, 1.245, hd[2] + .105, .062, .5)
  for (const k of [-1, 1]) carve(s, limb([k * .055, 1.125, hd[2] + .235], [k * .055, 1.04, hd[2] + .25], .022, .004), [k * .055 - .04, 1.01, hd[2] + .18], [k * .055 + .04, 1.16, hd[2] + .3], .007, { color: 0xffffff, line: .6 })
  carve(s, join(limb([0, 1.13, hd[2] + .25], [0, 1.09, hd[2] + .40], .016, .014), limb([0, 1.09, hd[2] + .40], [.055, 1.11, hd[2] + .48], .014, .005), limb([0, 1.09, hd[2] + .40], [-.055, 1.06, hd[2] + .48], .014, .005)), [-.09, 1.02, .3], [.09, 1.16, 1], .008, { color: 0xe03a20, line: .5 })
  return s
}
/** 곰: 어깨가 산처럼 솟고 등에 이끼가 돋았다 */
export function bear(p = 0): Shape {
  const s = shape(), FUR = 0x7d6a3c, FURD = 0x54492e, MOSS = 0x9ac43a
  const fur = (x: number, y: number, z: number) => (noise(x * 9, y * 3, z * 9) > .62 ? FURD : FUR)
  const body = blend(.16, egg([0, .52, -.06], [.42, .42, .37]), egg([0, .92, -.02], [.52, .36, .38]), egg([0, 1.06, -.20], [.34, .24, .26]))
  carve(s, body, [-.7, .04, -.6], [.7, 1.42, .55], .024, { color: (x, y, z) => (z > .16 && Math.hypot(x / .27, (y - .58) / .33) < 1 ? 0xc4b684 : fur(x, y, z)), line: 1.2 })
  const H: V3 = [0, 1.10, .34]
  carve(s, blend(.07, egg(H, [.27, .24, .25]), egg([-.21, 1.10, .32], [.10, .12, .12]), egg([.21, 1.10, .32], [.10, .12, .12]), egg([0, 1.03, .55], [.135, .10, .13])), [-.42, .8, .02], [.42, 1.42, .78], .0175, { color: (x, y, z) => (z > .52 && y < 1.1 ? 0xd2c494 : fur(x, y, z)), line: 1 })
  for (const k of [-1, 1]) { carve(s, cut(ball([k * .245, 1.37, .24], .118), egg([k * .25, 1.38, .36], [.063, .063, .06]), .02), [k * .245 - .17, 1.2, .08], [k * .245 + .17, 1.54, .42], .014, { color: (_x, _y, z) => (z > .30 ? 0x8a5a3c : FUR) })
    const hi = [[1.0, 1.16], [.62, 1.40], [1.50, 1.46], [.40, .56]][p]![k > 0 ? 1 : 0]!, reach = p === 3 ? .36 : 0, sh: V3 = [k * .46, .98, .04], el: V3 = [k * .74, .78 + (hi - .9) * .3, .16], pw: V3 = [k * (hi < .8 ? .66 : hi > 1.45 ? .74 : .82), hi, .40 + reach]
    carve(s, blend(.06, limb(sh, el, .20, .155), limb(el, pw, .155, .165), ball(pw, .172)), [k * .68 - .48, .36, -.25], [k * .68 + .48, 1.76, 1.0], .021, { color: fur, line: 1.15 })
    for (let i = -1; i <= 1; i++) { const b: V3 = [pw[0] + i * .085, pw[1] + .05, pw[2] + .13]; carve(s, limb(b, [b[0] + i * .02, b[1] - .05 + (hi > .8 ? .07 : -.05), b[2] + .15], .036, .006), [b[0] - .08, b[1] - .18, b[2] - .06], [b[0] + .08, b[1] + .14, b[2] + .22], .010, { color: BONE, line: .6 }) }
    carve(s, blend(.06, limb([k * .24, .36, -.02], [k * .28, .13, .06], .20, .15), egg([k * .29, .085, .15], [.16, .09, .20])), [k * .28 - .28, -.03, -.3], [k * .28 + .28, .62, .42], .021, { color: fur, line: 1 })
    for (let i = -1; i <= 1; i++) carve(s, limb([k * .29 + i * .09, .07, .31], [k * .29 + i * .10, .03, .42], .03, .008), [k * .29 + i * .1 - .05, -.02, .24], [k * .29 + i * .1 + .05, .13, .46], .010, { color: BONE, line: .5 }) }
  // 등의 이끼 갈기: 겹겹이 솟은 뾰족한 뭉치
  const tuft: F[] = []; for (let i = 0; i < 17; i++) { const r = Math.floor(i / 6), a = ((i % 6) - 2.5 + (r % 2) * .5) * .30, y0 = 1.24 - r * .16, z0 = -.17 - r * .10; tuft.push(limb([Math.sin(a) * (.36 + r * .05), y0 - Math.abs(a) * .13, z0 + .05], [Math.sin(a) * (.52 + r * .07), y0 + .15 - Math.abs(a) * .13, z0 - .20], .105, .012)) }
  carve(s, blend(.04, ...tuft), [-.72, .75, -.85], [.72, 1.56, .12], .021, { color: (_x, y) => (y > 1.25 ? MOSS : 0x5f9a34), line: 1 })
  eyes(s, .11, 1.155, .548, .070, .45); carve(s, egg([0, 1.075, .67], [.058, .042, .04]), [-.08, 1, .6], [.08, 1.14, .74], .009, { color: DARK, shine: .5, line: .6 })
  carve(s, egg([0, .955, .60], [.085, .035, .055]), [-.12, .9, .5], [.12, 1.02, .7], .009, { color: 0x4a0f18, line: .7 }); for (const k of [-1, 1]) carve(s, limb([k * .05, .985, .655], [k * .05, .92, .665], .019, .004), [k * .05 - .03, .9, .62], [k * .05 + .03, 1.02, .7], .007, { color: 0xffffff, line: .5 })
  return s
}
/** 올빼미: 날개를 활짝 펴고 떠 있다. 귀깃이 뿔처럼 솟는다 */
export function owl(p = 0): Shape {
  const s = shape(), Y = .30, B = 0x5a8a52, D = 0x27473a, L = 0xe8e6c0
  carve(s, blend(.08, egg([0, .62 + Y, 0], [.27, .35, .24]), egg([0, .34 + Y, -.06], [.17, .20, .15])), [-.4, .05 + Y, -.35], [.4, 1.05 + Y, .35], .019, { color: (x, y, z) => { const c = Math.sin(y * 38) * .5 + Math.cos(x * 34 + (Math.floor(y * 6.05) % 2) * 3.14) * .6; return z > .03 && Math.abs(x) < .20 ? (c > .55 ? 0x7f9468 : L) : B }, line: 1.1 })
  const ear = (k: number) => limb([k * .19, 1.10 + Y, .03], [k * .42, 1.40 + Y, -.05], .11, .010)
  carve(s, blend(.07, egg([0, .98 + Y, .03], [.31, .235, .25]), ear(1), ear(-1)), [-.55, .7 + Y, -.3], [.55, 1.48 + Y, .35], .0185, { color: (x, y, _z) => (y > 1.2 + Y && Math.abs(x) > .24 ? D : B), line: 1.1 })
  for (const k of [-1, 1]) { carve(s, place(egg([0, 0, 0], [.145, .15, .05]), [k * .125, .985 + Y, .235], [-.05, k * .38, 0]), [k * .125 - .2, .78 + Y, .1], [k * .125 + .2, 1.18 + Y, .36], .013, { color: L, line: .7 })
    carve(s, place(egg([0, 0, 0], [.088, .088, .045]), [k * .115, .985 + Y, .275], [-.05, k * .3, 0]), [k * .115 - .12, .86 + Y, .18], [k * .115 + .12, 1.1 + Y, .36], .011, { color: AMBER, glow: .75, line: .8 })
    carve(s, egg([k * .105, .985 + Y, .325], [.03, .045, .018]), [k * .105 - .05, .92 + Y, .28], [k * .105 + .05, 1.05 + Y, .36], .007, { color: DARK, line: .3 })
    carve(s, limb([k * .03, 1.075 + Y, .30], [k * .24, 1.16 + Y, .22], .038, .02), [k * .13 - .18, 1 + Y, .14], [k * .13 + .18, 1.24 + Y, .38], .011, { color: D, line: .6 })
    for (let i = -1; i <= 1; i++) carve(s, limb([k * .11 + i * .04, .22 + Y, .06], [k * .11 + i * .05, .11 + Y, .15], .026, .006), [k * .11 + i * .05 - .05, .06 + Y, 0], [k * .11 + i * .05 + .05, .27 + Y, .2], .009, { color: 0xf0a030, line: .5 })
    // 날개: 깃 두 겹
    const up = [1, .55, .12, 1.4][p]!
    for (const [ly, len, sc, col, n] of [[0, .62, 1, B, 7], [.05, .34, .82, 0x86ac62, 5]] as [number, number, number, number, number][]) sheet(s, 70, 14, (u, v) => { const f = Math.abs(Math.sin(u * Math.PI * n)), X = .16 + 1.0 * sc * u, top = .86 + Y + up * (.42 * Math.sin(u * 2.1) - .03), hang = len * (1 - .38 * u) * (.70 + .30 * Math.pow(f, .55)); return [k * (X + v * hang * (.10 + .55 * u)), top - v * hang * (1 - .32 * u), -.10 + ly - .12 * u + .16 * v * v - .10 * Math.sin(u * 2) + (f - .5) * .03 * v] }, { color: (u, v) => (v > .80 ? L : Math.abs(Math.sin(u * Math.PI * n)) < .16 ? D : v < .12 ? D : col), line: 1 }) }
  carve(s, limb([0, .955 + Y, .30], [0, .86 + Y, .36], .05, .010), [-.08, .82 + Y, .22], [.08, 1.03 + Y, .43], .009, { color: 0xf0a030, line: .7 })
  sheet(s, 36, 8, (u, v) => { const a = (u - .5) * 1.5, f = Math.abs(Math.sin(u * Math.PI * 4)), r = .16 + v * .30 * (.75 + .25 * f); return [Math.sin(a) * r, .42 + Y - Math.cos(a) * r, -.16 - v * .12] }, { color: (u, v) => (v > .8 ? L : D) })
  return s
}
void puff; void box
