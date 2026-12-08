/**
 * 소리: 녹음 파일 없이 코드로 합성한다 (사용 허락 걱정이 없다).
 * 효과음은 같은 소리가 너무 잦으면 건너뛰고, 곡은 짧은 마디를 되풀이한다.
 */
export type Cue =
  | 'swing'
  | 'hit'
  | 'crit'
  | 'kill'
  | 'killBig'
  | 'thunder'
  | 'shock'
  | 'throw'
  | 'wave'
  | 'gem'
  | 'chest'
  | 'hurt'
  | 'levelUp'
  | 'relic'
  | 'unlock'
  | 'boss'
  | 'slam'
  | 'win'
  | 'lose'
  | 'ui'
  | 'buy'

const vary = (f: number, a = 0.06) => f * (1 + (Math.random() * 2 - 1) * a)

export class Audio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sfx: GainNode | null = null
  private musicBus: GainNode | null = null
  private noise: AudioBuffer | null = null
  private last = new Map<Cue, number>()
  private musicTimer = 0
  private musicStep = 0
  private musicMode: 'altar' | 'run' | 'boss' | null = null
  enabled = true

  /** 첫 누름에서 부른다 (브라우저는 사람이 누르기 전에는 소리를 막는다) */
  unlock() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new Ctx()
    } catch {
      return
    }
    const c = this.ctx
    this.master = c.createGain()
    this.master.gain.value = this.enabled ? 0.8 : 0
    this.master.connect(c.destination)
    this.sfx = c.createGain()
    this.sfx.gain.value = 0.55
    this.sfx.connect(this.master)
    this.musicBus = c.createGain()
    this.musicBus.gain.value = 0.22
    this.musicBus.connect(this.master)
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }

  setEnabled(on: boolean) {
    this.enabled = on
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05)
  }

  private tone(out: AudioNode, t: number, o: { type?: OscillatorType; from: number; to?: number; dur: number; gain: number; attack?: number }) {
    const c = this.ctx!
    const osc = c.createOscillator()
    osc.type = o.type ?? 'sine'
    osc.frequency.setValueAtTime(o.from, t)
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t + o.dur)
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.005))
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max((o.attack ?? 0.005) + 0.01, o.dur))
    osc.connect(env).connect(out)
    osc.start(t)
    osc.stop(t + o.dur + 0.05)
  }

  private hiss(out: AudioNode, t: number, o: { filter?: BiquadFilterType; from: number; to?: number; q?: number; dur: number; gain: number; attack?: number }) {
    const c = this.ctx!
    const src = c.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 0.8 + Math.random() * 0.4
    const f = c.createBiquadFilter()
    f.type = o.filter ?? 'bandpass'
    f.frequency.setValueAtTime(o.from, t)
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + o.dur)
    f.Q.value = o.q ?? 1
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.003))
    env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max((o.attack ?? 0.003) + 0.01, o.dur))
    src.connect(f).connect(env).connect(out)
    src.start(t, Math.random() * 0.5)
    src.stop(t + o.dur + 0.05)
  }

  play(cue: Cue) {
    if (!this.ctx || !this.sfx || !this.enabled) return
    const t = this.ctx.currentTime
    const gap: Partial<Record<Cue, number>> = { hit: 0.04, gem: 0.03, kill: 0.05, swing: 0.06, throw: 0.08 }
    if ((t - (this.last.get(cue) ?? -1)) < (gap[cue] ?? 0.02)) return
    this.last.set(cue, t)
    const o = this.sfx
    switch (cue) {
      case 'swing':
        this.hiss(o, t, { from: vary(700), to: 2600, q: 1.6, dur: 0.12, gain: 0.35, attack: 0.02 })
        break
      case 'hit':
        this.tone(o, t, { from: vary(160), to: 60, dur: 0.08, gain: 0.45 })
        this.hiss(o, t, { filter: 'lowpass', from: 2200, to: 500, dur: 0.05, gain: 0.35 })
        break
      case 'crit':
        this.tone(o, t, { from: vary(130), to: 40, dur: 0.16, gain: 0.7 })
        this.hiss(o, t, { filter: 'lowpass', from: 3600, to: 300, dur: 0.14, gain: 0.6 })
        this.hiss(o, t + 0.01, { filter: 'highpass', from: 3200, dur: 0.05, gain: 0.3 })
        break
      case 'kill':
        this.hiss(o, t, { filter: 'lowpass', from: 1800, to: 200, dur: 0.18, gain: 0.45 })
        this.tone(o, t, { type: 'triangle', from: vary(240), to: 80, dur: 0.15, gain: 0.25 })
        break
      case 'killBig':
        this.tone(o, t, { type: 'triangle', from: 330, to: 55, dur: 0.9, gain: 0.7 })
        this.hiss(o, t, { filter: 'lowpass', from: 900, to: 60, dur: 0.8, gain: 0.7 })
        break
      case 'thunder':
        this.hiss(o, t, { filter: 'highpass', from: 2600, to: 900, dur: 0.1, gain: 0.5 })
        this.hiss(o, t + 0.02, { filter: 'lowpass', from: 420, to: 80, dur: 0.38, gain: 0.45, attack: 0.02 })
        break
      case 'shock':
        this.tone(o, t, { from: 90, to: 40, dur: 0.3, gain: 0.6 })
        this.hiss(o, t, { filter: 'lowpass', from: 700, to: 120, dur: 0.28, gain: 0.5 })
        break
      case 'throw':
        this.hiss(o, t, { filter: 'highpass', from: 2400, to: 5200, dur: 0.22, gain: 0.3, attack: 0.02 })
        break
      case 'wave':
        this.hiss(o, t, { from: 400, to: 1400, q: 0.7, dur: 0.45, gain: 0.35, attack: 0.08 })
        break
      case 'gem':
        this.tone(o, t, { type: 'square', from: vary(1400, 0.03), to: 1900, dur: 0.05, gain: 0.08 })
        break
      case 'chest':
      case 'relic':
        ;[784, 988, 1319].forEach((f, i) => this.tone(o, t + i * 0.07, { from: f, dur: 0.4, gain: 0.35 }))
        break
      case 'levelUp':
        ;[523, 659, 784, 1047].forEach((f, i) => this.tone(o, t + i * 0.06, { type: 'triangle', from: f, dur: 0.35, gain: 0.35 }))
        break
      case 'unlock':
        ;[392, 523, 659, 784].forEach((f, i) => this.tone(o, t + i * 0.11, { type: 'square', from: f, dur: 0.3, gain: 0.14 }))
        ;[523, 659, 784, 1047].forEach((f) => this.tone(o, t + 0.5, { type: 'triangle', from: f, dur: 1.1, gain: 0.22, attack: 0.05 }))
        break
      case 'hurt':
        this.tone(o, t, { type: 'square', from: 220, to: 110, dur: 0.12, gain: 0.2 })
        this.hiss(o, t, { filter: 'lowpass', from: 1500, to: 300, dur: 0.1, gain: 0.45 })
        break
      case 'boss':
        this.tone(o, t, { type: 'sawtooth', from: 70, to: 45, dur: 1.4, gain: 0.35, attack: 0.2 })
        this.hiss(o, t, { filter: 'lowpass', from: 300, to: 80, dur: 1.4, gain: 0.5, attack: 0.3 })
        break
      case 'slam':
        this.tone(o, t, { from: 70, to: 30, dur: 0.4, gain: 0.9 })
        this.hiss(o, t, { filter: 'lowpass', from: 1200, to: 80, dur: 0.4, gain: 0.8 })
        break
      case 'win':
        ;[523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(o, t + i * 0.12, { type: 'triangle', from: f, dur: 0.6, gain: 0.3 }))
        break
      case 'lose':
        this.tone(o, t, { type: 'triangle', from: 330, to: 110, dur: 1.2, gain: 0.4 })
        this.tone(o, t + 0.05, { type: 'triangle', from: 262, to: 87, dur: 1.2, gain: 0.3 })
        break
      case 'ui':
        this.tone(o, t, { type: 'square', from: 1200, to: 900, dur: 0.04, gain: 0.12 })
        break
      case 'buy':
        ;[660, 990].forEach((f, i) => this.tone(o, t + i * 0.05, { type: 'triangle', from: f, dur: 0.15, gain: 0.3 }))
        break
    }
  }

  /** 곡 고르기: 제단은 느린 뜯는 소리, 원정은 북과 낮은 음, 수호자는 더 빠르게 */
  music(mode: 'altar' | 'run' | 'boss' | null) {
    this.musicMode = mode
  }

  /** 매 프레임 부른다: 다음 박을 미리 예약한다 */
  tick() {
    const c = this.ctx
    if (!c || !this.musicBus || !this.musicMode || !this.enabled) return
    const bpm = this.musicMode === 'altar' ? 76 : this.musicMode === 'boss' ? 132 : 108
    const stepDur = 60 / bpm / 2
    if (this.musicTimer < c.currentTime) this.musicTimer = c.currentTime + 0.05
    while (this.musicTimer < c.currentTime + 0.2) {
      this.beat(this.musicTimer, this.musicStep++, stepDur)
      this.musicTimer += stepDur
    }
  }

  private beat(t: number, step: number, dur: number) {
    const o = this.musicBus!
    // 단조 오음 음계 (A)
    const scale = [220, 261.6, 293.7, 329.6, 392, 440, 523.3]
    const bar = Math.floor(step / 16) % 4
    const roots = [220, 174.6, 196, 164.8]
    const root = roots[bar]!
    const s = step % 16
    if (this.musicMode === 'altar') {
      if (s % 4 === 0) this.tone(o, t, { type: 'triangle', from: root / 2, dur: dur * 3.5, gain: 0.35, attack: 0.05 })
      const melody = [0, -1, 2, -1, 4, -1, 3, -1, 2, -1, 1, -1, 2, -1, -1, -1]
      const n = melody[s]!
      if (n >= 0) this.tone(o, t, { type: 'sine', from: scale[n]! * 2, dur: dur * 1.8, gain: 0.25 })
      return
    }
    // 원정: 북 + 낮은 줄 + 가끔 뿔피리
    if (s % 4 === 0) {
      this.tone(o, t, { from: 110, to: 45, dur: 0.18, gain: 0.8 })
    }
    if (s % 8 === 4) this.hiss(o, t, { filter: 'bandpass', from: 1800, q: 0.8, dur: 0.08, gain: 0.35 })
    if (s % 2 === 1) this.hiss(o, t, { filter: 'highpass', from: 6000, dur: 0.03, gain: 0.12 })
    const bass = [0, 0, 7, 0, 0, 5, 0, 3]
    if (s % 2 === 0) this.tone(o, t, { type: 'sawtooth', from: root / 2 * Math.pow(2, bass[(s / 2) % 8]! / 12), dur: dur * 0.9, gain: 0.12 })
    if (this.musicMode === 'boss' && s % 4 === 2) this.tone(o, t, { from: 90, to: 50, dur: 0.12, gain: 0.5 })
    if (bar % 2 === 1 && s === 0) this.tone(o, t, { type: 'square', from: root, dur: dur * 6, gain: 0.06, attack: 0.15 })
  }
}
