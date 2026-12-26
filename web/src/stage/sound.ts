/** Wooden knocks and a thud, made from the impacts in the recordings. No sound files. */
export class Sound {
  private ac: AudioContext | null = null
  private out!: GainNode
  private wood: AudioBuffer[] = []
  on = true

  /** Browsers allow sound only after a tap or a key, so call this from one. */
  wake() {
    if (this.ac) return void this.ac.resume()
    const ac = (this.ac = new AudioContext())
    this.out = ac.createGain()
    this.out.gain.value = this.on ? 0.8 : 0
    this.out.connect(ac.createDynamicsCompressor()).connect(ac.destination)
    this.wood = Array.from({ length: 10 }, (_, i) => {
      const buffer = ac.createBuffer(1, ac.sampleRate / 10, ac.sampleRate)
      const [pitch, fade] = [600 + i * 75, 60 + i * 4]
      buffer.getChannelData(0).forEach((_, k, data) => {
        const t = k / ac.sampleRate
        const tone = Math.sin(2 * Math.PI * pitch * t) * Math.exp(-t * fade) + 0.5 * Math.sin(2 * Math.PI * pitch * 2.31 * t) * Math.exp(-t * fade * 1.7)
        const click = (Math.random() * 2 - 1) * 0.7 * Math.exp(-t * 900)
        data[k] = (tone + click) * Math.min(1, k / 10) * 0.4
      })
      return buffer
    })
  }

  set(on: boolean) {
    this.on = on
    if (this.ac) this.out.gain.value = on ? 0.8 : 0
  }

  private play(loud: number, side: number) {
    const ac = this.ac!
    const [source, gain, pan] = [ac.createBufferSource(), ac.createGain(), ac.createStereoPanner()]
    source.buffer = this.wood[Math.floor(Math.random() * 10)]
    source.playbackRate.value = 0.9 + Math.random() * 0.25
    gain.gain.value = loud
    pan.pan.value = side
    source.connect(gain).connect(pan).connect(this.out)
    source.start(ac.currentTime + Math.random() * 0.014)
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
