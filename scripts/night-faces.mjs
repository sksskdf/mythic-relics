/**
 * 얼굴을 고르는 화면의 그림을 찍는다: 큰 그림 여덟(src/look3d/faces/1~8.webp)과, 등짐 없이 머리만 가까이 본 작은 칸의 그림 여덟(1-small~8-small.webp).
 *   node scripts/night-faces.mjs [번호 …] [--to=폴더]
 * 데모의 몸과 책에 촘촘히 빚은 머리(src/look3d/models/closeup.ts)를 끼워 모닥불 앞에 세운다. 머리나 옷이 달라지면 다시 찍는다. 여덟에 2분쯤 걸린다.
 * 빛을 하나씩 켜서 찍은 여든여덟 장을 더한다: 그늘이 부드럽고, 장마다 조금씩 비껴 찍어 가는 털이 끊기지 않는다.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

import { findBrowser, freePort } from './lib/local.mjs'

const args = process.argv.slice(2)
const to = args.find((a) => a.startsWith('--to='))?.slice(5) ?? 'src/look3d/faces'
const picked = args.map(Number).filter((n) => n >= 1 && n <= 8)
const queue = picked.length ? picked : [1, 2, 3, 4, 5, 6, 7, 8]

/** 페이지 안에서 돈다: 한 번 차려 두고 얼굴마다 portrait 를 부른다 */
const setup = async () => {
  const load = (file) => import(`/src/look3d/${file}.ts`)
  const [{ Painter }, { HIGH }, { Hero, SIZE }, { bakePart }, { bareNeck, closeup }, { PACKS }, { B, JOINT, add, euler, spin, times }] = await Promise.all(['draw', 'quality', 'hero', 'models/hero', 'models/closeup', 'pack', 'rig'].map(load))

  /** 찍는 한 변(화소), 내려다보는 각도, 보는 자리 */
  const [PX, PITCH, AT] = [960, 0.576, [0.01, 1.61, 0.1].map((v) => v * SIZE)]
  /** 담는 너비의 반과 비껴 보는 만큼(미터), 둘레의 짙은 테(찍은 화소), 나오는 한 변(화소) */
  const BIG = { half: 0.35, x: 0, y: 0, wide: 3.2, out: PX }
  const SMALL = { half: 0.24, x: -0.034, y: 0.109, wide: 8, out: 360 }
  /** 그늘을 드리우는 빛: 오는 쪽, 색, 세기, 퍼진 폭(라디안), 겹치는 장수. 모닥불과 달이다 */
  const LAMPS = [
    [[-0.72, 0.6, 0.66], 0xffdcb8, 2.5, 0.36, 28],
    // 뒤에서 드는 빛이 푸르면 콧방울과 눈썹뼈에 스친 데가 멍으로 보인다
    [[0.7, 0.8, -1.6], 0xd9d2cb, 1.2, 0.18, 12],
  ]
  /** 사방에서 고루 드는 빛: 위의 색, 아래의 색, 세기, 장수 */
  const DOME = [0xa6a19f, 0x7a5a48, 1.24, 48]

  const EDGE = '#0b0a12'

  const canvas = document.body.appendChild(document.createElement('canvas'))
  const painter = new Painter(canvas, { ...HIGH, pixels: PX * PX })
  const { r, cam, scene, mats } = painter
  const U = mats.hero.uniforms

  // 데모의 결은 놀 때의 크기에 맞춘 것이다. 크게 보면 살은 우툴두툴하고, 몸통을 감아 짠 옷의 결은 어깨에서 늘어진다: 살은 고르게, 옷은 세 쪽에서 비춰 짠다
  const swap = (from, into) => {
    if (!mats.hero.fragmentShader.includes(from)) throw new Error(`draw.ts 에서 결을 찾지 못했다: ${from}`)
    mats.hero.fragmentShader = mats.hero.fragmentShader.replace(from, into)
  }
  swap('vLocal.zy * .7).g * .004', 'vLocal.zy * .7).g * .0008')
  swap(
    'else { vec4 a = texture(tGrain, q * 1.1); h = texture(tGrain, vLocal.xy * 1.6 + vLocal.zy * 1.1).a * .010 + a.g * .012; color *= .82 + .34 * a.g; }',
    'else { vec3 k = pow(abs(normalize(vNormal)), vec3(4.)); k /= k.x + k.y + k.z; vec4 a = texture(tGrain, vLocal.zy * 1.4) * k.x + texture(tGrain, vLocal.xz * 1.4) * k.y + texture(tGrain, vLocal.xy * 1.4) * k.z; h = a.g * .008; color *= .5 + .26 * a.g; }',
  )
  // 데모의 그림자는 숲 하나를 담아 한 뼘 안의 그늘을 버린다. 여기서는 앞머리가 이마에, 코가 뺨에 그늘을 드리워야 머리가 얹은 것으로 보이지 않는다
  swap('p + n * .04', 'p + n * .005')

  const [body, book] = [bareNeck(bakePart('body', 0.5)), bakePart('book', 0.6)]
  // 금빛이 스스로 내는 빛은 끈다: 빛마다 겹쳐 더해져 플라스틱으로 보인다
  for (const { dat } of [body, book]) for (let i = 2; i < dat.length; i += 4) dat[i] = 0

  /** 책을 진 채 서서 비스듬히 본다. 짐에 숙인 윗몸을 조금 펴고 고개를 든다 */
  const stand = (n) => {
    const hero = new Hero(painter, { height: () => 0 }, [body, closeup(n).bake(), book], { ...PACKS.book, grip: [0.4, 0.98, 0.1] })
    hero.shade.visible = false
    hero.mover.face(-0.5)
    for (let i = 0; i < 90; i++) hero.update({ x: 0, z: 0 }, 1 / 60)
    const { bones } = hero.mover
    const hip = add(spin(bones[B.hip].m, JOINT.chest), bones[B.hip].t)
    const back = euler([-0.12, 0, 0])
    bones.forEach((b, i) => {
      if (i !== B.hip && !(i >= B.legL && i <= B.footR)) bones[i] = { m: times(back, b.m), t: add(hip, spin(back, add(b.t, hip, -1))) }
    })
    const neck = add(spin(bones[B.head].m, add(JOINT.head, [0, 0.02, 0])), bones[B.head].t)
    const m = times(euler([-0.04, 0, 0]), bones[B.head].m)
    bones[B.head] = { m, t: add(neck, spin(m, JOINT.head), -1) }
    hero.draw()
    return hero
  }

  /** 그림자의 칸과 카메라를 이 사람에게만 맞춘다. 데모의 고른 빛은 모두 끈다 */
  const aim = ({ half, x, y }) => {
    for (const k of ['uSky', 'uGround', 'uFront', 'uRim']) U[k].value.set(0)
    U.uLift.value = U.uEdge.value = 0
    U.uShadowSoft.value = 0.0014
    painter.resize(PX, PX, 1, { x: half, z: half })
    if (canvas.width !== PX) throw new Error(`draw.ts 의 화소 상한에 걸려 ${canvas.width}로 줄었다`)
    painter.reach = 0.95
    Object.assign(painter.sun, { left: -0.95, right: 0.95, top: 0.95, bottom: -0.95, near: 80 - 1.6, far: 80 + 1.6 }).updateProjectionMatrix()
    Object.assign(cam, { left: x - half, right: x + half, top: y + half, bottom: y - half }).updateProjectionMatrix()
    cam.position.set(AT[0], AT[1] + Math.sin(PITCH) * 60, AT[2] + Math.cos(PITCH) * 60)
    cam.lookAt(...AT)
    cam.updateMatrixWorld()
    cam.getWorldDirection(U.uView.value).negate()
  }

  /** 빛을 하나씩 켜서 그린 것과, 어디까지 이 사람인지를 희게 그린 것을 저마다 더한다 */
  const gather = () => {
    const [Pass, Target] = [painter.down.constructor, painter.hdr.constructor]
    const sheet = () => new Target(PX, PX, { type: 1015, minFilter: 1003, magFilter: 1003, depthBuffer: false })
    const [light, shape] = [sheet(), sheet()]
    const over = new Pass('uniform sampler2D t; uniform float k; void main(){ o = vec4(texture(t, v).rgb * k, 1.); }', { t: { value: null }, k: { value: 1 } }, true)
    const wipe = (target) => {
      r.setRenderTarget(target)
      r.setClearColor(0, 1)
      r.clear()
    }
    const snap = (target, share) => {
      wipe(painter.hdr)
      r.render(scene, cam)
      over.mat.uniforms.t.value = painter.hdr.texture
      over.mat.uniforms.k.value = share
      over.run(r, target)
    }
    let beat = 0
    const shine = (dir, color, power, share) => {
      beat++
      cam.setViewOffset(PX, PX, ((beat * 0.7549) % 1) - 0.5, ((beat * 0.5698) % 1) - 0.5, PX, PX)
      U.uMoonDir.value.set(...dir).normalize()
      U.uMoon.value.set(color).multiplyScalar(power)
      painter.shadows(AT[0], AT[2])
      snap(light, share)
    }
    wipe(light)
    wipe(shape)
    for (const [dir, color, power, wide, many] of LAMPS) {
      const long = Math.hypot(...dir)
      const [x, y, z] = dir.map((v) => v / long)
      const level = Math.hypot(x, z)
      const [side, up] = [[z / level, 0, -x / level], [(-x * y) / level, level, (-z * y) / level]]
      for (let i = 0; i < many; i++) {
        const [a, d] = [i * 2.39996, wide * Math.sqrt((i + 0.5) / many)]
        shine([x, y, z].map((v, q) => v + d * (Math.cos(a) * side[q] + Math.sin(a) * up[q])), color, power, 1 / many)
      }
    }
    const [sky, ground, power, many] = DOME
    const tint = U.uMoon.value.clone()
    const top = tint.clone().set(sky)
    for (let i = 0; i < many; i++) {
      const y = 1 - ((i + 0.5) / many) * 1.7
      const [a, flat] = [i * 2.39996, Math.sqrt(1 - y * y)]
      shine([Math.cos(a) * flat, y, Math.sin(a) * flat], tint.set(ground).lerp(top, y * 0.5 + 0.5).getHex(), power, 1 / many)
      for (const c of painter.casts) c.mesh.material = painter.depths[c.kind]
      snap(shape, 1 / many)
      for (const c of painter.casts) c.mesh.material = mats[c.kind]
    }
    cam.clearViewOffset()
    return { light, shape, Pass }
  }

  /** 지금 선 사람을 한 장 찍는다 */
  const shoot = (frame) => {
    aim(frame)
    const { light, shape, Pass } = gather()
    const gl = r.getContext()
    const read = () => {
      const dots = new Uint8Array(PX * PX * 4)
      gl.readPixels(0, 0, PX, PX, gl.RGBA, gl.UNSIGNED_BYTE, dots)
      return dots
    }
    // 데모의 마무리(빛 번짐과 색)를 그대로 거친다
    const { hdr } = painter
    painter.hdr = light
    painter.finish()
    painter.hdr = hdr
    const look = read()
    new Pass('uniform sampler2D t; void main(){ o = vec4(texture(t, v).rgb, 1.); }', { t: { value: shape.texture } }).run(r, null)
    const cut = read()

    // 그래픽 카드는 아래 줄부터 준다
    const image = new ImageData(PX, PX)
    for (let y = 0; y < PX; y++)
      for (let x = 0; x < PX; x++) {
        const [i, j] = [(y * PX + x) * 4, ((PX - 1 - y) * PX + x) * 4]
        image.data.set([look[j], look[j + 1], look[j + 2], cut[j]], i)
      }
    const sheet = () => Object.assign(document.createElement('canvas'), { width: PX, height: PX })
    const [person, ink, out, final] = [sheet(), sheet(), sheet(), Object.assign(document.createElement('canvas'), { width: frame.out, height: frame.out })]
    person.getContext('2d').putImageData(image, 0, 0)
    // 놀 때처럼 몸 둘레에 짙은 테를 두른다
    const [pen, page] = [ink.getContext('2d'), out.getContext('2d')]
    pen.drawImage(person, 0, 0)
    pen.globalCompositeOperation = 'source-in'
    pen.fillStyle = EDGE
    pen.fillRect(0, 0, PX, PX)
    for (let i = 0; i < 24; i++) page.drawImage(ink, frame.wide * Math.cos((i / 24) * 6.2832), frame.wide * Math.sin((i / 24) * 6.2832))
    page.drawImage(person, 0, 0)
    const last = final.getContext('2d')
    last.imageSmoothingQuality = 'high'
    last.drawImage(out, 0, 0, frame.out, frame.out)

    for (const target of [light, shape]) target.dispose()
    return final.toDataURL('image/webp', 0.86)
  }

  window.portrait = (n) => {
    const hero = stand(n)
    const big = shoot(BIG)
    // 작은 칸에서는 등짐이 머리보다 먼저 보인다: 벗긴다
    hero.parts[2].mesh.visible = false
    const small = shoot(SMALL)
    for (const part of hero.parts) part.mesh.removeFromParent()
    painter.casts.length = 0
    return [big, small]
  }
}

