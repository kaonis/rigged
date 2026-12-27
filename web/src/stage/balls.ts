/** What falls on the table: an iron ball on a chain, a pomegranate for Greek New Year, a crystal ball for midnight. */
import * as THREE from 'three'
import { SIDES } from '../paint.ts'
import { BALL_R } from './ball.ts'

export const BALLS = ['iron', 'pomegranate', 'crystal'] as const
export type Ball = (typeof BALLS)[number]

/** Iron stays whole. The others break into `pieces` when they hit the table. */
export type BallModel = { body: THREE.Object3D; breaks: boolean; piece: THREE.BufferGeometry; pieces: number; colours: string[]; glow: string }

export function ballModel(ball: Ball): BallModel {
  if (ball === 'pomegranate') return { body: pomegranate(), breaks: true, piece: new THREE.SphereGeometry(0.34, 10, 8).scale(1, 1.35, 0.85), pieces: 420, colours: ['#e0123c', '#c80f34', '#f0305a'], glow: '#ff5a7a' }
  if (ball === 'crystal') return { body: crystal(), breaks: true, piece: new THREE.TetrahedronGeometry(0.42), pieces: 420, colours: ['#dff1ff', '#ffffff', ...SIDES.map((s) => s.colour)], glow: '#bfe0ff' }
  return { body: iron(), breaks: false, piece: new THREE.BoxGeometry(0.2, 0.2, 0.2), pieces: 0, colours: [], glow: '#ffd9a0' }
}

function iron(): THREE.Group {
  const metal = new THREE.MeshStandardMaterial({ color: '#23262b', metalness: 0.85, roughness: 0.38 })
  const round = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 64, 40), metal)
  const chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.16, 10, 24), metal, 110)
  for (let i = 0; i < chain.count; i++) {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ((i % 2) * Math.PI) / 2, 0))
    chain.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(0, BALL_R + 0.4 + i * 0.75, 0), turn, new THREE.Vector3(1, 1.35, 1)))
  }
  round.castShadow = chain.castShadow = true
  chain.frustumCulled = false
  return new THREE.Group().add(round, chain)
}

function pomegranate(): THREE.Group {
  const r = BALL_R * 1.12
  const shape = new THREE.SphereGeometry(r, 48, 32)
  const p = shape.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const ribs = 1 + 0.025 * Math.cos(Math.atan2(z, x) * 6)
    p.setXYZ(i, x * ribs, y * 0.94 + Math.max(0, y - r * 0.8) * 0.6, z * ribs)
  }
  shape.computeVertexNormals()
  const skin = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({ color: '#c2142e', roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25, emissive: '#5a0614', emissiveIntensity: 0.6 }))
  skin.castShadow = true
  const fruit = new THREE.Group().add(skin)
  const leaf = new THREE.MeshPhysicalMaterial({ color: '#d8452f', roughness: 0.5, side: THREE.DoubleSide, emissive: '#5a1408', emissiveIntensity: 0.5 })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const tip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.62, 5), leaf)
    tip.position.set(Math.cos(a) * r * 0.27, r * 1.12, Math.sin(a) * r * 0.27)
    tip.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55)
    tip.castShadow = true
    fruit.add(tip)
  }
  fruit.rotation.set(0.75, 0, -0.35) // the crown points at the camera
  return new THREE.Group().add(fruit)
}

/** Triangles of glass, each lit from inside in a colour of its own. */
function crystal(): THREE.Group {
  const shape = new THREE.IcosahedronGeometry(BALL_R * 1.12, 4)
  const count = shape.getAttribute('position').count
  const palette = ['#e8f4ff', '#ffffff', '#9fd0ff', ...SIDES.map((s) => s.colour)].map((c) => new THREE.Color(c))
  const colours = new Float32Array(count * 3)
  for (let i = 0; i < count; i += 3) {
    const at = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1 // always the same pattern
    const c = palette[Math.floor(at * at * palette.length)]
    for (let k = 0; k < 3; k++) c.toArray(colours, (i + k) * 3)
  }
  shape.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  const glass = new THREE.MeshPhysicalMaterial({ vertexColors: true, flatShading: true, roughness: 0.08, metalness: 0.15 })
  glass.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * (0.25 + 0.75 * pow(abs(normal.z), 3.0));')
  }
  const ball = new THREE.Mesh(shape, glass)
  ball.castShadow = true
  return new THREE.Group().add(ball)
}
