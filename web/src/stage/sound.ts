/** Knocks and a thud, made from the impacts in the recordings. No sound files. */
import type { Material } from '../material.ts'
import { KNOCKS, knock } from './knock.ts'

export class Sound {
  private ac: AudioContext | null = null
  private out!: GainNode
  private knocks: Partial<Record<Material, AudioBuffer[]>> = {}
  private material: Material = 'wood'
  on = true

  /** Browsers allow sound only after a tap or a key, so call this from one. */
  wake() {
    if (this.ac) return void this.ac.resume()
    const ac = (this.ac = new AudioContext())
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
    if (this.ac && this.on) for (let i = 0; i < 3; i++) this.play(0.35, i * 0.4 - 0.4, i * 0.09)
  }

  set(on: boolean) {
    this.on = on
    if (this.ac) this.out.gain.value = on ? 0.8 : 0
  }

  private play(loud: number, side: number, wait = Math.random() * 0.014) {
    const ac = this.ac!
    const [source, gain, pan] = [ac.createBufferSource(), ac.createGain(), ac.createStereoPanner()]
    source.buffer = this.knocks[this.material]![Math.floor(Math.random() * KNOCKS)]
    source.playbackRate.value = 0.9 + Math.random() * 0.25
    gain.gain.value = loud
    pan.pan.value = side
    source.connect(gain).connect(pan).connect(this.out)
    source.start(ac.currentTime + wait)
  }

  knock(count: number, strength: number) {
    if (!this.ac || !this.on) return
    const loud = Math.min(0.5, 0.06 + Math.sqrt(strength) / 70)
    for (let i = 0; i < Math.min(4, Math.ceil(count / 3)); i++) this.play(loud * (0.6 + Math.random() * 0.5), Math.random() * 1.4 - 0.7)
  }

  thud() {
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
    for (let i = 0; i < 6; i++) this.play(0.7, 0)
  }
}
