/** Everything around the blocks: the burst when the ball lands, light, and fireworks. The blocks never react to any of it. */
import * as THREE from 'three'
import type { Point } from '../engine/rust.ts'
import type { Size } from '../letters.ts'
import { SIDES } from '../paint.ts'
import { BALLS, ballModel, type Ball, type BallModel } from './balls.ts'
import { burst, Sparks } from './sparks.ts'

/** Worked out when needed, because a company's page changes the colours after this file has loaded. */
const sky = () => [...SIDES.map((s) => s.colour), '#58a8ff']
/** How hard pieces fall, in blocks per second squared. */
const PULL = 42

type Flash = { start: number; colour: string; x: number; z: number; strong: number }
type Piece = { x: number; y: number; z: number; spin: number; roll: number }

export class Effects {
  readonly group = new THREE.Group()
  /** A firework goes off. Its size is about 1. */
  onboom = (_size: number) => {}
  private models = Object.fromEntries(BALLS.map((b) => [b, null])) as Record<Ball, BallModel | null>
  private ball: Ball = 'iron'
  private pieces: THREE.InstancedMesh | null = null
  private paths: Piece[] = []
  private hit: Point | null = null
  /** These follow the throw, so they also run backwards when time does. */
  private splash = new Sparks(320)
  private wave: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  /** These follow the clock. */
  private sky = new Sparks(5200)
  private light = new THREE.PointLight('#fff', 0, 90, 1.2)
  private flashes: Flash[] = []
  private spot = new THREE.Object3D()

