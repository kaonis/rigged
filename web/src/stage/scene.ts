/** Draws the table with three.js. */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { FRAMES, HIT, STRIDE, times, type Point } from '../engine/rust.ts'
import type { Size } from '../letters.ts'
import type { Material } from '../material.ts'
import { SIDES } from '../paint.ts'
import { BALL_R } from './ball.ts'
import type { Ball } from './balls.ts'
import { Effects } from './effects.ts'
import { ARRIVED, type Picture, type Take } from './game.ts'
import { blockMaterials, lampSpot, lightPools, LOOKS, shine } from './looks.ts'
import { dip } from './pace.ts'
import { programs, roomLight } from './ready.ts'
import { Tabletop } from './tabletop.ts'

const MOST = 900
/** The camera looks down at this angle: steep enough that the top of a block shows far more than its sides. */
const TILT = (78 * Math.PI) / 180
/** At most this much lower while the blocks fly. */
const DIP = (36 * Math.PI) / 180
const UP = new THREE.Vector3(0, 1, 0)
/** Where the lamp is, until somebody moves it. */
const LAMP = new THREE.Vector3(-34, 60, -26)
/** Pixels kept free above the name. On a tall screen the name is as wide as the picture, so it has to stay below the buttons. */
const top = (aspect: number) => (aspect < 0.8 ? 72 : 28)

