import crack from '../../assets/sfx/killBig.mp3?url'
import low from '../../assets/sfx/slam.mp3?url'
import snap from '../../assets/sfx/thunder.mp3?url'
import blip from '../../assets/sfx/ui.mp3?url'
import type { Audio } from '../../audio/audio'

/**
 * 인트로의 소리. 대본(film.ts)과 곰(beast.ts · bout.ts)은 악보(Score)에 적기만 하고, 데모(night.ts)가 걸음마다 Sound 에 들려준다.
 * 파일은 새로 받지 않는다: 있는 소리의 높낮이와 크기를 바꾸고, 없는 것은 숲이 서는 동안 셈해서 만든다. 지금 게임의 소리(audio.ts)는 고치지 않기로 해서 안의 것을 바로 읽는다
 */

/** 한 번 나는 소리: 멀리서 처음 들리는 쿵, 곰의 발소리, 느낌표, 긴 으르렁, 짧은 으르렁, 앞발이 땅에 박히는 소리, 짚 더미가 쏟아지는 소리 */
export type Noise = 'thud' | 'step' | 'bang' | 'roar' | 'growl' | 'slam' | 'spill'
/** 이어지는 소리: 풀벌레와 바람 */
export type Bed = 'bugs' | 'wind'
interface Spot { x: number; z: number }

/** 이어지는 소리가 잦아드는 빠르기 (초): 뚝 그친다, 스러진다 */
export const SUDDEN = 0.03
export const SLOW = 0.4
/** 연습하는 쪽(studio.ts)은 꺼내 가지 않는다: 이만큼만 쌓는다 */
const MOST = 32

export class Score {
  /** 이번에 낼 소리와, 듣는 사람에게서 떨어진 거리 (미터). 꺼내 간 쪽이 비운다 */
  readonly calls: [Noise, number][] = []
  /** 이어지는 소리가 나는가 (0이나 1). 켜고 끄는 순간이 아니라 지금의 것을 적는다: 넘기거나 다시 해도 남거나 겹치지 않는다 */
  readonly beds: Record<Bed, number> = { bugs: 0, wind: 0 }
  fade = SUDDEN
  /** 곰이 숨을 들이마신 정도 (0~1). 0이면 숨소리가 없다 */
  breath = 0
  /** 장면을 건너뛰었다: 나던 소리를 끊는다 */
  cut = false
  /** 주인공이 선 자리 (미터) */
  ear: Spot = { x: 0, z: 0 }

  /** from 은 소리가 난 자리나, 떨어진 거리 (미터) */
  call(name: Noise, from: Spot | number = 0) {
    if (this.calls.length < MOST) this.calls.push([name, typeof from === 'number' ? from : Math.hypot(from.x - this.ear.x, from.z - this.ear.z)])
  }
  /** 건너뛴 장면의 소리는 버린다 */
  skip() {
    this.calls.length = 0
    this.cut = true
  }
}

