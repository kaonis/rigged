/** Knocks and a thud, made from the impacts in the recordings. No sound files. */
import type { Material } from '../material.ts'
import type { Ball } from './balls.ts'
import { KNOCKS, knock } from './knock.ts'
import { AULD_LANG_SYNE } from './tune.ts'

export class Sound {
  private ac: AudioContext | null = null
  private out!: GainNode
  private knocks: Partial<Record<Material, AudioBuffer[]>> = {}
  private noise: AudioBuffer | null = null
  private music: GainNode | null = null
  private material: Material = 'wood'
  on = true
  /** Browsers allow sound only in the page that was tapped. If this one sits inside it, it borrows this. */
  Context = AudioContext

  /** Browsers allow sound only after a tap or a key, so call this from one. */
  wake() {
    if (this.ac) return void this.ac.resume()
    const ac = (this.ac = new this.Context())
    this.out = ac.createGain()
    this.out.gain.value = this.on ? 0.8 : 0
    this.out.connect(ac.createDynamicsCompressor()).connect(ac.destination)
    this.fill()
  }

  /** The knocks belong to a material, and are made when it is first heard. */
  private fill() {
    const ac = this.ac!
    this.knocks[this.material] ??= Array.from({ length: KNOCKS }, (_, i) => {
      const wave = knock(this.material, i, ac.sampleRate)
      const buffer = ac.createBuffer(1, wave.length, ac.sampleRate)
      buffer.copyToChannel(wave, 0)
      return buffer
    })
  }

  wear(material: Material) {
    this.material = material
    if (this.ac) this.fill()
  }

  /** Three blocks tapped together, to hear what they are made of. */
  taste() {
    if (this.ac && this.on) for (let i = 0; i < 3; i++) this.play(0.35, i * 0.4 - 0.4, i * 0.09, i * 2 + 1)
  }

  set(on: boolean) {
    this.on = on
    if (this.ac) this.out.gain.value = on ? 0.8 : 0
  }

  private play(loud: number, side: number, wait = Math.random() * 0.014, which = Math.floor(Math.random() * KNOCKS)) {
    const ac = this.ac!
    const [source, gain, pan] = [ac.createBufferSource(), ac.createGain(), ac.createStereoPanner()]
    source.buffer = this.knocks[this.material]![which]
    if (this.material === 'wood') source.playbackRate.value = 0.9 + Math.random() * 0.25
    gain.gain.value = loud
    pan.pan.value = side
    source.connect(gain).connect(pan).connect(this.out)
    source.start(ac.currentTime + wait)
  }

  /** Glass climbs from low to high notes while a name comes together. `part` goes from 0 to 1. */
  knock(count: number, strength: number, part: number) {
    if (!this.ac || !this.on) return
    const loud = Math.min(0.5, 0.06 + Math.sqrt(strength) / 70)
    for (let i = 0; i < Math.min(4, Math.ceil(count / 3)); i++) {
      const note = Math.min(KNOCKS - 1, Math.floor(part * (KNOCKS - 3) + Math.random() * 3))
      this.play(loud * (0.6 + Math.random() * 0.5), Math.random() * 1.4 - 0.7, undefined, this.material === 'glass' ? note : undefined)
    }
  }

  /** A burst of filtered noise. */
  private hiss(type: BiquadFilterType, pitch: number, loud: number, seconds: number, wait = 0) {
    const ac = this.ac!
    if (!this.noise) {
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
      const wave = this.noise.getChannelData(0)
      for (let i = 0; i < wave.length; i++) wave[i] = Math.random() * 2 - 1
    }
    const [source, filter, gain, t] = [ac.createBufferSource(), ac.createBiquadFilter(), ac.createGain(), ac.currentTime + wait]
    source.buffer = this.noise
    filter.type = type
    filter.frequency.value = pitch
    gain.gain.setValueAtTime(loud, t)
    gain.gain.exponentialRampToValueAtTime(0.0005, t + seconds)
    source.connect(filter).connect(gain).connect(this.out)
    source.start(t, Math.random() * 0.4, seconds)
  }

  /** A firework, far away: a deep bang, then some crackling. */
  boom(size: number) {
    if (!this.ac || !this.on) return
    this.hiss('lowpass', 170, 0.85 * size, 0.55)
    for (let i = 0; i < 9; i++) this.hiss('highpass', 4200, 0.035 * size, 0.035, 0.3 + Math.random() * 0.8)
  }

  /** The first half of Auld Lang Syne on a music box. */
  tune() {
    this.hush()
    if (!this.ac || !this.on) return
    const ac = this.ac
    const all = (this.music = ac.createGain())
    all.connect(this.out)
    let at = ac.currentTime + 0.5
    for (const [note, beats] of AULD_LANG_SYNE) {
      for (const [times, loud, fade] of [[1, 0.2, 1.5], [2.756, 0.045, 0.5], [0.5, 0.06, 1.2]]) {
        const [tone, gain] = [ac.createOscillator(), ac.createGain()]
        tone.frequency.value = 698.46 * 2 ** (note / 12) * times
        gain.gain.setValueAtTime(0.0001, at)
        gain.gain.exponentialRampToValueAtTime(loud, at + 0.006)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + fade)
        tone.connect(gain).connect(all)
        tone.start(at)
        tone.stop(at + fade)
      }
      at += beats * 0.44
    }
  }
  /** Stops the music. */
  hush() {
    if (this.music && this.ac) this.music.gain.setTargetAtTime(0, this.ac.currentTime, 0.08)
    this.music = null
  }

  thud(ball: Ball) {
    if (!this.ac || !this.on) return
    const [ac, t] = [this.ac, this.ac.currentTime]
    const [low, gain] = [ac.createOscillator(), ac.createGain()]
    low.frequency.setValueAtTime(120, t)
    low.frequency.exponentialRampToValueAtTime(36, t + 0.22)
    gain.gain.setValueAtTime(0.95, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9)
    low.connect(gain).connect(this.out)
    low.start(t)
    low.stop(t + 1)
    if (ball === 'iron') for (let i = 0; i < 6; i++) this.play(0.7, 0)
    if (ball === 'pomegranate') this.hiss('lowpass', 1100, 0.9, 0.16), this.hiss('bandpass', 2600, 0.35, 0.09, 0.03)
    if (ball === 'crystal') {
      this.hiss('highpass', 5200, 0.3, 0.3)
      for (let i = 0; i < 14; i++) this.play(0.3, Math.random() * 1.6 - 0.8, Math.random() * 0.45, 3 + Math.floor(Math.random() * 7))
    }
  }
}