export class Scene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(26, 1, 10, 400)
  private materials = blockMaterials()
  readonly blocks: THREE.InstancedMesh
  private pools: THREE.InstancedMesh
  private table: THREE.MeshPhysicalMaterial
  private sun = new THREE.DirectionalLight()
  private sky = new THREE.DirectionalLight()
  /** Set if the page around the table decides its colour. */
  readonly top: Tabletop | null = null
  readonly effects = new Effects()
  /** How far the camera comes down when the ball lands, from 0 to 1. */
  drama = 0
  /** The picture has to be drawn again. */
  onwarm = () => {}
  private gone = false
  /** Drawn for the first time. */
  readonly ready: Promise<void> = Promise.resolve()
  private awake = false
  private shining: { start: number; from: number; to: number } | null = null
  private ring: THREE.Mesh
  /** Full height divided by the height that is free for the name. */
  private squeeze = 1
  private element: HTMLElement
  private desk: HTMLElement

  /** `desk` holds the controls at the bottom. The name is kept above it. */
  constructor(element: HTMLElement, desk: HTMLElement, inPage = false) {
    this.element = element
    this.desk = desk
    const small = matchMedia('(pointer: coarse)').matches
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }))
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.toneMapping = THREE.NoToneMapping
    element.append(r.domElement)

    if (!inPage) this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture
    const { sun, sky } = this
    sun.position.copy(LAMP)
    sun.castShadow = true
    sun.shadow.mapSize.setScalar(small ? 2048 : 4096)
    Object.assign(sun.shadow.camera, { left: -66, right: 66, top: 58, bottom: -58, near: 10, far: 150 })
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.03
    sun.shadow.radius = 3
    sky.position.set(30, 40, 40)
    this.scene.add(sun, sky)

    const table = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), (this.table = new THREE.MeshPhysicalMaterial({ roughness: 0.92, specularIntensity: 0.3 })))
    table.rotation.x = -Math.PI / 2
    if (inPage) this.top = new Tabletop(this.table)
    table.receiveShadow = true
    this.blocks = new THREE.InstancedMesh(paintedBlock(), this.materials.wood, MOST)
    this.blocks.castShadow = this.blocks.receiveShadow = true
    this.blocks.frustumCulled = false
    this.blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.pools = lightPools(this.blocks.instanceMatrix, MOST)

    this.ring = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 0.72, BALL_R * 0.86, 64), new THREE.MeshBasicMaterial({ color: '#ffe9bd', toneMapped: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.scene.add(table, this.pools, this.blocks, this.effects.group, this.ring)
    this.resize()
    this.wear('wood', false)
    // Draw everything once now, so that the first throw doesn't have to wait for the graphics card.
    this.blocks.count = 1
    this.point(this.stand({ w: 48, z: 24 }))
    const sample = new THREE.InstancedMesh(this.blocks.geometry, this.materials.glass, 1).add(this.pools.clone())
    sample.receiveShadow = true
    if (inPage) {
      this.ready = this.prepare(sample)
      return
    }
    r.render(this.scene, this.camera)
    // The other material gets ready in the background, or the first switch would stop the picture for a moment.
    void r.compileAsync(sample, this.camera, this.scene).catch(() => {})
    this.awake = true
    this.warm()
  }

  /** Inside another page nothing is drawn before all programs are ready, because that page would stand still too. */
  private async prepare(sample: THREE.Object3D) {
    this.scene.environment = await roomLight(this.renderer)
    await programs(this.renderer, this.scene, this.camera, this.blocks.geometry, sample)
    if (this.gone) return
    this.awake = true
    this.rehearse()
  }

  /** Changes what the blocks are made of, and the light with it. Works at any time, also during a throw. */
  wear(material: Material, dark: boolean) {
    const { table, sun, sky, room, pools } = LOOKS[material][dark ? 'night' : 'day']
    this.scene.background = new THREE.Color(table)
    this.table.color.set(table)
    this.sun.color.set(sun[0])
    this.bright = sun[1]
    this.lamp(this.sun.position.x, this.sun.position.z)
    this.sky.color.set(sky[0])
    this.sky.intensity = sky[1]
    this.scene.environmentIntensity = room
    this.blocks.material = this.materials[material]
    this.pools.visible = pools
  }

  private bright = 1
  /** Moves the lamp over the table. The strength makes up for the angle, so the table keeps its colour. */
  lamp(x: number, z: number) {
    this.sun.position.set(x, LAMP.y, z)
    this.sun.intensity = this.bright * (this.sun.position.length() / LAMP.length())
  }

  private pointer = { x: 0, y: 0, on: 0 }
  /** Where the pointer is in the picture, and how much the lamp hangs over it, from 0 to 1. */
  under(x: number, y: number, on: number) {
    this.pointer = { x, y, on }
  }
  /** Finds the spot on the table under the pointer. The camera moves, so this is done for every picture. */
  private aimLamp() {
    const { x, y, on } = this.pointer
    const { clientWidth: w, clientHeight: h } = this.element
    if (!w || !h) return
    const eye = this.camera.position
    const ray = new THREE.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(this.camera).sub(eye).normalize()
    const long = eye.y / Math.max(0.15, -ray.y)
    lampSpot.value.set(eye.x + ray.x * long, eye.z + ray.z * long, on)
  }

  /** Pixels on the graphics card for one pixel of the page. */
  get sharp() {
    return this.renderer.getPixelRatio()
  }

  get aspect() {
    return this.camera.aspect
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.element
    if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(w, h)
    const bottom = Math.min(this.desk.offsetHeight, h / 2)
    const above = top(w / h)
    this.squeeze = h / (h - bottom - above)
    this.camera.aspect = w / h
    this.camera.setViewOffset(w, h, 0, (bottom - above) / 2, w, h)
  }

  /** Where the camera stands so that a table of this size fits. */
  private stand(size: Size, down = 0): THREE.Vector3 {
    const tilt = TILT - down * DIP
    const half = Math.tan((this.camera.fov * Math.PI) / 360)
    const wide = (size.w + 4) / 2 / (half * this.camera.aspect) + 11 * Math.cos(tilt)
    const deep = ((size.z * Math.sin(tilt) + 7) / 2 / half) * this.squeeze
    // Closer when it is low: from there it would see a lot more of the table.
    const away = Math.max(wide, deep) * (1 - 0.24 * down)
    return new THREE.Vector3(0, Math.sin(tilt) * away, Math.cos(tilt) * away).applyAxisAngle(UP, 0.5 * down)
  }

  private point(at: THREE.Vector3, shake = 0) {
    this.camera.position.copy(at)
    this.camera.lookAt(0, 0, 0)
    this.camera.position.y += shake
    this.camera.updateMatrixWorld()
  }

  view(size: Size): number[] {
    const now = this.camera.position.clone()
    this.point(this.stand(size))
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    this.point(now)
    return m.elements.slice()
  }

  /** The place on the table under a point of the screen. */
  tableAt(clientX: number, clientY: number): Point | null {
    const box = this.element.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), this.camera)
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    return p && { x: p.x, z: p.z }
  }

  /** A light runs through the finished name once. */
  runLight({ w }: Size) {
    this.shining = { start: performance.now() / 1000, from: -w / 2 - 8, to: w / 2 + 8 }
  }

  /** The part of the table that can be seen, which is more than the name needs. */
  seen(size: Size): Size {
    const away = this.stand(size).length()
    const z = (2 * Math.tan((this.camera.fov * Math.PI) / 360) * away) / this.squeeze
    return { w: Math.max(size.w, z * this.squeeze * this.camera.aspect), z }
  }

  /** Returns whether something other than the throw still moves. */
  draw({ blocks, ball, hit, frame, from, to, glide, shake }: Picture, target: Point | null): boolean {
    if (!this.awake) return true
    const now = performance.now() / 1000
    const pixel = this.renderer.getPixelRatio() * Math.min(1.4, this.element.clientHeight / 760)
    if (blocks.is === 'lying') {
      blocks.list.forEach((b, i) => this.put(i, b.x, 0.5, b.z, ...b.q))
      this.show(blocks.list.length)
    } else {
      const { take } = blocks
      take.result.info.forEach((_, i) => this.pose(take, i, blocks.frame))
      this.show(take.result.info.length)
    }
    this.effects.drawThrow(hit, ball, (frame - HIT) / 60, pixel)
    const party = this.effects.drawSky(now, pixel)
    const part = this.shining ? (now - this.shining.start) / 0.95 : 2
    if (this.shining && part < 1) shine.value = this.shining.from + (this.shining.to - this.shining.from) * part
    else (this.shining = null), (shine.value = -1e3)
    this.ring.visible = !!target
    if (target) this.ring.position.set(target.x, 0.03, target.z)
    const down = hit ? dip(frame, this.drama) : 0
    this.point(this.stand(from, down).lerp(this.stand(to, down), glide), shake)
    this.aimLamp()
    this.renderer.render(this.scene, this.camera)
    return party || !!this.shining
  }

  private show(count: number) {
    this.blocks.count = this.pools.count = Math.min(count, MOST)
    this.blocks.instanceMatrix.needsUpdate = true
  }

  /** Between two recorded frames, a block is drawn on the straight way from one to the other. */
  private pose({ result: { info, frames: p }, starts }: Take, i: number, frame: number) {
    if (i >= MOST) return
    // Blocks that come from outside wait out of view. They could be seen before the camera arrives and while it is
    // low, so they aren't drawn until they set off.
    const outside = info[i].kind === 'in' || info[i].kind === 'crash'
    if (outside && frame < Math.max(ARRIVED, starts[i])) return this.put(i, 0, -50, 0, 0, 0, 0, 1)
    const f = Math.min(FRAMES - 2, Math.floor(frame))
    const t = frame - f
    const a = (i * FRAMES + f) * STRIDE
    const b = a + STRIDE
    const same = p[a + 3] * p[b + 3] + p[a + 4] * p[b + 4] + p[a + 5] * p[b + 5] + p[a + 6] * p[b + 6] < 0 ? -1 : 1
    const mix = (k: number, sign = 1) => p[a + k] + (sign * p[b + k] - p[a + k]) * t
    const q = times([mix(3, same), mix(4, same), mix(5, same), mix(6, same)], info[i].turn)
    const l = 1 / Math.hypot(...q)
    // The low camera still sees a few of them set off. Those grow within a few frames instead of popping up.
    const grown = outside ? Math.min(1, 0.1 + (frame - starts[i]) / 9) : 1
    this.put(i, mix(0), mix(1), mix(2), q[0] * l, q[1] * l, q[2] * l, q[3] * l, grown)
  }

  private put(i: number, x: number, y: number, z: number, a: number, b: number, c: number, w: number, big = 1) {
    if (i >= MOST) return
    const m = this.blocks.instanceMatrix.array
    const o = i * 16
    m[o] = 1 - 2 * (b * b + c * c)
    m[o + 1] = 2 * (a * b + c * w)
    m[o + 2] = 2 * (a * c - b * w)
    m[o + 4] = 2 * (a * b - c * w)
    m[o + 5] = 1 - 2 * (a * a + c * c)
    m[o + 6] = 2 * (b * c + a * w)
    m[o + 8] = 2 * (a * c + b * w)
    m[o + 9] = 2 * (b * c - a * w)
    m[o + 10] = 1 - 2 * (a * a + b * b)
    if (big < 1) for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) m[o + k] *= big
    m[o + 12] = x
    m[o + 13] = y
    m[o + 14] = z
    m[o + 15] = 1
  }

  use(ball: Ball) {
    this.effects.use(ball)
    this.warm()
  }

  /**
   * Sparks and balls get ready in the background too, and are then drawn once, unseen: the next picture replaces
   * this one before it reaches the screen. Otherwise the first smash would stop for a moment on a slow phone.
   */
  private warm() {
    void this.renderer.compileAsync(this.effects.group, this.camera, this.scene).then(() => this.rehearse(), () => {})
  }
  private rehearse() {
    if (this.gone) return
    this.effects.group.traverse((o) => (o.visible = true))
    this.ring.visible = true
    this.aimLamp()
    this.renderer.render(this.scene, this.camera)
    this.onwarm()
  }

  dispose() {
    this.gone = true
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

/** One cube, every side in its own colour. three.js builds the sides one after the other, in the order of `SIDES`. */
function paintedBlock(): THREE.BufferGeometry {
  const block = new RoundedBoxGeometry(1, 1, 1, 3, 0.09)
  const count = block.getAttribute('position').count
  const paint = SIDES.map((s) => new THREE.Color(s.colour).toArray())
  const colours = Float32Array.from({ length: count * 3 }, (_, i) => paint[Math.floor((Math.floor(i / 3) / count) * 6)][i % 3])
  return block.setAttribute('color', new THREE.BufferAttribute(colours, 3))
}