// ===== 셈해서 만드는 소리 =====
/** 1초의 점. 풀벌레의 높은 소리까지 담기면 된다 */
export const RATE = 24000
/** 낮은 소리는 반만 셈하고 사이를 채운다(full): 느린 휴대폰에서 숲이 서는 것을 붙잡지 않게 */
const HALF = RATE / 2
function full(x: Float32Array) {
  const out = new Float32Array(x.length * 2)
  for (let i = 0; i < x.length; i++) {
    out[2 * i] = x[i]!
    // 끝은 처음으로 이어진다
    out[2 * i + 1] = (x[i]! + x[i + 1 < x.length ? i + 1 : 0]!) / 2
  }
  return out
}
const TAU = Math.PI * 2
const dB = (v: number) => 10 ** (v / 20)
/** 대본의 흙먼지와 섞이지 않는 난수: 늘 같은 소리가 나온다 */
function dice(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
/** 가운데 높이 f, 좁기 q 인 소리만 지나간다 */
function band(f: number, q: number, rate = HALF) {
  const w = (TAU * f) / rate
  const a = Math.sin(w) / 2 / q
  const c = 2 * Math.cos(w)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return (x: number) => {
    const y = (a * (x - x2) + c * y1 - (1 - a) * y2) / (1 + a)
    x2 = x1
    x1 = x
    y2 = y1
    y1 = y
    return y
  }
}
/** 소리의 크기(rms)를 맞춘다: 만드는 법을 고쳐도 크기는 그대로다 */
function level(x: Float32Array, rms: number) {
  let sum = 0
  for (const v of x) sum += v * v
  const k = rms / Math.sqrt(sum / x.length)
  return x.map((v) => v * k)
}

/** 풀벌레: 네 마리가 저마다의 높이로 찌르르 운다. 우는 때가 되풀이의 길이에 맞아떨어져 이음매가 없다 */
function bugs() {
  const LONG = 8
  const out = new Float32Array(LONG * RATE)
  const rand = dice(5)
  // 높이, 8초에 우는 횟수, 한 번에 떠는 횟수, 떠는 사이 (초), 크기
  for (const [f, calls, beats, gap, loud] of [[4150, 11, 4, 0.034, 1], [4620, 7, 5, 0.029, 0.55], [3780, 5, 3, 0.041, 0.7], [2950, 3, 22, 0.021, 0.3]] as const)
    for (let c = 0; c < calls; c++) {
      const from = ((c + 0.12 * rand() + 0.37 * loud) / calls) * LONG
      const own = loud * (0.75 + 0.25 * rand())
      const n = Math.round(gap * 0.72 * RATE)
      for (let b = 0; b < beats; b++) {
        const at = Math.round((from + b * gap) * RATE)
        for (let i = 0; i < n; i++) out[(at + i) % out.length]! += own * Math.sin((Math.PI * i) / n) ** 2 * Math.sin((TAU * f * i) / RATE)
      }
    }
  return level(out, dB(-32))
}
/** 바람: 잎을 스치는 낮은 숨. 끝의 1초를 처음에 겹쳐 이음매를 지운다 */
function wind() {
  const [LONG, SEAM] = [7 * HALF, HALF]
  const rand = dice(11)
  const [deep, high] = [band(260, 0.7), band(900, 0.6)]
  const raw = new Float32Array(LONG + SEAM)
  for (let i = 0; i < raw.length; i++) {
    const x = rand() * 2 - 1
    const t = (i / LONG) * TAU
    raw[i] = deep(x) * (0.75 + 0.25 * Math.sin(t)) + 0.45 * high(x) * (0.55 + 0.45 * Math.sin(2 * t + 1))
  }
  const out = raw.slice(0, LONG)
  for (let i = 0; i < SEAM; i++) {
    const k = (i / SEAM) * (Math.PI / 2)
    out[i] = raw[i]! * Math.sin(k) + raw[LONG + i]! * Math.cos(k)
  }
  return level(full(out), dB(-34))
}
/** 짚 더미가 쏟아진다: 잔 부스럭거림이 우르르 일었다가 드문드문해진다 */
function spill() {
  const out = new Float32Array(1.3 * RATE)
  const rand = dice(23)
  for (let g = 0; g < 150; g++) {
    const at = rand() ** 1.7 * 1.1
    const n = Math.round((0.012 + 0.03 * rand()) * RATE)
    const grain = band(900 + 3600 * rand(), 1.1, RATE)
    const loud = (1 - at / 1.3) * (0.4 + 0.6 * rand())
    const from = Math.round(at * RATE)
    for (let i = 0; i < n && from + i < out.length; i++) out[from + i]! += grain(rand() * 2 - 1) * loud * (1 - i / n) ** 2 * Math.min(1, i / 24)
  }
  return level(out, dB(-26))
}
type Mouth = { pass: (x: number) => number; k: number }[]
/**
 * 으르렁: 낮게 떠는 목청(한 번 걸러 약해져서 거칠다)에 거친 숨을 섞어, 입 안의 울림 넷에 지나게 한다. 입이 벌어지며 울림이 높아졌다가 다시 닫힌다.
 * long 은 길이(초), low · high 는 목청의 높이, open 은 입이 벌어지는 정도 (0~1)
 */
function throat(long: number, low: number, high: number, open: number, seed: number, rms: number) {
  const out = new Float32Array(long * HALF)
  const rand = dice(seed)
  const shut = [[240, 3, 1], [520, 4, 0.6], [980, 5, 0.25], [2100, 3, 0.06]] as const
  const wide = [[390, 3, 1], [760, 4, 0.9], [1350, 5, 0.5], [2700, 3, 0.16]] as const
  const [narrow, broad] = [shut, wide].map((m) => m.map(([f, q, k]) => ({ pass: band(f, q), k }))) as [Mouth, Mouth]
  let phase = 0, beat = 0, shake = 0, goal = 0
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length
    // 목청의 높이는 올랐다 내리고, 1초에 스무 번쯤 멋대로 흔들린다
    if (i % 600 === 0) goal = rand() * 2 - 1
    shake += (goal - shake) * 0.004
    phase += ((low + (high - low) * Math.sin(Math.PI * u ** 0.7)) * (1 + 0.09 * shake)) / HALF
    if (phase >= 1) {
      phase -= 1
      beat++
    }
    const pulse = (phase < 0.35 ? Math.sin((Math.PI * phase) / 0.35) : -0.35 * Math.sin((Math.PI * (phase - 0.35)) / 0.65)) * (beat % 2 ? 0.55 : 1)
    const x = pulse + (rand() * 2 - 1) * (0.12 + 0.4 * Math.max(0, pulse))
    const k = open * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.8
    let a = 0, b = 0
    for (let j = 0; j < 4; j++) {
      a += narrow[j]!.pass(x) * narrow[j]!.k
      b += broad[j]!.pass(x) * broad[j]!.k
    }
    const swell = Math.min(1, u * long * 12) * (0.55 + 0.45 * Math.sin(Math.PI * u ** 0.6)) * Math.min(1, ((1 - u) * long) / (0.4 * long)) ** 1.5
    out[i] = Math.tanh(6 * (a * (1 - k) + b * k)) * swell
  }
  return level(full(out), rms)
}
const roar = () => throat(1.5, 54, 82, 1, 31, dB(-20))
const growl = () => throat(0.65, 50, 62, 0.35, 47, dB(-23))
/** 숨소리의 바탕: 높낮이는 낼 때 거른다. 바탕의 크기가 같아도 만드는 법이 바뀌면 거르개를 지난 크기가 달라진다 */
function breath() {
  const rand = dice(61)
  return level(full(new Float32Array(2 * HALF).map(() => rand() * 2 - 1)), dB(-16))
}
/** 만드는 법. 한 번에 하나씩 만든다 */
export const MAKE = { bugs, wind, spill, roar, growl, breath }
type Made = keyof typeof MAKE

