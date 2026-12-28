/**
 * 소리: Ninja Adventure 묶음(CC0)의 효과음과 곡을 쓴다. 출처는 `src/assets/CREDITS.md`.
 * 효과음은 같은 소리가 너무 잦으면 건너뛰고 높이를 조금씩 흔들어 단조롭지 않게 한다.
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
  | 'fire'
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
  | 'godThunder'
  | 'godShock'
  | 'godWind'

export type MusicMode = 'title' | 'altar' | 'run' | 'boss'

const sfxUrls = import.meta.glob('../assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const musicUrls = import.meta.glob('../assets/music/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const byName = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.split('/').pop()!.replace('.mp3', ''), v]))
const SFX = byName(sfxUrls)
const MUSIC = byName(musicUrls)

/** 소리마다: 최소 간격(초), 크기, 높이 흔들기. file 은 이름과 다른 파일을 쓸 때 적는다 */
export const CUE: Record<Cue, { gap: number; gain: number; vary: number; file?: string }> = {
  swing: { gap: 0.07, gain: 0.35, vary: 0.12 },
  hit: { gap: 0.045, gain: 0.32, vary: 0.15 },
  crit: { gap: 0.06, gain: 0.5, vary: 0.08 },
  kill: { gap: 0.04, gain: 0.38, vary: 0.18 },
  killBig: { gap: 0.15, gain: 0.8, vary: 0.05 },
  thunder: { gap: 0.12, gain: 0.55, vary: 0.08 },
  shock: { gap: 0.2, gain: 0.55, vary: 0.05 },
  throw: { gap: 0.1, gain: 0.4, vary: 0.1 },
  fire: { gap: 0.1, gain: 0.4, vary: 0.1 },
  wave: { gap: 0.15, gain: 0.5, vary: 0.08 },
  gem: { gap: 0.05, gain: 0.22, vary: 0.2 },
  chest: { gap: 0.3, gain: 0.7, vary: 0 },
  hurt: { gap: 0.3, gain: 0.95, vary: 0.05 },
  levelUp: { gap: 0.4, gain: 0.7, vary: 0 },
  relic: { gap: 0.2, gain: 0.7, vary: 0 },
  unlock: { gap: 0.4, gain: 0.75, vary: 0 },
  boss: { gap: 0.6, gain: 0.8, vary: 0 },
  slam: { gap: 0.2, gain: 0.8, vary: 0.05 },
  win: { gap: 1, gain: 0.8, vary: 0 },
  lose: { gap: 1, gain: 0.8, vary: 0 },
  ui: { gap: 0.05, gain: 0.5, vary: 0 },
  buy: { gap: 0.05, gain: 0.6, vary: 0.05 },
  // 신이 된 책의 힘 (밤숲 데모). 있는 파일을 다시 쓰되 이름은 가른다: 같은 이름이면 바로 앞에 터진 유물의 소리와 간격이 겹쳐 버려진다
  godThunder: { gap: 0.12, gain: 0.55, vary: 0.08, file: 'thunder' },
  godShock: { gap: 0.2, gain: 0.55, vary: 0.05, file: 'shock' },
  godWind: { gap: 0.07, gain: 0.35, vary: 0.12, file: 'swing' },
}

export class Audio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sfx: GainNode | null = null
  private musicBus: GainNode | null = null
  private buffers = new Map<string, AudioBuffer>()
  private loading = new Map<string, Promise<AudioBuffer | null>>()
  private last = new Map<Cue, number>()
  private musicMode: MusicMode | null = null
  private musicSrc: { src: AudioBufferSourceNode; gain: GainNode } | null = null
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
    this.master.gain.value = this.enabled ? 0.9 : 0
    this.master.connect(c.destination)
    this.sfx = c.createGain()
    this.sfx.gain.value = 0.6
    this.sfx.connect(this.master)
    this.musicBus = c.createGain()
    this.musicBus.gain.value = 0.38
    this.musicBus.connect(this.master)
    // 자주 쓰는 소리를 미리 읽는다
    for (const k of Object.keys(SFX)) void this.load(SFX[k]!)
    const want = this.musicMode
    this.musicMode = null
    if (want) this.music(want)
  }

  setEnabled(on: boolean) {
    this.enabled = on
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05)
  }

  private load(url: string): Promise<AudioBuffer | null> {
    const have = this.loading.get(url)
    if (have) return have
    const p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => this.ctx!.decodeAudioData(b))
      .then((buf) => {
        this.buffers.set(url, buf)
        return buf
      })
      .catch(() => null)
    this.loading.set(url, p)
    return p
  }

  /** rate: 1보다 크면 높게 (연달아 줍기 등) */
  play(cue: Cue, rate = 1) {
    const c = this.ctx
    if (!c || !this.enabled || !this.sfx) return
    const def = CUE[cue]
    const now = c.currentTime
    if (now - (this.last.get(cue) ?? -9) < def.gap) return
    this.last.set(cue, now)
    const name = def.file ?? (cue === 'swing' && Math.random() < 0.5 ? 'swing2' : cue)
    const url = SFX[name]
    if (!url) return
    const buf = this.buffers.get(url)
    if (!buf) {
      void this.load(url)
      return
    }
    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * def.vary)
    const g = c.createGain()
    g.gain.value = def.gain
    src.connect(g).connect(this.sfx)
    src.start()
  }

  /** 곡 바꾸기: 앞 곡은 0.6초에 걸쳐 줄이고 새 곡을 되풀이한다 */
  music(mode: MusicMode | null) {
    if (mode === this.musicMode) return
    this.musicMode = mode
    const c = this.ctx
    if (!c || !this.musicBus) return
    if (this.musicSrc) {
      const old = this.musicSrc
      old.gain.gain.setTargetAtTime(0, c.currentTime, 0.2)
      setTimeout(() => old.src.stop(), 1200)
      this.musicSrc = null
    }
    if (!mode) return
    const url = MUSIC[mode]
    if (!url) return
    void this.load(url).then((buf) => {
      if (!buf || this.musicMode !== mode || !this.ctx || !this.musicBus) return
      const src = this.ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      // mp3 앞뒤의 빈 틈을 건너뛰어 이음매를 줄인다
      src.loopStart = 0.05
      src.loopEnd = Math.max(0.1, buf.duration - 0.05)
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      gain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.3)
      src.connect(gain).connect(this.musicBus)
      src.start(0, 0.05)
      this.musicSrc = { src, gain }
    })
  }

  /** 예전 합성기의 박자 함수 자리 (지금은 할 일이 없다) */
  tick() {}
}