  constructor() {
    // A thin front with a soft glow behind it.
    const ring = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color() } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 tint; varying vec2 vAt;
        void main() {
          float r = length(vAt);
          float glow = smoothstep(0.45, 0.97, r) * 0.28 + smoothstep(0.92, 0.975, r) * 0.5;
          gl_FragColor = vec4(tint * glow * (1.0 - smoothstep(0.975, 1.0, r)), 1.0);
          #include <colorspace_fragment>
        }`,
    })
    this.wave = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ring)
    this.wave.rotation.x = -Math.PI / 2
    this.group.add(this.splash.mesh, this.sky.mesh, this.light, this.wave)
    this.use('iron')
  }

  use(ball: Ball) {
    const old = this.models[this.ball]
    if (old) old.body.visible = false
    if (this.pieces) this.group.remove(this.pieces), this.pieces.dispose()
    this.ball = ball
    const model = (this.models[ball] ??= ballModel(ball))
    this.group.add(model.body)
    this.pieces = null
    if (model.pieces) {
      this.pieces = new THREE.InstancedMesh(model.piece, new THREE.MeshPhysicalMaterial({ roughness: 0.1, clearcoat: 1, flatShading: ball === 'crystal' }), model.pieces)
      const m = this.pieces.material as THREE.MeshPhysicalMaterial
      m.emissive.set('#ffffff')
      m.emissiveIntensity = 0.55
      // The glow takes the colour of the piece.
      m.onBeforeCompile = (s) => (s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;'))
      const colours = model.colours.map((c) => new THREE.Color(c))
      for (let i = 0; i < model.pieces; i++) this.pieces.setColorAt(i, colours[i % colours.length])
      this.pieces.frustumCulled = false
      this.pieces.castShadow = true
      this.group.add(this.pieces)
    }
    this.hit = null
  }

  /** `time` is in seconds since the ball touched the table, by the time of the throw. */
  drawThrow(hit: Point | null, ball: { x: number; y: number; z: number } | null, time: number, pixel: number): void {
    const model = this.models[this.ball]!
    for (const m of Object.values(this.models)) if (m) m.body.visible = false
    model.body.visible = !!ball && !(model.breaks && time >= 0)
    if (ball) {
      model.body.position.set(ball.x, ball.y, ball.z)
      if (model.breaks) model.body.rotation.y = time * 1.6
    }
    if (hit && hit !== this.hit) this.arm(hit, model)
    const t = hit ? time : -1
    this.splash.show(t, pixel * 560)
    this.wave.visible = t >= 0 && t < 0.4
    if (this.wave.visible && hit) {
      this.wave.position.set(hit.x, 0.02, hit.z)
      this.wave.scale.setScalar(3 + 24 * (1 - Math.exp(-6 * t)))
      this.wave.material.uniforms.tint.value.set(model.glow).multiplyScalar(0.7 * (1 - t / 0.4) ** 1.5)
    }
    this.light.intensity = t >= 0 && t < 0.7 ? (model.breaks ? 900 : 420) * Math.exp(-t * 7) : 0
    if (this.light.intensity) this.light.color.set(model.glow), this.light.position.set(hit!.x, 7, hit!.z)
    this.scatter(t)
  }

  private arm(hit: Point, model: BallModel) {
    this.hit = hit
    this.splash.clear()
    const at = [hit.x, 1, hit.z]
    this.splash.add(model.breaks ? burst(at, 13, [model.glow, '#fff3d0', model.colours[0]], 240, 0, 0.75) : burst(at, 9, ['#ffe2a8', '#ffb765', '#fff3d0'], 110, 0, 0.5))
    this.paths = Array.from({ length: model.pieces }, () => {
      const [a, speed] = [Math.random() * Math.PI * 2, 6 + Math.random() * 34]
      return { x: Math.cos(a) * speed, y: 10 + Math.random() * 26, z: Math.sin(a) * speed, spin: Math.random() * 9, roll: Math.random() * 9 }
    })
  }

  /** The pieces fly, bounce once, roll out and shrink away before the name is finished. */
  private scatter(t: number) {
    if (!this.pieces) return
    this.pieces.visible = t >= 0 && t < 3
    if (!this.pieces.visible) return
    const { spot, hit } = this
    this.paths.forEach((p, i) => {
      const down = (2 * p.y) / PULL
      const after = Math.max(0, t - down)
      const high = after ? p.y * 0.35 * after - (PULL * after * after) / 2 : p.y * t - (PULL * t * t) / 2
      const far = after ? down + (1 - Math.exp(-2.5 * after)) / 3.5 : t
      const turned = Math.min(t, down + 0.4)
      spot.position.set(hit!.x + p.x * far, 0.3 + Math.max(0, high), hit!.z + p.z * far)
      spot.rotation.set(turned * p.spin, turned * p.roll, i)
      spot.scale.setScalar(Math.max(0.001, Math.min(1, 1 - (t - 1.5 - (i % 10) * 0.08) / 0.5)))
      spot.updateMatrix()
      this.pieces!.setMatrixAt(i, spot.matrix)
    })
    this.pieces.instanceMatrix.needsUpdate = true
  }

  /** Fireworks between the table and the camera, `shells` of them over about `seconds`. */
  celebrate(now: number, { w, z }: Size, shells: number, seconds: number) {
    if (this.sky.mesh.visible === false) this.sky.clear()
    const size = Math.min(w, z * 1.7) * 0.27
    const all = sky()
    for (let i = 0; i < shells; i++) {
      const start = now + 0.15 + (i / shells) * seconds + Math.random() * 0.12
      // Left and right in turn, and never twice in the same place.
      const side = i % 3 === 2 ? 0 : i % 2 ? 1 : -1
      const [x, y] = [(side * (0.28 + Math.random() * 0.2) + (Math.random() - 0.5) * 0.1) * w, (Math.random() - 0.5) * z * 0.8]
      const colours = [all[i % all.length], all[(i * 3 + 2) % all.length], '#fff3d0']
      const big = size * (0.8 + Math.random() * 0.45)
      this.sky.add(burst([x, 7, y], big, colours, 330, start, 1.9))
      this.flashes.push({ start, colour: colours[0], x, z: y, strong: big / size })
    }
  }

  /** Ends the fireworks. */
  quiet() {
    this.flashes = []
    this.sky.clear()
  }

  /** Returns whether anything is still going on. */
  drawSky(now: number, pixel: number): boolean {
    const seen = this.sky.show(now, pixel * 740)
    this.flashes = this.flashes.filter((f) => {
      const t = now - f.start
      if (t < 0) return true
      if (f.strong && t < 0.3) this.onboom(f.strong)
      f.strong = 0
      const bright = 800 * Math.exp(-t * 6)
      if (bright > this.light.intensity) {
        this.light.intensity = bright
        this.light.color.set(f.colour)
        this.light.position.set(f.x, 9, f.z)
      }
      return t < 0.8
    })
    return seen || this.flashes.length > 0
  }
}