// ===== 내는 법 =====
interface Layer { of: Made | { url: string }; rate: number; gain: number }
/** 겹쳐 내는 것들. 낮은 쿵(slam)만으로는 휴대폰의 작은 스피커에서 사라져, 갈라지는 소리(killBig)를 얇게 얹는다 */
const LAYERS: Record<Noise, readonly Layer[]> = {
  // 나뭇가지가 부러지며 난다: 낮은 쿵만으로는 작은 스피커에서 바람에 묻혀, 까닭 없이 풀벌레만 그친 것으로 들린다. 갈라지는 것은 짧아서 뒤의 발소리보다 커지지 않는다
  thud: [{ of: { url: low }, rate: 0.7, gain: 0.25 }, { of: { url: snap }, rate: 2.5, gain: 1.85 }],
  step: [{ of: { url: low }, rate: 0.7, gain: 0.33 }, { of: { url: crack }, rate: 0.6, gain: 0.12 }],
  bang: [{ of: { url: blip }, rate: 1.5, gain: 0.55 }],
  roar: [{ of: 'roar', rate: 1, gain: 1 }],
  growl: [{ of: 'growl', rate: 1, gain: 1 }],
  // 토르의 벼락(feel.ts 의 thorCall)보다 조금 작다
  slam: [{ of: { url: low }, rate: 0.62, gain: 0.66 }, { of: { url: crack }, rate: 0.55, gain: 0.24 }],
  spill: [{ of: 'spill', rate: 1, gain: 1 }],
}
/** 발소리는 이 거리(미터)까지 제 크기고, 멀수록 작아진다. 싸움에서는 늘 이 안이라, 잰걸음이 내리치는 소리를 덮지 않는다 */
const CLOSE = 6
export const heard = (name: Noise, far: number) => (name === 'step' || name === 'thud' ? Math.min(1, CLOSE / Math.max(far, 0.1)) ** 1.1 : 1)
/** 숨을 들이마실수록 높고 커진다: 처음과 끝의 높이(Hz)와 크기 */
const INHALE = { pitch: [420, 1500], gain: [0.25, 1] } as const
/** 떨 수 있는 기기를 떨게 한다 (밀리초). 손대기 전에 부르면 브라우저가 오류를 적는다 */
const BUZZ: Partial<Record<Noise, number>> = { thud: 14, step: 14, slam: 40 }
const buzz = (ms: number) => navigator.userActivation?.hasBeenActive !== false && navigator.vibrate?.(ms)

interface Voice { src: AudioBufferSourceNode; gain: GainNode }

export class Sound {
  private readonly made = new Map<Made, Float32Array>()
  private readonly ready = new Map<Made, AudioBuffer>()
  private readonly beds = new Map<Bed, Voice>()
  private readonly live = new Set<Voice>()
  private lungs: (Voice & { pass: BiquadFilterNode }) | undefined

  constructor(private readonly audio: Audio) {}

