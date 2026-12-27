/** Glowing points that fly apart and fade. The graphics card moves them, so thousands cost almost nothing. */
import * as THREE from 'three'

export type Spark = { at: number[]; to: number[]; colour: string; start: number; life: number }

/** Every spark drags this many fainter points behind it. */
const TRAIL = 7

export class Sparks {
  readonly mesh: THREE.Points
  private shape = new THREE.BufferGeometry()
  private material: THREE.ShaderMaterial
  private next = 0
  private room: number
  private last = -1

  constructor(most: number) {
    this.room = most * TRAIL
    for (const [name, size] of [['position', 3], ['to', 3], ['tint', 3], ['when', 3]] as const) this.shape.setAttribute(name, new THREE.BufferAttribute(new Float32Array(this.room * size), size))
    this.material = new THREE.ShaderMaterial({
      uniforms: { now: { value: -1 }, big: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 to; attribute vec3 tint; attribute vec3 when;
        uniform float now, big;
        varying vec3 vTint;
        void main() {
          float t = (now - when.x - when.z * 0.022) / when.y;
          vec3 at = mix(position, to, 1.0 - exp(-4.5 * max(t, 0.0)));
          at.y -= 5.0 * t * t;
          float twinkle = 0.75 + 0.25 * sin(now * 40.0 + position.x * 9.0 + to.x * 31.0);
          vTint = tint * smoothstep(0.0, 0.09, t) * pow(max(0.0, 1.0 - t), 1.4) * twinkle * (1.0 - when.z / ${TRAIL}.0);
          vec4 seen = viewMatrix * vec4(at, 1.0);
          gl_Position = when.y <= 0.0 || t < 0.0 || t > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * seen;
          gl_PointSize = big * (1.0 - when.z * 0.09) / -seen.z;
        }`,
      fragmentShader: `
        varying vec3 vTint;
        void main() {
          float a = pow(max(0.0, 1.0 - 2.0 * length(gl_PointCoord - 0.5)), 2.2);
          gl_FragColor = vec4(vTint * a * 1.7 + pow(a, 6.0) * length(vTint) * 0.6, 1.0);
          #include <colorspace_fragment>
        }`,
    })
    this.mesh = new THREE.Points(this.shape, this.material)
    this.mesh.frustumCulled = false
  }

  add(list: Spark[]) {
    const { position, to, tint, when } = this.shape.attributes
    for (const s of list) {
      const c = new THREE.Color(s.colour)
      this.last = Math.max(this.last, s.start + s.life + 0.2)
      for (let k = 0; k < TRAIL; k++) {
        const i = this.next++ % this.room
        position.setXYZ(i, s.at[0], s.at[1], s.at[2])
        to.setXYZ(i, s.to[0], s.to[1], s.to[2])
        tint.setXYZ(i, c.r, c.g, c.b)
        when.setXYZ(i, s.start, s.life, k)
      }
    }
    for (const a of [position, to, tint, when]) a.needsUpdate = true
  }

  clear() {
    ;(this.shape.attributes.when.array as Float32Array).fill(0)
    this.shape.attributes.when.needsUpdate = true
    this.next = 0
    this.last = -1
  }

  /** `size` is the size of a point in pixels at a distance of 1. Returns whether anything can be seen. */
  show(now: number, size: number): boolean {
    this.material.uniforms.now.value = now
    this.material.uniforms.big.value = size
    return (this.mesh.visible = now >= 0 && now < this.last)
  }
}

/** One firework: sparks spread evenly over a ball. */
export function burst(at: number[], size: number, colours: string[], count: number, start: number, life: number, random = Math.random): Spark[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count
    const a = i * 2.39996 // the golden angle
    const r = Math.sqrt(1 - y * y)
    const far = size * (0.86 + random() * 0.2)
    return { at, to: [at[0] + Math.cos(a) * r * far, at[1] + y * far * 0.7, at[2] + Math.sin(a) * r * far], colour: colours[i % colours.length], start, life: life * (0.8 + random() * 0.4) }
  })
}