const port = await freePort()
const server = await createServer({ configFile: false, server: { port, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } })
await server.listen()
// 그래픽 카드로 그린다: 소프트웨어로 그리면 몇십 배 걸린다
const browser = await chromium.launch({ executablePath: findBrowser(), args: ['--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] })
mkdirSync(to, { recursive: true })
const began = Date.now()
let broken = false

/** 한 페이지가 남은 얼굴을 하나씩 가져다 찍는다 */
const hand = async () => {
  const page = await browser.newPage()
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }))
  await page.goto(`http://localhost:${port}/blank`)
  await page.evaluate(setup)
  for (let n = queue.shift(); n; n = queue.shift()) {
    const [big, small] = (await page.evaluate((n) => window.portrait(n), n)).map((url) => Buffer.from(url.split(',')[1], 'base64'))
    writeFileSync(`${to}/${n}.webp`, big)
    writeFileSync(`${to}/${n}-small.webp`, small)
    console.log(`${n}번 ${Math.round(big.length / 1024)}KB · ${Math.round(small.length / 1024)}KB, ${((Date.now() - began) / 1000).toFixed(0)}초`)
  }
}
try {
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, hand))
} catch (e) {
  console.error(e)
  broken = true
}
// 크롬이 늦게 사라져도 붙들리지 않는다
await Promise.race([browser.close(), new Promise((done) => setTimeout(done, 3000))])
await server.close()
process.exit(broken ? 1 : 0)