  /** 숲이 서는 동안 하나씩 만들어 둔다: 대본이 시작된 뒤에는 셈하지 않는다. 만들지 못한 소리는 빠질 뿐, 이것을 기다리는 숲은 그대로 선다. rest 는 하나를 만들기 앞마다 쉬는 법 */
  async bake(rest?: () => Promise<unknown>) {
    for (const name of Object.keys(MAKE) as Made[]) {
      // rest 는 고르는 화면이 걷힌 뒤에는 쉬지 않으므로, 적어도 밀린 일은 하고 온다
      await rest?.()
      await new Promise((done) => setTimeout(done))
      try {
        this.made.set(name, MAKE[name]())
      } catch (e) {
        console.error(`소리를 만들지 못함: ${name}`, e)
      }
    }
  }

  /** 대본이나 규칙이 한 걸음 나아갈 때마다 악보를 읽는다 */
  hear(score: Score) {
    const calls = score.calls.splice(0)
    for (const [name] of calls) if (BUZZ[name]) buzz(BUZZ[name])
    const { ctx, sfx: out } = this.audio as unknown as { ctx: AudioContext | null; sfx: GainNode | null }
    if (score.cut && ctx) for (const v of this.live) this.stop(ctx, v, SUDDEN)
    score.cut = false
    // 아직 깨어나지 않은 장치에 넣으면 깨어날 때 한꺼번에 난다
    if (!ctx || !out || ctx.state !== 'running') return
    if (this.audio.enabled) for (const [name, far] of calls) for (const { of, rate, gain } of LAYERS[name]) this.play(ctx, out, of, rate, gain * heard(name, far))
    for (const name of ['bugs', 'wind'] as const) {
      const now = this.beds.get(name)
      if (score.beds[name] && !now) this.start(ctx, out, name)
      else if (!score.beds[name] && now) {
        this.stop(ctx, now, score.fade)
        this.beds.delete(name)
      }
    }
    this.inhale(ctx, out, score.breath)
  }

  /** 곰이 겨누는 동안 숨을 들이마신다. k 가 0이 되면 바로 끊긴다 */
  private inhale(ctx: AudioContext, out: GainNode, k: number) {
    if (!k) {
      if (this.lungs) this.stop(ctx, this.lungs, SUDDEN / 2)
      return void (this.lungs = undefined)
    }
    const buf = this.lungs ? null : this.buffer(ctx, 'breath')
    if (buf) {
      const pass = ctx.createBiquadFilter()
      pass.type = 'bandpass'
      pass.Q.value = 1.6
      pass.frequency.value = INHALE.pitch[0]
      pass.connect(out)
      this.lungs = { ...this.voice(ctx, pass, buf), pass }
      this.lungs.gain.gain.value = 0
      this.lungs.src.loop = true
      this.lungs.src.start()
    }
    if (!this.lungs) return
    const [[p0, p1], [g0, g1]] = [INHALE.pitch, INHALE.gain]
    this.lungs.pass.frequency.setTargetAtTime(p0 * (p1 / p0) ** k, ctx.currentTime, 0.03)
    this.lungs.gain.gain.setTargetAtTime(g0 + (g1 - g0) * k * k, ctx.currentTime, 0.03)
  }

  private play(ctx: AudioContext, out: GainNode, of: Layer['of'], rate: number, loud: number) {
    // 파일이 아직 오지 않았으면 이번에는 조용히 지나간다
    const buf = typeof of === 'string' ? this.buffer(ctx, of) : this.audio['buffers'].get(of.url)
    if (!buf) return
    const v = this.voice(ctx, out, buf)
    v.src.playbackRate.value = rate
    v.gain.gain.value = loud
    this.live.add(v)
    v.src.onended = () => this.live.delete(v)
    v.src.start()
  }
  private start(ctx: AudioContext, out: GainNode, name: Bed) {
    const buf = this.buffer(ctx, name)
    if (!buf) return
    const v = this.voice(ctx, out, buf)
    v.src.loop = true
    v.gain.gain.value = 0
    v.gain.gain.setTargetAtTime(1, ctx.currentTime, 0.25)
    v.src.start()
    this.beds.set(name, v)
  }
  private stop(ctx: AudioContext, { src, gain }: Voice, fade: number) {
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setTargetAtTime(0, ctx.currentTime, fade)
    src.stop(ctx.currentTime + fade * 6)
  }
  private voice(ctx: AudioContext, out: AudioNode, buf: AudioBuffer): Voice {
    const [src, gain] = [ctx.createBufferSource(), ctx.createGain()]
    src.buffer = buf
    src.connect(gain).connect(out)
    return { src, gain }
  }
  private buffer(ctx: AudioContext, name: Made) {
    const [have, made] = [this.ready.get(name), this.made.get(name)]
    if (have || !made) return have
    const buf = ctx.createBuffer(1, made.length, RATE)
    buf.getChannelData(0).set(made)
    this.ready.set(name, buf)
    return buf
  }
}
