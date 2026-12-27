/** Draws the table with three.js. */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { FRAMES, STRIDE, times, type Point } from '../engine/rust.ts'
import type { Size } from '../letters.ts'
import type { Material } from '../material.ts'
import { SIDES } from '../paint.ts'
import { BALL_R } from './ball.ts'
import { ARRIVED, type Picture, type Take } from './game.ts'
import { lightPools, looks } from './looks.ts'

const MOST = 900
/** The camera looks down at this angle: steep enough that the top of a block shows far more than its sides. */
const TILT = (78 * Math.PI) / 180
/** Pixels kept free above the name. On a tall screen the name is as wide as the picture, so it has to stay below the buttons. */
const top = (aspect: number) => (aspect < 0.8 ? 72 : 28)

export class Scene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(26, 1, 10, 400)
  private looks = looks()
  private blocks: THREE.InstancedMesh
  private pools: THREE.InstancedMesh
  private table: THREE.MeshPhysicalMaterial
  private sun = new THREE.DirectionalLight()
  private sky = new THREE.DirectionalLight()
  private ball = new THREE.Group()
  private ring: THREE.Mesh
  /** Full height divided by the height that is free for the name. */
  private squeeze = 1
  private element: HTMLElement
  private desk: HTMLElement

  /** `desk` holds the controls at the bottom. The name is kept above it. */
  constructor(element: HTMLElement, desk: HTMLElement) {
    this.element = element
    this.desk = desk
    const small = matchMedia('(pointer: coarse)').matches
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }))
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.toneMapping = THREE.NoToneMapping
    element.append(r.domElement)

    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture
    const { sun, sky } = this
    sun.position.set(-34, 60, -26)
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
    table.receiveShadow = true
    this.blocks = new THREE.InstancedMesh(paintedBlock(), this.looks.wood.block, MOST)
    this.blocks.castShadow = this.blocks.receiveShadow = true
    this.blocks.frustumCulled = false
    this.blocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.pools = lightPools(this.blocks.instanceMatrix, MOST)

    const iron = new THREE.MeshStandardMaterial({ color: '#23262b', metalness: 0.85, roughness: 0.38 })
    const round = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 64, 40), iron)
    round.castShadow = true
    const chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.16, 10, 24), iron, 110)
    for (let i = 0; i < chain.count; i++) {
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ((i % 2) * Math.PI) / 2, 0))
      chain.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(0, BALL_R + 0.4 + i * 0.75, 0), turn, new THREE.Vector3(1, 1.35, 1)))
    }
    chain.castShadow = true
    chain.frustumCulled = false
    this.ball.add(round, chain)

    this.ring = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 0.72, BALL_R * 0.86, 64), new THREE.MeshBasicMaterial({ color: '#ffe9bd', toneMapped: false }))
    this.ring.rotation.x = -Math.PI / 2
    this.scene.add(table, this.pools, this.blocks, this.ball, this.ring)
    this.resize()
    this.wear('wood')
    // Draw everything once now, so that the first throw doesn't have to wait for the graphics card.
    this.blocks.count = 1
    this.point(this.stand({ w: 48, z: 24 }))
    r.render(this.scene, this.camera)
    // The other material gets ready in the background, or the first switch would stop the picture for a moment.
    const sample = new THREE.InstancedMesh(this.blocks.geometry, this.looks.glass.block, 1).add(this.pools.clone())
    sample.receiveShadow = true
    void r.compileAsync(sample, this.camera, this.scene).catch(() => {})
  }

  /** Changes what the blocks are made of, and the light with it. Works at any time, also during a throw. */
  wear(material: Material) {
    const { table, sun, sky, room, block, pools } = this.looks[material]
    this.scene.background = new THREE.Color(table)
    this.table.color.set(table)
    this.sun.color.set(sun[0])
    this.sun.intensity = sun[1]
    this.sky.color.set(sky[0])
    this.sky.intensity = sky[1]
    this.scene.environmentIntensity = room
    this.blocks.material = block
    this.pools.visible = pools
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
  private stand(size: Size): THREE.Vector3 {
    const half = Math.tan((this.camera.fov * Math.PI) / 360)
    const wide = (size.w + 4) / 2 / (half * this.camera.aspect) + 11 * Math.cos(TILT)
    const deep = ((size.z * Math.sin(TILT) + 7) / 2 / half) * this.squeeze
    const away = Math.max(wide, deep)
    return new THREE.Vector3(0, Math.sin(TILT) * away, Math.cos(TILT) * away)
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

  draw({ blocks, ball, from, to, glide, shake }: Picture, target: Point | null) {
    if (blocks.is === 'lying') {
      blocks.list.forEach((b, i) => this.put(i, b.x, 0.5, b.z, ...b.q))
      this.show(blocks.list.length)
    } else {
      const { take, frame } = blocks
      take.result.info.forEach((_, i) => this.pose(take, i, frame))
      this.show(take.result.info.length)
    }
    this.ball.visible = !!ball
    if (ball) this.ball.position.set(ball.x, ball.y, ball.z)
    this.ring.visible = !!target
    if (target) this.ring.position.set(target.x, 0.03, target.z)
    this.point(this.stand(from).lerp(this.stand(to), glide), shake)
    this.renderer.render(this.scene, this.camera)
  }

  private show(count: number) {
    this.blocks.count = this.pools.count = Math.min(count, MOST)
    this.blocks.instanceMatrix.needsUpdate = true
  }

  /** Between two recorded frames, a block is drawn on the straight way from one to the other. */
  private pose({ result: { info, frames: p } }: Take, i: number, frame: number) {
    if (i >= MOST) return
    // Blocks that come from outside wait out of view. Before the camera arrives they could be seen, so they aren't drawn.
    const outside = info[i].kind === 'in' || info[i].kind === 'crash'
    if (outside && frame < ARRIVED) return this.put(i, 0, -50, 0, 0, 0, 0, 1)
    const f = Math.min(FRAMES - 2, Math.floor(frame))
    const t = frame - f
    const a = (i * FRAMES + f) * STRIDE
    const b = a + STRIDE
    const same = p[a + 3] * p[b + 3] + p[a + 4] * p[b + 4] + p[a + 5] * p[b + 5] + p[a + 6] * p[b + 6] < 0 ? -1 : 1
    const mix = (k: number, sign = 1) => p[a + k] + (sign * p[b + k] - p[a + k]) * t
    const q = times([mix(3, same), mix(4, same), mix(5, same), mix(6, same)], info[i].turn)
    const l = 1 / Math.hypot(...q)
    this.put(i, mix(0), mix(1), mix(2), q[0] * l, q[1] * l, q[2] * l, q[3] * l)
  }

  private put(i: number, x: number, y: number, z: number, a: number, b: number, c: number, w: number) {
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
    m[o + 12] = x
    m[o + 13] = y
    m[o + 14] = z
    m[o + 15] = 1
  }

  dispose() {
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
